const ART_MIN = 1;
const ART_MAX = 1020;
const encoder = new TextEncoder();

function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });
}

function safeOrigin(request, env) {
  const origin = request.headers.get("Origin");
  if (!origin) return true;
  return origin === env.PUBLIC_SITE_ORIGIN;
}

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin");
  if (!origin || origin !== env.PUBLIC_SITE_ORIGIN) return {};
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "GET,POST,OPTIONS",
    "access-control-allow-headers": "content-type,authorization",
    "access-control-allow-credentials": "true",
    "vary": "Origin",
  };
}

function validArt(value) {
  return Number.isInteger(value) && value >= ART_MIN && value <= ART_MAX;
}

function b64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlDecode(value) {
  value = value.replace(/-/g, "+").replace(/_/g, "/");
  const pad = value.length % 4 ? "=".repeat(4 - (value.length % 4)) : "";
  const binary = atob(value + pad);
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

async function hmac(secret, value) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(value)));
}

async function codeHash(secret, art, code) {
  return b64url(await hmac(secret, `mukti-v2|${art}|${code}`));
}

function constantEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}

function randomSubject() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return b64url(bytes);
}

async function rateLimit(env, request) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const key = await codeHash("mukti-rate-salt", 0, ip);
  const now = Math.floor(Date.now() / 60_000);
  const row = await env.DB.prepare(
    "INSERT INTO rate_limits(key, window_start, count) VALUES(?,?,1) ON CONFLICT(key) DO UPDATE SET window_start=excluded.window_start,count=CASE WHEN window_start<>excluded.window_start THEN 1 ELSE count+1 END RETURNING count"
  ).bind(key, now).first();
  return !!row && row.count <= 30;
}

function getCookie(request, name) {
  const cookies = request.headers.get("Cookie") || "";
  for (const item of cookies.split(";")) {
    const [key, ...rest] = item.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return null;
}

async function makeCapability(env, art) {
  const sub = `art:${art}`;
  const exp = Math.floor(Date.now() / 1000) + 900;
  const payload = b64url(encoder.encode(JSON.stringify({ sub, exp })));
  const sig = b64url(await hmac(env.CAPABILITY_SECRET, `${payload}.${exp}`));
  return `${payload}.${sig}`;
}

async function verifyCapability(env, token, art) {
  if (!token || !env.CAPABILITY_SECRET) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  let payload;
  try {
    payload = JSON.parse(new TextDecoder().decode(b64urlDecode(parts[0])));
  } catch {
    return false;
  }
  const sig = b64url(await hmac(env.CAPABILITY_SECRET, `${parts[0]}.${payload.exp}`));
  if (!constantEqual(sig, parts[1])) return false;
  return payload.sub === `art:${art}` && payload.exp > Math.floor(Date.now() / 1000);
}

async function authenticateAdmin(request, env) {
  const token = request.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  return !!token && !!env.ADMIN_TOKEN && constantEqual(token, env.ADMIN_TOKEN);
}

async function handleUnlock(request, env) {
  if (!(await rateLimit(env, request))) return json({ ok: false, error: "rate_limited" }, 429);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: "invalid_request" }, 400); }
  if (!body || typeof body !== "object" || Array.isArray(body) || !validArt(body.art) || typeof body.code !== "string" || !/^[A-Z0-9]{12}$/.test(body.code.toUpperCase())) {
    return json({ ok: false, error: "invalid_request" }, 400);
  }
  if (!env.UNLOCK_PEPPER || !env.CAPABILITY_SECRET) return json({ ok: false, error: "not_configured" }, 503);
  const art = body.art;
  const code = body.code.toUpperCase();
  const hash = await codeHash(env.UNLOCK_PEPPER, art, code);
  const row = await env.DB.prepare("SELECT 1 FROM download_codes WHERE art_id=? AND code_hash=? AND active=1").bind(art, hash).first();
  if (!row) return json({ ok: false, error: "invalid_code" }, 401);
  const existingSubject = getCookie(request, "mukti_subject");
  const user = existingSubject && /^[A-Za-z0-9_-]{43}$/.test(existingSubject) ? existingSubject : randomSubject();
  await env.DB.prepare("INSERT INTO entitlements(art_id, subject, granted_at) VALUES(?,?,?) ON CONFLICT(art_id,subject) DO UPDATE SET granted_at=excluded.granted_at").bind(art, user, Date.now()).run();
  const capability = await makeCapability(env, art);
  const secure = env.COOKIE_SECURE !== "false";
  const response = json({ ok: true, art });
  response.headers.append("Set-Cookie", `mukti_subject=${encodeURIComponent(user)}; HttpOnly; SameSite=${secure ? "None" : "Lax"}; Path=/; Max-Age=2592000${secure ? "; Secure" : ""}`);
  response.headers.append("Set-Cookie", `mukti_cap=${encodeURIComponent(capability)}; HttpOnly; SameSite=${secure ? "None" : "Lax"}; Path=/; Max-Age=900${secure ? "; Secure" : ""}`);
  return response;
}

