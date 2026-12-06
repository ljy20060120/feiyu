import { createHmac, timingSafeEqual } from "node:crypto";

export function requestHasValidToken(req, expectedToken, {
  alternativeHeaders = []
} = {}) {
  const expected = String(expectedToken || "");
  if (!expected) return false;
  const candidates = [
    extractBearerToken(req?.headers?.authorization),
    ...alternativeHeaders.map((name) => req?.headers?.[String(name).toLowerCase()])
  ];
  return candidates.some((candidate) => safeTokenEqual(candidate, expected));
}

export function extractBearerToken(value) {
  const match = String(value || "").match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : "";
}

export function safeTokenEqual(value, expected) {
  const left = Buffer.from(String(value || ""));
  const right = Buffer.from(String(expected || ""));
  return left.length === right.length && left.length > 0 && timingSafeEqual(left, right);
}

export function requestHasValidOneBotSignature(req, expectedToken, rawBody) {
  const expected = String(expectedToken || "");
  const header = String(req?.headers?.["x-signature"] || "").trim();
  const match = header.match(/^sha1=([a-f0-9]{40})$/iu);
  if (!expected || !match) return false;
  const signature = createHmac("sha1", expected)
    .update(Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody || "")))
    .digest("hex");
  return safeTokenEqual(match[1].toLowerCase(), signature);
}
