/* Market Dashboard — vanilla JS, localStorage persistence.
 * Live feed: Shoonya API via Node backend (server/).
 * Fundamentals: Screener.in via /api/fundamentals/:symbol */

const LS_KEY = "market-dashboard-v1";
const API_BASE = ""; // same origin when served by `npm start`

let liveMode = false;
let serverMode = "demo"; // demo | connecting | live
let eventSource = null;
const fundamentalsCache = {};
const ANALYST_CACHE_KEY = "market-dashboard-analyst-v1";
const ANALYST_CACHE_TTL_MS = 5 * 60 * 1000;

/* Batched DOM updates — coalesce quote/tick storms into one paint */
const dirty = { indices: false, heatmap: false, watchlist: false, detail: false };
let rafPending = false;
function scheduleRender(flags = {}) {
  if (flags.indices) dirty.indices = true;
  if (flags.heatmap) dirty.heatmap = true;
  if (flags.watchlist) dirty.watchlist = true;
  if (flags.detail) dirty.detail = true;
  if (rafPending) return;
  rafPending = true;
  requestAnimationFrame(() => {
    rafPending = false;
    if (dirty.indices) renderIndices();
    if (dirty.heatmap) renderHeatmap();
    if (dirty.watchlist) renderWatchlist();
    if (dirty.detail && state.selected) renderDetail();
    dirty.indices = dirty.heatmap = dirty.watchlist = dirty.detail = false;
  });
}

/* ---------- seed reference data ---------- */
const INDICES = [
  { sym: "NIFTY 50", base: 23500 },
  { sym: "SENSEX", base: 77200 },
  { sym: "BANK NIFTY", base: 51200 },
];

const SECTORS = ["IT", "Banking", "Energy", "Auto", "Pharma", "FMCG", "Metal", "Realty"];

// realistic-ish seed prices for common NSE names
const SEED_PRICES = {
  RELIANCE: 2950, TCS: 3880, HDFCBANK: 1680, INFY: 1520, ICICIBANK: 1180,
  SBIN: 815, ITC: 435, LT: 3620, AXISBANK: 1140, BHARTIARTL: 1490,
  WIPRO: 545, MARUTI: 12600, TATAMOTORS: 985, SUNPHARMA: 1720, HINDUNILVR: 2480,
};
const DEFAULT_WATCH = ["RELIANCE", "TCS", "HDFCBANK", "INFY", "ITC"];

/* ---------- state ---------- */
let state = loadState();

function loadState() {
  let s = null;
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) s = JSON.parse(raw);
  } catch (e) { /* ignore */ }
  if (!s) {
    s = { watchlist: DEFAULT_WATCH.slice(), notes: {}, alerts: {}, selected: null };
  }
  // migrate / guarantee fields
  s.watchlist = s.watchlist || [];
  s.notes = s.notes || {};      // sym -> string
  s.alerts = s.alerts || {};    // sym -> { price, hit }
  s.holdings = s.holdings || {}; // sym -> { qty, avg }
  s.conviction = s.conviction || {}; // sym -> { biz, pe, peerPE, growth, beta, div, trend }
  if (s.selected === undefined) s.selected = null;
  return s;
}

/* Illustrative seed fundamentals (placeholders until a real data feed is wired).
 * Used only to pre-fill the conviction form; user can override any field. */
const FUNDAMENTALS = {
  RELIANCE: { pe: 24, peerPE: 20, growth: 12, beta: 1.10, div: 0.4, profitTrend: "up",
              pb: 2.1, evebitda: 13, opm: 16, indOpm: 14, roe: 9, assetTurn: 0.5, indAT: 0.6, de: 0.4, indDE: 0.5, intCov: 6, curRatio: 1.1 },
  TCS:      { pe: 28, peerPE: 26, growth: 9,  beta: 0.80, div: 1.5, profitTrend: "up",
              pb: 12, evebitda: 20, opm: 26, indOpm: 22, roe: 45, assetTurn: 1.2, indAT: 1.0, de: 0.05, indDE: 0.1, intCov: 80, curRatio: 2.5 },
  HDFCBANK: { pe: 19, peerPE: 18, growth: 15, beta: 0.95, div: 1.0, profitTrend: "up",
              pb: 2.8, roe: 17 }, // banks: EV/EBITDA, margins, D/E, turnover not meaningful
  INFY:     { pe: 25, peerPE: 26, growth: 10, beta: 0.90, div: 2.2, profitTrend: "up",
              pb: 7, evebitda: 16, opm: 21, indOpm: 22, roe: 31, assetTurn: 1.1, indAT: 1.0, de: 0.05, indDE: 0.1, intCov: 60, curRatio: 2.3 },
  ITC:      { pe: 27, peerPE: 22, growth: 8,  beta: 0.60, div: 3.0, profitTrend: "flat",
              pb: 6, evebitda: 18, opm: 33, indOpm: 20, roe: 28, assetTurn: 0.9, indAT: 0.8, de: 0.02, indDE: 0.2, intCov: 50, curRatio: 2.0 },
  ICICIBANK:{ pe: 18, peerPE: 18, growth: 16, beta: 1.05, div: 0.8, profitTrend: "up", pb: 3.1, roe: 17 },
  SBIN:     { pe: 9,  peerPE: 12, growth: 18, beta: 1.30, div: 1.4, profitTrend: "up", pb: 1.4, roe: 16 },
  LT:       { pe: 35, peerPE: 28, growth: 14, beta: 1.15, div: 0.9, profitTrend: "up",
              pb: 5, evebitda: 22, opm: 11, indOpm: 12, roe: 15, assetTurn: 0.8, indAT: 0.7, de: 1.3, indDE: 1.0, intCov: 4, curRatio: 1.3 },
  HINDUNILVR:{ pe: 55, peerPE: 48, growth: 7, beta: 0.55, div: 1.6, profitTrend: "flat",
              pb: 11, evebitda: 38, opm: 24, indOpm: 20, roe: 20, assetTurn: 1.0, indAT: 0.9, de: 0.0, indDE: 0.2, intCov: 90, curRatio: 1.3 },
  SUNPHARMA:{ pe: 38, peerPE: 32, growth: 13, beta: 0.75, div: 0.7, profitTrend: "up",
              pb: 5, evebitda: 24, opm: 27, indOpm: 22, roe: 16, assetTurn: 0.7, indAT: 0.7, de: 0.1, indDE: 0.3, intCov: 30, curRatio: 1.8 },
};
function saveState() { localStorage.setItem(LS_KEY, JSON.stringify(state)); }

/* live (in-memory) quote map: sym -> {price, prevClose, open, high, low, history[]} */
const quotes = {};
const indexQuotes = {};
const sectorQuotes = {};

function seedQuote(sym, base) {
  const open = round2(base * (1 + rand(-0.004, 0.004)));
  return {
    prevClose: base,
    open,
    price: open,
    high: open,
    low: open,
    history: [open],
  };
}

function initQuotes() {
  state.watchlist.forEach((s) => { if (!quotes[s]) quotes[s] = seedQuote(s, SEED_PRICES[s] || rand(200, 4000)); });
  INDICES.forEach((i) => { indexQuotes[i.sym] = seedQuote(i.sym, i.base); });
  SECTORS.forEach((s) => { sectorQuotes[s] = { pct: rand(-2.2, 2.2) }; });
}

