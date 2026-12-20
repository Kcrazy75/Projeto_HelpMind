import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/space-grotesk/500.css";
import "@fontsource/space-grotesk/600.css";
import "@fontsource/jetbrains-mono/400.css";
import "./estilos/tokens.css";
import "./estilos/componentes.css";
import "./estilos/app.css";
import { ErroApi } from "./api/cliente";
import { AvisosProvider } from "./componentes/Avisos";
import { SessaoProvider } from "./sessao";
import { App } from "./App";

const cliente = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      refetchOnWindowFocus: true,
      // Não insiste em erros do pedido (404, 403...); repete uma vez em falhas de rede ou 5xx.
      retry: (tentativas, erro) => tentativas < 1 && (!(erro instanceof ErroApi) || erro.status === 0 || erro.status >= 500),
    },
  },
});

createRoot(document.getElementById("raiz")!).render(
  <StrictMode>
    <QueryClientProvider client={cliente}>
      <BrowserRouter>
        <SessaoProvider>
          <AvisosProvider>
            <App />
          </AvisosProvider>
        </SessaoProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
