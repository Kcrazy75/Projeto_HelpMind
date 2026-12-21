-- =====================================================================
-- Sinapse - Estrutura da base de dados (MySQL 8)
-- Corre uma única vez, quando a db1 (primária) é criada do zero.
-- A db2 (réplica) recebe estas tabelas por replicação.
-- =====================================================================

SET NAMES utf8mb4;

-- Categorias dos pedidos (cada categoria é atendida por um departamento)
CREATE TABLE departamentos (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    codigo      VARCHAR(10)  NOT NULL UNIQUE,                  -- usado pela IA (IT, FIN, ACAD)
    nome        VARCHAR(100) NOT NULL,
    descricao   VARCHAR(255),
    ativo       BOOLEAN      NOT NULL DEFAULT TRUE              -- categoria inativa: não aparece nos formulários
);

-- Todas as pessoas que usam o sistema
CREATE TABLE utilizadores (
    id             INT AUTO_INCREMENT PRIMARY KEY,
    nome           VARCHAR(120) NOT NULL,
    email          VARCHAR(190) NOT NULL UNIQUE,
    password_hash  VARCHAR(255) NOT NULL,          -- scrypt + salt, nunca a password
    papel          ENUM('estudante','docente','agente','admin') NOT NULL DEFAULT 'estudante',
    ativo          BOOLEAN      NOT NULL DEFAULT TRUE,
    telefone       VARCHAR(30)  NULL,
    morada         VARCHAR(255) NULL,
    avisos_desligados VARCHAR(40) NOT NULL DEFAULT '',  -- tipos de aviso que o utilizador desligou
    totp_segredo   VARCHAR(255) NULL,                   -- verificação em dois passos (segredo cifrado)
    totp_ativo     BOOLEAN      NOT NULL DEFAULT FALSE,
    totp_ultimo_passo BIGINT    NULL,                   -- último código aceite (não se aceita duas vezes)
    criado_em      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Sessões de login (cookie HttpOnly): só o hash do token de renovação é guardado
CREATE TABLE sessoes (
    id             CHAR(32)     PRIMARY KEY,                       -- vai dentro do token de acesso
    utilizador_id  INT          NOT NULL,
    token_hash     CHAR(64)     NOT NULL,
    criada_em      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ultimo_uso     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ip             VARCHAR(45)  NULL,
    agente         VARCHAR(255) NULL,                              -- browser e sistema (User-Agent)
    terminada_em   DATETIME     NULL,
    UNIQUE KEY uq_sessao_token (token_hash),
    INDEX idx_sessao_utilizador (utilizador_id, terminada_em),
    CONSTRAINT fk_sessao_utilizador FOREIGN KEY (utilizador_id) REFERENCES utilizadores(id) ON DELETE CASCADE
);

-- Fotos de perfil (256x256, WebP), numa tabela à parte para não pesarem nas listagens
CREATE TABLE fotos_perfil (
    utilizador_id  INT PRIMARY KEY,
    imagem         MEDIUMBLOB NOT NULL,
    atualizado_em  DATETIME   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_foto_utilizador FOREIGN KEY (utilizador_id) REFERENCES utilizadores(id) ON DELETE CASCADE
);

-- Dados extra dos agentes de apoio (restrições usadas pelo CSP de atribuição)
CREATE TABLE agentes (
    utilizador_id       INT PRIMARY KEY,
    departamento_id     INT     NOT NULL,                       -- especialidade
    max_tickets_ativos  INT     NOT NULL DEFAULT 5,             -- carga máxima
    hora_inicio         TIME    NOT NULL DEFAULT '09:00:00',    -- horário
    hora_fim            TIME    NOT NULL DEFAULT '18:00:00',
    disponivel          BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT fk_agente_utilizador  FOREIGN KEY (utilizador_id)   REFERENCES utilizadores(id) ON DELETE CASCADE,
    CONSTRAINT fk_agente_departamento FOREIGN KEY (departamento_id) REFERENCES departamentos(id)
);

-- Pedidos de apoio
-- Estados (nome na interface):
--   aberto       Novo                 na fila, ainda sem agente
--   atribuido    Em análise           um agente está a tratar do pedido
--   a_aguardar   A aguardar resposta  o agente pediu informação a quem submeteu
--   resolvido_ia Respondido pela IA   a IA respondeu com um artigo da base de conhecimento
--   resolvido    Resolvido            a equipa deu o pedido como resolvido
--   fechado      Fechado              terminado (confirmado pelo utilizador ou pela equipa)
CREATE TABLE tickets (
    id               INT AUTO_INCREMENT PRIMARY KEY,
    utilizador_id    INT          NOT NULL,                     -- quem submeteu o pedido
    assunto          VARCHAR(200) NOT NULL,
    descricao        TEXT         NOT NULL,
    departamento_id  INT          NULL,                         -- categoria (NULL = por triar)
    urgencia         ENUM('baixa','media','alta') NULL,         -- prioridade
    estado           ENUM('aberto','atribuido','a_aguardar','resolvido_ia','resolvido','fechado') NOT NULL DEFAULT 'aberto',
    agente_id        INT          NULL,
    origem_triagem   ENUM('ia','utilizador','manual','fallback') NULL,   -- quem definiu a categoria
    confianca_ia     DECIMAL(4,3) NULL,                         -- 0.000 a 1.000
    criado_em        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    fechado_em       DATETIME     NULL,
    chave_idempotencia VARCHAR(64) NULL,                        -- gerada pelo browser; evita pedidos duplicados
    feedback_ia      ENUM('sim','nao') NULL,                    -- "Isto resolveu?" depois de uma resposta da IA
    feedback_em      DATETIME     NULL,
    CONSTRAINT uq_ticket_idempotencia UNIQUE (utilizador_id, chave_idempotencia),
    CONSTRAINT fk_ticket_utilizador  FOREIGN KEY (utilizador_id)   REFERENCES utilizadores(id),
    CONSTRAINT fk_ticket_departamento FOREIGN KEY (departamento_id) REFERENCES departamentos(id),
    CONSTRAINT fk_ticket_agente      FOREIGN KEY (agente_id)       REFERENCES agentes(utilizador_id),
    -- índices compostos pelas listas mais usadas: a fila (por triar, por prioridade e data),
    -- os pedidos de um agente, os de uma categoria e os de quem os submeteu (mais recentes primeiro)
    INDEX idx_ticket_fila (estado, agente_id, criado_em),
    INDEX idx_ticket_agente (agente_id, estado),
    INDEX idx_ticket_categoria (departamento_id, estado),
    INDEX idx_ticket_utilizador (utilizador_id, atualizado_em),
    INDEX idx_ticket_atualizado (atualizado_em),
    FULLTEXT INDEX ft_ticket (assunto, descricao)            -- pesquisa de texto
);

-- Histórico de cada pedido: mensagens do utilizador e da equipa, respostas da IA,
-- eventos do sistema (mudanças de estado, atribuições) e notas internas da equipa.
-- As mensagens do tipo 'nota' NUNCA são enviadas a quem submeteu o pedido.
CREATE TABLE mensagens (
    id         INT AUTO_INCREMENT PRIMARY KEY,
    ticket_id  INT  NOT NULL,
    autor_id   INT  NULL,                                       -- NULL quando é a IA ou o sistema
    tipo       ENUM('utilizador','agente','ia','sistema','nota') NOT NULL,
    conteudo   TEXT NOT NULL,
    criado_em  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_mensagem_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE,
    CONSTRAINT fk_mensagem_autor  FOREIGN KEY (autor_id)  REFERENCES utilizadores(id),
    INDEX idx_mensagem_ticket (ticket_id, tipo)
);

-- Base de conhecimento (FAQ / regulamentos) usada pela IA para responder sozinha
CREATE TABLE artigos (
    id               INT AUTO_INCREMENT PRIMARY KEY,
    departamento_id  INT          NOT NULL,
    titulo           VARCHAR(200) NOT NULL,
    conteudo         TEXT         NOT NULL,
    palavras_chave   VARCHAR(255) NOT NULL DEFAULT '',
    criado_por       INT          NULL,
    criado_em        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_artigo_departamento FOREIGN KEY (departamento_id) REFERENCES departamentos(id),
    CONSTRAINT fk_artigo_autor        FOREIGN KEY (criado_por)      REFERENCES utilizadores(id),
    FULLTEXT INDEX ft_artigo (titulo, conteudo, palavras_chave)
);

-- Registo de auditoria (segurança): logins, criação e alteração de pedidos, administração.
-- Sem chave estrangeira de propósito: o registo fica mesmo que o utilizador seja apagado.
CREATE TABLE auditoria (
    id             BIGINT AUTO_INCREMENT PRIMARY KEY,
    utilizador_id  INT          NULL,
    acao           VARCHAR(50)  NOT NULL,
    detalhe        VARCHAR(255) NULL,
    ip             VARCHAR(45)  NULL,
    no_backend     VARCHAR(10)  NULL,                           -- que instância registou
    criado_em      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_auditoria_data (criado_em),
    INDEX idx_auditoria_acao (acao, detalhe, criado_em),     -- filtro por ação e limite de tentativas de login
    INDEX idx_auditoria_ip (ip, criado_em)
);

-- Notificações (sino e tempo real): uma linha por aviso a um utilizador.
CREATE TABLE notificacoes (
    id             BIGINT AUTO_INCREMENT PRIMARY KEY,
    utilizador_id  INT          NOT NULL,                       -- quem recebe o aviso
    ticket_id      INT          NULL,
    tipo           VARCHAR(30)  NOT NULL,                       -- resposta, estado, atribuido
    texto          VARCHAR(255) NOT NULL,
    lida           BOOLEAN      NOT NULL DEFAULT FALSE,
    criado_em      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_notificacao_utilizador FOREIGN KEY (utilizador_id) REFERENCES utilizadores(id) ON DELETE CASCADE,
    CONSTRAINT fk_notificacao_ticket     FOREIGN KEY (ticket_id)     REFERENCES tickets(id) ON DELETE CASCADE,
    INDEX idx_notificacao_utilizador (utilizador_id, id)
);

-- Revisão humana das classificações da IA com pouca confiança.
-- As correções são exportadas como novos exemplos de treino do modelo.
CREATE TABLE revisoes_ia (
    ticket_id                   INT PRIMARY KEY,
    revisto_por                 INT          NOT NULL,
    decisao                     ENUM('confirmado','corrigido') NOT NULL,
    departamento_ia             INT          NULL,              -- o que a IA tinha escolhido
    urgencia_ia                 ENUM('baixa','media','alta') NULL,
    departamento_correto        INT          NULL,
    urgencia_correta            ENUM('baixa','media','alta') NULL,
    criado_em                   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_revisao_ticket  FOREIGN KEY (ticket_id)   REFERENCES tickets(id) ON DELETE CASCADE,
    CONSTRAINT fk_revisao_autor   FOREIGN KEY (revisto_por) REFERENCES utilizadores(id)
);

-- Respostas-modelo: textos que a equipa reutiliza ao responder.
CREATE TABLE respostas_modelo (
    id               INT AUTO_INCREMENT PRIMARY KEY,
    titulo           VARCHAR(120) NOT NULL,
    conteudo         TEXT         NOT NULL,
    departamento_id  INT          NULL,                         -- NULL = serve para todas as categorias
    criado_por       INT          NULL,
    criado_em        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_resposta_departamento FOREIGN KEY (departamento_id) REFERENCES departamentos(id),
    CONSTRAINT fk_resposta_autor        FOREIGN KEY (criado_por)      REFERENCES utilizadores(id)
);
