#!/bin/bash
# Cópias de segurança da base de dados do Sinapse (corre no serviço «backup» do Docker Compose).
# - Uma cópia ao arrancar e depois de BACKUP_INTERVALO em BACKUP_INTERVALO segundos (24 h).
# - Lê da réplica (db2); se não responder, da primária (db1).
# - Guarda as 7 cópias diárias mais recentes e uma por semana durante 4 semanas.
# Para restaurar: ver db/restaurar.sh.
set -uo pipefail
INTERVALO="${BACKUP_INTERVALO:-86400}"
DIARIAS=7
SEMANAIS=4
export MYSQL_PWD="${MYSQL_ROOT_PASSWORD}"      # assim a password não aparece na lista de processos
mkdir -p /backups/diarias /backups/semanais

copia() {
    local data destino host
    data="$(date +%Y-%m-%d_%H%M)"
    destino="/backups/diarias/sinapse-${data}.sql.gz"
    for host in db2 db1; do
        if mysqldump -h "$host" -uroot --single-transaction --routines --triggers --events \
                --set-gtid-purged=OFF --databases "$DB_NAME" 2>/tmp/erro.txt | gzip > "${destino}.tmp"; then
            mv "${destino}.tmp" "$destino"
            echo "$(date '+%F %T') cópia feita a partir de ${host}: $(basename "$destino") ($(du -h "$destino" | cut -f1))"
            # uma cópia semanal: se a mais recente tiver mais de 7 dias (ou não houver nenhuma)
            if [ -z "$(find /backups/semanais -name 'sinapse-*.sql.gz' -mtime -7 2>/dev/null)" ]; then
                cp "$destino" /backups/semanais/
                echo "$(date '+%F %T') guardada também como cópia semanal"
            fi
            ls -1t /backups/diarias/sinapse-*.sql.gz 2>/dev/null | tail -n +$((DIARIAS + 1)) | xargs -r rm -f
            ls -1t /backups/semanais/sinapse-*.sql.gz 2>/dev/null | tail -n +$((SEMANAIS + 1)) | xargs -r rm -f
            return 0
        fi
        echo "$(date '+%F %T') ${host} falhou: $(tr '\n' ' ' < /tmp/erro.txt)" >&2
        rm -f "${destino}.tmp"
    done
    echo "$(date '+%F %T') ERRO: nenhuma base de dados respondeu; nova tentativa daqui a 10 minutos" >&2
    return 1
}

while true; do
    if copia; then sleep "$INTERVALO"; else sleep 600; fi
done
