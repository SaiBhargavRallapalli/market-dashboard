import { createHash } from "crypto";
import { writeFileSync, mkdirSync, existsSync, readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { generateSync } from "otplib";
import { config } from "./config.js";
import { exchangeAccessToken } from "./shoonya-auth.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const SESSION_PATH = join(config.root, "data", "shoonya-session.json");

function extractCodeFromUrl(url) {
  const normalized = url.replace("#/", "?").replace("#?", "?");
  try {
    const parsed = new URL(normalized);
    const code = parsed.searchParams.get("code");
    if (code) return decodeURIComponent(code);
  } catch {
    /* fall through */
  }
  const match = url.match(/[?&#]code=([^&]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

export async function fetchAuthCodeViaBrowser({ clientId, userId, password, totpSecret }) {
  // Lazy-load Playwright so serverless / Vercel bundles stay lean (login is local-only).
  const { chromium } = await import("playwright");
  const totp = generateSync({ secret: totpSecret.replace(/\s/g, "") });
  const loginUrl =
    `https://trade.shoonya.com/OAuthlogin/investor-entry-level/login` +
    `?api_key=${encodeURIComponent(clientId)}&route_to=${encodeURIComponent(userId)}`;

  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  try {
    await page.goto(loginUrl, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForTimeout(2000);

    const inputs = page.locator("input:visible");
    const count = await inputs.count();
    if (count < 3) {
      throw new Error(`Expected login form fields, found ${count} inputs`);
    }

    await inputs.nth(0).fill(userId);
    await inputs.nth(1).fill(password);
    await inputs.nth(2).fill(totp);

    const loginBtn = page.locator("button").filter({ hasText: /login/i }).first();
    if (await loginBtn.count()) {
      await loginBtn.click();
    } else {
      await page.keyboard.press("Enter");
    }

    await page.waitForFunction(
      () => window.location.href.includes("code="),
      { timeout: 90000 }
    );

    const code = extractCodeFromUrl(page.url());
    if (!code) throw new Error("Login succeeded but no code in redirect URL");
    return code;
  } finally {
    await browser.close();
  }
}

function saveSession(session) {
  mkdirSync(join(config.root, "data"), { recursive: true });
  writeFileSync(
    SESSION_PATH,
    JSON.stringify(
      {
        accessToken: session.accessToken,
        uid: session.uid,
        actid: session.actid,
        savedAt: new Date().toISOString(),
      },
      null,
      2
    )
  );
  config.shoonya.accessToken = session.accessToken;
  config.shoonya.userId = session.uid;
  config.shoonya.actid = session.actid;
}

export function loadShoonyaSession() {
  if (!existsSync(SESSION_PATH)) return null;
  try {
    return JSON.parse(readFileSync(SESSION_PATH, "utf8"));
  } catch {
    return null;
  }
}

/** Auto-login with TOTP via headless browser, save session file. */
export async function ensureShoonyaSession() {
  const existing = loadShoonyaSession();
  if (existing?.accessToken) {
    config.shoonya.accessToken = existing.accessToken;
    config.shoonya.userId = existing.uid || config.shoonya.userId;
    config.shoonya.actid = existing.actid || config.shoonya.actid;
    return existing;
  }

  const { clientId, secret, userId } = config.shoonya;
  const password = process.env.SHOONYA_PASSWORD;
  const totpSecret = process.env.SHOONYA_TOTP_SECRET;

  if (!clientId || !secret || !userId || !password || !totpSecret) {
    return null;
  }

  console.log("Shoonya: no session — auto-login with TOTP (headless browser)…");
  const code = await fetchAuthCodeViaBrowser({
    clientId,
    userId,
    password,
    totpSecret,
  });
  const session = await exchangeAccessToken({ clientId, secret, userId, code });
  saveSession(session);
  console.log("Shoonya: session saved to data/shoonya-session.json");
  return session;
}
