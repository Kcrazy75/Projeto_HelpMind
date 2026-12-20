/* Sistema: diagrama da arquitetura ao vivo e controlo dos containers (só administradores). */
import { useEffect, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, Pause, Play, Power, RotateCcw } from "lucide-react";
import { api, ouvirNoBackend } from "../api/cliente";
import { estadoTempoReal } from "../componentes/Layout";
import { useAvisar } from "../componentes/Avisos";
import { Botao, Cabecalho, Carregar, Erro } from "../componentes/ui";

type EstadoContainer = "running" | "paused" | "exited" | "restarting" | "created" | "dead" | "inexistente";
interface Container { servico: string; nome?: string; estado: EstadoContainer; saude?: string | null; desde?: string }
interface EstadoSistema {
  no_backend: string;
  db_primary: string;
  db_replica: string;
  ia: Record<string, string>;
  containers: Container[] | null;
  controlador: "ok" | "indisponivel";
}
type Acao = "ligar" | "desligar" | "pausar" | "retomar";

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
  db1: { nome: "BD primária", papel: "MySQL · escritas", par: "", semPar: "o sistema fica só de leitura: não se gravam pedidos nem mensagens" },
  db2: { nome: "BD réplica", papel: "MySQL · leituras", par: "", semPar: "as leituras passam para a primária" },
};

const ROTULO: Record<string, string> = {
  running: "Ligado", paused: "Em pausa", exited: "Desligado", restarting: "A reiniciar",
  created: "Criado", dead: "Avariado", inexistente: "Não existe",
};

