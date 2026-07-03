import { createHash } from "crypto";
import { generateSync } from "otplib";

const API_BASE = "https://api.shoonya.com";

export function generateChecksum(clientId, secret, code) {
  return createHash("sha256").update(`${clientId}${secret}${code}`).digest("hex");
}

export function generateTotp(secret) {
  return generateSync({ secret: secret.replace(/\s/g, "") });
}

async function postJData(path, payload) {
  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `jData=${JSON.stringify(payload)}`,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json.emsg || `HTTP ${res.status}`);
  }
  if (json.stat === "Not_Ok") {
    throw new Error(json.emsg || "Shoonya API error");
  }
  return json;
}

/**
 * Exchange OAuth code for access token.
 * Includes `uid` — required by Shoonya (avoids INVALID_VERIFIER).
 */
export async function exchangeAccessToken({ clientId, secret, userId, code }) {
  const checksum = generateChecksum(clientId, secret, code);
  const data = await postJData("/NorenWClientAPI/GenAcsTok", {
    code,
    checksum,
    uid: userId,
  });

  if (!data.access_token) {
    throw new Error(data.emsg || "No access_token in response");
  }

  return {
    accessToken: data.access_token,
    uid: data.USERID || data.uid || userId,
    actid: data.actid || data.USERID || userId,
    refreshToken: data.refresh_token,
    raw: data,
  };
}
