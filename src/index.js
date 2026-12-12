// Galiart · Worker: aplicación, API y servidor MCP (Streamable HTTP, JSON-RPC 2.0)
import { handleOAuth, verifyBearer, unauthorized, json, corsPreflight, ADMIN, resolverClave, usuarioPorId } from "./oauth.js";
import { crearAgente, permiso, auditoria, tarifaDe } from "./agente.js";
import { crearMemoria, mdAvisos } from "./memoria.js";
import { UI_URI, MAPA_URI, UI_MIME, UI_CSP, MODULOS, DESTINOS, buildUiHtml, uiResource, mapaResource } from "./app-ui.js";
import { presentar, VISTA, usd, PASO_NOMBRE } from "./formato.js";
import { REPORTE_URI, REPORTE_CSP, reporteHtml } from "./reporte-ui.js";

const SERVER_INFO = { name: "galiart", title: "Galiart", version: "1.0.0" };
const PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const INSTRUCTIONS =
  "Galiart registra y sigue despachos de importación de una agencia de aduanas en Ecuador. " +
  "Cómo elegir: para un resumen, balance o cómo va la situación usa resumen_general; para lo urgente o qué resolver hoy, resumen_hoy; " +
  "para un despacho concreto, leer_despacho; para listas con filtros, listar_despachos; para buscar un dato suelto, buscar_despachos; " +
  "para crear un despacho o corregir sus datos, guardar_despacho; para anotar que un paso ocurrió, registrar_evento. " +
  "Memoria operativa: para cómo estuvo el día, la semana, el mes o el año, dónde se pierde tiempo en el flujo y qué errores se repiten, memoria_operativa; para guardar qué falló (o qué funcionó) en un despacho, su causa y qué hacer la próxima vez, registrar_leccion; para qué cuidar en un despacho, importador o naviera según lo que ya pasó, consultar_antecedentes. Cuando un despacho se cierre con costo extra, tenga una observación de SENAE o el usuario cuente un problema, propón guardar la lección y pregunta la acción preventiva. Si leer_despacho trae antecedentes de la memoria, menciónalos como advertencia. " +
  "Para cargar varios despachos desde un Excel o CSV, cargar_despachos (primero con simular=true y guarda solo si el usuario confirma); para arreglar un evento mal anotado, corregir_evento o anular_evento (siempre con motivo, el N° sale en leer_despacho); para saber quién hizo qué, ver_cambios; para días libres y tarifas de navieras o depósitos, configurar_tarifa y listar_tarifas; para el equipo, crear_usuario, listar_usuarios y desactivar_usuario (solo administrador). " +
  "Las herramientas de texto ya devuelven sus resultados con títulos y tablas, y muestran una tarjeta con gráficas; presenta la respuesta de forma profesional y estructurada (título, cifras clave, tabla y una conclusión con la acción recomendada) y, si ayuda, agrega un gráfico con los datos devueltos. Usa abrir_galiart o ver_seguimiento_3d solo si el usuario pide explícitamente abrir o ver la interfaz, una pantalla o el mapa 3D; " +
  "nunca para responder preguntas, porque la interfaz muestra datos de demostración. " +
  "Las fechas van en formato AAAA-MM-DD y los montos en dólares.";

const PASOS = [
  "documentos", "clasificacion", "control_previo", "manifiesto", "dai_transmitida", "liquidacion", "tributos_pagados",
  "canal_asignado", "arribo", "ingreso_deposito", "carta_salida", "posicionamiento", "aforo", "observacion",
  "salida_autorizada", "turno_retiro", "retiro", "transporte", "entrega", "devolucion_vacio",
];
const CANALES = ["automatico", "documental", "fisico"];
const DESTINOS_WEB = ["panel_claude", "navegador"];

