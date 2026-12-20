"""Chave de idempotência em POST /tickets: repetir o envio não cria um pedido duplicado.

A base de dados e o serviço de IA são substituídos por funções falsas (monkeypatch),
para testar só a lógica do endpoint."""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError

import main
import seguranca

PEDIDO = {"assunto": "Acesso ao Moodle", "descricao": "Não consigo entrar no Moodle desde ontem."}
EXISTENTE = {"id": 42, "assunto": "Acesso ao Moodle", "estado": "aberto"}


@pytest.fixture
def cliente():
    return TestClient(main.app, raise_server_exceptions=False)


@pytest.fixture
def cabecalhos():
    token = seguranca.criar_token({"id": 7, "nome": "Ana Martins", "papel": "estudante"})
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def sem_bd(monkeypatch):
    """Endpoint sem BD nem IA; regista quantas vezes se tentou gravar."""
    chamadas = {"gravar": 0, "triar": 0}

    def triar(*_):
        chamadas["triar"] += 1
        return None

    def gravar(*_):
        chamadas["gravar"] += 1
        return {"id": 99, "assunto": PEDIDO["assunto"], "estado": "aberto"}

    monkeypatch.setattr(main.ia, "triar", triar)
    monkeypatch.setattr(main, "_gravar_ticket", gravar)
    monkeypatch.setattr(main, "auditar", lambda *a, **k: None, raising=False)
    return chamadas


def erro_chave_duplicada():
    orig = Exception(1062, "Duplicate entry '7-abc' for key 'tickets.uq_ticket_idempotencia'")
    return IntegrityError("INSERT INTO tickets ...", {}, orig)


def test_chave_ja_usada_devolve_o_pedido_existente(cliente, cabecalhos, sem_bd, monkeypatch):
    monkeypatch.setattr(main, "_pedido_ja_criado",
                        lambda uid, chave: {**EXISTENTE, "repetido": True})
    r = cliente.post("/tickets", json=PEDIDO, headers={**cabecalhos, "Idempotency-Key": "chave-12345678"})
    assert r.status_code == 200
    assert r.json()["id"] == 42 and r.json()["repetido"] is True
    assert sem_bd == {"gravar": 0, "triar": 0}      # nem chama a IA nem grava outra vez


def test_chave_nova_cria_o_pedido(cliente, cabecalhos, sem_bd, monkeypatch):
    monkeypatch.setattr(main, "_pedido_ja_criado", lambda *a: None)
    r = cliente.post("/tickets", json=PEDIDO, headers={**cabecalhos, "Idempotency-Key": "chave-12345678"})
    assert r.status_code == 201 and r.json()["id"] == 99
    assert sem_bd["gravar"] == 1


def test_sem_chave_continua_a_funcionar(cliente, cabecalhos, sem_bd):
    r = cliente.post("/tickets", json=PEDIDO, headers=cabecalhos)
    assert r.status_code == 201
    assert sem_bd["gravar"] == 1


@pytest.mark.parametrize("chave", ["curta", "tem espacos no meio", "x" * 65, "<script>"])
def test_chave_invalida_da_400(cliente, cabecalhos, sem_bd, chave):
    r = cliente.post("/tickets", json=PEDIDO, headers={**cabecalhos, "Idempotency-Key": chave})
    assert r.status_code == 400
    assert sem_bd["gravar"] == 0


def test_corrida_entre_dois_backends(cliente, cabecalhos, monkeypatch):
    """Dois envios com a mesma chave ao mesmo tempo: o segundo INSERT falha na restrição
    UNIQUE e o endpoint devolve o pedido que o primeiro gravou."""
    respostas = iter([None, {**EXISTENTE, "repetido": True}])
    monkeypatch.setattr(main, "_pedido_ja_criado", lambda *a: next(respostas))
    monkeypatch.setattr(main.ia, "triar", lambda *a: None)

    def gravar(*_):
        raise erro_chave_duplicada()

    monkeypatch.setattr(main, "_gravar_ticket", gravar)
    r = cliente.post("/tickets", json=PEDIDO, headers={**cabecalhos, "Idempotency-Key": "chave-12345678"})
    assert r.status_code == 200 and r.json()["id"] == 42


def test_outro_erro_de_integridade_nao_e_escondido(cliente, cabecalhos, monkeypatch):
    monkeypatch.setattr(main, "_pedido_ja_criado", lambda *a: None)
    monkeypatch.setattr(main.ia, "triar", lambda *a: None)

    def gravar(*_):
        raise IntegrityError("INSERT", {}, Exception(1452, "foreign key constraint fails"))

    monkeypatch.setattr(main, "_gravar_ticket", gravar)
    r = cliente.post("/tickets", json=PEDIDO, headers={**cabecalhos, "Idempotency-Key": "chave-12345678"})
    assert r.status_code == 500


def test_so_estudantes_e_docentes_criam_pedidos(cliente, sem_bd):
    token = seguranca.criar_token({"id": 3, "nome": "Agente", "papel": "agente"})
    r = cliente.post("/tickets", json=PEDIDO, headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 403


def test_reconhece_so_a_restricao_de_idempotencia():
    assert main._e_chave_duplicada(erro_chave_duplicada())
    outra = IntegrityError("INSERT", {}, Exception(1062, "Duplicate entry for key 'utilizadores.email'"))
    assert not main._e_chave_duplicada(outra)
