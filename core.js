'use strict';// 計算核心：不碰畫面，測試檔會單獨載入這一段
const Core = (() => {
  const EPS = 1e-9;
  const num = (x) => { const n = Number(String(x ?? '').replace(/[,，\s]/g, '')); return Number.isFinite(n) ? n : 0; };
  const fl = (x) => Math.floor(x + 1e-6); // 避免 0.1+0.2 類誤差少算 1 元
  const rd = (x) => Math.floor(x + 0.5 + 1e-6); // 四捨五入到元
  const RULES = { twFee: 0.001425, dayEnd: '2027-12-31', bondEnd: '2036-12-31', abondStart: '2027-01-01' };

  // 台股手續費：四捨五入到元。整股與零股是兩張委託，分開套最低收費
  function twFee(qty, px, disc, minB, minO) {
    const odd = qty % 1000, board = qty - odd, rate = RULES.twFee * disc / 10;
    return (board > 0 ? Math.max(rd(board * px * rate), minB) : 0) + (odd > 0 ? Math.max(rd(odd * px * rate), minO) : 0);
  }
  // 證交稅率：只有賣出要付。date = YYYY-MM-DD
  function twTaxRate(type, day, date) {
    if (type === 'bond') return date <= RULES.bondEnd ? 0 : 0.001;
    if (type === 'abond') return date >= RULES.abondStart && date <= RULES.bondEnd ? 0 : 0.001;
    if (type === 'etf') return 0.001;
    return day && date <= RULES.dayEnd ? 0.0015 : 0.003;
  }
  const twTax = (qty, px, type, day, date) => fl(qty * px * twTaxRate(type, day, date));
  function guessType(sym) {
    if (!/^00/.test(sym)) return 'stock';
    return /B$/.test(sym) ? 'bond' : /D$/.test(sym) ? 'abond' : 'etf';
  }

  // 台股庫存：先進先出。每批買進 = { q 剩餘, q0 原股數, a 價金, f 手續費, d 日期 }
  // 從 lots 依序取出 qty 股，回傳成本；day 有值時只取當天買的（當沖）
  function fifoTake(lots, qty, day) {
    let left = qty, c = 0;
    for (const l of lots) {
      if (left <= EPS) break;
      if (day && l.d !== day) continue;
      const u = Math.min(l.q, left); c += (l.a + l.f) * u / l.q0; l.q -= u; left -= u;
    }
    return c;
  }
  // 剩餘批次的成本：價金與手續費各自四捨五入到元，手續費不到 1 元算 1 元
  const lotCost = (lots) => lots.reduce((s, l) => s + rd(l.a * l.q / l.q0) + Math.max(Math.min(1, rd(l.f)), rd(l.f * l.q / l.q0)), 0);
  // 台股未實現損益：市值捨去到元，再扣預估賣出手續費（未打折牌告價，最低整股 20、零股 1）與證交稅
  function twUnreal(h, px, date) {
    const v = fl(h.qty * px); if (!(v > 0)) return { v: 0, fee: 0, tax: 0, u: -h.cost };
    const fee = twFee(h.qty, px, 10, 20, 1), tax = twTax(h.qty, px, h.type, false, date);
    return { v, fee, tax, u: v - h.cost - fee - tax };
  }

  // 台股用先進先出；美股代幣與加密用移動平均。待處理（pending）的紀錄缺資料，不列入
  function spot(trades) {
    const day = (t) => t.t.slice(0, 10), late = (t) => (t.side === 'sell' && t.day ? 1 : 0);
    const by = {};
    trades.filter((t) => !t.del && !t.pending).forEach((t) => (by[t.mk + ':' + t.sym] ||= []).push(t));
    const holdings = [], realized = [], errors = [];
    for (const [key, list] of Object.entries(by)) {
      list.sort((a, b) => day(a).localeCompare(day(b)) || late(a) - late(b) || a.t.localeCompare(b.t) || (a.at || 0) - (b.at || 0));
      let q = 0, cost = 0, name = '', since = '';
      const dayBuys = {}, tw = list[0].mk === 'tw'; let lots = [], type = '';
      for (const t of list) {
        if (!(q > EPS)) since = t.t; // 這次持有從哪一筆開始（賣光再買就重新算）
        if (t.name) name = t.name;
        if (t.type) type = t.type;
        if (t.side === 'buy') {
          const coin = t.feeIn === 'coin';
          const got = coin && t.px > 0 ? t.qty * (1 - t.fee / (t.qty * t.px)) : t.qty;
          const c = t.qty * t.px + (coin ? 0 : t.fee);
          q += got; cost += c;
          if (tw) lots.push({ q: got, q0: got, a: t.qty * t.px, f: t.fee, d: day(t) });
          const d = (dayBuys[day(t)] ||= { q: 0, c: 0 }); d.q += got; d.c += c;
        } else if (t.side === 'adj') {
          if (tw) { if (q > EPS) lots.forEach((l) => { const r = (q + t.qty) / q; l.q *= r; l.q0 *= r; }); else if (t.qty > 0) lots.push({ q: t.qty, q0: t.qty, a: 0, f: 0, d: day(t) }); }
          q += t.qty; if (q < -EPS) errors.push({ key, id: t.id, msg: '調整後數量變成負的' });
        } else if (t.side === 'div') {
          realized.push({ id: t.id, mk: t.mk, sym: t.sym, name, t: t.t, kind: 'div', qty: 0, net: t.amt });
        } else {
          let avg = q > EPS ? cost / q : 0;
          if (t.day) {
            const d = dayBuys[day(t)];
            if (!d || d.q + EPS < t.qty) { errors.push({ key, id: t.id, msg: '當沖賣出多於當天買進' }); continue; }
            avg = d.c / d.q; d.c -= avg * t.qty; d.q -= t.qty;
          }
          if (t.qty > q + EPS * Math.max(1, q)) { errors.push({ key, id: t.id, msg: '賣出多於當時庫存' }); continue; }
          const base = tw ? fifoTake(lots, t.qty, t.day ? day(t) : '') : avg * t.qty;
          if (tw) lots = lots.filter((l) => l.q > EPS);
          realized.push({ id: t.id, mk: t.mk, sym: t.sym, name, t: t.t, kind: 'sell', qty: t.qty, px: t.px, cost: base, net: t.qty * t.px - t.fee - (t.tax || 0) - base });
          q -= t.qty; cost -= base;
          if (Math.abs(q) < EPS) { q = 0; cost = 0; }
        }
      }
      if (tw && q > EPS) cost = lotCost(lots);
      if (q > EPS) holdings.push({ key, mk: list[0].mk, sym: list[0].sym, name, qty: q, cost, avg: cost / q, since, ...(tw ? { type: type || guessType(list[0].sym) } : {}) });
    }
    return { holdings, realized, errors };
  }

  // 永續合約：一個倉位含多筆開、平成交
  // sum = 只有每月總額的紀錄（平台沒有給逐筆倉位），計入損益，不計入筆數與勝率
  function perp(p) {
    if (p.sum) {
      const fees = p.fee || 0, funding = p.funding || 0, divAdj = p.divAdj || 0;
      return { sum: true, dir: 0, q: 0, gross: p.gross, fees, funding, divAdj, net: p.gross - fees + funding + divAdj, R: null, closed: true, closeT: p.t, openT: p.t, error: '' };
    }
    const fills = [...(p.fills || [])].sort((a, b) => a.t.localeCompare(b.t) || (a.type === b.type ? 0 : a.type === 'open' ? -1 : 1));
    const dir = p.dir === 'short' ? -1 : 1;
    let q = 0, avg = 0, gross = 0, fees = 0, oq = 0, on = 0, cq = 0, cn = 0, openT = '', closeT = '', error = '';
    for (const f of fills) {
      fees += f.fee || 0;
      if (f.type === 'open') { avg = (avg * q + f.px * f.qty) / (q + f.qty); q += f.qty; oq += f.qty; on += f.qty * f.px; openT ||= f.t; }
      else {
        if (f.qty > q + EPS * Math.max(1, q)) { error = '平倉數量多於當時持倉'; continue; }
        gross += dir * (f.px - avg) * f.qty; q -= f.qty; cq += f.qty; cn += f.qty * f.px; closeT = f.t;
        if (Math.abs(q) < EPS) q = 0;
      }
    }
    const lev = p.lev > 0 ? p.lev : 1, funding = p.funding || 0, divAdj = p.divAdj || 0;
    const net = gross - fees + funding + divAdj, avgOpen = oq ? on / oq : 0, avgClose = cq ? cn / cq : 0, margin0 = on / lev;
    const risk = p.sl > 0 && dir * (avgOpen - p.sl) > 0 ? Math.abs(avgOpen - p.sl) * oq : 0;
    return { dir, q, avg, gross, fees, funding, divAdj, net, avgOpen, avgClose, oq, notional0: on, margin0, margin: avg * q / lev,
      roi: margin0 ? net / margin0 : 0, move: avgOpen && avgClose ? avgClose / avgOpen - 1 : 0, risk, R: risk ? net / risk : null,
      closed: oq > 0 && q === 0, openT, closeT, error, nf: !!p.noFund };
  }
  // 每次平倉各自的損益（部分平倉當天就算）：價差 − 平倉手續費 − 按比例分攤的開倉手續費。
  // 資金費和股息調整等整個倉位平完，算在最後一次。平完時各次加起來等於 perp().net
  function closes(p) {
    if (p.sum) return [];
    const c = perp(p), fills = [...(p.fills || [])].sort((a, b) => a.t.localeCompare(b.t) || (a.type === b.type ? 0 : a.type === 'open' ? -1 : 1)), out = [];
    let q = 0, avg = 0, pool = 0; // pool：還沒平掉的部分付過的開倉手續費
    for (const f of fills) {
      if (f.type === 'open') { avg = (avg * q + f.px * f.qty) / (q + f.qty); q += f.qty; pool += f.fee || 0; continue; }
      if (f.qty > q + EPS * Math.max(1, q)) continue;
      const share = pool * Math.min(1, f.qty / q), gross = c.dir * (f.px - avg) * f.qty, fees = (f.fee || 0) + share;
      out.push({ t: f.t, qty: f.qty, px: f.px, avg, gross, fees, openFee: share, funding: 0, divAdj: 0, net: gross - fees, last: false, fill: f });
      pool -= share; q -= f.qty; if (Math.abs(q) < EPS) q = 0;
    }
    if (c.closed && out.length) { const e = out[out.length - 1]; e.last = true; e.funding = c.funding; e.divAdj = c.divAdj; e.net += c.funding + c.divAdj; }
    return out;
  }
  // 平倉紀錄的小計：金額照每次平倉算；筆數、勝率、R 一個倉位只算一次，平完那次才算。np = 部分平倉次數。list 每筆 = { c: perp(), e: closes() 的一筆 }
  function aggParts(list) {
    const a = agg(list.filter((x) => x.e.last).map((x) => x.c)); a.net = a.gross = a.cost = a.np = 0;
    for (const { e } of list) { a.net += e.net; a.gross += e.gross; a.cost += e.fees - e.funding - e.divAdj; if (!e.last) a.np++; }
    return a;
  }
  function mark(p, c, px) { const u = c.dir * (px - c.avg) * c.q; return { u, equity: c.margin + u, exposure: px * c.q, roi: c.margin ? u / c.margin : 0 }; }

  // 小計：可以相加，試算表程式的每月小計也是這個形狀。n 筆數 w/l 賺賠筆數 wn/ln 賺賠金額 rs/nr R 合計與筆數 ns 只有總額的筆數 nf 沒有資金費的筆數
  const AGG = ['n', 'net', 'gross', 'cost', 'w', 'l', 'wn', 'ln', 'rs', 'nr', 'ns', 'nf'];
  function agg(closed) { // closed: perp() 結果陣列
    const a = Object.fromEntries(AGG.map((k) => [k, 0]));
    for (const c of closed) {
      a.net += c.net; a.gross += c.gross; a.cost += c.fees - c.funding - c.divAdj;
      if (c.sum) { a.ns++; continue; }
      a.n++; if (c.nf) a.nf++;
      if (c.net > 0) { a.w++; a.wn += c.net; } else if (c.net < 0) { a.l++; a.ln += c.net; }
      if (c.R !== null) { a.nr++; a.rs += c.R; }
    }
    return a;
  }
  const addAgg = (list) => Object.fromEntries([...AGG, 'np'].map((k) => [k, list.reduce((s, x) => s + (x[k] || 0), 0)]));
  const rates = (a) => ({ ...a, win: a.n ? a.w / a.n : null, pl: a.w && a.l ? a.wn / a.w / (-a.ln / a.l) : null, avgR: a.nr ? a.rs / a.nr : null, nR: a.nr });
  const stats = (closed) => rates(agg(closed));

  // 持倉排序。list 每筆 = { v 市值, u 損益, r 報酬率, s 代號, t 開始持有的時間 }；算不出來的（null）不管遞增遞減都放最後
  const SORTS = { v: 'desc', u: 'asc', r: 'asc', p: 'asc', s: 'asc', t: 'asc' }; // 第一次點的方向：市值大的、虧最多的、持有最久的在前
  function sortBy(list, key, dir) {
    if (!SORTS[key]) return list;
    const d = dir === 'desc' ? -1 : 1, none = (x) => x === null || x === undefined || x === '' || Number.isNaN(x);
    const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
    return [...list].sort((a, b) => none(a[key]) - none(b[key]) || (none(a[key]) ? 0 : d * cmp(a[key], b[key])) || cmp(a.s, b.s));
  }
  const daysHeld = (t, today) => Math.max(0, Math.round((Date.parse(today + 'T00:00:00Z') - Date.parse(t.slice(0, 10) + 'T00:00:00Z')) / 864e5));

  // ---------- 類股 ----------
  // 類股用的代號：kind 是報價種類（tw us cr 現貨，up cp 合約）。合約去掉計價幣和交割日，所以同一個標的的現貨和合約是同一類
  function secKey(kind, sym) {
    const mk = kind === 'tw' ? 'tw' : kind === 'us' || kind === 'up' ? 'us' : 'cr';
    let s = String(sym || '').trim();
    if (mk !== 'tw') s = s.toUpperCase();
    if (kind === 'up' || kind === 'cp') s = s.replace(/_\d{6}$/, '').replace(/(.)(USDT|USDC|BUSD|FDUSD|USD)$/, '$1');
    return mk + ':' + s;
  }
  const secIdx = new WeakMap();
  // T = 預設分類（sectors.js），own = 自己選的 { 代號: 類股 }。src：own 自己選、tw 證交所／櫃買、cr 幣安、us 預設、rule 規則、'' 未分類
  function sectorOf(key, T, own) {
    if (own && own[key]) return { n: own[key], src: 'own' };
    let ix = T && secIdx.get(T);
    if (T && !ix) { ix = {}; for (const m of ['tw', 'cr', 'us']) for (const [n, l] of Object.entries(T[m] || {})) for (const s of l.split(',')) ix[m + ':' + s] = n; secIdx.set(T, ix); }
    const mk = key.slice(0, 2), s = key.slice(3), hit = (k, src) => ix && ix[k] ? { n: ix[k], src } : null;
    if (mk === 'tw') return /^00/.test(s) ? { n: 'ETF', src: 'rule' } : !/^\d{4,6}[A-Z]?$/.test(s) ? { n: '權證與其他', src: 'rule' } : hit('tw:' + s, 'tw') || { n: '未分類', src: '' };
    if (mk === 'us') {
      const x = s.replace(/^PRE(?=[A-Z])/, ''), m = x.match(/^NCCO(SILVER|GOLD|COPPER|OIL)/);
      if (m) return { n: m[1] === 'COPPER' ? '工業金屬' : m[1] === 'OIL' ? '能源商品' : '貴金屬', src: 'rule' };
      return hit('us:' + x, 'us') || hit('cr:' + x, 'cr') || { n: '未分類', src: '' };
    }
    const x = (T && T.alias && T.alias[s]) || s;
    return hit('cr:' + x, 'cr') || hit('cr:' + x.replace(/^1000+/, ''), 'cr') || hit('cr:1000' + x, 'cr') || { n: '未分類', src: '' };
  }

  // ---------- 本日、本週、本月 ----------
  // 期間從哪一天開始。d = 本地日期 YYYY-MM-DD；一週從星期一開始
  function periodStart(p, d) {
    if (p === 'm') return d.slice(0, 8) + '01';
    if (p === 'w') return isoAdd(d, -((new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7));
    return d;
  }
  // 未實現損益快照：doc = { last 最近一次, d 本日基準, w 本週基準, m 本月基準 }，每個 = { at 毫秒, d 本地日期, u: { 代號: 未實現或 null（沒報價） } }
  // 基準是「這段期間開始前的最後一次快照」；剛開始用、還沒有更早的快照時，用這段期間的第一次（畫面會寫從幾點起）
  function snapRoll(doc, s) {
    const o = {}; for (const p of ['last', 'd', 'w', 'm']) if (doc && doc[p] && doc[p].u) o[p] = doc[p];
    let rolled = false; const L = o.last;
    if (L && L.at > s.at) return { doc: o, rolled };
    for (const p of ['d', 'w', 'm']) {
      if (L && periodStart(p, L.d) < periodStart(p, s.d)) { o[p] = L; rolled = true; }
      else if (!o[p]) { o[p] = s; rolled = true; }
    }
    o.last = s; return { doc: o, rolled };
  }
  // 未實現的變化 = 現在 − 基準。基準沒有的部位算 0（期間內新買），現在沒有的算 0（已賣出，損益在已實現）；任一邊沒報價就不算，列在 miss
  function uDelta(now, base) {
    const d = {}, miss = [];
    for (const k of new Set([...Object.keys(now), ...Object.keys(base || {})])) {
      const a = k in now ? now[k] : 0, b = base && k in base ? base[k] : 0;
      if (a === null || b === null) miss.push(k); else d[k] = a - b;
    }
    return { d, miss };
  }

  // ---------- 標的名單 ----------
  // 名單文件 L = { perp: { 類型: 'BTCUSDT,…' }, spot: 'BTC,…', tw: { twse, tpex, esb: '2330,台積電|…' } }，三份各自更新
  // 幣安合約 exchangeInfo → 名單。只要 USDT 計價、交易中的永續合約
  function perpList(j) {
    const o = {};
    (j && j.symbols || []).forEach((x) => { if (x.status === 'TRADING' && x.quoteAsset === 'USDT' && /PERPETUAL/.test(x.contractType || '') && /^[\w]+$/.test(x.symbol)) (o[x.underlyingType || 'COIN'] ||= []).push(x.symbol); });
    return Object.fromEntries(Object.entries(o).map(([k, l]) => [k, l.join(',')]));
  }
  const spotList = (j) => (j && j.symbols || []).filter((x) => x.status === 'TRADING' && x.quoteAsset === 'USDT' && /^\w+$/.test(x.baseAsset)).map((x) => x.baseAsset).join(',');
  const COINS = ['COIN', 'INDEX'], KIND = { COIN: '加密合約', INDEX: '加密指數合約', EQUITY: '美股合約', KR_EQUITY: '韓股合約', HK_EQUITY: '港股合約', CN_EQUITY: '陸股合約', TW_EQUITY: '台股合約', COMMODITY: '商品合約', FX: '外匯合約', PREMARKET: '未上市合約' };
  // 名單文件 → 搜尋用的清單，每筆 { c 代號, n 名稱, m 報價種類（up cp tw us cr）, k 給人看的種類 }
  function symAll(L) {
    const out = [], stock = new Set(), cut = (s) => (s ? s.split(',') : []);
    for (const [t, l] of Object.entries(L.perp || {})) cut(l).forEach((c) => { const coin = COINS.includes(t); if (/EQUITY$/.test(t)) stock.add(c.replace(/USDT$/, '')); out.push({ c, n: '', m: coin ? 'cp' : 'up', k: KIND[t] || '其他合約' }); });
    const seen = new Set();
    for (const t of ['twse', 'tpex', 'esb']) ((L.tw || {})[t] || '').split('|').forEach((x) => { const i = x.indexOf(','), c = x.slice(0, i); if (i > 0 && !seen.has(c)) { seen.add(c); out.push({ c, n: x.slice(i + 1), m: 'tw', k: t === 'esb' ? '興櫃' : t === 'tpex' ? '上櫃' : '上市' }); } });
    // 幣安的股票代幣是「股票代號 + B」，例如 NVDAB
    cut(L.spot).forEach((c) => { const tok = c.endsWith('B') && stock.has(c.slice(0, -1)); out.push({ c, n: '', m: tok ? 'us' : 'cr', k: tok ? '股票代幣' : '加密現貨' }); });
    return out;
  }
  const ORD = ['up', 'cp', 'tw', 'us', 'cr'], bare = (c) => c.replace(/(.)USDT$/, '$1').replace(/^1000+(?=[A-Z])/, '');
  // 搜尋：代號相同 → 代幣 → 名稱相同 → 代號開頭 → 名稱開頭 → 名稱中間 → 代號中間。不分大小寫，不用打 USDT
  function symFind(all, text, m) {
    const q = String(text || '').trim().toUpperCase().replace(/[\s/_-]/g, '').replace(/臺/g, '台'); if (!q) return [];
    const b = bare(q), hit = [];
    for (const x of all) {
      if (m && x.m !== m) continue;
      const c = bare(x.c), n = x.n.toUpperCase();
      const r = c === b ? 0 : x.m === 'us' && c === b + 'B' ? 1 : n && n === q ? 2 : c.startsWith(b) ? 3 : n && n.startsWith(q) ? 4 : n && n.includes(q) ? 5 : c.includes(b) ? 6 : -1;
      if (r >= 0) hit.push([r, x]);
    }
    return hit.sort((p, s) => p[0] - s[0] || (p[0] === 0 ? ORD.indexOf(p[1].m) - ORD.indexOf(s[1].m) : 0) || p[1].c.length - s[1].c.length || (p[1].c < s[1].c ? -1 : 1)).map((x) => x[1]);
  }

  // ---------- 任意區間的變化 ----------
  // 某一天結束時的庫存與倉位：只看那天（含）以前的成交
  const asOfSpot = (trades, d) => spot(trades.filter((t) => t.t.slice(0, 10) <= d)).holdings;
  function asOfPerp(p, d) { if (p.sum) return null; const l = (p.fills || []).filter((x) => x.t.slice(0, 10) <= d); if (!l.length) return null; const c = perp({ ...p, fills: l }); return c.q > 0 ? c : null; }
  // o = { trades, realized（spot 的結果）, own: app 記的倉位, past: 合約歷史, from, to（含）, px0(k), px1(k) }；px 回傳價格，沒有就 null
  // 每個標的（合約是每個倉位）一筆：{ id, k, u0 起點未實現, u1 終點未實現, r 期間已實現, base 起點市值或保證金＋期間投入, miss }
  function range(o) {
    const x = isoAdd(o.from, -1), M = new Map(), inR = (t) => t.slice(0, 10) >= o.from && t.slice(0, 10) <= o.to;
    const at = (id, k, more) => { if (!M.has(id)) M.set(id, { id, k, u0: 0, u1: 0, r: 0, base: 0, held0: false, held1: false, miss: '', ...more }); return M.get(id); };
    const uSpot = (h, px, d) => h.mk === 'tw' ? twUnreal(h, px, d) : { v: px * h.qty, u: px * h.qty - h.cost };
    const side = (list, d, px, u, held) => list.forEach((h) => { const i = at(h.key, h.key, { sym: h.sym, name: h.name }); i[held] = true; const p = px(h.key); if (p === null) { i.miss = held; return; } const m = uSpot(h, p, d); i[u] = m.u; if (held === 'held0') i.base += m.v; });
    side(asOfSpot(o.trades, x), x, o.px0, 'u0', 'held0'); side(asOfSpot(o.trades, o.to), o.to, o.px1, 'u1', 'held1');
    o.realized.forEach((e) => { if (inR(e.t)) at(e.mk + ':' + e.sym, e.mk + ':' + e.sym, { sym: e.sym, name: e.name }).r += e.net; });
    o.trades.forEach((t) => { const i = M.get(t.mk + ':' + t.sym); if (i && t.side === 'buy' && inR(t.t)) i.base += t.qty * t.px + (t.feeIn === 'coin' ? 0 : t.fee || 0); });
    const one = (p, past) => {
      const k = (p.mk === 'us' ? 'up:' : 'cp:') + p.sym, info = { sym: p.sym, name: '', pid: p.id };
      if (p.sum) { if (inR(p.t)) at('p:' + p.id, k, info).r += perp(p).net; return; }
      const all = perp(p), c0 = asOfPerp(p, x), c1 = asOfPerp(p, o.to), ev = closes(p), open = p.fills.filter((f) => f.type === 'open' && inR(f.t)), hit = past ? all.closed && inR(all.closeT) : ev.some((e) => inR(e.t));
      if (!c0 && !c1 && !hit) return;
      const i = at('p:' + p.id, k, info), lev = p.lev > 0 ? p.lev : 1;
      // 合約歷史整筆算在平完那天，所以之前部分平掉的先放在未實現裡
      const early = (d) => past ? ev.filter((e) => e.t.slice(0, 10) <= d).reduce((a, e) => a + e.net, 0) : 0;
      if (c0) { i.held0 = true; const q = o.px0(k); if (q === null) i.miss = 'held0'; else i.u0 = c0.dir * (q - c0.avg) * c0.q + early(x); i.base += c0.margin; }
      if (c1) { i.held1 = true; const q = o.px1(k); if (q === null) i.miss = 'held1'; else i.u1 = c1.dir * (q - c1.avg) * c1.q + early(o.to); }
      i.base += open.reduce((a, f) => a + f.px * f.qty / lev, 0);
      i.r += past ? (hit ? all.net : 0) : ev.filter((e) => inR(e.t)).reduce((a, e) => a + e.net, 0);
    };
    o.own.forEach((p) => one(p, false)); (o.past || []).forEach((p) => one(p, true));
    return [...M.values()].map((i) => ({ ...i, du: i.miss ? null : i.u1 - i.u0, all: i.miss ? null : i.u1 - i.u0 + i.r }));
  }
  // 起點、終點各需要哪些標的的價格
  function rangeKeys(o, d) {
    const s = new Set(asOfSpot(o.trades, d).map((h) => h.key));
    for (const p of [...o.own, ...(o.past || [])]) if (asOfPerp(p, d)) s.add((p.mk === 'us' ? 'up:' : 'cp:') + p.sym);
    return [...s];
  }

  // 殖利率：ev = [[除息日, 每股現金], …]（已換算成現在的股數），first = 最早有股價的日子
  // 當年＝今年到今天為止除息的合計 ÷ 現價；平均＝前 5 個完整年度的每年平均 ÷ 現價（上市不滿 5 年就用有的完整年度）
  function yields(ev, px, today, first) {
    const y = +today.slice(0, 4), sum = (n) => ev.filter(([d]) => +d.slice(0, 4) === n && d <= today).reduce((a, [, v]) => a + v, 0), ys = [];
    for (let n = y - 5; n < y; n++) if (first && first <= n + '-01-10') ys.push(sum(n));
    const now = sum(y), avg = ys.length ? ys.reduce((a, v) => a + v, 0) / ys.length : null;
    return { cash: now, yr: px > 0 ? now / px : null, n: ys.length, avgCash: avg, avg: avg !== null && px > 0 ? avg / px : null };
  }
  // 每天的市值和成本。o = { trades, from, to, px(k, d) 那天的收盤價（沒有就 undefined）, now(k) 現價或 null }，to = 今天
  // 休市的日子用前一個收盤價（台股最多往前 15 天，其他 3 天）；中間缺價格的標的整檔不算，免得線忽高忽低
  function trend(o) {
    const days = [], H = {}, tr = o.trades.filter((t) => !t.del && !t.pending), at = new Set(tr.map((t) => t.t.slice(0, 10)));
    for (let d = o.from; d <= o.to; d = isoAdd(d, 1)) days.push(d);
    let cur = null; days.forEach((d) => { if (!cur || at.has(d)) cur = asOfSpot(tr, d); H[d] = cur; });
    const back = (k, d) => { for (let n = 0, x = d, m = k.startsWith('tw:') ? 15 : 3; n <= m; n++, x = isoAdd(x, -1)) { const v = o.px(k, x); if (v > 0) return v; } return null; };
    const skip = new Set(), P = {};
    days.slice(0, -1).forEach((d) => { P[d] = {}; H[d].forEach((h) => { const v = back(h.key, d); if (v === null) skip.add(h.key); else P[d][h.key] = v; }); });
    const last = {}, noNow = []; H[o.to].forEach((h) => { const v = o.now(h.key); if (v > 0) last[h.key] = v; else if (!skip.has(h.key)) noNow.push(h.key); });
    P[o.to] = last;
    const out = (noNow.length ? days.slice(0, -1) : days).map((d) => { const v = { TWD: 0, USDT: 0 }, c = { TWD: 0, USDT: 0 }; let n = 0; H[d].forEach((h) => { if (skip.has(h.key)) return; const u = h.mk === 'tw' ? 'TWD' : 'USDT'; v[u] += P[d][h.key] * h.qty; c[u] += h.cost; n++; }); return { d, v, c, n }; });
    while (out.length && !out[0].n) out.shift(); // 還沒開始持有的日子不畫
    return { days: out, skip: [...skip], noNow };
  }
  // 熱力圖：把一串有大小的東西切成面積成比例的方塊（squarified treemap）
  function treemap(list, w, h) {
    const l = list.filter((x) => x.v > 0).sort((a, b) => b.v - a.v), tot = l.reduce((a, x) => a + x.v, 0), out = [];
    let x = 0, y = 0, W = w, Hh = h, i = 0; const k = w * h / tot;
    while (i < l.length) {
      const side = Math.min(W, Hh); let row = [], s = 0, best = Infinity, j = i;
      while (j < l.length) { const a = l[j].v * k, s2 = s + a, r2 = [...row, a], wo = Math.max(...r2.map((q) => Math.max(side * side * q / (s2 * s2), s2 * s2 / (side * side * q)))); if (wo > best) break; best = wo; row = r2; s = s2; j++; }
      const th = s / side; let p = 0;
      row.forEach((a, n) => { const len = a / th; out.push(W <= Hh ? { ...l[i + n], x: x + p, y, w: len, h: th } : { ...l[i + n], x, y: y + p, w: th, h: len }); p += len; });
      if (W <= Hh) { y += th; Hh -= th; } else { x += th; W -= th; } i = j;
    }
    return out;
  }

  // 用實際淨損益（幣安最後入帳的數字）倒推資金費：淨損益 = 價差 − 手續費 + 資金費 + 股息調整
  const fundingFrom = (c, net) => net - c.gross + c.fees - c.divAdj;

  // USDT 帳本：買進用加權平均成本，賣出不改平均成本、只扣數量並算匯差
  function usdtBook(recs) {
    const list = recs.filter((r) => !r.del).sort((a, b) => a.t.localeCompare(b.t) || (a.at || 0) - (b.at || 0));
    let q = 0, cost = 0, last = null, buys = 0;
    const realized = [], errors = [];
    for (const r of list) {
      if (r.side === 'buy') { q += r.usdt; cost += r.twd; buys++; last = cost / q; }
      else {
        if (r.usdt > q + EPS * Math.max(1, q)) { errors.push({ id: r.id, msg: '賣出多於當時持有的 USDT' }); continue; }
        const avg = cost / q, base = avg * r.usdt;
        realized.push({ id: r.id, t: r.t, usdt: r.usdt, twd: r.twd, avg, pnl: r.twd - base });
        q -= r.usdt; cost -= base;
        if (Math.abs(q) < EPS) { q = 0; cost = 0; }
      }
    }
    return { qty: q, cost, rate: q > EPS ? cost / q : last, soldOut: !(q > EPS) && last !== null, buys, realized, errors };
  }

  // 本金：台股投入的錢（放入−拿出）和買 U 花的台幣（買 U 付的−賣 U 拿回的）分開算
  // cash 一筆 = { side:'in'|'out', twd, del }；usdt 一筆 = { side:'buy'|'sell', twd, usdt, del }
  // usdtBook 判定對不起來的賣出不在 realized 裡，不會列入 U 本金
  function capital(cash, usdt) {
    const list = (cash || []).filter((r) => !r.del);
    const twIn = list.filter((r) => r.side === 'in').reduce((a, r) => a + num(r.twd), 0);
    const twOut = list.filter((r) => r.side === 'out').reduce((a, r) => a + num(r.twd), 0);
    const tw = twIn - twOut;
    const b = usdtBook(usdt || []), uIn = (usdt || []).filter((r) => !r.del && r.side === 'buy').reduce((a, r) => a + num(r.twd), 0);
    const uOut = b.realized.reduce((a, r) => a + num(r.twd), 0), u = uIn - uOut;
    return { twIn, twOut, tw, twHas: list.length > 0, uIn, uOut, u, total: tw + u, extra: tw < 0 ? -tw : 0,
      qty: b.qty, rate: b.rate, fxPnl: b.realized.reduce((a, r) => a + r.pnl, 0), errors: b.errors };
  }
  // 當沖損益：只記結果，net 正數是賺、負數是虧，單位台幣。from/to 含，都是 YYYY-MM-DD
  function dayTrades(records, from, to) {
    const list = (records || []).filter((r) => !r.del && r.t.slice(0, 10) >= from && r.t.slice(0, 10) <= to);
    return { list, n: list.length, net: list.reduce((a, r) => a + num(r.net), 0) };
  }
  // 台股總賺賠（v20）：起點 + 起點之後的進出；沒有起點回傳 null，不當成 0
  // anchor = { t:'YYYY-MM-DDTHH:mm', bank, pend, del }；只算 t 嚴格晚於起點的紀錄（同一分鐘算已在餘額裡）
  // trades 一筆 = { mk, side:'buy'|'sell'|'div'|'adj', qty, px, fee, tax, amt, t, del, pending }
  // cash 一筆 = { side:'in'|'out', twd, t, del, pending }；day 一筆 = { mk, net, t, del, pending }
  function twCash(anchor, trades, cash, day) {
    if (!anchor || !anchor.t || anchor.del) return null;
    const after = (r) => r && !r.del && !r.pending && r.t && r.t > anchor.t;
    let v = num(anchor.bank) + num(anchor.pend);
    (trades || []).forEach((r) => {
      if (r.mk !== 'tw' || !after(r)) return;
      if (r.side === 'buy') v -= num(r.qty) * num(r.px) + num(r.fee);
      else if (r.side === 'sell') v += num(r.qty) * num(r.px) - num(r.fee) - num(r.tax);
      else if (r.side === 'div') v += num(r.amt);
    });
    (cash || []).forEach((r) => { if (!after(r)) return;
      if (r.side === 'in') v += num(r.twd); else if (r.side === 'out') v -= num(r.twd);
    });
    (day || []).forEach((r) => { if (after(r) && (!r.mk || r.mk === 'tw')) v += num(r.net); });
    return v;
  }
  // 台股股票淨值：rows 是 calc() 的台股 rows 轉成 { name, sym, value, gap }，value = cost + u
  // ready = 第一輪報價是否抓完；還沒抓完先回傳 pending，不急著報「缺報價」
  function twStock(rows, ready) {
    const list = rows || [], pending = !ready && list.some((r) => r.value === null && !r.gap);
    if (pending) return { value: null, missing: [], pending: true };
    const bad = list.filter((r) => r.value === null);
    if (bad.length) return { value: null, missing: bad.map((r) => r.name ? r.name + ' ' + r.sym : r.sym), pending: false };
    return { value: list.reduce((a, r) => a + r.value, 0), missing: [], pending: false };
  }
  // 台股總賺賠：principal 是台股本金（還沒記過任何進出時傳 null）；本金 0 或負數時不顯示報酬率
  function twPnl(anchor, trades, cash, day, stockRows, principal, ready) {
    const st = twStock(stockRows, ready), c = twCash(anchor, trades, cash, day);
    const reason = principal === null ? 'noPrincipal' : !anchor || !anchor.t || anchor.del ? 'noAnchor' : st.pending ? 'pending' : st.missing.length ? 'missingPrice' : 'ok';
    const pnl = reason === 'ok' ? st.value + c - principal : null;
    return { reason, cash: c, stock: st.value, missing: st.missing, principal, pnl,
      rate: reason === 'ok' && principal > 0 ? pnl / principal : null, negativeCash: c !== null && c < 0 };
  }

  // 倉位大小換算成數量
  function toQty(unit, size, px, lev) {
    if (unit === 'lot') return size * 1000;
    if (unit === 'qty') return size;
    if (!px) return 0;
    return (unit === 'margin' ? size * lev : size) / px;
  }

  // 某時區的日期與分鐘數
  function zone(now, tz) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(now).map((x) => [x.type, x.value]));
    return { d: `${p.year}-${p.month}-${p.day}`, m: +p.hour * 60 + +p.minute };
  }
  // 台股休市日（證交所 115 年開休市日期表，2025-10-29 公告；週末不必列）。之後的年份由試算表程式向證交所抓
  const TW_HOL = ['2026-01-01', '2026-02-12', '2026-02-13', '2026-02-16', '2026-02-17', '2026-02-18', '2026-02-19', '2026-02-20', '2026-02-27',
    '2026-04-03', '2026-04-06', '2026-05-01', '2026-06-19', '2026-09-25', '2026-09-28', '2026-10-09', '2026-10-26', '2026-12-25'];
  const isoAdd = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  function tradingDay(d, hol) { const w = new Date(d + 'T00:00:00Z').getUTCDay(); return w !== 0 && w !== 6 && !TW_HOL.includes(d) && !(hol || []).includes(d); }
  const prevTrading = (d, hol) => { do d = isoAdd(d, -1); while (!tradingDay(d, hol)); return d; };
  // 最近一個應該已有收盤價的交易日。台股 14:30 後算當天；美股只看平日
  function lastClose(mk, now, hol) {
    const tw = mk === 'tw', z = tw ? zone(now, 'Asia/Taipei') : zone(now, 'America/New_York');
    let d = z.d;
    if (z.m < (tw ? 14 * 60 + 30 : 16 * 60)) d = isoAdd(d, -1);
    while (tw ? !tradingDay(d, hol) : [0, 6].includes(new Date(d + 'T00:00:00Z').getUTCDay())) d = isoAdd(d, -1);
    return d;
  }
  // 台股自動報價 q = { asOf: 這檔的收盤日, src: 證交所／櫃買整份資料的日期, at: 抓取時間 }
  // 收盤日夠新就能用；當天收盤還沒公布（整份資料也停在前一個交易日），且是 30 分鐘內剛確認過的，前一天收盤仍是最新的
  // 興櫃 q.mk = 'esb'：15:00 前拿到的是盤中最後成交價（q.tm = HHMMSS），只在抓到後 30 分鐘內能用
  function twFresh(q, now, hol) {
    const need = lastClose('tw', now, hol);
    if (q.mk === 'esb' && q.asOf >= need && !(q.tm >= '150000')) { // 盤中價；隔天以後已不是當天，也不能當收盤價
      const ok = now - q.at < 30 * 60e3; return { ok, need, live: true };
    }
    if (q.asOf >= need) return { ok: true, need };
    const wait = q.asOf === prevTrading(need, hol) && q.src === q.asOf && now - q.at < 30 * 60e3 && zone(now, 'Asia/Taipei').d === need;
    return { ok: wait, wait, need };
  }
  // ---- 台股盤中價 ----
  // 要不要抓：交易日 9:00 之後（收盤後到官方收盤價公布前，還要抓最後一筆）
  function rtOpen(now, hol) { const z = zone(now, 'Asia/Taipei'); return tradingDay(z.d, hol) && z.m >= 540; }
  // 富果 intraday/quote 的回覆 → { px, t 成交時間（毫秒）, d 日期, end 收盤了 }。不是今天、還沒成交、試撮都不要
  function rtRead(j, today) {
    const L = j && j.lastTrade, px = Number(L ? L.price : j && j.closePrice), t = Math.floor(Number(L && L.time || j && j.lastUpdated) / 1000);
    if (!j || j.date !== today || !(px > 0) || !(t > 0) || (!L && j.isTrial) || zone(new Date(t), 'Asia/Taipei').d !== today) return null;
    return { px, t, d: today, end: j.isClose === true };
  }
  // 盤中價能不能用：'live' 盤中且 3 分鐘內抓的；'end' 今天已收盤的最後一筆；'' 不能用
  function rtState(q, now) {
    if (!q) return ''; const z = zone(new Date(now), 'Asia/Taipei'); if (q.d !== z.d) return '';
    if (q.end) return 'end';
    return now - q.at < 3 * 60e3 ? 'live' : '';
  }
  // 民國日期 1151224 → 2026-12-24
  const roc = (s) => { const m = String(s || '').match(/^(\d{2,3})\/?(\d\d)\/?(\d\d)$/); return m ? `${+m[1] + 1911}-${m[2]}-${m[3]}` : ''; };

  // 匯出 CSV 的列：o = { db, months（月份字串陣列）, hist（每月明細）, positions, mk, side }
  // 與 app.js 的匯出共用，測試可以直接核對每一種紀錄（含本金、當沖損益）
  function csvRows(o) {
    const L = [['類別', '市場', '標的', '名稱', '動作', '時間', '價格', '數量', '手續費', '證交稅', '股利金額', '槓桿', '模式', '原停損', '資金費', '股息調整', '平倉原因', '備註或進場理由', '檢討', '手續費扣法', '倉位編號', '已刪除', '待處理', '平台', '總額紀錄的價差損益']];
    const db = o.db || {}, mk = o.mk || {}, side = o.side || {}, months = o.months || [], hist = o.hist || {};
    (db.trades || []).filter((t) => !t.bad).forEach((t) => L.push(['現貨', mk[t.mk], t.sym, t.name, side[t.side] + (t.day ? '當沖' : ''), t.t, t.px, t.qty, t.fee, t.tax, t.amt, '', '', '', '', '', '', t.why, '', t.feeIn, t.id, t.del ? '是' : '', t.pending ? '是' : '']));
    const past = months.flatMap((m) => (hist[m]?.list || []));
    past.filter((p) => p.sum).forEach((p) => L.push(['合約', '加密', p.sym + ' ' + p.acct, '', '每月總額', p.t, '', '', p.fee, '', '', '', '', '', p.funding, p.divAdj, '', p.why, '', '', p.id, p.del ? '是' : '', '', p.src, p.gross]));
    [...(o.positions || []), ...past.filter((p) => !p.sum)].forEach((p) => (p.fills || []).forEach((x, i) => L.push(['合約', p.mk === 'us' ? '美股' : '加密', p.sym, '', (p.dir === 'long' ? '多' : '空') + (x.type === 'open' ? '開' : '平'), x.t, x.px, x.qty, x.fee, '', '', p.noLev ? '' : p.lev, p.noLev ? '' : p.mode === 'cross' ? '全倉' : '逐倉', p.sl, i ? '' : p.funding, i ? '' : p.divAdj, i ? '' : p.reason, i ? '' : p.why, i ? '' : p.review, '', p.id, p.del ? '是' : '', '', p.src])));
    (db.usdt || []).forEach((r) => L.push(['USDT', '', 'USDT', '', r.side === 'buy' ? '用台幣買' : '賣回台幣', r.t, r.twd / r.usdt, r.usdt, '', '', r.twd, '', '', '', '', '', '', r.note, '', '', r.id, r.del ? '是' : '']));
    (db.cash || []).filter((r) => !r.bad).forEach((r) => L.push(['本金', '', '台幣', '', r.side === 'out' ? '拿出' : '放入', r.t, '', '', '', '', r.twd, '', '', '', '', '', '', r.note, '', '', r.id, r.del ? '是' : '', '', '', '']));
    (db.day || []).filter((r) => !r.bad).forEach((r) => L.push(['當沖損益', '', '台幣', '', r.net >= 0 ? '當沖賺' : '當沖虧', r.t, '', '', '', '', r.net, '', '', '', '', '', '', r.note, '', '', r.id, r.del ? '是' : '', '', '', '']));
    return L;
  }
  return { num, fundingFrom, usdtBook, capital, dayTrades, twCash, twStock, twPnl, csvRows, twFee, twTax, twTaxRate, twUnreal, guessType, spot, perp, closes, aggParts, mark, agg, addAgg, rates, stats, SORTS, sortBy, secKey, sectorOf, periodStart, snapRoll, uDelta, asOfSpot, asOfPerp, range, rangeKeys, yields, trend, treemap, perpList, spotList, symAll, symFind, daysHeld, toQty, zone, isoAdd, tradingDay, prevTrading, lastClose, twFresh, rtOpen, rtRead, rtState, roc, TW_HOL };
})();
if (typeof module !== 'undefined') module.exports = Core;
