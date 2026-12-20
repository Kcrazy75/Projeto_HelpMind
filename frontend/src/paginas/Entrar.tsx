import { useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { api } from "../api/cliente";
import type { Utilizador } from "../api/tipos";
import { useSessao } from "../sessao";
import { paginaInicial } from "../App";
import { Botao, Erro } from "../componentes/ui";

const DEMO = [
  ["ana.martins@alunos.helpmind.pt", "estudante"],
  ["carla.sousa@helpmind.pt", "docente"],
  ["rita.santos@helpmind.pt", "agente (Serviços Informáticos)"],
  ["marta.lopes@helpmind.pt", "agente (Financeiro)"],
  ["admin@helpmind.pt", "administrador"],
];

export function Entrar() {
  const { entrar } = useSessao();
  const navegar = useNavigate();
  const local = useLocation();
  const [modo, setModo] = useState<"login" | "registo">("login");
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const registo = modo === "registo";

  async function submeter(ev: FormEvent) {
    ev.preventDefault();
    const erros: string[] = [];
    if (registo && nome.trim().length < 2) erros.push("Indique o seu nome.");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) erros.push("Indique um email válido.");
    if (registo ? password.length < 8 : !password) erros.push(registo ? "A password tem de ter pelo menos 8 caracteres." : "Indique a password.");
    if (erros.length) { setErro(erros.join(" ")); return; }
    setErro(null);
    setOcupado(true);
    try {
      const corpo = registo ? { nome: nome.trim(), email: email.trim(), password } : { email: email.trim(), password };
      const r = await api<{ token: string; utilizador: Utilizador }>(registo ? "/auth/registo" : "/auth/login", { metodo: "POST", corpo });
      entrar(r.token, r.utilizador);
      const depois = (local.state as { depois?: string } | null)?.depois;
      navegar(depois && depois !== "/" && depois !== "/entrar" ? depois : paginaInicial(r.utilizador.papel), { replace: true });
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setOcupado(false);
    }
  }

  function mudar(m: "login" | "registo") {
    setModo(m);
    setErro(null);
  }

  return (
    <div className="entrada">
      <section className="entrada-marca">
        <img src="/helpmind-logo-inverse.svg" alt="HelpMind" width="194" height="40" />
        <div>
          <h1 className="entrada-titulo">Ajuda académica, num instante.</h1>
          <p>Faça o seu pedido. A IA encaminha-o para a equipa certa e, se já souber a resposta, responde logo e diz de onde ela vem.</p>
        </div>
        <ul className="entrada-pontos">
          <li><span className="no-ia" aria-hidden="true" />Triagem automática por categoria e prioridade</li>
          <li><span className="no" aria-hidden="true" />Respostas imediatas a partir da base de conhecimento</li>
          <li><span className="no" aria-hidden="true" />Acompanhamento do pedido em tempo real</li>
        </ul>
      </section>

      <section className="entrada-form">
        <div className="hm-card entrada-cartao">
          <div className="separadores" role="tablist" aria-label="Modo">
            <button type="button" role="tab" aria-selected={!registo} onClick={() => mudar("login")}>Entrar</button>
            <button type="button" role="tab" aria-selected={registo} onClick={() => mudar("registo")}>Criar conta</button>
          </div>
          <h2 className="h2">{registo ? "Criar conta" : "Entrar no HelpMind"}</h2>
          <Erro erro={erro} />
          <form onSubmit={submeter} noValidate className="pilha">
            {registo && (
              <div className="hm-field">
                <label htmlFor="nome">Nome</label>
                <input id="nome" className="hm-input" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={120} autoComplete="name" />
              </div>
            )}
            <div className="hm-field">
              <label htmlFor="email">Email institucional</label>
              <input id="email" type="email" className="hm-input" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={190} autoComplete="email" />
            </div>
            <div className="hm-field">
              <label htmlFor="password">Password</label>
              <input id="password" type="password" className="hm-input" value={password} onChange={(e) => setPassword(e.target.value)}
                     maxLength={128} autoComplete={registo ? "new-password" : "current-password"} aria-describedby={registo ? "ajuda-password" : undefined} />
              {registo && <span id="ajuda-password" className="hm-help">Pelo menos 8 caracteres.</span>}
            </div>
            <Botao variante="primary" type="submit" ocupado={ocupado} textoOcupado="Aguarde…" className="largo">
              {registo ? "Criar conta" : "Entrar"}
            </Botao>
          </form>
          <details className="contas-demo">
            <summary>Contas de demonstração</summary>
            <p>Todas com a password <code>HelpMind2026!</code> (dados fictícios).</p>
            <ul>
              {DEMO.map(([e, p]) => (
                <li key={e}><button type="button" className="ligacao-botao" onClick={() => { setModo("login"); setEmail(e); setPassword("HelpMind2026!"); }}>{e}</button> {p}</li>
              ))}
            </ul>
          </details>
        </div>
      </section>
    </div>
  );
}
