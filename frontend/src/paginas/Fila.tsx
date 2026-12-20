import { useState, type DragEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LayoutGrid, List } from "lucide-react";
import { api, query } from "../api/cliente";
import type { Estado, Ticket } from "../api/tipos";
import { useEu } from "../sessao";
import { ESTADOS, ESTADOS_ATIVOS, PRIORIDADES, quando } from "../util";
import { useCategorias } from "../componentes/dados";
import { useAvisar } from "../componentes/Avisos";
import { CartaoPedido } from "../componentes/CartaoPedido";
import { Botao, Cabecalho, Carregar, Erro, PrioridadeBadge, Vazio } from "../componentes/ui";

const COLUNAS: [Estado, string][] = [
  ["aberto", "Por atribuir"],
  ["atribuido", "Em análise"],
  ["a_aguardar", "A aguardar requerente"],
  ["resolvido", "Resolvidos"],
];

interface Filtros { atribuicao: string; departamento_id: string; urgencia: string; q: string; estado: string; ordem: string }

export function Fila() {
  const eu = useEu();
  const agente = eu.papel === "agente";
  const avisar = useAvisar();
  const cliente = useQueryClient();
  const navegar = useNavigate();
  const categorias = useCategorias();
  const [vista, setVista] = useState<"quadro" | "lista">(() => (localStorage.getItem("hm_vista_fila") as "quadro" | "lista") || "quadro");
  const [f, setF] = useState<Filtros>({ atribuicao: agente ? "eu" : "", departamento_id: "", urgencia: "", q: "", estado: ESTADOS_ATIVOS, ordem: "prioridade" });
  const [arrastado, setArrastado] = useState<number | null>(null);
  const [sobre, setSobre] = useState<Estado | null>(null);
  const [distribuir, setDistribuir] = useState<string | null>(null);

  const estados = vista === "quadro" ? "aberto,atribuido,a_aguardar,resolvido" : f.estado;
  // No quadro, "Por atribuir" mostra sempre a fila (sem agente), mesmo com o filtro "Atribuídos a mim".
  const pedidos = useQuery({
    queryKey: ["tickets", "fila", vista, f, estados],
    queryFn: async () => {
      const base = { estado: estados, departamento_id: f.departamento_id, urgencia: f.urgencia, q: f.q, ordem: vista === "quadro" ? "prioridade" : f.ordem };
      const lista = await api<Ticket[]>("/tickets" + query({ ...base, agente: f.atribuicao }));
      if (vista !== "quadro" || f.atribuicao !== "eu") return lista;
      const fila = await api<Ticket[]>("/tickets" + query({ ...base, estado: "aberto", agente: "nenhum" }));
      return [...fila, ...lista.filter((t) => t.estado !== "aberto")];
    },
  });

  function mudar<K extends keyof Filtros>(k: K, v: Filtros[K]) { setF((x) => ({ ...x, [k]: v })); }
  function mudarVista(v: "quadro" | "lista") { setVista(v); try { localStorage.setItem("hm_vista_fila", v); } catch { /* ignora */ } }

  async function mover(id: number, estado: Estado) {
    const t = pedidos.data?.find((x) => x.id === id);
    if (!t || t.estado === estado) return;
    if (estado === "fechado" && !window.confirm(`Fechar o pedido #${id}? Deixa de poder receber mensagens.`)) return;
    try {
      await api(`/tickets/${id}`, { metodo: "PATCH", corpo: { estado } });
      avisar({ titulo: `Pedido #${id} passou a «${ESTADOS[estado]}».`, tom: "sucesso" });
    } catch (e) {
      avisar({ titulo: `Não foi possível mover o pedido #${id}`, texto: (e as Error).message, tom: "erro" });
    }
    cliente.invalidateQueries({ queryKey: ["tickets"] });
  }

  async function distribuirFila() {
    try {
      const r = await api<{ atribuidos: number; na_fila: number; mensagem?: string; nos_explorados?: number; tempo_ms?: number; otimo?: boolean; instancia?: string }>(
        "/fila/distribuir", { metodo: "POST" });
      setDistribuir(r.mensagem || `${r.atribuidos} pedido(s) atribuído(s), ${r.na_fila} na fila. CSP resolvido pela IA ${r.instancia}: ${r.nos_explorados} nós em ${r.tempo_ms} ms${r.otimo ? " (solução ótima)" : ""}.`);
      cliente.invalidateQueries({ queryKey: ["tickets"] });
      cliente.invalidateQueries({ queryKey: ["agentes"] });
    } catch (e) {
      avisar({ titulo: (e as Error).message, tom: "erro" });
    }
  }

  const soltar = (estado: Estado) => (e: DragEvent) => {
    e.preventDefault();
    setSobre(null);
    const id = Number(e.dataTransfer.getData("text/plain"));
    if (id) mover(id, estado);
  };

  return (
    <div className="pagina pagina-larga">
      <Cabecalho antes={agente ? "Vê os pedidos da sua categoria e os que ainda estão por triar" : "Todos os pedidos"}
                 titulo="Fila de pedidos"
                 acoes={<>
                   <div className="alternar" role="group" aria-label="Vista">
                     <button aria-pressed={vista === "quadro"} onClick={() => mudarVista("quadro")}><LayoutGrid size={16} aria-hidden="true" />Quadro</button>
                     <button aria-pressed={vista === "lista"} onClick={() => mudarVista("lista")}><List size={16} aria-hidden="true" />Lista</button>
                   </div>
                   {eu.papel === "admin" && <Botao onClick={distribuirFila}>Distribuir fila (CSP)</Botao>}
                 </>} />
      {distribuir && <div className="caixa-sucesso" role="status">{distribuir}</div>}

      <form className="filtros" role="search" onSubmit={(e) => e.preventDefault()}>
        <div className="hm-field cresce">
          <label htmlFor="f-q">Pesquisar</label>
          <input id="f-q" type="search" className="hm-input" placeholder="Assunto, descrição, nome ou n.º" value={f.q} onChange={(e) => mudar("q", e.target.value)} />
        </div>
        <div className="hm-field">
          <label htmlFor="f-atr">Atribuição</label>
          <select id="f-atr" className="hm-input" value={f.atribuicao} onChange={(e) => mudar("atribuicao", e.target.value)}>
            {agente && <option value="eu">Atribuídos a mim</option>}
            <option value="">{agente ? "Todos os que posso ver" : "Todos"}</option>
            <option value="nenhum">Sem agente (fila)</option>
          </select>
        </div>
        <div className="hm-field">
          <label htmlFor="f-cat">Categoria</label>
          <select id="f-cat" className="hm-input" value={f.departamento_id} onChange={(e) => mudar("departamento_id", e.target.value)}>
            <option value="">Todas</option><option value="0">Por triar</option>
            {categorias.data?.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </div>
        <div className="hm-field">
          <label htmlFor="f-prio">Prioridade</label>
          <select id="f-prio" className="hm-input" value={f.urgencia} onChange={(e) => mudar("urgencia", e.target.value)}>
            <option value="">Todas</option>
            {Object.entries(PRIORIDADES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        {vista === "lista" && (
          <>
            <div className="hm-field">
              <label htmlFor="f-estado">Estado</label>
              <select id="f-estado" className="hm-input" value={f.estado} onChange={(e) => mudar("estado", e.target.value)}>
                <option value={ESTADOS_ATIVOS}>Em curso</option><option value="">Todos</option>
                {Object.entries(ESTADOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div className="hm-field">
              <label htmlFor="f-ordem">Ordenar por</label>
              <select id="f-ordem" className="hm-input" value={f.ordem} onChange={(e) => mudar("ordem", e.target.value)}>
                <option value="prioridade">Prioridade</option><option value="recentes">Mais recentes</option>
              </select>
            </div>
          </>
        )}
      </form>

      {pedidos.isLoading ? <Carregar /> : pedidos.isError ? <Erro erro={pedidos.error} /> : vista === "lista" ? (
        <section className="lista-pedidos" aria-label="Pedidos">
          <p className="suave" aria-live="polite">{pedidos.data!.length === 1 ? "1 pedido" : `${pedidos.data!.length} pedidos`}</p>
          {pedidos.data!.length ? pedidos.data!.map((t) => <CartaoPedido key={t.id} t={t} equipa />)
            : <Vazio>Nenhum pedido corresponde aos filtros.</Vazio>}
        </section>
      ) : (
        <div className="quadro">
          {COLUNAS.map(([estado, nome]) => {
            const cartoes = pedidos.data!.filter((t) => t.estado === estado);
            return (
              <section key={estado} className={`coluna-quadro${sobre === estado ? " sobre" : ""}`} aria-label={nome}
                       onDragOver={(e) => { if (arrastado) { e.preventDefault(); setSobre(estado); } }}
                       onDragLeave={() => setSobre((s) => (s === estado ? null : s))} onDrop={soltar(estado)}>
                <div className="coluna-topo"><h2>{nome}</h2><span className="mono suave">{cartoes.length}</span></div>
                <div className="coluna-cartoes">
                  {cartoes.map((t) => (
                    <article key={t.id} className="cartao-quadro" draggable
                             onDragStart={(e) => { e.dataTransfer.setData("text/plain", String(t.id)); setArrastado(t.id); }}
                             onDragEnd={() => { setArrastado(null); setSobre(null); }}
                             onDoubleClick={() => navegar(`/pedidos/${t.id}`)}>
                      <div className="linha-entre"><span className="mono suave">#{t.id}</span><PrioridadeBadge urgencia={t.urgencia} curta /></div>
                      <Link to={`/pedidos/${t.id}`} className="cartao-quadro-titulo">{t.assunto}</Link>
                      <div className="linha-entre suave pequeno">
                        <span>{t.agente_nome || t.autor_nome}</span><span>{quando(t.atualizado_em)}</span>
                      </div>
                      <label className="sr-only" htmlFor={`mover-${t.id}`}>Mover pedido #{t.id} para</label>
                      <select id={`mover-${t.id}`} className="mover" value={t.estado} onChange={(e) => mover(t.id, e.target.value as Estado)}>
                        {COLUNAS.map(([e, n]) => <option key={e} value={e}>{n}</option>)}
                        <option value="fechado">Fechado</option>
                      </select>
                    </article>
                  ))}
                  {!cartoes.length && <p className="coluna-vazia">Sem pedidos</p>}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
