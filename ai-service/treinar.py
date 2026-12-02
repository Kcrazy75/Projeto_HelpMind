"""Treina e avalia os dois classificadores. Corre durante o build da imagem Docker:
    python treinar.py

1. Avaliacao: validacao cruzada estratificada em 5 partes (o modelo e testado
   sempre com exemplos que nao viu no treino).
2. Treino final com todos os exemplos.
3. Guarda os modelos e as metricas em modelo/ (metricas.json e usado no relatorio
   e devolvido pelo endpoint GET /modelo).
"""
import csv
import json
from datetime import datetime, timezone
from pathlib import Path

import joblib
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix, f1_score
from sklearn.model_selection import StratifiedKFold, cross_val_predict

from classificador import PASTA_MODELO, aplicar_regra_urgencia, criar_pipeline

DADOS = Path(__file__).with_name("dados") / "tickets_treino.csv"


def resumo(nome, rotulos, previstos):
    classes = sorted(set(rotulos))
    exatidao = accuracy_score(rotulos, previstos)
    f1 = f1_score(rotulos, previstos, average="macro")
    matriz = confusion_matrix(rotulos, previstos, labels=classes)
    print(f"\n=== {nome} | exatidao {exatidao:.1%} | F1 macro {f1:.1%}")
    print(classification_report(rotulos, previstos, labels=classes, digits=3, zero_division=0))
    print("Matriz de confusao (linhas = real, colunas = previsto):", classes)
    for classe, linha in zip(classes, matriz):
        print(f"  {classe:>6} {[int(v) for v in linha]}")
    return {
        "exatidao": round(exatidao, 3),
        "f1_macro": round(f1, 3),
        "classes": classes,
        "matriz_confusao": matriz.tolist(),
        "por_classe": {
            c: {k: round(v, 3) for k, v in m.items()}
            for c, m in classification_report(rotulos, previstos, labels=classes,
                                              output_dict=True, zero_division=0).items()
            if c in classes
        },
    }


def main():
    with DADOS.open(encoding="utf-8") as f:
        linhas = list(csv.DictReader(f))
    textos = [l["texto"] for l in linhas]
    validacao = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)

    metricas = {
        "treinado_em": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "exemplos": len(textos),
        "modelo": "TF-IDF (palavras 1-2 + letras 3-5) + Regressao Logistica",
        "validacao": "Validacao cruzada estratificada em 5 partes",
    }
    PASTA_MODELO.mkdir(exist_ok=True)

    for alvo in ("departamento", "urgencia"):
        rotulos = [l[alvo] for l in linhas]
        previstos = cross_val_predict(criar_pipeline(alvo), textos, rotulos, cv=validacao)
        metricas[alvo] = resumo(f"{alvo} (so ML)", rotulos, previstos)
        if alvo == "urgencia":
            hibrido = [aplicar_regra_urgencia(t, p)[0] for t, p in zip(textos, previstos)]
            metricas["urgencia_hibrida"] = resumo("urgencia (ML + regra temporal)", rotulos, hibrido)
        joblib.dump(criar_pipeline(alvo).fit(textos, rotulos), PASTA_MODELO / f"{alvo}.joblib")

    (PASTA_MODELO / "metricas.json").write_text(
        json.dumps(metricas, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\nModelos e metricas guardados em {PASTA_MODELO}/")


if __name__ == "__main__":
    main()
