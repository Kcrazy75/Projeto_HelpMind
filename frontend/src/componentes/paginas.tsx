/* Listas em páginas de 25 com «Carregar mais» (o backend devolve {itens, tem_mais}). */
import { useInfiniteQuery, type QueryKey } from "@tanstack/react-query";
import { api } from "../api/cliente";
import type { Pagina } from "../api/tipos";
import { Botao } from "./ui";

export const POR_PAGINA = 25;

/** caminho(desde) devolve o endereço da página que começa no item «desde». */
export function usePaginas<T>(chave: QueryKey, caminho: (desde: number) => string, opcoes: { refetchInterval?: number; enabled?: boolean } = {}) {
  const q = useInfiniteQuery({
    queryKey: chave,
    queryFn: ({ pageParam }) => api<Pagina<T>>(caminho(pageParam)),
    initialPageParam: 0,
    getNextPageParam: (ultima, todas) => (ultima.tem_mais ? todas.length * POR_PAGINA : undefined),
    ...opcoes,
  });
  const itens = q.data?.pages.flatMap((p) => p.itens) ?? [];
  return {
    itens,
    temMais: !!q.hasNextPage,
    carregarMais: () => q.fetchNextPage(),
    aCarregarMais: q.isFetchingNextPage,
    isLoading: q.isLoading,
    isError: q.isError,
    error: q.error,
  };
}

export function CarregarMais({ lista, pequeno }: { lista: { temMais: boolean; carregarMais: () => unknown; aCarregarMais: boolean }; pequeno?: boolean }) {
  if (!lista.temMais) return null;
  return (
    <div className="carregar-mais">
      <Botao pequeno={pequeno} ocupado={lista.aCarregarMais} textoOcupado="A carregar…" onClick={() => lista.carregarMais()}>
        Carregar mais
      </Botao>
    </div>
  );
}
