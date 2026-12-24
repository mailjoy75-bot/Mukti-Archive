import test from "node:test";
import assert from "node:assert/strict";

globalThis.btoa = value => Buffer.from(value, "binary").toString("base64");
globalThis.atob = value => Buffer.from(value, "base64").toString("binary");

const { handleRequest } = await import("../worker/src/index.js");

test("health endpoint is public", async () => {
  const response = await handleRequest(new Request("https://worker.example/api/health"), {});
  assert.equal(response.status, 200);
  assert.equal((await response.json()).service, "mukti-archive");
});

test("cross-origin mutations are rejected", async () => {
  const env = { PUBLIC_SITE_ORIGIN: "https://site.example" };
  const response = await handleRequest(new Request("https://worker.example/api/unlock", {
    method: "POST",
    headers: { origin: "https://evil.example", "content-type": "application/json" },
    body: "{}",
  }), env);
  assert.equal(response.status, 403);
});

test("admin endpoint rejects missing authorization", async () => {
  const env = { PUBLIC_SITE_ORIGIN: "https://site.example", ADMIN_TOKEN: "test-admin-token" };
  const response = await handleRequest(new Request("https://worker.example/api/admin/codes", {
    method: "POST",
    headers: { origin: "https://site.example", "content-type": "application/json" },
    body: JSON.stringify({ art: 1, code: "ABCDEFGHIJK1" }),
  }), env);
  assert.equal(response.status, 401);
});

test("unlock rejects JSON null without throwing", async () => {
  const db = {
    prepare: () => ({ bind: () => ({ first: async () => ({ count: 1 }) }) }),
  };
  const env = { PUBLIC_SITE_ORIGIN: "https://site.example", DB: db };
  const response = await handleRequest(new Request("https://worker.example/api/unlock", {
    method: "POST",
    headers: { origin: "https://site.example", "content-type": "application/json" },
    body: "null",
  }), env);
  assert.equal(response.status, 400);
});

test("preflight is restricted to the configured origin", async () => {
  const env = { PUBLIC_SITE_ORIGIN: "https://site.example" };
  const allowed = await handleRequest(new Request("https://worker.example/api/unlock", {
    method: "OPTIONS",
    headers: { origin: "https://site.example" },
  }), env);
  assert.equal(allowed.status, 204);
  const denied = await handleRequest(new Request("https://worker.example/api/unlock", {
    method: "OPTIONS",
    headers: { origin: "https://evil.example" },
  }), env);
  assert.equal(denied.status, 403);
});

test("payment routes fail closed without payment configuration", async () => {
  const env = { PUBLIC_SITE_ORIGIN: "https://site.example" };
  const checkout = await handleRequest(new Request("https://worker.example/api/checkout", {
    method: "POST",
    headers: { origin: "https://site.example", "content-type": "application/json" },
    body: "{}",
  }), env);
  assert.equal(checkout.status, 503);
  assert.equal((await checkout.json()).error, "payment_not_configured");
});

test("static gallery stays on the local download path when API_BASE is unset", async () => {
  const fs = await import("node:fs");
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /<meta name="mukti-api-base" content="">/);
  assert.match(html, /if\(API_BASE&&\(k==="svg"\|\|k==="png"\)\)/);
  assert.match(html, /toast\("bad"\);return/);
  assert.match(html, /else if\(raw\.length===12&&hex===H\[curN-1\]\)/);
});

test("private R2 download requires entitlement and capability", async () => {
  const worker = await import("../worker/src/index.js");
  const env = {
    PUBLIC_SITE_ORIGIN: "https://site.example",
    CAPABILITY_SECRET: "test-capability-secret",
    DB: {
      prepare: () => ({ bind: () => ({ first: async () => null }) }),
    },
    MEDIA: { get: async () => ({ body: "private-art" }) },
  };
  const denied = await handleRequest(new Request("https://worker.example/api/download?art=42&kind=png"), env);
  assert.equal(denied.status, 403);

  env.DB.prepare = () => ({ bind: () => ({ first: async () => ({ subject: "test" }) }) });
  const token = await worker.makeCapability(env, 42);
  const allowed = await handleRequest(new Request("https://worker.example/api/download?art=42&kind=png", {
    headers: { cookie: `mukti_cap=${encodeURIComponent(token)}` },
  }), env);
  assert.equal(allowed.status, 200);
  assert.equal(allowed.headers.get("cache-control"), "private, no-store");
});

test("unlock rate limit rejects after the configured window limit", async () => {
  const db = {
    prepare: () => ({ bind: () => ({ first: async () => ({ count: 31 }) }) }),
  };
  const env = {
    PUBLIC_SITE_ORIGIN: "https://site.example",
    DB: db,
  };
  const response = await handleRequest(new Request("https://worker.example/api/unlock", {
    method: "POST",
    headers: { origin: "https://site.example", "content-type": "application/json" },
    body: JSON.stringify({ art: 1, code: "ABCDEFGHIJK1" }),
  }), env);
  assert.equal(response.status, 429);
});