/* ---------- helpers ---------- */
function rand(a, b) { return a + Math.random() * (b - a); }
function round2(n) { return Math.round(n * 100) / 100; }
function fmt(n) { return n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function pct(price, prev) { return ((price - prev) / prev) * 100; }
function cls(v) { return v >= 0 ? "up" : "down"; }
function sign(v) { return v >= 0 ? "+" : ""; }

function num(v) { const n = parseFloat(v); return isNaN(n) ? null : n; }
function clamp(n) { return Math.max(0, Math.min(100, Math.round(n))); }

/* ---- conviction scoring engine ---- */
const CONV_GROUPS = [
  { id: "business",  title: "Business & Momentum",       weight: 0.20 },
  { id: "valuation", title: "Valuation",                 weight: 0.22 },
  { id: "profit",    title: "Profitability & Efficiency",weight: 0.22 },
  { id: "health",    title: "Financial Health & Risk",   weight: 0.22 },
  { id: "income",    title: "Income",                    weight: 0.14 },
];

function tierClass(s) { return s >= 75 ? "strong" : s >= 55 ? "moderate" : s >= 35 ? "weak" : "avoid"; }

/* relative-to-industry if `ind` given, else fall back to absolute bands.
 * bands are ascending [maxValue, score]; lowerBetter flips relative scoring. */
function relOrAbs(v, ind, lowerBetter, bands) {
  if (ind) {
    const rel = v / ind;
    if (lowerBetter) return rel <= 0.7 ? 95 : rel <= 0.9 ? 85 : rel <= 1.1 ? 68 : rel <= 1.3 ? 48 : 30;
    return rel >= 1.3 ? 95 : rel >= 1.1 ? 85 : rel >= 0.9 ? 68 : rel >= 0.7 ? 48 : 30;
  }
  for (const [max, sc] of bands) if (v <= max) return sc;
  return bands[bands.length - 1][1];
}

/* evaluate every entered metric -> [{group, name, score, note}] */
function evalMetrics(c) {
  const out = [];
  const add = (group, name, score, note) => { if (score != null) out.push({ group, name, score, note }); };
  const peg = (num(c.pe) != null && num(c.growth) > 0) ? num(c.pe) / num(c.growth) : null;

  // BUSINESS & MOMENTUM (selects always have a value)
  add("business", "Understand the business", ({ "0": 10, "1": 55, "2": 100 })[c.biz] ?? null,
    c.biz === "2" ? "You can explain how it earns." : c.biz === "1" ? "Partial grasp — dig deeper." : "Don't understand it — avoid until you do.");
  add("business", "Earnings momentum", ({ down: 25, flat: 55, up: 100 })[c.profitTrend] ?? null,
    c.profitTrend === "up" ? "Earnings & cash flow growing." : c.profitTrend === "down" ? "Earnings declining — momentum against you." : "Earnings stable.");
  add("business", "Price trend", ({ up: 100, side: 55, down: 10 })[c.trend] ?? null,
    c.trend === "up" ? "Rising chart — trend is your friend." : c.trend === "down" ? "Downtrend — hard pass." : "Sideways — no clear momentum.");

  // VALUATION
  const pe = num(c.pe), indPE = num(c.peerPE);
  if (pe != null) add("valuation", "P/E", relOrAbs(pe, indPE, true, [[12, 88], [18, 72], [25, 56], [35, 40], [Infinity, 26]]),
    `P/E ${pe}${indPE ? ` vs industry ${indPE}` : ""} — ${indPE ? (pe < indPE ? "cheaper than industry." : "pricier than industry.") : (pe <= 18 ? "reasonable." : "on the higher side.")}`);
  const pb = num(c.pb);
  if (pb != null) add("valuation", "P/B", pb < 1 ? 95 : pb <= 2 ? 80 : pb <= 4 ? 60 : pb <= 6 ? 44 : 30,
    pb < 1 ? "Below book value — potentially undervalued." : "Above book value.");
  const ev = num(c.evebitda);
  if (ev != null) add("valuation", "EV/EBITDA", ev < 8 ? 90 : ev <= 12 ? 72 : ev <= 16 ? 56 : ev <= 22 ? 40 : 28,
    ev < 8 ? "Low — looks undervalued (includes debt)." : ev <= 16 ? "Moderate valuation." : "High — pricey on an EV basis.");
  if (peg != null) add("valuation", "PEG", peg <= 1 ? 95 : peg <= 1.5 ? 78 : peg <= 2 ? 60 : peg <= 3 ? 42 : 26,
    `PEG ${peg.toFixed(2)} — ${peg <= 1 ? "growth justifies the price." : "growth may not justify the P/E."}`);

  // PROFITABILITY & EFFICIENCY
  const opm = num(c.opm), indOpm = num(c.indOpm);
  if (opm != null) add("profit", "Operating margin", relOrAbs(opm, indOpm, false, [[0, 15], [6, 38], [12, 50], [18, 65], [25, 80], [Infinity, 92]]),
    `OPM ${opm}%${indOpm ? ` vs industry ${indOpm}%` : ""} — ${opm <= 0 ? "operating at a loss." : indOpm ? (opm > indOpm ? "above industry — pricing power." : "below industry.") : (opm >= 18 ? "strong efficiency." : "modest.")}`);
  const roe = num(c.roe);
  if (roe != null) add("profit", "ROE", roe >= 20 ? 92 : roe >= 15 ? 80 : roe >= 12 ? 68 : roe >= 8 ? 52 : roe > 0 ? 38 : 15,
    `ROE ${roe}% — ${roe >= 15 ? "management generating strong returns." : roe > 0 ? "modest returns on equity." : "destroying equity value."}`);
  const at = num(c.assetTurn), indAT = num(c.indAT);
  if (at != null) add("profit", "Asset turnover", relOrAbs(at, indAT, false, [[0, 25], [0.5, 42], [1, 55], [1.5, 72], [Infinity, 90]]),
    `${at}x${indAT ? ` vs industry ${indAT}x` : ""} — ${indAT ? (at > indAT ? "using assets efficiently." : "lagging peers on asset use.") : (at >= 1 ? "efficient asset use." : "asset-heavy / low turnover.")}`);

  // FINANCIAL HEALTH & RISK
  const de = num(c.de), indDE = num(c.indDE);
  if (de != null) add("health", "Debt / Equity", relOrAbs(de, indDE, true, [[0.3, 92], [0.6, 80], [1, 62], [2, 45], [Infinity, 25]]),
    `D/E ${de}${indDE ? ` vs industry ${indDE}` : ""} — ${de <= 0.6 ? "conservative leverage." : de <= 1 ? "moderate leverage." : "high leverage."}`);
  const ic = num(c.intCov);
  if (ic != null) add("health", "Interest coverage", ic >= 8 ? 92 : ic >= 4 ? 78 : ic >= 2.5 ? 60 : ic >= 1.5 ? 42 : 20,
    `${ic}x — ${ic >= 4 ? "comfortably services its debt." : ic >= 1.5 ? "tight but covers interest." : "struggles to cover interest."}`);
  const cr = num(c.curRatio);
  if (cr != null) add("health", "Current ratio", cr >= 1.5 ? 85 : cr >= 1.2 ? 72 : cr >= 1 ? 58 : 25,
    `${cr} — ${cr >= 1.5 ? "healthy short-term liquidity." : cr >= 1 ? "adequate liquidity." : "below 1 — liquidity concern."}`);
  const beta = num(c.beta);
  if (beta != null) add("health", "Beta", beta <= 0.8 ? 92 : beta <= 1 ? 78 : beta <= 1.3 ? 55 : beta <= 1.6 ? 35 : 18,
    `Beta ${beta} — ${beta < 1 ? "defensive, calmer than market." : beta <= 1.3 ? "moves with the market." : "high volatility."}`);

  // INCOME
  const dv = num(c.div);
  if (dv != null) add("income", "Dividend yield", dv >= 6 ? 100 : dv >= 4 ? 85 : dv >= 2 ? 70 : dv > 0 ? 52 : 35,
    dv > 0 ? `Yield ${dv}% — pays you while you hold (check sustainability).` : "No dividend.");

  return { metrics: out, peg };
}

/* 3-month conviction scorer — weighted across categories of fundamentals. */
function scoreConviction(c) {
  const { metrics, peg } = evalMetrics(c);
  const groups = CONV_GROUPS.map((g) => {
    const factors = metrics.filter((m) => m.group === g.id);
    const score = factors.length ? Math.round(factors.reduce((a, f) => a + f.score, 0) / factors.length) : null;
    return { ...g, score, factors };
  });
  const active = groups.filter((g) => g.score != null);
  const wsum = active.reduce((a, g) => a + g.weight, 0) || 1;
  const total = Math.round(active.reduce((a, g) => a + g.score * g.weight, 0) / wsum);

  const vClass = tierClass(total);
  const verdict = { strong: "Strong conviction", moderate: "Moderate conviction", weak: "Weak conviction", avoid: "Avoid for now" }[vClass];

  const flags = [];
  const beta = num(c.beta), de = num(c.de), indDE = num(c.indDE), ic = num(c.intCov), cr = num(c.curRatio), roe = num(c.roe), opm = num(c.opm);
  if (c.biz === "0") flags.push("You can't explain how the company makes money.");
  if (c.trend === "down") flags.push("Chart is in a downtrend.");
  if (c.profitTrend === "down") flags.push("Earnings momentum is declining.");
  if (beta != null && beta > 1.6) flags.push("Very high beta — large price swings likely.");
  if (de != null && (indDE ? de / indDE > 1.5 : de > 2)) flags.push("High leverage (D/E) versus the norm.");
  if (ic != null && ic < 1.5) flags.push("Weak interest coverage — solvency risk.");
  if (cr != null && cr < 1) flags.push("Current ratio below 1 — liquidity concern.");
  if (roe != null && roe <= 0) flags.push("Negative ROE — eroding shareholder value.");
  if (opm != null && opm <= 0) flags.push("Negative operating margin — unprofitable operations.");
  if (peg != null && peg > 3) flags.push("PEG above 3 — expensive relative to growth.");

  return { total, verdict, vClass, groups, peg, flags };
}

/* returns null, or {qty, avg, invested, current, pnl, pnlPct} for a held position */
function positionPnl(s) {
  const h = state.holdings[s];
  const q = quotes[s];
  if (!h || !q || !h.qty || h.qty <= 0) return null;
  const invested = h.qty * h.avg;
  const current = h.qty * q.price;
  const pnl = current - invested;
  const pnlPct = h.avg > 0 ? ((q.price - h.avg) / h.avg) * 100 : 0;
  return { qty: h.qty, avg: h.avg, invested, current, pnl, pnlPct };
}

/* ---------- simulate tick (random walk) ---------- */
function tick() {
  const drift = () => rand(-0.0018, 0.0018);
  Object.values(quotes).forEach((q) => moveQuote(q, drift()));
  Object.values(indexQuotes).forEach((q) => moveQuote(q, rand(-0.0009, 0.0009)));
  SECTORS.forEach((s) => { sectorQuotes[s].pct = round2(sectorQuotes[s].pct + rand(-0.15, 0.15)); });
}
function moveQuote(q, d) {
  q.price = round2(q.price * (1 + d));
  q.high = Math.max(q.high, q.price);
  q.low = Math.min(q.low, q.price);
  q.history.push(q.price);
  if (q.history.length > 60) q.history.shift();
}

/* ---------- live feed (Shoonya via backend) ---------- */
function applyLiveQuote(sym, q) {
  const isIndex = INDICES.some((i) => i.sym === sym);
  const target = isIndex ? indexQuotes[sym] : quotes[sym];
  if (!target) {
    if (isIndex) indexQuotes[sym] = seedQuote(sym, q.price);
    else quotes[sym] = seedQuote(sym, q.price);
  }
  const dest = isIndex ? indexQuotes[sym] : quotes[sym];
  dest.prevClose = q.prevClose ?? dest.prevClose;
  dest.open = q.open ?? dest.open;
  dest.high = q.high ?? dest.high;
  dest.low = q.low ?? dest.low;
  dest.price = q.price;
  dest.history = q.history?.length ? q.history : dest.history;
  if (!dest.history.includes(q.price)) {
    dest.history.push(q.price);
    if (dest.history.length > 60) dest.history.shift();
  }
}

function setFeedStatus(mode, text) {
  const el = $("feedStatus");
  if (!el) return;
  el.textContent = text;
  el.className = "feed-status " + mode;
}

function istNow() {
  return new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" }));
}

async function refreshServerStatus() {
  try {
    const res = await fetch(`${API_BASE}/api/status`);
    if (!res.ok) return null;
    const data = await res.json();
    serverMode = data.mode || (data.shoonya?.connected ? "live" : "demo");
    updateSetupBanner(data);
    if (data.shoonya?.connected) {
      liveMode = true;
      setFeedStatus("live", "● Shoonya Live");
    } else if (data.credentials) {
      liveMode = false;
      setFeedStatus("sim", "○ Connecting…");
    } else {
      liveMode = false;
      setFeedStatus("sim", "○ Demo mode");
    }
    const syncBtn = $("holdingSync");
    if (syncBtn) syncBtn.hidden = !data.setup?.holdingsAvailable;
    return data;
  } catch {
    serverMode = "demo";
    liveMode = false;
    setFeedStatus("sim", "○ Demo mode");
    updateSetupBanner(null);
    return null;
  }
}

function updateSetupBanner(status) {
  const banner = $("setupBanner");
  const text = $("setupBannerText");
  if (!banner || !text) return;
  if (sessionStorage.getItem("setup-banner-dismissed") === "1") {
    banner.hidden = true;
    return;
  }
  if (!status) {
    banner.hidden = false;
    text.innerHTML =
      "<strong>Offline / demo mode.</strong> Prices are simulated. Run <code>npm start</code> locally for fundamentals; add Shoonya credentials in <code>.env</code> for live NSE data.";
    return;
  }
  if (status.shoonya?.connected) {
    banner.hidden = true;
    return;
  }
  banner.hidden = false;
  if (!status.credentials) {
    text.innerHTML =
      "<strong>Demo mode</strong> — simulated prices and Screener fundamentals work for everyone. For live NSE quotes, copy <code>.env.example</code> → <code>.env</code>, add Shoonya API keys, then run <code>npm run login</code>.";
  } else {
    text.innerHTML =
      "<strong>Shoonya credentials found</strong> but live feed is not connected. Re-run <code>npm run login</code> if your session expired, then restart the server.";
  }
}

async function syncWatchlistToServer() {
  try {
    await fetch(`${API_BASE}/api/watchlist`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ symbols: state.watchlist }),
    });
  } catch { /* server may be offline */ }
}

