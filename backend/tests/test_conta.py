"""Página «A minha conta»: validações, foto de perfil e permissões.
A base de dados é substituída por funções falsas."""
import base64
import io

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from PIL import Image

import main
import seguranca


def cab(papel, uid=7):
    token = seguranca.criar_token({"id": uid, "nome": "Pessoa", "papel": papel})
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def cliente():
    return TestClient(main.app, raise_server_exceptions=False)


def data_url(largura, altura, formato="PNG"):
    b = io.BytesIO()
    Image.new("RGB", (largura, altura), (79, 70, 229)).save(b, formato)
    tipo = {"PNG": "png", "JPEG": "jpeg"}[formato]
    return f"data:image/{tipo};base64," + base64.b64encode(b.getvalue()).decode()


def test_sem_sessao_nao_ve_a_conta(cliente):
    assert cliente.get("/conta").status_code == 401


@pytest.mark.parametrize("corpo", [{"telefone": "abc"}, {"telefone": "12"}, {"nome": "  a "}, {}])
def test_dados_invalidos_sao_recusados(cliente, corpo):
    assert cliente.patch("/conta", json=corpo, headers=cab("estudante")).status_code == 422


def test_tipo_de_aviso_desconhecido(cliente):
    r = cliente.patch("/conta", json={"avisos_desligados": ["spam"]}, headers=cab("estudante"))
    assert r.status_code == 422


def test_password_nova_curta(cliente):
    r = cliente.post("/conta/password", json={"atual": "qualquer1", "nova": "curta"}, headers=cab("agente"))
    assert r.status_code == 422


def test_foto_e_cortada_e_reduzida():
    webp = main._preparar_foto(data_url(900, 500, "JPEG"))
    img = Image.open(io.BytesIO(webp))
    assert img.format == "WEBP" and img.size == (256, 256)


@pytest.mark.parametrize("valor", ["data:text/html;base64,PGgxPg==",
                                   "data:image/png;base64," + base64.b64encode(b"nao e imagem").decode()])
def test_foto_invalida(valor):
    with pytest.raises(HTTPException) as e:
        main._preparar_foto(valor)
    assert e.value.status_code == 422


def test_estudante_nao_ve_foto_de_outro_estudante(cliente, monkeypatch):
    monkeypatch.setattr(main.db, "ler_um", lambda sql, **p: {"papel": "estudante"})
    assert cliente.get("/utilizadores/9/foto", headers=cab("estudante")).status_code == 403


def test_estudante_ve_foto_da_equipa(cliente, monkeypatch):
    respostas = iter([{"papel": "agente"}, {"imagem": b"RIFF....WEBP"}])
    monkeypatch.setattr(main.db, "ler_um", lambda sql, **p: next(respostas))
    r = cliente.get("/utilizadores/3/foto", headers=cab("estudante"))
    assert r.status_code == 200 and r.headers["content-type"] == "image/webp"


def test_sem_foto_devolve_204(cliente, monkeypatch):
    monkeypatch.setattr(main.db, "ler_um", lambda sql, **p: None)
    assert cliente.get("/utilizadores/7/foto", headers=cab("estudante")).status_code == 204
