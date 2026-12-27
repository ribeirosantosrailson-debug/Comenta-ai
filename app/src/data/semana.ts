export interface Parte {
  id: string;
  secao: string;
  numero?: string;
  titulo: string;
  tempo?: string;
  comentavel: boolean;
  contexto: string;
  modo: 'comentario' | 'joias';
  // Link oficial do conteúdo da parte (ex.: artigo de A Sentinela), quando
  // a página oficial de reuniões o fornece. Só o link — nenhum texto da
  // publicação vai embutido no app.
  fonteUrl?: string;
}

// Semana de 14 a 20 de dezembro de 2026 — leitura: Ezequiel 5–6.
// Formato da reunião como no JW Library (só títulos, tempos e referências).
export const SEMANA = {
  periodo: '14 a 20 de dezembro de 2026',
  leitura: 'Ezequiel 5–6',
};

export const MEIO_SEMANA: Parte[] = [
  { id: 'cantico-inicial', secao: 'Abertura', titulo: 'Cântico 49 e oração', comentavel: false, contexto: '', modo: 'comentario' },
  { id: 'comentarios-iniciais', secao: 'Abertura', titulo: 'Comentários iniciais', tempo: '1 min', comentavel: false, contexto: '', modo: 'comentario' },
  {
    id: 'tesouros-discurso', secao: 'Tesouros da Palavra de Deus', numero: '1',
    titulo: 'Pessoas que adoram ídolos deixam Jeová muito triste', tempo: '10 min', comentavel: true, modo: 'comentario',
    contexto: 'Parte 1 da reunião do meio de semana (Tesouros da Palavra de Deus), semana de 14 a 20 de dezembro de 2026, leitura de Ezequiel 5–6. Tema: pessoas que adoram ídolos deixam Jeová muito triste.',
  },
  {
    id: 'joias', secao: 'Tesouros da Palavra de Deus', numero: '2',
    titulo: 'Joias espirituais', tempo: '10 min', comentavel: true, modo: 'joias',
    contexto: 'Parte 2, Joias espirituais, da leitura da semana: Ezequiel 5–6.',
  },
  {
    id: 'leitura-biblia', secao: 'Tesouros da Palavra de Deus', numero: '3',
    titulo: 'Leitura da Bíblia — Ezequiel 6:1-10', tempo: '4 min', comentavel: true, modo: 'comentario',
    contexto: 'Leitura da Bíblia da semana: Ezequiel 6:1-10. Comentário sobre um ponto marcante dessa leitura.',
  },
  {
    id: 'iniciando-conversas', secao: 'Faça Seu Melhor no Ministério', numero: '4',
    titulo: 'Iniciando conversas', tempo: '3 min', comentavel: true, modo: 'comentario',
    contexto: 'Parte 4, Iniciando conversas (testemunho público). Ideia prática e comentário sobre iniciar conversas no ministério.',
  },
  {
    id: 'cultivando-interesse', secao: 'Faça Seu Melhor no Ministério', numero: '5',
    titulo: 'Cultivando o interesse', tempo: '4 min', comentavel: true, modo: 'comentario',
    contexto: 'Parte 5, Cultivando o interesse (de casa em casa): oferecer uma revista sobre o assunto conversado na última vez.',
  },
  {
    id: 'o-que-voce-diria', secao: 'Faça Seu Melhor no Ministério', numero: '6',
    titulo: 'O que você diria?', tempo: '5 min', comentavel: true, modo: 'comentario',
    contexto: 'Parte 6, O que você diria? (de casa em casa): o que dizer para começar uma conversa e que verdade da Bíblia mostrar.',
  },
  { id: 'cantico-meio', secao: 'Nossa Vida Cristã', titulo: 'Cântico 153', comentavel: false, contexto: '', modo: 'comentario' },
  {
    id: 'vida-crista', secao: 'Nossa Vida Cristã', numero: '7',
    titulo: 'Por que não participamos de cerimônias nacionalistas?', tempo: '15 min', comentavel: true, modo: 'comentario',
    contexto: 'Parte 7 da Nossa Vida Cristã: por que não participamos de cerimônias nacionalistas? Neutralidade cristã e adoração só a Jeová.',
  },
  {
    id: 'estudo-congregacao', secao: 'Nossa Vida Cristã', numero: '8',
    titulo: 'Estudo bíblico de congregação', tempo: '30 min', comentavel: true, modo: 'comentario',
    contexto: 'Parte 8, Estudo bíblico de congregação da semana de 14 a 20 de dezembro de 2026.',
  },
  { id: 'comentarios-finais', secao: 'Encerramento', titulo: 'Comentários finais', tempo: '3 min', comentavel: false, contexto: '', modo: 'comentario' },
  { id: 'cantico-final', secao: 'Encerramento', titulo: 'Cântico 133 e oração', comentavel: false, contexto: '', modo: 'comentario' },
];

export const FIM_SEMANA: Parte[] = [
  {
    id: 'discurso-publico', secao: 'Reunião do fim de semana',
    titulo: 'Discurso público', comentavel: true, modo: 'comentario',
    contexto: 'Discurso público da reunião do fim de semana. Comentário sobre um ponto que chamou a atenção.',
  },
  {
    id: 'estudo-sentinela', secao: 'Reunião do fim de semana',
    titulo: 'Estudo de A Sentinela — “É um privilégio poder participar em milagres modernos!”',
    tempo: 'edição de estudo de outubro de 2026, págs. 12-17', comentavel: true, modo: 'comentario',
    contexto: 'Estudo de A Sentinela da semana de 14 a 20 de dezembro de 2026, artigo “É um privilégio poder participar em milagres modernos!” (edição de estudo de outubro de 2026, páginas 12-17).',
    fonteUrl: 'https://wol.jw.org/pt/wol/d/r5/lp-t/2026602',
  },
];

export const JOIAS_PERGUNTAS = [
  'Ezequiel 5:1, 2 — O que significavam as coisas que Ezequiel fez com o cabelo que foi raspado?',
  'Que joias espirituais você encontrou na leitura da Bíblia desta semana (Ezequiel 5–6)?',
];
