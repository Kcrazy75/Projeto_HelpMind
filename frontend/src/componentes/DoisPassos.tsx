/* Verificação em dois passos (códigos de 6 dígitos de uma app como Microsoft Authenticator ou Google Authenticator)
   e lista das sessões abertas. Usado em «A minha conta» e na página obrigatória para a equipa. */
import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LogOut, MonitorSmartphone, ShieldCheck } from "lucide-react";
import { api } from "../api/cliente";
import type { Inicio2FA, SessaoAberta, Utilizador } from "../api/tipos";
import { useSessao } from "../sessao";
import { quando } from "../util";
import { useAvisar } from "./Avisos";
import { Botao, Carregar, Erro } from "./ui";

/** Caixa para o código de 6 dígitos (o telemóvel sugere-o quando vem de uma app de autenticação). */
export function CampoCodigo({ id, valor, mudar, rotulo = "Código de 6 dígitos" }: {
  id: string; valor: string; mudar: (v: string) => void; rotulo?: string;
}) {
  return (
    <div className="sn-field">
      <label htmlFor={id}>{rotulo}</label>
      <input id={id} className="sn-input campo-codigo" value={valor} inputMode="numeric" autoComplete="one-time-code"
             maxLength={6} placeholder="000000" onChange={(e) => mudar(e.target.value.replace(/\D/g, "").slice(0, 6))} />
    </div>
  );
}

/** Ativar: gera o QR code, a pessoa lê-o com a app e confirma com o primeiro código. */
export function AtivarDoisPassos({ aoAtivar }: { aoAtivar: (u: Utilizador) => void }) {
  const [inicio, setInicio] = useState<Inicio2FA | null>(null);
  const [codigo, setCodigo] = useState("");
  const [erro, setErro] = useState<unknown>(null);
  const [ocupado, setOcupado] = useState(false);

  async function comecar() {
    setErro(null);
    setOcupado(true);
    try {
      setInicio(await api<Inicio2FA>("/conta/2fa/iniciar", { metodo: "POST" }));
    } catch (x) {
      setErro(x);
    } finally {
      setOcupado(false);
    }
  }

  async function ativar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    setOcupado(true);
    try {
      const r = await api<{ utilizador: Utilizador }>("/conta/2fa/ativar", { metodo: "POST", corpo: { codigo } });
      aoAtivar(r.utilizador);
    } catch (x) {
      setErro(x);
      setCodigo("");
    } finally {
      setOcupado(false);
    }
  }

  if (!inicio) {
    return (
      <div className="pilha-pequena">
        <p>Precisa de uma app de autenticação no telemóvel, por exemplo <strong>Microsoft Authenticator</strong> ou <strong>Google Authenticator</strong>.</p>
        <Erro erro={erro} />
        <div className="botoes"><Botao variante="primary" ocupado={ocupado} onClick={comecar}><ShieldCheck size={16} aria-hidden="true" />Ativar a verificação em dois passos</Botao></div>
      </div>
    );
  }
  return (
    <form className="ativar-2fa" onSubmit={ativar} noValidate>
      <ol className="passos-2fa">
        <li>Na app, escolha <em>adicionar conta</em> e leia este código QR.</li>
        <li>Escreva aqui o código de 6 dígitos que a app mostra.</li>
      </ol>
      <div className="qr-2fa">
        {/* SVG gerado pelo próprio servidor Sinapse (não vem de texto escrito por utilizadores). */}
        <div className="qr-imagem" role="img" aria-label="Código QR para a app de autenticação" dangerouslySetInnerHTML={{ __html: inicio.qr_svg }} />
        <details className="segredo-2fa">
          <summary>Não consegue ler o QR?</summary>
          <p>Escreva esta chave na app:</p>
          <code>{inicio.segredo.match(/.{1,4}/g)?.join(" ")}</code>
        </details>
      </div>
      <CampoCodigo id="codigo-ativar" valor={codigo} mudar={setCodigo} />
      <Erro erro={erro} />
      <div className="botoes"><Botao type="submit" variante="primary" ocupado={ocupado} disabled={codigo.length !== 6}>Confirmar e ativar</Botao></div>
    </form>
  );
}

