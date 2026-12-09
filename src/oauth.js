// Galiart · OAuth 2.1 (descubrimiento, registro dinámico, /authorize con clave, /token con PKCE S256)

const ACCESS_TTL = 3600; // 1 hora
const REFRESH_TTL = 30 * 24 * 3600; // 30 días
const CODE_TTL = 600; // 10 minutos
const SCOPE = "galiart";

const enc = new TextEncoder();
const dec = new TextDecoder();
const now = () => Math.floor(Date.now() / 1000);

export const b64u = (buf) => {
  let s = "";
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const unb64u = (str) => {
  const s = atob(str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};
const randomToken = (n = 32) => b64u(crypto.getRandomValues(new Uint8Array(n)));
export const sha256hex = async (text) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(text)))]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
const sha256b64u = async (text) => b64u(await crypto.subtle.digest("SHA-256", enc.encode(text)));

export function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

async function getConfig(env, clave) {
  const row = await env.DB.prepare("SELECT valor FROM config WHERE clave = ?").bind(clave).first();
  return row ? row.valor : null;
}

// ---- Usuarios: la clave de acceso original es el administrador; cada usuario tiene su propia clave ----
export const ADMIN = { id: "admin", nombre: "Administrador", rol: "admin" };

export async function resolverClave(env, clave) {
  const given = await sha256hex(String(clave || "").trim());
  const expected = await getConfig(env, "access_key_sha256");
  if (expected && safeEqual(given, expected)) return ADMIN;
  const u = await env.DB.prepare("SELECT id, nombre, rol FROM usuarios WHERE clave_sha256 = ? AND activo = 1").bind(given).first();
  return u || null;
}

export async function usuarioActivo(env, id) {
  if (!id || id === ADMIN.id) return true;
  const u = await env.DB.prepare("SELECT activo FROM usuarios WHERE id = ?").bind(id).first();
  return !!(u && u.activo);
}

export async function usuarioPorId(env, id) {
  if (!id || id === ADMIN.id) return ADMIN;
  const u = await env.DB.prepare("SELECT id, nombre, rol, activo FROM usuarios WHERE id = ?").bind(id).first();
  return u && u.activo ? { id: u.id, nombre: u.nombre, rol: u.rol } : null;
}

// ---- Cifrado de tokens de acceso (AES-GCM, clave derivada con HKDF del secreto en D1) ----
let keyCache = null;
async function tokenKey(env) {
  const secret = await getConfig(env, "token_secret");
  if (!secret) throw new Error("Falta token_secret en la configuración");
  if (keyCache && keyCache.secret === secret) return keyCache.key;
  const base = await crypto.subtle.importKey("raw", enc.encode(secret), "HKDF", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: enc.encode("galiart-tokens"), info: enc.encode("access-v1") },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
  keyCache = { secret, key };
  return key;
}

async function sealAccess(env, payload) {
  const key = await tokenKey(env);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(JSON.stringify(payload))));
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv);
  out.set(ct, iv.length);
  return "gla_" + b64u(out);
}

async function openAccess(env, token) {
  if (!token || !token.startsWith("gla_")) return null;
  try {
    const raw = unb64u(token.slice(4));
    const key = await tokenKey(env);
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: raw.slice(0, 12) }, key, raw.slice(12));
    const p = JSON.parse(dec.decode(pt));
    if (p.t !== "a" || typeof p.e !== "number" || p.e < now()) return null;
    return p;
  } catch {
    return null;
  }
}

// ---- Respuestas auxiliares ----
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Mcp-Protocol-Version, Mcp-Session-Id",
  "Access-Control-Expose-Headers": "WWW-Authenticate, Mcp-Session-Id",
};
export const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...CORS, ...extra },
  });
const oauthError = (error, description, status = 400) => json({ error, error_description: description }, status);
export const corsPreflight = () => new Response(null, { status: 204, headers: CORS });

export function unauthorized(origin, description = "Se requiere autorización") {
  const meta = `${origin}/.well-known/oauth-protected-resource`;
  const ascii = description.normalize("NFD").replace(/[^\x20-\x7e]/g, "").replace(/"/g, "'");
  return json(
    { error: "invalid_token", error_description: description },
    401,
    { "WWW-Authenticate": `Bearer realm="Galiart", resource_metadata="${meta}", error="invalid_token", error_description="${ascii}"` }
  );
}

// ---- Metadatos de descubrimiento ----
export const protectedResource = (origin) => ({
  resource: `${origin}/mcp`,
  authorization_servers: [origin],
  scopes_supported: [SCOPE],
  bearer_methods_supported: ["header"],
  resource_name: "Galiart",
});

export const authorizationServer = (origin) => ({
  issuer: origin,
  authorization_endpoint: `${origin}/authorize`,
  token_endpoint: `${origin}/token`,
  registration_endpoint: `${origin}/register`,
  response_types_supported: ["code"],
  grant_types_supported: ["authorization_code", "refresh_token"],
  code_challenge_methods_supported: ["S256"],
  token_endpoint_auth_methods_supported: ["none"],
  scopes_supported: [SCOPE],
  service_documentation: `${origin}/`,
});

// ---- Validación de redirect_uri ----
function validRedirect(uri) {
  try {
    const u = new URL(uri);
    if (u.hash) return false;
    if (u.protocol === "https:") return true;
    if (u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)) return true;
    return false;
  } catch {
    return false;
  }
}

