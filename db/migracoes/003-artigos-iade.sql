-- Migração 003: artigos da base de conhecimento a partir das FAQs do Portal do Estudante IADE.
-- Corre-se uma vez, como root, na primária (db1); a réplica recebe-os pela replicação.
--   docker compose exec -T db1 sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" "$DB_NAME"' < db/migracoes/003-artigos-iade.sql
-- A IA passa a usá-los no máximo 1 minuto depois (recarrega os artigos da base de dados).
SET NAMES utf8mb4;

-- Retira os artigos de demonstração sobre os mesmos temas (21 artigos).
DELETE FROM artigos WHERE titulo IN (
    'Recuperar a password da conta institucional',
    'Alterar a password da conta institucional',
    'Configurar a VPN para aceder a recursos internos',
    'Guardar ficheiros na drive institucional (OneDrive)',
    'Pagamento de propinas',
    'Prazos e prestações das propinas',
    'Formas de pagamento e transferência bancária',
    'Pagamentos em atraso: juros e consequências',
    'Pagamento feito mas não registado na Conta Corrente',
    'Bolsas de estudo e apoios sociais',
    'Pedir uma certidão de matrícula',
    'Certificado de habilitações e diploma',
    'Creditação de unidades curriculares',
    'Estatuto de trabalhador-estudante',
    'Estatutos especiais: atleta, dirigente associativo e outros',
    'Inscrição nas unidades curriculares',
    'Unidades curriculares optativas',
    'Anular a inscrição numa unidade curricular',
    'Mudança de turma ou de horário',
    'Mudança de curso e reingresso',
    'Dissertação e projeto final: entrega e defesa'
);

