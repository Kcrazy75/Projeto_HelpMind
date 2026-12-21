-- Testes de carga: apaga tudo o que os testes criaram (pedidos, mensagens, avisos, revisões,
-- registos de auditoria) e as contas de teste. Os dados reais não são tocados.
--   docker compose exec -T db1 sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" "$DB_NAME"' < carga/limpar.sql
SET NAMES utf8mb4;

CREATE TEMPORARY TABLE contas_carga AS
SELECT id FROM utilizadores WHERE email LIKE 'carga-%@sinapse.pt';

-- Pedidos reais que, durante o teste, tenham sido atribuídos a um agente de teste voltam à fila
UPDATE tickets SET agente_id = NULL, estado = 'aberto'
WHERE agente_id IN (SELECT id FROM contas_carga) AND utilizador_id NOT IN (SELECT id FROM contas_carga);

-- Pedidos criados pelos testes (as mensagens, os avisos e as revisões apagam-se em cascata)
DELETE FROM tickets WHERE utilizador_id IN (SELECT id FROM contas_carga) OR assunto LIKE '[carga]%';

DELETE FROM mensagens WHERE autor_id IN (SELECT id FROM contas_carga);
DELETE FROM revisoes_ia WHERE revisto_por IN (SELECT id FROM contas_carga);
DELETE FROM auditoria WHERE utilizador_id IN (SELECT id FROM contas_carga) OR detalhe LIKE 'carga-%@sinapse.pt';
DELETE FROM agentes WHERE utilizador_id IN (SELECT id FROM contas_carga);
DELETE FROM utilizadores WHERE id IN (SELECT id FROM contas_carga);

DROP TEMPORARY TABLE contas_carga;
SELECT 'Dados dos testes de carga apagados.' AS resultado;
