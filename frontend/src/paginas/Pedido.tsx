import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Clock, Inbox, Lock, User, UserCheck } from "lucide-react";
import { api } from "../api/cliente";
import type { Estado, Mensagem, Ticket } from "../api/tipos";
import { useEu } from "../sessao";
import { dataHora, eEquipa, ESTADOS, ORIGENS, PAPEIS, PRIORIDADES, percentagem, quando } from "../util";
import { useAgentes, useCategorias, useRespostasModelo } from "../componentes/dados";
import { useAvisar } from "../componentes/Avisos";
import { Avatar, Botao, Carregar, Confianca, Erro, EstadoBadge, Faisca, PrioridadeBadge, Vazio } from "../componentes/ui";

type Acao = "escalar" | "assumir" | "fechar" | "reabrir";

export function PaginaPedido() {
  const id = Number(useParams().id);
  const eu = useEu();
  const equipa = eEquipa(eu.papel);
  const cliente = useQueryClient();
  const avisar = useAvisar();
  const pedido = useQuery({ queryKey: ["ticket", id], queryFn: () => api<Ticket>(`/tickets/${id}`), enabled: id > 0 });

  const atualizar = (t: Ticket) => {
    cliente.setQueryData(["ticket", id], t);
    cliente.invalidateQueries({ queryKey: ["tickets"] });
  };

  const acao = useMutation({
    mutationFn: (a: Acao) => api<Ticket>(`/tickets/${id}/acoes`, { metodo: "POST", corpo: { acao: a } }),
    onSuccess: (t, a) => {
      atualizar(t);
      avisar({ titulo: { fechar: "Pedido fechado.", escalar: "Pedido encaminhado para a equipa de apoio.",
                         reabrir: "Pedido reaberto.", assumir: "Ficou com este pedido." }[a], tom: "sucesso" });
    },
    onError: (e) => avisar({ titulo: (e as Error).message, tom: "erro" }),
  });

  if (pedido.isLoading) return <div className="pagina"><Carregar /></div>;
  if (pedido.isError || !pedido.data) return <div className="pagina"><Erro erro={pedido.error} /><Link to="/">Voltar</Link></div>;
  const t = pedido.data;
  const dono = t.utilizador_id === eu.id;
  const fechado = t.estado === "fechado";

  function fazer(a: Acao, semConfirmar = false) {
    if (a === "fechar" && !semConfirmar && !window.confirm("Fechar este pedido? Depois de fechado não pode receber mensagens.")) return;
    acao.mutate(a);
  }

  const conversa = (t.mensagens || []).filter((m) => m.tipo !== "sistema");
  const eventos = (t.mensagens || []).filter((m) => m.tipo === "sistema");
  const ultimaIa = [...conversa].reverse().find((m) => m.tipo === "ia");

  return (
    <div className="pagina">
      <Link to={equipa ? "/fila" : "/pedidos"} className="voltar">← {equipa ? "Fila de pedidos" : "Os meus pedidos"}</Link>
      <div className="titulo-pedido">
        <span className="mono suave">#{t.id}</span>
        <h1 className="h1">{t.assunto}</h1>
        <EstadoBadge estado={t.estado} requerente={dono} />
        <PrioridadeBadge urgencia={t.urgencia} />
      </div>

      {dono && t.estado === "a_aguardar" && (
        <div className="alerta" role="status"><strong>A equipa precisa da sua resposta.</strong> Leia a última mensagem e responda abaixo.</div>
      )}

      <div className="duas-colunas">
        <section aria-label="Conversa" className="coluna-principal pilha">
          <MensagemCartao autor={t.autor_nome} autorId={t.utilizador_id} quando={t.criado_em} texto={t.descricao} />
          {conversa.map((m) => m.tipo === "ia"
            ? <RespostaIA key={m.id} m={m} t={t} podeAvaliar={dono && m.id === ultimaIa?.id} onAtualizar={atualizar} fazer={fazer} />
            : <MensagemCartao key={m.id} autor={m.autor_nome} autorId={m.autor_id} quando={m.criado_em} texto={m.conteudo}
                              nota={m.tipo === "nota"} equipa={m.tipo === "agente"} />)}

          {dono && <BotoesRequerente t={t} fazer={fazer} ocupado={acao.isPending} temIa={!!ultimaIa} />}

          {fechado
            ? <Vazio><Lock size={18} aria-hidden="true" /> Este pedido está fechado. Se o problema voltar, {equipa ? "pode reabri-lo mudando o estado." : <Link to="/novo">faça um novo pedido</Link>}</Vazio>
            : <Responder t={t} dono={dono} equipa={equipa} onAtualizar={atualizar} />}
        </section>

        <aside className="coluna-lateral pilha">
          {equipa && <Gestao t={t} onAtualizar={atualizar} assumir={() => fazer("assumir")} ocupado={acao.isPending} />}
          <LinhaDoTempo t={t} eventos={eventos} />
          <section className="hm-card cartao-compacto">
            <h2 className="h3">Detalhes</h2>
            <dl className="detalhes">
              <dt>Categoria</dt><dd>{t.departamento_nome || "Por triar"}</dd>
              <dt>Responsável</dt><dd>{t.agente_nome || "Por atribuir"}</dd>
              <dt>Submetido por</dt><dd>{t.autor_nome}{equipa && <span className="suave"> ({PAPEIS[t.autor_papel]})</span>}</dd>
              <dt>Triagem</dt><dd>{t.origem_triagem ? ORIGENS[t.origem_triagem] : "–"}{percentagem(t.confianca_ia) !== null && ` · ${percentagem(t.confianca_ia)}%`}</dd>
              <dt>Criado</dt><dd>{dataHora(t.criado_em)}</dd>
            </dl>
          </section>
        </aside>
      </div>
    </div>
  );
}

