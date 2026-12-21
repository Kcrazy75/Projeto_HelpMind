"""Sinapse - API (FastAPI).

Corre em 2 instâncias (backend1 e backend2) atrás do nginx.
Não guarda estado em memória sobre sessões (JWT), por isso qualquer
instância pode responder a qualquer pedido.

Papéis:
  estudante, docente        submetem pedidos e só veem os seus
  agente                    equipa de apoio: vê os pedidos da sua categoria e os por triar
  admin                     vê tudo e gere utilizadores, agentes e categorias
"""

import asyncio
import base64
import csv
import hashlib
import hmac
import io
import json
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, time as Hora, timedelta
from typing import List, Literal, Optional

from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.exc import IntegrityError
from starlette.concurrency import run_in_threadpool

import db
import doisfatores
import ia
import sessoes
import sinais
from db import executar
from seguranca import (HASH_FICTICIO, JWT_SECRET, criar_token, exigir_papel, hash_password, ler_token,
                       utilizador_atual, verificar_password)

NODE_ID = os.getenv("NODE_ID", "?")
LIMIAR_CONFIANCA = float(os.getenv("LIMIAR_CONFIANCA", "0.5"))
LIMIAR_REVISAO = float(os.getenv("LIMIAR_REVISAO", "0.6"))     # abaixo disto a equipa revê a triagem
CONTROLADOR_URL = os.getenv("CONTROLADOR_URL", "").rstrip("/")

NOME_ESTADO = {
    "aberto": "Novo",
    "atribuido": "Em análise",
    "a_aguardar": "A aguardar resposta",
    "resolvido_ia": "Respondido pela IA",
    "resolvido": "Resolvido",
    "fechado": "Fechado",
}
NOME_PRIORIDADE = {"baixa": "baixa", "media": "média", "alta": "alta"}
REQUERENTES = ("estudante", "docente")
EQUIPA = ("agente", "admin")
PAPEIS = ("estudante", "docente", "agente", "admin")

app = FastAPI(title="Sinapse API")


_SEM_METRICAS = {"/eventos", "/vivo"}
AMBIENTE = os.getenv("AMBIENTE", "desenvolvimento")
PRODUCAO = AMBIENTE == "producao"
# Verificação em dois passos obrigatória para agentes e administradores (versão final: DOIS_PASSOS_OBRIGATORIO=sim).
# Enquanto estiver desligada, a interface só a sugere à equipa.
DOIS_PASSOS_OBRIGATORIO = os.getenv("DOIS_PASSOS_OBRIGATORIO", "nao").strip().lower() in ("sim", "1", "true")
_ESCRITAS = {"POST", "PUT", "PATCH", "DELETE"}
POR_PAGINA = 25


def _pagina(linhas, limite):
    """Lê-se sempre limite + 1 linhas: a sobra só serve para saber se há mais."""
    return {"itens": linhas[:limite], "tem_mais": len(linhas) > limite}


def _texto_booleano(termo):
    """Termo de pesquisa para o índice de texto do MySQL (MATCH … AGAINST … IN BOOLEAN MODE):
    cada palavra com 3 ou mais letras tem de aparecer, e conta também como início de palavra
    («mood» encontra «Moodle»). Devolve None se não houver palavras que o índice possa usar."""
    palavras = [p for p in re.findall(r"\w+", termo.lower()) if len(p) >= 3][:8]
    return " ".join(f"+{p}*" for p in palavras) or None


@app.middleware("http")
async def identificar_no(request: Request, call_next):
    """Cada resposta diz que instância a produziu, e entra nas métricas dessa instância
    (pedidos, erros e tempo de resposta por minuto; ver sinais.py)."""
    inicio = time.perf_counter()
    # Proteção contra pedidos forjados por outros sites (CSRF): além dos cookies SameSite=Strict,
    # um pedido de escrita vindo de um browser tem de ter origem neste mesmo site.
    origem = request.headers.get("origin")
    if request.method in _ESCRITAS and origem:
        anfitriao = (request.headers.get("x-forwarded-host") or request.headers.get("host") or "").split(":")[0]
        if urllib.parse.urlsplit(origem).hostname != anfitriao:
            return Response('{"detail": "Pedido recusado: origem desconhecida."}', status_code=403,
                            media_type="application/json")
    try:
        resposta = await call_next(request)
    except Exception:
        sinais.registar("api", NODE_ID, (time.perf_counter() - inicio) * 1000, erro=True)
        raise
    if request.url.path not in _SEM_METRICAS:
        sinais.registar("api", NODE_ID, (time.perf_counter() - inicio) * 1000, erro=resposta.status_code >= 500)
    resposta.headers["X-Backend-Node"] = NODE_ID
    if PRODUCAO:      # só no servidor real: em localhost afetaria todos os projetos locais
        resposta.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return resposta


# ================================================================ modelos
Prioridade = Literal["baixa", "media", "alta"]
EstadoEquipa = Literal["aberto", "atribuido", "a_aguardar", "resolvido", "fechado"]
HHMM = Field(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")


class Registo(BaseModel):
    nome: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=5, max_length=190)
    password: str = Field(min_length=8, max_length=128)


class Login(BaseModel):
    email: str = Field(max_length=190)
    password: str = Field(max_length=128)


class Login2FA(BaseModel):
    desafio: str = Field(max_length=2000)
    codigo: str = Field(max_length=10)


class Codigo2FA(BaseModel):
    codigo: str = Field(max_length=10)


class ConfirmarAcao(BaseModel):
    """Confirmação de uma ação sensível: o código da app, ou a password para quem não tem 2FA ativa."""
    codigo: Optional[str] = Field(default=None, max_length=10)
    password: Optional[str] = Field(default=None, max_length=128)


class Desativar2FA(BaseModel):
    password: str = Field(max_length=128)
    codigo: str = Field(max_length=10)


class NovoTicket(BaseModel):
    assunto: str = Field(min_length=3, max_length=200)
    descricao: str = Field(min_length=5, max_length=5000)
    departamento_id: Optional[int] = None      # categoria; vazio = a IA sugere
    urgencia: Optional[Prioridade] = None      # prioridade; vazio = a IA sugere


class NovaMensagem(BaseModel):
    conteudo: str = Field(min_length=1, max_length=5000)
    interna: bool = False                      # nota interna, só para a equipa


class Acao(BaseModel):
    acao: Literal["escalar", "assumir", "fechar", "reabrir"]


class AlteraTicket(BaseModel):
    """Só os campos enviados são alterados. agente_id: null retira o agente."""
    estado: Optional[EstadoEquipa] = None
    departamento_id: Optional[int] = None
    urgencia: Optional[Prioridade] = None
    agente_id: Optional[int] = None


class NovoArtigo(BaseModel):
    departamento_id: int
    titulo: str = Field(min_length=3, max_length=200)
    conteudo: str = Field(min_length=10, max_length=10000)
    palavras_chave: str = Field(default="", max_length=255)


class DadosAgente(BaseModel):
    departamento_id: Optional[int] = None
    max_tickets_ativos: Optional[int] = Field(default=None, ge=1, le=50)
    hora_inicio: Optional[str] = HHMM
    hora_fim: Optional[str] = HHMM
    disponivel: Optional[bool] = None


class NovoUtilizador(DadosAgente):
    nome: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=5, max_length=190)
    password: str = Field(min_length=8, max_length=128)
    papel: Literal["estudante", "docente", "agente", "admin"]


class AlteraUtilizador(DadosAgente):
    nome: Optional[str] = Field(default=None, min_length=2, max_length=120)
    papel: Optional[Literal["estudante", "docente", "agente", "admin"]] = None
    ativo: Optional[bool] = None
    nova_password: Optional[str] = Field(default=None, min_length=8, max_length=128)


class AlteraArtigo(BaseModel):
    departamento_id: Optional[int] = None
    titulo: Optional[str] = Field(default=None, min_length=3, max_length=200)
    conteudo: Optional[str] = Field(default=None, min_length=10, max_length=10000)
    palavras_chave: Optional[str] = Field(default=None, max_length=255)


class Feedback(BaseModel):
    resolveu: bool


TipoAviso = Literal["resposta", "estado", "atribuido"]


class AlteraConta(BaseModel):
    """Só os campos enviados são alterados. O email não se altera aqui (é a identidade de login)."""
    nome: Optional[str] = Field(default=None, min_length=2, max_length=120)
    telefone: Optional[str] = Field(default=None, max_length=30)
    morada: Optional[str] = Field(default=None, max_length=255)
    avisos_desligados: Optional[List[TipoAviso]] = None


class MudaPassword(BaseModel):
    atual: str = Field(max_length=128)
    nova: str = Field(min_length=8, max_length=128)


class NovaFoto(BaseModel):
    imagem: str = Field(max_length=1_500_000)      # data URL (base64) já reduzida no browser


class Revisao(BaseModel):
    decisao: Literal["confirmado", "corrigido"]
    departamento_id: Optional[int] = None
    urgencia: Optional[Prioridade] = None


class RespostaModelo(BaseModel):
    titulo: str = Field(min_length=3, max_length=120)
    conteudo: str = Field(min_length=5, max_length=5000)
    departamento_id: Optional[int] = None


class MarcarLidas(BaseModel):
    ids: Optional[List[int]] = Field(default=None, max_length=200)   # vazio = todas


class NovaCategoria(BaseModel):
    codigo: str = Field(pattern=r"^[A-Za-z0-9]{2,10}$")
    nome: str = Field(min_length=2, max_length=100)
    descricao: str = Field(default="", max_length=255)


class AlteraCategoria(BaseModel):
    nome: Optional[str] = Field(default=None, min_length=2, max_length=100)
    descricao: Optional[str] = Field(default=None, max_length=255)
    ativo: Optional[bool] = None


# ================================================================ consultas comuns
SQL_TICKET = """
SELECT t.id, t.assunto, t.descricao, t.estado, t.urgencia, t.origem_triagem,
       t.confianca_ia, t.feedback_ia, t.criado_em, t.atualizado_em, t.fechado_em,
       t.utilizador_id, u.nome AS autor_nome, u.papel AS autor_papel,
       t.departamento_id, d.nome AS departamento_nome,
       t.agente_id, ag.nome AS agente_nome
FROM tickets t
JOIN utilizadores u ON u.id = t.utilizador_id
LEFT JOIN departamentos d ON d.id = t.departamento_id
LEFT JOIN utilizadores ag ON ag.id = t.agente_id
"""

SQL_MENSAGENS = """
SELECT m.id, m.tipo, m.conteudo, m.criado_em, m.autor_id, u.nome AS autor_nome
FROM mensagens m
LEFT JOIN utilizadores u ON u.id = m.autor_id
WHERE m.ticket_id = :id {filtro}
ORDER BY m.criado_em, m.id
"""

SQL_AGENTES = """
SELECT u.id, u.nome, u.email, a.departamento_id, d.nome AS departamento_nome,
       a.max_tickets_ativos, a.hora_inicio, a.hora_fim, a.disponivel,
       (SELECT COUNT(*) FROM tickets t
         WHERE t.agente_id = u.id AND t.estado IN ('atribuido', 'a_aguardar')) AS tickets_ativos
FROM agentes a
JOIN utilizadores u ON u.id = a.utilizador_id
JOIN departamentos d ON d.id = a.departamento_id
WHERE u.ativo = TRUE AND u.papel = 'agente'
"""


def e_equipa(u):
    return u["papel"] in EQUIPA


def _linhas(conn, sql, **p):
    """Lê com a ligação da transação (primária) ou, sem ela, pela réplica."""
    if conn is None:
        return db.ler(sql, **p)
    return [dict(r._mapping) for r in executar(conn, sql, **p)]


def _detalhe(tid, conn=None, notas=False):
    sql = SQL_TICKET + " WHERE t.id = :id"
    t = (_linhas(conn, sql, id=tid) or [None])[0] if conn else db.ler_um(sql, id=tid)
    if t is None:
        return None
    filtro = "" if notas else "AND m.tipo <> 'nota'"     # notas internas nunca saem para o requerente
    t["mensagens"] = _linhas(conn, SQL_MENSAGENS.format(filtro=filtro), id=tid)
    return t


def _ip(request):
    return request.headers.get("x-real-ip") or (request.client.host if request.client else None)


def auditar(request, utilizador_id, acao, detalhe="", conn=None):
    """Regista no log de auditoria. Sem transação, é 'best effort':
    se a primária estiver em baixo, a operação (ex.: login) não falha por isso."""
    sql = ("INSERT INTO auditoria (utilizador_id, acao, detalhe, ip, no_backend) "
           "VALUES (:u, :a, :d, :ip, :no)")
    p = dict(u=utilizador_id, a=acao, d=(detalhe or "")[:255], ip=_ip(request), no=NODE_ID)
    if conn is not None:
        executar(conn, sql, **p)
        return
    try:
        with db.primaria.begin() as c:
            executar(c, sql, **p)
    except Exception:
        pass


def _dep_agente(uid):
    a = db.ler_um("SELECT departamento_id FROM agentes WHERE utilizador_id = :u", u=uid)
    return a["departamento_id"] if a else None


def _pode_ver(u, t):
    if u["papel"] == "admin" or t["utilizador_id"] == u["id"]:
        return True
    if u["papel"] == "agente":
        return (t["agente_id"] == u["id"] or t["departamento_id"] is None
                or t["departamento_id"] == _dep_agente(u["id"]))
    return False


