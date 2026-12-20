"use strict";

/* =====================================================================
   Help Mind - frontend (JavaScript simples, sem frameworks)
   Todas as chamadas vão para /api/..., que o nginx reparte pelos 2 backends.

   Páginas (hash routing):
     #/login            entrada e criação de conta
     #/pedidos          os meus pedidos (estudante, docente)
     #/novo             novo pedido (estudante, docente)
     #/pedido/N         detalhe, histórico e conversa de um pedido
     #/gestao           área da equipa: pesquisar, filtrar, atribuir e atualizar
     #/painel           indicadores, agentes e IA (administrador)
     #/admin            utilizadores, agentes e categorias (administrador)
     #/conhecimento     base de conhecimento
     #/auditoria        registo de auditoria (administrador)
   ===================================================================== */

// ---------------------------------------------------------------- sessão

const sessao = { token: null, utilizador: null };
try {
    sessao.token = localStorage.getItem("hm_token");
    sessao.utilizador = JSON.parse(localStorage.getItem("hm_utilizador") || "null");
} catch (e) { /* armazenamento do browser indisponível */ }

function guardarSessao(token, utilizador) {
    sessao.token = token;
    sessao.utilizador = utilizador;
    try {
        localStorage.setItem("hm_token", token);
        localStorage.setItem("hm_utilizador", JSON.stringify(utilizador));
    } catch (e) { /* ignora */ }
}

function sair() {
    sessao.token = null;
    sessao.utilizador = null;
    cache.categorias = null;
    cache.agentes = null;
    try {
        localStorage.removeItem("hm_token");
        localStorage.removeItem("hm_utilizador");
    } catch (e) { /* ignora */ }
    location.hash = "#/login";
}

const eu = () => sessao.utilizador;
const eEquipa = () => ["agente", "admin"].includes(eu().papel);
const eRequerente = () => ["estudante", "docente"].includes(eu().papel);

// ---------------------------------------------------------------- utilitários

const $ = (seletor) => document.querySelector(seletor);
const $$ = (seletor) => [...document.querySelectorAll(seletor)];
const conteudo = $("#conteudo");

// Escapa texto vindo do servidor antes de o pôr no HTML (proteção contra XSS).
function esc(valor) {
    return String(valor ?? "").replace(/[&<>"']/g, (c) => (
        { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
    ));
}

function data(iso) {
    if (!iso) return "–";
    const d = new Date(String(iso).replace(" ", "T"));
    if (isNaN(d)) return String(iso);
    return d.toLocaleString("pt-PT", {
        day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
    });
}

const ESTADOS = {
    aberto: "Novo",
    atribuido: "Em análise",
    a_aguardar: "A aguardar resposta",
    resolvido_ia: "Respondido pela IA",
    resolvido: "Resolvido",
    fechado: "Fechado",
};
const ESTADOS_ATIVOS = "aberto,atribuido,a_aguardar";
const PRIORIDADES = { alta: "Alta", media: "Média", baixa: "Baixa" };
const ORIGENS = {
    ia: "Sugerida pela IA",
    utilizador: "Indicada por quem submeteu",
    manual: "Alterada pela equipa",
    fallback: "Sem triagem (IA indisponível)",
};
const PAPEIS = { estudante: "Estudante", docente: "Docente", agente: "Agente de apoio", admin: "Administrador" };

const etiquetaEstado = (e) => `<span class="etiqueta e-${esc(e)}">${esc(ESTADOS[e] || e)}</span>`;
const etiquetaPrioridade = (p) =>
    (p ? `<span class="etiqueta u-${esc(p)}">Prioridade ${esc((PRIORIDADES[p] || p).toLowerCase())}</span>` : "");

function opcoes(lista, selecionado) {
    return lista.map(([valor, texto]) =>
        `<option value="${esc(valor)}" ${String(valor) === String(selecionado ?? "") ? "selected" : ""}>${esc(texto)}</option>`).join("");
}

function avisar(texto, mau = false) {
    const el = $("#aviso");
    el.textContent = texto;
    el.className = "aviso" + (mau ? " mau" : "");
    el.hidden = false;
    clearTimeout(avisar.temporizador);
    avisar.temporizador = setTimeout(() => { el.hidden = true; }, 5000);
}

function pagina(html) {
    conteudo.innerHTML = html;
}
function carregando(texto = "A carregar…") {
    pagina(`<p class="vazio" role="status">${esc(texto)}</p>`);
}
function caixaErro(msg) {
    return `<div class="erro" role="alert">${esc(msg)}</div>`;
}
function vazio(msg, extra = "") {
    return `<div class="vazio"><p>${esc(msg)}</p>${extra}</div>`;
}

// Bloqueia um botão enquanto a operação decorre e repõe-no se falhar.
async function comBotao(botao, textoOcupado, operacao) {
    const original = botao.textContent;
    botao.disabled = true;
    botao.textContent = textoOcupado;
    try {
        return await operacao();
    } finally {
        if (document.body.contains(botao)) {
            botao.disabled = false;
            botao.textContent = original;
        }
    }
}

// ---------------------------------------------------------------- API

async function api(caminho, { metodo = "GET", corpo, cabecalhos = {} } = {}) {
    const headers = { ...cabecalhos };
    if (corpo !== undefined) headers["Content-Type"] = "application/json";
    if (sessao.token) headers.Authorization = "Bearer " + sessao.token;

    let resposta;
    try {
        resposta = await fetch("/api" + caminho, {
            method: metodo,
            headers,
            body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
        });
    } catch (e) {
        throw new Error("Sem ligação ao servidor. Verifique a ligação e tente de novo.");
    }

    const no = resposta.headers.get("X-Backend-Node");
    if (no) $("#no-backend").textContent = no;

    let dados = null;
    try { dados = await resposta.json(); } catch (e) { /* resposta sem JSON (ex.: 502 do nginx) */ }

    if (resposta.status === 401 && sessao.token) {
        sair();
        throw new Error("A sessão terminou. Entre de novo.");
    }
    if (!resposta.ok) throw new Error(mensagemErro(dados, resposta.status));
    return dados;
}

// Chave aleatória para a chave de idempotência (crypto.randomUUID só existe em HTTPS/localhost).
function novaChave() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}

const CAMPOS = {
    assunto: "Assunto", descricao: "Descrição", conteudo: "Mensagem", email: "Email",
    password: "Password", nova_password: "Nova password", nome: "Nome", codigo: "Código",
    hora_inicio: "Hora de início", hora_fim: "Hora de fim", max_tickets_ativos: "Carga máxima",
    titulo: "Título",
};

function mensagemErro(dados, status) {
    if (dados && typeof dados.detail === "string") return dados.detail;
    if (dados && Array.isArray(dados.detail)) {
        return "Verifique os dados: " + dados.detail.map((d) => {
            const campo = (d.loc || []).slice(-1)[0];
            return `${CAMPOS[campo] || campo} (${d.msg})`;
        }).join("; ");
    }
    if (status >= 502) return `O servidor está temporariamente indisponível (erro ${status}). Tente de novo dentro de momentos.`;
    return `Ocorreu um erro (${status}).`;
}

function query(params) {
    const p = Object.entries(params).filter(([, v]) => v !== "" && v !== null && v !== undefined);
    return p.length ? "?" + p.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&") : "";
}

// Listas que mudam pouco ficam em memória durante a sessão.
const cache = { categorias: null, agentes: null };

async function categorias() {
    if (!cache.categorias) cache.categorias = await api("/departamentos");
    return cache.categorias;
}

async function agentes(recarregar = false) {
    if (!cache.agentes || recarregar) cache.agentes = await api("/agentes");
    return cache.agentes;
}

// ---------------------------------------------------------------- navegação

function paginaInicial() {
    const papel = eu() && eu().papel;
    if (papel === "agente") return "#/gestao";
    if (papel === "admin") return "#/painel";
    return "#/pedidos";
}

const MENUS = {
    estudante: [["#/pedidos", "Os meus pedidos"], ["#/novo", "Novo pedido"], ["#/conhecimento", "Base de conhecimento"]],
    docente: [["#/pedidos", "Os meus pedidos"], ["#/novo", "Novo pedido"], ["#/conhecimento", "Base de conhecimento"]],
    agente: [["#/gestao", "Pedidos"], ["#/conhecimento", "Base de conhecimento"]],
    admin: [["#/painel", "Painel"], ["#/gestao", "Pedidos"], ["#/admin", "Administração"],
            ["#/conhecimento", "Base de conhecimento"], ["#/auditoria", "Auditoria"]],
};

