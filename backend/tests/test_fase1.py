"""Fase 1: verificação de vida e limite de tentativas de login (a base de dados é simulada)."""
import pytest
from fastapi.testclient import TestClient

import main


@pytest.fixture
def cliente():
    return TestClient(main.app, raise_server_exceptions=False)


def test_vivo_nao_depende_da_base_de_dados(cliente):
    r = cliente.get("/vivo")
    assert r.status_code == 200 and r.json() == {"ok": True}


def test_login_bloqueado_devolve_429_sem_verificar_a_password(cliente, monkeypatch):
    monkeypatch.setattr(main, "_login_bloqueado", lambda e, ip: True)
    monkeypatch.setattr(main, "auditar", lambda *a, **k: None)
    monkeypatch.setattr(main.db, "ler_um", lambda *a, **k: pytest.fail("não devia ler o utilizador"))
    r = cliente.post("/auth/login", json={"email": "ana@sinapse.pt", "password": "qualquer"})
    assert r.status_code == 429 and "15 minutos" in r.json()["detail"]


def test_sem_primaria_o_login_nao_fica_bloqueado(monkeypatch):
    class Falha:
        def connect(self): raise OSError("sem ligação")
    monkeypatch.setattr(main.db, "primaria", Falha())
    assert main._login_bloqueado("ana@sinapse.pt", "10.0.0.1") is False
