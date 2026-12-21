/* Sistema: diagrama da arquitetura ao vivo e controlo dos containers (só administradores). */
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, Pause, Play, Power, RefreshCw, RotateCcw } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, ouvirNoBackend } from "../api/cliente";
import { estadoTempoReal } from "../componentes/Layout";
import { useAvisar } from "../componentes/Avisos";
import { Botao, Cabecalho, Carregar, Erro } from "../componentes/ui";
import { CampoCodigo } from "../componentes/DoisPassos";
import { useEu } from "../sessao";

type EstadoContainer = "running" | "paused" | "exited" | "restarting" | "created" | "dead" | "inexistente";
interface Container { servico: string; nome?: string; estado: EstadoContainer; saude?: string | null; desde?: string }
interface PontoMetrica { minuto: number; n: number; erros: number; lentos: number; ms_medio: number | null }
type Series = Record<string, PontoMetrica[]>;
interface EstadoSistema {
  metricas: { api: Series | null; ia: Series | null };
  redis: string;
  no_backend: string;
  db_primary: string;
  db_replica: string;
  ia: Record<string, string>;
  containers: Container[] | null;
  controlador: "ok" | "indisponivel";
  ambiente?: string;
  /** Ações que a interface permite (em produção, só «reiniciar»). */
  acoes?: Acao[];
}
type Acao = "ligar" | "desligar" | "pausar" | "retomar" | "reiniciar";
const VERBOS: Record<Acao, string> = { ligar: "Ligar", desligar: "Desligar", pausar: "Pausar", retomar: "Retomar", reiniciar: "Reiniciar" };
interface Pendente { servico: string; acao: Acao; avisos: string[] }

const META_FRONTEND = document.querySelector('meta[name="sn-frontend"]')?.getAttribute("content") || "";
const FRONTEND_ID = /^\d+$/.test(META_FRONTEND) ? META_FRONTEND : "?";   // "?" se o nginx não substituiu o número
const NGINX_ATUAL = window.location.port === "8443" ? "nginx2" : "nginx1";

const PECAS: Record<string, { nome: string; papel: string; par: string; semPar: string }> = {
  nginx1: { nome: "Load balancer 1", papel: "nginx · porta 443", par: "nginx2", semPar: "o site deixa de abrir pelos dois endereços" },
  nginx2: { nome: "Load balancer 2", papel: "nginx · porta 8443", par: "nginx1", semPar: "o site deixa de abrir pelos dois endereços" },
  frontend1: { nome: "Site 1", papel: "React · nginx", par: "frontend2", semPar: "o site deixa de carregar" },
  frontend2: { nome: "Site 2", papel: "React · nginx", par: "frontend1", semPar: "o site deixa de carregar" },
  backend1: { nome: "API 1", papel: "FastAPI", par: "backend2", semPar: "a API deixa de responder (incluindo esta página)" },
  backend2: { nome: "API 2", papel: "FastAPI", par: "backend1", semPar: "a API deixa de responder (incluindo esta página)" },
  ai1: { nome: "IA 1", papel: "Triagem e CSP", par: "ai2", semPar: "os pedidos novos vão para a fila sem triagem" },
  ai2: { nome: "IA 2", papel: "Triagem e CSP", par: "ai1", semPar: "os pedidos novos vão para a fila sem triagem" },
  redis: { nome: "Redis", papel: "Tempo real · cache · métricas", par: "", semPar: "o sistema continua a funcionar, mas mais lento: o tempo real volta a consultar a base de dados e as métricas param" },
  db1: { nome: "BD primária", papel: "MySQL · escritas", par: "", semPar: "o sistema fica só de leitura: não se gravam pedidos nem mensagens" },
  db2: { nome: "BD réplica", papel: "MySQL · leituras", par: "", semPar: "as leituras passam para a primária" },
};

const ROTULO: Record<string, string> = {
  running: "Ligado", paused: "Em pausa", exited: "Desligado", restarting: "A reiniciar",
  created: "Criado", dead: "Avariado", inexistente: "Não existe",
};

