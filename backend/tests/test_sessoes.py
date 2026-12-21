"""Sessões: renovação com troca de token e tolerância para dois separadores ao mesmo tempo."""
import contextlib

import fakeredis
import pytest

import sessoes
import sinais


@pytest.fixture
def redis_falso(monkeypatch):
    falso = fakeredis.FakeRedis(decode_responses=True)
    monkeypatch.setattr(sinais, "URL", "redis://falso")
    monkeypatch.setattr(sinais, "_cliente", falso)
    monkeypatch.setattr(sinais, "_falhou_em", 0.0)
    return falso


class BaseFalsa:
    """Uma sessão (id "s1", utilizador 7) cujo token guardado muda a cada renovação."""
    def __init__(self, token):
        self.hash = sessoes._hash(token)
        self.terminada = False

    def executar(self, conn, sql, **p):
        sql = " ".join(sql.split())
        if sql.startswith("SELECT id, utilizador_id FROM sessoes"):
            linha = ("s1", 7) if p["h"] == self.hash and not self.terminada else None
            return type("R", (), {"first": lambda _s: linha})()
        if sql.startswith("UPDATE sessoes SET token_hash"):
            self.hash = p["h"]
        return None


@pytest.fixture
def base(monkeypatch):
    b = BaseFalsa("token-antigo")
    monkeypatch.setattr(sessoes, "executar", b.executar)
    monkeypatch.setattr(sessoes.db, "transacao", contextlib.nullcontext)
    monkeypatch.setattr(sessoes, "ativa", lambda sid: not b.terminada)
    return b


def test_renovar_troca_o_token(redis_falso, base):
    sid, novo, uid = sessoes.renovar("token-antigo")
    assert (sid, uid) == ("s1", 7) and novo != "token-antigo"
    assert sessoes.renovar(novo)[0] == "s1"


def test_dois_separadores_ao_mesmo_tempo_recebem_o_mesmo_token(redis_falso, base):
    primeiro = sessoes.renovar("token-antigo")
    segundo = sessoes.renovar("token-antigo")       # chegou depois de o token ter sido trocado
    assert segundo == primeiro


def test_sem_tolerancia_o_token_antigo_deixa_de_servir(redis_falso, base):
    sessoes.renovar("token-antigo")
    redis_falso.flushall()
    assert sessoes.renovar("token-antigo") is None


def test_sessao_terminada_nao_aproveita_a_tolerancia(redis_falso, base):
    sessoes.renovar("token-antigo")
    base.terminada = True
    assert sessoes.renovar("token-antigo") is None