function desenharTopo() {
    const u = eu();
    const atual = "#/" + (location.hash.split("/")[1] || "");
    $("#menu").innerHTML = (u ? MENUS[u.papel] || [] : [])
        .map(([href, texto]) => `<a href="${href}" ${href === atual ? 'class="ativo" aria-current="page"' : ""}>${texto}</a>`)
        .join("");
    $("#sessao").innerHTML = u
        ? `<span>${esc(u.nome)} <small>· ${esc(PAPEIS[u.papel] || u.papel)}</small></span>
           <button class="botao pequeno secundario" id="btn-sair">Sair</button>`
        : "";
    if (u) $("#btn-sair").onclick = sair;
}

const VISTAS = {
    pedidos: vistaPedidos,
    novo: vistaNovo,
    gestao: vistaGestao,
    painel: vistaPainel,
    admin: vistaAdmin,
    conhecimento: vistaConhecimento,
    auditoria: vistaAuditoria,
};
const ALIASES = { fila: "gestao", tickets: "gestao", ticket: "pedido" };

async function router() {
    const hash = location.hash || "#/";
    if (!sessao.token) {
        if (hash !== "#/login") { location.hash = "#/login"; return; }
        desenharTopo();
        vistaLogin();
        return;
    }
    if (hash === "#/" || hash === "#/login") { location.hash = paginaInicial(); return; }

    let [, rota, argumento] = hash.split("/");
    if (rota !== "admin") edicao = null;
    if (ALIASES[rota]) {
        location.hash = "#/" + ALIASES[rota] + (argumento ? "/" + argumento : "");
        return;
    }
    desenharTopo();
    try {
        if (rota === "pedido" && /^\d+$/.test(argumento || "")) {
            await vistaPedido(Number(argumento));
        } else if (VISTAS[rota]) {
            await VISTAS[rota]();
        } else {
            location.hash = paginaInicial();
            return;
        }
    } catch (e) {
        pagina(`<div class="cartao">${caixaErro(e.message)}
                <button class="botao secundario" id="btn-repetir">Tentar de novo</button></div>`);
        $("#btn-repetir").onclick = router;
    }
    const titulo = conteudo.querySelector("h1");
    document.title = (titulo ? titulo.textContent.trim() + " · " : "") + "Help Mind";
}

window.addEventListener("hashchange", () => {
    router();
    window.scrollTo(0, 0);
});

function exigirPapel(...papeis) {
    if (papeis.includes(eu().papel)) return true;
    location.hash = paginaInicial();
    return false;
}

// ---------------------------------------------------------------- login e registo

function vistaLogin() {
    pagina(`
    <div class="cartao entrada">
        <h1>Bem-vindo ao Help Mind</h1>
        <p class="suave">Pedidos de apoio para estudantes e docentes.</p>
        <div class="separadores" role="tablist">
            <button class="ativo" data-modo="login" role="tab" aria-selected="true">Entrar</button>
            <button data-modo="registo" role="tab" aria-selected="false">Criar conta</button>
        </div>
        <div id="erro-entrada"></div>
        <form id="form-entrada" novalidate>
            <div class="campo" id="campo-nome" hidden>
                <label for="nome">Nome</label>
                <input id="nome" maxlength="120" autocomplete="name">
            </div>
            <div class="campo">
                <label for="email">Email institucional</label>
                <input id="email" type="email" required maxlength="190" autocomplete="email">
            </div>
            <div class="campo">
                <label for="password">Password</label>
                <input id="password" type="password" required minlength="8" maxlength="128"
                       autocomplete="current-password" aria-describedby="ajuda-password">
                <small id="ajuda-password" class="ajuda" hidden>Pelo menos 8 caracteres.</small>
            </div>
            <button class="botao" type="submit" id="btn-entrar">Entrar</button>
        </form>
        <details class="contas-demo">
            <summary>Contas de demonstração</summary>
            <p>Todas com a password <code>HelpMind2026!</code> (dados fictícios).</p>
            <ul>
                <li><code>ana.martins@alunos.helpmind.pt</code> estudante</li>
                <li><code>carla.sousa@helpmind.pt</code> docente</li>
                <li><code>rita.santos@helpmind.pt</code> agente (Serviços Informáticos)</li>
                <li><code>marta.lopes@helpmind.pt</code> agente (Financeiro)</li>
                <li><code>admin@helpmind.pt</code> administrador</li>
            </ul>
        </details>
    </div>`);

    let modo = "login";
    $$("[data-modo]").forEach((botao) => {
        botao.onclick = () => {
            modo = botao.dataset.modo;
            $$("[data-modo]").forEach((b) => {
                b.classList.toggle("ativo", b === botao);
                b.setAttribute("aria-selected", b === botao);
            });
            $("#campo-nome").hidden = modo !== "registo";
            $("#ajuda-password").hidden = modo !== "registo";
            $("#password").autocomplete = modo === "registo" ? "new-password" : "current-password";
            $("#btn-entrar").textContent = modo === "registo" ? "Criar conta" : "Entrar";
            $("#erro-entrada").innerHTML = "";
        };
    });

    $("#form-entrada").onsubmit = async (ev) => {
        ev.preventDefault();
        const email = $("#email").value.trim();
        const password = $("#password").value;
        const nome = $("#nome").value.trim();
        const erros = [];
        if (modo === "registo" && nome.length < 2) erros.push("Indique o seu nome.");
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) erros.push("Indique um email válido.");
        if (modo === "registo" ? password.length < 8 : !password) {
            erros.push(modo === "registo" ? "A password tem de ter pelo menos 8 caracteres." : "Indique a password.");
        }
        if (erros.length) {
            $("#erro-entrada").innerHTML = caixaErro(erros.join(" "));
            return;
        }
        $("#erro-entrada").innerHTML = "";
        try {
            await comBotao($("#btn-entrar"), "Aguarde…", async () => {
                const corpo = modo === "registo" ? { nome, email, password } : { email, password };
                const r = await api(modo === "registo" ? "/auth/registo" : "/auth/login", { metodo: "POST", corpo });
                guardarSessao(r.token, r.utilizador);
                location.hash = paginaInicial();
            });
        } catch (e) {
            $("#erro-entrada").innerHTML = caixaErro(e.message);
        }
    };
}

// ---------------------------------------------------------------- listas de pedidos

function cartaoPedido(t, { equipa = false, assumir = false } = {}) {
    const info = [
        t.departamento_nome || "Por triar",
        equipa ? "Submetido por " + t.autor_nome : null,
        t.agente_nome ? "Agente: " + t.agente_nome : (equipa ? "Sem agente" : null),
        "Atualizado " + data(t.atualizado_em),
    ].filter(Boolean).map(esc).join(" · ");
    const aguarda = !equipa && t.estado === "a_aguardar";
    return `
    <article class="ticket b-${esc(t.estado)}">
        <div class="ticket-topo"><span class="suave">#${Number(t.id)}</span>
            ${etiquetaEstado(t.estado)} ${etiquetaPrioridade(t.urgencia)}
            ${aguarda ? '<span class="etiqueta destaque">Precisa da sua resposta</span>' : ""}</div>
        <h3><a href="#/pedido/${Number(t.id)}" class="ligacao-cartao">${esc(t.assunto)}</a></h3>
        <p>${info}</p>
        ${assumir && t.estado === "aberto" && !t.agente_id
            ? `<div class="botoes acao-cartao"><button class="botao pequeno" data-assumir="${Number(t.id)}">Assumir pedido</button></div>` : ""}
    </article>`;
}

function ligarAssumir() {
    $$("[data-assumir]").forEach((botao) => {
        botao.onclick = async () => {
            try {
                await comBotao(botao, "A assumir…", () =>
                    api(`/tickets/${botao.dataset.assumir}/acoes`, { metodo: "POST", corpo: { acao: "assumir" } }));
                avisar(`Ficou com o pedido #${botao.dataset.assumir}.`);
                router();
            } catch (e) {
                avisar(e.message, true);
            }
        };
    });
}

// ---------------------------------------------------------------- os meus pedidos (estudante, docente)

const filtrosMeus = { q: "", estado: ESTADOS_ATIVOS };

