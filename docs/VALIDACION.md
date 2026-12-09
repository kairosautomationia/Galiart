# Validación con agencias de aduanas

## Definición en un párrafo

Galiard es un gemelo digital del despacho de importación para agencias de aduanas en Ecuador: une en un solo reloj los días libres de la naviera, el bodegaje y la ventana legal de la DAI, pronostica cuáles despachos van a pasarse y cuánto costaría, y cada mañana entrega la lista de qué resolver hoy, con responsable y dinero evitable.

## Estado

Demostración con datos simulados. Nada técnico está validado con datos reales.

## Hipótesis a validar

Escribirlas y fijar los umbrales **antes** de hablar con la agencia.

| # | Hipótesis | Umbral para seguir |
|---|---|---|
| H1 | Existe dolor: despachos que pagan días de más | 15 o más de cada 100 despachos pagan días de más |
| H2 | Gran parte de ese costo era evitable | 50 % o más del costo extra |
| H3 | Los datos existen: se pueden reconstruir las fechas por paso | 80 % de los despachos con 7 de 10 pasos fechados |
| H4 | Alguien paga | La agencia o el importador pagaría o ganaría algo medible (retención, cobro de servicio, menos reclamos) |

Pendiente por decidir: quién captura el valor. El demoraje lo paga el importador, no la agencia.

## Plan

1. Reunión con la agencia (AMSA primero). No abrir con el demo: abrir con la pregunta "¿cuántos de tus últimos 100 despachos pagaron días extra y cuánto fue?".
2. NDA.
3. Pedir despachos cerrados con la plantilla `plantilla-despachos.csv`. En diciembre pedir 20 a 30; la base de 100 completa en enero.
4. Calcular H1 a H3 con esos datos.
5. Decisión con el equipo: **sigue, cambia o se archiva**.

Fechas previstas: reunión antes del viernes 18 de diciembre de 2026; decisión el lunes 21 de diciembre de 2026.

## Qué mostrar

Tres pantallas: Hoy, Despachos y Seguimiento. El resto (3D completo, flujo, reportes) solo si preguntan. Marcar siempre las cifras del demo como de ejemplo.

## Qué me haría cambiar de rumbo

- Menos del 70 % de despachos con 7 de 10 fechas: el problema es de datos, no de producto.
- Menos de 15 de cada 100 pagan días de más: no hay dolor suficiente.
- Ninguna agencia ve cómo cobrarlo o retener clientes con esto: no hay comprador.

## Competencia

Referencias de la lista propia (sin verificar): SENAE Tracking, Alaire Tracing, Adualis, EcuaSIGAD/Editrade, ACO.

Diferenciadores que Galiard intenta cubrir:

1. Costo en dólares del atraso, por despacho.
2. Ciclo completo hasta la devolución del contenedor vacío.
3. Lista diaria de qué resolver hoy, con responsable.
4. Aviso al importador listo para enviar.
5. Un solo reloj para todos los plazos.

## Afirmaciones por verificar con fuentes

- **Proceso y normativa:** ventana de la DAI de 15 días antes a 30 después del arribo; canal asignado tras el pago de tributos; asistencia al aforo físico y abandono tras perder la segunda fecha; carta de salida con días libres y patio de devolución.
- **Costos:** días libres y tarifas de cada naviera y depósito.
- **Magnitud:** proporción de despachos con costo extra y monto promedio.
- **Mercado:** quién paga y qué hace hoy la competencia.

Fuentes usadas hasta ahora:

- SENAE, Realización de aforo físico de importación: https://www.gob.ec/senae/tramites/realizacion-aforo-fisico-importacion
- SENAE, Registro de declaración aduanera de importación: https://www.gob.ec/senae/tramites/registro-declaracion-aduanera-importacion
- Maersk, Proceso de importación en Ecuador (marzo 2024): https://www.maersk.com/~/media_sc9/maersk/local-information/files/latin-america/ecuador/import/process-import-ecuador-mar-2024.pdf

## Relación con KAMIRA

Galiard es independiente. Si se presenta a una agencia que también evalúa KAMIRA, aclarar desde el inicio que son proyectos distintos.
