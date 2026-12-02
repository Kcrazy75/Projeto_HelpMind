# Servico de IA do Help Mind

Microservico Python (FastAPI) que corre em **2 instancias** (`ai1` e `ai2`). Junta tres tecnicas, duas delas dos topicos lecionados na UC de Inteligencia Artificial:

| Funcao | Tecnica | Ficheiro |
|---|---|---|
| Triagem: departamento e urgencia | **Machine Learning supervisionado** (TF-IDF + Regressao Logistica) | `classificador.py`, `treinar.py` |
| Resposta autonoma | Recuperacao de informacao (similaridade do cosseno sobre a base de conhecimento) | `conhecimento.py` |
| Atribuicao de agentes | **Problema de Satisfacao de Restricoes (CSP)** com backtracking | `csp.py` |

## Fluxo de um pedido

```mermaid
flowchart LR
    U[Estudante cria pedido] --> B[Backend]
    B -->|POST /triar| T{ML: departamento,<br>urgencia, confianca}
    T --> K{Artigo parecido<br>e do mesmo departamento?}
    K -->|sim, confianca >= 0.5<br>e semelhanca >= 0.25| R[IA responde sozinha<br>estado: resolvido_ia]
    K -->|nao| C[POST /atribuir<br>CSP escolhe o agente]
    C -->|agente encontrado| A[estado: atribuido]
    C -->|sem agente| F[estado: aberto, fila]
    B -.->|ai1 e ai2 em baixo| F
```

## 1. Triagem por Machine Learning

- **Dados:** `dados/tickets_treino.csv`, com 139 pedidos escritos em portugues de Portugal, rotulados com departamento (IT, FIN, ACAD) e urgencia (baixa, media, alta). Sao dados sinteticos criados para o prototipo. Com pedidos reais anonimizados o modelo melhora.
- **Pre-processamento:** minúsculas, sem acentos, sem palavras vazias (`texto.py`). Para a urgencia mantem-se as interrogativas ("como", "onde") e marca-se o "?", porque indicam pedidos de informacao.
- **Modelo:** TF-IDF de palavras (1 e 2 palavras seguidas) mais TF-IDF de grupos de 3 a 5 letras (tolera erros como "pasword"), seguido de Regressao Logistica. A probabilidade da classe escolhida e a **confianca**.
- **Urgencia hibrida:** o ML decide, mas sinais temporais explicitos ("hoje", "amanha", "agora", "conta bloqueada") forcam urgencia alta. Com poucos exemplos, o modelo sozinho aprende mal estes sinais.
- **Explicabilidade:** cada ticket regista as palavras que mais pesaram na decisao (peso do modelo × valor TF-IDF).
- **Avaliacao:** validacao cruzada estratificada em 5 partes, ou seja, cada pedido e classificado por um modelo que nao o viu no treino. O modelo e treinado no `docker build`, e as metricas ficam em `modelo/metricas.json`, visiveis no painel do administrador.

| Alvo | Exatidao | F1 macro |
|---|---|---|
| Departamento | 85,6% | 85,9% |
| Urgencia (so ML) | 59,7% | 56,8% |
| Urgencia (ML + regra temporal) | 66,2% | 65,8% |

A urgencia e mais dificil porque e subjetiva: o mesmo problema pode ser urgente ou nao, conforme o contexto. Por isso o administrador pode corrigir a triagem manualmente, e essa correcao fica registada (`origem_triagem = manual`).

## 2. Resposta autonoma

Os artigos da tabela `artigos` sao indexados com TF-IDF. O pedido e comparado com todos os artigos pela similaridade do cosseno. A IA so responde sozinha quando **as duas tecnicas concordam**:
1. o artigo mais parecido tem semelhanca ≥ `LIMIAR_SIMILARIDADE` (0,25);
2. o artigo e do mesmo departamento que o classificador escolheu;
3. a confianca do classificador e ≥ `LIMIAR_CONFIANCA` (0,5, definido no backend).

A resposta e o texto do artigo, escrito e validado por pessoas. Nao ha texto gerado, por isso a IA nao inventa informacao. O utilizador pode sempre carregar em "Falar com um humano".

Os artigos sao relidos da base de dados a cada 60 segundos: um artigo criado na interface passa a ser usado sem reiniciar nada. Se a base de dados falhar, o servico continua com a última copia em memoria.

## 3. Atribuicao de agentes (CSP)

- **Variaveis:** um por ticket da fila.
- **Dominio:** os agentes do mesmo departamento, disponiveis e dentro do horario naquele momento, mais o valor "sem agente".
- **Restricao:** os tickets ativos de cada agente nunca passam o maximo dele.
- **Objetivo:** 1) atribuir o maximo de tickets, pesados pela urgencia (alta = 3, media = 2, baixa = 1); 2) em empate, equilibrar a carga (minimizar a soma dos quadrados da ocupacao).
- **Algoritmo:** backtracking com **MRV** (primeiro o ticket com menos agentes possiveis; em empate, o mais urgente), ordenacao de valores (primeiro o agente menos ocupado), **forward checking** (um agente cheio sai dos dominios dos restantes) e **branch and bound**. Para ao fim de 50 000 nos ou 1,5 s e devolve a melhor solucao encontrada, indicando se e otima.

e usado em dois sitios: quando um ticket e criado ou escalado (1 variavel), e no botao **"Distribuir a fila com IA (CSP)"** do painel do administrador (todos os tickets da fila de uma vez).

Exemplo verificado: com uma vaga so de IT às 10h, e um ticket de urgencia baixa e outro alta na fila, o CSP atribui o de urgencia alta. Às 15h, com um segundo agente em turno, distribui os dois pelo agente menos ocupado.

## Tolerancia a faltas

| Falha | O que acontece |
|---|---|
| `ai1` em baixo | O backend passa para a `ai2` (failover). A `ai1` fica 30 s em pausa (circuit breaker) para nao se esperar pelo timeout |
| `ai1` e `ai2` em baixo | O ticket e gravado na mesma e vai para a fila humana (`origem_triagem = fallback`). Nenhum pedido se perde |
| Base de dados em baixo | A IA continua a classificar e usa a última copia dos artigos |

O servico nao guarda estado entre pedidos, e as duas instancias usam a mesma imagem (o mesmo modelo treinado). Por isso qualquer uma pode responder a qualquer pedido.

## Endpoints

| Metodo | Caminho | Funcao |
|---|---|---|
| POST | `/triar` | `{assunto, descricao}` → departamento, urgencia, confianca, palavras determinantes, resposta (ou `null`) |
| POST | `/atribuir` | `{tickets, agentes}` → atribuicoes, motivos, nos explorados, se e otima |
| GET | `/modelo` | Metricas de avaliacao |
| GET | `/health` | Estado do servico e da base de conhecimento |

## Trabalho futuro

- Treinar com pedidos reais anonimizados e voltar a avaliar.
- Gerar respostas em linguagem natural com um LLM local (RAG com Ollama), usando os artigos encontrados como contexto.
- Fila de mensagens (RabbitMQ) entre o backend e a IA, para processar os pedidos de forma assincrona.
