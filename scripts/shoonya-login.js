#!/usr/bin/env node
/**
 * Shoonya OAuth login — saves session to data/shoonya-session.json
 *
 * Mode A (manual): npm run login
 *   → open OAuth URL in browser, enter password + 2FA there, paste ?code=...
 *
 * Mode B (auto): SHOONYA_PASSWORD + SHOONYA_TOTP_SECRET in .env, then:
 *   npm run login:auto
 */
import { createInterface } from "readline";
import { writeFileSync, mkdirSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import { exchangeAccessToken } from "../server/shoonya-auth.js";
import { fetchAuthCodeViaBrowser } from "../server/shoonya-login.js";

dotenv.config();

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");

const clientId = process.env.SHOONYA_CLIENT_ID;
const secret = process.env.SHOONYA_SECRET;
const userId = process.env.SHOONYA_USER_ID;
const password = process.env.SHOONYA_PASSWORD;
const totpSecret = process.env.SHOONYA_TOTP_SECRET;

const autoMode = process.argv.includes("--auto");

function saveSession(session) {
  const payload = {
    accessToken: session.accessToken,
    uid: session.uid,
    actid: session.actid,
    savedAt: new Date().toISOString(),
  };
  const out = join(ROOT, "data", "shoonya-session.json");
  mkdirSync(join(ROOT, "data"), { recursive: true });
  writeFileSync(out, JSON.stringify(payload, null, 2));
  console.log("\n✓ Session saved to data/shoonya-session.json");
  console.log("  Start the dashboard: npm start\n");
}

async function loginWithCode(code) {
  const session = await exchangeAccessToken({
    clientId,
    secret,
    userId,
    code: code.trim(),
  });
  saveSession(session);
}

async function autoLogin() {
  if (!userId || !password || !totpSecret) {
    console.error("Auto login needs in .env:");
    console.error("  SHOONYA_USER_ID, SHOONYA_PASSWORD, SHOONYA_TOTP_SECRET");
    console.error("\nGet TOTP secret: trade.shoonya.com → Profile → Security → TOTP");
    process.exit(1);
  }

  console.log("\n=== Shoonya Auto Login (TOTP + browser) ===\n");
  console.log("Opening headless browser on trade.shoonya.com…");

  const code = await fetchAuthCodeViaBrowser({
    clientId,
    userId,
    password,
    totpSecret,
  });
  console.log("Auth code received, exchanging for access token…");
  await loginWithCode(code);
}

async function manualLogin() {
  const redirectUri = process.env.SHOONYA_REDIRECT_URL || "";
  const params = new URLSearchParams({ client_id: clientId });
  if (redirectUri) params.set("redirect_uri", redirectUri);
  const authUrl =
    `https://api.shoonya.com/OAuthlogin/authorize/oauth?${params.toString()}`;

  console.log("\n=== Shoonya Login (browser) ===\n");
  console.log("Before starting: keep `npm start` and localtunnel running.\n");
  if (redirectUri) {
    console.log(`Callback URL (PRISM): ${redirectUri}\n`);
  }
  console.log("1. Open this URL (from your whitelisted IP):\n");
  console.log(`   ${authUrl}\n`);
  console.log("2. Log in with password + 2FA (TOTP) in the browser.\n");
  console.log("3. After redirect, copy the `code` from the callback page or URL.\n");

  const rl = createInterface({ input: process.stdin, output: process.stdout });
  rl.question("Authorization code: ", async (code) => {
    rl.close();
    if (!code.trim()) {
      console.error("No code provided.");
      process.exit(1);
    }
    try {
      await loginWithCode(code);
    } catch (err) {
      console.error("\nLogin failed:", err.message);
      process.exit(1);
    }
  });
}

if (!clientId || !secret) {
  console.error("Set SHOONYA_CLIENT_ID and SHOONYA_SECRET in .env first.");
  process.exit(1);
}

if (!userId) {
  console.error("Set SHOONYA_USER_ID in .env (your trading user id).");
  process.exit(1);
}

if (autoMode) {
  autoLogin().catch((err) => {
    console.error("\nAuto login failed:", err.message);
    console.error("Try: npx playwright install chromium");
    console.error("Ensure IP is whitelisted in PRISM and system clock is synced.");
    process.exit(1);
  });
} else {
  manualLogin().catch((err) => {
    console.error("\nLogin failed:", err.message);
    process.exit(1);
  });
}
