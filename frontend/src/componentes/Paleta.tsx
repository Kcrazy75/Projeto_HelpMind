/* Paleta de comandos (Ctrl+K): pedidos, artigos, respostas-modelo e navegação. */
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Command } from "cmdk";
import { Search } from "lucide-react";
import { api, query } from "../api/cliente";
import type { Artigo, RespostaModelo, Ticket, Pagina } from "../api/tipos";
import { useEu } from "../sessao";
import { eEquipa } from "../util";
import { Faisca, useAtrasado } from "./ui";
import { useAvisar } from "./Avisos";

const PAGINAS = {
  requerente: [["/pedidos", "Os meus pedidos"], ["/novo", "Novo pedido"], ["/conhecimento", "Base de conhecimento"], ["/conta", "A minha conta"]],
  agente: [["/fila", "Fila de pedidos"], ["/revisao", "Revisão da IA"], ["/conhecimento", "Base de conhecimento"],
           ["/respostas", "Respostas-modelo"], ["/conta", "A minha conta"]],
  admin: [["/painel", "Painel"], ["/fila", "Fila de pedidos"], ["/revisao", "Revisão da IA"],
          ["/conhecimento", "Base de conhecimento"], ["/respostas", "Respostas-modelo"],
          ["/admin", "Utilizadores e categorias"], ["/sistema", "Sistema"], ["/auditoria", "Auditoria"], ["/conta", "A minha conta"]],
};

export function Paleta({ aberta, fechar }: { aberta: boolean; fechar: () => void }) {
  const eu = useEu();
  const equipa = eEquipa(eu.papel);
  const navegar = useNavigate();
  const avisar = useAvisar();
  const [texto, setTexto] = useState("");
  const termo = useAtrasado(texto.trim(), 250);
  const ativo = aberta && termo.length >= 2;

  useEffect(() => { if (!aberta) setTexto(""); }, [aberta]);

  const pedidos = useQuery({ queryKey: ["paleta", "tickets", termo], enabled: ativo,
    queryFn: async () => (await api<Pagina<Ticket>>("/tickets" + query({ q: termo, limite: 8 }))).itens });
  const artigos = useQuery({ queryKey: ["paleta", "artigos", termo], enabled: ativo,
    queryFn: () => api<Artigo[]>("/artigos" + query({ q: termo })) });
  const respostas = useQuery({ queryKey: ["respostas-modelo"], enabled: aberta && equipa,
    queryFn: () => api<RespostaModelo[]>("/respostas-modelo") });

  const paginas = PAGINAS[eu.papel === "admin" ? "admin" : eu.papel === "agente" ? "agente" : "requerente"];
  const ir = (destino: string) => { fechar(); navegar(destino); };
  const minusc = termo.toLowerCase();
  const respostasFiltradas = (respostas.data || []).filter((r) =>
    minusc.length >= 2 && (r.titulo.toLowerCase().includes(minusc) || r.conteudo.toLowerCase().includes(minusc))).slice(0, 4);

  async function copiar(r: RespostaModelo) {
    try {
      await navigator.clipboard.writeText(r.conteudo);
      avisar({ titulo: "Resposta-modelo copiada", texto: r.titulo, tom: "sucesso" });
    } catch {
      avisar({ titulo: "Não foi possível copiar", tom: "erro" });
    }
    fechar();
  }

  return (
    <Command.Dialog open={aberta} onOpenChange={(v) => { if (!v) fechar(); }} label="Paleta de comandos"
                    shouldFilter={false} className="paleta" overlayClassName="paleta-fundo">
      <div className="paleta-entrada">
        <Search size={20} aria-hidden="true" />
        <Command.Input value={texto} onValueChange={setTexto} placeholder="Procurar pedidos, artigos ou páginas…" />
        <kbd>Esc</kbd>
      </div>
      <Command.List className="paleta-lista">
        {ativo && (pedidos.isFetching || artigos.isFetching) && <Command.Loading>A procurar…</Command.Loading>}
        {ativo && !pedidos.isFetching && !artigos.isFetching && <Command.Empty>Nada encontrado para «{termo}».</Command.Empty>}
        {!!pedidos.data?.length && ativo && (
          <Command.Group heading="Pedidos">
            {pedidos.data.slice(0, 6).map((t) => (
              <Command.Item key={t.id} value={`t${t.id}`} onSelect={() => ir(`/pedidos/${t.id}`)}>
                <span className="mono suave">#{t.id}</span><span className="cresce">{t.assunto}</span>
                {equipa && <span className="suave">{t.autor_nome}</span>}
              </Command.Item>
            ))}
          </Command.Group>
        )}
        {!!artigos.data?.length && ativo && (
          <Command.Group heading="Base de conhecimento">
            {artigos.data.slice(0, 4).map((a) => (
              <Command.Item key={a.id} value={`a${a.id}`} onSelect={() => ir(`/conhecimento?artigo=${a.id}`)}>
                <span className="icone-ia"><Faisca tamanho={12} /></span><span className="cresce">{a.titulo}</span>
                <span className="suave">{a.usos ? `${a.usos} ${a.usos === 1 ? "resposta" : "respostas"}` : a.departamento_nome}</span>
              </Command.Item>
            ))}
          </Command.Group>
        )}
        {!!respostasFiltradas.length && (
          <Command.Group heading="Respostas-modelo (copiar)">
            {respostasFiltradas.map((r) => (
              <Command.Item key={r.id} value={`r${r.id}`} onSelect={() => copiar(r)}>
                <span className="icone-r">R</span><span className="cresce">{r.titulo}</span>
                <span className="suave">{r.departamento_nome || "Todas"}</span>
              </Command.Item>
            ))}
          </Command.Group>
        )}
        <Command.Group heading="Ir para">
          {paginas.filter(([, nome]) => !minusc || nome.toLowerCase().includes(minusc)).map(([destino, nome]) => (
            <Command.Item key={destino} value={destino} onSelect={() => ir(destino)}>
              <span className="cresce">{nome}</span>
            </Command.Item>
          ))}
        </Command.Group>
      </Command.List>
    </Command.Dialog>
  );
}
