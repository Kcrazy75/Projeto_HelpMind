import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { api, descarregar, query } from "../api/cliente";
import type { RegistoAuditoria } from "../api/tipos";
import { dataHora } from "../util";
import { useAvisar } from "../componentes/Avisos";
import { Botao, Cabecalho, Carregar, Erro, useAtrasado } from "../componentes/ui";
import { CarregarMais, POR_PAGINA, usePaginas } from "../componentes/paginas";

export function Auditoria() {
  const avisar = useAvisar();
  const [texto, setTexto] = useState("");
  const [acao, setAcao] = useState("");
  const q = useAtrasado(texto.trim(), 300);
  const acoes = useQuery({ queryKey: ["auditoria-acoes"], queryFn: () => api<string[]>("/auditoria/acoes"), staleTime: 60_000 });
  const registos = usePaginas<RegistoAuditoria>(["auditoria", q, acao],
    (desde) => "/auditoria" + query({ q, acao, limite: POR_PAGINA, desde }), { refetchInterval: 15_000 });
  const [aExportar, setAExportar] = useState(false);

  async function exportar() {
    setAExportar(true);
    try { await descarregar("/auditoria.csv" + query({ q, acao }), "auditoria.csv"); }
    catch (e) { avisar({ titulo: (e as Error).message, tom: "erro" }); }
    finally { setAExportar(false); }
  }

  return (
    <div className="pagina pagina-larga">
      <Cabecalho antes="Registo de segurança: entradas, pedidos e administração" titulo="Auditoria"
                 acoes={<Botao onClick={exportar} ocupado={aExportar} textoOcupado="A exportar…"><Download size={16} aria-hidden="true" />Exportar CSV</Botao>} />
      <div className="filtros">
        <div className="sn-field cresce">
          <label htmlFor="a-q">Pesquisar</label>
          <input id="a-q" type="search" className="sn-input" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Utilizador, detalhe ou IP" />
        </div>
        <div className="sn-field">
          <label htmlFor="a-acao">Ação</label>
          <select id="a-acao" className="sn-input" value={acao} onChange={(e) => setAcao(e.target.value)}>
            <option value="">Todas</option>
            {acoes.data?.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </div>
      </div>
      {registos.isLoading ? <Carregar /> : registos.isError ? <Erro erro={registos.error} /> : (
        <section className="sn-card">
          <p className="suave pequeno">Os registos mais recentes primeiro{registos.itens.length ? ` (${registos.itens.length} mostrados)` : ""}. A coluna Backend mostra que instância registou cada operação.</p>
          <div className="tabela-scroll">
            <table className="tabela">
              <thead><tr><th>Data</th><th>Ação</th><th>Utilizador</th><th>Detalhe</th><th>IP</th><th>Backend</th></tr></thead>
              <tbody>
                {registos.itens.map((r) => (
                  <tr key={r.id}>
                    <td className="sem-quebra">{dataHora(r.criado_em)}</td>
                    <td><code>{r.acao}</code></td>
                    <td>{r.utilizador_nome || "–"}</td>
                    <td>{r.detalhe}</td>
                    <td className="mono">{r.ip}</td>
                    <td className="mono">{r.no_backend}</td>
                  </tr>
                ))}
                {!registos.itens.length && <tr><td colSpan={6} className="suave">Nenhum registo corresponde ao filtro.</td></tr>}
              </tbody>
            </table>
          </div>
          <CarregarMais lista={registos} />
        </section>
      )}
    </div>
  );
}
