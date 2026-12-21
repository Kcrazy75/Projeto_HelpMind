"""Sugestões de artigos, revisão da IA, exportação para treino e permissões dos endpoints novos.
A base de dados e o serviço de IA são substituídos por funções falsas."""
import pytest
from fastapi.testclient import TestClient

import main
import seguranca


def cab(papel, uid=7):
    token = seguranca.criar_token({"id": uid, "nome": "Pessoa", "papel": papel})
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def cliente():
    return TestClient(main.app, raise_server_exceptions=False)


def test_sugestoes_com_texto_curto_nao_chamam_a_ia(cliente, monkeypatch):
    monkeypatch.setattr(main.ia, "sugerir", lambda *a: pytest.fail("não devia chamar a IA"))
    r = cliente.get("/artigos/sugestoes?q=ab", headers=cab("estudante"))
    assert r.status_code == 200 and r.json() == []


def test_sugestoes_vem_da_ia_e_sao_limpas(cliente, monkeypatch):
    monkeypatch.setattr(main.ia, "sugerir", lambda texto, n=3: [
        {"id": 4, "titulo": "Recuperar o acesso ao Moodle", "resumo": "Redefina a password…", "similaridade": 0.62},
        {"id": "x", "titulo": "inválido"},
    ])
    r = cliente.get("/artigos/sugestoes?q=moodle password", headers=cab("estudante"))
    assert r.status_code == 200
    assert r.json() == [{"id": 4, "titulo": "Recuperar o acesso ao Moodle", "resumo": "Redefina a password…",
                         "semelhanca": 0.62, "fonte": "ia"}]


def test_sugestoes_sem_ia_pesquisam_por_palavras(cliente, monkeypatch):
    monkeypatch.setattr(main.ia, "sugerir", lambda *a: None)
    pedidos = []
    monkeypatch.setattr(main.db, "ler", lambda sql, **p: pedidos.append(p) or
                        [{"id": 2, "titulo": "Prazos das propinas", "resumo": "…"}])
    r = cliente.get("/artigos/sugestoes?q=pagar propinas", headers=cab("docente"))
    assert r.json()[0]["fonte"] == "pesquisa"
    assert pedidos[0] == {"t": "pagar propinas"}       # índice de texto, com as palavras do pedido


def test_feedback_so_para_quem_submete(cliente):
    r = cliente.post("/tickets/1/feedback", json={"resolveu": True}, headers=cab("agente"))
    assert r.status_code == 403


@pytest.mark.parametrize("caminho", ["/estatisticas/painel", "/ia/revisao/exportar", "/auditoria.csv"])
def test_so_o_admin(cliente, caminho):
    assert cliente.get(caminho, headers=cab("agente")).status_code == 403


@pytest.mark.parametrize("caminho", ["/ia/revisao", "/respostas-modelo"])
def test_so_a_equipa(cliente, caminho):
    assert cliente.get(caminho, headers=cab("estudante")).status_code == 403


def test_exportacao_no_formato_do_treino(cliente, monkeypatch):
    monkeypatch.setattr(main.db, "ler", lambda sql, **p: [
        {"assunto": "Wi-Fi", "descricao": "Não liga\nna biblioteca", "departamento": "IT", "urgencia": "media"}])
    r = cliente.get("/ia/revisao/exportar", headers=cab("admin"))
    assert r.status_code == 200
    assert r.text.splitlines() == ["texto,departamento,urgencia", "Wi-Fi. Não liga na biblioteca,IT,media"]


def test_correcao_sem_alteracoes_e_recusada(cliente, monkeypatch):
    monkeypatch.setattr(main, "_detalhe", lambda tid, *a, **k: {
        "id": tid, "utilizador_id": 1, "agente_id": None, "departamento_id": 2, "urgencia": "media"})
    monkeypatch.setattr(main.db, "ler_um", lambda *a, **k: None)
    r = cliente.post("/ia/revisao/5", json={"decisao": "corrigido", "departamento_id": 2},
                     headers=cab("admin"))
    assert r.status_code == 422
