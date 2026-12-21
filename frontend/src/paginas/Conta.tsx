/* A minha conta: foto, dados pessoais, avisos, password, verificação em dois passos e sessões. Para todos os papéis. */
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, KeyRound, Trash2 } from "lucide-react";
import { api } from "../api/cliente";
import type { Conta, TipoAviso, Utilizador } from "../api/tipos";
import { useAvisar } from "../componentes/Avisos";
import { DoisPassosConta, SessoesAbertas } from "../componentes/DoisPassos";
import { Avatar, Botao, Cabecalho, Carregar, Erro } from "../componentes/ui";
import { useSessao } from "../sessao";
import { PAPEIS } from "../util";

const TAMANHO_MAXIMO = 2 * 1024 * 1024;           // 2 MB no ficheiro original
const LADO_ENVIO = 512;                            // o servidor reduz depois para 256×256

const AVISOS: Record<"requerente" | "equipa", [TipoAviso, string, string][]> = {
  requerente: [
    ["resposta", "Novas respostas", "Quando alguém da equipa responde a um pedido seu."],
    ["estado", "Mudanças de estado", "Quando um pedido seu é atribuído, resolvido ou fechado."],
  ],
  equipa: [
    ["atribuido", "Pedidos atribuídos", "Quando um pedido passa a estar a seu cargo."],
    ["resposta", "Novas mensagens", "Quando o autor escreve num pedido que está a tratar."],
  ],
};

/** Corta ao centro em quadrado e reduz no browser, para enviar pouco (o servidor valida e grava). */
function prepararImagem(ficheiro: File): Promise<string> {
  return new Promise((resolver, rejeitar) => {
    const url = URL.createObjectURL(ficheiro);
    const img = new Image();
    img.onload = () => {
      const lado = Math.min(img.naturalWidth, img.naturalHeight);
      const destino = Math.min(LADO_ENVIO, lado);
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = destino;
      const ctx = canvas.getContext("2d");
      if (!ctx) { URL.revokeObjectURL(url); rejeitar(new Error("O browser não conseguiu processar a imagem.")); return; }
      ctx.drawImage(img, (img.naturalWidth - lado) / 2, (img.naturalHeight - lado) / 2, lado, lado, 0, 0, destino, destino);
      URL.revokeObjectURL(url);
      resolver(canvas.toDataURL("image/jpeg", 0.9));
    };
    img.onerror = () => { URL.revokeObjectURL(url); rejeitar(new Error("Não foi possível ler esta imagem.")); };
    img.src = url;
  });
}

export function MinhaConta() {
  const conta = useQuery({ queryKey: ["conta"], queryFn: () => api<Conta>("/conta") });
  return (
    <div className="pagina pagina-conta">
      <Cabecalho titulo="A minha conta" />
      {conta.isLoading && <Carregar />}
      <Erro erro={conta.error} />
      {conta.data && (
        <div className="conta-grelha">
          <div className="pilha-conta">
            <Perfil c={conta.data} />
            <SessoesAbertas />
          </div>
          <div className="pilha-conta">
            <DoisPassosConta />
            <Password />
            <Avisos c={conta.data} />
          </div>
        </div>
      )}
    </div>
  );
}

