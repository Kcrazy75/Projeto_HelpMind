"""Atribuição de pedidos a agentes (CSP): especialidade, capacidade, horário e urgência."""
import csp

MEIO_DIA = 12 * 60


def agente(id, dep=1, ativos=0, maximo=5, disponivel=True, inicio="09:00", fim="18:00"):
    return {"id": id, "departamento_id": dep, "ativos": ativos, "max": maximo,
            "disponivel": disponivel, "hora_inicio": inicio, "hora_fim": fim}


def ticket(id, dep=1, urgencia="media"):
    return {"id": id, "departamento_id": dep, "urgencia": urgencia}


def test_so_atribui_a_agentes_do_mesmo_departamento():
    r = csp.resolver([ticket(1, dep=2)], [agente(10, dep=1), agente(20, dep=2)], MEIO_DIA)
    assert r["atribuicoes"] == {1: 20}
    assert r["otimo"]


def test_departamento_sem_agentes_fica_na_fila_com_motivo():
    r = csp.resolver([ticket(1, dep=3)], [agente(10, dep=1)], MEIO_DIA)
    assert r["atribuicoes"] == {1: None}
    assert "Nao ha agentes" in r["motivos"][1]


def test_pedido_sem_departamento_fica_por_definir():
    r = csp.resolver([ticket(1, dep=None)], [agente(10)], MEIO_DIA)
    assert r["atribuicoes"] == {1: None}
    assert r["motivos"][1] == "Departamento por definir."


def test_respeita_a_capacidade_maxima():
    agentes = [agente(10, ativos=1, maximo=2)]
    r = csp.resolver([ticket(1), ticket(2), ticket(3)], agentes, MEIO_DIA)
    atribuidos = [t for t, a in r["atribuicoes"].items() if a == 10]
    assert len(atribuidos) == 1


def test_agente_cheio_da_motivo_de_carga_maxima():
    r = csp.resolver([ticket(1)], [agente(10, ativos=3, maximo=3)], MEIO_DIA)
    assert r["atribuicoes"] == {1: None}
    assert "carga maxima" in r["motivos"][1]


def test_fora_do_horario_ou_indisponivel_nao_recebe_pedidos():
    agentes = [agente(10, inicio="14:00", fim="18:00"), agente(20, disponivel=False)]
    r = csp.resolver([ticket(1)], agentes, MEIO_DIA)
    assert r["atribuicoes"] == {1: None}
    assert "horario" in r["motivos"][1]


def test_turno_que_passa_da_meia_noite():
    noturno = agente(10, inicio="22:00", fim="06:00")
    assert csp.em_horario(noturno, 23 * 60)
    assert csp.em_horario(noturno, 2 * 60)
    assert not csp.em_horario(noturno, MEIO_DIA)


def test_com_pouca_capacidade_da_prioridade_ao_mais_urgente():
    pedidos = [ticket(1, urgencia="baixa"), ticket(2, urgencia="alta"), ticket(3, urgencia="media")]
    r = csp.resolver(pedidos, [agente(10, maximo=1)], MEIO_DIA)
    assert r["atribuicoes"] == {1: None, 2: 10, 3: None}
    assert "prioridade" in r["motivos"][1]


def test_equilibra_a_carga_entre_agentes():
    agentes = [agente(10, ativos=4, maximo=5), agente(20, ativos=0, maximo=5)]
    r = csp.resolver([ticket(1), ticket(2)], agentes, MEIO_DIA)
    assert r["atribuicoes"] == {1: 20, 2: 20}


def test_reparte_quando_os_agentes_estao_iguais():
    agentes = [agente(10), agente(20)]
    r = csp.resolver([ticket(1), ticket(2)], agentes, MEIO_DIA)
    assert sorted(r["atribuicoes"].values()) == [10, 20]


def test_fila_grande_termina_dentro_do_limite_de_tempo():
    pedidos = [ticket(i, urgencia=("alta", "media", "baixa")[i % 3]) for i in range(40)]
    agentes = [agente(100 + i, maximo=2) for i in range(6)]
    r = csp.resolver(pedidos, agentes, MEIO_DIA)
    assert sum(a is not None for a in r["atribuicoes"].values()) == 12
    assert r["tempo_ms"] < (csp.LIMITE_TEMPO + 0.5) * 1000
