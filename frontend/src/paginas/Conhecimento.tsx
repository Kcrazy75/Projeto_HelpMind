import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { api, query } from "../api/cliente";
import type { Artigo } from "../api/tipos";
import { useEu } from "../sessao";
import { eEquipa, quando } from "../util";
import { useCategorias } from "../componentes/dados";
import { useAvisar } from "../componentes/Avisos";
import { Botao, Cabecalho, Carregar, Erro, Faisca, Vazio } from "../componentes/ui";

/** Texto simples com parágrafos e listas ("- " no início da linha). */
export function TextoFormatado({ texto }: { texto: string }) {
  const blocos = texto.trim().split(/\n\s*\n/);
  return (
    <>
      {blocos.map((b, i) => {
        const linhas = b.split("\n");
        if (linhas.every((l) => /^\s*[-•]\s+/.test(l))) {
          return <ul key={i}>{linhas.map((l, j) => <li key={j}>{l.replace(/^\s*[-•]\s+/, "")}</li>)}</ul>;
        }
        return <p key={i}>{linhas.reduce<ReactNode[]>((acc, l, j) => (j ? [...acc, <br key={j} />, l] : [l]), [])}</p>;
      })}
    </>
  );
}

export function Conhecimento() {
  const eu = useEu();
  const equipa = eEquipa(eu.papel);
  const [params, setParams] = useSearchParams();
  const [texto, setTexto] = useState(params.get("q") || "");
  const q = params.get("q") || "";
  const aberto = Number(params.get("artigo")) || null;
  const [ordem, setOrdem] = useState<"categoria" | "uteis">("categoria");
  const [edicao, setEdicao] = useState<Partial<Artigo> | null>(null);
  const artigos = useQuery({ queryKey: ["artigos", q], queryFn: () => api<Artigo[]>("/artigos" + query({ q })) });
  const refAberto = useRef<HTMLDetailsElement>(null);

  useEffect(() => { if (aberto) refAberto.current?.scrollIntoView({ block: "center" }); }, [aberto, artigos.data]);

  function procurar(ev: FormEvent) {
    ev.preventDefault();
    setParams(texto.trim() ? { q: texto.trim() } : {});
  }

  const lista = [...(artigos.data || [])].sort((a, b) => ordem === "uteis" ? b.usos - a.usos : 0);

  return (
    <div className="pagina">
      <Cabecalho titulo="Base de conhecimento" antes="A IA usa estes artigos para responder automaticamente aos pedidos"
                 acoes={equipa && <Botao variante="primary" onClick={() => setEdicao({})}><Plus size={16} aria-hidden="true" />Novo artigo</Botao>} />
      {edicao && <Editor artigo={edicao} fechar={() => setEdicao(null)} />}

      <form className="filtros" role="search" onSubmit={procurar}>
        <div className="sn-field cresce">
          <label htmlFor="pesquisa">Pesquisar</label>
          <input id="pesquisa" type="search" className="sn-input" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ex.: wifi, propinas, certidão" />
        </div>
        <Botao type="submit">Pesquisar</Botao>
        {equipa && (
          <div className="sn-field">
            <label htmlFor="ordem">Ordenar</label>
            <select id="ordem" className="sn-input" value={ordem} onChange={(e) => setOrdem(e.target.value as "categoria" | "uteis")}>
              <option value="categoria">Por categoria</option><option value="uteis">Mais úteis primeiro</option>
            </select>
          </div>
        )}
      </form>

      {artigos.isLoading ? <Carregar /> : artigos.isError ? <Erro erro={artigos.error} /> : (
        <>
          <p className="suave" aria-live="polite">{lista.length === 1 ? "1 artigo" : `${lista.length} artigos`}</p>
          {lista.length ? (
            <div className="lista-artigos">
              {lista.map((a) => (
                <details key={a.id} className="sn-card artigo" open={a.id === aberto} ref={a.id === aberto ? refAberto : undefined}>
                  <summary>
                    <span className="artigo-titulo">{a.titulo}</span>
                    <span className="sn-badge">{a.departamento_nome}</span>
                    {a.usos > 0 && <span className="sn-badge sn-badge-ai"><Faisca tamanho={11} />{a.usos} {a.usos === 1 ? "resposta" : "respostas"}</span>}
                  </summary>
                  <div className="artigo-corpo"><TextoFormatado texto={a.conteudo} /></div>
                  <div className="linha-entre artigo-pe">
                    <span className="suave pequeno">Palavras-chave: {a.palavras_chave || "–"} · atualizado {quando(a.atualizado_em)}</span>
                    {equipa && (
                      <span className="botoes">
                        <Botao pequeno onClick={() => setEdicao(a)}><Pencil size={14} aria-hidden="true" />Editar</Botao>
                        {eu.papel === "admin" && <Apagar artigo={a} />}
                      </span>
                    )}
                  </div>
                </details>
              ))}
            </div>
          ) : <Vazio>Nenhum artigo encontrado. Tente outras palavras{equipa ? "." : " ou faça um pedido."}</Vazio>}
        </>
      )}
    </div>
  );
}

