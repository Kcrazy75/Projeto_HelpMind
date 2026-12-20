"""Base de conhecimento: procura do artigo mais parecido e sugestões enquanto se escreve."""
from conhecimento import BaseConhecimento

ARTIGOS = [
    {"id": 1, "titulo": "Recuperar o acesso ao Moodle", "conteudo": "Redefina a password do Moodle no portal.",
     "palavras_chave": "moodle, password, entrar", "departamento": "IT"},
    {"id": 2, "titulo": "Prazos de pagamento das propinas", "conteudo": "As propinas pagam-se até ao dia 10.",
     "palavras_chave": "propinas, pagamento, multibanco", "departamento": "FIN"},
    {"id": 3, "titulo": "Pedir uma declaração de matrícula", "conteudo": "Peça a declaração no portal académico.",
     "palavras_chave": "declaração, matrícula", "departamento": "ACAD"},
]


def base():
    return BaseConhecimento(artigos=ARTIGOS)


def test_procura_devolve_o_artigo_mais_parecido():
    artigo, semelhanca = base().procurar("Não consigo entrar no Moodle, a password não funciona")
    assert artigo["id"] == 1 and semelhanca > 0.2


def test_sugere_por_ordem_de_semelhanca():
    sugestoes = base().sugerir("pagamento das propinas", n=3)
    assert sugestoes and sugestoes[0][0]["id"] == 2
    assert all(a[1] >= b[1] for a, b in zip(sugestoes, sugestoes[1:]))


def test_sem_palavras_conhecidas_nao_sugere_nada():
    assert base().sugerir("xyzzy plugh") == []
