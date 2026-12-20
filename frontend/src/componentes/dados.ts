import { useQuery } from "@tanstack/react-query";
import { api } from "../api/cliente";
import type { Agente, Categoria, Notificacao, RespostaModelo } from "../api/tipos";

export const useCategorias = () =>
  useQuery({ queryKey: ["categorias"], queryFn: () => api<Categoria[]>("/departamentos"), staleTime: 60_000 });

export const useAgentes = (ativo = true) =>
  useQuery({ queryKey: ["agentes"], queryFn: () => api<Agente[]>("/agentes"), enabled: ativo, staleTime: 15_000 });

export const useNotificacoes = () =>
  useQuery({
    queryKey: ["notificacoes"],
    queryFn: () => api<{ itens: Notificacao[]; por_ler: number }>("/notificacoes"),
    refetchInterval: 60_000,
  });

export const useRespostasModelo = (ativo = true) =>
  useQuery({ queryKey: ["respostas-modelo"], queryFn: () => api<RespostaModelo[]>("/respostas-modelo"), enabled: ativo });
