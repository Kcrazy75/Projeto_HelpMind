"""Redis do Sinapse: tempo real, cache e métricas, sempre com plano B.

- Tempo real: quando uma transação que mexe em pedidos ou cria avisos é confirmada,
  publica-se um evento no canal CANAL. Cada processo do backend tem UMA ligação que
  ouve o canal e reparte os eventos pelos browsers ligados a esse processo.
- Cache: listas que quase não mudam (categorias, artigos, respostas-modelo). Uma escrita
  nessas tabelas apaga a cache logo a seguir ao commit (ver db.executar).
- Métricas: pedidos, erros e tempo de resposta por instância, minuto a minuto, durante 1 h.

Se o Redis estiver em baixo, nada disto impede o sistema de funcionar: o tempo real volta a
consultar a base de dados de 3 em 3 s, a cache é ignorada e as métricas deixam de ser
registadas. Depois de uma falha, o Redis só volta a ser tentado ao fim de PAUSA segundos,
para nenhum pedido ficar à espera de timeouts.
"""
import asyncio
import json
import os
import time
from datetime import date, datetime, timedelta
from decimal import Decimal

import redis
import redis.asyncio as aredis

URL = os.getenv("REDIS_URL", "")
CANAL = "sinapse:eventos"
PAUSA = 10
JANELA_MIN = 60                 # métricas: última hora, minuto a minuto

_cliente = None
_falhou_em = 0.0


def _json(valor):
    if isinstance(valor, (datetime, date)):
        return valor.isoformat()
    if isinstance(valor, timedelta):
        return valor.total_seconds()
    if isinstance(valor, Decimal):
        return float(valor)
    raise TypeError(type(valor).__name__)


def cliente():
    global _cliente
    if not URL or time.time() - _falhou_em < PAUSA:
        return None
    if _cliente is None:
        _cliente = redis.Redis.from_url(URL, socket_timeout=0.3, socket_connect_timeout=0.3,
                                        decode_responses=True)
    return _cliente


def _usar(funcao, omissao=None):
    global _falhou_em
    c = cliente()
    if c is None:
        return omissao
    try:
        return funcao(c)
    except (redis.RedisError, OSError):
        _falhou_em = time.time()
        return omissao


def estado():
    return "ok" if _usar(lambda c: c.ping(), False) is True else ("desligado" if not URL else "indisponivel")


# ---------------------------------------------------------------- cache
def em_cache(chave, ttl, calcular):
    guardado = _usar(lambda c: c.get("cache:" + chave))
    if guardado is not None:
        return json.loads(guardado)
    valor = json.loads(json.dumps(calcular(), default=_json))   # o mesmo formato com e sem cache
    _usar(lambda c: c.set("cache:" + chave, json.dumps(valor), ex=ttl))
    return valor


def invalidar(*prefixos):
    def apagar(c):
        for p in prefixos:
            chaves = list(c.scan_iter(match=f"cache:{p}*", count=200))
            if chaves:
                c.delete(*chaves)
    _usar(apagar)


def guardar(chave, valor, ttl):
    _usar(lambda c: c.set(chave, valor, ex=ttl))


def obter(chave):
    return _usar(lambda c: c.get(chave))


# ---------------------------------------------------------------- eventos (tempo real)
def publicar(evento):
    _usar(lambda c: c.publish(CANAL, json.dumps(evento)))


class Difusor:
    """Uma subscrição ao Redis por processo; cada browser ligado tem a sua fila."""

    def __init__(self):
        self.filas = set()
        self.ligado = False
        self._tarefa = None

    def entrar(self):
        fila = asyncio.Queue(maxsize=200)
        self.filas.add(fila)
        if URL and (self._tarefa is None or self._tarefa.done()):
            self._tarefa = asyncio.get_running_loop().create_task(self._ouvir())
        return fila

    def sair(self, fila):
        self.filas.discard(fila)

    async def _ouvir(self):
        while self.filas:
            ligacao = None
            try:
                ligacao = aredis.Redis.from_url(URL, decode_responses=True, socket_connect_timeout=1)
                pubsub = ligacao.pubsub()
                await pubsub.subscribe(CANAL)
                self.ligado = True
                async for msg in pubsub.listen():
                    if msg.get("type") != "message":
                        continue
                    try:
                        evento = json.loads(msg["data"])
                    except ValueError:
                        continue
                    for fila in list(self.filas):
                        try:
                            fila.put_nowait(evento)
                        except asyncio.QueueFull:
                            pass
                    if not self.filas:
                        break
            except Exception:
                pass
            finally:
                self.ligado = False
                if ligacao is not None:
                    try:
                        await ligacao.aclose()
                    except Exception:
                        pass
            if self.filas:
                await asyncio.sleep(5)          # Redis em baixo: os browsers usam o plano B


difusor = Difusor()


# ---------------------------------------------------------------- métricas
def _minuto(t=None):
    return int((t or time.time()) // 60)


def registar(tipo, instancia, ms, erro=False):
    chave = f"metr:{tipo}:{instancia}:{_minuto()}"

    def gravar(c):
        p = c.pipeline(transaction=False)
        p.hincrby(chave, "n", 1)
        p.hincrbyfloat(chave, "ms", round(ms, 2))
        if erro:
            p.hincrby(chave, "erros", 1)
        if ms >= 1000:
            p.hincrby(chave, "lentos", 1)
        p.expire(chave, (JANELA_MIN + 5) * 60)
        p.execute()
    _usar(gravar)


def metricas(tipo, instancias, minutos=JANELA_MIN):
    """{instância: [{minuto, n, erros, lentos, ms_medio}, …]} do mais antigo para o mais recente.
    None se o Redis estiver indisponível."""
    agora = _minuto()
    ordem = list(range(agora - minutos + 1, agora + 1))

    def ler(c):
        p = c.pipeline(transaction=False)
        for i in instancias:
            for m in ordem:
                p.hgetall(f"metr:{tipo}:{i}:{m}")
        return p.execute()
    brutos = _usar(ler)
    if brutos is None:
        return None
    resultado, k = {}, 0
    for i in instancias:
        serie = []
        for m in ordem:
            h = brutos[k]
            k += 1
            n = int(h.get("n", 0))
            serie.append({"minuto": m * 60, "n": n, "erros": int(h.get("erros", 0)),
                          "lentos": int(h.get("lentos", 0)),
                          "ms_medio": round(float(h.get("ms", 0)) / n, 1) if n else None})
        resultado[i] = serie
    return resultado