async function fetchFundamentals(sym) {
  const key = sym.toUpperCase();
  if (fundamentalsCache[key]) return fundamentalsCache[key];
  try {
    const res = await fetch(`${API_BASE}/api/fundamentals/${encodeURIComponent(key)}`);
    if (!res.ok) return null;
    const data = await res.json();
    fundamentalsCache[key] = data;
    FUNDAMENTALS[key] = {
      pe: data.pe, peerPE: data.peerPE, growth: data.growth, pb: data.pb,
      evebitda: data.evebitda, opm: data.opm, indOpm: data.indOpm, roe: data.roe,
      assetTurn: data.assetTurn, indAT: data.indAT, de: data.de, indDE: data.indDE,
      intCov: data.intCov, curRatio: data.curRatio, div: data.div, beta: data.beta,
      profitTrend: data.profitTrend || "flat",
    };
    return data;
  } catch {
    return null;
  }
}

function connectLiveFeed() {
  if (eventSource) eventSource.close();
  eventSource = new EventSource(`${API_BASE}/api/stream`);

  eventSource.addEventListener("status", (e) => {
    const st = JSON.parse(e.data);
    if (st.connected) {
      liveMode = true;
      serverMode = "live";
      setFeedStatus("live", "● Shoonya Live");
      syncWatchlistToServer();
      $("setupBanner").hidden = true;
    } else if (serverMode !== "demo") {
      liveMode = false;
      setFeedStatus("sim", "○ Reconnecting…");
    }
  });

  eventSource.addEventListener("quote", (e) => {
    const { sym, quote } = JSON.parse(e.data);
    applyLiveQuote(sym, quote);
    checkAlerts();
    const isIndex = INDICES.some((i) => i.sym === sym);
    scheduleRender({
      indices: isIndex,
      watchlist: !isIndex && state.watchlist.includes(sym),
      detail: state.selected === sym,
    });
  });

  eventSource.addEventListener("sector", (e) => {
    const { sector, pct } = JSON.parse(e.data);
    if (sectorQuotes[sector]) sectorQuotes[sector].pct = pct;
    scheduleRender({ heatmap: true });
  });

  eventSource.onerror = () => {
    liveMode = false;
    setFeedStatus("sim", "○ Demo mode");
    refreshServerStatus();
  };
}

