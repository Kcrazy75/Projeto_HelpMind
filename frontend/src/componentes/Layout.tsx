import { useEffect, useState, type ReactNode } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, BookOpen, X, ChartColumn, FileClock, Inbox, LogOut, Menu, MessageSquareText, Plus, Search, ShieldCheck, Sparkles, Users, type LucideIcon } from "lucide-react";
import { api } from "../api/cliente";
import { ligarTempoReal } from "../api/tempoReal";
import { useEu, useSessao } from "../sessao";
import { eEquipa, PAPEIS } from "../util";
import { useAvisar } from "./Avisos";
import { Paleta } from "./Paleta";
import { Sino } from "./Sino";
import { Avatar } from "./ui";

const CHAVE_AGORA_NAO = "sn_2fa_agora_nao";

/** Faixa que sugere a verificação em dois passos à equipa (enquanto não é obrigatória).
    «Agora não» esconde-a até ao próximo login. */
function SugestaoDoisPassos() {
  const eu = useEu();
  const local = useLocation();
  const [fechada, setFechada] = useState(() => {
    try { return sessionStorage.getItem(CHAVE_AGORA_NAO) === String(eu.id); } catch { return false; }
  });
  if (!eu.sugerir_2fa || fechada || local.pathname === "/conta") return null;
  function agoraNao() {
    try { sessionStorage.setItem(CHAVE_AGORA_NAO, String(eu.id)); } catch { /* ignora */ }
    setFechada(true);
  }
  return (
    <div className="faixa-2fa" role="region" aria-label="Sugestão de segurança">
      <ShieldCheck size={18} aria-hidden="true" />
      <p><strong>Proteja a sua conta:</strong> ative a verificação em dois passos. Quem descobrir a sua password não consegue entrar sem o código do seu telemóvel.</p>
      <Link to="/conta" className="sn-btn sn-btn-primary sn-btn-sm">Ativar</Link>
      <button type="button" className="sn-btn sn-btn-ghost sn-btn-sm" onClick={agoraNao}>Agora não</button>
      <button type="button" className="botao-icone" onClick={agoraNao} aria-label="Fechar sugestão"><X size={16} aria-hidden="true" /></button>
    </div>
  );
}

/** Estado da ligação de tempo real (mostrado na secção Sistema). */
export const estadoTempoReal = { ligado: false };

/** Liga ao fluxo de tempo real e atualiza os dados quando alguma coisa muda. */
function useTempoReal() {
  const cliente = useQueryClient();
  const avisar = useAvisar();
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
    ligado: (v) => { estadoTempoReal.ligado = v; },
  }), [cliente, avisar]);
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

function Conta({ escuro = false }: { escuro?: boolean }) {
  const eu = useEu();
  const { sair } = useSessao();
  return (
    <div className="conta">
      <Link to="/conta" className="conta-ligacao" title="A minha conta" aria-label={`A minha conta: ${eu.nome}`}>
        <Avatar nome={eu.nome} escuro={escuro} uid={eu.id} />
        <span className="conta-nome"><strong>{eu.nome}</strong><small>{PAPEIS[eu.papel]}</small></span>
      </Link>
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
function LayoutRequerente({ children, paleta }: { children: ReactNode; paleta: ReturnType<typeof usePaleta> }) {
  return (
    <div className="app-requerente">
      <a className="saltar" href="#conteudo">Saltar para o conteúdo</a>
      <header className="topo">
        <div className="topo-interior">
          <Link to="/pedidos" className="marca"><img src="/sinapse-logo.svg" alt="Sinapse" width="117" height="32" /></Link>
          <nav aria-label="Principal" className="topo-menu">
            <NavLink to="/pedidos" end>Os meus pedidos</NavLink>
            <NavLink to="/conhecimento">Base de conhecimento</NavLink>
          </nav>
          <BotaoProcurar abrir={paleta.abrir} />
          <Link to="/novo" className="sn-btn sn-btn-primary sn-btn-sm"><Plus size={16} aria-hidden="true" />Novo pedido</Link>
          <Sino />
          <Conta />
        </div>
      </header>
      <main id="conteudo" tabIndex={-1} className="conteudo-requerente">{children}</main>
    </div>
  );
}

/** Equipa e administração: barra lateral escura. */
function LayoutEquipa({ children, paleta }: { children: ReactNode; paleta: ReturnType<typeof usePaleta> }) {
  const eu = useEu();
  const [menu, setMenu] = useState(false);
  const local = useLocation();
  useEffect(() => setMenu(false), [local.pathname]);
  const revisao = useQuery({ queryKey: ["revisao"], queryFn: () => api<{ pendentes: unknown[] }>("/ia/revisao"), staleTime: 30_000 });
  const pendentes = revisao.data?.pendentes.length ?? 0;
  const ligacao = (para: string, texto: string, Icone: LucideIcon, extra?: ReactNode) => (
    <NavLink to={para} className="lateral-item">
      <span className="lateral-item-texto"><Icone size={18} aria-hidden="true" />{texto}</span>{extra}
    </NavLink>
  );
  return (
    <div className="app-equipa">
      <a className="saltar" href="#conteudo">Saltar para o conteúdo</a>
      <aside className={`lateral${menu ? " aberta" : ""}`}>
        <div className="lateral-topo">
          <Link to={eu.papel === "admin" ? "/painel" : "/fila"} className="marca">
            <img src="/sinapse-logo-inverse.svg" alt="Sinapse" width="114" height="31" />
          </Link>
          <button className="botao-icone sobre-escuro so-telemovel" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
            <Menu size={20} aria-hidden="true" />
          </button>
        </div>
        <div className="lateral-corpo">
          <BotaoProcurar abrir={paleta.abrir} escuro />
          <nav aria-label="Equipa" className="lateral-nav">
            {ligacao("/fila", "Fila de pedidos", Inbox)}
            {ligacao("/revisao", "Revisão da IA", Sparkles, pendentes > 0 ? <span className="contagem-ia">{pendentes}</span> : null)}
            {ligacao("/conhecimento", "Base de conhecimento", BookOpen)}
            {ligacao("/respostas", "Respostas-modelo", MessageSquareText)}
          </nav>
          {eu.papel === "admin" && (
            <nav aria-labelledby="titulo-administracao" className="lateral-nav lateral-admin">
              <p className="lateral-secao" id="titulo-administracao"><ShieldCheck size={14} aria-hidden="true" />Administração</p>
              {ligacao("/painel", "Painel", ChartColumn)}
              {ligacao("/sistema", "Sistema", Activity)}
              {ligacao("/admin", "Utilizadores e categorias", Users)}
              {ligacao("/auditoria", "Auditoria", FileClock)}
            </nav>
          )}
          <div className="lateral-fundo"><Conta escuro /></div>
        </div>
      </aside>
      <div className="equipa-principal">
        <div className="equipa-barra"><Sino /></div>
        <SugestaoDoisPassos />
        <main id="conteudo" tabIndex={-1} className="conteudo-equipa">{children}</main>
      </div>
    </div>
  );
}

export function Layout() {
  const eu = useEu();
  useTempoReal();
  const paleta = usePaleta();
  const conteudo = <Outlet />;
  return (
    <>
      {eEquipa(eu.papel)
        ? <LayoutEquipa paleta={paleta}>{conteudo}</LayoutEquipa>
        : <LayoutRequerente paleta={paleta}>{conteudo}</LayoutRequerente>}
      <Paleta aberta={paleta.aberta} fechar={paleta.fechar} />
    </>
  );
}
