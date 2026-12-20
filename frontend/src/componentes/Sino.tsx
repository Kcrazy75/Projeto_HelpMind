import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { api } from "../api/cliente";
import { useNotificacoes } from "./dados";
import { quando } from "../util";

/** O sino do topo: últimas notificações, com contagem das que estão por ler. */
export function Sino({ escuro = false }: { escuro?: boolean }) {
  const { data } = useNotificacoes();
  const [aberto, setAberto] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  const navegar = useNavigate();
  const cliente = useQueryClient();
  const porLer = data?.por_ler ?? 0;

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (!caixa.current?.contains(e.target as Node)) setAberto(false); };
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", tecla);
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("keydown", tecla); };
  }, [aberto]);

  async function marcarTodas() {
    await api("/notificacoes/lidas", { metodo: "POST", corpo: {} });
    cliente.invalidateQueries({ queryKey: ["notificacoes"] });
  }

  async function abrir(id: number, ticket: number | null) {
    setAberto(false);
    api("/notificacoes/lidas", { metodo: "POST", corpo: { ids: [id] } })
      .then(() => cliente.invalidateQueries({ queryKey: ["notificacoes"] })).catch(() => {});
    if (ticket) navegar(`/pedidos/${ticket}`);
  }

  return (
    <div className="sino" ref={caixa}>
      <button className={`botao-icone${escuro ? " sobre-escuro" : ""}`} aria-expanded={aberto} aria-haspopup="true"
              aria-label={porLer ? `Notificações: ${porLer} por ler` : "Notificações"} onClick={() => setAberto((a) => !a)}>
        <Bell size={20} aria-hidden="true" />
        {porLer > 0 && <span className="sino-contagem" aria-hidden="true">{porLer > 9 ? "9+" : porLer}</span>}
      </button>
      {aberto && (
        <div className="sino-painel" role="dialog" aria-label="Notificações">
          <div className="sino-topo">
            <strong>Notificações</strong>
            {porLer > 0 && <button className="ligacao-botao" onClick={marcarTodas}>Marcar todas como lidas</button>}
          </div>
          {data?.itens.length ? (
            <ul>
              {data.itens.map((n) => (
                <li key={n.id}>
                  <button className={`sino-item${n.lida ? "" : " por-ler"}`} onClick={() => abrir(n.id, n.ticket_id)}>
                    <span>{n.texto}</span>
                    <small>{quando(n.criado_em)}</small>
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="sino-vazio">Ainda não há notificações.</p>}
        </div>
      )}
    </div>
  );
}
