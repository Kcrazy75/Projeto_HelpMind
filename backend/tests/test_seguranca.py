"""Passwords (scrypt) e tokens JWT."""
import time

import jwt
import pytest
from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials

import seguranca

UTILIZADOR = {"id": 7, "nome": "Ana Martins", "papel": "estudante"}


def credencial(token):
    return HTTPAuthorizationCredentials(scheme="Bearer", credentials=token)


class Pedido:
    """O mínimo de um pedido HTTP que utilizador_atual usa (cookies e caminho)."""
    def __init__(self, cookies=None, caminho="/tickets"):
        self.cookies = cookies or {}
        self.url = type("Url", (), {"path": caminho})()


def atual(token, **k):
    return seguranca.utilizador_atual(Pedido(**k), credencial(token) if token else None)


def test_hash_e_verificacao_da_password():
    guardado = seguranca.hash_password("Sinapse2026!")
    assert guardado.startswith("scrypt$16384$8$1$")
    assert seguranca.verificar_password("Sinapse2026!", guardado)
    assert not seguranca.verificar_password("sinapse2026!", guardado)


def test_mesma_password_da_hashes_diferentes():
    assert seguranca.hash_password("abc12345") != seguranca.hash_password("abc12345")


@pytest.mark.parametrize("guardado", ["", "texto-sem-formato", "scrypt$1$2$3$zz$zz"])
def test_hash_estragado_nao_rebenta(guardado):
    assert seguranca.verificar_password("qualquer", guardado) is False


def test_token_valido_devolve_o_utilizador():
    token = seguranca.criar_token(UTILIZADOR)
    assert atual(token) == {**UTILIZADOR, "sid": None, "falta_2fa": False}


def test_token_de_acesso_dura_15_minutos():
    dados = jwt.decode(seguranca.criar_token(UTILIZADOR), options={"verify_signature": False})
    assert dados["exp"] - dados["iat"] == 15 * 60


def test_sem_token_da_401():
    with pytest.raises(HTTPException) as erro:
        atual(None)
    assert erro.value.status_code == 401


def test_token_expirado_da_401():
    agora = int(time.time())
    token = jwt.encode({"sub": "7", "nome": "x", "papel": "estudante", "iat": agora - 100, "exp": agora - 10},
                       seguranca.JWT_SECRET, algorithm="HS256")
    with pytest.raises(HTTPException) as erro:
        atual(token)
    assert erro.value.status_code == 401 and "expirada" in erro.value.detail


def test_token_assinado_com_outra_chave_da_401():
    token = jwt.encode({"sub": "7", "nome": "x", "papel": "admin", "exp": int(time.time()) + 60},
                       "outra-chave-qualquer-com-32-caracteres!!", algorithm="HS256")
    with pytest.raises(HTTPException) as erro:
        atual(token)
    assert erro.value.status_code == 401


def test_token_sem_assinatura_e_recusado():
    token = jwt.encode({"sub": "7", "nome": "x", "papel": "admin"}, None, algorithm="none")
    with pytest.raises(HTTPException):
        atual(token)


def test_papel_errado_da_403():
    verificar = seguranca.exigir_papel("agente", "admin")
    with pytest.raises(HTTPException) as erro:
        verificar(UTILIZADOR)
    assert erro.value.status_code == 403
    assert verificar({**UTILIZADOR, "papel": "admin"})["papel"] == "admin"


def test_token_no_cookie_tambem_serve():
    token = seguranca.criar_token(UTILIZADOR)
    assert seguranca.utilizador_atual(Pedido(cookies={"sn_acesso": token}), None)["id"] == 7


def test_desafio_do_2fa_nao_serve_como_acesso():
    desafio = seguranca.criar_token(UTILIZADOR, duracao=300, tipo="desafio")
    with pytest.raises(HTTPException) as erro:
        atual(desafio)
    assert erro.value.status_code == 401


def test_sem_2fa_ativada_a_equipa_so_chega_a_conta():
    token = seguranca.criar_token({"id": 3, "nome": "Rita", "papel": "agente"}, falta_2fa=True)
    with pytest.raises(HTTPException) as erro:
        atual(token, caminho="/tickets")
    assert erro.value.status_code == 403
    assert atual(token, caminho="/conta/2fa/iniciar")["falta_2fa"] is True


def test_sessao_terminada_da_401(monkeypatch):
    import sessoes
    monkeypatch.setattr(sessoes, "ativa", lambda sid: False)
    with pytest.raises(HTTPException) as erro:
        atual(seguranca.criar_token(UTILIZADOR, sid="abc"))
    assert erro.value.status_code == 401 and "terminada" in erro.value.detail
