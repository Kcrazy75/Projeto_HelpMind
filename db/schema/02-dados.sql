-- =====================================================================
-- Help Mind - Dados iniciais de demonstração
-- Todas as contas de demonstração usam a password: HelpMind2026!
-- (só para o protótipo; numa instalação real estas contas não existem)
-- =====================================================================

SET NAMES utf8mb4;

INSERT INTO departamentos (id, codigo, nome, descricao) VALUES
(1, 'IT',   'Serviços Informáticos', 'Rede, Wi-Fi, contas, e-learning, equipamentos'),
(2, 'FIN',  'Financeiro',            'Propinas, pagamentos, bolsas, faturas'),
(3, 'ACAD', 'Serviços Académicos',   'Inscrições, certidões, exames, regulamentos');

INSERT INTO utilizadores (id, nome, email, password_hash, papel) VALUES
(1,  'Administrador',  'admin@helpmind.pt',              'scrypt$16384$8$1$7bf380d3203894845786a8c9c36ace63$b6777bc98a23af25f64756f55ae522a21b39d47a53e77b91906d8164741f45d1', 'admin'),
(2,  'Rita Santos',    'rita.santos@helpmind.pt',        'scrypt$16384$8$1$a30875c84ea1ca3a7766e9745e23231f$d1e2ca3f064d6f4c9d94eb6cc99c635db951a56ba195d05ebb6884efefd06e34', 'agente'),
(3,  'Tiago Costa',    'tiago.costa@helpmind.pt',        'scrypt$16384$8$1$33575943ede8b4f1b8d8b5081b84f783$83b13599860830dbffaf9a798f762db0b6ce1aaca8a8998cf1920eab64ff0733', 'agente'),
(4,  'Marta Lopes',    'marta.lopes@helpmind.pt',        'scrypt$16384$8$1$0fe6f2a91984135e1db937ded14ffb3a$3f22b9af49c35deb2de7a9f28054eac371cd39920110c6ab2f2a70fc9904932b', 'agente'),
(5,  'Nuno Ferreira',  'nuno.ferreira@helpmind.pt',      'scrypt$16384$8$1$037c506584f88c65ab3b72166bef2d79$2ea2a2d4c7692f2396667e97d7885cc3e65ac4177532cfe1152b17ba6b47a6b5', 'agente'),
(6,  'Inês Rocha',     'ines.rocha@helpmind.pt',         'scrypt$16384$8$1$bc9493799b12b36811b48a6d4a9d07c7$a618d978a5fcf3b5688953915b4f64c28da4b020cd7aa1142aef50c05b18b321', 'agente'),
(7,  'Pedro Alves',    'pedro.alves@helpmind.pt',        'scrypt$16384$8$1$6f818401472d58f1b0c831cd4ae40b84$4de876bf664ae440d74f1201f231f3ad3012374a4f5086524c7da6637a8c223b', 'agente'),
(8,  'Ana Martins',    'ana.martins@alunos.helpmind.pt', 'scrypt$16384$8$1$7e4036189283c581ac9aee05102a77d1$689b1ef7e6a17549466f1101b7e639b4bd47e034bae39b3ecdae1360f47e506f', 'estudante'),
(9,  'Bruno Dias',     'bruno.dias@alunos.helpmind.pt',  'scrypt$16384$8$1$ad8c8c742a163544fa9df8f7da4e5829$4ca5e174e1d2f9e03225bc3d83869a5654b390781245d5136c52910b986d1d70', 'estudante'),
(10, 'Carla Sousa',    'carla.sousa@helpmind.pt',        'scrypt$16384$8$1$b6eadc40d096556fd8ce497948e4bc44$a9651d5fa5786fd77f60cd0cb78c9ad5dc7e575fdc21964b1fc3fb40629f8361', 'docente');

-- Especialidade, carga máxima e horário de cada agente (restrições do CSP)
INSERT INTO agentes (utilizador_id, departamento_id, max_tickets_ativos, hora_inicio, hora_fim) VALUES
(2, 1, 5, '09:00:00', '18:00:00'),
(3, 1, 3, '14:00:00', '22:00:00'),
(4, 2, 4, '09:00:00', '17:00:00'),
(5, 2, 4, '13:00:00', '20:00:00'),
(6, 3, 5, '09:00:00', '18:00:00'),
(7, 3, 3, '10:00:00', '16:00:00');

-- Base de conhecimento
INSERT INTO artigos (departamento_id, titulo, conteudo, palavras_chave, criado_por) VALUES
(1, 'Como ligar à rede Wi-Fi EE-Students',
 'Seleciona a rede EE-Students. Utilizador: o teu email institucional completo. Password: a mesma do portal do aluno. Em Android escolhe EAP método PEAP e autenticação de fase 2 MSCHAPV2. Se continuar a falhar, esquece a rede no dispositivo e volta a ligar.',
 'wifi, wi-fi, ee-students, internet, rede, ligação', 1),

