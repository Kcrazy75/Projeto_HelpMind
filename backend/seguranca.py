"""Passwords (scrypt com salt) e autenticação com JWT."""
import hashlib
import hmac
import os
import secrets
import time

import jwt
from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

JWT_SECRET = os.environ["JWT_SECRET"]
if len(JWT_SECRET) < 32:
    raise RuntimeError("JWT_SECRET tem de ter pelo menos 32 caracteres")

JWT_ALG = "HS256"
DURACAO_TOKEN = 15 * 60   # token de acesso: 15 minutos (renova-se com o cookie de sessão)
COOKIE_ACESSO = "sn_acesso"
# Enquanto um agente ou administrador não ativar a verificação em dois passos, só pode usar estes caminhos
SEM_2FA_PERMITIDO = ("/auth/", "/conta", "/vivo", "/health")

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


def criar_token(utilizador, sid=None, falta_2fa=False, duracao=DURACAO_TOKEN, tipo="acesso"):
    agora = int(time.time())
    payload = {
        "sub": str(utilizador["id"]),
        "nome": utilizador["nome"],
        "papel": utilizador["papel"],
        "tipo": tipo,
        "iat": agora,
        "exp": agora + duracao,
    }
    if sid:
        payload["sid"] = sid
    if falta_2fa:
        payload["f2fa"] = True
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALG)


def ler_token(token, tipo="acesso"):
    try:
        p = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALG])
    except jwt.ExpiredSignatureError:
        raise HTTPException(401, "Sessão expirada. Faça login de novo.")
    except jwt.InvalidTokenError:
        raise HTTPException(401, "Sessão inválida. Faça login de novo.")
    if p.get("tipo", "acesso") != tipo:
        raise HTTPException(401, "Sessão inválida. Faça login de novo.")
    return p


_bearer = HTTPBearer(auto_error=False)


def utilizador_atual(request: Request, cred: HTTPAuthorizationCredentials = Depends(_bearer)):
    """O utilizador do pedido: pelo cookie de acesso (o browser) ou pelo cabeçalho Authorization."""
    token = request.cookies.get(COOKIE_ACESSO) or (cred.credentials if cred else None)
    if not token:
        raise HTTPException(401, "Sessão em falta. Faça login.")
    p = ler_token(token)
    sid = p.get("sid")
    if sid:
        import sessoes     # aqui para evitar uma importação circular
        if not sessoes.ativa(sid):
            raise HTTPException(401, "A sessão foi terminada. Faça login de novo.")
    if p.get("f2fa") and not request.url.path.startswith(SEM_2FA_PERMITIDO):
        raise HTTPException(403, "Ative a verificação em dois passos para continuar.")
    return {"id": int(p["sub"]), "nome": p["nome"], "papel": p["papel"], "sid": sid, "falta_2fa": bool(p.get("f2fa"))}


def exigir_papel(*papeis):
    def verificar(u=Depends(utilizador_atual)):
        if u["papel"] not in papeis:
            raise HTTPException(403, "Não tem permissão para esta operação.")
        return u
    return verificar