function MensagemCartao({ autor, autorId, quando: q, texto, nota, equipa }: { autor: string | null; autorId?: number | null; quando: string; texto: string; nota?: boolean; equipa?: boolean }) {
  return (
    <article className={`hm-card mensagem${nota ? " mensagem-nota" : ""}`}>
      <div className="mensagem-topo">
        <Avatar nome={autor} escuro={equipa} uid={autorId} />
        <strong>{autor || "—"}</strong>
        <span className="suave">{nota ? "Nota interna · visível só para a equipa · " : ""}{quando(q)}</span>
      </div>
      <p className="mensagem-texto">{texto}</p>
    </article>
  );
}

function RespostaIA({ m, t, podeAvaliar, onAtualizar, fazer }: {
  m: Mensagem; t: Ticket; podeAvaliar: boolean; onAtualizar: (t: Ticket) => void; fazer: (a: Acao, semConfirmar?: boolean) => void;
}) {
  const avisar = useAvisar();
  const [ocupado, setOcupado] = useState<"sim" | "nao" | null>(null);
  const origem = /artigo «([^»]+)»/.exec(m.conteudo)?.[1];
  const texto = m.conteudo.replace(/^Com base no artigo «[^»]+»:\s*/, "").replace(/^Como o pedido tem prioridade alta[^«]*«[^»]+»\s*/, "");
  const sugestao = m.conteudo.startsWith("Como o pedido tem prioridade alta");
  const perguntar = podeAvaliar && !t.feedback_ia && t.estado !== "fechado";

  async function responder(resolveu: boolean) {
    setOcupado(resolveu ? "sim" : "nao");
    try {
      const novo = await api<Ticket>(`/tickets/${t.id}/feedback`, { metodo: "POST", corpo: { resolveu } });
      onAtualizar(novo);
      if (resolveu) fazer("fechar", true);
      else if (t.estado === "resolvido_ia") fazer("escalar");
      else avisar({ titulo: "Obrigado. A equipa continua a tratar do seu pedido.", tom: "info" });
    } catch (e) {
      avisar({ titulo: (e as Error).message, tom: "erro" });
    } finally {
      setOcupado(null);
    }
  }

  return (
    <section className="hm-ai" aria-label="Resposta da IA">
      <div className="hm-ai-head">
        <span className="hm-ai-spark"><Faisca /></span>
        <span>{sugestao ? "Sugestão da IA" : "Resposta da IA"}{origem ? ` · artigo «${origem}»` : ""} · {quando(m.criado_em)}</span>
      </div>
      <p className="hm-ai-body mensagem-texto">{texto}</p>
      <Confianca valor={t.confianca_ia} />
      {perguntar && (
        <div className="hm-ai-ask">
          <p>Isto resolveu o problema?</p>
          <Botao pequeno ocupado={ocupado === "sim"} onClick={() => responder(true)}><Check size={16} aria-hidden="true" />Sim, resolveu</Botao>
          <Botao pequeno variante="ghost" ocupado={ocupado === "nao"} onClick={() => responder(false)}>
            <User size={16} aria-hidden="true" />{t.estado === "resolvido_ia" ? "Não, falar com uma pessoa" : "Não, continuo a precisar de ajuda"}
          </Botao>
        </div>
      )}
      {t.feedback_ia && podeAvaliar && (
        <p className="hm-help avaliado">{t.feedback_ia === "sim" ? "Indicou que esta resposta resolveu o problema." : "Indicou que esta resposta não resolveu o problema."}</p>
      )}
    </section>
  );
}

