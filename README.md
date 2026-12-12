# Galiart

Despachos de importación para una agencia de aduanas en Ecuador, con **servidor MCP remoto** para usarlo desde Claude como conector personalizado. Corre en Cloudflare Workers con base D1 y OAuth 2.1.

## Qué incluye

| Parte | Dirección | Para qué |
|---|---|---|
| Aplicación | `/` | Torre de control con tablero, mapa 3D y flujo (datos de demostración) |
| Servidor MCP | `/mcp` | Streamable HTTP, JSON-RPC 2.0, protegido con OAuth 2.1 |
| API REST | `/api/*` | Mismas operaciones que el MCP, con la clave de acceso o un token OAuth |
| OAuth 2.1 | `/.well-known/*`, `/register`, `/authorize`, `/token` | Descubrimiento, registro dinámico, clave de acceso y PKCE S256 |

## Herramientas MCP

| Herramienta | Qué hace | Cómo responde |
|---|---|---|
| `resumen_general` | Panorama de la operación: activos, excedidos, por vencer, costo extra, reparto por paso, naviera y responsable | Texto con tablas y tarjeta con gráficas |
| `resumen_hoy` | Qué resolver hoy: excedidos o por vencer, ordenados por dinero | Texto y tarjeta |
| `leer_despacho` | Detalle de un despacho con historial y costo | Texto y tarjeta |
| `listar_despachos` | Lista con filtros por estado, naviera o responsable | Texto y tarjeta |
| `buscar_despachos` | Busca texto en despachos y notas de eventos | Texto y tarjeta |
| `guardar_despacho` | Crea o corrige los datos fijos de un despacho | Texto y tarjeta |
| `registrar_evento` | Anota que un paso ocurrió; `devolucion_vacio` cierra el despacho. El paso actual es siempre el del evento más reciente | Texto y tarjeta |
| `ver_seguimiento_3d` | Mapa 3D de trazabilidad: todos los despachos activos en el punto de su paso, con color por días libres, incidencias y detalle al tocar. Con `vista: demo` o D-01 a D-18 muestra la demostración animada | Mapa 3D |
| `abrir_galiart` | Abre la interfaz completa en el chat, en pantalla completa, en el panel de Claude o en el navegador | Interfaz |
| `cargar_despachos` | Carga varios despachos desde la plantilla de Excel o CSV (`docs/plantilla-despachos.csv`): crea o actualiza despachos y registra un evento por cada fecha, sin duplicar. Con `simular: true` muestra qué haría sin guardar | Texto |
| `corregir_evento` | Corrige fecha, paso o nota de un evento (con motivo) y recalcula el paso actual | Texto y tarjeta |
| `anular_evento` | Anula un evento (con motivo). Queda guardado en `eventos_anulados`; si era la devolución del vacío, el despacho se reabre | Texto y tarjeta |
| `ver_cambios` | Quién hizo qué y cuándo, con el antes y el después | Texto |
| `configurar_tarifa` / `listar_tarifas` | Días libres y tarifa diaria por naviera o depósito. Los despachos nuevos de la naviera los toman si no se indican; los ya registrados no cambian | Texto |
| `memoria_operativa` | Cómo estuvo el día, la semana, el mes o el año: despachos movidos y cerrados, ciclo promedio, costo extra, en qué pasos se pierde tiempo frente a lo habitual, causas repetidas, navieras e importadores con problemas, lecciones y recomendaciones. Compara con el periodo anterior | Texto y tarjeta |
| `registrar_leccion` / `archivar_leccion` | Guarda qué falló (o qué funcionó) en un despacho: paso, causa, impacto, días perdidos y acción preventiva. La causa de retraso de la plantilla de Excel también se guarda como lección | Texto |
| `consultar_antecedentes` | Qué pasó antes con ese importador, naviera, mercancía o paso, y qué hacer para no repetirlo. `leer_despacho` y la creación de un despacho muestran estos avisos solos | Texto |
| `crear_usuario` / `listar_usuarios` / `desactivar_usuario` | Solo administrador. Cada persona tiene su clave; rol `operador` (consulta y registra) o `lector` (solo consulta) | Texto |

Costo extra = días excedidos × tarifa de demoraje × contenedores. Días excedidos = días desde el arribo (o hasta la devolución del vacío) menos los días libres. "Hoy" usa la hora de Ecuador.

## Vistas dentro de Claude (MCP Apps)