async function vistaPedidos() {
    if (!exigirPapel("estudante", "docente")) return;
    carregando();
    const [lista, aguardar] = await Promise.all([
        api("/tickets" + query({ q: filtrosMeus.q, estado: filtrosMeus.estado })),
        api("/tickets?estado=a_aguardar"),
    ]);
    const filtrado = filtrosMeus.q || filtrosMeus.estado !== ESTADOS_ATIVOS;

    pagina(`
    <div class="cabecalho">
        <h1>Os meus pedidos</h1>
        <a class="botao" href="#/novo">Novo pedido</a>
    </div>
    ${aguardar.length ? `
    <div class="alerta" role="status">
        <strong>${aguardar.length === 1 ? "Há 1 pedido à espera da sua resposta" : `Há ${aguardar.length} pedidos à espera da sua resposta`}.</strong>
        A equipa de apoio precisa de mais informação para continuar.
        ${aguardar.map((t) => `<a href="#/pedido/${Number(t.id)}">#${Number(t.id)} ${esc(t.assunto)}</a>`).join(" · ")}
    </div>` : ""}
    <div class="cartao">
        <form id="form-filtros" class="filtros" role="search">
            <div class="campo">
                <label for="f-q">Pesquisar</label>
                <input id="f-q" type="search" value="${esc(filtrosMeus.q)}" placeholder="Assunto, descrição ou n.º do pedido">
            </div>
            <div class="campo">
                <label for="f-estado">Estado</label>
                <select id="f-estado">${opcoes([[ESTADOS_ATIVOS, "Em curso"], ["", "Todos"],
                    ...Object.entries(ESTADOS)], filtrosMeus.estado)}</select>
            </div>
            <div class="campo campo-botoes">
                <button class="botao">Filtrar</button>
                ${filtrado ? '<button type="button" class="botao secundario" id="btn-limpar">Limpar</button>' : ""}
            </div>
        </form>
        <p class="suave" aria-live="polite">${lista.length === 1 ? "1 pedido" : `${lista.length} pedidos`}</p>
        ${lista.length ? lista.map((t) => cartaoPedido(t)).join("")
            : filtrado ? vazio("Nenhum pedido corresponde aos filtros.")
            : vazio("Não tem pedidos em curso.", '<a class="botao" href="#/novo">Submeter um pedido</a>')}
    </div>`);

    $("#form-filtros").onsubmit = (ev) => {
        ev.preventDefault();
        filtrosMeus.q = $("#f-q").value.trim();
        filtrosMeus.estado = $("#f-estado").value;
        router();
    };
    if ($("#btn-limpar")) {
        $("#btn-limpar").onclick = () => {
            filtrosMeus.q = "";
            filtrosMeus.estado = ESTADOS_ATIVOS;
            router();
        };
    }
}

// ---------------------------------------------------------------- novo pedido

async function vistaNovo() {
    if (!exigirPapel("estudante", "docente")) return;
    carregando();
    const cats = await categorias();

    pagina(`
    <div class="cabecalho"><h1>Novo pedido</h1></div>
    <div class="grelha grelha-lateral">
        <div class="cartao">
            <div id="erro-novo"></div>
            <form id="form-novo" novalidate>
                <div class="campo">
                    <label for="assunto">Assunto <span class="obrigatorio" aria-hidden="true">*</span></label>
                    <input id="assunto" required minlength="3" maxlength="200" aria-required="true"
                           placeholder="Ex.: Não consigo aceder ao Wi-Fi do campus">
                </div>
                <div class="grelha">
                    <div class="campo">
                        <label for="categoria">Categoria</label>
                        <select id="categoria" aria-describedby="ajuda-categoria">
                            ${opcoes([["", "Não sei: a IA sugere"], ...cats.map((c) => [c.id, c.nome])], "")}
                        </select>
                        <small id="ajuda-categoria" class="ajuda">Se não escolher, a IA classifica o pedido.</small>
                    </div>
                    <div class="campo">
                        <label for="prioridade">Prioridade</label>
                        <select id="prioridade" aria-describedby="ajuda-prioridade">
                            ${opcoes([["", "A IA sugere"], ["baixa", "Baixa: pedido de informação"],
                                      ["media", "Média: problema que me afeta"], ["alta", "Alta: impede algo urgente"]], "")}
                        </select>
                        <small id="ajuda-prioridade" class="ajuda">Use "Alta" só para prazos ou bloqueios imediatos.</small>
                    </div>
                </div>
                <div class="campo">
                    <label for="descricao">Descrição <span class="obrigatorio" aria-hidden="true">*</span></label>
                    <textarea id="descricao" rows="7" required minlength="5" maxlength="5000" aria-required="true"
                              aria-describedby="contador"
                              placeholder="Descreva o problema: o que tentou fazer, o que aconteceu e desde quando."></textarea>
                    <small id="contador" class="ajuda">0 / 5000</small>
                </div>
                <div class="botoes">
                    <button class="botao" id="btn-novo">Submeter pedido</button>
                    <a class="botao secundario" href="#/pedidos">Cancelar</a>
                </div>
            </form>
        </div>
        <aside class="cartao">
            <h2>Como funciona</h2>
            <ol class="passos">
                <li>A IA lê o pedido e sugere a categoria e a prioridade.</li>
                <li>Se encontrar a resposta na base de conhecimento, responde de imediato.</li>
                <li>Caso contrário, o pedido é atribuído a um elemento da equipa de apoio.</li>
                <li>Acompanhe o estado e troque mensagens em "Os meus pedidos".</li>
            </ol>
            <p class="suave">Antes de submeter, pode procurar a resposta na <a href="#/conhecimento">base de conhecimento</a>.</p>
        </aside>
    </div>`);

    $("#descricao").oninput = () => { $("#contador").textContent = `${$("#descricao").value.length} / 5000`; };

    // Uma chave por pedido: se for preciso tentar de novo (ex.: erro 504), a mesma chave
    // garante que o servidor não cria o pedido duas vezes. Muda se o texto mudar.
    let chave = novaChave(), enviado = "";

    $("#form-novo").onsubmit = async (ev) => {
        ev.preventDefault();
        const assunto = $("#assunto").value.trim();
        const descricao = $("#descricao").value.trim();
        const erros = [];
        if (assunto.length < 3) erros.push("O assunto tem de ter pelo menos 3 caracteres.");
        if (descricao.length < 5) erros.push("Descreva o pedido (pelo menos 5 caracteres).");
        if (erros.length) {
            $("#erro-novo").innerHTML = caixaErro(erros.join(" "));
            (assunto.length < 3 ? $("#assunto") : $("#descricao")).focus();
            return;
        }
        $("#erro-novo").innerHTML = "";
        const corpo = {
            assunto, descricao,
            departamento_id: $("#categoria").value ? Number($("#categoria").value) : null,
            urgencia: $("#prioridade").value || null,
        };
        const assinatura = JSON.stringify(corpo);
        if (enviado && enviado !== assinatura) chave = novaChave();
        enviado = assinatura;
        try {
            const t = await comBotao($("#btn-novo"), "A analisar o pedido…", () => api("/tickets", {
                metodo: "POST", corpo, cabecalhos: { "Idempotency-Key": chave },
            }));
            if (t.estado === "resolvido_ia") avisar(`Pedido #${t.id}: a IA encontrou uma resposta.`);
            else if (t.agente_nome) avisar(`Pedido #${t.id} registado e atribuído a ${t.agente_nome}.`);
            else avisar(`Pedido #${t.id} registado. A equipa de apoio vai analisá-lo.`);
            mostrarPedido(t);
        } catch (e) {
            $("#erro-novo").innerHTML = caixaErro(e.message);
        }
    };
    $("#assunto").focus();
}

// ---------------------------------------------------------------- área da equipa

const filtrosEquipa = { atribuicao: null, estado: ESTADOS_ATIVOS, departamento_id: "", urgencia: "", q: "", ordem: "prioridade" };

