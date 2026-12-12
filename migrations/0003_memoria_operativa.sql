-- Galiart · Memoria operativa (solo agrega una tabla; no toca datos existentes)
CREATE TABLE IF NOT EXISTS lecciones (id INTEGER PRIMARY KEY AUTOINCREMENT, despacho_id TEXT, paso TEXT, tipo TEXT NOT NULL CHECK (tipo IN ('falla','demora','observacion_senae','costo','buena_practica')), categoria TEXT NOT NULL DEFAULT 'otro', descripcion TEXT NOT NULL, accion_preventiva TEXT, impacto_usd REAL, dias_perdidos INTEGER, importador TEXT, naviera TEXT, mercancia TEXT, canal TEXT, fecha TEXT NOT NULL, usuario TEXT, creado TEXT NOT NULL, activa INTEGER NOT NULL DEFAULT 1);
CREATE INDEX IF NOT EXISTS idx_lecciones_fecha ON lecciones(fecha);
CREATE INDEX IF NOT EXISTS idx_lecciones_despacho ON lecciones(despacho_id);
CREATE INDEX IF NOT EXISTS idx_eventos_fecha ON eventos(fecha);