async function syncHoldingsFromBroker() {
  try {
    const res = await fetch(`${API_BASE}/api/holdings`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Holdings unavailable");
    const rows = data.holdings || [];
    if (!rows.length) {
      toast("No demat holdings returned from Shoonya");
      return;
    }
    let added = 0;
    for (const row of rows) {
      const sym = row.sym?.toUpperCase();
      if (!sym) continue;
      state.holdings[sym] = { qty: row.qty, avg: row.avg };
      if (!state.watchlist.includes(sym)) {
        state.watchlist.push(sym);
        quotes[sym] = seedQuote(sym, row.ltp || SEED_PRICES[sym] || rand(200, 4000));
        added++;
      }
    }
    saveState();
    await syncWatchlistToServer();
    renderWatchlist();
    if (state.selected) renderDetail();
    toast(`Synced ${rows.length} holding(s)${added ? ` · ${added} added to watchlist` : ""}`);
  } catch (err) {
    toast(err.message || "Could not sync holdings — check Shoonya login");
  }
}

/* ---------- rendering ---------- */
const $ = (id) => document.getElementById(id);

function renderIndices() {
  $("indexStrip").innerHTML = INDICES.map((i) => {
    const q = indexQuotes[i.sym];
    const ch = pct(q.price, q.prevClose);
    return `<div class="index-tile">
      <div class="name">${i.sym}</div>
      <div class="val">${fmt(q.price)}</div>
      <div class="meta">
        <span class="chg ${cls(ch)}">${sign(ch)}${ch.toFixed(2)}%</span>
        <span class="hilo">H ${fmt(q.high)} · L ${fmt(q.low)}</span>
      </div>
    </div>`;
  }).join("");
}

function heatColor(p) {
  const clamped = Math.max(-2.5, Math.min(2.5, p));
  const a = (Math.abs(clamped) / 2.5) * 0.45 + 0.08;
  return p >= 0 ? `rgba(46,160,67,${a.toFixed(2)})` : `rgba(248,81,73,${a.toFixed(2)})`;
}
function renderHeatmap() {
  $("heatmap").innerHTML = SECTORS.map((s) => {
    const p = sectorQuotes[s].pct;
    return `<div class="heat-tile" style="background:${heatColor(p)}">
      <div class="sector">${s}</div>
      <div class="pct ${cls(p)}">${sign(p)}${p.toFixed(2)}%</div>
    </div>`;
  }).join("");
}

function renderWatchlist() {
  const body = $("watchBody");
  $("emptyMsg").hidden = state.watchlist.length > 0;
  body.innerHTML = state.watchlist.map((s) => {
    const q = quotes[s];
    const ch = pct(q.price, q.prevClose);
    const hasNote = (state.notes[s] || "").trim().length > 0;
    const needsAssess = !state.conviction[s];
    const active = state.selected === s ? "active" : "";
    const pos = positionPnl(s);
    const pnlCell = pos
      ? `<span class="${cls(pos.pnlPct)}">${sign(pos.pnlPct)}${pos.pnlPct.toFixed(2)}%</span>`
      : `<span class="pnl-muted">—</span>`;
    return `<tr data-sym="${s}" class="${active}" tabindex="0" role="button" aria-label="Select ${s}">
      <td><span class="sym-cell">${needsAssess ? '<span class="mini-badge needs" title="Needs conviction assessment">?</span>' : ""}${hasNote ? '<span class="dot note-dot" title="Has notes"></span>' : ""}${s}</span></td>
      <td class="num">${fmt(q.price)}</td>
      <td class="num ${cls(ch)}">${sign(ch)}${ch.toFixed(2)}%</td>
      <td class="num pnl-cell">${pnlCell}</td>
      <td class="num"><button class="remove-btn" data-remove="${s}" title="Remove ${s}" aria-label="Remove ${s}">×</button></td>
    </tr>`;
  }).join("");
  renderPortfolioSummary();
}

function renderPortfolioSummary() {
  const held = state.watchlist.map(positionPnl).filter(Boolean);
  const box = $("portfolioSummary");
  if (held.length === 0) { box.hidden = true; return; }
  box.hidden = false;
  const invested = held.reduce((a, p) => a + p.invested, 0);
  const current = held.reduce((a, p) => a + p.current, 0);
  const pnl = current - invested;
  const pnlPct = invested > 0 ? (pnl / invested) * 100 : 0;
  $("psInvested").textContent = "₹" + fmt(invested);
  $("psCurrent").textContent = "₹" + fmt(current);
  const el = $("psPnl");
  el.textContent = `${sign(pnl)}₹${fmt(Math.abs(pnl))} (${sign(pnlPct)}${pnlPct.toFixed(2)}%)`;
  el.className = "ps-val " + cls(pnl);
}

function renderSpark(q) {
  const svg = $("spark");
  const h = q.history;
  if (h.length < 2) { svg.innerHTML = ""; return; }
  const min = Math.min(...h), max = Math.max(...h);
  const range = max - min || 1;
  const W = 300, H = 70, pad = 4;
  const step = W / (h.length - 1);
  const pts = h.map((v, i) => [i * step, H - pad - ((v - min) / range) * (H - pad * 2)]);
  const line = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  const area = `${line} L${W},${H} L0,${H} Z`;
  const up = h[h.length - 1] >= h[0];
  const color = up ? "var(--green)" : "var(--red)";
  svg.innerHTML = `<path class="area" d="${area}" fill="${color}"/><path class="line" d="${line}" stroke="${color}"/>`;
}

function renderDetail() {
  const s = state.selected;
  if (!s || !quotes[s]) { $("detailEmpty").hidden = false; $("detailBody").hidden = true; return; }
  $("detailEmpty").hidden = true; $("detailBody").hidden = false;
  const q = quotes[s];
  const ch = pct(q.price, q.prevClose);
  const chAbs = q.price - q.prevClose;
  $("dSymbol").textContent = s;
  $("dPrice").textContent = fmt(q.price);
  const chEl = $("dChange");
  chEl.textContent = `${sign(chAbs)}${fmt(chAbs)} (${sign(ch)}${ch.toFixed(2)}%)`;
  chEl.className = "change " + cls(ch);

  $("dStats").innerHTML = [
    ["Open", fmt(q.open)], ["Prev Close", fmt(q.prevClose)],
    ["Day High", fmt(q.high)], ["Day Low", fmt(q.low)],
  ].map(([l, v]) => `<div class="stat"><div class="label">${l}</div><div class="v">${v}</div></div>`).join("");

  renderSpark(q);
  renderAlertStatus();
  renderHoldings();
  renderConvBadge();
}

function renderConvBadge() {
  const s = state.selected;
  const badge = $("convBadge");
  const c = state.conviction[s];
  if (!c) { badge.className = "conv-badge none"; badge.textContent = "Conviction: not assessed"; return; }
  const r = scoreConviction(c);
  badge.className = "conv-badge " + r.vClass;
  badge.textContent = `Conviction: ${r.total}/100 · ${r.verdict}`;
}

function renderHoldings() {
  const s = state.selected;
  const h = state.holdings[s] || {};
  $("qtyInput").value = h.qty || "";
  $("avgInput").value = h.avg || "";
  const pos = positionPnl(s);
  const el = $("pnlDisplay");
  if (!pos) {
    el.className = "pnl-display empty-pnl";
    el.textContent = "No position. Enter qty & avg cost to track P&L.";
    return;
  }
  el.className = "pnl-display";
  el.innerHTML = `
    <span>Invested <strong>₹${fmt(pos.invested)}</strong></span>
    <span>Value <strong>₹${fmt(pos.current)}</strong></span>
    <span class="pnl-main ${cls(pos.pnl)}">${sign(pos.pnl)}₹${fmt(Math.abs(pos.pnl))} (${sign(pos.pnlPct)}${pos.pnlPct.toFixed(2)}%)</span>`;
}

function renderAlertStatus() {
  const s = state.selected;
  const a = state.alerts[s];
  const input = $("alertInput");
  const status = $("alertStatus");
  if (!a) { input.value = ""; status.textContent = "No alert set."; status.className = "alert-status"; return; }
  input.value = a.price;
  if (a.hit) { status.textContent = `🔔 Triggered at ₹${fmt(a.price)}`; status.className = "alert-status hit"; }
  else { status.textContent = `Armed at ₹${fmt(a.price)}`; status.className = "alert-status armed"; }
}

/* ---------- alerts ---------- */
function checkAlerts() {
  Object.keys(state.alerts).forEach((s) => {
    const a = state.alerts[s];
    const q = quotes[s];
    if (!a || a.hit || !q) return;
    const crossed = a.armedBelow ? q.price >= a.price : q.price <= a.price;
    if (crossed) {
      a.hit = true;
      saveState();
      toast(`🔔 ${s} hit ₹${fmt(a.price)} (LTP ${fmt(q.price)})`);
      if (state.selected === s) renderAlertStatus();
    }
  });
}

/* ---------- actions ---------- */
function selectStock(s) { state.selected = s; saveState(); renderWatchlist(); renderDetail(); $("notesArea").value = state.notes[s] || ""; }

function addStock(raw) {
  const s = raw.trim().toUpperCase();
  if (!s) return;
  if (state.watchlist.includes(s)) { toast(`${s} already in watchlist`); return; }
  state.watchlist.push(s);
  quotes[s] = seedQuote(s, SEED_PRICES[s] || rand(200, 4000));
  saveState();
  syncWatchlistToServer();
  renderWatchlist();
  selectStock(s);
}

function removeStock(s) {
  state.watchlist = state.watchlist.filter((x) => x !== s);
  if (state.selected === s) state.selected = null;
  saveState();
  syncWatchlistToServer();
  renderWatchlist();
  renderDetail();
}

/* ---------- conviction modal ---------- */
function trendFromHistory(s) {
  const h = quotes[s] && quotes[s].history;
  if (!h || h.length < 2) return "side";
  const chg = (h[h.length - 1] - h[0]) / h[0];
  return chg > 0.003 ? "up" : chg < -0.003 ? "down" : "side";
}

/* form field key -> input element id */
const CONV_NUM_FIELDS = {
  pe: "cfPE", peerPE: "cfPeerPE", growth: "cfGrowth", pb: "cfPB", evebitda: "cfEvEbitda",
  opm: "cfOpm", indOpm: "cfIndOpm", roe: "cfRoe", assetTurn: "cfAssetTurn", indAT: "cfIndAT",
  de: "cfDe", indDE: "cfIndDe", intCov: "cfIntCov", curRatio: "cfCurRatio", beta: "cfBeta", div: "cfDiv",
};
const CONV_SEL_FIELDS = { biz: "cfBiz", profitTrend: "cfProfitTrend", trend: "cfTrend" };

function openConvModal() {
  const s = state.selected;
  if (!s) return;
  $("convSym").textContent = s;
  const saved = state.conviction[s];
  const f = FUNDAMENTALS[s] || {};
  const fillForm = () => {
    Object.entries(CONV_NUM_FIELDS).forEach(([key, id]) => {
      $(id).value = saved ? (saved[key] ?? "") : (f[key] ?? "");
    });
    $("cfBiz").value = saved ? saved.biz : "1";
    $("cfProfitTrend").value = saved ? (saved.profitTrend ?? "flat") : (f.profitTrend ?? "flat");
    $("cfTrend").value = saved ? saved.trend : trendFromHistory(s);
    renderConvResult();
    $("convModal").hidden = false;
  };
  fillForm();
  if (!saved && !FUNDAMENTALS[s]) {
    fetchFundamentals(s).then((data) => {
      if (data && state.selected === s) fillForm();
    });
  }
}
function closeConvModal() { $("convModal").hidden = true; }

function readConvForm() {
  const c = {};
  Object.entries(CONV_NUM_FIELDS).forEach(([key, id]) => { c[key] = $(id).value; });
  Object.entries(CONV_SEL_FIELDS).forEach(([key, id]) => { c[key] = $(id).value; });
  return c;
}

function renderConvResult() {
  const r = scoreConviction(readConvForm());
  const groupsHtml = r.groups.map((g) => {
    if (g.score == null) {
      return `<div class="cat na"><div class="cat-head"><span class="cat-title">${g.title}</span><span class="cat-na">no data</span></div></div>`;
    }
    const facts = g.factors.map((f) => `
      <div class="cat-factor">
        <span class="cf-name">${f.name}</span>
        <span class="cf-sc v-${tierClass(f.score)}">${f.score}</span>
      </div>
      <div class="cf-note">${f.note}</div>`).join("");
    return `<div class="cat">
      <div class="cat-head">
        <span class="cat-title">${g.title} <span class="cat-w">· ${Math.round(g.weight * 100)}%</span></span>
        <span class="cat-score v-${tierClass(g.score)}">${g.score}</span>
      </div>
      <div class="cat-bar"><div class="cat-fill v-${tierClass(g.score)}-bg" style="width:${g.score}%"></div></div>
      <div class="cat-factors">${facts}</div>
    </div>`;
  }).join("");
  const flagsHtml = r.flags.length
    ? `<div class="flags"><div class="flags-title">⚠ Red flags</div><ul>${r.flags.map((x) => `<li>${x}</li>`).join("")}</ul></div>`
    : "";
  $("convResult").innerHTML = `
    <div class="gauge-wrap">
      <div class="gauge-score v-${r.vClass}">${r.total}<span style="font-size:18px;color:var(--muted)">/100</span></div>
      <div class="gauge-verdict v-${r.vClass}">${r.verdict}</div>
      <div class="gauge-bar"><div class="gauge-fill v-${r.vClass}-bg" style="width:${r.total}%"></div></div>
    </div>
    <div class="cat-list">${groupsHtml}</div>
    ${flagsHtml}`;
}

function saveConv() {
  const s = state.selected;
  if (!s) return;
  state.conviction[s] = readConvForm();
  saveState();
  renderConvBadge();
  renderWatchlist();
  toast(`Conviction saved for ${s}`);
}

/* ---------- toast ---------- */
let toastTimer;
function toast(msg) {
  const t = $("toast");
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 3500);
}

