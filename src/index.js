// Galiart · Worker: aplicación, API y servidor MCP (Streamable HTTP, JSON-RPC 2.0)
import { handleOAuth, verifyBearer, unauthorized, json, corsPreflight, sha256hex } from "./oauth.js";
import { UI_URI, UI_MIME, UI_CSP, MODULOS, buildUiHtml, uiResource } from "./app-ui.js";

const SERVER_INFO = { name: "galiart", title: "Galiart", version: "1.0.0" };
const PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const INSTRUCTIONS =
  "Galiart registra y sigue despachos de importación de una agencia de aduanas en Ecuador. " +
  "Usa guardar_despacho para crear o actualizar un despacho, registrar_evento para anotar el avance de un paso, " +
  "listar_despachos y buscar_despachos para encontrarlos, leer_despacho para ver el detalle con sus eventos y su costo, " +
  "resumen_hoy para saber qué despachos están por pasarse o ya se pasaron de los días libres y cuánto cuestan, " +
  "abrir_galiart para mostrar el sistema Galiart dentro del chat, y ver_seguimiento_3d para ver el mapa 3D del recorrido de un despacho. " +
  "Las fechas van en formato AAAA-MM-DD. Los montos están en dólares.";

const PASOS = [
  "documentos", "clasificacion", "control_previo", "manifiesto", "dai_transmitida", "liquidacion", "tributos_pagados",
  "canal_asignado", "arribo", "ingreso_deposito", "carta_salida", "posicionamiento", "aforo", "observacion",
  "salida_autorizada", "turno_retiro", "retiro", "transporte", "entrega", "devolucion_vacio",
];
const CANALES = ["automatico", "documental", "fisico"];