def _bloquear_ticket(conn, tid, u):
    """Lê o ticket na primária com SELECT ... FOR UPDATE: dois pedidos ao mesmo
    ticket (ex.: dois agentes a assumi-lo) são processados um de cada vez."""
    r = executar(conn, "SELECT * FROM tickets WHERE id = :id FOR UPDATE", id=tid).first()
    if r is None or not _pode_ver(u, dict(r._mapping)):
        raise HTTPException(404, "Pedido não encontrado.")
    return dict(r._mapping)


def _msg(conn, tid, tipo, conteudo, autor_id=None):
    executar(conn, "INSERT INTO mensagens (ticket_id, autor_id, tipo, conteudo) "
                   "VALUES (:t, :a, :tipo, :c)", t=tid, a=autor_id, tipo=tipo, c=conteudo)
    executar(conn, "UPDATE tickets SET atualizado_em = NOW() WHERE id = :t", t=tid)


def _notificar(conn, utilizador_id, tid, tipo, texto):
    """Aviso para o sino e para o tempo real (GET /eventos)."""
    if utilizador_id:
        # Não cria o aviso se o utilizador o desligou na página da conta.
        r = executar(conn, "INSERT INTO notificacoes (utilizador_id, ticket_id, tipo, texto) "
                           "SELECT :u, :t, :tipo, :x FROM utilizadores "
                           "WHERE id = :u AND FIND_IN_SET(:tipo, avisos_desligados) = 0",
                     u=utilizador_id, t=tid, tipo=tipo, x=texto[:255])
        if r.rowcount:
            db.avisar(conn, utilizador_id)         # tempo real: avisa o browser depois do commit


def _nome(conn, sql, id_):
    r = executar(conn, sql, id=id_).first()
    return r[0] if r else "?"


def _nome_dep(conn, dep_id):
    return _nome(conn, "SELECT nome FROM departamentos WHERE id = :id", dep_id)


def _nome_utilizador(conn, uid):
    return _nome(conn, "SELECT nome FROM utilizadores WHERE id = :id", uid)


def _hora(valor):
    """O MySQL devolve TIME como timedelta; converte para 'HH:MM'."""
    if isinstance(valor, timedelta):
        s = int(valor.total_seconds())
        return f"{s // 3600:02d}:{s % 3600 // 60:02d}"
    if isinstance(valor, Hora):
        return valor.strftime("%H:%M")
    return str(valor)[:5]


def _email_valido(email):
    email = email.strip().lower()
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        raise HTTPException(422, "Email inválido.")
    return email


def _categoria_ativa(dep_id, conn=None):
    sql = "SELECT id, nome FROM departamentos WHERE id = :d AND ativo = TRUE"
    linha = (_linhas(conn, sql, d=dep_id) or [None])[0] if conn else db.ler_um(sql, d=dep_id)
    if linha is None:
        raise HTTPException(422, "Categoria inválida ou inativa.")
    return linha


# ================================================================ IA: triagem e atribuição
def _validar_triagem(r):
    """Não confia cegamente na resposta do serviço de IA."""
    if not isinstance(r, dict):
        return None
    dep = db.ler_um("SELECT id, nome FROM departamentos WHERE codigo = :c AND ativo = TRUE",
                    c=str(r.get("departamento", ""))[:10])
    if dep is None:
        return None
    urg = r.get("urgencia") if r.get("urgencia") in NOME_PRIORIDADE else "media"
    try:
        conf = max(0.0, min(1.0, float(r.get("confianca", 0))))
    except (TypeError, ValueError):
        conf = 0.0
    chave = r.get("palavras_chave")
    return {
        "departamento_id": dep["id"], "departamento_nome": dep["nome"],
        "urgencia": urg, "confianca": conf,
        "resposta": r.get("resposta") if isinstance(r.get("resposta"), str) else None,
        "artigo_titulo": str(r.get("artigo_titulo") or "")[:200],
        "palavras_chave": [str(p)[:40] for p in chave[:5]] if isinstance(chave, list) else [],
        "urgencia_por_regra": bool(r.get("urgencia_por_regra")),
        "instancia": str(r.get("instancia", "?"))[:10],
    }


def autonoma(r):
    """A IA só responde sozinha se a classificação for confiante e houver
    um artigo da base de conhecimento muito parecido (ver ai-service)."""
    return bool(r and r["resposta"] and r["confianca"] >= LIMIAR_CONFIANCA)


def _agentes_para_csp(departamento_id=None):
    """Variáveis e restrições do CSP: especialidade, carga atual e máxima, horário."""
    if departamento_id:
        linhas = db.ler(SQL_AGENTES + " AND a.departamento_id = :d", d=departamento_id)
    else:
        linhas = db.ler(SQL_AGENTES)
    return [{
        "id": a["id"], "departamento_id": a["departamento_id"],
        "ativos": int(a["tickets_ativos"]), "max": int(a["max_tickets_ativos"]),
        "hora_inicio": _hora(a["hora_inicio"]), "hora_fim": _hora(a["hora_fim"]),
        "disponivel": bool(a["disponivel"]),
    } for a in linhas]


def _escolher_agente(departamento_id, urgencia):
    """Pede ao CSP um agente para um pedido. Devolve (agente_id, motivo)."""
    agentes = _agentes_para_csp(departamento_id)
    r = ia.atribuir([{"id": 0, "departamento_id": departamento_id, "urgencia": urgencia}], agentes)
    if not isinstance(r, dict) or not isinstance(r.get("atribuicoes"), dict):
        return None, "Serviço de atribuição indisponível."
    escolhido = r["atribuicoes"].get("0")
    validos = {a["id"] for a in agentes if a["disponivel"] and a["ativos"] < a["max"]}
    if escolhido in validos:
        return escolhido, None
    return None, str((r.get("motivos") or {}).get("0") or "Sem agente disponível.")[:200]


def _atribuir(conn, tid, agente_id, mensagem):
    executar(conn, "UPDATE tickets SET agente_id = :a, estado = 'atribuido' WHERE id = :t",
             a=agente_id, t=tid)
    _msg(conn, tid, "sistema", mensagem)
    _notificar(conn, agente_id, tid, "atribuido", f"Foi-lhe atribuído o pedido #{tid}.")


def _devolver_a_fila(conn, agente_id, motivo):
    """Quando um agente deixa de estar ativo, os pedidos dele voltam à fila."""
    tickets = [r[0] for r in executar(
        conn, "SELECT id FROM tickets WHERE agente_id = :a AND estado IN ('atribuido', 'a_aguardar')",
        a=agente_id)]
    for tid in tickets:
        executar(conn, "UPDATE tickets SET agente_id = NULL, estado = 'aberto' WHERE id = :t", t=tid)
        _msg(conn, tid, "sistema", f"O pedido voltou à fila: {motivo}")
    return len(tickets)


# ================================================================ saúde
@app.get("/vivo")
def vivo():
    """Verificação de vida para o Docker: não depende da base de dados nem da IA,
    para uma falha da BD não fazer reiniciar as APIs sem motivo."""
    return {"ok": True}


@app.get("/health")
def health():
    return {
        "status": "ok",
        "node": NODE_ID,
        "db_primary": db.estado(db.primaria),
        "db_replica": db.estado(db.replica),
        "ia": ia.estado(),
        "redis": sinais.estado(),
    }


# ================================================================ autenticação
def _info_utilizador(uid):
    """Dados públicos do utilizador para o frontend (o que ia no corpo do login)."""
    linhas = db.ler_primaria("SELECT id, nome, email, papel, ativo, totp_ativo FROM utilizadores WHERE id = :u", u=uid)
    u = linhas[0] if linhas else None
    if u is None:
        return None
    info = {k: u[k] for k in ("id", "nome", "email", "papel")}
    info["departamento_id"] = _dep_agente(uid) if u["papel"] == "agente" else None
    info["dois_passos"] = bool(u["totp_ativo"])
    equipa_sem_2fa = u["papel"] in EQUIPA and not u["totp_ativo"]
    # Com DOIS_PASSOS_OBRIGATORIO, agentes e administradores têm de a ativar; sem ele, só se sugere
    info["obrigatorio_2fa"] = u["papel"] in EQUIPA and DOIS_PASSOS_OBRIGATORIO
    info["falta_2fa"] = equipa_sem_2fa and DOIS_PASSOS_OBRIGATORIO
    info["sugerir_2fa"] = equipa_sem_2fa and not DOIS_PASSOS_OBRIGATORIO
    info["ativo"] = bool(u["ativo"])
    return info


def _abrir_sessao(request, resposta: Response, info, conn=None):
    """Cria a sessão na base de dados e põe os dois cookies (HttpOnly) na resposta."""
    def criar(c):
        return sessoes.criar(c, info["id"], _ip(request), request.headers.get("user-agent"))
    if conn is not None:
        sid, token = criar(conn)
    else:
        with db.transacao() as c:
            sid, token = criar(c)
    sessoes.por_cookies(resposta, acesso=criar_token(info, sid, falta_2fa=info["falta_2fa"]), sessao=token)
    return sid


@app.post("/auth/registo", status_code=201)
def registo(dados: Registo, request: Request, resposta: Response):
    email = _email_valido(dados.email)
    nome = dados.nome.strip()
    with db.transacao() as conn:
        try:
            r = executar(conn, "INSERT INTO utilizadores (nome, email, password_hash, papel) "
                               "VALUES (:n, :e, :h, 'estudante')",
                         n=nome, e=email, h=hash_password(dados.password))
        except IntegrityError:
            raise HTTPException(409, "Já existe uma conta com este email.")
        uid = r.lastrowid
        auditar(request, uid, "registo", email, conn)
        info = {"id": uid, "nome": nome, "email": email, "papel": "estudante", "departamento_id": None,
                "dois_passos": False, "falta_2fa": False, "sugerir_2fa": False,
                "obrigatorio_2fa": False, "ativo": True}
        _abrir_sessao(request, resposta, info, conn)
    return {"utilizador": info}


# Limite de tentativas: 5 passwords erradas seguidas na mesma conta, ou 30 vindas do mesmo IP
# (no campus muitos estudantes partilham um IP), bloqueiam novas tentativas durante 15 minutos.
# Conta-se no registo de auditoria, que é partilhado pelas duas APIs e pelos processos de cada uma.
LIMITE_CONTA, LIMITE_IP, JANELA_MIN = 5, 30, 15


def _login_bloqueado(email, ip):
    try:
        with db.primaria.connect() as conn:
            conta = executar(conn, f"""
                SELECT COUNT(*) FROM auditoria
                WHERE acao IN ('login_falhado', '2fa_falhado') AND detalhe = :e
                  AND criado_em > NOW() - INTERVAL {JANELA_MIN} MINUTE
                  AND id > COALESCE((SELECT MAX(id) FROM auditoria WHERE acao = 'login' AND detalhe = :e), 0)""",
                e=email).scalar()
            por_ip = executar(conn, f"""
                SELECT COUNT(*) FROM auditoria
                WHERE acao IN ('login_falhado', '2fa_falhado') AND ip = :ip
                  AND criado_em > NOW() - INTERVAL {JANELA_MIN} MINUTE""", ip=ip).scalar() if ip else 0
        return conta >= LIMITE_CONTA or por_ip >= LIMITE_IP
    except Exception:
        return False        # sem a primária não se bloqueia ninguém: o login continua a funcionar


DESAFIO_MIN = 5


@app.post("/auth/login")
def login(dados: Login, request: Request, resposta: Response):
    email = dados.email.strip().lower()
    if _login_bloqueado(email, _ip(request)):
        auditar(request, None, "login_bloqueado", email)
        raise HTTPException(429, f"Demasiadas tentativas falhadas. Por segurança, espere até {JANELA_MIN} minutos "
                                 "e tente de novo. Se não se lembrar da password, peça ajuda ao administrador.")
    u = db.ler_um("SELECT id, nome, email, papel, password_hash, ativo, totp_ativo "
                  "FROM utilizadores WHERE email = :e", e=email)
    if u is None:
        verificar_password(dados.password, HASH_FICTICIO)
        auditar(request, None, "login_falhado", email)
        raise HTTPException(401, "Email ou password incorretos.")
    if not verificar_password(dados.password, u["password_hash"]) or not u["ativo"]:
        auditar(request, u["id"], "login_falhado", email)
        raise HTTPException(401, "Email ou password incorretos.")
    if u["totp_ativo"]:
        # Password certa; falta o código da app. O desafio só serve para o passo seguinte (5 min).
        desafio = criar_token({"id": u["id"], "nome": email, "papel": u["papel"]}, duracao=DESAFIO_MIN * 60,
                              tipo="desafio")
        return {"passo": "2fa", "desafio": desafio}
    auditar(request, u["id"], "login", email)
    info = _info_utilizador(u["id"])
    _abrir_sessao(request, resposta, info)
    return {"utilizador": info}


def _validar_codigo(uid, codigo):
    """Confere o código da app de autenticação e grava o passo usado (cada código só serve uma vez)."""
    with db.transacao() as conn:
        r = executar(conn, "SELECT totp_segredo, totp_ultimo_passo FROM utilizadores WHERE id = :u FOR UPDATE",
                     u=uid).first()
        if r is None or not r[0]:
            return False
        passo = doisfatores.verificar(doisfatores.decifrar(r[0]), codigo, r[1])
        if passo is None:
            return False
        executar(conn, "UPDATE utilizadores SET totp_ultimo_passo = :p WHERE id = :u", p=passo, u=uid)
    return True


