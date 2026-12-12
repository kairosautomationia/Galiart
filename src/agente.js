// Galiart · Mejoras para el agente de aduanas (módulo aparte, no toca el flujo existente):
// 1) carga desde Excel/CSV, 2) corregir y anular eventos con historial, 3) tarifas por naviera y depósito,
// 4) usuarios con rol y registro de quién hizo qué.
import { sha256hex } from "./oauth.js";
import { categoriaDe } from "./memoria.js";

const r2 = (n) => Math.round(n * 100) / 100;
const cel = (v) => String(v ?? "—").replace(/\|/g, "/").replace(/\n/g, " ");
const tabla = (cab, filas) =>
  !filas.length ? "" : `| ${cab.join(" | ")} |\n| ${cab.map(() => "---").join(" | ")} |\n` + filas.map((f) => `| ${f.map(cel).join(" | ")} |`).join("\n");
const rand = (n) => {
  const a = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(a, (b) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 32]).join("");
};

// ---------- permisos ----------
export const ESCRITURA = new Set(["guardar_despacho", "registrar_evento", "cargar_despachos", "corregir_evento", "anular_evento", "configurar_tarifa", "registrar_leccion", "archivar_leccion"]);
export const SOLO_ADMIN = new Set(["crear_usuario", "listar_usuarios", "desactivar_usuario"]);
export const ROL_NOMBRE = { admin: "Administrador", operador: "Operador", lector: "Solo lectura" };

export function permiso(nombre, usuario) {
  const rol = (usuario && usuario.rol) || "admin";
  if (SOLO_ADMIN.has(nombre) && rol !== "admin") return "Solo el administrador puede gestionar usuarios.";
  if (ESCRITURA.has(nombre) && rol === "lector") return "Tu usuario es de solo lectura: puedes consultar, pero no registrar ni cambiar datos.";
  return null;
}

// Registro de auditoría (devuelve la sentencia para incluirla en un batch)
export function auditoria(env, usuario, accion, despacho_id, evento_id, antes, despues, motivo) {
  return env.DB.prepare(
    "INSERT INTO auditoria (cuando, usuario, accion, despacho_id, evento_id, antes, despues, motivo) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
  ).bind(
    new Date().toISOString(), (usuario && usuario.id) || "admin", accion, despacho_id || null, evento_id ?? null,
    antes == null ? null : JSON.stringify(antes), despues == null ? null : JSON.stringify(despues), motivo || null
  );
}

// Tarifa guardada para una naviera o un depósito
export async function tarifaDe(env, tipo, nombre) {
  if (!nombre) return null;
  return env.DB.prepare("SELECT dias_libres, tarifa_dia FROM tarifas WHERE tipo = ? AND nombre = ? COLLATE NOCASE").bind(tipo, String(nombre).trim()).first();
}

// ---------- lectura de la plantilla Excel/CSV ----------
const norm = (k) => String(k || "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

export function parseCsv(texto) {
  const t = String(texto || "").replace(/^﻿/, "");
  const primera = t.split(/\r?\n/, 1)[0] || "";
  const sep = (primera.match(/;/g) || []).length > (primera.match(/,/g) || []).length ? ";" : (primera.includes("\t") && !primera.includes(",") ? "\t" : ",");
  const filas = [];
  let fila = [], campo = "", q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"' && t[i + 1] === '"') (campo += '"'), i++;
      else if (c === '"') q = false;
      else campo += c;
    } else if (c === '"') q = true;
    else if (c === sep) fila.push(campo), (campo = "");
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      fila.push(campo), filas.push(fila), (fila = []), (campo = "");
    } else campo += c;
  }
  if (campo !== "" || fila.length) fila.push(campo), filas.push(fila);
  const limpias = filas.filter((f) => f.some((v) => String(v).trim() !== ""));
  if (!limpias.length) return [];
  const cab = limpias[0].map(norm);
  return limpias.slice(1).map((f) => Object.fromEntries(cab.map((k, i) => [k, f[i] ?? ""])));
}

function fechaDe(v, isDate) {
  if (v == null || String(v).trim() === "") return null;
  if (typeof v === "number" && v > 20000 && v < 80000) return new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 864e5).toISOString().slice(0, 10);
  const s = String(v).trim();
  if (/^\d{5}(\.\d+)?$/.test(s)) return fechaDe(Number(s), isDate);
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  let f = m ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : null;
  if (!f && (m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/))) f = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  if (!f || !isDate(f) || new Date(f + "T00:00:00Z").toISOString().slice(0, 10) !== f) throw new Error(`fecha no válida: "${s}" (usa AAAA-MM-DD o DD/MM/AAAA)`);
  return f;
}

