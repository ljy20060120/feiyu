import assert from "node:assert/strict";
import test from "node:test";
import { createHmac } from "node:crypto";
import {
  extractBearerToken,
  requestHasValidOneBotSignature,
  requestHasValidToken,
  safeTokenEqual
} from "../src/request-auth.js";

test("accepts exact bearer and explicitly allowed alternative token headers", () => {
  assert.equal(requestHasValidToken({ headers: { authorization: "Bearer secret-value" } }, "secret-value"), true);
  assert.equal(requestHasValidToken({ headers: { "x-onebot-access-token": "secret-value" } }, "secret-value", {
    alternativeHeaders: ["x-onebot-access-token"]
  }), true);
  assert.equal(requestHasValidToken({ headers: { authorization: "Bearer wrong" } }, "secret-value"), false);
});

test("does not treat empty or malformed credentials as valid", () => {
  assert.equal(extractBearerToken("Basic abc"), "");
  assert.equal(safeTokenEqual("", ""), false);
  assert.equal(requestHasValidToken({ headers: {} }, ""), false);
});

test("accepts NapCat HTTP client HMAC-SHA1 signatures over the exact body", () => {
  const token = "test-onebot-token";
  const rawBody = Buffer.from(JSON.stringify({ post_type: "message", message_id: 1 }));
  const signature = createHmac("sha1", token).update(rawBody).digest("hex");
  assert.equal(requestHasValidOneBotSignature({
    headers: { "x-signature": `sha1=${signature}` }
  }, token, rawBody), true);
  assert.equal(requestHasValidOneBotSignature({
    headers: { "x-signature": `sha1=${signature}` }
  }, token, Buffer.from("{}")), false);
  assert.equal(requestHasValidOneBotSignature({ headers: {} }, token, rawBody), false);
});