def _confirmar(request, uid, dados, contexto):
    """Confere a confirmação de uma ação sensível: com 2FA ativa, o código; sem ela, a password."""
    r = db.ler_um("SELECT password_hash, totp_ativo FROM utilizadores WHERE id = :u", u=uid)
    if r is None:
        return False
    if r["totp_ativo"]:
        ok = bool(dados.codigo) and _validar_codigo(uid, dados.codigo)
        falha = "2fa_falhado"
    else:
        ok = bool(dados.password) and verificar_password(dados.password, r["password_hash"])
        falha = "password_falhada"
    if not ok:
        auditar(request, uid, falha, contexto)
    return ok


@app.post("/auth/login/2fa")
def login_2fa(dados: Login2FA, request: Request, resposta: Response):
    p = ler_token(dados.desafio, tipo="desafio")
    uid, email = int(p["sub"]), p["nome"]
    if _login_bloqueado(email, _ip(request)):
        auditar(request, uid, "login_bloqueado", email)
        raise HTTPException(429, f"Demasiadas tentativas falhadas. Espere até {JANELA_MIN} minutos e tente de novo.")
    if not _validar_codigo(uid, dados.codigo):
        auditar(request, uid, "2fa_falhado", email)
        raise HTTPException(401, "Código incorreto ou já usado. Use o código que a app mostra agora.")
    info = _info_utilizador(uid)
    if info is None or not info["ativo"]:
        raise HTTPException(401, "Email ou password incorretos.")
    auditar(request, uid, "login", email)
    _abrir_sessao(request, resposta, info)
    return {"utilizador": info}


@app.post("/auth/renovar")
def renovar(request: Request, resposta: Response):
    """Troca o cookie de sessão por um token de acesso novo (o frontend chama-o quando recebe 401)."""
    token = request.cookies.get(sessoes.COOKIE_SESSAO)
    r = sessoes.renovar(token) if token else None
    info = _info_utilizador(r[2]) if r else None
    if not r or info is None or not info["ativo"]:
        sessoes.apagar_cookies(resposta)
        raise HTTPException(401, "A sessão terminou. Faça login de novo.")
    sid, novo, _ = r
    sessoes.por_cookies(resposta, acesso=criar_token(info, sid, falta_2fa=info["falta_2fa"]), sessao=novo)
    return {"utilizador": info}


@app.post("/auth/sair", status_code=204)
def sair(request: Request):
    resposta = Response(status_code=204)
    token = request.cookies.get(sessoes.COOKIE_ACESSO)
    try:
        sid = ler_token(token).get("sid") if token else None
    except HTTPException:
        sid = None
    renovacao = request.cookies.get(sessoes.COOKIE_SESSAO)
    if not sid and renovacao:            # o token de acesso (15 min) já expirou: usa o de renovação
        try:
            sid = sessoes.sid_do_token(renovacao)
        except HTTPException:
            sid = None
    if sid:
        with db.transacao() as conn:
            sessoes.terminar(conn, "id = :s", s=sid)
    sessoes.apagar_cookies(resposta)
    return resposta


@app.get("/auth/eu")
def eu(u=Depends(utilizador_atual)):
    info = _info_utilizador(u["id"])
    if info is None:
        raise HTTPException(401, "Sessão inválida. Faça login de novo.")
    return info


# ---------------- sessões da conta
@app.get("/conta/sessoes")
def listar_sessoes(u=Depends(utilizador_atual)):
    linhas = db.ler_primaria(
        f"SELECT id, criada_em, ultimo_uso, ip, agente FROM sessoes WHERE utilizador_id = :u AND {sessoes._VALIDA} "
        "ORDER BY ultimo_uso DESC LIMIT 50", u=u["id"])
    return [{**x, "atual": x["id"] == u["sid"]} for x in linhas]


@app.delete("/conta/sessoes/{sid}", status_code=204)
def terminar_sessao(sid: str, request: Request, u=Depends(utilizador_atual)):
    with db.transacao() as conn:
        if not sessoes.terminar(conn, "id = :s AND utilizador_id = :u", s=sid[:32], u=u["id"]):
            raise HTTPException(404, "Sessão não encontrada.")
        auditar(request, u["id"], "sessao_terminada", "", conn)
    return Response(status_code=204)


@app.post("/conta/sessoes/terminar-outras")
def terminar_outras(request: Request, u=Depends(utilizador_atual)):
    with db.transacao() as conn:
        n = sessoes.terminar(conn, "utilizador_id = :u AND id <> :s", u=u["id"], s=u["sid"] or "")
        auditar(request, u["id"], "sessoes_terminadas", f"{n} sessões", conn)
    return {"terminadas": n}


# ---------------- verificação em dois passos
@app.post("/conta/2fa/iniciar")
def iniciar_2fa(request: Request, u=Depends(utilizador_atual)):
    """Gera um segredo novo (ainda não ativo) e devolve o QR code para ler com a app."""
    info = _info_utilizador(u["id"])
    if info["dois_passos"]:
        raise HTTPException(409, "A verificação em dois passos já está ativa.")
    segredo = doisfatores.novo_segredo()
    with db.transacao() as conn:
        executar(conn, "UPDATE utilizadores SET totp_segredo = :s, totp_ativo = FALSE, totp_ultimo_passo = NULL "
                       "WHERE id = :u", s=doisfatores.cifrar(segredo), u=u["id"])
    uri = doisfatores.uri(segredo, info["email"])
    return {"segredo": segredo, "uri": uri, "qr_svg": doisfatores.qr_svg(uri)}


@app.post("/conta/2fa/ativar")
def ativar_2fa(dados: Codigo2FA, request: Request, resposta: Response, u=Depends(utilizador_atual)):
    if not _validar_codigo(u["id"], dados.codigo):
        raise HTTPException(400, "Código incorreto. Confirme que a hora do telemóvel está certa e use o código atual.")
    with db.transacao() as conn:
        executar(conn, "UPDATE utilizadores SET totp_ativo = TRUE WHERE id = :u", u=u["id"])
        auditar(request, u["id"], "2fa_ativada", "", conn)
    info = _info_utilizador(u["id"])
    if u["sid"]:      # o token de acesso deixa de ter a marca «falta ativar»
        sessoes.por_cookies(resposta, acesso=criar_token(info, u["sid"]))
    return {"utilizador": info}


@app.post("/conta/2fa/desativar")
def desativar_2fa(dados: Desativar2FA, request: Request, u=Depends(utilizador_atual)):
    if u["papel"] in EQUIPA and DOIS_PASSOS_OBRIGATORIO:
        raise HTTPException(403, "Para agentes e administradores a verificação em dois passos é obrigatória.")
    r = db.ler_um("SELECT password_hash FROM utilizadores WHERE id = :u", u=u["id"])
    if not r or not verificar_password(dados.password, r["password_hash"]) or not _validar_codigo(u["id"], dados.codigo):
        raise HTTPException(400, "Password ou código incorretos.")
    with db.transacao() as conn:
        executar(conn, "UPDATE utilizadores SET totp_ativo = FALSE, totp_segredo = NULL, totp_ultimo_passo = NULL "
                       "WHERE id = :u", u=u["id"])
        auditar(request, u["id"], "2fa_desativada", "", conn)
    return {"utilizador": _info_utilizador(u["id"])}


# ================================================================ a minha conta
TELEFONE = re.compile(r"^\+?[0-9][0-9 ()-]{7,24}$")
FOTO_LADO = 256
FOTO_MAX_PIXEIS = 25_000_000            # recusa imagens gigantes (bomba de descompressão)


def _limpo(valor):
    valor = (valor or "").strip()
    return valor or None


def _conta(uid):
    c = db.ler_um("""SELECT u.id, u.nome, u.email, u.papel, u.telefone, u.morada, u.avisos_desligados,
                            u.criado_em, (f.utilizador_id IS NOT NULL) AS tem_foto
                     FROM utilizadores u LEFT JOIN fotos_perfil f ON f.utilizador_id = u.id
                     WHERE u.id = :id""", id=uid)
    if c is None:
        raise HTTPException(404, "Conta não encontrada.")
    c["tem_foto"] = bool(c["tem_foto"])
    c["avisos_desligados"] = [x for x in (c["avisos_desligados"] or "").split(",") if x]
    c["departamento_id"] = _dep_agente(uid) if c["papel"] == "agente" else None
    return c


@app.get("/conta")
def ver_conta(u=Depends(utilizador_atual)):
    return _conta(u["id"])


@app.patch("/conta")
def alterar_conta(dados: AlteraConta, request: Request, resposta: Response, u=Depends(utilizador_atual)):
    campos, mudou = {}, []
    if dados.nome is not None:
        nome = " ".join(dados.nome.split())
        if len(nome) < 2:
            raise HTTPException(422, "O nome tem de ter pelo menos 2 caracteres.")
        campos["nome"] = nome
    if dados.telefone is not None:
        tel = _limpo(dados.telefone)
        if tel and not TELEFONE.match(tel):
            raise HTTPException(422, "Telefone inválido. Use só algarismos, espaços e o indicativo (ex.: +351 912 345 678).")
        campos["telefone"] = tel
    if dados.morada is not None:
        campos["morada"] = _limpo(dados.morada)
    if dados.avisos_desligados is not None:
        campos["avisos_desligados"] = ",".join(sorted(set(dados.avisos_desligados)))
    if not campos:
        raise HTTPException(422, "Nada para alterar.")
    with db.transacao() as conn:
        executar(conn, "UPDATE utilizadores SET " + ", ".join(f"{k} = :{k}" for k in campos) + " WHERE id = :id",
                 id=u["id"], **campos)
        mudou = [k for k in campos]
        auditar(request, u["id"], "conta_alterada", ", ".join(mudou), conn)
    # O nome vai no token: renova o cookie de acesso para as ações seguintes usarem o nome atual.
    info = _info_utilizador(u["id"])
    if u["sid"]:
        sessoes.por_cookies(resposta, acesso=criar_token(info, u["sid"], falta_2fa=info["falta_2fa"]))
    return {"utilizador": info}


@app.post("/conta/password", status_code=204)
def mudar_password(dados: MudaPassword, request: Request, u=Depends(utilizador_atual)):
    with db.transacao() as conn:
        r = executar(conn, "SELECT password_hash FROM utilizadores WHERE id = :id", id=u["id"]).first()
        if r is None or not verificar_password(dados.atual, r[0]):
            auditar(request, u["id"], "password_falhada", "", conn)
            raise HTTPException(400, "A password atual não está correta.")
        if dados.nova == dados.atual:
            raise HTTPException(422, "A nova password tem de ser diferente da atual.")
        executar(conn, "UPDATE utilizadores SET password_hash = :h WHERE id = :id",
                 h=hash_password(dados.nova), id=u["id"])
        # Quem soubesse a password antiga perde o acesso: termina as sessões noutros dispositivos
        sessoes.terminar(conn, "utilizador_id = :u AND id <> :s", u=u["id"], s=u["sid"] or "")
        auditar(request, u["id"], "password_alterada", "", conn)
    return Response(status_code=204)


def _preparar_foto(data_url):
    """Valida a imagem, corta ao centro em quadrado e grava 256×256 em WebP (sem metadados)."""
    from PIL import Image, UnidentifiedImageError
    m = re.match(r"^data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=\s]+)$", data_url)
    if not m:
        raise HTTPException(422, "Formato não suportado. Use PNG, JPEG ou WebP.")
    try:
        bruto = base64.b64decode(m.group(2), validate=False)
    except ValueError:
        raise HTTPException(422, "Imagem inválida.")
    Image.MAX_IMAGE_PIXELS = FOTO_MAX_PIXEIS
    try:
        img = Image.open(io.BytesIO(bruto))
        if img.format not in ("PNG", "JPEG", "WEBP"):
            raise HTTPException(422, "Formato não suportado. Use PNG, JPEG ou WebP.")
        img.load()
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
        raise HTTPException(422, "Imagem inválida ou danificada.")
    img = img.convert("RGB")
    lado = min(img.size)
    x, y = (img.width - lado) // 2, (img.height - lado) // 2
    img = img.crop((x, y, x + lado, y + lado)).resize((FOTO_LADO, FOTO_LADO), Image.LANCZOS)
    saida = io.BytesIO()
    img.save(saida, "WEBP", quality=85)
    return saida.getvalue()


@app.put("/conta/foto", status_code=204)
def gravar_foto(dados: NovaFoto, request: Request, u=Depends(utilizador_atual)):
    imagem = _preparar_foto(dados.imagem)
    with db.transacao() as conn:
        executar(conn, "INSERT INTO fotos_perfil (utilizador_id, imagem) VALUES (:id, :i) "
                       "ON DUPLICATE KEY UPDATE imagem = VALUES(imagem), atualizado_em = CURRENT_TIMESTAMP",
                 id=u["id"], i=imagem)
        auditar(request, u["id"], "foto_alterada", "", conn)
    return Response(status_code=204)