function numDe(v) {
  if (v == null || String(v).trim() === "") return null;
  if (typeof v === "number") return v;
  let s = String(v).replace(/[$\s]/g, "").replace(/USD/i, "");
  if (s.includes(",") && !s.includes(".")) s = s.replace(",", ".");
  else if (s.includes(",") && s.includes(".")) s = s.lastIndexOf(",") > s.lastIndexOf(".") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  const n = Number(s);
  if (!Number.isFinite(n)) throw new Error(`número no válido: "${v}"`);
  return n;
}

function canalDe(v) {
  const s = norm(v);
  if (!s) return null;
  if (s.includes("fisic") || s === "rojo") return "fisico";
  if (s.includes("document") || s === "amarillo") return "documental";
  if (s.includes("automat") || s.includes("electron") || s === "verde") return "automatico";
  throw new Error(`canal_aforo no reconocido: "${v}" (automático, documental o físico)`);
}

const EVENTOS_PLANTILLA = [
  ["fecha_envio_documentos", "documentos", "Envío de documentos"],
  ["fecha_revision_clasificacion", "clasificacion", null],
  ["fecha_solicitud_permiso", "control_previo", "Solicitud de permiso"],
  ["fecha_aprobacion_permiso", "control_previo", "Aprobación de permiso"],
  ["fecha_transmision_dai", "dai_transmitida", null],
  ["fecha_pago_tributos", "tributos_pagados", null],
  ["fecha_arribo_buque", "arribo", null],
  ["fecha_ingreso_deposito", "ingreso_deposito", null],
  ["fecha_aforo", "aforo", null],
  ["fecha_respuesta_observacion", "observacion", "Respuesta a observación de SENAE"],
  ["fecha_salida_autorizada", "salida_autorizada", null],
  ["fecha_retiro_contenedor", "retiro", null],
  ["fecha_devolucion_vacio", "devolucion_vacio", null],
];
const COLUMNAS_USADAS = new Set([
  "despacho", "id", "codigo", "importador", "categoria_mercancia", "mercancia", "naviera", "contenedores", "canal_aforo", "canal",
  "dias_libres_naviera", "dias_libres", "tarifa_demoraje_dia", "tarifa_demoraje", "responsable", "causa_principal_retraso", "notas",
  "hubo_observacion_senae", ...EVENTOS_PLANTILLA.map((e) => e[0]),
]);