function Apagar({ artigo }: { artigo: Artigo }) {
  const cliente = useQueryClient();
  const avisar = useAvisar();
  const [ocupado, setOcupado] = useState(false);
  async function apagar() {
    if (!window.confirm(`Apagar o artigo «${artigo.titulo}»? A IA deixa de o usar. Esta ação não se pode desfazer.`)) return;
    setOcupado(true);
    try {
      await api(`/artigos/${artigo.id}`, { metodo: "DELETE" });
      avisar({ titulo: "Artigo apagado.", tom: "sucesso" });
      cliente.invalidateQueries({ queryKey: ["artigos"] });
    } catch (e) {
      avisar({ titulo: (e as Error).message, tom: "erro" });
    } finally {
      setOcupado(false);
    }
  }
  return <Botao pequeno variante="ghost" ocupado={ocupado} onClick={apagar}><Trash2 size={14} aria-hidden="true" />Apagar</Botao>;
}

function Editor({ artigo, fechar }: { artigo: Partial<Artigo>; fechar: () => void }) {
  const novo = !artigo.id;
  const categorias = useCategorias();
  const cliente = useQueryClient();
  const avisar = useAvisar();
  const [titulo, setTitulo] = useState(artigo.titulo || "");
  const [dep, setDep] = useState(artigo.departamento_id ? String(artigo.departamento_id) : "");
  const [conteudo, setConteudo] = useState(artigo.conteudo || "");
  const [chaves, setChaves] = useState(artigo.palavras_chave || "");
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => { if (!dep && categorias.data?.length) setDep(String(categorias.data[0].id)); }, [categorias.data, dep]);

  async function guardar(ev: FormEvent) {
    ev.preventDefault();
    if (titulo.trim().length < 3) { setErro("O título tem de ter pelo menos 3 caracteres."); return; }
    if (conteudo.trim().length < 10) { setErro("O conteúdo tem de ter pelo menos 10 caracteres."); return; }
    setErro(null);
    setOcupado(true);
    const corpo = { titulo, conteudo, palavras_chave: chaves, departamento_id: Number(dep) };
    try {
      if (novo) await api("/artigos", { metodo: "POST", corpo });
      else await api(`/artigos/${artigo.id}`, { metodo: "PATCH", corpo });
      avisar({ titulo: novo ? "Artigo criado." : "Artigo atualizado.", texto: "A IA passa a usá-lo dentro de um minuto.", tom: "sucesso" });
      cliente.invalidateQueries({ queryKey: ["artigos"] });
      fechar();
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <form className="sn-card editor" onSubmit={guardar} noValidate aria-labelledby="titulo-editor">
      <h2 id="titulo-editor" className="h2">{novo ? "Novo artigo" : `Editar «${artigo.titulo}»`}</h2>
      <Erro erro={erro} />
      <div className="linha-campos">
        <div className="sn-field cresce">
          <label htmlFor="ar-titulo">Título</label>
          <input id="ar-titulo" className="sn-input" value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={200} />
        </div>
        <div className="sn-field">
          <label htmlFor="ar-dep">Categoria</label>
          <select id="ar-dep" className="sn-input" value={dep} onChange={(e) => setDep(e.target.value)}>
            {categorias.data?.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </div>
      </div>
      <div className="editor-lado-a-lado">
        <div className="sn-field">
          <label htmlFor="ar-conteudo">Conteúdo</label>
          <textarea id="ar-conteudo" className="sn-input" rows={12} value={conteudo} onChange={(e) => setConteudo(e.target.value)} maxLength={10000}
                    aria-describedby="ajuda-conteudo" />
          <span id="ajuda-conteudo" className="sn-help">Linha em branco separa parágrafos; "- " no início da linha faz uma lista.</span>
        </div>
        <div className="previsualizacao" aria-label="Pré-visualização">
          <span className="rotulo">Pré-visualização</span>
          <div className="artigo-corpo">{conteudo.trim() ? <TextoFormatado texto={conteudo} /> : <p className="suave">O texto aparece aqui.</p>}</div>
        </div>
      </div>
      <div className="sn-field">
        <label htmlFor="ar-chaves">Palavras-chave <span className="opcional">(separadas por vírgulas)</span></label>
        <input id="ar-chaves" className="sn-input" value={chaves} onChange={(e) => setChaves(e.target.value)} maxLength={255} aria-describedby="ajuda-chaves" />
        <span id="ajuda-chaves" className="sn-help">Ajudam a IA a encontrar o artigo: use as palavras que as pessoas escrevem nos pedidos.</span>
      </div>
      <div className="botoes">
        <Botao variante="primary" type="submit" ocupado={ocupado} textoOcupado="A guardar…">{novo ? "Criar artigo" : "Guardar"}</Botao>
        <Botao type="button" variante="ghost" onClick={fechar}>Cancelar</Botao>
      </div>
    </form>
  );
}
