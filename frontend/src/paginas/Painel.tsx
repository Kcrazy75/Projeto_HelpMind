import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "../api/cliente";
import type { MetricasModelo, Painel, Periodo } from "../api/tipos";
import { minutosLegivel } from "../util";
import { useAgentes } from "../componentes/dados";
import { useAvisar } from "../componentes/Avisos";
import { Botao, Cabecalho, Carregar, Erro } from "../componentes/ui";

const COR = { indigo: "#4f46e5", cyan: "#22d3ee", linha: "#e1e3ef", texto: "#5b5a7a" };

function Indicador({ nome, valor, delta, bom }: { nome: string; valor: string; delta?: string | null; bom?: boolean | null }) {
  return (
    <div className="hm-stat">
      <p className="hm-stat-label">{nome}</p>
      <p className="hm-stat-value">{valor}</p>
      {delta && <span className="hm-stat-delta" data-trend={bom === null || bom === undefined ? undefined : bom ? "up" : "down"}>{delta}</span>}
    </div>
  );
}

function variacao(atual: number | null, anterior: number | null, sufixo: string, menorEMelhor = false,
                  formatar: (n: number) => string = (n) => `${n}${sufixo}`) {
  if (atual === null || anterior === null) return { delta: null, bom: null };
  const d = atual - anterior;
  if (d === 0) return { delta: "igual ao período anterior", bom: null };
  return { delta: `${d > 0 ? "+" : "−"}${formatar(Math.abs(d))} vs. período anterior`, bom: menorEMelhor ? d < 0 : d > 0 };
}

export function PainelAdmin() {
  const [dias, setDias] = useState(14);
  const painel = useQuery({ queryKey: ["painel", dias], queryFn: () => api<Painel>(`/estatisticas/painel?dias=${dias}`) });
  const modelo = useQuery({ queryKey: ["modelo-ia"], queryFn: () => api<MetricasModelo>("/ia/modelo"), staleTime: 5 * 60_000 });

  return (
    <div className="pagina pagina-larga">
      <Cabecalho antes={`Últimos ${dias} dias`} titulo="Painel"
                 acoes={<>
                   <label className="sr-only" htmlFor="periodo">Período</label>
                   <select id="periodo" className="hm-input select-pequeno" value={dias} onChange={(e) => setDias(Number(e.target.value))}>
                     <option value={7}>7 dias</option><option value={14}>14 dias</option><option value={30}>30 dias</option><option value={90}>90 dias</option>
                   </select>
                 </>} />
      {painel.isLoading ? <Carregar /> : painel.isError ? <Erro erro={painel.error} /> : <Conteudo p={painel.data!} />}
      <Agentes />
      <section className="hm-card">
        <h2 className="h3">Modelo de IA (triagem)</h2>
        {modelo.isLoading ? <Carregar texto="A carregar as métricas…" /> : modelo.isError ? <Erro erro={modelo.error} /> : <Modelo m={modelo.data!} />}
      </section>
    </div>
  );
}

function Conteudo({ p }: { p: Painel }) {
  const a: Periodo = p.atual, b: Periodo = p.anterior;
  const rec = b.recebidos ? Math.round(((a.recebidos - b.recebidos) / b.recebidos) * 100) : null;
  const ia = variacao(a.resolvidos_ia_pct, b.resolvidos_ia_pct, " pp");
  const tempo = variacao(a.resposta_min, b.resposta_min, "", true, minutosLegivel);
  const sat = variacao(a.satisfacao_pct, b.satisfacao_pct, " pp");
  const dados = p.por_dia.map((d) => ({
    dia: new Date(d.dia + "T12:00").toLocaleDateString("pt-PT", { day: "numeric", month: "short" }),
    "Respondidos pela IA": d.ia, "Por pessoas": d.total - d.ia,
  }));
  const maxCat = Math.max(1, ...p.por_categoria.map((c) => c.total));
  return (
    <>
      <div className="grelha-indicadores">
        <Indicador nome="Pedidos recebidos" valor={String(a.recebidos)}
                   delta={rec === null ? null : `${rec >= 0 ? "+" : "−"}${Math.abs(rec)}% vs. período anterior`} bom={null} />
        <Indicador nome="Resolvidos pela IA" valor={a.resolvidos_ia_pct === null ? "–" : `${a.resolvidos_ia_pct}%`} {...ia} />
        <Indicador nome="Tempo até à 1.ª resposta" valor={minutosLegivel(a.resposta_min)} {...tempo} />
        <Indicador nome={`"Isto resolveu?" (${a.feedbacks} respostas)`} valor={a.satisfacao_pct === null ? "–" : `${a.satisfacao_pct}%`} {...sat} />
      </div>
      <div className="duas-colunas">
        <section className="hm-card coluna-principal">
          <h2 className="h3">Pedidos por dia</h2>
          <div className="grafico" role="img"
               aria-label={`Gráfico de barras dos pedidos por dia: ${a.recebidos} pedidos no período, ${a.resolvidos_ia_pct ?? 0}% respondidos pela IA.`}>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={dados} margin={{ top: 8, right: 8, bottom: 0, left: -20 }}>
                <CartesianGrid vertical={false} stroke={COR.linha} />
                <XAxis dataKey="dia" tick={{ fontSize: 12, fill: COR.texto }} tickLine={false} axisLine={{ stroke: COR.linha }} interval="preserveStartEnd" />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: COR.texto }} tickLine={false} axisLine={false} />
                <Tooltip cursor={{ fill: "rgba(79,70,229,0.06)" }} contentStyle={{ borderRadius: 10, border: `1px solid ${COR.linha}`, fontSize: 13 }} />
                <Bar dataKey="Respondidos pela IA" stackId="a" fill={COR.cyan} />
                <Bar dataKey="Por pessoas" stackId="a" fill={COR.indigo} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="legenda"><span><i style={{ background: COR.cyan }} />Respondidos pela IA</span><span><i style={{ background: COR.indigo }} />Por pessoas</span></div>
        </section>
        <section className="hm-card coluna-lateral">
          <h2 className="h3">Por categoria</h2>
          <div className="barras">
            {p.por_categoria.length ? p.por_categoria.map((c) => (
              <div key={c.nome}>
                <div className="linha-entre"><span>{c.nome}</span><span className="mono">{c.total}</span></div>
                <div className="barra" role="img" aria-label={`${c.nome}: ${c.total}`}><span style={{ width: `${(c.total / maxCat) * 100}%` }} /></div>
              </div>
            )) : <p className="suave">Sem pedidos no período.</p>}
          </div>
        </section>
      </div>
    </>
  );
}

