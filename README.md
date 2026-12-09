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

Costo extra = días excedidos × tarifa de demoraje × contenedores. Días excedidos = días desde el arribo (o hasta la devolución del vacío) menos los días libres. "Hoy" usa la hora de Ecuador.

## Vistas dentro de Claude (MCP Apps)

`src/app-ui.js` (interfaz y mapa) y `src/reporte-ui.js` (tarjetas). Las direcciones llevan versión (`UI_VERSION`, hoy `v6`): **súbela cada vez que cambies una vista**, porque Claude guarda una copia por dirección.

## Seguridad

- La **clave de acceso** se guarda solo como hash SHA-256 en la tabla `config` de D1. No está en el repositorio.
- Los **tokens de acceso** van cifrados con AES-GCM (clave derivada con HKDF de un secreto guardado en D1) y caducan en 1 hora.
- Los **tokens de renovación** duran 30 días, se guardan como hash y rotan en cada uso. Reutilizar un código de autorización revoca los tokens del cliente.
- Los códigos de autorización duran 10 minutos y son de un solo uso.
- `/mcp` sin token responde `401` con `WWW-Authenticate: Bearer resource_metadata="…/.well-known/oauth-protected-resource"`.

## Estructura

```
src/index.js      Worker: API y servidor MCP
src/oauth.js      OAuth 2.1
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

Cubre descubrimiento, registro, autorización con clave, PKCE, caducidad, renovación con rotación, las seis herramientas y la API.

## Volver a una versión anterior

La rama `respaldo-antes-mapa-real` guarda la versión previa al mapa con datos reales. Para restaurar un archivo: `git checkout respaldo-antes-mapa-real -- <archivo>`, y después `git commit` y `git push`.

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
