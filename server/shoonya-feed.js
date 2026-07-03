import { createRequire } from "module";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "fs";
import { join } from "path";
import { EventEmitter } from "events";
import { config } from "./config.js";
import { INDICES, SECTOR_INDICES, instrumentKey } from "./instruments.js";

const require = createRequire(import.meta.url);
const { ShoonyaClient, ShoonyaWebSocket } = require("shoonya-api-js");

const MAP_PATH = join(config.root, "data", "symbol-map.json");

function loadSymbolMap() {
  if (!existsSync(MAP_PATH)) return {};
  try {
    return JSON.parse(readFileSync(MAP_PATH, "utf8"));
  } catch {
    return {};
  }
}

function saveSymbolMap(map) {
  mkdirSync(join(config.root, "data"), { recursive: true });
  writeFileSync(MAP_PATH, JSON.stringify(map, null, 2));
}

function num(v) {
  const n = parseFloat(String(v ?? "").replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

class ShoonyaFeed extends EventEmitter {
  constructor() {
    super();
    this.client = new ShoonyaClient();
    this.ws = null;
    this.connected = false;
    this.lastError = null;
    this._starting = false;
    this.symbolMap = loadSymbolMap(); // sym -> { exch, token, tsym }
    this.keyToSym = new Map(); // NSE|2885 -> RELIANCE
    this.quotes = new Map(); // sym -> quote object
    this.sectorQuotes = new Map(); // sector label -> { pct }
    this.watchlist = new Set();
    this._bootstrapped = false;
  }

  async start() {
    if (this._starting) return this.connected;
    const { accessToken, userId, actid } = config.shoonya;
    if (!accessToken || !userId) {
      this.emit("status", { connected: false, reason: "missing_credentials" });
      return false;
    }

    this._starting = true;
    this.client.setSession({
      accessToken,
      uid: userId,
      actid: actid || userId,
    });

    if (this.ws) {
      this.ws.disconnect();
      this.ws = null;
    }

    this.ws = new ShoonyaWebSocket(this.client);
    this.ws.on("connected", () => {
      this.connected = true;
      this.lastError = null;
      this.emit("status", { connected: true });
      this._subscribeAll();
      this._bootstrapQuotes().catch(() => {});
    });
    this.ws.on("touchline", (msg) => this._onTouchline(msg));
    this.ws.on("error", (err) => {
      this.connected = false;
      this.lastError = err.message;
      this.emit("status", { connected: false, reason: err.message });
    });
    this.ws.on("close", () => {
      this.connected = false;
      this.emit("status", { connected: false, reason: "disconnected" });
    });
    this.ws.connect();
    this._starting = false;
    return true;
  }

  stop() {
    this.ws?.disconnect();
    this.connected = false;
  }

  getStatus() {
    return {
      connected: this.connected,
      symbols: this.watchlist.size,
      reason: this.connected ? null : this.lastError,
    };
  }

  getQuote(sym) {
    return this.quotes.get(sym.toUpperCase()) || null;
  }

  getAllQuotes() {
    return Object.fromEntries(this.quotes);
  }

  getSectorQuotes() {
    return Object.fromEntries(this.sectorQuotes);
  }

  async setWatchlist(symbols) {
    const next = new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean));
    this.watchlist = next;
    for (const sym of next) {
      await this.resolveSymbol(sym);
    }
    if (this.connected) this._subscribeAll();
    await this._bootstrapQuotes();
    return { ok: true, symbols: [...next] };
  }

  async resolveSymbol(sym) {
    const upper = sym.toUpperCase();
    if (this.symbolMap[upper]) return this.symbolMap[upper];

    const results = await this.client.searchScrip({ stext: upper, exch: "NSE" });
    const list = Array.isArray(results) ? results : results?.values || [];
    const eq = list.find(
      (r) =>
        (r.tsym === `${upper}-EQ` || r.tsym?.startsWith(`${upper}-`)) &&
        r.exch === "NSE"
    ) || list.find((r) => r.exch === "NSE");

    if (!eq?.token) throw new Error(`Symbol not found on NSE: ${upper}`);

    const entry = { exch: eq.exch, token: String(eq.token), tsym: eq.tsym };
    this.symbolMap[upper] = entry;
    saveSymbolMap(this.symbolMap);
    return entry;
  }

  async _bootstrapQuotes() {
    if (this._bootstrapped) return;
    this._bootstrapped = true;

    const tasks = [];

    for (const idx of INDICES) {
      tasks.push(this._fetchInitial(idx.sym, idx.exch, idx.token, "index"));
    }
    for (const [label, sec] of Object.entries(SECTOR_INDICES)) {
      tasks.push(this._fetchInitial(label, sec.exch, sec.token, "sector", label));
    }
    for (const sym of this.watchlist) {
      const inst = this.symbolMap[sym];
      if (inst) tasks.push(this._fetchInitial(sym, inst.exch, inst.token, "stock"));
    }

    await Promise.allSettled(tasks);
  }

  async _fetchInitial(sym, exch, token, kind, sectorLabel) {
    try {
      const q = await this.client.getQuotes({ exch, token });
      if (q?.stat === "Not_Ok") return;
      this._applyQuote(sym, exch, token, q, kind, sectorLabel);
    } catch {
      /* ignore bootstrap failures */
    }
  }

  _subscribeAll() {
    const subs = new Set();

    for (const idx of INDICES) {
      subs.add(instrumentKey(idx.exch, idx.token));
      this.keyToSym.set(instrumentKey(idx.exch, idx.token), idx.sym);
    }
    for (const [label, sec] of Object.entries(SECTOR_INDICES)) {
      const key = instrumentKey(sec.exch, sec.token);
      subs.add(key);
      this.keyToSym.set(key, `__sector__${label}`);
    }
    for (const sym of this.watchlist) {
      const inst = this.symbolMap[sym];
      if (!inst) continue;
      const key = instrumentKey(inst.exch, inst.token);
      subs.add(key);
      this.keyToSym.set(key, sym);
    }

    if (subs.size) this.ws.subscribeTouchline([...subs]);
  }

  _onTouchline(msg) {
    if (!msg?.e || !msg?.tk) return;
    const key = instrumentKey(msg.e, String(msg.tk));
    const mapped = this.keyToSym.get(key);
    if (!mapped) return;

    if (mapped.startsWith("__sector__")) {
      const label = mapped.replace("__sector__", "");
      const pct = num(msg.pc);
      if (pct != null) {
        this.sectorQuotes.set(label, { pct });
        this.emit("sector", { sector: label, pct });
      }
      return;
    }

    const kind = INDICES.some((i) => i.sym === mapped) ? "index" : "stock";
    this._applyQuote(mapped, msg.e, String(msg.tk), msg, kind);
  }

  _applyQuote(sym, exch, token, raw, kind, sectorLabel) {
    const lp = num(raw.lp);
    if (lp == null) return;

    const prevClose = num(raw.c) ?? lp;
    const open = num(raw.o) ?? lp;
    const high = num(raw.h) ?? lp;
    const low = num(raw.l) ?? lp;
    const pct = num(raw.pc) ?? (prevClose ? ((lp - prevClose) / prevClose) * 100 : 0);

    if (kind === "sector" && sectorLabel) {
      this.sectorQuotes.set(sectorLabel, { pct: pct ?? 0 });
      this.emit("sector", { sector: sectorLabel, pct: pct ?? 0 });
      return;
    }

    const existing = this.quotes.get(sym) || {
      sym,
      exch,
      token,
      kind,
      prevClose,
      open,
      high,
      low,
      price: lp,
      history: [lp],
    };

    existing.price = lp;
    existing.prevClose = prevClose;
    existing.open = open;
    existing.high = Math.max(existing.high ?? lp, high);
    existing.low = Math.min(existing.low ?? lp, low);
    existing.history = [...(existing.history || []), lp].slice(-60);

    this.quotes.set(sym, existing);
    this.emit("quote", { sym, kind, quote: existing });
  }

  async getHoldings() {
    try {
      const rows = await this.client.getHoldings();
      const list = Array.isArray(rows) ? rows : rows?.values || [];
      return list
        .filter((h) => num(h.holdqty) > 0)
        .map((h) => ({
          sym: (h.tsym || "").replace(/-EQ$/, ""),
          qty: num(h.holdqty),
          avg: num(h.upldprc) || num(h.avgprc),
          ltp: num(h.lp),
        }));
    } catch {
      return [];
    }
  }
}

export const shoonyaFeed = new ShoonyaFeed();