async function vistaGestao() {
    if (!exigirPapel("agente", "admin")) return;
    const agente = eu().papel === "agente";
    if (filtrosEquipa.atribuicao === null) filtrosEquipa.atribuicao = agente ? "eu" : "";
    carregando();
    const f = filtrosEquipa;
    const [lista, cats] = await Promise.all([
        api("/tickets" + query({ estado: f.estado, departamento_id: f.departamento_id, urgencia: f.urgencia,
                                 agente: f.atribuicao, q: f.q, ordem: f.ordem })),
        categorias(),
    ]);
    const atribuicoes = agente
        ? [["eu", "Atribuídos a mim"], ["nenhum", "Sem agente (fila)"], ["", "Todos os que posso ver"]]
        : [["", "Todos"], ["nenhum", "Sem agente (fila)"]];

    pagina(`
    <div class="cabecalho">
        <h1>Pedidos</h1>
        <button class="botao pequeno secundario" id="btn-atualizar">Atualizar</button>
    </div>
    ${agente ? '<p class="suave">Vê os pedidos da sua categoria e os que ainda estão por triar.</p>' : ""}
    <div class="cartao">
        <form id="form-filtros" class="filtros" role="search">
            <div class="campo campo-largo">
                <label for="f-q">Pesquisar</label>
                <input id="f-q" type="search" value="${esc(f.q)}" placeholder="Assunto, descrição, nome ou n.º">
            </div>
            <div class="campo">
                <label for="f-atribuicao">Atribuição</label>
                <select id="f-atribuicao">${opcoes(atribuicoes, f.atribuicao)}</select>
            </div>
            <div class="campo">
                <label for="f-estado">Estado</label>
                <select id="f-estado">${opcoes([[ESTADOS_ATIVOS, "Em curso"], ["", "Todos"],
                    ...Object.entries(ESTADOS)], f.estado)}</select>
            </div>
            <div class="campo">
                <label for="f-categoria">Categoria</label>
                <select id="f-categoria">${opcoes([["", "Todas"], ["0", "Por triar"],
                    ...cats.map((c) => [c.id, c.nome])], f.departamento_id)}</select>
            </div>
            <div class="campo">
                <label for="f-prioridade">Prioridade</label>
                <select id="f-prioridade">${opcoes([["", "Todas"], ...Object.entries(PRIORIDADES)], f.urgencia)}</select>
            </div>
            <div class="campo">
                <label for="f-ordem">Ordenar por</label>
                <select id="f-ordem">${opcoes([["prioridade", "Prioridade"], ["recentes", "Mais recentes"]], f.ordem)}</select>
            </div>
            <div class="campo campo-botoes">
                <button class="botao">Filtrar</button>
                <button type="button" class="botao secundario" id="btn-limpar">Limpar</button>
            </div>
        </form>
        <p class="suave" aria-live="polite">${lista.length === 1 ? "1 pedido encontrado" : `${lista.length} pedidos encontrados`}</p>
        ${lista.length ? lista.map((t) => cartaoPedido(t, { equipa: true, assumir: agente })).join("")
            : vazio(f.atribuicao === "eu" && f.estado === ESTADOS_ATIVOS
                ? "Não tem pedidos em curso atribuídos a si. Veja a fila (Atribuição: Sem agente)."
                : "Nenhum pedido corresponde aos filtros.")}
    </div>`);

    // Os filtros aplicam-se logo ao mudar uma lista; a pesquisa ao carregar em Enter ou Filtrar.
    const aplicar = () => {
        Object.assign(f, {
            q: $("#f-q").value.trim(), atribuicao: $("#f-atribuicao").value, estado: $("#f-estado").value,
            departamento_id: $("#f-categoria").value, urgencia: $("#f-prioridade").value, ordem: $("#f-ordem").value,
        });
        router();
    };
    $("#form-filtros").onsubmit = (ev) => { ev.preventDefault(); aplicar(); };
    $$("#form-filtros select").forEach((s) => { s.onchange = aplicar; });
    $("#btn-limpar").onclick = () => {
        Object.assign(f, { atribuicao: agente ? "eu" : "", estado: ESTADOS_ATIVOS, departamento_id: "",
                           urgencia: "", q: "", ordem: "prioridade" });
        router();
    };
    $("#btn-atualizar").onclick = router;
    ligarAssumir();
}

// ---------------------------------------------------------------- detalhe do pedido

let pedidoEmCache = null;

// Mostra um pedido que acabou de vir do servidor, sem o voltar a pedir.
function mostrarPedido(t) {
    pedidoEmCache = t;
    const destino = "#/pedido/" + t.id;
    if (location.hash === destino) router();
    else location.hash = destino;
}

function mensagemHtml(m) {
    if (m.tipo === "sistema") {
        return `<li class="evento"><span>${esc(m.conteudo)}</span> <time>${esc(data(m.criado_em))}</time></li>`;
    }
    const autor = { ia: "Assistente IA", nota: `Nota interna · ${m.autor_nome || ""}` }[m.tipo] || m.autor_nome || "";
    return `<li class="msg msg-${esc(m.tipo)}">
        <small>${esc(autor)} · ${esc(data(m.criado_em))}</small>
        ${m.tipo === "nota" ? '<span class="sr-only">Visível só para a equipa de apoio.</span>' : ""}
        <div class="msg-texto">${esc(m.conteudo)}</div></li>`;
}

function botoesRequerente(t) {
    const b = [];
    if (t.estado === "resolvido_ia") {
        b.push(["fechar", "A resposta resolveu: fechar", "verde"], ["escalar", "Falar com um humano", "laranja"]);
    }
    if (t.estado === "resolvido") {
        b.push(["fechar", "Confirmar e fechar", "verde"], ["reabrir", "Não ficou resolvido", "laranja"]);
    }
    if (["aberto", "atribuido", "a_aguardar"].includes(t.estado)) b.push(["fechar", "Cancelar pedido", "secundario"]);
    return b.map(([acao, texto, cor]) => `<button class="botao ${cor}" data-acao="${acao}">${texto}</button>`).join("");
}

async function vistaPedido(id) {
    let t;
    if (pedidoEmCache && pedidoEmCache.id === id) {
        t = pedidoEmCache;
        pedidoEmCache = null;
    } else {
        carregando();
        t = await api("/tickets/" + id);
    }
    const u = eu();
    const equipa = eEquipa();
    const dono = t.utilizador_id === u.id;
    const fechado = t.estado === "fechado";
    const [cats, listaAgentes] = equipa ? await Promise.all([categorias(), agentes()]) : [[], []];
    const confianca = t.confianca_ia != null ? ` · confiança da IA ${Math.round(Number(t.confianca_ia) * 100)}%` : "";
    const voltar = equipa ? "#/gestao" : "#/pedidos";

    pagina(`
    <p><a href="${voltar}">← ${equipa ? "Voltar aos pedidos" : "Voltar aos meus pedidos"}</a></p>
    <div class="detalhe">
        <div>
            <div class="cartao">
                <div class="ticket-topo"><span class="suave">Pedido #${Number(t.id)}</span>
                    ${etiquetaEstado(t.estado)} ${etiquetaPrioridade(t.urgencia)}</div>
                <h1>${esc(t.assunto)}</h1>
                <dl class="meta">
                    <div><dt>Categoria</dt><dd>${esc(t.departamento_nome || "Por triar")}</dd></div>
                    <div><dt>Responsável</dt><dd>${esc(t.agente_nome || "Por atribuir")}</dd></div>
                    <div><dt>Submetido por</dt><dd>${esc(t.autor_nome)}${equipa ? ` <span class="suave">(${esc(PAPEIS[t.autor_papel] || "")})</span>` : ""}</dd></div>
                    <div><dt>Criado em</dt><dd>${esc(data(t.criado_em))}</dd></div>
                    <div><dt>Triagem</dt><dd>${esc((ORIGENS[t.origem_triagem] || "–") + confianca)}</dd></div>
                </dl>
                ${dono && t.estado === "a_aguardar" ? `
                <div class="alerta" role="status"><strong>A equipa precisa da sua resposta.</strong>
                    Leia a última mensagem e responda abaixo. O pedido volta a ser analisado assim que responder.</div>` : ""}
                <h2>Histórico</h2>
                <ol class="conversa" aria-label="Histórico do pedido">
                    <li class="msg msg-utilizador"><small>${esc(t.autor_nome)} · ${esc(data(t.criado_em))}</small>
                        <div class="msg-texto">${esc(t.descricao)}</div></li>
                    ${t.mensagens.map(mensagemHtml).join("")}
                </ol>
                ${dono ? `<div class="botoes">${botoesRequerente(t)}</div>` : ""}
            </div>

            ${fechado ? `<div class="cartao"><p class="suave">Este pedido está fechado. Se o problema voltar, submeta um
                <a href="${eRequerente() ? "#/novo" : "#/gestao"}">novo pedido</a>.</p></div>` : `
            <div class="cartao">
                <h2>${dono ? "Responder ou acrescentar informação" : "Responder"}</h2>
                <div id="erro-resposta"></div>
                <form id="form-resposta" novalidate>
                    <div class="campo">
                        <label for="resposta" class="sr-only">Mensagem</label>
                        <textarea id="resposta" rows="4" maxlength="5000"
                            placeholder="${dono ? "Escreva aqui a sua mensagem…" : "Mensagem para quem submeteu o pedido, ou nota interna para a equipa…"}"></textarea>
                    </div>
                    <div class="botoes">
                        <button class="botao" data-envio="publica">${dono ? "Enviar" : "Enviar resposta"}</button>
                        ${equipa && !dono ? '<button class="botao nota" data-envio="interna">Guardar como nota interna</button>' : ""}
                    </div>
                    ${equipa && !dono ? '<p class="ajuda">As notas internas só são visíveis para a equipa de apoio.</p>' : ""}
                </form>
            </div>`}
        </div>

        ${equipa ? painelGestao(t, cats, listaAgentes) : ""}
    </div>`);

    $$("[data-acao]").forEach((botao) => {
        botao.onclick = async () => {
            const acao = botao.dataset.acao;
            if (acao === "fechar" && !confirm("Fechar este pedido? Depois de fechado não pode receber mensagens.")) return;
            try {
                const novo = await comBotao(botao, "Aguarde…", () =>
                    api(`/tickets/${t.id}/acoes`, { metodo: "POST", corpo: { acao } }));
                avisar({ fechar: "Pedido fechado.", escalar: "Pedido encaminhado para a equipa de apoio.",
                         reabrir: "Pedido reaberto.", assumir: "Ficou com este pedido." }[acao]);
                mostrarPedido(novo);
            } catch (e) {
                avisar(e.message, true);
            }
        };
    });

    if ($("#form-resposta")) {
        let envio = "publica";
        $$("[data-envio]").forEach((b) => { b.onclick = () => { envio = b.dataset.envio; }; });
        $("#form-resposta").onsubmit = async (ev) => {
            ev.preventDefault();
            const texto = $("#resposta").value.trim();
            if (!texto) {
                $("#erro-resposta").innerHTML = caixaErro("Escreva uma mensagem antes de enviar.");
                $("#resposta").focus();
                return;
            }
            const botao = ev.submitter || $(`[data-envio="${envio}"]`);
            try {
                const novo = await comBotao(botao, "A enviar…", () => api(`/tickets/${t.id}/mensagens`, {
                    metodo: "POST", corpo: { conteudo: texto, interna: envio === "interna" },
                }));
                avisar(envio === "interna" ? "Nota interna guardada." : "Mensagem enviada.");
                mostrarPedido(novo);
            } catch (e) {
                $("#erro-resposta").innerHTML = caixaErro(e.message);
            }
        };
    }

    if (equipa) ligarGestao(t, listaAgentes);
}