/* ---------- analyst desk ---------- */
let analystData = null;
let analystSource = "none"; // api | cache | fallback | loading
let analystLoadedAt = null;
let tradingHorizonFilter = "all";
let tradingRiskFilter = "all";
let investingRiskFilter = "all";
let optionsRiskFilter = "all";
let tipsDifficultyFilter = "all";
let currentView = "live"; // live | analyst
let analystPanel = "tips"; // tips | trading | investing | options
let analystLoadPromise = null;

const RISK_RANK = { low: 0, medium: 1, high: 2 };
const DIFF_RANK = { beginner: 0, intermediate: 1, advanced: 2 };

const FALLBACK_ANALYST = {
  asOf: new Date().toISOString().slice(0, 10),
  generatedAt: new Date().toISOString(),
  marketRegime: "Illustrative desk · connect server for latest pack",
  bias: "neutral",
  biasNote:
    "Offline fallback: educational ideas only. Start the server (`npm start`) to load the full analyst pack.",
  disclaimer:
    "Educational market analysis only. Not SEBI-registered advice. Past performance ≠ future results. Consult a registered adviser.",
  tips: [
    {
      id: "fb-tip",
      category: "Process",
      title: "Define invalidation before entry",
      body: "Every trade needs thesis, entry, stop, and time stop. Use conviction scoring on the Live desk before sizing up.",
      tags: ["Process"],
      difficulty: "beginner",
    },
  ],
  trading: [],
  investing: [],
  options: [],
};

function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function riskBadge(risk) {
  const r = risk || "medium";
  return `<span class="badge risk-${escapeHtml(r)}" title="Illustrative risk band">Risk: ${escapeHtml(r)}</span>`;
}

function biasBadge(bias) {
  if (!bias) return "";
  return `<span class="badge bias-${escapeHtml(bias)}">${escapeHtml(bias)}</span>`;
}

function confidenceBadge(row) {
  const risk = row.risk || "medium";
  const horizon = row.horizon || "medium";
  let label = "Illustrative";
  let clsName = "conf-mid";
  if (risk === "low" && (horizon === "long" || horizon === "medium")) {
    label = "Higher process fit";
    clsName = "conf-high";
  } else if (risk === "high" || horizon === "short") {
    label = "Higher uncertainty";
    clsName = "conf-low";
  }
  return `<span class="badge conf-badge ${clsName}" title="Not a probability of profit — process / risk framing only">${escapeHtml(label)}</span>`;
}

