# Base de dados do Help Mind

MySQL 8 com replicação primária → réplica (GTID).

- **db1 (primária):** recebe todas as escritas.
- **db2 (réplica):** cópia só de leitura (`--read-only`), atualizada automaticamente. O backend lê daqui; se falhar, lê da primária.

As tabelas e os dados de demonstração são criados na primeira vez que a `db1` arranca (`db/schema/01-schema.sql`, `02-dados.sql` e `03-artigos.sql`, por esta ordem) e chegam à db2(réplica) por replicação. Para recriar tudo do zero, usa no Gitbash: `docker compose down -v` e `docker compose up -d`.

O utilizador da aplicação (`DB_USER`) só tem `SELECT, INSERT, UPDATE, DELETE`, não pode criar nem apagar tabelas.

## Modelo de dados

```mermaid
erDiagram
    DEPARTAMENTOS ||--o{ AGENTES : "especialidade"
    DEPARTAMENTOS ||--o{ TICKETS : "categoria"
    DEPARTAMENTOS ||--o{ ARTIGOS : "tema"
    UTILIZADORES ||--o| AGENTES : "é"
    UTILIZADORES ||--o{ TICKETS : "abre"
    AGENTES ||--o{ TICKETS : "atende"
    TICKETS ||--o{ MENSAGENS : "tem"
    UTILIZADORES ||--o{ MENSAGENS : "escreve"

    DEPARTAMENTOS {
        int id PK
        string codigo
        string nome
        bool ativo
    }
    UTILIZADORES {
        int id PK
        string nome
        string email
        string password_hash
        enum papel
        bool ativo
    }
    AGENTES {
        int utilizador_id PK
        int departamento_id FK
        int max_tickets_ativos
        time hora_inicio
        time hora_fim
        bool disponivel
    }
    TICKETS {
        int id PK
        int utilizador_id FK
        string assunto
        text descricao
        int departamento_id FK
        enum urgencia
        enum estado
        int agente_id FK
        enum origem_triagem
        decimal confianca_ia
    }
    MENSAGENS {
        int id PK
        int ticket_id FK
        int autor_id FK
        enum tipo
        text conteudo
    }
    ARTIGOS {
        int id PK
        int departamento_id FK
        string titulo
        text conteudo
        string palavras_chave
    }
    AUDITORIA {
        bigint id PK
        int utilizador_id
        string acao
        string detalhe
        string ip
        string no_backend
    }
```

| Tabela | Para que serve |
| `departamentos` | Categorias dos pedidos (IT, Financeiro, Serviços Académicos e as que o administrador criar). Uma categoria inativa deixa de aparecer nos formulários |
| `utilizadores` | Estudantes, docentes, agentes e administradores. A password é guardada com scrypt e salt |
| `agentes` | Restrições usadas pelo CSP: especialidade, carga máxima, horário e disponibilidade |
| `tickets` | Pedidos de apoio: categoria, prioridade (`urgencia`), estado, agente responsável e origem da triagem (IA, utilizador, equipa ou sem triagem) |
| `mensagens` | Histórico de cada pedido: mensagens do utilizador e da equipa, respostas da IA, eventos do sistema e **notas internas** (`tipo = 'nota'`), que a API nunca envia a quem submeteu o pedido |
| `artigos` | Base de conhecimento usada pela IA para responder sozinha |
| `auditoria` | Registo de segurança: logins, criação e alteração de tickets, e que backend registou |

## Ciclo de vida de um pedido
| Valor na BD | Nome na interface | Significado |
| `aberto` | Novo | Na fila, ainda sem agente |
| `atribuido` | Em análise | Um agente está a tratar do pedido |
| `a_aguardar` | A aguardar resposta | O agente pediu informação; quando quem submeteu responde, volta a "Em análise" |
| `resolvido_ia` | Respondido pela IA | A IA respondeu com um artigo da base de conhecimento |
| `resolvido` | Resolvido | A equipa deu o pedido como resolvido; quem submeteu confirma ou reabre |
| `fechado` | Fechado | Terminado; não aceita mais mensagens |

```mermaid
stateDiagram-v2
    [*] --> resolvido_ia: IA responde (confiança alta)
    [*] --> atribuido: CSP escolhe um agente
    [*] --> aberto: sem agente livre, ou IA indisponível
    resolvido_ia --> fechado: utilizador aceita
    resolvido_ia --> atribuido: "Falar com um humano"
    aberto --> atribuido: agente assume ou é atribuído
    atribuido --> a_aguardar: equipa pede informação
    a_aguardar --> atribuido: utilizador responde
    atribuido --> resolvido: equipa resolve
    resolvido --> fechado: utilizador confirma
    resolvido --> atribuido: utilizador reabre
    atribuido --> aberto: agente retirado
    fechado --> [*]
```

A equipa pode ainda fechar um pedido em qualquer estado. Cada mudança de estado, categoria, prioridade ou responsável fica registada no histórico do pedido (mensagem do tipo `sistema`) e na tabela `auditoria`.

## Contas de demonstração
Todas com a password `HelpMind2026!` (só no protótipo).

| Email | Papel |
| admin@helpmind.pt | Administrador |
| rita.santos@helpmind.pt, tiago.costa@helpmind.pt | Agentes de IT |
| marta.lopes@helpmind.pt, nuno.ferreira@helpmind.pt | Agentes do Financeiro |
| ines.rocha@helpmind.pt, pedro.alves@helpmind.pt | Agentes dos Serviços Académicos |
| ana.martins@alunos.helpmind.pt, bruno.dias@alunos.helpmind.pt | Estudantes |
| carla.sousa@helpmind.pt | Docente |

Os 10 pedidos de exemplo cobrem todos os estados e incluem notas internas. Todos os nomes e dados são fictícios.

## Base de conhecimento
`03-artigos.sql` acrescenta 56 artigos sobre as dúvidas mais frequentes: contas e passwords, Wi-Fi, email, software, impressão, propinas, faturas, bolsas, inscrições, exames, certidões e estatutos. São procedimentos genéricos de uma instituição fictícia; numa instalação real devem ser validados pelos serviços e actualizados com frequencia. em uma futura versao deste programa, pode ser implementada uma funcao que automatiza esse processo.

O ficheiro pode correr mais do que uma vez (só insere os artigos que faltam). Para os acrescentar a uma base de dados que já está a funcionar, sem a apagar:

```bash
docker compose exec -T db1 sh -c 'mysql --default-character-set=utf8mb4 -uroot -p"$MYSQL_ROOT_PASSWORD" "$DB_NAME"' < db/schema/03-artigos.sql
```

A db2 recebe-os por replicação e o serviço de IA passa a usá-los no minuto seguinte.
