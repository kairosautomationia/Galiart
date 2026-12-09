# Despliegue: GitHub y Cloudflare

Galiart es un sitio estático (una carpeta `public/`). No necesita compilar nada.

## 1. Subir a GitHub

Desde la carpeta del proyecto:

```bash
git init
git add .
git commit -m "Galiart: primera versión"
git branch -M main
git remote add origin https://github.com/<tu-usuario>/<tu-repo>.git
git push -u origin main
```

Crea antes el repositorio vacío en GitHub (sin README ni .gitignore). Recomendado: **repositorio privado**, porque el proyecto aún está en validación.

## 2. Desplegar en Cloudflare (conectado a GitHub)

Cada `git push` a `main` actualiza el sitio.

1. En Cloudflare: **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
2. Elige el repositorio.
3. Configuración de compilación:
   - Framework preset: **None**
   - Build command: *(vacío)*
   - Build output directory: `public`
4. **Save and Deploy**. La URL queda como `https://<proyecto>.pages.dev`.

## 3. Alternativa: desde la terminal

```bash
npm run deploy
```

Usa `wrangler.jsonc` (sirve la carpeta `public/`). La primera vez pide iniciar sesión en Cloudflare.

## 4. Dominio propio (opcional)

Cloudflare → tu proyecto → **Custom domains** → agrega el dominio.

## 5. Comprobar

- Abre la URL y revisa que cargue el menú lateral con "Galiart" y el ícono.
- Prueba los ocho módulos y el mapa 3D.
- Revisa en móvil.

## Notas

- La página carga la fuente Overpass desde Google Fonts. Sin internet usa la fuente del sistema.
- `public/_headers` agrega encabezados de seguridad. No incluye política de contenido (CSP) porque la página usa script y estilos en línea.
- No hay claves, base de datos ni variables de entorno que configurar.
- Si el sitio va a mostrarse a clientes, considera protegerlo con Cloudflare Access mientras esté en validación.
