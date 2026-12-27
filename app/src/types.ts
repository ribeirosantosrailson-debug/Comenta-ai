export type Modo = 'comentario' | 'joias' | 'imagem';

export interface Fonte {
  titulo: string;
  url: string;
}

// Conferência de fidelidade (item 5): estado honesto do apoio oficial.
export interface Conferencia {
  estado: 'com-fontes' | 'so-material' | 'sem-apoio';
  rotulo: string;
  alertas: string[];
}

export interface Resultado {
  versoes: { profunda: string; curta: string; natural: string };
  base: { fontes: Fonte[]; textos: string[]; pontos: string[] };
  detalhes: string[];
  avisoFontes: string;
  modelo: string;
  conferencia?: Conferencia;
  doCache?: boolean;
}

// Um comentário avulso da lista de 3 por pergunta (item 3).
export interface ComentarioTres {
  rotulo: 'Curto' | 'Natural' | 'Profundo';
  titulo: string;
  texto: string;
  conferencia: Conferencia;
}

export interface ResultadoTres {
  comentarios: ComentarioTres[];
  base: { fontes: Fonte[]; textos: string[]; pontos: string[] };
  avisoFontes: string;
  modelo: string;
  doCache?: boolean;
}

export interface Salvo {
  id: string;
  criadoEm: string;
  titulo: string;
  parteId?: string;
  modo: Modo;
  resultado: Resultado;
  jaComentei: boolean;
  semanaChave?: string;
  categoria?: string;
  favorito?: boolean;
  etiquetas?: string[];
  referencia?: string;
  modificadoEm?: string;
  estadoReuniao?: 'preparado' | 'utilizado' | 'nao-utilizado';
}

// Uma joia da lista gerada de uma vez (pergunta aberta da leitura da semana).
export interface Joia {
  versiculo: string;
  titulo: string;
  comentario: string;
  fonte: Fonte | null;
}

export interface ResultadoJoias {
  joias: Joia[];
  avisoFontes: string;
  modelo: string;
  quantidadePedida: number;
}

export interface PedidoJoias {
  quantidade: number;
  leitura: string;
  extra?: string;
  contexto?: string;
  // Resumos do histórico local "já comentei"/salvos: não repetir.
  anteriores: string[];
  // Joias já geradas nesta sessão (resumos): "gerar mais" não repete.
  evitar: string[];
}

export interface PedidoGerar {
  modo: Modo;
  tema: string;
  link?: string;
  imagemBase64?: string;
  imagemTipo?: string;
  audioBase64?: string;
  audioTipo?: string;
  contexto?: string;
  outroAngulo?: boolean;
  anteriores: string[];
  // Guia de estilo aprendido localmente (item 6), sem copiar frases.
  estilo?: string;
  // Ideia ditada por voz (item 4): entra como material do usuário.
  ideiaFalada?: string;
}
