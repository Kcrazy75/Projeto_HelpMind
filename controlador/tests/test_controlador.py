"""O controlador só aceita pedidos com o token certo e só mexe nos serviços da lista."""
import os
import sys

import pytest

os.environ.setdefault("JWT_SECRET", "segredo-so-para-testes-0123456789abcdef")
os.environ["ATRASO_ACAO"] = "0"
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402


class Falso:
    def __init__(self, servico):
        self.labels = {"com.docker.compose.service": servico}
        self.name = f"projeto-{servico}-1"
        self.status = "running"
        self.attrs = {"State": {"Status": "running", "StartedAt": "2026-12-20T20:00:00Z"}}
        self.feito = []

    def stop(self):
        self.feito.append("stop")


@pytest.fixture
def cliente(monkeypatch):
    falsos = {"backend1": Falso("backend1"), "controlador": Falso("controlador")}
    monkeypatch.setattr(main, "containers", lambda: {k: v for k, v in falsos.items() if k in main.SERVICOS})
    return TestClient(main.app), falsos


def cab():
    return {"X-Controlador-Token": main.token_esperado(os.environ["JWT_SECRET"])}


def test_sem_token_e_recusado(cliente):
    c, _ = cliente
    assert c.get("/containers").status_code == 403
    assert c.get("/containers", headers={"X-Controlador-Token": "errado"}).status_code == 403


def test_lista_todos_os_servicos_conhecidos(cliente):
    c, _ = cliente
    r = c.get("/containers", headers=cab()).json()
    assert [x["servico"] for x in r] == main.SERVICOS
    assert next(x for x in r if x["servico"] == "backend1")["estado"] == "running"
    assert next(x for x in r if x["servico"] == "db1")["estado"] == "inexistente"


def test_desligar_um_servico(cliente):
    c, falsos = cliente
    assert c.post("/containers/backend1/desligar", headers=cab()).status_code == 200
    import time
    time.sleep(0.2)
    assert falsos["backend1"].feito == ["stop"]


def test_nao_se_desliga_a_si_proprio_nem_servicos_fora_da_lista(cliente):
    c, falsos = cliente
    assert c.post("/containers/controlador/desligar", headers=cab()).status_code == 404
    assert c.post("/containers/backend1/apagar", headers=cab()).status_code == 422
    assert falsos["controlador"].feito == []


def test_autocura_so_reinicia_ligados_e_unhealthy():
    estados = {"backend1": ("running", "unhealthy"), "backend2": ("running", "healthy"),
               "ai1": ("exited", "unhealthy"), "ai2": ("paused", "unhealthy"), "db2": ("running", None)}
    assert main.a_curar(estados, 1000, {}) == ["backend1"]


def test_autocura_espera_antes_de_reiniciar_outra_vez():
    estados = {"backend1": ("running", "unhealthy")}
    assert main.a_curar(estados, 1000, {"backend1": 950}, espera=120) == []
    assert main.a_curar(estados, 1200, {"backend1": 950}, espera=120) == ["backend1"]
