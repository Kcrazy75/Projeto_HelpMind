-- Migração 006: índices compostos para as listas mais usadas e para o limite de tentativas de login.
-- Correr uma vez, como root, na primária (db1); a réplica recebe-a pela replicação:
--   docker compose exec -T db1 sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" "$DB_NAME"' < db/migracoes/006-indices.sql
SET NAMES utf8mb4;

ALTER TABLE tickets
    ADD INDEX idx_ticket_fila (estado, agente_id, criado_em),
    ADD INDEX idx_ticket_agente2 (agente_id, estado),
    ADD INDEX idx_ticket_categoria (departamento_id, estado),
    ADD INDEX idx_ticket_utilizador2 (utilizador_id, atualizado_em),
    ADD INDEX idx_ticket_atualizado (atualizado_em),
    DROP INDEX idx_ticket_estado,
    DROP INDEX idx_ticket_agente,
    DROP INDEX idx_ticket_utilizador;
ALTER TABLE tickets
    RENAME INDEX idx_ticket_agente2 TO idx_ticket_agente,
    RENAME INDEX idx_ticket_utilizador2 TO idx_ticket_utilizador;

ALTER TABLE mensagens
    ADD INDEX idx_mensagem_ticket2 (ticket_id, tipo),
    DROP INDEX idx_mensagem_ticket;
ALTER TABLE mensagens RENAME INDEX idx_mensagem_ticket2 TO idx_mensagem_ticket;

ALTER TABLE auditoria
    ADD INDEX idx_auditoria_acao (acao, detalhe, criado_em),
    ADD INDEX idx_auditoria_ip (ip, criado_em);
