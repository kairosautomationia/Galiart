CREATE TABLE IF NOT EXISTS despachos (id TEXT PRIMARY KEY, importador TEXT NOT NULL, mercancia TEXT, naviera TEXT, contenedores INTEGER DEFAULT 1, fecha_arribo TEXT, dias_libres INTEGER DEFAULT 0, tarifa_demoraje REAL DEFAULT 0, canal TEXT, paso_actual TEXT, estado TEXT NOT NULL DEFAULT 'activo', responsable TEXT, notas TEXT, creado TEXT NOT NULL, actualizado TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_despachos_estado_act ON despachos(estado, actualizado DESC);
CREATE TABLE IF NOT EXISTS eventos (id INTEGER PRIMARY KEY AUTOINCREMENT, despacho_id TEXT NOT NULL REFERENCES despachos(id) ON DELETE CASCADE, paso TEXT NOT NULL, fecha TEXT NOT NULL, nota TEXT, creado TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_eventos_despacho ON eventos(despacho_id, fecha);
CREATE TABLE IF NOT EXISTS config (clave TEXT PRIMARY KEY, valor TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS oauth_clients (client_id TEXT PRIMARY KEY, client_name TEXT, redirect_uris TEXT NOT NULL, creado INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS oauth_codes (code_hash TEXT PRIMARY KEY, client_id TEXT NOT NULL, redirect_uri TEXT NOT NULL, code_challenge TEXT NOT NULL, scope TEXT, resource TEXT, expira INTEGER NOT NULL, usado INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS oauth_tokens (token_hash TEXT PRIMARY KEY, client_id TEXT NOT NULL, scope TEXT, expira INTEGER NOT NULL, revocado INTEGER NOT NULL DEFAULT 0, creado INTEGER NOT NULL);
