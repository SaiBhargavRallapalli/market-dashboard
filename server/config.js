import dotenv from "dotenv";
import { readFileSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

dotenv.config();

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const SESSION_PATH = join(ROOT, "data", "shoonya-session.json");

function loadSession() {
  if (!existsSync(SESSION_PATH)) return null;
  try {
    return JSON.parse(readFileSync(SESSION_PATH, "utf8"));
  } catch {
    return null;
  }
}

const session = loadSession();

export const config = {
  root: ROOT,
  host: process.env.HOST || "0.0.0.0",
  port: Number(process.env.PORT) || 3000,
  shoonya: {
    clientId: process.env.SHOONYA_CLIENT_ID || "",
    secret: process.env.SHOONYA_SECRET || "",
    userId: process.env.SHOONYA_USER_ID || session?.uid || "",
    accessToken: process.env.SHOONYA_ACCESS_TOKEN || session?.accessToken || "",
    actid: session?.actid || process.env.SHOONYA_USER_ID || "",
    sessionPath: SESSION_PATH,
  },
  screener: {
    cookies: process.env.SCREENER_COOKIES || "",
  },
};

export function hasShoonyaCredentials() {
  const { clientId, secret, accessToken, userId } = config.shoonya;
  return Boolean(accessToken && userId) || Boolean(clientId && secret);
}
