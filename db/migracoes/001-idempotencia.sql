-- Migração 001: chave de idempotência nos pedidos.
-- Para bases de dados criadas antes desta alteração (as novas já a têm em 01-schema.sql).
-- Corre-se uma vez, como root, na primária (db1); a réplica recebe-a pela replicação.
--   docker compose exec -T db1 sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" "$DB_NAME"' < db/migracoes/001-idempotencia.sql

ALTER TABLE tickets
    ADD COLUMN chave_idempotencia VARCHAR(64) NULL AFTER fechado_em,
    ADD CONSTRAINT uq_ticket_idempotencia UNIQUE (utilizador_id, chave_idempotencia);
