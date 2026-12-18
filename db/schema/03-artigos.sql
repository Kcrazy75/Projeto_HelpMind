-- =====================================================================
-- Help Mind - Base de conhecimento: 47 artigos adicionais
-- Respostas às dúvidas mais frequentes, para a IA responder sozinha
-- (procedimentos genéricos de uma instituição fictícia: validar com os
-- serviços reais antes de usar em produção).
--
-- Pode correr mais do que uma vez: só insere os artigos que ainda não existem
-- (pelo título). Numa instalação nova corre automaticamente depois de 02-dados.sql.
-- =====================================================================

SET NAMES utf8mb4;

INSERT INTO artigos (departamento_id, titulo, conteudo, palavras_chave)
SELECT d.id, n.titulo, n.conteudo, n.palavras_chave
FROM (
    SELECT 'IT' AS codigo, 'Alterar a password da conta institucional' AS titulo,
        'Para mudar a password (que é a mesma do portal do aluno, do email e do Wi-Fi), entre no portal do aluno e abra Perfil > Segurança > Alterar password. A nova password tem de ter pelo menos 10 caracteres, com letras e números, e não pode repetir as últimas três. Depois de a mudar, atualize-a também no Wi-Fi EE-Students e na aplicação de email do telemóvel, porque os dispositivos com a password antiga deixam de conseguir entrar.' AS conteudo,
        'alterar password, altero a password, como altero, alterar a palavra-passe, mudar palavra-passe, mudo a password, mudar a password do email, trocar password, nova password, palavra-passe do email, conta institucional' AS palavras_chave
    
    UNION ALL SELECT 'IT', 'Conta institucional bloqueada',
        'A conta é bloqueada automaticamente durante 30 minutos depois de 5 tentativas de login falhadas. Aguarde esse tempo e tente de novo com cuidado. Se não se lembrar da password, use a opção "Esqueci-me da password" no portal do aluno. Se a conta continuar bloqueada depois de 30 minutos, abra um pedido indicando o seu número de estudante ou de colaborador.',
        'conta bloqueada, bloqueio, tentativas, login falhado, acesso negado, não consigo entrar'
    
    UNION ALL SELECT 'IT', 'Autenticação de dois fatores (2FA): novo telemóvel ou telemóvel perdido',
        'Se trocou de telemóvel, entre no portal com o telemóvel antigo e, em Perfil > Segurança > Autenticação de dois fatores, registe o novo dispositivo antes de desinstalar a aplicação do antigo. Se perdeu o telemóvel ou já não tem acesso ao antigo, use um dos códigos de recuperação que guardou quando ativou o 2FA. Sem códigos de recuperação, abra um pedido: por segurança, a reposição do 2FA exige a verificação da sua identidade.',
        'dois fatores, 2fa, autenticação, código, telemóvel novo, perdi o telemóvel, authenticator, verificação'
    
    UNION ALL SELECT 'IT', 'Configurar o Wi-Fi EE-Students no iPhone e no Android',
        'iPhone: escolha a rede EE-Students, introduza o email institucional completo e a password do portal, e aceite o certificado quando aparecer. Android: escolha EE-Students, método EAP PEAP, autenticação de fase 2 MSCHAPV2, certificado de CA "Utilizar certificados do sistema", domínio helpmind.pt, identidade = email institucional completo. Se já tinha a rede guardada com uma password antiga, esqueça a rede e volte a ligar.',
        'wifi, wi-fi, ee-students, iphone, android, telemóvel, configurar, certificado, rede, não aceita a password'
    
    UNION ALL SELECT 'IT', 'Email institucional no telemóvel (Outlook)',
        'Instale a aplicação Microsoft Outlook, escolha Adicionar conta e introduza o email institucional completo. Será redirecionado para a página de login da instituição, onde usa a password do portal e confirma o segundo fator. Outras aplicações de email também funcionam se suportarem contas Microsoft 365 (Exchange). Se a aplicação pedir a password repetidamente, remova a conta e adicione-a de novo.',
        'email, correio, outlook, telemóvel, configurar email, microsoft 365, exchange, mensagens'
    
    UNION ALL SELECT 'IT', 'Instalar o Microsoft Office e usar o Teams',
        'Estudantes e docentes têm acesso gratuito ao Microsoft 365 enquanto estiverem inscritos. Para instalar o Office num computador pessoal, entre em office.com com o email institucional e escolha Instalar aplicações (até 5 dispositivos). Para o Teams, use sempre a conta institucional: se a aplicação entrar com uma conta pessoal, termine a sessão (canto superior direito > Terminar sessão) e entre de novo com o email da instituição.',
        'office, word, excel, powerpoint, microsoft 365, teams, instalar office, licença office'
    
    UNION ALL SELECT 'IT', 'Software para as unidades curriculares (SPSS, Visual Studio, MATLAB)',
        'O software licenciado pela instituição está no portal do aluno, em Serviços > Software. Cada programa tem as instruções de instalação e a chave ou o servidor de licenças. Alguns programas, como o MATLAB ou o SPSS, só ativam a licença dentro da rede da instituição ou com a VPN ligada. O Visual Studio e outras ferramentas de programação estão disponíveis através do programa de licenças para ensino da Microsoft, no mesmo menu.',
        'software, programa, licença, spss, matlab, visual studio, instalar, descarregar, onde descarrego, download, estatística'
    
    UNION ALL SELECT 'IT', 'Imprimir nas impressoras do campus',
        'As impressoras do campus funcionam com o cartão de estudante. Envie o documento a partir de um computador do campus ou do seu portátil (instale a impressora seguindo as instruções em Serviços > Impressão no portal) e depois levante-o em qualquer impressora encostando o cartão ao leitor. Os trabalhos que não forem levantados em 24 horas são apagados e não são cobrados. O saldo de impressão carrega-se no portal, em Serviços > Impressão.',
        'imprimir, como imprimo, impressão, impressora, impressoras, fotocópias, cartão, saldo de impressão, biblioteca, portátil'
    
    UNION ALL SELECT 'IT', 'Emails suspeitos (phishing)',
        'A instituição nunca pede a sua password por email, SMS ou telefone. Se recebeu uma mensagem a pedir dados de acesso, a dizer que a conta vai ser desativada ou com links estranhos, não clique nos links nem responda. No Outlook, use Reportar > Phishing para nos enviar a mensagem e depois apague-a. Se já introduziu a password num site suspeito, altere-a imediatamente no portal e abra um pedido.',
        'phishing, email suspeito, pedem a password, pedir os meus dados, dados de acesso, é seguro, fraude, burla, link, spam'
    
    UNION ALL SELECT 'IT', 'Submeter trabalhos no Canvas: ficheiros grandes e erros',
        'O limite por ficheiro nas entregas do Canvas é de 500 MB. Para ficheiros maiores (vídeos, projetos), coloque-os na drive institucional (OneDrive), partilhe com os docentes e entregue o link. Se a submissão der erro ou a página ficar em branco, experimente outro browser, confirme que o nome do ficheiro não tem caracteres especiais e guarde uma captura de ecrã do erro com a hora. Se o prazo estiver a terminar, envie de imediato o trabalho por email ao docente com essa captura, como prova de entrega.',
        'submeter, submissão, entrega, trabalho, ficheiro grande, upload, erro, canvas, moodle, prazo'
    
    UNION ALL SELECT 'IT', 'Gravações das aulas no Canvas',
        'As gravações ficam na unidade curricular do Canvas, no separador Gravações, normalmente até 24 horas depois da aula. Só aparecem se o docente tiver gravado a aula e publicado a gravação. Se a gravação não aparecer passados dois dias, pergunte primeiro ao docente se a aula foi gravada; se foi, abra um pedido com o nome da UC e a data da aula.',
        'gravação, gravações, aula gravada, vídeo, canvas, aulas online, ver aula'
    
    UNION ALL SELECT 'IT', 'Guardar ficheiros na drive institucional (OneDrive)',
        'Cada conta institucional tem 1 TB de espaço no OneDrive. Entre em office.com e abra o OneDrive, ou instale a aplicação para sincronizar uma pasta do computador. Se não vê ficheiros que tinha guardado, verifique a Reciclagem do OneDrive, onde os ficheiros apagados ficam 93 dias. Ao terminar o curso, a conta é desativada: transfira os seus ficheiros antes disso.',
        'drive, onedrive, ficheiros, guardar, nuvem, armazenamento, ficheiros desapareceram, reciclagem'
    
    UNION ALL SELECT 'IT', 'Empréstimo de portáteis na biblioteca',
        'A biblioteca empresta portáteis por períodos de 4 horas, para uso dentro do campus. O empréstimo faz-se no balcão com o cartão de estudante. Os portáteis vêm com o software base instalado e ligam-se automaticamente à rede EE-Students. Se o portátil tiver algum problema, entregue-o no balcão e peça outro.',
        'portátil, empréstimo, biblioteca, computador emprestado, carregador'
    
    UNION ALL SELECT 'FIN', 'Segunda via da referência de pagamento',
        'As referências Multibanco de todas as prestações estão no portal do aluno, em Conta Corrente. Se uma referência expirou ou deu erro, use o botão "Gerar nova referência" ao lado da prestação. Também pode pagar por MB Way ou cartão no mesmo ecrã.',
        'segunda via, referência, multibanco, nova referência, referência expirada, referência não funciona'
    
    UNION ALL SELECT 'FIN', 'Prazos e prestações das propinas',
        'A propina anual pode ser paga de uma só vez, no início do ano letivo, ou em 10 prestações mensais, de outubro a julho. Cada prestação vence no dia 10 do mês. As datas e os valores de cada prestação estão no portal do aluno, em Conta Corrente.',
        'prestações, prazo, prazos, mensalidade, quando pagar, data limite, vencimento, pagar propina'
    
    UNION ALL SELECT 'FIN', 'Pagamentos em atraso: juros e consequências',
        'Uma prestação paga depois do dia de vencimento tem os juros de mora definidos no regulamento de propinas, que são calculados automaticamente na Conta Corrente. Com prestações em atraso há mais de 30 dias, o acesso a certidões, pautas e inscrições em exames fica suspenso até a dívida ser regularizada. O valor em dívida, já com os juros, aparece em Conta Corrente e pode ser pago de imediato por Multibanco, MB Way ou cartão. Se pagou dentro do prazo e mesmo assim aparecem juros, abra um pedido com o comprovativo.',
        'valor em dívida, quanto devo, regularizar dívida, atraso, atrasada, atrasado, pagar atrasado, propina atrasada, fora do prazo, juros, multa, mora, penalização, dívida, suspenso'
    
    UNION ALL SELECT 'FIN', 'Pagamento feito mas não registado na Conta Corrente',
        'Pagamentos por Multibanco e MB Way ficam registados em 2 a 3 dias úteis; transferências bancárias podem demorar até 5 dias úteis. Se esse prazo já passou e o pagamento continua por registar, abra um pedido com o comprovativo (talão, captura de ecrã do MB Way ou comprovativo da transferência), indicando a prestação a que se refere.',
        'pagamento não registado, já paguei, não aparece, mb way, transferência, comprovativo, conta corrente'
    
    UNION ALL SELECT 'FIN', 'Pagamento em duplicado ou a mais: reembolso',
        'Se pagou a mesma prestação duas vezes ou um valor superior ao devido, o valor a mais fica como crédito na Conta Corrente e é descontado na prestação seguinte. Se preferir o reembolso, abra um pedido com o comprovativo dos pagamentos e o IBAN da conta em seu nome. Os reembolsos são processados em até 30 dias.',
        'duplicado, pago duas vezes, pagamento a mais, reembolso, devolução, crédito, cobrado a mais'
    
    UNION ALL SELECT 'FIN', 'Formas de pagamento e transferência bancária',
        'Pode pagar por referência Multibanco, MB Way ou cartão de crédito no portal do aluno (Conta Corrente). Para pagar por transferência bancária, use o IBAN indicado na Conta Corrente e escreva o seu número de estudante no descritivo; depois envie o comprovativo através de um pedido. Pagamentos sem o número de estudante no descritivo demoram mais a ser identificados.',
        'formas de pagamento, transferência, iban, cartão de crédito, mb way, como pagar, débito'
    
    UNION ALL SELECT 'FIN', 'Alterar o NIF ou o nome nas faturas',
        'O NIF e o nome que aparecem nas faturas são os dos dados pessoais do portal do aluno. Para os alterar, abra Perfil > Dados fiscais antes do pagamento seguinte; as faturas novas passam a sair com os dados atualizados. Para corrigir uma fatura já emitida, abra um pedido indicando o número da fatura: a fatura é anulada e é emitida uma nota de crédito e uma fatura nova.',
        'nif, contribuinte, nome na fatura, dados fiscais, fatura errada, corrigir fatura'
    
    UNION ALL SELECT 'FIN', 'Fatura em nome de uma empresa',
        'Se a propina é paga pela empresa onde trabalha, a fatura pode ser emitida em nome dela. Abra um pedido antes do pagamento, indicando o nome, o NIF e a morada fiscal da empresa e o email para onde enviar as faturas. A alteração vale para as faturas emitidas a partir desse momento.',
        'empresa, fatura empresa, entidade patronal, nif empresa, faturação, empregador'
    
    UNION ALL SELECT 'FIN', 'Declaração de não dívida',
        'A declaração de não dívida pede-se no portal do aluno, em Secretaria Virtual > Declarações > Declaração de não dívida. É emitida em formato digital em até 2 dias úteis, desde que não haja prestações em atraso. É habitualmente pedida para candidaturas a bolsas.',
        'declaração de não dívida, não dívida, situação regularizada, bolsa, comprovativo financeiro'
    
    UNION ALL SELECT 'FIN', 'Bolsas de estudo e apoios sociais',
        'As bolsas de estudo e os apoios de emergência para estudantes com dificuldades económicas são tratados pelos Serviços de Ação Social. As candidaturas são feitas no portal do aluno, em Ação Social, nos prazos indicados no início de cada ano letivo. Enquanto a candidatura está em análise, pode pedir a suspensão temporária da cobrança das prestações através de um pedido ao Financeiro.',
        'bolsa, bolsas, ação social, apoio, dificuldades económicas, isenção, candidatura bolsa, emergência'
    
    UNION ALL SELECT 'FIN', 'Pagamento da bolsa de estudo',
        'As bolsas são pagas mensalmente, até ao dia 15, por transferência para o IBAN indicado na candidatura. Se a bolsa ainda não foi paga depois do dia 15, confirme primeiro em Ação Social > Bolsa no portal se o estado é "Em pagamento" e se o IBAN está correto. Se estiver tudo correto e o pagamento não chegou, abra um pedido.',
        'pagamento bolsa, bolsa não paga, bolsa atrasada, receber bolsa, iban bolsa, transferência bolsa'
    
    UNION ALL SELECT 'FIN', 'Anulação da matrícula e devolução de propinas',
        'Se anular a matrícula até 30 dias depois do início do semestre, as prestações ainda não vencidas deixam de ser cobradas e pode pedir a devolução do que pagou a mais, de acordo com o regulamento de propinas. Depois desse prazo, a propina do semestre é devida na totalidade. A anulação pede-se nos Serviços Académicos; a devolução pede-se depois ao Financeiro com o comprovativo da anulação.',
        'anular matrícula, cancelar inscrição, desistir, devolução propina, desistência, reembolso propina'
    
    UNION ALL SELECT 'FIN', 'Tabela de emolumentos',
        'Os valores das certidões, declarações, inscrições em época especial, melhorias de nota e outros atos administrativos estão na Tabela de Emolumentos, publicada no portal do aluno em Documentos > Regulamentos. O emolumento é cobrado na Conta Corrente quando faz o pedido.',
        'emolumento, emolumentos, taxa, quanto custa, preço, valor certidão, tabela'
    
    UNION ALL SELECT 'ACAD', 'Declaração de frequência e declarações em inglês',
        'As declarações de matrícula e de frequência, em português ou em inglês, pedem-se no portal do aluno, em Secretaria Virtual > Declarações. Escolha o tipo de declaração e a língua. A declaração digital é emitida em até 3 dias úteis, com um código de validação que a entidade que a recebe pode confirmar online.',
        'declaração, declaração de frequência, declaração em inglês, comprovativo, matrícula, frequência'
    
    UNION ALL SELECT 'ACAD', 'Época de recurso',
        'A época de recurso é para estudantes que reprovaram ou faltaram à época normal. A inscrição faz-se no portal do aluno, em Exames > Inscrição, durante o período indicado no calendário escolar, normalmente na semana a seguir à publicação das pautas da época normal. A inscrição em recurso não tem custos.',
        'época de recurso, recurso, exame de recurso, reprovei, segunda época, inscrição recurso'
    
    UNION ALL SELECT 'ACAD', 'Calendário de exames e pautas',
        'O calendário de exames de cada época é publicado no portal do aluno, em Exames > Calendário, pelo menos 3 semanas antes do início da época. As notas são publicadas em Pautas até 10 dias úteis depois de cada exame. Se uma nota não aparece depois desse prazo, contacte primeiro o docente da unidade curricular.',
        'calendário de exames, datas dos exames, pautas, notas, quando saem as notas, nota não aparece'
    
    UNION ALL SELECT 'ACAD', 'Revisão de prova',
        'Pode pedir a revisão de uma prova escrita até 5 dias úteis depois da publicação da nota, no portal do aluno, em Exames > Pedido de revisão. Antes disso tem direito a consultar a prova corrigida com o docente, no horário que ele indicar. O pedido de revisão tem um emolumento, que é devolvido se a nota subir.',
        'revisão de prova, rever exame, consultar prova, reclamação de nota, contestar nota'
    
    UNION ALL SELECT 'ACAD', 'Melhoria de nota',
        'Pode fazer exame de melhoria a uma unidade curricular a que já foi aprovado, uma única vez, na época de recurso ou na época especial seguinte. A inscrição faz-se em Exames > Inscrição, escolhendo "Melhoria", e tem o emolumento indicado na tabela. Fica com a nota mais alta das duas.',
        'melhoria de nota, melhorar nota, subir nota, exame de melhoria'
    
    UNION ALL SELECT 'ACAD', 'Inscrição nas unidades curriculares',
        'A inscrição nas unidades curriculares de cada semestre faz-se no portal do aluno, em Inscrições, no período indicado no calendário escolar. Primeiro são escolhidas as UC em atraso e depois as do ano seguinte, até ao limite de 60 ECTS por ano. Depois de submeter, a inscrição é validada pelos Serviços Académicos em até 5 dias úteis.',
        'inscrição, inscrever, unidades curriculares, cadeiras, ects, semestre, matrícula, renovação'
    
    UNION ALL SELECT 'ACAD', 'Anular a inscrição numa unidade curricular',
        'Pode anular a inscrição numa unidade curricular até ao fim da 4.ª semana de aulas do semestre, no portal do aluno, em Inscrições > Alterar inscrição. A UC anulada não conta para o número de inscrições nem para o limite de ECTS. Depois desse prazo só é possível anular com motivo justificado, através de um pedido.',
        'anular inscrição, desistir da cadeira, retirar cadeira, anular uc, cancelar cadeira'
    
    UNION ALL SELECT 'ACAD', 'Mudança de turma ou de horário',
        'Os pedidos de mudança de turma fazem-se no portal do aluno, em Inscrições > Turmas, nas duas primeiras semanas de aulas. A mudança depende de haver vagas na turma pretendida. Estudantes com estatuto de trabalhador-estudante têm prioridade.',
        'mudar de turma, mudança de turma, horário, troca de turma, turma, horário de trabalho'
    
    UNION ALL SELECT 'ACAD', 'Estatuto de trabalhador-estudante',
        'O estatuto de trabalhador-estudante pede-se no portal do aluno, em Secretaria Virtual > Estatutos, com uma declaração da entidade patronal (ou do início de atividade, para trabalhadores independentes). Dá prioridade na escolha de turma, dispensa do regime de faltas e acesso à época especial. Tem de ser renovado em cada ano letivo.',
        'trabalhador-estudante, trabalhador estudante, estatuto, trabalho, declaração entidade patronal'
    
    UNION ALL SELECT 'ACAD', 'Estatutos especiais: atleta, dirigente associativo e outros',
        'Além do trabalhador-estudante, existem estatutos para atletas de alto rendimento, dirigentes associativos, estudantes com necessidades educativas especiais, entre outros. Todos se pedem em Secretaria Virtual > Estatutos, com o documento comprovativo indicado para cada um. Os direitos de cada estatuto estão no Regulamento de Estatutos Especiais.',
        'estatuto especial, atleta, alto rendimento, dirigente associativo, necessidades especiais, federado'
    
    UNION ALL SELECT 'ACAD', 'Creditação de unidades curriculares',
        'Se fez unidades curriculares noutro curso ou noutra instituição, pode pedir a creditação no portal do aluno, em Secretaria Virtual > Creditações, juntando o certificado com as notas e os programas das UC. O pedido é analisado pela coordenação do curso em até 30 dias e tem um emolumento.',
        'creditação, equivalência, equivalências, creditar, cadeiras feitas, outro curso, outra universidade'
    
    UNION ALL SELECT 'ACAD', 'Certificado de habilitações e diploma',
        'Depois de concluir o curso, peça o certificado de habilitações no portal do aluno, em Secretaria Virtual > Certidões > Certificado de conclusão. O certificado digital é emitido em até 5 dias úteis. O diploma (documento em papel) pede-se no mesmo menu e é entregue na cerimónia de graduação ou levantado na secretaria.',
        'certificado de habilitações, certificado de conclusão, diploma, terminar curso, conclusão, graduação'
    
    UNION ALL SELECT 'ACAD', 'Média final do curso e ECTS em falta',
        'A média final é a média das notas das unidades curriculares, ponderada pelos ECTS de cada uma, arredondada às unidades. Pode consultar a média atual e os ECTS que já fez e que faltam em Percurso Académico, no portal do aluno.',
        'média final, média do curso, como é calculada a média, ects, créditos em falta, percurso académico'
    
    UNION ALL SELECT 'ACAD', 'Mudança de curso e reingresso',
        'Os pedidos de mudança de curso e de reingresso (voltar ao curso depois de uma interrupção) fazem-se no período de candidaturas indicado no portal, em Candidaturas > Regimes especiais. As UC já feitas podem ser creditadas no novo curso.',
        'mudança de curso, mudar de curso, reingresso, voltar a estudar, interrupção, regimes especiais'
    
    UNION ALL SELECT 'ACAD', 'Programa Erasmus+',
        'As candidaturas ao Erasmus+ para o ano letivo seguinte abrem em janeiro, no portal do aluno, em Mobilidade. É preciso ter pelo menos 60 ECTS feitos e escolher até três universidades parceiras. A lista de parceiros e os requisitos de língua estão na mesma página. As dúvidas sobre o processo podem ser colocadas ao Gabinete de Mobilidade.',
        'erasmus, como funciona o erasmus, mobilidade, estudar no estrangeiro, intercâmbio, candidatura erasmus'
    
    UNION ALL SELECT 'ACAD', 'Faltar a um exame por doença',
        'Se faltou a um exame por doença, entregue o atestado médico nos Serviços Académicos (ou no portal, em Secretaria Virtual > Justificações) até 5 dias úteis depois da data do exame. Com a falta justificada, pode fazer o exame na época seguinte sem perder a época. Em caso de internamento ou doença prolongada, abra também um pedido para analisarmos a sua situação.',
        'doente, doença, atestado médico, faltar ao exame, adiar exame, justificar falta, saúde'
    
    UNION ALL SELECT 'ACAD', 'Estágio curricular',
        'O estágio curricular é registado no portal do aluno, em Estágios, com o plano de estágio assinado pela entidade de acolhimento e pelo orientador. A aprovação pela coordenação do curso demora até 10 dias úteis e é obrigatória antes do início do estágio, porque é ela que ativa o seguro escolar.',
        'estágio, estágio curricular, plano de estágio, entidade de acolhimento, orientador, aprovação estágio'
    
    UNION ALL SELECT 'ACAD', 'Dissertação e projeto final: entrega e defesa',
        'A data limite de entrega da dissertação ou do projeto final de cada época está no calendário escolar. A entrega faz-se no portal do aluno, em Projeto Final > Entrega, em PDF, com a declaração do orientador. A data da defesa é marcada pela coordenação do curso nas 4 semanas seguintes e é comunicada por email.',
        'dissertação, projeto final, tese, entrega, defesa, orientador, prazo dissertação'
    
    UNION ALL SELECT 'FIN', 'Cacifos: aluguer e caução',
        'Os cacifos alugam-se por semestre no portal do aluno, em Serviços > Cacifos. A caução é cobrada na Conta Corrente com o aluguer e é devolvida automaticamente, como crédito na Conta Corrente, até 15 dias úteis depois de entregar a chave na receção no fim do semestre.',
        'cacifo, cacifos, caução, chave, aluguer de cacifo, devolução da caução'
    
    UNION ALL SELECT 'ACAD', 'Onde consultar os regulamentos',
        'Todos os regulamentos em vigor (avaliação, frequência e faltas, propinas, estatutos especiais, creditações) estão no portal do aluno, em Documentos > Regulamentos, e na página do seu curso. O regulamento de avaliação define as épocas de exame, as condições de acesso e as regras de arredondamento das notas.',
        'regulamento, regulamentos, regulamento de avaliação, normas, regras, onde consulto, documentos'
    
    UNION ALL SELECT 'ACAD', 'Unidades curriculares optativas',
        'As optativas escolhem-se na inscrição de cada semestre. Uma optativa só abre se tiver o número mínimo de inscritos definido pela coordenação do curso. Se a optativa que escolheu não abrir, recebe um email na primeira semana de aulas e tem 5 dias úteis para escolher outra em Inscrições > Alterar inscrição, sem custos.',
        'optativa, optativas, opção, unidade curricular optativa, não abriu, escolher optativa'
) AS n
JOIN departamentos d ON d.codigo = n.codigo
LEFT JOIN artigos a ON a.titulo = n.titulo
WHERE a.id IS NULL;

-- Palavras-chave reforçadas no artigo de recuperação de password (distingue "esqueci-me" de "alterar")
UPDATE artigos
SET palavras_chave = 'esqueci-me da password, recuperar password, email de recuperação, não recebo o email, password, palavra-passe, conta, login, acesso, portal'
WHERE titulo = 'Recuperar a password da conta institucional';
