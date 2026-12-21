import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, ShieldCheck } from "lucide-react";
import { api, query } from "../api/cliente";
import type { Categoria, Papel, UtilizadorAdmin } from "../api/tipos";
import { PAPEIS } from "../util";
import { useAvisar } from "../componentes/Avisos";
import { useEu } from "../sessao";
import { Botao, Cabecalho, Carregar, Erro } from "../componentes/ui";
import { CarregarMais, POR_PAGINA, usePaginas } from "../componentes/paginas";

export function Administracao() {
  return (
    <div className="pagina pagina-larga">
      <Cabecalho titulo="Utilizadores e categorias" />
      <Utilizadores />
      <Categorias />
    </div>
  );
}

type EdicaoUtilizador = Partial<UtilizadorAdmin> & { novo?: boolean };

function Utilizadores() {
  const eu = useEu();
  const [q, setQ] = useState("");
  const [papel, setPapel] = useState("");
  const [edicao, setEdicao] = useState<EdicaoUtilizador | null>(null);
  const lista = usePaginas<UtilizadorAdmin>(["admin-utilizadores", q, papel],
    (desde) => "/admin/utilizadores" + query({ q, papel, limite: POR_PAGINA, desde }));
  return (
    <section className="sn-card pilha-pequena" aria-labelledby="t-utilizadores">
      <div className="linha-entre">
        <h2 id="t-utilizadores" className="h2">Utilizadores e agentes</h2>
        <Botao variante="primary" pequeno onClick={() => setEdicao({ novo: true, papel: "estudante" })}><Plus size={16} aria-hidden="true" />Novo utilizador</Botao>
      </div>
      {edicao && <FormUtilizador x={edicao} fechar={() => setEdicao(null)} />}
      <div className="filtros">
        <div className="sn-field cresce">
          <label htmlFor="fu-q">Pesquisar</label>
          <input id="fu-q" type="search" className="sn-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome ou email" />
        </div>
        <div className="sn-field">
          <label htmlFor="fu-papel">Papel</label>
          <select id="fu-papel" className="sn-input" value={papel} onChange={(e) => setPapel(e.target.value)}>
            <option value="">Todos</option>
            {Object.entries(PAPEIS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
      </div>
      {lista.isLoading ? <Carregar /> : lista.isError ? <Erro erro={lista.error} /> : (
        <>
        <div className="tabela-scroll">
          <table className="tabela">
            <thead><tr><th>Nome</th><th>Papel</th><th>Categoria e horário</th><th>Dois passos</th><th>Estado</th><th><span className="sr-only">Ações</span></th></tr></thead>
            <tbody>
              {lista.itens.map((x) => (
                <tr key={x.id} className={x.ativo ? "" : "inativo"}>
                  <td><strong>{x.nome}</strong><br /><span className="suave pequeno">{x.email}</span></td>
                  <td>{PAPEIS[x.papel]}</td>
                  <td>{x.papel === "agente" && x.departamento_nome
                    ? <>{x.departamento_nome}<br /><span className="suave pequeno">{x.hora_inicio}–{x.hora_fim} · máx. {x.max_tickets_ativos}{x.disponivel ? "" : " · indisponível"}</span></>
                    : <span className="suave">–</span>}</td>
                  <td>{x.dois_passos ? <span className="sn-badge sn-badge-success"><ShieldCheck size={12} aria-hidden="true" />Ativa</span>
                    : x.papel === "agente" || x.papel === "admin" ? <span className={`sn-badge${eu.obrigatorio_2fa ? " sn-badge-warning" : ""}`}>Por ativar</span>
                    : <span className="suave">—</span>}</td>
                  <td>{x.ativo ? <span className="sn-badge sn-badge-success">Ativo</span> : <span className="sn-badge">Inativo</span>}</td>
                  <td><Botao pequeno onClick={() => setEdicao(x)} aria-label={`Editar ${x.nome}`}>Editar</Botao></td>
                </tr>
              ))}
              {!lista.itens.length && <tr><td colSpan={6} className="suave">Nenhum utilizador encontrado.</td></tr>}
            </tbody>
          </table>
        </div>
          <CarregarMais lista={lista} />
        </>
      )}
    </section>
  );
}

function FormUtilizador({ x, fechar }: { x: EdicaoUtilizador; fechar: () => void }) {
  const eu = useEu();
  const cliente = useQueryClient();
  const avisar = useAvisar();
  const cats = useQuery({ queryKey: ["categorias"], queryFn: () => api<Categoria[]>("/departamentos") });
  const [nome, setNome] = useState(x.nome || "");
  const [email, setEmail] = useState(x.email || "");
  const [papel, setPapel] = useState<Papel>(x.papel || "estudante");
  const [password, setPassword] = useState("");
  const [dep, setDep] = useState(x.departamento_id ? String(x.departamento_id) : "");
  const [max, setMax] = useState(String(x.max_tickets_ativos || 5));
  const [inicio, setInicio] = useState(x.hora_inicio || "09:00");
  const [fim, setFim] = useState(x.hora_fim || "18:00");
  const [disponivel, setDisponivel] = useState(x.disponivel !== false);
  const [ativo, setAtivo] = useState(x.ativo !== false);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [reporAberto, setReporAberto] = useState(false);
  const agente = papel === "agente";

  async function repor2fa() {
    setErro(null);
    setOcupado(true);
    try {
      await api(`/admin/utilizadores/${x.id}/2fa/desativar`, { metodo: "POST" });
      cliente.invalidateQueries({ queryKey: ["admin-utilizadores"] });
      avisar({ titulo: `Verificação em dois passos reposta para ${x.nome}.`, tom: "sucesso" });
      fechar();
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setOcupado(false);
    }
  }

  async function guardar(ev: FormEvent) {
    ev.preventDefault();
    const erros: string[] = [];
    if (nome.trim().length < 2) erros.push("Indique o nome.");
    if (x.novo && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) erros.push("Indique um email válido.");
    if ((x.novo || password) && password.length < 8) erros.push("A password tem de ter pelo menos 8 caracteres.");
    const depEscolhido = dep || (cats.data?.[0] ? String(cats.data[0].id) : "");
    if (agente && !depEscolhido) erros.push("Escolha a categoria do agente.");
    if (agente && inicio >= fim) erros.push("O fim do turno tem de ser depois do início.");
    if (erros.length) { setErro(erros.join(" ")); return; }
    const corpo: Record<string, unknown> = { nome: nome.trim(), papel };
    if (agente) Object.assign(corpo, { departamento_id: Number(depEscolhido), max_tickets_ativos: Number(max), hora_inicio: inicio, hora_fim: fim, disponivel });
    if (x.novo) Object.assign(corpo, { email: email.trim(), password });
    else {
      corpo.ativo = ativo;
      if (password) corpo.nova_password = password;
    }
    setErro(null);
    setOcupado(true);
    try {
      if (x.novo) await api("/admin/utilizadores", { metodo: "POST", corpo });
      else await api(`/admin/utilizadores/${x.id}`, { metodo: "PATCH", corpo });
      cliente.invalidateQueries({ queryKey: ["admin-utilizadores"] });
      cliente.invalidateQueries({ queryKey: ["agentes"] });
      avisar({ titulo: x.novo ? "Utilizador criado." : "Alterações guardadas.", tom: "sucesso" });
      fechar();
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <form className="editor-embutido" onSubmit={guardar} noValidate aria-labelledby="t-form-u">
      <h3 id="t-form-u" className="h3">{x.novo ? "Novo utilizador" : `Editar ${x.nome}`}</h3>
      <Erro erro={erro} />
      <div className="grelha-campos">
        <div className="sn-field"><label htmlFor="u-nome">Nome</label>
          <input id="u-nome" className="sn-input" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={120} /></div>
        <div className="sn-field"><label htmlFor="u-email">Email</label>
          <input id="u-email" type="email" className="sn-input" value={email} onChange={(e) => setEmail(e.target.value)} disabled={!x.novo} maxLength={190} /></div>
        <div className="sn-field"><label htmlFor="u-papel">Papel</label>
          <select id="u-papel" className="sn-input" value={papel} onChange={(e) => setPapel(e.target.value as Papel)}>
            {Object.entries(PAPEIS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select></div>
        <div className="sn-field"><label htmlFor="u-pass">{x.novo ? "Password inicial" : "Nova password (opcional)"}</label>
          <input id="u-pass" type="password" className="sn-input" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" aria-describedby="u-pass-ajuda" />
          <span id="u-pass-ajuda" className="sn-help">Pelo menos 8 caracteres.{x.novo ? " Transmita-a à pessoa por um canal seguro." : ""}</span></div>
      </div>
      {agente && (
        <fieldset className="campos-agente">
          <legend>Dados de agente de apoio</legend>
          <div className="grelha-campos">
            <div className="sn-field"><label htmlFor="u-cat">Categoria</label>
              <select id="u-cat" className="sn-input" value={dep} onChange={(e) => setDep(e.target.value)}>
                {cats.data?.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select></div>
            <div className="sn-field"><label htmlFor="u-max">Carga máxima</label>
              <input id="u-max" type="number" min={1} max={50} className="sn-input" value={max} onChange={(e) => setMax(e.target.value)} /></div>
            <div className="sn-field"><label htmlFor="u-ini">Início do turno</label>
              <input id="u-ini" type="time" className="sn-input" value={inicio} onChange={(e) => setInicio(e.target.value)} /></div>
            <div className="sn-field"><label htmlFor="u-fim">Fim do turno</label>
              <input id="u-fim" type="time" className="sn-input" value={fim} onChange={(e) => setFim(e.target.value)} /></div>
          </div>
          <label className="caixa"><input type="checkbox" checked={disponivel} onChange={(e) => setDisponivel(e.target.checked)} /> Disponível para atribuição</label>
        </fieldset>
      )}
      {!x.novo && (
        <label className="caixa"><input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} /> Conta ativa
          <span className="sn-help"> · Uma conta inativa não consegue entrar. Os pedidos em curso de um agente desativado voltam à fila.</span></label>
      )}
      {!x.novo && x.dois_passos && (
        <div className="repor-2fa">
          {!reporAberto ? (
            <Botao type="button" pequeno variante="ghost" onClick={() => setReporAberto(true)}><ShieldCheck size={16} aria-hidden="true" />Repor verificação em dois passos</Botao>
          ) : (
            <div className="aviso-confirmar" role="group" aria-label="Confirmar reposição">
              <p>Use isto só se {x.nome} perdeu o telemóvel. A pessoa sai de todos os dispositivos e
                {(x.papel === "agente" || x.papel === "admin") && eu.obrigatorio_2fa ? " volta a configurar a verificação no próximo login." : " passa a entrar só com a password."} Fica registado na auditoria.</p>
              <div className="botoes">
                <Botao type="button" pequeno variante="danger" ocupado={ocupado} onClick={repor2fa}>Confirmar reposição</Botao>
                <Botao type="button" pequeno variante="ghost" onClick={() => setReporAberto(false)}>Cancelar</Botao>
              </div>
            </div>
          )}
        </div>
      )}
      <div className="botoes">
        <Botao variante="primary" type="submit" ocupado={ocupado} textoOcupado="A guardar…">{x.novo ? "Criar utilizador" : "Guardar"}</Botao>
        <Botao type="button" variante="ghost" onClick={fechar}>Cancelar</Botao>
      </div>
    </form>
  );
}

function Categorias() {
  const cliente = useQueryClient();
  const avisar = useAvisar();
  const cats = useQuery({ queryKey: ["categorias", "todas"], queryFn: () => api<Categoria[]>("/departamentos?todas=true") });
  const [edicao, setEdicao] = useState<Partial<Categoria> & { novo?: boolean } | null>(null);

  async function alternar(c: Categoria) {
    const ativar = !c.ativo;
    if (!ativar && !window.confirm("Desativar esta categoria? Deixa de aparecer nos formulários; os pedidos existentes mantêm-se.")) return;
    try {
      await api(`/admin/categorias/${c.id}`, { metodo: "PATCH", corpo: { ativo: ativar } });
      cliente.invalidateQueries({ queryKey: ["categorias"] });
      avisar({ titulo: ativar ? "Categoria ativada." : "Categoria desativada.", tom: "sucesso" });
    } catch (e) {
      avisar({ titulo: (e as Error).message, tom: "erro" });
    }
  }

  return (
    <section className="sn-card pilha-pequena" aria-labelledby="t-categorias">
      <div className="linha-entre">
        <h2 id="t-categorias" className="h2">Categorias</h2>
        <Botao variante="primary" pequeno onClick={() => setEdicao({ novo: true })}><Plus size={16} aria-hidden="true" />Nova categoria</Botao>
      </div>
      <p className="suave pequeno">Cada categoria é atendida pelos agentes dessa categoria. A IA só sabe sugerir as categorias com que foi treinada (IT, FIN e ACAD); as restantes são escolhidas por quem submete ou pela equipa.</p>
      {edicao && <FormCategoria c={edicao} fechar={() => setEdicao(null)} />}
      {cats.isLoading ? <Carregar /> : cats.isError ? <Erro erro={cats.error} /> : (
        <div className="tabela-scroll">
          <table className="tabela">
            <thead><tr><th>Código</th><th>Nome</th><th>Pedidos</th><th>Agentes</th><th>Estado</th><th><span className="sr-only">Ações</span></th></tr></thead>
            <tbody>
              {cats.data!.map((c) => (
                <tr key={c.id} className={c.ativo ? "" : "inativo"}>
                  <td className="mono">{c.codigo}</td>
                  <td><strong>{c.nome}</strong><br /><span className="suave pequeno">{c.descricao}</span></td>
                  <td>{c.tickets}</td><td>{c.agentes}</td>
                  <td>{c.ativo ? <span className="sn-badge sn-badge-success">Ativa</span> : <span className="sn-badge">Inativa</span>}</td>
                  <td><span className="botoes">
                    <Botao pequeno onClick={() => setEdicao(c)} aria-label={`Editar ${c.nome}`}>Editar</Botao>
                    <Botao pequeno variante="ghost" onClick={() => alternar(c)}>{c.ativo ? "Desativar" : "Ativar"}</Botao>
                  </span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function FormCategoria({ c, fechar }: { c: Partial<Categoria> & { novo?: boolean }; fechar: () => void }) {
  const cliente = useQueryClient();
  const avisar = useAvisar();
  const [codigo, setCodigo] = useState(c.codigo || "");
  const [nome, setNome] = useState(c.nome || "");
  const [descricao, setDescricao] = useState(c.descricao || "");
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function guardar(ev: FormEvent) {
    ev.preventDefault();
    if (c.novo && !/^[A-Za-z0-9]{2,10}$/.test(codigo.trim())) { setErro("O código tem de ter 2 a 10 letras ou números, sem espaços."); return; }
    if (nome.trim().length < 2) { setErro("Indique o nome da categoria."); return; }
    setErro(null);
    setOcupado(true);
    try {
      const corpo: Record<string, string> = { nome: nome.trim(), descricao: descricao.trim() };
      if (c.novo) await api("/admin/categorias", { metodo: "POST", corpo: { ...corpo, codigo: codigo.trim() } });
      else await api(`/admin/categorias/${c.id}`, { metodo: "PATCH", corpo });
      cliente.invalidateQueries({ queryKey: ["categorias"] });
      avisar({ titulo: c.novo ? "Categoria criada." : "Categoria atualizada.", tom: "sucesso" });
      fechar();
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <form className="editor-embutido" onSubmit={guardar} noValidate>
      <h3 className="h3">{c.novo ? "Nova categoria" : `Editar ${c.nome}`}</h3>
      <Erro erro={erro} />
      <div className="grelha-campos">
        <div className="sn-field"><label htmlFor="c-cod">Código</label>
          <input id="c-cod" className="sn-input" value={codigo} onChange={(e) => setCodigo(e.target.value)} disabled={!c.novo} maxLength={10} aria-describedby="c-cod-ajuda" />
          <span id="c-cod-ajuda" className="sn-help">2 a 10 letras ou números (ex.: BIB).</span></div>
        <div className="sn-field"><label htmlFor="c-nome">Nome</label>
          <input id="c-nome" className="sn-input" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={100} /></div>
        <div className="sn-field"><label htmlFor="c-desc">Descrição</label>
          <input id="c-desc" className="sn-input" value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={255} /></div>
      </div>
      <div className="botoes">
        <Botao variante="primary" type="submit" ocupado={ocupado} textoOcupado="A guardar…">{c.novo ? "Criar categoria" : "Guardar"}</Botao>
        <Botao type="button" variante="ghost" onClick={fechar}>Cancelar</Botao>
      </div>
    </form>
  );
}
