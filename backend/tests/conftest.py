import os
import sys

# Valores só para os testes: nenhum teste abre ligação à base de dados nem ao serviço de IA.
os.environ.setdefault("JWT_SECRET", "segredo-so-para-testes-0123456789abcdef")
os.environ.setdefault("DB_PRIMARY_URL", "mysql+pymysql://teste:teste@127.0.0.1:1/helpmind")
os.environ.setdefault("DB_REPLICA_URL", "mysql+pymysql://teste:teste@127.0.0.1:1/helpmind")
os.environ.setdefault("AI_URLS", "")

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
