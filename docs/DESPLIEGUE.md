# Despliegue de Galiart

## Recursos en Cloudflare

| Recurso | Nombre |
|---|---|
| Worker | `galiart` |
| Base D1 | `galiard-db` (`b40f350b-15d4-427a-bcd9-63b014b5f2e5`) |
| URL | `https://galiart.kairosautomation-ia.workers.dev` |

Las tablas están en `schema.sql`. La clave de acceso (como hash) y el secreto de tokens viven solo en la tabla `config` de D1.

## Publicación automática

El Worker está conectado a este repositorio (Workers Builds):

- Rama: `main`
- Comando de compilación: vacío
- Comando de despliegue: `npx wrangler deploy`

Cada `git push` a `main` publica una versión nueva.

## Comprobar

```bash
curl https://galiart.kairosautomation-ia.workers.dev/.well-known/oauth-authorization-server
curl -i -X POST https://galiart.kairosautomation-ia.workers.dev/mcp   # debe responder 401
```

## Desde la terminal (opcional)

```bash
npm run deploy
```