`src/app-ui.js` (interfaz y mapa) y `src/reporte-ui.js` (tarjetas). Las direcciones llevan versión (`UI_VERSION`, hoy `v11`): **súbela cada vez que cambies una vista**, porque Claude guarda una copia por dirección.

## Usuarios y auditoría

- La clave de acceso original es la del **administrador**. Cada usuario creado con `crear_usuario` tiene su propia clave (se muestra una sola vez) y entra en la misma pantalla de autorización.
- Cada creación, edición, evento, corrección, anulación, carga, tarifa y cambio de usuario queda en la tabla `auditoria` con usuario, fecha, antes, después y motivo.
- Desactivar un usuario corta su acceso al instante (los tokens se verifican contra la tabla `usuarios`).
- Las sesiones conectadas antes de esta versión siguen funcionando y cuentan como administrador.

API: `GET /api/memoria?periodo=mes`, `GET /api/antecedentes?importador=…`, `POST /api/lecciones`, `POST /api/carga` (CSV o JSON, `?simular=1`), `GET /api/cambios?despacho=…`, `GET|POST /api/tarifas`, `PATCH|DELETE /api/despachos/:id/eventos/:n`.

## Seguridad

- La **clave de acceso** se guarda solo como hash SHA-256 en la tabla `config` de D1. No está en el repositorio.
- Los **tokens de acceso** van cifrados con AES-GCM (clave derivada con HKDF de un secreto guardado en D1) y caducan en 1 hora.
- Los **tokens de renovación** duran 30 días, se guardan como hash y rotan en cada uso. Reutilizar un código de autorización revoca los tokens del cliente.
- Los códigos de autorización duran 10 minutos y son de un solo uso.
- `/mcp` sin token responde `401` con `WWW-Authenticate: Bearer resource_metadata="…/.well-known/oauth-protected-resource"`.

## Estructura

```
src/index.js      Worker: API y servidor MCP
src/memoria.js    Memoria operativa: lecciones, resumen por periodo y antecedentes
src/agente.js     Carga desde Excel, correcciones, tarifas, usuarios y auditoría
src/oauth.js      OAuth 2.1 y usuarios
src/formato.js    Texto con tablas de cada respuesta
src/app-ui.js     Interfaz y mapa 3D dentro de Claude
src/reporte-ui.js Tarjetas con gráficas
schema.sql        Tablas de D1
test/             Prueba completa con D1 simulado (node:sqlite)
public/           Aplicación estática
wrangler.jsonc    Worker "galiart", base D1 "galiard-db"
docs/             Arquitectura, validación y despliegue
```

## Pruebas

```bash
npm test     # requiere Node 22 o superior
```

Cubre descubrimiento, registro, autorización con clave, PKCE, caducidad, renovación con rotación, todas las herramientas, roles, auditoría, carga desde Excel y la API.

## Volver a una versión anterior

- `respaldo-antes-memoria-operativa`: versión previa a la memoria operativa (la tabla `lecciones` no estorba a la versión anterior).
- `respaldo-antes-abrir-web`: versión previa a abrir la interfaz como web.
- `respaldo-antes-mejoras-agente`: versión previa a la carga desde Excel, correcciones, tarifas y usuarios. Las tablas nuevas (`tarifas`, `usuarios`, `auditoria`, `eventos_anulados`) no estorban a la versión anterior, así que basta con volver el código.
- `respaldo-antes-mapa-real`: versión previa al mapa con datos reales.

Volver todo: `git checkout respaldo-antes-mejoras-agente -- src test README.md`, después `git commit` y `git push`.

## Despliegue

Cloudflare publica el Worker desde este repositorio en cada `push` a `main`. Detalles en `docs/DESPLIEGUE.md`.

## Conectar con Claude

1. Configuración → Conectores → Agregar conector personalizado.
2. Nombre: **Galiart**.
3. URL: `https://galiart.<tu-subdominio>.workers.dev/mcp`
4. Conectar → en la pantalla "Galiart quiere acceder a Claude" escribe la clave de acceso → Autorizar.

## Cambiar la clave de acceso

Calcula el SHA-256 de la nueva clave y actualiza D1:

```sql
UPDATE config SET valor = '<sha256 de la nueva clave>' WHERE clave = 'access_key_sha256';
```

Para cerrar todas las sesiones, cambia también `token_secret` por un valor aleatorio nuevo y ejecuta `UPDATE oauth_tokens SET revocado = 1;`.
