import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { aoSessaoExpirar, CHAVES_SESSAO, definirToken, obterToken } from "./api/cliente";
import type { Utilizador } from "./api/tipos";

interface Sessao {
  utilizador: Utilizador | null;
  entrar: (token: string, u: Utilizador) => void;
  /** Depois de alterar a conta: novo token e dados, sem apagar o que já está carregado. */
  atualizar: (token: string, u: Utilizador) => void;
  sair: () => void;
}

const Contexto = createContext<Sessao | null>(null);

function lerUtilizador(): Utilizador | null {
  if (!obterToken()) return null;
  try {
    return JSON.parse(localStorage.getItem(CHAVES_SESSAO.CHAVE_UTILIZADOR) || "null");
  } catch {
    return null;
  }
}

export function SessaoProvider({ children }: { children: ReactNode }) {
  const [utilizador, setUtilizador] = useState<Utilizador | null>(lerUtilizador);
  const cliente = useQueryClient();

  const sair = useCallback(() => {
    definirToken(null);
    setUtilizador(null);
    cliente.clear();
  }, [cliente]);

  const entrar = useCallback((token: string, u: Utilizador) => {
    definirToken(token);
    try {
      localStorage.setItem(CHAVES_SESSAO.CHAVE_UTILIZADOR, JSON.stringify(u));
    } catch {
      /* ignora */
    }
    cliente.clear();
    setUtilizador(u);
  }, [cliente]);

  const atualizar = useCallback((token: string, u: Utilizador) => {
    definirToken(token);
    try {
      localStorage.setItem(CHAVES_SESSAO.CHAVE_UTILIZADOR, JSON.stringify(u));
    } catch {
      /* ignora */
    }
    setUtilizador(u);
  }, []);

  useEffect(() => aoSessaoExpirar(sair), [sair]);

  const valor = useMemo(() => ({ utilizador, entrar, atualizar, sair }), [utilizador, entrar, atualizar, sair]);
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useSessao() {
  const s = useContext(Contexto);
  if (!s) throw new Error("useSessao fora do SessaoProvider");
  return s;
}

/** Utilizador com sessão iniciada (as páginas protegidas só existem com sessão). */
export function useEu(): Utilizador {
  const { utilizador } = useSessao();
  if (!utilizador) throw new Error("Sem sessão");
  return utilizador;
}
