# Arquitectura de Galiard

Una sola página sin dependencias (`public/index.html`). Seis capas que se leen de abajo hacia arriba: cada una usa solo lo que produce la anterior.

## 1. Datos y eventos

- **Proceso:** tabla `K` con 20 pasos. Cada paso tiene: identificador, nombre, actor, dependencias, duración típica en días, fase, responsable, qué entrega, qué dato registra, de dónde sale y descripción.
- **Actores (7):** importador, agencia de aduanas, naviera, depósito temporal, SENAE/ECUAPASS, transportista, entidades de control.
- **Fases (`PH`):** Documentos (1–4), Declaración y pago (5–8), Puerto y aforo (9–15), Retiro y entrega (16–20).
- **Despachos (`TR`):** 18 despachos simulados. Los 6 primeros son casos fijos con problemas conocidos (certificado de origen tardío, permiso sin aprobar, tributos sin pagar, observación de SENAE); los otros 12 se generan con una semilla fija, así que son siempre los mismos.

En producción esta capa se reemplazaría por fechas reales por paso (ver `plantilla-despachos.csv`).

## 2. Estado

Cada despacho tiene un plan `pl` con inicio `s` y fin `e` por paso. Un paso está **en curso** si el reloj cae entre ambos, **atrasado** si pasa de 1,6 veces su duración esperada y **terminado** si el reloj lo superó.

## 3. Simulación y pronóstico

- `sched`: programa los 20 pasos respetando dependencias (un paso no empieza hasta que terminan sus previos).
- Duraciones con distribución lognormal (variación típica de 0,25 a 0,40).
- `cast`: pronóstico Monte Carlo de **200 futuros** por despacho. Solo usa lo ocurrido hasta el reloj actual. En cada futuro se sortea el canal de aforo (70 % automático, 20 % documental, 10 % físico) y si hay observación de SENAE (25 %).
- **Riesgo** = proporción de los 200 futuros en que el despacho se pasa de los días libres.
- `stat` guarda en memoria los resultados por despacho, hora y configuración, para no recalcular.

## 4. Costo y reloj único

Todos los despachos comparten un único reloj `G`. Por despacho hay tres relojes:

| Reloj | Qué mide |
|---|---|
| Días libres de la naviera | Días hasta devolver el contenedor vacío sin cobro |
| Bodegaje del depósito | Días libres en depósito antes de cobrar almacenaje |
| Ventana legal de la DAI | Desde 15 días antes hasta 30 días después del arribo |

**Fórmulas**

```
demoraje = max(0, días de ciclo − días libres de la naviera) × tarifa de la naviera
bodegaje = max(0, días en depósito − días libres del depósito) × tarifa del depósito
costo extra = demoraje + bodegaje
```

**Valores de ejemplo (editables en "Supuestos"):**

| | Días libres | Tarifa/día |
|---|---|---|
| Naviera A | 7 | $120 |
| Naviera B | 10 | $95 |
| Naviera C | 5 | $150 |
| Depósito | 3 | $40 |

Son datos de ejemplo, no tarifas reales.

## 5. Decisión y tareas

`alerts()` convierte los eventos en tareas del día: atraso, riesgo de pasar días libres, ventana de la DAI. Cada una lleva el dinero evitable, el responsable y la acción. `resolve` marca una tarea como resuelta y el sistema recalcula el plan. `msg()` arma el texto para el importador (solo copia; no envía nada).

## 6. Interfaz

- Menú lateral con ocho módulos y enrutamiento por `#hash`.
- **Mapa 3D:** canvas 2D con proyección en perspectiva propia (giro, inclinación, zoom), prismas con orden de pintado, rutas, pines. Modelos: barco portacontenedores, grúa pórtico, contenedores, tractomula, tractor de patio, árboles.
- **Flujo:** carriles por actor, barra de avance por nodo y aristas animadas.
- Respeta `prefers-reduced-motion`; modo claro/oscuro por `color-scheme`.
- Rendimiento medido: unos 58–61 cuadros por segundo; sin desbordamiento horizontal a 390, 720 y 800 px.

## Qué falta para producción

1. Entrada de datos reales (carga de Excel/CSV o integración).
2. Persistencia: hoy todo se recalcula al abrir la página.
3. Usuarios y roles.
4. Reemplazar `TR` simulado por despachos reales y calibrar duraciones con historia.
5. Validar con una agencia que las fechas por paso existen (ver `VALIDACION.md`).