@app.delete("/conta/foto", status_code=204)
def apagar_foto(request: Request, u=Depends(utilizador_atual)):
    with db.transacao() as conn:
        executar(conn, "DELETE FROM fotos_perfil WHERE utilizador_id = :id", id=u["id"])
        auditar(request, u["id"], "foto_removida", "", conn)
    return Response(status_code=204)


@app.get("/utilizadores/{uid}/foto")
def ver_foto(uid: int, u=Depends(utilizador_atual)):
    """A equipa vê todas as fotos; estudantes e docentes veem a sua e as da equipa."""
    if u["id"] != uid and u["papel"] not in EQUIPA:
        dono = db.ler_um("SELECT papel FROM utilizadores WHERE id = :id", id=uid)
        if dono is None or dono["papel"] not in EQUIPA:
            raise HTTPException(403, "Não tem permissão para ver esta foto.")
    f = db.ler_um("SELECT imagem FROM fotos_perfil WHERE utilizador_id = :id", id=uid)
    if f is None:
        return Response(status_code=204)
    return Response(content=bytes(f["imagem"]), media_type="image/webp",
                    headers={"Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff"})


# ================================================================ categorias
@app.get("/departamentos")
def departamentos(todas: bool = False, u=Depends(utilizador_atual)):
    """Categorias ativas. O administrador pode pedir todas, com contagens."""
    if todas and u["papel"] == "admin":
        return db.ler("""
            SELECT d.id, d.codigo, d.nome, d.descricao, d.ativo,
                   (SELECT COUNT(*) FROM tickets t WHERE t.departamento_id = d.id) AS tickets,
                   (SELECT COUNT(*) FROM agentes a JOIN utilizadores x ON x.id = a.utilizador_id
                     WHERE a.departamento_id = d.id AND x.ativo = TRUE AND x.papel = 'agente') AS agentes
            FROM departamentos d ORDER BY d.ativo DESC, d.nome""")
    return sinais.em_cache("departamentos", 300, lambda: db.ler(
        "SELECT id, codigo, nome, descricao, ativo FROM departamentos WHERE ativo = TRUE ORDER BY nome"))


@app.post("/admin/categorias", status_code=201)
def criar_categoria(dados: NovaCategoria, request: Request, u=Depends(exigir_papel("admin"))):
    with db.transacao() as conn:
        try:
            r = executar(conn, "INSERT INTO departamentos (codigo, nome, descricao) "
                               "VALUES (:c, :n, :d)",
                         c=dados.codigo.upper(), n=dados.nome.strip(), d=dados.descricao.strip())
        except IntegrityError:
            raise HTTPException(409, "Já existe uma categoria com este código.")
        auditar(request, u["id"], "categoria_criada", dados.codigo.upper(), conn)
    return {"id": r.lastrowid}


@app.patch("/admin/categorias/{cid}")
def alterar_categoria(cid: int, dados: AlteraCategoria, request: Request,
                      u=Depends(exigir_papel("admin"))):
    with db.transacao() as conn:
        if executar(conn, "SELECT id FROM departamentos WHERE id = :c", c=cid).first() is None:
            raise HTTPException(404, "Categoria não encontrada.")
        executar(conn, "UPDATE departamentos SET nome = COALESCE(:n, nome), "
                       "descricao = COALESCE(:d, descricao), ativo = COALESCE(:a, ativo) WHERE id = :c",
                 n=dados.nome.strip() if dados.nome else None,
                 d=dados.descricao.strip() if dados.descricao is not None else None,
                 a=dados.ativo, c=cid)
        auditar(request, u["id"], "categoria_alterada", f"categoria {cid}", conn)
    return {"ok": True}


# ================================================================ pedidos
# Chave de idempotência: o browser gera uma chave por submissão e repete-a se tiver de
# voltar a enviar o mesmo pedido (por exemplo, depois de um erro 504). Se o primeiro envio
# tiver sido gravado, o segundo devolve o pedido já existente em vez de criar um duplicado.
_CHAVE_VALIDA = re.compile(r"^[A-Za-z0-9_-]{8,64}$")


def _chave_idempotencia(request):
    chave = request.headers.get("Idempotency-Key")
    if chave is None:
        return None
    if not _CHAVE_VALIDA.match(chave):
        raise HTTPException(400, "Chave de idempotência inválida.")
    return chave


def _pedido_ja_criado(uid, chave):
    """Devolve o pedido já gravado com esta chave (ou None). Lê na primária,
    porque a réplica pode ainda não ter o pedido acabado de criar."""
    with db.transacao() as conn:
        r = executar(conn, "SELECT id FROM tickets WHERE utilizador_id = :u AND chave_idempotencia = :k",
                     u=uid, k=chave).first()
        return None if r is None else {**_detalhe(r.id, conn), "repetido": True}


def _e_chave_duplicada(erro):
    origem = getattr(erro, "orig", None)
    args = getattr(origem, "args", ())
    return bool(args) and args[0] == 1062 and "uq_ticket_idempotencia" in str(args[-1])


@app.post("/tickets", status_code=201)
def criar_ticket(dados: NovoTicket, request: Request, response: Response,
                 u=Depends(exigir_papel(*REQUERENTES))):
    chave = _chave_idempotencia(request)
    if chave:
        existente = _pedido_ja_criado(u["id"], chave)
        if existente:
            response.status_code = 200      # não foi criado agora: já existia
            return existente

    assunto, descricao = dados.assunto.strip(), dados.descricao.strip()
    escolhida = _categoria_ativa(dados.departamento_id) if dados.departamento_id else None

    # A IA é chamada antes de abrir a transação, para não prender a BD à espera dela.
    triagem = _validar_triagem(ia.triar(assunto, descricao))

    # A escolha de quem submete prevalece; a IA preenche o que ficou em branco.
    if escolhida:
        dep_id, origem = escolhida["id"], "utilizador"
    elif triagem:
        dep_id, origem = triagem["departamento_id"], "ia"
    else:
        dep_id, origem = None, "fallback"
    urgencia = dados.urgencia or (triagem["urgencia"] if triagem else None)

    # A IA só responde sozinha se a sua categoria coincidir com a final.
    # Pedidos de prioridade alta vão sempre para uma pessoa; o artigo segue como sugestão.
    artigo_util = autonoma(triagem) and triagem["departamento_id"] == dep_id
    responde_ia = artigo_util and urgencia != "alta"
    sugere_artigo = artigo_util and urgencia == "alta"
    agente, motivo = (None, None)
    if dep_id and not responde_ia:
        agente, motivo = _escolher_agente(dep_id, urgencia or "media")

    try:
        return _gravar_ticket(request, u, chave, assunto, descricao, dep_id, urgencia, origem, triagem,
                              escolhida, dados, responde_ia, sugere_artigo, agente, motivo)
    except IntegrityError as erro:
        # Outro envio com a mesma chave foi gravado entretanto (ex.: noutro backend).
        if chave and _e_chave_duplicada(erro):
            existente = _pedido_ja_criado(u["id"], chave)
            if existente:
                response.status_code = 200
                return existente
        raise


def _gravar_ticket(request, u, chave, assunto, descricao, dep_id, urgencia, origem, triagem,
                   escolhida, dados, responde_ia, sugere_artigo, agente, motivo):
    with db.transacao() as conn:
        r = executar(conn, "INSERT INTO tickets (utilizador_id, assunto, descricao, departamento_id, "
                           "urgencia, origem_triagem, confianca_ia, chave_idempotencia) "
                           "VALUES (:u, :a, :d, :dep, :urg, :o, :c, :k)",
                     u=u["id"], a=assunto, d=descricao, dep=dep_id, urg=urgencia, o=origem,
                     c=triagem["confianca"] if triagem else None, k=chave)
        tid = r.lastrowid

        if triagem:
            texto = (f"IA (instância {triagem['instancia']}): {triagem['departamento_nome']}, "
                     f"confiança {triagem['confianca']:.0%}, prioridade "
                     f"{NOME_PRIORIDADE[triagem['urgencia']]}"
                     + (" (sinal temporal no texto)" if triagem["urgencia_por_regra"] else ""))
            if triagem["palavras_chave"]:
                texto += ". Palavras determinantes: " + ", ".join(triagem["palavras_chave"])
            _msg(conn, tid, "sistema", texto + ".")
        else:
            _msg(conn, tid, "sistema", "Não foi possível classificar o pedido automaticamente "
                                       "(serviço de IA indisponível).")
        if escolhida:
            _msg(conn, tid, "sistema", f"Categoria indicada por quem submeteu: {escolhida['nome']}.")
        if dados.urgencia:
            _msg(conn, tid, "sistema", "Prioridade indicada por quem submeteu: "
                                       f"{NOME_PRIORIDADE[dados.urgencia]}.")

        if responde_ia:
            executar(conn, "UPDATE tickets SET estado = 'resolvido_ia' WHERE id = :t", t=tid)
            _msg(conn, tid, "ia", f"Com base no artigo «{triagem['artigo_titulo']}»:\n\n{triagem['resposta']}")
            _msg(conn, tid, "sistema", "Respondido automaticamente pela IA. Se a resposta não "
                                       "resolver o problema, responda «Não» em «Isto resolveu o problema?».")
        elif agente:
            _atribuir(conn, tid, agente, f"Atribuído a {_nome_utilizador(conn, agente)} "
                                         "pelo algoritmo de atribuição (CSP).")
        else:
            _msg(conn, tid, "sistema", "O pedido foi colocado na fila de atendimento. "
                                       + (motivo or "A equipa vai analisá-lo em breve."))
        if sugere_artigo:
            _msg(conn, tid, "ia", "Como o pedido tem prioridade alta, vai ser tratado por um elemento "
                                  "da equipa. Enquanto aguarda, este artigo pode ajudar: "
                                  f"«{triagem['artigo_titulo']}»\n\n{triagem['resposta']}")

        auditar(request, u["id"], "ticket_criado", f"ticket {tid}", conn)
        return _detalhe(tid, conn)


@app.get("/tickets")
def listar_tickets(ambito: Optional[Literal["meus", "fila", "todos"]] = None,
                   estado: Optional[str] = None, departamento_id: Optional[int] = None,
                   urgencia: Optional[str] = None, agente: Optional[str] = None,
                   q: Optional[str] = None, ordem: Literal["recentes", "prioridade"] = "recentes",
                   limite: int = Query(POR_PAGINA, ge=1, le=100), desde: int = Query(0, ge=0, le=100000),
                   u=Depends(utilizador_atual)):
    """Uma página de pedidos: {itens, tem_mais}. «desde» é quantos já foram mostrados."""
    where, p = [], {}

    # Âmbito: o que cada papel pode ver
    if u["papel"] in REQUERENTES:
        where.append("t.utilizador_id = :uid")
        p["uid"] = u["id"]
    elif u["papel"] == "agente":
        p["eu"], p["meu_dep"] = u["id"], _dep_agente(u["id"])
        where.append("(t.agente_id = :eu OR t.departamento_id = :meu_dep OR t.departamento_id IS NULL)")
        if ambito == "meus":
            where.append("t.agente_id = :eu")
        elif ambito == "fila":
            where.append("t.estado = 'aberto' AND t.agente_id IS NULL")
            ordem = "prioridade"

    # Filtros
    if estado:
        estados = [e for e in estado.split(",") if e]
        if not estados or any(e not in NOME_ESTADO for e in estados):
            raise HTTPException(422, "Estado inválido.")
        nomes = [f"e{i}" for i in range(len(estados))]
        where.append(f"t.estado IN ({', '.join(':' + n for n in nomes)})")
        p.update(dict(zip(nomes, estados)))
    if departamento_id is not None:
        if departamento_id == 0:
            where.append("t.departamento_id IS NULL")         # 0 = por triar
        else:
            where.append("t.departamento_id = :dep")
            p["dep"] = departamento_id
    if urgencia:
        if urgencia not in NOME_PRIORIDADE:
            raise HTTPException(422, "Prioridade inválida.")
        where.append("t.urgencia = :urg")
        p["urg"] = urgencia
    if agente and e_equipa(u):
        if agente == "eu":
            where.append("t.agente_id = :ag")
            p["ag"] = u["id"]
        elif agente == "nenhum":
            where.append("t.agente_id IS NULL")
        elif agente.isdigit():
            where.append("t.agente_id = :ag")
            p["ag"] = int(agente)
        else:
            raise HTTPException(422, "Filtro de agente inválido.")
    if q and q.strip():
        termo = q.strip()[:100]
        texto = _texto_booleano(termo)
        if texto:            # índice de texto: rápido mesmo com muitos pedidos
            condicao = "MATCH(t.assunto, t.descricao) AGAINST(:ft IN BOOLEAN MODE)"
            p["ft"] = texto
        else:                # termo curto (ex.: «wi»): pesquisa simples só no assunto
            condicao = "t.assunto LIKE :q"
        p["q"] = f"%{termo}%"
        if e_equipa(u):
            condicao += " OR u.nome LIKE :q"
        if termo.lstrip("#").isdigit():
            condicao += " OR t.id = :qid"
            p["qid"] = int(termo.lstrip("#"))
        where.append(f"({condicao})")

    if ordem == "prioridade":
        ordenar = ("FIELD(t.urgencia, 'alta', 'media', 'baixa') = 0, "
                   "FIELD(t.urgencia, 'alta', 'media', 'baixa'), t.criado_em")
    else:
        ordenar = "t.atualizado_em DESC, t.id DESC"
    sql = SQL_TICKET + (" WHERE " + " AND ".join(where) if where else "")
    return _pagina(db.ler(sql + f" ORDER BY {ordenar} LIMIT {limite + 1} OFFSET {desde}", **p), limite)