async function getClient(env, clientId) {
  if (!clientId) return null;
  const row = await env.DB.prepare("SELECT * FROM oauth_clients WHERE client_id = ?").bind(clientId).first();
  if (!row) return null;
  return { ...row, redirect_uris: JSON.parse(row.redirect_uris) };
}

// ---- /register ----
async function register(req, env) {
  let body;
  try {
    body = await req.json();
  } catch {
    return oauthError("invalid_client_metadata", "El cuerpo debe ser JSON");
  }
  const uris = Array.isArray(body.redirect_uris) ? body.redirect_uris : [];
  if (!uris.length || uris.length > 10 || !uris.every((u) => typeof u === "string" && validRedirect(u)))
    return oauthError("invalid_redirect_uri", "redirect_uris debe tener direcciones https (o http de localhost)");
  const recientes = await env.DB.prepare("SELECT COUNT(*) AS n FROM oauth_clients WHERE creado > ?").bind(now() - 3600).first();
  if (recientes && recientes.n >= 60) return oauthError("temporarily_unavailable", "Demasiados registros; intenta más tarde", 429);
  await env.DB.prepare("DELETE FROM oauth_clients WHERE creado < ? AND client_id NOT IN (SELECT client_id FROM oauth_tokens WHERE revocado = 0 AND expira > ?)").bind(now() - 7 * 86400, now()).run();
  const clientId = "glc_" + randomToken(18);
  const name = String(body.client_name || "Cliente MCP").slice(0, 120);
  const issued = now();
  await env.DB.prepare("INSERT INTO oauth_clients (client_id, client_name, redirect_uris, creado) VALUES (?, ?, ?, ?)")
    .bind(clientId, name, JSON.stringify(uris), issued)
    .run();
  return json(
    {
      client_id: clientId,
      client_id_issued_at: issued,
      client_name: name,
      redirect_uris: uris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      scope: SCOPE,
    },
    201
  );
}