function Agentes() {
  const agentes = useAgentes();
  const cliente = useQueryClient();
  const avisar = useAvisar();
  const [ocupado, setOcupado] = useState<number | null>(null);
  async function alternar(id: number, disponivel: boolean) {
    setOcupado(id);
    try {
      await api(`/agentes/${id}`, { metodo: "PATCH", corpo: { disponivel: !disponivel } });
      cliente.invalidateQueries({ queryKey: ["agentes"] });
    } catch (e) {
      avisar({ titulo: (e as Error).message, tom: "erro" });
    } finally {
      setOcupado(null);
    }
  }
  return (
    <section className="hm-card">
      <h2 className="h3">Carga dos agentes agora</h2>
      <p className="suave pequeno">Restrições usadas na atribuição automática (CSP): especialidade, carga máxima e horário.</p>
      {agentes.isLoading ? <Carregar /> : agentes.isError ? <Erro erro={agentes.error} /> : (
        <div className="tabela-scroll">
          <table className="tabela">
            <thead><tr><th>Agente</th><th>Categoria</th><th>Horário</th><th className="col-larga">Pedidos ativos</th><th>Disponível</th></tr></thead>
            <tbody>
              {agentes.data!.map((a) => {
                const pct = Math.min(100, (a.tickets_ativos / Math.max(1, a.max_tickets_ativos)) * 100);
                const tom = pct >= 100 ? "cheia" : pct >= 80 ? "quase" : "";
                return (
                  <tr key={a.id}>
                    <td><strong>{a.nome}</strong><br /><span className="suave pequeno">{a.email}</span></td>
                    <td>{a.departamento_nome}</td>
                    <td className="mono">{a.hora_inicio}–{a.hora_fim}</td>
                    <td><div className="carga"><div className={`barra ${tom}`}><span style={{ width: `${pct}%` }} /></div>
                      <span className="mono">{a.tickets_ativos}/{a.max_tickets_ativos}</span></div></td>
                    <td><Botao pequeno variante={a.disponivel ? "secondary" : "ghost"} aria-pressed={a.disponivel} ocupado={ocupado === a.id}
                               aria-label={`${a.nome} disponível: ${a.disponivel ? "sim" : "não"}`} onClick={() => alternar(a.id, a.disponivel)}>
                      <span className={`ponto ${a.disponivel ? "ok" : "falha"}`} aria-hidden="true" />{a.disponivel ? "Sim" : "Não"}</Botao></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Modelo({ m }: { m: MetricasModelo }) {
  const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
  const bloco = (titulo: string, r: MetricasModelo["departamento"]) => (
    <div>
      <h3 className="h-item">{titulo}</h3>
      <p>Exatidão <strong>{pct(r.exatidao)}</strong> · F1 macro <strong>{pct(r.f1_macro)}</strong></p>
      <div className="tabela-scroll">
        <table className="tabela matriz">
          <caption className="sr-only">Matriz de confusão: linhas = classe real, colunas = classe prevista</caption>
          <thead><tr><th>real \ previsto</th>{r.classes.map((c) => <th key={c}>{c}</th>)}</tr></thead>
          <tbody>{r.matriz_confusao.map((linha, i) => (
            <tr key={i}><th>{r.classes[i]}</th>{linha.map((v, j) => <td key={j} className={i === j ? "diagonal" : ""}>{v}</td>)}</tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  );
  return (
    <>
      <p className="suave">{m.modelo}. {m.exemplos} exemplos rotulados. {m.validacao}: o modelo é sempre testado com pedidos que não viu no treino.</p>
      <div className="duas-iguais">
        {bloco("Categoria", m.departamento)}
        {bloco("Prioridade (ML + regra temporal)", m.urgencia_hibrida)}
      </div>
    </>
  );
}
