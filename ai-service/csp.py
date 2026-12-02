"""Atribuicao de tickets a agentes como Problema de Satisfacao de Restricoes (CSP).

Formulacao
----------
Variaveis:  um X_i por ticket da fila.
Dominios:   D_i = { agentes a  :  a.departamento = ticket_i.departamento
                                  e a.disponivel
                                  e a.hora_inicio <= agora < a.hora_fim }  ∪ { sem agente }
Restricao:  para cada agente a,  a.ativos + |{ i : X_i = a }| <= a.max   (capacidade)
Objetivo:   1) maximizar os tickets atribuidos, pesados pela urgencia (alta=3, media=2, baixa=1);
            2) em empate, equilibrar a carga (minimizar a soma dos quadrados da ocupacao).

Algoritmo
---------
Procura em profundidade com retrocesso (backtracking), com:
  - MRV (Minimum Remaining Values): escolhe primeiro o ticket com menos agentes possiveis;
    em empate, o mais urgente;
  - ordenacao de valores: experimenta primeiro o agente menos ocupado;
  - forward checking: quando um agente fica cheio, sai do dominio dos tickets por atribuir;
  - branch and bound: corta ramos que, mesmo no melhor caso, nao batem a melhor solucao.
Para nao bloquear o pedido, para ao fim de LIMITE_NOS nos ou LIMITE_TEMPO segundos e
devolve a melhor solucao encontrada (indicando que pode nao ser otima).
"""
import time

PESO_URGENCIA = {"alta": 3, "media": 2, "baixa": 1}
LIMITE_NOS = 50_000
LIMITE_TEMPO = 1.5


def _minutos(hhmm):
    h, m = str(hhmm)[:5].split(":")
    return int(h) * 60 + int(m)


def em_horario(agente, agora_min):
    inicio, fim = _minutos(agente["hora_inicio"]), _minutos(agente["hora_fim"])
    if inicio <= fim:
        return inicio <= agora_min < fim
    return agora_min >= inicio or agora_min < fim          # turno que passa da meia-noite


def resolver(tickets, agentes, agora_min):
    inicio = time.perf_counter()
    peso = {t["id"]: PESO_URGENCIA.get(t.get("urgencia") or "media", 2) for t in tickets}
    capacidade = {a["id"]: max(0, a["max"] - a["ativos"]) for a in agentes}
    carga = {a["id"]: a["ativos"] for a in agentes}
    maximo = {a["id"]: max(1, a["max"]) for a in agentes}

    # ---- dominios iniciais e motivo quando ficam vazios
    dominios, motivos = {}, {}
    for t in tickets:
        do_dep = [a for a in agentes if a["departamento_id"] == t.get("departamento_id")]
        possiveis = [a for a in do_dep if a["disponivel"] and em_horario(a, agora_min)]
        com_espaco = [a["id"] for a in possiveis if capacidade[a["id"]] > 0]
        dominios[t["id"]] = com_espaco
        if not t.get("departamento_id"):
            motivos[t["id"]] = "Departamento por definir."
        elif not do_dep:
            motivos[t["id"]] = "Nao ha agentes neste departamento."
        elif not possiveis:
            motivos[t["id"]] = "Nenhum agente do departamento esta disponivel neste horario."
        elif not com_espaco:
            motivos[t["id"]] = "Todos os agentes disponiveis atingiram a carga maxima."

    melhor = {"valor": (-1, 0.0), "solucao": {}}
    estado = {"nos": 0, "completo": True}

    def equilibrio():
        return -sum((carga[a] / maximo[a]) ** 2 for a in carga)

    def procurar(por_atribuir, solucao, peso_atual):
        estado["nos"] += 1
        if estado["nos"] > LIMITE_NOS or time.perf_counter() - inicio > LIMITE_TEMPO:
            estado["completo"] = False
            return

        # Limite otimista (branch and bound): todos os restantes com dominio nao vazio atribuidos.
        otimista = peso_atual + sum(peso[i] for i in por_atribuir if dominios[i])
        if otimista < melhor["valor"][0]:
            return

        if not por_atribuir:
            valor = (peso_atual, equilibrio())
            if valor > melhor["valor"]:
                melhor["valor"], melhor["solucao"] = valor, dict(solucao)
            return

        # MRV: menos valores possiveis primeiro; em empate, o mais urgente.
        tid = min(por_atribuir, key=lambda i: (len(dominios[i]), -peso[i]))
        resto = [i for i in por_atribuir if i != tid]

        # Valores: agente menos ocupado primeiro; "sem agente" no fim.
        for agente in sorted(dominios[tid], key=lambda a: (carga[a] + 1) / maximo[a]):
            solucao[tid] = agente
            carga[agente] += 1
            capacidade[agente] -= 1
            # Forward checking: agente cheio sai dos dominios dos restantes.
            removidos = []
            if capacidade[agente] == 0:
                for i in resto:
                    if agente in dominios[i]:
                        dominios[i].remove(agente)
                        removidos.append(i)
            procurar(resto, solucao, peso_atual + peso[tid])
            for i in removidos:
                dominios[i].append(agente)
            capacidade[agente] += 1
            carga[agente] -= 1
            del solucao[tid]
            if not estado["completo"]:
                return

        solucao[tid] = None
        procurar(resto, solucao, peso_atual)
        del solucao[tid]

    procurar([t["id"] for t in tickets], {}, 0)

    atribuicoes = {t["id"]: melhor["solucao"].get(t["id"]) for t in tickets}
    for tid, agente in atribuicoes.items():
        if agente is None and tid not in motivos:
            motivos[tid] = "Sem capacidade suficiente: deu-se prioridade a pedidos mais urgentes."
    return {
        "atribuicoes": atribuicoes,
        "motivos": {tid: m for tid, m in motivos.items() if atribuicoes.get(tid) is None},
        "nos_explorados": estado["nos"],
        "otimo": estado["completo"],
        "tempo_ms": round((time.perf_counter() - inicio) * 1000, 1),
    }
