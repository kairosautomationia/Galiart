// Galiart · Memoria operativa: guarda lo que falló en cada despacho (y lo que funcionó), mide dónde se pierde
// el tiempo en el flujo por día, semana, mes o año, y avisa con los antecedentes antes de repetir un error.
// Módulo aparte: solo lee las tablas existentes y escribe en la tabla nueva "lecciones".
import { auditoria } from "./agente.js";
import { PASO_NOMBRE, usd } from "./formato.js";

export const TIPOS = ["falla", "demora", "observacion_senae", "costo", "buena_practica"];
export const TIPO_NOMBRE = { falla: "Falla", demora: "Demora", observacion_senae: "Observación SENAE", costo: "Costo extra", buena_practica: "Buena práctica" };
export const CATEGORIAS = ["documentos", "permisos", "clasificacion", "senae", "naviera", "deposito", "transporte", "importador", "pago", "otro"];
const CAT_NOMBRE = {
  documentos: "Documentos", permisos: "Permisos y control previo", clasificacion: "Clasificación arancelaria", senae: "SENAE y aforo",
  naviera: "Naviera", deposito: "Depósito", transporte: "Transporte", importador: "Importador", pago: "Pagos y tributos", otro: "Otro",
};
const PERIODOS = ["dia", "semana", "mes", "anio", "todo"];
const PER_NOMBRE = { dia: "Día", semana: "Semana", mes: "Mes", anio: "Año", todo: "Todo el historial" };
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

const paso = (p) => (p ? PASO_NOMBRE[p] || p : "General");
const r1 = (n) => Math.round(n * 10) / 10;
const r2 = (n) => Math.round(n * 100) / 100;
const cel = (v) => String(v ?? "—").replace(/\|/g, "/").replace(/\n/g, " ");
const tabla = (cab, filas) =>
  !filas.length ? "" : `| ${cab.join(" | ")} |\n| ${cab.map(() => "---").join(" | ")} |\n` + filas.map((f) => `| ${f.map(cel).join(" | ")} |`).join("\n");
const sumaDias = (f, n) => new Date(Date.parse(f + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const entre = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 864e5);
const var_ = (a, b) => (b ? Math.round(((a - b) / b) * 100) : null);

// Clasifica una causa escrita en lenguaje libre (para cargas de Excel y lecciones sin categoría)
export function categoriaDe(texto, pasoX) {
  const t = String(texto || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const reglas = [
    ["permisos", /permis|control previo|registro sanitario|arcsa|agrocalidad|inen|licencia|mipro/],
    ["clasificacion", /clasific|partida|arancel|subpartida/],
    ["documentos", /factura|document|bl\b|b\/l|conocimiento|certificado|origen|packing|poliza|firma/],
    ["senae", /senae|aforo|observaci|ecuapass|duda razonable|valoracion|vistador/],
    ["naviera", /naviera|buque|transbordo|demoraje|contenedor|vacio|bl liberado|liberacion/],
    ["deposito", /deposito|almacen|bodegaje|patio|turno/],
    ["transporte", /transport|camion|chofer|trafico|carga|retiro/],
    ["pago", /pago|tributo|liquidaci|banco|transferencia|garantia/],
    ["importador", /cliente|importador|no envi|no respond|fondos/],
  ];
  for (const [c, re] of reglas) if (re.test(t)) return c;
  const porPaso = { documentos: "documentos", clasificacion: "clasificacion", control_previo: "permisos", aforo: "senae", observacion: "senae", tributos_pagados: "pago", liquidacion: "pago", transporte: "transporte", retiro: "transporte", ingreso_deposito: "deposito", devolucion_vacio: "naviera", arribo: "naviera" };
  return porPaso[pasoX] || "otro";
}

// Rango de fechas del periodo pedido (fechas de Ecuador)
function rango(a, hoy) {
  const periodo = PERIODOS.includes(a.periodo) ? a.periodo : "mes";
  const H = hoy();
  if (a.desde || a.hasta) {
    const desde = a.desde || "2000-01-01", hasta = a.hasta || H;
    return { periodo: "rango", desde, hasta, nombre: `Del ${desde} al ${hasta}` };
  }
  let ref = String(a.fecha || H).trim();
  if (/^\d{4}$/.test(ref)) ref += periodo === "anio" ? "-01-01" : "-12-31";
  else if (/^\d{4}-\d{2}$/.test(ref)) ref += "-01";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ref) || isNaN(Date.parse(ref))) ref = H;
  const y = +ref.slice(0, 4), m = +ref.slice(5, 7);
  if (periodo === "dia") return { periodo, desde: ref, hasta: ref, nombre: `Día ${ref}` };
  if (periodo === "semana") {
    const dow = (new Date(ref + "T00:00:00Z").getUTCDay() + 6) % 7; // lunes = 0
    const desde = sumaDias(ref, -dow), hasta = sumaDias(desde, 6);
    return { periodo, desde, hasta, nombre: `Semana del ${desde} al ${hasta}` };
  }
  if (periodo === "mes") {
    const desde = `${y}-${String(m).padStart(2, "0")}-01`;
    const hasta = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    return { periodo, desde, hasta, nombre: `${MESES[m - 1][0].toUpperCase() + MESES[m - 1].slice(1)} ${y}` };
  }
  if (periodo === "anio") return { periodo, desde: `${y}-01-01`, hasta: `${y}-12-31`, nombre: `Año ${y}` };
  return { periodo: "todo", desde: "2000-01-01", hasta: H, nombre: "Todo el historial" };
}

