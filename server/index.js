import express from "express";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { config, hasShoonyaCredentials } from "./config.js";
import { shoonyaFeed } from "./shoonya-feed.js";
import { getFundamentals } from "./fundamentals.js";
import { INDICES } from "./instruments.js";
import { ensureShoonyaSession } from "./shoonya-login.js";
import { getAnalystDesk } from "./analyst.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = join(__dirname, "..", "public");
const isVercel = Boolean(process.env.VERCEL);

const app = express();
app.use(express.json());

const sseClients = new Set();

function broadcast(event, data) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of sseClients) {
    res.write(payload);
  }
}

shoonyaFeed.on("quote", (msg) => broadcast("quote", msg));
shoonyaFeed.on("sector", (msg) => broadcast("sector", msg));
shoonyaFeed.on("status", (msg) => broadcast("status", msg));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, uptime: process.uptime() });
});

app.get("/api/status", (_req, res) => {
  const hasCreds = hasShoonyaCredentials();
  const shoonyaStatus = shoonyaFeed.getStatus();
  res.json({
    shoonya: shoonyaStatus,
    credentials: hasCreds,
    mode: shoonyaStatus.connected ? "live" : hasCreds ? "connecting" : "demo",
    indices: INDICES.map((i) => i.sym),
    setup: {
      shoonyaConfigured: hasCreds,
      liveConnected: shoonyaStatus.connected,
      fundamentalsAvailable: true,
      holdingsAvailable: hasCreds && Boolean(config.shoonya.accessToken),
      platform: isVercel ? "vercel" : "node",
      liveFeedSupported: !isVercel,
    },
  });
});

app.get("/api/stream", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  sseClients.add(res);

  res.write(`event: status\ndata: ${JSON.stringify(shoonyaFeed.getStatus())}\n\n`);

  const quotes = shoonyaFeed.getAllQuotes();
  for (const [sym, quote] of Object.entries(quotes)) {
    res.write(`event: quote\ndata: ${JSON.stringify({ sym, quote })}\n\n`);
  }
  const sectors = shoonyaFeed.getSectorQuotes();
  for (const [sector, data] of Object.entries(sectors)) {
    res.write(`event: sector\ndata: ${JSON.stringify({ sector, pct: data.pct })}\n\n`);
  }

  req.on("close", () => sseClients.delete(res));
});

app.post("/api/watchlist", async (req, res) => {
  try {
    const symbols = req.body?.symbols || [];
    const result = await shoonyaFeed.setWatchlist(symbols);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get("/api/fundamentals/:symbol", async (req, res) => {
  try {
    const data = await getFundamentals(req.params.symbol);
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/holdings", async (_req, res) => {
  try {
    const holdings = await shoonyaFeed.getHoldings();
    res.json({ holdings });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/** Illustrative tips / trading / investing / options desk (educational, not live signals). */
app.get("/api/analyst", (_req, res) => {
  res.setHeader("Cache-Control", "public, max-age=60");
  res.json(getAnalystDesk());
});

/** Shoonya OAuth redirect — register this full URL in PRISM (must be https://) */
app.get("/shoonya/callback", (req, res) => {
  const code = req.query.code;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  if (!code) {
    res.status(400).send(`<!DOCTYPE html><html><body style="font-family:system-ui;padding:2rem">
      <h2>Shoonya callback</h2><p>No <code>code</code> in URL. Complete login from the OAuth page.</p></body></html>`);
    return;
  }
  res.send(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Shoonya login</title></head>
<body style="font-family:system-ui;max-width:640px;margin:2rem auto;padding:0 1rem">
  <h2>Login successful</h2>
  <p>Copy this code into your terminal (<code>npm run login</code>):</p>
  <textarea readonly style="width:100%;height:80px;font-size:14px;padding:8px">${String(code)}</textarea>
  <p style="color:#666;font-size:14px">You can close this tab after pasting the code.</p>
</body></html>`);
});

// Serve the SPA from public/. On Vercel, express.static is ignored by the platform,
// so we also register explicit handlers (files included via vercel.json includeFiles).
app.use(express.static(PUBLIC_DIR));
app.get(["/", "/index.html"], (_req, res) => {
  res.sendFile(join(PUBLIC_DIR, "index.html"));
});
app.get("/app.js", (_req, res) => {
  res.type("application/javascript").sendFile(join(PUBLIC_DIR, "app.js"));
});
app.get("/styles.css", (_req, res) => {
  res.type("text/css").sendFile(join(PUBLIC_DIR, "styles.css"));
});

async function bootLocal() {
  if (hasShoonyaCredentials()) {
    try {
      await ensureShoonyaSession();
    } catch (err) {
      console.warn("Shoonya auto-login failed:", err.message);
      console.warn("Run `npm run login:auto` or `npm run login` manually.");
    }
    const ok = await shoonyaFeed.start();
    if (!ok) {
      console.warn("Shoonya: missing access token — run `npm run login:auto` after filling .env");
    }
  } else {
    console.warn("Shoonya credentials not configured — live feed disabled (simulation mode in UI)");
  }

  app.listen(config.port, config.host, () => {
    console.log(`Market Dashboard → http://localhost:${config.port}`);
    console.log(`API status     → http://localhost:${config.port}/api/status`);
    if (!hasShoonyaCredentials()) {
      console.warn("No Shoonya credentials — running in demo mode (simulated prices).");
      console.warn("Copy .env.example → .env and run `npm run login` for live NSE data.");
    }
  });
}

export default app;

// Vercel imports this module as a serverless function — do not listen() or open broker websockets.
if (!isVercel) {
  bootLocal();
}
