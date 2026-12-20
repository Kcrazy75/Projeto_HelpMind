import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Send } from "lucide-react";
import { api, novaChave, query } from "../api/cliente";
import type { Sugestao, Ticket } from "../api/tipos";
import { useEu } from "../sessao";
import { useCategorias } from "../componentes/dados";
import { useAvisar } from "../componentes/Avisos";
import { Botao, Erro, Faisca, useAtrasado } from "../componentes/ui";

interface Rascunho { assunto: string; descricao: string; categoria: string; prioridade: string }
const VAZIO: Rascunho = { assunto: "", descricao: "", categoria: "", prioridade: "" };

export function NovoPedido() {
  const eu = useEu();
  const navegar = useNavigate();
  const cliente = useQueryClient();
  const avisar = useAvisar();
  const categorias = useCategorias();
  const chaveRascunho = `hm_rascunho_${eu.id}`;
  const [f, setF] = useState<Rascunho>(() => {
    try { return { ...VAZIO, ...JSON.parse(localStorage.getItem(chaveRascunho) || "{}") }; } catch { return VAZIO; }
  });
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  // Uma chave por pedido: se for preciso tentar de novo (ex.: erro 504), a mesma chave garante
  // que o servidor não cria o pedido duas vezes. Muda se o conteúdo mudar.
  const chave = useRef({ valor: novaChave(), enviado: "" });

  useEffect(() => {
    try { localStorage.setItem(chaveRascunho, JSON.stringify(f)); } catch { /* ignora */ }
  }, [f, chaveRascunho]);

  const texto = useAtrasado(`${f.assunto} ${f.descricao}`.trim(), 450);
  const sugestoes = useQuery({
    queryKey: ["sugestoes", texto],
    queryFn: () => api<Sugestao[]>("/artigos/sugestoes" + query({ q: texto })),
    enabled: texto.length >= 4,
    staleTime: 60_000,
  });

  const muda = (campo: keyof Rascunho) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [campo]: e.target.value }));

  async function submeter(ev: FormEvent) {
    ev.preventDefault();
    const assunto = f.assunto.trim();
    const descricao = f.descricao.trim();
    const erros: string[] = [];
    if (assunto.length < 3) erros.push("O assunto tem de ter pelo menos 3 caracteres.");
    if (descricao.length < 5) erros.push("Descreva o pedido (pelo menos 5 caracteres).");
    if (erros.length) { setErro(erros.join(" ")); return; }
    setErro(null);
    const corpo = {
      assunto, descricao,
      departamento_id: f.categoria ? Number(f.categoria) : null,
      urgencia: f.prioridade || null,
    };
    const assinatura = JSON.stringify(corpo);
    if (chave.current.enviado && chave.current.enviado !== assinatura) chave.current.valor = novaChave();
    chave.current.enviado = assinatura;
    setOcupado(true);
    try {
      const t = await api<Ticket>("/tickets", { metodo: "POST", corpo, cabecalhos: { "Idempotency-Key": chave.current.valor } });
      try { localStorage.removeItem(chaveRascunho); } catch { /* ignora */ }
      cliente.setQueryData(["ticket", t.id], t);
      cliente.invalidateQueries({ queryKey: ["tickets"] });
      if (t.estado === "resolvido_ia") avisar({ titulo: `Pedido #${t.id}: a IA encontrou uma resposta.`, tom: "sucesso" });
      else if (t.agente_nome) avisar({ titulo: `Pedido #${t.id} registado e atribuído a ${t.agente_nome}.`, tom: "sucesso" });
      else avisar({ titulo: `Pedido #${t.id} registado.`, texto: "A equipa de apoio vai analisá-lo.", tom: "sucesso" });
      navegar(`/pedidos/${t.id}`);
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setOcupado(false);
    }
  }

  const temRascunho = !!(f.assunto || f.descricao);

  return (
    <div className="pagina">
      <Link to="/pedidos" className="voltar">← Os meus pedidos</Link>
      <h1 className="h1 com-margem">Novo pedido</h1>
      <div className="duas-colunas">
        <form onSubmit={submeter} noValidate className="hm-card coluna-principal pilha">
          <Erro erro={erro} />
          <div className="hm-field">
            <label htmlFor="assunto">Assunto</label>
            <input id="assunto" className="hm-input" value={f.assunto} onChange={muda("assunto")} maxLength={200}
                   aria-describedby="ajuda-assunto" autoFocus />
            <span id="ajuda-assunto" className="hm-help">Uma frase curta: o que aconteceu.</span>
          </div>

          {!!sugestoes.data?.length && (
            <section className="sugestoes" aria-live="polite" aria-labelledby="sug-titulo">
              <div className="sugestoes-topo">
                <span className="hm-ai-spark"><Faisca /></span>
                <h2 id="sug-titulo">Estes artigos podem responder já</h2>
              </div>
              <ul>
                {sugestoes.data.map((s) => (
                  <li key={s.id}>
                    <Link to={`/conhecimento?artigo=${s.id}`} target="_blank" rel="noopener" className="sugestao">
                      <span><strong>{s.titulo}</strong><small>{s.resumo}</small></span>
                      {s.semelhanca !== null && <span className="mono sugestao-pct">{Math.round(s.semelhanca * 100)}%</span>}
                    </Link>
                  </li>
                ))}
              </ul>
              <p className="hm-help">Se nenhum resolver, continue: o pedido segue para a equipa certa.</p>
            </section>
          )}

          <div className="linha-campos">
            <div className="hm-field">
              <label htmlFor="categoria">Categoria <span className="opcional">(opcional)</span></label>
              <select id="categoria" className="hm-input" value={f.categoria} onChange={muda("categoria")}>
                <option value="">A IA sugere</option>
                {categorias.data?.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </div>
            <div className="hm-field">
              <label htmlFor="prioridade">Prioridade <span className="opcional">(opcional)</span></label>
              <select id="prioridade" className="hm-input" value={f.prioridade} onChange={muda("prioridade")} aria-describedby="ajuda-prio">
                <option value="">A IA sugere</option>
                <option value="baixa">Baixa: pedido de informação</option>
                <option value="media">Média: problema que me afeta</option>
                <option value="alta">Alta: impede algo urgente</option>
              </select>
              <span id="ajuda-prio" className="hm-help">Use "Alta" só para prazos ou bloqueios imediatos.</span>
            </div>
          </div>

          <div className="hm-field">
            <label htmlFor="descricao">Descrição</label>
            <textarea id="descricao" className="hm-input" rows={7} value={f.descricao} onChange={muda("descricao")} maxLength={5000}
                      placeholder="O que tentou fazer, o que aconteceu e desde quando." aria-describedby="ajuda-desc" />
            <span id="ajuda-desc" className="hm-help">{temRascunho ? "Rascunho guardado neste browser · " : ""}{f.descricao.length} / 5000</span>
          </div>

          <div className="botoes">
            <Botao variante="primary" type="submit" ocupado={ocupado} textoOcupado="A analisar o pedido…">
              <Send size={18} aria-hidden="true" />Submeter pedido
            </Botao>
            <Link to="/pedidos" className="hm-btn hm-btn-ghost">Cancelar</Link>
            {temRascunho && <button type="button" className="ligacao-botao" onClick={() => setF(VAZIO)}>Limpar rascunho</button>}
          </div>
        </form>

        <aside className="hm-card coluna-lateral">
          <h2 className="h3">O que acontece a seguir</h2>
          <ol className="passos">
            <li><span className="passo passo-ia">1</span>A IA lê o pedido e escolhe a categoria e a prioridade.</li>
            <li><span className="passo passo-ia">2</span>Se encontrar a resposta na base de conhecimento, responde logo e diz de que artigo veio.</li>
            <li><span className="passo">3</span>Caso contrário, o pedido vai para a pessoa da equipa com disponibilidade.</li>
            <li><span className="passo">4</span>Recebe uma notificação quando houver resposta.</li>
          </ol>
        </aside>
      </div>
    </div>
  );
}
