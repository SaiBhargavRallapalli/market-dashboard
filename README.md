# Market Dashboard

Daily NSE review dashboard with **live prices from Shoonya** and **fundamentals from Screener.in**.

## Quick start

### 1. Install

```bash
npm install
```

### 2. Configure credentials

```bash
cp .env.example .env
```

Edit `.env` with your Shoonya API credentials from [PRISM](https://prism.shoonya.com/):

| Variable | Where to get it |
|----------|-----------------|
| `SHOONYA_CLIENT_ID` | PRISM → API Key (e.g. `FA12345_U`) |
| `SHOONYA_SECRET` | trade.shoonya.com → Profile → API section |
| `SHOONYA_USER_ID` | Your trading user id (usually `FA12345`) |

**Important:** Whitelist your machine's public IP in PRISM before logging in.

### 3. Log in to Shoonya (one-time, re-run when token expires)

**Option A — Browser (simplest)**  
You enter 2FA/TOTP on Shoonya's website; no TOTP secret needed in `.env`.

```bash
npm run login
```

Open the URL → log in with password + authenticator app → copy the `code` from the redirect URL → paste in terminal.  
Session is saved to `data/shoonya-session.json` (gitignored).

**Option B — Fully automated (TOTP in `.env`)**  
Add to `.env` (do **not** paste these in chat):

```env
SHOONYA_PASSWORD=your_trading_password
SHOONYA_TOTP_SECRET=your_base32_totp_secret
```

TOTP secret: trade.shoonya.com → Profile → Security → TOTP (the setup key, not a one-time code).

One-time browser setup (headless Chromium for auto-login):

```bash
npm run setup:browser
```

Then either:

```bash
npm run login:auto
```

Or just `npm start` — the server will auto-login if no session file exists yet.

### 4. Start the dashboard

```bash
npm start
```

Open **http://localhost:3000**

- **● Shoonya Live** (green) = real market data
- **○ Demo mode** (amber) = simulated prices — works without any API keys

### Demo mode (no broker account)

You can use the full dashboard immediately: watchlist, notes, alerts, conviction scoring, and Screener fundamentals. Prices use a realistic random walk until Shoonya is configured.

## Deployment

See **[DEPLOYMENT.md](./DEPLOYMENT.md)** for platform options.

| Platform | Verdict |
|----------|---------|
| Local / Docker / VPS | ✅ Recommended |
| Railway / Render / Fly.io | ✅ Works with persistent disk |
| Vercel | ❌ Not suitable (no long-lived WebSocket/SSE) |

## What works

| Feature | Source |
|---------|--------|
| NIFTY / SENSEX / BANK NIFTY | Shoonya WebSocket |
| Watchlist LTP & % change | Shoonya WebSocket |
| Sector heatmap | Nifty sector indices via Shoonya |
| Price alerts | Live LTP |
| Conviction form pre-fill | Screener.in (cached 24h) |
| Industry P/E, OPM benchmarks | Screener industries + peer medians |
| Holdings sync | UI button + `GET /api/holdings` (Shoonya demat) |
| Analyst desk (tips / trading / investing / options) | Illustrative pack via `GET /api/analyst` |

## API endpoints

| Endpoint | Description |
|----------|-------------|
| `GET /api/health` | Liveness probe |
| `GET /api/status` | Connection status + demo/live mode |
| `GET /api/stream` | SSE live quote stream |
| `POST /api/watchlist` | `{ "symbols": ["RELIANCE","TCS"] }` |
| `GET /api/fundamentals/:symbol` | Screener fundamentals |
| `GET /api/holdings` | Demat holdings from Shoonya |
| `GET /api/analyst` | Illustrative tips, trading, investing & options ideas |

## Optional: Screener rate limits

If fundamentals fail or are slow, add your Screener session cookie to `.env`:

```
SCREENER_COOKIES=sessionid=YOUR_VALUE
```

Get it from browser DevTools → Application → Cookies → screener.in.

## Security

- Never commit `.env` or `data/shoonya-session.json`
- Do not paste API secrets in chat or into `app.js`
- Credentials stay on the Node server only; the browser never sees them

## Troubleshooting

| Issue | Fix |
|-------|-----|
| Login fails with invalid input | IP not whitelisted in PRISM |
| Live feed shows Simulated | Run `npm run login`, then `npm start` |
| Symbol not found | Use NSE symbol (e.g. `RELIANCE`, not `RELIANCE.NS`) |
| Fundamentals empty | Check network; add `SCREENER_COOKIES` if rate-limited |
