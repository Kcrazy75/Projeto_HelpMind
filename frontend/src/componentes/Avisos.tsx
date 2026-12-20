/* Notificações no canto do ecrã (toasts). Somem ao fim de 6 s, exceto se o rato estiver por cima. */
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, CheckCircle2, MessageSquare, X } from "lucide-react";

type Tom = "info" | "sucesso" | "erro";
interface Aviso { id: number; titulo: string; texto?: string; tom: Tom; ligacao?: string }

const Contexto = createContext<(a: Omit<Aviso, "id">) => void>(() => {});
export const useAvisar = () => useContext(Contexto);

export function AvisosProvider({ children }: { children: ReactNode }) {
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const seq = useRef(0);
  const temporizadores = useRef(new Map<number, number>());

  const fechar = useCallback((id: number) => {
    setAvisos((l) => l.filter((a) => a.id !== id));
    window.clearTimeout(temporizadores.current.get(id));
    temporizadores.current.delete(id);
  }, []);

  const agendar = useCallback((id: number) => {
    temporizadores.current.set(id, window.setTimeout(() => fechar(id), 6000));
  }, [fechar]);

  const avisar = useCallback((a: Omit<Aviso, "id">) => {
    const id = ++seq.current;
    setAvisos((l) => [...l.slice(-2), { ...a, id }]);
    if (a.tom !== "erro") agendar(id);
  }, [agendar]);

  return (
    <Contexto.Provider value={avisar}>
      {children}
      <div className="avisos" aria-live="polite">
        {avisos.map((a) => {
          const Icone = a.tom === "erro" ? AlertTriangle : a.tom === "sucesso" ? CheckCircle2 : MessageSquare;
          return (
            <div key={a.id} className="hm-toast" data-new="" data-tom={a.tom} role={a.tom === "erro" ? "alert" : "status"}
                 onMouseEnter={() => window.clearTimeout(temporizadores.current.get(a.id))}
                 onMouseLeave={() => a.tom !== "erro" && agendar(a.id)}>
              <span className="hm-toast-icon"><Icone size={16} aria-hidden="true" /></span>
              <div>
                <p className="hm-toast-title">{a.ligacao ? <Link to={a.ligacao} onClick={() => fechar(a.id)}>{a.titulo}</Link> : a.titulo}</p>
                {a.texto && <p className="hm-toast-text">{a.texto}</p>}
              </div>
              <button className="hm-toast-close" aria-label="Fechar aviso" onClick={() => fechar(a.id)}>
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </Contexto.Provider>
  );
}
