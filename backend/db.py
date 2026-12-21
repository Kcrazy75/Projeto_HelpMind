"""Acesso à base de dados: escritas na primária (db1), leituras na réplica (db2).

Tolerância a faltas:
- Se a réplica falhar, as leituras passam para a primária.
- Se a primária falhar, as leituras continuam na réplica e as escritas
  devolvem 503 (o sistema fica em modo só de leitura).

Só as falhas de LIGAÇÃO contam como "base de dados em baixo". Um erro no SQL
(ex.: coluna inexistente) é um erro do programa: devolve 500 e fica no log, em vez
de um 503 que levaria o nginx a tirar os backends de serviço (e o site a dar 502).
"""
import os
import re
import time
from contextlib import contextmanager

from fastapi import HTTPException
from sqlalchemy import create_engine, text
from sqlalchemy.exc import OperationalError

import sinais


def _criar_engine(url):
    return create_engine(
        url,
        pool_pre_ping=True,      # testa a ligação antes de a usar
        pool_recycle=280,
        connect_args={"connect_timeout": 2, "read_timeout": 5, "write_timeout": 5},
    )


# Códigos do MySQL que indicam servidor inacessível, e não um erro no SQL
_ERROS_LIGACAO = {1040, 1053, 2002, 2003, 2005, 2006, 2013, 2055}


def falha_de_ligacao(erro):
    if getattr(erro, "connection_invalidated", False):
        return True
    origem = getattr(erro, "orig", None)
    codigo = origem.args[0] if origem is not None and getattr(origem, "args", None) else None
    return not isinstance(codigo, int) or codigo in _ERROS_LIGACAO


primaria = _criar_engine(os.environ["DB_PRIMARY_URL"])
replica = _criar_engine(os.environ["DB_REPLICA_URL"])

# Mini "circuit breaker": depois de a réplica falhar, durante 10 s
# as leituras vão primeiro à primária, para não esperar pelo timeout.
_PAUSA_REPLICA = 10
_replica_falhou_em = 0.0


def _ordem_leitura():
    if time.time() - _replica_falhou_em < _PAUSA_REPLICA:
        return [primaria, replica]
    return [replica, primaria]


def ler(sql, **params):
    """Devolve uma lista de dicionários. Tenta a réplica e depois a primária."""
    global _replica_falhou_em
    for engine in _ordem_leitura():
        try:
            with engine.connect() as conn:
                return [dict(r._mapping) for r in conn.execute(text(sql), params)]
        except OperationalError as erro:
            if not falha_de_ligacao(erro):
                raise
            if engine is replica:
                _replica_falhou_em = time.time()
    raise HTTPException(503, "Base de dados indisponível. Tente novamente dentro de momentos.")


def ler_um(sql, **params):
    """Devolve uma linha (ou None). Se a réplica ainda não tiver a linha
    (atraso de replicação), confirma na primária."""
    linhas = ler(sql, **params)
    if linhas:
        return linhas[0]
    try:
        with primaria.connect() as conn:
            r = conn.execute(text(sql), params).first()
            return dict(r._mapping) if r else None
    except OperationalError as erro:
        if not falha_de_ligacao(erro):
            raise
        return None


def ler_primaria(sql, **params):
    """Lê na primária (para dados acabados de gravar, que a réplica pode ainda não ter)."""
    try:
        with primaria.connect() as conn:
            return [dict(r._mapping) for r in conn.execute(text(sql), params)]
    except OperationalError as erro:
        if not falha_de_ligacao(erro):
            raise
        return ler(sql, **params)


@contextmanager
def transacao():
    """Abre uma transação na primária. Tudo é gravado ou nada é gravado.
    Depois do commit avisa o tempo real e limpa a cache do que mudou (ver executar)."""
    marcas = {"tabelas": set(), "avisar": set()}
    try:
        with primaria.begin() as conn:
            conn.info["marcas"] = marcas
            try:
                yield conn
            finally:
                conn.info.pop("marcas", None)
    except OperationalError as erro:
        if not falha_de_ligacao(erro):
            raise
        raise HTTPException(
            503,
            "A base de dados principal está indisponível. "
            "Pode consultar dados, mas não gravar. Tente mais tarde.",
        )
    _depois_do_commit(marcas)


# Tabelas cujas escritas interessam ao tempo real ou à cache
_ESCRITA = re.compile(r"^\s*(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+(\w+)", re.IGNORECASE)
_CACHE_POR_TABELA = {"departamentos": ("departamentos", "artigos"), "artigos": ("artigos",),
                     "respostas_modelo": ("respostas",)}


def avisar(conn, utilizador_id):
    """Pede que, depois do commit, o browser deste utilizador seja avisado de um aviso novo."""
    marcas = conn.info.get("marcas")
    if marcas is not None and utilizador_id:
        marcas["avisar"].add(int(utilizador_id))


def _depois_do_commit(marcas):
    tabelas = marcas["tabelas"]
    prefixos = {p for t in tabelas for p in _CACHE_POR_TABELA.get(t, ())}
    if prefixos:
        sinais.invalidar(*prefixos)
    if tabelas & {"tickets", "mensagens"}:
        sinais.publicar({"tipo": "tickets"})
    if marcas["avisar"]:
        sinais.publicar({"tipo": "notificacao", "utilizadores": sorted(marcas["avisar"])})


def executar(conn, sql, **params):
    marcas = conn.info.get("marcas") if hasattr(conn, "info") else None
    if marcas is not None:
        m = _ESCRITA.match(sql)
        if m:
            marcas["tabelas"].add(m.group(1).lower())
    return conn.execute(text(sql), params)


def estado(engine):
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return "ok"
    except Exception:
        return "down"
