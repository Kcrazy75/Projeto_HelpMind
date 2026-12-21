-- Migração 008: sessões de login na base de dados (cookies HttpOnly) e verificação em dois passos.
-- Correr uma vez, como root, na primária (db1); a réplica recebe-a pela replicação:
--   docker compose exec -T db1 sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" "$DB_NAME"' < db/migracoes/008-sessoes-2fa.sql
SET NAMES utf8mb4;

ALTER TABLE utilizadores
    ADD COLUMN totp_segredo      VARCHAR(255) NULL AFTER avisos_desligados,
    ADD COLUMN totp_ativo        BOOLEAN      NOT NULL DEFAULT FALSE AFTER totp_segredo,
    ADD COLUMN totp_ultimo_passo BIGINT       NULL AFTER totp_ativo;

CREATE TABLE sessoes (
    id             CHAR(32)     PRIMARY KEY,
    utilizador_id  INT          NOT NULL,
    token_hash     CHAR(64)     NOT NULL,
    criada_em      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ultimo_uso     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ip             VARCHAR(45)  NULL,
    agente         VARCHAR(255) NULL,
    terminada_em   DATETIME     NULL,
    UNIQUE KEY uq_sessao_token (token_hash),
    INDEX idx_sessao_utilizador (utilizador_id, terminada_em),
    CONSTRAINT fk_sessao_utilizador FOREIGN KEY (utilizador_id) REFERENCES utilizadores(id) ON DELETE CASCADE
);