@app.get("/tickets/contagem")
def contar_tickets(u=Depends(utilizador_atual)):
    """Quantos pedidos há em cada estado, no âmbito de quem pergunta (para os filtros)."""
    where, p = [], {}
    if u["papel"] in REQUERENTES:
        where.append("t.utilizador_id = :uid")
        p["uid"] = u["id"]
    elif u["papel"] == "agente":
        p["eu"], p["meu_dep"] = u["id"], _dep_agente(u["id"])
        where.append("(t.agente_id = :eu OR t.departamento_id = :meu_dep OR t.departamento_id IS NULL)")
    sql = "SELECT t.estado, COUNT(*) AS n FROM tickets t" + (" WHERE " + " AND ".join(where) if where else "")
    return {r["estado"]: int(r["n"]) for r in db.ler(sql + " GROUP BY t.estado", **p)}


@app.get("/tickets/{tid}")
def ver_ticket(tid: int, u=Depends(utilizador_atual)):
    t = _detalhe(tid, notas=e_equipa(u))
    if t is None or not _pode_ver(u, t):
        raise HTTPException(404, "Pedido não encontrado.")
    return t


@app.post("/tickets/{tid}/mensagens", status_code=201)
def responder(tid: int, dados: NovaMensagem, request: Request, u=Depends(utilizador_atual)):
    equipa = e_equipa(u)
    if dados.interna and not equipa:
        raise HTTPException(403, "Só a equipa de apoio pode escrever notas internas.")
    with db.transacao() as conn:
        t = _bloquear_ticket(conn, tid, u)
        if t["estado"] == "fechado":
            raise HTTPException(409, "Este pedido está fechado.")
        conteudo = dados.conteudo.strip()
        if not conteudo:
            raise HTTPException(422, "A mensagem está vazia.")

        if dados.interna:
            _msg(conn, tid, "nota", conteudo, u["id"])
            auditar(request, u["id"], "nota_interna", f"ticket {tid}", conn)
            return _detalhe(tid, conn, notas=True)

        dono = t["utilizador_id"] == u["id"]
        _msg(conn, tid, "utilizador" if dono else "agente", conteudo, u["id"])
        if dono:
            _notificar(conn, t["agente_id"], tid, "resposta", f"Nova mensagem de {u['nome']} no pedido #{tid}.")
        else:
            _notificar(conn, t["utilizador_id"], tid, "resposta", f"Nova resposta de {u['nome']} no pedido #{tid}.")

        # Quem submeteu respondeu ao que a equipa pediu: volta a "Em análise".
        if dono and t["estado"] == "a_aguardar":
            executar(conn, "UPDATE tickets SET estado = 'atribuido' WHERE id = :t", t=tid)
            _msg(conn, tid, "sistema", "Resposta recebida: o pedido voltou ao estado «Em análise».")
        # Um agente que responde a um pedido da fila fica com ele.
        if u["papel"] == "agente" and t["agente_id"] is None and t["estado"] == "aberto":
            executar(conn, "UPDATE tickets SET agente_id = :a, estado = 'atribuido', "
                           "departamento_id = COALESCE(departamento_id, :d) WHERE id = :t",
                     a=u["id"], d=_dep_agente(u["id"]), t=tid)
            _msg(conn, tid, "sistema", f"Pedido assumido por {u['nome']}.")
        auditar(request, u["id"], "mensagem", f"ticket {tid}", conn)
        return _detalhe(tid, conn, notas=equipa)


@app.post("/tickets/{tid}/acoes")
def acao_ticket(tid: int, dados: Acao, request: Request, u=Depends(utilizador_atual)):
    acao = dados.acao

    # Escalar: o pedido de agente à IA (CSP) é feito antes da transação.
    novo_agente, motivo = None, None
    if acao == "escalar":
        t0 = _detalhe(tid)
        if t0 is None or t0["utilizador_id"] != u["id"]:
            raise HTTPException(404, "Pedido não encontrado.")
        if t0["departamento_id"]:
            novo_agente, motivo = _escolher_agente(t0["departamento_id"], t0["urgencia"] or "media")

    with db.transacao() as conn:
        t = _bloquear_ticket(conn, tid, u)
        dono = t["utilizador_id"] == u["id"]

        if acao == "escalar":
            if not dono or t["estado"] != "resolvido_ia":
                raise HTTPException(409, "Só pode pedir um humano num pedido respondido pela IA.")
            if novo_agente:
                _atribuir(conn, tid, novo_agente, "Pedido encaminhado para atendimento humano e "
                          f"atribuído a {_nome_utilizador(conn, novo_agente)} pelo algoritmo (CSP).")
            else:
                executar(conn, "UPDATE tickets SET estado = 'aberto' WHERE id = :t", t=tid)
                _msg(conn, tid, "sistema", "Pedido encaminhado para a fila de atendimento humano. "
                                           + (motivo or ""))

        elif acao == "assumir":
            if u["papel"] != "agente":
                raise HTTPException(403, "Só um agente pode assumir pedidos.")
            r = executar(conn, "UPDATE tickets SET agente_id = :a, estado = 'atribuido', "
                               "departamento_id = COALESCE(departamento_id, :d) "
                               "WHERE id = :t AND agente_id IS NULL AND estado = 'aberto'",
                         a=u["id"], d=_dep_agente(u["id"]), t=tid)
            if r.rowcount == 0:
                raise HTTPException(409, "Este pedido já foi assumido por outro agente.")
            _msg(conn, tid, "sistema", f"Pedido assumido por {u['nome']}.")
            _notificar(conn, t["utilizador_id"], tid, "estado",
                       f"O pedido #{tid} está a ser tratado por {u['nome']}.")

        elif acao == "fechar":
            if not (dono or e_equipa(u)):
                raise HTTPException(403, "Não pode fechar este pedido.")
            if t["estado"] == "fechado":
                raise HTTPException(409, "Este pedido já está fechado.")
            executar(conn, "UPDATE tickets SET estado = 'fechado', fechado_em = NOW() WHERE id = :t", t=tid)
            _msg(conn, tid, "sistema", f"Pedido fechado por {u['nome']}.")
            if not dono:
                _notificar(conn, t["utilizador_id"], tid, "estado", f"O pedido #{tid} foi fechado.")

        elif acao == "reabrir":
            if not dono or t["estado"] != "resolvido":
                raise HTTPException(409, "Só pode reabrir um pedido resolvido.")
            novo = "atribuido" if t["agente_id"] else "aberto"
            executar(conn, "UPDATE tickets SET estado = :e WHERE id = :t", e=novo, t=tid)
            _msg(conn, tid, "sistema", f"Pedido reaberto por {u['nome']}: voltou ao estado "
                                       f"«{NOME_ESTADO[novo]}».")

        auditar(request, u["id"], f"ticket_{acao}", f"ticket {tid}", conn)
        return _detalhe(tid, conn, notas=e_equipa(u))


@app.patch("/tickets/{tid}")
def gerir_ticket(tid: int, dados: AlteraTicket, request: Request,
                 u=Depends(exigir_papel(*EQUIPA))):
    """Área da equipa: alterar estado, categoria, prioridade e agente responsável."""
    enviados = dados.model_fields_set
    if not enviados:
        raise HTTPException(422, "Não há alterações.")

    with db.transacao() as conn:
        t = _bloquear_ticket(conn, tid, u)
        meu_dep = _dep_agente(u["id"]) if u["papel"] == "agente" else None

        dep = t["departamento_id"]
        if "departamento_id" in enviados and dados.departamento_id != dep:
            if dados.departamento_id is None:
                raise HTTPException(422, "Escolha uma categoria.")
            dep = _categoria_ativa(dados.departamento_id, conn)["id"]

        agente = t["agente_id"]
        if "agente_id" in enviados:
            agente = dados.agente_id
        elif dep != t["departamento_id"] and agente is not None:
            agente = None                                    # mudou de categoria: sai do agente antigo
        estado = dados.estado if "estado" in enviados and dados.estado else t["estado"]
        if estado == "aberto" and "estado" in enviados:
            agente = None                                    # "Novo" = de volta à fila, sem agente
        if agente is None and estado in ("atribuido", "a_aguardar") and "estado" not in enviados:
            estado = "aberto"                                # perdeu o agente: volta à fila

        if agente is not None:
            a = executar(conn, "SELECT a.departamento_id FROM agentes a JOIN utilizadores x "
                               "ON x.id = a.utilizador_id WHERE a.utilizador_id = :a "
                               "AND x.ativo = TRUE AND x.papel = 'agente'", a=agente).first()
            if a is None:
                raise HTTPException(422, "Agente inválido ou inativo.")
            if dep is None:
                dep = a[0]
            elif a[0] != dep:
                raise HTTPException(422, "Esse agente não pertence à categoria do pedido.")
            if u["papel"] == "agente" and a[0] != meu_dep:
                raise HTTPException(403, "Só pode atribuir pedidos a agentes da sua categoria.")
            if estado == "aberto":
                estado = "atribuido"
        elif estado in ("atribuido", "a_aguardar"):
            if u["papel"] == "agente" and dep in (None, meu_dep):
                agente = u["id"]                             # o agente fica com o pedido
                dep = meu_dep
            else:
                raise HTTPException(422, "Para este estado o pedido precisa de um agente "
                                         "da categoria do pedido.")

        urg = dados.urgencia if "urgencia" in enviados and dados.urgencia else t["urgencia"]
        fechado_em = "NOW()" if estado == "fechado" and t["estado"] != "fechado" else \
                     ("NULL" if estado != "fechado" else "fechado_em")
        origem = "manual" if dep != t["departamento_id"] else t["origem_triagem"]
        executar(conn, f"UPDATE tickets SET estado = :e, departamento_id = :d, urgencia = :urg, "
                       f"agente_id = :a, origem_triagem = :o, fechado_em = {fechado_em} WHERE id = :t",
                 e=estado, d=dep, urg=urg, a=agente, o=origem, t=tid)

        # Histórico: uma entrada por alteração
        quem = u["nome"]
        if dep != t["departamento_id"]:
            _msg(conn, tid, "sistema", f"Categoria alterada para «{_nome_dep(conn, dep)}» por {quem}.")
        if urg != t["urgencia"]:
            _msg(conn, tid, "sistema", f"Prioridade alterada para {NOME_PRIORIDADE[urg]} por {quem}.")
        if agente != t["agente_id"]:
            if agente is None:
                _msg(conn, tid, "sistema", f"Agente retirado por {quem}: o pedido está na fila.")
            elif agente == u["id"]:
                _msg(conn, tid, "sistema", f"Pedido assumido por {quem}.")
            else:
                _msg(conn, tid, "sistema", f"Atribuído a {_nome_utilizador(conn, agente)} por {quem}.")
        if estado != t["estado"]:
            _msg(conn, tid, "sistema", f"Estado alterado para «{NOME_ESTADO[estado]}» por {quem}.")
            if t["utilizador_id"] != u["id"]:
                _notificar(conn, t["utilizador_id"], tid, "estado",
                           f"O pedido #{tid} passou a «{NOME_ESTADO[estado]}».")
        if agente not in (None, u["id"], t["agente_id"]):
            _notificar(conn, agente, tid, "atribuido", f"Foi-lhe atribuído o pedido #{tid} por {quem}.")

        auditar(request, u["id"], "ticket_gerido", f"ticket {tid}: {', '.join(sorted(enviados))}", conn)
        return _detalhe(tid, conn, notas=True)


# ================================================================ agentes e estatísticas
@app.get("/agentes")
def listar_agentes(u=Depends(exigir_papel(*EQUIPA))):
    linhas = db.ler(SQL_AGENTES + " ORDER BY d.nome, u.nome")
    for a in linhas:
        a["hora_inicio"], a["hora_fim"] = _hora(a["hora_inicio"]), _hora(a["hora_fim"])
        a["disponivel"] = bool(a["disponivel"])
    return linhas


def _guardar_agente(conn, uid, d, criar):
    """Cria ou atualiza a linha de agente (especialidade, carga máxima, horário)."""
    if d.departamento_id is not None:
        _categoria_ativa(d.departamento_id, conn)
    if criar:
        if d.departamento_id is None:
            raise HTTPException(422, "Um agente precisa de uma categoria.")
        executar(conn, "INSERT INTO agentes (utilizador_id, departamento_id, max_tickets_ativos, "
                       "hora_inicio, hora_fim, disponivel) VALUES (:u, :d, :m, :hi, :hf, :disp)",
                 u=uid, d=d.departamento_id, m=d.max_tickets_ativos or 5,
                 hi=d.hora_inicio or "09:00", hf=d.hora_fim or "18:00",
                 disp=True if d.disponivel is None else d.disponivel)
    else:
        executar(conn, "UPDATE agentes SET departamento_id = COALESCE(:d, departamento_id), "
                       "max_tickets_ativos = COALESCE(:m, max_tickets_ativos), "
                       "hora_inicio = COALESCE(:hi, hora_inicio), hora_fim = COALESCE(:hf, hora_fim), "
                       "disponivel = COALESCE(:disp, disponivel) WHERE utilizador_id = :u",
                 u=uid, d=d.departamento_id, m=d.max_tickets_ativos, hi=d.hora_inicio,
                 hf=d.hora_fim, disp=d.disponivel)


