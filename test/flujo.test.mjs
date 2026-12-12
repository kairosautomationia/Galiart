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
assert.deepEqual(names, ["guardar_despacho", "registrar_evento", "listar_despachos", "buscar_despachos", "leer_despacho", "resumen_general", "resumen_hoy", "abrir_galiart", "ver_seguimiento_3d", "cargar_despachos", "corregir_evento", "anular_evento", "ver_cambios", "configurar_tarifa", "listar_tarifas", "crear_usuario", "listar_usuarios", "desactivar_usuario", "registrar_leccion", "memoria_operativa", "consultar_antecedentes", "archivar_leccion"]); ok("tools/list");
const tAbrir = j.result.tools.find((x) => x.name === "abrir_galiart");
assert.equal(tAbrir._meta, undefined); assert.equal(tAbrir.inputSchema.properties.abrir_en.default, "panel_claude"); ok("abrir_galiart se abre como web, no dentro del chat");
for (const n of ["guardar_despacho", "registrar_evento", "listar_despachos", "buscar_despachos", "leer_despacho", "resumen_general", "resumen_hoy"]) assert.equal(j.result.tools.find((x) => x.name === n)._meta.ui.resourceUri, "ui://galiart/reporte-v11");
ok("herramientas de texto enlazadas a la tarjeta");
assert.ok(ini_caps.resources); ok("capacidad resources");
j = await rpc("resources/list"); assert.equal(j.result.resources[0].uri, "ui://galiart/sistema-v11"); assert.equal(j.result.resources[0].mimeType, "text/html;profile=mcp-app"); ok("resources/list");
j = await rpc("resources/read", { uri: "ui://galiart/sistema-v11" }); const rc = j.result.contents[0];
assert.equal(rc.mimeType, "text/html;profile=mcp-app"); assert.match(rc.text, /window\.__galiart=/); assert.match(rc.text, /id="mcp-ui"/); assert.match(rc.text, /app\.connect\(\)/);
assert.ok(rc._meta.ui.csp.resourceDomains.includes("https://unpkg.com")); assert.ok(rc.text.length < 150000); ok("resources/read devuelve la app con el puente");
require_html = rc.text;
j = await rpc("resources/read", { uri: "ui://galiart/reporte-v11" }); assert.equal(j.result.contents[0].mimeType, "text/html;profile=mcp-app"); assert.match(j.result.contents[0].text, /app\.connect\(\)/); writeFileSync(new URL("./reporte.html", import.meta.url), j.result.contents[0].text); ok("recurso de la tarjeta");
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
x = await tool("abrir_galiart", {}); assert.equal(x.structuredContent.modulo, "hoy"); assert.equal(x.structuredContent.destino, "panel_claude"); assert.match(x.content[0].text, /navegador integrado/); ok("abrir_galiart por defecto en el panel de Claude");
x = await tool("abrir_galiart", { abrir_en: "chat" }); assert.equal(x.structuredContent.destino, "panel_claude"); ok("pedidos antiguos de chat van al panel");
x = await tool("abrir_galiart", { abrir_en: "panel_claude", modulo: "panel" }); assert.equal(x.structuredContent.destino, "panel_claude"); assert.match(x.content[0].text, /navegador integrado/); assert.match(x.content[0].text, /#panel/); ok("abrir_galiart en el panel de Claude");
x = await tool("abrir_galiart", { abrir_en: "navegador" }); assert.equal(x.structuredContent.destino, "navegador"); ok("abrir_galiart en el navegador");
{ const lt = (await rpc("tools/list")).result.tools; assert.equal(lt.find((t) => t.name === "ver_seguimiento_3d")._meta.ui.resourceUri, "ui://galiart/mapa3d-v11"); }
{ const mr = (await rpc("resources/read", { uri: "ui://galiart/mapa3d-v11" })).result.contents[0]; assert.match(mr.text, /const VISTA="mapa"/); writeFileSync(new URL("./mapa.html", import.meta.url), mr.text); }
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

// 8. Mejoras para el agente
// 8.1 Tarifas
x = await tool("configurar_tarifa", { tipo: "naviera", nombre: "MSC", dias_libres: 7, tarifa_dia: 90 }); assert.equal(x.isError, false); assert.match(x.content[0].text, /Tarifa guardada/); ok("configurar tarifa de naviera");
x = await tool("configurar_tarifa", { tipo: "deposito", nombre: "Contecon", dias_libres: 3, tarifa_dia: 25 }); assert.equal(x.isError, false); ok("configurar tarifa de depósito");
x = await tool("configurar_tarifa", { tipo: "naviera", nombre: "msc", dias_libres: 10, tarifa_dia: 80 }); assert.match(x.content[0].text, /actualizada/); ok("tarifa sin distinguir mayúsculas se actualiza");
x = await tool("listar_tarifas", {}); assert.equal(x.structuredContent.total, 2); ok("listar tarifas");
{ const antes = (await tool("leer_despacho", { id: "D-002" })).structuredContent.despacho; x = await tool("configurar_tarifa", { tipo: "naviera", nombre: antes.naviera || "Naviera B", dias_libres: 99, tarifa_dia: 1 }); const despues = (await tool("leer_despacho", { id: "D-002" })).structuredContent.despacho; assert.equal(despues.costo_extra, antes.costo_extra); assert.equal(despues.dias_libres, antes.dias_libres); } ok("la tarifa no cambia despachos existentes");
x = await tool("guardar_despacho", { id: "T-100", importador: "Tarifa SA", naviera: "MSC" }); assert.equal(x.structuredContent.despacho.dias_libres, 10); assert.equal(x.structuredContent.despacho.tarifa_demoraje, 80); ok("despacho nuevo toma la tarifa de la naviera");
x = await tool("guardar_despacho", { id: "T-101", importador: "Tarifa SA", naviera: "MSC", dias_libres: 4 }); assert.equal(x.structuredContent.despacho.dias_libres, 4); assert.equal(x.structuredContent.despacho.tarifa_demoraje, 80); ok("lo indicado prevalece sobre la tarifa");

// 8.2 Corregir y anular eventos
x = await tool("leer_despacho", { id: "D-002" }); { const evs = x.structuredContent.despacho.eventos; assert.ok(evs.every((e) => Number.isInteger(e.id))); assert.match(x.content[0].text, /\| N° \| Fecha/); }
ok("leer_despacho muestra el N° de cada evento");
x = await tool("registrar_evento", { despacho_id: "T-100", paso: "arribo", fecha: d(3) });
x = await tool("registrar_evento", { despacho_id: "T-100", paso: "aforo", fecha: d(1), nota: "mal anotado" });
const evAforo = x.structuredContent.despacho.eventos.find((e) => e.paso === "aforo").id;
const evArribo = x.structuredContent.despacho.eventos.find((e) => e.paso === "arribo").id;
assert.equal(x.structuredContent.despacho.fecha_arribo, d(3));
x = await tool("corregir_evento", { despacho_id: "T-100", evento_id: evAforo, motivo: "no" }); assert.equal(x.isError, true); ok("corregir exige motivo");
x = await tool("corregir_evento", { despacho_id: "T-100", evento_id: evAforo, motivo: "Sin cambios" }); assert.equal(x.isError, true); ok("corregir sin cambios avisa");
x = await tool("corregir_evento", { despacho_id: "D-002", evento_id: evAforo, motivo: "otro despacho" }); assert.equal(x.isError, true); ok("no se corrige un evento de otro despacho");
x = await tool("corregir_evento", { despacho_id: "T-100", evento_id: evAforo, paso: "ingreso_deposito", nota: "Era ingreso al depósito", motivo: "Se anotó el paso equivocado" });
assert.equal(x.isError, false); assert.equal(x.structuredContent.despacho.paso_actual, "ingreso_deposito"); assert.match(x.content[0].text, /corregido/); ok("corregir evento recalcula el paso actual");
x = await tool("corregir_evento", { despacho_id: "T-100", evento_id: evArribo, fecha: d(5), motivo: "Fecha de arribo real según la naviera" });
assert.equal(x.structuredContent.despacho.fecha_arribo, d(5)); ok("corregir el arribo ajusta la fecha de arribo");
x = await tool("registrar_evento", { despacho_id: "T-100", paso: "devolucion_vacio", fecha: d(0) }); assert.equal(x.structuredContent.despacho.estado, "cerrado");
const evDev = x.structuredContent.despacho.eventos.find((e) => e.paso === "devolucion_vacio").id;
x = await tool("anular_evento", { despacho_id: "T-100", evento_id: evDev, motivo: "El vacío no se ha devuelto todavía" });
assert.equal(x.isError, false); assert.equal(x.structuredContent.despacho.estado, "activo"); assert.equal(x.structuredContent.despacho.paso_actual, "ingreso_deposito"); assert.ok(!x.structuredContent.despacho.eventos.some((e) => e.id === evDev)); ok("anular la devolución reabre el despacho");
{ const a = await DB.prepare("SELECT * FROM eventos_anulados WHERE id = ?").bind(evDev).first(); assert.equal(a.paso, "devolucion_vacio"); assert.equal(a.anulado_por, "admin"); assert.match(a.motivo, /no se ha devuelto/); } ok("el evento anulado queda guardado");
x = await tool("anular_evento", { despacho_id: "T-100", evento_id: evDev, motivo: "otra vez" }); assert.equal(x.isError, true); ok("anular dos veces avisa");

// 8.3 Historial de cambios
x = await tool("ver_cambios", { despacho_id: "T-100" }); { const acc = x.structuredContent.cambios.map((c) => c.accion); for (const a of ["crear_despacho", "registrar_evento", "corregir_evento", "anular_evento"]) assert.ok(acc.includes(a), a);
  const cor = x.structuredContent.cambios.find((c) => c.accion === "corregir_evento" && c.antes.paso === "aforo"); assert.equal(cor.despues.paso, "ingreso_deposito"); assert.equal(cor.usuario_nombre, "Administrador"); }
assert.match(x.content[0].text, /Historial de cambios · T-100/); ok("ver_cambios con antes, después y quién");

// 8.4 Carga desde Excel
const CSV = "despacho;importador;categoria_mercancia;naviera;contenedores;fecha_envio_documentos;fecha_arribo_buque;fecha_pago_tributos;canal_aforo;fecha_aforo;hubo_observacion_senae;dias_libres_naviera;tarifa_demoraje_dia;causa_principal_retraso;cobro_demoraje_total\n" +
  `X-001;Excel Uno SA;Repuestos;MSC;2;${d(10)};${d(6)};${d(5)};Físico;${d(2)};sí;;;Demora en aforo;120\n` +
  `X-002;Excel Dos SA;Textiles;Naviera Z;1;${d(4).split("-").reverse().join("/")};;;documental;;no;5;"75,5";;\n` +
  `X-003;;Sin importador;MSC;1;;;;;;;;;;\n` +
  `X-004;Mala Fecha;Algo;MSC;1;31/02/2026;;;;;;;;;\n`;
x = await tool("cargar_despachos", { csv: CSV, simular: true }); { const s = x.structuredContent; assert.equal(s.simulado, true); assert.equal(s.creados, 2); assert.equal(s.errores.length, 2); assert.ok(s.columnas_ignoradas.includes("cobro_demoraje_total")); }
assert.equal((await DB.prepare("SELECT COUNT(*) n FROM despachos WHERE id LIKE 'X-%'").first()).n, 0); assert.match(x.content[0].text, /Simulación/); ok("simular no guarda nada");
x = await tool("cargar_despachos", { csv: CSV }); { const s = x.structuredContent; assert.equal(s.creados, 2); assert.equal(s.eventos_nuevos, 6); assert.deepEqual(s.errores.map((e) => e.fila), [4, 5]); }
ok("carga desde CSV crea despachos y eventos");
x = await tool("leer_despacho", { id: "X-001" }); { const v = x.structuredContent.despacho; assert.equal(v.canal, "fisico"); assert.equal(v.fecha_arribo, d(6)); assert.equal(v.dias_libres, 10); assert.equal(v.tarifa_demoraje, 80); assert.equal(v.paso_actual, "observacion"); assert.equal(v.notas, "Demora en aforo"); assert.equal(v.eventos.length, 5); }
ok("fila de Excel: canal, arribo, tarifa de la naviera, observación y notas");
x = await tool("leer_despacho", { id: "X-002" }); { const v = x.structuredContent.despacho; assert.equal(v.tarifa_demoraje, 75.5); assert.equal(v.dias_libres, 5); assert.equal(v.eventos[0].fecha, d(4)); } ok("fechas DD/MM/AAAA y decimales con coma");
x = await tool("cargar_despachos", { csv: CSV }); assert.equal(x.structuredContent.eventos_nuevos, 0); assert.equal(x.structuredContent.eventos_ya_registrados, 6); ok("volver a cargar no duplica eventos");
x = await tool("cargar_despachos", { filas: [{ Despacho: "X-001", "Fecha devolución vacío": d(0) }] }); assert.equal(x.structuredContent.actualizados, 1);
assert.equal((await tool("leer_despacho", { id: "X-001" })).structuredContent.despacho.estado, "cerrado"); ok("filas como objetos con encabezados libres; la devolución cierra");
x = await tool("cargar_despachos", { filas: [] }); assert.equal(x.isError, true); ok("carga vacía avisa");
r = await call("/api/carga?simular=1", { method: "POST", headers: { Authorization: "Bearer " + KEY, "Content-Type": "text/csv" }, body: "despacho,importador\nX-900,Api SA\n" }); assert.equal(r.status, 200); assert.equal((await r.json()).creados, 1); ok("api de carga (simulación)");

// 8.5 Usuarios y roles
x = await tool("crear_usuario", { nombre: "Ana Operadora", rol: "operador" }); const ANA = x.structuredContent.clave; const anaId = x.structuredContent.usuario.id; assert.match(ANA, /^GLU-/); assert.match(x.content[0].text, /Se muestra solo esta vez/); ok("crear usuario operador");
x = await tool("crear_usuario", { nombre: "Luis Lector", rol: "lector" }); const LUIS = x.structuredContent.clave; const luisId = x.structuredContent.usuario.id; ok("crear usuario lector");
x = await tool("crear_usuario", { nombre: "Malo", rol: "admin" }); assert.equal(x.isError, true); ok("no se crean administradores");
x = await tool("listar_usuarios", {}); assert.equal(x.structuredContent.total, 2); ok("listar usuarios");
// Ana se conecta con su propia clave por OAuth
const conectar = async (clave) => {
  const v = b64u(randomBytes(32)); const ch = b64u(createHash("sha256").update(v).digest());
  const qq = new URLSearchParams({ response_type: "code", client_id: cli.client_id, redirect_uri: RED, state: "s", code_challenge: ch, code_challenge_method: "S256", scope: "galiart", resource: O + "/mcp" });
  const rr = await call("/authorize", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ ...Object.fromEntries(qq), clave, decision: "allow" }) });
  if (rr.status !== 302) return null;
  const cc = new URL(rr.headers.get("Location")).searchParams.get("code");
  return (await (await tok({ grant_type: "authorization_code", code: cc, redirect_uri: RED, client_id: cli.client_id, code_verifier: v })).json());
};
const tAna = await conectar(ANA); assert.match(tAna.access_token, /^gla_/); ok("usuario entra con su propia clave");
const toolCon = async (at, name, args) => (await (await call("/mcp", { method: "POST", headers: { Authorization: "Bearer " + at, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) })).json()).result;
x = await toolCon(tAna.access_token, "registrar_evento", { despacho_id: "X-002", paso: "dai_transmitida", fecha: d(1) }); assert.equal(x.isError, false); ok("operador registra eventos");
x = await toolCon(tAna.access_token, "crear_usuario", { nombre: "Otro" }); assert.equal(x.isError, true); assert.match(x.content[0].text, /administrador/); ok("operador no gestiona usuarios");
x = await tool("ver_cambios", { despacho_id: "X-002" }); assert.equal(x.structuredContent.cambios[0].usuario_nombre, "Ana Operadora"); ok("el cambio queda firmado por Ana");
const tLuis = await conectar(LUIS);
x = await toolCon(tLuis.access_token, "leer_despacho", { id: "X-002" }); assert.equal(x.isError, false); ok("lector consulta");
x = await toolCon(tLuis.access_token, "registrar_evento", { despacho_id: "X-002", paso: "aforo" }); assert.equal(x.isError, true); assert.match(x.content[0].text, /solo lectura/); ok("lector no puede registrar");
r = await call("/api/despachos/X-002/eventos", { method: "POST", headers: { Authorization: "Bearer " + LUIS, "Content-Type": "application/json" }, body: JSON.stringify({ paso: "aforo" }) }); assert.equal(r.status, 403); ok("api: lector bloqueado con su clave");
r = await call("/api/despachos/X-002", { headers: { Authorization: "Bearer " + ANA } }); assert.equal(r.status, 200); ok("api: operador con su clave");
x = await tool("desactivar_usuario", { id: anaId }); assert.equal(x.isError, false);
r = await call("/mcp", { method: "POST", headers: { Authorization: "Bearer " + tAna.access_token, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }) }); assert.equal(r.status, 401); ok("usuario desactivado pierde el acceso al instante");
r = await tok({ grant_type: "refresh_token", refresh_token: tAna.refresh_token, client_id: cli.client_id }); assert.equal(r.status, 400); ok("usuario desactivado no renueva sesión");
assert.equal(await conectar(ANA), null); ok("clave de usuario desactivado rechazada");
x = await tool("desactivar_usuario", { id: "admin" }); assert.equal(x.isError, true); ok("el administrador no se desactiva");
r = await call("/api/cambios?despacho=T-100", { headers: { Authorization: "Bearer " + KEY } }); assert.ok((await r.json()).total >= 4); ok("api de historial de cambios");