function Perfil({ c }: { c: Conta }) {
  const { atualizar } = useSessao();
  const avisar = useAvisar();
  const cliente = useQueryClient();
  const ficheiro = useRef<HTMLInputElement>(null);
  const [nome, setNome] = useState(c.nome);
  const [telefone, setTelefone] = useState(c.telefone ?? "");
  const [morada, setMorada] = useState(c.morada ?? "");
  const [erro, setErro] = useState<unknown>(null);
  const [ocupado, setOcupado] = useState(false);
  const [aEnviarFoto, setAEnviarFoto] = useState(false);

  useEffect(() => { setNome(c.nome); setTelefone(c.telefone ?? ""); setMorada(c.morada ?? ""); }, [c]);
  const alterado = nome.trim() !== c.nome || telefone.trim() !== (c.telefone ?? "") || morada.trim() !== (c.morada ?? "");

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    setOcupado(true);
    try {
      const r = await api<{ utilizador: Utilizador }>("/conta", {
        metodo: "PATCH", corpo: { nome: nome.trim(), telefone: telefone.trim(), morada: morada.trim() },
      });
      atualizar(r.utilizador);
      await cliente.invalidateQueries({ queryKey: ["conta"] });
      avisar({ titulo: "Dados guardados.", tom: "sucesso" });
    } catch (x) {
      setErro(x);
    } finally {
      setOcupado(false);
    }
  }

  async function escolherFoto(f: File | undefined) {
    if (ficheiro.current) ficheiro.current.value = "";
    if (!f) return;
    setErro(null);
    if (!["image/png", "image/jpeg", "image/webp"].includes(f.type)) {
      setErro(new Error("Formato não suportado. Use uma imagem PNG, JPEG ou WebP."));
      return;
    }
    if (f.size > TAMANHO_MAXIMO) {
      setErro(new Error("A imagem tem mais de 2 MB. Escolha uma mais pequena."));
      return;
    }
    setAEnviarFoto(true);
    try {
      await api("/conta/foto", { metodo: "PUT", corpo: { imagem: await prepararImagem(f) } });
      await Promise.all([cliente.invalidateQueries({ queryKey: ["foto", c.id] }), cliente.invalidateQueries({ queryKey: ["conta"] })]);
      avisar({ titulo: "Foto de perfil atualizada.", tom: "sucesso" });
    } catch (x) {
      setErro(x);
    } finally {
      setAEnviarFoto(false);
    }
  }

  async function removerFoto() {
    setErro(null);
    setAEnviarFoto(true);
    try {
      await api("/conta/foto", { metodo: "DELETE" });
      cliente.setQueryData(["foto", c.id], null);
      await cliente.invalidateQueries({ queryKey: ["conta"] });
      avisar({ titulo: "Foto de perfil removida.", tom: "sucesso" });
    } catch (x) {
      setErro(x);
    } finally {
      setAEnviarFoto(false);
    }
  }

  return (
    <section className="sn-card pilha-pequena" aria-labelledby="t-perfil">
      <h2 id="t-perfil" className="h2">Perfil</h2>
      <div className="conta-foto">
        <Avatar nome={c.nome} uid={c.id} tamanho={96} />
        <div className="pilha-mini">
          <p className="conta-quem"><strong>{c.nome}</strong><span className="sn-badge sn-badge-brand">{PAPEIS[c.papel]}</span></p>
          <div className="botoes">
            <Botao pequeno ocupado={aEnviarFoto} onClick={() => ficheiro.current?.click()}>
              <Camera size={16} aria-hidden="true" />{c.tem_foto ? "Mudar foto" : "Adicionar foto"}
            </Botao>
            {c.tem_foto && <Botao pequeno variante="ghost" ocupado={aEnviarFoto} onClick={removerFoto}><Trash2 size={16} aria-hidden="true" />Remover</Botao>}
          </div>
          <p className="sn-help">PNG, JPEG ou WebP, até 2 MB. A imagem é cortada ao centro em quadrado.</p>
          <input ref={ficheiro} type="file" accept="image/png,image/jpeg,image/webp" hidden
                 onChange={(e) => escolherFoto(e.target.files?.[0])} />
        </div>
      </div>

      <form className="pilha-pequena" onSubmit={guardar} noValidate>
        <div className="sn-field">
          <label htmlFor="c-nome">Nome</label>
          <input id="c-nome" className="sn-input" value={nome} onChange={(e) => setNome(e.target.value)}
                 autoComplete="name" required minLength={2} maxLength={120} />
        </div>
        <div className="sn-field">
          <label htmlFor="c-email">Email institucional</label>
          <input id="c-email" className="sn-input" value={c.email} readOnly aria-describedby="c-email-ajuda" />
          <p id="c-email-ajuda" className="sn-help">É o email de entrada no Sinapse. Para o mudar, fale com o administrador.</p>
        </div>
        <div className="sn-field">
          <label htmlFor="c-tel">Telefone <span className="suave">(opcional)</span></label>
          <input id="c-tel" className="sn-input" type="tel" value={telefone} onChange={(e) => setTelefone(e.target.value)}
                 autoComplete="tel" inputMode="tel" maxLength={30} placeholder="+351 912 345 678" />
        </div>
        <div className="sn-field">
          <label htmlFor="c-morada">Morada <span className="suave">(opcional)</span></label>
          <textarea id="c-morada" className="sn-input textarea-curta" rows={2} value={morada} onChange={(e) => setMorada(e.target.value)}
                    autoComplete="street-address" maxLength={255} />
        </div>
        <Erro erro={erro} />
        <div className="botoes">
          <Botao type="submit" variante="primary" ocupado={ocupado} disabled={!alterado || nome.trim().length < 2}>Guardar alterações</Botao>
        </div>
      </form>
    </section>
  );
}

