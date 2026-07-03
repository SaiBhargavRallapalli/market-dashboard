import { readFileSync, writeFileSync, existsSync, mkdirSync } from "fs";
import { join } from "path";
import * as cheerio from "cheerio";
import { ScreenerClient } from "screener-india";
import { config } from "./config.js";

const CACHE_DIR = join(config.root, "data", "fundamentals-cache");
const INDUSTRIES_CACHE = join(config.root, "data", "industries-cache.json");
const INDUSTRIES_SCHEMA = 2;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

const screener = new ScreenerClient({
  minIntervalMs: 350,
  cacheTtlMs: 5 * 60 * 1000,
  cookies: config.screener.cookies || undefined,
});

function num(v) {
  if (v == null || v === "" || v === "—" || v === "-") return null;
  const s = String(v).replace(/[₹,%\s]/g, "").replace(/,/g, "").trim();
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

function ratioValue(topRatios, ...names) {
  for (const name of names) {
    const hit = topRatios.find((r) =>
      r.name.replace(/\s+/g, " ").trim().toLowerCase().includes(name.toLowerCase())
    );
    if (hit) return num(hit.value);
  }
  return null;
}

function rowLabel(row) {
  return String(Object.values(row)[0] || "").toLowerCase();
}

function findRow(table, labelPart, { exact = false } = {}) {
  if (!table?.rows?.length) return null;
  const needle = labelPart.toLowerCase();
  return table.rows.find((r) => {
    const label = rowLabel(r);
    if (exact) return label === needle || label === `${needle} %`;
    return label.includes(needle);
  });
}

function latestFromRow(row) {
  if (!row) return null;
  const vals = Object.entries(row)
    .filter(([k]) => k && k !== "")
    .map(([, v]) => num(v))
    .filter((n) => n != null);
  return vals.length ? vals[vals.length - 1] : null;
}

function profitTrendFromQuarters(quarters) {
  const profitRow = findRow(quarters, "net profit") || findRow(quarters, "pat");
  if (!profitRow) return "flat";
  const vals = Object.entries(profitRow)
    .filter(([k]) => k && k !== "")
    .map(([, v]) => num(v))
    .filter((n) => n != null)
    .slice(-4);
  if (vals.length < 2) return "flat";
  const chg = (vals[vals.length - 1] - vals[0]) / Math.abs(vals[0] || 1);
  if (chg > 0.05) return "up";
  if (chg < -0.05) return "down";
  return "flat";
}

function epsGrowth(pl) {
  const epsRow = findRow(pl, "eps");
  if (!epsRow) return null;
  const vals = Object.entries(epsRow)
    .filter(([k]) => k && k !== "")
    .map(([, v]) => num(v))
    .filter((n) => n != null);
  if (vals.length < 2) return null;
  const prev = vals[vals.length - 2];
  const last = vals[vals.length - 1];
  if (!prev) return null;
  return round1(((last - prev) / Math.abs(prev)) * 100);
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

async function loadIndustries() {
  if (existsSync(INDUSTRIES_CACHE)) {
    try {
      const cached = JSON.parse(readFileSync(INDUSTRIES_CACHE, "utf8"));
      if (Date.now() - cached.fetchedAt < CACHE_TTL_MS && cached.schemaVersion === INDUSTRIES_SCHEMA) {
        return cached.byName;
      }
    } catch {
      /* refresh */
    }
  }

  const res = await fetch("https://www.screener.in/market/", {
    headers: { "User-Agent": "market-dashboard/1.0" },
  });
  const $ = cheerio.load(await res.text());
  const byName = {};

  $("table tbody tr").each((_, tr) => {
    const cells = $(tr)
      .find("td")
      .map((__, td) => $(td).text().trim())
      .get();
    // Screener /market/ columns: rank, industry, cos, mcap, sales, median P/E,
    // median OPM %, OPM change %, median ROCE %, ROCE change %
    if (cells.length < 9) return;
    const industry = cells[1];
    byName[industry.toLowerCase()] = {
      industry,
      medianPe: num(cells[5]),
      wtdAvgOpm: num(cells[6]),
      wtdAvgRoce: num(cells[8]),
    };
  });

  mkdirSync(join(config.root, "data"), { recursive: true });
  writeFileSync(
    INDUSTRIES_CACHE,
    JSON.stringify({ fetchedAt: Date.now(), schemaVersion: INDUSTRIES_SCHEMA, byName }, null, 2)
  );
  return byName;
}

function extractIndustry(html) {
  const $ = cheerio.load(html);
  const links = [];
  $('a[href^="/market/"]').each((_, el) => {
    const text = $(el).text().trim();
    const href = $(el).attr("href") || "";
    if (text) links.push({ text, depth: href.split("/").filter(Boolean).length });
  });
  if (!links.length) return null;
  links.sort((a, b) => b.depth - a.depth);
  return links[0].text;
}

function matchIndustry(industries, industryName) {
  if (!industryName) return null;
  const key = industryName.toLowerCase();
  if (industries[key]) return industries[key];
  const partial = Object.entries(industries).find(
    ([k]) => k.includes(key) || key.includes(k)
  );
  return partial ? partial[1] : null;
}

function cachePath(symbol) {
  return join(CACHE_DIR, `${symbol.toUpperCase()}.json`);
}

export async function getFundamentals(symbol) {
  const sym = symbol.toUpperCase();
  const path = cachePath(sym);

  if (existsSync(path)) {
    try {
      const cached = JSON.parse(readFileSync(path, "utf8"));
      if (Date.now() - cached.fetchedAt < CACHE_TTL_MS) return cached.data;
    } catch {
      /* refetch */
    }
  }

  const [{ data: company }, { data: raw }] = await Promise.all([
    screener.getCompany(sym),
    screener.getCompanyRaw(sym),
  ]);

  const industries = await loadIndustries();
  const industryName = extractIndustry(raw.html);
  const industry = matchIndustry(industries, industryName);

  const price = ratioValue(company.topRatios, "Current Price");
  const book = ratioValue(company.topRatios, "Book Value");
  const pe = ratioValue(company.topRatios, "Stock P/E", "P/E");
  const pb = price && book ? round1(price / book) : null;
  const roe = ratioValue(company.topRatios, "ROE");
  const div = ratioValue(company.topRatios, "Dividend Yield");

  const opm = latestFromRow(findRow(company.profitLoss, "opm %", { exact: true }));
  const sales = latestFromRow(findRow(company.profitLoss, "sales"));
  const opProfit = latestFromRow(findRow(company.profitLoss, "operating profit"));
  const depreciation = latestFromRow(findRow(company.profitLoss, "depreciation"));
  const interest = latestFromRow(findRow(company.profitLoss, "interest"));
  const totalAssets = latestFromRow(findRow(company.balanceSheet, "total assets"));
  const borrowings = latestFromRow(findRow(company.balanceSheet, "borrowings"));
  const reserves = latestFromRow(findRow(company.balanceSheet, "reserves"));
  const currentLiab = latestFromRow(findRow(company.balanceSheet, "other liabilities"));
  const currentAssets = latestFromRow(findRow(company.balanceSheet, "other assets"));
  const cash = latestFromRow(findRow(company.balanceSheet, "cash"));

  const de = borrowings != null && reserves ? round1(borrowings / reserves) : null;
  const assetTurn = sales && totalAssets ? round1(sales / totalAssets) : null;
  const intCov =
    opProfit != null && interest && interest > 0
      ? round1(opProfit / interest)
      : null;
  const curRatio =
    currentAssets != null && currentLiab
      ? round1(currentAssets / currentLiab)
      : null;

  const growth = epsGrowth(company.profitLoss);

  const marketCapCr = ratioValue(company.topRatios, "Market Cap");
  const ebitda =
    opProfit != null && depreciation != null ? opProfit + depreciation : null;
  const evCr =
    marketCapCr != null
      ? marketCapCr + (borrowings || 0) - (cash || 0)
      : null;
  const evebitda =
    evCr != null && ebitda != null && ebitda > 0 ? round1(evCr / ebitda) : null;

  const cleanName = (company.name || sym)
    .replace(/\s*share price\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();

  const payload = {
    symbol: sym,
    name: cleanName,
    industry: industryName,
    pe,
    peerPE: industry?.medianPe ?? null,
    growth,
    pb,
    evebitda,
    opm,
    indOpm: industry?.wtdAvgOpm ?? null,
    roe,
    assetTurn,
    indAT: null,
    de,
    indDE: null,
    intCov,
    curRatio,
    div,
    beta: null,
    profitTrend: profitTrendFromQuarters(company.quarters),
    source: "screener.in",
    fetchedAt: new Date().toISOString(),
  };

  mkdirSync(CACHE_DIR, { recursive: true });
  writeFileSync(path, JSON.stringify({ fetchedAt: Date.now(), data: payload }, null, 2));

  return payload;
}