export function Sistema() {
  const avisar = useAvisar();
  const cliente = useQueryClient();
  const [historico, setHistorico] = useState<string[]>([]);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const estado = useQuery({
    queryKey: ["sistema"], queryFn: () => api<EstadoSistema>("/sistema"),
    refetchInterval: 3000, refetchIntervalInBackground: false, retry: false,
  });

  useEffect(() => ouvirNoBackend((no) => setHistorico((h) => [...h.slice(-29), no])) as unknown as () => void, []);

  const containers = new Map((estado.data?.containers || []).map((c) => [c.servico, c]));
  // O nginx alterna os pedidos entre as duas APIs. Contam como «a servir» as que responderam
  // nos últimos 10 pedidos, para o destaque não saltar de uma para a outra a cada 3 s.
  const recentes = historico.slice(-10);
  const backendsAtivos = (["1", "2"] as const).filter((n) => recentes.includes(n)).map((n) => `backend${n}`);
  if (!backendsAtivos.length && estado.data?.no_backend) backendsAtivos.push(`backend${estado.data.no_backend}`);
  const partilham = backendsAtivos.length > 1;
  const aServir = new Set([NGINX_ATUAL, `frontend${FRONTEND_ID}`, ...backendsAtivos]);
  const contagem = { "1": historico.filter((n) => n === "1").length, "2": historico.filter((n) => n === "2").length };
  const parte = (servico: string) => historico.length ? Math.round((contagem[servico.slice(-1) as "1" | "2"] / historico.length) * 100) : 0;

  function funcional(servico: string): boolean | null {
    const d = estado.data;
    if (!d) return null;
    if (servico === "db1") return d.db_primary === "ok";
    if (servico === "db2") return d.db_replica === "ok";
    if (servico.startsWith("ai")) return d.ia?.[servico] === "ok";
    return null;
  }

  async function agir(servico: string, acao: Acao) {
    const p = PECAS[servico];
    const par = p.par ? containers.get(p.par) : undefined;
    const parEmBaixo = !p.par || (par && par.estado !== "running");
    const avisos: string[] = [];
    if ((acao === "desligar" || acao === "pausar") && parEmBaixo) avisos.push(`Atenção: ${p.semPar}.`);
    if ((acao === "desligar" || acao === "pausar") && aServir.has(servico) && !parEmBaixo) {
      avisos.push("É a instância que está a servir este ecrã; o tráfego passa para a outra.");
    }
    const verbo = { ligar: "Ligar", desligar: "Desligar", pausar: "Pausar", retomar: "Retomar" }[acao];
    if ((acao === "desligar" || acao === "pausar") && !window.confirm(`${verbo} ${p.nome} (${servico})?\n\n${avisos.join("\n")}`.trim())) return;
    setOcupado(servico);
    try {
      await api(`/sistema/containers/${servico}/${acao}`, { metodo: "POST" });
      avisar({ titulo: `${verbo}: ${p.nome}`, texto: "O estado atualiza-se em poucos segundos.", tom: "sucesso" });
      window.setTimeout(() => cliente.invalidateQueries({ queryKey: ["sistema"] }), 1500);
    } catch (e) {
      avisar({ titulo: `Não foi possível ${verbo.toLowerCase()} ${p.nome}`, texto: (e as Error).message, tom: "erro" });
    } finally {
      window.setTimeout(() => setOcupado(null), 1500);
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
    const servir = aServir.has(servico) && estadoC === "running";
    const partilhar = servir && partilham && servico.startsWith("backend");
    const textoServir = partilhar ? `a partilhar os pedidos · ${parte(servico)}%` : "a servir este ecrã";
    const controlo = !semControlador && c;
    return (
      <article className={`peca${tom === "falha" ? " peca-em-baixo" : ""}${servir ? " peca-servir" : ""}`}
               aria-label={`${p.nome}: ${texto}${servir ? `, ${textoServir}` : ""}`}>
        <div className="peca-topo">
          <strong>{p.nome}</strong>
          <span className={`estado-pilula estado-${tom}`}><span className={`ponto ${tom === "ok" ? "ok" : tom === "falha" ? "falha" : "aviso"}`} aria-hidden="true" />{texto}</span>
        </div>
        <p className="peca-papel">{p.papel} · <span className="mono">{servico}</span></p>
        {servir && <p className="peca-servir-texto">● {textoServir}</p>}
        {controlo && (
          <div className="peca-acoes">
            {estadoC === "running" && <>
              <Botao pequeno variante="ghost" ocupado={ocupado === servico} onClick={() => agir(servico, "pausar")}><Pause size={14} aria-hidden="true" />Pausar</Botao>
              <Botao pequeno variante="ghost" ocupado={ocupado === servico} onClick={() => agir(servico, "desligar")}><Power size={14} aria-hidden="true" />Desligar</Botao>
            </>}
            {estadoC === "paused" && <Botao pequeno ocupado={ocupado === servico} onClick={() => agir(servico, "retomar")}><RotateCcw size={14} aria-hidden="true" />Retomar</Botao>}
            {(estadoC === "exited" || estadoC === "created" || estadoC === "dead") &&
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
      {estado.isLoading ? <Carregar /> : estado.isError ? <Erro erro={estado.error} /> : (
        <>
          {estado.data!.controlador !== "ok" && (
            <div className="alerta" role="status"><strong>Controlador dos containers indisponível.</strong> O diagrama mostra só o que a API consegue verificar, e os botões de ligar e desligar estão escondidos.</div>
          )}
          <section className="sn-card arquitetura" aria-label="Diagrama da arquitetura, de cima para baixo">
            <div className="arq-utilizador">
              <article className="peca peca-browser peca-servir">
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
              <section className="caminho arq-col-1" aria-label="O teu caminho">
                <h2>O teu caminho agora</h2>
                <ol>
                  <li><span className="mono">{NGINX_ATUAL}</span> {PECAS[NGINX_ATUAL].nome}</li>
                  <li><span className="mono">frontend{FRONTEND_ID}</span> Site {FRONTEND_ID}</li>
                  {partilham
                    ? <li><span className="mono">backend1 + 2</span> API 1 e API 2, à vez</li>
                    : backendsAtivos.map((b) => <li key={b}><span className="mono">{b}</span> {b.replace("backend", "API ")}</li>)}
                </ol>
              </section>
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

          <div className="duas-iguais">
            <section className="sn-card">
              <h2 className="h3">Repartição da carga</h2>
              <p className="suave pequeno">Últimos {historico.length} pedidos desta página à API, por instância (o nginx alterna entre as duas).</p>
              <div className="barras">
                {(["1", "2"] as const).map((n) => (
                  <div key={n}>
                    <div className="linha-entre"><span>API {n}</span><span className="mono">{contagem[n]}</span></div>
                    <div className="barra" role="img" aria-label={`API ${n}: ${contagem[n]} pedidos`}>
                      <span style={{ width: `${historico.length ? (contagem[n] / historico.length) * 100 : 0}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
          <p className="suave pequeno">Ligar e desligar fica registado na auditoria. O controlador (o serviço que fala com o Docker) não aparece aqui e não pode ser desligado pela interface.</p>
        </>
      )}
    </div>
  );
}
