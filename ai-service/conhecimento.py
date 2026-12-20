"""Resposta autonoma: procura o artigo da base de conhecimento mais parecido com o pedido.

e a parte de "Retrieval" de um sistema RAG: em vez de gerar texto com um LLM,
devolve o conteúdo do artigo encontrado, que foi escrito e validado por pessoas.
A semelhanca e a similaridade do cosseno entre vetores TF-IDF.

Os artigos vem da base de dados (replica, com a primaria como alternativa) e ficam
em memoria. Sao recarregados a cada RECARREGAR segundos, por isso um artigo novo
criado na interface passa a ser usado sem reiniciar o servico. Se a base de dados
estiver em baixo, continua a usar a última copia carregada.
"""
import logging
import os
import threading
import time

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
from sqlalchemy import create_engine, text

from texto import para_departamento

log = logging.getLogger("conhecimento")
RECARREGAR = 60

SQL_ARTIGOS = """
SELECT a.id, a.titulo, a.conteudo, a.palavras_chave, d.codigo AS departamento
FROM artigos a JOIN departamentos d ON d.id = a.departamento_id
"""


class BaseConhecimento:
    def __init__(self, urls=None, artigos=None):
        self._engines = [create_engine(u, pool_pre_ping=True, connect_args={"connect_timeout": 2})
                         for u in (urls or []) if u]
        self._lock = threading.Lock()
        self._carregado_em = 0.0
        self.estado = "vazia"
        self.artigos = []
        self._vetorizador = None
        self._matriz = None
        if artigos is not None:          # usado nos testes, sem base de dados
            self._indexar(artigos)
            self.estado = "ok"
            self._carregado_em = float("inf")

    def _indexar(self, artigos):
        documentos = [f"{a['titulo']} {a['titulo']} {a['palavras_chave']} {a['conteudo']}"
                      for a in artigos]
        vetorizador = TfidfVectorizer(preprocessor=para_departamento, ngram_range=(1, 2),
                                      sublinear_tf=True)
        matriz = vetorizador.fit_transform(documentos) if documentos else None
        self.artigos, self._vetorizador, self._matriz = artigos, vetorizador, matriz

    def _carregar(self):
        for engine in self._engines:
            try:
                with engine.connect() as conn:
                    artigos = [dict(r._mapping) for r in conn.execute(text(SQL_ARTIGOS))]
                self._indexar(artigos)
                self.estado = "ok"
                return
            except Exception as erro:       # tenta a proxima base de dados
                log.warning("Nao foi possivel ler os artigos: %s", erro)
        self.estado = "cache" if self.artigos else "indisponivel"

    def atualizar(self):
        with self._lock:
            intervalo = RECARREGAR if self.estado == "ok" else 10
            if time.time() - self._carregado_em >= intervalo:
                self._carregado_em = time.time()
                self._carregar()

    def procurar(self, consulta):
        """Devolve (artigo, similaridade) do artigo mais parecido, ou (None, 0)."""
        self.atualizar()
        if not self.artigos or self._matriz is None:
            return None, 0.0
        vetor = self._vetorizador.transform([consulta])
        if vetor.nnz == 0:
            return None, 0.0
        semelhancas = cosine_similarity(vetor, self._matriz)[0]
        i = int(semelhancas.argmax())
        return self.artigos[i], float(semelhancas[i])

    def sugerir(self, consulta, n=3, minimo=0.08):
        """Os n artigos mais parecidos com o texto (para sugerir enquanto se escreve)."""
        self.atualizar()
        if not self.artigos or self._matriz is None:
            return []
        vetor = self._vetorizador.transform([consulta])
        if vetor.nnz == 0:
            return []
        semelhancas = cosine_similarity(vetor, self._matriz)[0]
        ordem = semelhancas.argsort()[::-1][:n]
        return [(self.artigos[int(i)], float(semelhancas[i])) for i in ordem if semelhancas[i] >= minimo]


def urls_da_bd():
    return [os.getenv("DB_REPLICA_URL"), os.getenv("DB_PRIMARY_URL")]