function painelGestao(t, cats, listaAgentes) {
    const u = eu();
    const estados = Object.entries(ESTADOS).filter(([k]) => k !== "resolvido_ia" || t.estado === "resolvido_ia");
    return `
    <aside class="cartao painel-gestao" aria-labelledby="titulo-gestao">
        <h2 id="titulo-gestao">Gestão do pedido</h2>
        ${u.papel === "agente" && t.estado === "aberto" && !t.agente_id
            ? '<button class="botao largo" data-acao="assumir">Assumir este pedido</button>' : ""}
        <div id="erro-gestao"></div>
        <form id="form-gestao">
            <div class="campo">
                <label for="g-estado">Estado</label>
                <select id="g-estado">${estados.map(([k, v]) =>
                    `<option value="${k}" ${k === t.estado ? "selected" : ""} ${k === "resolvido_ia" ? "disabled" : ""}>${v}</option>`).join("")}</select>
            </div>
            <div class="campo">
                <label for="g-categoria">Categoria</label>
                <select id="g-categoria">${t.departamento_id ? "" : '<option value="" selected>Por triar</option>'}
                    ${opcoes([...cats.map((c) => [c.id, c.nome]),
                              ...(t.departamento_id && !cats.some((c) => c.id === t.departamento_id)
                                  ? [[t.departamento_id, `${t.departamento_nome} (inativa)`]] : [])], t.departamento_id)}</select>
            </div>
            <div class="campo">
                <label for="g-prioridade">Prioridade</label>
                <select id="g-prioridade">${t.urgencia ? "" : '<option value="" selected>Por definir</option>'}
                    ${opcoes(Object.entries(PRIORIDADES), t.urgencia)}</select>
            </div>
            <div class="campo">
                <label for="g-agente">Responsável</label>
                <select id="g-agente"></select>
                <small class="ajuda" id="ajuda-agente"></small>
            </div>
            <button class="botao largo" id="btn-gestao">Guardar alterações</button>
        </form>
    </aside>`;
}

function ligarGestao(t, listaAgentes) {
    const u = eu();
    const meuDep = u.departamento_id;

    // A lista de agentes depende da categoria escolhida.
    const desenharAgentes = () => {
        const dep = $("#g-categoria").value ? Number($("#g-categoria").value) : null;
        let possiveis = listaAgentes.filter((a) => dep === null || a.departamento_id === dep);
        if (u.papel === "agente") possiveis = possiveis.filter((a) => a.departamento_id === meuDep);
        const atual = dep === t.departamento_id || dep === null ? t.agente_id : null;
        // O responsável atual pode já não estar na lista (ex.: deixou de ser agente): mantém-se visível.
        if (atual && !possiveis.some((a) => a.id === atual)) {
            possiveis = [{ id: atual, nome: t.agente_nome, tickets_ativos: "–", max_tickets_ativos: "–", disponivel: false }, ...possiveis];
        }
        $("#g-agente").innerHTML = `<option value="">Sem responsável (fica na fila)</option>` +
            possiveis.map((a) => `<option value="${Number(a.id)}" ${a.id === atual ? "selected" : ""}>
                ${esc(a.nome)} (${esc(a.tickets_ativos)}/${esc(a.max_tickets_ativos)})${a.disponivel ? "" : " · indisponível"}</option>`).join("");
        $("#ajuda-agente").textContent = possiveis.length
            ? "Entre parênteses: pedidos em curso / carga máxima."
            : "Não há agentes disponíveis para esta categoria.";
    };
    desenharAgentes();
    $("#g-categoria").onchange = desenharAgentes;

    $("#form-gestao").onsubmit = async (ev) => {
        ev.preventDefault();
        const corpo = {};
        const estado = $("#g-estado").value;
        const dep = $("#g-categoria").value ? Number($("#g-categoria").value) : null;
        const prioridade = $("#g-prioridade").value || null;
        const agente = $("#g-agente").value ? Number($("#g-agente").value) : null;
        if (estado !== t.estado) corpo.estado = estado;
        if (dep !== null && dep !== t.departamento_id) corpo.departamento_id = dep;
        if (prioridade && prioridade !== t.urgencia) corpo.urgencia = prioridade;
        if (agente !== t.agente_id && !(corpo.estado === "aberto" && agente === null)) corpo.agente_id = agente;
        if (!Object.keys(corpo).length) {
            $("#erro-gestao").innerHTML = caixaErro("Não alterou nenhum campo.");
            return;
        }
        if (corpo.estado === "fechado" && !confirm("Fechar este pedido? Deixa de poder receber mensagens.")) return;
        $("#erro-gestao").innerHTML = "";
        try {
            const novo = await comBotao($("#btn-gestao"), "A guardar…", () =>
                api(`/tickets/${t.id}`, { metodo: "PATCH", corpo }));
            cache.agentes = null;
            avisar("Pedido atualizado.");
            mostrarPedido(novo);
        } catch (e) {
            $("#erro-gestao").innerHTML = caixaErro(e.message);
        }
    };
}

// ---------------------------------------------------------------- painel do administrador

function barras(contagens, rotulos = {}) {
    const entradas = Object.entries(contagens);
    if (!entradas.length) return '<p class="vazio">Sem dados.</p>';
    const maximo = Math.max(1, ...entradas.map(([, v]) => v));
    return entradas.map(([k, v]) => `
        <div class="barra-linha"><span>${esc(rotulos[k] || k)}</span>
            <div class="barra" role="img" aria-label="${esc(rotulos[k] || k)}: ${Number(v)}"><div style="width:${(v / maximo) * 100}%"></div></div>
            <strong>${Number(v)}</strong></div>`).join("");
}

let resultadoCsp = null;   // resultado da última distribuição, mostrado após recarregar o painel

