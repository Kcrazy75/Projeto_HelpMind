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


def test_hash_e_verificacao_da_password():
    guardado = seguranca.hash_password("HelpMind2026!")
    assert guardado.startswith("scrypt$16384$8$1$")
    assert seguranca.verificar_password("HelpMind2026!", guardado)
    assert not seguranca.verificar_password("helpmind2026!", guardado)


def test_mesma_password_da_hashes_diferentes():
    assert seguranca.hash_password("abc12345") != seguranca.hash_password("abc12345")


@pytest.mark.parametrize("guardado", ["", "texto-sem-formato", "scrypt$1$2$3$zz$zz"])
def test_hash_estragado_nao_rebenta(guardado):
    assert seguranca.verificar_password("qualquer", guardado) is False


def test_token_valido_devolve_o_utilizador():
    token = seguranca.criar_token(UTILIZADOR)
    assert seguranca.utilizador_atual(credencial(token)) == UTILIZADOR


def test_token_dura_oito_horas():
    dados = jwt.decode(seguranca.criar_token(UTILIZADOR), options={"verify_signature": False})
    assert dados["exp"] - dados["iat"] == 8 * 3600


def test_sem_token_da_401():
    with pytest.raises(HTTPException) as erro:
        seguranca.utilizador_atual(None)
    assert erro.value.status_code == 401


def test_token_expirado_da_401():
    agora = int(time.time())
    token = jwt.encode({"sub": "7", "nome": "x", "papel": "estudante", "iat": agora - 100, "exp": agora - 10},
                       seguranca.JWT_SECRET, algorithm="HS256")
    with pytest.raises(HTTPException) as erro:
        seguranca.utilizador_atual(credencial(token))
    assert erro.value.status_code == 401 and "expirada" in erro.value.detail


def test_token_assinado_com_outra_chave_da_401():
    token = jwt.encode({"sub": "7", "nome": "x", "papel": "admin", "exp": int(time.time()) + 60},
                       "outra-chave-qualquer-com-32-caracteres!!", algorithm="HS256")
    with pytest.raises(HTTPException) as erro:
        seguranca.utilizador_atual(credencial(token))
    assert erro.value.status_code == 401


def test_token_sem_assinatura_e_recusado():
    token = jwt.encode({"sub": "7", "nome": "x", "papel": "admin"}, None, algorithm="none")
    with pytest.raises(HTTPException):
        seguranca.utilizador_atual(credencial(token))


def test_papel_errado_da_403():
    verificar = seguranca.exigir_papel("agente", "admin")
    with pytest.raises(HTTPException) as erro:
        verificar(UTILIZADOR)
    assert erro.value.status_code == 403
    assert verificar({**UTILIZADOR, "papel": "admin"})["papel"] == "admin"
