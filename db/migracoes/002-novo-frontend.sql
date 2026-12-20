-- Migração 002: notificações, revisão da IA, respostas-modelo e feedback "Isto resolveu?".
-- Para bases de dados criadas antes desta alteração (as novas já têm tudo em db/schema/).
-- Corre-se uma vez, como root, na primária (db1); a réplica recebe-a pela replicação.
--   docker compose exec -T db1 sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" "$DB_NAME"' < db/migracoes/002-novo-frontend.sql
SET NAMES utf8mb4;

ALTER TABLE tickets
    ADD COLUMN feedback_ia ENUM('sim','nao') NULL AFTER chave_idempotencia,
    ADD COLUMN feedback_em DATETIME NULL AFTER feedback_ia;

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

INSERT INTO respostas_modelo (titulo, conteudo, departamento_id) VALUES
('Pedir mais informação', 'Olá {nome}, obrigado pelo seu pedido. Para podermos ajudar, pode indicar-nos desde quando acontece e, se possível, enviar uma captura de ecrã da mensagem de erro?', NULL),
('Pedido resolvido', 'Olá {nome}, o seu pedido #{pedido} ficou resolvido. Se o problema voltar, responda a esta mensagem e reabrimos o pedido.', NULL),
('Conta desbloqueada', 'Olá {nome}, a sua conta estava bloqueada por tentativas de entrada falhadas. Já a desbloqueámos. Experimente entrar outra vez e diga-nos se ficou resolvido.', (SELECT id FROM departamentos WHERE codigo = 'IT')),
('Pagamento em verificação', 'Olá {nome}, estamos a verificar o pagamento com a tesouraria. Damos-lhe uma resposta até 2 dias úteis.', (SELECT id FROM departamentos WHERE codigo = 'FIN')),
('Documento pronto', 'Olá {nome}, o documento que pediu está pronto e pode ser levantado nos Serviços Académicos ou descarregado no portal.', (SELECT id FROM departamentos WHERE codigo = 'ACAD'));
