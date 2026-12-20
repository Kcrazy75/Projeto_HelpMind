-- Migração 004: retira os artigos de demonstração que repetem temas dos artigos do IADE
-- (para quem já correu a migração 003 antes de esta alteração existir; a 003 atual já o faz).
-- Corre-se uma vez, como root, na primária (db1).
--   docker compose exec -T db1 sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" "$DB_NAME"' < db/migracoes/004-substituir-artigos-demo.sql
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