// ---------- utilidades ----------
const nowIso = () => new Date().toISOString();
// Fecha de hoy en Ecuador (America/Guayaquil, UTC-5, sin horario de verano)
const hoy = () => new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);
const isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + "T00:00:00Z"));
const dias = (a, b) => Math.floor((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);
const str = (v, max = 500) => (v == null ? null : String(v).trim().slice(0, max) || null);

class ToolError extends Error {}

function costo(d, finRef) {
  if (!d.fecha_arribo) return { dias_transcurridos: null, dias_libres_restantes: null, dias_excedidos: 0, costo_extra: 0 };
  const fin = finRef || hoy();
  const t = Math.max(0, dias(d.fecha_arribo, fin));
  const libres = Number(d.dias_libres) || 0;
  const exc = Math.max(0, t - libres);
  return {
    dias_transcurridos: t,
    dias_libres_restantes: libres - t,
    dias_excedidos: exc,
    costo_extra: Math.round(exc * (Number(d.tarifa_demoraje) || 0) * (Number(d.contenedores) || 1) * 100) / 100,
  };
}

async function fechaCierre(env, id) {
  const r = await env.DB.prepare("SELECT fecha FROM eventos WHERE despacho_id = ? AND paso = 'devolucion_vacio' ORDER BY fecha DESC LIMIT 1")
    .bind(id)
    .first();
  return r ? r.fecha : null;
}

async function conCosto(env, d) {
  const fin = d.estado === "cerrado" ? (await fechaCierre(env, d.id)) || d.actualizado.slice(0, 10) : null;
  return { ...d, ...costo(d, fin) };
}

// ---------- herramientas ----------
const TOOLS = [
  {
    name: "guardar_despacho",
    title: "Guardar despacho",
    description:
      "Crea un despacho de importación o actualiza uno existente (por su código). Solo se cambian los campos que envíes.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "Código del despacho, por ejemplo D-2026-014. Si no existe, se crea." },
        importador: { type: "string", description: "Nombre del importador (obligatorio al crear)" },
        mercancia: { type: "string", description: "Descripción corta de la mercancía" },
        naviera: { type: "string" },
        contenedores: { type: "integer", minimum: 1 },
        fecha_arribo: { type: "string", description: "Fecha de arribo del buque, AAAA-MM-DD" },
        dias_libres: { type: "integer", minimum: 0, description: "Días libres de la naviera" },
        tarifa_demoraje: { type: "number", minimum: 0, description: "Dólares por contenedor por día de demoraje" },
        canal: { type: "string", enum: CANALES, description: "Canal de aforo" },
        paso_actual: { type: "string", enum: PASOS },
        estado: { type: "string", enum: ["activo", "cerrado"] },
        responsable: { type: "string" },
        notas: { type: "string" },
      },
      required: ["id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
  },
  {
    name: "registrar_evento",
    title: "Registrar evento",
    description: "Anota que un paso del despacho ocurrió en una fecha y actualiza su paso actual. El paso devolucion_vacio cierra el despacho.",
    inputSchema: {
      type: "object",
      properties: {
        despacho_id: { type: "string" },
        paso: { type: "string", enum: PASOS },
        fecha: { type: "string", description: "AAAA-MM-DD; por defecto hoy" },
        nota: { type: "string" },
      },
      required: ["despacho_id", "paso"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  },
  {
    name: "listar_despachos",
    title: "Listar despachos",
    description: "Lista despachos con su costo y días libres restantes. Filtra por estado, naviera o responsable.",
    inputSchema: {
      type: "object",
      properties: {
        estado: { type: "string", enum: ["activo", "cerrado", "todos"], default: "activo" },
        naviera: { type: "string" },
        responsable: { type: "string" },
        limite: { type: "integer", minimum: 1, maximum: 200, default: 50 },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "buscar_despachos",
    title: "Buscar despachos",
    description: "Busca texto en código, importador, mercancía, naviera, responsable, notas y notas de eventos.",
    inputSchema: {
      type: "object",
      properties: { texto: { type: "string", minLength: 1 }, limite: { type: "integer", minimum: 1, maximum: 100, default: 20 } },
      required: ["texto"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "leer_despacho",
    title: "Leer despacho",
    description: "Devuelve el detalle de un despacho, sus eventos en orden y el cálculo de días libres y costo extra.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" } },
      required: ["id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "resumen_hoy",
    title: "Qué resolver hoy",
    description:
      "Lista los despachos activos que ya se pasaron de los días libres o les quedan pocos, ordenados por dinero en riesgo.",
    inputSchema: {
      type: "object",
      properties: { umbral_dias: { type: "integer", minimum: 0, maximum: 30, default: 2, description: "Avisar si quedan estos días libres o menos" } },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "abrir_galiart",
    title: "Abrir Galiart",
    description:
      "Muestra el sistema Galiart dentro del chat (panel, despachos, seguimiento 3D, flujo de trabajo, llegadas, reportes) y da el enlace para abrirlo en el navegador. Usa modulo para abrir una sección concreta.",
    inputSchema: {
      type: "object",
      properties: { modulo: { type: "string", enum: MODULOS, default: "hoy", description: "Sección que se abre primero" } },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    _meta: { ui: { resourceUri: UI_URI }, "ui/resourceUri": UI_URI },
  },
  {
    name: "ver_seguimiento_3d",
    title: "Ver seguimiento 3D",
    description:
      "Muestra dentro del chat el mapa 3D del recorrido de un despacho (barco, puerto, depósito, aforo, camión y devolución del vacío). Acepta el código de un despacho registrado en Galiart o un despacho de demostración (D-01 a D-18).",
    inputSchema: {
      type: "object",
      properties: { despacho: { type: "string", description: "Código del despacho. Si se omite, muestra el primero de la demostración." } },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    _meta: { ui: { resourceUri: UI_URI }, "ui/resourceUri": UI_URI },
  },
];

async function leer(env, id) {
  const d = await env.DB.prepare("SELECT * FROM despachos WHERE id = ?").bind(id).first();
  if (!d) throw new ToolError(`No existe el despacho ${id}`);
  const ev = await env.DB.prepare("SELECT paso, fecha, nota, creado FROM eventos WHERE despacho_id = ? ORDER BY fecha, id").bind(id).all();
  return { ...(await conCosto(env, d)), eventos: ev.results || [] };
}

const HANDLERS = {
  async guardar_despacho(env, a) {
    const id = str(a.id, 60);
    if (!id) throw new ToolError("Falta id");
    const campos = {};
    for (const k of ["importador", "mercancia", "naviera", "responsable"]) if (a[k] !== undefined) campos[k] = str(a[k], 200);
    if (a.notas !== undefined) campos.notas = str(a.notas, 4000);
    if (a.contenedores !== undefined) {
      const n = Number(a.contenedores);
      if (!Number.isInteger(n) || n < 1) throw new ToolError("contenedores debe ser un entero mayor que 0");
      campos.contenedores = n;
    }
    if (a.dias_libres !== undefined) {
      const n = Number(a.dias_libres);
      if (!Number.isInteger(n) || n < 0) throw new ToolError("dias_libres debe ser un entero de 0 o más");
      campos.dias_libres = n;
    }
    if (a.tarifa_demoraje !== undefined) {
      const n = Number(a.tarifa_demoraje);
      if (!(n >= 0)) throw new ToolError("tarifa_demoraje debe ser 0 o más");
      campos.tarifa_demoraje = n;
    }
    if (a.fecha_arribo !== undefined) {
      if (a.fecha_arribo !== null && !isDate(a.fecha_arribo)) throw new ToolError("fecha_arribo debe ser AAAA-MM-DD");
      campos.fecha_arribo = a.fecha_arribo;
    }
    if (a.canal !== undefined) {
      if (!CANALES.includes(a.canal)) throw new ToolError("canal no válido");
      campos.canal = a.canal;
    }
    if (a.paso_actual !== undefined) {
      if (!PASOS.includes(a.paso_actual)) throw new ToolError("paso_actual no válido");
      campos.paso_actual = a.paso_actual;
    }
    if (a.estado !== undefined) {
      if (!["activo", "cerrado"].includes(a.estado)) throw new ToolError("estado no válido");
      campos.estado = a.estado;
    }
    const existe = await env.DB.prepare("SELECT id FROM despachos WHERE id = ?").bind(id).first();
    const t = nowIso();
    if (!existe) {
      if (!campos.importador) throw new ToolError("Para crear un despacho falta importador");
      const row = { id, contenedores: 1, dias_libres: 0, tarifa_demoraje: 0, estado: "activo", ...campos, creado: t, actualizado: t };
      const ks = Object.keys(row);
      await env.DB.prepare(`INSERT INTO despachos (${ks.join(",")}) VALUES (${ks.map(() => "?").join(",")})`)
        .bind(...ks.map((k) => row[k] ?? null))
        .run();
    } else {
      if (campos.importador === null) throw new ToolError("importador no puede quedar vacío");
      const ks = Object.keys(campos);
      if (ks.length) {
        await env.DB.prepare(`UPDATE despachos SET ${ks.map((k) => k + " = ?").join(", ")}, actualizado = ? WHERE id = ?`)
          .bind(...ks.map((k) => campos[k]), t, id)
          .run();
      }
    }
    return { accion: existe ? "actualizado" : "creado", despacho: await leer(env, id) };
  },

  async registrar_evento(env, a) {
    const id = str(a.despacho_id, 60);
    if (!PASOS.includes(a.paso)) throw new ToolError("paso no válido");
    const fecha = a.fecha ?? hoy();
    if (!isDate(fecha)) throw new ToolError("fecha debe ser AAAA-MM-DD");
    const d = await env.DB.prepare("SELECT id FROM despachos WHERE id = ?").bind(id).first();
    if (!d) throw new ToolError(`No existe el despacho ${id}`);
    const t = nowIso();
    const stmts = [
      env.DB.prepare("INSERT INTO eventos (despacho_id, paso, fecha, nota, creado) VALUES (?, ?, ?, ?, ?)").bind(id, a.paso, fecha, str(a.nota, 2000), t),
      env.DB.prepare("UPDATE despachos SET paso_actual = ?, actualizado = ? WHERE id = ?").bind(a.paso, t, id),
    ];
    if (a.paso === "arribo") stmts.push(env.DB.prepare("UPDATE despachos SET fecha_arribo = ? WHERE id = ? AND fecha_arribo IS NULL").bind(fecha, id));
    if (a.paso === "devolucion_vacio") stmts.push(env.DB.prepare("UPDATE despachos SET estado = 'cerrado' WHERE id = ?").bind(id));
    await env.DB.batch(stmts);
    return { registrado: { despacho_id: id, paso: a.paso, fecha }, despacho: await leer(env, id) };
  },

  async listar_despachos(env, a) {
    const where = [];
    const bind = [];
    const estado = a.estado || "activo";
    if (estado !== "todos") (where.push("estado = ?"), bind.push(estado));
    if (a.naviera) (where.push("naviera LIKE ?"), bind.push(`%${a.naviera}%`));
    if (a.responsable) (where.push("responsable LIKE ?"), bind.push(`%${a.responsable}%`));
    const lim = Math.min(200, Math.max(1, Number(a.limite) || 50));
    const r = await env.DB.prepare(
      `SELECT * FROM despachos ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY actualizado DESC LIMIT ?`
    )
      .bind(...bind, lim)
      .all();
    const items = await Promise.all((r.results || []).map((d) => conCosto(env, d)));
    return { total: items.length, despachos: items };
  },

  async buscar_despachos(env, a) {
    const q = str(a.texto, 200);
    if (!q) throw new ToolError("Falta texto");
    const like = `%${q}%`;
    const lim = Math.min(100, Math.max(1, Number(a.limite) || 20));
    const r = await env.DB.prepare(
      `SELECT DISTINCT d.* FROM despachos d LEFT JOIN eventos e ON e.despacho_id = d.id
       WHERE d.id LIKE ?1 OR d.importador LIKE ?1 OR d.mercancia LIKE ?1 OR d.naviera LIKE ?1
          OR d.responsable LIKE ?1 OR d.notas LIKE ?1 OR e.nota LIKE ?1
       ORDER BY d.actualizado DESC LIMIT ?2`
    )
      .bind(like, lim)
      .all();
    const items = await Promise.all((r.results || []).map((d) => conCosto(env, d)));
    return { texto: q, total: items.length, despachos: items };
  },

  async leer_despacho(env, a) {
    return leer(env, str(a.id, 60));
  },

  async abrir_galiart(env, a, ctx) {
    const modulo = MODULOS.includes(a.modulo) ? a.modulo : "hoy";
    const url = `${ctx.origin}/#${modulo}`;
    return { modulo, url, titulo: "Galiart · " + modulo, mensaje: `Galiart abierto en el módulo ${modulo}. También se puede abrir en el navegador: ${url}` };
  },

  async ver_seguimiento_3d(env, a, ctx) {
    const code = str(a.despacho, 60);
    const out = { modulo: "seguimiento", url: `${ctx.origin}/#seguimiento`, titulo: "Seguimiento 3D" };
    if (!code) return { ...out, demo: "D-01", mensaje: "Mapa 3D abierto con el despacho de demostración D-01." };
    const demo = code.toUpperCase().match(/^D-?(\d{1,2})$/);
    if (demo && Number(demo[1]) >= 1 && Number(demo[1]) <= 18) {
      const c = "D-" + String(Number(demo[1])).padStart(2, "0");
      const real = await env.DB.prepare("SELECT id FROM despachos WHERE id = ?").bind(code).first();
      if (!real) return { ...out, demo: c, titulo: "Seguimiento 3D · " + c, mensaje: `Mapa 3D del despacho de demostración ${c}.` };
    }
    const d = await env.DB.prepare("SELECT * FROM despachos WHERE id = ?").bind(code).first();
    if (!d) throw new ToolError(`No existe el despacho ${code}. Usa listar_despachos o un código de demostración D-01 a D-18.`);
    const r = await conCosto(env, d);
    return {
      ...out,
      titulo: "Seguimiento 3D · " + r.id,
      real: { id: r.id, importador: r.importador, naviera: r.naviera, paso_actual: r.paso_actual, dias_libres_restantes: r.dias_libres_restantes, costo_extra: r.costo_extra, estado: r.estado },
      mensaje: `Despacho ${r.id}: paso actual ${r.paso_actual || "sin registrar"}. El mapa 3D muestra el recorrido de referencia; los datos reales van en la franja superior.`,
    };
  },

  async resumen_hoy(env, a) {
    const umbral = Number.isInteger(a.umbral_dias) ? a.umbral_dias : 2;
    const r = await env.DB.prepare("SELECT * FROM despachos WHERE estado = 'activo' AND fecha_arribo IS NOT NULL").all();
    const items = (r.results || []).map((d) => ({ ...d, ...costo(d) }));
    const enRiesgo = items
      .filter((d) => d.dias_libres_restantes <= umbral)
      .map((d) => ({
        id: d.id,
        importador: d.importador,
        naviera: d.naviera,
        paso_actual: d.paso_actual,
        responsable: d.responsable,
        dias_libres_restantes: d.dias_libres_restantes,
        costo_extra_actual: d.costo_extra,
        costo_por_dia: Math.round((Number(d.tarifa_demoraje) || 0) * (Number(d.contenedores) || 1) * 100) / 100,
        situacion: d.dias_libres_restantes < 0 ? "ya excedido" : d.dias_libres_restantes === 0 ? "último día libre" : "por vencer",
      }))
      .sort((x, y) => y.costo_extra_actual - x.costo_extra_actual || x.dias_libres_restantes - y.dias_libres_restantes || y.costo_por_dia - x.costo_por_dia);
    return {
      fecha: hoy(),
      activos: items.length,
      en_riesgo: enRiesgo.length,
      costo_extra_total: Math.round(enRiesgo.reduce((s, d) => s + d.costo_extra_actual, 0) * 100) / 100,
      despachos: enRiesgo,
    };
  },
};

// ---------- MCP (JSON-RPC 2.0) ----------
const rpcResult = (id, result) => ({ jsonrpc: "2.0", id, result });
const rpcError = (id, code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

async function handleRpc(env, msg, origin) {
  const ctx = { origin };
  if (!msg || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") return rpcError(msg?.id, -32600, "Solicitud no válida");
  const isNotification = msg.id === undefined || msg.id === null;
  const { method, params = {} } = msg;

  if (isNotification) return null; // notifications/initialized, cancelled, etc.

  switch (method) {
    case "initialize": {
      const v = PROTOCOLS.includes(params.protocolVersion) ? params.protocolVersion : PROTOCOLS[0];
      return rpcResult(msg.id, {
        protocolVersion: v,
        capabilities: { tools: { listChanged: false }, resources: { listChanged: false } },
        serverInfo: {
          ...SERVER_INFO,
          websiteUrl: origin + "/",
          icons: [
            { src: origin + "/icon-512.png", mimeType: "image/png", sizes: ["512x512"] },
            { src: origin + "/icon-192.png", mimeType: "image/png", sizes: ["192x192"] },
            { src: origin + "/icon.svg", mimeType: "image/svg+xml", sizes: ["any"] },
          ],
        },
        instructions: INSTRUCTIONS,
      });
    }
    case "ping":
      return rpcResult(msg.id, {});
    case "tools/list":
      return rpcResult(msg.id, { tools: TOOLS });
    case "tools/call": {
      const h = HANDLERS[params.name];
      if (!h) return rpcError(msg.id, -32602, `Herramienta desconocida: ${params.name}`);
      try {
        const data = await h(env, params.arguments || {}, ctx);
        return rpcResult(msg.id, { content: [{ type: "text", text: JSON.stringify(data, null, 2) }], structuredContent: data, isError: false });
      } catch (e) {
        const text = e instanceof ToolError ? e.message : "Error interno de Galiart";
        if (!(e instanceof ToolError)) console.error(e);
        return rpcResult(msg.id, { content: [{ type: "text", text }], isError: true });
      }
    }
    case "resources/list":
      return rpcResult(msg.id, { resources: [uiResource(origin)] });
    case "resources/templates/list":
      return rpcResult(msg.id, { resourceTemplates: [] });
    case "resources/read": {
      if (params.uri !== UI_URI) return rpcError(msg.id, -32002, `Recurso no encontrado: ${params.uri}`);
      const text = await buildUiHtml(env, origin);
      return rpcResult(msg.id, { contents: [{ uri: UI_URI, mimeType: UI_MIME, text, _meta: { ui: { csp: UI_CSP, prefersBorder: true } } }] });
    }
    case "prompts/list":
      return rpcResult(msg.id, { prompts: [] });
    default:
      return rpcError(msg.id, -32601, `Método no soportado: ${method}`);
  }
}

async function handleMcp(req, env, origin) {
  if (req.method === "OPTIONS") return corsPreflight();
  const auth = await verifyBearer(req, env);
  if (!auth) return unauthorized(origin);
  if (req.method === "GET") return json({ error: "Este servidor no abre flujos SSE; usa POST" }, 405, { Allow: "POST" });
  if (req.method === "DELETE") return new Response(null, { status: 204 });
  if (req.method !== "POST") return json(rpcError(null, -32600, "Método HTTP no permitido"), 405);

  let body;
  try {
    body = await req.json();
  } catch {
    return json(rpcError(null, -32700, "JSON no válido"), 400);
  }
  if (Array.isArray(body)) {
    if (!body.length) return json(rpcError(null, -32600, "Lote vacío"), 400);
    const out = (await Promise.all(body.map((m) => handleRpc(env, m, origin)))).filter(Boolean);
    return out.length ? json(out) : new Response(null, { status: 202 });
  }
  const out = await handleRpc(env, body, origin);
  return out ? json(out) : new Response(null, { status: 202 });
}

// ---------- API REST (clave de acceso o token OAuth) ----------
async function apiAuth(req, env) {
  if (await verifyBearer(req, env)) return true;
  const m = (req.headers.get("Authorization") || "").match(/^Bearer\s+(.+)$/i);
  if (!m) return false;
  const row = await env.DB.prepare("SELECT valor FROM config WHERE clave = 'access_key_sha256'").first();
  return !!row && (await sha256hex(m[1].trim())) === row.valor;
}

async function handleApi(req, env, url) {
  if (req.method === "OPTIONS") return corsPreflight();
  const path = url.pathname.replace(/\/+$/, "");
  if (path === "/api/salud") return json({ ok: true, servicio: "Galiart", fecha: hoy() });
  if (!(await apiAuth(req, env))) return unauthorized(url.origin, "Usa Authorization: Bearer <clave de acceso>");

  try {
    if (path === "/api/despachos" && req.method === "GET") {
      const q = url.searchParams.get("q");
      return json(
        q
          ? await HANDLERS.buscar_despachos(env, { texto: q, limite: Number(url.searchParams.get("limite")) || 20 })
          : await HANDLERS.listar_despachos(env, Object.fromEntries(url.searchParams))
      );
    }
    if (path === "/api/despachos" && req.method === "POST") return json(await HANDLERS.guardar_despacho(env, await req.json()));
    if (path === "/api/hoy" && req.method === "GET") return json(await HANDLERS.resumen_hoy(env, {}));
    const m = path.match(/^\/api\/despachos\/([^/]+)(\/eventos)?$/);
    if (m) {
      const id = decodeURIComponent(m[1]);
      if (!m[2] && req.method === "GET") return json(await HANDLERS.leer_despacho(env, { id }));
      if (!m[2] && (req.method === "PUT" || req.method === "PATCH"))
        return json(await HANDLERS.guardar_despacho(env, { ...(await req.json()), id }));
      if (m[2] && req.method === "POST") return json(await HANDLERS.registrar_evento(env, { ...(await req.json()), despacho_id: id }));
    }
    return json({ error: "Ruta no encontrada" }, 404);
  } catch (e) {
    if (e instanceof ToolError) return json({ error: e.message }, 400);
    if (e instanceof SyntaxError) return json({ error: "JSON no válido" }, 400);
    console.error(e);
    return json({ error: "Error interno" }, 500);
  }
}

// ---------- entrada ----------
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const path = url.pathname;
    try {
      const o = await handleOAuth(req, env, url);
      if (o) return o;
      if (path === "/mcp" || path.startsWith("/mcp/")) return handleMcp(req, env, url.origin);
      if (path === "/api" || path.startsWith("/api/")) return handleApi(req, env, url);
      return env.ASSETS ? env.ASSETS.fetch(req) : new Response("No encontrado", { status: 404 });
    } catch (e) {
      console.error(e);
      return json({ error: "Error interno" }, 500);
    }
  },
};

export { TOOLS, HANDLERS, SERVER_INFO };
