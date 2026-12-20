import { useEffect, useState, type ReactNode } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LogOut, Menu, Plus, Search } from "lucide-react";
import { api, ouvirNoBackend } from "../api/cliente";
import { ligarTempoReal } from "../api/tempoReal";
import type { Saude } from "../api/tipos";
import { useEu, useSessao } from "../sessao";
import { eEquipa, PAPEIS } from "../util";
import { useAvisar } from "./Avisos";
import { Paleta } from "./Paleta";
import { Sino } from "./Sino";
import { Avatar } from "./ui";

const FRONTEND_ID = document.querySelector('meta[name="hm-frontend"]')?.getAttribute("content") || "–";

/** Liga ao fluxo de tempo real e atualiza os dados quando alguma coisa muda. */
function useTempoReal() {
  const cliente = useQueryClient();
  const avisar = useAvisar();
  const [ligado, setLigado] = useState(false);
  useEffect(() => ligarTempoReal({
    notificacao: (n) => {
      avisar({ titulo: n.texto, tom: "info", ligacao: n.ticket_id ? `/pedidos/${n.ticket_id}` : undefined });
      cliente.invalidateQueries({ queryKey: ["notificacoes"] });
      if (n.ticket_id) cliente.invalidateQueries({ queryKey: ["ticket", n.ticket_id] });
    },
    tickets: () => {
      cliente.invalidateQueries({ queryKey: ["tickets"] });
      cliente.invalidateQueries({ queryKey: ["ticket"] });
      cliente.invalidateQueries({ queryKey: ["revisao"] });
    },
    ligado: setLigado,
  }), [cliente, avisar]);
  return ligado;
}

function usePaleta() {
  const [aberta, setAberta] = useState(false);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setAberta((a) => !a);
      }
    };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, []);
  return { aberta, abrir: () => setAberta(true), fechar: () => setAberta(false) };
}

function Rodape({ tempoReal }: { tempoReal: boolean }) {
  const [no, setNo] = useState("–");
  useEffect(() => { ouvirNoBackend(setNo); }, []);
  const { data, isError } = useQuery({
    queryKey: ["saude"], refetchInterval: 10_000, retry: false,
    queryFn: () => api<Saude>("/health"),
  });
  const ponto = (ok: boolean, texto: string) => (
    <span key={texto} className="estado-servico">
      <span className={`ponto ${ok ? "ok" : "falha"}`} aria-hidden="true" />{texto}
      {!ok && <span className="sr-only"> (em baixo)</span>}
    </span>
  );
  return (
    <footer className="rodape">
      <span>Frontend <strong>{FRONTEND_ID}</strong></span>
      <span>Backend <strong>{no}</strong></span>
      <span aria-live="polite" className="rodape-servicos">
        {isError ? ponto(false, "Backend indisponível") : data ? [
          ponto(data.db_primary === "ok", "BD primária"),
          ponto(data.db_replica === "ok", "BD réplica"),
          ...Object.entries(data.ia || {}).map(([nome, estado]) => ponto(estado === "ok", "IA " + nome.replace("ai", ""))),
          ponto(tempoReal, "Tempo real"),
        ] : "A verificar o sistema…"}
      </span>
    </footer>
  );
}

function Conta({ escuro = false }: { escuro?: boolean }) {
  const eu = useEu();
  const { sair } = useSessao();
  return (
    <div className="conta">
      <Avatar nome={eu.nome} escuro={escuro} />
      <span className="conta-nome"><strong>{eu.nome}</strong><small>{PAPEIS[eu.papel]}</small></span>
      <button className={`botao-icone${escuro ? " sobre-escuro" : ""}`} onClick={sair} aria-label="Sair" title="Sair">
        <LogOut size={18} aria-hidden="true" />
      </button>
    </div>
  );
}

function BotaoProcurar({ abrir, escuro }: { abrir: () => void; escuro?: boolean }) {
  return (
    <button className={`botao-procurar${escuro ? " escuro" : ""}`} onClick={abrir}>
      <Search size={16} aria-hidden="true" /><span>Procurar…</span><kbd>Ctrl K</kbd>
    </button>
  );
}

