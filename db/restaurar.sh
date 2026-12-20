#!/bin/bash
# Restaura uma cópia de segurança na base de dados primária (a réplica recebe-a pela replicação).
# Correr no Git Bash, na pasta do projeto:
#   sh db/restaurar.sh backups/diarias/sinapse-AAAA-MM-DD_HHMM.sql.gz
# ATENÇÃO: substitui os dados atuais pelos da cópia.
set -euo pipefail
ficheiro="${1:?Indique o ficheiro da cópia (.sql.gz)}"
[ -f "$ficheiro" ] || { echo "Não encontrei $ficheiro"; exit 1; }
read -r -p "Isto substitui os dados atuais pelos de $(basename "$ficheiro"). Escreva SIM para continuar: " resposta
[ "$resposta" = "SIM" ] || { echo "Cancelado."; exit 1; }
gunzip -c "$ficheiro" | docker compose exec -T db1 sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"'
echo "Cópia restaurada. Reinicie as APIs: docker compose restart backend1 backend2 ai1 ai2"
