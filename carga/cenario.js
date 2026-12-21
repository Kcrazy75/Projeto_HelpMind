// Teste de carga do Sinapse (k6): um dia normal e depois um pico de início de semestre.
//   1) Preparar as contas:  docker compose exec -T db1 sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" "$DB_NAME"' < carga/preparar.sql
//   2) Correr:               docker compose --profile carga run --rm k6
//   3) Limpar:               docker compose exec -T db1 sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" "$DB_NAME"' < carga/limpar.sql
// Utilizadores em simultâneo: 50 durante 5 minutos, depois um pico de 300 durante 2 minutos.
// 85 % são estudantes (veem pedidos, procuram artigos, criam pedidos) e 15 % agentes (veem a fila, respondem).
import http from "k6/http";
import { check, sleep } from "k6";

const BASE = (__ENV.BASE_URL || "https://nginx1") + "/api";
const NORMAL = 50, PICO = 300;
const parte = (total, fracao) => Math.round(total * fracao);
const etapas = (fracao) => [
  { duration: "1m", target: parte(NORMAL, fracao) },
  { duration: "5m", target: parte(NORMAL, fracao) },
  { duration: "1m", target: parte(PICO, fracao) },
  { duration: "2m", target: parte(PICO, fracao) },
  { duration: "1m", target: 0 },
];

export const options = {
  insecureSkipTLSVerify: true,   // certificado da CA própria e nome «nginx1»: só para este teste local
  scenarios: {
    estudantes: { executor: "ramping-vus", exec: "estudante", startVUs: 0, stages: etapas(0.85) },
    agentes: { executor: "ramping-vus", exec: "agente", startVUs: 0, stages: etapas(0.15) },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],                          // menos de 1 % de erros
    "http_req_duration{tipo:leitura}": ["p(95)<800"],        // 95 % das leituras em menos de 0,8 s
    "http_req_duration{tipo:escrita}": ["p(95)<2500"],       // criar pedido inclui a triagem pela IA
  },
};

const FRASES = [
  ["Não consigo entrar no Moodle", "Diz credenciais inválidas desde ontem, mas no portal entro bem."],
  ["Wi-Fi EE-Students não liga", "No portátil aparece sem internet na biblioteca."],
  ["Propina cobrada duas vezes", "Vejo dois débitos da propina de dezembro na conta corrente."],
  ["Pedido de declaração de matrícula", "Preciso de uma declaração de matrícula para o banco."],
  ["Esqueci-me da password do email", "Não me lembro da password do email institucional."],
  ["Inscrição em unidade curricular optativa", "Não consigo inscrever-me na optativa do 2.º semestre."],
];
const PESQUISAS = ["password moodle", "propinas prazo", "certidão matrícula", "vpn casa", "wifi biblioteca", "bolsa pagamento"];
const escolher = (lista) => lista[Math.floor(Math.random() * lista.length)];
const pausa = (min, max) => sleep(min + Math.random() * (max - min));

export function setup() {
  const entrar = (email) => {
    const r = http.post(`${BASE}/auth/login`, JSON.stringify({ email, password: "Carga2026!" }),
      { headers: { "Content-Type": "application/json" }, tags: { tipo: "login" } });
    if (r.status !== 200) throw new Error(`Login falhou para ${email} (${r.status}). Correu carga/preparar.sql?`);
    return r.json("token");
  };
  const estudantes = [];
  for (let i = 1; i <= 60; i++) estudantes.push(entrar(`carga-${String(i).padStart(2, "0")}@sinapse.pt`));
  const agentes = [];
  for (let i = 1; i <= 6; i++) agentes.push(entrar(`carga-agente-${i}@sinapse.pt`));
  return { estudantes, agentes };
}

const cab = (token, tipo) => ({ headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, tags: { tipo } });

export function estudante(dados) {
  const token = dados.estudantes[__VU % dados.estudantes.length];
  const r = http.get(`${BASE}/tickets?limite=25`, cab(token, "leitura"));
  check(r, { "lista de pedidos": (x) => x.status === 200 });
  http.get(`${BASE}/tickets/contagem`, cab(token, "leitura"));
  http.get(`${BASE}/notificacoes`, cab(token, "leitura"));
  if (Math.random() < 0.5) {
    http.get(`${BASE}/artigos/sugestoes?q=${encodeURIComponent(escolher(PESQUISAS))}`, cab(token, "leitura"));
  }
  if (Math.random() < 0.15) {
    const [assunto, descricao] = escolher(FRASES);
    const pedido = cab(token, "escrita");
    pedido.headers["Idempotency-Key"] = `carga-${__VU}-${__ITER}-${Date.now()}`;
    const novo = http.post(`${BASE}/tickets`, JSON.stringify({ assunto: `[carga] ${assunto}`, descricao }), pedido);
    check(novo, { "pedido criado": (x) => x.status === 201 });
    if (novo.status === 201) http.get(`${BASE}/tickets/${novo.json("id")}`, cab(token, "leitura"));
  }
  pausa(2, 6);
}

export function agente(dados) {
  const token = dados.agentes[__VU % dados.agentes.length];
  const r = http.get(`${BASE}/tickets?estado=aberto,atribuido&ordem=prioridade&limite=25`, cab(token, "leitura"));
  check(r, { "fila": (x) => x.status === 200 });
  // Só mexe nos pedidos criados pelo teste («[carga] …»), nunca nos reais
  const meus = r.status === 200 ? (r.json("itens") || []).filter((t) => String(t.assunto).startsWith("[carga]")) : [];
  if (meus.length) {
    const t = escolher(meus);
    http.get(`${BASE}/tickets/${t.id}`, cab(token, "leitura"));
    if (Math.random() < 0.3) {
      const resp = http.post(`${BASE}/tickets/${t.id}/mensagens`, JSON.stringify({ conteudo: "Resposta do teste de carga." }), cab(token, "escrita"));
      check(resp, { "resposta enviada": (x) => x.status === 201 || x.status === 409 });
    }
  }
  pausa(3, 8);
}
