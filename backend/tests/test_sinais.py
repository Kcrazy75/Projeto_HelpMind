"""Redis (sinais.py) e marcas de escrita (db.executar), com um Redis falso em memória."""
import time
from datetime import datetime

import fakeredis
import pytest

import db
import sinais


@pytest.fixture
def redis_falso(monkeypatch):
    falso = fakeredis.FakeRedis(decode_responses=True)
    monkeypatch.setattr(sinais, "URL", "redis://falso")
    monkeypatch.setattr(sinais, "_cliente", falso)
    monkeypatch.setattr(sinais, "_falhou_em", 0.0)
    return falso


def test_cache_guarda_e_devolve_o_mesmo_formato(redis_falso):
    chamadas = []
    calcular = lambda: chamadas.append(1) or [{"id": 1, "em": datetime(2026, 12, 21, 15, 0)}]
    primeira = sinais.em_cache("artigos:todos", 60, calcular)
    segunda = sinais.em_cache("artigos:todos", 60, calcular)
    assert primeira == segunda == [{"id": 1, "em": "2026-12-21T15:00:00"}]
    assert len(chamadas) == 1


def test_invalidar_apaga_so_o_prefixo(redis_falso):
    redis_falso.set("cache:artigos:todos", "[]")
    redis_falso.set("cache:respostas", "[]")
    sinais.invalidar("artigos")
    assert redis_falso.get("cache:artigos:todos") is None and redis_falso.get("cache:respostas") == "[]"


def test_metricas_por_minuto(redis_falso):
    sinais.registar("api", "1", 100)
    sinais.registar("api", "1", 1500, erro=True)
    serie = sinais.metricas("api", ["1", "2"], minutos=5)
    agora = serie["1"][-1]
    assert agora["n"] == 2 and agora["erros"] == 1 and agora["lentos"] == 1 and agora["ms_medio"] == 800.0
    assert len(serie["1"]) == 5 and serie["2"][-1]["n"] == 0


def test_sem_redis_nada_falha(monkeypatch):
    monkeypatch.setattr(sinais, "URL", "")
    assert sinais.em_cache("x", 60, lambda: [1, 2]) == [1, 2]
    sinais.registar("api", "1", 10)
    sinais.publicar({"tipo": "tickets"})
    assert sinais.metricas("api", ["1"]) is None and sinais.estado() == "desligado"


def test_redis_em_baixo_fica_em_pausa(monkeypatch):
    class Avariado:
        def get(self, *a):
            raise sinais.redis.ConnectionError("em baixo")
    monkeypatch.setattr(sinais, "URL", "redis://avariado")
    monkeypatch.setattr(sinais, "_cliente", Avariado())
    monkeypatch.setattr(sinais, "_falhou_em", 0.0)
    assert sinais.em_cache("x", 60, lambda: "valor") == "valor"
    assert time.time() - sinais._falhou_em < 1 and sinais.cliente() is None


def test_escritas_marcam_tabelas_e_avisos_e_publicam_depois(redis_falso, monkeypatch):
    class Conn:
        info = {}
        def execute(self, *a):
            return None
    conn = Conn()
    marcas = {"tabelas": set(), "avisar": set()}
    conn.info["marcas"] = marcas
    db.executar(conn, "UPDATE tickets SET estado = 'aberto' WHERE id = :t", t=1)
    db.executar(conn, "\n  INSERT INTO artigos (titulo) VALUES (:t)", t="x")
    db.executar(conn, "SELECT * FROM tickets")
    db.avisar(conn, 8)
    assert marcas == {"tabelas": {"tickets", "artigos"}, "avisar": {8}}
    publicados = []
    monkeypatch.setattr(sinais, "publicar", publicados.append)
    redis_falso.set("cache:artigos:todos", "[]")
    db._depois_do_commit(marcas)
    assert redis_falso.get("cache:artigos:todos") is None
    assert {"tipo": "tickets"} in publicados and {"tipo": "notificacao", "utilizadores": [8]} in publicados
