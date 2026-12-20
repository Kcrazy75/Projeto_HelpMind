"""Secção Sistema: só o administrador vê o estado e liga/desliga containers, e tudo é auditado."""
import pytest
from fastapi.testclient import TestClient

import main
import seguranca


def cab(papel):
    return {"Authorization": "Bearer " + seguranca.criar_token({"id": 1, "nome": "Admin", "papel": papel})}


@pytest.fixture
def cliente(monkeypatch):
    monkeypatch.setattr(main.db, "estado", lambda engine: "ok")
    monkeypatch.setattr(main.ia, "estado", lambda: {"ai1": "ok", "ai2": "down"})
    return TestClient(main.app, raise_server_exceptions=False)


def test_so_o_admin_ve_o_sistema(cliente):
    assert cliente.get("/sistema", headers=cab("agente")).status_code == 403
    assert cliente.post("/sistema/containers/backend1/desligar", headers=cab("agente")).status_code == 403


def test_estado_com_controlador_em_baixo(cliente, monkeypatch):
    monkeypatch.setattr(main, "_controlador", lambda *a: None)
    r = cliente.get("/sistema", headers=cab("admin")).json()
    assert r["controlador"] == "indisponivel" and r["containers"] is None
    assert r["ia"] == {"ai1": "ok", "ai2": "down"}


def test_acao_e_auditada_antes_de_ser_feita(cliente, monkeypatch):
    ordem = []
    monkeypatch.setattr(main, "auditar", lambda req, uid, acao, detalhe="", conn=None: ordem.append(("auditar", acao, detalhe)))
    monkeypatch.setattr(main, "_controlador", lambda caminho, metodo="GET": ordem.append(("controlador", caminho)) or {"ok": True})
    r = cliente.post("/sistema/containers/db1/desligar", headers=cab("admin"))
    assert r.status_code == 200
    assert ordem == [("auditar", "container_desligar", "db1"), ("controlador", "/containers/db1/desligar")]


def test_servico_ou_acao_invalidos(cliente):
    assert cliente.post("/sistema/containers/controlador/desligar", headers=cab("admin")).status_code == 404
    assert cliente.post("/sistema/containers/backend1/apagar", headers=cab("admin")).status_code == 422