// 9. Memoria operativa
// La carga de Excel ya guardó la causa de X-001 como lección
{ const l = await DB.prepare("SELECT * FROM lecciones WHERE despacho_id = 'X-001'").all(); assert.equal(l.results.length, 1); assert.equal(l.results[0].categoria, "senae"); assert.equal(l.results[0].naviera, "MSC"); } ok("causa de retraso del Excel pasa a la memoria");
x = await tool("cargar_despachos", { csv: CSV }); assert.equal((await DB.prepare("SELECT COUNT(*) n FROM lecciones WHERE despacho_id = 'X-001'").first()).n, 1); ok("recargar el Excel no duplica la lección");
x = await tool("registrar_leccion", { despacho_id: "D-002", tipo: "observacion_senae", paso: "aforo", descripcion: "Factura comercial sin el detalle de modelos, SENAE observó en el aforo físico", accion_preventiva: "Pedir al importador la factura con modelos y cantidades antes de transmitir la DAI", impacto_usd: 240, dias_perdidos: 2 });
assert.equal(x.isError, false); assert.match(x.content[0].text, /Lección guardada/); assert.equal(x.structuredContent.leccion.categoria, "documentos"); assert.equal(x.structuredContent.leccion.naviera, (await DB.prepare("SELECT naviera FROM despachos WHERE id='D-002'").first()).naviera); ok("registrar lección toma los datos del despacho y deduce el área");
const lec1 = x.structuredContent.leccion.id;
x = await tool("registrar_leccion", { tipo: "falla", descripcion: "x" }); assert.equal(x.isError, true); ok("lección exige descripción");
x = await tool("registrar_leccion", { despacho_id: "NO-EXISTE", tipo: "falla", descripcion: "algo que falló" }); assert.equal(x.isError, true); ok("lección de despacho inexistente");
x = await tool("registrar_leccion", { tipo: "falla", paso: "aforo", descripcion: "Otra observación por factura incompleta en aforo" }); assert.match(x.content[0].text, /Falta la acción preventiva/); ok("pide la acción preventiva si falta");
// Un despacho nuevo del mismo importador recibe el aviso al crearse y al leerlo
const impD2 = (await DB.prepare("SELECT importador FROM despachos WHERE id='D-002'").first()).importador;
x = await tool("guardar_despacho", { id: "M-001", importador: impD2, naviera: "Naviera Q" }); assert.match(x.content[0].text, /Antecedentes de la memoria operativa/); assert.match(x.content[0].text, /factura con modelos/); ok("despacho nuevo avisa con los antecedentes");
x = await tool("leer_despacho", { id: "M-001" }); assert.ok(x.structuredContent.despacho.memoria.length >= 1); ok("leer_despacho trae los antecedentes");
x = await tool("leer_despacho", { id: "D-002" }); assert.match(x.content[0].text, /Lecciones de este despacho/); ok("leer_despacho muestra sus propias lecciones");
x = await tool("consultar_antecedentes", { importador: impD2 }); assert.ok(x.structuredContent.lecciones.length >= 1); assert.match(x.content[0].text, /Para no repetirlo/); assert.ok(x.structuredContent.historial.importador.despachos >= 2); ok("consultar antecedentes por importador");
x = await tool("consultar_antecedentes", { naviera: "MSC" }); assert.ok(x.structuredContent.historial.naviera.despachos >= 3); ok("historial medido de la naviera");
x = await tool("consultar_antecedentes", {}); assert.equal(x.isError, true); ok("antecedentes sin criterios avisa");
// Resumen por periodo
x = await tool("memoria_operativa", { periodo: "anio" }); { const m = x.structuredContent; assert.equal(m.vista, "memoria"); assert.ok(m.despachos_con_movimiento >= 5); assert.ok(m.pasos.length > 0); assert.ok(m.recomendaciones.length > 0); assert.ok(m.lecciones.some((l) => l.id === lec1)); assert.ok(m.causas.length > 0); }
assert.match(x.content[0].text, /## Memoria operativa · Año/); assert.match(x.content[0].text, /Dónde se va el tiempo/); assert.match(x.content[0].text, /Recomendaciones/); ok("memoria del año");
x = await tool("memoria_operativa", {}); assert.equal(x.structuredContent.periodo, "mes"); assert.ok(x.structuredContent.anterior); ok("memoria del mes con comparación");
x = await tool("memoria_operativa", { periodo: "semana", fecha: "2026-12-09" }); assert.equal(x.structuredContent.desde, "2026-12-07"); assert.equal(x.structuredContent.nombre, "Semana del 2026-12-07 al 2026-12-13"); ok("semana de lunes a domingo");
x = await tool("memoria_operativa", { periodo: "mes", fecha: "2026-02" }); assert.equal(x.structuredContent.hasta, "2026-02-28"); ok("mes indicado AAAA-MM");
x = await tool("memoria_operativa", { periodo: "dia", fecha: "2001-01-01" }); assert.equal(x.structuredContent.despachos_con_movimiento, 0); assert.match(x.content[0].text, /No hubo movimiento/); ok("periodo sin movimiento");
x = await tool("memoria_operativa", { periodo: "todo" }); assert.equal(x.structuredContent.anterior, null); ok("todo el historial");
// Permisos y archivo
x = await toolCon(tLuis.access_token, "registrar_leccion", { tipo: "falla", descripcion: "intento del lector" }); assert.equal(x.isError, true); ok("lector no guarda lecciones");
x = await toolCon(tLuis.access_token, "memoria_operativa", { periodo: "anio" }); assert.equal(x.isError, false); ok("lector consulta la memoria");
x = await tool("archivar_leccion", { id: lec1, motivo: "El importador ya envía la factura completa" }); assert.equal(x.isError, false);
x = await tool("consultar_antecedentes", { importador: impD2 }); assert.ok(!x.structuredContent.lecciones.some((l) => l.id === lec1)); ok("lección archivada deja de recomendarse");
x = await tool("ver_cambios", { despacho_id: "D-002" }); assert.ok(x.structuredContent.cambios.some((c) => c.accion === "archivar_leccion")); ok("archivar queda en el historial");
{ const lt = (await rpc("tools/list")).result.tools; assert.equal(lt.find((t) => t.name === "memoria_operativa")._meta.ui.resourceUri, "ui://galiart/reporte-v11"); } ok("memoria operativa con tarjeta");
r = await call("/api/memoria?periodo=anio", { headers: { Authorization: "Bearer " + KEY } }); assert.equal(r.status, 200); assert.equal((await r.json()).vista, "memoria"); ok("api de memoria operativa");

console.log(`\n${pass} pruebas superadas`);