@app.patch("/agentes/{aid}")
def alterar_agente(aid: int, dados: DadosAgente, request: Request,
                   u=Depends(exigir_papel("admin"))):
    with db.transacao() as conn:
        if executar(conn, "SELECT 1 FROM agentes WHERE utilizador_id = :a", a=aid).first() is None:
            raise HTTPException(404, "Agente não encontrado.")
        _guardar_agente(conn, aid, dados, criar=False)
        auditar(request, u["id"], "agente_alterado", f"agente {aid}", conn)
    return {"ok": True}


@app.post("/fila/distribuir")
def distribuir_fila(request: Request, u=Depends(exigir_papel("admin"))):
    """Distribui de uma vez todos os pedidos da fila pelos agentes, resolvendo um CSP."""
    fila = db.ler("SELECT id, departamento_id, urgencia FROM tickets "
                  "WHERE estado = 'aberto' AND agente_id IS NULL ORDER BY criado_em LIMIT 200")
    if not fila:
        return {"atribuidos": 0, "na_fila": 0, "detalhe": [], "mensagem": "A fila está vazia."}
    r = ia.atribuir(fila, _agentes_para_csp())
    if not isinstance(r, dict) or not isinstance(r.get("atribuicoes"), dict):
        raise HTTPException(503, "O serviço de IA está indisponível. Tente mais tarde.")

    nomes = {a["id"]: a["nome"] for a in db.ler(SQL_AGENTES)}
    detalhe, atribuidos = [], 0
    with db.transacao() as conn:
        for t in fila:
            agente = r["atribuicoes"].get(str(t["id"]))
            if agente in nomes:
                # Só atribui se o pedido continuar na fila (outro agente pode tê-lo assumido entretanto).
                feito = executar(conn, "UPDATE tickets SET agente_id = :a, estado = 'atribuido' "
                                       "WHERE id = :t AND agente_id IS NULL AND estado = 'aberto'",
                                 a=agente, t=t["id"]).rowcount
                if feito:
                    atribuidos += 1
                    _msg(conn, t["id"], "sistema",
                         f"Atribuído a {nomes[agente]} pela distribuição automática da fila (CSP).")
                    _notificar(conn, agente, t["id"], "atribuido", f"Foi-lhe atribuído o pedido #{t['id']}.")
                    detalhe.append({"ticket": t["id"], "agente": nomes[agente]})
                    continue
            detalhe.append({"ticket": t["id"], "agente": None,
                            "motivo": (r.get("motivos") or {}).get(str(t["id"]), "Já não estava na fila.")})
        auditar(request, u["id"], "fila_distribuida", f"{atribuidos} de {len(fila)} pedidos", conn)
    return {
        "atribuidos": atribuidos, "na_fila": len(fila) - atribuidos, "detalhe": detalhe,
        "nos_explorados": r.get("nos_explorados"), "otimo": r.get("otimo"),
        "tempo_ms": r.get("tempo_ms"), "hora": r.get("hora"), "instancia": r.get("instancia"),
    }


@app.get("/ia/modelo")
def modelo_ia(u=Depends(exigir_papel("admin"))):
    r = ia.metricas()
    if r is None:
        raise HTTPException(503, "O serviço de IA está indisponível.")
    return r


@app.get("/estatisticas")
def estatisticas(u=Depends(exigir_papel(*EQUIPA))):
    def contagem(sql):
        return {str(r["chave"]): r["n"] for r in db.ler(sql)}

    return {
        "total": db.ler("SELECT COUNT(*) AS n FROM tickets")[0]["n"],
        "por_estado": contagem("SELECT estado AS chave, COUNT(*) AS n FROM tickets GROUP BY estado"),
        "por_departamento": contagem(
            "SELECT COALESCE(d.nome, 'Por triar') AS chave, COUNT(*) AS n FROM tickets t "
            "LEFT JOIN departamentos d ON d.id = t.departamento_id GROUP BY chave"),
        "por_urgencia": contagem(
            "SELECT COALESCE(urgencia, 'sem') AS chave, COUNT(*) AS n FROM tickets "
            "WHERE estado NOT IN ('resolvido', 'resolvido_ia', 'fechado') GROUP BY chave"),
        "por_origem": contagem(
            "SELECT COALESCE(origem_triagem, 'sem triagem') AS chave, COUNT(*) AS n "
            "FROM tickets GROUP BY chave"),
        "respondidos_ia": db.ler(
            "SELECT COUNT(DISTINCT ticket_id) AS n FROM mensagens WHERE tipo = 'ia'")[0]["n"],
    }


# ================================================================ administração de utilizadores
SQL_UTILIZADORES = """
SELECT u.id, u.nome, u.email, u.papel, u.ativo, u.criado_em, u.totp_ativo,
       a.departamento_id, d.nome AS departamento_nome, a.max_tickets_ativos,
       a.hora_inicio, a.hora_fim, a.disponivel
FROM utilizadores u
LEFT JOIN agentes a ON a.utilizador_id = u.id
LEFT JOIN departamentos d ON d.id = a.departamento_id
"""


def _formatar_utilizador(x):
    x["ativo"] = bool(x["ativo"])
    x["dois_passos"] = bool(x.pop("totp_ativo", False))
    if x["papel"] == "agente" and x["departamento_id"] is not None:
        x["hora_inicio"], x["hora_fim"] = _hora(x["hora_inicio"]), _hora(x["hora_fim"])
        x["disponivel"] = bool(x["disponivel"])
    else:
        for k in ("departamento_id", "departamento_nome", "max_tickets_ativos",
                  "hora_inicio", "hora_fim", "disponivel"):
            x[k] = None
    return x


@app.get("/admin/utilizadores")
def listar_utilizadores(q: str = "", papel: Optional[str] = None,
                        limite: int = Query(POR_PAGINA, ge=1, le=100), desde: int = Query(0, ge=0),
                        u=Depends(exigir_papel("admin"))):
    where, p = [], {}
    if q.strip():
        where.append("(u.nome LIKE :q OR u.email LIKE :q)")
        p["q"] = f"%{q.strip()[:100]}%"
    if papel:
        if papel not in PAPEIS:
            raise HTTPException(422, "Papel inválido.")
        where.append("u.papel = :p")
        p["p"] = papel
    sql = SQL_UTILIZADORES + (" WHERE " + " AND ".join(where) if where else "")
    linhas = db.ler(sql + f" ORDER BY u.ativo DESC, u.nome LIMIT {limite + 1} OFFSET {desde}", **p)
    return _pagina([_formatar_utilizador(x) for x in linhas], limite)


@app.post("/admin/utilizadores/{uid}/2fa/desativar")
def admin_desativar_2fa(uid: int, request: Request, u=Depends(exigir_papel("admin"))):
    """Quem perdeu o telemóvel com a app: o administrador desativa a verificação em dois passos.
    As sessões dessa pessoa terminam; no login seguinte volta a configurá-la (obrigatória na equipa)."""
    if uid == u["id"]:
        raise HTTPException(409, "Não pode desativar a sua própria verificação em dois passos.")
    with db.transacao() as conn:
        r = executar(conn, "UPDATE utilizadores SET totp_ativo = FALSE, totp_segredo = NULL, totp_ultimo_passo = NULL "
                           "WHERE id = :u", u=uid)
        if not r.rowcount:
            raise HTTPException(404, "Utilizador não encontrado.")
        sessoes.terminar(conn, "utilizador_id = :u", u=uid)
        auditar(request, u["id"], "2fa_reposta", f"utilizador {uid}", conn)
    return {"ok": True}


@app.post("/admin/utilizadores", status_code=201)
def criar_utilizador(dados: NovoUtilizador, request: Request, u=Depends(exigir_papel("admin"))):
    email = _email_valido(dados.email)
    with db.transacao() as conn:
        try:
            r = executar(conn, "INSERT INTO utilizadores (nome, email, password_hash, papel) "
                               "VALUES (:n, :e, :h, :p)",
                         n=dados.nome.strip(), e=email, h=hash_password(dados.password), p=dados.papel)
        except IntegrityError:
            raise HTTPException(409, "Já existe uma conta com este email.")
        uid = r.lastrowid
        if dados.papel == "agente":
            _guardar_agente(conn, uid, dados, criar=True)
        auditar(request, u["id"], "utilizador_criado", f"{email} ({dados.papel})", conn)
    return {"id": uid}


@app.patch("/admin/utilizadores/{uid}")
def alterar_utilizador(uid: int, dados: AlteraUtilizador, request: Request,
                       u=Depends(exigir_papel("admin"))):
    with db.transacao() as conn:
        atual = executar(conn, "SELECT id, nome, papel, ativo FROM utilizadores WHERE id = :u FOR UPDATE",
                         u=uid).first()
        if atual is None:
            raise HTTPException(404, "Utilizador não encontrado.")
        atual = dict(atual._mapping)
        if uid == u["id"] and ((dados.papel and dados.papel != "admin") or dados.ativo is False):
            raise HTTPException(409, "Não pode retirar o seu próprio acesso de administrador.")

        papel = dados.papel or atual["papel"]
        executar(conn, "UPDATE utilizadores SET nome = COALESCE(:n, nome), papel = :p, "
                       "ativo = COALESCE(:a, ativo) WHERE id = :u",
                 n=dados.nome.strip() if dados.nome else None, p=papel, a=dados.ativo, u=uid)
        if dados.nova_password:
            executar(conn, "UPDATE utilizadores SET password_hash = :h WHERE id = :u",
                     h=hash_password(dados.nova_password), u=uid)
            sessoes.terminar(conn, "utilizador_id = :u", u=uid)   # password nova: sai de todos os dispositivos

        tem_agente = executar(conn, "SELECT 1 FROM agentes WHERE utilizador_id = :u", u=uid).first()
        if papel == "agente":
            if atual["papel"] != "agente" and dados.disponivel is None:
                dados.disponivel = True
            _guardar_agente(conn, uid, dados, criar=tem_agente is None)
        elif atual["papel"] == "agente" and tem_agente:
            # Deixa de ser agente: a linha fica (histórico), mas sai da atribuição automática.
            executar(conn, "UPDATE agentes SET disponivel = FALSE WHERE utilizador_id = :u", u=uid)

        if atual["papel"] == "agente" and (papel != "agente" or dados.ativo is False):
            _devolver_a_fila(conn, uid, f"{atual['nome']} deixou de estar na equipa de apoio.")
        if dados.ativo is False:
            sessoes.terminar(conn, "utilizador_id = :u", u=uid)      # conta desativada: sai de todo o lado
        auditar(request, u["id"], "utilizador_alterado", f"utilizador {uid}", conn)
    return {"ok": True}


# ================================================================ base de conhecimento
@app.get("/artigos")
def listar_artigos(q: str = "", departamento_id: Optional[int] = None,
                   u=Depends(utilizador_atual)):
    where, p = [], {}
    ordem = "d.nome, a.titulo"
    if q.strip():
        texto = _texto_booleano(q.strip()[:100])
        if texto:
            where.append("MATCH(a.titulo, a.conteudo, a.palavras_chave) AGAINST(:ft IN BOOLEAN MODE)")
            p["ft"] = texto
            ordem = "MATCH(a.titulo, a.conteudo, a.palavras_chave) AGAINST(:ft IN BOOLEAN MODE) DESC, a.titulo"
        else:
            where.append("(a.titulo LIKE :q OR a.palavras_chave LIKE :q)")
            p["q"] = f"%{q.strip()[:100]}%"
    if departamento_id:
        where.append("a.departamento_id = :d")
        p["d"] = departamento_id
    # usos: quantos pedidos a IA respondeu com este artigo
    sql = ("SELECT a.id, a.titulo, a.conteudo, a.palavras_chave, a.departamento_id, "
           "d.nome AS departamento_nome, a.atualizado_em, "
           "(SELECT COUNT(*) FROM mensagens m WHERE m.tipo = 'ia' "
           " AND m.conteudo LIKE CONCAT('%«', a.titulo, '»%')) AS usos "
           "FROM artigos a JOIN departamentos d ON d.id = a.departamento_id")
    if where:
        sql += " WHERE " + " AND ".join(where)
        return db.ler(sql + f" ORDER BY {ordem}", **p)
    # A lista completa (com a contagem de usos, que é cara) fica 2 minutos em cache
    return sinais.em_cache("artigos:todos", 120, lambda: db.ler(sql + " ORDER BY d.nome, a.titulo"))


@app.post("/artigos", status_code=201)
def criar_artigo(dados: NovoArtigo, request: Request,
                 u=Depends(exigir_papel(*EQUIPA))):
    with db.transacao() as conn:
        _categoria_ativa(dados.departamento_id, conn)
        r = executar(conn, "INSERT INTO artigos (departamento_id, titulo, conteudo, "
                           "palavras_chave, criado_por) VALUES (:d, :t, :c, :k, :u)",
                     d=dados.departamento_id, t=dados.titulo.strip(), c=dados.conteudo.strip(),
                     k=dados.palavras_chave.strip(), u=u["id"])
        auditar(request, u["id"], "artigo_criado", f"artigo {r.lastrowid}", conn)
    return {"id": r.lastrowid}