function BotoesRequerente({ t, fazer, ocupado, temIa }: { t: Ticket; fazer: (a: Acao) => void; ocupado: boolean; temIa: boolean }) {
  const botoes: [Acao, string, "primary" | "secondary" | "ghost"][] = [];
  if (t.estado === "resolvido_ia" && (!temIa || t.feedback_ia)) {
    botoes.push(["fechar", "Fechar pedido", "secondary"], ["escalar", "Falar com uma pessoa", "ghost"]);
  }
  if (t.estado === "resolvido") botoes.push(["fechar", "Confirmar e fechar", "primary"], ["reabrir", "Não ficou resolvido", "secondary"]);
  if (["aberto", "atribuido", "a_aguardar"].includes(t.estado)) botoes.push(["fechar", "Cancelar pedido", "ghost"]);
  if (!botoes.length) return null;
  return (
    <div className="botoes">
      {botoes.map(([a, texto, v]) => <Botao key={a} variante={v} ocupado={ocupado} onClick={() => fazer(a)}>{texto}</Botao>)}
    </div>
  );
}

function Responder({ t, dono, equipa, onAtualizar }: { t: Ticket; dono: boolean; equipa: boolean; onAtualizar: (t: Ticket) => void }) {
  const avisar = useAvisar();
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<"publica" | "interna" | null>(null);
  const respostas = useRespostasModelo(equipa && !dono);
  const doPedido = (respostas.data || []).filter((r) => r.departamento_id === null || r.departamento_id === t.departamento_id);

  function inserir(idResposta: string) {
    const r = respostas.data?.find((x) => String(x.id) === idResposta);
    if (!r) return;
    const preenchido = r.conteudo.replace(/\{nome\}/g, t.autor_nome.split(" ")[0]).replace(/\{pedido\}/g, String(t.id));
    setTexto((atual) => (atual.trim() ? atual.trimEnd() + "\n\n" : "") + preenchido);
  }

  async function enviar(ev: FormEvent, interna: boolean) {
    ev.preventDefault();
    if (!texto.trim()) { setErro("Escreva uma mensagem antes de enviar."); return; }
    setErro(null);
    setOcupado(interna ? "interna" : "publica");
    try {
      const novo = await api<Ticket>(`/tickets/${t.id}/mensagens`, { metodo: "POST", corpo: { conteudo: texto, interna } });
      onAtualizar(novo);
      setTexto("");
      avisar({ titulo: interna ? "Nota interna guardada." : "Mensagem enviada.", tom: "sucesso" });
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setOcupado(null);
    }
  }

  return (
    <form className="hm-card pilha-pequena" onSubmit={(e) => enviar(e, false)} noValidate>
      <div className="linha-entre">
        <label htmlFor="resposta" className="rotulo">{dono ? "Responder ou acrescentar informação" : "Responder"}</label>
        {equipa && !dono && !!doPedido.length && (
          <select className="hm-input select-pequeno" aria-label="Inserir resposta-modelo" value="" onChange={(e) => inserir(e.target.value)}>
            <option value="">Inserir resposta-modelo…</option>
            {doPedido.map((r) => <option key={r.id} value={r.id}>{r.titulo}</option>)}
          </select>
        )}
      </div>
      <Erro erro={erro} />
      <textarea id="resposta" className="hm-input" rows={4} maxLength={5000} value={texto} onChange={(e) => setTexto(e.target.value)}
                placeholder={dono ? "Escreva aqui a sua mensagem…" : "Mensagem para quem submeteu o pedido, ou nota interna para a equipa…"} />
      <div className="botoes">
        <Botao variante="primary" type="submit" ocupado={ocupado === "publica"} textoOcupado="A enviar…">{dono ? "Enviar" : "Enviar resposta"}</Botao>
        {equipa && !dono && (
          <Botao type="button" ocupado={ocupado === "interna"} textoOcupado="A guardar…" onClick={(e) => enviar(e, true)}>
            Guardar como nota interna
          </Botao>
        )}
      </div>
    </form>
  );
}

