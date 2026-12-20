import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Download } from "lucide-react";
import { api, descarregar } from "../api/cliente";
import type { PendenteRevisao, Prioridade } from "../api/tipos";
import { useEu } from "../sessao";
import { PRIORIDADES, percentagem, quando } from "../util";
import { useCategorias } from "../componentes/dados";
import { useAvisar } from "../componentes/Avisos";
import { Botao, Cabecalho, Carregar, Erro, Faisca, Vazio } from "../componentes/ui";

interface Revisao { pendentes: PendenteRevisao[]; limiar: number; revistos: number; corrigidos: number }

export function RevisaoIA() {
  const eu = useEu();
  const avisar = useAvisar();
  const dados = useQuery({ queryKey: ["revisao"], queryFn: () => api<Revisao>("/ia/revisao") });

  async function exportar() {
    try { await descarregar("/ia/revisao/exportar", "revisoes_ia.csv"); }
    catch (e) { avisar({ titulo: (e as Error).message, tom: "erro" }); }
  }

  return (
    <div className="pagina">
      <Cabecalho antes={dados.data ? `Classificações com confiança abaixo de ${Math.round(dados.data.limiar * 100)}%` : "Classificações com pouca confiança"}
                 titulo="Revisão da IA"
                 acoes={eu.papel === "admin" && <Botao onClick={exportar}><Download size={16} aria-hidden="true" />Exportar para treino (CSV)</Botao>} />

      <section className="hm-card faixa-ia">
        <span className="hm-ai-spark grande"><Faisca tamanho={18} /></span>
        <p>As suas confirmações e correções ficam guardadas como exemplos revistos por pessoas.
          {dados.data && <> Já há <strong>{dados.data.revistos} revistos</strong>, dos quais <strong>{dados.data.corrigidos} corrigidos</strong>.</>}
          {eu.papel === "admin" && " Exporte-os e acrescente-os a ai-service/dados/tickets_treino.csv para o próximo treino do modelo."}</p>
      </section>

      {dados.isLoading ? <Carregar /> : dados.isError ? <Erro erro={dados.error} /> : dados.data!.pendentes.length ? (
        <div className="pilha">{dados.data!.pendentes.map((p) => <Item key={p.id} p={p} />)}</div>
      ) : <Vazio><Check size={18} aria-hidden="true" /> Não há classificações por rever.</Vazio>}
    </div>
  );
}

function Item({ p }: { p: PendenteRevisao }) {
  const categorias = useCategorias();
  const cliente = useQueryClient();
  const avisar = useAvisar();
  const [dep, setDep] = useState(p.departamento_id ? String(p.departamento_id) : "");
  const [prio, setPrio] = useState<string>(p.urgencia || "");
  const [ocupado, setOcupado] = useState<string | null>(null);
  const palavras = /Palavras determinantes: ([^.]+)/.exec(p.triagem || "")?.[1];
  const mudou = (dep && Number(dep) !== p.departamento_id) || (prio && prio !== p.urgencia);

  async function decidir(decisao: "confirmado" | "corrigido") {
    setOcupado(decisao);
    try {
      await api(`/ia/revisao/${p.id}`, { metodo: "POST", corpo: {
        decisao, departamento_id: dep ? Number(dep) : null, urgencia: (prio || null) as Prioridade | null } });
      avisar({ titulo: decisao === "confirmado" ? `Classificação do pedido #${p.id} confirmada.` : `Pedido #${p.id} corrigido.`, tom: "sucesso" });
      cliente.invalidateQueries({ queryKey: ["revisao"] });
      cliente.invalidateQueries({ queryKey: ["tickets"] });
    } catch (e) {
      avisar({ titulo: (e as Error).message, tom: "erro" });
    } finally {
      setOcupado(null);
    }
  }

  return (
    <article className="hm-card item-revisao">
      <div className="linha-entre">
        <h2 className="h-item"><span className="mono suave">#{p.id}</span> <Link to={`/pedidos/${p.id}`}>{p.assunto}</Link></h2>
        <span className="suave pequeno">{p.autor_nome} · {quando(p.criado_em)}</span>
      </div>
      <p className="excerto">«{p.descricao.length > 220 ? p.descricao.slice(0, 220) + "…" : p.descricao}»</p>
      <div className="linha-revisao">
        <span className="hm-badge hm-badge-ai"><Faisca tamanho={12} />IA: {p.departamento_nome || "Por triar"} · {p.urgencia ? PRIORIDADES[p.urgencia].toLowerCase() : "—"}</span>
        <span className="hm-confidence curta"><span>Confiança</span>
          <span className="hm-confidence-bar" role="img" aria-label={`Confiança de ${percentagem(p.confianca_ia)}%`}><span style={{ width: `${percentagem(p.confianca_ia)}%` }} /></span>
          <b>{percentagem(p.confianca_ia)}%</b></span>
        {palavras && <span className="suave pequeno">Palavras: <span className="mono texto">{palavras}</span></span>}
        <div className="acoes-revisao">
          <label className="sr-only" htmlFor={`dep-${p.id}`}>Categoria correta</label>
          <select id={`dep-${p.id}`} className="hm-input select-pequeno" value={dep} onChange={(e) => setDep(e.target.value)}>
            {!p.departamento_id && <option value="">Por triar</option>}
            {categorias.data?.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
          <label className="sr-only" htmlFor={`prio-${p.id}`}>Prioridade correta</label>
          <select id={`prio-${p.id}`} className="hm-input select-pequeno" value={prio} onChange={(e) => setPrio(e.target.value)}>
            {!p.urgencia && <option value="">—</option>}
            {Object.entries(PRIORIDADES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          {mudou
            ? <Botao pequeno variante="primary" ocupado={ocupado === "corrigido"} onClick={() => decidir("corrigido")}>Corrigir</Botao>
            : <Botao pequeno variante="primary" ocupado={ocupado === "confirmado"} onClick={() => decidir("confirmado")}>Confirmar</Botao>}
        </div>
      </div>
    </article>
  );
}
