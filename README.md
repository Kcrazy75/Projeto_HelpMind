# Help Mind
O Help Mind e uma plataforma de suporte e helpdesk concetualizada para ambientes de ensino superior. O projeto visa modernizar a gestao de atendimento a estudantes, docentes e colaboradores, combinando a eficiencia da Inteligencia Artificial (IA) na resolucao autonoma de pedidos com uma arquitetura distribuida e tolerancia a faltas.

## Executar
Requisitos: Docker Desktop (com o Docker Compose) e Git.

1. Na pasta do projeto, cria o ficheiro `.env` a partir do `.env.example` e preenche as passwords. Para a chave dos logins:
   ```bash
   printf '\nJWT_SECRET=%s\n' "$(openssl rand -hex 32)" >> .env
   ```
2. Gera os certificados HTTPS (cria `certs/ca.crt`, `certs/servidor.crt` e `certs/servidor.key`):
   ```bash
   sh certs/gerar-certificados.sh
   ```
   Para o browser confiar no certificado, instala a autoridade de certificação do HelpMind no Windows (só uma vez) e reinicia o browser:
   ```bash
   certutil -user -addstore Root certs/ca.crt
   ```
3. Arranca tudo (o primeiro build demora alguns minutos, porque treina o modelo de IA):
   ```bash
   docker compose up --build -d
   docker compose ps
   ```
   Devem aparecer 10 serviços, com `db1` e `db2` a `(healthy)`.
4. Abre `https://localhost` (load balancer 1) ou `https://localhost:8443` (load balancer 2). Os endereços em HTTP (`http://localhost` e `http://localhost:8080`) redirecionam para HTTPS.

Para recriar a base de dados com os dados de demonstração (apaga os dados atuais): `docker compose down -v` e depois o passo 3.

### Atualizar uma base de dados já existente
As alterações ao esquema feitas depois da criação da base de dados estão em `db/migracoes/`. Cada ficheiro corre-se uma vez, como root, na primária (a réplica recebe a alteração pela replicação):
```bash
docker compose exec -T db1 sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" "$DB_NAME"' < db/migracoes/001-idempotencia.sql
docker compose up -d --build backend1 backend2
```

### Testes automáticos
Os testes correm no GitHub Actions em cada push e pull request (`.github/workflows/testes.yml`). Para os correr localmente:
```bash
cd backend && pip install -r requirements.txt pytest httpx && pytest
cd ../ai-service && pip install -r requirements.txt pytest && pytest
```

### Contas de demonstração
Todas usam a password `HelpMind2026!`. Os nomes e os pedidos são fictícios.

| Email , Papel | Descricao |
| `ana.martins@alunos.helpmind.pt`, `bruno.dias@alunos.helpmind.pt` | Estudante |
| `carla.sousa@helpmind.pt` | Docente |
| `rita.santos@helpmind.pt`, `tiago.costa@helpmind.pt` | Agente: Serviços Informáticos |
| `marta.lopes@helpmind.pt`, `nuno.ferreira@helpmind.pt` | Agente: Financeiro |
| `ines.rocha@helpmind.pt`, `pedro.alves@helpmind.pt` | Agente: Serviços Académicos |
| `admin@helpmind.pt` | Administrador |

## Funcionalidades

**Estudantes e docentes**
- Submeter pedidos com assunto, descrição, categoria e prioridade. Se deixarem a categoria ou a prioridade em branco, a IA sugere-as.
- Ver só os seus pedidos, com pesquisa e filtro por estado, e um aviso quando a equipa precisa de uma resposta.
- Consultar o estado e o histórico completo de cada pedido, trocar mensagens e acrescentar informação.
- Aceitar a resposta da IA ou pedir um humano; confirmar ou reabrir um pedido resolvido; cancelar um pedido.
- Base de conhecimento com 56 artigos: a IA responde sozinha às dúvidas frequentes. Pedidos de prioridade alta vão sempre para uma pessoa, com o artigo como sugestão.

**Equipa de apoio (agentes)**
- Área "Pedidos" com pesquisa (assunto, descrição, nome ou n.º) e filtros por atribuição, estado, categoria e prioridade, ordenada por prioridade ou data.
- Assumir pedidos da fila, atribuí-los a outro agente da mesma categoria e alterar o estado, a categoria e a prioridade.
- Estados: Novo, Em análise, A aguardar resposta, Resolvido e Fechado (mais "Respondido pela IA").
- Notas internas, visíveis só para a equipa. A API nunca as envia a quem submeteu o pedido.

**Administração**
- Painel com indicadores, carga dos agentes, distribuição automática da fila (CSP) e métricas do modelo de IA.
- Gestão de utilizadores: criar contas, mudar papel, ativar ou desativar e redefinir a password. Os pedidos em curso de um agente desativado voltam à fila.
- Gestão de agentes (categoria, carga máxima, horário, disponibilidade) e de categorias (criar, renomear, ativar ou desativar).
- Registo de auditoria de todas as operações.

## Estrutura

| Pasta | Conteúdo |
| `frontend/` | Website (HTML, CSS e JavaScript sem frameworks), servido por 2 instâncias nginx |
| `backend/` | API em Python (FastAPI), 2 instâncias |
| `ai-service/` | Triagem por ML, resposta pela base de conhecimento e atribuição por CSP, 2 instâncias (ver `ai-service/README.md`) |
| `db/` | Esquema MySQL, dados de demonstração, migrações e replicação primária → réplica (ver `db/README.md`) |
| `nginx.conf` | Load balancer: `/api/` para os backends, o resto para os frontends; HTTPS (TLS 1.2/1.3) nas portas 443 e 8443, HTTP redireciona |
| `.github/workflows/` | Testes automáticos (GitHub Actions) |
| `certs/` | Script que gera a autoridade de certificação e o certificado HTTPS; as chaves privadas não vão para o GitHub |
