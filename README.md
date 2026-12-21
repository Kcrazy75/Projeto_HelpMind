# Sinapse
O Sinapse e uma plataforma de suporte e helpdesk concetualizada para ambientes de ensino superior. O projeto visa modernizar a gestao de atendimento a estudantes, docentes e colaboradores, combinando a eficiencia da Inteligencia Artificial (IA) na resolucao autonoma de pedidos com uma arquitetura distribuida e tolerancia a faltas.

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
   Para o browser confiar no certificado, instala a autoridade de certificação do Sinapse no Windows (só uma vez) e reinicia o browser:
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
docker compose exec -T db1 sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" "$DB_NAME"' < db/migracoes/002-novo-frontend.sql
docker compose exec -T db1 sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" "$DB_NAME"' < db/migracoes/003-artigos-iade.sql
docker compose exec -T db1 sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" "$DB_NAME"' < db/migracoes/004-substituir-artigos-demo.sql
docker compose exec -T db1 sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" "$DB_NAME"' < db/migracoes/005-conta.sql
docker compose exec -T db1 sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" "$DB_NAME"' < db/migracoes/006-indices.sql
docker compose exec -T db1 sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" "$DB_NAME"' < db/migracoes/007-pesquisa-texto.sql
docker compose exec -T db1 sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" "$DB_NAME"' < db/migracoes/008-sessoes-2fa.sql
docker compose up -d --build
```

### Testes automáticos
Os testes correm no GitHub Actions em cada push e pull request (`.github/workflows/testes.yml`). Para os correr localmente:
```bash
cd backend && pip install -r requirements.txt pytest httpx && pytest
cd ../ai-service && pip install -r requirements.txt pytest && pytest
cd ../frontend && npm ci && npm run build      # verifica os tipos (TypeScript) e compila o site
```

### Desenvolver o frontend
Com o sistema a correr no Docker, `cd frontend && npm install && npm run dev` abre o site em `http://localhost:5173` com recarregamento automático; os pedidos a `/api` vão para `https://localhost`.

### Contas de demonstração
Todas usam a password `Sinapse2026!`. Os nomes e os pedidos são fictícios.

| Email , Papel | Descricao |
| `ana.martins@alunos.sinapse.pt`, `bruno.dias@alunos.sinapse.pt` | Estudante |
| `carla.sousa@sinapse.pt` | Docente |
| `rita.santos@sinapse.pt`, `tiago.costa@sinapse.pt` | Agente: Serviços Informáticos |
| `marta.lopes@sinapse.pt`, `nuno.ferreira@sinapse.pt` | Agente: Financeiro |
| `ines.rocha@sinapse.pt`, `pedro.alves@sinapse.pt` | Agente: Serviços Académicos |
| `admin@sinapse.pt` | Administrador |

Aos agentes e ao administrador sem verificação em dois passos aparece uma sugestão para a ativarem (com uma app como Microsoft Authenticator ou Google Authenticator). Com `DOIS_PASSOS_OBRIGATORIO=sim` no `.env`, passam a ter de a ativar no primeiro login. Se perderem o acesso à app, o administrador repõe-na em «Utilizadores e categorias».

## Operação

