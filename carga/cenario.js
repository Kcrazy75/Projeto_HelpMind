// Teste de carga do Sinapse (k6): um dia normal e depois um pico de início de semestre.
//   1) Preparar as contas:  docker compose exec -T db1 sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" "$DB_NAME"' < carga/preparar.sql
//                            docker compose exec backend1 python carga_2fa.py      (2FA dos agentes de teste)
//   2) Correr:               docker compose --profile carga run --rm k6
//   3) Limpar:               docker compose exec -T db1 sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" "$DB_NAME"' < carga/limpar.sql
// Utilizadores em simultâneo: 50 durante 5 minutos, depois um pico de 300 durante 2 minutos.
// 85 % são estudantes (veem pedidos, procuram artigos, criam pedidos) e 15 % agentes (veem a fila, respondem).
// Cada utilizador virtual faz login como num browser: a sessão fica nos cookies (o k6 guarda-os por utilizador)
// e os agentes respondem ao código da verificação em dois passos, gerado como numa app de autenticação.
import http from "k6/http";
import crypto from "k6/crypto";
import exec from "k6/execution";
import { check, fail, sleep } from "k6";

const BASE = (__ENV.BASE_URL || "https://nginx1") + "/api";
const PASSWORD = "Carga2026!";
const SEGREDO_AGENTES = "CARGACARGACARGACARGACARGACARGA22";   // igual ao de backend/carga_2fa.py (só contas de teste)
const ESTUDANTES = 60, AGENTES = 50;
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

// ---------- código de 6 dígitos (TOTP, RFC 6238), como o da app de autenticação
function base32(texto) {
  const alfabeto = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bytes = [];
  let bits = 0, valor = 0;
  for (const c of texto.replace(/=+$/, "")) {
    valor = ((valor << 5) | alfabeto.indexOf(c)) & 0xffff;
    bits += 5;
    if (bits >= 8) { bytes.push((valor >>> (bits - 8)) & 255); bits -= 8; }
  }
  return new Uint8Array(bytes).buffer;
}

export function codigoTotp(segredo, passo, hmac = (k, m) => crypto.hmac("sha1", k, m, "hex")) {
  const msg = new Uint8Array(8);
  for (let i = 7, p = passo; i >= 0; i--, p = Math.floor(p / 256)) msg[i] = p % 256;
  const h = hmac(base32(segredo), msg.buffer);
  const b = (i) => parseInt(h.substr(i * 2, 2), 16);
  const o = b(19) & 15;
  const n = ((b(o) & 127) << 24) | (b(o + 1) << 16) | (b(o + 2) << 8) | b(o + 3);
  return String(n % 1000000).padStart(6, "0");
}

// ---------- sessão de cada utilizador virtual
const JSON_CAB = { headers: { "Content-Type": "application/json" } };
let entrouEm = 0;   // cada utilizador virtual tem o seu (o código do k6 corre isolado por utilizador)

function entrar(email, agente) {
  const r = http.post(`${BASE}/auth/login`, JSON.stringify({ email, password: PASSWORD }), Object.assign({ tags: { tipo: "login" } }, JSON_CAB));
  if (r.status !== 200) fail(`Login falhou para ${email} (${r.status}). Correu carga/preparar.sql?`);
  if (agente) {
    if (r.json("passo") !== "2fa") fail(`${email} não tem a verificação em dois passos. Correu carga_2fa.py?`);
    // Cada código só serve uma vez por conta: se outro utilizador virtual da mesma conta já o usou, espera pelo seguinte.
    for (let tentativa = 0; ; tentativa++) {
      const codigo = codigoTotp(SEGREDO_AGENTES, Math.floor(Date.now() / 30000));
      const r2 = http.post(`${BASE}/auth/login/2fa`, JSON.stringify({ desafio: r.json("desafio"), codigo }),
        Object.assign({ tags: { tipo: "login" }, responseCallback: http.expectedStatuses(200, 401) }, JSON_CAB));
      if (r2.status === 200) break;
      if (tentativa === 2) fail(`Código da verificação em dois passos recusado para ${email}.`);
      sleep(30 - (Date.now() / 1000) % 30 + 1);
    }
  }
  entrouEm = Date.now();
}

