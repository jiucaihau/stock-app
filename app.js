'use strict';
{
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const num = Core.num, OLD_LIVE = 15 * 60e3, FX_DAYS = 4;
const DEF = {
  open: 'us-perp', cur: 'TWD', col: 'red',
  perp: { lev: 5, mode: 'iso', unit: 'notional', role: 'taker', risk: 0, bnb: false },
  fee: { usM: 0, usT: 0.04, crM: 0.02, crT: 0.05 },
  over: {}, tw: { unit: 'sh', day: false, disc: 6.5, minB: 20, minO: 1 }, spot: { unit: 'amt', fee: 0.1, feeIn: 'coin' }
};
// 合約歷史：months 是每月小計（打開 app 就有），data 是點過的月份明細
const newHist = () => ({ months: [], data: {}, busy: {}, err: {} });
const S = { exp: new Set(), mp: {}, div: {}, tab: 'home', db: { trades: [], positions: [], usdt: [], prices: [], config: [], cash: [], day: [] }, usdt: [], cash: [], day: [], trades: [], pend: [], positions: [], prices: {}, cfg: structuredClone(DEF), bad: 0,
  ok: { trades: 0, positions: 0, usdt: 0, prices: 0, config: 0, cash: 0, day: 0 }, uform: null, cform: null, cTab: 'tw', homeOpen: false, loadErr: '', slow: false, cacheAt: 0,
  auto: {}, autoErr: {}, twErr: '', twAt: 0, hol: [], rt: {}, rtErr: {}, rtMsg: '', rtSkip: {}, busyQ: {}, liveBusy: false, filter: 'all', only: '', quoted: false, quotedTw: false, secD: { o: {}, t: {} }, snap: null, month: '', ctab: 'perp', pm: '', shown: 100, hist: newHist(), ty: {}, gv: '', gb: 'ledger', form: null, saving: false, back: 'pos', watch: '', rg: null, hp: {}, hpErr: {}, hpBusy: {}, lists: null, listBusy: false, listErr: {}, q: '', qm: '', twAnchor: null, twCashForm: null, prevTwAnchor: null };

const pad = (n) => String(n).padStart(2, '0');
const localNow = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const f = (x, d = 2, min = 0) => { const v = Math.abs(x) < 0.5 / 10 ** d ? 0 : x; return v.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: min }).replace('-', '−'); };
const fp = (x) => f(x, x >= 100 ? 2 : x >= 1 ? 4 : 8);
const sg = (x, d = 2, min = d) => (x > 0 ? '+' : '') + f(x, d, min);
const pct = (x) => sg(x * 100, 1) + '%';
// 圖示都是自己畫的線條
const IC = { bk: '<path d="M15 5l-7 7 7 7"/>', stat: '<path d="M12 3.5V12h8.5"/><path d="M19.8 15.5A8.5 8.5 0 1 1 8.5 4.3"/>', find: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>', home: '<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>', pos: '<path d="M4 6h16M4 12h16M4 18h10"/>', add: '<path d="M12 5v14M5 12h14"/>', closed: '<path d="M5 20V10M12 20V4M19 20v-7"/>', set: '<path d="M4 7h9M19 7h1M4 17h3M13 17h7"/><circle cx="16" cy="7" r="2.6"/><circle cx="10" cy="17" r="2.6"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', dn: '<path d="M5 9l7 7 7-7"/>', ck: '<path d="M5 12l5 5 9-10"/>', eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', sort: '<path d="M8 5v14M4.5 15.500L8 19l3.500-3.500M16 19V5M12.500 8.500L16 5l3.500 3.500"/>', grp: '<rect x="4" y="5" width="7" height="6" rx="1"/><rect x="13" y="5" width="7" height="6" rx="1"/><rect x="4" y="13" width="7" height="6" rx="1"/><rect x="13" y="13" width="7" height="6" rx="1"/>' };
const ic = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${IC[k]}</svg>`;
const hidden = () => store.get('hide') === '1'; // 總覽藏金額，只記在這支手機
const money = (x, c, sign) => { const s = sign ? sg(x, c === 'TWD' ? 0 : 2) : f(x, c === 'TWD' ? 0 : 2, c === 'TWD' ? 0 : 2); return c === 'TWD' ? s.replace(/^([+−]?)/, '$1NT$$') : s + ' U'; };
const cls = (x) => (x > 0 ? 'up' : x < 0 ? 'dn' : '');
const when = (t) => t ? t.slice(5, 16).replace('-', '/').replace('T', ' ') : '';
const MK = { tw: '台股', us: '美股代幣現貨', cr: '加密貨幣現貨' };
const clean = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9_.-]/g, '');
const loaded = () => Object.values(S.ok).every((v) => v === 2);
const store = { get: (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* 手機空間滿了就不留快取 */ } } };
// 點過的合約月份存在手機的 IndexedDB（空間比 localStorage 大很多），離線也能看
const idb = {
  run: (mode, fn) => new Promise((ok) => {
    try {
      const o = indexedDB.open('stock-app', 1);
      o.onupgradeneeded = () => o.result.createObjectStore('hist');
      o.onerror = () => ok(null);
      o.onsuccess = () => { try { const t = o.result.transaction('hist', mode), r = fn(t.objectStore('hist')); t.oncomplete = () => { o.result.close(); ok(r?.result ?? null); }; t.onerror = t.onabort = () => { o.result.close(); ok(null); }; } catch { o.result.close(); ok(null); } };
    } catch { ok(null); }
  }),
  get: (m) => idb.run('readonly', (s) => s.get(m)), set: (m, v) => idb.run('readwrite', (s) => s.put(v, m)), clear: () => idb.run('readwrite', (s) => s.clear())
};
// 持倉排序只記在這支手機
const SORT_N = { v: '市值', u: '損益', r: '損益%', p: '區間損益', s: '代號', t: '天數' };
const SORT_T = { v: ['市值小的在上面', '市值大的在上面'], u: ['虧最多的在上面', '賺最多的在上面'], p: ['這段時間虧最多的在上面', '這段時間賺最多的在上面'], r: ['報酬率最低的在上面', '報酬率最高的在上面'], s: ['代號由小到大', '代號由大到小'], t: ['持有最久的在上面', '最近才買的在上面'] };
const GRP_N = { '': '不分組', sec: '依類股', tag: '依標籤' };
const getSort = () => { const [k, d] = store.get('sort').split(':'); return Core.SORTS[k] ? { k, d: d === 'desc' ? 'desc' : 'asc' } : { k: '', d: '' }; };
const lr = (v, mx) => `<div class="db" aria-hidden="true"><span>${v < 0 ? `<i style="width:${-v / mx * 100}%;background:var(--dn)"></i>` : ''}</span><span>${v > 0 ? `<i style="width:${v / mx * 100}%;background:var(--up)"></i>` : ''}</span></div>`;
// ---------- 本日、本週、本月、自訂（持倉與記帳共用） ----------
// 起點 = 開始日前一天的收盤價（加密與合約用台灣時間半夜 12 點），終點 = 現在，或結束日的收盤價
const VER = 'v20'; // 要和 sw.js 的版本一起改
const PER = { d: '本日', w: '本週', m: '本月', c: '自訂' }, LG = { mk: '商品', sec: '類股', tag: '標籤' };
const getPer = () => PER[store.get('per')] ? store.get('per') : 'd';
const getPper = () => PER[store.get('pper')] ? store.get('pper') : '';
const KIND_N = { tw: '台股', us: '美股代幣現貨', cr: '加密貨幣現貨', up: '合約', cp: '合約', day: '當沖損益' };
const natOf = (k) => kindOf(k) === 'tw' || kindOf(k) === 'day' ? 'TWD' : 'USDT', symK = (k) => k.slice(k.indexOf(':') + 1);
function span(per) {
  const t = localNow().slice(0, 10);
  if (per !== 'c') return { from: Core.periodStart(per, t), to: t };
  const [a, b] = store.get('rng').split('|'), ok = (d) => /^\d{4}-\d\d-\d\d$/.test(d || '');
  return ok(a) && ok(b) && a <= b ? { from: a, to: b > t ? t : b } : { from: Core.isoAdd(t, -29), to: t };
}
const dS = (d) => (d.slice(0, 4) === localNow().slice(0, 4) ? '' : d.slice(0, 4) + '/') + d.slice(5).replace('-', '/');
const spanT = (R) => R.from === R.to ? dS(R.from) : `${dS(R.from)}～${dS(R.to)}`;
// 現在每個部位的未實現損益（代號 = 報價代號）；沒報價是 null
function uNow(C) {
  const u = {}, put = (k, v) => { u[k] = v === null || u[k] === null ? null : (u[k] || 0) + v; };
  C.rows.forEach((r) => put(r.p.key, r.u)); C.open.forEach((o) => put(o.pr.key, o.m ? o.m.u : null));
  return u;
}
// ---- 過去的價格：S.hp[日期][代號] = 價格；null = 抓過但沒有。日期 = 那一天結束時 ----
const hpOf = (d, k) => S.hp[d]?.[k];
async function pool(list, n, fn) { const q = [...list]; await Promise.all(Array.from({ length: Math.min(n, q.length) }, async () => { while (q.length) await fn(q.shift()); })); }
async function klinePx(d, k) {
  const kind = kindOf(k), sym = symK(k), end = Date.parse(Core.isoAdd(d, 1) + 'T00:00:00+08:00') - 1, per = kind === 'up' || kind === 'cp';
  const url = (per ? 'https://fapi.binance.com/fapi/v1/klines' : 'https://data-api.binance.vision/api/v3/klines') + '?symbol=' + encodeURIComponent(per || /(USDT|USDC)$/.test(sym) ? sym : sym + 'USDT') + '&interval=1h&limit=1&endTime=' + end;
  for (let n = 0; n < 2; n++) try {
    const j = await timed(async (signal) => { const r = await fetch(url, { signal, credentials: 'omit' }); if (r.status === 400) return []; if (!r.ok) throw 0; return r.json(); }, 12000);
    // 最後一根離那天太遠（停止交易）就不能用
    const x = Array.isArray(j) && j[0], px = x && end - x[6] < 3 * 864e5 ? Number(x[4]) : 0; return px > 0 ? px : null;
  } catch { if (!n) await new Promise((ok) => setTimeout(ok, 1200)); }
  return undefined; // 連線失敗，之後可以再抓
}
// 試算表程式抓不到證交所時，手機直接問證交所（只有上市）
async function twseDay(d) {
  for (let n = 0, x = d; n < 12; n++, x = Core.isoAdd(x, -1)) {
    if ([0, 6].includes(new Date(x + 'T00:00:00Z').getUTCDay())) continue;
    const j = await timed(async (signal) => (await fetch(`https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=${x.replace(/-/g, '')}&type=ALLBUT0999&response=json`, { signal, credentials: 'omit' })).json(), 20000);
    const t = (j.tables || []).find((y) => y.fields?.includes('證券代號') && y.fields.includes('收盤價')); if (!t?.data?.length) continue;
    const a = t.fields.indexOf('證券代號'), b = t.fields.indexOf('收盤價'); return Object.fromEntries(t.data.map((r) => [String(r[a]).trim(), num(r[b])]));
  }
  return {};
}
function needHist(d, keys) {
  if (S.hpBusy[d] || !linked()) return;
  S.hpBusy[d] = (async () => {
    if (!S.hp[d]) { S.hp[d] = {}; const c = await idb.get('px:' + d); if (c) Object.assign(S.hp[d], c); }
    const H = S.hp[d], miss = keys.filter((k) => !(k in H) && !S.hpErr[d + k]), tw = miss.filter((k) => k.startsWith('tw:'));
    await Promise.all([
      pool(miss.filter((k) => !k.startsWith('tw:')), 8, async (k) => { const v = await klinePx(d, k); if (v === undefined) S.hpErr[d + k] = '連不上幣安'; else H[k] = v; }),
      tw.length && (async () => {
        let px = {}, er = {};
        try { const j = await call('twhist', { date: d, codes: tw.map((k) => k.slice(3)) }); px = j.px || {}; er = j.errors || {}; } catch (e) { er = { twse: e?.message === '不認得的動作' ? '試算表程式還是舊版' : why(e), tpex: 1 }; }
        if (er.twse) try { px = { ...await twseDay(d), ...px }; delete er.twse; } catch { /* 下面會標成沒抓到 */ }
        tw.forEach((k) => { const v = px[k.slice(3)]; if (v > 0) H[k] = v; else if (er.twse || er.tpex) S.hpErr[d + k] = '台股舊收盤價沒抓到'; else H[k] = null; });
      })()
    ]);
    const keep = Object.fromEntries(Object.entries(H).filter(([, v]) => v !== null)); if (Object.keys(keep).length) idb.set('px:' + d, keep); // 抓到的才存，沒有的下次再試
    delete S.hpBusy[d]; rgMemo = {}; if (['home', 'pos', 'ledger', 'grp', 'stat'].includes(S.tab) && !dlg.open) refresh(); else if (dlg.open) S.redraw = true;
  })();
}
// ---- 一段期間每個標的的變化 ----
let rgMemo = {}, rgSig = [];
function ranged(C, per, R0) {
  const R = R0 || span(per), today = localNow().slice(0, 10), live = R.to === today, x = Core.isoAdd(R.from, -1);
  const sig = [S.trades, S.positions, S.hist.data, S.auto, S.rt, S.prices, S.hist.months]; if (sig.some((v, i) => v !== rgSig[i])) { rgMemo = {}; rgSig = sig; }
  const wait = [], past = [];
  for (let m = R.from.slice(0, 7); m <= today.slice(0, 7); m = Core.isoAdd(m + '-01', 32).slice(0, 7)) {
    if (!S.hist.months.some((y) => y.m === m)) continue;
    const d = S.hist.data[m]; if (!d) { wait.push(m); continue; }
    past.push(...d.list.filter((p) => !p.del && (p.sum ? p.t.slice(0, 10) >= R.from && p.t.slice(0, 10) <= R.to : p.fills[0] && p.fills.some((y) => y.t.slice(0, 10) <= R.to) && p.fills.some((y) => y.t.slice(0, 10) >= R.from))));
  }
  const pxNow = {}; C.rows.forEach((r) => { pxNow[r.key] = r.p.ok ? r.p.px : null; }); C.open.forEach((o) => { pxNow[o.pr.key] = o.pr.ok ? o.pr.px : null; });
  const key = [per, R.from, R.to, wait.join(), past.length, S.hist.months.map((m) => m.v).join('|').length, JSON.stringify(pxNow)].join('~'); if (rgMemo[key]) return rgMemo[key];
  const own = S.positions.filter((p) => !p.del && !Core.perp(p).error), o = { trades: S.trades, realized: C.sp.realized, own, past, from: R.from, to: R.to };
  // 需要的舊價格
  const k0 = Core.rangeKeys(o, x), k1 = live ? [] : Core.rangeKeys(o, R.to), lack = (d, l) => l.filter((k) => hpOf(d, k) === undefined && !S.hpErr[d + k]);
  const l0 = lack(x, k0), l1 = lack(R.to, k1), busy = !!(l0.length || l1.length || wait.length);
  if (l0.length) needHist(x, k0); if (l1.length) needHist(R.to, k1);
  // 沒有舊價格時，如果 app 在開始前記過未實現，而且這個代號只有一個部位，就用當時記的回推價格
  const snap = !R0 && per !== 'c' && S.snap?.[per]?.d === x ? S.snap[per].u : null, n0 = {};
  const H0 = snap ? [...Core.asOfSpot(S.trades, x).map((h) => ({ k: h.key, q: h.qty, c: h.cost, d: 1, tw: h.mk === 'tw' })), ...own.map((p) => ({ c: Core.asOfPerp(p, x), p })).filter((y) => y.c).map(({ c, p }) => ({ k: (p.mk === 'us' ? 'up:' : 'cp:') + p.sym, q: c.q, c: c.avg * c.q, d: c.dir }))] : [];
  H0.forEach((h) => { n0[h.k] = (n0[h.k] || 0) + 1; });
  const fromSnap = (k) => { const h = H0.find((y) => y.k === k); return !h || h.tw || n0[k] > 1 || snap[k] == null ? null : (h.c + h.d * snap[k]) / h.q; };
  o.px0 = (k) => hpOf(x, k) ?? fromSnap(k); o.px1 = (k) => live ? (pxNow[k] ?? null) : hpOf(R.to, k) ?? null;
  const items = Core.range(o), D = { ...R, x, live, items, by: new Map(items.map((i) => [i.id, i])), wait, busy, miss: busy ? [] : items.filter((i) => i.miss), loading: new Set([...l0, ...l1]) };
  if (wait.length) loadWait(D); else if (!busy) rgMemo[key] = D;
  return D;
}
// 缺的月份讀一次；讀失敗就停，畫面上會寫，不會一直重試
const loadWait = (L) => L.wait.forEach((m) => { if (!S.hist.busy[m] && !S.hist.err[m]) needMonth(m).then(() => refresh()); });
// 記帳用：已實現明細 R、每個代號的未實現變化 du
function ledger(C, per, R0) {
  const D = ranged(C, per, R0), end = D.to + 'T99', inR = (t) => t >= D.from && t <= end, R = [], du = {};
  C.sp.realized.filter((r) => inR(r.t)).forEach((r) => R.push({ t: r.t, k: r.mk + ':' + r.sym, name: r.name ? r.name + ' ' + r.sym : r.sym, what: r.kind === 'div' ? '現金股利' : '賣出 ' + f(r.qty, 8) + ' @ ' + fp(r.px), net: r.net }));
  C.parts.filter(({ e }) => inR(e.t)).forEach(({ p, c, e }) => R.push({ t: e.t, id: p.id, k: (p.mk === 'us' ? 'up:' : 'cp:') + p.sym, name: p.sym, what: (c.dir > 0 ? '做多' : '做空') + (e.last ? '平倉' : '部分平倉'), net: e.net }));
  for (const d of Object.values(S.hist.data)) d.list.filter((p) => !p.del).forEach((p) => { const c = Core.perp(p); if (inR(c.closeT)) R.push({ t: c.closeT, id: p.id, k: (p.mk === 'us' ? 'up:' : 'cp:') + p.sym, name: p.sym, what: c.sum ? '整月總額' : (c.dir > 0 ? '做多' : '做空') + '平倉', net: c.net }); });
  Core.dayTrades(S.day, D.from, D.to).list.forEach((e) => R.push({ t: e.t, k: 'day:day', name: '當沖損益', what: Core.num(e.net) >= 0 ? '當沖賺' : '當沖虧', net: Core.num(e.net) }));
  R.sort((a, b) => b.t.localeCompare(a.t));
  D.items.forEach((i) => { if (i.du !== null) du[i.k] = (du[i.k] || 0) + i.du; });
  return { ...D, R, du };
}
const grpKey = (k, by) => { const kind = kindOf(k); if (kind === 'day') return ['當沖損益']; if (by === 'mk') return [KIND_N[kind]]; const x = secOf(kind, symK(k)); return by === 'tag' ? (x.tags.length ? x.tags : ['沒有標籤']) : [x.n]; };
// 依商品、類股或標籤加總。金額分台幣和 USDT 兩堆，有 USDT 平均成本才合起來
function lgroups(L, by) {
  const G = new Map(), addTo = (g, k, f2, v) => { if (!G.has(g)) G.set(g, { g, r: { TWD: 0, USDT: 0 }, u: { TWD: 0, USDT: 0 }, n: 0, ks: new Set(), miss: new Set() }); const x = G.get(g); x[f2][natOf(k)] += v; x.ks.add(k); if (f2 === 'r') x.n++; };
  L.R.forEach((e) => grpKey(e.k, by).forEach((g) => addTo(g, e.k, 'r', e.net)));
  Object.entries(L.du).forEach(([k, v]) => { if (Math.abs(v) > 1e-9) grpKey(k, by).forEach((g) => addTo(g, k, 'u', v)); });
  // 這段期間有持有就要列出來，變化是 0 或缺價格也一樣
  L.items.forEach((i) => { if (i.held0 || i.held1) grpKey(i.k, by).forEach((g) => { addTo(g, i.k, 'u', 0); if (i.miss) G.get(g).miss.add(i.k); }); });
  return [...G.values()];
}
const lost = (g) => g.miss.size === g.ks.size && !g.n; // 整組都缺價格、也沒有已實現，就不能寫 0
// ---- 顯示幣別：最上面的切換，全部頁面共用。nat = 這筆金額原本的幣別；沒有 USDT 平均成本就沒辦法換，照原本的幣別顯示 ----
const curOf = () => S.cfg.cur === 'USDT' ? 'USDT' : 'TWD';
const curFor = (nat) => nat === curOf() || fx().ok ? curOf() : nat;
const cvt = (v, nat) => { if (v === null || v === undefined || curFor(nat) === nat) return v; const x = fx(); return nat === 'USDT' ? v * x.px : v / x.px; };
const shown = (v, nat, sign) => money(cvt(v, nat), curFor(nat), sign);
const uTxt = () => { const x = fx(); return x.ok ? `台幣和 U 用你換 U 的平均成本換算（1 U = ${f(x.px, 4)} 台幣），過去的金額也用同一個匯率。` : '還沒有 USDT 購買紀錄，沒辦法換算，所以金額用原本的幣別。'; };
// 三欄並排的地方比較窄，單位看最上面的切換就好；沒有匯率時 U 要留著，免得和台幣搞混
const noU = (h) => h.replace(/NT\$/g, '').replace(fx().ok ? / U\b/g : /$^/, '');
function paintTop() {
  const t = $('#top'); t.hidden = !linked(); if (t.hidden) return; const x = fx();
  t.innerHTML = `<div><span class="s">${x.ok ? `1 U = ${f(x.px, 4)} 台幣` : '還沒有換 U 的匯率'}</span>${seg('cur', [['TWD', '台幣'], ['USDT', 'U']], curOf(), '顯示幣別')}</div>`;
}
// 兩種幣別的金額：能換算就換成最上面選的幣別，不能就分開寫
function both(o, sign = 1) {
  const x = fx(), cur = curOf(), c0 = (v, c) => cls(Math.abs(v) < (c === 'TWD' ? 0.5 : 0.005) ? 0 : v);
  if (x.ok) { const v = cur === 'TWD' ? o.TWD + o.USDT * x.px : o.USDT + o.TWD / x.px; return { v, h: `<span class="${c0(v, cur)}">${money(v, cur, sign)}</span>` }; }
  const p = [['TWD', o.TWD], ['USDT', o.USDT]].filter(([c, v]) => Math.abs(v) >= (c === 'TWD' ? 0.5 : 0.005));
  if (!p.length) return { v: 0, h: money(0, cur, sign) };
  return { v: null, h: p.map(([c, v]) => `<span class="${cls(v)}">${money(v, c, sign)}</span>`).join('<span class="s">＋</span>') };
}
const sumR = (L) => L.R.reduce((a, e) => { a[natOf(e.k)] += e.net; return a; }, { TWD: 0, USDT: 0 });
const sumU = (L) => Object.entries(L.du).reduce((a, [k, v]) => { a[natOf(k)] += v; return a; }, { TWD: 0, USDT: 0 });
const addC = (a, b) => ({ TWD: a.TWD + b.TWD, USDT: a.USDT + b.USDT });
const baseText = (L) => `從 ${dS(L.x)} 收盤價算到${L.live ? '現在' : ' ' + dS(L.to) + ' 收盤價'}。加密貨幣與合約用台灣時間半夜 12 點的價格。`;
const nmOf = (i) => i.name || i.sym;
// 台股用的是哪個時間的價格：ks 裡還持有的台股，有幾檔不是今天的價格、為什麼
function twNote(L, ks) {
  const l = L.live ? L.items.filter((i) => i.held1 && i.k.startsWith('tw:') && ks.has(i.k)) : []; if (!l.length) return '';
  const t = localNow().slice(0, 10), p = l.map((i) => price('tw', symK(i.k))).filter((x) => x.ok), old = p.filter((x) => x.asOf < t), rt = p.filter((x) => x.rt).map((x) => x.rt), out = [];
  if (rt.length) out.push(`台股 ${rt.length} 檔用今天成交價，最近一筆 ${hm(Math.max(...rt))}`);
  if (old.length) { const d = [...new Set(old.map((x) => md(x.asOf)))].sort().join('、'), y = rtWhy(old.map((x) => x.key)); out.push(`台股 ${old.length} 檔用 ${d} 收盤價${y ? `（${y}）` : ''}${L.x >= old.map((x) => x.asOf).sort().at(-1) ? '，今天的變化先算 0' : ''}`); }
  return out.join('；');
}
const missText = (L) => {
  if (!L.miss.length) return '';
  const l0 = L.miss.filter((i) => i.miss === 'held0'), l1 = L.miss.filter((i) => i.miss === 'held1'), names = (l) => [...new Set(l.map(nmOf))], t = (l, d) => l.length ? `${names(l).slice(0, 8).join('、')}${names(l).length > 8 ? ` 等 ${names(l).length} 個` : ''} 沒有${d}的價格` : '';
  const err = Object.keys(S.hpErr).some((k) => k.startsWith(L.x) || k.startsWith(L.to));
  return `<div class="s">${esc([t(l0, ` ${dS(L.x)} `), t(l1, L.live ? '現在' : ` ${dS(L.to)} `)].filter(Boolean).join('；'))}，未實現的變化沒有算進去。${err ? ' <button class="lnk s" data-a="hpRetry" style="min-height:32px">重新抓價格</button>' : ''}</div>`;
};
const waitErr = (L) => L.wait.some((m) => S.hist.err[m]);
const busyT = (L) => L.wait.length ? (waitErr(L) ? '合約明細沒讀到' : '讀取中…') : L.busy ? '抓舊價格中…' : '';
const rngBtn = (per, which) => per === 'c' ? `<button class="pick" data-a="${which}" data-v="c">${spanT(span('c'))}　更改日期</button>` : '';
function ledgerCard(C) {
  const per = getPer(), L = ledger(C, per), r = sumR(L), u = sumU(L), hd = hidden(), star = '＊＊＊＊', b = busyT(L), wr = L.wait.length ? b : '';
  return `<h2>損益記帳</h2><div class="col" style="gap:8px">${seg('per', Object.entries(PER), per, '期間')}${rngBtn(per, 'per')}</div><button class="card" style="gap:8px;border:0;text-align:left" data-a="tab" data-v="ledger">