// ---- /authorize ----
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function authorizePage(p, clientName, error) {
  const hidden = ["client_id", "redirect_uri", "state", "code_challenge", "code_challenge_method", "scope", "resource"]
    .map((k) => `<input type="hidden" name="${k}" value="${esc(p[k])}">`)
    .join("");
  let host = "";
  try {
    host = new URL(p.redirect_uri).host;
  } catch {}
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Autorizar · Galiart</title>
<style>
:root{color-scheme:light dark;--bg:light-dark(#fbfbf2,#0d1c24);--ink:light-dark(#13242e,#e8f1ee);--soft:light-dark(#4b5c63,#a5b9bd);--pan:light-dark(#fff,#13242e);--line:light-dark(#c3cabd,#2f4853);--acc:#1f6f78;--bad:light-dark(#c40f72,#ff6db5)}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,sans-serif;padding:20px}
main{width:100%;max-width:420px;background:var(--pan);border:1px solid var(--line);border-radius:12px;padding:28px}
.top{display:flex;align-items:center;gap:12px;margin-bottom:18px}.top svg{width:44px;height:44px;flex:none}
h1{font-size:21px;line-height:1.25;margin:0}p{margin:0 0 14px;color:var(--soft)}
label{display:block;font-weight:600;margin-bottom:6px}input[type=password]{width:100%;font:inherit;padding:11px 12px;border:1.5px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink)}
input[type=password]:focus{outline:2px solid var(--acc);outline-offset:1px}
.err{color:var(--bad);font-weight:600;margin:10px 0 0}
.row{display:flex;gap:10px;margin-top:18px}button{flex:1;min-height:44px;font:inherit;font-weight:700;border-radius:8px;cursor:pointer;border:1.5px solid var(--ink);background:transparent;color:var(--ink)}
button.ok{background:var(--acc);border-color:var(--acc);color:#fff}
</style></head><body><main>
<div class="top"><svg viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" rx="12" fill="#1f6f78"/><rect x="11" y="12" width="7" height="6" rx="1" fill="#ff6db5"/><rect x="19" y="12" width="7" height="6" rx="1" fill="#fbfbf2"/><rect x="27" y="12" width="7" height="6" rx="1" fill="#f2b84b"/><rect x="15" y="19" width="7" height="6" rx="1" fill="#fbfbf2"/><rect x="23" y="19" width="7" height="6" rx="1" fill="#ff6db5"/><path d="M8 27h32l-4.5 9.5a2 2 0 0 1-1.8 1.1H14.3a2 2 0 0 1-1.8-1.1z" fill="#fbfbf2"/><path d="M6 41c3 0 3-1.6 6-1.6s3 1.6 6 1.6 3-1.6 6-1.6 3 1.6 6 1.6 3-1.6 6-1.6 3 1.6 6 1.6" fill="none" stroke="#a5d8de" stroke-width="2" stroke-linecap="round"/></svg>
<h1>Galiart quiere acceder a ${esc(clientName)}</h1></div>
<p>${esc(clientName)} podrá leer, buscar y guardar despachos y eventos en Galiart con tu usuario. Volverás a ${esc(host)}.</p>
<form method="post" action="/authorize">${hidden}
<label for="clave">Tu clave de acceso</label>
<input id="clave" name="clave" type="password" autocomplete="current-password" required autofocus>
${error ? `<p class="err" role="alert">${esc(error)}</p>` : ""}
<div class="row"><button type="submit" name="decision" value="deny">Cancelar</button><button class="ok" type="submit" name="decision" value="allow">Autorizar</button></div>
</form></main></body></html>`;
}

const html = (body, status = 200) =>
  new Response(body, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Frame-Options": "DENY",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self' https: http://localhost:* http://127.0.0.1:*; frame-ancestors 'none'",
      "Referrer-Policy": "no-referrer",
    },
  });

function redirectWith(uri, params) {
  const u = new URL(uri);
  for (const [k, v] of Object.entries(params)) if (v != null && v !== "") u.searchParams.set(k, v);
  return new Response(null, { status: 302, headers: { Location: u.toString(), "Cache-Control": "no-store" } });
}

async function authorize(req, env) {
  const url = new URL(req.url);
  const p = req.method === "POST" ? Object.fromEntries(await req.formData()) : Object.fromEntries(url.searchParams);

  const client = await getClient(env, p.client_id);
  if (!client) return html("<p>Cliente desconocido. Vuelve a agregar el conector.</p>", 400);
  if (!p.redirect_uri && client.redirect_uris.length === 1) p.redirect_uri = client.redirect_uris[0];
  if (!client.redirect_uris.includes(p.redirect_uri)) return html("<p>La dirección de retorno no coincide con la registrada.</p>", 400);

  // A partir de aquí los errores vuelven al cliente
  if ((p.response_type || "code") !== "code" && req.method === "GET")
    return redirectWith(p.redirect_uri, { error: "unsupported_response_type", state: p.state });
  if (!p.code_challenge || p.code_challenge_method !== "S256")
    return redirectWith(p.redirect_uri, { error: "invalid_request", error_description: "Se requiere PKCE S256", state: p.state });

  if (req.method === "GET") return html(authorizePage(p, client.client_name));

  if (p.decision === "deny") return redirectWith(p.redirect_uri, { error: "access_denied", state: p.state });

  const quien = await resolverClave(env, p.clave);
  if (!quien) {
    await new Promise((r) => setTimeout(r, 600));
    return html(authorizePage(p, client.client_name, "Clave incorrecta. Inténtalo de nuevo."), 401);
  }

  const code = "glk_" + randomToken(32);
  await env.DB.prepare(
    "INSERT INTO oauth_codes (code_hash, client_id, redirect_uri, code_challenge, scope, resource, expira, usuario) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
  )
    .bind(await sha256hex(code), client.client_id, p.redirect_uri, p.code_challenge, SCOPE, p.resource || null, now() + CODE_TTL, quien.id)
    .run();
  return redirectWith(p.redirect_uri, { code, state: p.state });
}

// ---- /token ----
async function issueTokens(env, clientId, scope, usuario) {
  const exp = now() + ACCESS_TTL;
  const access = await sealAccess(env, { t: "a", c: clientId, s: scope, e: exp, j: randomToken(8), u: usuario || ADMIN.id });
  const refresh = "glr_" + randomToken(32);
  await env.DB.prepare("INSERT INTO oauth_tokens (token_hash, client_id, scope, expira, creado, usuario) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(await sha256hex(refresh), clientId, scope, now() + REFRESH_TTL, now(), usuario || ADMIN.id)
    .run();
  return json({ access_token: access, token_type: "Bearer", expires_in: ACCESS_TTL, refresh_token: refresh, scope });
}

async function token(req, env) {
  const ct = req.headers.get("Content-Type") || "";
  let p;
  if (ct.includes("application/json")) p = await req.json().catch(() => ({}));
  else p = Object.fromEntries(await req.formData().catch(() => new FormData()));

  // Admite client_id por Basic (cliente público sin secreto)
  const basic = req.headers.get("Authorization");
  if (!p.client_id && basic?.startsWith("Basic ")) {
    try {
      p.client_id = decodeURIComponent(atob(basic.slice(6)).split(":")[0]);
    } catch {}
  }

  const client = await getClient(env, p.client_id);
  if (!client) return oauthError("invalid_client", "Cliente desconocido", 401);

  if (p.grant_type === "authorization_code") {
    if (!p.code || !p.code_verifier) return oauthError("invalid_request", "Faltan code o code_verifier");
    const hash = await sha256hex(p.code);
    const row = await env.DB.prepare("SELECT * FROM oauth_codes WHERE code_hash = ?").bind(hash).first();
    if (!row || row.client_id !== client.client_id) return oauthError("invalid_grant", "Código no válido");
    // Un solo uso: se marca antes de validar el resto
    const upd = await env.DB.prepare("UPDATE oauth_codes SET usado = 1 WHERE code_hash = ? AND usado = 0").bind(hash).run();
    if (!upd.meta || upd.meta.changes !== 1) {
      await env.DB.prepare("UPDATE oauth_tokens SET revocado = 1 WHERE client_id = ?").bind(client.client_id).run();
      return oauthError("invalid_grant", "El código ya fue usado");
    }
    if (row.expira < now()) return oauthError("invalid_grant", "El código caducó");
    if (p.redirect_uri && p.redirect_uri !== row.redirect_uri) return oauthError("invalid_grant", "redirect_uri no coincide");
    if (!safeEqual(await sha256b64u(p.code_verifier), row.code_challenge)) return oauthError("invalid_grant", "PKCE no válido");
    await env.DB.prepare("DELETE FROM oauth_codes WHERE expira < ?").bind(now() - 3600).run();
    return issueTokens(env, client.client_id, row.scope || SCOPE, row.usuario);
  }

  if (p.grant_type === "refresh_token") {
    if (!p.refresh_token) return oauthError("invalid_request", "Falta refresh_token");
    const hash = await sha256hex(p.refresh_token);
    const row = await env.DB.prepare("SELECT * FROM oauth_tokens WHERE token_hash = ?").bind(hash).first();
    if (!row || row.client_id !== client.client_id || row.revocado || row.expira < now())
      return oauthError("invalid_grant", "Token de renovación no válido o caducado");
    // Rotación: el token usado queda revocado
    const upd = await env.DB.prepare("UPDATE oauth_tokens SET revocado = 1 WHERE token_hash = ? AND revocado = 0").bind(hash).run();
    if (!upd.meta || upd.meta.changes !== 1) return oauthError("invalid_grant", "Token de renovación ya usado");
    await env.DB.prepare("DELETE FROM oauth_tokens WHERE expira < ?").bind(now()).run();
    if (!(await usuarioActivo(env, row.usuario))) return oauthError("invalid_grant", "El usuario fue desactivado");
    return issueTokens(env, client.client_id, row.scope || SCOPE, row.usuario);
  }

  return oauthError("unsupported_grant_type", "Solo authorization_code y refresh_token");
}

// ---- Router OAuth: devuelve Response o null ----
export async function handleOAuth(req, env, url) {
  const origin = url.origin;
  const path = url.pathname;
  if (req.method === "OPTIONS" && (path.startsWith("/.well-known/") || ["/register", "/token"].includes(path)))
    return corsPreflight();
  if (path.startsWith("/.well-known/oauth-protected-resource")) return json(protectedResource(origin));
  if (path.startsWith("/.well-known/oauth-authorization-server") || path.startsWith("/.well-known/openid-configuration"))
    return json(authorizationServer(origin));
  if (path === "/register") return req.method === "POST" ? register(req, env) : oauthError("invalid_request", "Usa POST", 405);
  if (path === "/authorize") return ["GET", "POST"].includes(req.method) ? authorize(req, env) : html("Método no permitido", 405);
  if (path === "/token") return req.method === "POST" ? token(req, env) : oauthError("invalid_request", "Usa POST", 405);
  return null;
}

// ---- Verificación del Bearer para /mcp y /api ----
export async function verifyBearer(req, env) {
  const h = req.headers.get("Authorization") || "";
  const m = h.match(/^Bearer\s+(.+)$/i);
  if (!m) return null;
  return openAccess(env, m[1].trim());
}