- **Recuperação automática.** Todos os serviços têm `restart: on-failure` e uma verificação de saúde. Um container que termina com erro volta a arrancar; um que fica ligado mas deixa de responder (3 verificações falhadas) é reiniciado pelo controlador. Os que são desligados ou pausados à mão (na secção Sistema ou com `docker compose stop`) ficam como estão, e nada arranca sozinho quando o Docker abre.
- **Capacidade.** Cada API e cada instância da IA corre com 2 processos. O nginx comprime as respostas (gzip).
- **Redis (tempo real, cache e métricas).** As escritas em pedidos, mensagens e avisos publicam um evento depois do commit, e cada processo do backend tem uma só ligação ao Redis que avisa os browsers ligados (sem consultar a base de dados de 3 em 3 s). Categorias, artigos e respostas-modelo ficam em cache e a cache é limpa logo que mudam. Cada API e cada IA regista pedidos, erros e tempo de resposta por minuto, durante 1 hora, e a secção Sistema mostra-os. Se o Redis cair, tudo continua a funcionar: o tempo real volta a consultar a base de dados, a cache é ignorada e as métricas param.
- **Listas e pesquisa.** As listas longas (os meus pedidos, fila, quadro, utilizadores, auditoria) chegam em páginas de 25, com «Carregar mais». A pesquisa de pedidos e artigos usa o índice de texto do MySQL (FULLTEXT): palavras com 3 ou mais letras, também pelo início («mood» encontra «Moodle»).
- **Tentativas de login.** 5 passwords ou códigos de verificação errados seguidos na mesma conta, ou 30 vindos do mesmo IP, bloqueiam novas tentativas durante 15 minutos (resposta 429). Fica registado na auditoria como `login_bloqueado`.
- **Cópias de segurança.** O serviço `backup` faz uma cópia da base de dados ao arrancar e depois de 24 em 24 h, a partir da réplica. Guarda as 7 últimas diárias e 4 semanais em `BACKUP_DIR` (no `.env`; por omissão `./backups`, fora do Git). Para ter uma cópia fora do computador, aponte `BACKUP_DIR` para uma pasta do OneDrive.
  - Ver as cópias: `ls backups/diarias backups/semanais`; ver o registo: `docker compose logs backup`.
  - Restaurar (substitui os dados atuais): `sh db/restaurar.sh backups/diarias/sinapse-AAAA-MM-DD_HHMM.sql.gz`.

## Segurança

- **Sessões.** O login fica em dois cookies `HttpOnly` (o JavaScript da página não os consegue ler, nem um script injetado): um de acesso, que dura 15 minutos, e um de renovação. A página renova o acesso sozinha enquanto a pessoa a usa. Cada sessão fica na base de dados e termina ao fim de 8 horas sem uso, 7 dias depois do login, ao sair, ao mudar a password (fecha as dos outros dispositivos) ou quando a conta é desativada. Em «A minha conta» vê-se onde a conta tem sessão aberta e pode terminar-se cada uma.
- **Verificação em dois passos.** Opcional para todos. Aos agentes e administradores que não a têm aparece uma faixa a sugeri-la («Agora não» esconde-a até ao próximo login). Com `DOIS_PASSOS_OBRIGATORIO=sim` no `.env` (versão final), passa a ser obrigatória para agentes e administradores. Os códigos de 6 dígitos seguem a norma TOTP (as apps de autenticação comuns funcionam), cada código só serve uma vez e o segredo fica cifrado na base de dados. Não há códigos de recuperação: quem perder o telemóvel pede ao administrador, que a desativa (fica na auditoria e a pessoa sai de todos os dispositivos).
- **Pedidos de outros sites.** Os cookies são `SameSite=Strict` e a API recusa escritas cuja origem não seja o próprio site.
- **Cabeçalhos.** O nginx envia uma Content-Security-Policy (só scripts, estilos e imagens do próprio site), `X-Frame-Options`, `Referrer-Policy` e `Permissions-Policy`. O HSTS só é enviado com `AMBIENTE=producao` no `.env`.
- **Secção Sistema.** Cada ação sobre um container pede o código da verificação em dois passos ou, a quem não a tem ativa, a password. Com `AMBIENTE=producao`, a interface só permite reiniciar serviços.

### Testes de carga

Cenário em `carga/cenario.js` (k6): 50 utilizadores em simultâneo durante 5 minutos e depois um pico de 300 durante 2 minutos (85 % estudantes, 15 % agentes). Falha se mais de 1 % dos pedidos der erro, ou se 5 % das leituras demorarem mais de 0,8 s. Cada utilizador virtual faz login como num browser (sessão em cookies) e os agentes respondem ao código da verificação em dois passos.

```bash
docker compose exec -T db1 sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" "$DB_NAME"' < carga/preparar.sql   # contas de teste
docker compose exec backend1 python carga_2fa.py                                                          # 2FA dos agentes de teste
docker compose --profile carga run --rm k6                                                                # ~10 minutos
docker compose exec -T db1 sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" "$DB_NAME"' < carga/limpar.sql      # apaga tudo o que o teste criou
```

O resumo fica em `carga/resultados/resumo.json` (fora do Git) e a secção Sistema mostra a carga em cada instância durante o teste.

## Funcionalidades