function isWatchableSymbol(sym) {
  if (!sym) return false;
  const s = String(sym).toUpperCase();
  return !s.includes(" ") && s !== "NIFTY" && s !== "BANKNIFTY" && s !== "SENSEX";
}

function watchBtn(sym) {
  if (!isWatchableSymbol(sym)) return "";
  const onList = state.watchlist.includes(String(sym).toUpperCase());
  if (onList) {
    return `<span class="chip watch-chip on-list" title="Already on watchlist">On list</span>`;
  }
  return `<button type="button" class="chip watch-chip" data-watch="${escapeHtml(sym)}">+ Watch</button>`;
}

function formatUpdated(iso) {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso).slice(0, 16);
    return d.toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }) + " IST";
  } catch {
    return "—";
  }
}

function setAnalystStatus(msg, kind = "") {
  const el = $("analystStatus");
  if (!el) return;
  el.textContent = msg || "";
  el.className = "analyst-status" + (kind ? " " + kind : "");
}

function sortByRiskThenId(list) {
  return [...(list || [])].sort((a, b) => {
    const ra = RISK_RANK[a.risk] ?? 9;
    const rb = RISK_RANK[b.risk] ?? 9;
    if (ra !== rb) return ra - rb;
    return String(a.id || "").localeCompare(String(b.id || ""));
  });
}

function sortTips(list) {
  return [...(list || [])].sort((a, b) => {
    const da = DIFF_RANK[a.difficulty] ?? 9;
    const db = DIFF_RANK[b.difficulty] ?? 9;
    if (da !== db) return da - db;
    return String(a.title || "").localeCompare(String(b.title || ""));
  });
}

function sortTrading(list) {
  const bias = (analystData || FALLBACK_ANALYST).bias;
  return [...(list || [])].sort((a, b) => {
    const aAlign = a.bias === bias || a.bias === "neutral" ? 0 : 1;
    const bAlign = b.bias === bias || b.bias === "neutral" ? 0 : 1;
    if (aAlign !== bAlign) return aAlign - bAlign;
    const ra = RISK_RANK[a.risk] ?? 9;
    const rb = RISK_RANK[b.risk] ?? 9;
    if (ra !== rb) return ra - rb;
    return String(a.symbol || "").localeCompare(String(b.symbol || ""));
  });
}

function emptyState(title, detail) {
  return `<div class="empty-state" role="status">
    <p class="empty-title">${escapeHtml(title)}</p>
    <p class="empty-detail">${escapeHtml(detail)}</p>
  </div>`;
}

function loadingState(label) {
  return `<div class="empty-state loading-state" role="status" aria-busy="true">
    <div class="skeleton-row"></div>
    <div class="skeleton-row short"></div>
    <p class="empty-detail">${escapeHtml(label)}</p>
  </div>`;
}

function wireTablist(containerSelector, onActivate) {
  const root = document.querySelector(containerSelector);
  if (!root) return;
  root.addEventListener("keydown", (e) => {
    const tabs = [...root.querySelectorAll('[role="tab"]')];
    const i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    let next = -1;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (i + 1) % tabs.length;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tabs.length - 1;
    if (next < 0) return;
    e.preventDefault();
    tabs[next].focus();
    onActivate(tabs[next]);
  });
}

function syncTabAria(selector, activeKey, keyAttr) {
  document.querySelectorAll(selector).forEach((btn) => {
    const on = btn.dataset[keyAttr] === activeKey;
    btn.classList.toggle("active", on);
    btn.setAttribute("aria-selected", on ? "true" : "false");
    btn.tabIndex = on ? 0 : -1;
  });
}

function setView(view) {
  currentView = view;
  const live = $("liveView");
  const analyst = $("analystView");
  if (live) live.hidden = view !== "live";
  if (analyst) analyst.hidden = view !== "analyst";
  syncTabAria(".view-tab", view, "view");
  if (view === "analyst") loadAnalystDesk();
}

function setAnalystPanel(panel) {
  analystPanel = panel;
  syncTabAria(".analyst-subtab", panel, "panel");
  document.querySelectorAll(".analyst-panel").forEach((el) => {
    el.hidden = el.dataset.panel !== panel;
  });
}

function renderTips(tips) {
  const grid = $("tipsGrid");
  if (!grid) return;
  if (analystSource === "loading" && !tips?.length) {
    grid.innerHTML = loadingState("Loading market tips…");
    return;
  }
  const filtered = sortTips(tips).filter((t) => {
    if (tipsDifficultyFilter === "all") return true;
    return (t.difficulty || "") === tipsDifficultyFilter;
  });
  if (!filtered.length) {
    grid.innerHTML = emptyState("No tips for this filter", "Try another difficulty level or refresh the desk.");
    return;
  }
  grid.innerHTML = filtered.map((t) => `
    <article class="tip-card">
      <div class="tip-cat">${escapeHtml(t.category)}</div>
      <h3>${escapeHtml(t.title)}</h3>
      <p>${escapeHtml(t.body)}</p>
      <div class="tip-tags">
        ${(t.tags || []).map((tag) => `<span class="tag-chip">${escapeHtml(tag)}</span>`).join("")}
        <span class="diff-badge">${escapeHtml(t.difficulty || "")}</span>
      </div>
    </article>`).join("");
}

function renderTrading(list) {
  const el = $("tradingList");
  if (!el) return;
  if (analystSource === "loading" && !list?.length) {
    el.innerHTML = loadingState("Loading trading ideas…");
    return;
  }
  const filtered = sortTrading(list).filter((row) => {
    if (tradingHorizonFilter !== "all" && row.horizon !== tradingHorizonFilter) return false;
    if (tradingRiskFilter !== "all" && (row.risk || "medium") !== tradingRiskFilter) return false;
    return true;
  });
  if (!filtered.length) {
    el.innerHTML = emptyState("No trading ideas match", "Widen horizon or risk filters, or refresh the pack.");
    return;
  }
  el.innerHTML = filtered.map((row) => `
    <article class="idea-card">
      <div class="idea-head">
        <span class="idea-sym">${escapeHtml(row.symbol)}</span>
        <span class="idea-action">${escapeHtml(row.action)}</span>
        <div class="idea-badges">
          ${biasBadge(row.bias)}
          ${riskBadge(row.risk)}
          ${confidenceBadge(row)}
          <span class="badge">${escapeHtml(row.horizonLabel || row.horizon)}</span>
          ${watchBtn(row.symbol)}
        </div>
      </div>
      <p class="idea-body">${escapeHtml(row.rationale)}</p>
      <div class="idea-grid">
        <div class="idea-field"><span class="lab">Entry style</span><span class="val">${escapeHtml(row.entry)}</span></div>
        <div class="idea-field"><span class="lab">Invalidation / stop</span><span class="val">${escapeHtml(row.stop)}</span></div>
        <div class="idea-field"><span class="lab">Target style</span><span class="val">${escapeHtml(row.target)}</span></div>
        <div class="idea-field"><span class="lab">Invalidation note</span><span class="val">${escapeHtml(row.invalidation)}</span></div>
      </div>
      ${(row.catalysts || []).length ? `<ul class="idea-list-inline">${row.catalysts.map((c) => `<li>${escapeHtml(c)}</li>`).join("")}</ul>` : ""}
    </article>`).join("");
}

function fundStrip(row) {
  const f = row._fundamentals;
  if (!f) return "";
  const bits = [];
  if (f.name) bits.push(`<span class="fund-name">${escapeHtml(f.name)}</span>`);
  if (f.pe != null) bits.push(`P/E <strong>${escapeHtml(f.pe)}</strong>`);
  if (f.roe != null) bits.push(`ROE <strong>${escapeHtml(f.roe)}%</strong>`);
  if (f.div != null) bits.push(`Div <strong>${escapeHtml(f.div)}%</strong>`);
  if (!bits.length) return "";
  return `<div class="fund-strip" title="Screener snapshot · illustrative, may lag">${bits.join('<span class="fund-sep">·</span>')}</div>`;
}

