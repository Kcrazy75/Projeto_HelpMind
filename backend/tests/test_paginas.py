"""Páginas de 25 («Carregar mais») e pesquisa com o índice de texto (base de dados simulada)."""
import pytest
from fastapi.testclient import TestClient

import main
import seguranca


def cab(papel, uid=7):
    return {"Authorization": "Bearer " + seguranca.criar_token({"id": uid, "nome": "Pessoa", "papel": papel})}


@pytest.fixture
def cliente():
    return TestClient(main.app, raise_server_exceptions=False)


def test_texto_booleano():
    assert main._texto_booleano("Não consigo entrar no Moodle") == "+não* +consigo* +entrar* +moodle*"
    assert main._texto_booleano("wi fi") is None
    assert main._texto_booleano("a+b -c \"x\" (moodle)") == "+moodle*"


def test_pagina_sabe_se_ha_mais():
    assert main._pagina([1, 2, 3], 2) == {"itens": [1, 2], "tem_mais": True}
    assert main._pagina([1, 2], 2) == {"itens": [1, 2], "tem_mais": False}


def test_lista_de_pedidos_paginada_e_com_indice_de_texto(cliente, monkeypatch):
    pedidos = []
    monkeypatch.setattr(main.db, "ler", lambda sql, **p: pedidos.append((sql, p)) or [{"id": i} for i in range(26)])
    r = cliente.get("/tickets?q=moodle&desde=25", headers=cab("estudante"))
    assert r.status_code == 200 and r.json()["tem_mais"] is True and len(r.json()["itens"]) == 25
    sql, p = pedidos[0]
    assert "MATCH(t.assunto, t.descricao) AGAINST(:ft IN BOOLEAN MODE)" in sql and p["ft"] == "+moodle*"
    assert sql.endswith("LIMIT 26 OFFSET 25") and p["uid"] == 7


def test_limite_maximo(cliente):
    assert cliente.get("/tickets?limite=500", headers=cab("estudante")).status_code == 422


def test_contagem_por_estado(cliente, monkeypatch):
    monkeypatch.setattr(main.db, "ler", lambda sql, **p: [{"estado": "aberto", "n": 2}, {"estado": "resolvido", "n": 5}])
    assert cliente.get("/tickets/contagem", headers=cab("docente")).json() == {"aberto": 2, "resolvido": 5}
