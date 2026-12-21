"""Verificação em dois passos (TOTP), login em dois passos e proteção contra pedidos de outros sites."""
import base64

import pytest
from fastapi.testclient import TestClient

import doisfatores
import main
import seguranca

# Vetor de teste do RFC 6238 (SHA-1): segredo "12345678901234567890", instante 59 s -> 94287082
SEGREDO_RFC = base64.b32encode(b"12345678901234567890").decode()


@pytest.fixture
def cliente():
    return TestClient(main.app, raise_server_exceptions=False, base_url="https://localhost")


def test_codigo_igual_ao_do_rfc():
    assert doisfatores.codigo(SEGREDO_RFC, 59 // 30) == "287082"


def test_verificar_aceita_o_codigo_atual_e_recusa_repetidos():
    agora = 1_800_000_000
    passo = agora // 30
    certo = doisfatores.codigo(SEGREDO_RFC, passo)
    assert doisfatores.verificar(SEGREDO_RFC, certo, agora=agora) == passo
    assert doisfatores.verificar(SEGREDO_RFC, certo, ultimo_passo=passo, agora=agora) is None
    assert doisfatores.verificar(SEGREDO_RFC, "000000", agora=agora) in (None,) or certo == "000000"
    assert doisfatores.verificar(SEGREDO_RFC, "12345", agora=agora) is None


def test_segredo_cifrado_e_qr():
    s = doisfatores.novo_segredo()
    guardado = doisfatores.cifrar(s)
    assert guardado != s and doisfatores.decifrar(guardado) == s
    assert doisfatores.decifrar("lixo") is None
    assert doisfatores.qr_svg(doisfatores.uri(s, "ana@sinapse.pt")).lstrip().startswith("<svg")


def test_login_com_2fa_pede_o_codigo_antes_de_abrir_sessao(cliente, monkeypatch):
    monkeypatch.setattr(main, "_login_bloqueado", lambda e, ip: False)
    monkeypatch.setattr(main, "auditar", lambda *a, **k: None)
    monkeypatch.setattr(main.db, "ler_um", lambda sql, **p: {"id": 3, "nome": "Rita", "email": "rita@sinapse.pt",
                                                             "papel": "agente", "ativo": True, "totp_ativo": True,
                                                             "password_hash": seguranca.hash_password("certa-123")})
    monkeypatch.setattr(main, "_abrir_sessao", lambda *a, **k: pytest.fail("não devia abrir sessão sem o código"))
    r = cliente.post("/auth/login", json={"email": "rita@sinapse.pt", "password": "certa-123"})
    assert r.status_code == 200 and r.json()["passo"] == "2fa" and "sn_acesso" not in r.cookies
    desafio = r.json()["desafio"]
    monkeypatch.setattr(main, "_validar_codigo", lambda uid, codigo: False)
    r = cliente.post("/auth/login/2fa", json={"desafio": desafio, "codigo": "000000"})
    assert r.status_code == 401


def test_pedido_de_escrita_vindo_de_outro_site_e_recusado(cliente):
    r = cliente.post("/auth/login", json={"email": "a@b.pt", "password": "x"}, headers={"Origin": "https://malicioso.example"})
    assert r.status_code == 403


def test_hsts_so_em_producao(cliente, monkeypatch):
    assert "strict-transport-security" not in cliente.get("/vivo").headers
    monkeypatch.setattr(main, "PRODUCAO", True)
    assert cliente.get("/vivo").headers["strict-transport-security"].startswith("max-age=")


@pytest.mark.parametrize("obrigatorio, falta, sugerir", [(False, False, True), (True, True, False)])
def test_2fa_obrigatoria_ou_sugerida_conforme_o_env(monkeypatch, obrigatorio, falta, sugerir):
    monkeypatch.setattr(main, "DOIS_PASSOS_OBRIGATORIO", obrigatorio)
    monkeypatch.setattr(main, "_dep_agente", lambda uid: 1)
    monkeypatch.setattr(main.db, "ler_primaria", lambda sql, **p: [{"id": 3, "nome": "Rita", "email": "r@s.pt",
                                                                     "papel": "agente", "ativo": True, "totp_ativo": False}])
    info = main._info_utilizador(3)
    assert (info["falta_2fa"], info["sugerir_2fa"], info["obrigatorio_2fa"]) == (falta, sugerir, obrigatorio)
