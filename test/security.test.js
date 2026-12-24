import test from "node:test";
import assert from "node:assert/strict";

globalThis.btoa = value => Buffer.from(value, "binary").toString("base64");
globalThis.atob = value => Buffer.from(value, "base64").toString("binary");

const worker = await import("../worker/src/index.js");

test("validArt accepts only the 1020 artwork numbers", () => {
  assert.equal(worker.validArt(1), true);
  assert.equal(worker.validArt(1020), true);
  assert.equal(worker.validArt(0), false);
  assert.equal(worker.validArt(1021), false);
  assert.equal(worker.validArt(10.5), false);
});

test("constantEqual rejects mismatched authorization values", () => {
  assert.equal(worker.constantEqual("secret", "secret"), true);
  assert.equal(worker.constantEqual("secret", "secreT"), false);
  assert.equal(worker.constantEqual("short", "longer"), false);
});

test("codeHash is deterministic and art-specific", async () => {
  const a = await worker.codeHash("pepper", 42, "ABCDEFGHIJK1");
  const b = await worker.codeHash("pepper", 42, "ABCDEFGHIJK1");
  const c = await worker.codeHash("pepper", 43, "ABCDEFGHIJK1");
  assert.equal(a, b);
  assert.notEqual(a, c);
});

test("capability rejects a different artwork", async () => {
  const env = { CAPABILITY_SECRET: "test-capability-secret" };
  const token = await worker.makeCapability(env, 42);
  assert.equal(await worker.verifyCapability(env, token, 42), true);
  assert.equal(await worker.verifyCapability(env, token, 43), false);
});

test("expired capability is rejected", async () => {
  const env = { CAPABILITY_SECRET: "test-capability-secret" };
  const payload = globalThis.btoa(JSON.stringify({ sub: "art:42", exp: Math.floor(Date.now() / 1000) - 1 })).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const exp = JSON.parse(Buffer.from(payload.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString()).exp;
  const sigBytes = await worker.hmac(env.CAPABILITY_SECRET, `${payload}.${exp}`);
  const sig = Buffer.from(sigBytes).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  assert.equal(await worker.verifyCapability(env, `${payload}.${sig}`, 42), false);
});
