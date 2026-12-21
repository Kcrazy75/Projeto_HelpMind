/* Cliente da API: todas as chamadas vão para /api/..., que o nginx reparte pelos 2 backends. */

/* A sessão vive em cookies HttpOnly que o JavaScript não consegue ler (nem um script injetado):
   - sn_acesso (15 min) vai sozinho em cada pedido a /api;
   - sn_sessao só serve para pedir um sn_acesso novo em /api/auth/renovar.
   Quando a API responde 401, o cliente renova uma vez e repete o pedido. */
import type { Utilizador } from "./tipos";

type Ouvinte = (no: string) => void;
const ouvintesNo = new Set<Ouvinte>();
let aoExpirar: () => void = () => {};
let aoRenovar: (u: Utilizador) => void = () => {};
let comSessao = false;

/** O frontend julga ter sessão iniciada? (decide se um 401 é «sessão expirou» ou «password errada»). */
export function marcarSessao(ativa: boolean) {
  comSessao = ativa;
}

// Tokens guardados no browser por versões antigas: deixam de ser usados e são apagados.
try {
  localStorage.removeItem("sn_token");
  localStorage.removeItem("sn_utilizador");
} catch {
  /* armazenamento do browser indisponível */
}

let renovacao: Promise<Utilizador | null> | null = null;

/** Pede um token de acesso novo. Vários pedidos com 401 ao mesmo tempo partilham a mesma renovação.
    Devolve o utilizador, ou null se a sessão terminou. Sem ligação ao servidor, lança ErroApi. */
export function renovarSessao(): Promise<Utilizador | null> {
  if (!renovacao) {
    renovacao = (async () => {
      let r: Response;
      try {
        r = await fetch("/api/auth/renovar", { method: "POST", credentials: "same-origin", cache: "no-store" });
      } catch {
        throw new ErroApi("Sem ligação ao servidor. Verifique a ligação e tente de novo.", 0);
      }
      registarNo(r.headers.get("X-Backend-Node"));
      if (r.status === 401) return null;
      if (!r.ok) throw new ErroApi(mensagemErro(null, r.status), r.status);
      return ((await r.json()) as { utilizador: Utilizador }).utilizador;
    })().finally(() => { renovacao = null; });
  }
  return renovacao;
}

/** Avisa quem quiser (rodapé) de que instância do backend respondeu. */
export function ouvirNoBackend(f: Ouvinte) {
  ouvintesNo.add(f);
  return () => ouvintesNo.delete(f);
}
export function registarNo(no: string | null) {
  if (no) ouvintesNo.forEach((f) => f(no));
}

/** Chamado quando a sessão terminou (não deu para renovar). */
export function aoSessaoExpirar(f: () => void) {
  aoExpirar = f;
}

/** Chamado depois de uma renovação, com os dados atuais do utilizador (nome, papel, 2FA). */
export function aoSessaoRenovada(f: (u: Utilizador) => void) {
  aoRenovar = f;
}

const CAMPOS: Record<string, string> = {
  assunto: "Assunto", descricao: "Descrição", conteudo: "Conteúdo", email: "Email", password: "Password",
  nova_password: "Nova password", atual: "Password atual", nova: "Nova password", telefone: "Telefone",
  morada: "Morada", avisos_desligados: "Avisos", nome: "Nome", codigo: "Código", hora_inicio: "Hora de início",
  hora_fim: "Hora de fim", max_tickets_ativos: "Carga máxima", titulo: "Título",
};

export class ErroApi extends Error {
  constructor(mensagem: string, public status: number) {
    super(mensagem);
  }
}

function mensagemErro(dados: unknown, status: number): string {
  const d = dados as { detail?: unknown } | null;
  if (d && typeof d.detail === "string") return d.detail;
  if (d && Array.isArray(d.detail)) {
    return "Verifique os dados: " + d.detail.map((e: { loc?: string[]; msg?: string }) => {
      const campo = (e.loc || []).slice(-1)[0] ?? "";
      return `${CAMPOS[campo] || campo} (${e.msg})`;
    }).join("; ");
  }
  if (status >= 502) return `O servidor está temporariamente indisponível (erro ${status}). Tente de novo dentro de momentos.`;
  if (status === 404) return "Não encontrado.";
  return `Ocorreu um erro (${status}).`;
}

interface Opcoes {
  metodo?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  corpo?: unknown;
  cabecalhos?: Record<string, string>;
  sinal?: AbortSignal;
}

async function pedido(caminho: string, opcoes: Opcoes = {}, repetir = true): Promise<Response> {
  const { metodo = "GET", corpo, cabecalhos = {}, sinal } = opcoes;
  const headers: Record<string, string> = { ...cabecalhos };
  if (corpo !== undefined) headers["Content-Type"] = "application/json";
  let resposta: Response;
  try {
    resposta = await fetch("/api" + caminho, {
      method: metodo, headers, signal: sinal, credentials: "same-origin",
      body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ErroApi("Sem ligação ao servidor. Verifique a ligação e tente de novo.", 0);
  }
  registarNo(resposta.headers.get("X-Backend-Node"));
  if (resposta.status === 401 && comSessao && !caminho.startsWith("/auth/")) {
    if (repetir) {
      const u = await renovarSessao();
      if (u) {
        aoRenovar(u);
        return pedido(caminho, opcoes, false);
      }
    }
    aoExpirar();
    throw new ErroApi("A sessão terminou. Entre de novo.", 401);
  }
  return resposta;
}

export async function api<T = unknown>(caminho: string, opcoes: Opcoes = {}): Promise<T> {
  const resposta = await pedido(caminho, opcoes);
  let dados: unknown = null;
  try {
    dados = await resposta.json();
  } catch {
    /* resposta sem JSON (ex.: 502 do nginx) */
  }
  if (!resposta.ok) throw new ErroApi(mensagemErro(dados, resposta.status), resposta.status);
  return dados as T;
}

/** Imagem de um endpoint autenticado, como URL local (blob:). null quando não existe (204). */
export async function obterImagem(caminho: string): Promise<string | null> {
  const resposta = await pedido(caminho);
  if (resposta.status === 204) return null;
  if (!resposta.ok) throw new ErroApi(mensagemErro(null, resposta.status), resposta.status);
  return URL.createObjectURL(await resposta.blob());
}

/** Descarrega um ficheiro (CSV) de um endpoint autenticado. */
export async function descarregar(caminho: string, nome: string) {
  const resposta = await pedido(caminho);
  if (!resposta.ok) {
    let dados: unknown = null;
    try { dados = await resposta.json(); } catch { /* sem JSON */ }
    throw new ErroApi(mensagemErro(dados, resposta.status), resposta.status);
  }
  const url = URL.createObjectURL(await resposta.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function query(params: Record<string, string | number | null | undefined>) {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== "" && v !== null && v !== undefined) p.set(k, String(v));
  });
  const s = p.toString();
  return s ? "?" + s : "";
}

/** Chave aleatória (idempotência). crypto.randomUUID só existe em HTTPS/localhost. */
export function novaChave() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}