export function crearMemoria({ PASOS, ToolError, str, isDate, nowIso, hoy, conCosto, SEL, REPORTE_URI }) {
  const ui = { ui: { resourceUri: REPORTE_URI }, "ui/resourceUri": REPORTE_URI };

  const TOOLS = [
    {
      name: "registrar_leccion",
      title: "Guardar lección en la memoria",
      description:
        "Guarda en la memoria operativa lo que pasó en un despacho para no repetirlo: qué falló o se demoró, en qué paso del flujo, la causa, cuánto costó o cuántos días se perdieron, y qué hacer la próxima vez (acción preventiva). También sirve para guardar una buena práctica que funcionó. Úsala cuando el usuario cuente un problema, una observación de SENAE, una demora o un aprendizaje, y propónla cuando un despacho se cierre con costo extra o tuvo observación.",
      inputSchema: {
        type: "object",
        properties: {
          despacho_id: { type: "string", description: "Despacho donde ocurrió (opcional si es una lección general)" },
          tipo: { type: "string", enum: TIPOS, description: "falla, demora, observacion_senae, costo o buena_practica" },
          paso: { type: "string", enum: PASOS, description: "Paso del flujo afectado" },
          descripcion: { type: "string", minLength: 5, description: "Qué pasó y por qué (la causa)" },
          accion_preventiva: { type: "string", description: "Qué hacer la próxima vez para evitarlo" },
          categoria: { type: "string", enum: CATEGORIAS, description: "Área de la causa; si no se indica se deduce del texto" },
          impacto_usd: { type: "number", minimum: 0, description: "Dinero perdido por esto, si se sabe" },
          dias_perdidos: { type: "integer", minimum: 0, description: "Días de retraso que causó, si se sabe" },
          fecha: { type: "string", description: "AAAA-MM-DD en que ocurrió; por defecto hoy" },
        },
        required: ["tipo", "descripcion"],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    {
      name: "memoria_operativa",
      title: "Memoria operativa",
      description:
        "Resume cómo estuvo la operación en un periodo (día, semana, mes, año o todo el historial) y qué se aprendió: despachos movidos y cerrados, costo extra y días perdidos, en qué pasos del flujo se pierde más tiempo comparado con lo habitual, causas más repetidas, navieras e importadores con más problemas, lecciones guardadas y recomendaciones para no repetir errores. Compara con el periodo anterior. Úsala para \"cómo estuvo la semana\", \"balance del mes\", \"qué aprendimos este año\", \"dónde nos demoramos\" o \"qué errores se repiten\".",
      inputSchema: {
        type: "object",
        properties: {
          periodo: { type: "string", enum: PERIODOS, default: "mes" },
          fecha: { type: "string", description: "Fecha de referencia: AAAA-MM-DD, AAAA-MM (un mes) o AAAA (un año). Por defecto hoy" },
          desde: { type: "string", description: "Inicio de un rango libre AAAA-MM-DD" },
          hasta: { type: "string", description: "Fin de un rango libre AAAA-MM-DD" },
        },
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true },
      _meta: ui,
    },
    {
      name: "consultar_antecedentes",
      title: "Antecedentes de la memoria",
      description:
        "Antes de avanzar un despacho, busca en la memoria operativa qué falló en casos parecidos (mismo importador, naviera, mercancía o paso) y devuelve las acciones preventivas y el historial de esa naviera o importador (excesos, observaciones, días promedio). Úsala para \"qué debo cuidar con este despacho\", \"qué problemas ha tenido este importador\" o \"cómo nos ha ido con esta naviera\".",
      inputSchema: {
        type: "object",
        properties: {
          despacho_id: { type: "string", description: "Toma importador, naviera y mercancía de este despacho" },
          importador: { type: "string" },
          naviera: { type: "string" },
          mercancia: { type: "string" },
          paso: { type: "string", enum: PASOS },
          limite: { type: "integer", minimum: 1, maximum: 50, default: 10 },
        },
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true },
    },
    {
      name: "archivar_leccion",
      title: "Archivar lección",
      description: "Saca una lección de la memoria activa cuando ya no aplica (por ejemplo, la naviera cambió su proceso). No se borra: queda en el historial de cambios.",
      inputSchema: {
        type: "object",
        properties: { id: { type: "integer" }, motivo: { type: "string", minLength: 3 } },
        required: ["id", "motivo"],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
  ];

  // Lecciones parecidas a un despacho (o a unos criterios), ordenadas por coincidencia y reciente
  async function parecidas(env, c, lim = 10, excluir = null) {
    const conds = [], bind = [];
    const add = (col, v, like) => {
      if (!v) return;
      conds.push(like ? `(CASE WHEN ${col} LIKE ? ESCAPE '\\' THEN 1 ELSE 0 END)` : `(CASE WHEN ${col} = ? COLLATE NOCASE THEN 1 ELSE 0 END)`);
      bind.push(like ? `%${String(v).replace(/[\\%_]/g, (x) => "\\" + x)}%` : v);
    };
    add("importador", c.importador);
    add("naviera", c.naviera);
    add("mercancia", c.mercancia, true);
    add("paso", c.paso);
    if (!conds.length) return [];
    const puntaje = conds.join(" + ");
    const r = await env.DB.prepare(
      `SELECT * FROM (SELECT l.*, (${puntaje}) AS coincide FROM lecciones l WHERE l.activa = 1 ${excluir ? "AND (l.despacho_id IS NULL OR l.despacho_id <> ?)" : ""})
       WHERE coincide > 0 ORDER BY coincide DESC, CASE tipo WHEN 'buena_practica' THEN 1 ELSE 0 END, fecha DESC, id DESC LIMIT ?`
    ).bind(...bind, ...(excluir ? [excluir] : []), lim).all();
    return r.results || [];
  }

  function porque(l, c) {
    const m = [];
    if (c.importador && l.importador && l.importador.toLowerCase() === c.importador.toLowerCase()) m.push("mismo importador");
    if (c.naviera && l.naviera && l.naviera.toLowerCase() === c.naviera.toLowerCase()) m.push("misma naviera");
    if (c.mercancia && l.mercancia && l.mercancia.toLowerCase().includes(String(c.mercancia).toLowerCase())) m.push("misma mercancía");
    if (c.paso && l.paso === c.paso) m.push("mismo paso");
    return m.join(", ");
  }

  const HANDLERS = {
    async registrar_leccion(env, a, ctx = {}) {
      if (!TIPOS.includes(a.tipo)) throw new ToolError("tipo debe ser falla, demora, observacion_senae, costo o buena_practica");
      const descripcion = str(a.descripcion, 2000);
      if (!descripcion || descripcion.length < 5) throw new ToolError("Describe qué pasó y por qué");
      if (a.paso !== undefined && !PASOS.includes(a.paso)) throw new ToolError("paso no válido");
      if (a.categoria !== undefined && !CATEGORIAS.includes(a.categoria)) throw new ToolError("categoria no válida");
      const fecha = a.fecha ?? hoy();
      if (!isDate(fecha)) throw new ToolError("fecha debe ser AAAA-MM-DD");
      const imp = a.impacto_usd == null ? null : Number(a.impacto_usd);
      if (imp != null && !(imp >= 0)) throw new ToolError("impacto_usd debe ser 0 o más");
      const dp = a.dias_perdidos == null ? null : Number(a.dias_perdidos);
      if (dp != null && (!Number.isInteger(dp) || dp < 0)) throw new ToolError("dias_perdidos debe ser un entero de 0 o más");
      let d = null;
      const id = str(a.despacho_id, 60);
      if (id) {
        d = await env.DB.prepare("SELECT id, importador, naviera, mercancia, canal FROM despachos WHERE id = ?").bind(id).first();
        if (!d) throw new ToolError(`No existe el despacho ${id}`);
      }
      const fila = {
        despacho_id: d ? d.id : null, paso: a.paso || null, tipo: a.tipo, categoria: a.categoria || categoriaDe(descripcion, a.paso),
        descripcion, accion_preventiva: str(a.accion_preventiva, 1000), impacto_usd: imp, dias_perdidos: dp,
        importador: d ? d.importador : null, naviera: d ? d.naviera : null, mercancia: d ? d.mercancia : null, canal: d ? d.canal : null,
        fecha, usuario: (ctx.usuario && ctx.usuario.id) || "admin", creado: nowIso(),
      };
      const ks = Object.keys(fila);
      const [ins] = await env.DB.batch([
        env.DB.prepare(`INSERT INTO lecciones (${ks.join(",")}) VALUES (${ks.map(() => "?").join(",")})`).bind(...ks.map((k) => fila[k])),
        auditoria(env, ctx.usuario, "registrar_leccion", fila.despacho_id, null, null, { tipo: fila.tipo, paso: fila.paso, categoria: fila.categoria, descripcion }, null),
      ]);
      const lid = ins && ins.meta ? ins.meta.last_row_id : null;
      const sim = d ? (await parecidas(env, { importador: d.importador, naviera: d.naviera, paso: fila.paso }, 4, d.id)).filter((l) => l.id !== lid) : [];
      const partes = [
        `## Lección guardada en la memoria operativa${lid ? ` · N° ${lid}` : ""}`,
        tabla(["Dato", "Valor"], [
          ["Tipo", TIPO_NOMBRE[fila.tipo]], ["Despacho", fila.despacho_id || "General"], ["Paso del flujo", paso(fila.paso)],
          ["Área de la causa", CAT_NOMBRE[fila.categoria]], ["Qué pasó", descripcion], ["Qué hacer la próxima vez", fila.accion_preventiva || "—"],
          ...(imp != null ? [["Impacto", usd(imp)]] : []), ...(dp != null ? [["Días perdidos", dp]] : []),
        ]),
      ];
      if (!fila.accion_preventiva && fila.tipo !== "buena_practica") partes.push("Falta la acción preventiva: pregúntale al usuario qué harían distinto la próxima vez y vuelve a guardarla para que la memoria la recomiende.");
      if (sim.length) partes.push(`### Ya había pasado antes (${sim.length})\n` + tabla(["N°", "Fecha", "Despacho", "Qué pasó", "Prevención"], sim.map((l) => [l.id, l.fecha, l.despacho_id || "—", l.descripcion, l.accion_preventiva])) + "\n\nEs un error que se repite: conviene volver la acción preventiva un paso fijo del proceso.");
      return { leccion: { id: lid, ...fila }, repetidas: sim, mensaje: partes.join("\n\n") };
    },

    async archivar_leccion(env, a, ctx = {}) {
      const id = Number(a.id);
      const motivo = str(a.motivo, 500);
      if (!Number.isInteger(id)) throw new ToolError("id debe ser el N° de la lección");
      if (!motivo || motivo.length < 3) throw new ToolError("Indica el motivo");
      const l = await env.DB.prepare("SELECT * FROM lecciones WHERE id = ?").bind(id).first();
      if (!l) throw new ToolError(`No existe la lección N° ${id}`);
      await env.DB.batch([
        env.DB.prepare("UPDATE lecciones SET activa = 0 WHERE id = ?").bind(id),
        auditoria(env, ctx.usuario, "archivar_leccion", l.despacho_id, null, { id, descripcion: l.descripcion, activa: !!l.activa }, { id, activa: false }, motivo),
      ]);
      return { leccion: { ...l, activa: 0 }, mensaje: `## Lección N° ${id} archivada\n\nYa no se recomendará en los antecedentes. Sigue en el historial de cambios.` };
    },

    async consultar_antecedentes(env, a) {
      const lim = Math.min(50, Math.max(1, Number(a.limite) || 10));
      const c = { importador: str(a.importador, 200), naviera: str(a.naviera, 200), mercancia: str(a.mercancia, 200), paso: PASOS.includes(a.paso) ? a.paso : null };
      let excluir = null, titulo;
      if (a.despacho_id) {
        const d = await env.DB.prepare("SELECT id, importador, naviera, mercancia, paso_actual FROM despachos WHERE id = ?").bind(str(a.despacho_id, 60)).first();
        if (!d) throw new ToolError(`No existe el despacho ${a.despacho_id}`);
        c.importador ??= d.importador; c.naviera ??= d.naviera; c.mercancia ??= d.mercancia;
        excluir = d.id;
        titulo = `Antecedentes para ${d.id}`;
      }
      if (!c.importador && !c.naviera && !c.mercancia && !c.paso) throw new ToolError("Indica un despacho, importador, naviera, mercancía o paso");
      titulo ||= "Antecedentes · " + [c.importador, c.naviera, c.mercancia, c.paso && paso(c.paso)].filter(Boolean).join(" · ");
      const lecciones = await parecidas(env, c, lim, excluir);

      // Historial medido de la naviera y del importador (despachos con arribo)
      const hist = {};
      for (const [k, col] of [["naviera", "naviera"], ["importador", "importador"]]) {
        if (!c[k]) continue;
        const r = await env.DB.prepare(`SELECT ${SEL} FROM despachos d WHERE d.${col} = ? COLLATE NOCASE ORDER BY d.actualizado DESC LIMIT 300`).bind(c[k]).all();
        const ds = await Promise.all((r.results || []).map((x) => conCosto(env, x)));
        const conArribo = ds.filter((x) => x.dias_transcurridos != null);
        const exc = conArribo.filter((x) => x.dias_excedidos > 0);
        const obs = ds.length
          ? (await env.DB.prepare(`SELECT COUNT(DISTINCT e.despacho_id) n FROM eventos e JOIN despachos d ON d.id = e.despacho_id WHERE d.${col} = ? COLLATE NOCASE AND e.paso = 'observacion'`).bind(c[k]).first()).n
          : 0;
        hist[k] = {
          nombre: c[k], despachos: ds.length, con_exceso: exc.length,
          pct_exceso: conArribo.length ? Math.round((exc.length / conArribo.length) * 100) : null,
          dias_excedidos_promedio: exc.length ? r1(exc.reduce((s, x) => s + x.dias_excedidos, 0) / exc.length) : 0,
          costo_extra_total: r2(ds.reduce((s, x) => s + (x.costo_extra || 0), 0)),
          con_observacion: obs,
        };
      }
      const partes = [`## ${titulo}`];
      const hf = Object.entries(hist).map(([k, h]) => [k === "naviera" ? "Naviera" : "Importador", h.nombre, h.despachos, h.pct_exceso == null ? "—" : `${h.con_exceso} (${h.pct_exceso}%)`, h.dias_excedidos_promedio, usd(h.costo_extra_total), h.con_observacion]);
      if (hf.length) partes.push("### Historial medido\n" + tabla(["", "Nombre", "Despachos", "Se pasaron de días libres", "Días excedidos promedio", "Costo extra total", "Con observación SENAE"], hf));
      if (lecciones.length) {
        partes.push("### Lo que ya nos pasó en casos parecidos\n" + tabla(["N°", "Fecha", "Tipo", "Paso", "Qué pasó", "Qué hacer", "Coincide en"],
          lecciones.map((l) => [l.id, l.fecha, TIPO_NOMBRE[l.tipo], paso(l.paso), l.descripcion, l.accion_preventiva, porque(l, c)])));
        const acc = [...new Set(lecciones.filter((l) => l.accion_preventiva && l.tipo !== "buena_practica").map((l) => l.accion_preventiva))].slice(0, 5);
        if (acc.length) partes.push("### Para no repetirlo\n" + acc.map((x) => `- ${x}`).join("\n"));
      } else partes.push("No hay lecciones guardadas para casos parecidos. Cuando algo falle, guárdalo con registrar_leccion para que la próxima vez aparezca aquí.");
      return { criterios: c, historial: hist, lecciones, mensaje: partes.join("\n\n") };
    },

    async memoria_operativa(env, a) {
      const R = rango(a, hoy);
      const H = hoy();
      const hasta = R.hasta > H ? H : R.hasta;
      const largo = entre(R.desde, R.hasta) + 1;
      const prev = { desde: sumaDias(R.desde, -largo), hasta: sumaDias(R.desde, -1) };

      // Eventos de los despachos con actividad en el periodo o en el anterior (para comparar), en pocas consultas
      const ev = (await env.DB.prepare(
        `SELECT e.despacho_id, e.paso, e.fecha, e.id FROM eventos e
         WHERE e.despacho_id IN (SELECT DISTINCT despacho_id FROM eventos WHERE fecha BETWEEN ? AND ? LIMIT 3000)
         ORDER BY e.despacho_id, e.fecha, e.id`
      ).bind(R.periodo === "todo" ? "0000-01-01" : prev.desde, hasta).all()).results || [];
      const porD = new Map();
      for (const e of ev) (porD.get(e.despacho_id) || porD.set(e.despacho_id, []).get(e.despacho_id)).push(e);

      // Tiempo en cada paso = días hasta el siguiente evento. Se cuenta en el periodo donde termina.
      const tramos = (desde, h) => {
        const m = {};
        for (const [id, es] of porD) for (let i = 0; i < es.length - 1; i++) {
          const fin = es[i + 1].fecha;
          if (fin < desde || fin > h) continue;
          const dd = entre(es[i].fecha, fin);
          const x = (m[es[i].paso] ||= { n: 0, dias: 0, max: -1, max_id: null });
          x.n++; x.dias += dd; if (dd > x.max) (x.max = dd), (x.max_id = id);
        }
        return m;
      };
      const tAct = tramos(R.desde, hasta);
      const tPrev = R.periodo === "todo" ? {} : tramos(prev.desde, prev.hasta);
      // Línea base: todo el historial (para saber si un paso estuvo más lento que lo habitual)
      const base = (await env.DB.prepare(
        `SELECT a.paso, COUNT(*) n, AVG(julianday(b.fecha) - julianday(a.fecha)) prom FROM eventos a
         JOIN eventos b ON b.id = (SELECT id FROM eventos x WHERE x.despacho_id = a.despacho_id AND (x.fecha > a.fecha OR (x.fecha = a.fecha AND x.id > a.id)) ORDER BY x.fecha, x.id LIMIT 1)
         GROUP BY a.paso`
      ).all()).results || [];
      const baseP = Object.fromEntries(base.map((b) => [b.paso, { n: b.n, prom: r1(b.prom || 0) }]));
      const pasosTiempo = Object.entries(tAct).map(([p, x]) => {
        const prom = r1(x.dias / x.n), hab = baseP[p] ? baseP[p].prom : null;
        return { paso: p, nombre: paso(p), tramos: x.n, dias_total: x.dias, dias_promedio: prom, habitual: hab,
          mas_lento: hab != null && baseP[p].n >= 3 && prom >= hab * 1.3 && prom - hab >= 1, mas_largo: { dias: x.max, despacho: x.max_id },
          anterior: tPrev[p] ? r1(tPrev[p].dias / tPrev[p].n) : null };
      }).sort((x, y) => y.dias_total - x.dias_total);

      // Despachos con actividad, cerrados, costos y excesos
      const ids = [...porD.keys()].filter((id) => porD.get(id).some((e) => e.fecha >= R.desde && e.fecha <= hasta));
      const ds = [];
      for (let i = 0; i < ids.length; i += 90) {
        const p = ids.slice(i, i + 90);
        const r = await env.DB.prepare(`SELECT ${SEL} FROM despachos d WHERE d.id IN (${p.map(() => "?").join(",")})`).bind(...p).all();
        ds.push(...(await Promise.all((r.results || []).map((x) => conCosto(env, x)))));
      }
      const cierre = (id) => { const c = porD.get(id).filter((e) => e.paso === "devolucion_vacio").pop(); return c ? c.fecha : null; };
      const cerrados = ds.filter((d) => { const c = cierre(d.id); return d.estado === "cerrado" && c && c >= R.desde && c <= hasta; });
      const cicloDe = (d) => { const es = porD.get(d.id); return entre(es[0].fecha, cierre(d.id)); };
      const ciclo = cerrados.length ? r1(cerrados.reduce((s, d) => s + cicloDe(d), 0) / cerrados.length) : null;
      const conProblema = ds.filter((d) => d.dias_excedidos > 0 || porD.get(d.id).some((e) => e.paso === "observacion" && e.fecha >= R.desde && e.fecha <= hasta));
      const costo = r2(cerrados.reduce((s, d) => s + (d.costo_extra || 0), 0));
      const costoActivos = r2(ds.filter((d) => d.estado === "activo").reduce((s, d) => s + (d.costo_extra || 0), 0));
      const diasExc = ds.reduce((s, d) => s + (d.dias_excedidos || 0), 0);
      const observaciones = ev.filter((e) => e.paso === "observacion" && e.fecha >= R.desde && e.fecha <= hasta).length;
      const fisicos = ds.filter((d) => d.canal === "fisico").length;

      // Periodo anterior (para comparar)
      let anterior = null;
      if (R.periodo !== "todo") {
        const cerrP = [...porD.keys()].filter((id) => { const c = cierre(id); return c && c >= prev.desde && c <= prev.hasta; });
        let costoP = 0, cicloP = null;
        if (cerrP.length) {
          const r = await env.DB.prepare(`SELECT ${SEL} FROM despachos d WHERE d.id IN (${cerrP.slice(0, 90).map(() => "?").join(",")})`).bind(...cerrP.slice(0, 90)).all();
          const dp = await Promise.all((r.results || []).map((x) => conCosto(env, x)));
          costoP = r2(dp.reduce((s, d) => s + (d.costo_extra || 0), 0));
          cicloP = r1(cerrP.reduce((s, id) => s + entre(porD.get(id)[0].fecha, cierre(id)), 0) / cerrP.length);
        }
        anterior = { desde: prev.desde, hasta: prev.hasta, cerrados: cerrP.length, costo_extra_cerrados: costoP, ciclo_promedio: cicloP,
          observaciones: ev.filter((e) => e.paso === "observacion" && e.fecha >= prev.desde && e.fecha <= prev.hasta).length };
      }

      // Agrupaciones por naviera e importador
      const grupo = (k) => {
        const m = {};
        for (const d of ds) {
          const v = d[k] || "Sin dato";
          const x = (m[v] ||= { despachos: 0, con_exceso: 0, dias_excedidos: 0, costo_extra: 0, observaciones: 0 });
          x.despachos++; if (d.dias_excedidos > 0) x.con_exceso++;
          x.dias_excedidos += d.dias_excedidos || 0; x.costo_extra = r2(x.costo_extra + (d.costo_extra || 0));
          if (porD.get(d.id).some((e) => e.paso === "observacion")) x.observaciones++;
        }
        return Object.entries(m).map(([nombre, v]) => ({ nombre, ...v })).sort((a, b) => b.costo_extra - a.costo_extra || b.dias_excedidos - a.dias_excedidos);
      };
      const navieras = grupo("naviera"), importadores = grupo("importador");

      // Lecciones del periodo y causas que más se repiten (historial completo activo)
      const lecP = (await env.DB.prepare("SELECT * FROM lecciones WHERE fecha BETWEEN ? AND ? ORDER BY fecha DESC, id DESC LIMIT 100").bind(R.desde, hasta).all()).results || [];
      const causas = (await env.DB.prepare(
        "SELECT categoria, COUNT(*) n, COALESCE(SUM(impacto_usd),0) usd, COALESCE(SUM(dias_perdidos),0) dias FROM lecciones WHERE activa = 1 AND tipo <> 'buena_practica' AND fecha BETWEEN ? AND ? GROUP BY categoria ORDER BY n DESC, usd DESC"
      ).bind(R.desde, hasta).all()).results || [];
      const conLeccion = new Set((await env.DB.prepare("SELECT DISTINCT despacho_id FROM lecciones WHERE despacho_id IS NOT NULL").all()).results.map((x) => x.despacho_id));
      const sinLeccion = conProblema.filter((d) => !conLeccion.has(d.id)).map((d) => ({ id: d.id, importador: d.importador, motivo: d.dias_excedidos > 0 ? `excedió ${d.dias_excedidos} día(s) · ${usd(d.costo_extra)}` : "tuvo observación de SENAE" }));

      // Recomendaciones (reglas simples sobre los datos)
      const rec = [];
      const lento = pasosTiempo.filter((p) => p.mas_lento).sort((x, y) => (y.dias_promedio - y.habitual) - (x.dias_promedio - x.habitual))[0];
      const cuello = lento || pasosTiempo[0];
      if (cuello) {
        const acc = (await env.DB.prepare("SELECT accion_preventiva FROM lecciones WHERE activa = 1 AND paso = ? AND accion_preventiva IS NOT NULL ORDER BY fecha DESC LIMIT 2").bind(cuello.paso).all()).results.map((x) => x.accion_preventiva);
        rec.push(lento
          ? `El paso **${cuello.nombre}** fue el más lento frente a lo habitual (${cuello.dias_promedio} días contra ${cuello.habitual}).${acc.length ? " Según la memoria: " + acc.join(" / ") : " Aún no hay una acción preventiva guardada para ese paso."}`
          : `Donde más tiempo se acumuló fue **${cuello.nombre}** (${cuello.dias_total} días en ${cuello.tramos} despacho(s)).${acc.length ? " Según la memoria: " + acc.join(" / ") : ""}`);
      }
      const nv = navieras.find((n) => n.con_exceso > 0 && n.nombre !== "Sin dato");
      if (nv) rec.push(`**${nv.nombre}** concentra ${nv.con_exceso} despacho(s) con días libres excedidos (${usd(nv.costo_extra)}). Revisa sus días libres con configurar_tarifa y pide el retiro antes del penúltimo día.`);
      if (causas[0]) {
        const ap = await env.DB.prepare("SELECT accion_preventiva FROM lecciones WHERE activa = 1 AND categoria = ? AND accion_preventiva IS NOT NULL ORDER BY fecha DESC LIMIT 1").bind(causas[0].categoria).first();
        rec.push(`La causa más repetida fue **${CAT_NOMBRE[causas[0].categoria] || causas[0].categoria}** (${causas[0].n} ${causas[0].n === 1 ? "vez" : "veces"}). ${ap ? `Vuelve un control fijo del proceso: ${ap.accion_preventiva}.` : "Define una acción preventiva y vuélvela un control fijo del proceso."}`);
      }
      const imp = importadores.find((x) => x.observaciones > 1);
      if (imp) rec.push(`**${imp.nombre}** tuvo observaciones de SENAE en ${imp.observaciones} despachos: revisa su documentación y clasificación antes de transmitir la DAI.`);
      if (sinLeccion.length) rec.push(`${sinLeccion.length} despacho(s) con problemas no tienen lección guardada (${sinLeccion.slice(0, 5).map((x) => x.id).join(", ")}). Pregunta qué pasó y guárdalo con registrar_leccion.`);
      if (!rec.length) rec.push(ds.length ? "Periodo sin excesos ni observaciones: guarda lo que funcionó como buena práctica." : "No hubo movimiento en este periodo.");

      const res = {
        vista: "memoria", periodo: R.periodo, nombre: R.nombre, desde: R.desde, hasta,
        despachos_con_movimiento: ds.length, cerrados: cerrados.length, con_problema: conProblema.length,
        costo_extra_cerrados: costo, costo_extra_activos: costoActivos, dias_excedidos: diasExc, observaciones, aforo_fisico: fisicos,
        ciclo_promedio: ciclo, anterior,
        pasos: pasosTiempo, navieras: navieras.slice(0, 8), importadores: importadores.slice(0, 8),
        causas: causas.map((c) => ({ ...c, nombre: CAT_NOMBRE[c.categoria] || c.categoria })),
        lecciones: lecP.map((l) => ({ id: l.id, fecha: l.fecha, despacho_id: l.despacho_id, tipo: l.tipo, tipo_nombre: TIPO_NOMBRE[l.tipo], paso: l.paso, paso_nombre: l.paso ? paso(l.paso) : null, descripcion: l.descripcion, accion_preventiva: l.accion_preventiva, activa: l.activa })),
        sin_leccion: sinLeccion, recomendaciones: rec,
      };

      // Texto
      const flecha = (a, b, menosEsMejor = true) => { const v = var_(a, b); if (v == null || v === 0) return ""; const bien = menosEsMejor ? v < 0 : v > 0; return ` (${v > 0 ? "+" : ""}${v}% ${bien ? "🟢" : "🔴"})`; };
      const partes = [`## Memoria operativa · ${R.nombre}`, `${R.desde} al ${hasta}${hasta < R.hasta ? " (hasta hoy)" : ""}`];
      partes.push(tabla(["Indicador", "Valor", ...(anterior ? ["Periodo anterior"] : [])], [
        ["Despachos con movimiento", ds.length, ...(anterior ? ["—"] : [])],
        ["Despachos cerrados", cerrados.length, ...(anterior ? [anterior.cerrados] : [])],
        ["Ciclo promedio (documentos → devolución del vacío)", ciclo == null ? "—" : `${ciclo} días${anterior && anterior.ciclo_promedio ? flecha(ciclo, anterior.ciclo_promedio) : ""}`, ...(anterior ? [anterior.ciclo_promedio == null ? "—" : `${anterior.ciclo_promedio} días`] : [])],
        ["Costo extra de los cerrados", `${usd(costo)}${anterior ? flecha(costo, anterior.costo_extra_cerrados) : ""}`, ...(anterior ? [usd(anterior.costo_extra_cerrados)] : [])],
        ["Costo extra acumulado en activos", usd(costoActivos), ...(anterior ? ["—"] : [])],
        ["Días libres excedidos (suma)", diasExc, ...(anterior ? ["—"] : [])],
        ["Observaciones de SENAE", `${observaciones}${anterior ? flecha(observaciones, anterior.observaciones) : ""}`, ...(anterior ? [anterior.observaciones] : [])],
        ["Despachos con algún problema", conProblema.length, ...(anterior ? ["—"] : [])],
      ]));
      if (pasosTiempo.length)
        partes.push("### Dónde se va el tiempo en el flujo\nDías que pasan desde cada paso hasta el siguiente.\n\n" + tabla(["Paso", "Despachos", "Días promedio", "Habitual", "Más largo", "Alerta"],
          pasosTiempo.slice(0, 10).map((p) => [p.nombre, p.tramos, p.dias_promedio, p.habitual ?? "—", `${p.mas_largo.dias} d (${p.mas_largo.despacho})`, p.mas_lento ? "🔴 Más lento que lo habitual" : ""])));
      const nvF = navieras.filter((n) => n.con_exceso || n.observaciones);
      if (nvF.length) partes.push("### Navieras\n" + tabla(["Naviera", "Despachos", "Con exceso", "Días excedidos", "Costo extra", "Con observación"], nvF.map((n) => [n.nombre, n.despachos, n.con_exceso, n.dias_excedidos, usd(n.costo_extra), n.observaciones])));
      if (causas.length) partes.push("### Causas que más se repitieron\n" + tabla(["Área", "Veces", "Impacto", "Días perdidos"], res.causas.map((c) => [c.nombre, c.n, usd(c.usd), c.dias])));
      if (lecP.length) partes.push("### Lecciones guardadas en el periodo\n" + tabla(["N°", "Fecha", "Despacho", "Tipo", "Paso", "Qué pasó", "Qué hacer"], res.lecciones.slice(0, 15).map((l) => [l.id, l.fecha, l.despacho_id || "General", l.tipo_nombre, l.paso_nombre || "—", l.descripcion, l.accion_preventiva])));
      partes.push("### Recomendaciones\n" + rec.map((x) => `- ${x}`).join("\n"));
      res.mensaje = partes.join("\n\n");
      return res;
    },
  };

  // Antecedentes compactos para leer_despacho y para un despacho nuevo
  async function avisos(env, d) {
    if (!d || (!d.importador && !d.naviera && !d.mercancia)) return [];
    const propias = (await env.DB.prepare("SELECT * FROM lecciones WHERE despacho_id = ? AND activa = 1 ORDER BY fecha DESC, id DESC LIMIT 5").bind(d.id).all()).results || [];
    const otras = await parecidas(env, { importador: d.importador, naviera: d.naviera, mercancia: d.mercancia }, 3, d.id);
    return [...propias.map((l) => ({ ...l, propia: true })), ...otras.map((l) => ({ ...l, motivo: porque(l, d) }))];
  }

  return { TOOLS, HANDLERS, avisos };
}

// Sección de texto para el detalle de un despacho
export function mdAvisos(lista) {
  if (!lista || !lista.length) return "";
  const propias = lista.filter((l) => l.propia), otras = lista.filter((l) => !l.propia);
  const p = [];
  if (propias.length) p.push("### Lecciones de este despacho\n" + propias.map((l) => `- N° ${l.id} · ${TIPO_NOMBRE[l.tipo]}${l.paso ? ` en ${paso(l.paso)}` : ""}: ${l.descripcion}${l.accion_preventiva ? ` → **${l.accion_preventiva}**` : ""}`).join("\n"));
  if (otras.length) p.push("### ⚠️ Antecedentes de la memoria operativa\n" + otras.map((l) => `- ${l.fecha} · ${l.despacho_id || "General"} (${l.motivo}): ${l.descripcion}${l.accion_preventiva ? ` → **${l.accion_preventiva}**` : ""}`).join("\n"));
  return p.join("\n\n");
}
