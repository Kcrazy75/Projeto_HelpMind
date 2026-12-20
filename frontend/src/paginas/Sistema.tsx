/* Sistema: diagrama da arquitetura ao vivo e controlo dos containers (só administradores). */
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Pause, Play, Power, RotateCcw } from "lucide-react";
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

const FRONTEND_ID = document.querySelector('meta[name="hm-frontend"]')?.getAttribute("content") || "?";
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
  const backendAtual = historico[historico.length - 1] ? `backend${historico[historico.length - 1]}` : `backend${estado.data?.no_backend ?? ""}`;
  const aServir = new Set([NGINX_ATUAL, `frontend${FRONTEND_ID}`, backendAtual]);
  const contagem = { "1": historico.filter((n) => n === "1").length, "2": historico.filter((n) => n === "2").length };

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
    const estadoC: EstadoContainer = c?.estado ?? (estado.data?.controlador === "ok" ? "inexistente" : "running");
    const ok = funcional(servico);
    const tom = !c && estado.data?.controlador !== "ok"
      ? (ok === false ? "falha" : ok === true ? "ok" : "neutro")
      : estadoC === "running" ? (ok === false || c?.saude === "unhealthy" ? "aviso" : "ok") : estadoC === "paused" ? "aviso" : "falha";
    const servir = aServir.has(servico) && estadoC === "running";
    const controlo = estado.data?.controlador === "ok" && c;
    return (
      <article className={`peca peca-${tom}${servir ? " peca-servir" : ""}`} aria-label={`${p.nome}: ${ROTULO[estadoC]}`}>
        <div className="peca-topo">
          <span className={`ponto ${tom === "ok" ? "ok" : tom === "falha" ? "falha" : "aviso"}`} aria-hidden="true" />
          <strong>{p.nome}</strong>
          {servir && <span className="hm-badge hm-badge-ai peca-etiqueta">a servir-te</span>}
        </div>
        <p className="peca-papel">{p.papel} · <span className="mono">{servico}</span></p>
        <p className="peca-estado">
          {c || estado.data?.controlador === "ok" ? ROTULO[estadoC] : ok === null ? "—" : ok ? "A responder" : "Sem resposta"}
          {ok === false && estadoC === "running" && c ? " · sem resposta" : ""}
          {c?.saude && c.saude !== "healthy" ? ` · ${c.saude}` : ""}
        </p>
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

  const seta = <div className="seta" aria-hidden="true"><ArrowRight size={20} /></div>;

  return (
    <div className="pagina pagina-larga">
      <Cabecalho antes="Arquitetura distribuída ao vivo · atualiza a cada 3 s" titulo="Sistema" />
      {estado.isLoading ? <Carregar /> : estado.isError ? <Erro erro={estado.error} /> : (
        <>
          {estado.data!.controlador !== "ok" && (
            <div className="alerta" role="status"><strong>Controlador dos containers indisponível.</strong> O diagrama mostra só o que a API consegue verificar, e os botões de ligar e desligar estão escondidos.</div>
          )}
          <section className="hm-card diagrama" aria-label="Diagrama da arquitetura">
            <div className="camada">
              <h2 className="camada-titulo">Utilizador</h2>
              <article className="peca peca-ok peca-servir">
                <div className="peca-topo"><span className="ponto ok" aria-hidden="true" /><strong>Este browser</strong></div>
                <p className="peca-papel">HTTPS · {window.location.host}</p>
                <p className="peca-estado">Tempo real {estadoTempoReal.ligado ? "ligado" : "a ligar…"}</p>
              </article>
            </div>
            {seta}
            <div className="camada">
              <h2 className="camada-titulo">Load balancers</h2>
              <Peca servico="nginx1" /><Peca servico="nginx2" />
            </div>
            {seta}
            <div className="camada">
              <h2 className="camada-titulo">Site e API</h2>
              <Peca servico="frontend1" /><Peca servico="frontend2" />
              <Peca servico="backend1" /><Peca servico="backend2" />
            </div>
            {seta}
            <div className="camada">
              <h2 className="camada-titulo">IA e dados</h2>
              <Peca servico="ai1" /><Peca servico="ai2" />
              <Peca servico="db1" />
              <div className="replicacao" aria-hidden="true">↓ replicação</div>
              <Peca servico="db2" />
            </div>
          </section>

          <div className="duas-iguais">
            <section className="hm-card">
              <h2 className="h3">Quem está a tratar deste ecrã</h2>
              <dl className="detalhes">
                <dt>Load balancer</dt><dd>{PECAS[NGINX_ATUAL].nome} <span className="mono suave">({NGINX_ATUAL})</span></dd>
                <dt>Site</dt><dd>Site {FRONTEND_ID} <span className="mono suave">(frontend{FRONTEND_ID})</span></dd>
                <dt>Última resposta da API</dt><dd>{backendAtual.replace("backend", "API ")} <span className="mono suave">({backendAtual})</span></dd>
              </dl>
            </section>
            <section className="hm-card">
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
