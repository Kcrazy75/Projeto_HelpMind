"""Preparacao de texto em portugues, usada pelo classificador e pela base de conhecimento."""
import re
import unicodedata

PALAVRAS_VAZIAS = {
    "a", "ao", "aos", "as", "com", "como", "da", "das", "de", "do", "dos", "e", "ela", "ele",
    "em", "era", "esta", "este", "estou", "eu", "foi", "ha", "isso", "ja", "lhe", "mais", "mas",
    "me", "meu", "minha", "meus", "minhas", "na", "nao", "nas", "no", "nos", "o", "os", "ou",
    "para", "pela", "pelo", "por", "pra", "que", "se", "sem", "ser", "seu", "sua", "so", "ta",
    "te", "tem", "tenho", "um", "uma", "umas", "uns", "vou", "estao", "sao", "ter",
    "fazer", "faco", "onde", "quando", "qual", "quais", "quanto", "ainda", "porque", "pois",
    "ola", "bom", "dia", "boa", "tarde", "noite", "obrigado", "obrigada", "favor", "preciso",
    "quero", "gostaria", "saber", "posso", "pode", "consigo", "consegue", "the",
}

# Para a urgencia, as palavras interrogativas sao informativas:
# "Como peco...?" costuma ser um pedido de informacao (urgencia baixa).
INTERROGATIVAS = {"como", "onde", "quando", "qual", "quais", "quanto", "posso", "pode",
                  "gostaria", "saber"}


def normalizar(texto):
    """Minúsculas, sem acentos e so letras e números: "Nao CONSIGO" -> "nao consigo"."""
    texto = unicodedata.normalize("NFKD", str(texto).casefold())
    texto = "".join(c for c in texto if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", " ", texto).strip()


def palavras(texto, manter=frozenset()):
    """Lista de palavras úteis (sem palavras vazias nem letras soltas)."""
    return [p for p in normalizar(texto).split()
            if len(p) > 1 and (p not in PALAVRAS_VAZIAS or p in manter)]


def para_departamento(texto):
    """Pre-processamento do classificador de departamento."""
    return " ".join(palavras(texto))


def para_urgencia(texto):
    """Pre-processamento do classificador de urgencia: mantem as interrogativas
    e marca as perguntas com um simbolo proprio."""
    resultado = palavras(texto, INTERROGATIVAS)
    if "?" in str(texto):
        resultado.append("simbolo_pergunta")
    return " ".join(resultado)
