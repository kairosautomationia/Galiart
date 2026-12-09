import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
let require_html = "";
import { createHash, randomBytes } from "node:crypto";
import { makeD1 } from "./d1.mjs";
import worker from "../src/index.js";

const KEY = "GLD-TEST-CLAVE-123";
const DB = makeD1(readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
await DB.prepare("INSERT INTO config VALUES ('access_key_sha256', ?), ('token_secret', ?)")
  .bind(createHash("sha256").update(KEY).digest("hex"), randomBytes(32).toString("hex")).run();
const INDEX = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const env = { DB, ASSETS: { fetch: async (req) => new URL(req.url).pathname === "/index.html" ? new Response(INDEX, { headers: { "Content-Type": "text/html" } }) : new Response("<html>app</html>", { headers: { "Content-Type": "text/html" } }) } };
const O = "https://galiart.ejemplo.workers.dev";
const call = (path, init = {}) => worker.fetch(new Request(O + path, init), env);
const b64u = (b) => Buffer.from(b).toString("base64url");
let pass = 0; const ok = (m) => { pass++; console.log("  ✓", m); };

// 1. Descubrimiento
let r = await call("/.well-known/oauth-protected-resource");
let j = await r.json(); assert.equal(j.resource, O + "/mcp"); assert.deepEqual(j.authorization_servers, [O]); ok("protected-resource");
r = await call("/.well-known/oauth-protected-resource/mcp"); assert.equal(r.status, 200); ok("protected-resource/mcp");
r = await call("/.well-known/oauth-authorization-server"); j = await r.json();
assert.equal(j.issuer, O); assert.deepEqual(j.code_challenge_methods_supported, ["S256"]); assert.equal(j.registration_endpoint, O + "/register"); ok("authorization-server");

// 2. /mcp sin token -> 401 + WWW-Authenticate con resource_metadata
r = await call("/mcp", { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"jsonrpc":"2.0","id":1,"method":"initialize"}' });
assert.equal(r.status, 401); assert.match(r.headers.get("WWW-Authenticate"), /resource_metadata="https:\/\/galiart\.ejemplo\.workers\.dev\/\.well-known\/oauth-protected-resource"/); assert.match(r.headers.get("WWW-Authenticate"), /^[\x20-\x7e]+$/); ok("401 con WWW-Authenticate");
r = await call("/mcp", { method: "POST", headers: { Authorization: "Bearer gla_falso" }, body: "{}" }); assert.equal(r.status, 401); ok("token falso rechazado");

// 3. Registro dinámico
r = await call("/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ redirect_uris: ["http://evil.com/cb"] }) });
assert.equal(r.status, 400); ok("redirect http externo rechazado");
const RED = "https://claude.ai/api/mcp/auth_callback";
r = await call("/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ client_name: "Claude", redirect_uris: [RED] }) });
assert.equal(r.status, 201); const cli = await r.json(); assert.match(cli.client_id, /^glc_/); assert.equal(cli.token_endpoint_auth_method, "none"); ok("registro dinámico");

// 4. /authorize
const verifier = b64u(randomBytes(32)); const challenge = b64u(createHash("sha256").update(verifier).digest());
const q = new URLSearchParams({ response_type: "code", client_id: cli.client_id, redirect_uri: RED, state: "xyz", code_challenge: challenge, code_challenge_method: "S256", scope: "galiart", resource: O + "/mcp" });
r = await call("/authorize?" + q); let h = await r.text();
assert.equal(r.status, 200); assert.match(h, /Galiart quiere acceder a Claude/); assert.doesNotMatch(h, /Galiard/); ok("pantalla de autorización");
r = await call("/authorize?" + new URLSearchParams({ ...Object.fromEntries(q), redirect_uri: "https://otro.com/cb" })); assert.equal(r.status, 400); ok("redirect_uri distinto rechazado");
r = await call("/authorize?" + new URLSearchParams({ ...Object.fromEntries(q), code_challenge_method: "plain" })); assert.equal(r.status, 302); assert.match(r.headers.get("Location"), /error=invalid_request/); ok("PKCE plain rechazado");
const form = (extra) => { const f = new URLSearchParams({ ...Object.fromEntries(q), ...extra }); return { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: f }; };
r = await call("/authorize", form({ clave: "mala", decision: "allow" })); assert.equal(r.status, 401); assert.match(await r.text(), /Clave incorrecta/); ok("clave incorrecta");
r = await call("/authorize", form({ clave: KEY, decision: "deny" })); assert.match(r.headers.get("Location"), /error=access_denied&state=xyz/); ok("cancelar");
r = await call("/authorize", form({ clave: KEY, decision: "allow" })); assert.equal(r.status, 302);
let loc = new URL(r.headers.get("Location")); assert.equal(loc.origin + loc.pathname, RED); assert.equal(loc.searchParams.get("state"), "xyz");
const code = loc.searchParams.get("code"); assert.match(code, /^glk_/); ok("código emitido");

// 5. /token
const tok = (p) => call("/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(p) });
r = await tok({ grant_type: "authorization_code", code, redirect_uri: RED, client_id: cli.client_id, code_verifier: "malo" + verifier });
assert.equal(r.status, 400); assert.equal((await r.json()).error, "invalid_grant"); ok("verificador PKCE incorrecto");
// el código quedó usado: pedir otro
r = await call("/authorize", form({ clave: KEY, decision: "allow" })); const code2 = new URL(r.headers.get("Location")).searchParams.get("code");
r = await tok({ grant_type: "authorization_code", code: code2, redirect_uri: RED, client_id: cli.client_id, code_verifier: verifier });
assert.equal(r.status, 200); let t = await r.json(); assert.match(t.access_token, /^gla_/); assert.match(t.refresh_token, /^glr_/); assert.equal(t.expires_in, 3600); ok("tokens con PKCE S256");
r = await tok({ grant_type: "authorization_code", code: code2, redirect_uri: RED, client_id: cli.client_id, code_verifier: verifier });
assert.equal(r.status, 400); ok("código reutilizado rechazado");
r = await tok({ grant_type: "refresh_token", refresh_token: t.refresh_token, client_id: cli.client_id }); assert.equal(r.status, 400); ok("reutilizar un código revoca los refresh del cliente");
r = await call("/authorize", form({ clave: KEY, decision: "allow" })); const code3 = new URL(r.headers.get("Location")).searchParams.get("code");
t = await (await tok({ grant_type: "authorization_code", code: code3, redirect_uri: RED, client_id: cli.client_id, code_verifier: verifier })).json();
const t2 = await (await tok({ grant_type: "refresh_token", refresh_token: t.refresh_token, client_id: cli.client_id })).json();
assert.match(t2.access_token, /^gla_/); assert.notEqual(t2.refresh_token, t.refresh_token); ok("renovación");
r = await tok({ grant_type: "refresh_token", refresh_token: t.refresh_token, client_id: cli.client_id }); assert.equal(r.status, 400); ok("refresh rotado no reutilizable");
// token caducado
const realNow = Date.now; Date.now = () => realNow() + 3700e3;
r = await call("/mcp", { method: "POST", headers: { Authorization: "Bearer " + t2.access_token }, body: '{"jsonrpc":"2.0","id":1,"method":"ping"}' });
assert.equal(r.status, 401); Date.now = realNow; ok("token de acceso caduca");
// texto plano del token no revela datos
assert.doesNotMatch(Buffer.from(t2.access_token.slice(4), "base64url").toString("latin1"), /glc_/); ok("token cifrado");

// 6. MCP
const AT = t2.access_token; let id = 0;
const rpc = async (method, params) => { const res = await call("/mcp", { method: "POST", headers: { Authorization: "Bearer " + AT, "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }) }); assert.equal(res.status, 200); return res.json(); };
const tool = async (name, args) => { const x = await rpc("tools/call", { name, arguments: args }); return x.result; };
j = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });
assert.equal(j.result.serverInfo.name, "galiart"); assert.equal(j.result.serverInfo.title, "Galiart"); assert.equal(j.result.serverInfo.icons[0].src, O + "/icon-512.png"); assert.equal(j.result.protocolVersion, "2025-06-18");
assert.doesNotMatch(j.result.instructions, /Galiard/); const ini_caps = j.result.capabilities; ok("initialize");
r = await call("/mcp", { method: "POST", headers: { Authorization: "Bearer " + AT }, body: '{"jsonrpc":"2.0","method":"notifications/initialized"}' }); assert.equal(r.status, 202); ok("notificación 202");
j = await rpc("tools/list"); const names = j.result.tools.map((x) => x.name);
assert.deepEqual(names, ["guardar_despacho", "registrar_evento", "listar_despachos", "buscar_despachos", "leer_despacho", "resumen_general", "resumen_hoy", "abrir_galiart", "ver_seguimiento_3d"]); ok("tools/list");
const tAbrir = j.result.tools.find((x) => x.name === "abrir_galiart");
assert.equal(tAbrir._meta.ui.resourceUri, "ui://galiart/sistema-v10"); assert.equal(tAbrir._meta["ui/resourceUri"], "ui://galiart/sistema-v10"); ok("herramienta enlazada a la interfaz");
for (const n of ["guardar_despacho", "registrar_evento", "listar_despachos", "buscar_despachos", "leer_despacho", "resumen_general", "resumen_hoy"]) assert.equal(j.result.tools.find((x) => x.name === n)._meta.ui.resourceUri, "ui://galiart/reporte-v10");
ok("herramientas de texto enlazadas a la tarjeta");
assert.ok(ini_caps.resources); ok("capacidad resources");
j = await rpc("resources/list"); assert.equal(j.result.resources[0].uri, "ui://galiart/sistema-v10"); assert.equal(j.result.resources[0].mimeType, "text/html;profile=mcp-app"); ok("resources/list");
j = await rpc("resources/read", { uri: "ui://galiart/sistema-v10" }); const rc = j.result.contents[0];
assert.equal(rc.mimeType, "text/html;profile=mcp-app"); assert.match(rc.text, /window\.__galiart=/); assert.match(rc.text, /id="mcp-ui"/); assert.match(rc.text, /app\.connect\(\)/);
assert.ok(rc._meta.ui.csp.resourceDomains.includes("https://unpkg.com")); assert.ok(rc.text.length < 150000); ok("resources/read devuelve la app con el puente");
require_html = rc.text;
j = await rpc("resources/read", { uri: "ui://galiart/reporte-v10" }); assert.equal(j.result.contents[0].mimeType, "text/html;profile=mcp-app"); assert.match(j.result.contents[0].text, /app\.connect\(\)/); writeFileSync(new URL("./reporte.html", import.meta.url), j.result.contents[0].text); ok("recurso de la tarjeta");
j = await rpc("resources/read", { uri: "ui://otro" }); assert.ok(j.error); ok("recurso inexistente");

const d = (n) => new Date(realNow() - 5 * 3600e3 - n * 86400e3).toISOString().slice(0, 10);
let x = await tool("guardar_despacho", { id: "D-001", importador: "Importadora Andina", mercancia: "Repuestos", naviera: "Naviera A", contenedores: 2, fecha_arribo: d(9), dias_libres: 7, tarifa_demoraje: 120, responsable: "Ana" });
assert.equal(x.isError, false); assert.equal(x.structuredContent.accion, "creado"); assert.equal(x.structuredContent.despacho.dias_excedidos, 2); assert.equal(x.structuredContent.despacho.costo_extra, 480); ok("guardar (crear) y costo");
x = await tool("guardar_despacho", { id: "D-002", importador: "Textiles del Sur", naviera: "Naviera B", fecha_arribo: d(8), dias_libres: 10, tarifa_demoraje: 95, notas: "Falta certificado de origen" }); ok("guardar segundo");
x = await tool("guardar_despacho", { id: "D-003", importador: "Farma Ec", fecha_arribo: d(1), dias_libres: 10, tarifa_demoraje: 100 }); ok("guardar tercero");
x = await tool("guardar_despacho", { id: "D-001", canal: "fisico" }); assert.equal(x.structuredContent.accion, "actualizado"); assert.equal(x.structuredContent.despacho.mercancia, "Repuestos"); ok("guardar (actualizar parcial)");
x = await tool("guardar_despacho", { id: "D-009" }); assert.equal(x.isError, true); assert.match(x.content[0].text, /importador/); ok("error de validación");
x = await tool("guardar_despacho", { id: "D-009", importador: "X", fecha_arribo: "09/12/2026" }); assert.equal(x.isError, true); ok("fecha inválida");
x = await tool("registrar_evento", { despacho_id: "D-002", paso: "aforo", nota: "Aforo físico programado" }); assert.equal(x.structuredContent.despacho.paso_actual, "aforo"); ok("registrar_evento");
x = await tool("listar_despachos", {}); assert.equal(x.structuredContent.total, 3); ok("listar");
x = await tool("buscar_despachos", { texto: "certificado" }); assert.deepEqual(x.structuredContent.despachos.map((v) => v.id), ["D-002"]); ok("buscar en notas");
x = await tool("buscar_despachos", { texto: "programado" }); assert.deepEqual(x.structuredContent.despachos.map((v) => v.id), ["D-002"]); ok("buscar en eventos");
x = await tool("leer_despacho", { id: "D-002" }); assert.equal(x.structuredContent.vista, "despacho"); assert.equal(x.structuredContent.despacho.eventos.length, 1); assert.equal(x.structuredContent.despacho.dias_libres_restantes, 2); assert.match(x.content[0].text, /## Despacho D-002/); assert.match(x.content[0].text, /\| Paso actual \| Aforo \|/); ok("leer");
x = await tool("leer_despacho", { id: "NO" }); assert.equal(x.isError, true); ok("leer inexistente");
x = await tool("resumen_general", {}); { const g = x.structuredContent; assert.equal(g.total, 3); assert.equal(g.activos, 3); assert.equal(g.excedidos, 1); assert.equal(g.por_vencer, 1); assert.equal(g.costo_extra_activos, 480); assert.equal(g.mas_costosos[0].id, "D-001"); assert.equal(g.activos_por_naviera["Naviera A"].cantidad, 1); } assert.equal(x.structuredContent.vista, "general"); assert.match(x.content[0].text, /## Resumen general/); assert.match(x.content[0].text, /Costo extra en despachos activos \| \$480/); ok("resumen_general");
x = await tool("guardar_despacho", { id: "D-001", paso_actual: "aforo" }); assert.equal(x.isError, false); assert.notEqual(x.structuredContent.despacho.paso_actual, "aforo"); ok("guardar no mueve el paso");
x = await tool("resumen_hoy", {}); assert.deepEqual(x.structuredContent.despachos.map((v) => v.id), ["D-001", "D-002"]); assert.equal(x.structuredContent.costo_extra_total, 480); ok("resumen_hoy");
x = await tool("registrar_evento", { despacho_id: "D-001", paso: "devolucion_vacio" }); assert.equal(x.structuredContent.despacho.estado, "cerrado"); ok("devolución cierra el despacho");
x = await tool("listar_despachos", { estado: "cerrado" }); assert.equal(x.structuredContent.total, 1); ok("listar cerrados");
x = await tool("abrir_galiart", { modulo: "reportes" }); assert.equal(x.structuredContent.modulo, "reportes"); assert.equal(x.structuredContent.url, O + "/#reportes"); ok("abrir_galiart");
x = await tool("abrir_galiart", {}); assert.equal(x.structuredContent.modulo, "hoy"); assert.equal(x.structuredContent.destino, "chat"); ok("abrir_galiart por defecto");
x = await tool("abrir_galiart", { abrir_en: "panel_claude", modulo: "panel" }); assert.equal(x.structuredContent.destino, "panel_claude"); assert.match(x.content[0].text, /navegador integrado/); assert.match(x.content[0].text, /#panel/); ok("abrir_galiart en el panel de Claude");
x = await tool("abrir_galiart", { abrir_en: "navegador" }); assert.equal(x.structuredContent.destino, "navegador"); ok("abrir_galiart en el navegador");
{ const lt = (await rpc("tools/list")).result.tools; assert.equal(lt.find((t) => t.name === "ver_seguimiento_3d")._meta.ui.resourceUri, "ui://galiart/mapa3d-v10"); }
{ const mr = (await rpc("resources/read", { uri: "ui://galiart/mapa3d-v10" })).result.contents[0]; assert.match(mr.text, /const VISTA="mapa"/); writeFileSync(new URL("./mapa.html", import.meta.url), mr.text); }
ok("ver_seguimiento_3d usa el recurso de solo mapa");
x = await tool("ver_seguimiento_3d", {}); assert.equal(x.structuredContent.modo, "real"); assert.deepEqual(x.structuredContent.despachos.map((d) => d.id).sort(), ["D-002", "D-003"]); assert.match(x.content[0].text, /operación real/); ok("seguimiento 3D con todos los despachos reales");
x = await tool("ver_seguimiento_3d", { vista: "demo" }); assert.equal(x.structuredContent.modo, "demo"); assert.equal(x.structuredContent.demo, "D-01"); ok("seguimiento 3D demo explícito");
x = await tool("ver_seguimiento_3d", { despacho: "d-7" }); assert.equal(x.structuredContent.demo, "D-07"); ok("seguimiento 3D demo");
x = await tool("ver_seguimiento_3d", { despacho: "D-002" }); { const s = x.structuredContent; assert.equal(s.modo, "real"); assert.equal(s.foco, "D-002"); const d = s.despachos.find((v) => v.id === "D-002"); assert.equal(d.paso_actual, "aforo"); assert.equal(d.ultima_nota, "Aforo físico programado"); assert.ok(d.incidencias.some((v) => /Vencen/.test(v))); } assert.ok(x.structuredContent.despachos.find((v) => v.id === "D-002").ruta.length >= 1); ok("seguimiento 3D resalta un despacho real con incidencias");
x = await tool("ver_seguimiento_3d", { despacho: "D-001" }); assert.ok(x.structuredContent.despachos.some((d) => d.id === "D-001")); ok("seguimiento 3D de un despacho cerrado");
x = await tool("ver_seguimiento_3d", { despacho: "XYZ" }); assert.equal(x.isError, true); ok("seguimiento 3D inexistente");
writeFileSync(new URL("./ui-renderizada.html", import.meta.url), require_html);
// Auditoría: eventos fuera de orden no retroceden el paso actual
x = await tool("registrar_evento", { despacho_id: "D-002", paso: "documentos", fecha: d(20) }); assert.equal(x.structuredContent.despacho.paso_actual, "aforo"); ok("evento antiguo no retrocede el paso actual");
// Auditoría: los comodines de LIKE se tratan como texto
x = await tool("buscar_despachos", { texto: "%" }); assert.equal(x.structuredContent.total, 0); ok("búsqueda escapa comodines");
// Auditoría: el costo de un despacho cerrado sale igual en lista y en detalle
{ const l = (await tool("listar_despachos", { estado: "cerrado" })).structuredContent.despachos.find((v) => v.id === "D-001"); const dd = (await tool("leer_despacho", { id: "D-001" })).structuredContent.despacho; assert.equal(l.costo_extra, dd.costo_extra); assert.equal(l.dias_transcurridos, dd.dias_transcurridos); } ok("costo de cerrados consistente sin consultas extra");
// Auditoría: params nulo no rompe el servidor
r = await call("/mcp", { method: "POST", headers: { Authorization: "Bearer " + AT }, body: JSON.stringify({ jsonrpc: "2.0", id: 9, method: "tools/list", params: null }) }); assert.equal(r.status, 200); assert.ok((await r.json()).result.tools.length); ok("params nulo");
j = await rpc("metodo/raro"); assert.equal(j.error.code, -32601); ok("método desconocido");
r = await call("/mcp", { method: "POST", headers: { Authorization: "Bearer " + AT }, body: "{mal" }); assert.equal(r.status, 400); ok("JSON inválido");
r = await call("/mcp", { method: "POST", headers: { Authorization: "Bearer " + AT }, body: JSON.stringify([{ jsonrpc: "2.0", id: 1, method: "ping" }, { jsonrpc: "2.0", method: "notifications/initialized" }]) });
assert.equal((await r.json()).length, 1); ok("lote JSON-RPC");

// 7. API
r = await call("/api/salud"); assert.equal(r.status, 200); ok("api salud");
r = await call("/api/despachos"); assert.equal(r.status, 401); ok("api sin clave");
r = await call("/api/despachos?estado=todos", { headers: { Authorization: "Bearer " + KEY } }); assert.equal((await r.json()).total, 3); ok("api con clave");
r = await call("/api/despachos/D-003/eventos", { method: "POST", headers: { Authorization: "Bearer " + AT, "Content-Type": "application/json" }, body: JSON.stringify({ paso: "tributos_pagados" }) }); assert.equal(r.status, 200); ok("api con token OAuth");
r = await call("/api/hoy", { headers: { Authorization: "Bearer " + KEY } }); assert.equal(r.status, 200); ok("api hoy");
r = await call("/"); assert.equal(await r.text(), "<html>app</html>"); ok("app estática");

console.log(`\n${pass} pruebas superadas`);