/** Estudantes e docentes: barra no topo. */
function LayoutRequerente({ children, paleta, tempoReal }: { children: ReactNode; paleta: ReturnType<typeof usePaleta>; tempoReal: boolean }) {
  return (
    <div className="app-requerente">
      <a className="saltar" href="#conteudo">Saltar para o conteúdo</a>
      <header className="topo">
        <div className="topo-interior">
          <Link to="/pedidos" className="marca"><img src="/helpmind-logo.svg" alt="HelpMind" width="155" height="32" /></Link>
          <nav aria-label="Principal" className="topo-menu">
            <NavLink to="/pedidos" end>Os meus pedidos</NavLink>
            <NavLink to="/conhecimento">Base de conhecimento</NavLink>
          </nav>
          <BotaoProcurar abrir={paleta.abrir} />
          <Link to="/novo" className="hm-btn hm-btn-primary hm-btn-sm"><Plus size={16} aria-hidden="true" />Novo pedido</Link>
          <Sino />
          <Conta />
        </div>
      </header>
      <main id="conteudo" tabIndex={-1} className="conteudo-requerente">{children}</main>
      <Rodape tempoReal={tempoReal} />
    </div>
  );
}

/** Equipa e administração: barra lateral escura. */
function LayoutEquipa({ children, paleta, tempoReal }: { children: ReactNode; paleta: ReturnType<typeof usePaleta>; tempoReal: boolean }) {
  const eu = useEu();
  const [menu, setMenu] = useState(false);
  const local = useLocation();
  useEffect(() => setMenu(false), [local.pathname]);
  const revisao = useQuery({ queryKey: ["revisao"], queryFn: () => api<{ pendentes: unknown[] }>("/ia/revisao"), staleTime: 30_000 });
  const pendentes = revisao.data?.pendentes.length ?? 0;
  const ligacao = (para: string, texto: string, extra?: ReactNode) => (
    <NavLink to={para} className="lateral-item">{texto}{extra}</NavLink>
  );
  return (
    <div className="app-equipa">
      <a className="saltar" href="#conteudo">Saltar para o conteúdo</a>
      <aside className={`lateral${menu ? " aberta" : ""}`}>
        <div className="lateral-topo">
          <Link to={eu.papel === "admin" ? "/painel" : "/fila"} className="marca">
            <img src="/helpmind-logo-inverse.svg" alt="HelpMind" width="150" height="31" />
          </Link>
          <button className="botao-icone sobre-escuro so-telemovel" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
            <Menu size={20} aria-hidden="true" />
          </button>
        </div>
        <div className="lateral-corpo">
          <BotaoProcurar abrir={paleta.abrir} escuro />
          <nav aria-label="Equipa">
            {ligacao("/fila", "Fila de pedidos")}
            {ligacao("/revisao", "Revisão da IA", pendentes > 0 ? <span className="contagem-ia">{pendentes}</span> : null)}
            {ligacao("/conhecimento", "Base de conhecimento")}
            {ligacao("/respostas", "Respostas-modelo")}
            {eu.papel === "admin" && (
              <>
                <p className="lateral-secao">Administração</p>
                {ligacao("/painel", "Painel")}
                {ligacao("/admin", "Utilizadores e categorias")}
                {ligacao("/auditoria", "Auditoria")}
              </>
            )}
          </nav>
          <div className="lateral-fundo"><Conta escuro /></div>
        </div>
      </aside>
      <div className="equipa-principal">
        <div className="equipa-barra"><Sino /></div>
        <main id="conteudo" tabIndex={-1} className="conteudo-equipa">{children}</main>
        <Rodape tempoReal={tempoReal} />
      </div>
    </div>
  );
}

export function Layout() {
  const eu = useEu();
  const tempoReal = useTempoReal();
  const paleta = usePaleta();
  const conteudo = <Outlet />;
  return (
    <>
      {eEquipa(eu.papel)
        ? <LayoutEquipa paleta={paleta} tempoReal={tempoReal}>{conteudo}</LayoutEquipa>
        : <LayoutRequerente paleta={paleta} tempoReal={tempoReal}>{conteudo}</LayoutRequerente>}
      <Paleta aberta={paleta.aberta} fechar={paleta.fechar} />
    </>
  );
}
