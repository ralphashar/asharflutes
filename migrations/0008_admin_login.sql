-- Onda 2.9 (2026-12-10): protecao do login do painel (tentativas + OTP).
--
-- O painel e a porta de entrada da operacao: quem tem a chave pode cadastrar
-- peca, ver pedidos e estornar. A chave tem 256 bits de entropia (bruteforce e
-- inviavel), mas um vazamento de chave e' o risco real. Estas medidas fecham o
-- outro lado:
--
--   1. **Dois fatores**: a chave (ADMIN_KEY) + um codigo de 6 digitos enviado
--      por e-mail para o endereco do atelie (EMAIL_TO).
--   2. **Limite de tentativas**: 3 falhas (chave errada OU codigo errado) e o
--      acesso fica bloqueado por 1 hora, para aquele IP.
--
-- `admin_login_attempts` guarda IP e horario — **nunca a chave nem o codigo**.
-- Um login bem-sucedido limpa as falhas daquele IP.
--
-- `admin_otp` guarda o **hash** do codigo (SHA-256), quando foi criado, quando
-- expira e quantas vezes foi digitado errado. O codigo em si so existe no
-- e-mail e no campo que o atelie digita.
--
-- Como aplicar:
--   local:  wrangler d1 migrations apply DB --local
--   remoto: wrangler d1 migrations apply DB --remote   (com backup antes)
--
-- Como desfazer:
--   DROP TABLE admin_login_attempts;
--   DROP TABLE admin_otp;

CREATE TABLE IF NOT EXISTS admin_login_attempts (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  ip           TEXT NOT NULL,
  attempted_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_admin_attempts ON admin_login_attempts (ip, attempted_at);

-- Um codigo por linha. `code_hash` e' o SHA-256 do codigo de 6 digitos.
CREATE TABLE IF NOT EXISTS admin_otp (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  code_hash  TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts   INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_admin_otp_expires ON admin_otp (expires_at);