/** Secção «Verificação em dois passos» de «A minha conta». */
export function DoisPassosConta() {
  const { utilizador, atualizar } = useSessao();
  const avisar = useAvisar();
  const [aDesativar, setADesativar] = useState(false);
  const [password, setPassword] = useState("");
  const [codigo, setCodigo] = useState("");
  const [erro, setErro] = useState<unknown>(null);
  const [ocupado, setOcupado] = useState(false);
  if (!utilizador) return null;
  const equipa = utilizador.papel === "agente" || utilizador.papel === "admin";

  async function desativar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    setOcupado(true);
    try {
      const r = await api<{ utilizador: Utilizador }>("/conta/2fa/desativar", { metodo: "POST", corpo: { password, codigo } });
      atualizar(r.utilizador);
      setADesativar(false); setPassword(""); setCodigo("");
      avisar({ titulo: "Verificação em dois passos desativada.", tom: "sucesso" });
    } catch (x) {
      setErro(x);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="sn-card pilha-pequena" aria-labelledby="t-2fa">
      <div>
        <h2 id="t-2fa" className="h2">Verificação em dois passos</h2>
        <p className="suave">Além da password, o login pede um código do seu telemóvel. Quem descobrir a password não consegue entrar sem ele.</p>
      </div>
      {utilizador.dois_passos ? (
        <>
          <p className="estado-2fa"><ShieldCheck size={18} aria-hidden="true" /><strong>Ativa</strong></p>
          {equipa ? (
            <p className="sn-help">Obrigatória para a equipa. Se perder o telemóvel, peça ao administrador para a repor.</p>
          ) : !aDesativar ? (
            <div className="botoes"><Botao variante="ghost" pequeno onClick={() => setADesativar(true)}>Desativar</Botao></div>
          ) : (
            <form className="pilha-pequena" onSubmit={desativar} noValidate>
              <div className="sn-field">
                <label htmlFor="d2-password">Password</label>
                <input id="d2-password" type="password" className="sn-input" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
              </div>
              <CampoCodigo id="d2-codigo" valor={codigo} mudar={setCodigo} />
              <Erro erro={erro} />
              <div className="botoes">
                <Botao type="submit" variante="danger" ocupado={ocupado} disabled={!password || codigo.length !== 6}>Desativar</Botao>
                <Botao type="button" variante="ghost" onClick={() => { setADesativar(false); setErro(null); }}>Cancelar</Botao>
              </div>
            </form>
          )}
        </>
      ) : (
        <AtivarDoisPassos aoAtivar={(u) => { atualizar(u); avisar({ titulo: "Verificação em dois passos ativada.", tom: "sucesso" }); }} />
      )}
    </section>
  );
}

/** «Chrome no Windows», a partir do User-Agent do browser. */
function dispositivo(agente: string | null) {
  const a = agente || "";
  const browser = /Edg\//.test(a) ? "Edge" : /OPR\//.test(a) ? "Opera" : /Firefox\//.test(a) ? "Firefox"
    : /Chrome\//.test(a) ? "Chrome" : /Safari\//.test(a) ? "Safari" : "Browser";
  const sistema = /Windows/.test(a) ? "Windows" : /Android/.test(a) ? "Android" : /iPhone|iPad/.test(a) ? "iPhone/iPad"
    : /Mac OS X/.test(a) ? "macOS" : /Linux/.test(a) ? "Linux" : "";
  if (!a) return "Dispositivo desconhecido";
  return sistema ? `${browser} no ${sistema}` : browser;
}

/** Secção «Sessões abertas» de «A minha conta». */
export function SessoesAbertas() {
  const avisar = useAvisar();
  const cliente = useQueryClient();
  const sessoes = useQuery({ queryKey: ["sessoes"], queryFn: () => api<SessaoAberta[]>("/conta/sessoes") });
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [erro, setErro] = useState<unknown>(null);
  const outras = (sessoes.data || []).filter((s) => !s.atual);

  async function terminar(id: string | "outras") {
    setErro(null);
    setOcupado(id);
    try {
      if (id === "outras") await api("/conta/sessoes/terminar-outras", { metodo: "POST" });
      else await api(`/conta/sessoes/${id}`, { metodo: "DELETE" });
      await cliente.invalidateQueries({ queryKey: ["sessoes"] });
      avisar({ titulo: id === "outras" ? "Sessões terminadas nos outros dispositivos." : "Sessão terminada.", tom: "sucesso" });
    } catch (x) {
      setErro(x);
    } finally {
      setOcupado(null);
    }
  }

  return (
    <section className="sn-card pilha-pequena" aria-labelledby="t-sessoes">
      <div>
        <h2 id="t-sessoes" className="h2">Sessões abertas</h2>
        <p className="suave">Onde a sua conta está com sessão iniciada. Termine as que não reconhecer e mude a password.</p>
      </div>
      {sessoes.isLoading && <Carregar />}
      <Erro erro={sessoes.error || erro} />
      <ul className="lista-sessoes">
        {(sessoes.data || []).map((s) => (
          <li key={s.id}>
            <MonitorSmartphone size={20} aria-hidden="true" />
            <div>
              <strong>{dispositivo(s.agente)}</strong>
              {s.atual && <span className="sn-badge sn-badge-brand">Esta sessão</span>}
              <small>{s.ip || "IP desconhecido"} · último uso {quando(s.ultimo_uso)} · iniciada {quando(s.criada_em)}</small>
            </div>
            {!s.atual && (
              <Botao pequeno variante="ghost" ocupado={ocupado === s.id} onClick={() => terminar(s.id)} aria-label={`Terminar sessão: ${dispositivo(s.agente)}`}>
                Terminar
              </Botao>
            )}
          </li>
        ))}
      </ul>
      {outras.length > 0 && (
        <div className="botoes">
          <Botao pequeno ocupado={ocupado === "outras"} onClick={() => terminar("outras")}><LogOut size={16} aria-hidden="true" />Terminar todas as outras</Botao>
        </div>
      )}
    </section>
  );
}