/** Login na primeira iteração; depois renova a sessão a cada 10 min (o token de acesso dura 15). */
function sessao(email, agente) {
  if (!entrouEm) return entrar(email, agente);
  if (Date.now() - entrouEm > 10 * 60 * 1000) {
    const r = http.post(`${BASE}/auth/renovar`, null, { tags: { tipo: "login" } });
    if (r.status === 200) entrouEm = Date.now();
    else entrar(email, agente);
  }
}

export function setup() {
  // Confirma logo de início que as contas de teste existem, em vez de falhar a meio do teste
  const r = http.post(`${BASE}/auth/login`, JSON.stringify({ email: "carga-01@sinapse.pt", password: PASSWORD }), JSON_CAB);
  if (r.status !== 200) throw new Error(`Login de teste falhou (${r.status}). Correu carga/preparar.sql?`);
  const a = http.post(`${BASE}/auth/login`, JSON.stringify({ email: "carga-agente-1@sinapse.pt", password: PASSWORD }), JSON_CAB);
  if (a.status !== 200 || a.json("passo") !== "2fa") throw new Error("Os agentes de teste não têm 2FA. Correu carga_2fa.py?");
}

const cab = (tipo) => ({ headers: { "Content-Type": "application/json" }, tags: { tipo } });
const n = () => exec.vu.idInTest;

export function estudante() {
  sessao(`carga-${String((n() % ESTUDANTES) + 1).padStart(2, "0")}@sinapse.pt`, false);
  const r = http.get(`${BASE}/tickets?limite=25`, cab("leitura"));
  check(r, { "lista de pedidos": (x) => x.status === 200 });
  http.get(`${BASE}/tickets/contagem`, cab("leitura"));
  http.get(`${BASE}/notificacoes`, cab("leitura"));
  if (Math.random() < 0.5) {
    http.get(`${BASE}/artigos/sugestoes?q=${encodeURIComponent(escolher(PESQUISAS))}`, cab("leitura"));
  }
  if (Math.random() < 0.15) {
    const [assunto, descricao] = escolher(FRASES);
    const pedido = cab("escrita");
    pedido.headers["Idempotency-Key"] = `carga-${__VU}-${__ITER}-${Date.now()}`;
    const novo = http.post(`${BASE}/tickets`, JSON.stringify({ assunto: `[carga] ${assunto}`, descricao }), pedido);
    check(novo, { "pedido criado": (x) => x.status === 201 });
    if (novo.status === 201) http.get(`${BASE}/tickets/${novo.json("id")}`, cab("leitura"));
  }
  pausa(2, 6);
}

export function agente() {
  sessao(`carga-agente-${(n() % AGENTES) + 1}@sinapse.pt`, true);
  const r = http.get(`${BASE}/tickets?estado=aberto,atribuido&ordem=prioridade&limite=25`, cab("leitura"));
  check(r, { "fila": (x) => x.status === 200 });
  // Só mexe nos pedidos criados pelo teste («[carga] …»), nunca nos reais
  const meus = r.status === 200 ? (r.json("itens") || []).filter((t) => String(t.assunto).startsWith("[carga]")) : [];
  if (meus.length) {
    const t = escolher(meus);
    http.get(`${BASE}/tickets/${t.id}`, cab("leitura"));
    if (Math.random() < 0.3) {
      const resp = http.post(`${BASE}/tickets/${t.id}/mensagens`, JSON.stringify({ conteudo: "Resposta do teste de carga." }), cab("escrita"));
      check(resp, { "resposta enviada": (x) => x.status === 201 || x.status === 409 });
    }
  }
  pausa(3, 8);
}
