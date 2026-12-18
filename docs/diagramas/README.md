# Diagramas UML do Help Mind

Cada diagrama existe em três formatos:
- `.mmd`: o código Mermaid, que é a fonte. Edita-se como texto e pré-visualiza-se no VS Code (extensão "Markdown Preview Mermaid Support") ou em https://mermaid.live.
- `.svg`: vetorial, para o relatório.
- `.png`: alta resolução (pelo menos 3000 px no lado maior), para o arquivo (`02_Imagens`, `04_Documentacao_Tecnica`) e para os slides.

| Ficheiro | Tipo UML | O que mostra |
|---|---|---|
| `01-arquitetura` | Implantação / arquitetura | Os 10 contentores, a rede Docker, os load balancers, a replicação da BD |
| `02-componentes` | Componentes | Os módulos do frontend, do backend e do serviço de IA e como comunicam |
| `03-casos-de-uso` | Casos de uso | O que cada ator (requerente, agente, administrador, IA) pode fazer |
| `04-sequencia-criar-pedido` | Sequência | Submissão de um pedido: triagem por ML, resposta automática ou atribuição por CSP |
| `05-sequencia-falhas` | Sequência | Failover entre backends, circuit breaker da IA, falha da réplica e da primária |
| `06-estados-pedido` | Estados | Ciclo de vida de um pedido (Novo, Em análise, A aguardar resposta, ...) |
| `07-modelo-dados` | Modelo de dados (ER) | As 7 tabelas MySQL e as relações |

Para voltar a gerar as imagens depois de editar um `.mmd` (precisa de Node.js):

```bash
npx -p @mermaid-js/mermaid-cli mmdc -i 01-arquitetura.mmd -o 01-arquitetura.png -b white -w 1600 -s 3
```