/** Resumo dos últimos `minutos` minutos de uma instância: pedidos por minuto, tempo médio e erros. */
function resumo(serie: PontoMetrica[] | undefined, minutos = 5) {
  const ultimos = (serie || []).slice(-minutos);
  const n = ultimos.reduce((s, x) => s + x.n, 0);
  const erros = ultimos.reduce((s, x) => s + x.erros, 0);
  const lentos = ultimos.reduce((s, x) => s + x.lentos, 0);
  const ms = n ? ultimos.reduce((s, x) => s + (x.ms_medio || 0) * x.n, 0) / n : null;
  return { n, porMinuto: Math.round((n / minutos) * 10) / 10, erros, lentos, ms: ms === null ? null : Math.round(ms) };
}

const hora = (segundos: number) => new Date(segundos * 1000).toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" });

export function Sistema() {
  const eu = useEu();
  const comCodigo = !!eu.dois_passos;     // sem verificação em dois passos ativa, confirma com a password
  const [password, setPassword] = useState("");
  const avisar = useAvisar();
  const cliente = useQueryClient();
  const [historico, setHistorico] = useState<string[]>([]);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [pendente, setPendente] = useState<Pendente | null>(null);
  const [codigo, setCodigo] = useState("");
  const [erroAcao, setErroAcao] = useState<unknown>(null);
  const [aConfirmar, setAConfirmar] = useState(false);
  const caixa = useRef<HTMLDialogElement>(null);

  // Janela de confirmação (o <dialog> do próprio browser: prende o foco e fecha com Esc)
  useEffect(() => {
    const d = caixa.current;
    if (!d) return;
    if (pendente && !d.open) d.showModal();
    if (!pendente && d.open) d.close();
  }, [pendente]);
  const estado = useQuery({
    queryKey: ["sistema"], queryFn: () => api<EstadoSistema>("/sistema"),
    refetchInterval: 3000, refetchIntervalInBackground: false, retry: false,
  });

  useEffect(() => ouvirNoBackend((no) => setHistorico((h) => [...h.slice(-29), no])) as unknown as () => void, []);

  const containers = new Map((estado.data?.containers || []).map((c) => [c.servico, c]));
  // Diagnóstico deste browser: por onde passam os pedidos desta página (fora do diagrama)
  const backendsVistos = (["1", "2"] as const).filter((n) => historico.slice(-10).includes(n));
  const aServir = new Set([NGINX_ATUAL, `frontend${FRONTEND_ID}`]);
  const met = estado.data?.metricas;

  function funcional(servico: string): boolean | null {
    const d = estado.data;
    if (!d) return null;
    if (servico === "db1") return d.db_primary === "ok";
    if (servico === "db2") return d.db_replica === "ok";
    if (servico.startsWith("ai")) return d.ia?.[servico] === "ok";
    return null;
  }

  const permitidas = new Set<Acao>(estado.data?.acoes ?? ["ligar", "desligar", "pausar", "retomar", "reiniciar"]);
  const producao = estado.data?.ambiente === "producao";

  /** Abre a confirmação: todas as ações pedem o código da verificação em dois passos. */
  function agir(servico: string, acao: Acao) {
    const p = PECAS[servico];
    const par = p.par ? containers.get(p.par) : undefined;
    const parEmBaixo = !p.par || (par && par.estado !== "running");
    const baixa = acao === "desligar" || acao === "pausar" || acao === "reiniciar";
    const avisos: string[] = [];
    if (baixa && parEmBaixo) avisos.push(acao === "reiniciar" ? `Durante alguns segundos, ${p.semPar}.` : `Atenção: ${p.semPar}.`);
    if (baixa && aServir.has(servico) && !parEmBaixo) avisos.push("É a instância que está a servir este ecrã; o tráfego passa para a outra.");
    setCodigo("");
    setPassword("");
    setErroAcao(null);
    setPendente({ servico, acao, avisos });
  }

  async function confirmar(e: FormEvent) {
    e.preventDefault();
    if (!pendente) return;
    const { servico, acao } = pendente;
    const p = PECAS[servico];
    setErroAcao(null);
    setAConfirmar(true);
    try {
      await api(`/sistema/containers/${servico}/${acao}`, { metodo: "POST", corpo: comCodigo ? { codigo } : { password } });
      setPendente(null);
      setOcupado(servico);
      avisar({ titulo: `${VERBOS[acao]}: ${p.nome}`, texto: "O estado atualiza-se em poucos segundos.", tom: "sucesso" });
      window.setTimeout(() => cliente.invalidateQueries({ queryKey: ["sistema"] }), 1500);
      window.setTimeout(() => setOcupado(null), 1500);
    } catch (x) {
      setErroAcao(x);
      setCodigo("");
      setPassword("");
    } finally {
      setAConfirmar(false);
    }
  }

  function Peca({ servico }: { servico: string }) {
    const p = PECAS[servico];
    const c = containers.get(servico);
    const semControlador = estado.data?.controlador !== "ok";
    const estadoC: EstadoContainer = c?.estado ?? (semControlador ? "running" : "inexistente");
    const ok = funcional(servico);
    // Estado: verde a funcionar, amarelo em pausa ou sem resposta, vermelho desligado.
    const tom = semControlador && !c
      ? (ok === false ? "falha" : "ok")
      : estadoC === "running" ? (ok === false || c?.saude === "unhealthy" ? "aviso" : "ok") : estadoC === "paused" ? "aviso" : "falha";
    const texto = semControlador && !c
      ? (ok === null ? "Sem informação" : ok ? "A responder" : "Sem resposta")
      : ROTULO[estadoC] + (ok === false && estadoC === "running" ? " · sem resposta" : "");
    const controlo = !semControlador && c;
    // Métricas medidas no servidor (últimos 5 minutos), para as APIs e as IAs
    const serie = servico.startsWith("backend") ? met?.api?.[servico.slice(-1)] : servico.startsWith("ai") ? met?.ia?.[servico.slice(-1)] : undefined;
    const r = serie ? resumo(serie) : null;
    const unidade = servico.startsWith("ai") ? "chamadas/min" : "pedidos/min";
    return (
      <article className={`peca${tom === "falha" ? " peca-em-baixo" : ""}`} aria-label={`${p.nome}: ${texto}`}>
        <div className="peca-topo">
          <strong>{p.nome}</strong>
          <span className={`estado-pilula estado-${tom}`}><span className={`ponto ${tom === "ok" ? "ok" : tom === "falha" ? "falha" : "aviso"}`} aria-hidden="true" />{texto}</span>
        </div>
        <p className="peca-papel">{p.papel} · <span className="mono">{servico}</span></p>
        {r && (
          <p className="peca-metricas">
            <span><strong>{r.porMinuto}</strong> {unidade}</span>
            <span><strong>{r.ms ?? "–"}</strong> ms</span>
            <span className={r.erros ? "com-erros" : ""}><strong>{r.erros}</strong> {r.erros === 1 ? "erro" : "erros"}</span>
          </p>
        )}
        {controlo && (
          <div className="peca-acoes">
            {(estadoC === "running" || estadoC === "restarting") && permitidas.has("reiniciar") &&
              <Botao pequeno variante="ghost" ocupado={ocupado === servico} onClick={() => agir(servico, "reiniciar")}><RefreshCw size={14} aria-hidden="true" />Reiniciar</Botao>}
            {estadoC === "running" && <>
              {permitidas.has("pausar") && <Botao pequeno variante="ghost" ocupado={ocupado === servico} onClick={() => agir(servico, "pausar")}><Pause size={14} aria-hidden="true" />Pausar</Botao>}
              {permitidas.has("desligar") && <Botao pequeno variante="ghost" ocupado={ocupado === servico} onClick={() => agir(servico, "desligar")}><Power size={14} aria-hidden="true" />Desligar</Botao>}
            </>}
            {estadoC === "paused" && permitidas.has("retomar") && <Botao pequeno ocupado={ocupado === servico} onClick={() => agir(servico, "retomar")}><RotateCcw size={14} aria-hidden="true" />Retomar</Botao>}
            {(estadoC === "exited" || estadoC === "created" || estadoC === "dead") && permitidas.has("ligar") &&
              <Botao pequeno variante="primary" ocupado={ocupado === servico} onClick={() => agir(servico, "ligar")}><Play size={14} aria-hidden="true" />Ligar</Botao>}
          </div>
        )}
      </article>
    );
  }

  const Zona = ({ camada, titulo, subtitulo, children, className = "" }: { camada: string; titulo: string; subtitulo: string; children: ReactNode; className?: string }) => (
    <section className={`zona zona-${camada} ${className}`} aria-label={titulo}>
      <header className="zona-cabecalho"><h2>{titulo}</h2><span>{subtitulo}</span></header>
      <div className="zona-pecas">{children}</div>
    </section>
  );
  const Ligacao = ({ texto, className = "" }: { texto: string; className?: string }) => (
    <div className={`ligacao ${className}`} aria-hidden="true"><span className="ligacao-linha" /><span className="ligacao-texto">{texto}</span><ArrowDown size={16} className="ligacao-ponta" /></div>
  );

  return (
    <div className="pagina pagina-larga">
      <Cabecalho antes="Arquitetura distribuída ao vivo · atualiza a cada 3 s" titulo="Sistema" />
      <dialog ref={caixa} className="caixa-acao" aria-labelledby="t-acao" onClose={() => setPendente(null)}>
        {pendente && (
          <form className="pilha-pequena" onSubmit={confirmar} noValidate>
            <h2 id="t-acao" className="h2">{VERBOS[pendente.acao]} {PECAS[pendente.servico].nome}?</h2>
            <p className="suave"><span className="mono">{pendente.servico}</span> · fica registado na auditoria.</p>
            {pendente.avisos.map((a) => <p key={a} className="alerta">{a}</p>)}
            {comCodigo ? (
              <CampoCodigo id="codigo-acao" valor={codigo} mudar={setCodigo} rotulo="Código da verificação em dois passos" />
            ) : (
              <div className="sn-field">
                <label htmlFor="password-acao">Confirme com a sua password</label>
                <input id="password-acao" type="password" className="sn-input" value={password}
                       onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
              </div>
            )}
            <Erro erro={erroAcao} />
            <div className="botoes">
              <Botao type="submit" variante={pendente.acao === "desligar" ? "danger" : "primary"} ocupado={aConfirmar} disabled={comCodigo ? codigo.length !== 6 : !password}>
                {VERBOS[pendente.acao]}
              </Botao>
              <Botao type="button" variante="ghost" onClick={() => setPendente(null)}>Cancelar</Botao>
            </div>
          </form>
        )}
      </dialog>
      {estado.isLoading ? <Carregar /> : estado.isError ? <Erro erro={estado.error} /> : (
        <>
          {estado.data!.controlador !== "ok" && (
            <div className="alerta" role="status"><strong>Controlador dos containers indisponível.</strong> O diagrama mostra só o que a API consegue verificar, e os botões de ligar e desligar estão escondidos.</div>
          )}
          <section className="sn-card arquitetura" aria-label="Diagrama da arquitetura, de cima para baixo">
            <div className="arq-utilizador">
              <article className="peca peca-browser">
                <div className="peca-topo"><strong>Este browser</strong>
                  <span className="estado-pilula estado-ok"><span className="ponto ok" aria-hidden="true" />Tempo real {estadoTempoReal.ligado ? "ligado" : "a ligar"}</span></div>
                <p className="peca-papel">Estudantes, docentes, agentes e administradores · <span className="mono">{window.location.host}</span></p>
              </article>
            </div>
            <Ligacao texto="HTTPS (TLS 1.2/1.3) · certificado Sinapse CA" className="ligacao-centro" />
            <Zona camada="lb" titulo="Load balancers" subtitulo="nginx · terminação HTTPS">
              <Peca servico="nginx1" /><Peca servico="nginx2" />
            </Zona>
            <div className="arq-ramos">
              <Ligacao texto="pedidos /" />
              <Ligacao texto="pedidos /api/ · repartição e failover" className="ligacao-dupla" />
            </div>
            <div className="arq-linha">
              <Zona camada="fe" titulo="Frontend" subtitulo="React · nginx" className="arq-col-1">
                <Peca servico="frontend1" /><Peca servico="frontend2" />
              </Zona>
              <Zona camada="be" titulo="Backend" subtitulo="Python FastAPI" className="arq-col-2-3">
                <Peca servico="backend1" /><Peca servico="backend2" />
              </Zona>
            </div>
            <div className="arq-ramos">
              <div />
              <Ligacao texto="triagem e CSP · failover" />
              <Ligacao texto="escritas na primária · leituras na réplica" />
            </div>
            <div className="arq-linha">
              <Zona camada="redis" titulo="Redis" subtitulo="sem dados permanentes" className="arq-col-1">
                <Peca servico="redis" />
              </Zona>
              <Zona camada="ia" titulo="Serviço de IA" subtitulo="FastAPI · scikit-learn">
                <Peca servico="ai1" /><Peca servico="ai2" />
              </Zona>
              <Zona camada="bd" titulo="Base de dados" subtitulo="MySQL 8 · replicação GTID">
                <Peca servico="db1" />
                <div className="replicacao" aria-hidden="true">⇓ replicação</div>
                <Peca servico="db2" />
              </Zona>
            </div>
          </section>

          <section className="sn-card carga-instancias">
            <div className="linha-entre">
              <h2 className="h3">Carga por instância</h2>
              <span className="suave pequeno">Medido no servidor · última hora, minuto a minuto</span>
            </div>
            {!met?.api ? (
              <p className="alerta">Métricas indisponíveis: o Redis não responde. O sistema continua a funcionar, mas sem registar métricas.</p>
            ) : (
              <>
                <div className="tabela-scroll">
                  <table className="tabela">
                    <caption className="sr-only">Últimos 5 minutos por instância</caption>
                    <thead><tr><th>Instância</th><th>Por minuto</th><th>Parte</th><th>Tempo médio</th><th>Lentos (&gt;1 s)</th><th>Erros</th></tr></thead>
                    <tbody>
                      {(["api", "ia"] as const).flatMap((tipo) => {
                        const series = met[tipo] || {};
                        const total = Object.values(series).reduce((s, x) => s + resumo(x).n, 0);
                        return Object.entries(series).map(([n, x]) => {
                          const r = resumo(x);
                          return (
                            <tr key={tipo + n}>
                              <td>{tipo === "api" ? `API ${n}` : `IA ${n}`}</td>
                              <td className="mono">{r.porMinuto}</td>
                              <td className="mono">{total ? `${Math.round((r.n / total) * 100)}%` : "–"}</td>
                              <td className="mono">{r.ms === null ? "–" : `${r.ms} ms`}</td>
                              <td className="mono">{r.lentos}</td>
                              <td className={`mono${r.erros ? " com-erros" : ""}`}>{r.erros}</td>
                            </tr>
                          );
                        });
                      })}
                    </tbody>
                  </table>
                </div>
                <p className="suave pequeno">Números dos últimos 5 minutos. A «parte» mostra como o nginx reparte os pedidos pelas APIs e o backend as chamadas pelas IAs.</p>
                <div className="grafico-carga" role="img" aria-label="Pedidos por minuto em cada API, na última hora">
                  <ResponsiveContainer width="100%" height={220}>
                    <BarChart data={(met.api["1"] || []).map((x, i) => ({ hora: hora(x.minuto), "API 1": x.n, "API 2": met.api?.["2"]?.[i]?.n ?? 0 }))}
                              margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
                      <CartesianGrid vertical={false} stroke="var(--line)" />
                      <XAxis dataKey="hora" interval={9} tick={{ fontSize: 12, fill: "var(--ink-muted)" }} tickLine={false} axisLine={false} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "var(--ink-muted)" }} tickLine={false} axisLine={false} />
                      <Tooltip cursor={{ fill: "var(--surface-2)" }} />
                      <Legend wrapperStyle={{ fontSize: 12 }} formatter={(v) => <span style={{ color: "var(--ink)" }}>{v}</span>} />
                      <Bar dataKey="API 1" stackId="a" fill="#4f46e5" />
                      <Bar dataKey="API 2" stackId="a" fill="#a5b4fc" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </>
            )}
          </section>

          <details className="sn-card diagnostico">
            <summary>Diagnóstico deste browser</summary>
            <p className="suave pequeno">Por onde passam os pedidos desta página. Útil quando um utilizador se queixa e é preciso saber que instâncias o serviram.</p>
            <ol>
              <li><span className="mono">{NGINX_ATUAL}</span> {PECAS[NGINX_ATUAL].nome}</li>
              <li><span className="mono">frontend{FRONTEND_ID}</span> Site {FRONTEND_ID}</li>
              <li><span className="mono">{backendsVistos.map((n) => `backend${n}`).join(" + ") || "–"}</span> {backendsVistos.length > 1 ? "As duas APIs, à vez" : backendsVistos.map((n) => `API ${n}`).join("")}</li>
              <li>Tempo real: {estadoTempoReal.ligado ? "ligado" : "a ligar"} · Redis: {estado.data!.redis === "ok" ? "ligado" : "indisponível (plano B)"}</li>
            </ol>
          </details>
          <p className="suave pequeno">{producao
            ? "Ambiente de produção: só é possível reiniciar serviços (nunca desligar a base de dados). "
            : ""}Cada ação pede o código da verificação em dois passos (ou a password, sem ela ativa) e fica registada na auditoria. O controlador (o serviço que fala com o Docker) não aparece aqui e não pode ser desligado pela interface.</p>
        </>
      )}
    </div>
  );
}
