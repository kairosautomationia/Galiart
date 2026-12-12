CREATE TABLE IF NOT EXISTS despachos (id TEXT PRIMARY KEY, importador TEXT NOT NULL, mercancia TEXT, naviera TEXT, contenedores INTEGER DEFAULT 1, fecha_arribo TEXT, dias_libres INTEGER DEFAULT 0, tarifa_demoraje REAL DEFAULT 0, canal TEXT, paso_actual TEXT, estado TEXT NOT NULL DEFAULT 'activo', responsable TEXT, notas TEXT, creado TEXT NOT NULL, actualizado TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_despachos_estado_act ON despachos(estado, actualizado DESC);
CREATE TABLE IF NOT EXISTS eventos (id INTEGER PRIMARY KEY AUTOINCREMENT, despacho_id TEXT NOT NULL REFERENCES despachos(id) ON DELETE CASCADE, paso TEXT NOT NULL, fecha TEXT NOT NULL, nota TEXT, creado TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_eventos_despacho ON eventos(despacho_id, fecha);
CREATE TABLE IF NOT EXISTS config (clave TEXT PRIMARY KEY, valor TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS oauth_clients (client_id TEXT PRIMARY KEY, client_name TEXT, redirect_uris TEXT NOT NULL, creado INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS oauth_codes (code_hash TEXT PRIMARY KEY, client_id TEXT NOT NULL, redirect_uri TEXT NOT NULL, code_challenge TEXT NOT NULL, scope TEXT, resource TEXT, expira INTEGER NOT NULL, usado INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS oauth_tokens (token_hash TEXT PRIMARY KEY, client_id TEXT NOT NULL, scope TEXT, expira INTEGER NOT NULL, revocado INTEGER NOT NULL DEFAULT 0, creado INTEGER NOT NULL);
-- Galiart · Mejoras para el agente aduanero (solo agrega; no modifica ni borra datos existentes)
CREATE TABLE IF NOT EXISTS tarifas (tipo TEXT NOT NULL CHECK (tipo IN ('naviera','deposito')), nombre TEXT NOT NULL, dias_libres INTEGER NOT NULL DEFAULT 0, tarifa_dia REAL NOT NULL DEFAULT 0, actualizado TEXT NOT NULL, PRIMARY KEY (tipo, nombre COLLATE NOCASE));
CREATE TABLE IF NOT EXISTS usuarios (id TEXT PRIMARY KEY, nombre TEXT NOT NULL, rol TEXT NOT NULL CHECK (rol IN ('admin','operador','lector')), clave_sha256 TEXT NOT NULL UNIQUE, activo INTEGER NOT NULL DEFAULT 1, creado TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS auditoria (id INTEGER PRIMARY KEY AUTOINCREMENT, cuando TEXT NOT NULL, usuario TEXT NOT NULL, accion TEXT NOT NULL, despacho_id TEXT, evento_id INTEGER, antes TEXT, despues TEXT, motivo TEXT);
CREATE INDEX IF NOT EXISTS idx_auditoria_despacho ON auditoria(despacho_id, id);
CREATE TABLE IF NOT EXISTS eventos_anulados (id INTEGER PRIMARY KEY, despacho_id TEXT NOT NULL, paso TEXT NOT NULL, fecha TEXT NOT NULL, nota TEXT, creado TEXT NOT NULL, anulado TEXT NOT NULL, anulado_por TEXT NOT NULL, motivo TEXT);
ALTER TABLE oauth_codes ADD COLUMN usuario TEXT;
ALTER TABLE oauth_tokens ADD COLUMN usuario TEXT;
-- Galiart · Memoria operativa (solo agrega una tabla; no toca datos existentes)
CREATE TABLE IF NOT EXISTS lecciones (id INTEGER PRIMARY KEY AUTOINCREMENT, despacho_id TEXT, paso TEXT, tipo TEXT NOT NULL CHECK (tipo IN ('falla','demora','observacion_senae','costo','buena_practica')), categoria TEXT NOT NULL DEFAULT 'otro', descripcion TEXT NOT NULL, accion_preventiva TEXT, impacto_usd REAL, dias_perdidos INTEGER, importador TEXT, naviera TEXT, mercancia TEXT, canal TEXT, fecha TEXT NOT NULL, usuario TEXT, creado TEXT NOT NULL, activa INTEGER NOT NULL DEFAULT 1);
CREATE INDEX IF NOT EXISTS idx_lecciones_fecha ON lecciones(fecha);
CREATE INDEX IF NOT EXISTS idx_lecciones_despacho ON lecciones(despacho_id);
CREATE INDEX IF NOT EXISTS idx_eventos_fecha ON eventos(fecha);
