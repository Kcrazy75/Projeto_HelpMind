import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { api } from "../api/cliente";
import type { RespostaModelo } from "../api/tipos";
import { useEu } from "../sessao";
import { quando } from "../util";
import { useCategorias, useRespostasModelo } from "../componentes/dados";
import { useAvisar } from "../componentes/Avisos";
import { Botao, Cabecalho, Carregar, Erro, Vazio } from "../componentes/ui";

export function Respostas() {
  const eu = useEu();
  const respostas = useRespostasModelo();
  const cliente = useQueryClient();
  const avisar = useAvisar();
  const [edicao, setEdicao] = useState<Partial<RespostaModelo> | null>(null);

  async function apagar(r: RespostaModelo) {
    if (!window.confirm(`Apagar a resposta-modelo «${r.titulo}»?`)) return;
    try {
      await api(`/respostas-modelo/${r.id}`, { metodo: "DELETE" });
      cliente.invalidateQueries({ queryKey: ["respostas-modelo"] });
      avisar({ titulo: "Resposta-modelo apagada.", tom: "sucesso" });
    } catch (e) {
      avisar({ titulo: (e as Error).message, tom: "erro" });
    }
  }

  return (
    <div className="pagina">
      <Cabecalho antes="Textos que a equipa reutiliza ao responder" titulo="Respostas-modelo"
                 acoes={<Botao variante="primary" onClick={() => setEdicao({})}><Plus size={16} aria-hidden="true" />Nova resposta</Botao>} />
      <p className="suave">Ao inserir uma resposta num pedido, <code>{"{nome}"}</code> passa a ser o primeiro nome de quem submeteu e <code>{"{pedido}"}</code> o número do pedido.</p>
      {edicao && <Formulario r={edicao} fechar={() => setEdicao(null)} />}
      {respostas.isLoading ? <Carregar /> : respostas.isError ? <Erro erro={respostas.error} /> : respostas.data!.length ? (
        <div className="grelha-cartoes">
          {respostas.data!.map((r) => (
            <article key={r.id} className="sn-card resposta">
              <div className="linha-entre">
                <h2 className="h3">{r.titulo}</h2>
                <span className="sn-badge">{r.departamento_nome || "Todas as categorias"}</span>
              </div>
              <p className="mensagem-texto">{r.conteudo}</p>
              <div className="linha-entre">
                <span className="suave pequeno">Atualizada {quando(r.atualizado_em)}</span>
                <span className="botoes">
                  <Botao pequeno onClick={() => setEdicao(r)}><Pencil size={14} aria-hidden="true" />Editar</Botao>
                  {(eu.papel === "admin" || r.criado_por === eu.id) &&
                    <Botao pequeno variante="ghost" onClick={() => apagar(r)}><Trash2 size={14} aria-hidden="true" />Apagar</Botao>}
                </span>
              </div>
            </article>
          ))}
        </div>
      ) : <Vazio>Ainda não há respostas-modelo.</Vazio>}
    </div>
  );
}

function Formulario({ r, fechar }: { r: Partial<RespostaModelo>; fechar: () => void }) {
  const categorias = useCategorias();
  const cliente = useQueryClient();
  const avisar = useAvisar();
  const [titulo, setTitulo] = useState(r.titulo || "");
  const [conteudo, setConteudo] = useState(r.conteudo || "");
  const [dep, setDep] = useState(r.departamento_id ? String(r.departamento_id) : "");
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function guardar(ev: FormEvent) {
    ev.preventDefault();
    if (titulo.trim().length < 3 || conteudo.trim().length < 5) { setErro("Indique um título (3+ caracteres) e o texto da resposta."); return; }
    setErro(null);
    setOcupado(true);
    const corpo = { titulo, conteudo, departamento_id: dep ? Number(dep) : null };
    try {
      if (r.id) await api(`/respostas-modelo/${r.id}`, { metodo: "PUT", corpo });
      else await api("/respostas-modelo", { metodo: "POST", corpo });
      cliente.invalidateQueries({ queryKey: ["respostas-modelo"] });
      avisar({ titulo: r.id ? "Resposta-modelo atualizada." : "Resposta-modelo criada.", tom: "sucesso" });
      fechar();
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <form className="sn-card editor" onSubmit={guardar} noValidate>
      <h2 className="h2">{r.id ? `Editar «${r.titulo}»` : "Nova resposta-modelo"}</h2>
      <Erro erro={erro} />
      <div className="linha-campos">
        <div className="sn-field cresce">
          <label htmlFor="rm-titulo">Título</label>
          <input id="rm-titulo" className="sn-input" value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={120} />
        </div>
        <div className="sn-field">
          <label htmlFor="rm-dep">Categoria</label>
          <select id="rm-dep" className="sn-input" value={dep} onChange={(e) => setDep(e.target.value)}>
            <option value="">Todas</option>
            {categorias.data?.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </div>
      </div>
      <div className="sn-field">
        <label htmlFor="rm-texto">Texto</label>
        <textarea id="rm-texto" className="sn-input" rows={5} value={conteudo} onChange={(e) => setConteudo(e.target.value)} maxLength={5000} />
      </div>
      <div className="botoes">
        <Botao variante="primary" type="submit" ocupado={ocupado} textoOcupado="A guardar…">Guardar</Botao>
        <Botao type="button" variante="ghost" onClick={fechar}>Cancelar</Botao>
      </div>
    </form>
  );
}