@app.get("/artigos/sugestoes")
def sugerir_artigos(q: str = "", u=Depends(utilizador_atual)):
    """Artigos que podem responder ao que a pessoa está a escrever (antes de submeter).
    Usa a IA (semelhança TF-IDF); se a IA estiver em baixo, pesquisa por palavras."""
    texto = q.strip()[:300]
    if len(texto) < 4:
        return []
    r = ia.sugerir(texto)
    if isinstance(r, list):
        return [{"id": int(a["id"]), "titulo": str(a.get("titulo", ""))[:200],
                 "resumo": str(a.get("resumo", ""))[:200],
                 "semelhanca": max(0.0, min(1.0, float(a.get("similaridade", 0)))), "fonte": "ia"}
                for a in r[:5] if isinstance(a, dict) and str(a.get("id", "")).isdigit()]
    palavras = re.findall(r"\w{4,}", texto.lower())[:6]
    if not palavras:
        return []
    # Sem a IA: índice de texto, qualquer das palavras, os mais relevantes primeiro
    linhas = db.ler("SELECT a.id, a.titulo, LEFT(a.conteudo, 160) AS resumo FROM artigos a "
                    "WHERE MATCH(a.titulo, a.conteudo, a.palavras_chave) AGAINST(:t IN NATURAL LANGUAGE MODE) "
                    "ORDER BY MATCH(a.titulo, a.conteudo, a.palavras_chave) AGAINST(:t IN NATURAL LANGUAGE MODE) DESC "
                    "LIMIT 3", t=" ".join(palavras))
    return [{**a, "semelhanca": None, "fonte": "pesquisa"} for a in linhas]


@app.patch("/artigos/{aid}")
def alterar_artigo(aid: int, dados: AlteraArtigo, request: Request, u=Depends(exigir_papel(*EQUIPA))):
    with db.transacao() as conn:
        if executar(conn, "SELECT id FROM artigos WHERE id = :a", a=aid).first() is None:
            raise HTTPException(404, "Artigo não encontrado.")
        if dados.departamento_id is not None:
            _categoria_ativa(dados.departamento_id, conn)
        executar(conn, "UPDATE artigos SET departamento_id = COALESCE(:d, departamento_id), "
                       "titulo = COALESCE(:t, titulo), conteudo = COALESCE(:c, conteudo), "
                       "palavras_chave = COALESCE(:k, palavras_chave) WHERE id = :a",
                 d=dados.departamento_id, t=dados.titulo.strip() if dados.titulo else None,
                 c=dados.conteudo.strip() if dados.conteudo else None,
                 k=dados.palavras_chave.strip() if dados.palavras_chave is not None else None, a=aid)
        auditar(request, u["id"], "artigo_alterado", f"artigo {aid}", conn)
    return {"ok": True}


@app.delete("/artigos/{aid}")
def apagar_artigo(aid: int, request: Request, u=Depends(exigir_papel("admin"))):
    with db.transacao() as conn:
        if executar(conn, "DELETE FROM artigos WHERE id = :a", a=aid).rowcount == 0:
            raise HTTPException(404, "Artigo não encontrado.")
        auditar(request, u["id"], "artigo_apagado", f"artigo {aid}", conn)
    return {"ok": True}


# ================================================================ "Isto resolveu?"
@app.post("/tickets/{tid}/feedback")
def feedback_ia(tid: int, dados: Feedback, request: Request, u=Depends(exigir_papel(*REQUERENTES))):
    """Quem submeteu diz se a resposta (ou sugestão) da IA resolveu. Entra nas métricas do painel."""
    with db.transacao() as conn:
        t = _bloquear_ticket(conn, tid, u)
        if t["utilizador_id"] != u["id"]:
            raise HTTPException(404, "Pedido não encontrado.")
        if executar(conn, "SELECT 1 FROM mensagens WHERE ticket_id = :t AND tipo = 'ia' LIMIT 1",
                    t=tid).first() is None:
            raise HTTPException(409, "Este pedido não tem nenhuma resposta da IA.")
        executar(conn, "UPDATE tickets SET feedback_ia = :f, feedback_em = NOW() WHERE id = :t",
                 f="sim" if dados.resolveu else "nao", t=tid)
        _msg(conn, tid, "sistema", "A resposta da IA " + ("resolveu o problema, segundo quem submeteu."
                                                          if dados.resolveu else
                                                          "não resolveu o problema, segundo quem submeteu."))
        auditar(request, u["id"], "feedback_ia", f"ticket {tid}: {'sim' if dados.resolveu else 'não'}", conn)
        return _detalhe(tid, conn)


# ================================================================ notificações e tempo real
@app.get("/notificacoes")
def listar_notificacoes(u=Depends(utilizador_atual)):
    itens = db.ler("SELECT id, ticket_id, tipo, texto, lida, criado_em FROM notificacoes "
                   "WHERE utilizador_id = :u ORDER BY id DESC LIMIT 30", u=u["id"])
    for n in itens:
        n["lida"] = bool(n["lida"])
    por_ler = db.ler_um("SELECT COUNT(*) AS n FROM notificacoes WHERE utilizador_id = :u AND lida = FALSE",
                        u=u["id"])
    return {"itens": itens, "por_ler": int(por_ler["n"]) if por_ler else 0}


@app.post("/notificacoes/lidas")
def marcar_lidas(dados: MarcarLidas, u=Depends(utilizador_atual)):
    with db.transacao() as conn:
        if dados.ids:
            marcas = ", ".join(f":i{n}" for n in range(len(dados.ids)))
            executar(conn, f"UPDATE notificacoes SET lida = TRUE WHERE utilizador_id = :u AND id IN ({marcas})",
                     u=u["id"], **{f"i{n}": i for n, i in enumerate(dados.ids)})
        else:
            executar(conn, "UPDATE notificacoes SET lida = TRUE WHERE utilizador_id = :u AND lida = FALSE",
                     u=u["id"])
    return {"ok": True}