function LinhaDoTempo({ t, eventos }: { t: Ticket; eventos: Mensagem[] }) {
  const tom = (texto: string) => /\bIA\b/.test(texto) ? "ai"
    : /Atribuído|assumido|atribuído/.test(texto) ? "brand"
    : /fechado|resolveu|Resolvido/.test(texto) ? "success" : "";
  const Icone = ({ tipo }: { tipo: string }) => tipo === "ai" ? <Faisca tamanho={13} />
    : tipo === "brand" ? <UserCheck className="hm-icon" aria-hidden="true" />
    : tipo === "success" ? <Check className="hm-icon" aria-hidden="true" /> : <Clock className="hm-icon" aria-hidden="true" />;
  const pendente: Partial<Record<Estado, string>> = {
    aberto: "Na fila, à espera de um agente", atribuido: "Em análise pela equipa", a_aguardar: "A aguardar resposta de quem submeteu",
  };
  return (
    <section className="hm-card cartao-compacto">
      <h2 className="h3">Linha do tempo</h2>
      <ol className="hm-timeline">
        <li><span className="hm-step-dot"><Inbox className="hm-icon" aria-hidden="true" /></span>
          <div><p className="hm-step-title">Pedido criado</p><p className="hm-step-meta">{dataHora(t.criado_em)}</p></div></li>
        {eventos.map((m) => {
          const tipo = tom(m.conteudo);
          return (
            <li key={m.id}><span className="hm-step-dot" data-tone={tipo || undefined}><Icone tipo={tipo} /></span>
              <div><p className="hm-step-title evento-texto">{m.conteudo}</p><p className="hm-step-meta">{dataHora(m.criado_em)}</p></div></li>
          );
        })}
        {pendente[t.estado] && (
          <li data-pending=""><span className="hm-step-dot"><Clock className="hm-icon" aria-hidden="true" /></span>
            <div><p className="hm-step-title">{pendente[t.estado]}</p><p className="hm-step-meta">{ESTADOS[t.estado]}</p></div></li>
        )}
      </ol>
    </section>
  );
}