**Estudantes e docentes**
- Submeter pedidos com assunto, descrição, categoria e prioridade. Se deixarem a categoria ou a prioridade em branco, a IA sugere-as.
- Ver só os seus pedidos, com pesquisa e filtro por estado, e um aviso quando a equipa precisa de uma resposta.
- Consultar o estado e o histórico completo de cada pedido, trocar mensagens e acrescentar informação.
- Aceitar a resposta da IA ou pedir um humano; confirmar ou reabrir um pedido resolvido; cancelar um pedido.
- Base de conhecimento com 35 artigos de demonstração e 32 artigos escritos a partir das FAQs do Portal do Estudante IADE (`db/gerar_artigos_iade.py`): a IA responde sozinha às dúvidas frequentes. Pedidos de prioridade alta vão sempre para uma pessoa, com o artigo como sugestão.
- Sugestões de artigos enquanto escreve o pedido, e "Isto resolveu o problema?" depois de cada resposta da IA (entra nas métricas do painel).
- Tempo real: o pedido atualiza-se sozinho e aparecem notificações (sino e avisos) quando há respostas ou mudanças de estado.

**Equipa de apoio (agentes)**
- Área "Pedidos" com pesquisa (assunto, descrição, nome ou n.º) e filtros por atribuição, estado, categoria e prioridade, ordenada por prioridade ou data.
- Assumir pedidos da fila, atribuí-los a outro agente da mesma categoria e alterar o estado, a categoria e a prioridade.
- Estados: Novo, Em análise, A aguardar resposta, Resolvido e Fechado (mais "Respondido pela IA").
- Notas internas, visíveis só para a equipa. A API nunca as envia a quem submeteu o pedido.
- Quadro (kanban) da fila: arrastar pedidos entre estados, ou mudar o estado no próprio cartão.
- Revisão da IA: confirmar ou corrigir as classificações com confiança abaixo de 60%; as correções exportam-se como novos exemplos de treino.
- Respostas-modelo para inserir nas respostas, editor da base de conhecimento com pré-visualização e paleta de comandos (Ctrl+K).

**Administração**
- Painel com indicadores e gráficos (pedidos por dia, resolução pela IA, tempo até à primeira resposta, satisfação), carga dos agentes, distribuição automática da fila (CSP) e métricas do modelo de IA.
- Gestão de utilizadores: criar contas, mudar papel, ativar ou desativar e redefinir a password. Os pedidos em curso de um agente desativado voltam à fila.
- Gestão de agentes (categoria, carga máxima, horário, disponibilidade) e de categorias (criar, renomear, ativar ou desativar).
- Registo de auditoria de todas as operações, com pesquisa, filtro por ação e exportação para CSV.
- Sistema: diagrama da arquitetura ao vivo (load balancers, sites, APIs, IA e bases de dados), com a instância que está a servir o ecrã e a repartição da carga, e botões para reiniciar, ligar, desligar, pausar e retomar cada container (cada ação pede o código da verificação em dois passos ou a password; em produção, só reiniciar).

**Todos os utilizadores**
- A minha conta: foto de perfil (cortada e gravada a 256×256 na base de dados), nome, telefone e morada, escolha dos avisos que recebe e mudança de password. O email institucional é só de leitura. A foto aparece no menu e nas mensagens dos pedidos.

## Estrutura

| Pasta | Conteúdo |
| `frontend/` | Website em React + TypeScript (Vite), compilado na imagem Docker e servido por 2 instâncias nginx |
| `backend/` | API em Python (FastAPI), 2 instâncias |
| `controlador/` | Serviço interno que liga e desliga os containers a pedido da administração; é o único com acesso ao Docker e não publica portas |
| `ai-service/` | Triagem por ML, resposta pela base de conhecimento e atribuição por CSP, 2 instâncias (ver `ai-service/README.md`) |
| `db/` | Esquema MySQL, dados de demonstração, migrações e replicação primária → réplica (ver `db/README.md`) |
| `nginx.conf` | Load balancer: `/api/` para os backends, o resto para os frontends; HTTPS (TLS 1.2/1.3) nas portas 443 e 8443, HTTP redireciona |
| `.github/workflows/` | Testes automáticos (GitHub Actions) |
| `certs/` | Script que gera a autoridade de certificação e o certificado HTTPS; as chaves privadas não vão para o GitHub |
