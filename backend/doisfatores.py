"""Verificação em dois passos (TOTP, RFC 6238): códigos de 6 algarismos que mudam a cada 30 s,
gerados por uma app como o Microsoft Authenticator ou o Google Authenticator.

O segredo de cada utilizador é guardado cifrado na base de dados (Fernet, com uma chave
derivada do JWT_SECRET), por isso uma cópia da base de dados sozinha não permite gerar códigos.
Cada código só pode ser usado uma vez (guarda-se o último passo aceite).
"""
import base64
import hashlib
import hmac
import io
import secrets
import struct
import time
from urllib.parse import quote

import segno
from cryptography.fernet import Fernet, InvalidToken

from seguranca import JWT_SECRET

PERIODO = 30
EMISSOR = "Sinapse"
_fernet = Fernet(base64.urlsafe_b64encode(hashlib.sha256((JWT_SECRET + ":2fa").encode()).digest()))


def novo_segredo():
    return base64.b32encode(secrets.token_bytes(20)).decode().rstrip("=")


def cifrar(segredo):
    return _fernet.encrypt(segredo.encode()).decode()


def decifrar(guardado):
    try:
        return _fernet.decrypt(guardado.encode()).decode()
    except (InvalidToken, AttributeError, ValueError):
        return None


def codigo(segredo, passo):
    chave = base64.b32decode(segredo + "=" * (-len(segredo) % 8))
    h = hmac.new(chave, struct.pack(">Q", passo), hashlib.sha1).digest()
    o = h[-1] & 0x0F
    return f"{(struct.unpack('>I', h[o:o + 4])[0] & 0x7FFFFFFF) % 1_000_000:06d}"


def verificar(segredo, codigo_dado, ultimo_passo=None, agora=None):
    """Devolve o passo aceite (para não aceitar o mesmo código duas vezes) ou None.
    Aceita o código atual e o anterior/seguinte, para relógios ligeiramente desacertados."""
    codigo_dado = "".join(c for c in str(codigo_dado or "") if c.isdigit())
    if len(codigo_dado) != 6 or not segredo:
        return None
    passo = int((agora or time.time()) // PERIODO)
    for p in (passo - 1, passo, passo + 1):
        if ultimo_passo is not None and p <= ultimo_passo:
            continue
        if hmac.compare_digest(codigo(segredo, p), codigo_dado):
            return p
    return None


def uri(segredo, email):
    return (f"otpauth://totp/{quote(EMISSOR)}:{quote(email)}?secret={segredo}"
            f"&issuer={quote(EMISSOR)}&algorithm=SHA1&digits=6&period={PERIODO}")


def qr_svg(texto):
    saida = io.BytesIO()
    segno.make(texto, error="m").save(saida, kind="svg", scale=5, border=2, dark="#1e1b4b", xmldecl=False)
    return saida.getvalue().decode()
