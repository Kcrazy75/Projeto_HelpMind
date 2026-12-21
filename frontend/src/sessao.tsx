import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { aoSessaoExpirar, aoSessaoRenovada, api, marcarSessao, renovarSessao } from "./api/cliente";
import type { Utilizador } from "./api/tipos";

interface Sessao {
  /** undefined enquanto se confirma, ao abrir a página, se já há sessão (cookie). */
  utilizador: Utilizador | null | undefined;
  entrar: (u: Utilizador) => void;
  /** Depois de alterar a conta ou ativar o 2FA: novos dados, sem apagar o que já está carregado. */
  atualizar: (u: Utilizador) => void;
  /** Termina a sessão no servidor e neste browser. */
  sair: () => void;
}

const Contexto = createContext<Sessao | null>(null);

export function SessaoProvider({ children }: { children: ReactNode }) {
  const [utilizador, setUtilizador] = useState<Utilizador | null | undefined>(undefined);
  const cliente = useQueryClient();

  const limpar = useCallback(() => {
    marcarSessao(false);
    setUtilizador(null);
    cliente.clear();
  }, [cliente]);

  const sair = useCallback(() => {
    api("/auth/sair", { metodo: "POST" }).catch(() => { /* sem ligação: o cookie expira sozinho */ });
    limpar();
  }, [limpar]);

  const entrar = useCallback((u: Utilizador) => {
    marcarSessao(true);
    try { sessionStorage.removeItem("sn_2fa_agora_nao"); } catch { /* a sugestão de 2FA volta em cada login */ }
    cliente.clear();
    setUtilizador(u);
  }, [cliente]);

  const atualizar = useCallback((u: Utilizador) => setUtilizador(u), []);

  useEffect(() => {
    aoSessaoExpirar(limpar);
    aoSessaoRenovada(atualizar);
  }, [limpar, atualizar]);

  // Ao abrir a página: há sessão? O cookie de acesso pode já ter expirado, por isso renova logo.
  useEffect(() => {
    let cancelado = false;
    renovarSessao()
      .then((u) => {
        if (cancelado) return;
        marcarSessao(!!u);
        setUtilizador(u);
      })
      .catch(() => { if (!cancelado) setUtilizador(null); });
    return () => { cancelado = true; };
  }, []);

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
