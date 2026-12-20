import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Loader2 } from "lucide-react";
import { obterImagem } from "../api/cliente";
import type { Estado, Prioridade } from "../api/tipos";
import { ESTADOS, PRIORIDADES, iniciais, percentagem } from "../util";

/** A faísca de quatro pontas: o símbolo da IA no HelpMind. */
export function Faisca({ tamanho = 14 }: { tamanho?: number }) {
  return (
    <svg width={tamanho} height={tamanho} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2.5l2.2 6.3 6.3 2.2-6.3 2.2L12 19.5l-2.2-6.3L3.5 11l6.3-2.2z" />
    </svg>
  );
}

const TOM_ESTADO: Record<Estado, string> = {
  aberto: "hm-badge-brand hm-badge-dot",
  atribuido: "hm-badge-brand hm-badge-dot",
  a_aguardar: "hm-badge-warning hm-badge-dot",
  resolvido_ia: "hm-badge-ai",
  resolvido: "hm-badge-success",
  fechado: "",
};

export function EstadoBadge({ estado, requerente = false }: { estado: Estado; requerente?: boolean }) {
  const texto = requerente && estado === "a_aguardar" ? "A aguardar por si" : ESTADOS[estado];
  return (
    <span className={`hm-badge ${TOM_ESTADO[estado]}`}>
      {estado === "resolvido_ia" && <Faisca tamanho={12} />}
      {estado === "resolvido" && <Check size={12} strokeWidth={2.5} aria-hidden="true" />}
      {texto}
    </span>
  );
}

const TOM_PRIORIDADE: Record<Prioridade, string> = { alta: "hm-badge-danger", media: "hm-badge-warning", baixa: "" };

export function PrioridadeBadge({ urgencia, curta = false }: { urgencia: Prioridade | null; curta?: boolean }) {
  if (!urgencia) return null;
  return <span className={`hm-badge ${TOM_PRIORIDADE[urgencia]}`}>{curta ? PRIORIDADES[urgencia] : `Prioridade ${PRIORIDADES[urgencia].toLowerCase()}`}</span>;
}

export function Confianca({ valor }: { valor: string | number | null }) {
  const p = percentagem(valor);
  if (p === null) return null;
  return (
    <div className="hm-confidence">
      <span>Confiança</span>
      <div className="hm-confidence-bar" role="img" aria-label={`Confiança de ${p}%`}><span style={{ width: `${p}%` }} /></div>
      <b>{p}%</b>
    </div>
  );
}

/** Foto de perfil de um utilizador (URL local), partilhada por todos os avatares da página. */
export function useFoto(uid: number | null | undefined) {
  return useQuery({
    queryKey: ["foto", uid],
    queryFn: () => obterImagem(`/utilizadores/${uid}/foto`),
    enabled: !!uid,
    staleTime: 5 * 60_000,
    retry: false,
  }).data ?? null;
}

/** Avatar: a foto de perfil, se houver, ou as iniciais. */
export function Avatar({ nome, escuro = false, uid, tamanho }: { nome: string | null | undefined; escuro?: boolean; uid?: number | null; tamanho?: number }) {
  const foto = useFoto(uid);
  const estilo = tamanho ? { width: tamanho, height: tamanho, fontSize: Math.round(tamanho * 0.36) } : undefined;
  if (foto) return <img className="avatar avatar-foto" src={foto} alt="" style={estilo} />;
  return <span className={`avatar${escuro ? " avatar-escuro" : ""}`} aria-hidden="true" style={estilo}>{iniciais(nome)}</span>;
}

interface BotaoProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: "primary" | "secondary" | "ghost" | "danger";
  pequeno?: boolean;
  ocupado?: boolean;
  textoOcupado?: string;
}

/** Botão do design system. Durante um pedido ao servidor fica com aria-busy e não aceita novo clique. */
export function Botao({ variante = "secondary", pequeno, ocupado, textoOcupado, className = "", children, onClick, ...resto }: BotaoProps) {
  return (
    <button {...resto} aria-busy={ocupado || undefined}
            className={`hm-btn hm-btn-${variante}${pequeno ? " hm-btn-sm" : ""} ${className}`}
            onClick={(e) => { if (ocupado) { e.preventDefault(); return; } onClick?.(e); }}>
      {ocupado && <Loader2 size={16} className="gira" aria-hidden="true" />}
      {ocupado && textoOcupado ? textoOcupado : children}
    </button>
  );
}

export function Carregar({ texto = "A carregar…" }: { texto?: string }) {
  return <p className="estado-vazio" role="status"><Loader2 size={18} className="gira" aria-hidden="true" /> {texto}</p>;
}

export function Erro({ erro }: { erro: unknown }) {
  if (!erro) return null;
  return <div className="caixa-erro" role="alert">{erro instanceof Error ? erro.message : String(erro)}</div>;
}

export function Vazio({ children }: { children: ReactNode }) {
  return <div className="estado-vazio">{children}</div>;
}

export function Cabecalho({ antes, titulo, acoes }: { antes?: ReactNode; titulo: ReactNode; acoes?: ReactNode }) {
  return (
    <div className="cabecalho-pagina">
      <div>
        {antes && <p className="antes-titulo">{antes}</p>}
        <h1 className="h1">{titulo}</h1>
      </div>
      {acoes && <div className="acoes">{acoes}</div>}
    </div>
  );
}

/** Valor que só muda depois de o utilizador parar de escrever. */
export function useAtrasado<T>(valor: T, ms = 400): T {
  const [v, setV] = useState(valor);
  useEffect(() => {
    const t = window.setTimeout(() => setV(valor), ms);
    return () => window.clearTimeout(t);
  }, [valor, ms]);
  return v;
}
