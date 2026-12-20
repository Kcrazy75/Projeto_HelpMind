"""HelpMind - controlador dos containers (ligar, desligar, pausar e retomar).

É o único serviço com acesso ao Docker (socket /var/run/docker.sock). Por isso:
- não publica nenhuma porta: só é alcançável dentro da rede do Docker Compose;
- só aceita pedidos com o cabeçalho X-Controlador-Token, derivado do JWT_SECRET
  (o mesmo .env que os backends usam), ou seja, só os backends o podem chamar;
- só mexe nos containers deste projeto e só nos serviços da lista SERVICOS;
- nunca se desliga a si próprio.
Os backends só lhe fazem pedidos em nome de administradores e registam tudo na auditoria.
"""
import hashlib
import hmac
import os
import socket
import threading
import time
from typing import Literal

import docker
from fastapi import Depends, FastAPI, Header, HTTPException

SERVICOS = ["nginx1", "nginx2", "frontend1", "frontend2", "backend1", "backend2", "ai1", "ai2", "db1", "db2"]
ACOES = {"ligar": "start", "desligar": "stop", "pausar": "pause", "retomar": "unpause"}
ATRASO = float(os.getenv("ATRASO_ACAO", "0.5"))   # dá tempo ao backend para responder antes da ação


def token_esperado(segredo):
    return hmac.new(segredo.encode(), b"helpmind-controlador", hashlib.sha256).hexdigest()


TOKEN = token_esperado(os.environ["JWT_SECRET"])
app = FastAPI(title="HelpMind - controlador")
_cliente = None


def cliente():
    global _cliente
    if _cliente is None:
        _cliente = docker.from_env()
    return _cliente


def autorizar(x_controlador_token: str = Header(default="")):
    if not hmac.compare_digest(x_controlador_token, TOKEN):
        raise HTTPException(403, "Pedido não autorizado.")


def projeto():
    """Nome do projeto Docker Compose, lido das etiquetas do próprio container."""
    try:
        eu = cliente().containers.get(socket.gethostname())
        return eu.labels.get("com.docker.compose.project")
    except Exception:
        return os.getenv("COMPOSE_PROJECT_NAME")


def containers():
    filtros = {"label": [f"com.docker.compose.project={projeto()}"]} if projeto() else {}
    resultado = {}
    for c in cliente().containers.list(all=True, filters=filtros):
        servico = c.labels.get("com.docker.compose.service")
        if servico in SERVICOS:
            resultado[servico] = c
    return resultado


def descrever(servico, c):
    estado = c.attrs.get("State", {})
    return {
        "servico": servico,
        "nome": c.name,
        "estado": estado.get("Status", c.status),          # running, paused, exited, restarting...
        "saude": (estado.get("Health") or {}).get("Status"),  # healthy, unhealthy, starting ou None
        "desde": estado.get("StartedAt"),
    }


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/containers", dependencies=[Depends(autorizar)])
def listar():
    try:
        atuais = containers()
    except docker.errors.DockerException as erro:
        raise HTTPException(503, f"Sem acesso ao Docker: {erro}")
    return [descrever(s, atuais[s]) if s in atuais else {"servico": s, "estado": "inexistente"} for s in SERVICOS]


@app.post("/containers/{servico}/{acao}", dependencies=[Depends(autorizar)])
def agir(servico: str, acao: Literal["ligar", "desligar", "pausar", "retomar"]):
    if servico not in SERVICOS:
        raise HTTPException(404, "Serviço desconhecido.")
    c = containers().get(servico)
    if c is None:
        raise HTTPException(404, "Container não encontrado.")

    def executar():
        time.sleep(ATRASO)
        getattr(c, ACOES[acao])()

    # Em segundo plano: se o backend que fez o pedido for o próprio alvo, já respondeu.
    threading.Thread(target=executar, daemon=True).start()
    return {"ok": True, "servico": servico, "acao": acao}
