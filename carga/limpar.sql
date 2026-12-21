-- Testes de carga: apaga tudo o que os testes criaram (pedidos, mensagens, avisos, revisões, sessões,
-- registos de auditoria) e as contas de teste. Os dados reais não são tocados.
--   docker compose exec -T db1 sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" "$DB_NAME"' < carga/limpar.sql
-- Corre numa só transação: se algum passo falhar, nada é apagado.
SET NAMES utf8mb4;
START TRANSACTION;

-- Pedidos reais que, durante o teste, tenham sido atribuídos a um agente de teste voltam à fila
UPDATE tickets
SET agente_id = NULL, estado = IF(estado IN ('atribuido', 'a_aguardar'), 'aberto', estado)
WHERE agente_id IN (SELECT id FROM utilizadores WHERE email LIKE 'carga-%@sinapse.pt')
  AND utilizador_id NOT IN (SELECT id FROM utilizadores WHERE email LIKE 'carga-%@sinapse.pt')
  AND assunto NOT LIKE '[carga]%';

-- Pedidos criados pelos testes (as mensagens, os avisos e as revisões apagam-se em cascata)
DELETE FROM tickets
WHERE utilizador_id IN (SELECT id FROM utilizadores WHERE email LIKE 'carga-%@sinapse.pt')
   OR assunto LIKE '[carga]%';

DELETE FROM mensagens WHERE autor_id IN (SELECT id FROM utilizadores WHERE email LIKE 'carga-%@sinapse.pt');
DELETE FROM revisoes_ia WHERE revisto_por IN (SELECT id FROM utilizadores WHERE email LIKE 'carga-%@sinapse.pt');
DELETE FROM auditoria
WHERE utilizador_id IN (SELECT id FROM utilizadores WHERE email LIKE 'carga-%@sinapse.pt')
   OR detalhe LIKE 'carga-%@sinapse.pt';

-- As contas (os dados de agente, as sessões e os avisos apagam-se em cascata)
DELETE FROM utilizadores WHERE email LIKE 'carga-%@sinapse.pt';

COMMIT;
SELECT 'Dados dos testes de carga apagados.' AS resultado,
       (SELECT COUNT(*) FROM utilizadores WHERE email LIKE 'carga-%@sinapse.pt') AS contas_que_restam,
       (SELECT COUNT(*) FROM tickets WHERE assunto LIKE '[carga]%') AS pedidos_que_restam;
