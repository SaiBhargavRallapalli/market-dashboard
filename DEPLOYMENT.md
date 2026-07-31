# Deployment Guide

This app is a **long-running Node.js server** with WebSocket (Shoonya) and Server-Sent Events (SSE) streams. Choose a platform that supports persistent processes—not serverless functions with short timeouts.

## Quick comparison

| Platform | Feasible? | Live Shoonya feed | Fundamentals | Notes |
|----------|-----------|-------------------|--------------|-------|
| **Local (`npm start`)** | ✅ Best | ✅ | ✅ | Recommended for Shoonya (IP whitelist) |
| **VPS / Docker** (Hetzner, DO, EC2) | ✅ Best for cloud | ✅ | ✅ | Static IP for PRISM whitelist |
| **Railway** | ✅ Good | ✅ | ✅ | Persistent service + volume for `data/` |
| **Render** | ✅ Good | ✅ | ✅ | Use `render.yaml` (Docker web service) |
| **Fly.io** | ✅ Good | ✅ | ✅ | Allocate static egress IP for Shoonya |
| **Vercel** | ✅ Demo + APIs | ❌ | ✅ | Use `server.js` + `public/`; no long-lived WS/SSE |

---

## Option 1: Vercel — demo / API hosting

**Verdict: good for the public demo + REST APIs; not for always-on Shoonya live quotes.**

Deploy with Vercel CLI (`vercel --prod`) or Git integration. Config in-repo:

- `server.js` — Express entry for Vercel zero-config detection
- `public/` — static UI (`index.html`, `app.js`, `styles.css`) served by the CDN
- `vercel.json` — skip Playwright browser download; function duration / data includes

| Feature on Vercel | Works? |
|-------------------|--------|
| Demo UI + simulated prices | ✅ |
| `/api/health`, `/api/status`, `/api/analyst` | ✅ |
| Screener fundamentals (`/api/fundamentals`) | ✅ (rate limits possible) |
| Shoonya live WebSocket + long-lived SSE | ❌ Use local/Docker/Railway |
| Playwright auto-login | ❌ Run `npm run login` locally |

Optional env vars in the Vercel dashboard (live brokerage still needs a persistent host):

- `SHOONYA_CLIENT_ID`, `SHOONYA_SECRET`, `SHOONYA_USER_ID`, `SHOONYA_ACCESS_TOKEN`
- `SCREENER_COOKIES` (if Screener rate-limits you)

---

## Option 2: Local (recommended for traders)

```bash
npm install
cp .env.example .env
# Edit .env with Shoonya credentials
npm run login          # one-time OAuth
npm start
```

Open http://localhost:3000

**Demo mode (no Shoonya):** Works out of the box with simulated prices and Screener fundamentals—no API keys required.

---

## Option 3: Docker (VPS, Railway, Render, Fly.io)

### Build & run

```bash
docker compose up -d --build
```

The app listens on `0.0.0.0:3000`. Mount `data/` (via compose volume) so Shoonya sessions and fundamentals cache survive restarts.

### Environment variables

Copy from `.env.example`. Minimum for live data:

- `SHOONYA_CLIENT_ID`
- `SHOONYA_SECRET`
- `SHOONYA_USER_ID`
- `SHOONYA_ACCESS_TOKEN` (or run login locally and copy `data/shoonya-session.json` into the volume)

Optional: `SCREENER_COOKIES`, `PORT`, `HOST`

### Shoonya IP whitelist

PRISM requires whitelisting your server's **public egress IP**.

1. Deploy the container
2. Note the outbound IP (`curl ifconfig.me` from the container/host)
3. Add it in [PRISM](https://prism.shoonya.com/)
4. Run OAuth login (`npm run login`) from a machine that can complete the flow, then copy the session file to the server volume

For **Fly.io**, attach a static egress IP. For **VPS**, the instance IP is usually stable.

---

## Option 4: Railway

1. Push repo to GitHub
2. New Project → Deploy from repo
3. Set start command: `node server/index.js`
4. Add env vars from `.env.example`
5. Attach a **volume** mounted at `/app/data`
6. Health check: `/api/health`

---

## Option 5: Render

This repo includes `render.yaml` for a Docker web service.

1. Connect GitHub repo in Render
2. Apply Blueprint (`render.yaml`)
3. Set secret env vars in the dashboard
4. Use a persistent disk for `/app/data` if available on your plan

---

## User modes (works for everyone)

| User | What they get |
|------|----------------|
| **No Shoonya account** | Demo mode: simulated prices, watchlist, notes, alerts, conviction scoring, Screener fundamentals |
| **Shoonya user (local)** | Live NIFTY/Sensex, sector heatmap, watchlist LTP, holdings sync |
| **Shoonya user (cloud)** | Same as local after IP whitelist + session setup |

---

## Health & monitoring

- `GET /api/health` — uptime probe for load balancers
- `GET /api/status` — Shoonya connection, demo vs live mode, feature flags

---

## Security checklist

- Never commit `.env` or `data/shoonya-session.json`
- Use HTTPS in production (reverse proxy: Caddy, nginx, or platform TLS)
- This is a **single-user** tool—do not expose publicly without authentication if it holds your broker session
- Restrict inbound access (VPN, IP allowlist, or basic auth at the proxy) for cloud deployments