function renderInvesting(list) {
  const el = $("investingList");
  if (!el) return;
  if (analystSource === "loading" && !list?.length) {
    el.innerHTML = loadingState("Loading investment ideas…");
    return;
  }
  const filtered = sortByRiskThenId(list).filter((row) => {
    if (investingRiskFilter === "all") return true;
    return (row.risk || "medium") === investingRiskFilter;
  });
  if (!filtered.length) {
    el.innerHTML = emptyState("No investment ideas match", "Try another risk filter or refresh.");
    return;
  }
  el.innerHTML = filtered.map((row) => `
    <article class="idea-card">
      <div class="idea-head">
        <span class="idea-sym">${escapeHtml(row.symbol)}</span>
        <span class="idea-action">${escapeHtml(row.stance)}</span>
        <div class="idea-badges">
          ${riskBadge(row.risk)}
          ${confidenceBadge(row)}
          <span class="badge">${escapeHtml(row.horizonLabel || "Long term")}</span>
          ${watchBtn(row.symbol)}
        </div>
      </div>
      <div class="idea-theme">${escapeHtml(row.theme)}</div>
      ${fundStrip(row)}
      <p class="idea-body">${escapeHtml(row.thesis)}</p>
      <div class="idea-grid">
        <div class="idea-field">
          <span class="lab">Fundamentals focus</span>
          <span class="val">${(row.fundamentalsFocus || []).map(escapeHtml).join(" · ")}</span>
        </div>
        <div class="idea-field">
          <span class="lab">Key risks</span>
          <span class="val">${(row.risks || []).map(escapeHtml).join(" · ")}</span>
        </div>
        <div class="idea-field">
          <span class="lab">Allocation note</span>
          <span class="val">${escapeHtml(row.allocationNote)}</span>
        </div>
      </div>
    </article>`).join("");
}

function renderOptions(list) {
  const el = $("optionsList");
  if (!el) return;
  if (analystSource === "loading" && !list?.length) {
    el.innerHTML = loadingState("Loading options ideas…");
    return;
  }
  const filtered = sortByRiskThenId(list).filter((row) => {
    if (optionsRiskFilter === "all") return true;
    return (row.risk || "medium") === optionsRiskFilter;
  });
  if (!filtered.length) {
    el.innerHTML = emptyState("No options ideas match", "Try another risk filter. Options can result in total loss of premium.");
    return;
  }
  el.innerHTML = filtered.map((row) => `
    <article class="idea-card">
      <div class="idea-head">
        <span class="idea-sym">${escapeHtml(row.underlying)}</span>
        <span class="idea-action">${escapeHtml(row.strategy)}</span>
        <div class="idea-badges">
          ${riskBadge(row.risk)}
          ${confidenceBadge(row)}
          <span class="badge">${escapeHtml(row.horizonLabel || row.horizon)}</span>
        </div>
      </div>
      <div class="idea-structure">${escapeHtml(row.structure)}</div>
      <p class="idea-body">${escapeHtml(row.rationale)}</p>
      <div class="idea-grid">
        <div class="idea-field"><span class="lab">IV / regime</span><span class="val">${escapeHtml(row.regime)} — ${escapeHtml(row.ivNote)}</span></div>
        <div class="idea-field"><span class="lab">Max loss (concept)</span><span class="val">${escapeHtml(row.maxLoss)}</span></div>
        <div class="idea-field"><span class="lab">Max gain (concept)</span><span class="val">${escapeHtml(row.maxGain)}</span></div>
        <div class="idea-field"><span class="lab">Management</span><span class="val">${escapeHtml(row.management)}</span></div>
      </div>
    </article>`).join("");
}

function renderAnalystDesk() {
  const data = analystData || FALLBACK_ANALYST;
  const asOf = $("analystAsOf");
  const updated = $("analystUpdated");
  const regime = $("analystRegime");
  const bias = $("analystBias");
  const note = $("analystBiasNote");
  const disc = $("analystDisclaimer");
  const refreshBtn = $("analystRefresh");
  if (asOf) asOf.textContent = data.asOf || "—";
  if (updated) updated.textContent = formatUpdated(data.generatedAt || analystLoadedAt);
  if (regime) regime.textContent = data.marketRegime || "—";
  if (bias) {
    bias.textContent = data.bias || "—";
    bias.className = "bias-pill " + (data.bias || "neutral");
  }
  if (note) note.textContent = data.biasNote || "";
  if (disc) {
    disc.innerHTML = `<strong>Full disclaimer:</strong> ${escapeHtml(data.disclaimer || FALLBACK_ANALYST.disclaimer)}`;
  }
  if (refreshBtn) refreshBtn.disabled = analystSource === "loading";
  renderTips(data.tips);
  renderTrading(data.trading);
  renderInvesting(data.investing);
  renderOptions(data.options);
}

