import { useState, type DragEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { LayoutGrid, List } from "lucide-react";
import { api, query } from "../api/cliente";
import type { Estado, Ticket } from "../api/tipos";
import { useEu } from "../sessao";
import { ESTADOS, ESTADOS_ATIVOS, PRIORIDADES, quando } from "../util";
import { useCategorias } from "../componentes/dados";
import { useAvisar } from "../componentes/Avisos";
import { CartaoPedido } from "../componentes/CartaoPedido";
import { Botao, Cabecalho, Carregar, Erro, PrioridadeBadge, Vazio } from "../componentes/ui";
import { CarregarMais, POR_PAGINA, usePaginas } from "../componentes/paginas";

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
  const [vista, setVista] = useState<"quadro" | "lista">(() => (localStorage.getItem("sn_vista_fila") as "quadro" | "lista") || "quadro");
  const [f, setF] = useState<Filtros>({ atribuicao: agente ? "eu" : "", departamento_id: "", urgencia: "", q: "", estado: ESTADOS_ATIVOS, ordem: "prioridade" });
  const [arrastado, setArrastado] = useState<Ticket | null>(null);
  const [sobre, setSobre] = useState<Estado | null>(null);
  const [distribuir, setDistribuir] = useState<string | null>(null);

  // Vista de lista: uma lista em páginas de 25. No quadro, cada coluna carrega as suas (ColunaQuadro).
  const base = { departamento_id: f.departamento_id, urgencia: f.urgencia, q: f.q };
  const lista = usePaginas<Ticket>(["tickets", "fila", "lista", f],
    (desde) => "/tickets" + query({ ...base, estado: f.estado, ordem: f.ordem, agente: f.atribuicao, limite: POR_PAGINA, desde }),
    { enabled: vista === "lista" });

  function mudar<K extends keyof Filtros>(k: K, v: Filtros[K]) { setF((x) => ({ ...x, [k]: v })); }
  function mudarVista(v: "quadro" | "lista") { setVista(v); try { localStorage.setItem("sn_vista_fila", v); } catch { /* ignora */ } }

  async function mover(t: Ticket, estado: Estado) {
    const id = t.id;
    if (t.estado === estado) return;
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
    if (arrastado) mover(arrastado, estado);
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
        <div className="sn-field cresce">
          <label htmlFor="f-q">Pesquisar</label>
          <input id="f-q" type="search" className="sn-input" placeholder="Assunto, descrição, nome ou n.º" value={f.q} onChange={(e) => mudar("q", e.target.value)} />
        </div>
        <div className="sn-field">
          <label htmlFor="f-atr">Atribuição</label>
          <select id="f-atr" className="sn-input" value={f.atribuicao} onChange={(e) => mudar("atribuicao", e.target.value)}>
            {agente && <option value="eu">Atribuídos a mim</option>}
            <option value="">{agente ? "Todos os que posso ver" : "Todos"}</option>
            <option value="nenhum">Sem agente (fila)</option>
          </select>
        </div>
        <div className="sn-field">
          <label htmlFor="f-cat">Categoria</label>
          <select id="f-cat" className="sn-input" value={f.departamento_id} onChange={(e) => mudar("departamento_id", e.target.value)}>
            <option value="">Todas</option><option value="0">Por triar</option>
            {categorias.data?.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </div>
        <div className="sn-field">
          <label htmlFor="f-prio">Prioridade</label>
          <select id="f-prio" className="sn-input" value={f.urgencia} onChange={(e) => mudar("urgencia", e.target.value)}>
            <option value="">Todas</option>
            {Object.entries(PRIORIDADES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        {vista === "lista" && (
          <>
            <div className="sn-field">
              <label htmlFor="f-estado">Estado</label>
              <select id="f-estado" className="sn-input" value={f.estado} onChange={(e) => mudar("estado", e.target.value)}>
                <option value={ESTADOS_ATIVOS}>Em curso</option><option value="">Todos</option>
                {Object.entries(ESTADOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div className="sn-field">
              <label htmlFor="f-ordem">Ordenar por</label>
              <select id="f-ordem" className="sn-input" value={f.ordem} onChange={(e) => mudar("ordem", e.target.value)}>
                <option value="prioridade">Prioridade</option><option value="recentes">Mais recentes</option>
              </select>
            </div>
          </>
        )}
      </form>

      {vista === "lista" ? (
        lista.isLoading ? <Carregar /> : lista.isError ? <Erro erro={lista.error} /> : (
          <section className="lista-pedidos" aria-label="Pedidos">
            {lista.itens.length ? <>{lista.itens.map((t) => <CartaoPedido key={t.id} t={t} equipa />)}<CarregarMais lista={lista} /></>
              : <Vazio>Nenhum pedido corresponde aos filtros.</Vazio>}
          </section>
        )
      ) : (
        <div className="quadro">
          {COLUNAS.map(([estado, nome]) => (
            // «Por atribuir» mostra sempre a fila (sem agente), mesmo com o filtro «Atribuídos a mim»
            <ColunaQuadro key={estado} estado={estado} nome={nome} f={f}
                          agente={estado === "aberto" && f.atribuicao === "eu" ? "nenhum" : f.atribuicao}
                          sobre={sobre === estado} arrastando={!!arrastado}
                          aoEntrar={() => setSobre(estado)} aoSair={() => setSobre((x) => (x === estado ? null : x))}
                          aoSoltar={soltar(estado)} aoArrastar={setArrastado}
                          aoTerminar={() => { setArrastado(null); setSobre(null); }}
                          aoAbrir={(id) => navegar(`/pedidos/${id}`)} mover={mover} />
          ))}
        </div>
      )}
    </div>
  );
}


interface PropsColuna {
  estado: Estado; nome: string; f: Filtros; agente: string; sobre: boolean; arrastando: boolean;
  aoEntrar: () => void; aoSair: () => void; aoSoltar: (e: DragEvent) => void;
  aoArrastar: (t: Ticket) => void; aoTerminar: () => void; aoAbrir: (id: number) => void;
  mover: (t: Ticket, estado: Estado) => void;
}

/** Uma coluna do quadro, com as suas páginas de 25 pedidos (por prioridade). */
function ColunaQuadro({ estado, nome, f, agente, sobre, arrastando, aoEntrar, aoSair, aoSoltar, aoArrastar, aoTerminar, aoAbrir, mover }: PropsColuna) {
  const cartoes = usePaginas<Ticket>(["tickets", "fila", "quadro", estado, f, agente],
    (desde) => "/tickets" + query({ estado, departamento_id: f.departamento_id, urgencia: f.urgencia, q: f.q,
                                    ordem: "prioridade", agente, limite: POR_PAGINA, desde }));
  return (
    <section className={`coluna-quadro${sobre ? " sobre" : ""}`} aria-label={nome}
             onDragOver={(e) => { if (arrastando) { e.preventDefault(); aoEntrar(); } }}
             onDragLeave={aoSair} onDrop={aoSoltar}>
      <div className="coluna-topo"><h2>{nome}</h2><span className="mono suave">{cartoes.itens.length}{cartoes.temMais ? "+" : ""}</span></div>
      <div className="coluna-cartoes">
        {cartoes.isLoading && <Carregar />}
        {cartoes.isError && <Erro erro={cartoes.error} />}
        {cartoes.itens.map((t) => (
          <article key={t.id} className="cartao-quadro" draggable
                   onDragStart={(e) => { e.dataTransfer.setData("text/plain", String(t.id)); aoArrastar(t); }}
                   onDragEnd={aoTerminar}
                   onDoubleClick={() => aoAbrir(t.id)}>
            <div className="linha-entre"><span className="mono suave">#{t.id}</span><PrioridadeBadge urgencia={t.urgencia} curta /></div>
            <Link to={`/pedidos/${t.id}`} className="cartao-quadro-titulo">{t.assunto}</Link>
            <div className="linha-entre suave pequeno">
              <span>{t.agente_nome || t.autor_nome}</span><span>{quando(t.atualizado_em)}</span>
            </div>
            <label className="sr-only" htmlFor={`mover-${t.id}`}>Mover pedido #{t.id} para</label>
            <select id={`mover-${t.id}`} className="mover" value={t.estado} onChange={(e) => mover(t, e.target.value as Estado)}>
              {COLUNAS.map(([e, n]) => <option key={e} value={e}>{n}</option>)}
              <option value="fechado">Fechado</option>
            </select>
          </article>
        ))}
        {!cartoes.isLoading && !cartoes.itens.length && <p className="coluna-vazia">Sem pedidos</p>}
        <CarregarMais lista={cartoes} pequeno />
      </div>
    </section>
  );
}