// ---------- herramientas nuevas ----------
export function crearAgente({ PASOS, ToolError, str, isDate, nowIso, hoy, leer, REPORTE_URI }) {
  const ui = { ui: { resourceUri: REPORTE_URI }, "ui/resourceUri": REPORTE_URI };

  const TOOLS = [
    {
      name: "cargar_despachos",
      title: "Cargar despachos desde Excel",
      description:
        "Carga varios despachos de una vez desde la plantilla de Excel o CSV de Galiart (columnas: despacho, importador, categoria_mercancia, naviera, contenedores, fecha_envio_documentos … fecha_devolucion_vacio, canal_aforo, dias_libres_naviera, tarifa_demoraje_dia, causa_principal_retraso). Crea los despachos que no existen, actualiza los datos de los que sí, y registra un evento por cada fecha llena sin duplicar los que ya estaban. Si el usuario adjunta un Excel, léelo y pasa sus filas en filas (un objeto por fila con los nombres de columna); si es CSV puedes pasar el texto en csv. Usa simular=true primero para mostrar qué pasaría sin guardar nada, y guarda solo si el usuario confirma. Máximo 200 filas.",
      inputSchema: {
        type: "object",
        properties: {
          filas: { type: "array", maxItems: 200, items: { type: "object" }, description: "Filas de la plantilla, cada una con sus columnas" },
          csv: { type: "string", description: "Texto CSV de la plantilla, con fila de encabezados (separador coma o punto y coma)" },
          simular: { type: "boolean", default: false, description: "true: solo muestra qué se crearía o actualizaría, sin guardar" },
        },
        additionalProperties: false,
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    {
      name: "corregir_evento",
      title: "Corregir evento",
      description:
        "Corrige un evento ya registrado de un despacho (fecha, paso o nota) cuando se anotó mal. Pide el motivo. El cambio queda en el historial de cambios con el antes y el después, y el paso actual del despacho se recalcula. El número de evento (N°) sale en el historial de leer_despacho.",
      inputSchema: {
        type: "object",
        properties: {
          despacho_id: { type: "string" },
          evento_id: { type: "integer", description: "N° del evento, tomado del historial de leer_despacho" },
          fecha: { type: "string", description: "Nueva fecha AAAA-MM-DD" },
          paso: { type: "string", enum: PASOS, description: "Nuevo paso" },
          nota: { type: "string", description: "Nueva nota" },
          motivo: { type: "string", minLength: 3, description: "Por qué se corrige" },
        },
        required: ["despacho_id", "evento_id", "motivo"],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
      _meta: ui,
    },
    {
      name: "anular_evento",
      title: "Anular evento",
      description:
        "Anula un evento registrado por error. No se borra del todo: queda guardado como anulado en el historial de cambios con quién, cuándo y el motivo, y el paso actual del despacho se recalcula (si se anula la devolución del vacío, el despacho se reabre). El número de evento (N°) sale en el historial de leer_despacho.",
      inputSchema: {
        type: "object",
        properties: {
          despacho_id: { type: "string" },
          evento_id: { type: "integer", description: "N° del evento, tomado del historial de leer_despacho" },
          motivo: { type: "string", minLength: 3, description: "Por qué se anula" },
        },
        required: ["despacho_id", "evento_id", "motivo"],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
      _meta: ui,
    },
    {
      name: "ver_cambios",
      title: "Historial de cambios",
      description:
        "Muestra quién hizo qué y cuándo: creaciones, eventos registrados, correcciones, anulaciones, cargas desde Excel y cambios de tarifas o usuarios, con el antes y el después. Con despacho_id muestra solo los de ese despacho; sin él, los más recientes. Úsala para \"quién cambió esto\", \"qué se modificó\" o una auditoría.",
      inputSchema: {
        type: "object",
        properties: {
          despacho_id: { type: "string" },
          usuario: { type: "string", description: "Filtra por código de usuario" },
          limite: { type: "integer", minimum: 1, maximum: 200, default: 30 },
        },
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true },
    },
    {
      name: "configurar_tarifa",
      title: "Configurar tarifa",
      description:
        "Guarda o cambia los días libres y la tarifa diaria de una naviera (demoraje por contenedor) o de un depósito (bodegaje por día). Los despachos nuevos de esa naviera toman estos valores cuando no se indican. No cambia el costo de los despachos ya registrados.",
      inputSchema: {
        type: "object",
        properties: {
          tipo: { type: "string", enum: ["naviera", "deposito"] },
          nombre: { type: "string", minLength: 1, description: "Nombre de la naviera o del depósito" },
          dias_libres: { type: "integer", minimum: 0 },
          tarifa_dia: { type: "number", minimum: 0, description: "Dólares por día (por contenedor en navieras)" },
        },
        required: ["tipo", "nombre", "dias_libres", "tarifa_dia"],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    {
      name: "listar_tarifas",
      title: "Listar tarifas",
      description: "Lista las tarifas guardadas de navieras y depósitos (días libres y costo por día).",
      inputSchema: { type: "object", properties: { tipo: { type: "string", enum: ["naviera", "deposito", "todas"], default: "todas" } }, additionalProperties: false },
      annotations: { readOnlyHint: true },
    },
    {
      name: "crear_usuario",
      title: "Crear usuario",
      description:
        "Solo administrador. Crea un usuario del equipo con su propia clave de acceso, para que cada cambio quede firmado con su nombre. Rol operador: consulta y registra; rol lector: solo consulta. La clave se muestra una sola vez: entrégala al usuario.",
      inputSchema: {
        type: "object",
        properties: { nombre: { type: "string", minLength: 2 }, rol: { type: "string", enum: ["operador", "lector"], default: "operador" } },
        required: ["nombre"],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    {
      name: "listar_usuarios",
      title: "Listar usuarios",
      description: "Solo administrador. Lista los usuarios del equipo con su rol y si están activos.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      annotations: { readOnlyHint: true },
    },
    {
      name: "desactivar_usuario",
      title: "Desactivar usuario",
      description: "Solo administrador. Desactiva un usuario: su clave deja de servir y sus sesiones se cierran. Su historial se conserva.",
      inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"], additionalProperties: false },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    },
  ];

  // Recalcula el paso actual (y, si corresponde, estado y fecha de arribo) tras corregir o anular
  function recalculo(env, id, t, antes, despues) {
    const st = [
      env.DB.prepare("UPDATE despachos SET paso_actual = (SELECT paso FROM eventos WHERE despacho_id = ?1 ORDER BY fecha DESC, id DESC LIMIT 1), actualizado = ?2 WHERE id = ?1").bind(id, t),
    ];
    const pasos = [antes && antes.paso, despues && despues.paso];
    if (pasos.includes("devolucion_vacio"))
      st.push(env.DB.prepare(
        "UPDATE despachos SET estado = CASE WHEN EXISTS (SELECT 1 FROM eventos WHERE despacho_id = ?1 AND paso = 'devolucion_vacio') THEN 'cerrado' ELSE 'activo' END WHERE id = ?1"
      ).bind(id));
    if (pasos.includes("arribo")) {
      // Solo se ajusta si la fecha de arribo venía de ese evento (o no había ninguna)
      st.push(env.DB.prepare(
        "UPDATE despachos SET fecha_arribo = (SELECT MIN(fecha) FROM eventos WHERE despacho_id = ?1 AND paso = 'arribo') WHERE id = ?1 AND (fecha_arribo IS NULL OR fecha_arribo = ?2)"
      ).bind(id, (antes && antes.paso === "arribo" && antes.fecha) || ""));
    }
    return st;
  }

  async function evento(env, a) {
    const id = str(a.despacho_id, 60);
    const eid = Number(a.evento_id);
    if (!Number.isInteger(eid)) throw new ToolError("evento_id debe ser el N° del evento");
    const motivo = str(a.motivo, 500);
    if (!motivo || motivo.length < 3) throw new ToolError("Indica el motivo del cambio");
    const ev = await env.DB.prepare("SELECT id, despacho_id, paso, fecha, nota, creado FROM eventos WHERE id = ? AND despacho_id = ?").bind(eid, id).first();
    if (!ev) throw new ToolError(`No existe el evento N° ${eid} en el despacho ${id}. Revisa el historial con leer_despacho.`);
    return { id, ev, motivo };
  }

  const HANDLERS = {
    async corregir_evento(env, a, ctx) {
      const { id, ev, motivo } = await evento(env, a);
      const nuevo = { paso: ev.paso, fecha: ev.fecha, nota: ev.nota };
      if (a.paso !== undefined) {
        if (!PASOS.includes(a.paso)) throw new ToolError("paso no válido");
        nuevo.paso = a.paso;
      }
      if (a.fecha !== undefined) {
        if (!isDate(a.fecha)) throw new ToolError("fecha debe ser AAAA-MM-DD");
        nuevo.fecha = a.fecha;
      }
      if (a.nota !== undefined) nuevo.nota = str(a.nota, 2000);
      const antes = { paso: ev.paso, fecha: ev.fecha, nota: ev.nota };
      if (nuevo.paso === antes.paso && nuevo.fecha === antes.fecha && nuevo.nota === antes.nota) throw new ToolError("No hay nada que cambiar: envía fecha, paso o nota distintos.");
      const t = nowIso();
      await env.DB.batch([
        env.DB.prepare("UPDATE eventos SET paso = ?, fecha = ?, nota = ? WHERE id = ?").bind(nuevo.paso, nuevo.fecha, nuevo.nota, ev.id),
        ...recalculo(env, id, t, antes, nuevo),
        auditoria(env, ctx.usuario, "corregir_evento", id, ev.id, antes, nuevo, motivo),
      ]);
      return { accion: `evento N° ${ev.id} corregido`, despacho: await leer(env, id) };
    },

    async anular_evento(env, a, ctx) {
      const { id, ev, motivo } = await evento(env, a);
      const t = nowIso();
      const antes = { paso: ev.paso, fecha: ev.fecha, nota: ev.nota };
      await env.DB.batch([
        env.DB.prepare(
          "INSERT INTO eventos_anulados (id, despacho_id, paso, fecha, nota, creado, anulado, anulado_por, motivo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
        ).bind(ev.id, id, ev.paso, ev.fecha, ev.nota, ev.creado, t, (ctx.usuario && ctx.usuario.id) || "admin", motivo),
        env.DB.prepare("DELETE FROM eventos WHERE id = ?").bind(ev.id),
        ...recalculo(env, id, t, antes, null),
        auditoria(env, ctx.usuario, "anular_evento", id, ev.id, antes, null, motivo),
      ]);
      return { accion: `evento N° ${ev.id} anulado`, despacho: await leer(env, id) };
    },

    async ver_cambios(env, a) {
      const where = [], bind = [];
      if (a.despacho_id) where.push("a.despacho_id = ?"), bind.push(str(a.despacho_id, 60));
      if (a.usuario) where.push("a.usuario = ?"), bind.push(str(a.usuario, 60));
      const lim = Math.min(200, Math.max(1, Number(a.limite) || 30));
      const r = await env.DB.prepare(
        `SELECT a.*, COALESCE(u.nombre, CASE WHEN a.usuario = 'admin' THEN 'Administrador' ELSE a.usuario END) AS usuario_nombre
         FROM auditoria a LEFT JOIN usuarios u ON u.id = a.usuario ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY a.id DESC LIMIT ?`
      ).bind(...bind, lim).all();
      const cambios = (r.results || []).map((c) => ({ ...c, antes: c.antes ? JSON.parse(c.antes) : null, despues: c.despues ? JSON.parse(c.despues) : null }));
      const res = (o) => (!o ? "—" : Object.entries(o).filter(([, v]) => v != null && v !== "").map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : v}`).join(", ").slice(0, 160));
      const titulo = a.despacho_id ? `Historial de cambios · ${a.despacho_id}` : "Historial de cambios";
      const mensaje = !cambios.length
        ? `## ${titulo}\n\nTodavía no hay cambios registrados.`
        : `## ${titulo}\n\n${tabla(["Cuándo", "Quién", "Acción", "Despacho", "Antes", "Después", "Motivo"],
            cambios.map((c) => [c.cuando.slice(0, 16).replace("T", " ") + " UTC", c.usuario_nombre, c.accion.replace(/_/g, " "), c.despacho_id, res(c.antes), res(c.despues), c.motivo]))}`;
      return { total: cambios.length, cambios, mensaje };
    },

    async configurar_tarifa(env, a, ctx) {
      if (!["naviera", "deposito"].includes(a.tipo)) throw new ToolError("tipo debe ser naviera o deposito");
      const nombre = str(a.nombre, 120);
      if (!nombre) throw new ToolError("Falta el nombre");
      const dl = Number(a.dias_libres), td = Number(a.tarifa_dia);
      if (!Number.isInteger(dl) || dl < 0) throw new ToolError("dias_libres debe ser un entero de 0 o más");
      if (!(td >= 0)) throw new ToolError("tarifa_dia debe ser 0 o más");
      const antes = await tarifaDe(env, a.tipo, nombre);
      const despues = { tipo: a.tipo, nombre, dias_libres: dl, tarifa_dia: td };
      await env.DB.batch([
        env.DB.prepare(
          "INSERT INTO tarifas (tipo, nombre, dias_libres, tarifa_dia, actualizado) VALUES (?, ?, ?, ?, ?) ON CONFLICT(tipo, nombre) DO UPDATE SET dias_libres = excluded.dias_libres, tarifa_dia = excluded.tarifa_dia, actualizado = excluded.actualizado"
        ).bind(a.tipo, nombre, dl, td, nowIso()),
        auditoria(env, ctx.usuario, "configurar_tarifa", null, null, antes, despues, null),
      ]);
      const quien = a.tipo === "naviera" ? "por contenedor por día de demoraje" : "por día de bodegaje";
      return {
        tarifa: despues,
        mensaje: `## Tarifa ${antes ? "actualizada" : "guardada"}\n\n${tabla(["Tipo", "Nombre", "Días libres", "Tarifa"], [[a.tipo === "naviera" ? "Naviera" : "Depósito", nombre, dl, `$${td} ${quien}`]])}\n\n` +
          (a.tipo === "naviera" ? "Los despachos nuevos de esta naviera tomarán estos valores si no se indican. Los despachos ya registrados no cambian." : "Queda guardada como referencia del depósito; el costo extra de Galiart sigue calculándose con el demoraje de la naviera."),
      };
    },

    async listar_tarifas(env, a) {
      const tipo = ["naviera", "deposito"].includes(a.tipo) ? a.tipo : null;
      const r = await env.DB.prepare(`SELECT * FROM tarifas ${tipo ? "WHERE tipo = ?" : ""} ORDER BY tipo DESC, nombre`).bind(...(tipo ? [tipo] : [])).all();
      const tarifas = r.results || [];
      return {
        total: tarifas.length,
        tarifas,
        mensaje: !tarifas.length
          ? "## Tarifas\n\nNo hay tarifas guardadas. Usa configurar_tarifa para registrar la de cada naviera o depósito."
          : `## Tarifas\n\n${tabla(["Tipo", "Nombre", "Días libres", "Tarifa por día", "Actualizado"], tarifas.map((t) => [t.tipo === "naviera" ? "Naviera" : "Depósito", t.nombre, t.dias_libres, `$${t.tarifa_dia}`, t.actualizado.slice(0, 10)]))}`,
      };
    },

    async crear_usuario(env, a, ctx) {
      const nombre = str(a.nombre, 80);
      if (!nombre || nombre.length < 2) throw new ToolError("Falta el nombre");
      const rol = a.rol === undefined ? "operador" : a.rol;
      if (!["operador", "lector"].includes(rol)) throw new ToolError("rol debe ser operador o lector");
      const id = "u-" + rand(6).toLowerCase();
      const clave = "GLU-" + rand(4) + "-" + rand(4) + "-" + rand(4);
      await env.DB.batch([
        env.DB.prepare("INSERT INTO usuarios (id, nombre, rol, clave_sha256, activo, creado) VALUES (?, ?, ?, ?, 1, ?)").bind(id, nombre, rol, await sha256hex(clave), nowIso()),
        auditoria(env, ctx.usuario, "crear_usuario", null, null, null, { id, nombre, rol }, null),
      ]);
      return {
        usuario: { id, nombre, rol },
        clave,
        mensaje: `## Usuario creado\n\n${tabla(["Código", "Nombre", "Rol"], [[id, nombre, ROL_NOMBRE[rol]]])}\n\n**Clave de acceso:** \`${clave}\`\n\nEntrégasela a ${nombre}: es la que escribirá al conectar Galiart en su Claude. Se muestra solo esta vez; si se pierde, desactiva el usuario y crea otro.`,
      };
    },

    async listar_usuarios(env) {
      const r = await env.DB.prepare("SELECT id, nombre, rol, activo, creado FROM usuarios ORDER BY activo DESC, nombre").all();
      const usuarios = r.results || [];
      const filas = [["admin", "Administrador (clave principal)", ROL_NOMBRE.admin, "Sí"], ...usuarios.map((u) => [u.id, u.nombre, ROL_NOMBRE[u.rol] || u.rol, u.activo ? "Sí" : "No"])];
      return { total: usuarios.length, usuarios, mensaje: `## Usuarios\n\n${tabla(["Código", "Nombre", "Rol", "Activo"], filas)}` };
    },

    async desactivar_usuario(env, a, ctx) {
      const id = str(a.id, 60);
      if (id === "admin") throw new ToolError("El administrador no se puede desactivar");
      const u = await env.DB.prepare("SELECT id, nombre, rol, activo FROM usuarios WHERE id = ?").bind(id).first();
      if (!u) throw new ToolError(`No existe el usuario ${id}`);
      await env.DB.batch([
        env.DB.prepare("UPDATE usuarios SET activo = 0 WHERE id = ?").bind(id),
        env.DB.prepare("DELETE FROM oauth_tokens WHERE usuario = ?").bind(id),
        auditoria(env, ctx.usuario, "desactivar_usuario", null, null, { id, nombre: u.nombre, activo: !!u.activo }, { id, activo: false }, null),
      ]);
      return { usuario: { ...u, activo: 0 }, mensaje: `## Usuario desactivado\n\n${u.nombre} (${id}) ya no puede entrar. Su historial de cambios se conserva.` };
    },

    async cargar_despachos(env, a, ctx) {
      let filas = Array.isArray(a.filas) ? a.filas : a.csv ? parseCsv(a.csv) : null;
      if (!filas) throw new ToolError("Envía las filas de la plantilla en filas o el texto CSV en csv");
      if (!filas.length) throw new ToolError("La plantilla no tiene filas con datos");
      if (filas.length > 200) throw new ToolError(`Son ${filas.length} filas; el máximo por carga es 200. Divide el archivo.`);
      filas = filas.map((f) => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [norm(k), v])));
      const simular = a.simular === true;
      const t = nowIso();

      // Lecturas previas en bloque (pocas consultas, dentro del límite de parámetros de D1)
      const ids = [...new Set(filas.map((f) => str(f.despacho ?? f.id ?? f.codigo, 60)).filter(Boolean))];
      const existentes = new Map();
      const eventosPrev = new Set();
      for (let i = 0; i < ids.length; i += 90) {
        const parte = ids.slice(i, i + 90);
        const ph = parte.map(() => "?").join(",");
        const d = await env.DB.prepare(`SELECT * FROM despachos WHERE id IN (${ph})`).bind(...parte).all();
        const e = await env.DB.prepare(`SELECT despacho_id, paso, fecha FROM eventos WHERE despacho_id IN (${ph})`).bind(...parte).all();
        for (const x of d.results || []) existentes.set(x.id, x);
        for (const x of e.results || []) eventosPrev.add(`${x.despacho_id}|${x.paso}|${x.fecha}`);
      }
      const tarifas = new Map();
      for (const x of (await env.DB.prepare("SELECT nombre, dias_libres, tarifa_dia FROM tarifas WHERE tipo = 'naviera'").all()).results || [])
        tarifas.set(x.nombre.toLowerCase(), x);

      const errores = [], detalle = [], ignoradas = new Set(), lotes = [];
      let creados = 0, actualizados = 0, nuevos = 0, repetidos = 0;
      const vistos = new Set();
      filas.forEach((f, i) => {
        const n = i + 2; // fila 1 = encabezados
        const id = str(f.despacho ?? f.id ?? f.codigo, 60);
        try {
          for (const k of Object.keys(f)) if (!COLUMNAS_USADAS.has(k) && String(f[k] ?? "").trim() !== "") ignoradas.add(k);
          if (!id) throw new Error("falta el código del despacho");
          const campos = {};
          const txt = (k, max = 200) => { const v = str(f[k], max); return v == null ? undefined : v; };
          const set = (k, v) => { if (v !== undefined && v !== null) campos[k] = v; };
          set("importador", txt("importador"));
          set("mercancia", txt("categoria_mercancia") ?? txt("mercancia"));
          set("naviera", txt("naviera"));
          set("responsable", txt("responsable"));
          set("notas", txt("causa_principal_retraso", 4000) ?? txt("notas", 4000));
          const cont = numDe(f.contenedores);
          if (cont != null) { if (!Number.isInteger(cont) || cont < 1) throw new Error("contenedores debe ser un entero mayor que 0"); campos.contenedores = cont; }
          const dl = numDe(f.dias_libres_naviera ?? f.dias_libres);
          if (dl != null) { if (!Number.isInteger(dl) || dl < 0) throw new Error("dias_libres_naviera debe ser un entero de 0 o más"); campos.dias_libres = dl; }
          const tf = numDe(f.tarifa_demoraje_dia ?? f.tarifa_demoraje);
          if (tf != null) { if (!(tf >= 0)) throw new Error("tarifa_demoraje_dia debe ser 0 o más"); campos.tarifa_demoraje = tf; }
          set("canal", canalDe(f.canal_aforo ?? f.canal));
          const fa = fechaDe(f.fecha_arribo_buque, isDate);
          if (fa) campos.fecha_arribo = fa;

          const evs = [];
          for (const [col, paso, nota] of EVENTOS_PLANTILLA) {
            const fe = fechaDe(f[col], isDate);
            if (!fe) continue;
            const k = `${id}|${paso}|${fe}`;
            if (eventosPrev.has(k)) { repetidos++; continue; }
            eventosPrev.add(k);
            evs.push({ paso, fecha: fe, nota });
          }
          const obs = norm(f.hubo_observacion_senae);
          // "hubo_observacion_senae = sí" sin fecha de respuesta: se anota la observación el día del aforo
          if (["si", "s", "true", "1", "x"].includes(obs) && !evs.some((e) => e.paso === "observacion")) {
            if ([...eventosPrev].some((k) => k.startsWith(id + "|observacion|"))) repetidos++;
            else {
              const base = evs.find((e) => e.paso === "aforo");
              if (base) { evs.push({ paso: "observacion", fecha: base.fecha, nota: "Observación de SENAE (según la plantilla)" }); eventosPrev.add(`${id}|observacion|${base.fecha}`); }
            }
          }

          const previo = existentes.get(id) || (vistos.has(id) ? {} : null);
          const st = [];
          let accion;
          if (!previo) {
            if (!campos.importador) throw new Error("para crear el despacho falta importador");
            const tar = campos.naviera ? tarifas.get(campos.naviera.toLowerCase()) : null;
            const row = {
              id, contenedores: 1, estado: "activo",
              dias_libres: tar ? tar.dias_libres : 0, tarifa_demoraje: tar ? tar.tarifa_dia : 0,
              ...campos, creado: t, actualizado: t,
            };
            const ks = Object.keys(row);
            st.push(env.DB.prepare(`INSERT INTO despachos (${ks.join(",")}) VALUES (${ks.map(() => "?").join(",")})`).bind(...ks.map((k) => row[k] ?? null)));
            accion = "creado" + (tar && (campos.dias_libres === undefined || campos.tarifa_demoraje === undefined) ? " (tarifa de la naviera)" : "");
            creados++;
          } else {
            const ks = Object.keys(campos);
            if (ks.length) st.push(env.DB.prepare(`UPDATE despachos SET ${ks.map((k) => k + " = ?").join(", ")}, actualizado = ? WHERE id = ?`).bind(...ks.map((k) => campos[k]), t, id));
            accion = ks.length || evs.length ? "actualizado" : "sin cambios";
            if (ks.length || evs.length) actualizados++;
          }
          vistos.add(id);
          for (const e of evs) st.push(env.DB.prepare("INSERT INTO eventos (despacho_id, paso, fecha, nota, creado) VALUES (?, ?, ?, ?, ?)").bind(id, e.paso, e.fecha, e.nota, t));
          if (evs.length) {
            st.push(env.DB.prepare("UPDATE despachos SET paso_actual = (SELECT paso FROM eventos WHERE despacho_id = ?1 ORDER BY fecha DESC, id DESC LIMIT 1), actualizado = ?2 WHERE id = ?1").bind(id, t));
            if (evs.some((e) => e.paso === "devolucion_vacio")) st.push(env.DB.prepare("UPDATE despachos SET estado = 'cerrado' WHERE id = ?").bind(id));
            if (!campos.fecha_arribo && evs.some((e) => e.paso === "arribo"))
              st.push(env.DB.prepare("UPDATE despachos SET fecha_arribo = ? WHERE id = ? AND fecha_arribo IS NULL").bind(evs.find((e) => e.paso === "arribo").fecha, id));
          }
          // La causa principal de retraso de la plantilla se guarda también en la memoria operativa (sin duplicar)
          const causa = txt("causa_principal_retraso", 2000);
          if (causa) {
            const base = { ...(existentes.get(id) || {}), ...campos };
            const fl = evs.length ? evs.map((e) => e.fecha).sort().pop() : hoy();
            st.push(env.DB.prepare(
              `INSERT INTO lecciones (despacho_id, paso, tipo, categoria, descripcion, importador, naviera, mercancia, canal, fecha, usuario, creado)
               SELECT ?1, NULL, 'demora', ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10 WHERE NOT EXISTS (SELECT 1 FROM lecciones WHERE despacho_id = ?1 AND descripcion = ?3)`
            ).bind(id, categoriaDe(causa), causa, base.importador ?? null, base.naviera ?? null, base.mercancia ?? null, base.canal ?? null, fl, (ctx.usuario && ctx.usuario.id) || "admin", t));
          }
          nuevos += evs.length;
          if (st.length) st.push(auditoria(env, ctx.usuario, "cargar_excel", id, null, null, { accion, campos, eventos: evs.map((e) => `${e.paso} ${e.fecha}`) }, `Carga desde Excel, fila ${n}`));
          detalle.push({ fila: n, despacho: id, accion, eventos_nuevos: evs.length });
          if (st.length) lotes.push(st);
        } catch (e) {
          errores.push({ fila: n, despacho: id || "—", error: e.message });
        }
      });

      if (!simular) {
        // Escritura atómica por grupos de filas
        for (let i = 0; i < lotes.length; i += 20) await env.DB.batch(lotes.slice(i, i + 20).flat());
      }
      const res = { simulado: simular, filas: filas.length, creados, actualizados, eventos_nuevos: nuevos, eventos_ya_registrados: repetidos, errores, detalle, columnas_ignoradas: [...ignoradas] };
      const partes = [
        `## ${simular ? "Simulación de carga (no se guardó nada)" : "Carga desde Excel completada"}`,
        tabla(["Resultado", "Cantidad"], [
          ["Filas leídas", filas.length], [simular ? "Despachos que se crearían" : "Despachos creados", creados],
          [simular ? "Despachos que se actualizarían" : "Despachos actualizados", actualizados],
          [simular ? "Eventos nuevos que se registrarían" : "Eventos nuevos registrados", nuevos],
          ["Eventos que ya estaban (no se duplican)", repetidos], ["Filas con error", errores.length],
        ]),
      ];
      if (detalle.length) partes.push("### Detalle\n" + tabla(["Fila", "Despacho", "Acción", "Eventos nuevos"], detalle.slice(0, 60).map((d) => [d.fila, d.despacho, d.accion, d.eventos_nuevos])) + (detalle.length > 60 ? `\n\n… y ${detalle.length - 60} fila(s) más.` : ""));
      if (errores.length) partes.push("### Filas con error (no se cargaron)\n" + tabla(["Fila", "Despacho", "Error"], errores.map((e) => [e.fila, e.despacho, e.error])));
      if (ignoradas.size) partes.push(`Columnas leídas pero no usadas por Galiart: ${[...ignoradas].join(", ")}.`);
      if (simular && (creados || actualizados || nuevos)) partes.push("Si todo está bien, confirma y se guardará con simular=false.");
      return { ...res, mensaje: partes.join("\n\n") };
    },
  };

  return { TOOLS, HANDLERS };
}
