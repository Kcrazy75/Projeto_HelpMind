/* Agentes e administradores sem verificação em dois passos: antes de chegarem aos pedidos, têm de a ativar. */
import { useNavigate } from "react-router-dom";
import { AtivarDoisPassos } from "../componentes/DoisPassos";
import { useAvisar } from "../componentes/Avisos";
import { useEu, useSessao } from "../sessao";
import { paginaInicial } from "../App";

export function ConfigurarDoisPassos() {
  const eu = useEu();
  const { atualizar, sair } = useSessao();
  const avisar = useAvisar();
  const navegar = useNavigate();
  return (
    <div className="entrada entrada-simples">
      <section className="entrada-form">
        <div className="sn-card entrada-cartao">
          <img src="/sinapse-logo.svg" alt="Sinapse" width="147" height="40" />
          <h1 className="h2">Ative a verificação em dois passos</h1>
          <p>Olá, {eu.nome.split(" ")[0]}. Como faz parte da equipa e tem acesso aos pedidos de outras pessoas, a sua conta
            tem de pedir, além da password, um código do seu telemóvel. Só demora um minuto.</p>
          <AtivarDoisPassos aoAtivar={(u) => {
            atualizar(u);
            avisar({ titulo: "Verificação em dois passos ativada.", tom: "sucesso" });
            navegar(paginaInicial(u.papel), { replace: true });
          }} />
          <button type="button" className="ligacao-botao" onClick={sair}>Sair</button>
        </div>
      </section>
    </div>
  );
}