<span class="row" style="width:100%"><span class="s">已實現（${L.R.length} 筆）</span><span class="b">${hd ? star : wr || both(r, 1).h}</span></span>
<span class="row" style="width:100%"><span class="s">未實現的變化</span><span class="b">${hd ? star : b || both(u, 1).h}</span></span>
<span class="row" style="width:100%;border-top:1px solid var(--line);padding-top:8px"><span>合計</span><span class="b" style="font-size:19px">${hd ? star : b || both(addC(r, u), 1).h}</span></span>
<span class="s">${baseText(L)}${L.miss.length ? ` ${L.miss.length} 個缺價格，沒有算進未實現。` : ''}</span><span class="lnk" style="min-height:24px">看明細、依類股分組 ›</span></button>`;
}
function ledgerPage() {
  const C = calc(), per = getPer(), by = LG[store.get('lgrp')] ? store.get('lgrp') : 'mk', L = ledger(C, per), r = sumR(L), u = sumU(L), b = busyT(L), wr = L.wait.length ? b : '';
  const G = lgroups(L, by).map((g) => ({ ...g, t: both(addC(g.r, g.u), 1) })).sort((a, z) => (a.g === '未分類' || a.g === '沒有標籤') - (z.g === '未分類' || z.g === '沒有標籤') || (z.t.v ?? 0) - (a.t.v ?? 0)), gmx = Math.max(...G.map((g) => Math.abs(g.t.v ?? 0)), 1e-9);
  let o = head('損益記帳', `<span class="hs">${spanT(L)}</span>`) + `<main>${notices(C)}<button class="lnk" style="text-align:left" data-a="tab" data-v="home">‹ 總覽</button><div class="col" style="gap:8px">${seg('per', Object.entries(PER), per, '期間')}${rngBtn(per, 'per')}</div>`;
  o += `<div class="card" style="gap:6px"><div class="row"><span>已實現</span><b>${wr || both(r, 1).h}</b></div><div class="row"><span>未實現的變化</span><b>${b || both(u, 1).h}</b></div><div class="row" style="border-top:1px solid var(--line);padding-top:8px"><span>合計</span><b style="font-size:19px">${b || both(addC(r, u), 1).h}</b></div><span class="s">${baseText(L)}</span>${missText(L)}</div>`;
  if (L.wait.length) o += `<div class="warn">正在讀取 ${L.wait.length > 3 ? L.wait.length + ' 個月' : L.wait.join('、')}的合約明細…${L.wait.map((m) => S.hist.err[m] ? `<span>${esc(m)} 沒有讀到：${esc(S.hist.err[m])}</span>` : '').join('')}</div>`;
  o += `<h2>分組</h2>${seg('lgrp', Object.entries(LG), by, '分組')}<div>${G.map((g) => `<button class="item" data-a="grpIn" data-v="${esc(by + '|' + g.g)}"><span class="row"><span class="b">${esc(g.g)} <span class="s">${g.ks.size} 個標的 ›</span></span><span class="b">${lost(g) ? '缺價格' : g.t.h}</span></span>${g.t.v === null || lost(g) ? '' : lr(g.t.v, gmx)}<span class="row s"><span>已實現 ${g.n} 筆 ${both(g.r, 1).h}</span><span>未實現變化 ${g.miss.size === g.ks.size ? '缺價格' : both(g.u, 1).h}</span></span>${b ? '' : [g.miss.size ? `${g.miss.size} 檔缺價格，沒有算進去` : '', twNote(L, g.ks)].filter(Boolean).map((t) => `<span class="s">${esc(t)}</span>`).join('')}</button>`).join('') || '<div class="s">這段期間沒有持倉，也沒有損益。</div>'}</div>`;
  if (by === 'tag') o += '<div class="s">同一檔有好幾個標籤時，每個標籤都會算一次，所以各組加起來可能比合計多。</div>';
  o += `<h2>已實現明細</h2><div>${L.R.slice(0, S.shown).map(entryRow).join('') || '<div class="s">這段期間沒有賣出、股利或平倉。</div>'}</div>`;
  if (L.R.length > S.shown) o += `<button class="btn" data-a="more">再顯示 100 筆（還有 ${f(L.R.length - S.shown, 0)} 筆）</button>`;
  return o + '<div class="s">已實現：賣出、股利、合約平倉、當沖損益的淨損益（已扣手續費與稅），日期照成交時間。當沖損益是扣掉手續費和稅後直接記的結果，自成一類，不算進合約筆數與勝率，也不算投入本金。合約部分平倉當天就算，資金費等平完再算。未實現的變化：終點的未實現損益減掉起點的，新買的從買進價算，賣掉的算到 0（賺賠已經在已實現）。台股除息或分割後股價會下降，有記現金股利的會加在已實現，分割要記「數量調整」才會對。一週從星期一開始。</div></main>';
}
const entryRow = (e) => { const kind = kindOf(e.k); const tail = kind === 'day' ? KIND_N[kind] : `${esc(KIND_N[kind])}・${esc(secOf(kind, symK(e.k)).n)}`; const inner = `<span><span class="b">${esc(e.name)}</span><br><span class="s">${when(e.t)}　${esc(e.what)}　${tail}</span></span><span class="b ${cls(e.net)}" style="flex:none">${shown(e.net, natOf(e.k), 1)}</span>`; return kind === 'day' ? `<div class="row item" style="cursor:default">${inner}</div>` : `<button class="row item" ${e.id ? `data-a="detail" data-v="${esc(e.id)}"` : `data-a="hold" data-v="${esc(e.k)}"`}>${inner}</button>`; };
// ---- 點進去看裡面有什麼 ----
const fullName = (k, L) => { const i = L?.items.find((y) => y.k === k && y.name) || S.trades.findLast((t) => t.mk + ':' + t.sym === k && t.name); return i?.name || ''; };
function memRow(k, name, right, sub) { const s = symK(k); return `<button type="button" class="row item" data-a="symIn" data-v="${esc(k)}"><span><b>${esc(name || s)}</b>${name ? ` <span class="s">${esc(s)}</span>` : ''} <span class="tag">${KIND_N[kindOf(k)]}</span><br><span class="s">${sub}</span></span><span class="r b" style="flex:none">${right}</span></button>`; }
// ---- 類別頁：一類、一個類股或一個標籤裡的每個部位，卡片和持倉頁一樣 ----
const perN = (per) => per === 'c' ? '期間' : PER[per];
const GS = { p: '期間損益', v: '市值', u: '累積損益', r: '報酬率', c: '漲跌幅' };
const getGs = () => { const [k, d] = store.get('gsort').split(':'); return GS[k] ? { k, d: d === 'asc' ? 'asc' : 'desc' } : { k: 'v', d: 'desc' }; };
function openGrp(v) { if (S.tab !== 'grp') S.gb = { t: S.tab, y: scrollY }; S.gv = v; if (dlg.open) dlg.close(); S.tab = 'grp'; render(); scrollTo(0, 0); }
// 卡片前三格：這段期間賺賠、累積損益、報酬率
function grpCells({ X, per }, id, nat, H, u, d, miss, rr) {
  const i = X.by.get(id); let v;
  if (X.wait.length) v = '…'; else if (!i) v = '還沒買'; else if (i.miss) v = X.loading.has(i.k) || X.busy ? '…' : '缺價格';
  else v = `<span class="${cls(i.all)}">${H(sg(cvt(i.all, nat), d))}</span>`;
  return [[perN(per) + '損益' + (i && !i.miss && i.base > 0 && !X.wait.length ? ' ' + pct(i.all / i.base) : ''), v], ['累積損益', u === null ? missN(miss) : `<span class="${cls(u)}">${H(sg(u, d))}</span>`], ['報酬率', rr === null ? (u === null ? '—' : '成本 0') : `<span class="${cls(rr)}">${pct(rr)}</span>`]];
}
// 台股殖利率（資料由試算表程式向 Yahoo 抓，一天一次）
function yieldCells(sym, px) {
  const T = S.ty, dv = T.dv?.[sym], y = +localNow().slice(0, 4);
  if (!dv) { const t = T.er?.[sym] ? '沒抓到' : '…'; return [['當年殖利率', t], ['平均殖利率', t], [`${y} 每股股利`, t]]; }
  const Y = Core.yields(dv, px, localNow().slice(0, 10), T.first[sym]), p = (v) => v === null ? '—' : f(v * 100, 2, 2) + '%';
  return [['當年殖利率', p(Y.yr)], [Y.n && Y.n < 5 ? `${Y.n} 年平均殖利率` : '平均殖利率', p(Y.avg)], [`${y} 每股股利`, f(Y.cash, 2, 2)]];
}
function grpPage() {
  const C = calc(), per = getPer(), v = S.gv, at = v.indexOf('|'), by = v.slice(0, at), g = v.slice(at + 1), L = ledger(C, per), G = lgroups(L, by), x = G.find((y) => y.g === g), b = busyT(L), z = getGs();
  const mine = (k) => grpKey(k, by).includes(g), rows = C.rows.filter((r) => mine(r.key)), open = C.open.filter((o) => mine(o.pr.key)), ids = new Set([...rows.map((r) => r.key), ...open.map((o) => 'p:' + o.p.id)]);
  const ord = by === 'mk' ? Object.values(MK).concat('合約') : [], names = [...new Set([...G.map((y) => y.g), g])].sort((a, c) => by === 'mk' ? ord.indexOf(a) - ord.indexOf(c) : (/^(未分類|沒有標籤)$/.test(a) - /^(未分類|沒有標籤)$/.test(c)) || a.localeCompare(c, 'zh-Hant'));
  let o = `<header class="bk"><button class="bkb" data-a="back" aria-label="回上一頁">${ic('bk')}</button><h1>${esc(g)}</h1><span class="hs">${spanT(L)}</span></header><main>${notices(C)}${names.length > 1 ? tabs('grpTo', names.map((n) => [esc(by + '|' + n), esc(n)]), esc(v), LG[by]) : ''}<div class="col" style="gap:8px">${seg('per', Object.entries(PER), per, '期間')}${rngBtn(per, 'per')}</div>`;
  // 上面三欄：期間損益、累積損益、市值／成本
  const its = L.items.filter((i) => mine(i.k)), base = its.reduce((a, i) => { if (!i.miss) a[natOf(i.k)] += i.base; return a; }, { TWD: 0, USDT: 0 }), P = x ? addC(x.r, x.u) : { TWD: 0, USDT: 0 };
  const sum = (k1, k2) => { const t = { TWD: 0, USDT: 0 }; rows.forEach((r) => { if (r.u !== null) t[r.mk === 'tw' ? 'TWD' : 'USDT'] += k1(r); }); open.forEach((y) => { if (y.m) t.USDT += k2(y); }); return t; };
  const U = sum((r) => r.u, (y) => y.m.u), V = sum((r) => r.val, (y) => y.m.equity), K = sum((r) => r.cost, (y) => y.c.margin), nat = rows.some((r) => r.mk === 'tw') || its.some((i) => natOf(i.k) === 'TWD') ? (open.length || rows.some((r) => r.mk !== 'tw') || its.some((i) => natOf(i.k) !== 'TWD') ? '' : 'TWD') : 'USDT';
  // 沒有匯率又只有一種幣別，就用原本的幣別
  const show = (t, s) => nat && !fx().ok ? { v: t[nat], h: `<span class="${s ? cls(t[nat]) : ''}">${money(t[nat], nat, s)}</span>` } : both(t, s), rate = (a, c) => { const p = show(a).v, q = show(c).v; return p !== null && q > 0 ? `<small class="${cls(p)}">${pct(p / q)}</small>` : '<small>&nbsp;</small>'; }, cut = noU;
  const bad = rows.filter((r) => r.u === null).length + open.filter((y) => !y.m).length, all = rows.length + open.length;
  o += `<div class="sum stick"><div><span class="s">${perN(per)}損益</span><b>${b ? '…' : x && lost(x) ? '缺價格' : cut(show(P, 1).h)}</b>${b || (x && lost(x)) ? '<small>&nbsp;</small>' : rate(P, base)}</div><div><span class="s">累積損益</span><b>${all && bad === all ? '缺報價' : cut(show(U, 1).h)}</b>${rate(U, K)}</div><div><span class="s">${open.length && !rows.length ? '權益／保證金' : '市值／成本'}</span><b>${all && bad === all ? '缺報價' : cut(show(V).h).replace(/class="[^"]*"/g, '')}</b><small class="s">${cut(show(K).h).replace(/class="[^"]*"/g, '')}</small></div></div>`;
  if (b) o += `<div class="s">${b}</div>`;
  if (bad) o += `<div class="miss gaps" role="alert"><b>${bad} 個部位缺報價，上面的累積損益和市值沒有算進去。</b></div>`;
  const tw = rows.filter((r) => r.mk === 'tw').map((r) => r.sym); if (tw.length) needTy(tw);
  // 卡片
  const D = per === 'd' ? L : ranged(C, 'd'), cv = (n, c) => n === null || n === undefined ? null : both({ TWD: 0, USDT: 0, [c]: n }).v ?? n;
  const it = [...rows.map((r) => { const c = natOf(r.key), px = r.p.ok ? r.p.px : null, T = todayOf(D, r.key, r.p.key, px); return { p: cv(L.by.get(r.key)?.all, c), v: cv(r.val, c), u: cv(r.u, c), r: r.u === null || !(r.cost > 0) ? null : r.u / r.cost, c: T.ch === null ? null : T.ch / T.p0, h: () => spotCard(r, { D, g: { X: L, per } }) }; }),
    ...open.map((y) => { const px = y.pr.ok ? y.pr.px : null, T = todayOf(D, 'p:' + y.p.id, y.pr.key, px); return { p: cv(L.by.get('p:' + y.p.id)?.all, 'USDT'), v: cv(y.m?.equity, 'USDT'), u: cv(y.m?.u, 'USDT'), r: y.m ? (y.p.noLev ? y.m.u / (y.c.avg * y.c.q) : y.m.roi) : null, c: T.ch === null ? null : T.ch / T.p0, h: () => perpCard(y, { D, g: { X: L, per } }) }; })]
    .sort((a, c) => (a[z.k] === null) - (c[z.k] === null) || (z.d === 'desc' ? c[z.k] - a[z.k] : a[z.k] - c[z.k]));
  if (it.length > 1) o += `<div class="fl" role="group" aria-label="排序">${Object.entries(GS).map(([k, n]) => `<button data-a="gs" data-v="${k}" aria-pressed="${z.k === k}">${k === 'p' ? perN(per) + '損益' : n}${z.k === k ? (z.d === 'desc' ? ' ↓' : ' ↑') : ''}</button>`).join('')}</div>`;
  o += `<div>${it.map((y) => y.h()).join('') || '<div class="card"><span class="s">現在沒有持有。</span></div>'}</div>`;
  // 這段期間有損益、但現在沒有持有的
  const gone = its.filter((i) => !ids.has(i.id) && (i.miss || i.held0 || i.held1 || Math.abs(i.r) > 1e-9)).sort((a, c) => (cv(c.all, natOf(c.k)) ?? 0) - (cv(a.all, natOf(a.k)) ?? 0));
  if (gone.length) o += `<h2>這段期間賣光或平倉的 <span class="s">${gone.length} 個</span></h2><div>${gone.slice(0, 200).map((i) => { const c = natOf(i.k), pid = i.id.startsWith('p:'), h = memRow(i.k, i.name, i.all === null ? (L.busy ? '…' : '缺價格') : `<span class="${cls(i.all)}">${shown(i.all, c, 1)}</span>`, `已實現 ${shown(i.r, c, 1)}`); return pid ? h.replace(/data-a="symIn" data-v="[^"]*"/, `data-a="detail" data-v="${esc(i.id.slice(2))}"`) : h; }).join('')}</div>`;
  if (!b) o += missText({ ...L, miss: L.miss.filter((i) => mine(i.k)) }) + [twNote(L, new Set(its.map((i) => i.k)))].filter(Boolean).map((t) => `<div class="s">${esc(t)}</div>`).join('');
  o += `<div class="s">${baseText(L)}${perN(per)}損益包含這段期間的已實現。累積損益是現在持有的部分從買進到現在，和持倉頁同一個數字。${uTxt()}</div>`;
  if (tw.length) { const er = tw.filter((c) => S.ty.er?.[c]); o += `<div class="s">當年殖利率＝今年到今天已除息的現金股利 ÷ 現價。平均殖利率＝前 5 個完整年度平均每年現金股利 ÷ 現價，上市不滿 5 年就用有的年度。只算現金股利，資料來自 Yahoo 股市。${er.length ? `<br>${er.length} 檔沒抓到：${esc([...new Set(er.map((c) => S.ty.er[c]))].join('、'))}。<button class="lnk s" data-a="tyRetry" style="min-height:32px">再抓一次</button>` : ''}</div>`; }
  return o + '</main>';
}
// ---- 一年份的收盤價與股利：台股走試算表程式（Yahoo），美股代幣與加密由手機問幣安。每天抓一次，存在手機 ----
let tyBusy = null;
async function loadTy(ks) {
  const day = localNow().slice(0, 10), z = () => ({ day, px: {}, dv: {}, first: {}, er: {} });
  if (S.ty.day !== day) { const c = await idb.get('ty'); S.ty = c?.day === day ? { ...z(), ...c, er: {} } : z(); }
  const T = S.ty, lack = ks.filter((k) => !T.px[k] && !T.er[k.startsWith('tw:') ? symK(k) : k]), tw = lack.filter((k) => k.startsWith('tw:')).map(symK), cr = lack.filter((k) => !k.startsWith('tw:'));
  if (!lack.length) return false;
  await Promise.all([
    (async () => {
      for (let i = 0; i < tw.length; i += 20) {
        const part = tw.slice(i, i + 20), ok = part.filter((c) => /^[0-9A-Z]{4,7}$/.test(c)); part.forEach((c) => { if (!ok.includes(c)) T.er[c] = '代號查不到'; }); if (!ok.length) continue;
        try { const j = await call('twyear', { codes: ok }); ok.forEach((c) => { if (j.px?.[c]) { T.px['tw:' + c] = j.px[c]; T.dv[c] = j.dv?.[c] || []; T.first[c] = j.first?.[c] || ''; } else T.er[c] = j.errors?.[c] || '沒有資料'; }); }
        catch (e) { const m = e?.message === '不認得的動作' ? '試算表程式還是舊版' : why(e); ok.forEach((c) => { T.er[c] = m; }); }
      }
    })(),
    pool(cr, 6, async (k) => {
      const sym = symK(k), q = /(USDT|USDC)$/.test(sym) ? sym : sym + 'USDT';
      for (let n = 0; n < 2; n++) try {
        const j = await timed(async (signal) => { const r = await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${encodeURIComponent(q)}&interval=1d&timeZone=8&limit=375`, { signal, credentials: 'omit' }); if (r.status === 400) return []; if (!r.ok) throw 0; return r.json(); }, 15000);
        if (!Array.isArray(j) || !j.length) T.er[k] = '幣安現貨沒有這個標的'; else T.px[k] = Object.fromEntries(j.map((x) => [new Date(x[0] + 288e5).toISOString().slice(0, 10), Number(x[4])]).filter(([d]) => d < day)); return;
      } catch { if (!n) await new Promise((ok) => setTimeout(ok, 1200)); }
      T.er[k] = '連不上幣安';
    })
  ]);
  idb.set('ty', { day, px: T.px, dv: T.dv, first: T.first }); return true;
}
// 還有缺的就去抓，抓完重畫。回傳 true = 還在抓
function needTy(list) {
  const ks = list.map((k) => k.includes(':') ? k : 'tw:' + k), day = localNow().slice(0, 10), T = S.ty;
  if (T.day === day && ks.every((k) => T.px[k] || T.er[k.startsWith('tw:') ? symK(k) : k])) return false;
  if (!linked()) return false;
  if (!tyBusy) tyBusy = loadTy(ks).catch(() => {}).then(() => { tyBusy = null; if (dlg.open) S.redraw = true; else if (['grp', 'stat'].includes(S.tab)) refresh(); });
  return true;
}
// 一個標的：股票與現貨直接看全部交易；合約列出持有中的和這段期間平掉的
function symDlg(k) {
  if (!/^(up|cp):/.test(k)) return holdDlg(k);
  const C = calc(), L = ledger(C, getPer()), op = C.open.filter((o) => o.pr.key === k), R = L.R.filter((e) => e.k === k);
  if (op.length === 1 && !R.length) return detailDlg(op[0].p.id);
  sheet(esc(symK(k)), `${op.length ? `<div><b>持有中</b>${op.map((o) => `<button type="button" class="row item" data-a="detail" data-v="${esc(o.p.id)}"><span>${o.c.dir > 0 ? '做多' : '做空'}　${levTxt(o.p)}<br><span class="s">均價 ${fp(o.c.avg)}　數量 ${f(o.c.q, 8)}</span></span><b class="${cls(o.m?.u)}">${o.m ? shown(o.m.u, 'USDT', 1) : '缺報價'}</b></button>`).join('')}</div>` : ''}${R.length ? `<div><b>${spanT(L)} 平倉 ${R.length} 筆</b>${R.slice(0, 200).map(entryRow).join('')}</div>` : ''}`);
}
// ---- 持倉頁：每個部位這段時間的變化 ----
const heldIn = (X, C) => { const ids = new Set([...C.rows.map((r) => r.key), ...C.open.map((o) => 'p:' + o.p.id)]); return X.items.filter((i) => ids.has(i.id)); };
function rangeSum(X, per, C) {
  const l = heldIn(X, C), b = busyT(X), t = l.reduce((a, i) => { if (i.all !== null) a[natOf(i.k)] += i.all; return a; }, { TWD: 0, USDT: 0 }), base = l.reduce((a, i) => { if (i.all !== null) a[natOf(i.k)] += i.base; return a; }, { TWD: 0, USDT: 0 }), v = both(t).v, w = both(base).v;
  return `${rngBtn(per, 'pper')}<div class="card" style="gap:4px"><div class="row"><span>${PER[per]}，現在持有的部位</span><b style="font-size:19px">${b || both(t, 1).h}</b></div><div class="row s"><span style="min-width:0">${baseText(X)}</span>${b || v === null || !(w > 0) ? '' : `<b class="${cls(v)}" style="flex:none">${pct(v / w)}</b>`}</div>${missText({ ...X, miss: X.miss.filter((i) => l.includes(i)) })}</div>`;
}
function rangeLine(X, id, per) {
  const i = X.by.get(id), n = per === 'c' ? spanT(X) : PER[per]; let v;
  if (X.wait.length) v = busyT(X); else if (!i) v = '這段時間還沒買'; else if (i.miss) v = X.loading.has(i.k) || X.busy ? '抓舊價格中…' : `缺${i.miss === 'held0' ? ' ' + dS(X.x) + ' ' : X.live ? '現在' : ' ' + dS(X.to) + ' '}的價格`;
  else { const c = natOf(i.k); v = `<span class="${cls(i.all)}">${shown(i.all, c, 1)}${i.base > 0 ? `（${pct(i.all / i.base)}）` : ''}</span>`; }
  return `<div class="rl"><span>${n}${i && !i.held0 && !i.miss ? '，期間內買進' : ''}</span><b>${v}</b></div>`;
}
// ---- 自訂日期 ----
function rangeDlg(which) {
  const R = span('c'), t = localNow().slice(0, 10);
  openDlg(`<form data-submit="range" data-for="${which}"><h2 style="font-size:18px">自訂日期</h2><div class="qk">${[['7', '近 7 天'], ['30', '近 30 天'], ['90', '近 90 天'], ['y', '今年']].map(([v, n]) => `<button type="button" data-a="rq" data-v="${v}">${n}</button>`).join('')}</div><div class="g2"><label>開始日<input type="date" name="a" max="${t}" value="${R.from}" required></label><label>結束日<input type="date" name="b" max="${t}" value="${R.to}" required></label></div><div class="s">開始日和結束日都算在內。日期越早，要讀的合約明細和舊價格越多，第一次會比較久。</div><div class="s" id="dErr" role="alert"></div>${rowbtn('套用')}</form>`);
}
function rangeQuick(v) { const t = localNow().slice(0, 10), fm = $('form[data-submit=range]', dlg); fm.elements.a.value = v === 'y' ? t.slice(0, 4) + '-01-01' : Core.isoAdd(t, 1 - v); fm.elements.b.value = t; }
// 每次報價更新完，存一次未實現快照（15 分鐘最多一次，換日時一定存），給本日、本週、本月比較用
let snapAt = 0;
function snapTick() {
  if (!loaded() || !S.quoted || Date.now() - snapAt < 60e3) return;
  const s = { at: Date.now(), d: localNow().slice(0, 10), u: Object.fromEntries(Object.entries(uNow(calc())).map(([k, v]) => [k, v === null ? null : +v.toFixed(4)])) };
  const { rolled } = Core.snapRoll(S.snap, s);
  if (!rolled && S.snap?.last && s.at - S.snap.last.at < 15 * 60e3) return;
  snapAt = Date.now();
  write('config/snap', (cur) => Core.snapRoll(cur, s).doc).then(() => { if (['home', 'ledger', 'grp'].includes(S.tab)) refresh(); }).catch(() => { snapAt = 0; });
}
// ---------- 類股設定 ----------
function secDlg(v) {
  const i = v.indexOf(':'), kind = v.slice(0, i), sym = v.slice(i + 1), x = secOf(kind, sym), def = Core.sectorOf(x.k, SECTORS, null);
  const all = [...new Set([...Object.values(SECTORS[x.k.slice(0, 2)] ? Object.keys(SECTORS[x.k.slice(0, 2)]) : []), ...Object.values(S.secD.o)])].sort((a, b) => a.localeCompare(b, 'zh-Hant'));
  openDlg(`<form data-submit="sec" data-k="${esc(x.k)}"><div><h2>${esc(sym)} 的類股</h2><div class="s">${esc(x.k.slice(3))} 的現貨和合約共用同一個設定，所有手機都會看到。</div></div>
<label>類股<select name="n"><option value="">${esc(def.n)}（${SRC[def.src]}）</option>${all.filter((n) => n !== def.n).map((n) => `<option ${x.src === 'own' && x.n === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}<option value="+">自己輸入…</option></select></label>
<label>自己輸入類股（上面選「自己輸入」才會用）<input name="own" maxlength="16" autocomplete="off" value="${x.src === 'own' && !all.includes(x.n) ? esc(x.n) : ''}"></label>
<label>標籤（用逗號或空白分開，例如：資安 AI）<input name="tags" maxlength="80" autocomplete="off" value="${esc(x.tags.join(' '))}"></label>
<div class="s">標籤可以自己取，例如官方沒有的「資安」。到「持倉」選「依標籤」就會照標籤分組。</div><div class="s" id="dErr" role="alert"></div>${rowbtn('儲存')}</form>`);
}
// ---------- 類股與標籤 ----------
// 預設分類在 sectors.js（公開資料）；你自己改的類股和加的標籤存在試算表「設定」的 sectors，所有手機共用
const SRC = { own: '你自己選的', tw: '證交所／櫃買產業別', cr: '幣安分類', us: '預設類股', rule: '依代號判斷', '': '還沒有分類' };
const kindOf = (k) => k.split(':')[0];
const secOf = (kind, sym) => { const k = Core.secKey(kind, sym), d = S.secD; return { k, ...Core.sectorOf(k, SECTORS, d.o), tags: d.t?.[k] || [] }; };
const secLine = (kind, sym) => { const x = secOf(kind, sym); return `<div class="row" style="align-items:flex-start"><span><span class="s">類股</span><br><b>${esc(x.n)}</b> <span class="s">（${SRC[x.src]}）</span>${x.tags.length ? `<br><span class="s">標籤：${x.tags.map(esc).join('、')}</span>` : ''}</span><button type="button" class="lnk" data-a="sec" data-v="${esc(kind + ':' + sym)}">修改</button></div>`; };
// 分組：items 已排好順序，同一組維持原本順序；組依 val 合計由大到小，未分類放最後
function groups(items, keyOf, val) {
  const G = new Map();
  items.forEach((x) => { for (const g of keyOf(x)) { if (!G.has(g)) G.set(g, []); G.get(g).push(x); } });
  const tot = (l) => l.reduce((a, x) => a + (val(x) ?? 0), 0), last = (g) => g === '未分類' || g === '沒有標籤';
  return [...G.entries()].map(([g, l]) => ({ g, l, v: tot(l) })).sort((a, b) => last(a.g) - last(b.g) || b.v - a.v || a.g.localeCompare(b.g));
}
const grpKeys = (kind, sym) => { const x = secOf(kind, sym); return S.grp === 'tag' ? (x.tags.length ? x.tags : ['沒有標籤']) : [x.n]; };
const getGrp = () => ['sec', 'tag'].includes(store.get('grp')) ? store.get('grp') : '';
const goodUrl = (u) => /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(u);
const linked = () => goodUrl(store.get('url')) && !!store.get('key');

// ---------- 報價：過期就回傳 ok:false，不參與計算 ----------
// kind: tw us cr（現貨） up cp（合約）。自動報價優先，抓不到才用手動輸入的
const md = (d) => d ? d.slice(5).replace('-', '/') : '';
function price(kind, sym) {
  const key = kind + ':' + sym, a = S.auto[key], m = S.prices[key];
  if (kind === 'tw') {
    const q = S.rt[key], st = q && !(a?.asOf >= q.d) ? Core.rtState(q, Date.now()) : ''; // 官方收盤價公布後就用官方的
    if (st) return { ok: true, key, px: q.px, asOf: q.d, rt: q.t, label: st === 'end' ? `今天 ${hm(q.t)} 最後成交，正式收盤價還沒公布` : `盤中 ${hm(q.t)} 成交` };
    if (a) { const r = Core.twFresh(a, Date.now(), S.hol); if (r.ok) return { ok: true, key, px: a.px, asOf: a.asOf, label: a.mk === 'esb' ? `興櫃 ${md(a.asOf)} ${r.live ? a.tm.slice(0, 2) + ':' + a.tm.slice(2, 4) + ' ' : ''}最後成交` : r.wait ? `證交所還沒公布今天收盤，用 ${md(a.asOf)} 收盤` : md(a.asOf) + ' 收盤' }; }
    const need = Core.lastClose('tw', new Date(), S.hol);
    if (m && m.asOf >= need) return { ok: true, key, px: m.px, asOf: m.asOf, label: '手動 ' + md(m.asOf) + ' 收盤' };
    const last = [a, m].filter(Boolean).sort((x, y) => y.asOf.localeCompare(x.asOf))[0];
    return { ok: false, key, px: last?.px, label: S.autoErr[key] || (last ? `已過期，${md(last.asOf)} 收盤（應有 ${md(need)}）` : S.twErr || '還沒有報價') };
  }
  if (a && Date.now() - a.at < OLD_LIVE) return { ok: true, key, px: a.px, label: '幣安 ' + clock(a.at) };
  if (m && Date.now() - m.at < 864e5) return { ok: true, key, px: m.px, label: '手動 ' + stamp(m.at) };
  return { ok: false, key, px: a?.px ?? m?.px, label: S.autoErr[key] || (a ? '幣安報價已過期（' + stamp(a.at) + '）' : m ? '已過期，手動 ' + stamp(m.at) : '還沒有報價') };
}
const hm = (ms) => { const m = Core.zone(new Date(ms), 'Asia/Taipei').m; return pad(Math.floor(m / 60)) + ':' + pad(m % 60); };
const clock = (ms) => { const d = new Date(ms); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const stamp = (ms) => { const d = new Date(ms); return `${d.getMonth() + 1}/${d.getDate()} ${clock(ms)}`; };
// 1 USDT 換多少台幣：用你買 USDT 的加權平均成本（不是市場匯率，所以不會過期）
function fx() {
  const b = Core.usdtBook(S.usdt);
  if (b.rate === null) return { ok: false, label: '還沒有 USDT 購買紀錄' };
  return { ok: true, px: b.rate, label: b.soldOut ? '已全部賣出，用最後的平均成本' : `平均成本，持有 ${f(b.qty, 2)} U`, book: b };
}

// 交易沒變就不重算（幾千筆時手機比較順）
let bookOf = null, bookVal = null;
const book = () => { if (bookOf !== S.trades) { bookVal = Core.spot(S.trades); bookOf = S.trades; } return bookVal; };
function calc() {
  const sp = book();
  const rows = sp.holdings.map((h) => { const p = price(h.mk, h.sym); const tw = p.ok && h.mk === 'tw' ? Core.twUnreal(h, p.px, Core.zone(new Date(), 'Asia/Taipei').d) : null; return { ...h, p, val: tw ? tw.v : p.ok ? p.px * h.qty : null, u: tw ? tw.u : p.ok ? p.px * h.qty - h.cost : null }; });
  const pos = S.positions.filter((p) => !p.del).map((p) => ({ p, c: Core.perp(p) }));
  const open = pos.filter((x) => !x.c.closed && x.c.q > 0).map((x) => { const pr = price(x.p.mk === 'us' ? 'up' : 'cp', x.p.sym); return { ...x, pr, m: pr.ok ? Core.mark(x.p, x.c, pr.px) : null }; });
  // parts：每一次平倉（含部分平倉）各一筆
  const parts = pos.flatMap((x) => Core.closes(x.p).map((e) => ({ ...x, e }))).sort((a, b) => b.e.t.localeCompare(a.e.t));
  return { sp, rows, open, parts, errs: [...sp.errors.map((e) => `${e.key.split(':')[1]}：${e.msg}`), ...pos.filter((x) => x.c.error).map((x) => `${x.p.sym}：${x.c.error}`)] };
}

// ---------- 畫面 ----------
const seg = (act, opts, cur, label) => `<div class="seg" role="group" aria-label="${label}">${opts.map(([v, n]) => `<button type="button" data-a="${act}" data-v="${v}" aria-pressed="${v === cur}">${n}</button>`).join('')}</div>`;
const tabs = (act, opts, cur, label) => seg(act, opts, cur, label).replace('class="seg"', 'class="tabs"');
const head = (t, r = '') => `<header><h1>${t}</h1>${r}</header>`;
function notices(C) {
  let o = S.newVer ? '<div class="warn">有新版的 app，存好手上的資料後<button class="lnk" style="color:inherit;text-align:left;text-decoration:underline" data-a="newVer">點這裡換新版</button></div>' : '';
  if (!loaded()) o += `<div class="warn" ${S.loadErr ? 'role="alert"' : ''}>${S.loadErr ? '沒有讀到試算表：' + esc(S.loadErr) : S.slow ? '試算表還沒回應，請稍等或檢查網路。' : '正在讀取試算表…'}${S.cacheAt ? `<span>畫面是 ${stamp(S.cacheAt)} 存在手機上的資料，可能不是最新的；讀到之前不能儲存。</span>` : ''}${S.loadErr ? '<button class="lnk" style="color:inherit;text-align:left;text-decoration:underline" data-a="reload">再試一次</button>' : ''}</div>`;
  if (S.bad) o += `<div class="warn" role="alert">試算表裡有 ${S.bad} 列資料讀不懂（可能被手動改過），沒有列入計算。請到試算表檢查「資料」那一欄。</div>`;
  if (C?.errs.length) o += `<div class="warn" role="alert"><b>這些記錄對不起來，沒有列入計算：</b>${C.errs.map((e) => `<span>${esc(e)}</span>`).join('')}</div>`;
  return o;
}
function home() {
  const C = calc(), x = fx(), cur = curOf(), hd = hidden();
  const G = [['tw', '台股', 'var(--c1)'], ['us', '美股代幣現貨', 'var(--c2)'], ['cr', '加密貨幣現貨', 'var(--c3)'], ['pp', '合約權益', 'var(--c4)']].map(([k, n, color]) => {
    const list = k === 'pp' ? C.open.map((o) => ({ v: o.m?.equity ?? null, u: o.m?.u ?? null, cost: o.c.margin })) : C.rows.filter((r) => r.mk === k).map((r) => ({ v: r.val, u: r.u, cost: r.cost }));
    const good = list.filter((i) => i.v !== null), nat = k === 'tw' ? 'TWD' : 'USDT', s = (key) => good.reduce((a, i) => a + i[key], 0);
    const cv = (v) => nat === cur ? v : x.ok ? (cur === 'TWD' ? v * x.px : v / x.px) : null;
    return { k, n, color, count: list.length, none: !good.length, miss: list.length - good.length, nat, raw: s('v'), v: cv(s('v')), u: cv(s('u')), cost: cv(s('cost')) };
  }).filter((g) => g.count);
  const usable = G.filter((g) => g.v !== null && !g.none), noFx = G.filter((g) => g.v === null && !g.none), sum = (k) => usable.reduce((a, g) => a + g[k], 0);
  const tot = sum('v'), u = sum('u'), cost = sum('cost'), miss = G.reduce((a, g) => a + g.miss, 0);
  const expo = C.open.reduce((a, o) => a + (o.m?.exposure || 0), 0), expoMiss = C.open.some((o) => !o.m);
  const mon = localNow().slice(0, 7), mc = monthAgg(C, mon), mnet = mc.net, noLev = C.open.filter((o) => o.p.noLev).length;
  const part = miss || noFx.length, L = ledger(C, 'd'), star = '＊＊＊＊', H = hd ? () => star : (v) => v, cards = homePos(C, L, H);
  const posFold = `<div class="card fold" style="gap:0"><button class="row" data-a="homeOpen" aria-expanded="${S.homeOpen}"><span><span class="b">全部部位</span><br><span class="s">${cards.length} 個・${hd ? star : (usable.length ? money(tot, cur) : '無法計算')}</span></span><span class="s">${S.homeOpen ? '收起 ⌃' : '展開 ›'}</span></button>${S.homeOpen ? `<div class="foldBody">${cards.map((y) => y.h()).join('') || '<div class="s">目前沒有持有部位。</div>'}<div class="s">點卡片看這檔的交易。金額照最上面選的幣別，現價和均價是原本的報價。合約的「成本」是保證金。</div></div>` : ''}</div>`;
  return `<header style="align-items:flex-start"><div class="col" style="gap:16px;flex:1"><div class="row"><h1>總覽</h1><span class="row" style="gap:6px"><button class="eye" data-a="tab" data-v="set" aria-label="設定">${ic('set')}</button></span></div>
<div><div class="hs" style="display:flex;align-items:center">持倉總值${part ? '（只算有報價的部分）' : ''}<button class="eye" data-a="hide" aria-label="${hd ? '顯示' : '隱藏'}金額" aria-pressed="${hd}">${ic('eye')}</button></div><div class="big">${hd ? '＊＊＊＊＊＊' : G.length ? (usable.length ? money(tot, cur) : '無法計算') : money(0, cur)}</div>
</div></div></header>
<main>${notices(C)}
${part ? `<div class="warn" role="alert">${miss ? `<span>${miss} 個部位沒有當期報價，沒有列入。</span><button class="lnk" style="color:inherit;text-align:left;text-decoration:underline" data-a="tab" data-v="pos">到持倉補上報價</button>` : ''}${noFx.length ? `<span>${noFx.map((g) => g.n).join('、')}需要 USDT 購買紀錄才能換算（${esc(x.label)}）。</span><button class="lnk" style="color:inherit;text-align:left;text-decoration:underline" data-a="tab" data-v="usdt">記 USDT 購買紀錄</button>` : ''}</div>` : ''}
${G.length ? homeTop(C, { tot, u, cost, cur, hd, ok: usable.length > 0, L }) : ''}
${capitalCard(H)}
${ledgerCard(C)}
${posFold}
${G.length ? `<h2>資產分布</h2>${tot > 0 ? `<div class="bar" aria-hidden="true">${usable.map((g) => `<i style="flex:${Math.max(g.v, 0)} 0 0;background:${g.color}"></i>`).join('')}</div>` : ''}
<div>${G.map((g) => `<button class="row item" data-a="dist" data-v="${g.k}"><span class="row"><i class="dot" style="background:${g.color}"></i><span><span class="b">${g.n}</span><br><span class="s">${g.k === 'pp' ? C.open.length + ' 個倉位・保證金 + 未實現損益' : g.count + ' 檔'}${g.miss ? `，${g.miss} 個缺報價` : ''}</span></span></span><span class="r"><span class="b">${g.none ? '缺報價' : hd ? '＊＊＊＊' : g.v === null ? money(g.raw, g.nat) : money(g.v, cur)}</span><br><span class="s">${g.none ? '' : g.v === null ? '缺匯率' : tot > 0 ? f(g.v / tot * 100, 1, 1) + '%' : ''} ›</span></span></button>`).join('')}</div>`
    : loaded() ? `<div class="card"><h2>還沒有任何交易</h2><div>按下方「記一筆」輸入第一筆，會存進你的 Google 試算表「庫存」。</div><button class="btn pri" data-a="tab" data-v="add">記第一筆</button></div>` : ''}
${noLev ? `<div class="s">${noLev} 個合約還沒有槓桿資料，先當 1 倍計算，保證金和合約權益會偏高。到「持倉」的明細填上槓桿就會修正。</div>` : ''}<div class="g2"><div class="card" style="gap:3px"><span class="s">合約曝險（名目）</span><span class="b" style="font-size:19px">${hd ? '＊＊＊＊' : C.open.length ? (expoMiss && !expo ? '缺報價' : shown(expo, 'USDT')) : shown(0, 'USDT')}</span><span class="s">${expoMiss ? '有部位缺報價' : '不計入總值'}</span></div>
<button class="card" style="gap:3px;border:0;text-align:left" data-a="month" data-v="${mon}"><span class="s">本月合約已實現</span><span class="b ${cls(mnet)}" style="font-size:19px">${hd ? '＊＊＊＊' : shown(mnet, 'USDT', 1)}</span><span class="s">平完 ${mc.n} 筆${mc.np ? `、部分 ${mc.np} 次` : ''}，看明細</span></button></div>
<div class="card" style="gap:4px"><div class="row"><span>報價</span><button class="lnk" data-a="live" ${S.liveBusy ? 'disabled' : ''}>${S.liveBusy ? '更新中…' : '全部更新'}</button></div><span class="s">${liveText()}</span>
</div>
<div class="s">總值只算持倉，不含閒置現金。${uTxt()}</div></main>`;
}
// ---------- 台股總賺賠（v20）：一律台幣，跟隱藏金額一起遮住 ----------
const decOf = (s) => { const v = String(s ?? '').replace(/[,，\s]/g, ''); return /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : null; };
const pct2 = (x) => sg(x * 100, 2) + '%';
const newTwCashForm = (open = false) => ({ open, t: localNow(), bank: '', pend: '', sign: 1 });
function twCashInfo(C) {
  const cap = Core.capital(S.cash, S.usdt), twRows = C.rows.filter((r) => r.mk === 'tw');
  const ready = S.quotedTw || twRows.some((r) => !!S.autoErr[r.p.key]);
  const rows = twRows.map((r) => ({ name: r.name, sym: r.sym, value: r.p.ok && r.u !== null ? r.cost + r.u : null, gap: gapOf(r.p) }));
  return Core.twPnl(S.twAnchor, S.trades, S.cash, S.day, rows, cap.twHas ? cap.tw : null, ready);
}
function twPnlHtml(H) {
  const P = twCashInfo(calc()), head = '<span class="s">台股總賺賠</span>';
  const lnk = (a, t) => `<button class="lnk s" style="min-height:32px;color:inherit;text-align:left;text-decoration:underline" data-a="${a}">${t}</button>`;
  if (P.reason === 'noPrincipal') return `<div class="cp" data-a="capTab" data-v="tw" style="cursor:pointer">${head}<div class="s">先記一筆放入</div>${lnk('twCashIn', '去記放入')}</div>`;
  if (P.reason === 'noAnchor') return `<div class="cp" data-a="capTab" data-v="tw" style="cursor:pointer">${head}<div class="s">先填台股現金，才能算總賺賠</div>${lnk('twCashOpen', '去填台股現金')}</div>`;
  if (P.reason === 'pending') return `<div class="cp" data-a="capTab" data-v="tw" style="cursor:pointer">${head}<div class="s">報價更新中</div></div>`;
  if (P.reason === 'missingPrice') {
    const names = P.missing.slice(0, 3).join('、') + (P.missing.length > 3 ? ` 等 ${P.missing.length} 檔` : '');
    return `<div class="cp" data-a="capTab" data-v="tw" style="cursor:pointer">${head}<div class="s">${P.missing.length} 檔缺報價，先不算：${esc(names)}</div>${lnk('twMiss', '到持倉台股補報價')}</div>`;
  }
  return `<div class="cp" data-a="capTab" data-v="tw" style="cursor:pointer">${head}<div class="row" style="align-items:baseline;gap:8px"><b class="${cls(P.pnl)}" style="font-size:22px">${H(money(P.pnl, 'TWD', 1))}</b>${P.rate === null ? '' : `<span class="b ${cls(P.pnl)}">${H(pct2(P.rate))}</span>`}</div>
<div class="s">${H(`股票 ${money(P.stock, 'TWD')} ＋ 現金 ${money(P.cash, 'TWD')} − 放入 ${money(P.principal, 'TWD')}`)}</div>
${P.negativeCash ? '<div class="warn" role="alert">現金變成負的，可能有交易或放入沒記到，請重填餘額</div>' : ''}</div>`;
}
// 總覽本金卡：一律台幣，跟隱藏金額一起遮住
function capitalCard(H) {
  const k = Core.capital(S.cash, S.usdt);
  return `<div class="card" style="gap:10px"><div class="row" style="align-items:flex-start"><span><span class="s">總投入本金</span><br><b style="font-size:24px">${H(money(k.total, 'TWD'))}</b></span>${k.extra > 0 ? `<span class="s r" style="flex:1">本金已全部拿回，另外多拿 ${H(money(k.extra, 'TWD'))}</span>` : ''}</div>
${twPnlHtml(H)}
<div class="g2" style="gap:8px"><div class="cp"><span class="s">台股本金</span><b>${H(money(k.tw, 'TWD'))}</b><span class="s">${H(`放入 ${money(k.twIn, 'TWD')}・拿出 ${money(k.twOut, 'TWD')}`)}</span></div>
<div class="cp"><span class="s">U 本金（花的台幣）</span><b>${H(money(k.u, 'TWD'))}</b><span class="s">${H(`剩 ${f(k.qty, 2)} U・平均成本 ${k.rate === null ? '—' : f(k.rate, 4) + ' TWD'}`)}</span></div></div>
<div class="g2" style="gap:8px"><button class="btn" data-a="capTab" data-v="tw">記台股資金進出</button><button class="btn" data-a="capTab" data-v="u">記買賣 U</button></div>
<div class="s">台股本金＝放入−拿出；U 本金＝買 U 付的台幣−賣 U 拿回的台幣。買 U 的台幣另外算，不進出台股本金；不含當沖損益。</div></div>`;
}
// 總覽最上面一排：今日損益、未實現損益、市值／成本
function homeTop(C, o) {
  const L = o.L || ledger(C, 'd'), b = busyT(L), t = both(addC(sumR(L), sumU(L)), 1), star = '＊＊＊＊';
  return `<div class="sum"><button data-a="dayL"><span class="s">今日損益</span><b>${o.hd ? star : b || noU(t.h)}</b><small class="s">看記帳 ›</small></button><div><span class="s">未實現損益</span><b class="${cls(o.u)}">${o.ok ? (o.hd ? star : noU(money(o.u, o.cur, 1))) : '—'}</b><small class="${cls(o.u)}">${o.hd ? star : o.ok && o.cost ? pct(o.u / o.cost) : '&nbsp;'}</small></div><div><span class="s">市值／成本</span><b>${o.ok ? (o.hd ? star : noU(money(o.tot, o.cur))) : '—'}</b><small class="s">${o.ok ? (o.hd ? star : noU(money(o.cost, o.cur))) : '&nbsp;'}</small></div></div>`;
}
function homePos(C, L, H) {
  const x = fx(), cur = curOf();
  const cv = (v, nat) => v === null || v === undefined ? null : nat === cur ? v : x.ok ? (cur === 'TWD' ? v * x.px : v / x.px) : null;
  return [...C.open.map((y) => ({ v: cv(y.m ? y.m.equity : null, 'USDT'), h: () => perpCard(y, { D: L, H }) })), ...C.rows.map((r) => ({ v: cv(r.val, r.mk === 'tw' ? 'TWD' : 'USDT'), h: () => spotCard(r, { D: L, H }) }))]
    .sort((a, z) => (a.v === null) - (z.v === null) || (z.v ?? 0) - (a.v ?? 0));
}
function liveText() {
  const ks = needed(), bk = ks.filter((k) => !k.startsWith('tw:')), b = bk.map((k) => S.auto[k]?.at).filter(Boolean), last = b.length ? Math.max(...b) : 0;
  const bt = !bk.length ? '目前沒有要抓的標的' : last ? stamp(last) + ' 更新，開著時每 30 秒更新' : '還沒抓到';
  const tt = !ks.some((k) => k.startsWith('tw:')) ? '目前沒有要抓的標的' : S.twErr ? esc(S.twErr) : S.twAt ? stamp(S.twAt) + ' 向證交所與櫃買確認' : '還沒抓到';
  return `幣安：${bt}<br>台股收盤：${tt}${ks.some((k) => k.startsWith('tw:')) ? '<br>台股盤中：' + esc(rtText()) : ''}`;
}
const kv = (a, b) => `<div><div class="s">${a}</div><div style="font-weight:500">${b}</div></div>`;
// 有些平台的檔案沒有槓桿和倉位模式，不能寫成 1 倍全倉
const levTxt = (p) => p.noLev ? '沒有槓桿資料' : `${p.mode === 'cross' ? '全倉' : '逐倉'} ${f(p.lev)}x`;
const missN = (gap) => gap ? '缺報價' : '讀取中';
// 合約卡片：盈虧在右上，六個數字兩排，按鈕在下面
const partNet = (p) => Core.closes(p).reduce((a, e) => a + e.net, 0);
const partLine = (p, c, H = (x) => x) => { const v = partNet(p); return `<div class="s">已平 ${f((c.oq - c.q) / c.oq * 100, 0)}%，已實現 <b class="${cls(v)}">${H(shown(v, 'USDT', 1))}</b>（已扣手續費）</div>`; };
// ---- 持倉卡片：上面名稱、現價、今天漲跌；下面六格；點一下展開這檔的交易 ----
// 缺報價：紅底標出來。剛打開、第一輪報價還沒抓完之前先不標，免得整頁閃紅
const gapOf = (pr) => !pr.ok && ((pr.key.startsWith('tw:') ? S.quotedTw : S.quoted) || !!S.autoErr[pr.key]);
const priceBtn = (pr, key) => `<button class="lnk s" style="color:var(--link);text-align:left" data-a="price" data-v="${esc(key)}">${esc(pr.label)}，${gapOf(pr) ? '補' : '改'}報價</button>`;
const cell = (a, b) => `<span><span class="s">${a}</span><b>${b}</b></span>`;
const md5 = (t) => t ? t.slice(5, 10).replace('-', '/') : '';
// 今天：價格比昨天收盤（加密與合約用台灣半夜 12 點）漲跌多少，這個部位今天賺賠多少（和記帳頁「本日」同一種算法）
function todayOf(D, id, key, px) {
  const it = D?.by.get(id), p0 = D ? hpOf(D.x, key) : undefined;
  return { all: it ? it.all : null, ch: px != null && p0 > 0 ? px - p0 : null, p0, wait: !!D && (D.busy || D.wait.length > 0) };
}
function cardTop(name, tag, sub, px, T, nat, H, noDay) {
  const d = curFor(nat) === 'TWD' ? 0 : 2, td = T.all === null ? (T.wait ? '…' : '—') : `<span class="${cls(T.all)}">${H(sg(cvt(T.all, nat), d))}</span>`;
  return `<span class="top"><span><b class="nm">${esc(name)}</b> <span class="tag">${tag}</span><br><span class="s">${esc(sub)}${noDay ? '' : `　今日 ${td}`}</span></span><span class="px"><b>${px == null ? '—' : fp(px)}</b>${T.ch === null ? `<span class="s">${px == null ? '' : T.wait ? '抓昨天收盤…' : '沒有昨天收盤'}</span>` : `<span class="${cls(T.ch)}">${sg(T.ch, T.p0 >= 100 ? 2 : 4)}　${pct(T.ch / T.p0)}</span>`}</span></span>`;
}
const cardBox = (id, miss, top, cells, extra, more) => `<div class="cd${miss ? ' miss' : ''}${S.exp.has(id) ? ' open' : ''}"><button class="ct" data-a="exp" data-v="${esc(id)}" aria-expanded="${S.exp.has(id)}">${top}<span class="cg">${cells.map(([a, b]) => cell(a, b)).join('')}</span></button>${extra}<div class="mo"><div>${more}</div></div></div>`;
const trRow = (a, b) => `<div class="tr"><span>${a}</span><span class="s">${b}</span></div>`;
// x = calc() 的 rows 一列；o = { D: 本日, H: 藏金額, extra: 卡片下面多加的字 }
function spotCard(r, o) {
  const k = r.mk, nat = k === 'tw' ? 'TWD' : 'USDT', d = curFor(nat) === 'TWD' ? 0 : 2, z = (v) => cvt(v, nat), H = o.H || ((x) => x), px = r.p.ok ? r.p.px : null, T = todayOf(o.D, r.key, r.p.key, px);
  const rr = r.u === null || !(r.cost > 0) ? null : r.u / r.cost, miss = gapOf(r.p);
  const cells = o.g ? [...grpCells(o.g, r.key, nat, H, z(r.u), d, miss, rr), ['市值', r.val === null ? '—' : H(f(z(r.val), d, d))], [k === 'tw' ? '股數' : '數量', f(r.qty, 8)], ['均價', fp(r.avg)], ...(k === 'tw' ? yieldCells(r.sym, px) : [])] : [['持有成本', H(f(z(r.cost), d, d))], ['損益', r.u === null ? missN(miss) : `<span class="${cls(r.u)}">${H(sg(z(r.u), d))}</span>`], ['報酬率', rr === null ? (r.u === null ? '—' : '成本 0') : `<span class="${cls(rr)}">${pct(rr)}</span>`],
    [k === 'tw' ? '庫存股數' : '數量', f(r.qty, 8)], ['均價', fp(r.avg)], ['市值', r.val === null ? '—' : H(f(z(r.val), d, d))]];
  const l = S.trades.filter((t) => !t.del && t.mk === k && t.sym === r.sym).sort((a, b) => b.t.localeCompare(a.t));
  const more = l.slice(0, 5).map((t) => trRow(`${md5(t.t)}　${SIDE[t.side]}${t.side === 'div' ? ' ' + H(shown(t.amt, nat)) : ' ' + f(t.qty, 8) + (t.px ? ' @ ' + fp(t.px) : '')}`, t.fee ? '手續費 ' + H(f(t.fee, 4) + (k === 'tw' ? ' 元' : ' U')) : '')).join('')
    + (l.length > 5 ? `<div class="s" style="padding:6px 0">還有 ${l.length - 5} 筆，按「全部交易」看</div>` : '')
    + `<div class="pb"><button data-a="hold" data-v="${esc(r.key)}">全部交易</button><button data-a="trade" data-v="${esc(r.key)}|sell">賣出</button><button data-a="trade" data-v="${esc(r.key)}|buy">加買</button></div><div class="row">${r.p.ok ? priceBtn(r.p, r.key) : '<span></span>'}${oneBtn(oneR(r))}</div>`;
  return cardBox(r.key, miss, cardTop(r.name || r.sym, esc(r.name ? r.sym : KIND_T[k]), secOf(k, r.sym).n, px, T, nat, H, o.g?.per === 'd'), cells, (o.extra || '') + (r.p.ok ? '' : `<div class="row">${priceBtn(r.p, r.key)}</div>`), more);
}
function perpCard({ p, c, pr, m }, o) {
  const d = curFor('USDT') === 'TWD' ? 0 : 2, z = (v) => cvt(v, 'USDT'), H = o.H || ((x) => x), px = pr.ok ? pr.px : null, id = 'p:' + p.id, T = todayOf(o.D, id, pr.key, px), miss = gapOf(pr);
  const roi = m ? (p.noLev ? m.u / (c.avg * c.q) : m.roi) : null;
  const cells = o.g ? [...grpCells(o.g, id, 'USDT', H, m ? z(m.u) : null, d, miss, roi), ['保證金', H(f(z(c.margin), d, d))], ['數量', f(c.q, 8)], ['開倉均價', fp(c.avg)]] : [['保證金', H(f(z(c.margin), d, d))], ['未實現', m ? `<span class="${cls(m.u)}">${H(sg(z(m.u), d))}</span>` : missN(miss)], [p.noLev ? '報酬率（當 1 倍）' : '報酬率', roi === null ? '—' : `<span class="${cls(roi)}">${pct(roi)}</span>`],
    ['數量', f(c.q, 8)], ['開倉均價', fp(c.avg)], ['名目', m ? H(f(z(m.exposure), d, d)) : '—']];
  const fills = [...(p.fills || [])].sort((a, b) => b.t.localeCompare(a.t)), dirT = c.dir > 0 ? '多' : '空';
  const more = fills.slice(0, 5).map((y) => trRow(`${md5(y.t)}　${y.type === 'open' ? '開' + dirT : '平' + dirT} ${f(y.qty, 8)} @ ${fp(y.px)}`, y.fee ? '手續費 ' + H(f(y.fee, 4) + ' U') : '')).join('')
    + (fills.length > 5 ? `<div class="s" style="padding:6px 0">還有 ${fills.length - 5} 筆，按「明細」看</div>` : '')
    + `<div class="s" style="padding:6px 0">${levTxt(p)}　停損 ${p.sl ? fp(p.sl) : '未填'}</div><div class="pb"><button data-a="detail" data-v="${esc(p.id)}">明細</button><button data-a="close" data-v="${esc(p.id)}">平倉或減倉</button></div><div class="row">${pr.ok ? priceBtn(pr, pr.key) : '<span></span>'}${oneBtn(oneP({ p }))}</div>`;
  const tag = `<span class="${c.dir > 0 ? 'up' : 'dn'}">${dirT}</span> ${p.noLev ? '沒有槓桿' : f(p.lev) + 'x'}`;
  return cardBox(id, miss, cardTop(p.sym, tag, secOf(p.mk === 'us' ? 'up' : 'cp', p.sym).n + '・合約', px, T, 'USDT', H, o.g?.per === 'd'), cells, (o.extra || '') + (c.oq - c.q > 1e-9 ? partLine(p, c, H) : '') + (pr.ok ? '' : `<div class="row">${priceBtn(pr, pr.key)}</div>`), more);
}
// ---- 只看一個標的：TSLAUSDT 合約和 TSLAB 代幣算同一個（TSLA） ----
const oneOf = (m, c) => (m === 'tw' ? 'tw:' : 'x:') + root(m, c), oneN = (k) => { const c = symK(k), n = k.startsWith('tw:') ? book().holdings.find((h) => h.mk === 'tw' && h.sym === c)?.name : ''; return n || c; };
const oneP = (o) => oneOf('cp', o.p.sym), oneR = (r) => oneOf(r.mk, r.sym);
const oneBtn = (k) => S.only ? '' : `<button class="lnk s" style="color:var(--link)" data-a="only" data-v="${esc(k)}">只看 ${esc(oneN(k))}</button>`;
function onlyS() {
  const C = calc(), M = new Map(), add = (k, t) => M.set(k, [...(M.get(k) || []), t]);
  C.open.forEach((o) => add(oneP(o), '合約' + SIDE_T(o.c))); C.rows.forEach((r) => add(oneR(r), KIND_T[r.mk]));
  sheet('只看哪個標的', `<input id="onlyQ" placeholder="例如 tsla、2330" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="在持倉裡找"><div id="onlyL">${optRow('only', '', '全部標的', !S.only)}${[...M].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, t]) => optRow('only', esc(k), esc(oneN(k)) + (oneN(k) !== symK(k) ? ` <span class="s">${esc(symK(k))}</span>` : ''), k === S.only, [...new Set(t)].join('、'))).join('')}</div>`);
}
function posPage() {
  const C0 = calc(); if (S.only && !C0.open.some((o) => oneP(o) === S.only) && !C0.rows.some((r) => oneR(r) === S.only)) S.only = ''; // 已經沒有這檔就回到全部
  const C = S.only ? { ...C0, open: C0.open.filter((o) => oneP(o) === S.only), rows: C0.rows.filter((r) => oneR(r) === S.only) } : C0, F = S.filter, show = (k) => F === 'all' || F === k;
  const cnt = { pp: C.open.length, tw: C.rows.filter((r) => r.mk === 'tw').length, spot: C.rows.filter((r) => r.mk !== 'tw').length };
  cnt.all = cnt.pp + cnt.tw + cnt.spot;
  let o = head('持倉', `<span class="hs">${C.rows.length + C.open.length} 個部位</span>`) + `<main>${notices(C)}${tabs('filter', [['all', '全部'], ['pp', '合約'], ['tw', '台股'], ['spot', '現貨']].map(([v, n]) => [v, `${n} <span class="s">${cnt[v]}</span>`]), F, '篩選')}`;
  const Z = getSort(), today = localNow().slice(0, 10), held = (t) => Z.k === 't' && t ? `<div class="s">${esc(t.slice(0, 10).replace(/-/g, '/'))} 開始，持有 ${f(Core.daysHeld(t, today))} 天</div>` : '';
  const pick = (l, fn) => Z.k ? Core.sortBy(l.map((x) => ({ ...fn(x), x })), Z.k, Z.d).map((i) => i.x) : l;
  // 沒有槓桿資料的合約，報酬率只能當 1 倍算（等於價格漲跌幅）
  const roi1 = (o) => o.m ? (o.p.noLev ? o.m.u / (o.c.avg * o.c.q) : o.m.roi) : null;
  const pp = getPper(), X = pp ? ranged(C0, pp) : null, xl = (id) => X ? rangeLine(X, id, pp) : '';
  if (Z.k === 'p' && !X) Z.k = '';
  o += `<div class="col" style="gap:8px">${seg('pper', [['', '總損益'], ...Object.entries(PER)], pp, '看哪段時間')}${X ? rangeSum(X, pp, C) : ''}</div>`;
  S.grp = getGrp(); const arrow = !Z.k ? '' : (Z.d === 'desc') !== (Z.k === 't') ? ' ↓' : ' ↑';
  o += `<div class="g3"><button class="pick" data-a="sortS">${ic('sort')}${Z.k ? SORT_N[Z.k] + arrow : '排序'}</button><button class="pick" data-a="grpS">${ic('grp')}${GRP_N[S.grp]}</button><button class="pick" data-a="onlyS">${ic('find')}<span class="el">${S.only ? '只看 ' + esc(oneN(S.only)) : '全部標的'}</span></button></div>${S.only ? `<div class="hb on row"><span>只看 <b>${esc(oneN(S.only))}</b>，其他 ${C0.open.length + C0.rows.length - C.open.length - C.rows.length} 個部位先藏起來</span><button class="lnk" data-a="only" data-v="" style="flex:none">看全部</button></div>` : ''}`;
  // 分組時每組上面寫小計；同一檔有好幾個標籤時，每個標籤下都會出現
  const grouped = (l, kind, symOf, val, cur, signed, one) => !S.grp ? l.map(one).join('') : groups(l, (x) => grpKeys(kind(x), symOf(x)), val).map(({ g, l: gl, v }) => `<div class="ghead"><span class="b">${esc(g)}</span><span class="s">${gl.length} 個　${signed ? `<span class="${cls(v)}">未實現 ${shown(v, cur, 1)}</span>` : shown(v, cur)}</span></div>${gl.map(one).join('')}`).join('');
  // 缺報價：紅底標出來。剛打開、第一輪報價還沒抓完之前先不標，免得整頁閃紅
  const gap = gapOf, D = pp === 'd' ? X : ranged(C0, 'd');
  const gaps = [...C.open.map((x) => ({ pr: x.pr, n: x.p.sym })), ...C.rows.map((r) => ({ pr: r.p, n: r.name ? r.name + ' ' + r.sym : r.sym }))].filter((x) => gap(x.pr)).filter((x, i, l) => l.findIndex((y) => y.pr.key === x.pr.key) === i);
  if (gaps.length) o += `<div class="miss gaps" role="alert"><b>${gaps.length} 個標的缺報價，點一下補上：</b><div class="chips">${gaps.map((x) => `<button data-a="price" data-v="${esc(x.pr.key)}">${esc(x.n)}</button>`).join('')}</div></div>`;
  const has = (n) => !S.only || n; // 只看一個標的時，沒有東西的區塊不顯示
  if (show('pp') && has(C.open.length)) o += `<section class="col" style="gap:10px"><h2>合約</h2>${grouped(pick(C.open, (o) => ({ v: o.m?.exposure ?? null, u: o.m?.u ?? null, r: roi1(o), s: o.p.sym, t: o.c.openT, p: X?.by.get('p:' + o.p.id)?.all ?? null })), (o) => o.p.mk === 'us' ? 'up' : 'cp', (o) => o.p.sym, (o) => o.m?.u, 'USDT', true, (x) => perpCard(x, { D, extra: held(x.c.openT) + xl('p:' + x.p.id) })) || '<div class="s">目前沒有合約倉位</div>'}</section>`;
  const block = (k) => { if (!has(C.rows.some((r) => r.mk === k))) return ''; const l = pick(C.rows.filter((r) => r.mk === k), (r) => ({ v: r.val, u: r.u, r: r.u === null || !(r.cost > 0) ? null : r.u / r.cost, s: r.sym, t: r.since, p: X?.by.get(r.key)?.all ?? null })); return `<section><h2>${MK[k]}</h2>${grouped(l, () => k, (r) => r.sym, (r) => r.val, k === 'tw' ? 'TWD' : 'USDT', false, (r) => spotCard(r, { D, extra: held(r.since) + xl(r.key) })) || '<div class="s">目前沒有庫存</div>'}</section>`; };
  if (show('tw')) o += block('tw');
  if (show('spot')) o += block('us') + block('cr');
  return o + '<div class="s">台股用先進先出、成本含買進手續費，損益已扣預估的賣出手續費（未打折）和證交稅。美股代幣與加密用移動平均，未扣賣出手續費。點一檔可以看全部交易和修改類股。分組時，合約的小計是未實現損益，現貨是市值。</div>' + (S.pend.length ? `<div class="s">另有 ${S.pend.length} 筆待處理的紀錄沒有列入計算，在「設定」最下面。</div>` : '') + '</main>';
}
// ---------- 統計：已實現長條圖、每天賺賠日曆、分布與集中度、股利 ----------
const ST = { a: '已實現', b: '日曆', t: '市值趨勢', d: '分布', c: '股利' };
const getSt = () => ST[store.get('st')] ? store.get('st') : 'a';
const KIND4 = { tw: '台股', us: '美股代幣', cr: '加密現貨', cp: '加密合約', up: '美股合約', day: '當沖損益' };
const K0 = () => ({ tw: 0, us: 0, cr: 0, cp: 0, up: 0, pp: 0, day: 0, n: 0 }); // pp：還分不出加密或美股的合約（試算表程式是舊版，或手機裡的舊資料）；day 當沖損益（台幣）
const ym1 = (m, n) => { const [y, mo] = m.split('-').map(Number), t = y * 12 + mo - 1 + n; return `${Math.floor(t / 12)}-${pad(t % 12 + 1)}`; };
// 把 { TWD, USDT } 換成一個數字；沒有 USDT 平均成本又兩種都有，就是 null
const one = (o) => both(o).v;
function statPage() {
  const C = calc(), t = getSt();
  return head('統計') + `<main>${notices(C)}${tabs('st', Object.entries(ST), t, '統計')}${({ a: statA, b: statB, t: statT, d: statD, c: statC })[t](C)}</main>`;
}
// ---- A 已實現：每個月各類別的已實現（原本的幣別） ----
function realMonths(C) {
  const M = {}, add = (m, k, v) => { if (!M[m]) M[m] = K0(); M[m][k] += v; M[m].n++; };
  C.sp.realized.forEach((r) => add(r.t.slice(0, 7), r.mk, r.net));
  C.parts.forEach(({ p, e }) => add(e.t.slice(0, 7), p.mk === 'us' ? 'up' : 'cp', e.net));
  S.day.filter((r) => !r.del).forEach((r) => add(r.t.slice(0, 7), 'day', Core.num(r.net)));
  S.hist.months.forEach((x) => { const net = x.net || 0; if (Number.isFinite(x.us)) { add(x.m, 'up', x.us); add(x.m, 'cp', net - x.us); } else add(x.m, 'pp', net); }); // us：這個月小計裡屬於美股合約的部分
  return M;
}
const natSum = (o, k) => ({ TWD: !k ? o.tw + o.day : k === 'tw' ? o.tw : k === 'day' ? o.day : 0, USDT: !k ? o.us + o.cr + o.cp + o.up + o.pp : k === 'tw' || k === 'day' ? 0 : o[k] });
const addK = (l) => l.reduce((a, o) => { for (const q in a) a[q] += o[q]; return a; }, K0());
function barSeries(M, per, y) {
  const Z = K0(), mm = (m) => M[m] || Z, now = localNow().slice(0, 7);
  if (per === 'm') return Array.from({ length: 12 }, (_, i) => { const m = `${y}-${pad(i + 1)}`; return { l: String(i + 1), t: `${y} 年 ${i + 1} 月`, o: mm(m), fut: m > now }; });
  if (per === 'q') return [0, 1, 2, 3].map((q) => ({ l: 'Q' + (q + 1), t: `${y} 年第 ${q + 1} 季`, o: addK([1, 2, 3].map((i) => mm(`${y}-${pad(q * 3 + i)}`))), fut: `${y}-${pad(q * 3 + 1)}` > now }));
  const ys = Object.keys(M).map((m) => +m.slice(0, 4)), y0 = Math.min(...ys, +now.slice(0, 4)), out = [];
  for (let x = y0; x <= +now.slice(0, 4); x++) out.push({ l: String(x), t: `${x} 年`, o: addK(Object.keys(M).filter((m) => m.startsWith(x + '-')).map((m) => M[m])), fut: false });
  return out.slice(-8);
}
function statA(C) {
  const M = realMonths(C), per = ['m', 'q', 'y'].includes(store.get('stP')) ? store.get('stP') : 'm', k = KIND4[store.get('stK')] ? store.get('stK') : '';
  const now = localNow(), y = S.stY || +now.slice(0, 4), L = barSeries(M, per, y), kn = k === 'tw' || k === 'day' ? 'TWD' : 'USDT', cur = k ? curFor(kn) : curOf();
  // 金額和單位要一起換：amt 換過的數字，下面 mon 一定用同一個 cur 標
  const amt = (q) => k ? cvt(q[k], kn) : one(natSum(q, k)), vals = L.map((b) => b.fut ? 0 : amt(b.o)), bad = vals.some((v) => v === null);
  let pick = S.stI; if (!(pick >= 0 && pick < L.length) || L[pick].fut) pick = L.reduce((a, b, i) => (b.fut ? a : i), 0);
  const mx = Math.max(...vals.map((v) => Math.abs(v || 0)), 1e-9), sel = L[pick], sv = vals[pick];
  const sumAll = addK(L.map((b) => b.o)), tot = amt(sumAll), hd = hidden(), star = '＊＊＊＊';
  let o = `<div class="col" style="gap:8px">${seg('stP', [['m', '月'], ['q', '季'], ['y', '年']], per, '期間')}${seg('stK', [['', '全部'], ...Object.entries(KIND4)], k, '類別').replace('class="seg"', 'class="seg" style="display:grid;grid-template-columns:repeat(3,1fr)"')}</div>`;
  if (per !== 'y') o += `<div class="row"><button class="pick" style="flex:none" data-a="stY" data-v="-1" aria-label="前一年">‹ ${y - 1}</button><b>${y} 年</b><button class="pick" style="flex:none" data-a="stY" data-v="1" ${y >= +now.slice(0, 4) ? 'disabled' : ''} aria-label="後一年">${y + 1} ›</button></div>`;
  if (bad) o += `<div class="warn">台股和 USDT 兩種都有，要有 USDT 購買紀錄才能合起來。可以先在上面只選一種，或<button class="lnk" style="color:inherit;text-decoration:underline" data-a="tab" data-v="usdt">記 USDT 購買紀錄</button>。</div>`;
  const mon = (v, sign = 1) => v === null ? '—' : hd ? star : money(v, cur, sign);
  o += `<div class="card" style="gap:6px"><div class="row" style="align-items:flex-start"><span><span class="s">已實現損益　${sel.t}</span><br><b class="big ${cls(sv)}" style="font-size:26px">${mon(sv)}</b></span><span class="r s">${per === 'y' ? '這幾年合計' : y + ' 年合計'}<br><b class="${cls(tot)}">${mon(tot)}</b></span></div>
<div class="bars" role="group" aria-label="已實現長條圖"><i class="zero"></i>${L.map((b, i) => { const v = vals[i] || 0, h = Math.abs(v) / mx * 100; return `<button class="bcol" data-a="stI" data-v="${i}" aria-pressed="${i === pick}" ${b.fut ? 'disabled' : ''} aria-label="${esc(b.t)} ${hd ? '' : esc(mon(vals[i]))}"><span class="ht">${v > 0 ? `<i style="height:${h}%;background:var(--up)"></i>` : ''}</span><span class="hb2">${v < 0 ? `<i style="height:${h}%;background:var(--dn)"></i>` : ''}</span></button>`; }).join('')}</div>
<div class="lab">${L.map((b) => `<span>${b.l}</span>`).join('')}</div></div>`;
  if ((k === 'cp' || k === 'up') && Math.abs(sumAll.pp) > 1e-9) o += `<div class="warn">合約歷史裡有 ${hd ? star : shown(sumAll.pp, 'USDT', 1)} 還分不出是加密還是美股，沒有算在上面。請到設定按「重新讀取」；還是一樣的話，是試算表程式還沒更新。</div>`;
  const rows = (k ? [k] : [...Object.keys(KIND4), 'pp']).map((q) => ({ q, v: sel.o[q], nat: q === 'tw' || q === 'day' ? 'TWD' : 'USDT' })).filter((r) => Math.abs(r.v) > 1e-9);
  o += `<div class="card" style="gap:0"><b style="padding-bottom:6px">${sel.t}的組成</b>${rows.map((r) => `<div class="row item" style="cursor:default"><span>${KIND4[r.q] || '合約（還沒分類）'}</span><b class="${cls(r.v)}">${hd ? star : shown(r.v, r.nat, 1)}</b></div>`).join('') || '<div class="s">這段期間沒有已實現損益。</div>'}</div>`;
  return o + `<div class="s">已實現＝賣出股票與現貨、平倉合約（部分平倉當天就算）、現金股利、當沖損益，都已扣手續費和稅。當沖損益自成一類，不算合約筆數與勝率，也不算投入本金。合約歷史和整月總額照月份算。只有每月總額的平台看不到標的，全部算在加密合約。${uTxt()}</div>`;
}
// ---- D 分布：類股或商品的圓餅圖，和每一檔佔多少 ----
const PIE = ['#fcd535', '#e8e8e8', '#c98a2b', '#8c8c8c', '#f0b35a', '#5a5a5a', '#d9c99a', '#3d3d3d'];
function holdVals(C) {
  const x = fx(), cur = curOf(), cv = (v, nat) => v === null ? null : nat === cur ? v : x.ok ? (cur === 'TWD' ? v * x.px : v / x.px) : null;
  return [...C.rows.map((r) => ({ id: r.key, n: r.name || r.sym, sub: r.name ? r.sym : KIND_T[r.mk], kind: r.mk, sym: r.sym, v: cv(r.val, r.mk === 'tw' ? 'TWD' : 'USDT'), np: !r.p.ok })),
    ...C.open.map((o) => ({ id: 'p:' + o.p.id, n: o.p.sym, sub: '合約保證金', kind: o.p.mk === 'us' ? 'up' : 'cp', sym: o.p.sym, v: cv(o.c.margin, 'USDT'), np: false }))];
}
const grpOf = (h, by) => by === 'mk' ? KIND_N[h.kind] : secOf(h.kind, h.sym).n;
function pieGroups(C, by) {
  const H = holdVals(C).filter((h) => h.v !== null && h.v > 0), G = new Map();
  H.forEach((h) => { const g = grpOf(h, by); if (!G.has(g)) G.set(g, { g, v: 0, l: [] }); const y = G.get(g); y.v += h.v; y.l.push(h); });
  return { H, G: [...G.values()].sort((a, b) => b.v - a.v), tot: H.reduce((a, h) => a + h.v, 0), skip: holdVals(C).filter((h) => h.v === null) };
}
function statD(C) {
  const by = store.get('stG') === 'mk' ? 'mk' : 'sec', P = pieGroups(C, by), cur = curOf(), hd = hidden();
  if (!P.H.length) return `<div class="card"><span>${P.skip.length ? '持倉都缺報價或匯率，算不出分布。' : '目前沒有持倉。'}</span></div>`;
  const top = P.G.slice(0, 7), rest = P.G.slice(7), sl = rest.length ? [...top, { g: '其他', v: rest.reduce((a, g) => a + g.v, 0), l: rest.flatMap((g) => g.l), other: true }] : top;
  const R = 60, Cc = 2 * Math.PI * R; let acc = 0;
  const arcs = sl.map((g, i) => { const l = g.v / P.tot * Cc, s = `<circle r="${R}" cx="75" cy="75" fill="none" stroke="${PIE[i % PIE.length]}" stroke-width="22" stroke-dasharray="${l} ${Cc - l}" stroke-dashoffset="${-acc}" transform="rotate(-90 75 75)"/>`; acc += l; return s; }).join('');
  const pc = (v) => f(v / P.tot * 100, 1, 1) + '%', H = [...P.H].sort((a, b) => b.v - a.v), t3 = H.slice(0, 3).reduce((a, h) => a + h.v, 0);
  const map = store.get('stV') === 'map';
  let o = seg('stV', [['pie', '圓餅圖'], ['map', '熱力圖']], map ? 'map' : 'pie', '圖的樣子');
  if (map) return o + heatMap(C, P);
  o += seg('stG', [['sec', '依類股'], ['mk', '依商品']], by, '分組');
  o += `<div class="card"><div class="row"><b>${by === 'mk' ? '商品分布' : '產業分布'}</b><span class="s">合計 ${hd ? '＊＊＊＊' : money(P.tot, cur)}</span></div><div class="pie"><svg viewBox="0 0 150 150" width="150" height="150" role="img" aria-label="${by === 'mk' ? '商品' : '產業'}分布圓餅圖">${arcs}<text x="75" y="71" text-anchor="middle" fill="#a6a6a6" font-size="11">${esc(sl[0].g.slice(0, 6))}</text><text x="75" y="90" text-anchor="middle" fill="#f2f2f2" font-size="16" font-weight="700">${pc(sl[0].v)}</text></svg>
<div class="leg">${sl.map((g, i) => `<button data-a="pieIn" data-v="${esc(by + '|' + (g.other ? '' : g.g))}"><span class="el"><i style="background:${PIE[i % PIE.length]}"></i>${esc(g.g)}</span><b>${pc(g.v)}</b></button>`).join('')}</div></div></div>`;
  o += `<div class="card" style="gap:0"><div class="row" style="padding-bottom:6px"><b>持股集中度</b><span class="s">前 3 檔佔 <b style="color:var(--y)">${pc(t3)}</b></span></div>${H.map((h) => `<button class="item" data-a="${h.id.startsWith('p:') ? 'detail' : 'hold'}" data-v="${esc(h.id.startsWith('p:') ? h.id.slice(2) : h.id)}"><span class="row"><span class="el">${esc(h.n)} <span class="s">${esc(h.sub)}</span></span><span>${pc(h.v)}</span></span><span class="cbar"><i style="width:${h.v / H[0].v * 100}%"></i></span></button>`).join('')}</div>`;
  return o + `<div class="s">股票和現貨用市值，合約用保證金（不含未實現），${uTxt()}${P.skip.length ? `${P.skip.length} 個部位缺報價或匯率，沒有算進去：${esc(P.skip.map((h) => h.n).join('、'))}。` : ''}點一塊可以看裡面有哪些標的。</div>`;
}
// 熱力圖：面積＝市值（合約是保證金），顏色＝今天漲跌
const HM = { '': '全部', tw: '台股', us: '美股代幣', cr: '加密現貨', pp: '合約' };
function heatMap(C, P) {
  const D = ranged(C, 'd'), inK = (h, k) => !k || (k === 'pp' ? /^(up|cp)$/.test(h.kind) : h.kind === k), ks = Object.keys(HM).filter((k) => P.H.some((h) => inK(h, k))), kk = ks.includes(S.hmK || '') ? S.hmK || '' : '', l = P.H.filter((h) => inK(h, kk)), tot = l.reduce((a, h) => a + h.v, 0), W = 350, Hh = 440;
  const chOf = (h) => { const k = h.kind + ':' + h.sym, pr = price(h.kind, h.sym), T = todayOf(D, h.id, k, pr.ok ? pr.px : null); return T.ch === null ? null : T.ch / T.p0; };
  const T = Core.treemap(l.map((h) => ({ ...h, ch: chOf(h) })), W, Hh), no = T.filter((t) => t.ch === null).length;
  const bg = (c) => c === null ? '#1c1c1c' : `color-mix(in srgb,var(--${c >= 0 ? 'up' : 'dn'}) ${Math.round(Math.min(Math.abs(c) / 0.03, 1) * 75)}%,${Math.abs(c) < 0.03 ? '#3a3a3a' : '#000'})`;
  const len = (s) => [...s].reduce((a, c) => a + (c.charCodeAt(0) > 255 ? 1 : 0.64), 0);
  return `<div class="fl" role="group" aria-label="看哪一類">${ks.map((k) => `<button data-a="hmK" data-v="${k}" aria-pressed="${k === kk}">${HM[k]}</button>`).join('')}</div>
<div class="hm" style="aspect-ratio:${W}/${Hh}">${T.map((t) => { const s = t.ch === null ? '—' : pct(t.ch), fs = Math.min(18, (t.w - 8) / Math.max(len(t.n), len(s) * 0.82), (t.h - 6) / 2.4), one = Math.min(15, (t.w - 6) / len(t.n), t.h - 4); return `<button data-a="${t.id.startsWith('p:') ? 'detail' : 'hold'}" data-v="${esc(t.id.startsWith('p:') ? t.id.slice(2) : t.id)}" aria-label="${esc(t.n)} ${s}，佔 ${f(t.v / tot * 100, 1, 1)}%" style="left:${t.x / W * 100}%;top:${t.y / Hh * 100}%;width:${t.w / W * 100}%;height:${t.h / Hh * 100}%;background:${bg(t.ch)};--fs:${f(fs >= 9 ? fs : one, 1)}px">${fs >= 9 ? `<b>${esc(t.n)}</b><small>${s}</small>` : one >= 9 ? `<b>${esc(t.n)}</b>` : ''}</button>`; }).join('')}</div>
<div class="hl"><span>−3% 以下</span><i></i><span>+3% 以上</span></div>
<div class="s">方塊越大，市值越大（合約用保證金）。顏色是今天的漲跌${D.busy ? '，昨天收盤價還在抓' : no ? `，${no} 個沒有昨天收盤價，用深灰色` : ''}。${esc(twNote(D, new Set(l.map((h) => h.kind + ':' + h.sym))))}${P.skip.length ? `　${P.skip.length} 個部位缺報價或匯率，沒有畫出來：${esc(P.skip.map((h) => h.n).join('、'))}。` : ''}點方塊看明細。做空的合約，價格漲是賠錢。</div>`;
}
// ---- 市值趨勢：每天的市值和成本 ----
const TK = { '': '全部', tw: '台股', us: '美股代幣', cr: '加密現貨' }, TR = { 30: '1 月', 91: '3 月', 182: '6 月', 365: '1 年' };
let trPts = null;
function statT(C) {
  const has = (k) => S.trades.some((t) => !t.del && t.mk === k), ks = Object.keys(TK).filter((k) => !k || has(k)), kk = ks.includes(store.get('trK')) ? store.get('trK') : '', r = TR[store.get('trR')] ? +store.get('trR') : 91, today = localNow().slice(0, 10), from = Core.isoAdd(today, -r), x = fx(), hd = hidden();
  const nat = kk ? curFor(kk === 'tw' ? 'TWD' : 'USDT') : curFor(has('tw') ? 'TWD' : 'USDT'), tr = S.trades.filter((t) => !t.del && (!kk || t.mk === kk));
  let o = `<div class="fl" role="group" aria-label="看哪一類">${ks.map((k) => `<button data-a="trK" data-v="${k}" aria-pressed="${k === kk}">${TK[k]}</button>`).join('')}</div>${seg('trR', Object.entries(TR), String(r), '看多久')}`; trPts = null;
  if (!tr.length) return o + '<div class="card"><span>還沒有股票或現貨的交易。</span></div>';
  if (!kk && !x.ok && has('tw') && (has('us') || has('cr'))) return o + '<div class="card"><span>台幣和 USDT 要有 USDT 購買紀錄才能加在一起。可以先分開看。</span></div>';
  const need = new Set(Core.asOfSpot(tr, from).map((h) => h.key)); tr.forEach((t) => { if (t.t.slice(0, 10) >= from) need.add(t.mk + ':' + t.sym); });
  if (needTy([...need])) return o + `<div class="card"><span class="s">正在抓 ${need.size} 個標的一年份的收盤價，第一次會比較久…</span></div>`;
  const now = Object.fromEntries(C.rows.map((y) => [y.key, y.p.ok ? y.p.px : null])), T = Core.trend({ trades: tr, from, to: today, px: (k, d) => S.ty.px[k]?.[d], now: (k) => now[k] ?? null });
  const cv = (v) => nat === 'TWD' ? v.TWD + (v.USDT ? v.USDT * x.px : 0) : v.USDT + (v.TWD ? v.TWD / x.px : 0), pts = T.days.map((y) => ({ d: y.d, v: cv(y.v), c: cv(y.c) }));
  const nm = (k) => fullName(k) || symK(k), why1 = [...new Set(T.skip.map((k) => S.ty.er[k.startsWith('tw:') ? symK(k) : k] || '中間有日子缺價格'))];
  const note = (T.skip.length ? `<div class="warn" role="alert"><span>${T.skip.length} 個標的沒有完整的舊價格，市值和成本都沒有算進去：${esc(T.skip.map(nm).join('、'))}（${esc(why1.join('、'))}）。</span><button class="lnk" style="color:inherit;text-align:left;text-decoration:underline" data-a="tyRetry">再抓一次</button></div>` : '') + (T.noNow.length ? `<div class="warn">${esc(T.noNow.map(nm).join('、'))} 現在缺報價，所以只畫到昨天。</div>` : '');
  if (pts.length < 2) return o + note + '<div class="card"><span>這段期間可以畫的資料不到兩天。</span></div>';
  // 圖
  const W = 350, Ht = 220, L0 = 46, B = 24, top = 10, mx0 = Math.max(...pts.map((p) => Math.max(p.v, p.c))), mn0 = Math.min(...pts.map((p) => Math.min(p.v, p.c))), step = (() => { const s = (mx0 - mn0 || mx0 || 1) / 3, e = 10 ** Math.floor(Math.log10(s)); return [1, 2, 2.5, 5, 10].map((q) => q * e).find((q) => q >= s); })(), lo = Math.max(0, Math.floor(mn0 / step) * step), hi = Math.max(lo + step, Math.ceil(mx0 / step) * step);
  const X = (i) => L0 + i / (pts.length - 1) * (W - L0 - 8), Y = (v) => top + (hi - v) / (hi - lo) * (Ht - top - B), path = (k) => pts.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(p[k]).toFixed(1)}`).join(''), ax = (v) => hd ? '＊' : nat === 'TWD' && Math.abs(v) >= 1e4 ? f(v / 1e4, 1) + ' 萬' : v >= 1e4 ? f(v / 1000, 1) + 'k' : f(v, step < 1 ? 2 : 0);
  const gr = []; for (let v = lo; v <= hi + step / 1e3; v += step) gr.push(v);
  const xt = [0, Math.floor((pts.length - 1) / 2), pts.length - 1]; trPts = { pts, X, Y, nat, hd, L0, W };
  o += `<div class="card"><div id="trV">${trRead(pts.length - 1)}</div><div class="trd" id="trd"><svg viewBox="0 0 ${W} ${Ht}" role="img" aria-label="${TK[kk]}市值和成本，${dS(pts[0].d)} 到 ${dS(pts.at(-1).d)}">${gr.map((v) => `<path d="M${L0} ${Y(v)}H${W - 8}" stroke="#2b2b2b" stroke-width="1"/><text x="${L0 - 6}" y="${Y(v) + 4}" text-anchor="end">${ax(v)}</text>`).join('')}${xt.map((i, n) => `<text x="${X(i)}" y="${Ht - 6}" text-anchor="${['start', 'middle', 'end'][n]}">${dS(pts[i].d)}</text>`).join('')}<path d="${path('c')}" stroke="#b5b5b5" stroke-width="2" stroke-dasharray="5 4"/><path d="${path('v')}" stroke="var(--y)" stroke-width="2"/><g id="trC"></g></svg></div><div class="lg"><span><i></i>市值</span><span><i class="k"></i>成本</span></div></div>${note}`;
  return o + `<div class="s">在圖上左右滑可以看每一天。市值＝那天的收盤價 × 那天的股數，沒扣賣出費用；成本是那天還持有的部分。加碼或賣出會讓兩條線一起跳，兩條線的距離才是賺賠。合約沒有市值，不算在裡面。${uTxt()}台股舊價格來自 Yahoo 股市，美股代幣和加密來自幣安。</div>`;
}
function trRead(i) { const { pts, nat, hd } = trPts, p = pts[i], u = p.v - p.c, H = (t) => hd ? '＊＊＊＊' : t; return `<div class="row"><span class="s">${p.d.replace(/-/g, '/')}</span><b style="font-size:20px">${H(money(p.v, nat))}</b></div><div class="row s"><span>成本 ${H(money(p.c, nat))}</span><span class="${cls(u)}">${H(money(u, nat, 1))}${p.c > 0 ? `（${pct(u / p.c)}）` : ''}</span></div>`; }
function trAt(e) {
  const box = e.target.closest?.('#trd'); if (!box || !trPts) return; const r = box.getBoundingClientRect(), { pts, X, Y, L0, W } = trPts, vx = (e.clientX - r.left) / r.width * W, i = Math.max(0, Math.min(pts.length - 1, Math.round((vx - L0) / (W - L0 - 8) * (pts.length - 1)))), p = pts[i];
  $('#trV').innerHTML = trRead(i); $('#trC').innerHTML = `<path d="M${X(i)} 10V196" stroke="#757575" stroke-width="1"/><circle cx="${X(i)}" cy="${Y(p.c)}" r="4" fill="#b5b5b5" stroke="#161616" stroke-width="2"/><circle cx="${X(i)}" cy="${Y(p.v)}" r="4.5" fill="#fcd535" stroke="#161616" stroke-width="2"/>`;
}
function pieDlg(v) {
  const [by, g] = [v.slice(0, v.indexOf('|')), v.slice(v.indexOf('|') + 1)], P = pieGroups(calc(), by), keep = new Set(P.G.slice(0, 7).map((x) => x.g));
  const l = P.G.filter((x) => (g ? x.g === g : !keep.has(x.g))).flatMap((x) => x.l).sort((a, b) => b.v - a.v), s = l.reduce((a, h) => a + h.v, 0), cur = curOf();
  sheet(esc(g || '其他'), `<div class="s">${l.length} 個部位，佔全部 ${f(s / P.tot * 100, 1, 1)}%</div><div>${l.map((h) => `<div class="row item" style="cursor:default"><span>${esc(h.n)} <span class="s">${esc(h.sub)}</span></span><span class="r">${hidden() ? '＊＊＊＊' : money(h.v, cur)}<br><span class="s">${f(h.v / P.tot * 100, 1, 1)}%</span></span></div>`).join('')}</div>`);
}
// ---- B 日曆：每天的已實現＋未實現變化。一個月每個標的抓一次每天的收盤價 ----
const kUrl = (k, o) => { const kind = kindOf(k), sym = symK(k), per = kind === 'up' || kind === 'cp'; return (per ? 'https://fapi.binance.com/fapi/v1/klines' : 'https://data-api.binance.vision/api/v3/klines') + '?symbol=' + encodeURIComponent(per || /(USDT|USDC)$/.test(sym) ? sym : sym + 'USDT') + '&interval=1h&' + o; };
const dayEnd = (d) => Date.parse(Core.isoAdd(d, 1) + 'T00:00:00+08:00') - 1;
// 一串 1 小時 K 線 → 每一天結束時的價格（最後一根離那天太遠就不用）
function dayCloses(rows, dates) {
  const out = {};
  for (const d of dates) { const end = dayEnd(d); let px = null; for (const x of rows) if (x[6] <= end) px = end - x[6] < 3 * 864e5 ? Number(x[4]) : null; else break; out[d] = px > 0 ? px : null; }
  return out;
}
// 台股：一個月裡每一天＝那天或之前最近一個交易日的收盤；月初還沒有交易日的日子留給 twhist 補
function twFill(byDate, dates) {
  const ks = Object.keys(byDate).sort(), out = {};
  for (const d of dates) { const p = ks.filter((x) => x <= d).pop(); if (p) out[d] = byDate[p]; }
  return out;
}
async function stockDay(ym, code) {
  const j = await timed(async (signal) => (await fetch(`https://www.twse.com.tw/rwd/zh/afterTrading/STOCK_DAY?date=${ym.replace('-', '')}01&stockNo=${encodeURIComponent(code)}&response=json`, { signal, credentials: 'omit' })).json(), 20000);
  const fl = j.fields || [], a = fl.indexOf('日期'), b = fl.indexOf('收盤價'), o = {};
  if (j.stat === 'OK') (j.data || []).forEach((r) => { const d = rocD(r[a]); const v = num(r[b]); if (d && v > 0) o[d] = v; });
  return o;
}
const rocD = (s) => { const m = String(s).match(/^(\d{2,3})\D+(\d{1,2})\D+(\d{1,2})/); return m ? `${+m[1] + 1911}-${pad(+m[2])}-${pad(+m[3])}` : ''; };
async function fetchMonth(ym, keys, dates) {
  const now = Date.now(), ds = dates.filter((d) => dayEnd(d) < now), got = {}, put = (d, k, v) => { (got[d] ||= {})[k] = v; };
  const bk = keys.filter((k) => !k.startsWith('tw:')), tw = keys.filter((k) => k.startsWith('tw:'));
  await Promise.all([
    pool(bk, 6, async (k) => {
      const per = ['up', 'cp'].includes(kindOf(k)), q = `startTime=${Date.parse(ds[0] + 'T00:00:00+08:00') - 864e5 * 2}&endTime=${Math.min(now, dayEnd(ds.at(-1)))}&limit=${per ? 1500 : 1000}`;
      for (let n = 0; n < 2; n++) try {
        const j = await timed(async (signal) => { const r = await fetch(kUrl(k, q), { signal, credentials: 'omit' }); if (r.status === 400) return []; if (!r.ok) throw 0; return r.json(); }, 15000);
        const c = dayCloses(Array.isArray(j) ? j : [], ds); ds.forEach((d) => put(d, k, c[d])); return;
      } catch { if (!n) await new Promise((ok) => setTimeout(ok, 1200)); }
      ds.forEach((d) => { S.hpErr[d + k] = '連不上幣安'; });
    }),
    tw.length && (async () => {
      const codes = tw.map(symK); let px = {}, er = {};
      for (const m of [ym1(ym, -1), ym]) { // 上個月最後幾天的收盤，月初休市的日子會用到
        try { const j = await call('twmon', { month: m, codes }); codes.forEach((c) => { px[c] = { ...px[c], ...(j.px?.[c] || {}) }; }); Object.assign(er, j.errors || {}); }
        catch (e) { // 試算表程式還是舊版或連不上：上市的直接問證交所（上櫃手機問不到）
          for (const c of codes) { try { px[c] = { ...px[c], ...await stockDay(m, c) }; } catch { er[c] = why(e); } await new Promise((ok) => setTimeout(ok, 300)); }
        }
      }
      tw.forEach((k) => { const c = symK(k), o = px[c] || {}; if (!Object.keys(o).length) { ds.forEach((d) => { S.hpErr[d + k] = '台股收盤價沒抓到'; }); return; } const v = twFill(o, ds); ds.forEach((d) => { if (v[d]) put(d, k, v[d]); }); });
    })()
  ]);
  for (const d of Object.keys(got)) {
    if (!S.hp[d]) { S.hp[d] = {}; const c = await idb.get('px:' + d); if (c) Object.assign(S.hp[d], c); }
    for (const [k, v] of Object.entries(got[d])) if (v !== undefined && !(S.hp[d][k] > 0)) S.hp[d][k] = v;
    const keep = Object.fromEntries(Object.entries(S.hp[d]).filter(([, v]) => v !== null)); if (Object.keys(keep).length) idb.set('px:' + d, keep);
  }
}
function rangeBase(C, R) {
  const today = localNow().slice(0, 10), wait = [], past = [];
  for (let m = R.from.slice(0, 7); m <= today.slice(0, 7); m = ym1(m, 1)) {
    if (!S.hist.months.some((y) => y.m === m)) continue;
    const d = S.hist.data[m]; if (!d) { wait.push(m); continue; }
    past.push(...d.list.filter((p) => !p.del && !p.sum && p.fills[0] && p.fills.some((y) => y.t.slice(0, 10) <= R.to) && p.fills.some((y) => y.t.slice(0, 10) >= R.from)));
  }
  return { wait, o: { trades: S.trades, realized: C.sp.realized, own: S.positions.filter((p) => !p.del && !Core.perp(p).error), past, from: R.from, to: R.to } };
}
// 這個月的每天收盤價抓好了沒：'' 還沒開始、'busy'、'done'
function monthPx(C, ym, days) {
  if (S.mp[ym] === 'done' || S.mp[ym] === 'busy') return S.mp[ym];
  const B = rangeBase(C, { from: days[0], to: days.at(-1) }); if (B.wait.length) { loadWait(B); return 'busy'; }
  const ks = new Set(); [Core.isoAdd(days[0], -1), ...days].forEach((d) => Core.rangeKeys(B.o, d).forEach((k) => ks.add(k)));
  S.mp[ym] = 'busy';
  fetchMonth(ym, [...ks], [Core.isoAdd(days[0], -1), ...days]).catch(() => {}).then(() => { S.mp[ym] = 'done'; rgMemo = {}; if (S.tab === 'stat' && !dlg.open) refresh(); else if (dlg.open) S.redraw = true; });
  return 'busy';
}
const kTxt = (v, cur) => { const a = Math.abs(v); if (cur === 'TWD' ? a >= 1e4 : a >= 1e3) return sg(v / 1000, a >= 1e5 ? 0 : 1) + 'k'; return sg(v, cur === 'TWD' || a >= 100 ? 0 : 1); };
const keyName = (k) => { const kind = kindOf(k), s = symK(k); if (kind === 'day') return '當沖損益'; if (kind === 'up' || kind === 'cp') return s + ' 合約'; const n = S.trades.findLast((t) => t.mk === kind && t.sym === s && t.name)?.name; return n ? n + ' ' + s : s; };
function statB(C) {
  const today = localNow().slice(0, 10), ym = S.calM && S.calM <= today.slice(0, 7) ? S.calM : today.slice(0, 7), cur = curOf(), hd = hidden();
  const days = []; for (let d = ym + '-01'; d.slice(0, 7) === ym && d <= today; d = Core.isoAdd(d, 1)) days.push(d);
  const st = monthPx(C, ym, days), ready = st === 'done';
  const DL = ready ? days.map((d) => { const L = ledger(C, 'c', { from: d, to: d }), v = one(addC(sumR(L), sumU(L))); return { d, L, v, busy: L.busy || L.wait.length > 0 }; }) : [];
  const sel = DL.find((x) => x.d === S.calD) || DL.at(-1), first = (new Date(ym + '-01T00:00:00Z').getUTCDay() + 6) % 7, nd = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5), 0)).getUTCDate();
  const ML = ready ? ledger(C, 'c', { from: days[0], to: days.at(-1) }) : null, mv = ML ? both(addC(sumR(ML), sumU(ML)), 1) : null;
  const cells = Array.from({ length: first }, () => '<span></span>');
  for (let i = 1; i <= nd; i++) {
    const d = `${ym}-${pad(i)}`, x = DL.find((y) => y.d === d);
    cells.push(d > today ? `<span class="day off"><b>${i}</b></span>` : `<button class="day" data-a="calD" data-v="${d}" aria-pressed="${x === sel && !!x}" ${x ? '' : 'disabled'}><b>${i}</b><small class="${x && x.v !== null ? cls(x.v) : ''}">${!x ? '…' : x.busy ? '…' : hd ? '＊' : x.v === null ? '?' : Math.abs(x.v) < (cur === 'TWD' ? 0.5 : 0.05) ? '0' : kTxt(x.v, cur)}${x && x.L.miss.length ? '*' : ''}</small></button>`);
  }
  let o = `<div class="row"><button class="pick" style="flex:none" data-a="calM" data-v="-1" aria-label="上個月">‹</button><b>${ym.slice(0, 4)} 年 ${+ym.slice(5)} 月</b><button class="pick" style="flex:none" data-a="calM" data-v="1" ${ym >= today.slice(0, 7) ? 'disabled' : ''} aria-label="下個月">›</button></div>`;
  o += `<div class="card" style="gap:8px"><div class="row"><span class="s">${ready ? '這個月合計' : '抓這個月每天的收盤價…'}</span><b>${mv ? (hd ? '＊＊＊＊' : busyT(ML) || mv.h) : ''}</b></div><div class="cal">${['一', '二', '三', '四', '五', '六', '日'].map((w) => `<span class="h">${w}</span>`).join('')}${cells.join('')}</div></div>`;
  if (sel) {
    const L = sel.L, m = {}; L.R.forEach((e) => { m[e.k] = (m[e.k] || 0) + e.net; }); Object.entries(L.du).forEach(([k, v]) => { m[k] = (m[k] || 0) + v; });
    const rows = Object.entries(m).filter(([, v]) => Math.abs(v) > 1e-9).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])), tot = both(addC(sumR(L), sumU(L)), 1);
    o += `<div class="card" style="gap:0"><div class="row" style="padding-bottom:6px"><b>${dS(sel.d)} 每檔賺賠</b><b>${hd ? '＊＊＊＊' : busyT(L) || tot.h}</b></div>${rows.map(([k, v]) => `<div class="row item" style="cursor:default"><span class="el">${esc(keyName(k))}</span><b class="${cls(v)}">${hd ? '＊＊＊＊' : shown(v, natOf(k), 1)}</b></div>`).join('') || '<div class="s">這天沒有變化。</div>'}${missText(L)}</div>`;
  }
  return o + '<div class="s">每天＝那天的已實現（含當沖損益）＋未實現變化（和記帳頁「自訂」選同一天一樣），從前一天收盤算到那天收盤，今天算到現在。加密與合約用台灣時間半夜 12 點。台股休市的日子台股是 0。有 * 的日子有標的缺價格。</div>';
}
// ---- C 股利：今年已領、已公告待領、預估（去年同期每股配息 × 現在股數） ----
function divCodes() {
  const t0 = Core.isoAdd(localNow().slice(0, 10), -400), s = new Set(book().holdings.filter((h) => h.mk === 'tw').map((h) => h.sym));
  S.trades.forEach((t) => { if (!t.del && t.mk === 'tw' && t.t >= t0) s.add(t.sym); });
  return [...s].filter((c) => /^[0-9A-Z]{4,7}$/.test(c)).slice(0, 300);
}
function needDiv() {
  const day = localNow().slice(0, 10); if (S.div.busy || (S.div.day === day && (S.div.data || S.div.err))) return;
  const codes = divCodes(); if (!codes.length) { S.div = { day, data: { up: [], past: [], errors: {} } }; return; }
  S.div = { ...S.div, busy: true };
  call('twdiv', { codes }).then((j) => { S.div = { day, data: j }; }, (e) => { S.div = { day, err: e?.message === '不認得的動作' ? '試算表程式還是舊版，要先更新' : why(e) }; }).then(() => { if (S.tab === 'stat' && !dlg.open) refresh(); });
}
function divPlan(D, today) {
  const qNow = Object.fromEntries(book().holdings.filter((h) => h.mk === 'tw').map((h) => [h.sym, h.qty]));
  const uniq = (l) => l.filter((e, i) => e.d && l.findIndex((y) => y.c === e.c && y.d === e.d) === i);
  const up = uniq(D.up || []), past = uniq([...(D.past || []), ...up.filter((e) => e.d < today)]), out = [];
  const divT = S.trades.filter((t) => !t.del && t.side === 'div' && t.mk === 'tw');
  // 已公告、還沒除息
  up.filter((e) => e.d >= today && qNow[e.c] > 0).forEach((e) => out.push({ ...e, q: qNow[e.c], st: '已公告', amt: e.cash === null ? null : e.cash * qNow[e.c] }));
  // 最近 60 天已除息、還沒記股利：用除息前一天的股數
  past.filter((e) => e.d < today && e.d >= Core.isoAdd(today, -60)).forEach((e) => {
    const q = Core.asOfSpot(S.trades, Core.isoAdd(e.d, -1)).find((h) => h.mk === 'tw' && h.sym === e.c)?.qty || 0;
    if (q > 0 && !divT.some((t) => t.sym === e.c && t.t.slice(0, 10) >= e.d)) out.push({ ...e, q, st: '已除息，等入帳', amt: e.cash === null ? null : e.cash * q });
  });
  // 預估：過去一年的除息日加一年，落在未來 12 個月，而且那時候附近還沒公告
  const plus1 = (d) => (+d.slice(0, 4) + 1) + d.slice(4).replace('02-29', '02-28');
  past.filter((e) => e.d > Core.isoAdd(today, -365) && e.d <= today && qNow[e.c] > 0).forEach((e) => {
    const d = plus1(e.d), near = (x) => Math.abs(Date.parse(x) - Date.parse(d)) < 75 * 864e5;
    if (d <= today || up.some((u) => u.c === e.c && near(u.d))) return;
    out.push({ ...e, d, q: qNow[e.c], st: '預估', from: e.d, amt: e.cash === null ? null : e.cash * qNow[e.c] });
  });
  return out.sort((a, b) => a.d.localeCompare(b.d));
}
function statC(C) {
  needDiv();
  const today = localNow().slice(0, 10), y = today.slice(0, 4), hd = hidden(), H = (v) => hd ? '＊＊＊＊' : v;
  const got = S.trades.filter((t) => !t.del && t.side === 'div' && t.t.startsWith(y)), gotTW = got.filter((t) => t.mk === 'tw').reduce((a, t) => a + t.amt, 0), gotU = got.filter((t) => t.mk !== 'tw').reduce((a, t) => a + t.amt, 0);
  const D = S.div.data, P = D ? divPlan(D, today) : [], sum = (st) => P.filter((e) => st.includes(e.st) && e.amt !== null).reduce((a, e) => a + e.amt, 0);
  let o = `<div class="g3 three"><div><span class="s">${y} 年已領</span><b class="${cls(gotTW + gotU)}">${H(fx().ok ? both({ TWD: gotTW, USDT: gotU }, 0).h : shown(gotTW, 'TWD'))}</b>${gotU && !fx().ok ? `<small class="s">另有 ${H(shown(gotU, 'USDT'))}</small>` : ''}</div><div><span class="s">已公告待領</span><b>${D ? H(shown(sum(['已公告', '已除息，等入帳']), 'TWD')) : '…'}</b></div><div><span class="s">預估未來一年</span><b style="color:var(--y)">${D ? H(shown(sum(['預估']), 'TWD')) : '…'}</b></div></div>`;
  if (S.div.err) o += `<div class="warn" role="alert">除權息資料沒有抓到：${esc(S.div.err)}<button class="lnk" style="color:inherit;text-align:left;text-decoration:underline" data-a="divRetry">再試一次</button></div>`;
  else if (!D) o += '<div class="card"><span class="s">正在向證交所和櫃買抓除權息資料…</span></div>';
  else {
    const er = Object.keys(D.errors || {}).map((k) => ({ twse: '證交所預告表', tpex: '櫃買預告表', twseOld: '證交所過去的除權息', tpexOld: '櫃買過去的除權息' })[k] || k);
    if (er.length) o += `<div class="warn" role="alert">${esc(er.join('、'))}沒有抓到，下面可能少列。<button class="lnk" style="color:inherit;text-align:left;text-decoration:underline" data-a="divRetry">再試一次</button></div>`;
    o += `<div class="card" style="gap:0">${P.map((e) => `<div class="row item" style="cursor:default"><span><b>${esc(e.n || e.c)}</b> <span class="s">${esc(e.c)}</span><br><span class="s">除息 ${e.d.replace(/-/g, '/')}　${e.cash === null ? (e.kind && e.kind !== '息' ? '含股票股利，金額沒辦法估' : '每股金額待公告') : `每股 ${f(e.cash, 4)} 元 × ${f(e.q)} 股`}${e.from ? `<br>依 ${e.from.replace(/-/g, '/')} 那次` : ''}</span></span><span class="r" style="flex:none;white-space:nowrap"><b>${e.amt === null ? '—' : H(shown(e.amt, 'TWD'))}</b><br><span class="${e.st === '預估' ? 'pill' : 's'}">${e.st}</span></span></div>`).join('') || '<div class="s">未來一年沒有已公告或預估的股利。</div>'}</div>`;
  }
  if (got.length) o += `<h2>${y} 年記過的股利</h2><div class="card" style="gap:0">${got.sort((a, b) => b.t.localeCompare(a.t)).map((t) => `<div class="row item" style="cursor:default"><span>${esc(t.name || t.sym)} <span class="s">${esc(t.sym)}　${md5(t.t)}</span></span><b>${H(shown(t.amt, t.mk === 'tw' ? 'TWD' : 'USDT'))}</b></div>`).join('')}</div>`;
  return o + `<div class="s">已公告的來自證交所與櫃買的除權息預告表；過去一年的來自除權除息計算結果表。預估＝去年同一次的每股現金股利 × 現在的股數，公告後會換成公告的金額。實際領多少看除息前一天的股數，金額未扣二代健保補充保費和匯費。預告表沒有發放日，所以用除息日排。只有台股，${esc(D?.at ? D.at.replace(/-/g, '/') + ' 抓的' : '')}。已領的是你在「記一筆」記過的「現金股利」。</div>`;
}
// ---------- 合約歷史 ----------
const colOf = (id) => S.positions.some((p) => p.id === id) ? 'positions' : 'hist';
const histDoc = (id) => { for (const d of Object.values(S.hist.data)) { const p = d.list.find((x) => x.id === id); if (p) return p; } return null; };
const findPos = (id) => S.positions.find((p) => p.id === id) || histDoc(id);
const monthOf = (p) => Core.perp(p).closeT.slice(0, 7);
const sigOf = (list) => list.reduce((a, d) => a + (d.rev || 1), 0) + ':' + list.length;
// 用明細重算這個月的小計，讓小計和看到的明細一定相同
function putMonth(m, list) {
  const good = list.filter((p) => !p.bad), H = S.hist, i = H.months.findIndex((x) => x.m === m);
  const v = { m, v: sigOf(list), ...Core.agg(good.filter((p) => !p.del).map(Core.perp)), us: good.filter((p) => !p.del && p.mk === 'us').reduce((a, p) => a + Core.perp(p).net, 0) };
  if (i < 0) { H.months.push(v); H.months.sort((a, b) => a.m.localeCompare(b.m)); } else H.months[i] = v;
  H.data[m] = { v: v.v, list: good, bad: list.length - good.length, raw: list }; idb.set(m, { v: v.v, list, url: store.get('url') });
}
const monthAgg = (C, m) => Core.addAgg([...S.hist.months.filter((x) => x.m === m), Core.aggParts(C.parts.filter((x) => x.e.t.startsWith(m)))]);
// 需要某個月的明細時才呼叫。手機存過而且版本相同就不必再讀
async function needMonth(m) {
  const H = S.hist, s = H.months.find((x) => x.m === m); if (!s) return true;
  if (H.data[m]?.v === s.v && !H.data[m].old) return true;
  if (H.busy[m]) return H.busy[m];
  delete H.err[m];
  const work = (async () => {
    const c = await idb.get(m), hit = c && c.url === store.get('url') ? c : null;
    if (H !== S.hist) return false;
    if (hit) { const good = hit.list.filter((p) => !p.bad); H.data[m] = { v: hit.v, list: good, bad: hit.list.length - good.length, raw: hit.list, old: hit.v !== s.v }; if (hit.v === s.v) return true; refresh(); }
    try { const j = await call('hist', { month: m }); if (H !== S.hist) return false; if (!Array.isArray(j.list)) throw new Error('試算表回傳的資料不對'); putMonth(m, j.list); saveCache(); return true; }
    catch (e) { H.err[m] = why(e); return false; }
  })();
  H.busy[m] = work; const ok = await work; delete H.busy[m]; return ok;
}
async function openMonth(m) { if (dlg.open) dlg.close(); if (S.form?.id) S.form = null; S.tab = 'closed'; S.ctab = 'perp'; S.pm = m; S.shown = 100; const w = needMonth(m); render(); scrollTo(0, 0); await w; if (S.tab === 'closed' && S.pm === m) render(); }
const histNote = (s) => (s.ns ? `<div class="s">有平台只給每月總額：計入淨損益，沒有計入筆數、勝率和賺賠比。</div>` : '') + (s.nf ? `<div class="s">有 ${f(s.nf, 0)} 筆的平台檔案沒有資金費，淨損益沒有算到這一項。</div>` : '');
const statBox = (s, t) => `<div class="row" style="align-items:flex-end"><div><div class="s">${t}</div><div class="${cls(s.net)}" style="font-size:29px;font-weight:700;line-height:1.15;white-space:nowrap">${shown(s.net, 'USDT', 1)}</div></div><div class="s r">費用淨額<br>${shown(s.cost, 'USDT')}${s.gross > 0 ? `<br>占價差獲利 ${f(s.cost / s.gross * 100, 1, 1)}%` : ''}</div></div>
<div class="g4">${[['筆數', f(s.n, 0)], ['勝率', s.win === null ? '—' : f(s.win * 100, 0) + '%'], ['賺賠比', s.pl === null ? '—' : f(s.pl, 2, 2)], ['平均', s.avgR === null ? '—' : sg(s.avgR) + 'R']].map(([a, b]) => `<div><div class="s">${a}</div><div style="font-size:17px;font-weight:700">${b}</div></div>`).join('')}</div>`;
function perpMonths(C) {
  const ms = [...new Set([...S.hist.months.map((x) => x.m), ...C.parts.map((x) => x.e.t.slice(0, 7))])].sort().reverse();
  if (!ms.length) return '<div class="card">還沒有已平倉的合約。</div>';
  const by = ms.map((m) => ({ m, s: Core.rates(monthAgg(C, m)) })), all = Core.rates(Core.addAgg(by.map((x) => x.s))), ys = [...new Set(ms.map((m) => m.slice(0, 4)))];
  return statBox(all, '全部合約淨損益') + ys.map((y) => { const l = by.filter((x) => x.m.startsWith(y)), mx = Math.max(...l.map((x) => Math.abs(x.s.net)), 1e-9), t = l.reduce((a, x) => a + x.s.net, 0);
    return `<section><div class="row"><h2>${y} 年</h2><b class="${cls(t)}">${shown(t, 'USDT', 1)}</b></div>${l.map(({ m, s }) => `<button class="item" data-a="month" data-v="${m}"><span class="row"><span><span class="b">${+m.slice(5)} 月</span><br><span class="s">${s.n ? `${f(s.n, 0)} 筆，勝率 ${f(s.win * 100, 0)}%${s.ns ? '，另有整月總額' : ''}${s.np ? `，部分平倉 ${s.np} 次` : ''}` : s.np ? `部分平倉 ${s.np} 次，倉位還沒平完` : '只有每月總額'}</span></span><span class="r b ${cls(s.net)}">${shown(s.net, 'USDT', 1)}　<span aria-hidden="true">›</span></span></span>${lr(s.net, mx)}</button>`).join('')}</section>`; }).join('')
    + histNote(all) + '<div class="s">點月份看每一筆。沒有網路時，只看得到小計和開過的月份。</div>';
}
// 在 app 裡記的平倉，一次一列；分幾次平的會標「部分平倉」
const partRow = (p, c, e) => { const many = !e.last || e.qty < c.oq - 1e-9;
  return `<button class="row item" data-a="detail" data-v="${esc(p.id)}"><span><b>${esc(p.sym)}</b>${many ? ` <span class="tag">${e.last ? '最後一次平倉' : '部分平倉 ' + f(e.qty / c.oq * 100, 0) + '%'}</span>` : ''}<br><span class="s">${when(e.t)}　${c.dir > 0 ? '做多' : '做空'}${p.noLev ? '' : ' ' + f(p.lev) + 'x'}　${fp(e.avg)} → ${fp(e.px)}${e.last && p.reason ? '　' + esc(p.reason) : ''}　手續費 ${f(e.fees, 3)} U${e.last && many ? `<br>整個倉位 ${shown(c.net, 'USDT', 1)}` : ''}</span></span><span class="r ${cls(e.net)}" style="flex:none"><span class="b">${shown(e.net, 'USDT', 1)}</span><br><span style="font-size:13px">${!e.last ? '還沒平完' : c.R === null ? '未填停損' : sg(c.R) + 'R'}</span></span></button>`; };
function perpMonth(C, m) {
  const H = S.hist, d = H.data[m], known = H.months.some((x) => x.m === m), s = Core.rates(monthAgg(C, m));
  let o = '<button class="lnk" style="text-align:left" data-a="month" data-v="">‹ 所有月份</button>';
  const local = C.parts.filter((x) => x.e.t.startsWith(m)), past = (d?.list || []).filter((p) => !p.del).map((p) => ({ p, c: Core.perp(p) }));
  const l = [...local, ...past].sort((a, b) => (b.c.sum ? 1 : 0) - (a.c.sum ? 1 : 0) || (b.e?.t || b.c.closeT).localeCompare(a.e?.t || a.c.closeT)), gone = (d?.list || []).filter((p) => p.del);
  if (!known && !l.length) return o + '<div class="card">這個月沒有已平倉的合約。</div>';
  o += statBox(s, `${m.replace('-', ' 年 ').replace(' 0', ' ')} 月淨損益`);
  if (H.busy[m]) o += `<div class="warn" role="status">正在讀取這個月的明細…</div>`;
  else if (H.err[m]) o += `<div class="warn" role="alert">沒有讀到這個月的明細：${esc(H.err[m])}${d ? '<span>下面是這支手機之前存的，可能不是最新的。</span>' : ''}<button class="lnk" style="color:inherit;text-align:left;text-decoration:underline" data-a="month" data-v="${m}">再試一次</button></div>`;
  if (d?.bad) o += `<div class="warn" role="alert">這個月有 ${d.bad} 列資料讀不懂（可能被手動改過），沒有列入。</div>`;
  o += '<div>' + l.slice(0, S.shown).map(({ p, c, e }) => e ? partRow(p, c, e) : c.sum
    ? `<button class="row item" data-a="detail" data-v="${esc(p.id)}"><span><span class="b">${esc(p.sym)}</span><br><span class="s">帳號尾碼 ${esc(p.acct)}　整月總額，平倉 ${f(p.n, 0)} 筆</span></span><span class="r b ${cls(c.net)}" style="flex:none">${shown(c.net, 'USDT', 1)}</span></button>`
    : `<button class="row item" data-a="detail" data-v="${esc(p.id)}"><span><span class="b">${esc(p.sym)}</span><br><span class="s">${when(c.closeT)}　${c.dir > 0 ? '做多' : '做空'}${p.noLev ? '' : ' ' + f(p.lev) + 'x'}　${fp(c.avgOpen)} → ${fp(c.avgClose)}${p.reason ? '　' + esc(p.reason) : ''}${p.src ? '　<span style="white-space:nowrap">' + esc(p.src) + '</span>' : ''}</span></span><span class="r ${cls(c.net)}" style="flex:none"><span class="b">${shown(c.net, 'USDT', 1)}</span><br><span style="font-size:13px">${c.R === null ? '未填停損' : sg(c.R) + 'R'}</span></span></button>`).join('') + '</div>';
  if (l.length > S.shown) o += `<button class="btn" data-a="more">再顯示 100 筆（還有 ${f(l.length - S.shown, 0)} 筆）</button>`;
  if (gone.length) o += `<section><h2>這個月已刪除（可復原）</h2>${gone.map((p) => `<div class="row item" style="cursor:default"><span>${esc(p.sym)}<br><span class="s">${when(Core.perp(p).closeT)}</span></span><button class="lnk" data-a="restore" data-v="hist/${esc(p.id)}">復原</button></div>`).join('')}</section>`;
  return o + histNote(s) + `<div class="s">部分平倉當天就算損益和手續費（開倉手續費按比例分攤），資金費等整個倉位平完才算。筆數和勝率一個倉位只算一次。</div><div class="s">R = 淨損益 ÷ 原停損對應的虧損。${s.nR < s.n ? `平均只算有填停損的 ${f(s.nR, 0)} 筆。` : ''}</div>`;
}
function closedPage() {
  const C = calc(), mon = S.month || localNow().slice(0, 7);
  let o = head('已平倉', S.ctab === 'perp' ? '' : `<label style="flex-direction:row;align-items:center;gap:8px">月份<input type="month" id="mon" value="${mon}" style="width:160px;height:44px"></label>`) + `<main>${notices(C)}${tabs('ctab', [['perp', '合約'], ['spot', '股票與現貨']], S.ctab, '類別')}`;
  if (S.ctab === 'perp') {
    o += S.pm ? perpMonth(C, S.pm) : perpMonths(C);
  } else {
    const l = C.sp.realized.filter((r) => r.t.startsWith(mon)).sort((a, b) => b.t.localeCompare(a.t)), t = (tw) => l.filter((r) => (r.mk === 'tw') === tw).reduce((a, r) => a + r.net, 0);
    const dl = S.day.filter((r) => !r.del && r.t.startsWith(mon)).sort((a, b) => b.t.localeCompare(a.t)), dn = dl.reduce((a, r) => a + Core.num(r.net), 0), hd = hidden();
    if (!l.length && !dl.length) return o + '<div class="card">這個月沒有賣出、股利或當沖損益記錄。</div></main>';
    o += `<div class="g2">`
      + `<div class="card" style="gap:3px"><span class="s">台股</span><span class="b ${cls(t(true))}" style="font-size:19px">${shown(t(true), 'TWD', 1)}</span></div><div class="card" style="gap:3px"><span class="s">美股代幣與加密</span><span class="b ${cls(t(false))}" style="font-size:19px">${shown(t(false), 'USDT', 1)}</span></div>`
      + (dl.length ? `<div class="card" style="gap:3px"><span class="s">當沖損益</span><span class="b ${cls(dn)}" style="font-size:19px">${hd ? '＊＊＊＊' : shown(dn, 'TWD', 1)}</span></div>` : '') + '</div>'
      + (l.length ? '<div>' + l.map((r) => `<button class="row item" data-a="hold" data-v="${esc(r.mk + ':' + r.sym)}"><span><span class="b">${esc(r.name ? r.name + ' ' + r.sym : r.sym)}</span><br><span class="s">${when(r.t)}　${r.kind === 'div' ? '現金股利' : '賣出 ' + f(r.qty, 8) + ' @ ' + fp(r.px)}</span></span><span class="b ${cls(r.net)}">${shown(r.net, r.mk === 'tw' ? 'TWD' : 'USDT', 1)}</span></button>`).join('') + '</div>' : '')
      + (dl.length ? `<h2>當沖損益</h2><div>${dl.map((r) => `<div class="row item" style="cursor:default"><span><span class="b">當沖損益・${Core.num(r.net) >= 0 ? '賺' : '虧'}</span><br><span class="s">${when(r.t)}${r.note ? '　' + esc(r.note) : ''}</span></span><span class="b ${cls(Core.num(r.net))}">${hd ? '＊＊＊＊' : shown(Core.num(r.net), 'TWD', 1)}</span></div>`).join('')}</div>` : '')
      + '<div class="s">點一筆可以看這檔的全部交易，也可以修改。已扣買賣手續費與證交稅，台股成本用先進先出，當沖只用當天買進的；美股代幣與加密用移動平均。當沖損益是直接記的結果，已含手續費與稅，自成一類，不算投入本金。</div>';
  }
  return o + '</main>';
}

// ---------- 記一筆 ----------
function newForm(mk, md, keep = {}) {
  const c = S.cfg, F = { mk, md, side: '', sym: '', name: '', px: '', size: '', t: localNow(), live: true, slOn: false, why: '', type: 'stock', typeSet: false, day: c.tw.day, feeX: '', merge: true, id: '', daySign: '', ...keep };
  if (mk === 'tw') Object.assign(F, { unit: c.tw.unit, disc: c.tw.disc });
  else if (md === 'perp') Object.assign(F, { unit: c.perp.unit, lev: c.perp.lev, mode: c.perp.mode, role: c.perp.role, sl: '', tp: '' }, perpFee(mk, c.perp.role));
  else Object.assign(F, { unit: c.spot.unit, rate: c.spot.fee, feeIn: c.spot.feeIn });
  return F;
}
const perpFee = (mk, role) => ({ rate: +(S.cfg.fee[mk + (role === 'maker' ? 'M' : 'T')] * (S.cfg.perp.bnb ? 0.9 : 1)).toFixed(6) });
const isPerp = (F) => F.mk !== 'tw' && F.md === 'perp';
function derive(F) {
  const px = num(F.px), size = num(F.size), lev = num(F.lev) || 1, date = F.t.slice(0, 10), out = [], err = [];
  if (F.side === 'day') { out.push(['當沖金額', money(size, 'TWD')]); if (!(size > 0)) err.push('填當沖損益金額'); return done({ amt: size }); }
  if (F.side === 'div') { out.push(['入帳金額', money(size, F.mk === 'tw' ? 'TWD' : 'USDT')]); if (!(size > 0)) err.push('填入帳金額'); return done({ amt: size }); }
  if (F.side === 'adj') { out.push(['庫存增減', sg(size, 8, 0)]); if (!size) err.push('填增加的數量，減少就填負數'); return done({ qty: size }); }
  let qty = Core.toQty(F.unit, size, px, lev);
  if (F.mk === 'tw' && Math.abs(qty - Math.round(qty)) > 1e-9) err.push('台股股數要是整數'); else if (F.mk === 'tw') qty = Math.round(qty);
  if (!F.side) err.push(isPerp(F) ? '選做多或做空' : '選買進或賣出');
  const free = F.mk === 'cr' && !isPerp(F) && String(F.px).trim() !== '' && Number(F.px) === 0; // 幣本位交易：價格 0 的買賣
  if (!(px > 0) && !free) err.push('填成交價'); if (!(size > 0)) err.push('填數量'); else if (free && !(qty > 0)) err.push('價格是 0 時，請改用數量輸入');
  const val = qty * px, override = String(F.feeX).trim() !== '';
  let fee, tax = 0;
  if (F.mk === 'tw') {
    fee = val ? Core.twFee(qty, px, num(F.disc), S.cfg.tw.minB, S.cfg.tw.minO) : 0;
    if (F.side === 'sell') tax = Core.twTax(qty, px, F.type, F.day, date);
    if (override) fee = num(F.feeX);
    out.push(['股數', f(qty, 3) + ' 股'], ['成交金額', money(val, 'TWD')], ['手續費', money(fee, 'TWD')]);
    if (F.side === 'sell') out.push([`證交稅 ${f(Core.twTaxRate(F.type, F.day, date) * 100, 2)}%`, money(tax, 'TWD')]);
    out.push([F.side === 'sell' ? '實收' : '應付', money(F.side === 'sell' ? val - fee - tax : val + fee, 'TWD')]);
  } else {
    fee = override ? num(F.feeX) : val * num(F.rate) / 100;
    out.push(['數量', f(qty, 8)], [isPerp(F) ? '名目價值' : '成交金額', money(val, 'USDT')]);
    if (isPerp(F)) {
      if (!(num(F.lev) >= 1)) err.push('槓桿至少 1 倍');
      out.push(['保證金', money(val / lev, 'USDT')], ['開倉手續費', f(fee, 4) + ' U']);
      const sl = F.slOn ? num(F.sl) : 0, bad = sl && F.side && px && (F.side === 'long' ? sl >= px : sl <= px);
      if (bad) err.push(F.side === 'long' ? '做多的停損要低於成交價' : '做空的停損要高於成交價');
      const risk = sl && !bad ? Math.abs(px - sl) * qty : 0;
      if (F.slOn && !sl) err.push('填停損價，或取消勾選停損');
      out.push(['碰停損約虧', !sl ? '未填' : bad ? '停損方向不對' : money(risk, 'USDT') + (S.cfg.perp.risk > 0 && risk > S.cfg.perp.risk ? `，超過你設的 ${f(S.cfg.perp.risk)} U` : '')]);
    } else {
      out.push(['手續費', F.side === 'buy' && F.feeIn === 'coin' && px ? `${f(fee / px, 8)} 顆（約 ${f(fee, 4)} U）` : f(fee, 4) + ' U']);
      if (F.side === 'buy') out.push(['實際入帳', f(F.feeIn === 'coin' && px ? qty - fee / px : qty, 8) + ' 顆']);
    }
  }
  if (fee < 0) err.push('手續費不能是負數');
  return done({ qty, px, fee, tax });
  function done(v) { if (F.side !== 'day' && !clean(F.sym)) err.unshift('填標的代號'); if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(F.t)) err.push('填成交時間'); else if (F.t > localNow()) err.push('成交時間在未來'); return { ...v, out, err }; }
}
const same = (F) => S.positions.find((p) => !p.del && p.mk === F.mk && p.sym === symOf(F) && p.dir === F.side && !Core.perp(p).closed && Core.perp(p).q > 0);
const symOf = (F) => { let s = clean(F.sym); if (isPerp(F) && s && !/(USDT|USDC)$/.test(s)) s += 'USDT'; return s; };
const OPEN = { tw: ['tw', 'spot'], 'us-perp': ['us', 'perp'], 'us-spot': ['us', 'spot'], 'cr-perp': ['cr', 'perp'], 'cr-spot': ['cr', 'spot'] };
const kindF = (F) => F.mk === 'tw' ? 'tw' : isPerp(F) ? (F.mk === 'us' ? 'up' : 'cp') : F.mk;
const inp = (k, l, F, ex = '') => `<label>${l}<input id="f-${k}" data-f="${k}" value="${esc(F[k])}" ${ex}></label>`, dec = 'inputmode="decimal" autocomplete="off"';
// 最近記過的標的，只記在這支手機
const recent = () => { try { const l = JSON.parse(store.get('recent') || '[]'); return Array.isArray(l) ? l : []; } catch { return []; } };
const remember = (m, c) => store.set('recent', JSON.stringify([[m, c], ...recent().filter((x) => x[0] !== m || x[1] !== c)].slice(0, 10)));
const setSym = (m, c, keep = {}) => {
  const [mk, md] = m === 'tw' ? ['tw', 'spot'] : m === 'up' ? ['us', 'perp'] : m === 'cp' ? ['cr', 'perp'] : [m, 'spot'], x = symInfo(m, c);
  const F = newForm(mk, md, { sym: c, name: m === 'tw' ? x?.n || S.trades.findLast((t) => t.mk === 'tw' && t.sym === c && t.name)?.name || '' : '', ...keep });
  if (m === 'tw') F.type = Core.guessType(c); else if (md === 'perp') F.lev = S.cfg.over[c]?.lev ?? S.cfg.perp.lev;
  if (F.unit === 'sh') F.unit = 'qty';
  S.form = F; S.watch = m + ':' + c;
  // 只抓這一檔的報價，抓到就更新畫面上的「最新」
  const k = S.watch; if (!price(m, c).ok && linked()) (m === 'tw' ? twse([k]) : binance([k])).then(() => { if (S.watch === k && S.tab === 'add') { paintCalc(); if (!S.form?.px) paintPx(); } });
};
function startAdd() { // 從「記一筆」進來：先帶上一次記的標的，沒有就空著
  const [mk, md] = OPEN[S.cfg.open] || OPEN['us-perp'], last = recent().find(([m]) => m === (mk === 'tw' ? 'tw' : md === 'perp' ? (mk === 'us' ? 'up' : 'cp') : mk));
  if (last) setSym(...last); else { S.form = newForm(mk, md); if (S.form.unit === 'sh') S.form.unit = 'qty'; S.watch = ''; }
}
const UNIT_N = (F) => F.mk === 'tw' ? { qty: '股', lot: '張' } : isPerp(F) ? { notional: 'USDT', margin: '保證金', qty: '數量' } : { amt: 'USDT', qty: '數量' };
const sizeName = (F) => ({ notional: '倉位（名目）', margin: '保證金', amt: '金額' })[F.unit] || '數量';
const quick = (F) => F.unit === 'lot' ? [1, 2, 5, 10] : F.unit === 'qty' ? (F.mk === 'tw' ? [1, 10, 100, 1000] : []) : [100, 500, 1000, 3000];
const own = (F) => isPerp(F) || F.id ? null : book().holdings.find((h) => h.mk === F.mk && h.sym === symOf(F));
const ownPct = (F, h) => ['qty', 'lot'].includes(F.unit) ? Math.min(100, Math.round(num(F.size) * (F.unit === 'lot' ? 1000 : 1) / h.qty * 100) || 0) : 0;
const pctBar = (id, v, min = 0) => `<input type="range" data-r="${id}" min="${min}" max="100" value="${v}" style="--p:${(v - min) / (100 - min) * 100}%" aria-label="百分比"><div class="tk">${(min ? [] : [0]).concat([25, 50, 75, 100]).map((x) => `<button type="button" data-a="pctTo" data-v="${id}|${x}" style="--x:${(x - min) / (100 - min) * 100}%">${x}%</button>`).join('')}</div>`;
const pill = (a, n) => `<button data-a="${a}">${n}${ic('dn')}</button>`;
const KIND_T = { up: '合約', cp: '合約', tw: '台股', us: '股票代幣', cr: '加密現貨' };
const pxLine = (F) => { if (!F.sym) return '打幾個字就能找，不用打全名'; const p = price(kindF(F), symOf(F)); return p.ok ? `最新 <b style="color:var(--ink)">${fp(p.px)}</b>　${esc(p.label)}` : S.autoErr[p.key] || (F.mk === 'tw' && S.twErr) ? esc(p.label) : '正在抓最新價…'; };
function paintPx() { const F = S.form, el = $('#f-px'), p = F.sym ? price(kindF(F), symOf(F)) : null; if (el) el.placeholder = p?.ok ? String(+p.px.toPrecision(10)) : '0'; const b = $('#lastB'); if (b) b.hidden = !p?.ok; }
// ---- 目前持有什麼：名單、下單畫面都用這個標出來，才知道會記到哪裡 ----
const SIDE_T = (c) => c.dir > 0 ? '多單' : '空單';
function heldList() { // 每個部位一筆 { m, c, t: 說明 }
  return [...S.positions.filter((p) => !p.del).map((p) => ({ p, c: Core.perp(p) })).filter(({ c }) => !c.error && !c.closed && c.q > 0).map(({ p, c }) => ({ m: p.mk === 'us' ? 'up' : 'cp', c: p.sym, d: c.dir, t: `${SIDE_T(c)} ${f(c.q, 8)}，均價 ${fp(c.avg)}` })),
    ...book().holdings.map((h) => ({ m: h.mk, c: h.sym, n: h.name, t: `${f(h.qty, 8)}${h.mk === 'tw' ? ' 股' : ''}，均價 ${fp(h.cost / h.qty)}` }))];
}
const root = (m, c) => m === 'tw' ? c : (m === 'us' ? c.replace(/B$/, '') : c.replace(/(.)(USDT|USDC)$/, '$1')); // TSLAUSDT、TSLAB 都是 TSLA
function heldBox(F) {
  if (!F.sym || F.id || F.side === 'div' || F.side === 'adj') return '';
  const P = isPerp(F), k = kindF(F), c = symOf(F), H = heldList(), me = H.filter((h) => h.m === k && h.c === c), oth = H.filter((h) => !(h.m === k && h.c === c) && k !== 'tw' && h.m !== 'tw' && root(h.m, h.c) === root(k, c));
  const more = oth.length ? `<div class="s">另外還持有 ${oth.map((h) => `${esc(h.c)} ${KIND_T[h.m]}（${h.t}）`).join('、')}，和這筆分開記。</div>` : '';
  if (!me.length) return `<div class="hb"><div><b>目前沒有 ${esc(c)} ${KIND_T[k]}</b>，這筆會記成新的${P ? '倉位' : '持股'}。</div>${more}</div>`.replace('持股', k === 'tw' ? '持股' : '持倉');
  if (!P) return `<div class="hb on"><div><b>已持有 ${esc(c)}</b>　${me[0].t}。這筆會和它一起算。</div>${more}</div>`;
  const dirs = [...new Set(me.map((h) => h.d > 0 ? '開多' : '開空'))];
  return `<div class="hb on"><div><b>已持有 ${esc(c)} 合約</b>　${me.map((h) => h.t).join('；')}</div>${seg('merge', [['1', '加到這個倉位'], ['', '另開新倉位']], F.merge ? '1' : '', '記到哪裡')}<div class="s">${F.merge ? `按「${dirs.join('」或「')}」會加進去，槓桿與停損沿用原倉位。${dirs.length === 1 ? `按「${dirs[0] === '開多' ? '開空' : '開多'}」會另開一個倉位。` : ''}要賣出或平倉，請到持倉按「平倉或減倉」。` : '不管開多或開空，都會記成另一個新倉位。'}</div>${more}</div>`;
}
function dayRecordsHtml() {
  const hd = hidden(), list = S.day.filter((r) => !r.del).sort((a, b) => b.t.localeCompare(a.t)), dels = S.db.day.filter((r) => r.del && !r.bad), amt = (r) => hd ? '＊＊＊＊' : money(Math.abs(Core.num(r.net)), 'TWD');
  return `<section><h2>當沖損益紀錄</h2><div>${list.map((r) => `<div class="item" style="cursor:default"><div class="row"><span><span class="b">${Core.num(r.net) >= 0 ? '賺' : '虧'} ${amt(r)}</span><br><span class="s">${when(r.t)}${r.note ? '　' + esc(r.note) : ''}</span></span><span class="row" style="gap:16px;flex:none"><button class="lnk" data-a="dayEdit" data-v="${esc(r.id)}">修改</button><button class="lnk" data-a="del" data-v="day/${esc(r.id)}">刪除</button></span></div></div>`).join('') || '<div class="s">還沒有紀錄</div>'}</div>${dels.length ? `<h2>已刪除（可復原）</h2>${dels.map((r) => `<div class="row item" style="cursor:default"><span>${Core.num(r.net) >= 0 ? '賺' : '虧'} ${amt(r)}<br><span class="s">${when(r.t)}</span></span><button class="lnk" data-a="restore" data-v="day/${esc(r.id)}">復原</button></div>`).join('')}` : ''}</section>`;
}
function addPage() {
  if (!S.form) startAdd();
  const F = S.form;
  if (F.side === 'day') {
    if (F.live) F.t = localNow();
    return `<header style="align-items:flex-start;flex-wrap:nowrap;gap:12px"><div style="flex:1;min-width:0">${F.id ? '<div class="s">修改紀錄</div>' : ''}<h1>當沖損益</h1><div class="s">只記結果，不用一筆一筆記買賣</div></div><button class="xb" data-a="leave" aria-label="關閉">${ic('x')}</button></header><main style="gap:14px;padding-top:10px;padding-bottom:130px">${notices()}
<div class="pl">${pill('kindS', '當沖損益')}</div>
<div class="col" style="gap:10px"><label>金額（NT$）<input id="f-size" data-f="size" inputmode="decimal" autocomplete="off" value="${esc(F.size)}" placeholder="只填正數，正負由下面按鈕決定"></label>
<button class="bx" data-a="timeS"><span><span class="s">時間</span><br><b id="tV">${F.live ? '現在' : when(F.t)}</b></span></button>
<div id="calc" aria-live="polite"></div></div>
<details class="more" ${S.more ? 'open' : ''}><summary data-a="moreT">備註</summary><div class="col"><label>備註（可不填）<input id="f-why" data-f="why" value="${esc(F.why)}"></label></div></details>
<div class="s">填的是扣掉手續費和稅以後的實際賺賠。台股買賣原本的「當沖」開關仍然保留；同一次當沖只能選一種記法，兩邊都記會算兩次。這筆只計入已實現損益，不影響持倉、成本或投入本金；會自動加減台股現金。</div>
${dayRecordsHtml()}</main>`;
  }
  const P = isPerp(F), div = F.side === 'div', adj = F.side === 'adj', special = div || adj, info = F.sym ? symInfo(kindF(F), symOf(F)) : null, U = UNIT_N(F);
  if (F.live) F.t = localNow();
  const h = special ? null : own(F), sv = h ? ownPct(F, h) : 0;
  const bx = (k, l, ph, extra = '') => `<div class="bx"><label>${l}<input id="f-${k}" data-f="${k}" ${dec} value="${esc(F[k])}" placeholder="${ph}"></label>${extra}</div>`;
  const pos = P ? calc().open.filter((o) => (o.p.mk === 'us') === (F.mk === 'us')) : [];
  const one = !!F.sym && !!store.get('one'), show = one ? pos.filter((o) => oneP(o) === oneOf(kindF(F), symOf(F))) : pos;
  return `<header style="align-items:flex-start;flex-wrap:nowrap;gap:12px"><div style="flex:1;min-width:0">${F.id ? `<div class="s">修改交易</div>` : ''}<button class="sb" data-a="symS" aria-label="搜尋標的${F.sym ? '，目前是 ' + esc(symOf(F)) : ''}">${ic('find')}<b>${F.sym ? esc(symOf(F)) : '<span class="s">打代號或名稱找標的</span>'}</b><span class="s">${F.sym ? '點這裡更換' : ''}</span></button><div class="s">${F.sym ? `<span class="tag">${info?.k || KIND_T[kindF(F)]}</span>${F.name ? '　' + esc(F.name) : ''}　` : ''}<span id="lastPx">${pxLine(F)}</span></div></div><button class="xb" data-a="leave" aria-label="關閉">${ic('x')}</button></header><main style="gap:14px;padding-top:10px;padding-bottom:130px">${notices()}${heldBox(F)}
<div class="pl">${P ? pill('kindS', '買賣') + pill('modeS', F.mode === 'cross' ? '全倉' : '逐倉') + pill('levS', f(num(F.lev)) + 'x') + pill('modeS', F.role === 'maker' ? '掛單' : '吃單') : pill('kindS', special ? SIDE[F.side] : '買賣') + (F.mk === 'tw' && !special ? pill('twS', F.day ? '當沖' : '現股') + pill('twS', f(num(F.disc)) + ' 折') : '')}</div>
<div class="tk2"><div>${special ? bx('size', div ? '入帳金額' : '增加的數量（減少填負數）', '0', `<button class="un" disabled>${div ? 'NT$' : F.mk === 'tw' ? '股' : '顆'}</button>`).replace('inputmode="decimal"', adj ? 'inputmode="text"' : 'inputmode="decimal"')
    : `${bx('px', '成交價', '0', '<button id="lastB" data-a="last" hidden>最新</button>')}
${bx('size', sizeName(F), '0', `<button class="un" data-a="unitS" aria-label="改輸入單位">${U[F.unit] || ''}${ic('dn')}</button>`)}
${quick(F).length ? `<div class="qk">${quick(F).map((x) => `<button data-a="sizeQ" data-v="${x}">${f(x)}</button>`).join('')}</div>` : ''}
${h ? `<div><div class="row s"><span>持有 ${f(h.qty, 8)}${F.mk === 'tw' ? ' 股' : ''}</span><b id="hpT" style="color:var(--ink)">${sv ? sv + '%' : ''}</b></div>${pctBar('h', sv)}</div>` : ''}
${P ? `<button class="ck" data-a="slT" aria-pressed="${!!F.slOn}"><i>${ic('ck')}</i>停損</button>${F.slOn ? bx('sl', '停損價', '0') + `<div class="qk">${[-5, -3, 3, 5].map((x) => `<button data-a="slQ" data-v="${x}">${x > 0 ? '+' : '−'}${Math.abs(x)}%</button>`).join('')}</div>` : ''}` : ''}`}
<button class="bx" data-a="timeS"><span><span class="s">成交時間</span><br><b id="tV">${F.live ? '現在' : when(F.t)}</b></span></button></div><div id="calc" aria-live="polite"></div></div>
${adj ? '<div class="s">用在配股、股票分割，或美股代幣股息再投入讓數量變多時。成本不變，均價會下降。</div>' : ''}
<details class="more" ${S.more ? 'open' : ''}><summary data-a="moreT">備註${special ? '' : '、實際手續費' + (F.mk === 'tw' ? '、標的類型' : '、費率')}</summary><div class="col">
<label>${P ? '進場理由' : '備註'}（可不填）<input id="f-why" data-f="why" value="${esc(F.why)}"></label>
${special ? '' : F.mk === 'tw' ? `<div class="g2"><label>標的類型<select id="f-type" data-f="type">${[['stock', '股票'], ['etf', 'ETF'], ['bond', '債券 ETF（被動）'], ['abond', '債券 ETF（主動）']].map(([v, n]) => `<option value="${v}" ${F.type === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>${inp('feeX', '實際手續費', F, dec + ' placeholder="空白＝自動算"')}</div>` : `<div class="g2">${inp('rate', '手續費率 %', F, dec)}${inp('feeX', '實際手續費 U', F, dec + ' placeholder="空白＝自動算"')}</div>`}
${F.mk === 'tw' ? inp('name', '名稱', F) : ''}</div></details>
${pos.length ? `<section><div class="tabs"><button aria-pressed="true" data-a="tab" data-v="pos">${F.mk === 'us' ? '美股等' : '加密'}持有合約（${show.length}）</button></div>${F.sym ? `<button class="ck" data-a="one" aria-pressed="${one}"><i>${ic('ck')}</i>只看目前標的 ${esc(root(kindF(F), symOf(F)))}</button>` : ''}${show.length ? '' : '<div class="s">目前沒有這個標的的合約倉位。</div>'}${show.slice(0, 20).map((o) => perpCard(o, {})).join('')}</section>` : ''}</main>`;
}
// 打字時只換右邊的換算和下面的按鈕，不重畫輸入欄，游標才不會跳
function paintCalc() {
  const F = S.form, box = $('#calc'); if (!box || !F) return;
  if (F.live) F.t = localNow();
  const P = isPerp(F), one = F.side === 'div' || F.side === 'adj' || F.side === 'day' || !!F.id, D = one ? [derive(F)] : (P ? ['long', 'short'] : ['buy', 'sell']).map((side) => derive({ ...F, side })), get = (d, k) => d.out.find((x) => x[0].startsWith(k))?.[1] ?? '—';
  let L;
  if (one) L = D[0].out;
  else if (P) { const [a, b] = D.map((d) => get(d, '碰停損')); L = [['保證金', get(D[0], '保證金')], ['名目', get(D[0], '名目')], ['數量', get(D[0], '數量')], ['碰停損約虧', a === '停損方向不對' ? b : a], ['手續費', get(D[0], '開倉手續費')]]; }
  else if (F.mk === 'tw') L = [['買進應付', get(D[0], '應付')], ['賣出實收', get(D[1], '實收')], ['手續費', get(D[0], '手續費')], ...D[1].out.filter((x) => x[0].startsWith('證交稅')).map((x) => ['賣出' + x[0], x[1]])];
  else L = [...D[0].out.filter((x) => x[0] !== '手續費'), ['手續費', get(D[1], '手續費')]];
  box.innerHTML = L.map(([a, b]) => `<div class="cv">${esc(a)}<b>${esc(b)}</b></div>`).join('');
  const lp = $('#lastPx'); if (lp) lp.innerHTML = pxLine(F);
  paintPx();
  let dock = $('#dock'); if (!dock) { dock = document.createElement('div'); dock.id = 'dock'; $('nav').append(dock); }
  const off = S.saving || !loaded(), grn = (k) => (S.cfg.col === 'green') === (k === 'u') ? ' g' : '';
  dock.innerHTML = `<div class="two">${F.side === 'day'
    ? (F.id ? `<button class="pri ${D[0].err.length ? 'off' : ''}" data-a="save" data-v="day" ${off ? 'disabled' : ''}>${S.saving ? '儲存中…' : '儲存修改（' + (F.daySign === 'loss' ? '虧' : '賺') + '）'}</button>`
      : [['u', 'win', '賺'], ['d', 'loss', '虧']].map(([c, v, n]) => `<button class="${c}${grn(c)} ${D[0].err.length ? 'off' : ''}" data-a="save" data-v="${v}" ${off ? 'disabled' : ''}>${S.saving ? '儲存中…' : n}</button>`).join(''))
    : (one ? `<button class="pri ${D[0].err.length ? 'off' : ''}" data-a="save" data-v="${F.side}" ${off ? 'disabled' : ''}>${S.saving ? '儲存中…' : F.id ? '儲存修改（' + SIDE[F.side] + '）' : '儲存' + SIDE[F.side]}</button>`
      : [['u', P ? 'long' : 'buy', P ? '開多' : '買進'], ['d', P ? 'short' : 'sell', P ? '開空' : '賣出']].map(([c, v, n], i) => `<button class="${c}${grn(c)} ${D[i].err.length ? 'off' : ''}" data-a="save" data-v="${v}" ${off ? 'disabled' : ''}>${S.saving && F.side === v ? '儲存中…' : n}</button>`).join(''))}</div>`;
}
// ---------- 選標的 ----------
const SYM_T = [['', '全部'], ['up', '美股等合約'], ['cp', '加密合約'], ['tw', '台股'], ['us', '股票代幣'], ['cr', '加密現貨']];
const mark = (t, q) => { const i = q ? t.toUpperCase().indexOf(q.toUpperCase()) : -1; return i < 0 ? esc(t) : esc(t.slice(0, i)) + '<mark>' + esc(t.slice(i, i + q.length)) + '</mark>' + esc(t.slice(i + q.length)); };
function paintSym() {
  const box = $('#symR'); if (!box) return;
  const q = S.q.trim(), k = q.replace(/(.)usdt$/i, '$1'), raw = clean(q);
  const H = heldList(), hv = (x) => H.filter((h) => h.m === x.m && h.c === x.c), lost = H.filter((h, i) => !symInfo(h.m, h.c) && H.findIndex((y) => y.m === h.m && y.c === h.c) === i).map((h) => ({ m: h.m, c: h.c, n: h.n || '', k: KIND_T[h.m] })); // 持有但不在名單上的也要找得到
  const l = q ? Core.symFind([...syms(), ...lost], q, S.qm) : recent().filter(([m]) => !S.qm || m === S.qm).map(([m, c]) => symInfo(m, c) || { m, c, n: '', k: KIND_T[m] });
  const dates = Object.values(S.lists.at).sort(), stale = dates[0] < localNow().slice(0, 10);
  box.innerHTML = `<div class="s" style="padding:4px 0">${q ? f(l.length, 0) + ' 個結果' + (l.length > 60 ? '，先顯示 60 個' : '') : l.length ? '最近記過' : '打代號或名稱開始找'}${stale ? `　名單最舊的一份是 ${md(dates[0])}` : ''}</div>`
    + l.slice(0, 60).map((x) => `<button type="button" class="res" data-a="sym" data-v="${x.m}|${esc(x.c)}"><span><b style="font-size:16px">${mark(x.c, k)}</b>${x.n ? `　<span class="s">${mark(x.n, q)}</span>` : ''}${hv(x).map((h) => `<br><span class="hd">持有中　${h.t}</span>`).join('')}</span><span class="tag">${x.k}</span></button>`).join('')
    + (raw && raw.length >= 2 && !l.some((x) => x.c === raw) ? `<button type="button" class="res" data-a="symNew"><span>名單沒有？自己輸入「<b>${esc(raw)}</b>」</span><span class="s">報價可能要手動補</span></button>` : '');
}
// 自己輸入：先選市場，才不會記錯地方
const symNewS = () => { const c = clean(S.q); sheet(`「${esc(c)}」是哪一種？`, `<div>${SYM_T.slice(1).map(([m, n]) => optRow('sym', m + '|' + (m === 'up' || m === 'cp' ? (/(USDT|USDC)$/.test(c) ? c : c + 'USDT') : c), n, false, m === 'up' || m === 'cp' ? '會補上 USDT' : '')).join('')}</div><div class="s">幣安沒有的標的抓不到自動報價，之後要在持倉手動補。</div>`); };
// ---------- 滑桿與滾輪 ----------
const LV = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20, 25, 30, 40, 50, 75, 100, 125, 150];
const lvIdx = (v) => { let i = 0; while (i < LV.length - 1 && LV[i + 1] <= v) i++; return i; };
const levBody = (v) => `<div class="lev"><button type="button" data-a="lvBy" data-v="-1" aria-label="槓桿減 1">−</button><div class="val" id="lvV">${f(v)}<small> 倍</small></div><button type="button" data-a="lvBy" data-v="1" aria-label="槓桿加 1">＋</button></div><div><input type="range" data-r="lev" min="0" max="${LV.length - 1}" value="${lvIdx(v)}" style="--p:${lvIdx(v) / (LV.length - 1) * 100}%" aria-label="槓桿" aria-valuetext="${f(v)} 倍"><div class="tk">${[1, 5, 10, 20, 50, 150].map((x) => `<button type="button" data-a="lvTo" data-v="${x}" style="--x:${lvIdx(x) / (LV.length - 1) * 100}%">${x}x</button>`).join('')}</div></div>`;
function setLev(v) {
  v = Math.max(1, Math.min(150, Math.round(v))); S.form.lev = v; $('#lvV').innerHTML = f(v) + '<small> 倍</small>';
  const r = $('[data-r=lev]', dlg); r.value = lvIdx(v); r.style.setProperty('--p', lvIdx(v) / (LV.length - 1) * 100 + '%'); r.setAttribute('aria-valuetext', v + ' 倍');
  $$('.pl [data-a=levS]').forEach((b) => { b.firstChild.textContent = v + 'x'; }); paintCalc();
}
const wheel = (id, cols) => `<div class="wh" style="grid-template-columns:${cols.map((c) => c.w || '1fr').join(' ')}">${cols.map((c) => `<div data-wh="${id}" tabindex="0" role="listbox" aria-label="${c.l}">${c.o.map((o, j) => `<button type="button" tabindex="-1" role="option" data-a="wheelTo" data-v="${j}" class="${j === c.s ? 'on' : ''}" aria-selected="${j === c.s}">${o}</button>`).join('')}</div>`).join('')}</div>`;
// 程式把滾輪捲到定位時不算使用者改的
const setWheels = () => $$('[data-wh]').forEach((w) => { w._q = 1; w.scrollTop = [...w.children].findIndex((x) => x.classList.contains('on')) * 40; setTimeout(() => { w._q = 0; }, 160); });
const DISC = Array.from({ length: 91 }, (_, i) => +(1 + i * 0.1).toFixed(1));
const days30 = () => { const t = localNow().slice(0, 10); return Array.from({ length: 30 }, (_, i) => Core.isoAdd(t, i - 29)); };
function wheelEnd(w) {
  if (w._q || !w.isConnected || !S.form) return;
  const i = Math.max(0, Math.min(w.children.length - 1, Math.round(w.scrollTop / 40)));
  [...w.children].forEach((b, j) => { b.classList.toggle('on', j === i); b.setAttribute('aria-selected', j === i); });
  if (w.dataset.wh === 'disc') { S.form.disc = DISC[i]; $$('.pl [data-a=twS]')[1].firstChild.textContent = f(DISC[i]) + ' 折'; return paintCalc(); }
  const [d, h, m] = $$('[data-wh=t]').map((x) => [...x.children].findIndex((b) => b.classList.contains('on')));
  setTime(`${days30()[d]}T${pad(h)}:${pad(m)}`); const o = $('#tO'); if (o) o.value = S.form.t;
}
const setTime = (t) => { S.form.t = t; S.form.live = false; const v = $('#tV'); if (v) v.textContent = when(t); paintCalc(); };
function rangeIn(t) {
  if (t.dataset.r === 'lev') return setLev(LV[+t.value]);
  act.pctTo(t.dataset.r + '|' + t.value);
}
const syncClose = () => { const fm = $('form[data-submit=close]', dlg), q = Core.perp(S.positions.find((x) => x.id === fm.dataset.id)).q, v = Math.max(1, Math.min(100, Math.round(num(fm.elements.qty.value) / q * 100) || 1)), r = $('[data-r=c]', dlg); r.value = v; r.style.setProperty('--p', (v - 1) / 99 * 100 + '%'); $('#cpc').textContent = v + '%'; };
const addAct = {
  leave: () => { const b = S.back === 'add' ? 'pos' : S.back; act.tab(b); },
  symS: () => { S.q = ''; S.qm = ''; sheet('選標的', `<input id="symQ" placeholder="例如 2330、台積、nvda、btc" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="搜尋代號或名稱"><div class="tabs" id="symT" role="group" aria-label="種類">${SYM_T.map(([v, n]) => `<button type="button" data-a="symT" data-v="${v}" aria-pressed="${!v}">${n}</button>`).join('')}</div><div id="symR"></div>`); dlg.className = 'full'; paintSym(); $('#symQ').focus(); },
  symT: (v) => { S.qm = v; $$('#symT button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === v)); paintSym(); $('#symR').scrollTop = 0; },
  symNew: symNewS, merge: (v) => { S.form.merge = !!v; render(); }, newVer: () => location.reload(),
  sym: (v) => { const i = v.indexOf('|'), m = v.slice(0, i), c = v.slice(i + 1), F = S.form; dlg.close();
    if (F.id) { if (m !== F.mk) return toast('修改交易時不能換市場。要換的話請刪掉這筆再重記。'); F.sym = c; F.name = symInfo(m, c)?.n || (c === F.sym ? F.name : ''); if (m === 'tw') F.type = Core.guessType(c); return render(); }
    setSym(m, c, { t: F.t, live: F.live }); render(); scrollTo(0, 0); },
  trade: (v) => { const [k, side] = v.split('|'), i = k.indexOf(':'), m = k.slice(0, i), c = k.slice(i + 1); dlg.close(); S.back = 'pos'; setSym(m, c); S.tab = 'add'; render(); scrollTo(0, 0); if (side === 'sell') act.pctTo('h|100'); },
  last: () => { const F = S.form, p = price(kindF(F), symOf(F)); if (!p.ok) return toast('現在沒有當期報價，請自己填成交價'); F.px = String(+p.px.toPrecision(10)); $('#f-px').value = F.px; paintCalc(); },
  sizeQ: (v) => { S.form.size = v; $('#f-size').value = v; paintCalc(); },
  slT: () => { S.form.slOn = !S.form.slOn; render(); },
  slQ: (v) => { const F = S.form, p = num(F.px); if (!(p > 0)) return toast('先填成交價，才能算停損'); F.sl = String(+(p * (1 + v / 100)).toPrecision(6)); $('#f-sl').value = F.sl; paintCalc(); },
  moreT: () => { S.more = !S.more; },
  pctTo: (v) => { const [id, x] = v.split('|'), n = +x, r = $(`[data-r=${id}]`); if (!r) return; r.value = n; r.style.setProperty('--p', (n - r.min) / (100 - r.min) * 100 + '%');
    if (id === 'c') { const fm = r.closest('form'), q = Core.perp(S.positions.find((y) => y.id === fm.dataset.id)).q; $('#cpc').textContent = n + '%'; fm.elements.qty.value = n === 100 ? +q.toFixed(8) : +(q * n / 100).toPrecision(6); fm.dataset.by = 'qty'; return estClose(); }
    const F = S.form, h = own(F); if (!h) return; F.unit = 'qty'; const q = F.mk === 'tw' ? Math.floor(h.qty * n / 100 + 1e-9) : n === 100 ? h.qty : +(h.qty * n / 100).toPrecision(6); F.size = q ? String(+q.toFixed(12)) : ''; $('#f-size').value = F.size; $('.un').firstChild.textContent = UNIT_N(F).qty; $('#hpT').textContent = n + '%'; paintCalc(); },
  unitS: () => { const F = S.form, U = UNIT_N(F), N = { notional: '倉位名目（USDT）', margin: '保證金（USDT）', amt: '金額（USDT）', qty: F.mk === 'tw' ? '股' : '數量（顆、股）', lot: '張（1,000 股）' }; sheet('輸入單位', `<div>${Object.keys(U).map((u) => optRow('unit', u, N[u], u === F.unit)).join('')}</div>`); },
  unit: (v) => { const F = S.form; if (F.unit !== v) { F.unit = v; F.size = ''; } dlg.close(); render(); },
  levS: () => sheet('調整槓桿', levBody(num(S.form.lev) || 1) + '<button type="button" class="btn pri" data-a="x">確認</button>'), lvBy: (v) => setLev(num(S.form.lev) + +v), lvTo: (v) => setLev(+v),
  modeS: () => { const F = S.form; sheet('倉位設定', `<div><div class="s" style="margin-bottom:6px">保證金模式</div>${seg('mode', [['iso', '逐倉'], ['cross', '全倉']], F.mode, '保證金模式')}</div><div><div class="s" style="margin-bottom:6px">成交方式（手續費率 ${f(num(F.rate), 4)}%）</div>${seg('role', [['taker', '吃單'], ['maker', '掛單']], F.role, '成交方式')}</div><button type="button" class="btn pri" data-a="x">確認</button>`); },
  mode: (v) => { S.form.mode = v; render(); act.modeS(); }, role: (v) => { Object.assign(S.form, { role: v }, perpFee(S.form.mk, v)); render(); act.modeS(); },
  twS: () => { const F = S.form, i = DISC.indexOf(num(F.disc)); sheet('台股設定', `<div><div class="s" style="margin-bottom:6px">交易類型</div>${seg('day', [['', '現股'], ['1', '當沖']], F.day ? '1' : '', '交易類型')}</div><div><div class="s">手續費折數</div>${wheel('disc', [{ l: '手續費折數', o: DISC.map((x) => f(x) + ' 折'), s: i < 0 ? 55 : i }])}</div><button type="button" class="btn pri" data-a="x">確認</button>`); },
  day: (v) => { S.form.day = !!v; render(); act.twS(); },
  kindS: () => { const F = S.form; if (F.id) return toast('修改紀錄時不能換類型。要換的話請刪掉這筆再重記。'); sheet('要記什麼', `<div>${[['', '買賣'], ...(F.mk === 'tw' ? [['div', '現金股利']] : []), ['day', '當沖損益'], ['adj', '數量調整（配股、分割）']].map(([v, n]) => optRow('kind', v, n, (['div', 'day', 'adj'].includes(F.side) ? F.side : '') === v)).join('')}</div>`); },
  kind: (v) => { Object.assign(S.form, { side: v, size: '', daySign: '' }); dlg.close(); render(); },
  timeS: () => { const F = S.form, D = days30(), d = F.t.slice(0, 10), i = D.indexOf(d), nm = (x, j) => j === 29 ? '今天' : j === 28 ? '昨天' : `${+x.slice(5, 7)}/${+x.slice(8)} ${'日一二三四五六'[new Date(x + 'T00:00:00Z').getUTCDay()]}`;
    sheet('成交時間', `${wheel('t', [{ l: '日期', w: '1.6fr', o: D.map(nm), s: i < 0 ? 0 : i }, { l: '時', o: Array.from({ length: 24 }, (_, x) => pad(x)), s: +F.t.slice(11, 13) }, { l: '分', o: Array.from({ length: 60 }, (_, x) => pad(x)), s: +F.t.slice(14, 16) }])}<label class="s">超過 30 天前，從這裡選<input type="datetime-local" id="tO" data-f="t" max="${localNow()}" value="${esc(F.t)}"></label><div class="g2"><button type="button" class="btn" data-a="nowT">用現在時間</button><button type="button" class="btn pri" data-a="x">完成</button></div>`); },
  nowT: () => { S.form.live = true; S.form.t = localNow(); dlg.close(); $('#tV').textContent = '現在'; paintCalc(); },
  wheelTo: (v, b) => b.parentNode.scrollTo({ top: v * 40, behavior: 'smooth' }),
  sortS: () => { const Z = getSort(); sheet('排序', `<div>${Object.entries(SORT_N).filter(([k]) => k !== 'p' || getPper()).map(([k, n]) => optRow('sort', k, n, k === Z.k, k === Z.k ? SORT_T[k][Z.d === 'desc' ? 1 : 0] + '，再點反過來' : '')).join('')}</div><button type="button" class="btn pri" data-a="x">完成</button>`); },
  grpS: () => sheet('分組', `<div>${Object.entries(GRP_N).map(([k, n]) => optRow('grp', k, n, k === getGrp())).join('')}</div>`),
  save: (v) => { const F = S.form; if (F.side !== 'day') F.side = v; if (F.live) F.t = localNow(); const d = derive(F); if (d.err.length) { if (!F.id && !['div', 'day', 'adj'].includes(F.side)) F.side = ''; return toast('還要：' + d.err.join('、')); } if (F.side === 'day') return daySave(v === 'win' ? d.amt : v === 'loss' ? -d.amt : (F.daySign === 'loss' ? -d.amt : d.amt)); return saveForm(); }
};

// ---------- 設定 ----------
const SETS = [
  ['共用', [['open', '記一筆先開啟', [['us-perp', '美股合約'], ['cr-perp', '加密合約'], ['tw', '台股'], ['us-spot', '美股代幣'], ['cr-spot', '加密現貨']]], ['col', '漲跌顏色', [['red', '紅漲綠跌'], ['green', '綠漲紅跌']]]]],
  ['合約（美股、加密共用）', [['perp.lev', '槓桿（倍）'], ['perp.mode', '保證金模式', [['iso', '逐倉'], ['cross', '全倉']]], ['perp.unit', '倉位輸入單位', [['notional', '名目 U'], ['margin', '保證金 U'], ['qty', '數量']]], ['perp.role', '成交方式', [['taker', '吃單'], ['maker', '掛單']]], ['perp.risk', '每筆風險上限（U）']]],
  ['合約手續費（%）', [['fee.usM', '美股掛單'], ['fee.usT', '美股吃單'], ['fee.crM', '加密掛單'], ['fee.crT', '加密吃單'], ['perp.bnb', '用 BNB 付（打 9 折）', [['false', '否'], ['true', '是']]]]],
  ['台股', [['tw.unit', '數量單位', [['sh', '股'], ['lot', '張']]], ['tw.day', '交易類型', [['false', '現股'], ['true', '當沖']]], ['tw.disc', '手續費折數'], ['tw.minB', '整股最低（元）'], ['tw.minO', '零股最低（元）']]],
  ['現貨（美股代幣、加密）', [['spot.unit', '輸入單位', [['amt', '金額 U'], ['qty', '數量']]], ['spot.fee', '手續費率（%）'], ['spot.feeIn', '買進手續費', [['coin', '扣買到的幣'], ['quote', '扣 USDT 或 BNB']]]]]
];
const getp = (o, p) => p.split('.').reduce((a, k) => a?.[k], o);
function setPage() {
  const dels = [...S.db.trades.filter((t) => t.del && !t.bad).map((t) => ({ c: 'trades', d: t })), ...S.positions.filter((t) => t.del).map((t) => ({ c: 'positions', d: t }))];
  return head('設定', '<span class="hs">預設值只影響之後的新交易</span>') + `<main style="gap:24px">${notices()}<button class="lnk" style="text-align:left" data-a="tab" data-v="home">‹ 總覽</button>${SETS.map(([t, rs]) => `<section class="set"><h2>${t}</h2>${rs.map(([k, l, o]) => { const v = getp(S.cfg, k); return `<label>${l}${o ? `<select data-s="${k}">${o.map(([a, n]) => `<option value="${a}" ${String(v) === a ? 'selected' : ''}>${n}</option>`).join('')}</select>` : `<input data-s="${k}" value="${esc(v)}" inputmode="decimal">`}</label>`; }).join('')}</section>`).join('')}
<section class="set"><h2>個別標的的槓桿</h2>${Object.entries(S.cfg.over).map(([k, v]) => `<label>${esc(k)}<span class="row"><input data-o="${esc(k)}" value="${esc(v.lev)}" inputmode="decimal" style="width:90px"><button class="lnk" data-a="overDel" data-v="${esc(k)}">移除</button></span></label>`).join('')}<div class="row" style="padding-top:10px"><input id="ovS" placeholder="BTCUSDT" aria-label="標的" style="flex:1;text-align:left"><input id="ovL" placeholder="倍數" aria-label="槓桿倍數" inputmode="decimal" style="width:80px"><button class="btn" data-a="overAdd">加入</button></div></section>
${rtSec()}
${listSec()}
<section class="col" style="gap:8px"><h2>資料與連線</h2><span class="s">app 版本 ${VER}</span><span class="s">${loaded() ? `已連到試算表，${S.db.trades.length} 筆交易、${S.db.positions.length} 個合約倉位、${f(S.hist.months.reduce((a, m) => a + m.n + m.ns, 0), 0)} 筆合約歷史` : '還沒連上試算表'}</span><button class="btn" data-a="reload">重新讀取</button><button class="btn" data-a="csv" ${loaded() ? '' : 'disabled'}>匯出全部交易（CSV）</button><span class="s">資料本來就存在 Google 試算表；CSV 是多一份備份，用 Excel 可以直接開。</span><button class="btn bad" data-a="unlink">中斷這支手機的連線</button><span class="s">只會清掉這支手機存的連線資料和快取，試算表裡的資料不受影響。之後要重新掃 QR 碼。</span></section>
${pendList()}${dels.length ? `<section><h2>已刪除（可復原）</h2>${dels.map(({ c, d }) => `<div class="row item" style="cursor:default"><span>${esc(d.sym)}<br><span class="s">${when(d.t || d.fills?.[0]?.t)}</span></span><button class="lnk" data-a="restore" data-v="${c}/${esc(d.id)}">復原</button></div>`).join('')}</section>` : ''}
<div class="s">報價：台股盤中由手機向富果抓（要先貼金鑰），收盤價由 Google 代抓證交所與櫃買（興櫃用最後成交價），休市日依證交所公告；其他由手機直接向幣安抓。費率查證日 2026-12-27，為幣安一般用戶牌價；你的帳戶若有 VIP 或推薦碼折扣，請自行修改。股票合約費率是促銷價，幣安可能調整。</div></main>`;
}
// ---------- 待處理：缺買進或成本的紀錄，補齊之前不列入計算 ----------
const what = (t) => t.side === 'adj' ? `目前持有 ${f(t.qty, 8)} 股` : `${SIDE[t.side]} ${f(t.qty, 8)} 股 @ ${fp(t.px)}`;
function pendList() {
  const l = [...S.pend].sort((a, b) => a.t.localeCompare(b.t) || (a.at || 0) - (b.at || 0));
  return l.length ? `<section><h2>待處理（${l.length} 筆，沒有列入計算）</h2><div class="s">這些紀錄找不到買進或成本。補上之後才會列入持倉與損益。</div><details><summary class="lnk" style="line-height:44px;cursor:pointer">顯示清單</summary>${l.map((t) => `<div class="row item" style="cursor:default"><span><span class="b">${esc(t.name)} ${esc(t.sym)}</span><br><span class="s">${esc(t.t.slice(0, 10))}　${what(t)}</span></span><button class="lnk" style="flex:none" data-a="pend" data-v="${esc(t.id)}">補資料</button></div>`).join('')}</details></section>` : '';
}
function pendDlg(id) {
  const p = S.pend.find((x) => x.id === id); if (!p) return;
  const own = p.side === 'adj', day = p.t.slice(0, 10);
  openDlg(`<form data-submit="pend" data-id="${esc(id)}"><div><h2>${esc(p.name)} ${esc(p.sym)}</h2><div class="s">${esc(day)}　${what(p)}</div></div>
<div class="s">${own ? '填這些股數的買進日期和成本，存了就會出現在持倉。' : `填這 ${f(p.qty, 8)} 股當初的買進日期和價格，會補一筆買進，並把這筆賣出列入計算。`}</div>
<label>買進日期<input type="date" name="d" max="${esc(day)}" value="${own ? '' : esc(day)}" required></label><div class="g2"><label>每股買進價<input name="px" inputmode="decimal" autocomplete="off" required></label><label>買進手續費（可不填）<input name="fee" inputmode="decimal" autocomplete="off"></label></div>
<div class="s" id="dErr" role="alert"></div>${rowbtn('儲存')}${own ? '' : `<button type="button" class="btn" data-a="pendOn" data-v="${esc(id)}">買進已經記好了，直接列入</button>`}<button type="button" class="btn bad" data-a="del" data-v="trades/${esc(id)}">刪除這筆</button></form>`);
}
// 補上買進後先試算，對不起來就不寫。分兩次寫入：先買進、再把賣出列入；中途斷掉可以再按一次
async function pendSave(id, v) {
  const p = S.pend.find((x) => x.id === id); if (!p) throw { msg: '這筆已經在別處處理過了。' };
  const own = p.side === 'adj', sell = { ...p, pending: false, why: '' }; let buy = null;
  if (v) {
    const px = num(v.px), fee = num(v.fee), day = p.t.slice(0, 10);
    if (!(px > 0)) throw { msg: '買進價要大於 0。' }; if (fee < 0) throw { msg: '手續費不能是負數。' };
    if (!/^\d{4}-\d\d-\d\d$/.test(v.d) || v.d > day) throw { msg: own ? '買進日期不對。' : '買進日期不能晚於賣出。' };
    buy = { id: own ? p.id : p.id + '-b', v: 1, mk: p.mk, sym: p.sym, name: p.name, side: 'buy', t: v.d + 'T08:59', why: '補登待處理的買進', at: 0, qty: p.qty, px, fee, tax: 0, type: p.type || Core.guessType(p.sym), day: false, disc: p.disc || S.cfg.tw.disc, src: 'app 補登', pending: false };
  }
  const add = own ? [buy] : [buy, sell].filter(Boolean), ids = add.map((x) => x.id);
  const bad = Core.spot([...S.trades.filter((x) => !ids.includes(x.id)), ...add]).errors;
  if (bad.length > book().errors.length) throw { msg: `${p.sym} 的買進股數還不夠，請先補上買進。` };
  for (const x of add) await write('trades/' + x.id, (c) => ({ ...(c || {}), ...x }));
}
// ---------- 本金頁（台股資金進出 / U 紀錄） ----------
const newU = (keep = {}) => ({ id: '', side: 'buy', t: localNow(), twd: '', usdt: '', note: '', ...keep });
const newC = (keep = {}) => ({ id: '', side: 'in', t: localNow(), twd: '', note: '', at: 0, ...keep });
const hideTxt = (v) => hidden() ? '＊＊＊＊' : v;
function usdtPage() {
  const tab = S.cTab === 'u' ? 'u' : 'tw', H = hideTxt, b = Core.usdtBook(S.usdt), k = Core.capital(S.cash, S.usdt);
  return head('本金', '<button class="lnk" style="color:#fff" data-a="tab" data-v="home">‹ 總覽</button>') + `<main>${notices()}
${tabs('cTab', [['tw', '台股'], ['u', 'U']], tab, '本金分頁')}
<div class="s">買 U 的台幣另外算，不扣也不加台股本金。只有真的從台股那邊把錢拿出來買 U 時，才先記一筆「拿出」。以前投入的錢，用一筆「放入」填當時的日期，備註寫「期初」。</div>
${k.extra > 0 ? `<div class="warn">台股本金已全部拿回，另外多拿 ${H(money(k.extra, 'TWD'))}</div>` : ''}
<div class="g2 card"><div style="grid-column:1/-1">${kv('總投入本金', H(money(k.total, 'TWD')))}</div>${kv('台股本金', H(money(k.tw, 'TWD')))}${kv('U 本金', H(money(k.u, 'TWD')))}</div>
${tab === 'tw' ? cashSection(k) : uSection(b)}</main>`;
}
function twCashSection() {
  const P = twCashInfo(calc()), H = hideTxt, a = S.twAnchor, F = (S.twCashForm ||= newTwCashForm());
  const anchorLine = a ? `${when(a.t)} 填 ${H(money(num(a.bank) + num(a.pend), 'TWD'))}<span class="s">（餘額 ${H(money(num(a.bank), 'TWD'))}＋未入帳 ${H(money(num(a.pend), 'TWD'))}）</span>` : '還沒填餘額';
  return `<section class="col" style="gap:10px"><div class="row"><h2>台股現金</h2><button class="lnk" data-a="twCashOpen">重填餘額</button></div>
<div class="card" style="gap:6px"><span class="s">現在推算的現金</span><b style="font-size:20px;overflow-wrap:anywhere">${P.cash === null ? '還沒填' : H(money(P.cash, 'TWD'))}</b><span class="s">${anchorLine}</span></div>
${P.cash !== null && P.cash < 0 ? '<div class="warn" role="alert">現金變成負的，可能有交易或放入沒記到，請重填餘額</div>' : ''}
${F.open ? `<div class="card col" style="gap:10px"><label>時間<input id="tc-t" data-tc="t" type="datetime-local" max="${localNow()}" value="${esc(F.t)}"></label>
<label>交割戶餘額（NT$，必填，可填 0）<input id="tc-bank" data-tc="bank" inputmode="decimal" autocomplete="off" value="${esc(F.bank)}"></label>
<label>還沒入帳的淨額（可不填，要付錢出去選「要付出」）<input id="tc-pend" data-tc="pend" inputmode="decimal" autocomplete="off" value="${esc(F.pend)}"></label>
${seg('twCashSign', [['1', '會入帳'], ['-1', '要付出']], String(F.sign), '未入帳正負')}
<div class="s">填這個時間點的數字。之後的買賣、股利、放入拿出、台股當沖會自動加減；和交割戶對不上時再重填。</div>
<div id="twCashCalc"></div></div>` : ''}</section>`;
}
function twCashCheck(F) {
  const bank = decOf(F.bank), pendRaw = decOf(F.pend), err = [];
  if (bank === null || bank < 0) err.push('交割戶餘額填 0 或正數');
  if (F.pend.trim() !== '' && pendRaw === null) err.push('還沒入帳的淨額填數字');
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(F.t)) err.push('填時間'); else if (F.t > localNow()) err.push('時間在未來');
  const pend = pendRaw === null ? 0 : pendRaw < 0 ? pendRaw : pendRaw * (F.sign === -1 ? -1 : 1);
  return { rec: { t: F.t, bank: bank || 0, pend, at: Date.now(), del: false }, err };
}
function paintTwCash() {
  const box = $('#twCashCalc'), F = S.twCashForm; if (!box || !F || !F.open) return;
  const c = twCashCheck(F), H = hideTxt;
  box.innerHTML = `<div class="card" style="gap:7px" aria-live="polite"><div class="row" style="font-size:14px"><span>起點現金</span><b>${c.err.length ? '—' : H(money(c.rec.bank + c.rec.pend, 'TWD'))}</b></div></div>
<div class="g2" style="margin-top:12px"><button type="button" class="btn" data-a="twCashCancel">取消</button><button type="button" class="btn pri" data-a="twCashSave" ${c.err.length || S.saving || !loaded() ? 'disabled' : ''}>${S.saving ? '儲存中…' : '儲存餘額'}</button></div>
${c.err.length ? `<div class="s" style="margin-top:6px">還要：${esc(c.err.join('、'))}</div>` : ''}`;
}
async function twCashSave() {
  const F = S.twCashForm, c = twCashCheck(F); if (!F || c.err.length || S.saving) return;
  S.saving = true; paintTwCash();
  const prev = S.twAnchor;
  try {
    await write('config/twcash', () => ({ ...c.rec }));
    S.prevTwAnchor = prev; S.twCashForm = null; render();
    toast('已存到試算表', async () => {
      try {
        await write('config/twcash', () => S.prevTwAnchor ? { ...S.prevTwAnchor, del: false } : { t: '', bank: 0, pend: 0, del: true, at: Date.now() });
        render(); toast('已復原台股現金起點');
      } catch (e) { toast('沒有復原：' + why(e)); }
    });
  } catch (e) { toast('沒有儲存：' + why(e)); }
  S.saving = false; paintTwCash(); paintC();
}
function cashSection(k) {
  const C = (S.cform ||= newC()), list = [...S.cash].sort((a, b) => b.t.localeCompare(a.t) || (b.at || 0) - (a.at || 0)), dels = S.db.cash.filter((r) => r.del && !r.bad), H = hideTxt;
  return twCashSection() + `<section class="col" style="gap:12px"><h2>${C.id ? '修改紀錄' : '記台股資金進出'}</h2>${C.id ? '<button class="lnk" style="text-align:left" data-a="cCancel">取消修改</button>' : ''}
${seg('cSide', [['in', '放入'], ['out', '拿出']], C.side, '資金進出')}
<label>時間<input id="c-t" data-c="t" type="datetime-local" value="${esc(C.t)}"></label>
<label>台幣金額（NT$）<input id="c-twd" data-c="twd" inputmode="decimal" autocomplete="off" value="${esc(C.twd)}"></label>
<label>備註（可不填）<input id="c-note" data-c="note" value="${esc(C.note)}"></label><div id="cCalc"></div></section>
<section><h2>全部紀錄</h2>${list.map((r) => `<div class="item" style="cursor:default"><div class="row"><span><b>${r.side === 'out' ? '拿出' : '放入'} ${H(money(r.twd, 'TWD'))}</b><br><span class="s">${when(r.t)}${r.note ? '　' + esc(r.note) : ''}</span></span><span class="row" style="gap:16px;flex:none"><button class="lnk" data-a="cEdit" data-v="${esc(r.id)}">修改</button><button class="lnk" data-a="cDel" data-v="${esc(r.id)}">刪除</button></span></div></div>`).join('') || '<div class="s">還沒有紀錄</div>'}</section>
${dels.length ? `<section><h2>已刪除（可復原）</h2>${dels.map((r) => `<div class="row item" style="cursor:default"><span>${r.side === 'out' ? '拿出' : '放入'} ${H(money(r.twd, 'TWD'))}<br><span class="s">${when(r.t)}</span></span><button class="lnk" data-a="restore" data-v="cash/${esc(r.id)}">復原</button></div>`).join('')}</section>` : ''}
<div class="s">台股本金＝放入合計−拿出合計；拿出可以多於放入（連獲利一起拿走），結果是負數時代表本金已全部拿回，另外多拿。平均成本、匯差、全 app 換算用的匯率都不變。</div>`;
}
function uSection(b) {
  const U = (S.uform ||= newU()), pnl = b.realized.reduce((a, r) => a + r.pnl, 0), H = hideTxt;
  const real = Object.fromEntries(b.realized.map((r) => [r.id, r])), bad = Object.fromEntries(b.errors.map((e) => [e.id, e.msg]));
  const list = [...S.usdt].sort((x, y) => y.t.localeCompare(x.t)), dels = S.db.usdt.filter((r) => r.del && !r.bad);
  return `${b.errors.length ? `<div class="warn" role="alert"><b>這些紀錄對不起來，沒有列入計算：</b>${b.errors.map((e) => `<span>${esc(e.msg)}</span>`).join('')}</div>` : ''}
<div class="g3 card">${kv('平均成本', b.rate === null ? '—' : f(b.rate, 4) + ' TWD')}${kv('持有', H(f(b.qty, 2) + ' U'))}${kv('賣出匯差', b.realized.length ? `<span class="${cls(pnl)}">${H(money(pnl, 'TWD', 1))}</span>` : '—')}</div>
<section class="col" style="gap:12px"><h2>${U.id ? '修改紀錄' : '記一筆'}</h2>${U.id ? '<button class="lnk" style="text-align:left" data-a="uCancel">取消修改</button>' : ''}
${seg('uSide', [['buy', '用台幣買 USDT'], ['sell', '賣 USDT 換回台幣']], U.side, '方向')}
<label>時間<input id="u-t" data-u="t" type="datetime-local" value="${esc(U.t)}"></label>
<div class="g2"><label>${U.side === 'buy' ? '付了多少台幣' : '實際拿回多少台幣'}<input id="u-twd" data-u="twd" inputmode="decimal" autocomplete="off" value="${esc(U.twd)}"></label><label>${U.side === 'buy' ? '實際到帳 USDT' : '賣掉多少 USDT'}<input id="u-usdt" data-u="usdt" inputmode="decimal" autocomplete="off" value="${esc(U.usdt)}"></label></div>
<div class="s">手續費已經含在實際數字裡，不用另外填。</div>
<label>備註（可不填）<input id="u-note" data-u="note" value="${esc(U.note)}"></label><div id="uCalc"></div></section>
<section><h2>全部紀錄</h2>${list.map((r) => `<div class="item" style="cursor:default"><div class="row"><span><b>${r.side === 'buy' ? '買進' : '賣出'} ${H(f(r.usdt, 2) + ' U')}</b><br><span class="s">${when(r.t)}　${H(money(r.twd, 'TWD'))}，每 U ${H(f(r.twd / r.usdt, 4))}${r.note ? '　' + esc(r.note) : ''}</span></span><span class="r">${real[r.id] ? `<span class="${cls(real[r.id].pnl)}">${H(money(real[r.id].pnl, 'TWD', 1))}</span>` : ''}</span></div>${bad[r.id] ? `<div class="s" style="color:var(--red)">${esc(bad[r.id])}</div>` : ''}<div class="row" style="justify-content:flex-start;gap:20px"><button class="lnk" data-a="uEdit" data-v="${esc(r.id)}">修改</button><button class="lnk" data-a="uDel" data-v="${esc(r.id)}">刪除</button></div></div>`).join('') || '<div class="s">還沒有紀錄</div>'}</section>
${dels.length ? `<section><h2>已刪除（可復原）</h2>${dels.map((r) => `<div class="row item" style="cursor:default"><span>${r.side === 'buy' ? '買進' : '賣出'} ${H(f(r.usdt, 2) + ' U')}<br><span class="s">${when(r.t)}</span></span><button class="lnk" data-a="restore" data-v="usdt/${esc(r.id)}">復原</button></div>`).join('')}</section>` : ''}
<div class="s">平均成本 = 買進付的台幣 ÷ 到帳的 USDT。賣出不改平均成本，匯差 = 拿回的台幣 − 平均成本 × 賣出數量。各頁換算都用這個平均成本。對不起來的賣出不列入 U 本金。</div>`;
}
function cCheck(C) {
  const twd = num(C.twd), err = [];
  if (!(twd > 0)) err.push('填台幣金額');
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(C.t)) err.push('填時間'); else if (C.t > localNow()) err.push('時間在未來');
  return { rec: { id: C.id || uid(), side: C.side, t: C.t, twd, note: C.note.trim(), at: C.at || Date.now() }, err };
}
function paintC() {
  const box = $('#cCalc'); if (!box || !S.cform) return;
  const C = S.cform, c = cCheck(C), H = hideTxt;
  const after = c.err.length ? Core.capital(S.cash, S.usdt) : Core.capital([...S.cash.filter((x) => x.id !== c.rec.id), { ...c.rec, del: false }], S.usdt);
  box.innerHTML = `<div class="card" style="gap:7px" aria-live="polite"><b>自動換算</b><div class="row" style="font-size:14px"><span>存了以後台股本金</span><b>${H(money(after.tw, 'TWD'))}</b></div><div class="row" style="font-size:14px"><span>存了以後總投入本金</span><b>${H(money(after.total, 'TWD'))}</b></div></div>
<button class="btn pri" style="width:100%;margin-top:12px" data-a="cSave" ${c.err.length || S.saving || !loaded() ? 'disabled' : ''}>${S.saving ? '儲存中…' : C.id ? '儲存修改' : '儲存'}</button>${c.err.length ? `<div class="s" style="margin-top:6px">還要：${esc(c.err.join('、'))}</div>` : ''}`;
}
async function cSave() {
  const c = cCheck(S.cform); if (c.err.length || S.saving) return;
  S.saving = true; paintC();
  try { await write('cash/' + c.rec.id, (cur) => ({ ...(cur || {}), ...c.rec, del: false })); S.cform = newC({ side: S.cform.side }); toast('已存到試算表'); render(); }
  catch (e) { toast('沒有儲存：' + why(e)); }
  S.saving = false; paintC();
}
function uCheck(U) {
  const twd = num(U.twd), usdt = num(U.usdt), err = [];
  if (!(twd > 0)) err.push(U.side === 'buy' ? '填付了多少台幣' : '填拿回多少台幣');
  if (!(usdt > 0)) err.push(U.side === 'buy' ? '填到帳多少 USDT' : '填賣掉多少 USDT');
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(U.t)) err.push('填時間'); else if (U.t > localNow()) err.push('時間在未來');
  const rec = { id: U.id || uid(), side: U.side, t: U.t, twd, usdt, note: U.note.trim(), at: U.at || Date.now() };
  if (!err.length) { const e = Core.usdtBook([...S.usdt.filter((x) => x.id !== rec.id), rec]).errors.find((x) => x.id === rec.id); if (e) err.push(e.msg); }
  return { rec, err, rate: twd > 0 && usdt > 0 ? twd / usdt : 0 };
}
function paintU() {
  const box = $('#uCalc'); if (!box) return;
  const U = S.uform, c = uCheck(U), b = Core.usdtBook(S.usdt.filter((x) => x.id !== U.id)), after = c.err.length ? null : Core.usdtBook([...S.usdt.filter((x) => x.id !== c.rec.id), c.rec]);
  box.innerHTML = `<div class="card" style="gap:7px" aria-live="polite"><b>自動換算</b><div class="row" style="font-size:14px"><span>這筆每 1 USDT</span><b>${c.rate ? hideTxt(f(c.rate, 4) + ' TWD') : '—'}</b></div>${U.side === 'sell' && b.rate !== null && c.rate ? `<div class="row" style="font-size:14px"><span>這筆匯差</span><b class="${cls(c.rec.twd - b.rate * c.rec.usdt)}">${hideTxt(money(c.rec.twd - b.rate * c.rec.usdt, 'TWD', 1))}</b></div>` : ''}<div class="row" style="font-size:14px"><span>存了以後平均成本</span><b>${after && after.rate !== null ? hideTxt(f(after.rate, 4) + ' TWD') : '—'}</b></div></div>
<button class="btn pri" style="width:100%;margin-top:12px" data-a="uSave" ${c.err.length || S.saving || !loaded() ? 'disabled' : ''}>${S.saving ? '儲存中…' : U.id ? '儲存修改' : '儲存'}</button>${c.err.length ? `<div class="s" style="margin-top:6px">還要：${esc(c.err.join('、'))}</div>` : ''}`;
}
async function uSave() {
  const c = uCheck(S.uform); if (c.err.length || S.saving) return;
  S.saving = true; paintU();
  try { await write('usdt/' + c.rec.id, (cur) => ({ ...(cur || {}), ...c.rec, del: false })); S.uform = newU({ side: S.uform.side }); toast('已存到試算表'); render(); }
  catch (e) { toast('沒有儲存：' + why(e)); }
  S.saving = false; paintU();
}
function setupPage() {
  return head('庫存') + `<main class="setup"><h2>連接你的試算表</h2><div>在電腦打開 Google 試算表「庫存」，選上方選單「庫存 app → 連接手機」，用手機相機掃 QR 碼，再用 Chrome 開啟。</div>
<form data-submit="link" class="col"><div class="s">也可以手動輸入（密鑰在同一個視窗按「顯示密鑰」）：</div><label>試算表程式網址<input name="u" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://script.google.com/macros/s/…/exec" required></label><label>密鑰<input name="k" type="password" autocomplete="off" required></label><div class="s" id="dErr" role="alert"></div><button class="btn pri">連接</button></form></main>`;
}
function render() {
  document.documentElement.style.setProperty('--up', S.cfg.col === 'green' ? 'var(--green)' : 'var(--red)');
  document.documentElement.style.setProperty('--dn', S.cfg.col === 'green' ? 'var(--red)' : 'var(--green)');
  paintTop();
  if (!linked()) { $('#page').innerHTML = setupPage(); $('#nav').innerHTML = ''; return; }
  $('#page').innerHTML = ({ home, pos: posPage, closed: closedPage, add: addPage, set: setPage, usdt: usdtPage, ledger: ledgerPage, grp: grpPage, stat: statPage })[S.tab]();
  $('nav').className = S.tab === 'add' ? 'dock' : ''; if (S.tab !== 'add') $('#dock')?.remove();
  $('#nav').innerHTML = S.tab === 'add' ? '' : [['home', '總覽'], ['pos', '持倉'], ['add', '記一筆'], ['stat', '統計'], ['closed', '已平倉']].map(([v, n]) => v === 'add' ? `<button data-a="tab" data-v="add" class="add" aria-label="記一筆"><span>${ic('add')}</span></button>` : `<button data-a="tab" data-v="${v}" ${S.tab === v || (v === 'home' && (['ledger', 'usdt', 'set'].includes(S.tab) || S.tab === 'grp')) ? 'aria-current="page"' : ''}>${ic(v)}${n}</button>`).join('');
  if (S.tab === 'add') paintCalc();
  if (S.tab === 'usdt') { paintC(); paintU(); paintTwCash(); }
  // 只左右捲分頁列，不能用 scrollIntoView：它會連整頁一起捲回分頁列的位置
  const on = $('.tabs [aria-pressed=true]'), bar = on?.closest('.tabs'); if (bar) bar.scrollLeft += on.getBoundingClientRect().left - bar.getBoundingClientRect().left - (bar.clientWidth - on.offsetWidth) / 2; guard();
}
// 自動更新重畫時，上下和橫向按鈕列都停在原本滑到的位置
function keepAt(fn) {
  const y = scrollY, bars = () => $$('#page .tabs,#page .fl'), xs = bars().map((b) => b.scrollLeft); fn();
  const now = bars(); if (now.length === xs.length) now.forEach((b, i) => { b.scrollLeft = xs[i]; });
  if (Math.abs(scrollY - y) > 1) scrollTo(0, y);
}
// 資料更新時，正在輸入的頁面不重畫，免得游標跳掉
const refresh = () => { if (S.tab === 'add') { if ($('#calc')) paintCalc(); else render(); const w = $('main > .warn'); if (w && loaded() && !S.bad) w.remove(); } else if (S.tab === 'usdt' && document.activeElement?.matches('input')) { paintC(); paintU(); paintTwCash(); } else if (S.tab === 'set' && document.activeElement?.matches('input,select')) return; else keepAt(render); };

// ---------- 對話框 ----------
const dlg = $('#dlg');
const openDlg = (h) => { dlg.innerHTML = h; dlg.className = ''; $('#toast').hidden = true; if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; setWheels(); guard(); };
const sheet = (t, h) => openDlg(`<div class="col"><div class="row"><h2 style="font-size:18px">${t}</h2><button type="button" class="xb" data-a="x" aria-label="關閉">${ic('x')}</button></div>${h}</div>`);
const optRow = (a, v, n, on, note = '') => `<button type="button" class="op" data-a="${a}" data-v="${v}"><span class="${on ? 'b' : ''}">${n}</span><span class="s">${note || (on ? '✓' : '')}</span></button>`;
const rowbtn = (ok) => `<div class="g2"><button type="button" class="btn" data-a="x">取消</button><button class="btn pri">${ok}</button></div>`;
function priceDlg(key) {
  const isFx = key === 'fx', [k, sym] = key.split(':'), stock = k === 'tw', m = S.prices[key], need = stock ? Core.lastClose('tw', new Date(), S.hol) : '';
  openDlg(`<form data-submit="price" data-key="${esc(key)}"><h2>${isFx ? 'USDT 匯率' : esc(sym) + ' 報價'}</h2><label>${isFx ? '1 USDT 等於多少 TWD' : k === 'tw' ? '收盤價（TWD）' : '價格（USDT）'}<input name="px" inputmode="decimal" autocomplete="off" value="${m ? esc(m.px) : ''}" required></label>${stock ? `<label>哪一天的收盤<input type="date" name="asOf" value="${need}" required></label><div class="s">最近應有的收盤日是 ${need.slice(5).replace('-', '/')}。如果那天休市，價格沿用前一個交易日，日期保留 ${need.slice(5).replace('-', '/')} 就能繼續計算。</div>` : `<div class="s">${isFx ? FX_DAYS + ' 天' : '24 小時'}後會標成過期，不再拿來計算。</div>`}<div class="s" id="dErr" role="alert"></div>${rowbtn('儲存')}</form>`);
}
function closeDlg(id) {
  const p = S.positions.find((x) => x.id === id), c = Core.perp(p), pr = price(p.mk === 'us' ? 'up' : 'cp', p.sym);
  openDlg(`<form data-submit="close" data-id="${esc(id)}"><div class="row"><h2 style="font-size:18px">平倉 ${esc(p.sym)}</h2><span class="s">${c.dir > 0 ? '做多' : '做空'}，均價 ${fp(c.avg)}</span></div><div class="g2"><label>平倉價<input name="px" inputmode="decimal" value="${pr.ok ? +pr.px.toPrecision(8) : ''}" required></label><label>數量<input name="qty" inputmode="decimal" value="${+c.q.toFixed(8)}" required></label></div><label>或輸入平倉的名目金額 U<input name="amt" inputmode="decimal" autocomplete="off" placeholder="例如 35"></label><div class="s" id="amtN">名目金額＝平倉價 × 數量，填了會回推數量。</div><div><div class="row s"><span>平掉多少</span><b id="cpc" style="font-size:20px;color:var(--ink)">100%</b></div>${pctBar('c', 100, 1)}</div>
<div class="card" id="cEst" aria-live="polite"></div><div id="netBox"><label>整個倉位的總淨損益 U（可不填）<input name="netX" inputmode="text" autocomplete="off" placeholder="幣安最後的已實現盈虧，虧損填負數"></label><div class="s">填了就用它回推最後這次的費用${c.oq - c.q > 1e-9 ? `，會先扣掉前面部分平倉已經記的 ${money(partNet(p), 'USDT', 1)}` : ''}。</div></div><div role="radiogroup" aria-label="平倉原因" class="rad">${['止盈', '停損', '手動', '強平'].map((r) => `<label><input type="radio" name="reason" value="${r}">${r}</label>`).join('')}</div>
<details class="more"><summary>成交時間、手續費、資金費、檢討</summary><div class="col"><label>成交時間<input type="datetime-local" name="t" value="${localNow()}" required></label><div class="g2"><label>成交方式<select name="role"><option value="taker">吃單</option><option value="maker">掛單</option></select></label><label>實際手續費 U<input name="feeX" inputmode="decimal" placeholder="空白＝自動算"></label></div>
<div class="g2"><label>資金費累計 U<input name="funding" inputmode="text" value="${esc(p.funding || '')}" placeholder="付出填負數"></label><label>股息調整 U<input name="divAdj" inputmode="text" value="${esc(p.divAdj || '')}" placeholder="付出填負數"></label></div>
<label>檢討（可不填）<textarea name="review">${esc(p.review || '')}</textarea></label></div></details><div class="s" id="dErr" role="alert"></div>${rowbtn('儲存')}</form>`);
  estClose();
}
function closeVals(fm) {
  const p = S.positions.find((x) => x.id === fm.dataset.id), v = Object.fromEntries(new FormData(fm)), px = num(v.px), qty = num(v.qty), c = Core.perp(p);
  const fee = String(v.feeX).trim() !== '' ? num(v.feeX) : px * qty * perpFee(p.mk, v.role).rate / 100;
  const full = Math.abs(qty - c.q) < 1e-8, q = full ? c.q : qty;
  const n = { ...p, funding: num(v.funding), fundEst: false, divAdj: num(v.divAdj), reason: v.reason || p.reason || '', review: v.review, fills: [...p.fills, { type: 'close', t: v.t, px, qty: q, fee, role: v.role }] };
  const hasNet = String(v.netX ?? '').trim() !== '';
  if (hasNet) { n.netX = num(v.netX); n.funding = +Core.fundingFrom(Core.perp({ ...n, funding: 0 }), n.netX).toFixed(8); n.fundEst = true; }
  const last = p.fills.map((x) => x.t).sort().pop();
  const err = !(px > 0) ? '填平倉價' : !(qty > 0) ? '填數量' : qty > c.q && !full ? `最多只能平 ${f(c.q, 8)}` : v.t < last ? '平倉時間早於上一筆成交' : v.t > localNow() ? '成交時間在未來' : fee < 0 ? '手續費不能是負數' : hasNet && !full ? '實際淨損益要在全部平倉時才能填' : '';
  return { p, n, fee, err, before: c, after: Core.perp(n) };
}
// 名目金額和數量互相換算：最後改的是金額就由金額推數量，不然由數量推金額
function amtClose(fm) {
  const c = Core.perp(S.positions.find((x) => x.id === fm.dataset.id)), px = num(fm.elements.px.value), el = fm.elements, all = c.q * px; let t = '名目金額＝平倉價 × 數量，填了會回推數量。';
  if (fm.dataset.by === 'amt') {
    const a = num(el.amt.value), full = px > 0 && a >= all * 0.9995;
    el.qty.value = !(px > 0) || !(a > 0) ? '' : full ? +c.q.toFixed(8) : +(a / px).toPrecision(8); syncClose();
    if (full && a > all * 1.0005) t = `這個倉位照平倉價只有 ${f(all, 2)} U，已改成全部平倉。`;
  } else if (document.activeElement !== el.amt) el.amt.value = px > 0 && num(el.qty.value) > 0 ? +(num(el.qty.value) * px).toFixed(2) : '';
  $('#amtN').textContent = t;
}
function estClose() {
  amtClose($('form[data-submit=close]', dlg));
  const fm = $('form[data-submit=close]', dlg), p0 = S.positions.find((x) => x.id === fm.dataset.id), full = Math.abs(num(fm.elements.qty.value) - Core.perp(p0).q) < 1e-8;
  $('#netBox').hidden = !full; if (!full) fm.elements.netX.value = '';
  const r = closeVals(fm), a = r.after, ev = r.err ? null : Core.closes(r.n).find((e) => e.fill === r.n.fills.at(-1)), ln = (n, v, k = '', big = '') => `<div class="row"><span>${n}</span><b class="${k}" ${big && 'style="font-size:19px"'}>${v}</b></div>`;
  if (r.err || !ev) { $('#cEst').innerHTML = esc(r.err || '這筆算不出來'); return; }
  const cost = ev.fees - ev.funding - ev.divAdj; // 最後這次的全部費用
  const b = r.before, off = b.margin - a.margin, pq = b.q - a.q, mg = ln('平掉數量', `${f(pq, 8)}（${f(pq / b.q * 100, 1)}%）`) + (r.p.noLev ? '' : ln(`扣掉的保證金（${f(r.p.lev)} 倍）`, f(off, 2, 2) + ' U') + (a.closed ? '' : ln('剩下的保證金', f(a.margin, 2, 2) + ' U')));
  $('#cEst').innerHTML = mg + ln('這次價差損益', money(ev.gross, 'USDT', 1), cls(ev.gross)) + (r.n.fundEst ? ln('回推這次的費用（手續費＋資金費）', f(cost, 4) + ' U') : ln(`手續費（含分攤開倉費 ${f(ev.openFee, 4)}）`, f(ev.fees, 4) + ' U') + (a.closed && (ev.funding || ev.divAdj) ? ln('資金費與股息', sg(ev.funding + ev.divAdj, 4, 2) + ' U') : ''))
    + ln(a.closed ? '這次淨損益' : '這次淨損益，今天就會記', money(ev.net, 'USDT', 1), cls(ev.net), 1) + (a.closed ? (Math.abs(ev.net - a.net) > 1e-9 ? ln('整個倉位總淨損益', money(a.net, 'USDT', 1), cls(a.net)) : '') : ln('剩餘數量', f(a.q, 8)));
}
function detailDlg(id) {
  const p = findPos(id); if (!p) return; const c = Core.perp(p), ln = (a, b, k = '') => `<div class="row" style="font-size:14px"><span>${a}</span><b class="${k}">${b}</b></div>`;
  if (c.sum) return openDlg(`<div class="col"><div><h2>${esc(p.sym)}</h2><div class="s">帳號尾碼 ${esc(p.acct)}　${esc(p.t.slice(0, 7))} 整月總額，平倉 ${f(p.n, 0)} 筆</div></div><div class="card" style="gap:6px"><span class="s">以下用 U，和交易所對帳用</span>${ln('平倉損益（含強平）', sg(c.gross))}${ln('手續費', sg(-c.fees))}${ln('資金費', sg(c.funding))}${ln('淨損益', sg(c.net), cls(c.net))}</div><div class="s">${esc(p.why || '')}</div><button class="btn" data-a="x">關閉</button><button class="btn bad" data-a="del" data-v="hist/${esc(id)}">刪除這筆總額</button></div>`);
  const ev = Core.closes(p), evOf = (x) => { const e = ev.find((y) => y.fill === x); return e ? `<br><span class="s">這次 <b class="${cls(e.net)}">${money(e.net, 'USDT', 1)}</b>（手續費含分攤的開倉費 ${f(e.openFee, 4)} U${e.last && (e.funding || e.divAdj) ? '，加上資金費與股息' : ''}）</span>` : ''; };
  openDlg(`<form data-submit="detail" data-id="${esc(id)}"><div class="row"><div><h2>${esc(p.sym)}</h2><div class="s">${c.dir > 0 ? '做多' : '做空'}　${levTxt(p)}　${p.src ? esc(p.src) + '　' : ''}${c.closed ? '已平倉' : '持有中'}</div></div>${c.closed ? `<div class="r ${cls(c.net)}"><b style="font-size:19px">${shown(c.net, 'USDT', 1)}</b><br>${c.R === null ? '' : sg(c.R) + 'R'}</div>` : ''}</div>
<div class="card" style="gap:6px"><span class="s">以下用 U，和交易所對帳用</span>${ln('價差損益（已平部分）', sg(c.gross))}${ln('手續費', sg(-c.fees))}${ln(p.fundEst ? '資金費（由淨損益推算）' : '資金費', p.noFund ? '檔案沒有' : sg(c.funding))}${ln('股息調整', sg(c.divAdj))}${c.closed ? ln('淨損益', sg(c.net), cls(c.net)) : ev.length ? ln('已實現（部分平倉，不含資金費）', sg(partNet(p)), cls(partNet(p))) : ''}</div>
<div class="card" style="padding:10px 14px">${secLine(p.mk === 'us' ? 'up' : 'cp', p.sym)}</div>
<div class="g3">${kv('開倉均價', fp(c.avgOpen))}${kv('平倉均價', c.avgClose ? fp(c.avgClose) : '—')}${kv('總開倉量', f(c.oq, 8))}${kv('初始保證金', p.noLev ? '—' : money(c.margin0, 'USDT'))}${kv('保證金報酬', c.closed && !p.noLev ? pct(c.roi) : '—')}${kv('標的漲幅', c.avgClose ? pct(c.move) : '—')}</div>
<div><b>成交</b>${p.fills.map((x, i) => `<div class="row item" style="cursor:default"><span>${x.type === 'open' ? '開' : '平'}　${f(x.qty, 8)} @ ${fp(x.px)}<br><span class="s">${when(x.t)}　手續費 ${f(x.fee, 4)} U</span>${evOf(x)}</span><span class="row" style="gap:16px;flex:none"><button type="button" class="lnk" data-a="fillEd" data-v="${esc(id)}|${i}">修改</button>${p.fills.length > 1 ? `<button type="button" class="lnk" data-a="fillDel" data-v="${esc(id)}|${i}">刪除</button>` : ''}</span></div>`).join('')}</div>
<div class="g2"><label>原停損<input name="sl" inputmode="decimal" value="${esc(p.sl || '')}"></label><label>槓桿<input name="lev" inputmode="decimal" value="${esc(p.lev)}"></label><label>資金費累計 U<input name="funding" value="${esc(p.funding || '')}" placeholder="付出填負數"></label><label>股息調整 U<input name="divAdj" value="${esc(p.divAdj || '')}" placeholder="付出填負數"></label></div>
${c.closed ? `<label>實際淨損益 U（可不填）<input name="netX" inputmode="text" autocomplete="off" value="${p.fundEst && p.netX != null ? esc(p.netX) : ''}" placeholder="填了就用它推算資金費"></label>` : ''}
<label>進場理由<textarea name="why">${esc(p.why || '')}</textarea></label><label>檢討<textarea name="review">${esc(p.review || '')}</textarea></label><div class="s" id="dErr" role="alert"></div>${rowbtn('儲存')}<button type="button" class="btn bad" data-a="del" data-v="${colOf(id)}/${esc(id)}">刪除整個倉位</button></form>`);
}
// 改一筆成交的價格、數量、時間、手續費
function fillDlg(v) {
  const [id, i] = v.split('|'), p = findPos(id), x = p.fills[+i];
  openDlg(`<form data-submit="fill" data-id="${esc(id)}" data-i="${i}" data-was="${esc(JSON.stringify(x))}"><div><h2 style="font-size:18px">修改${x.type === 'open' ? '開倉' : '平倉'}成交</h2><div class="s">${esc(p.sym)}　${p.dir === 'short' ? '做空' : '做多'}</div></div>
<div class="g2"><label>成交價<input name="px" inputmode="decimal" autocomplete="off" value="${esc(x.px)}" required></label><label>數量<input name="qty" inputmode="decimal" autocomplete="off" value="${esc(x.qty)}" required></label></div><label>成交時間<input type="datetime-local" name="t" value="${esc(x.t)}" required></label><label>手續費 U<input name="fee" inputmode="decimal" autocomplete="off" value="${esc(x.fee || 0)}" required></label>
<div class="s">改了價格或數量，手續費不會自動跟著變，要的話請一起改。</div><div class="s" id="dErr" role="alert"></div>${rowbtn('儲存')}</form>`);
}
const SIDE = { buy: '買進', sell: '賣出', div: '現金股利', adj: '數量調整' };
function holdDlg(key) {
  const [mk, sym] = key.split(':'), l = S.trades.filter((t) => !t.del && t.mk === mk && t.sym === sym).sort((a, b) => b.t.localeCompare(a.t));
  const wait = S.pend.filter((t) => t.mk === mk && t.sym === sym).length;
  openDlg(`<div class="col"><h2>${esc([S.trades.findLast((t) => t.mk === mk && t.sym === sym && t.name)?.name, sym].filter(Boolean).join(" "))} 的交易</h2><div class="pb"><button data-a="trade" data-v="${esc(mk + ':' + sym)}|sell">賣出</button><button data-a="trade" data-v="${esc(mk + ':' + sym)}|buy">加買</button></div><div class="card" style="padding:10px 14px">${secLine(mk, sym)}</div>${wait ? `<div class="s">另有 ${wait} 筆待處理沒有列入，在「設定」最下面。</div>` : ''}<div>${l.map((t) => `<div class="item" style="cursor:default"><div>${SIDE[t.side]}${t.day ? '（當沖）' : ''}　${t.side === 'div' ? shown(t.amt, mk === 'tw' ? 'TWD' : 'USDT') : f(t.qty, 8) + (t.px || t.side === 'buy' || t.side === 'sell' ? ' @ ' + fp(t.px) : '')}</div><div class="s">${when(t.t)}${t.fee ? '　手續費 ' + f(t.fee, 4) + (mk === 'tw' ? ' 元' : ' U') : ''}${t.tax ? '　稅 ' + f(t.tax) + ' 元' : ''}${t.why ? '　' + esc(t.why) : ''}</div><div class="row" style="justify-content:flex-start;gap:20px"><button class="lnk" data-a="edit" data-v="${esc(t.id)}">修改</button><button class="lnk" data-a="del" data-v="trades/${esc(t.id)}">刪除</button></div></div>`).join('')}</div><button class="btn" data-a="x">關閉</button></div>`);
}

// ---------- 儲存 ----------
let toastT;
function toast(msg, undo) { const t = $('#toast'); t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button>復原</button>' : ''}`; t.hidden = false; if (undo) $('button', t).onclick = () => { t.hidden = true; undo(); }; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, undo ? 8000 : 4000); }
const COL = ['trades', 'positions', 'usdt', 'prices', 'config', 'cash', 'day'];
const why = (e) => e?.msg || (e?.name === 'AbortError' ? '等太久沒有回應，請檢查網路後再試。' : e?.message === '密鑰不對' ? '連線密鑰不對。請到「設定」中斷連線，再重新掃 QR 碼。' : /fetch|network|load failed/i.test(e?.message || '') || !e?.message ? '連不上試算表，請檢查網路後再試。' : e.message);
async function timed(fn, ms = 45000) { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); try { return await fn(c.signal); } finally { clearTimeout(t); } }
// 用 text/plain 送，瀏覽器就不必先送預檢請求（Apps Script 不支援預檢）
const call = (action, data = {}) => timed(async (signal) => {
  const r = await fetch(store.get('url'), { method: 'POST', body: JSON.stringify({ key: store.get('key'), action, ...data }), signal });
  const t = await r.text(); let j;
  try { j = JSON.parse(t); } catch { throw new Error('試算表回傳的不是資料，請確認部署的存取權是「任何人」'); }
  if (!j.ok) throw new Error(j.error || '未知錯誤');
  return j;
});
// 試算表的資料 → 畫面用的資料
let cfgDirty = false;
function adopt() {
  const good = (l) => l.filter((d) => !d.bad);
  S.bad = COL.reduce((a, c) => a + S.db[c].filter((d) => d.bad).length, 0);
  S.trades = good(S.db.trades).filter((t) => !t.pending);
  S.pend = good(S.db.trades).filter((t) => t.pending && !t.del);
  S.usdt = good(S.db.usdt || []);
  S.cash = good(S.db.cash || []);
  S.day = good(S.db.day || []);
  S.positions = good(S.db.positions).filter((p) => Array.isArray(p.fills));
  S.prices = Object.fromEntries(good(S.db.prices).map((p) => [p.id, p]));
  const st = good(S.db.config).find((x) => x.id === 'settings');
  const sd = good(S.db.config).find((x) => x.id === 'sectors'); S.secD = { o: sd?.o || {}, t: sd?.t || {} };
  const sn = good(S.db.config).find((x) => x.id === 'snap'); S.snap = sn ? { last: sn.last, d: sn.d, w: sn.w, m: sn.m } : null;
  const tc = good(S.db.config).find((x) => x.id === 'twcash' && !x.del && x.t); S.twAnchor = tc ? { t: tc.t, bank: num(tc.bank), pend: num(tc.pend), at: tc.at } : null;
  if (st && !cfgDirty) { const { id, rev, ...r } = structuredClone(st); S.cfg = merge(structuredClone(DEF), r); S.cfg.over = r.over || {}; }
}
const saveCache = () => store.set('cache', JSON.stringify({ at: Date.now(), url: store.get('url'), db: S.db, months: S.hist.months, auto: S.auto, rt: S.rt, hol: S.hol }));
function upsert(col, doc) {
  if (col === 'hist') { const m = monthOf(doc), l = S.hist.data[m].raw, i = l.findIndex((d) => d.id === doc.id); if (i < 0) l.push(doc); else l[i] = doc; putMonth(m, l); return saveCache(); }
  const l = S.db[col], i = l.findIndex((d) => d.id === doc.id); if (i < 0) l.push(doc); else l[i] = doc; adopt(); saveCache(); }
let loading = null, loadAt = 0;
function load() {
  if (!linked()) return Promise.resolve();
  return loading ||= (async () => {
    const slow = setTimeout(() => { S.slow = true; refresh(); }, 10000);
    try {
      const j = await call('load');
      COL.forEach((c) => { S.db[c] = Array.isArray(j[c]) ? j[c] : []; S.ok[c] = 2; });
      S.hist.months = Array.isArray(j.months) ? j.months : [];
      S.loadErr = ''; S.cacheAt = 0; loadAt = Date.now(); adopt(); saveCache();
    } catch (e) { S.loadErr = why(e); COL.forEach((c) => { S.ok[c] = Math.min(S.ok[c], 1); }); }
    clearTimeout(slow); S.slow = false; loading = null; refresh();
    if (S.tab === 'closed' && S.pm) needMonth(S.pm).then(() => { if (S.tab === 'closed') refresh(); });
  })();
}
// 寫入時附上手機知道的版本；別台裝置改過就拿最新版重算一次，不會蓋掉別人的修改
async function write(path, fn) {
  if (!loaded()) throw { msg: '還沒讀到試算表的最新資料，暫時不能儲存。' };
  const [col, id] = path.split('/');
  let cur = (col === 'hist' ? histDoc(id) : S.db[col].find((d) => d.id === id)) || null;
  if (col === 'hist' && !cur) throw { msg: '還沒讀到這筆的明細，請重新打開那個月份。' };
  for (let i = 0; i < 2; i++) {
    const next = fn(cur && !cur.bad ? structuredClone(cur) : null);
    if (!next) return null;
    const data = JSON.parse(JSON.stringify(next)); delete data.rev; data.id = id;
    const r = await call('put', { col, id, data, ifRev: cur?.rev || 0 });
    if (r.conflict) { cur = r.cur; if (cur) upsert(col, cur); continue; }
    upsert(col, { ...data, rev: r.rev }); return next;
  }
  throw { msg: '這筆資料剛被另一台裝置改過，請到「設定」按「重新讀取」後再試。' };
}
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
async function saveForm() {
  const F = S.form, d = derive(F); if (d.err.length || S.saving) return;
  const sym = symOf(F), P = isPerp(F);
  if (!P) { // 存之前先試算，賣超就擋下
    const t = { id: F.id || uid(), v: 1, mk: F.mk, sym, name: F.name.trim(), side: F.side, t: F.t, why: F.why.trim(), at: F.at || Date.now(), qty: d.qty || 0, px: d.px || 0, fee: d.fee || 0, tax: d.tax || 0 };
    if (F.side === 'div') t.amt = d.amt;
    if (F.mk === 'tw') Object.assign(t, { type: F.type, day: F.day && F.side !== 'div' && F.side !== 'adj', disc: num(F.disc) }); else t.feeIn = F.feeIn, t.rate = num(F.rate);
    const bad = Core.spot([...S.trades.filter((x) => x.id !== t.id), t]).errors.find((e) => e.key === F.mk + ':' + sym);
    if (bad) return toast(`沒有儲存：${sym} ${bad.msg}`);
    return commit(() => write('trades/' + t.id, () => t), F.id ? null : () => act.del('trades/' + t.id), F.id ? '' : `：${SIDE[t.side]} ${sym}`);
  }
  const fill = { type: 'open', t: F.t, px: d.px, qty: d.qty, fee: d.fee, role: F.role }, m = F.merge && same(F);
  if (m) return commit(() => write('positions/' + m.id, (c) => { if (!c || c.del || Core.perp(c).closed) throw { msg: '那個倉位已經在別處平掉了，請重新確認。' }; c.fills.push(fill); if (F.why.trim()) c.why = (c.why ? c.why + '\n' : '') + F.why.trim(); return c; }), () => undoFill(m.id, fill), `：加到現有的 ${sym} ${m.dir === 'long' ? '多單' : '空單'}`);
  const id = uid();
  return commit(() => write('positions/' + id, () => ({ id, v: 1, mk: F.mk, sym, dir: F.side, mode: F.mode, lev: num(F.lev), sl: F.slOn ? num(F.sl) : 0, why: F.why.trim(), review: '', reason: '', funding: 0, divAdj: 0, fills: [fill], at: Date.now() })), () => act.del('positions/' + id), `：新開 ${sym} ${F.side === 'long' ? '多單' : '空單'}`);
}
// 復原「加到現有倉位」：只拿掉剛才那一筆成交
async function undoFill(id, fill) {
  try { await write('positions/' + id, (c) => { const i = c ? c.fills.findLastIndex((x) => JSON.stringify(x) === JSON.stringify(fill)) : -1; if (i < 0) throw { msg: '這個倉位剛被改過，請到明細手動刪除那筆成交。' }; c.fills.splice(i, 1); if (Core.perp(c).error) throw { msg: '後面已經有平倉，不能直接復原。' }; return c; }); render(); toast('已復原'); }
  catch (e) { toast('沒有復原：' + why(e)); }
}
async function commit(fn, undo, msg = '') {
  S.saving = true; paintCalc();
  try { await fn(); const F = S.form; S.saving = false; remember(kindF(F), symOf(F)); S.form = null; S.tab = 'pos'; render(); scrollTo(0, 0); toast('已存到試算表' + msg, undo); if (needed().some((k) => !S.auto[k] && !S.autoErr[k])) live(true); }
  catch (e) { S.saving = false; paintCalc(); toast('沒有儲存：' + why(e)); }
}
// 當沖損益：存好就留在當沖表單，清空金額和備註，提示寫出賺賠多少並附復原
async function daySave(net) {
  const F = S.form; if (S.saving || !loaded()) return;
  const rec = { id: F.id || uid(), mk: 'tw', net, t: F.t, note: F.why.trim(), at: F.at || Date.now(), del: false };
  S.saving = true; paintCalc();
  try {
    await write('day/' + rec.id, (c) => ({ ...(c || {}), ...rec }));
    S.saving = false;
    const mk = F.mk, md = F.md;
    S.form = newForm(mk, md, { side: 'day' });
    render();
    toast(`已存到試算表：當沖${net >= 0 ? '賺' : '虧'} ${money(Math.abs(net), 'TWD')}`, F.id ? null : () => act.del('day/' + rec.id));
  } catch (e) { S.saving = false; paintCalc(); toast('沒有儲存：' + why(e)); }
}
let cfgT;
const saveCfg = () => { cfgDirty = true; clearTimeout(cfgT); cfgT = setTimeout(async () => { try { await write('config/settings', () => S.cfg); toast('設定已儲存'); } catch (e) { toast('設定沒有儲存：' + why(e)); } cfgDirty = false; }, 600); };
async function csv() {
  const months = S.hist.months.map((x) => x.m);
  for (const [i, m] of months.entries()) { toast(`正在讀取合約歷史 ${i + 1} / ${months.length}，請不要關掉 app`); if (!await needMonth(m)) return toast(`沒有匯出：${m} 的合約歷史沒有讀到，請再試一次`); }
  const q = (x) => { let s = String(x ?? ''); if (/^[=+@\t]/.test(s) || /^-[^\d.]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const L = Core.csvRows({ db: S.db, months, hist: S.hist.data, positions: S.positions, mk: MK, side: SIDE });
  try {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + L.map((r) => r.map(q).join(',')).join('\r\n')], { type: 'text/csv' }));
    a.download = localNow().slice(0, 10) + '_庫存app備份.csv'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); toast('已匯出，檔案在手機的「下載」');
  } catch { toast('沒有匯出檔案'); }
}

// ---------- 報價 ----------
// 目前持有、需要報價的標的
function needed() {
  const keys = new Set(book().holdings.map((h) => h.mk + ':' + h.sym));
  S.positions.filter((p) => !p.del).forEach((p) => { const c = Core.perp(p); if (!c.closed && c.q > 0) keys.add((p.mk === 'us' ? 'up:' : 'cp:') + p.sym); });
  return [...keys];
}
const binanceUrl = (kind, sym) => kind === 'up' || kind === 'cp' ? 'https://fapi.binance.com/fapi/v1/ticker/price?symbol=' + encodeURIComponent(sym)
  : 'https://data-api.binance.vision/api/v3/ticker/price?symbol=' + encodeURIComponent(/(USDT|USDC)$/.test(sym) ? sym : sym + 'USDT');
const wanted = () => [...new Set([...needed(), ...(S.tab === 'add' && S.watch ? [S.watch] : [])])];
function binance(keys = wanted()) { // 手機直接抓，每個標的各自成功或失敗
  return Promise.all(keys.filter((k) => !k.startsWith('tw:')).map(async (k) => {
    const [kind, sym] = k.split(':');
    for (let n = 0; n < 2; n++) try { // 沒抓到就再抓一次
      const j = await timed(async (signal) => {
        const r = await fetch(binanceUrl(kind, sym), { signal, credentials: 'omit' });
        if (!r.ok) throw { stop: r.status === 400, msg: r.status === 400 ? `幣安沒有 ${sym} 這個交易對，請手動輸入報價` : '幣安回覆 ' + r.status };
        return r.json();
      }, 12000);
      const px = Number(j.price); if (!(px > 0)) throw { msg: '幣安沒有給價格' };
      S.auto[k] = { px, at: Date.now() }; delete S.autoErr[k]; break;
    } catch (e) { if (!n && !e.stop) { await new Promise((ok) => setTimeout(ok, 1500)); continue; } S.autoErr[k] = (e.msg || (e.name === 'AbortError' ? '幣安太久沒回應' : '連不上幣安')) + (S.auto[k] ? `，上次是 ${stamp(S.auto[k].at)}` : ''); break; }
  }));
}
async function twse(keys = wanted()) { // 手機不能直接讀證交所與櫃買，請試算表程式代抓
  const codes = keys.filter((k) => k.startsWith('tw:')).map((k) => k.slice(3));
  if (!codes.length || !linked()) return;
  try {
    let j; const bad = () => Object.keys(j?.errors || {}).length;
    try { j = await call('twquotes', { codes }); } catch (e) { if (e?.name === 'AbortError') throw e; }
    if (!j || bad()) { const old = j; try { j = await call('twquotes', { codes }); } catch (e) { if (!old) throw e; j = old; } } // 沒抓到或只抓到一部分，再抓一次
    const now = Date.now(), er = j.errors || {};
    if (Array.isArray(j.holidays)) S.hol = j.holidays;
    j.list.forEach((q) => {
      const k = 'tw:' + q.code;
      if (q.px > 0) { S.auto[k] = { px: q.px, asOf: q.asOf, src: j.dates?.[q.src] || '', at: now, mk: q.src, tm: String(q.time || '') }; delete S.autoErr[k]; }
      else S.autoErr[k] = q.none ? `${md(q.asOf)} 沒有成交，請手動輸入收盤價` : er.twse || er.tpex || er.esb ? '這次沒抓到，稍後會再試' : '證交所、櫃買和興櫃都找不到這個代號，請手動輸入';
    });
    S.twErr = Object.entries(er).map(([s, m]) => ({ twse: '證交所', tpex: '櫃買', esb: '興櫃' }[s] || s) + '這次沒抓到（' + m + '）').join('、');
    S.twAt = now;
  } catch (e) { S.twErr = '沒有抓到台股收盤價：' + why(e); }
}
// ---- 台股盤中價：手機直接向富果抓（免費方案每分鐘 60 次），金鑰只存在這支手機 ----
const RT_MAX = 50, RT_GAP = 60e3; // 一分鐘最多抓 50 檔，超過就輪流
const rtKey = () => store.get('fgk');
let rtLog = [], rtStop = 0;
const rtLeft = () => { const n = Date.now(); rtLog = rtLog.filter((t) => n - t < RT_GAP); return RT_MAX - rtLog.length; };
async function rtOne(code, key) {
  rtLog.push(Date.now());
  return timed(async (signal) => {
    const r = await fetch('https://api.fugle.tw/marketdata/v1.0/stock/intraday/quote/' + encodeURIComponent(code), { signal, credentials: 'omit', headers: { 'X-API-KEY': key } });
    if (!r.ok) throw { code: r.status, msg: { 401: '富果金鑰不對，請重新貼一次', 403: '富果方案不能用這個功能', 404: '富果沒有這一檔', 429: '富果這分鐘的次數用完了' }[r.status] || '富果回覆 ' + r.status };
    return r.json();
  }, 12000);
}
async function rtLive(user) {
  const key = rtKey(), z = Core.zone(new Date(), 'Asia/Taipei'); if (!key) return;
  if (!Core.rtOpen(new Date(), S.hol)) return;
  if (Date.now() < rtStop) return;
  const due = wanted().filter((k) => k.startsWith('tw:') && !(S.auto[k]?.asOf >= z.d) && S.auto[k]?.mk !== 'esb' && S.rtSkip[k] !== z.d && !(Core.rtState(S.rt[k], Date.now()) === 'end') && !(S.rt[k] && Date.now() - S.rt[k].at < (user ? 15e3 : RT_GAP - 5e3)))
    .sort((x, y) => (S.rt[x]?.at || 0) - (S.rt[y]?.at || 0)).slice(0, Math.max(0, rtLeft()));
  let stop = '';
  await pool(due, 6, async (k) => {
    if (stop) return;
    try {
      const q = Core.rtRead(await rtOne(symK(k), key), z.d);
      if (q) { S.rt[k] = { ...q, at: Date.now() }; delete S.rtErr[k]; } else S.rtErr[k] = '今天還沒有成交';
    } catch (e) {
      S.rtErr[k] = e?.msg || (e?.name === 'AbortError' ? '富果太久沒回應' : '連不上富果');
      if (e?.code === 404) S.rtSkip[k] = z.d; else if ([401, 403, 429].includes(e?.code)) { stop = S.rtErr[k]; rtStop = Date.now() + (e.code === 429 ? RT_GAP : 10 * RT_GAP); }
    }
  });
  if (due.length) S.rtMsg = stop;
}
// 為什麼沒有用盤中價
function rtWhy(ks) {
  const z = Core.zone(new Date(), 'Asia/Taipei');
  if (!Core.tradingDay(z.d, S.hol)) return '今天休市';
  if (z.m < 540) return '還沒開盤';
  if (!rtKey()) return '還沒設定富果金鑰，沒有盤中價';
  if (S.rtMsg) return S.rtMsg;
  const e = [...new Set(ks.map((k) => S.rtErr[k]).filter(Boolean))]; if (e.length) return e.join('、');
  return z.m > 14 * 60 ? '今天收盤價還沒公布' : '盤中價抓取中';
}
function rtText() {
  if (!rtKey()) return '還沒設定富果金鑰（到設定貼上），盤中先用最近的收盤價';
  if (S.rtMsg) return S.rtMsg;
  const l = needed().filter((k) => k.startsWith('tw:')), t = l.map((k) => S.rt[k]).filter((q) => q && q.d === localNow().slice(0, 10)), er = l.filter((k) => S.rtErr[k]).length;
  if (!t.length) return er ? rtWhy(l) : Core.rtOpen(new Date(), S.hol) ? '抓取中' : '不是交易時間';
  return `富果 ${clock(Math.max(...t.map((q) => q.at)))} 更新 ${t.length} 檔${er ? `，${er} 檔沒抓到` : ''}`;
}
// 三個來源各自抓、各自更新畫面：一個慢不會卡住其他的
function live(user) {
  if ((!user && document.hidden) || !linked()) return;
  const run = async (n, fn, done) => { if (S.busyQ[n]) return; S.busyQ[n] = true; try { await fn(); } finally { S.busyQ[n] = false; S.liveBusy = Object.values(S.busyQ).some(Boolean); done?.(); saveCache(); refresh(); if (!S.liveBusy) snapTick(); } };
  const jobs = [run('bn', () => binance(), () => { S.quoted = true; }), run('rt', () => rtLive(user))];
  if (user || Date.now() - S.twAt > 10 * 60e3) jobs.push(run('tw', () => twse(), () => { S.quotedTw = true; }));
  S.liveBusy = Object.values(S.busyQ).some(Boolean); if (user) refresh();
  return Promise.all(jobs);
}
// 設定：貼上金鑰時先試抓 2330，成功才存
async function rtSave(key, say, btn) {
  if (!/^[\x21-\x7e]{8,400}$/.test(key)) return say('金鑰格式不對，請整段重新複製');
  btn.disabled = true; say('測試中…');
  try { await rtOne('2330', key); store.set('fgk', key); rtStop = 0; S.rtMsg = ''; S.rtErr = {}; S.rtSkip = {}; document.activeElement?.blur(); render(); toast('金鑰可以用，已存在這支手機'); live(true); }
  catch (e) { btn.disabled = false; say(e?.msg || '連不上富果，請檢查網路後再試'); }
}
const rtSec = () => `<section class="col" style="gap:8px"><h2>台股盤中報價（富果）</h2><span class="s">${rtKey() ? '金鑰已存在這支手機。' + esc(rtText()) : '貼上富果行情 API 金鑰後，盤中約每分鐘更新一次。沒有金鑰時，盤中只能用最近的收盤價。'}</span>${rtKey() ? '<button class="btn" data-a="fgOff">移除金鑰</button>' : `<form data-submit="fugle" class="col" style="gap:8px"><label>富果金鑰<input name="fg" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" required></label><div class="s" id="dErr" role="alert"></div><button class="btn pri">測試並儲存</button></form>`}<span class="s">金鑰只存在這支手機，不會寫進試算表。換手機要再貼一次。</span></section>`;

// ---------- 標的名單：每天第一次打開更新，三個來源各自成功或失敗；抓不到就沿用上一份並寫日期 ----------
// S.lists = { perp, spot, tw, at: { perp, spot, twse, tpex, esb } }；at 是拿到那一份的日期
const LIST_N = { perp: '幣安合約', spot: '幣安現貨', twse: '上市', tpex: '上櫃', esb: '興櫃' };
let symsOf = null, symsVal = [];
const syms = () => { if (symsOf !== S.lists) { symsVal = Core.symAll(S.lists); symsOf = S.lists; } return symsVal; };
const symInfo = (m, c) => syms().find((x) => x.m === m && x.c === c);
function initLists() {
  const d = SYMBOLS.at; S.lists = { perp: SYMBOLS.perp, spot: SYMBOLS.spot, tw: SYMBOLS.tw, at: { perp: d, spot: d, twse: d, tpex: d, esb: d } };
  listReady = idb.get('symbols').then((c) => { if (c?.at && c.perp && c.tw) { S.lists = Object.keys(c.at).every((k) => c.at[k] >= d) ? c : S.lists; paintSym(); } });
}
let listReady = Promise.resolve(), listTry = 0;
async function updateLists(user) {
  await listReady;
  const today = localNow().slice(0, 10), old = (k) => user || S.lists.at[k] < today;
  if (S.listBusy || !linked() || (!user && Date.now() - listTry < 30 * 60e3)) return; // 失敗的話半小時後再試，不會一直抓
  const need = { perp: old('perp'), spot: old('spot'), tw: ['twse', 'tpex', 'esb'].some(old) }; if (!Object.values(need).some(Boolean)) return;
  S.listBusy = true; listTry = Date.now(); if (user && S.tab === 'set') render();
  const next = { ...S.lists, tw: { ...S.lists.tw }, at: { ...S.lists.at } }, err = {};
  const grab = (k, url, parse, min) => need[k] && timed(async (signal) => {
    const r = await fetch(url, { signal, credentials: 'omit' }); if (!r.ok) throw { msg: '幣安回覆 ' + r.status };
    const v = parse(await r.json()), n = typeof v === 'string' ? v.split(',').length : Object.values(v).join(',').split(',').length;
    if (n < min) throw { msg: '名單不完整' }; // 少得不合理就不換掉舊的
    next[k] = v; next.at[k] = today;
  }, 30000).catch((e) => { err[k] = e.msg || (e.name === 'AbortError' ? '太久沒回應' : '連不上'); });
  await Promise.all([
    grab('perp', 'https://fapi.binance.com/fapi/v1/exchangeInfo', Core.perpList, 100),
    grab('spot', 'https://data-api.binance.vision/api/v3/exchangeInfo?symbolStatus=TRADING&showPermissionSets=false', Core.spotList, 100),
    need.tw && call('twlist').then((j) => {
      for (const k of ['twse', 'tpex', 'esb']) if (j.list?.[k] && j.list[k].split('|').length > 100) { next.tw[k] = j.list[k]; next.at[k] = today; } else err[k] = j.errors?.[k] || '名單不完整';
    }).catch((e) => { const m = e?.message === '不認得的動作' ? '試算表程式還是舊版' : why(e); for (const k of ['twse', 'tpex', 'esb']) err[k] = m; })
  ]);
  S.lists = next; S.listErr = err; S.listBusy = false; idb.set('symbols', next);
  if (S.tab === 'set') refresh(); paintSym();
  if (user) toast(Object.keys(err).length ? `有 ${Object.keys(err).length} 份名單沒有更新，沿用上一份` : '名單已更新');
}
const listLine = (k) => `${LIST_N[k]} ${md(S.lists.at[k])}${S.listErr[k] ? '（這次沒更新：' + esc(S.listErr[k]) + '）' : ''}`;
function listSec() {
  const n = (m) => f(syms().filter((x) => m.includes(x.m)).length, 0);
  return `<section class="col" style="gap:8px"><h2>標的名單</h2><span class="s">台股 ${n('tw')} 檔、合約 ${n(['up', 'cp'])} 個、幣安現貨 ${n(['us', 'cr'])} 個。每天第一次打開時自動更新。</span><span class="s">名單日期：${Object.keys(LIST_N).map(listLine).join('、')}</span><button class="btn" data-a="lists" ${S.listBusy ? 'disabled' : ''}>${S.listBusy ? '更新中…' : '更新名單'}</button></section>`;
}

// ---------- 事件 ----------
const goTab = (v) => { if (dlg.open) dlg.close(); if (v !== 'add') S.form = null; else if (S.tab !== 'add') { S.back = S.tab; startAdd(); } S.tab = v; S.pm = ''; render(); scrollTo(0, 0); if (v === 'add' && !S.form.sym) act.symS(); };
const act = {
  ...addAct,
  hide: () => { store.set('hide', hidden() ? '' : '1'); render(); },
  st: (v) => { store.set('st', v); render(); }, stP: (v) => { store.set('stP', v); S.stI = -1; render(); }, stK: (v) => { store.set('stK', v); render(); },
  stY: (v) => { S.stY = (S.stY || +localNow().slice(0, 4)) + +v; S.stI = -1; render(); }, stI: (v) => { S.stI = +v; render(); },
  calM: (v) => { S.calM = ym1(S.calM || localNow().slice(0, 7), +v); S.calD = ''; render(); }, calD: (v) => { S.calD = v; render(); },
  stG: (v) => { store.set('stG', v); render(); }, pieIn: pieDlg, stV: (v) => { store.set('stV', v); render(); }, hmK: (v) => { S.hmK = v; render(); }, trK: (v) => { store.set('trK', v); render(); }, trR: (v) => { store.set('trR', v); render(); }, tyRetry: () => { S.ty = {}; render(); }, divRetry: () => { S.div = {}; render(); },
  exp: (v, b) => { if (S.exp.has(v)) S.exp.delete(v); else S.exp.add(v); b.closest('.cd')?.classList.toggle('open', S.exp.has(v)); b.setAttribute('aria-expanded', S.exp.has(v)); },
  dayL: () => { store.set('per', 'd'); act.tab('ledger'); },
  tab: (v) => { if (v === 'usdt' && S.tab !== 'usdt') S.cTab = 'u'; goTab(v); },
  capTab: (v) => { S.cTab = v === 'u' ? 'u' : 'tw'; goTab('usdt'); },
  twCashOpen: () => { const goto = () => { S.cTab = 'tw'; if (S.tab !== 'usdt') goTab('usdt'); }; S.twCashForm = newTwCashForm(true); goto(); render(); },
  twCashCancel: () => { S.twCashForm = null; render(); },
  twCashSign: (v) => { if (S.twCashForm) { S.twCashForm.sign = +v; render(); } },
  twCashSave,
  twCashIn: () => { S.cTab = 'tw'; S.cform = newC({ side: 'in' }); if (S.tab !== 'usdt') goTab('usdt'); render(); },
  twMiss: () => { S.only = ''; S.filter = 'tw'; goTab('pos'); },
  homeOpen: () => { S.homeOpen = !S.homeOpen; render(); },
  cTab: (v) => { S.cTab = v === 'u' ? 'u' : 'tw'; render(); }, cSide: (v) => { S.cform.side = v; render(); }, cSave, cCancel: () => { S.cform = null; render(); },
  cEdit: (id) => { const r = S.cash.find((x) => x.id === id); S.cform = newC({ id, at: r.at, side: r.side, t: r.t, twd: String(r.twd), note: r.note || '' }); render(); scrollTo(0, 0); },
  cDel: async (id) => { try { await write('cash/' + id, (d) => d && { ...d, del: true }); if (S.cform?.id === id) S.cform = null; render(); toast('已刪除', () => act.restore('cash/' + id)); } catch (e) { toast('沒有刪除：' + why(e)); } },
  dayEdit: (id) => { const r = S.day.find((x) => x.id === id); if (!r) return; S.back = 'add'; S.form = newForm(r.mk || 'tw', 'spot', { side: 'day', mk: r.mk || 'tw', daySign: Core.num(r.net) >= 0 ? 'win' : 'loss', live: false, id, at: r.at, t: r.t, size: String(Math.abs(Core.num(r.net))), why: r.note || '' }); S.tab = 'add'; render(); scrollTo(0, 0); },
  cur: (v) => { S.cfg.cur = v; if (['add', 'usdt', 'set'].includes(S.tab)) paintTop(); else keepAt(render); saveCfg(); }, filter: (v) => { S.filter = v; render(); }, onlyS, only: (v) => { S.only = v; S.filter = 'all'; if (dlg.open) dlg.close(); render(); scrollTo(0, 0); }, one: () => { store.set('one', store.get('one') ? '' : '1'); render(); },
  grp: (v) => { store.set('grp', v); dlg.close(); render(); }, per: (v) => { S.shown = 100; if (v === 'c') return rangeDlg('per'); store.set('per', v); render(); }, pper: (v) => { if (v === 'c') return rangeDlg('pper'); store.set('pper', v); render(); }, rq: rangeQuick, grpIn: (v) => openGrp(v), grpTo: (v) => { S.gv = v; render(); }, gs: (k) => { const z = getGs(); store.set('gsort', k + ':' + (z.k === k && z.d === 'desc' ? 'asc' : 'desc')); render(); }, back: goBack, dist: (k) => openGrp('mk|' + KIND_N[k === 'pp' ? 'cp' : k]), symIn: symDlg, hpRetry: () => { S.hpErr = {}; Object.values(S.hp).forEach((o) => Object.keys(o).forEach((k) => { if (o[k] === null) delete o[k]; })); render(); }, lgrp: (v) => { store.set('lgrp', v); render(); }, sec: secDlg,
  sort: (k) => { const z = getSort(); store.set('sort', k + ':' + (z.k === k ? (z.d === 'desc' ? 'asc' : 'desc') : Core.SORTS[k])); render(); act.sortS(); }, ctab: (v) => { S.ctab = v; render(); },
  month: (v) => { if (v) openMonth(v); else { S.pm = ''; render(); scrollTo(0, 0); } }, more: () => { S.shown += 100; render(); },
  uSide: (v) => { S.uform.side = v; render(); }, uSave, uCancel: () => { S.uform = null; render(); },
  uEdit: (id) => { const r = S.usdt.find((x) => x.id === id); S.uform = newU({ id, at: r.at, side: r.side, t: r.t, twd: String(r.twd), usdt: String(r.usdt), note: r.note || '' }); render(); scrollTo(0, 0); },
  uDel: async (id) => {
    if (Core.usdtBook(S.usdt.filter((x) => x.id !== id)).errors.length > Core.usdtBook(S.usdt).errors.length) return toast('不能刪：刪掉後，後面的賣出會多於持有的 USDT。請先處理那筆賣出。');
    try { await write('usdt/' + id, (d) => d && { ...d, del: true }); if (S.uform?.id === id) S.uform = null; render(); toast('已刪除', () => act.restore('usdt/' + id)); } catch (e) { toast('沒有刪除：' + why(e)); }
  },
  reload: async () => { await load(); live(true); }, unlink,
  live: () => live(true), fgOff: () => { store.set('fgk', ''); S.rt = {}; S.rtErr = {}; S.rtMsg = ''; render(); }, lists: () => updateLists(true), price: priceDlg, close: closeDlg, detail: detailDlg, hold: holdDlg, pend: pendDlg, csv,
  pendOn: async (id) => { try { await pendSave(id, null); dlg.close(); render(); toast('已列入計算'); } catch (e) { const m = $('#dErr', dlg); if (m) m.textContent = '沒有列入：' + why(e); } }, x: () => dlg.close(),
  
  edit: (id) => { const t = S.trades.find((x) => x.id === id); dlg.close(); S.back = 'pos'; S.form = newForm(t.mk, 'spot', { live: false, id, at: t.at, side: t.side, sym: t.sym, name: t.name || '', px: t.side === 'buy' || t.side === 'sell' ? t.px : t.px || '', size: t.side === 'div' ? t.amt : t.qty, t: t.t, why: t.why || '', type: t.type || 'stock', typeSet: true, day: !!t.day, feeX: t.fee ?? '' }); S.form.unit = 'qty'; if (t.feeIn) S.form.feeIn = t.feeIn; if (t.disc) S.form.disc = t.disc; if (t.rate !== undefined) S.form.rate = t.rate; if (t.side === 'buy' || t.side === 'sell') { S.form.feeX = ''; if (Math.abs(derive(S.form).fee - t.fee) > 1e-9) S.form.feeX = t.fee; } S.watch = ''; S.tab = 'add'; render(); scrollTo(0, 0); },
  del: async (path) => {
    const [c, id] = path.split('/');
    if (c === 'trades') { const bad = Core.spot(S.trades.filter((x) => x.id !== id)).errors.length > Core.spot(S.trades).errors.length; if (bad) return toast('不能刪：刪掉後，後面的賣出會多於庫存。請先處理那筆賣出。'); }
    try { await write(path, (d) => d && { ...d, del: true }); dlg.close(); render(); toast('已刪除', () => act.restore(path)); } catch (e) { toast('沒有刪除：' + why(e)); }
  },
  restore: async (path) => { try { await write(path, (d) => d && { ...d, del: false }); toast('已復原'); render(); } catch (e) { toast('沒有復原：' + why(e)); } },
  fillEd: fillDlg, fillDel: async (v) => { const [id, i] = v.split('|'), col = colOf(id), want = JSON.stringify(findPos(id).fills[+i]);
    try { await write(col + '/' + id, (d) => { if (JSON.stringify(d.fills[+i]) !== want) throw { msg: '資料剛被更新，請重新開啟明細。' }; d.fills.splice(+i, 1); const c = Core.perp(d); if (c.error || !c.oq) throw { msg: '刪掉這筆後，平倉會多於開倉。' }; if (col === 'hist' && !c.closed) throw { msg: '刪掉這筆後，這個倉位就沒有平完。要整個刪除請用下面的「刪除整個倉位」。' }; return d; }); dlg.close(); render(); toast('已刪除這筆成交'); } catch (e) { toast('沒有刪除：' + (e.msg || why(e))); } },
  overAdd: () => { let s = clean($('#ovS').value), l = num($('#ovL').value); if (!s || l < 1) return toast('填標的和至少 1 倍的槓桿'); if (!/(USDT|USDC)$/.test(s)) s += 'USDT'; S.cfg.over[s] = { lev: l }; render(); saveCfg(); },
  overDel: (k) => { delete S.cfg.over[k]; render(); saveCfg(); }
};
// ---- 返回鍵：先關掉開著的視窗，再回上一頁，最後才離開 app ----
let guarded = !!history.state?.g;
const deep = () => dlg.open || (linked() && S.tab !== 'home');
function guard() { if (!guarded && deep()) { history.pushState({ g: 1 }, ''); guarded = true; } }
function goBack() {
  if (dlg.open) return dlg.close();
  if (S.tab === 'add') return act.leave();
  if (S.tab === 'closed' && S.pm) return act.month('');
  if (S.tab === 'grp') { const { t, y } = S.gb; S.tab = t; render(); return scrollTo(0, y); }
  act.tab('home');
}
addEventListener('popstate', () => { guarded = !!history.state?.g; if (!guarded && deep()) { goBack(); guard(); } });
// ---- 左右滑：換到上面分頁的下一個 ----
let sw = null;
document.addEventListener('touchstart', (e) => { const t = e.touches[0]; sw = e.touches.length === 1 && !dlg.open && S.tab !== 'add' && e.target.closest('main') && !e.target.closest('.tabs,.fl,.trd,input') && t.clientX > 24 && t.clientX < innerWidth - 24 ? { x: t.clientX, y: t.clientY, at: Date.now() } : null; }, { passive: true });
document.addEventListener('touchend', (e) => {
  if (!sw) return; const t = e.changedTouches[0], dx = t.clientX - sw.x, dy = t.clientY - sw.y, s = sw; sw = null;
  if (Math.abs(dx) < 60 || Math.abs(dx) < 2 * Math.abs(dy) || Date.now() - s.at > 700) return;
  const l = $$('main > .tabs button'), n = l[l.findIndex((b) => b.getAttribute('aria-pressed') === 'true') + (dx < 0 ? 1 : -1)]; if (!n) return;
  act[n.dataset.a](n.dataset.v, n); $('main').classList.add(dx < 0 ? 'sl' : 'sr');
}, { passive: true });
document.addEventListener('pointerdown', trAt); document.addEventListener('pointermove', trAt);
document.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b && !b.disabled) act[b.dataset.a]?.(b.dataset.v, b); });
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.dataset.f) {
    const F = S.form, k = t.dataset.f; F[k] = t.type === 'checkbox' ? t.checked : t.value;
    if (k === 'type') F.typeSet = true;
    if (k === 't') { F.live = false; const v = $('#tV'); if (v) v.textContent = when(F.t); }
    paintCalc();
  } else if (t.id === 'symQ') { S.q = t.value; paintSym(); }
  else if (t.id === 'onlyQ') { const q = t.value.trim().toUpperCase(); $$('#onlyL .op').forEach((b) => { b.hidden = !!q && !b.innerText.toUpperCase().includes(q); }); }
  else if (t.dataset.r) rangeIn(t);
  else if (t.dataset.u) { S.uform[t.dataset.u] = t.value; paintU(); }
  else if (t.dataset.c) { S.cform[t.dataset.c] = t.value; paintC(); }
  else if (t.dataset.tc && S.twCashForm) { S.twCashForm[t.dataset.tc] = t.value; paintTwCash(); }
  else if (t.closest('form[data-submit=close]')) { if (t.name === 'qty') t.form.dataset.by = 'qty'; if (t.name === 'amt') t.form.dataset.by = t.value.trim() ? 'amt' : 'qty'; if (t.name === 'qty') syncClose(); estClose(); }
});
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.id === 'mon') { S.month = t.value; render(); }
  if (t.dataset.s) {
    const ks = t.dataset.s.split('.'), last = ks.pop(), o = ks.reduce((a, k) => a[k], S.cfg), old = o[last];
    if (typeof old === 'number') { const n = num(t.value), bad = t.value.trim() === '' || n < 0 || !Number.isFinite(Number(t.value.replace(/,/g, ''))) || (last === 'lev' && n < 1); if (bad) { t.value = old; return toast('這個數字不能用，已還原'); } o[last] = n; }
    else o[last] = typeof old === 'boolean' ? t.value === 'true' : t.value;
    S.form = null; saveCfg(); if (last === 'col') render();
  }
  if (t.dataset.o) { const n = num(t.value); if (n < 1) { t.value = S.cfg.over[t.dataset.o].lev; return toast('槓桿至少 1 倍'); } S.cfg.over[t.dataset.o].lev = n; saveCfg(); }
});
document.addEventListener('submit', async (e) => {
  e.preventDefault(); const fm = e.target, k = fm.dataset.submit, v = Object.fromEntries(new FormData(fm)), err = $('#dErr', fm), btn = $('.pri', fm), say = (m) => { err.textContent = m; };
  if (k === 'fugle') return rtSave(v.fg.trim(), say, btn);
  if (k === 'link') return link(v.u.trim(), v.k.trim(), say, btn);
  let job;
  if (k === 'range') { const t = localNow().slice(0, 10); if (!v.a || !v.b) return say('兩個日期都要選'); if (v.a > v.b) return say('開始日不能晚於結束日'); if (v.b > t) return say('結束日不能是未來'); store.set('rng', v.a + '|' + v.b); store.set(fm.dataset.for, 'c'); dlg.close(); return render(); }
  if (k === 'price') { const px = num(v.px); if (!(px > 0)) return say('價格要大於 0'); if (v.asOf && v.asOf > localNow().slice(0, 10)) return say('日期在未來'); job = () => write('prices/' + fm.dataset.key, () => ({ px, at: Date.now(), src: 'manual', ...(v.asOf ? { asOf: v.asOf } : {}) })); }
  if (k === 'pend') job = () => pendSave(fm.dataset.id, v);
  if (k === 'sec') {
    const key = fm.dataset.k, n = v.n === '+' ? v.own.trim() : v.n, tags = [...new Set(String(v.tags || '').split(/[,，、\s]+/).map((x) => x.trim()).filter(Boolean))];
    if (v.n === '+' && !n) return say('請輸入類股名稱');
    if (tags.length > 8 || tags.some((x) => x.length > 12)) return say('標籤最多 8 個，每個最多 12 個字');
    job = () => write('config/sectors', (c) => { const o = { ...(c?.o || {}) }, t = { ...(c?.t || {}) }; if (n) o[key] = n; else delete o[key]; if (tags.length) t[key] = tags; else delete t[key]; return { o, t }; });
  }
  if (k === 'fill') {
    const px = num(v.px), qty = num(v.qty), fee = num(v.fee), id = fm.dataset.id, col = colOf(id);
    if (!(px > 0)) return say('成交價要大於 0'); if (!(qty > 0)) return say('數量要大於 0'); if (fee < 0) return say('手續費不能是負數'); if (!v.t) return say('填成交時間'); if (v.t.slice(0, 16) > localNow()) return say('成交時間在未來');
    job = () => write(col + '/' + id, (d) => {
      const x = d?.fills[+fm.dataset.i]; if (!x || JSON.stringify(x) !== fm.dataset.was) throw { msg: '這筆剛在別處改過，請關掉重開。' };
      const was = Core.perp(d).closed; Object.assign(x, { px, qty, fee, t: v.t.slice(0, 16) }); const c = Core.perp(d);
      if (c.error) throw { msg: '這樣改，平倉會多於當時的持倉。' }; if (was && !c.closed) throw { msg: '這樣改，已經平完的倉位會變成沒平完。數量要一起對上。' };
      if (col === 'hist' && c.closeT.slice(0, 7) !== monthOf(findPos(id))) throw { msg: '匯入的歷史紀錄不能改到別的月份。' };
      if (d.fundEst && d.netX != null && c.closed) d.funding = +Core.fundingFrom(Core.perp({ ...d, funding: 0 }), d.netX).toFixed(8);
      return d;
    });
  }
  if (k === 'close') { const r = closeVals(fm); if (r.err) { const d = $('details', fm); if (/時間|手續費|淨損益/.test(r.err)) d.open = true; } if (r.err) return say(r.err); const add = r.n.fills.at(-1), n0 = r.p.fills.length; job = () => write('positions/' + r.p.id, (c) => { if (!c || c.del || c.fills.length !== n0) throw { msg: '這個倉位剛在別處改過，請關掉重開。' }; return { ...c, funding: r.n.funding, fundEst: r.n.fundEst, netX: r.n.fundEst ? r.n.netX : null, divAdj: r.n.divAdj, reason: r.n.reason, review: r.n.review, fills: [...c.fills, add] }; }); }
  if (k === 'detail') {
    if (num(v.lev) < 1) return say('槓桿至少 1 倍');
    const hasNet = String(v.netX ?? '').trim() !== '';
    job = () => write(colOf(fm.dataset.id) + '/' + fm.dataset.id, (c) => {
      if (!c) return null;
      const n = { ...c, sl: num(v.sl), lev: num(v.lev), funding: num(v.funding), divAdj: num(v.divAdj), why: v.why, review: v.review };
      if (hasNet) { n.netX = num(v.netX); n.funding = +Core.fundingFrom(Core.perp({ ...n, funding: 0 }), n.netX).toFixed(8); n.fundEst = true; }
      else { n.fundEst = !!c.fundEst && num(v.funding) === c.funding; if (!n.fundEst) n.netX = null; }
      if (n.lev !== 1) delete n.noLev;
      if (n.funding || n.fundEst) delete n.noFund;
      return n;
    });
  }
  btn.disabled = true;
  try { await job(); dlg.close(); toast('已存到試算表'); render(); } catch (x) { btn.disabled = false; say('沒有儲存：' + why(x)); }
});
dlg.addEventListener('close', () => { if (S.redraw) { S.redraw = false; refresh(); } });
dlg.addEventListener('click', (e) => { if (e.target === dlg && !$('form', dlg)) dlg.close(); });
document.addEventListener('scroll', (e) => { const w = e.target; if (w.dataset?.wh) { clearTimeout(w._t); w._t = setTimeout(() => wheelEnd(w), 90); } }, true);