function Gestao({ t, onAtualizar, assumir, ocupado }: { t: Ticket; onAtualizar: (t: Ticket) => void; assumir: () => void; ocupado: boolean }) {
  const eu = useEu();
  const avisar = useAvisar();
  const cliente = useQueryClient();
  const categorias = useCategorias();
  const agentes = useAgentes();
  const [estado, setEstado] = useState<Estado>(t.estado);
  const [dep, setDep] = useState<string>(t.departamento_id ? String(t.departamento_id) : "");
  const [prioridade, setPrioridade] = useState<string>(t.urgencia || "");
  const [agente, setAgente] = useState<string>(t.agente_id ? String(t.agente_id) : "");
  const [erro, setErro] = useState<string | null>(null);
  const [aGuardar, setAGuardar] = useState(false);

  useEffect(() => {
    setEstado(t.estado); setDep(t.departamento_id ? String(t.departamento_id) : "");
    setPrioridade(t.urgencia || ""); setAgente(t.agente_id ? String(t.agente_id) : "");
  }, [t]);

  const possiveis = useMemo(() => {
    const d = dep ? Number(dep) : null;
    let lista = (agentes.data || []).filter((a) => d === null || a.departamento_id === d);
    if (eu.papel === "agente") lista = lista.filter((a) => a.departamento_id === eu.departamento_id);
    return lista;
  }, [agentes.data, dep, eu]);

  async function guardar(ev: FormEvent) {
    ev.preventDefault();
    const corpo: Record<string, unknown> = {};
    const novoDep = dep ? Number(dep) : null;
    const novoAgente = agente ? Number(agente) : null;
    if (estado !== t.estado) corpo.estado = estado;
    if (novoDep !== null && novoDep !== t.departamento_id) corpo.departamento_id = novoDep;
    if (prioridade && prioridade !== t.urgencia) corpo.urgencia = prioridade;
    if (novoAgente !== t.agente_id && !(corpo.estado === "aberto" && novoAgente === null)) corpo.agente_id = novoAgente;
    if (!Object.keys(corpo).length) { setErro("Não alterou nenhum campo."); return; }
    if (corpo.estado === "fechado" && !window.confirm("Fechar este pedido? Deixa de poder receber mensagens.")) return;
    setErro(null);
    setAGuardar(true);
    try {
      const novo = await api<Ticket>(`/tickets/${t.id}`, { metodo: "PATCH", corpo });
      onAtualizar(novo);
      cliente.invalidateQueries({ queryKey: ["agentes"] });
      avisar({ titulo: "Pedido atualizado.", tom: "sucesso" });
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setAGuardar(false);
    }
  }

  return (
    <section className="hm-card cartao-compacto" aria-labelledby="titulo-gestao">
      <h2 id="titulo-gestao" className="h3">Gestão do pedido</h2>
      {eu.papel === "agente" && t.estado === "aberto" && !t.agente_id && (
        <Botao variante="primary" className="largo margem-baixo" ocupado={ocupado} onClick={assumir}>Assumir este pedido</Botao>
      )}
      <Erro erro={erro} />
      <form onSubmit={guardar} className="pilha-pequena">
        <div className="hm-field">
          <label htmlFor="g-estado">Estado</label>
          <select id="g-estado" className="hm-input" value={estado} onChange={(e) => setEstado(e.target.value as Estado)}>
            {(Object.keys(ESTADOS) as Estado[]).filter((k) => k !== "resolvido_ia" || t.estado === "resolvido_ia").map((k) =>
              <option key={k} value={k} disabled={k === "resolvido_ia"}>{ESTADOS[k]}</option>)}
          </select>
        </div>
        <div className="hm-field">
          <label htmlFor="g-cat">Categoria</label>
          <select id="g-cat" className="hm-input" value={dep} onChange={(e) => { setDep(e.target.value); setAgente(""); }}>
            {!t.departamento_id && <option value="">Por triar</option>}
            {categorias.data?.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </div>
        <div className="hm-field">
          <label htmlFor="g-prio">Prioridade</label>
          <select id="g-prio" className="hm-input" value={prioridade} onChange={(e) => setPrioridade(e.target.value)}>
            {!t.urgencia && <option value="">Por definir</option>}
            {Object.entries(PRIORIDADES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <div className="hm-field">
          <label htmlFor="g-agente">Responsável</label>
          <select id="g-agente" className="hm-input" value={agente} onChange={(e) => setAgente(e.target.value)} aria-describedby="ajuda-agente">
            <option value="">Sem responsável (fica na fila)</option>
            {t.agente_id && !possiveis.some((a) => a.id === t.agente_id) && String(t.agente_id) === agente &&
              <option value={t.agente_id}>{t.agente_nome}</option>}
            {possiveis.map((a) => (
              <option key={a.id} value={a.id}>{a.nome} ({a.tickets_ativos}/{a.max_tickets_ativos}){a.disponivel ? "" : " · indisponível"}</option>
            ))}
          </select>
          <span id="ajuda-agente" className="hm-help">{possiveis.length ? "Entre parênteses: pedidos em curso / carga máxima." : "Não há agentes para esta categoria."}</span>
        </div>
        <Botao variante="primary" type="submit" className="largo" ocupado={aGuardar} textoOcupado="A guardar…">Guardar alterações</Botao>
      </form>
    </section>
  );
}
