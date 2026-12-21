-- Migração 007: índices de texto (FULLTEXT) para a pesquisa de pedidos e de artigos.
-- Correr uma vez, como root, na primária (db1); a réplica recebe-a pela replicação:
--   docker compose exec -T db1 sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" "$DB_NAME"' < db/migracoes/007-pesquisa-texto.sql
SET NAMES utf8mb4;

ALTER TABLE tickets ADD FULLTEXT INDEX ft_ticket (assunto, descricao);
ALTER TABLE artigos ADD FULLTEXT INDEX ft_artigo (titulo, conteudo, palavras_chave);
