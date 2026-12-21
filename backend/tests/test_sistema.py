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
    monkeypatch.setattr(main, "_confirmar", lambda *a: True)
    r = cliente.post("/sistema/containers/db1/desligar", json={"codigo": "123456"}, headers=cab("admin"))
    assert r.status_code == 200
    assert ordem == [("auditar", "container_desligar", "db1"), ("controlador", "/containers/db1/desligar")]


def test_servico_ou_acao_invalidos(cliente):
    assert cliente.post("/sistema/containers/controlador/desligar", json={"codigo": "1"}, headers=cab("admin")).status_code == 404
    assert cliente.post("/sistema/containers/backend1/apagar", json={"codigo": "1"}, headers=cab("admin")).status_code == 422


def test_codigo_2fa_errado_nao_mexe_no_container(cliente, monkeypatch):
    monkeypatch.setattr(main, "auditar", lambda *a, **k: None)
    monkeypatch.setattr(main, "_confirmar", lambda *a: False)
    monkeypatch.setattr(main, "_controlador", lambda *a, **k: pytest.fail("não devia chamar o controlador"))
    r = cliente.post("/sistema/containers/backend1/reiniciar", json={"codigo": "000000"}, headers=cab("admin"))
    assert r.status_code == 400


def test_em_producao_so_se_reinicia(cliente, monkeypatch):
    monkeypatch.setattr(main, "PRODUCAO", True)
    monkeypatch.setattr(main, "_confirmar", lambda *a: pytest.fail("não devia chegar à confirmação"))
    r = cliente.post("/sistema/containers/db1/desligar", json={"codigo": "123456"}, headers=cab("admin"))
    assert r.status_code == 403


def test_sem_2fa_a_acao_pede_a_password(monkeypatch):
    from seguranca import hash_password
    auditado = []
    monkeypatch.setattr(main, "auditar", lambda req, uid, acao, detalhe="", conn=None: auditado.append(acao))
    monkeypatch.setattr(main.db, "ler_um", lambda sql, **p: {"password_hash": hash_password("certa-123"), "totp_ativo": False})
    monkeypatch.setattr(main, "_validar_codigo", lambda *a: pytest.fail("sem 2FA não se confere código"))
    assert main._confirmar(None, 1, main.ConfirmarAcao(password="certa-123"), "x") is True
    assert main._confirmar(None, 1, main.ConfirmarAcao(password="errada"), "x") is False
    assert main._confirmar(None, 1, main.ConfirmarAcao(codigo="123456"), "x") is False
    assert auditado == ["password_falhada", "password_falhada"]


def test_com_2fa_a_password_nao_chega(monkeypatch):
    monkeypatch.setattr(main, "auditar", lambda *a, **k: None)
    monkeypatch.setattr(main.db, "ler_um", lambda sql, **p: {"password_hash": "x", "totp_ativo": True})
    monkeypatch.setattr(main, "_validar_codigo", lambda uid, codigo: codigo == "654321")
    assert main._confirmar(None, 1, main.ConfirmarAcao(password="qualquer"), "x") is False
    assert main._confirmar(None, 1, main.ConfirmarAcao(codigo="654321"), "x") is True
