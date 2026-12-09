-- Galiart · Mejoras para el agente aduanero (solo agrega; no modifica ni borra datos existentes)
CREATE TABLE IF NOT EXISTS tarifas (tipo TEXT NOT NULL CHECK (tipo IN ('naviera','deposito')), nombre TEXT NOT NULL, dias_libres INTEGER NOT NULL DEFAULT 0, tarifa_dia REAL NOT NULL DEFAULT 0, actualizado TEXT NOT NULL, PRIMARY KEY (tipo, nombre COLLATE NOCASE));
CREATE TABLE IF NOT EXISTS usuarios (id TEXT PRIMARY KEY, nombre TEXT NOT NULL, rol TEXT NOT NULL CHECK (rol IN ('admin','operador','lector')), clave_sha256 TEXT NOT NULL UNIQUE, activo INTEGER NOT NULL DEFAULT 1, creado TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS auditoria (id INTEGER PRIMARY KEY AUTOINCREMENT, cuando TEXT NOT NULL, usuario TEXT NOT NULL, accion TEXT NOT NULL, despacho_id TEXT, evento_id INTEGER, antes TEXT, despues TEXT, motivo TEXT);
CREATE INDEX IF NOT EXISTS idx_auditoria_despacho ON auditoria(despacho_id, id);
CREATE TABLE IF NOT EXISTS eventos_anulados (id INTEGER PRIMARY KEY, despacho_id TEXT NOT NULL, paso TEXT NOT NULL, fecha TEXT NOT NULL, nota TEXT, creado TEXT NOT NULL, anulado TEXT NOT NULL, anulado_por TEXT NOT NULL, motivo TEXT);
ALTER TABLE oauth_codes ADD COLUMN usuario TEXT;
ALTER TABLE oauth_tokens ADD COLUMN usuario TEXT;