async function vistaPainel() {
    if (!exigirPapel("admin")) return;
    carregando();
    const [s, listaAgentes] = await Promise.all([api("/estatisticas"), agentes(true)]);
    const numero = (n, texto, filtro) => `<a class="numero" href="#/gestao" data-filtro="${esc(filtro)}">
        <strong>${Number(n || 0)}</strong><span>${texto}</span></a>`;

    pagina(`
    <div class="cabecalho"><h1>Painel</h1><button class="botao pequeno secundario" id="btn-atualizar">Atualizar</button></div>
    <div class="grelha-3" style="margin-bottom:20px">
        ${numero(s.por_estado.aberto, "Novos, sem agente", "aberto")}
        ${numero(s.por_estado.atribuido, "Em análise", "atribuido")}
        ${numero(s.por_estado.a_aguardar, "A aguardar resposta", "a_aguardar")}
        ${numero(s.respondidos_ia, "Respondidos pela IA", "resolvido_ia")}
        ${numero(s.por_origem.fallback, "Para a fila por falha da IA", "")}
    </div>
    <div class="grelha">
        <div class="cartao"><h2>Por categoria</h2>${barras(s.por_departamento)}</div>
        <div class="cartao"><h2>Por estado</h2>${barras(s.por_estado, ESTADOS)}</div>
    </div>
    <div class="cartao">
        <div class="cabecalho">
            <h2>Agentes</h2>
            <button class="botao" id="btn-distribuir">Distribuir a fila com IA (CSP)</button>
        </div>
        <p class="suave">Restrições usadas na atribuição automática (CSP): especialidade, carga máxima e horário.
            A distribuição atribui de uma vez todos os pedidos da fila, dando prioridade aos mais urgentes
            e equilibrando a carga. Os dados dos agentes editam-se em <a href="#/admin">Administração</a>.</p>
        <div id="resultado-csp"></div>
        <div class="tabela-scroll"><table>
            <thead><tr><th>Agente</th><th>Categoria</th><th>Horário</th><th>Carga</th><th>Disponível</th></tr></thead>
            <tbody>${listaAgentes.map((a) => {
                const cheio = a.tickets_ativos >= a.max_tickets_ativos;
                const pct = Math.min(100, (a.tickets_ativos / a.max_tickets_ativos) * 100);
                return `<tr>
                    <td>${esc(a.nome)}<br><span class="suave">${esc(a.email)}</span></td>
                    <td>${esc(a.departamento_nome)}</td>
                    <td>${esc(a.hora_inicio)}–${esc(a.hora_fim)}</td>
                    <td style="min-width:120px"><div class="barra ${cheio ? "cheia" : ""}"><div style="width:${pct}%"></div></div>
                        <span class="suave">${Number(a.tickets_ativos)} / ${Number(a.max_tickets_ativos)}</span></td>
                    <td><button class="botao pequeno ${a.disponivel ? "verde" : "secundario"}" aria-pressed="${a.disponivel}"
                        aria-label="${esc(a.nome)} disponível: ${a.disponivel ? "sim" : "não"}"
                        data-agente="${Number(a.id)}" data-disponivel="${a.disponivel}">${a.disponivel ? "Sim" : "Não"}</button></td>
                </tr>`;
            }).join("") || '<tr><td colspan="5" class="vazio">Não há agentes ativos.</td></tr>'}</tbody>
        </table></div>
    </div>
    <div class="cartao" id="cartao-modelo">
        <h2>Modelo de IA (triagem)</h2>
        <p class="vazio">A carregar as métricas…</p>
    </div>`);

    $("#btn-atualizar").onclick = router;
    $$("[data-filtro]").forEach((a) => {
        a.onclick = () => {
            Object.assign(filtrosEquipa, { atribuicao: "", estado: a.dataset.filtro, departamento_id: "", urgencia: "", q: "" });
        };
    });
    $("#btn-distribuir").onclick = async () => {
        try {
            const r = await comBotao($("#btn-distribuir"), "A distribuir…", () => api("/fila/distribuir", { metodo: "POST" }));
            const linhas = (r.detalhe || []).map((d) => `<tr><td><a href="#/pedido/${Number(d.ticket)}">#${Number(d.ticket)}</a></td>
                <td>${d.agente ? esc(d.agente) : `<span class="suave">Fica na fila: ${esc(d.motivo || "")}</span>`}</td></tr>`).join("");
            resultadoCsp = `
                <div class="sucesso" role="status">
                    ${Number(r.atribuidos)} pedido(s) atribuído(s), ${Number(r.na_fila)} na fila.
                    ${r.hora ? `CSP resolvido às ${esc(r.hora)} pela IA ${esc(r.instancia)}: ${Number(r.nos_explorados)} nós explorados em ${esc(r.tempo_ms)} ms${r.otimo ? " (solução ótima)" : ""}.` : esc(r.mensagem || "")}
                </div>${linhas ? `<table style="margin-bottom:24px"><tbody>${linhas}</tbody></table>` : ""}`;
            router();
        } catch (e) {
            avisar(e.message, true);
        }
    };
    if (resultadoCsp) {
        $("#resultado-csp").innerHTML = resultadoCsp;
        resultadoCsp = null;
    }

    carregarModelo();

    $$("[data-agente]").forEach((botao) => {
        botao.onclick = async () => {
            try {
                await comBotao(botao, "…", () => api("/agentes/" + botao.dataset.agente, {
                    metodo: "PATCH", corpo: { disponivel: botao.dataset.disponivel !== "true" },
                }));
                router();
            } catch (e) {
                avisar(e.message, true);
            }
        };
    });
}

async function carregarModelo() {
    const cartao = $("#cartao-modelo");
    let m;
    try {
        m = await api("/ia/modelo");
    } catch (e) {
        if (cartao) cartao.innerHTML = `<h2>Modelo de IA (triagem)</h2>${vazio(e.message)}`;
        return;
    }
    if (!cartao || !document.body.contains(cartao)) return;
    const pct = (v) => `${(Number(v) * 100).toFixed(1)}%`;
    const matriz = (r) => `<table style="width:auto"><caption class="sr-only">Matriz de confusão</caption>
        <thead><tr><th>real \\ previsto</th>
        ${r.classes.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>
        ${r.matriz_confusao.map((linha, i) => `<tr><th>${esc(r.classes[i])}</th>
            ${linha.map((v, j) => `<td style="${i === j ? "font-weight:700;color:var(--verde)" : ""}">${Number(v)}</td>`).join("")}</tr>`).join("")}
        </tbody></table>`;
    const bloco = (titulo, r) => `<div><h3>${titulo}</h3>
        <p>Exatidão <strong>${pct(r.exatidao)}</strong> · F1 macro <strong>${pct(r.f1_macro)}</strong></p>${matriz(r)}</div>`;
    cartao.innerHTML = `
        <h2>Modelo de IA (triagem)</h2>
        <p class="suave">${esc(m.modelo)}. ${Number(m.exemplos)} exemplos rotulados.
            ${esc(m.validacao)}: o modelo é sempre testado com pedidos que não viu no treino.</p>
        <div class="grelha">
            ${bloco("Categoria", m.departamento)}
            ${bloco("Prioridade (ML + regra temporal)", m.urgencia_hibrida)}
        </div>`;
}

// ---------------------------------------------------------------- administração

const filtrosAdmin = { q: "", papel: "" };
let edicao = null;   // { tipo: "utilizador" | "categoria", dados }

