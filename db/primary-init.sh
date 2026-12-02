#!/bin/bash
# Corre uma única vez, quando a db1 e criada do zero.
# 1) cria a base de dados e os utilizadores; 2) cria as tabelas e os dados iniciais.

mysql -uroot -p"${MYSQL_ROOT_PASSWORD}" <<EOSQL
CREATE DATABASE IF NOT EXISTS ${DB_NAME} CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE USER IF NOT EXISTS '${DB_USER}'@'%' IDENTIFIED BY '${DB_PASSWORD}';

GRANT SELECT, INSERT, UPDATE, DELETE ON ${DB_NAME}.* TO '${DB_USER}'@'%';

CREATE USER IF NOT EXISTS '${REPL_USER}'@'%' IDENTIFIED BY '${REPL_PASSWORD}';

GRANT REPLICATION SLAVE ON *.* TO '${REPL_USER}'@'%';

FLUSH PRIVILEGES;
EOSQL

for ficheiro in /schema/*.sql; do
    echo "Help Mind: a executar ${ficheiro}"
    mysql --default-character-set=utf8mb4 -uroot -p"${MYSQL_ROOT_PASSWORD}" "${DB_NAME}" < "${ficheiro}"
done