@app.get("/eventos")
async def eventos(request: Request, u=Depends(utilizador_atual)):
    """Server-Sent Events: avisa o browser de notificações novas e de pedidos alterados.

    Com o Redis, o backend fica à espera dos eventos publicados depois de cada commit
    (ver db.transacao) e só consulta a base de dados quando há um aviso para este utilizador.
    Sem o Redis (plano B), consulta a base de dados de 3 em 3 s, como antes.
    A ligação fecha ao fim de 5 minutos e o browser volta a ligar, continuando a partir
    do último evento recebido (Last-Event-ID)."""
    ultimo = request.headers.get("Last-Event-ID", "")

    async def ler(sql, primaria=False, **p):
        try:
            return await run_in_threadpool(db.ler_primaria if primaria else db.ler, sql, **p)
        except Exception:
            return None

    async def notificacoes_novas():
        nonlocal ultimo
        novas = await ler("SELECT id, ticket_id, tipo, texto, criado_em FROM notificacoes "
                          "WHERE utilizador_id = :u AND id > :i ORDER BY id LIMIT 20",
                          primaria=True, u=u["id"], i=int(ultimo)) or []
        saida = []
        for n in novas:
            ultimo = str(n["id"])
            saida.append(f"id: {n['id']}\nevent: notificacao\ndata: {json.dumps(n, default=str)}\n\n")
        return saida

    async def marca_tickets():
        marca = await ler("SELECT MAX(atualizado_em) AS m, COUNT(*) AS n FROM tickets")
        return f"{marca[0]['m']}|{marca[0]['n']}" if marca else None

    async def fluxo():
        nonlocal ultimo
        if not ultimo.isdigit():
            linha = await ler("SELECT COALESCE(MAX(id), 0) AS m FROM notificacoes WHERE utilizador_id = :u",
                              u=u["id"])
            ultimo = str(linha[0]["m"]) if linha else "0"
        yield "retry: 3000\n\n"
        fila = sinais.difusor.entrar()
        visto, inicio, ultima_verificacao = await marca_tickets(), time.monotonic(), time.monotonic()
        try:
            while time.monotonic() - inicio < 300 and not await request.is_disconnected():
                if sinais.difusor.ligado:
                    # Com Redis: espera por eventos; um "ping" a cada 15 s mantém a ligação viva
                    try:
                        evento = await asyncio.wait_for(fila.get(), timeout=15)
                    except asyncio.TimeoutError:
                        evento = None
                        yield ": ping\n\n"
                    if evento and evento.get("tipo") == "tickets":
                        await asyncio.sleep(0.3)               # junta rajadas de alterações num só aviso
                        while not fila.empty() and fila._queue[0].get("tipo") == "tickets":
                            fila.get_nowait()
                        yield f"event: tickets\ndata: {json.dumps({'em': time.time()})}\n\n"
                    elif evento and evento.get("tipo") == "notificacao" and u["id"] in evento.get("utilizadores", []):
                        for linha in await notificacoes_novas():
                            yield linha
                    # Rede de segurança: um evento perdido aparece no máximo 30 s depois
                    if time.monotonic() - ultima_verificacao > 30:
                        ultima_verificacao = time.monotonic()
                        for linha in await notificacoes_novas():
                            yield linha
                        chave = await marca_tickets()
                        if chave and visto and chave != visto:
                            yield f"event: tickets\ndata: {json.dumps({'em': time.time()})}\n\n"
                        visto = chave or visto
                else:
                    # Plano B (sem Redis): consulta a base de dados de 3 em 3 s
                    for linha in await notificacoes_novas():
                        yield linha
                    chave = await marca_tickets()
                    if chave and visto is not None and chave != visto:
                        yield f"event: tickets\ndata: {json.dumps({'em': time.time()})}\n\n"
                    visto = chave or visto
                    if int(time.monotonic() - inicio) % 15 < 3:
                        yield ": ping\n\n"
                    await asyncio.sleep(3)
        finally:
            sinais.difusor.sair(fila)

    return StreamingResponse(fluxo(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


# ================================================================ revisão da IA
SQL_REVISAO = """
SELECT t.id, t.assunto, t.descricao, t.estado, t.urgencia, t.confianca_ia, t.criado_em,
       t.departamento_id, d.nome AS departamento_nome, u.nome AS autor_nome,
       (SELECT m.conteudo FROM mensagens m WHERE m.ticket_id = t.id AND m.tipo = 'sistema'
         AND m.conteudo LIKE 'IA (inst%' ORDER BY m.id LIMIT 1) AS triagem
FROM tickets t
JOIN utilizadores u ON u.id = t.utilizador_id
LEFT JOIN departamentos d ON d.id = t.departamento_id
WHERE t.origem_triagem = 'ia' AND t.confianca_ia < :lim
  AND NOT EXISTS (SELECT 1 FROM revisoes_ia r WHERE r.ticket_id = t.id)
"""


@app.get("/ia/revisao")
def revisao_ia(u=Depends(exigir_papel(*EQUIPA))):
    """Classificações da IA com pouca confiança, à espera de confirmação ou correção."""
    sql, p = SQL_REVISAO, {"lim": LIMIAR_REVISAO}
    if u["papel"] == "agente":
        sql += " AND (t.departamento_id = :dep OR t.departamento_id IS NULL)"
        p["dep"] = _dep_agente(u["id"])
    pendentes = db.ler(sql + " ORDER BY t.confianca_ia, t.id DESC LIMIT 100", **p)
    totais = db.ler_um("SELECT COUNT(*) AS revistos, COALESCE(SUM(decisao = 'corrigido'), 0) AS corrigidos "
                       "FROM revisoes_ia") or {"revistos": 0, "corrigidos": 0}
    return {"pendentes": pendentes, "limiar": LIMIAR_REVISAO,
            "revistos": int(totais["revistos"]), "corrigidos": int(totais["corrigidos"])}


@app.post("/ia/revisao/{tid}")
def rever_classificacao(tid: int, dados: Revisao, request: Request, u=Depends(exigir_papel(*EQUIPA))):
    t = _detalhe(tid)
    if t is None or not _pode_ver(u, t):
        raise HTTPException(404, "Pedido não encontrado.")
    if db.ler_um("SELECT 1 AS x FROM revisoes_ia WHERE ticket_id = :t", t=tid):
        raise HTTPException(409, "Esta classificação já foi revista.")
    original_dep, original_urg = t["departamento_id"], t["urgencia"]
    if dados.decisao == "corrigido":
        alteracoes = {}
        if dados.departamento_id and dados.departamento_id != original_dep:
            alteracoes["departamento_id"] = dados.departamento_id
        if dados.urgencia and dados.urgencia != original_urg:
            alteracoes["urgencia"] = dados.urgencia
        if not alteracoes:
            raise HTTPException(422, "Escolha a categoria ou a prioridade corretas.")
        gerir_ticket(tid, AlteraTicket(**alteracoes), request, u)
    with db.transacao() as conn:
        try:
            executar(conn, "INSERT INTO revisoes_ia (ticket_id, revisto_por, decisao, departamento_ia, urgencia_ia, "
                           "departamento_correto, urgencia_correta) VALUES (:t, :u, :d, :dia, :uia, :dc, :uc)",
                     t=tid, u=u["id"], d=dados.decisao, dia=original_dep, uia=original_urg,
                     dc=dados.departamento_id or original_dep, uc=dados.urgencia or original_urg)
        except IntegrityError:
            raise HTTPException(409, "Esta classificação já foi revista.")
        if dados.decisao == "confirmado":
            _msg(conn, tid, "sistema", f"Classificação da IA confirmada por {u['nome']}.")
        auditar(request, u["id"], f"ia_{dados.decisao}", f"ticket {tid}", conn)
    return {"ok": True}


@app.get("/ia/revisao/exportar")
def exportar_revisoes(u=Depends(exigir_papel("admin"))):
    """Exemplos revistos por pessoas, no formato de ai-service/dados/tickets_treino.csv
    (texto, departamento, urgencia). Acrescentam-se ao ficheiro e o modelo volta a ser
    treinado no próximo build do serviço de IA."""
    linhas = db.ler("""
        SELECT t.assunto, t.descricao, d.codigo AS departamento,
               COALESCE(r.urgencia_correta, t.urgencia, 'media') AS urgencia
        FROM revisoes_ia r JOIN tickets t ON t.id = r.ticket_id
        JOIN departamentos d ON d.id = COALESCE(r.departamento_correto, t.departamento_id)
        ORDER BY r.criado_em""")
    saida = io.StringIO()
    escritor = csv.writer(saida, lineterminator="\n")
    escritor.writerow(["texto", "departamento", "urgencia"])
    for x in linhas:
        texto = " ".join(f"{x['assunto']}. {x['descricao']}".split())
        escritor.writerow([texto, x["departamento"], x["urgencia"]])
    return Response(saida.getvalue(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": 'attachment; filename="revisoes_ia.csv"'})


# ================================================================ respostas-modelo
@app.get("/respostas-modelo")
def listar_respostas(u=Depends(exigir_papel(*EQUIPA))):
    return sinais.em_cache("respostas", 300, lambda: db.ler("SELECT r.id, r.titulo, r.conteudo, r.departamento_id, d.nome AS departamento_nome, "
                  "r.criado_por, r.atualizado_em FROM respostas_modelo r "
                  "LEFT JOIN departamentos d ON d.id = r.departamento_id ORDER BY r.titulo"))


@app.post("/respostas-modelo", status_code=201)
def criar_resposta(dados: RespostaModelo, request: Request, u=Depends(exigir_papel(*EQUIPA))):
    with db.transacao() as conn:
        if dados.departamento_id is not None:
            _categoria_ativa(dados.departamento_id, conn)
        r = executar(conn, "INSERT INTO respostas_modelo (titulo, conteudo, departamento_id, criado_por) "
                           "VALUES (:t, :c, :d, :u)", t=dados.titulo.strip(), c=dados.conteudo.strip(),
                     d=dados.departamento_id, u=u["id"])
        auditar(request, u["id"], "resposta_modelo_criada", f"resposta {r.lastrowid}", conn)
    return {"id": r.lastrowid}


@app.put("/respostas-modelo/{rid}")
def alterar_resposta(rid: int, dados: RespostaModelo, request: Request, u=Depends(exigir_papel(*EQUIPA))):
    with db.transacao() as conn:
        if dados.departamento_id is not None:
            _categoria_ativa(dados.departamento_id, conn)
        r = executar(conn, "UPDATE respostas_modelo SET titulo = :t, conteudo = :c, departamento_id = :d "
                           "WHERE id = :r", t=dados.titulo.strip(), c=dados.conteudo.strip(),
                     d=dados.departamento_id, r=rid)
        if r.rowcount == 0 and executar(conn, "SELECT 1 FROM respostas_modelo WHERE id = :r",
                                        r=rid).first() is None:
            raise HTTPException(404, "Resposta-modelo não encontrada.")
        auditar(request, u["id"], "resposta_modelo_alterada", f"resposta {rid}", conn)
    return {"ok": True}


@app.delete("/respostas-modelo/{rid}")
def apagar_resposta(rid: int, request: Request, u=Depends(exigir_papel(*EQUIPA))):
    with db.transacao() as conn:
        r = executar(conn, "SELECT criado_por FROM respostas_modelo WHERE id = :r", r=rid).first()
        if r is None:
            raise HTTPException(404, "Resposta-modelo não encontrada.")
        if u["papel"] != "admin" and r[0] != u["id"]:
            raise HTTPException(403, "Só quem criou a resposta-modelo (ou um administrador) a pode apagar.")
        executar(conn, "DELETE FROM respostas_modelo WHERE id = :r", r=rid)
        auditar(request, u["id"], "resposta_modelo_apagada", f"resposta {rid}", conn)
    return {"ok": True}


# ================================================================ painel com gráficos
SQL_RESPONDIDO_IA = ("EXISTS (SELECT 1 FROM mensagens m WHERE m.ticket_id = t.id AND m.tipo = 'ia' "
                     "AND m.conteudo LIKE 'Com base no artigo%')")


def _numero(v, casas=None):
    if v is None:
        return None
    return round(float(v), casas) if casas is not None else int(v)


@app.get("/estatisticas/painel")
def painel(dias: int = Query(14, ge=7, le=90), u=Depends(exigir_papel("admin"))):
    """Indicadores dos últimos N dias, comparados com os N dias anteriores."""
    por_dia = {str(r["dia"]): r for r in db.ler(
        f"SELECT DATE(t.criado_em) AS dia, COUNT(*) AS total, SUM({SQL_RESPONDIDO_IA}) AS ia "
        f"FROM tickets t WHERE t.criado_em >= CURDATE() - INTERVAL :d DAY GROUP BY dia", d=dias - 1)}
    hoje = date.today()
    serie = []
    for i in range(dias - 1, -1, -1):
        dia = str(hoje - timedelta(days=i))
        r = por_dia.get(dia, {})
        serie.append({"dia": dia, "total": _numero(r.get("total")) or 0, "ia": _numero(r.get("ia")) or 0})

    def periodo(de, ate):
        r = db.ler_um(f"""
            SELECT COUNT(*) AS recebidos, COALESCE(SUM({SQL_RESPONDIDO_IA}), 0) AS ia,
                   COALESCE(SUM(t.feedback_ia = 'sim'), 0) AS feedback_sim,
                   COALESCE(SUM(t.feedback_ia IS NOT NULL), 0) AS feedback_total,
                   AVG((SELECT TIMESTAMPDIFF(MINUTE, t.criado_em, MIN(m.criado_em)) FROM mensagens m
                        WHERE m.ticket_id = t.id AND m.tipo = 'agente')) AS resposta_min
            FROM tickets t
            WHERE t.criado_em >= CURDATE() - INTERVAL :de DAY AND t.criado_em < CURDATE() - INTERVAL :ate DAY""",
                      de=de, ate=ate) or {}
        recebidos = _numero(r.get("recebidos")) or 0
        fb = _numero(r.get("feedback_total")) or 0
        return {
            "recebidos": recebidos,
            "resolvidos_ia_pct": round(100 * (_numero(r.get("ia")) or 0) / recebidos) if recebidos else None,
            "satisfacao_pct": round(100 * (_numero(r.get("feedback_sim")) or 0) / fb) if fb else None,
            "feedbacks": fb,
            "resposta_min": _numero(r.get("resposta_min"), 0),
        }

    por_categoria = db.ler("""
        SELECT COALESCE(d.nome, 'Por triar') AS nome, COUNT(*) AS total FROM tickets t
        LEFT JOIN departamentos d ON d.id = t.departamento_id
        WHERE t.criado_em >= CURDATE() - INTERVAL :d DAY GROUP BY nome ORDER BY total DESC""", d=dias - 1)
    return {
        "dias": dias,
        "atual": periodo(dias - 1, -1),
        "anterior": periodo(2 * dias - 1, dias - 1),
        "por_dia": serie,
        "por_categoria": [{"nome": c["nome"], "total": int(c["total"])} for c in por_categoria],
    }


# ================================================================ auditoria
SQL_AUDITORIA = """
SELECT a.id, a.criado_em, a.acao, a.detalhe, a.ip, a.no_backend,
       a.utilizador_id, x.nome AS utilizador_nome
FROM auditoria a LEFT JOIN utilizadores x ON x.id = a.utilizador_id
"""


def _filtro_auditoria(q, acao):
    where, p = [], {}
    if q and q.strip():
        where.append("(a.detalhe LIKE :q OR x.nome LIKE :q OR a.ip LIKE :q)")
        p["q"] = f"%{q.strip()[:100]}%"
    if acao:
        where.append("a.acao = :acao")
        p["acao"] = acao[:50]
    return (" WHERE " + " AND ".join(where) if where else ""), p


@app.get("/auditoria")
def ver_auditoria(q: str = "", acao: str = "", limite: int = Query(POR_PAGINA, ge=1, le=100),
                  desde: int = Query(0, ge=0), u=Depends(exigir_papel("admin"))):
    where, p = _filtro_auditoria(q, acao)
    return _pagina(db.ler(SQL_AUDITORIA + where + f" ORDER BY a.id DESC LIMIT {limite + 1} OFFSET {desde}", **p),
                   limite)


@app.get("/auditoria/acoes")
def acoes_auditoria(u=Depends(exigir_papel("admin"))):
    return [r["acao"] for r in db.ler("SELECT DISTINCT acao FROM auditoria ORDER BY acao")]


@app.get("/auditoria.csv")
def exportar_auditoria(request: Request, q: str = "", acao: str = "", u=Depends(exigir_papel("admin"))):
    where, p = _filtro_auditoria(q, acao)
    linhas = db.ler(SQL_AUDITORIA + where + " ORDER BY a.id DESC LIMIT 10000", **p)
    saida = io.StringIO()
    escritor = csv.writer(saida, delimiter=";", lineterminator="\r\n")   # ";" abre bem no Excel em PT
    escritor.writerow(["Data", "Ação", "Utilizador", "Detalhe", "IP", "Backend"])
    for r in linhas:
        escritor.writerow([r["criado_em"], r["acao"], r["utilizador_nome"] or "", r["detalhe"] or "",
                           r["ip"] or "", r["no_backend"] or ""])
    auditar(request, u["id"], "auditoria_exportada", f"{len(linhas)} registos")
    return Response("\ufeff" + saida.getvalue(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": 'attachment; filename="auditoria.csv"'})


# ================================================================ sistema (administração da infraestrutura)
SERVICOS_SISTEMA = ("nginx1", "nginx2", "frontend1", "frontend2", "backend1", "backend2", "ai1", "ai2", "redis", "db1", "db2")


def _controlador(caminho, metodo="GET"):
    """Pedido ao serviço controlador (o único com acesso ao Docker). Devolve None se estiver em baixo."""
    if not CONTROLADOR_URL:
        return None
    token = hmac.new(JWT_SECRET.encode(), b"sinapse-controlador", hashlib.sha256).hexdigest()
    pedido = urllib.request.Request(CONTROLADOR_URL + caminho, method=metodo, data=b"" if metodo == "POST" else None,
                                    headers={"X-Controlador-Token": token})
    try:
        with urllib.request.urlopen(pedido, timeout=3) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as erro:
        try:
            detalhe = json.loads(erro.read()).get("detail")
        except (ValueError, AttributeError):
            detalhe = None
        raise HTTPException(erro.code, detalhe or "O controlador recusou o pedido.")
    except (urllib.error.URLError, OSError, TimeoutError, ValueError):
        return None


@app.get("/sistema")
def estado_sistema(u=Depends(exigir_papel("admin"))):
    """Estado de cada peça da arquitetura, para o diagrama ao vivo da administração."""
    containers = _controlador("/containers")
    return {
        "metricas": {"api": sinais.metricas("api", ["1", "2"]), "ia": sinais.metricas("ia", ["1", "2"])},
        "ambiente": AMBIENTE,
        "acoes": sorted(ACOES_PRODUCAO) if PRODUCAO else ["desligar", "ligar", "pausar", "reiniciar", "retomar"],
        "redis": sinais.estado(),
        "no_backend": NODE_ID,
        "db_primary": db.estado(db.primaria),
        "db_replica": db.estado(db.replica),
        "ia": ia.estado(),
        "containers": containers,
        "controlador": "ok" if containers is not None else "indisponivel",
    }


ACOES_PRODUCAO = {"reiniciar"}


@app.post("/sistema/containers/{servico}/{acao}")
def acao_container(servico: str, acao: Literal["reiniciar", "ligar", "desligar", "pausar", "retomar"],
                   dados: ConfirmarAcao, request: Request, u=Depends(exigir_papel("admin"))):
    """Cada ação pede o código da verificação em dois passos (ou a password, a quem não a tem ativa).
    Em produção só se pode reiniciar."""
    if servico not in SERVICOS_SISTEMA:
        raise HTTPException(404, "Serviço desconhecido.")
    if PRODUCAO and acao not in ACOES_PRODUCAO:
        raise HTTPException(403, "Em produção, a interface só permite reiniciar serviços.")
    if not _confirmar(request, u["id"], dados, f"container_{acao} {servico}"):
        raise HTTPException(400, "Código da verificação em dois passos incorreto." if dados.codigo
                            else "Password incorreta.")
    # Regista antes de agir: depois de desligar a db1 a auditoria já não pode ser gravada.
    auditar(request, u["id"], f"container_{acao}", servico)
    r = _controlador(f"/containers/{servico}/{acao}", "POST")
    if r is None:
        raise HTTPException(503, "O controlador dos containers está indisponível.")
    return r
