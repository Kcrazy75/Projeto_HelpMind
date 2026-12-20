"""Regra temporal que sobe a prioridade para alta ("hoje", "amanhã", "bloqueada"...)."""
import pytest

from classificador import aplicar_regra_urgencia


@pytest.mark.parametrize("texto", [
    "O exame é amanhã e não consigo entrar",
    "A conta foi bloqueada",
    "O Moodle foi abaixo",
    "Preciso disto HOJE",
])
def test_sinal_temporal_passa_a_alta(texto):
    assert aplicar_regra_urgencia(texto, "baixa") == ("alta", True)


def test_sem_sinal_mantem_a_previsao_do_modelo():
    assert aplicar_regra_urgencia("Como peço a declaração de matrícula?", "baixa") == ("baixa", False)