(1, 'Recuperar a password da conta institucional',
 'No portal do aluno carrega em "Esqueci-me da password" e segue o link enviado para o email alternativo registado. O link é válido durante 30 minutos. A nova password tem de ter pelo menos 10 caracteres.',
 'esqueci-me da password, recuperar password, email de recuperação, não recebo o email, password, palavra-passe, conta, login, acesso, portal', 1),

(1, 'Acesso à plataforma de e-learning (Canvas)',
 'Entra em canvas com o email institucional. As unidades curriculares aparecem até 48 horas depois da inscrição estar validada. Se faltar alguma UC após esse prazo, abre um pedido indicando o nome da UC.',
 'canvas, moodle, e-learning, plataforma, unidade curricular, uc', 1),

(1, 'Configurar a VPN para aceder a recursos internos',
 'Instala o cliente VPN disponível no portal do aluno, na secção Software. Usa as credenciais institucionais. A VPN só é necessária para recursos internos, como as licenças de software.',
 'vpn, acesso remoto, software, licenças', 1),

(2, 'Pagamento de propinas',
 'As propinas são pagas por referência Multibanco disponível no portal do aluno, na secção Conta Corrente. O pagamento fica registado em 2 a 3 dias úteis. Pagamentos após o prazo têm uma penalização definida no regulamento de propinas.',
 'propinas, pagamento, multibanco, referência, conta corrente, atraso', 1),

(2, 'Pedir fatura ou recibo',
 'As faturas e recibos são emitidos automaticamente e ficam disponíveis no portal do aluno, em Conta Corrente, depois de o pagamento ser registado.',
 'fatura, recibo, nif, comprovativo', 1),

(3, 'Pedir uma certidão de matrícula',
 'O pedido é feito no portal do aluno, em Secretaria Virtual, opção Certidões. A certidão digital é emitida em até 3 dias úteis e tem um código de validação.',
 'certidão, matrícula, declaração, comprovativo, secretaria', 1),

(3, 'Inscrição em exames de época especial',
 'A inscrição em época especial faz-se no portal do aluno, durante o período definido no calendário escolar, e tem um emolumento. Só podem inscrever-se os estudantes que cumprem as condições do regulamento de avaliação.',
 'exame, época especial, inscrição, avaliação, calendário', 1),

(3, 'Regime de faltas',
 'O limite de faltas é definido por cada unidade curricular na ficha da UC. Faltas por motivo de saúde podem ser justificadas na secretaria até 5 dias úteis depois, com documento comprovativo.',
 'faltas, presenças, justificação, assiduidade', 1);

-- Pedidos de exemplo (fictícios), com pelo menos um em cada estado
INSERT INTO tickets (id, utilizador_id, assunto, descricao, departamento_id, urgencia, estado, agente_id, origem_triagem, confianca_ia, criado_em, fechado_em) VALUES
(1,  8,  'Não consigo ligar à rede EE-Students',
         'Desde ontem o portátil não liga à rede EE-Students, diz que as credenciais estão erradas.', 1, 'media', 'resolvido_ia', NULL, 'ia', 0.910, NOW() - INTERVAL 6 DAY, NULL),
(2,  8,  'Propina de outubro aparece em atraso',
         'Paguei a propina de outubro no dia 5 mas no portal continua a aparecer em atraso.', 2, 'media', 'a_aguardar', 4, 'ia', 0.860, NOW() - INTERVAL 5 DAY, NULL),
(3,  9,  'Inscrição em época especial fora de prazo',
         'Perdi o prazo de inscrição na época especial de Sistemas Distribuídos. Ainda é possível inscrever-me?', 3, 'alta', 'aberto', NULL, 'ia', 0.640, NOW() - INTERVAL 2 DAY, NULL),
(4,  9,  'Erro ao submeter trabalho',
         'Ao submeter o trabalho final aparece um erro e a página fica em branco.', NULL, NULL, 'aberto', NULL, 'fallback', NULL, NOW() - INTERVAL 1 DAY, NULL),
(5,  10, 'Projetor da sala 2.04 não liga',
         'O projetor da sala 2.04 não dá imagem. Tenho aula lá às 14h.', 1, 'alta', 'fechado', 2, 'ia', 0.870, NOW() - INTERVAL 9 DAY, NOW() - INTERVAL 8 DAY),
(6,  10, 'Turma de Sistemas Distribuídos não aparece no Canvas',
         'Sou docente de Sistemas Distribuídos e a turma B não aparece na minha lista de unidades curriculares no Canvas.', 1, 'media', 'atribuido', 2, 'utilizador', 0.720, NOW() - INTERVAL 3 DAY, NULL),
(7,  8,  'Certidão de matrícula para a bolsa',
         'Preciso de uma certidão de matrícula para entregar no processo de bolsa.', 3, 'baixa', 'resolvido', 6, 'ia', 0.660, NOW() - INTERVAL 4 DAY, NULL),
(8,  9,  'Fatura com o NIF errado',
         'A fatura da propina de novembro saiu com um NIF que não é o meu.', 2, 'baixa', 'atribuido', 5, 'ia', 0.810, NOW() - INTERVAL 2 DAY, NULL),
