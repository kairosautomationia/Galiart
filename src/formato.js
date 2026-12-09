// Galiart · Presentación de resultados: vista para la tarjeta visual y texto en Markdown para el chat.

export const FASES = [
  ["Documentos", ["documentos", "clasificacion", "control_previo", "manifiesto"]],
  ["Declaración y pago", ["dai_transmitida", "liquidacion", "tributos_pagados", "canal_asignado"]],
  ["Puerto y aforo", ["arribo", "ingreso_deposito", "carta_salida", "posicionamiento", "aforo", "observacion", "salida_autorizada"]],
  ["Retiro y entrega", ["turno_retiro", "retiro", "transporte", "entrega", "devolucion_vacio"]],
];

export const PASO_NOMBRE = {
  documentos: "Documentos recibidos", clasificacion: "Clasificación", control_previo: "Control previo",
  manifiesto: "Manifiesto", dai_transmitida: "DAI transmitida", liquidacion: "Liquidación",
  tributos_pagados: "Tributos pagados", canal_asignado: "Canal asignado", arribo: "Arribo",
  ingreso_deposito: "Ingreso al depósito", carta_salida: "Carta de salida", posicionamiento: "Posicionamiento",
  aforo: "Aforo", observacion: "Observación", salida_autorizada: "Salida autorizada",
  turno_retiro: "Turno de retiro", retiro: "Retiro", transporte: "Transporte", entrega: "Entrega",
  devolucion_vacio: "Devolución del vacío",
};

export const VISTA = {
  resumen_general: "general", resumen_hoy: "hoy", leer_despacho: "despacho",
  guardar_despacho: "despacho", registrar_evento: "despacho", corregir_evento: "despacho", anular_evento: "despacho", listar_despachos: "lista", buscar_despachos: "lista",
};

const fmtUSD = new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 2 });
export const usd = (n) => fmtUSD.format(Number(n) || 0);
const paso = (p) => (p ? PASO_NOMBRE[p] || p : "Sin registrar");
const cel = (v) => String(v ?? "—").replace(/\|/g, "/").replace(/\n/g, " ");

function plazo(d) {
  const r = d.dias_libres_restantes;
  if (r == null) return "Sin fecha de arribo";
  if (r < 0) return `🔴 Excedido ${-r} d`;
  if (r === 0) return "🟠 Último día libre";
  if (r <= 2) return `🟠 Quedan ${r} d`;
  return `🟢 Quedan ${r} d`;
}

function tabla(cab, filas) {
  if (!filas.length) return "";
  return `| ${cab.join(" | ")} |\n| ${cab.map((c, i) => (i === 0 ? "---" : /Costo|Días|Cant/.test(c) ? "---:" : "---")).join(" | ")} |\n` +
    filas.map((f) => `| ${f.map(cel).join(" | ")} |`).join("\n");
}

function md_general(g) {
  if (!g.total) return `## Resumen general · ${g.fecha}\n\nNo hay despachos registrados todavía. Registra el primero con guardar_despacho.`;
  const partes = [
    `## Resumen general · ${g.fecha}`,
    tabla(["Indicador", "Valor"], [
      ["Despachos activos", g.activos], ["Cerrados", g.cerrados],
      ["🔴 Excedidos de días libres", g.excedidos], ["🟠 Por vencer", g.por_vencer], ["🟢 Dentro de plazo", g.dentro_de_plazo],
      ["Sin fecha de arribo", g.sin_fecha_arribo],
      ["Costo extra en despachos activos", usd(g.costo_extra_activos)], ["Costo extra en cerrados", usd(g.costo_extra_cerrados)],
    ]),
  ];
  const grupo = (t, m, nombre = (k) => k) => {
    const f = Object.entries(m).sort((a, b) => b[1].cantidad - a[1].cantidad).map(([k, v]) => [nombre(k), v.cantidad, usd(v.costo_extra)]);
    if (f.length) partes.push(`### ${t}\n` + tabla(["", "Cantidad", "Costo extra"], f));
  };
  grupo("Activos por paso", g.activos_por_paso, (k) => (k === "sin dato" ? "Sin registrar" : paso(k)));
  grupo("Activos por naviera", g.activos_por_naviera);
  grupo("Activos por responsable", g.activos_por_responsable);
  if (g.mas_costosos.length)
    partes.push("### Despachos con más costo extra\n" + tabla(["Despacho", "Importador", "Paso", "Costo extra", "Responsable"],
      g.mas_costosos.map((d) => [d.id, d.importador, paso(d.paso_actual), usd(d.costo_extra), d.responsable])));
  return partes.join("\n\n");
}