async function vistaAdmin() {
    if (!exigirPapel("admin")) return;
    carregando();
    const [utilizadores, cats] = await Promise.all([
        api("/admin/utilizadores" + query(filtrosAdmin)),
        api("/departamentos?todas=true"),
    ]);
    const ativas = cats.filter((c) => c.ativo);
    const ed = edicao;
    const uEd = ed && ed.tipo === "utilizador" ? ed.dados : null;
    const cEd = ed && ed.tipo === "categoria" ? ed.dados : null;

    pagina(`
    <div class="cabecalho"><h1>Administração</h1></div>
    <nav class="ancoras" aria-label="Secções"><a href="#sec-utilizadores" data-ancora>Utilizadores e agentes</a>
        <a href="#sec-categorias" data-ancora>Categorias</a></nav>

    <section class="cartao" id="sec-utilizadores" aria-labelledby="t-utilizadores">
        <div class="cabecalho">
            <h2 id="t-utilizadores">Utilizadores e agentes</h2>
            <button class="botao pequeno" id="btn-novo-utilizador">Novo utilizador</button>
        </div>
        ${uEd ? formUtilizador(uEd, ativas) : ""}
        <form id="form-filtro-utilizadores" class="filtros" role="search">
            <div class="campo campo-largo"><label for="fu-q">Pesquisar</label>
                <input id="fu-q" type="search" value="${esc(filtrosAdmin.q)}" placeholder="Nome ou email"></div>
            <div class="campo"><label for="fu-papel">Papel</label>
                <select id="fu-papel">${opcoes([["", "Todos"], ...Object.entries(PAPEIS)], filtrosAdmin.papel)}</select></div>
            <div class="campo campo-botoes"><button class="botao">Filtrar</button></div>
        </form>
        <div class="tabela-scroll"><table>
            <thead><tr><th>Nome</th><th>Papel</th><th>Categoria e horário</th><th>Estado</th><th><span class="sr-only">Ações</span></th></tr></thead>
            <tbody>${utilizadores.map((x) => `<tr class="${x.ativo ? "" : "inativo"}">
                <td>${esc(x.nome)}<br><span class="suave">${esc(x.email)}</span></td>
                <td>${esc(PAPEIS[x.papel] || x.papel)}</td>
                <td>${x.papel === "agente" && x.departamento_nome
                    ? `${esc(x.departamento_nome)}<br><span class="suave">${esc(x.hora_inicio)}–${esc(x.hora_fim)} · máx. ${Number(x.max_tickets_ativos)}${x.disponivel ? "" : " · indisponível"}</span>`
                    : '<span class="suave">–</span>'}</td>
                <td>${x.ativo ? '<span class="etiqueta e-resolvido">Ativo</span>' : '<span class="etiqueta e-fechado">Inativo</span>'}</td>
                <td><button class="botao pequeno secundario" data-editar-utilizador="${Number(x.id)}"
                    aria-label="Editar ${esc(x.nome)}">Editar</button></td>
            </tr>`).join("") || `<tr><td colspan="5">${vazio("Nenhum utilizador encontrado.")}</td></tr>`}</tbody>
        </table></div>
    </section>

    <section class="cartao" id="sec-categorias" aria-labelledby="t-categorias">
        <div class="cabecalho">
            <h2 id="t-categorias">Categorias</h2>
            <button class="botao pequeno" id="btn-nova-categoria">Nova categoria</button>
        </div>
        <p class="suave">Cada categoria é atendida pelos agentes dessa categoria. A IA só sabe sugerir as categorias
            com que foi treinada (IT, FIN e ACAD); as restantes são escolhidas por quem submete ou pela equipa.</p>
        ${cEd ? formCategoria(cEd) : ""}
        <div class="tabela-scroll"><table>
            <thead><tr><th>Código</th><th>Nome</th><th>Pedidos</th><th>Agentes</th><th>Estado</th><th><span class="sr-only">Ações</span></th></tr></thead>
            <tbody>${cats.map((c) => `<tr class="${c.ativo ? "" : "inativo"}">
                <td><code>${esc(c.codigo)}</code></td>
                <td>${esc(c.nome)}<br><span class="suave">${esc(c.descricao || "")}</span></td>
                <td>${Number(c.tickets)}</td><td>${Number(c.agentes)}</td>
                <td>${c.ativo ? '<span class="etiqueta e-resolvido">Ativa</span>' : '<span class="etiqueta e-fechado">Inativa</span>'}</td>
                <td><div class="botoes">
                    <button class="botao pequeno secundario" data-editar-categoria="${Number(c.id)}" aria-label="Editar ${esc(c.nome)}">Editar</button>
                    <button class="botao pequeno secundario" data-ativar-categoria="${Number(c.id)}" data-ativo="${c.ativo}">
                        ${c.ativo ? "Desativar" : "Ativar"}</button>
                </div></td></tr>`).join("")}</tbody>
        </table></div>
    </section>`);

    // Âncoras internas sem mudar a rota
    $$("[data-ancora]").forEach((a) => {
        a.onclick = (ev) => { ev.preventDefault(); $(a.getAttribute("href")).scrollIntoView({ behavior: "smooth" }); };
    });

    $("#form-filtro-utilizadores").onsubmit = (ev) => {
        ev.preventDefault();
        filtrosAdmin.q = $("#fu-q").value.trim();
        filtrosAdmin.papel = $("#fu-papel").value;
        router();
    };
    $("#fu-papel").onchange = () => $("#form-filtro-utilizadores").requestSubmit();

    $("#btn-novo-utilizador").onclick = () => { edicao = { tipo: "utilizador", dados: { novo: true, papel: "estudante" } }; router(); };
    $("#btn-nova-categoria").onclick = () => { edicao = { tipo: "categoria", dados: { novo: true } }; router(); };
    $$("[data-editar-utilizador]").forEach((b) => {
        b.onclick = () => {
            edicao = { tipo: "utilizador", dados: utilizadores.find((x) => x.id === Number(b.dataset.editarUtilizador)) };
            router();
        };
    });
    $$("[data-editar-categoria]").forEach((b) => {
        b.onclick = () => {
            edicao = { tipo: "categoria", dados: cats.find((c) => c.id === Number(b.dataset.editarCategoria)) };
            router();
        };
    });
    $$("[data-ativar-categoria]").forEach((b) => {
        b.onclick = async () => {
            const ativar = b.dataset.ativo !== "true";
            if (!ativar && !confirm("Desativar esta categoria? Deixa de aparecer nos formulários; os pedidos existentes mantêm-se.")) return;
            try {
                await comBotao(b, "…", () => api(`/admin/categorias/${b.dataset.ativarCategoria}`, { metodo: "PATCH", corpo: { ativo: ativar } }));
                cache.categorias = null;
                avisar(ativar ? "Categoria ativada." : "Categoria desativada.");
                router();
            } catch (e) {
                avisar(e.message, true);
            }
        };
    });

    if (uEd) ligarFormUtilizador(uEd);
    if (cEd) ligarFormCategoria(cEd);
    const form = $("#form-utilizador") || $("#form-categoria");
    if (form) {
        form.scrollIntoView({ block: "center" });
        form.querySelector("input, select").focus();
    }
}

function formUtilizador(x, cats) {
    const agente = x.papel === "agente";
    return `
    <form id="form-utilizador" class="formulario-edicao" novalidate aria-labelledby="t-form-utilizador">
        <h3 id="t-form-utilizador">${x.novo ? "Novo utilizador" : `Editar ${esc(x.nome)}`}</h3>
        <div id="erro-utilizador"></div>
        <div class="grelha">
            <div class="campo"><label for="fu-nome">Nome</label>
                <input id="fu-nome" required minlength="2" maxlength="120" value="${esc(x.nome || "")}"></div>
            <div class="campo"><label for="fu-email">Email</label>
                <input id="fu-email" type="email" required maxlength="190" value="${esc(x.email || "")}" ${x.novo ? "" : "disabled"}></div>
            <div class="campo"><label for="fu-papel-ed">Papel</label>
                <select id="fu-papel-ed">${opcoes(Object.entries(PAPEIS), x.papel)}</select></div>
            <div class="campo"><label for="fu-password">${x.novo ? "Password inicial" : "Nova password (opcional)"}</label>
                <input id="fu-password" type="password" minlength="8" maxlength="128" autocomplete="new-password"
                       aria-describedby="ajuda-fu-password">
                <small id="ajuda-fu-password" class="ajuda">Pelo menos 8 caracteres.${x.novo ? " Transmita-a à pessoa por um canal seguro." : ""}</small></div>
        </div>
        <fieldset id="campos-agente" ${agente ? "" : "hidden"}>
            <legend>Dados de agente de apoio</legend>
            <div class="grelha-3">
                <div class="campo"><label for="fu-cat">Categoria</label>
                    <select id="fu-cat">${opcoes(cats.map((c) => [c.id, c.nome]), x.departamento_id)}</select></div>
                <div class="campo"><label for="fu-max">Carga máxima</label>
                    <input id="fu-max" type="number" min="1" max="50" value="${esc(x.max_tickets_ativos || 5)}"></div>
                <div class="campo"><label for="fu-inicio">Início do turno</label>
                    <input id="fu-inicio" type="time" value="${esc(x.hora_inicio || "09:00")}"></div>
                <div class="campo"><label for="fu-fim">Fim do turno</label>
                    <input id="fu-fim" type="time" value="${esc(x.hora_fim || "18:00")}"></div>
                <div class="campo campo-check"><label><input id="fu-disp" type="checkbox" ${x.disponivel === false ? "" : "checked"}>
                    Disponível para atribuição</label></div>
            </div>
        </fieldset>
        ${x.novo ? "" : `<div class="campo campo-check"><label><input id="fu-ativo" type="checkbox" ${x.ativo ? "checked" : ""}>
            Conta ativa</label> <small class="ajuda">Uma conta inativa não consegue entrar. Os pedidos em curso de um agente desativado voltam à fila.</small></div>`}
        <div class="botoes">
            <button class="botao" id="btn-guardar-utilizador">${x.novo ? "Criar utilizador" : "Guardar"}</button>
            <button type="button" class="botao secundario" data-cancelar>Cancelar</button>
        </div>
    </form>`;
}

function ligarFormUtilizador(x) {
    $("#fu-papel-ed").onchange = () => { $("#campos-agente").hidden = $("#fu-papel-ed").value !== "agente"; };
    $("[data-cancelar]").onclick = () => { edicao = null; router(); };
    $("#form-utilizador").onsubmit = async (ev) => {
        ev.preventDefault();
        const papel = $("#fu-papel-ed").value;
        const nome = $("#fu-nome").value.trim();
        const email = $("#fu-email").value.trim();
        const password = $("#fu-password").value;
        const erros = [];
        if (nome.length < 2) erros.push("Indique o nome.");
        if (x.novo && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) erros.push("Indique um email válido.");
        if ((x.novo || password) && password.length < 8) erros.push("A password tem de ter pelo menos 8 caracteres.");
        if (papel === "agente" && !$("#fu-cat").value) erros.push("Escolha a categoria do agente.");
        if (papel === "agente" && $("#fu-inicio").value >= $("#fu-fim").value) erros.push("O fim do turno tem de ser depois do início.");
        if (erros.length) {
            $("#erro-utilizador").innerHTML = caixaErro(erros.join(" "));
            return;
        }
        const corpo = { nome, papel };
        if (papel === "agente") {
            Object.assign(corpo, {
                departamento_id: Number($("#fu-cat").value), max_tickets_ativos: Number($("#fu-max").value),
                hora_inicio: $("#fu-inicio").value, hora_fim: $("#fu-fim").value, disponivel: $("#fu-disp").checked,
            });
        }
        if (x.novo) Object.assign(corpo, { email, password });
        else {
            corpo.ativo = $("#fu-ativo").checked;
            if (password) corpo.nova_password = password;
        }
        try {
            await comBotao($("#btn-guardar-utilizador"), "A guardar…", () => x.novo
                ? api("/admin/utilizadores", { metodo: "POST", corpo })
                : api(`/admin/utilizadores/${x.id}`, { metodo: "PATCH", corpo }));
            cache.agentes = null;
            avisar(x.novo ? "Utilizador criado." : "Alterações guardadas.");
            edicao = null;
            router();
        } catch (e) {
            $("#erro-utilizador").innerHTML = caixaErro(e.message);
        }
    };
}

