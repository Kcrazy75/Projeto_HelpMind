/* Cliente da API: todas as chamadas vão para /api/..., que o nginx reparte pelos 2 backends. */

const CHAVE_TOKEN = "sn_token";
const CHAVE_UTILIZADOR = "sn_utilizador";

let token: string | null = null;
try {
  token = localStorage.getItem(CHAVE_TOKEN);
} catch {
  /* armazenamento do browser indisponível */
}

type Ouvinte = (no: string) => void;
const ouvintesNo = new Set<Ouvinte>();
let aoExpirar: () => void = () => {};

export function definirToken(novo: string | null) {
  token = novo;
  try {
    if (novo) localStorage.setItem(CHAVE_TOKEN, novo);
    else {
      localStorage.removeItem(CHAVE_TOKEN);
      localStorage.removeItem(CHAVE_UTILIZADOR);
    }
  } catch {
    /* ignora */
  }
}

export const obterToken = () => token;
export const CHAVES_SESSAO = { CHAVE_TOKEN, CHAVE_UTILIZADOR };

/** Avisa quem quiser (rodapé) de que instância do backend respondeu. */
export function ouvirNoBackend(f: Ouvinte) {
  ouvintesNo.add(f);
  return () => ouvintesNo.delete(f);
}
export function registarNo(no: string | null) {
  if (no) ouvintesNo.forEach((f) => f(no));
}

/** Chamado quando o servidor responde 401 com sessão iniciada. */
export function aoSessaoExpirar(f: () => void) {
  aoExpirar = f;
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

async function pedido(caminho: string, { metodo = "GET", corpo, cabecalhos = {}, sinal }: Opcoes = {}) {
  const headers: Record<string, string> = { ...cabecalhos };
  if (corpo !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = "Bearer " + token;
  let resposta: Response;
  try {
    resposta = await fetch("/api" + caminho, {
      method: metodo, headers, signal: sinal,
      body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ErroApi("Sem ligação ao servidor. Verifique a ligação e tente de novo.", 0);
  }
  registarNo(resposta.headers.get("X-Backend-Node"));
  if (resposta.status === 401 && token) {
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