function md_hoy(h) {
  if (!h.despachos.length) return `## Qué resolver hoy · ${h.fecha}\n\n🟢 Ningún despacho activo está excedido ni por vencer. Activos con fecha de arribo: ${h.activos}.`;
  return [
    `## Qué resolver hoy · ${h.fecha}`,
    `**${h.en_riesgo}** despacho(s) requieren atención · costo extra acumulado **${usd(h.costo_extra_total)}**`,
    tabla(["Despacho", "Importador", "Situación", "Costo extra", "Costo por día", "Paso", "Responsable"],
      h.despachos.map((d) => [d.id, d.importador, plazo(d), usd(d.costo_extra_actual), usd(d.costo_por_dia), paso(d.paso_actual), d.responsable])),
  ].join("\n\n");
}

function md_despacho(d, accion) {
  const hechos = new Set((d.eventos || []).map((e) => e.paso));
  const fases = FASES.map(([n, ps]) => `${n}: ${ps.filter((p) => hechos.has(p)).length}/${ps.length}`).join(" · ");
  const partes = [
    `## Despacho ${d.id}${accion ? ` · ${accion}` : ""}`,
    tabla(["Dato", "Valor"], [
      ["Importador", d.importador], ["Mercancía", d.mercancia], ["Naviera", d.naviera], ["Contenedores", d.contenedores],
      ["Estado", d.estado === "cerrado" ? "Cerrado" : "Activo"], ["Paso actual", paso(d.paso_actual)],
      ["Arribo", d.fecha_arribo], ["Días libres", d.dias_libres], ["Plazo", plazo(d)],
      ["Costo extra", usd(d.costo_extra)], ["Canal de aforo", d.canal], ["Responsable", d.responsable],
    ].filter((f) => f[1] != null && f[1] !== "")),
    `**Avance por fase:** ${fases}`,
  ];
  if (d.eventos && d.eventos.length)
    partes.push("### Historial\n" + tabla(["N°", "Fecha", "Paso", "Nota"], d.eventos.map((e) => [e.id ?? "—", e.fecha, paso(e.paso), e.nota])));
  if (d.notas) partes.push(`> ${d.notas}`);
  return partes.join("\n\n");
}

function md_lista(l, titulo) {
  if (!l.despachos.length) return `## ${titulo}\n\nNo se encontraron despachos.`;
  const total = l.despachos.reduce((s, d) => s + (d.costo_extra || 0), 0);
  return [
    `## ${titulo}`,
    `${l.despachos.length} despacho(s) · costo extra **${usd(total)}**`,
    tabla(["Despacho", "Importador", "Naviera", "Paso", "Plazo", "Costo extra"],
      l.despachos.map((d) => [d.id, d.importador, d.naviera, paso(d.paso_actual), plazo(d), usd(d.costo_extra)])),
  ].join("\n\n");
}

// Devuelve { vista, texto, datos } para la respuesta de una herramienta.
export function presentar(nombre, data) {
  const vista = VISTA[nombre];
  if (!vista) return { texto: data && data.mensaje ? data.mensaje : JSON.stringify(data, null, 2), datos: data };
  if (vista === "general") return { texto: md_general(data), datos: { vista, ...data } };
  if (vista === "hoy") return { texto: md_hoy(data), datos: { vista, ...data } };
  if (vista === "lista") {
    const titulo = nombre === "buscar_despachos" ? `Búsqueda: “${data.texto}”` : "Despachos";
    return { texto: md_lista(data, titulo), datos: { vista, titulo, ...data } };
  }
  const despacho = data.despacho || data;
  const accion = data.accion ? String(data.accion)
    : data.registrado ? `registrado: ${paso(data.registrado.paso)} (${data.registrado.fecha})` : "";
  return { texto: md_despacho(despacho, accion), datos: { vista, accion, despacho, ...(data.registrado ? { registrado: data.registrado } : {}) } };
}
