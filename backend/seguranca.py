"""Passwords (scrypt com salt) e autenticação com JWT."""
import hashlib
import hmac
import os
import secrets
import time

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

JWT_SECRET = os.environ["JWT_SECRET"]
if len(JWT_SECRET) < 32:
    raise RuntimeError("JWT_SECRET tem de ter pelo menos 32 caracteres")

JWT_ALG = "HS256"
DURACAO_TOKEN = 8 * 3600  # 8 horas

_N, _R, _P = 2**14, 8, 1


def hash_password(password):
    salt = secrets.token_bytes(16)
    dk = hashlib.scrypt(password.encode(), salt=salt, n=_N, r=_R, p=_P, dklen=32)
    return f"scrypt${_N}${_R}${_P}${salt.hex()}${dk.hex()}"


def verificar_password(password, guardado):
    try:
        _, n, r, p, salt, esperado = guardado.split("$")
        dk = hashlib.scrypt(
            password.encode(), salt=bytes.fromhex(salt),
            n=int(n), r=int(r), p=int(p), dklen=32,
        )
        return hmac.compare_digest(dk.hex(), esperado)
    except (ValueError, TypeError):
        return False


# Usado quando o email não existe, para o tempo de resposta ser igual
# e não se conseguir descobrir que emails estão registados.
HASH_FICTICIO = hash_password(secrets.token_hex(8))


def criar_token(utilizador):
    agora = int(time.time())
    payload = {
        "sub": str(utilizador["id"]),
        "nome": utilizador["nome"],
        "papel": utilizador["papel"],
        "iat": agora,
        "exp": agora + DURACAO_TOKEN,
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALG)


_bearer = HTTPBearer(auto_error=False)


def utilizador_atual(cred: HTTPAuthorizationCredentials = Depends(_bearer)):
    if cred is None:
        raise HTTPException(401, "Sessão em falta. Faça login.")
    try:
        p = jwt.decode(cred.credentials, JWT_SECRET, algorithms=[JWT_ALG])
    except jwt.ExpiredSignatureError:
        raise HTTPException(401, "Sessão expirada. Faça login de novo.")
    except jwt.InvalidTokenError:
        raise HTTPException(401, "Sessão inválida. Faça login de novo.")
    return {"id": int(p["sub"]), "nome": p["nome"], "papel": p["papel"]}


def exigir_papel(*papeis):
    def verificar(u=Depends(utilizador_atual)):
        if u["papel"] not in papeis:
            raise HTTPException(403, "Não tem permissão para esta operação.")
        return u
    return verificar
