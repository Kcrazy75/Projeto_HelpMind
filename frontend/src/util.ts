import type { Estado, Papel, Prioridade } from "./api/tipos";

export const ESTADOS: Record<Estado, string> = {
  aberto: "Novo",
  atribuido: "Em análise",
  a_aguardar: "A aguardar resposta",
  resolvido_ia: "Respondido pela IA",
  resolvido: "Resolvido",
  fechado: "Fechado",
};
export const ESTADOS_ATIVOS = "aberto,atribuido,a_aguardar";
export const PRIORIDADES: Record<Prioridade, string> = { alta: "Alta", media: "Média", baixa: "Baixa" };
export const ORIGENS: Record<string, string> = {
  ia: "Sugerida pela IA",
  utilizador: "Indicada por quem submeteu",
  manual: "Alterada pela equipa",
  fallback: "Sem triagem (IA indisponível)",
};
export const PAPEIS: Record<Papel, string> = {
  estudante: "Estudante", docente: "Docente", agente: "Agente de apoio", admin: "Administrador",
};

export const eEquipa = (p?: Papel) => p === "agente" || p === "admin";
export const eRequerente = (p?: Papel) => p === "estudante" || p === "docente";

export function paraData(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const d = new Date(String(iso).replace(" ", "T"));
  return isNaN(d.getTime()) ? null : d;
}

const MESES = ["jan.", "fev.", "mar.", "abr.", "mai.", "jun.", "jul.", "ago.", "set.", "out.", "nov.", "dez."];
const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

/** "há 5 min", "ontem às 16:41", "18 dez." */
export function quando(iso: string | null | undefined): string {
  const d = paraData(iso);
  if (!d) return "–";
  const seg = (Date.now() - d.getTime()) / 1000;
  if (seg < 60) return "agora mesmo";
  if (seg < 3600) return `há ${Math.floor(seg / 60)} min`;
  const hoje = new Date();
  const mesmoDia = d.toDateString() === hoje.toDateString();
  if (mesmoDia) return `há ${Math.floor(seg / 3600)} h`;
  const ontem = new Date(hoje);
  ontem.setDate(hoje.getDate() - 1);
  if (d.toDateString() === ontem.toDateString()) return `ontem às ${hhmm(d)}`;
  const ano = d.getFullYear() !== hoje.getFullYear() ? ` ${d.getFullYear()}` : "";
  return `${d.getDate()} ${MESES[d.getMonth()]}${ano}`;
}

/** "20 dez., 17:43" */
export function dataHora(iso: string | null | undefined): string {
  const d = paraData(iso);
  if (!d) return "–";
  return `${d.getDate()} ${MESES[d.getMonth()]}, ${hhmm(d)}`;
}

export function percentagem(v: string | number | null | undefined): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return isNaN(n) ? null : Math.round(n * 100);
}

export function iniciais(nome: string | null | undefined) {
  const partes = (nome || "?").trim().split(/\s+/);
  return ((partes[0]?.[0] || "") + (partes.length > 1 ? partes[partes.length - 1][0] : "")).toUpperCase();
}

export function minutosLegivel(min: number | null | undefined) {
  if (min === null || min === undefined) return "–";
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`;
}

export function cumprimento() {
  const h = new Date().getHours();
  return h < 12 ? "Bom dia" : h < 20 ? "Boa tarde" : "Boa noite";
}