(9,  10, 'Sala para o exame de recurso',
         'Preciso de uma sala com 40 lugares para o exame de recurso de Engenharia de Software.', 3, 'media', 'aberto', NULL, 'utilizador', 0.580, NOW() - INTERVAL 1 DAY, NULL),
(10, 8,  'VPN não liga a partir de casa',
         'Tenho de aceder às licenças de software para um trabalho que entrego amanhã e a VPN não liga.', 1, 'alta', 'atribuido', 3, 'ia', 0.770, NOW() - INTERVAL 5 HOUR, NULL);

-- Histórico dos pedidos (as mensagens do tipo 'nota' só são visíveis para a equipa)
INSERT INTO mensagens (ticket_id, autor_id, tipo, conteudo, criado_em) VALUES
(1,  NULL, 'sistema',    'IA: Serviços Informáticos, confiança 91%, prioridade média. Palavras determinantes: rede, credenciais.', NOW() - INTERVAL 6 DAY),
(1,  NULL, 'ia',         'Com base no artigo «Como ligar à rede Wi-Fi EE-Students»:\n\nSeleciona a rede EE-Students e usa como utilizador o teu email institucional completo e a password do portal do aluno. Se continuar a falhar, esquece a rede no dispositivo e volta a ligar.', NOW() - INTERVAL 6 DAY),
(1,  NULL, 'sistema',    'Respondido automaticamente pela IA. Se a resposta não resolver o problema, escolha "Falar com um humano".', NOW() - INTERVAL 6 DAY),
(2,  NULL, 'sistema',    'Atribuído a Marta Lopes pelo algoritmo de atribuição (CSP).', NOW() - INTERVAL 5 DAY),
(2,  4,    'agente',     'Olá Ana, pode enviar o comprovativo do pagamento? Vou verificar com a tesouraria.', NOW() - INTERVAL 4 DAY),
(2,  NULL, 'sistema',    'Estado alterado para «A aguardar resposta» por Marta Lopes.', NOW() - INTERVAL 4 DAY),
(2,  4,    'nota',       'A referência de outubro foi gerada duas vezes. Confirmar com a tesouraria qual das duas foi paga.', NOW() - INTERVAL 4 DAY),
(3,  NULL, 'sistema',    'IA: Serviços Académicos, confiança 64%, prioridade alta. A aguardar um agente na fila. Nenhum agente do departamento está disponível neste horário.', NOW() - INTERVAL 2 DAY),
(4,  NULL, 'sistema',    'Não foi possível classificar o pedido automaticamente. Foi colocado na fila de atendimento humano.', NOW() - INTERVAL 1 DAY),
(5,  NULL, 'sistema',    'Atribuído a Rita Santos pelo algoritmo de atribuição (CSP).', NOW() - INTERVAL 9 DAY),
(5,  2,    'agente',     'O cabo HDMI estava danificado e já foi substituído. O projetor está a funcionar.', NOW() - INTERVAL 9 DAY),
(5,  10,   'utilizador', 'Obrigada, já está tudo bem.', NOW() - INTERVAL 8 DAY),
(5,  NULL, 'sistema',    'Pedido fechado por Carla Sousa.', NOW() - INTERVAL 8 DAY),
(6,  NULL, 'sistema',    'Categoria indicada por quem submeteu: Serviços Informáticos. Atribuído a Rita Santos pelo algoritmo de atribuição (CSP).', NOW() - INTERVAL 3 DAY),
(6,  2,    'agente',     'Boa tarde, professora. Estou a verificar a sincronização das turmas com a secretaria e dou notícias ainda hoje.', NOW() - INTERVAL 2 DAY),
(6,  2,    'nota',       'A turma B foi criada depois da última sincronização. Pedir aos Serviços Académicos para forçar a atualização.', NOW() - INTERVAL 2 DAY),
(7,  NULL, 'sistema',    'Atribuído a Inês Rocha pelo algoritmo de atribuição (CSP).', NOW() - INTERVAL 4 DAY),
(7,  6,    'agente',     'A certidão foi emitida e está disponível na Secretaria Virtual, em Certidões.', NOW() - INTERVAL 3 DAY),
(7,  NULL, 'sistema',    'Estado alterado para «Resolvido» por Inês Rocha.', NOW() - INTERVAL 3 DAY),
(8,  NULL, 'sistema',    'Atribuído a Nuno Ferreira pelo algoritmo de atribuição (CSP).', NOW() - INTERVAL 2 DAY),
(9,  NULL, 'sistema',    'Categoria indicada por quem submeteu: Serviços Académicos. A aguardar um agente na fila.', NOW() - INTERVAL 1 DAY),
(10, NULL, 'sistema',    'IA: Serviços Informáticos, confiança 77%, prioridade alta (sinal temporal no texto). Atribuído a Tiago Costa pelo algoritmo de atribuição (CSP).', NOW() - INTERVAL 5 HOUR);

-- A data de atualização de cada pedido é a da última entrada do histórico
UPDATE tickets t SET atualizado_em = (SELECT MAX(m.criado_em) FROM mensagens m WHERE m.ticket_id = t.id);