function Avisos({ c }: { c: Conta }) {
  const avisar = useAvisar();
  const cliente = useQueryClient();
  const [desligados, setDesligados] = useState<TipoAviso[]>(c.avisos_desligados);
  const [erro, setErro] = useState<unknown>(null);
  const lista = AVISOS[c.papel === "agente" || c.papel === "admin" ? "equipa" : "requerente"];

  async function mudar(tipo: TipoAviso, ligado: boolean) {
    const antes = desligados;
    const novos = ligado ? desligados.filter((x) => x !== tipo) : [...desligados, tipo];
    setDesligados(novos);
    setErro(null);
    try {
      await api("/conta", { metodo: "PATCH", corpo: { avisos_desligados: novos } });
      cliente.invalidateQueries({ queryKey: ["conta"] });
      avisar({ titulo: ligado ? "Aviso ligado." : "Aviso desligado.", tom: "sucesso" });
    } catch (x) {
      setDesligados(antes);
      setErro(x);
    }
  }

  return (
    <section className="sn-card pilha-pequena" aria-labelledby="t-avisos">
      <div>
        <h2 id="t-avisos" className="h2">Avisos</h2>
        <p className="suave">Escolha o que aparece no sino e no canto do ecrã. Guarda-se logo.</p>
      </div>
      <ul className="lista-avisos">
        {lista.map(([tipo, titulo, ajuda]) => (
          <li key={tipo}>
            <label className="aviso-opcao">
              <input type="checkbox" role="switch" checked={!desligados.includes(tipo)}
                     onChange={(e) => mudar(tipo, e.target.checked)} />
              <span><strong>{titulo}</strong><small>{ajuda}</small></span>
            </label>
          </li>
        ))}
      </ul>
      <Erro erro={erro} />
    </section>
  );
}

function Password() {
  const avisar = useAvisar();
  const cliente = useQueryClient();
  const [atual, setAtual] = useState("");
  const [nova, setNova] = useState("");
  const [repetir, setRepetir] = useState("");
  const [erro, setErro] = useState<unknown>(null);
  const [ocupado, setOcupado] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    if (nova.length < 8) return setErro(new Error("A nova password tem de ter pelo menos 8 caracteres."));
    if (nova !== repetir) return setErro(new Error("As duas passwords novas não são iguais."));
    setOcupado(true);
    try {
      await api("/conta/password", { metodo: "POST", corpo: { atual, nova } });
      setAtual(""); setNova(""); setRepetir("");
      cliente.invalidateQueries({ queryKey: ["sessoes"] });
      avisar({ titulo: "Password alterada. As sessões noutros dispositivos foram terminadas.", tom: "sucesso" });
    } catch (x) {
      setErro(x);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="sn-card" aria-labelledby="t-password">
      <form className="pilha-pequena" onSubmit={enviar} noValidate>
        <h2 id="t-password" className="h2">Password</h2>
        <div className="sn-field">
          <label htmlFor="p-atual">Password atual</label>
          <input id="p-atual" className="sn-input" type="password" value={atual} onChange={(e) => setAtual(e.target.value)}
                 autoComplete="current-password" required />
        </div>
        <div className="sn-field">
          <label htmlFor="p-nova">Nova password</label>
          <input id="p-nova" className="sn-input" type="password" value={nova} onChange={(e) => setNova(e.target.value)}
                 autoComplete="new-password" minLength={8} required aria-describedby="p-nova-ajuda" />
          <p id="p-nova-ajuda" className="sn-help">Pelo menos 8 caracteres.</p>
        </div>
        <div className="sn-field">
          <label htmlFor="p-repetir">Repetir a nova password</label>
          <input id="p-repetir" className="sn-input" type="password" value={repetir} onChange={(e) => setRepetir(e.target.value)}
                 autoComplete="new-password" required />
        </div>
        <Erro erro={erro} />
        <div className="botoes">
          <Botao type="submit" ocupado={ocupado} disabled={!atual || !nova || !repetir}><KeyRound size={16} aria-hidden="true" />Mudar password</Botao>
        </div>
      </form>
    </section>
  );
}
