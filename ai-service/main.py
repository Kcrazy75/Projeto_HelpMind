"""Sinapse - servico de IA (corre em 2 instancias: ai1 e ai2).

POST /triar     Classifica um pedido (ML) e procura uma resposta na base de conhecimento.
POST /atribuir  Atribui tickets a agentes resolvendo um CSP.
POST /sugerir   Artigos da base de conhecimento parecidos com um texto (enquanto se escreve).
GET  /modelo    Metricas de avaliacao do modelo (para o relatorio).
GET  /health    Estado do servico.

Nao guarda estado entre pedidos (o modelo e so de leitura), por isso as duas
instancias sao equivalentes e o backend pode usar qualquer uma.
"""
import json
import os
from datetime import datetime
from typing import List, Literal, Optional
from zoneinfo import ZoneInfo

from fastapi import FastAPI
from pydantic import BaseModel, Field

from classificador import PASTA_MODELO, Classificador
from conhecimento import BaseConhecimento, urls_da_bd
from csp import resolver

INSTANCIA = os.getenv("INSTANCIA", "?")
LIMIAR_SIMILARIDADE = float(os.getenv("LIMIAR_SIMILARIDADE", "0.25"))
FUSO = ZoneInfo(os.getenv("FUSO_HORARIO", "Europe/Lisbon"))

app = FastAPI(title="Sinapse - Servico de IA")
classificador = Classificador()
base = BaseConhecimento(urls=urls_da_bd())
METRICAS = json.loads((PASTA_MODELO / "metricas.json").read_text(encoding="utf-8"))


class Pedido(BaseModel):
    assunto: str = Field(max_length=200)
    descricao: str = Field(max_length=5000)


class Consulta(BaseModel):
    texto: str = Field(max_length=500)
    n: int = Field(default=3, ge=1, le=10)


class TicketCSP(BaseModel):
    id: int
    departamento_id: Optional[int] = None
    urgencia: Optional[Literal["baixa", "media", "alta"]] = None


class AgenteCSP(BaseModel):
    id: int
    departamento_id: int
    ativos: int = Field(ge=0)
    max: int = Field(ge=0)
    hora_inicio: str = Field(pattern=r"^\d{2}:\d{2}")
    hora_fim: str = Field(pattern=r"^\d{2}:\d{2}")
    disponivel: bool


class PedidoAtribuicao(BaseModel):
    tickets: List[TicketCSP] = Field(max_length=200)
    agentes: List[AgenteCSP] = Field(max_length=200)


@app.get("/vivo")
def vivo():
    """Verificação de vida para o Docker (leve: não recarrega a base de conhecimento)."""
    return {"ok": True}


@app.get("/health")
def health():
    base.atualizar()
    return {"status": "ok", "instancia": INSTANCIA,
            "base_conhecimento": base.estado, "artigos": len(base.artigos)}


@app.get("/modelo")
def modelo():
    return METRICAS


@app.post("/triar")
def triar(pedido: Pedido):
    texto = f"{pedido.assunto}. {pedido.descricao}"
    resultado = classificador.classificar(texto)
    resultado["instancia"] = INSTANCIA

    # Resposta autonoma so se o artigo for muito parecido E do mesmo departamento
    # que o classificador escolheu (as duas tecnicas tem de concordar).
    artigo, semelhanca = base.procurar(texto)
    resultado["similaridade"] = round(semelhanca, 3)
    resultado["artigo_id"] = artigo["id"] if artigo else None
    resultado["artigo_titulo"] = artigo["titulo"] if artigo else None
    concorda = artigo is not None and artigo["departamento"] == resultado["departamento"]
    resultado["resposta"] = (artigo["conteudo"]
                             if concorda and semelhanca >= LIMIAR_SIMILARIDADE else None)
    return resultado


@app.post("/sugerir")
def sugerir(consulta: Consulta):
    return [{"id": a["id"], "titulo": a["titulo"], "departamento": a["departamento"],
             "resumo": a["conteudo"][:160], "similaridade": round(s, 3)}
            for a, s in base.sugerir(consulta.texto, consulta.n)]


@app.post("/atribuir")
def atribuir(pedido: PedidoAtribuicao):
    agora = datetime.now(FUSO)
    resultado = resolver([t.model_dump() for t in pedido.tickets],
                         [a.model_dump() for a in pedido.agentes],
                         agora.hour * 60 + agora.minute)
    resultado["hora"] = agora.strftime("%H:%M")
    resultado["instancia"] = INSTANCIA
    # JSON so aceita texto como chave
    resultado["atribuicoes"] = {str(k): v for k, v in resultado["atribuicoes"].items()}
    resultado["motivos"] = {str(k): v for k, v in resultado["motivos"].items()}
    return resultado
