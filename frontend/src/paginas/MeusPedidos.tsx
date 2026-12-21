import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Plus, Search } from "lucide-react";
import { api, query } from "../api/cliente";
import type { Artigo, Ticket } from "../api/tipos";
import { useEu } from "../sessao";
import { cumprimento, ESTADOS_ATIVOS } from "../util";
import { CarregarMais, POR_PAGINA, usePaginas } from "../componentes/paginas";
import { CartaoPedido } from "../componentes/CartaoPedido";
import { Cabecalho, Carregar, Erro, Vazio } from "../componentes/ui";

const FILTROS = [
  ["", "Todos"],
  [ESTADOS_ATIVOS, "Em curso"],
  ["a_aguardar", "A aguardar por si"],
  ["resolvido_ia,resolvido,fechado", "Resolvidos"],
] as const;

export function MeusPedidos() {
  const eu = useEu();
  const navegar = useNavigate();
  const [estado, setEstado] = useState<string>(ESTADOS_ATIVOS);
  const [q, setQ] = useState("");
  const [procura, setProcura] = useState("");
  // Os números dos filtros vêm de uma contagem no servidor; a lista vem em páginas de 25
  const contagem = useQuery({ queryKey: ["tickets", "meus", "contagem"], queryFn: () => api<Record<string, number>>("/tickets/contagem") });
  const lista = usePaginas<Ticket>(["tickets", "meus", estado, q],
    (desde) => "/tickets" + query({ estado, q, limite: POR_PAGINA, desde }));
  const populares = useQuery({
    queryKey: ["artigos", "populares"],
    queryFn: () => api<Artigo[]>("/artigos"),
    select: (a) => [...a].sort((x, y) => y.usos - x.usos).slice(0, 4),
    staleTime: 60_000,
  });

  const contar = (estados: string) => Object.entries(contagem.data || {})
    .filter(([e]) => !estados || estados.split(",").includes(e)).reduce((soma, [, n]) => soma + n, 0);
  const primeiroNome = eu.nome.split(" ")[0];

  function procurar(ev: FormEvent) {
    ev.preventDefault();
    navegar("/conhecimento?q=" + encodeURIComponent(procura));
  }

  return (
    <div className="pagina">
      <Cabecalho antes={`${cumprimento()}, ${primeiroNome}`} titulo="Os meus pedidos"
                 acoes={<Link to="/novo" className="sn-btn sn-btn-primary"><Plus size={18} aria-hidden="true" />Novo pedido</Link>} />

      <div className="filtros-pilula" role="group" aria-label="Filtrar pedidos por estado">
        {FILTROS.map(([valor, nome]) => (
          <button key={nome} className="pilula" aria-pressed={estado === valor} onClick={() => setEstado(valor)}>
            {nome}{contagem.data ? ` · ${contar(valor)}` : ""}
          </button>
        ))}
        <label className="sr-only" htmlFor="q-meus">Pesquisar nos meus pedidos</label>
        <input id="q-meus" type="search" className="sn-input pesquisa-pequena" placeholder="Pesquisar assunto ou n.º"
               value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      <div className="duas-colunas">
        <section aria-label="Lista de pedidos" className="coluna-principal lista-pedidos">
          {lista.isLoading ? <Carregar /> : lista.isError ? <Erro erro={lista.error} /> :
            lista.itens.length ? <>{lista.itens.map((t) => <CartaoPedido key={t.id} t={t} />)}<CarregarMais lista={lista} /></> : (
              <Vazio>
                <p>{q || estado !== ESTADOS_ATIVOS ? "Nenhum pedido corresponde ao filtro." : "Não tem pedidos em curso."}</p>
                <Link to="/novo" className="sn-btn sn-btn-primary">Fazer um pedido</Link>
              </Vazio>
            )}
        </section>

        <aside className="coluna-lateral">
          <section className="cartao-noite">
            <h2 className="h3">Precisa de ajuda rápida?</h2>
            <p>Procure primeiro na base de conhecimento: muitas dúvidas têm resposta imediata.</p>
            <form onSubmit={procurar} role="search" className="procura-noite">
              <Search size={18} aria-hidden="true" />
              <label className="sr-only" htmlFor="procura-kb">Procurar na base de conhecimento</label>
              <input id="procura-kb" placeholder="Ex.: mudar password do Moodle" value={procura} onChange={(e) => setProcura(e.target.value)} />
            </form>
          </section>
          {!!populares.data?.length && (
            <section className="sn-card cartao-compacto">
              <h2 className="h3">Mais procurados</h2>
              <ul className="lista-ligacoes">
                {populares.data.map((a) => <li key={a.id}><Link to={`/conhecimento?artigo=${a.id}`}>{a.titulo}</Link></li>)}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
