"""Cliente do serviço de IA (instâncias ai1 e ai2), com failover e circuit breaker.

- Tenta as instâncias por ordem, começando por uma diferente em cada pedido
  (reparte a carga). Se uma falhar ou demorar mais do que AI_TIMEOUT segundos,
  passa à seguinte.
- Cada instância tem o seu circuit breaker: depois de uma falha fica "em pausa"
  durante PAUSA segundos e não é chamada, para não se esperar pelo timeout.
- Se nenhuma responder, devolve None e o backend coloca o ticket na fila de
  atendimento humano (o pedido do utilizador nunca se perde).
"""
import itertools
import json
import os
import threading
import time
import urllib.error
import urllib.request

import sinais

INSTANCIAS = [u.strip().rstrip("/") for u in os.getenv("AI_URLS", "").split(",") if u.strip()]
AI_TIMEOUT = float(os.getenv("AI_TIMEOUT", "3"))
PAUSA = 30

_falhou_em = {url: 0.0 for url in INSTANCIAS}
_rotacao = itertools.count()
_lock = threading.Lock()


def _em_pausa(url):
    return time.time() - _falhou_em[url] < PAUSA


def _pedido(url, caminho, dados=None, timeout=AI_TIMEOUT):
    corpo = json.dumps(dados).encode() if dados is not None else None
    req = urllib.request.Request(url + caminho, data=corpo, method="POST" if corpo else "GET",
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as resposta:
        return json.loads(resposta.read())


def _chamar(caminho, dados):
    if not INSTANCIAS:
        return None
    with _lock:
        inicio = next(_rotacao) % len(INSTANCIAS)
    ordem = INSTANCIAS[inicio:] + INSTANCIAS[:inicio]
    for url in [u for u in ordem if not _em_pausa(u)]:
        numero = str(INSTANCIAS.index(url) + 1)
        t0 = time.perf_counter()
        try:
            resposta = _pedido(url, caminho, dados)
            sinais.registar("ia", numero, (time.perf_counter() - t0) * 1000)
            return resposta
        except (urllib.error.URLError, OSError, TimeoutError, ValueError):
            sinais.registar("ia", numero, (time.perf_counter() - t0) * 1000, erro=True)
            _falhou_em[url] = time.time()
    return None


def triar(assunto, descricao):
    return _chamar("/triar", {"assunto": assunto, "descricao": descricao})


def atribuir(tickets, agentes):
    return _chamar("/atribuir", {"tickets": tickets, "agentes": agentes})


def sugerir(texto, n=3):
    return _chamar("/sugerir", {"texto": texto, "n": n})


def metricas():
    return _chamar("/modelo", None)


def estado():
    """Estado de cada instância, para o /health e o rodapé da interface."""
    resultado = {}
    for i, url in enumerate(INSTANCIAS, 1):
        try:
            _pedido(url, "/health", timeout=1)
            _falhou_em[url] = 0.0
            resultado[f"ai{i}"] = "ok"
        except (urllib.error.URLError, OSError, TimeoutError, ValueError):
            _falhou_em[url] = time.time()
            resultado[f"ai{i}"] = "down"
    return resultado