function readAnalystCache() {
  try {
    const raw = sessionStorage.getItem(ANALYST_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.data || !parsed.savedAt) return null;
    if (Date.now() - parsed.savedAt > ANALYST_CACHE_TTL_MS) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeAnalystCache(data) {
  try {
    sessionStorage.setItem(ANALYST_CACHE_KEY, JSON.stringify({ savedAt: Date.now(), data }));
  } catch { /* quota */ }
}

async function enrichInvestingFundamentals(data) {
  const rows = (data?.investing || []).filter((r) => isWatchableSymbol(r.symbol));
  await Promise.all(rows.map(async (row) => {
    try {
      const f = await fetchFundamentals(row.symbol);
      if (!f) return;
      row._fundamentals = {
        name: f.name || null,
        pe: f.pe ?? null,
        roe: f.roe ?? null,
        div: f.div ?? null,
      };
    } catch { /* ignore */ }
  }));
}

async function loadAnalystDesk({ force = false } = {}) {
  if (analystLoadPromise && !force) return analystLoadPromise;
  if (analystData && !force && analystSource === "api") {
    renderAnalystDesk();
    return analystData;
  }

  if (!force) {
    const cached = readAnalystCache();
    if (cached?.data) {
      analystData = cached.data;
      analystSource = "cache";
      analystLoadedAt = new Date(cached.savedAt).toISOString();
      setAnalystStatus("Showing cached desk · refresh for latest", "cached");
      renderAnalystDesk();
      enrichInvestingFundamentals(analystData).then(() => {
        if (currentView === "analyst") renderInvesting(analystData.investing);
      });
    } else {
      analystSource = "loading";
      setAnalystStatus("Loading analyst pack…", "loading");
      renderAnalystDesk();
    }
  } else {
    analystSource = "loading";
    setAnalystStatus("Refreshing…", "loading");
    if ($("analystRefresh")) $("analystRefresh").disabled = true;
  }

  analystLoadPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE}/api/analyst`, { cache: force ? "no-store" : "default" });
      if (!res.ok) throw new Error("analyst api unavailable");
      const data = await res.json();
      analystData = data;
      analystSource = "api";
      analystLoadedAt = data.generatedAt || new Date().toISOString();
      writeAnalystCache(data);
      setAnalystStatus("Live pack from server · illustrative only", "ok");
      renderAnalystDesk();
      await enrichInvestingFundamentals(analystData);
      renderInvesting(analystData.investing);
      return data;
    } catch {
      if (!analystData) {
        analystData = FALLBACK_ANALYST;
        analystSource = "fallback";
        analystLoadedAt = FALLBACK_ANALYST.generatedAt;
        setAnalystStatus("Offline fallback · start npm start for full pack", "err");
      } else {
        analystSource = analystSource === "api" ? "api" : "cache";
        setAnalystStatus("Refresh failed · showing last known pack", "err");
      }
      renderAnalystDesk();
      return analystData;
    } finally {
      analystLoadPromise = null;
      if ($("analystRefresh")) $("analystRefresh").disabled = false;
    }
  })();

  return analystLoadPromise;
}

function activateChipGroup(container, attr, value) {
  if (!container) return;
  container.querySelectorAll(`[${attr}]`).forEach((c) => {
    c.classList.toggle("active", c.getAttribute(attr) === value);
  });
}

function wireAnalystUi() {
  document.querySelectorAll(".view-tab").forEach((btn) => {
    btn.addEventListener("click", () => setView(btn.dataset.view));
  });
  wireTablist(".view-nav", (tab) => setView(tab.dataset.view));

  document.querySelectorAll(".analyst-subtab").forEach((btn) => {
    btn.addEventListener("click", () => setAnalystPanel(btn.dataset.panel));
  });
  wireTablist(".analyst-subnav", (tab) => setAnalystPanel(tab.dataset.panel));

  const tipsFilters = $("tipsFilters");
  if (tipsFilters) {
    tipsFilters.addEventListener("click", (e) => {
      const chip = e.target.closest("[data-tip-filter]");
      if (!chip) return;
      tipsDifficultyFilter = chip.dataset.tipFilter;
      activateChipGroup(tipsFilters, "data-tip-filter", tipsDifficultyFilter);
      renderTips(analystData?.tips || FALLBACK_ANALYST.tips);
    });
  }

  const filters = $("tradingFilters");
  if (filters) {
    filters.addEventListener("click", (e) => {
      const horizon = e.target.closest("[data-filter]");
      const risk = e.target.closest("[data-risk-filter]");
      if (horizon) {
        tradingHorizonFilter = horizon.dataset.filter;
        activateChipGroup(filters, "data-filter", tradingHorizonFilter);
      }
      if (risk) {
        tradingRiskFilter = risk.dataset.riskFilter;
        activateChipGroup(filters, "data-risk-filter", tradingRiskFilter);
      }
      if (horizon || risk) renderTrading(analystData?.trading || FALLBACK_ANALYST.trading);
    });
  }

  const invFilters = $("investingFilters");
  if (invFilters) {
    invFilters.addEventListener("click", (e) => {
      const chip = e.target.closest("[data-risk-filter]");
      if (!chip) return;
      investingRiskFilter = chip.dataset.riskFilter;
      activateChipGroup(invFilters, "data-risk-filter", investingRiskFilter);
      renderInvesting(analystData?.investing || FALLBACK_ANALYST.investing);
    });
  }

  const optFilters = $("optionsFilters");
  if (optFilters) {
    optFilters.addEventListener("click", (e) => {
      const chip = e.target.closest("[data-risk-filter]");
      if (!chip) return;
      optionsRiskFilter = chip.dataset.riskFilter;
      activateChipGroup(optFilters, "data-risk-filter", optionsRiskFilter);
      renderOptions(analystData?.options || FALLBACK_ANALYST.options);
    });
  }

  const refreshBtn = $("analystRefresh");
  if (refreshBtn) {
    refreshBtn.addEventListener("click", () => loadAnalystDesk({ force: true }));
  }

  const analystView = $("analystView");
  if (analystView) {
    analystView.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-watch]");
      if (!btn) return;
      const sym = btn.dataset.watch;
      addStock(sym);
      setView("live");
      toast(`${sym} added — open Conviction Check on Live desk`);
    });
  }
}

function fillSymbolSuggestions() {
  const list = $("symbolSuggestions");
  if (!list) return;
  const names = Object.keys(SEED_PRICES).sort();
  list.innerHTML = names.map((s) => `<option value="${s}"></option>`).join("");
}

/* ---------- clock / market status ---------- */
function updateClock() {
  const now = istNow();
  $("clock").textContent =
    now.toLocaleTimeString("en-IN", { hour12: false, timeZone: "Asia/Kolkata" }) + " IST";
  const day = now.getDay();
  const mins = now.getHours() * 60 + now.getMinutes();
  const open = day >= 1 && day <= 5 && mins >= 555 && mins <= 930;
  const el = $("marketStatus");
  el.textContent = open ? "● Market Open" : "● Market Closed";
  el.className = "market-status " + (open ? "open" : "closed");
}

/* ---------- wire up ---------- */
$("addForm").addEventListener("submit", (e) => { e.preventDefault(); addStock($("symbolInput").value); $("symbolInput").value = ""; });

$("watchBody").addEventListener("click", (e) => {
  const rm = e.target.closest("[data-remove]");
  if (rm) { e.stopPropagation(); removeStock(rm.dataset.remove); return; }
  const tr = e.target.closest("tr[data-sym]");
  if (tr) selectStock(tr.dataset.sym);
});

$("watchBody").addEventListener("keydown", (e) => {
  if (e.key !== "Enter" && e.key !== " ") return;
  const tr = e.target.closest("tr[data-sym]");
  if (!tr || e.target.closest("[data-remove]")) return;
  e.preventDefault();
  selectStock(tr.dataset.sym);
});

let addDebounce;
$("symbolInput").addEventListener("input", () => {
  clearTimeout(addDebounce);
  addDebounce = setTimeout(() => {
    const v = $("symbolInput").value.trim().toUpperCase();
    if (v.length >= 2 && SEED_PRICES[v]) {
      /* datalist already suggests; no-op beyond normalize */
    }
  }, 200);
});

$("alertSave").addEventListener("click", () => {
  const s = state.selected;
  if (!s) return;
  const price = parseFloat($("alertInput").value);
  if (isNaN(price)) { toast("Enter a valid price"); return; }
  // arm direction based on current price
  state.alerts[s] = { price: round2(price), hit: false, armedBelow: price > quotes[s].price };
  saveState();
  renderAlertStatus();
  toast(`Alert set for ${s} at ₹${fmt(price)}`);
});

$("holdingSync").addEventListener("click", syncHoldingsFromBroker);

$("holdingSave").addEventListener("click", () => {
  const s = state.selected;
  if (!s) return;
  const qty = parseFloat($("qtyInput").value);
  const avg = parseFloat($("avgInput").value);
  if (!qty || qty <= 0) { delete state.holdings[s]; saveState(); renderHoldings(); renderWatchlist(); toast(`Cleared position for ${s}`); return; }
  if (isNaN(avg) || avg <= 0) { toast("Enter a valid avg cost"); return; }
  state.holdings[s] = { qty: round2(qty), avg: round2(avg) };
  saveState();
  renderHoldings();
  renderWatchlist();
  toast(`Position saved: ${qty} ${s} @ ₹${fmt(avg)}`);
});

let saveDebounce;
$("notesArea").addEventListener("input", (e) => {
  const s = state.selected;
  if (!s) return;
  state.notes[s] = e.target.value;
  clearTimeout(saveDebounce);
  saveDebounce = setTimeout(() => {
    saveState();
    renderWatchlist(); // refresh note dot
    const flag = $("notesSaved");
    flag.classList.add("show");
    setTimeout(() => flag.classList.remove("show"), 1200);
  }, 400);
});

$("convOpen").addEventListener("click", openConvModal);
$("convClose").addEventListener("click", closeConvModal);
$("convSave").addEventListener("click", saveConv);
$("convModal").addEventListener("click", (e) => { if (e.target.id === "convModal") closeConvModal(); });
[...Object.values(CONV_NUM_FIELDS), ...Object.values(CONV_SEL_FIELDS)].forEach((id) => {
  $(id).addEventListener("input", renderConvResult);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeConvModal();
});

$("setupBannerDismiss").addEventListener("click", () => {
  sessionStorage.setItem("setup-banner-dismissed", "1");
  $("setupBanner").hidden = true;
});

$("resetBtn").addEventListener("click", () => {
  if (confirm("Clear watchlist, notes, and alerts?")) {
    localStorage.removeItem(LS_KEY);
    sessionStorage.removeItem(ANALYST_CACHE_KEY);
    location.reload();
  }
});

wireAnalystUi();
fillSymbolSuggestions();

/* ---------- boot ---------- */
function boot() {
  initQuotes();
  renderIndices();
  renderHeatmap();
  renderWatchlist();
  if (state.selected && quotes[state.selected]) { renderDetail(); $("notesArea").value = state.notes[state.selected] || ""; }
  else renderDetail();
  updateClock();
  connectLiveFeed();
  refreshServerStatus();
  setView("live");
  setAnalystPanel("tips");
  /* Prefetch analyst in background so desk opens instantly */
  loadAnalystDesk();

  setInterval(() => {
    if (!liveMode) {
      tick();
      checkAlerts();
      scheduleRender({ indices: true, heatmap: true, watchlist: true, detail: true });
    } else {
      checkAlerts();
    }
  }, 1500);

  setInterval(updateClock, 1000);
}
boot();
