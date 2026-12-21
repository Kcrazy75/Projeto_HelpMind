import { lazy, Suspense, useEffect, type ReactNode } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import type { Papel } from "./api/tipos";
import { Layout } from "./componentes/Layout";
import { Carregar, Vazio } from "./componentes/ui";
import { useSessao } from "./sessao";
import { Entrar } from "./paginas/Entrar";
import { MeusPedidos } from "./paginas/MeusPedidos";
import { NovoPedido } from "./paginas/NovoPedido";
import { PaginaPedido } from "./paginas/Pedido";
import { Fila } from "./paginas/Fila";
import { RevisaoIA } from "./paginas/RevisaoIA";
import { Conhecimento } from "./paginas/Conhecimento";
import { Respostas } from "./paginas/Respostas";
import { Administracao } from "./paginas/Administracao";
import { Auditoria } from "./paginas/Auditoria";
import { MinhaConta } from "./paginas/Conta";
import { ConfigurarDoisPassos } from "./paginas/ConfigurarDoisPassos";

// O painel traz a biblioteca de gráficos: só é descarregado quando um administrador o abre.
// A secção Sistema também usa a biblioteca de gráficos: só é descarregada quando um administrador a abre.
const Sistema = lazy(() => import("./paginas/Sistema").then((m) => ({ default: m.Sistema })));
const PainelAdmin = lazy(() => import("./paginas/Painel").then((m) => ({ default: m.PainelAdmin })));

export function paginaInicial(papel?: Papel) {
  if (papel === "admin") return "/painel";
  if (papel === "agente") return "/fila";
  return "/pedidos";
}

/** Só deixa ver a página aos papéis indicados. */
function Para({ papeis, children }: { papeis: Papel[]; children: ReactNode }) {
  const { utilizador } = useSessao();
  if (!utilizador) return <Navigate to="/entrar" replace />;
  if (!papeis.includes(utilizador.papel)) return <Navigate to={paginaInicial(utilizador.papel)} replace />;
  return <>{children}</>;
}

const REQUERENTES: Papel[] = ["estudante", "docente"];
const EQUIPA: Papel[] = ["agente", "admin"];
const TODOS: Papel[] = [...REQUERENTES, ...EQUIPA];

const TITULOS: Record<string, string> = {
  "/entrar": "Entrar", "/pedidos": "Os meus pedidos", "/novo": "Novo pedido", "/fila": "Fila de pedidos",
  "/revisao": "Revisão da IA", "/conhecimento": "Base de conhecimento", "/respostas": "Respostas-modelo",
  "/painel": "Painel", "/sistema": "Sistema", "/admin": "Utilizadores e categorias", "/auditoria": "Auditoria", "/conta": "A minha conta",
};

export function App() {
  const { utilizador } = useSessao();
  const local = useLocation();

  useEffect(() => {
    const titulo = TITULOS[local.pathname] || (local.pathname.startsWith("/pedidos/") ? "Pedido" : "");
    document.title = titulo ? `${titulo} · Sinapse` : "Sinapse";
    document.getElementById("conteudo")?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [local.pathname]);

  if (utilizador === undefined) {
    return <div className="arranque"><Carregar texto="A abrir o Sinapse…" /></div>;
  }

  if (!utilizador) {
    return (
      <Routes>
        <Route path="/entrar" element={<Entrar />} />
        <Route path="*" element={<Navigate to="/entrar" replace state={{ depois: local.pathname }} />} />
      </Routes>
    );
  }

  if (utilizador.falta_2fa) {
    return (
      <Routes>
        <Route path="*" element={<ConfigurarDoisPassos />} />
      </Routes>
    );
  }

  return (
    <Routes>
      <Route path="/entrar" element={<Navigate to={paginaInicial(utilizador.papel)} replace />} />
      <Route element={<Layout />}>
        <Route path="/" element={<Navigate to={paginaInicial(utilizador.papel)} replace />} />
        <Route path="/pedidos" element={<Para papeis={REQUERENTES}><MeusPedidos /></Para>} />
        <Route path="/novo" element={<Para papeis={REQUERENTES}><NovoPedido /></Para>} />
        <Route path="/pedidos/:id" element={<Para papeis={TODOS}><PaginaPedido /></Para>} />
        <Route path="/fila" element={<Para papeis={EQUIPA}><Fila /></Para>} />
        <Route path="/revisao" element={<Para papeis={EQUIPA}><RevisaoIA /></Para>} />
        <Route path="/conhecimento" element={<Para papeis={TODOS}><Conhecimento /></Para>} />
        <Route path="/conta" element={<Para papeis={TODOS}><MinhaConta /></Para>} />
        <Route path="/respostas" element={<Para papeis={EQUIPA}><Respostas /></Para>} />
        <Route path="/painel" element={<Para papeis={["admin"]}><Suspense fallback={<Carregar />}><PainelAdmin /></Suspense></Para>} />
        <Route path="/admin" element={<Para papeis={["admin"]}><Administracao /></Para>} />
        <Route path="/sistema" element={<Para papeis={["admin"]}><Suspense fallback={<Carregar />}><Sistema /></Suspense></Para>} />
        <Route path="/auditoria" element={<Para papeis={["admin"]}><Auditoria /></Para>} />
        <Route path="*" element={<Vazio><h1 className="h2">Página não encontrada</h1><p>O endereço não existe ou foi mudado.</p></Vazio>} />
      </Route>
    </Routes>
  );
}
