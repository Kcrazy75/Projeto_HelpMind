export type Papel = "estudante" | "docente" | "agente" | "admin";
export type Estado = "aberto" | "atribuido" | "a_aguardar" | "resolvido_ia" | "resolvido" | "fechado";
export type Prioridade = "baixa" | "media" | "alta";

export interface Utilizador {
  id: number;
  nome: string;
  email: string;
  papel: Papel;
  departamento_id: number | null;
  /** Verificação em dois passos ativa. */
  dois_passos?: boolean;
  /** Agente ou administrador que ainda tem de ativar a verificação em dois passos. */
  falta_2fa?: boolean;
  /** Equipa sem verificação em dois passos, quando ela ainda não é obrigatória: mostra a sugestão. */
  sugerir_2fa?: boolean;
  /** A verificação em dois passos é obrigatória para esta conta (DOIS_PASSOS_OBRIGATORIO=sim). */
  obrigatorio_2fa?: boolean;
}

export interface SessaoAberta {
  id: string;
  criada_em: string;
  ultimo_uso: string;
  ip: string | null;
  agente: string | null;
  atual: boolean;
}

export interface Inicio2FA {
  segredo: string;
  uri: string;
  qr_svg: string;
}

export type TipoAviso = "resposta" | "estado" | "atribuido";

export interface Conta extends Utilizador {
  telefone: string | null;
  morada: string | null;
  avisos_desligados: TipoAviso[];
  tem_foto: boolean;
  criado_em: string;
}

export interface Mensagem {
  id: number;
  tipo: "utilizador" | "agente" | "ia" | "sistema" | "nota";
  conteudo: string;
  criado_em: string;
  autor_id: number | null;
  autor_nome: string | null;
}

/** Uma página de uma lista longa: os itens e se há mais depois deles. */
export interface Pagina<T> {
  itens: T[];
  tem_mais: boolean;
}

export interface Ticket {
  id: number;
  assunto: string;
  descricao: string;
  estado: Estado;
  urgencia: Prioridade | null;
  origem_triagem: "ia" | "utilizador" | "manual" | "fallback" | null;
  confianca_ia: string | number | null;
  feedback_ia: "sim" | "nao" | null;
  criado_em: string;
  atualizado_em: string;
  fechado_em: string | null;
  utilizador_id: number;
  autor_nome: string;
  autor_papel: Papel;
  departamento_id: number | null;
  departamento_nome: string | null;
  agente_id: number | null;
  agente_nome: string | null;
  mensagens?: Mensagem[];
  repetido?: boolean;
}

export interface Categoria {
  id: number;
  codigo: string;
  nome: string;
  descricao: string | null;
  ativo: boolean | number;
  tickets?: number;
  agentes?: number;
}

export interface Agente {
  id: number;
  nome: string;
  email: string;
  departamento_id: number;
  departamento_nome: string;
  max_tickets_ativos: number;
  hora_inicio: string;
  hora_fim: string;
  disponivel: boolean;
  tickets_ativos: number;
}

export interface Artigo {
  id: number;
  titulo: string;
  conteudo: string;
  palavras_chave: string;
  departamento_id: number;
  departamento_nome: string;
  atualizado_em: string;
  usos: number;
}

export interface Sugestao {
  id: number;
  titulo: string;
  resumo: string;
  semelhanca: number | null;
  fonte: "ia" | "pesquisa";
}

export interface Notificacao {
  id: number;
  ticket_id: number | null;
  tipo: string;
  texto: string;
  lida?: boolean;
  criado_em: string;
}

export interface RespostaModelo {
  id: number;
  titulo: string;
  conteudo: string;
  departamento_id: number | null;
  departamento_nome: string | null;
  criado_por: number | null;
  atualizado_em: string;
}

export interface PendenteRevisao {
  id: number;
  assunto: string;
  descricao: string;
  estado: Estado;
  urgencia: Prioridade | null;
  confianca_ia: string | number;
  criado_em: string;
  departamento_id: number | null;
  departamento_nome: string | null;
  autor_nome: string;
  triagem: string | null;
}

export interface UtilizadorAdmin {
  id: number;
  nome: string;
  email: string;
  papel: Papel;
  ativo: boolean;
  criado_em: string;
  departamento_id: number | null;
  departamento_nome: string | null;
  max_tickets_ativos: number | null;
  hora_inicio: string | null;
  hora_fim: string | null;
  disponivel: boolean | null;
  dois_passos: boolean;
}

export interface RegistoAuditoria {
  id: number;
  criado_em: string;
  acao: string;
  detalhe: string | null;
  ip: string | null;
  no_backend: string | null;
  utilizador_id: number | null;
  utilizador_nome: string | null;
}

export interface Periodo {
  recebidos: number;
  resolvidos_ia_pct: number | null;
  satisfacao_pct: number | null;
  feedbacks: number;
  resposta_min: number | null;
}

export interface Painel {
  dias: number;
  atual: Periodo;
  anterior: Periodo;
  por_dia: { dia: string; total: number; ia: number }[];
  por_categoria: { nome: string; total: number }[];
}

export interface MetricasModelo {
  modelo: string;
  exemplos: number;
  validacao: string;
  departamento: { exatidao: number; f1_macro: number; classes: string[]; matriz_confusao: number[][] };
  urgencia_hibrida: { exatidao: number; f1_macro: number; classes: string[]; matriz_confusao: number[][] };
}

export interface Saude {
  status: string;
  node: string;
  db_primary: string;
  db_replica: string;
  ia: Record<string, string>;
}
