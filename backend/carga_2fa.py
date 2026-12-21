"""Testes de carga: ativa a verificação em dois passos nas contas de agente de teste (carga-agente-N),
com um segredo conhecido que o cenário k6 usa para gerar os códigos.

    docker compose exec backend1 python carga_2fa.py

Só mexe nas contas «carga-agente-…@sinapse.pt» (apagadas por carga/limpar.sql) e recusa correr em produção.
"""
import os
import sys

from sqlalchemy import text

import db
import doisfatores

# Igual a SEGREDO_AGENTES em carga/cenario.js. Só serve para as contas de teste.
SEGREDO_CARGA = "CARGACARGACARGACARGACARGACARGA22"

if __name__ == "__main__":
    if os.getenv("AMBIENTE", "desenvolvimento") == "producao":
        sys.exit("Recusado: em produção não se criam contas com segredos conhecidos.")
    with db.primaria.begin() as conn:
        r = conn.execute(text("UPDATE utilizadores SET totp_segredo = :s, totp_ativo = TRUE, totp_ultimo_passo = NULL "
                              "WHERE email LIKE 'carga-agente-%@sinapse.pt'"),
                         {"s": doisfatores.cifrar(SEGREDO_CARGA)})
    print(f"Verificação em dois passos ativada em {r.rowcount} contas de agente de teste.")