async function handleDownload(request, env, url) {
  if (!env.MEDIA) return json({ ok: false, error: "not_configured" }, 503);
  const art = Number(url.searchParams.get("art"));
  const kind = url.searchParams.get("kind");
  if (!validArt(art) || !["svg", "png", "txt", "mp4"].includes(kind)) return json({ ok: false, error: "invalid_request" }, 400);
  const user = getCookie(request, "mukti_subject");
  const entitlement = await env.DB.prepare("SELECT 1 FROM entitlements WHERE art_id=? AND subject=?").bind(art, user).first();
  const token = getCookie(request, "mukti_cap");
  if (!entitlement || !(await verifyCapability(env, token, art))) return json({ ok: false, error: "forbidden" }, 403);
  const theme = String(Math.floor((art - 1) / 17)).padStart(2, "0");
  const artNumber = String(art).padStart(4, "0");
  const keyMap = {
    svg: `paintings/mukti-archive-${artNumber}.svg`,
    png: `paintings/mukti-archive-${artNumber}.png`,
    txt: `histories/theme${theme}.txt`,
    mp4: `videos/theme${theme}.mp4`,
  };
  const object = await env.MEDIA.get(keyMap[kind]);
  if (!object) return json({ ok: false, error: "not_found" }, 404);
  const types = { svg: "image/svg+xml", png: "image/png", txt: "text/plain; charset=utf-8", mp4: "video/mp4" };
  return new Response(object.body, {
    status: 200,
    headers: {
      "content-type": types[kind],
      "cache-control": "private, no-store",
      "content-disposition": `attachment; filename="mukti-archive-${artNumber}.${kind}"`,
      "x-content-type-options": "nosniff",
    },
  });
}

async function handleCreateCode(request, env) {
  if (!(await authenticateAdmin(request, env))) return json({ ok: false, error: "unauthorized" }, 401);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: "invalid_request" }, 400); }
  if (!body || typeof body !== "object" || Array.isArray(body) || !validArt(body.art) || typeof body.code !== "string" || !/^[A-Z0-9]{12}$/.test(body.code.toUpperCase())) {
    return json({ ok: false, error: "invalid_request" }, 400);
  }
  if (!env.UNLOCK_PEPPER) return json({ ok: false, error: "not_configured" }, 503);
  const hash = await codeHash(env.UNLOCK_PEPPER, body.art, body.code.toUpperCase());
  await env.DB.prepare("INSERT INTO download_codes(art_id, code_hash, active, created_at) VALUES(?,?,1,?) ON CONFLICT(art_id,code_hash) DO UPDATE SET active=1").bind(body.art, hash, Date.now()).run();
  return json({ ok: true, art: body.art });
}

export async function handleRequest(request, env) {
  if (request.method === "OPTIONS") {
    if (!safeOrigin(request, env)) return json({ ok: false, error: "forbidden" }, 403);
    return new Response(null, { status: 204, headers: corsHeaders(request, env) });
  }
  if (!safeOrigin(request, env) && request.method !== "GET") return json({ ok: false, error: "forbidden" }, 403);
  const url = new URL(request.url);
  if (url.pathname === "/api/health") return json({ ok: true, service: "mukti-archive" });
  if (url.pathname === "/api/unlock" && request.method === "POST") return handleUnlock(request, env);
  if (url.pathname === "/api/download" && request.method === "GET") return handleDownload(request, env, url);
  if (url.pathname === "/api/admin/codes" && request.method === "POST") return handleCreateCode(request, env);
  if (url.pathname === "/api/checkout" && request.method === "POST") return json({ ok: false, error: "payment_not_configured" }, 503);
  if (url.pathname === "/api/status" && request.method === "GET") return json({ ok: false, error: "payment_not_configured" }, 503);
  return json({ ok: false, error: "not_found" }, 404);
}

export default {
  fetch: async (request, env) => {
    const response = await handleRequest(request, env);
    const headers = new Headers(response.headers);
    for (const [key, value] of Object.entries(corsHeaders(request, env))) headers.set(key, value);
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  },
};

export { codeHash, constantEqual, hmac, validArt, verifyCapability, makeCapability };
