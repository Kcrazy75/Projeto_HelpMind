"""Triagem por Machine Learning supervisionado.

Dois classificadores, treinados com o mesmo metodo:
  - departamento: IT, FIN (Financeiro) ou ACAD (Servicos Academicos)
  - urgencia: baixa, media ou alta

Modelo: TF-IDF de palavras (1 e 2 palavras seguidas) + TF-IDF de grupos de letras
(3 a 5 letras, tolera erros de escrita como "pasword") + Regressao Logistica.
A Regressao Logistica devolve probabilidades, que usamos como grau de confianca,
e tem um peso por palavra, o que permite explicar cada decisao.

A urgencia e hibrida: o modelo de ML decide, mas sinais temporais explicitos
("hoje", "agora", "amanha", "conta bloqueada") forcam urgencia alta.
"""
import re
from pathlib import Path

import joblib
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import FeatureUnion, Pipeline

from texto import normalizar, para_departamento, para_urgencia

PASTA_MODELO = Path(__file__).with_name("modelo")

REGRA_URGENTE = re.compile(
    r"\b(hoje|agora|amanha|urgente|urgencia|daqui a|ja comeca|comeca ja|a decorrer|"
    r"foi abaixo|em baixo|bloquead\w*|suspens\w*|entrou na minha conta|suspeito)\b"
)


def criar_pipeline(alvo):
    preparar = para_departamento if alvo == "departamento" else para_urgencia
    return Pipeline([
        ("tfidf", FeatureUnion([
            ("palavras", TfidfVectorizer(preprocessor=preparar, ngram_range=(1, 2),
                                         sublinear_tf=True)),
            ("letras", TfidfVectorizer(preprocessor=preparar, analyzer="char_wb",
                                       ngram_range=(3, 5), sublinear_tf=True)),
        ])),
        ("modelo", LogisticRegression(C=1, max_iter=3000, class_weight="balanced")),
    ])


def aplicar_regra_urgencia(texto, urgencia_ml):
    if REGRA_URGENTE.search(normalizar(texto)):
        return "alta", True
    return urgencia_ml, False


def explicar(pipeline, texto, classe, n=5):
    """Palavras do texto que mais contribuiram para a classe escolhida
    (usa so a parte das palavras, que e legivel)."""
    vetor_palavras = pipeline.named_steps["tfidf"].transformer_list[0][1]
    modelo = pipeline.named_steps["modelo"]
    x = vetor_palavras.transform([texto])
    if x.nnz == 0:
        return []
    linha = list(modelo.classes_).index(classe)
    pesos = modelo.coef_[linha][: len(vetor_palavras.vocabulary_)]
    termos = vetor_palavras.get_feature_names_out()
    contributos = [(termos[i], x[0, i] * pesos[i]) for i in x.nonzero()[1] if len(termos[i]) >= 3]
    contributos = sorted((c for c in contributos if c[1] > 0), key=lambda c: c[1], reverse=True)
    return [termo for termo, _ in contributos[:n]]


class Classificador:
    def __init__(self, pasta=PASTA_MODELO):
        self.departamento = joblib.load(pasta / "departamento.joblib")
        self.urgencia = joblib.load(pasta / "urgencia.joblib")

    @staticmethod
    def _prever(pipeline, texto):
        probabilidades = pipeline.predict_proba([texto])[0]
        i = int(np.argmax(probabilidades))
        return str(pipeline.classes_[i]), float(probabilidades[i]), {
            str(c): round(float(p), 3) for c, p in zip(pipeline.classes_, probabilidades)
        }

    def classificar(self, texto):
        dep, conf_dep, prob_dep = self._prever(self.departamento, texto)
        urg_ml, conf_urg, _ = self._prever(self.urgencia, texto)
        urg, por_regra = aplicar_regra_urgencia(texto, urg_ml)
        return {
            "departamento": dep,
            "confianca": round(conf_dep, 3),
            "probabilidades": prob_dep,
            "urgencia": urg,
            "urgencia_por_regra": por_regra,
            "confianca_urgencia": round(conf_urg, 3),
            "palavras_chave": explicar(self.departamento, texto, dep),
        }