function formCategoria(c) {
    return `
    <form id="form-categoria" class="formulario-edicao" novalidate aria-labelledby="t-form-categoria">
        <h3 id="t-form-categoria">${c.novo ? "Nova categoria" : `Editar ${esc(c.nome)}`}</h3>
        <div id="erro-categoria"></div>
        <div class="grelha-3">
            <div class="campo"><label for="fc-codigo">Código</label>
                <input id="fc-codigo" maxlength="10" pattern="[A-Za-z0-9]{2,10}" value="${esc(c.codigo || "")}" ${c.novo ? "required" : "disabled"}
                       aria-describedby="ajuda-fc-codigo">
                <small id="ajuda-fc-codigo" class="ajuda">2 a 10 letras ou números, sem espaços (ex.: BIB).</small></div>
            <div class="campo"><label for="fc-nome">Nome</label>
                <input id="fc-nome" required minlength="2" maxlength="100" value="${esc(c.nome || "")}"></div>
            <div class="campo"><label for="fc-descricao">Descrição</label>
                <input id="fc-descricao" maxlength="255" value="${esc(c.descricao || "")}"></div>
        </div>
        <div class="botoes">
            <button class="botao" id="btn-guardar-categoria">${c.novo ? "Criar categoria" : "Guardar"}</button>
            <button type="button" class="botao secundario" data-cancelar>Cancelar</button>
        </div>
    </form>`;
}

function ligarFormCategoria(c) {
    $("[data-cancelar]").onclick = () => { edicao = null; router(); };
    $("#form-categoria").onsubmit = async (ev) => {
        ev.preventDefault();
        const nome = $("#fc-nome").value.trim();
        const codigo = $("#fc-codigo").value.trim();
        if (c.novo && !/^[A-Za-z0-9]{2,10}$/.test(codigo)) {
            $("#erro-categoria").innerHTML = caixaErro("O código tem de ter 2 a 10 letras ou números, sem espaços.");
            return;
        }
        if (nome.length < 2) {
            $("#erro-categoria").innerHTML = caixaErro("Indique o nome da categoria.");
            return;
        }
        const corpo = { nome, descricao: $("#fc-descricao").value.trim() };
        if (c.novo) corpo.codigo = codigo;
        try {
            await comBotao($("#btn-guardar-categoria"), "A guardar…", () => c.novo
                ? api("/admin/categorias", { metodo: "POST", corpo })
                : api(`/admin/categorias/${c.id}`, { metodo: "PATCH", corpo }));
            cache.categorias = null;
            avisar(c.novo ? "Categoria criada." : "Categoria atualizada.");
            edicao = null;
            router();
        } catch (e) {
            $("#erro-categoria").innerHTML = caixaErro(e.message);
        }
    };
}

// ---------------------------------------------------------------- base de conhecimento

async function vistaConhecimento() {
    carregando();
    const pesquisa = vistaConhecimento.pesquisa || "";
    const [artigos, cats] = await Promise.all([
        api("/artigos?q=" + encodeURIComponent(pesquisa)),
        categorias(),
    ]);
    const podeCriar = eEquipa();

    pagina(`
    <div class="cabecalho"><h1>Base de conhecimento</h1></div>
    <div class="cartao">
        <form id="form-pesquisa" class="filtros" role="search">
            <div class="campo campo-largo"><label for="pesquisa">Pesquisar</label>
                <input id="pesquisa" type="search" value="${esc(pesquisa)}" placeholder="Ex.: wifi, propinas, certidão"></div>
            <div class="campo campo-botoes"><button class="botao">Pesquisar</button></div>
        </form>
        <p class="suave" aria-live="polite">${artigos.length} artigo(s). A IA usa estes artigos para responder automaticamente aos pedidos.</p>
        ${artigos.map((a) => `
            <details class="artigo">
                <summary>${esc(a.titulo)} <span class="etiqueta contorno">${esc(a.departamento_nome)}</span></summary>
                <p>${esc(a.conteudo)}</p>
                <span class="suave">Palavras-chave: ${esc(a.palavras_chave || "–")}</span>
            </details>`).join("") || vazio("Nenhum artigo encontrado. Tente outras palavras ou submeta um pedido.")}
    </div>

    ${podeCriar ? `
    <div class="cartao">
        <h2>Novo artigo</h2>
        <div id="erro-artigo"></div>
        <form id="form-artigo">
            <div class="grelha">
                <div class="campo"><label for="ar-titulo">Título</label>
                    <input id="ar-titulo" required minlength="3" maxlength="200"></div>
                <div class="campo"><label for="ar-dep">Categoria</label>
                    <select id="ar-dep">${cats.map((d) => `<option value="${Number(d.id)}">${esc(d.nome)}</option>`).join("")}</select></div>
            </div>
            <div class="campo"><label for="ar-conteudo">Conteúdo</label>
                <textarea id="ar-conteudo" rows="5" required minlength="10" maxlength="10000"></textarea></div>
            <div class="campo"><label for="ar-chave">Palavras-chave (separadas por vírgulas)</label>
                <input id="ar-chave" maxlength="255"></div>
            <button class="botao" id="btn-artigo">Guardar artigo</button>
        </form>
    </div>` : ""}`);

    $("#form-pesquisa").onsubmit = (ev) => {
        ev.preventDefault();
        vistaConhecimento.pesquisa = $("#pesquisa").value;
        router();
    };

    if (podeCriar) {
        $("#form-artigo").onsubmit = async (ev) => {
            ev.preventDefault();
            try {
                await comBotao($("#btn-artigo"), "A guardar…", () => api("/artigos", {
                    metodo: "POST",
                    corpo: {
                        departamento_id: Number($("#ar-dep").value),
                        titulo: $("#ar-titulo").value,
                        conteudo: $("#ar-conteudo").value,
                        palavras_chave: $("#ar-chave").value,
                    },
                }));
                avisar("Artigo guardado. A IA passa a usá-lo dentro de um minuto.");
                router();
            } catch (e) {
                $("#erro-artigo").innerHTML = caixaErro(e.message);
            }
        };
    }
}

// ---------------------------------------------------------------- auditoria

async function vistaAuditoria() {
    if (!exigirPapel("admin")) return;
    carregando();
    const registos = await api("/auditoria");
    pagina(`
    <div class="cabecalho"><h1>Auditoria</h1><button class="botao pequeno secundario" id="btn-atualizar">Atualizar</button></div>
    <div class="cartao">
        <p class="suave">Últimas 100 operações. A coluna Backend mostra que instância registou cada operação.</p>
        <div class="tabela-scroll"><table>
            <thead><tr><th>Data</th><th>Ação</th><th>Utilizador</th><th>Detalhe</th><th>IP</th><th>Backend</th></tr></thead>
            <tbody>${registos.map((r) => `<tr>
                <td>${esc(data(r.criado_em))}</td><td>${esc(r.acao)}</td>
                <td>${esc(r.utilizador_nome || "–")}</td><td>${esc(r.detalhe || "")}</td>
                <td>${esc(r.ip || "")}</td><td>${esc(r.no_backend || "")}</td></tr>`).join("")
                || `<tr><td colspan="6">${vazio("Ainda não há registos.")}</td></tr>`}
            </tbody>
        </table></div>
    </div>`);
    $("#btn-atualizar").onclick = router;
}

// ---------------------------------------------------------------- estado do sistema (rodapé)

async function verificarSistema() {
    const el = $("#estado-sistema");
    try {
        const r = await fetch("/api/health", { cache: "no-store" });
        const no = r.headers.get("X-Backend-Node");
        if (no) $("#no-backend").textContent = no;
        const h = await r.json();
        const ponto = (ok, texto) => `<span class="ponto ${ok ? "ok" : "down"}" aria-hidden="true"></span>${texto}${ok ? "" : '<span class="sr-only"> (em baixo)</span>'}`;
        el.innerHTML = ponto(h.db_primary === "ok", "BD primária")
            + ponto(h.db_replica === "ok", "BD réplica")
            + Object.entries(h.ia || {}).map(([nome, estado]) =>
                ponto(estado === "ok", "IA " + nome.replace("ai", ""))).join("");
    } catch (e) {
        el.innerHTML = '<span class="ponto down" aria-hidden="true"></span>Backend indisponível';
    }
}

// "Saltar para o conteúdo" sem mexer no endereço (que é usado para a navegação)
$(".saltar").onclick = (ev) => {
    ev.preventDefault();
    conteudo.focus();
};

verificarSistema();
setInterval(verificarSistema, 10000);
router();
