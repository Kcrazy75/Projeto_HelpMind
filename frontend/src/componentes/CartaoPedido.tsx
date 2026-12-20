import { Link } from "react-router-dom";
import type { Ticket } from "../api/tipos";
import { quando } from "../util";
import { EstadoBadge, PrioridadeBadge } from "./ui";

/** Um pedido numa lista (TicketCard do design system). */
export function CartaoPedido({ t, equipa = false }: { t: Ticket; equipa?: boolean }) {
  const meta = [
    t.departamento_nome || "Por triar",
    equipa ? t.autor_nome : null,
    t.agente_nome || (equipa ? "Sem agente" : null),
    quando(t.atualizado_em),
  ].filter(Boolean).join(" · ");
  const porSi = !equipa && t.estado === "a_aguardar";
  return (
    <Link to={`/pedidos/${t.id}`} className="sn-ticket" data-unread={porSi ? "" : undefined}>
      <div>
        <span className="sn-ticket-id">#{t.id}</span>
        <p className="sn-ticket-subject">{t.assunto}</p>
      </div>
      <div className="sn-ticket-badges">
        <EstadoBadge estado={t.estado} requerente={!equipa} />
        <PrioridadeBadge urgencia={t.urgencia} curta />
      </div>
      <div className="sn-ticket-meta">{meta}</div>
    </Link>
  );
}
