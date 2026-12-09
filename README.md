# Galiart

Torre de control de **despachos de importación** para una agencia de aduanas de Ecuador. Muestra cada despacho como un gemelo digital: dónde está, cuánto va a costar si se atrasa y qué hay que resolver hoy.

> **Estado: demostración (prueba de concepto).** Los 18 despachos, las tarifas de navieras y los dólares son **simulados**. Nada está validado con datos reales de una agencia. Ver `docs/VALIDACION.md`.

## Qué hace

| Módulo | Para qué sirve |
|---|---|
| Hoy | Lista de tareas del día, ordenada por dinero evitable, con responsable y mensaje listo para el importador |
| Panel | Métricas: despachos activos, riesgo de pasarse de días libres, cumplimiento, ciclo, costo extra |
| Despachos | Tabla de los 18 despachos con estado, reloj y costo |
| Seguimiento 3D | Mapa 3D del despacho elegido (barco, puerto, patio, camión) |
| Flujo de trabajo | Los 20 pasos del despacho por carriles, con avance animado |
| Llegadas | Línea de tiempo de arribos y relojes por despacho |
| Reportes | Costo extra, causas de atraso y cuellos de botella |
| Referencia | Quién interactúa, reglas y fuentes (SENAE, Maersk) |

## Estructura del repositorio

```
Galiart/
├─ public/
│  ├─ index.html     ← toda la aplicación (HTML + CSS + JS en un solo archivo)
│  └─ _headers       ← encabezados de seguridad y caché (Cloudflare)
├─ docs/
│  ├─ ARQUITECTURA.md       ← capas, modelo de datos y fórmulas
│  ├─ VALIDACION.md         ← hipótesis, plan con agencias y criterios de decisión
│  ├─ DESPLIEGUE.md         ← GitHub y Cloudflare, paso a paso
│  └─ plantilla-despachos.csv ← plantilla para pedir despachos cerrados a una agencia
├─ wrangler.jsonc    ← configuración de Cloudflare
├─ package.json      ← comandos de vista previa y despliegue
└─ .gitignore
```

## Ejecutar en local

No hay dependencias ni paso de compilación. Opciones:

```bash
# Opción 1: abrir public/index.html en el navegador (doble clic)

# Opción 2: servidor local
npm run dev
# abre http://localhost:8788
```

Requisito: Node 18 o superior solo para la opción 2.

## Cómo se edita

La aplicación es **un solo archivo**: `public/index.html`. Está dividido por bloques con comentarios:

- `<style>`: estilos y paleta (variables CSS, modo claro y oscuro automático).
- Datos del proceso: la tabla `K` (los 20 pasos), `PH` (fases), `NAV` y `DEP` (navieras y depósito).
- Simulación: `sched`, `cast`, `stat`.
- Interfaz: tablero, flujo, mapa 3D (canvas 2D con proyección en perspectiva), módulos y `cfg`.

Detalle en `docs/ARQUITECTURA.md`.

## Despliegue

GitHub y luego Cloudflare. Guía completa en `docs/DESPLIEGUE.md`.

## Limitaciones conocidas

- Datos simulados; no se conecta a ECUAPASS, navieras ni depósitos.
- El mapa es esquemático: distancias y ubicaciones no son reales.
- Las tarifas y días libres de ejemplo hay que reemplazarlas en "Supuestos" antes de cualquier demostración.
- Usa la fuente Overpass desde Google Fonts; sin internet cae a la fuente del sistema.
- Las afirmaciones sobre competidores son de una lista propia sin verificar.

## Estado del proyecto

Proyecto independiente, no es un módulo de KAMIRA hasta evaluarlo con el equipo.
