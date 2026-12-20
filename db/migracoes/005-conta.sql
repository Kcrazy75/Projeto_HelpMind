-- Migração 005: página «A minha conta» (telefone, morada, preferências de avisos e foto de perfil).
-- Correr uma vez, como root, na base de dados primária (db1); a réplica recebe-a por replicação:
--   docker compose exec -T db1 sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" "$DB_NAME"' < db/migracoes/005-conta.sql
SET NAMES utf8mb4;

ALTER TABLE utilizadores
    ADD COLUMN telefone          VARCHAR(30)  NULL AFTER ativo,
    ADD COLUMN morada            VARCHAR(255) NULL AFTER telefone,
    ADD COLUMN avisos_desligados VARCHAR(40)  NOT NULL DEFAULT '' AFTER morada;

CREATE TABLE fotos_perfil (
    utilizador_id  INT PRIMARY KEY,
    imagem         MEDIUMBLOB NOT NULL,
    atualizado_em  DATETIME   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_foto_utilizador FOREIGN KEY (utilizador_id) REFERENCES utilizadores(id) ON DELETE CASCADE
);
