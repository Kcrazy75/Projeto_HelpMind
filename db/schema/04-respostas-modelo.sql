-- Respostas-modelo de exemplo usadas pela equipa de apoio ({nome} e {pedido} são substituídos ao inserir).
SET NAMES utf8mb4;

INSERT INTO respostas_modelo (titulo, conteudo, departamento_id) VALUES
('Pedir mais informação', 'Olá {nome}, obrigado pelo seu pedido. Para podermos ajudar, pode indicar-nos desde quando acontece e, se possível, enviar uma captura de ecrã da mensagem de erro?', NULL),
('Pedido resolvido', 'Olá {nome}, o seu pedido #{pedido} ficou resolvido. Se o problema voltar, responda a esta mensagem e reabrimos o pedido.', NULL),
('Conta desbloqueada', 'Olá {nome}, a sua conta estava bloqueada por tentativas de entrada falhadas. Já a desbloqueámos. Experimente entrar outra vez e diga-nos se ficou resolvido.', (SELECT id FROM departamentos WHERE codigo = 'IT')),
('Pagamento em verificação', 'Olá {nome}, estamos a verificar o pagamento com a tesouraria. Damos-lhe uma resposta até 2 dias úteis.', (SELECT id FROM departamentos WHERE codigo = 'FIN')),
('Documento pronto', 'Olá {nome}, o documento que pediu está pronto e pode ser levantado nos Serviços Académicos ou descarregado no portal.', (SELECT id FROM departamentos WHERE codigo = 'ACAD'));
