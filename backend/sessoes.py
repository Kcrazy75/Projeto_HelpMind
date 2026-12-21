"""Sessões de login guardadas na base de dados, com dois cookies HttpOnly (o JavaScript não os lê):

- sn_acesso: token curto (15 min) com o id da sessão; vai em todos os pedidos à API.
- sn_sessao: token aleatório que só serve para renovar o de acesso (POST /auth/renovar).
  Na base de dados só fica o seu hash, e muda a cada renovação.

Uma sessão acaba ao fim de 8 h sem uso ou 7 dias depois do login, ou quando é terminada
(sair, «terminar sessões», mudar a password, conta desativada). Como cada pedido confirma
que a sessão continua ativa (com uma cache de 60 s no Redis), terminar uma sessão fecha-a
noutros dispositivos em menos de um minuto.
"""
import hashlib
import secrets

from fastapi import HTTPException, Response

import db
import sinais
from db import executar

INATIVIDADE_H = 8
DURACAO_MAX_DIAS = 7
COOKIE_ACESSO, COOKIE_SESSAO = "sn_acesso", "sn_sessao"
DURACAO_ACESSO = 15 * 60

_VALIDA = (f"terminada_em IS NULL AND ultimo_uso > NOW() - INTERVAL {INATIVIDADE_H} HOUR "
           f"AND criada_em > NOW() - INTERVAL {DURACAO_MAX_DIAS} DAY")


def _hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def criar(conn, utilizador_id, ip, agente):
    sid, token = secrets.token_hex(16), secrets.token_urlsafe(32)
    executar(conn, "INSERT INTO sessoes (id, utilizador_id, token_hash, ip, agente) VALUES (:s, :u, :h, :ip, :a)",
             s=sid, u=utilizador_id, h=_hash(token), ip=ip, a=(agente or "")[:255])
    return sid, token


def renovar(token):
    """Troca o token de renovação por um novo. Devolve (sid, novo_token, utilizador_id) ou None."""
    with db.transacao() as conn:
        s = executar(conn, f"SELECT id, utilizador_id FROM sessoes WHERE token_hash = :h AND {_VALIDA} FOR UPDATE",
                     h=_hash(token)).first()
        if s is None:
            return None
        novo = secrets.token_urlsafe(32)
        executar(conn, "UPDATE sessoes SET token_hash = :h, ultimo_uso = NOW() WHERE id = :s", h=_hash(novo), s=s[0])
    return s[0], novo, s[1]


def terminar(conn, onde, **params):
    """Termina as sessões que cumprem a condição SQL `onde` (ex.: "utilizador_id = :u")."""
    sids = [r[0] for r in executar(conn, f"SELECT id FROM sessoes WHERE terminada_em IS NULL AND {onde}", **params)]
    if sids:
        executar(conn, f"UPDATE sessoes SET terminada_em = NOW() WHERE terminada_em IS NULL AND {onde}", **params)
        for sid in sids:
            sinais.guardar(f"sess:{sid}", "0", 60)
    return len(sids)


def ativa(sid):
    """A sessão continua válida? (cache de 60 s no Redis; sem Redis, pergunta à base de dados)."""
    guardado = sinais.obter(f"sess:{sid}")
    if guardado is not None:
        return guardado == "1"
    try:
        r = db.ler_primaria(f"SELECT 1 AS ok FROM sessoes WHERE id = :s AND {_VALIDA}", s=sid)
    except HTTPException:
        return True          # base de dados em baixo: não se expulsa ninguém por isso
    valida = bool(r)
    sinais.guardar(f"sess:{sid}", "1" if valida else "0", 60)
    return valida


def por_cookies(resposta: Response, acesso=None, sessao=None):
    if acesso:
        resposta.set_cookie(COOKIE_ACESSO, acesso, max_age=DURACAO_ACESSO, httponly=True, secure=True,
                            samesite="strict", path="/api")
    if sessao:
        resposta.set_cookie(COOKIE_SESSAO, sessao, max_age=DURACAO_MAX_DIAS * 86400, httponly=True, secure=True,
                            samesite="strict", path="/api/auth")


def apagar_cookies(resposta: Response):
    resposta.delete_cookie(COOKIE_ACESSO, path="/api", secure=True, httponly=True, samesite="strict")
    resposta.delete_cookie(COOKIE_SESSAO, path="/api/auth", secure=True, httponly=True, samesite="strict")