// ---------- 啟動 ----------
function merge(a, b) { for (const k in b) if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k])) a[k] = merge(a[k] || {}, b[k]); else a[k] = b[k]; return a; }
// 連線資料只存在這支手機（localStorage），不會放進程式或網址
function setLink(u, k) {
  if (u !== store.get('url')) { try { localStorage.removeItem('cache'); } catch { /* 沒有也沒關係 */ } resetData(); }
  store.set('url', u); store.set('key', k);
}
function resetData() { S.db = { trades: [], positions: [], usdt: [], prices: [], config: [], cash: [], day: [] }; S.hist = newHist(); S.pm = ''; idb.clear(); S.uform = null; S.auto = {}; S.autoErr = {}; S.hol = []; S.twAt = 0; S.twErr = ''; S.rt = {}; S.rtErr = {}; S.rtMsg = ''; S.rtSkip = {}; S.quotedTw = false; S.twAnchor = null; S.twCashForm = null; S.prevTwAnchor = null; S.cacheAt = 0; S.loadErr = ''; COL.forEach((c) => { S.ok[c] = 0; }); S.cfg = structuredClone(DEF); adopt(); }
async function link(u, k, say, btn) {
  if (!goodUrl(u)) return say('網址不對：要以 https://script.google.com/macros/s/ 開頭，以 /exec 結尾。');
  if (!k) return say('請輸入密鑰。');
  const old = [store.get('url'), store.get('key')];
  btn.disabled = true; say('連線中…'); store.set('url', u); store.set('key', k);
  try { await call('ping'); } catch (e) { store.set('url', old[0]); store.set('key', old[1]); btn.disabled = false; return say(e?.message === '密鑰不對' ? '密鑰不對，請確認後再輸入。' : '連不上：' + why(e)); }
  store.set('url', old[0]); setLink(u, k); go();
}
function unlink() {
  try { ['url', 'key', 'cache', 'fgk'].forEach((x) => localStorage.removeItem(x)); } catch { /* 沒有也沒關係 */ }
  resetData(); S.tab = 'home'; S.form = null; render(); scrollTo(0, 0);
}
let ticking = false;
async function go() {
  render();
  if (!linked()) return;
  await load(); live(); updateLists();
  if (!ticking) { ticking = true; setInterval(live, 30000); }
}
// 掃 QR 碼進來：連線資料在 # 後面，不會送到網站主機；讀完立刻從網址清掉
function fromHash() {
  if (!location.hash.startsWith('#c=')) return false;
  try { const c = JSON.parse(decodeURIComponent(location.hash.slice(3))); if (goodUrl(c.u) && c.k) setLink(c.u, c.k); } catch { /* 格式不對就當作沒有 */ }
  history.replaceState(null, '', location.pathname);
  return true;
}
addEventListener('hashchange', () => { if (fromHash()) go(); });
let swReg = null;
function start() {
  initLists();
  fromHash();
  try {
    const c = JSON.parse(store.get('cache') || 'null');
    if (c?.db && c.url === store.get('url')) { COL.forEach((k) => { S.db[k] = c.db[k] || []; S.ok[k] = 1; }); S.hist.months = c.months || []; S.auto = c.auto || {}; S.rt = c.rt || {}; S.hol = c.hol || []; S.cacheAt = c.at; adopt(); }
  } catch { /* 快取壞了就重新讀 */ }
  if ('serviceWorker' in navigator) {
    const had = !!navigator.serviceWorker.controller; // 第一次安裝不算換版
    navigator.serviceWorker.register('sw.js').then((g) => { swReg = g; }).catch(() => {});
    // 換好新版：沒有在填資料就直接重開，正在填就只提示
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!had || S.newVer) return; if (S.tab === 'add' || dlg.open || S.saving || cfgDirty) { S.newVer = true; if (S.tab !== 'add' && !dlg.open) render(); } else location.reload(); });
  }
  go();
}
document.addEventListener('visibilitychange', () => { if (document.hidden) return; swReg?.update().catch(() => {}); if (!linked()) return; if (Date.now() - loadAt > 60e3) load(); live(); updateLists(); });
start();
}
