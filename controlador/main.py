"""Sinapse - controlador dos containers (ligar, desligar, pausar e retomar).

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
from contextlib import asynccontextmanager

SERVICOS = ["nginx1", "nginx2", "frontend1", "frontend2", "backend1", "backend2", "ai1", "ai2", "redis", "db1", "db2"]
ACOES = {"ligar": "start", "desligar": "stop", "pausar": "pause", "retomar": "unpause", "reiniciar": "restart"}
ATRASO = float(os.getenv("ATRASO_ACAO", "0.5"))   # dá tempo ao backend para responder antes da ação
# Autocura: um container ligado mas «unhealthy» (a verificação de saúde falhou 3 vezes seguidas)
# é reiniciado. Os que foram desligados ou pausados à mão nunca são mexidos.
AUTOCURA = os.getenv("AUTOCURA", "1") == "1"
AUTOCURA_INTERVALO = float(os.getenv("AUTOCURA_INTERVALO", "15"))
AUTOCURA_ESPERA = 120          # segundos sem voltar a reiniciar o mesmo serviço


def token_esperado(segredo):
    return hmac.new(segredo.encode(), b"sinapse-controlador", hashlib.sha256).hexdigest()


TOKEN = token_esperado(os.environ["JWT_SECRET"])
_reiniciado_em = {}


def a_curar(estados, agora, reiniciado_em, espera=AUTOCURA_ESPERA):
    """Serviços a reiniciar: ligados, «unhealthy» e não reiniciados há pouco tempo."""
    return [s for s, (estado, saude) in estados.items()
            if estado == "running" and saude == "unhealthy" and agora - reiniciado_em.get(s, 0) > espera]


def _ciclo_autocura():
    while True:
        time.sleep(AUTOCURA_INTERVALO)
        try:
            atuais = containers()
            estados = {}
            for s, c in atuais.items():
                c.reload()
                st = c.attrs.get("State", {})
                estados[s] = (st.get("Status"), (st.get("Health") or {}).get("Status"))
            agora = time.time()
            for s in a_curar(estados, agora, _reiniciado_em):
                print(f"autocura: {s} não responde à verificação de saúde; a reiniciar", flush=True)
                _reiniciado_em[s] = agora
                atuais[s].restart(timeout=10)
        except Exception as erro:          # sem Docker não há nada a curar; tenta no ciclo seguinte
            print(f"autocura: {erro}", flush=True)


@asynccontextmanager
async def _vida(app):
    if AUTOCURA:
        threading.Thread(target=_ciclo_autocura, daemon=True).start()
    yield


app = FastAPI(title="Sinapse - controlador", lifespan=_vida)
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
def agir(servico: str, acao: Literal["ligar", "desligar", "pausar", "retomar", "reiniciar"]):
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