// ---------- utilidades ----------
const nowIso = () => new Date().toISOString();
// Fecha de hoy en Ecuador (America/Guayaquil, UTC-5, sin horario de verano)
const hoy = () => new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);
const isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + "T00:00:00Z"));
const dias = (a, b) => Math.floor((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);
const likeEsc = (t) => String(t).replace(/[\\%_]/g, (c) => "\\" + c);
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

const SEL = "d.*, (SELECT e.fecha FROM eventos e WHERE e.despacho_id = d.id AND e.paso = 'devolucion_vacio' ORDER BY e.fecha DESC LIMIT 1) AS fecha_cierre";

async function conCosto(env, d) {
  const cierre = d.estado === "cerrado" ? (d.fecha_cierre !== undefined ? d.fecha_cierre : await fechaCierre(env, d.id)) : null;
  const fin = d.estado === "cerrado" ? cierre || String(d.actualizado).slice(0, 10) : null;
  return { ...d, ...costo(d, fin) };
}

// ---------- herramientas ----------
const TOOLS = [
  {
    name: "guardar_despacho",
    title: "Guardar despacho",
    description:
      "Crea un despacho nuevo o corrige sus datos fijos (importador, mercancía, naviera, contenedores, fecha de arribo, días libres, tarifa, canal, responsable, notas). Solo cambia los campos enviados. No la uses para anotar que un paso ocurrió: para eso usa registrar_evento.",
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
        estado: { type: "string", enum: ["activo", "cerrado"] },
        responsable: { type: "string" },
        notas: { type: "string" },
      },
      required: ["id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    _meta: { ui: { resourceUri: REPORTE_URI }, "ui/resourceUri": REPORTE_URI },
  },
  {
    name: "registrar_evento",
    title: "Registrar evento",
    description:
      "Anota que un paso del proceso ocurrió en una fecha (por ejemplo: pagó tributos, se hizo el aforo, se retiró el contenedor) y mueve el despacho a ese paso. El paso devolucion_vacio cierra el despacho. Úsala para todo avance del proceso.",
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
    _meta: { ui: { resourceUri: REPORTE_URI }, "ui/resourceUri": REPORTE_URI },
  },
  {
    name: "listar_despachos",
    title: "Listar despachos",
    description:
      "Devuelve en texto la lista de despachos con su paso, días libres restantes y costo extra. Filtra por estado, naviera o responsable. Úsala cuando pidan \"qué despachos hay\", \"los de Naviera B\" o \"los de Ana\". Muestra una tarjeta visual con los datos reales; no abre la interfaz del sistema.",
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
    _meta: { ui: { resourceUri: REPORTE_URI }, "ui/resourceUri": REPORTE_URI },
  },
  {
    name: "buscar_despachos",
    title: "Buscar despachos",
    description:
      "Busca una palabra o frase dentro de los despachos (código, importador, mercancía, naviera, responsable, notas y notas de los eventos). Úsala cuando el usuario recuerde un dato suelto, por ejemplo \"el del certificado de origen\". Muestra una tarjeta visual con los datos reales; no abre la interfaz del sistema.",
    inputSchema: {
      type: "object",
      properties: { texto: { type: "string", minLength: 1 }, limite: { type: "integer", minimum: 1, maximum: 100, default: 20 } },
      required: ["texto"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    _meta: { ui: { resourceUri: REPORTE_URI }, "ui/resourceUri": REPORTE_URI },
  },
  {
    name: "leer_despacho",
    title: "Leer despacho",
    description:
      "Devuelve en texto el detalle de UN despacho: datos, historial de pasos con fechas, días transcurridos, días libres restantes y costo extra. Úsala cuando pregunten cómo va un despacho concreto. Muestra una tarjeta visual con los datos reales; no abre la interfaz del sistema.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" } },
      required: ["id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    _meta: { ui: { resourceUri: REPORTE_URI }, "ui/resourceUri": REPORTE_URI },
  },
  {
    name: "resumen_general",
    title: "Resumen general",
    description:
      "Devuelve en texto el panorama completo de los despachos registrados: cuántos activos y cerrados, cuántos excedidos o por vencer, costo extra acumulado, y el reparto por paso, naviera y responsable. Úsala cuando pidan un resumen, cómo va la situación, un reporte, un balance o cifras generales. Es la herramienta por defecto para cualquier resumen. Muestra una tarjeta visual con los datos reales; no abre la interfaz del sistema.",
    inputSchema: {
      type: "object",
      properties: { umbral_dias: { type: "integer", minimum: 0, maximum: 30, default: 2, description: "Cuenta como por vencer si quedan estos días libres o menos" } },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    _meta: { ui: { resourceUri: REPORTE_URI }, "ui/resourceUri": REPORTE_URI },
  },
  {
    name: "resumen_hoy",
    title: "Qué resolver hoy",
    description:
      "Devuelve en texto las alertas del día: los despachos activos que ya se pasaron de los días libres o están por pasarse, ordenados por dinero en riesgo, con responsable. Úsala para \"qué tengo que resolver hoy\", \"qué está en riesgo\" o \"qué urge\". Muestra una tarjeta visual con los datos reales; no abre la interfaz del sistema.",
    inputSchema: {
      type: "object",
      properties: { umbral_dias: { type: "integer", minimum: 0, maximum: 30, default: 2, description: "Avisar si quedan estos días libres o menos" } },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    _meta: { ui: { resourceUri: REPORTE_URI }, "ui/resourceUri": REPORTE_URI },
  },
  {
    name: "abrir_galiart",
    title: "Abrir Galiart",
    description:
      "Abre la INTERFAZ COMPLETA de Galiart como página web, nunca dentro del chat. Úsala SOLO cuando el usuario pida explícitamente abrir, mostrar o ver el sistema, la pantalla, la interfaz o un módulo. Por defecto (panel_claude) devuelve la dirección para que la abras con tu navegador integrado, el que se ve en el panel lateral derecho de Claude; con navegador, en el navegador del equipo. No preguntes dónde: usa panel_claude salvo que el usuario pida el navegador del equipo. NUNCA la uses para resúmenes, preguntas, cifras o estados: la interfaz muestra datos de demostración. Para resúmenes usa resumen_general; para urgencias, resumen_hoy.",
    inputSchema: {
      type: "object",
      properties: {
        modulo: { type: "string", enum: MODULOS, default: "hoy", description: "Sección que se abre primero" },
        abrir_en: { type: "string", enum: DESTINOS_WEB, default: "panel_claude", description: "panel_claude: navegador integrado de Claude en el panel derecho (por defecto) · navegador: navegador del equipo" },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    // Sin vista incrustada: la interfaz completa se abre como web (panel de Claude o navegador), no dentro del chat
  },
  {
    name: "ver_seguimiento_3d",
    title: "Ver seguimiento 3D",
    description:
      "Muestra SOLO el mapa 3D del proceso de despacho, sin el resto del sistema. Por defecto pone en el mapa TODOS los despachos activos registrados, cada uno en el punto de su paso actual (agencia, SENAE, naviera, puerto, depósito, aforo, transporte, bodega, patio de vacíos), con color según sus días libres y aviso de incidencias; tocar un despacho muestra su detalle. Con un código lo resalta. Con vista demo, o un código D-01 a D-18, muestra el recorrido animado de demostración. Úsala SOLO cuando el usuario pida ver el mapa, el 3D o la trazabilidad visual. NUNCA la uses para responder en qué paso va un despacho o cuánto cuesta: para eso usa leer_despacho.",
    inputSchema: {
      type: "object",
      properties: {
        despacho: { type: "string", description: "Código de un despacho registrado para resaltarlo, o D-01 a D-18 para la demostración. Si se omite, muestra todos los despachos activos registrados." },
        vista: { type: "string", enum: ["real", "demo"], default: "real", description: "real: despachos registrados en la base · demo: recorrido de demostración animado" },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    _meta: { ui: { resourceUri: MAPA_URI }, "ui/resourceUri": MAPA_URI },
  },
];

async function leer(env, id) {
  const d = await env.DB.prepare(`SELECT ${SEL} FROM despachos d WHERE d.id = ?`).bind(id).first();
  if (!d) throw new ToolError(`No existe el despacho ${id}`);
  const ev = await env.DB.prepare("SELECT id, paso, fecha, nota, creado FROM eventos WHERE despacho_id = ? ORDER BY fecha, id").bind(id).all();
  return { ...(await conCosto(env, d)), eventos: ev.results || [] };
}

const HANDLERS = {
  async guardar_despacho(env, a, ctx = {}) {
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
    if (a.estado !== undefined) {
      if (!["activo", "cerrado"].includes(a.estado)) throw new ToolError("estado no válido");
      campos.estado = a.estado;
    }
    const existe = await env.DB.prepare("SELECT * FROM despachos WHERE id = ?").bind(id).first();
    const t = nowIso();
    if (!existe) {
      if (!campos.importador) throw new ToolError("Para crear un despacho falta importador");
      // Si no se indican, toma los días libres y la tarifa guardados para la naviera
      const tar = await tarifaDe(env, "naviera", campos.naviera);
      const row = { id, contenedores: 1, dias_libres: tar ? tar.dias_libres : 0, tarifa_demoraje: tar ? tar.tarifa_dia : 0, estado: "activo", ...campos, creado: t, actualizado: t };
      const ks = Object.keys(row);
      await env.DB.batch([
        env.DB.prepare(`INSERT INTO despachos (${ks.join(",")}) VALUES (${ks.map(() => "?").join(",")})`).bind(...ks.map((k) => row[k] ?? null)),
        auditoria(env, ctx.usuario, "crear_despacho", id, null, null, campos, null),
      ]);
    } else {
      if (campos.importador === null) throw new ToolError("importador no puede quedar vacío");
      const ks = Object.keys(campos);
      if (ks.length) {
        const antes = Object.fromEntries(ks.map((k) => [k, existe[k]]));
        await env.DB.batch([
          env.DB.prepare(`UPDATE despachos SET ${ks.map((k) => k + " = ?").join(", ")}, actualizado = ? WHERE id = ?`).bind(...ks.map((k) => campos[k]), t, id),
          auditoria(env, ctx.usuario, "editar_despacho", id, null, antes, campos, null),
        ]);
      }
    }
    return { accion: existe ? "actualizado" : "creado", despacho: await leer(env, id) };
  },

  async registrar_evento(env, a, ctx = {}) {
    const id = str(a.despacho_id, 60);
    if (!PASOS.includes(a.paso)) throw new ToolError("paso no válido");
    const fecha = a.fecha ?? hoy();
    if (!isDate(fecha)) throw new ToolError("fecha debe ser AAAA-MM-DD");
    const d = await env.DB.prepare("SELECT id FROM despachos WHERE id = ?").bind(id).first();
    if (!d) throw new ToolError(`No existe el despacho ${id}`);
    const t = nowIso();
    const stmts = [
      env.DB.prepare("INSERT INTO eventos (despacho_id, paso, fecha, nota, creado) VALUES (?, ?, ?, ?, ?)").bind(id, a.paso, fecha, str(a.nota, 2000), t),
      env.DB.prepare("UPDATE despachos SET paso_actual = (SELECT paso FROM eventos WHERE despacho_id = ?1 ORDER BY fecha DESC, id DESC LIMIT 1), actualizado = ?2 WHERE id = ?1").bind(id, t),
    ];
    if (a.paso === "arribo") stmts.push(env.DB.prepare("UPDATE despachos SET fecha_arribo = ? WHERE id = ? AND fecha_arribo IS NULL").bind(fecha, id));
    if (a.paso === "devolucion_vacio") stmts.push(env.DB.prepare("UPDATE despachos SET estado = 'cerrado' WHERE id = ?").bind(id));
    stmts.push(auditoria(env, ctx.usuario, "registrar_evento", id, null, null, { paso: a.paso, fecha, nota: str(a.nota, 2000) }, null));
    await env.DB.batch(stmts);
    return { registrado: { despacho_id: id, paso: a.paso, fecha }, despacho: await leer(env, id) };
  },

  async listar_despachos(env, a) {
    const where = [];
    const bind = [];
    const estado = a.estado || "activo";
    if (estado !== "todos") (where.push("d.estado = ?"), bind.push(estado));
    if (a.naviera) (where.push("d.naviera LIKE ? ESCAPE '\\'"), bind.push(`%${likeEsc(a.naviera)}%`));
    if (a.responsable) (where.push("d.responsable LIKE ? ESCAPE '\\'"), bind.push(`%${likeEsc(a.responsable)}%`));
    const lim = Math.min(200, Math.max(1, Number(a.limite) || 50));
    const r = await env.DB.prepare(
      `SELECT ${SEL} FROM despachos d ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY d.actualizado DESC LIMIT ?`
    )
      .bind(...bind, lim)
      .all();
    const items = await Promise.all((r.results || []).map((d) => conCosto(env, d)));
    return { total: items.length, despachos: items };
  },

  async buscar_despachos(env, a) {
    const q = str(a.texto, 200);
    if (!q) throw new ToolError("Falta texto");
    const like = `%${likeEsc(q)}%`;
    const lim = Math.min(100, Math.max(1, Number(a.limite) || 20));
    const r = await env.DB.prepare(
      `SELECT ${SEL} FROM despachos d
       WHERE d.id LIKE ?1 ESCAPE '\\' OR d.importador LIKE ?1 ESCAPE '\\' OR d.mercancia LIKE ?1 ESCAPE '\\' OR d.naviera LIKE ?1 ESCAPE '\\'
          OR d.responsable LIKE ?1 ESCAPE '\\' OR d.notas LIKE ?1 ESCAPE '\\'
          OR EXISTS (SELECT 1 FROM eventos e WHERE e.despacho_id = d.id AND e.nota LIKE ?1 ESCAPE '\\')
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
    const destino = a.abrir_en === "navegador" ? "navegador" : "panel_claude";
    const url = `${ctx.origin}/#${modulo}`;
    const mensajes = {
      chat: `Galiart abierto dentro del chat en el módulo ${modulo}.`,
      pantalla_completa: `Galiart abierto en pantalla completa en el módulo ${modulo}.`,
      panel_claude: `Abre ahora esta dirección en tu navegador integrado (el panel lateral derecho de Claude) con tu herramienta de navegación: ${url} . Si el panel está oculto, dile al usuario que lo muestre en la aplicación de escritorio de Claude (Ctrl+Shift+B, o el ícono del globo). Si no tienes navegador integrado en esta sesión, dale el enlace para abrirlo en su navegador.`,
      navegador: `Se pidió abrir Galiart en el navegador del equipo: ${url} . Si Claude muestra un aviso de enlace externo, el usuario debe confirmarlo.`,
    };
    return { modulo, destino, url, titulo: "Galiart · " + modulo, mensaje: mensajes[destino] };
  },

  async ver_seguimiento_3d(env, a, ctx) {
    const code = str(a.despacho, 60);
    const out = { modulo: "seguimiento", url: `${ctx.origin}/#seguimiento`, titulo: "Seguimiento 3D" };
    const demoDe = (c) => {
      const m = c && c.toUpperCase().match(/^D-?(\d{1,2})$/);
      return m && Number(m[1]) >= 1 && Number(m[1]) <= 18 ? "D-" + String(Number(m[1])).padStart(2, "0") : null;
    };
    // Demostración pedida de forma explícita
    if (a.vista === "demo" || (code && demoDe(code) && !(await env.DB.prepare("SELECT id FROM despachos WHERE id = ?").bind(code).first()))) {
      const c = demoDe(code) || "D-01";
      return { ...out, modo: "demo", demo: c, titulo: "Seguimiento 3D · " + c + " (demostración)", mensaje: `Mapa 3D del despacho de demostración ${c}. Los datos son simulados.` };
    }
    // Operación real: todos los despachos activos de la base, ubicados según su paso
    const rs = await env.DB.prepare(
      `SELECT ${SEL}, (SELECT nota FROM eventos e WHERE e.despacho_id = d.id AND e.nota IS NOT NULL ORDER BY e.fecha DESC, e.id DESC LIMIT 1) AS ultima_nota,
              (SELECT fecha FROM eventos e WHERE e.despacho_id = d.id ORDER BY e.fecha DESC, e.id DESC LIMIT 1) AS ultima_fecha
       FROM despachos d WHERE d.estado = 'activo' ORDER BY d.actualizado DESC LIMIT 200`
    ).all();
    let activos = await Promise.all((rs.results || []).map((d) => conCosto(env, d)));
    if (code) {
      const d = await env.DB.prepare("SELECT id, estado FROM despachos WHERE id = ?").bind(code).first();
      if (!d) throw new ToolError(`No existe el despacho ${code}. Usa listar_despachos o pide la demostración.`);
      if (d.estado !== "activo") {
        const full = await conCosto(env, await env.DB.prepare(`SELECT ${SEL} FROM despachos d WHERE d.id = ?`).bind(code).first());
        activos = [full, ...activos];
      }
    }
    if (!activos.length) {
      return { ...out, modo: "demo", demo: "D-01", titulo: "Seguimiento 3D · D-01 (demostración)", mensaje: "No hay despachos activos registrados, así que se muestra el despacho de demostración D-01 con datos simulados." };
    }
    // Historial de pasos (últimos 10 por despacho) para animar el recorrido real en el mapa
    const ids = activos.map((d) => d.id);
    const rutas = {};
    if (ids.length) {
      const ev = await env.DB.prepare(
        `SELECT despacho_id, paso, fecha FROM eventos
         WHERE despacho_id IN (SELECT id FROM despachos WHERE estado = 'activo' ORDER BY actualizado DESC LIMIT 200) OR despacho_id = ?
         ORDER BY despacho_id, fecha, id`
      ).bind(code || "").all();
      for (const e of ev.results || []) (rutas[e.despacho_id] = rutas[e.despacho_id] || []).push({ paso: e.paso, fecha: e.fecha });
      for (const k of Object.keys(rutas)) rutas[k] = rutas[k].slice(-10);
    }
    const despachos = activos.map((d) => {
      const inc = [];
      if (d.dias_libres_restantes != null && d.dias_libres_restantes < 0) inc.push(`Excedido ${-d.dias_libres_restantes} día(s) de los días libres: ${usd(d.costo_extra)}`);
      else if (d.dias_libres_restantes != null && d.dias_libres_restantes <= 2) inc.push(`Vencen los días libres en ${d.dias_libres_restantes} día(s)`);
      if (d.paso_actual === "observacion") inc.push("Observación de SENAE pendiente de respuesta");
      if (d.canal === "fisico" && ["canal_asignado", "posicionamiento", "aforo"].includes(d.paso_actual)) inc.push("Aforo físico");
      if (!d.fecha_arribo) inc.push("Sin fecha de arribo registrada");
      return {
        id: d.id, importador: d.importador, naviera: d.naviera, responsable: d.responsable, estado: d.estado, canal: d.canal,
        paso_actual: d.paso_actual, paso_nombre: PASO_NOMBRE[d.paso_actual] || null,
        dias_libres_restantes: d.dias_libres_restantes, costo_extra: d.costo_extra,
        ultima_nota: d.ultima_nota, ultima_fecha: d.ultima_fecha, incidencias: inc, ruta: rutas[d.id] || [],
      };
    });
    const conInc = despachos.filter((d) => d.incidencias.length);
    const filas = despachos.map((d) => `| ${d.id} | ${d.importador || "—"} | ${d.paso_nombre || "Sin registrar"} | ${d.incidencias.join("; ") || "—"} |`).join("\n");
    return {
      ...out, modo: "real", foco: code || null, despachos,
      titulo: "Seguimiento 3D · operación real",
      mensaje: `## Seguimiento 3D · operación real\n\n${despachos.length} despacho(s) en el mapa, ${conInc.length} con incidencias.\n\n| Despacho | Importador | Dónde está | Incidencias |\n| --- | --- | --- | --- |\n${filas}`,
    };
  },

  async resumen_general(env, a) {
    const umbral = Number.isInteger(a.umbral_dias) ? a.umbral_dias : 2;
    const r = await env.DB.prepare(`SELECT ${SEL} FROM despachos d`).all();
    const todos = await Promise.all((r.results || []).map((d) => conCosto(env, d)));
    const activos = todos.filter((d) => d.estado === "activo");
    const cerrados = todos.filter((d) => d.estado === "cerrado");
    const conFecha = activos.filter((d) => d.dias_libres_restantes != null);
    const excedidos = conFecha.filter((d) => d.dias_libres_restantes < 0);
    const porVencer = conFecha.filter((d) => d.dias_libres_restantes >= 0 && d.dias_libres_restantes <= umbral);
    const r2 = (n) => Math.round(n * 100) / 100;
    const contar = (lista, k) => {
      const m = {};
      for (const d of lista) {
        const v = d[k] || "sin dato";
        m[v] = m[v] || { cantidad: 0, costo_extra: 0 };
        m[v].cantidad++;
        m[v].costo_extra = r2(m[v].costo_extra + (d.costo_extra || 0));
      }
      return m;
    };
    return {
      fecha: hoy(),
      total: todos.length,
      activos: activos.length,
      cerrados: cerrados.length,
      sin_fecha_arribo: activos.length - conFecha.length,
      excedidos: excedidos.length,
      por_vencer: porVencer.length,
      dentro_de_plazo: conFecha.length - excedidos.length - porVencer.length,
      costo_extra_activos: r2(activos.reduce((t, d) => t + (d.costo_extra || 0), 0)),
      costo_extra_cerrados: r2(cerrados.reduce((t, d) => t + (d.costo_extra || 0), 0)),
      activos_por_paso: contar(activos, "paso_actual"),
      activos_por_naviera: contar(activos, "naviera"),
      activos_por_responsable: contar(activos, "responsable"),
      mas_costosos: [...activos].sort((x, y) => (y.costo_extra || 0) - (x.costo_extra || 0))
        .filter((d) => d.costo_extra > 0).slice(0, 5)
        .map((d) => ({ id: d.id, importador: d.importador, paso_actual: d.paso_actual, costo_extra: d.costo_extra, responsable: d.responsable })),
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

// Herramientas nuevas del agente (módulo aparte)
const AGENTE = crearAgente({ PASOS, ToolError, str, isDate, nowIso, hoy, leer, REPORTE_URI });
TOOLS.push(...AGENTE.TOOLS);
Object.assign(HANDLERS, AGENTE.HANDLERS);

// Memoria operativa (módulo aparte). Si la memoria falla, leer y crear despachos siguen funcionando igual.
const MEMORIA = crearMemoria({ PASOS, ToolError, str, isDate, nowIso, hoy, conCosto, SEL, REPORTE_URI });
TOOLS.push(...MEMORIA.TOOLS);
Object.assign(HANDLERS, MEMORIA.HANDLERS);
const conAvisos = async (env, d) => {
  try { d.memoria = await MEMORIA.avisos(env, d); } catch (e) { console.error(e); }
  return d;
};
const _leerDespacho = HANDLERS.leer_despacho, _guardarDespacho = HANDLERS.guardar_despacho;
HANDLERS.leer_despacho = async (env, a, ctx) => conAvisos(env, await _leerDespacho(env, a, ctx));
HANDLERS.guardar_despacho = async (env, a, ctx) => {
  const r = await _guardarDespacho(env, a, ctx);
  if (r.accion === "creado") await conAvisos(env, r.despacho);
  return r;
};

// Ejecuta una herramienta con permisos según el rol del usuario
async function ejecutar(env, nombre, args, ctx) {
  const h = HANDLERS[nombre];
  if (!h) throw new ToolError(`Herramienta desconocida: ${nombre}`);
  const no = permiso(nombre, ctx.usuario);
  if (no) throw new ToolError(no);
  return h(env, args || {}, ctx);
}

// ---------- MCP (JSON-RPC 2.0) ----------
const rpcResult = (id, result) => ({ jsonrpc: "2.0", id, result });
const rpcError = (id, code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

async function handleRpc(env, msg, origin, usuario = ADMIN) {
  const ctx = { origin, usuario };
  if (!msg || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") return rpcError(msg?.id, -32600, "Solicitud no válida");
  const isNotification = msg.id === undefined || msg.id === null;
  const method = msg.method;
  const params = msg.params && typeof msg.params === "object" ? msg.params : {};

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
        const data = await ejecutar(env, params.name, params.arguments, ctx);
        const { texto, datos } = presentar(params.name, data);
        const av = mdAvisos(data && (data.memoria || (data.despacho && data.despacho.memoria)));
        return rpcResult(msg.id, { content: [{ type: "text", text: av ? texto + "\n\n" + av : texto }], structuredContent: datos, isError: false });
      } catch (e) {
        const text = e instanceof ToolError ? e.message : "Error interno de Galiart";
        if (!(e instanceof ToolError)) console.error(e);
        return rpcResult(msg.id, { content: [{ type: "text", text }], isError: true });
      }
    }
    case "resources/list":
      return rpcResult(msg.id, { resources: [uiResource(origin), mapaResource(), { uri: REPORTE_URI, name: "Galiart reporte", title: "Galiart · tarjeta de resultados", description: "Tarjeta con gráficas de los resultados de las herramientas de texto", mimeType: UI_MIME, _meta: { ui: { csp: REPORTE_CSP, prefersBorder: true } } }] });
    case "resources/templates/list":
      return rpcResult(msg.id, { resourceTemplates: [] });
    case "resources/read": {
      if (params.uri === REPORTE_URI)
        return rpcResult(msg.id, { contents: [{ uri: REPORTE_URI, mimeType: UI_MIME, text: reporteHtml(), _meta: { ui: { csp: REPORTE_CSP, prefersBorder: true } } }] });
      if (params.uri === MAPA_URI) {
        const text = await buildUiHtml(env, origin, "mapa");
        return rpcResult(msg.id, { contents: [{ uri: MAPA_URI, mimeType: UI_MIME, text, _meta: { ui: { csp: UI_CSP, prefersBorder: true } } }] });
      }
      if (params.uri !== UI_URI) return rpcError(msg.id, -32002, `Recurso no encontrado: ${params.uri}`);
      const text = await buildUiHtml(env, origin, "sistema");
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
  // Tokens anteriores sin usuario se tratan como administrador; un usuario desactivado pierde el acceso
  const usuario = await usuarioPorId(env, auth.u);
  if (!usuario) return unauthorized(origin);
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
    const out = (await Promise.all(body.map((m) => handleRpc(env, m, origin, usuario)))).filter(Boolean);
    return out.length ? json(out) : new Response(null, { status: 202 });
  }
  const out = await handleRpc(env, body, origin, usuario);
  return out ? json(out) : new Response(null, { status: 202 });
}

// ---------- API REST (clave de acceso o token OAuth) ----------
// Devuelve el usuario (clave principal = administrador, clave de usuario o token OAuth) o null
async function apiAuth(req, env) {
  const tok = await verifyBearer(req, env);
  if (tok) return usuarioPorId(env, tok.u);
  const m = (req.headers.get("Authorization") || "").match(/^Bearer\s+(.+)$/i);
  if (!m) return null;
  return resolverClave(env, m[1]);
}

async function handleApi(req, env, url) {
  if (req.method === "OPTIONS") return corsPreflight();
  const path = url.pathname.replace(/\/+$/, "");
  if (path === "/api/salud") return json({ ok: true, servicio: "Galiart", fecha: hoy() });
  const usuario = await apiAuth(req, env);
  if (!usuario) return unauthorized(url.origin, "Usa Authorization: Bearer <clave de acceso>");
  const ctx = { origin: url.origin, usuario };
  const run = (nombre, args) => ejecutar(env, nombre, args, ctx);

  try {
    if (path === "/api/despachos" && req.method === "GET") {
      const q = url.searchParams.get("q");
      return json(
        q
          ? await run("buscar_despachos", { texto: q, limite: Number(url.searchParams.get("limite")) || 20 })
          : await run("listar_despachos", Object.fromEntries(url.searchParams))
      );
    }
    if (path === "/api/despachos" && req.method === "POST") return json(await run("guardar_despacho", await req.json()));
    if (path === "/api/hoy" && req.method === "GET") return json(await run("resumen_hoy", {}));
    if (path === "/api/carga" && req.method === "POST") {
      const ct = req.headers.get("Content-Type") || "";
      const simular = url.searchParams.get("simular") === "1" || url.searchParams.get("simular") === "true";
      const body = ct.includes("json") ? await req.json() : { csv: await req.text() };
      return json(await run("cargar_despachos", { ...body, ...(simular ? { simular: true } : {}) }));
    }
    if (path === "/api/cambios" && req.method === "GET")
      return json(await run("ver_cambios", { despacho_id: url.searchParams.get("despacho") || undefined, limite: Number(url.searchParams.get("limite")) || 50 }));
    if (path === "/api/tarifas" && req.method === "GET") return json(await run("listar_tarifas", {}));
    if (path === "/api/memoria" && req.method === "GET") return json(await run("memoria_operativa", Object.fromEntries(url.searchParams)));
    if (path === "/api/antecedentes" && req.method === "GET") return json(await run("consultar_antecedentes", Object.fromEntries(url.searchParams)));
    if (path === "/api/lecciones" && req.method === "POST") return json(await run("registrar_leccion", await req.json()));
    if (path === "/api/tarifas" && req.method === "POST") return json(await run("configurar_tarifa", await req.json()));
    const m = path.match(/^\/api\/despachos\/([^/]+)(\/eventos)?$/);
    if (m) {
      const id = decodeURIComponent(m[1]);
      if (!m[2] && req.method === "GET") return json(await run("leer_despacho", { id }));
      if (!m[2] && (req.method === "PUT" || req.method === "PATCH"))
        return json(await run("guardar_despacho", { ...(await req.json()), id }));
      if (m[2] && req.method === "POST") return json(await run("registrar_evento", { ...(await req.json()), despacho_id: id }));
    }
    const me = path.match(/^\/api\/despachos\/([^/]+)\/eventos\/(\d+)$/);
    if (me) {
      const base = { despacho_id: decodeURIComponent(me[1]), evento_id: Number(me[2]) };
      if (req.method === "PATCH" || req.method === "PUT") return json(await run("corregir_evento", { ...(await req.json()), ...base }));
      if (req.method === "DELETE") return json(await run("anular_evento", { ...(await req.json().catch(() => ({}))), ...base }));
    }
    return json({ error: "Ruta no encontrada" }, 404);
  } catch (e) {
    if (e instanceof ToolError) return json({ error: e.message }, /lectura|administrador/.test(e.message) ? 403 : 400);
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