INSERT INTO artigos (departamento_id, titulo, conteudo, palavras_chave) VALUES
((SELECT id FROM departamentos WHERE codigo = 'ACAD'), 'Renovar a matrícula para 2026/2027 (licenciaturas e mestrados)', 'As renovações para o ano letivo 2026/2027 abrem a 21 de maio e ficam disponíveis até 30 de setembro. Quanto mais cedo renovar, menos paga.

O valor da inscrição anual depende do mês em que paga, e soma-se sempre o seguro escolar (30 €):
- 21 a 31 de maio: 375 €
- 1 a 30 de junho: 435 €
- 1 a 31 de julho: 490 €
- a partir de 1 de agosto: 545 €

Como renovar: no portal, vá a O Meu Curso > Renovações, escolha o curso, aceite os Termos e Condições e o preçário e pague os dois emolumentos (inscrição anual e seguro escolar). A renovação só fica concluída depois de pagar os dois. Depois disso é informado quando estiver inscrito nas unidades curriculares e os valores forem lançados.

Quem fez exame na época especial de conclusão de curso (incluindo a de trabalhador-estudante) e não concluiu pode renovar em agosto com o valor de junho.

As condições de frequência e o preçário de cada ciclo (licenciatura, mestrado, doutoramento, presencial e EaD) estão nos documentos da FAQ "Renovações" no portal.

Fonte: FAQs do Portal do Estudante IADE (consultadas em dezembro de 2026). Em caso de dúvida, prevalece a informação do portal.', 'renovação, renovar matrícula, inscrição anual, seguro escolar, ano letivo, 2026/2027, preço renovação'),
((SELECT id FROM departamentos WHERE codigo = 'ACAD'), 'Renovar em regime de Disciplinas Isoladas (licenciatura)', 'Quem está em Disciplinas Isoladas renova a inscrição para 2026/2027 depois de reunir as condições de ingresso no ciclo de estudos que quer seguir. Aplica-se ao regime presencial e ao EaD.

Valores: registo de renovação (candidatura) 200 €; inscrição anual de 375 € em maio, 435 € em junho, 490 € em julho e 545 € a partir de 1 de agosto; seguro escolar 30 €. Quem passa a estudante regular paga o valor de renovação mais baixo, desde que se inscreva no mês em que reúne as condições de acesso.

Para passar a estudante regular precisa de uma destas situações:
- 12.º ano, com a Ficha ENES 2026;
- mudança de curso, transferência ou titular de curso superior, com certificado da universidade de origem e Ficha ENES;
- provas de Maiores de 23, Estatuto de Estudante Internacional ou ensino profissional e artístico: só depois de saírem os resultados (ver os editais).

Pode continuar em Disciplinas Isoladas até um máximo de 60 ECTS.

Documentos: Boletim de Disciplinas Isoladas (se continuar no regime), Boletim de Candidatura Geral e Boletim de Admissão, condições de frequência e preçário da licenciatura, e a autorização de débito direto (recomendada).

Onde: Portal do Estudante > Pedidos > Outros Pedidos, com o assunto "Renovação Ano Letivo 2026/2027" e todos os documentos em anexo. A renovação só fica concluída depois de pagar todos os valores.

Fonte: FAQs do Portal do Estudante IADE (consultadas em dezembro de 2026). Em caso de dúvida, prevalece a informação do portal.', 'disciplinas isoladas, renovação, 60 ECTS, estudante regular, ficha ENES, maiores de 23, EaD'),
((SELECT id FROM departamentos WHERE codigo = 'ACAD'), 'Renovar em regime de Disciplinas Isoladas (mestrado)', 'Em mestrado, a renovação em Disciplinas Isoladas para 2026/2027 faz-se depois de reunir as condições de ingresso.

Valores: registo de renovação (candidatura) 200 €; inscrição anual de 375 € (21 a 31 de maio), 435 € (junho), 490 € (julho) ou 545 € (a partir de 1 de agosto); seguro escolar 30 €.

Para passar a estudante regular tem de ser titular de uma licenciatura ou equivalente, de um grau estrangeiro reconhecido com os objetivos de uma licenciatura, ou ter um currículo escolar, científico ou profissional reconhecido como adequado.

Entre os documentos pedidos estão o certificado de habilitações com a média de conclusão e o curriculum vitae.

Onde: Portal do Estudante > Pedidos > Outros Pedidos, com o assunto "Renovação Ano Letivo 2026/2027" e os documentos em anexo. A renovação só fica concluída depois de pagar todos os valores.

Fonte: FAQs do Portal do Estudante IADE (consultadas em dezembro de 2026). Em caso de dúvida, prevalece a informação do portal.', 'mestrado, disciplinas isoladas, renovação, licenciatura, curriculum vitae, certificado de habilitações'),
((SELECT id FROM departamentos WHERE codigo = 'ACAD'), 'Cartão de estudante digital', 'O cartão de estudante está no seu perfil do Portal do Estudante (canto superior direito da página inicial).

O cartão digital vale para todos os efeitos académicos e institucionais, tal como o cartão físico.

Se o cartão não tiver fotografia, envie uma foto em JPEG através de Portal do Estudante > Pedidos e aguarde que apareça no cartão.

Fonte: FAQs do Portal do Estudante IADE (consultadas em dezembro de 2026). Em caso de dúvida, prevalece a informação do portal.', 'cartão de estudante, cartão digital, fotografia, perfil, identificação'),
((SELECT id FROM departamentos WHERE codigo = 'ACAD'), 'Declaração de matrícula e outros documentos', 'Para pedir qualquer documento, a sua situação na tesouraria tem de estar regularizada.

Gratuitos e imediatos: a declaração de matrícula e a declaração para o passe Sub23 descarregam-se em O Meu Curso > Os Meus Documentos.

Pagos: só são aceites quando pedidos em Pedidos. Depois de os Serviços Académicos verificarem o pedido, o valor aparece na sua Área Financeira. O documento só é emitido depois de pagar, e o pedido é anulado se não pagar em 10 dias úteis. O preçário está nas FAQs, em Serviços Académicos > Preçário.

Prazos: contam a partir da data de pagamento. A emissão urgente (5 dias úteis) custa mais 50 % do valor do documento; em agosto não há taxa de urgência.

Fonte: FAQs do Portal do Estudante IADE (consultadas em dezembro de 2026). Em caso de dúvida, prevalece a informação do portal.', 'declaração de matrícula, passe sub23, documentos, certidão, os meus documentos, emitir documento, urgência'),
((SELECT id FROM departamentos WHERE codigo = 'ACAD'), 'Diploma, carta de curso e documentos pagos', 'Estes documentos pedem-se em Pedidos e são pagos:
- Diploma: indica o grau, a data de conclusão e a média final; vem sempre com o Suplemento ao Diploma. É o documento indicado para candidaturas a emprego.
- Suplemento ao Diploma: cerca de 10 páginas, bilingue (português e inglês), com o enquadramento do curso e as notas de cada unidade curricular.
- Carta de curso (licenciatura ou mestrado): uma página com o grau, a data de conclusão e a classificação qualitativa, entregue numa caixa em tubo.
- Programas autenticados das unidades curriculares (conteúdos, metodologia, bibliografia e ECTS).
- Certificado de frequência, com o aproveitamento no curso.
- Declarações específicas, com a informação de que precisar.
- Horário autenticado das unidades curriculares em que está inscrito.

O pagamento faz-se na Área Financeira depois de o pedido ser verificado (ver o artigo "Declaração de matrícula e outros documentos").

Fonte: FAQs do Portal do Estudante IADE (consultadas em dezembro de 2026). Em caso de dúvida, prevalece a informação do portal.', 'diploma, suplemento ao diploma, carta de curso, certificado de frequência, programas autenticados, conclusão do curso'),
((SELECT id FROM departamentos WHERE codigo = 'ACAD'), 'Creditações (equivalências)', 'Unidades curriculares feitas noutra instituição de ensino superior: peça a creditação em Pedidos > Creditações Externas, com o assunto "Creditações", e anexe o certificado de habilitações ou diploma com notas e os conteúdos programáticos autenticados das unidades curriculares.

Depois de Disciplinas Isoladas, como estudante regular: peça a creditação das unidades curriculares que fez nesse regime em Pedidos > Creditações, com o assunto "Creditações Disciplinas Isoladas". Enquanto não o fizer, essas avaliações não contam no seu processo de estudante regular.

Mobilidade internacional: Pedidos > Creditações Outgoing, com o assunto "Creditações Outgoing", anexando a proposta de reconhecimento de estudos validada pelo coordenador e o Transcript of Records da universidade de acolhimento.

Prazos e custo: o pedido pode ser feito até 15 dias úteis depois do início do semestre e tem resposta em até 60 dias úteis. Não tem custo.

Fonte: FAQs do Portal do Estudante IADE (consultadas em dezembro de 2026). Em caso de dúvida, prevalece a informação do portal.', 'creditações, equivalências, outra universidade, mobilidade, erasmus, transcript of records, disciplinas isoladas'),
((SELECT id FROM departamentos WHERE codigo = 'ACAD'), 'Estatuto de trabalhador-estudante e outros estatutos', 'Prazo: se começa o ano letivo já a trabalhar, tem um mês desde a inscrição ou renovação para pedir o estatuto; se começa a trabalhar durante o ano, tem um mês desde o início da atividade. Fora destes prazos paga uma propina suplementar de 30 €.

Como pedir: junte o contrato de trabalho, a declaração da Segurança Social ou, em turnos rotativos, uma declaração da empresa, e submeta em Pedidos > Estatutos - Trabalhador Estudante, com o assunto "Estatuto Trabalhador Estudante".

Importante:
- para ter acesso à época especial de trabalhador-estudante, o pedido tem de ser feito até ao último dia de aulas do 2.º semestre;
- o estatuto renova-se todos os anos;
- estágios curriculares e extracurriculares não profissionais não dão direito ao estatuto.

Outros estatutos (dirigente associativo, atleta de alto rendimento, militar, grávidas, mães e pais, necessidades educativas especiais, entre outros) também dão direito a uma época especial. Peça-os no Portal do Estudante com a documentação que comprova o regime.

Fonte: FAQs do Portal do Estudante IADE (consultadas em dezembro de 2026). Em caso de dúvida, prevalece a informação do portal.', 'trabalhador-estudante, estatuto, época especial, contrato de trabalho, atleta, dirigente associativo'),
((SELECT id FROM departamentos WHERE codigo = 'ACAD'), 'Mestrado: registar o tema e o tipo de trabalho final', 'O trabalho final de mestrado pode ser uma dissertação, um trabalho de projeto ou o relatório de um estágio profissional. O tema e o orientador registam-se com o modelo certo:
- dissertação: MOD-158;
- projeto: MOD-159;
- estágio: MOD-160.

Submeta o registo em Pedidos > Registo Trabalho Final, com o assunto "Registo de Tipologia", só depois de ter as assinaturas do(s) orientador(es) e do coordenador do mestrado. O coordenador de curso é quem esclarece dúvidas sobre tema, orientador e tipologia.

O registo só é validado quando estiver inscrito em regime regular. Na escolha do trabalho final, tenha em conta o seu plano de estudos.

Fonte: FAQs do Portal do Estudante IADE (consultadas em dezembro de 2026). Em caso de dúvida, prevalece a informação do portal.', 'mestrado, dissertação, tema, orientador, MOD-158, projeto, estágio, registo de tipologia'),
((SELECT id FROM departamentos WHERE codigo = 'ACAD'), 'Mestrado: entregar o trabalho final', 'Prazo: a versão final da dissertação, do projeto ou do relatório de estágio entrega-se até 19 de junho de 2026.

Documentos a incluir:
- curriculum vitae em formato digital;
- parecer do orientador;
- declaração de depósito em repositório digital;
- declaração de compromisso anti-plágio;
- capa de acordo com o curso;
- trabalho final em formato digital, segundo o modelo.

Submeta em Pedidos > Registo Trabalho Final, com o assunto "Entrega Trabalho Final Mestrado". Se os ficheiros forem grandes, carregue-os no WeTransfer e cole a ligação no texto do pedido.

Fonte: FAQs do Portal do Estudante IADE (consultadas em dezembro de 2026). Em caso de dúvida, prevalece a informação do portal.', 'mestrado, entrega, trabalho final, dissertação, anti-plágio, repositório, prazo de entrega'),
((SELECT id FROM departamentos WHERE codigo = 'ACAD'), 'Mestrado: prorrogação e ano suplementar', 'Se não entregar o trabalho final até à data do calendário académico, pode pedir uma prorrogação de 3 meses (entrega até 30 de setembro de 2026) com um emolumento de 285 €. Pedidos depois de 19 de junho de 2026 custam mais 50 % (427,50 €). A prorrogação só pode ser pedida uma vez no mestrado: Pedidos > Prorrogação da Entrega do Trabalho Final, com o assunto "Prorrogação da Entrega do Trabalho Final".

Se mesmo assim não entregar, pode renovar por um ano suplementar: inscrição anual, seguro escolar e uma propina de 1200 € (10 mensalidades de 120 €). O ano suplementar também só é possível uma vez.

Se não terminar no ano suplementar, tem de renovar a matrícula, inscrever-se na unidade curricular de dissertação, projeto ou estágio e pagar a propina correspondente aos respetivos ECTS.

Fonte: FAQs do Portal do Estudante IADE (consultadas em dezembro de 2026). Em caso de dúvida, prevalece a informação do portal.', 'mestrado, prorrogação, prazo, ano suplementar, dissertação atrasada, 285'),
((SELECT id FROM departamentos WHERE codigo = 'ACAD'), 'Exames sobrepostos', 'Se tiver dois exames à mesma hora, submeta um pedido em Pedidos > Sobreposição de Exames a explicar a situação, pelo menos 2 dias úteis antes dos exames, e indique a unidade curricular que quer fazer primeiro. O outro exame passa para a época seguinte, com as regras da época original.

Fonte: FAQs do Portal do Estudante IADE (consultadas em dezembro de 2026). Em caso de dúvida, prevalece a informação do portal.', 'exames sobrepostos, sobreposição, dois exames, mesma hora, época'),
((SELECT id FROM departamentos WHERE codigo = 'ACAD'), 'Mudar de curso', 'Para mudar para outro curso da mesma instituição ou do grupo, faça o pedido em Pedidos > Mudanças, com o assunto "Mudança de curso".

Só é possível se tiver uma forma de ingresso válida no curso de destino e até 10 dias úteis depois do início do semestre. Se mudar no 2.º semestre, fica em Disciplinas Isoladas até se inscrever no novo ano letivo.

Fonte: FAQs do Portal do Estudante IADE (consultadas em dezembro de 2026). Em caso de dúvida, prevalece a informação do portal.', 'mudar de curso, mudança de curso, transferência interna'),
((SELECT id FROM departamentos WHERE codigo = 'ACAD'), 'Inscrição em unidades curriculares (normais, optativas e em atraso)', 'Todas as inscrições pedem-se em Pedidos > Inscrições e o prazo é de 10 dias úteis depois do início do semestre.
- Unidades curriculares e extracurriculares: assunto "Inscrição Unidades Curriculares".
- Optativas: assunto "Inscrição Unidades Curriculares Optativas". As vagas são limitadas e preenchidas por ordem de inscrição; a direção do curso escolhe que optativas abrem.
- Em atraso: assunto "Inscrição Unidades Curriculares em Atraso". São de inscrição obrigatória e prioritária no ano seguinte. Em avaliação contínua soma-se à propina o valor dos ECTS da unidade curricular (ver o preçário); em avaliação final fica inscrito diretamente no exame da época normal e paga só a inscrição.

Fonte: FAQs do Portal do Estudante IADE (consultadas em dezembro de 2026). Em caso de dúvida, prevalece a informação do portal.', 'inscrição, unidades curriculares, optativas, cadeiras em atraso, avaliação contínua, avaliação final, ECTS'),
((SELECT id FROM departamentos WHERE codigo = 'ACAD'), 'Mudar de turma ou de turno', 'Os pedidos de mudança de turma ou turno são feitos pelo estudante no portal, até 10 dias úteis depois do início do semestre.

São analisados conforme haja vaga e por esta ordem de critérios: data de matrícula na instituição, atletas de alta competição, estudantes de Disciplinas Isoladas inscritos no ensino secundário e trabalhadores-estudantes (com contrato e descontos para a Segurança Social).

Fonte: FAQs do Portal do Estudante IADE (consultadas em dezembro de 2026). Em caso de dúvida, prevalece a informação do portal.', 'mudar de turma, turno, horário, troca de turma'),
((SELECT id FROM departamentos WHERE codigo = 'ACAD'), 'Atualizar dados pessoais', 'Para mudar nome, morada, documento de identificação ou outros dados, vá a Pedidos > Alteração de Dados Pessoais e indique o que quer alterar. Se for o documento de identificação, anexe uma cópia.

Fonte: FAQs do Portal do Estudante IADE (consultadas em dezembro de 2026). Em caso de dúvida, prevalece a informação do portal.', 'dados pessoais, morada, nome, documento de identificação, alterar dados'),
((SELECT id FROM departamentos WHERE codigo = 'ACAD'), 'Anular a inscrição no ano ou numa unidade curricular', 'Ano letivo: depois de ler as condições de frequência que aceitou na admissão ou renovação, peça em Pedidos > Anulações, com o assunto "Anulação de Inscrição".

Unidade curricular: pode anular até 10 dias úteis depois do início do semestre. Unidades curriculares em atraso não podem ser anuladas, porque são de inscrição obrigatória.

Fonte: FAQs do Portal do Estudante IADE (consultadas em dezembro de 2026). Em caso de dúvida, prevalece a informação do portal.', 'anular inscrição, anulação, desistir, cancelar matrícula, unidade curricular'),
((SELECT id FROM departamentos WHERE codigo = 'ACAD'), 'Horários das turmas', 'Os horários das licenciaturas, mestrados e doutoramentos do IADE estão publicados em horariosturmas.europeia.pt (UE_IADE > Horários Turmas). O horário das aulas no portal ajusta-se ao fuso horário de onde está ligado.

Fonte: FAQs do Portal do Estudante IADE (consultadas em dezembro de 2026). Em caso de dúvida, prevalece a informação do portal.', 'horários, horário das aulas, turmas, calendário de aulas'),
((SELECT id FROM departamentos WHERE codigo = 'ACAD'), 'Procedimentos de emergência nos campus', 'Cada campus tem o seu procedimento de emergência, disponível em PDF nas FAQs do portal (Segurança e Emergência): Quinta do Bom Nome e Oriente Green Campus. Conheça o do campus onde tem aulas, em especial os pontos de encontro e as saídas.

Fonte: FAQs do Portal do Estudante IADE (consultadas em dezembro de 2026). Em caso de dúvida, prevalece a informação do portal.', 'emergência, segurança, evacuação, incêndio, campus, Quinta do Bom Nome, Oriente Green Campus'),
((SELECT id FROM departamentos WHERE codigo = 'ACAD'), 'Eleições para o Conselho Pedagógico 2026/2027', 'O Conselho Pedagógico pronuncia-se sobre métodos de ensino, avaliação, calendários e funcionamento dos cursos, e tem representantes eleitos pelos estudantes.

O ato eleitoral foi a 11 e 12 de novembro de 2026, por voto eletrónico, e podiam votar todos os estudantes com inscrição ativa em cursos que conferem grau. A ata com os resultados, a convocatória, o despacho n.º 124 e o caderno eleitoral estão nas FAQs do portal (Publicações Institucionais).

Fonte: FAQs do Portal do Estudante IADE (consultadas em dezembro de 2026). Em caso de dúvida, prevalece a informação do portal.', 'conselho pedagógico, eleições, votar, representantes dos estudantes, voto eletrónico'),
((SELECT id FROM departamentos WHERE codigo = 'FIN'), 'Quando pagar as propinas', 'No primeiro mês do curso a propina vence no dia 15. As mensalidades seguintes vencem no dia 5 de cada mês; se não for dia útil, passa para o dia útil seguinte. Com débito direto, o valor é debitado na data de vencimento.

Desconto de pronto pagamento: tem 3 % de desconto se pagar todas as propinas do ano letivo até à data de vencimento da primeira.

Fonte: FAQs do Portal do Estudante IADE (consultadas em dezembro de 2026). Em caso de dúvida, prevalece a informação do portal.', 'propinas, data de pagamento, vencimento, mensalidade, dia 5, pronto pagamento, desconto'),
((SELECT id FROM departamentos WHERE codigo = 'FIN'), 'Formas de pagar as propinas e débito direto', 'Na Área Financeira do Portal do Estudante pode pagar logo por referência Multibanco, MB WAY ou Flywire. Também pode pagar por débito direto (obrigatório para quem tem uma bolsa promocional) ou presencialmente com cartão de débito.

Ativar o débito direto ou mudar de conta: submeta um pedido em Pedidos > Assuntos Financeiros com a autorização de débito direto preenchida e assinada.

Se não tinha saldo na data do débito: o débito direto só é tentado uma vez por mês, por isso pague com outro meio o mais depressa possível.

Fonte: FAQs do Portal do Estudante IADE (consultadas em dezembro de 2026). Em caso de dúvida, prevalece a informação do portal.', 'pagar propinas, multibanco, MB WAY, Flywire, débito direto, IBAN, conta bancária, cartão de débito'),
((SELECT id FROM departamentos WHERE codigo = 'FIN'), 'Propinas em atraso', 'Se não pagar até à data de vencimento é cobrada uma propina suplementar de 30 €.

Enquanto houver dívida, não pode fazer exames nem obter documentos (declarações, diplomas, certificados) relativos a esse período e, quando a lei o permitir, pode perder o acesso aos materiais de apoio do curso.

Fonte: FAQs do Portal do Estudante IADE (consultadas em dezembro de 2026). Em caso de dúvida, prevalece a informação do portal.', 'propinas em atraso, dívida, multa, 30 euros, exames bloqueados, regularizar'),
((SELECT id FROM departamentos WHERE codigo = 'FIN'), 'Pagamento que não aparece ou valores errados', 'Se 72 horas depois de pagar o pagamento ainda não aparecer nos recibos, envie o comprovativo em Pedidos > Assuntos Financeiros. Com débito direto, espere 4 a 5 dias úteis antes de o fazer.

Se os valores das propinas estiverem errados, contacte os serviços pelo mesmo caminho: Pedidos > Assuntos Financeiros.

Fonte: FAQs do Portal do Estudante IADE (consultadas em dezembro de 2026). Em caso de dúvida, prevalece a informação do portal.', 'pagamento não aparece, comprovativo, recibo, valores errados, propina errada, cobrança'),
((SELECT id FROM departamentos WHERE codigo = 'FIN'), 'Bolsas de estudo da DGES', 'A bolsa da DGES é um apoio anual do Estado, a fundo perdido, para estudantes de licenciatura ou mestrado (ou estágio profissional obrigatório) cujo agregado familiar não tem recursos suficientes. É atribuída para o ano letivo completo e cobre apenas propinas. O site da DGES tem as condições e um simulador.

Pedir credenciais: em Pedidos > Bolsas, anexe o Formulário de Pré-Registo Universidade Europeia preenchido (se ainda não tem senha de acesso).

Incapacidade igual ou superior a 60 %: o processo é feito pelo próprio estudante no site da DGES, onde pede as credenciais e faz a candidatura.

Mudou de instituição? Use as credenciais que já tem e, na página de bolsa, peça a mudança de instituição antes de submeter o processo.

Fonte: FAQs do Portal do Estudante IADE (consultadas em dezembro de 2026). Em caso de dúvida, prevalece a informação do portal.', 'bolsa, DGES, bolsa de estudo, ação social, credenciais, candidatura a bolsa, incapacidade'),
((SELECT id FROM departamentos WHERE codigo = 'IT'), 'Autenticação multifator (MFA)', 'A autenticação multifator acrescenta uma segunda verificação à palavra-passe (que se mantém) e reduz em cerca de 99 % o risco de acesso indevido à conta. É exigida em todas as plataformas da universidade.

Para a configurar, siga o Manual Microsoft Authenticator (MFA), disponível nas FAQs do portal. Para dificuldades técnicas com a MFA, use o formulário de suporte indicado nessa FAQ, que é exclusivo para problemas de MFA.

Fonte: FAQs do Portal do Estudante IADE (consultadas em dezembro de 2026). Em caso de dúvida, prevalece a informação do portal.', 'MFA, autenticação multifator, Microsoft Authenticator, segundo fator, código, telemóvel'),
((SELECT id FROM departamentos WHERE codigo = 'IT'), 'Mudar a password ou password expirada', 'A mudança de password afeta todas as plataformas: email da universidade, computadores dos laboratórios e Portal do Estudante.

Na plataforma PWM (gestão de passwords), entre com os dados do Campus Virtual, escolha Mudar Password, leia a mensagem, introduza a password atual e a nova duas vezes. Espere pela mensagem de sucesso; a sessão termina e deve fechar o browser.

Regras da nova password:
- pelo menos uma maiúscula, uma minúscula e um número ou carácter especial;
- não pode conter o nome de utilizador;
- só pode ser mudada uma vez a cada 24 horas;
- não pode repetir nenhuma das últimas 12.

No email, a nova password pode demorar até 1 hora a sincronizar com o Office 365.

Nos computadores da universidade (domínio UEALUNOS), depois de entrar com o número de estudante, prima Ctrl + Alt + Del, escolha Change Password e indique a password atual e a nova.

Fonte: FAQs do Portal do Estudante IADE (consultadas em dezembro de 2026). Em caso de dúvida, prevalece a informação do portal.', 'password expirada, mudar password, alterar palavra-passe, PWM, campus virtual, UEALUNOS'),
((SELECT id FROM departamentos WHERE codigo = 'IT'), 'Recuperar a password esquecida', 'Na plataforma PWM escolha "Password Esquecida", indique o login do Campus Virtual ou o email universitário e carregue em Busca. Escolha receber o código de segurança por email ou SMS (para o contacto registado nos Serviços Académicos), introduza o código e carregue em Verificar Código.

Aceite a mensagem, defina a nova password (uma maiúscula, uma minúscula e um número ou carácter especial, sem o nome de utilizador), carregue em Mudar a Senha e espere pela mensagem de sucesso. Depois feche o browser: a nova password serve para o Campus Virtual, os computadores e o email.

Para usar esta opção precisa de ter um email e um telemóvel registados.

Fonte: FAQs do Portal do Estudante IADE (consultadas em dezembro de 2026). Em caso de dúvida, prevalece a informação do portal.', 'esqueci a password, recuperar password, password esquecida, código SMS, PWM, sem acesso à conta'),
((SELECT id FROM departamentos WHERE codigo = 'IT'), 'Número de estudante e contas', 'O número de estudante é a sua identificação na universidade, o seu login nas plataformas online (Campus Virtual e computadores da universidade) e a base do seu email institucional (@iade.pt). Indique-o sempre que contactar um serviço.

A mesma password serve para o Portal do Estudante, o Campus Virtual, o email da universidade e os computadores dos laboratórios. A password inicial é comunicada pelos Serviços Académicos; mude-a no primeiro acesso.

Fonte: FAQs do Portal do Estudante IADE (consultadas em dezembro de 2026). Em caso de dúvida, prevalece a informação do portal.', 'número de estudante, login, utilizador, conta, email institucional, mesma password'),
((SELECT id FROM departamentos WHERE codigo = 'IT'), 'Email institucional e OneDrive', 'Cada estudante tem uma conta Office 365 A1 com 100 GB, gratuita enquanto for estudante, com as aplicações Microsoft online no browser, em PC, Mac e dispositivos móveis.

Abra o email no menu "My email" do Portal do Estudante, com o login do email institucional e a password do Campus.

O OneDrive (100 GB) guarda ficheiros online. Como os ficheiros das aulas só ficam nos computadores da universidade, guarde-os no seu OneDrive: entre com o email institucional, escolha OneDrive e use Carregar ou arraste os ficheiros para a janela.

Fonte: FAQs do Portal do Estudante IADE (consultadas em dezembro de 2026). Em caso de dúvida, prevalece a informação do portal.', 'email institucional, office 365, outlook, onedrive, 100 GB, armazenamento, my email'),
((SELECT id FROM departamentos WHERE codigo = 'IT'), 'VPN para acesso remoto (FortiClient)', 'A VPN dá acesso, em qualquer lugar, a recursos que normalmente só funcionam nos campus, como a b-on e a Euromonitor Passport. É exclusiva de estudantes e docentes.

1. Leia o manual de instalação do seu sistema (Windows, Mac, iOS ou Android), disponível nas FAQs do portal.
2. Instale o FortiClient VPN.
3. Entre com o número de estudante como utilizador e a mesma password do Canvas.

Instale a VPN fora da rede Wi-Fi da universidade (fora do campus ou com dados móveis).

Fonte: FAQs do Portal do Estudante IADE (consultadas em dezembro de 2026). Em caso de dúvida, prevalece a informação do portal.', 'VPN, FortiClient, acesso remoto, b-on, Euromonitor, fora do campus'),
((SELECT id FROM departamentos WHERE codigo = 'IT'), 'Canvas e contacto do suporte informático', 'O manual do utilizador do Canvas, com todas as funcionalidades da plataforma, está nas FAQs do portal (Suporte Informático > CANVAS).

Para problemas informáticos, contacte a equipa de suporte em O Meu Curso > Pedidos > Suporte IT.

Fonte: FAQs do Portal do Estudante IADE (consultadas em dezembro de 2026). Em caso de dúvida, prevalece a informação do portal.', 'canvas, manual, plataforma de ensino, suporte informático, helpdesk, IT');
