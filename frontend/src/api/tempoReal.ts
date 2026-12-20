/* Tempo real: lê o fluxo de Server-Sent Events de /api/eventos.
   Usa fetch (e não EventSource) para enviar o token no cabeçalho Authorization,
   em vez de o pôr no endereço, onde ficaria nos registos do servidor. */
import { obterToken, registarNo } from "./cliente";
import type { Notificacao } from "./tipos";

export interface Ouvintes {
  notificacao: (n: Notificacao) => void;
  tickets: () => void;
  ligado: (ligado: boolean) => void;
}

export function ligarTempoReal(ouvintes: Ouvintes) {
  let parar = false;
  let controlador: AbortController | null = null;
  let ultimoId = "";
  let espera = 3000;

  async function ligar() {
    while (!parar) {
      const token = obterToken();
      if (!token) return;
      controlador = new AbortController();
      try {
        const headers: Record<string, string> = { Authorization: "Bearer " + token, Accept: "text/event-stream" };
        if (ultimoId) headers["Last-Event-ID"] = ultimoId;
        const r = await fetch("/api/eventos", { headers, signal: controlador.signal, cache: "no-store" });
        registarNo(r.headers.get("X-Backend-Node"));
        if (r.status === 401) return;
        if (!r.ok || !r.body) throw new Error("sem fluxo");
        ouvintes.ligado(true);
        espera = 3000;
        const leitor = r.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        for (;;) {
          const { value, done } = await leitor.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let fim: number;
          while ((fim = buffer.indexOf("\n\n")) >= 0) {
            const bloco = buffer.slice(0, fim);
            buffer = buffer.slice(fim + 2);
            tratar(bloco);
          }
        }
      } catch (e) {
        if ((e as Error).name === "AbortError" && parar) return;
      }
      ouvintes.ligado(false);
      if (parar) return;
      await new Promise((ok) => setTimeout(ok, espera));
      espera = Math.min(espera * 2, 30000);
    }
  }

  function tratar(bloco: string) {
    let evento = "message";
    let dados = "";
    for (const linha of bloco.split("\n")) {
      if (linha.startsWith(":")) continue;
      const i = linha.indexOf(":");
      const campo = i >= 0 ? linha.slice(0, i) : linha;
      const valor = i >= 0 ? linha.slice(i + 1).replace(/^ /, "") : "";
      if (campo === "event") evento = valor;
      else if (campo === "data") dados += valor;
      else if (campo === "id") ultimoId = valor;
    }
    try {
      if (evento === "notificacao" && dados) ouvintes.notificacao(JSON.parse(dados));
      else if (evento === "tickets") ouvintes.tickets();
    } catch {
      /* evento mal formado: ignora */
    }
  }

  ligar();
  return () => {
    parar = true;
    controlador?.abort();
  };
}
