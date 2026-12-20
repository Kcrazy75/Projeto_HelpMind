"""Pré-processamento do texto em português."""
from texto import normalizar, palavras, para_departamento, para_urgencia


def test_normalizar_tira_acentos_maiusculas_e_pontuacao():
    assert normalizar("Não CONSIGO aceder à Plataforma!") == "nao consigo aceder a plataforma"


def test_palavras_remove_palavras_vazias_e_letras_soltas():
    assert palavras("Olá, eu não consigo entrar no Moodle e o x falha") == ["entrar", "moodle", "falha"]


def test_para_departamento_junta_as_palavras_uteis():
    assert para_departamento("Preciso da declaração de matrícula") == "declaracao matricula"


def test_para_urgencia_mantem_interrogativas_e_marca_perguntas():
    resultado = para_urgencia("Como peço a declaração?").split()
    assert "como" in resultado
    assert resultado[-1] == "simbolo_pergunta"


def test_para_urgencia_sem_pergunta_nao_tem_marca():
    assert "simbolo_pergunta" not in para_urgencia("O exame é amanhã e não tenho acesso")
