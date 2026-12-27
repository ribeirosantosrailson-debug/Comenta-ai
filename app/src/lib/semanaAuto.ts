// Comenta Aí — semana automática a partir da fonte oficial.
//
// Busca a página de reuniões da semana na Biblioteca On-line
// (wol.jw.org/pt/wol/meetings/r5/lp-t/{anoISO}/{semanaISO}), segue para a
// apostila Vida e Ministério e monta as partes da reunião só com títulos,
// tempos e referências (nunca republica o texto da publicação, conforme os
// Termos de Uso do jw.org). Se algum campo essencial não for encontrado,
// lança erro em pt-BR em vez de inventar dado. Cache 100% local no aparelho.

import { FIM_SEMANA, JOIAS_PERGUNTAS, MEIO_SEMANA, SEMANA, type Parte } from '../data/semana';
import type { HttpFn } from './nucleo';
import { obterArmazenamento } from './cache';

export interface SemanaDados {
  chave: string; // '2026-52' (ano e semana ISO)
  periodo: string; // '21 a 27 de dezembro de 2026'
  leitura: string; // 'Ezequiel 7–8'
  meioSemana: Parte[];
  fimSemana: Parte[];
  joiasPerguntas: string[];
  fonteUrl: string; // página oficial da apostila (ou das reuniões, na embutida)
  buscadaEm: string; // ISO; '' na semana embutida (nunca foi buscada)
  origem: 'oficial' | 'cache' | 'embutida';
}

export interface ChaveSemana {
  ano: number;
  semana: number;
  chave: string;
  segunda: Date; // segunda-feira da semana, meia-noite local
}

export interface ResultadoObterSemana {
  semana: SemanaDados;
  aviso: string; // '' quando veio direto da fonte oficial ou de cache fresco
}

const MESES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

const CHAVE_CACHE_SEMANAS = 'comenta-ai-semanas-v1';
const MAX_SEMANAS_CACHE = 4;
const CACHE_FRESCO_MS = 12 * 60 * 60 * 1000;

// ---------------------------------------------------------------------------
// Semana ISO
// ---------------------------------------------------------------------------

export function chaveSemana(data: Date, deslocamentoSemanas = 0): ChaveSemana {
  // Trabalha com a data local (ano/mês/dia) em UTC para o fuso não deslocar
  // o dia; deslocamentoSemanas move para a semana anterior/seguinte.
  const base = new Date(
    Date.UTC(data.getFullYear(), data.getMonth(), data.getDate() + deslocamentoSemanas * 7),
  );
  // Segunda-feira desta semana.
  const diaSemana = base.getUTCDay() === 0 ? 7 : base.getUTCDay(); // seg=1..dom=7
  const segundaUtc = new Date(base);
  segundaUtc.setUTCDate(base.getUTCDate() - (diaSemana - 1));
  // Ano/semana ISO: a quinta-feira da semana define o ano.
  const quinta = new Date(segundaUtc);
  quinta.setUTCDate(segundaUtc.getUTCDate() + 3);
  const ano = quinta.getUTCFullYear();
  const inicioAno = Date.UTC(ano, 0, 1);
  const semana = Math.floor((quinta.getTime() - inicioAno) / (7 * 24 * 60 * 60 * 1000)) + 1;
  const segunda = new Date(
    segundaUtc.getUTCFullYear(),
    segundaUtc.getUTCMonth(),
    segundaUtc.getUTCDate(),
  );
  return { ano, semana, chave: `${ano}-${String(semana).padStart(2, '0')}`, segunda };
}

function periodoLegivel(segunda: Date): string {
  const domingo = new Date(segunda.getFullYear(), segunda.getMonth(), segunda.getDate() + 6);
  const d1 = segunda.getDate();
  const d2 = domingo.getDate();
  const m1 = MESES[segunda.getMonth()];
  const m2 = MESES[domingo.getMonth()];
  const a1 = segunda.getFullYear();
  const a2 = domingo.getFullYear();
  if (a1 === a2 && m1 === m2) return `${d1} a ${d2} de ${m1} de ${a1}`;
  if (a1 === a2) return `${d1} de ${m1} a ${d2} de ${m2} de ${a1}`;
  return `${d1} de ${m1} de ${a1} a ${d2} de ${m2} de ${a2}`;
}

// ---------------------------------------------------------------------------
// Semana embutida (reserva offline, dados já conferidos no app)
// ---------------------------------------------------------------------------

export function semanaEmbutida(): SemanaDados {
  return {
    chave: chaveSemana(new Date(2026, 11, 14)).chave, // 2026-51
    periodo: SEMANA.periodo,
    leitura: SEMANA.leitura,
    meioSemana: MEIO_SEMANA.map((p) => ({ ...p })),
    fimSemana: FIM_SEMANA.map((p) => ({ ...p })),
    joiasPerguntas: [...JOIAS_PERGUNTAS],
    fonteUrl: 'https://wol.jw.org/pt/wol/meetings/r5/lp-t/2026/51',
    buscadaEm: '',
    origem: 'embutida',
  };
}

// ---------------------------------------------------------------------------
// Limpeza de HTML (sem DOM, para rodar igual no WebView e em testes Node)
// ---------------------------------------------------------------------------

const ENTIDADES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…',
  mdash: '—', ndash: '–', ccedil: 'ç', Ccedil: 'Ç',
  atilde: 'ã', otilde: 'õ', Atilde: 'Ã', Otilde: 'Õ',
  aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú',
  Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú',
  agrave: 'à', ecirc: 'ê', ocirc: 'ô', Ecirc: 'Ê', Ocirc: 'Ô',
};

function decodificarEntidades(texto: string): string {
  return texto.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (inteiro, corpo: string) => {
    if (corpo.startsWith('#x') || corpo.startsWith('#X')) {
      const n = parseInt(corpo.slice(2), 16);
      return Number.isFinite(n) ? String.fromCodePoint(n) : inteiro;
    }
    if (corpo.startsWith('#')) {
      const n = parseInt(corpo.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : inteiro;
    }
    return ENTIDADES[corpo] ?? inteiro;
  });
}

function textoPuro(html: string): string {
  const semScripts = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ');
  const comQuebras = semScripts
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6]|section|article)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  return decodificarEntidades(comQuebras)
    .split('\n')
    .map((linha) => linha.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

function normalizar(texto: string): string {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// 'EZEQUIEL 7-8' -> 'Ezequiel 7–8'; 'CÂNTICO DE SALOMÃO 1-2' -> 'Cântico de Salomão 1–2'
function formatarLeitura(bruta: string): string {
  const minusculas = new Set(['de', 'da', 'do', 'das', 'dos', 'e']);
  return bruta
    .trim()
    .replace(/(\d)\s*-\s*(\d)/g, '$1–$2')
    .split(/\s+/)
    .map((palavra, i) => {
      if (/^\d/.test(palavra)) return palavra;
      const baixa = palavra.toLowerCase();
      if (i > 0 && minusculas.has(baixa)) return baixa;
      return baixa.charAt(0).toUpperCase() + baixa.slice(1);
    })
    .join(' ');
}

interface Cabecalho {
  nivel: number;
  titulo: string;
  inicio: number;
  fim: number;
}

function extrairCabecalhos(html: string): Cabecalho[] {
  const lista: Cabecalho[] = [];
  const re = /<h([123])\b[^>]*>([\s\S]*?)<\/h\1>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const titulo = textoPuro(m[2]).replace(/\n/g, ' ').trim();
    if (titulo) {
      lista.push({ nivel: Number(m[1]), titulo, inicio: m.index, fim: m.index + m[0].length });
    }
  }
  return lista;
}

interface LinkDocumento {
  docid: string;
  titulo: string;
  url: string;
}

function extrairDocumentos(html: string): LinkDocumento[] {
  const porDocid = new Map<string, LinkDocumento>();
  const re = /<a\b[^>]*href=(?:"([^"]+)"|'([^']+)')[^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const href = m[1] ?? m[2] ?? '';
    const achado = href.match(/\/pt\/wol\/d\/r5\/lp-t\/(\d+)/);
    if (!achado) continue;
    const docid = achado[1];
    const titulo = textoPuro(m[3]).replace(/\n/g, ' ').trim();
    const anterior = porDocid.get(docid);
    // O mesmo documento pode aparecer como imagem e como texto: fica o
    // título mais completo.
    if (!anterior || titulo.length > anterior.titulo.length) {
      porDocid.set(docid, {
        docid,
        titulo,
        url: `https://wol.jw.org/pt/wol/d/r5/lp-t/${docid}`,
      });
    }
  }
  return [...porDocid.values()];
}

// ---------------------------------------------------------------------------
// Montagem das partes a partir da apostila
// ---------------------------------------------------------------------------

const SECOES: Record<string, string> = {
  'tesouros da palavra de deus': 'Tesouros da Palavra de Deus',
  'faca seu melhor no ministerio': 'Faça Seu Melhor no Ministério',
  'nossa vida crista': 'Nossa Vida Cristã',
};

function secaoPorNumero(numero: number): string {
  if (numero <= 3) return 'Tesouros da Palavra de Deus';
  if (numero <= 6) return 'Faça Seu Melhor no Ministério';
  return 'Nossa Vida Cristã';
}

function idPorTitulo(numero: number, titulo: string): string {
  const t = normalizar(titulo);
  if (t.includes('joias espirituais')) return 'joias';
  if (t.includes('leitura da biblia')) return 'leitura-biblia';
  if (t.includes('estudo biblico de congregacao')) return 'estudo-congregacao';
  if (t.includes('iniciando conversas')) return 'iniciando-conversas';
  if (t.includes('cultivando o interesse')) return 'cultivando-interesse';
  if (t.includes('o que voce diria')) return 'o-que-voce-diria';
  if (t.includes('fazendo discipulos')) return 'fazendo-discipulos';
  if (t.includes('explicando suas crencas')) return 'explicando-crencas';
  if (numero === 1) return 'tesouros-discurso';
  if (numero >= 7) return 'vida-crista';
  return `ministerio-${numero}`;
}

// Expande a abreviatura da referência usando o livro da leitura da semana:
// 'Eze. 8:7-18' + leitura 'Ezequiel 7–8' -> 'Ezequiel 8:7-18'. Só quando a
// abreviatura é começo do nome do livro; senão mantém como está na fonte.
function expandirReferencia(ref: string, leitura: string): string {
  const livro = leitura.replace(/\s+\d.*$/, '').trim();
  const m = ref.match(/^([A-Za-zÀ-ú]{2,5})\.\s+(.+)$/);
  if (!m) return ref;
  const abreviatura = normalizar(m[1]);
  const ultimaPalavra = normalizar(livro.split(/\s+/).pop() ?? '');
  if (ultimaPalavra.startsWith(abreviatura)) return `${livro} ${m[2]}`;
  return ref;
}

interface ApostilaParseada {
  leitura: string;
  meioSemana: Parte[];
  joiasPerguntas: string[];
}

function parsearApostila(html: string, periodo: string, segunda: Date): ApostilaParseada {
  const cabecalhos = extrairCabecalhos(html);
  const h1 = cabecalhos.find((c) => c.nivel === 1);
  if (!h1) throw new Error('Não encontrei o título da semana na apostila oficial.');

  // Confere o h1 (ex.: '21-27 DE DEZEMBRO') com a segunda-feira calculada,
  // para nunca mostrar a semana errada.
  const domingo = new Date(segunda.getFullYear(), segunda.getMonth(), segunda.getDate() + 6);
  const numerosH1 = (h1.titulo.match(/\d+/g) ?? []).map(Number);
  const mesesH1 = normalizar(h1.titulo);
  const confereDia = numerosH1[0] === segunda.getDate();
  const confereMes =
    mesesH1.includes(normalizar(MESES[segunda.getMonth()])) ||
    mesesH1.includes(normalizar(MESES[domingo.getMonth()]));
  if (!confereDia || !confereMes) {
    throw new Error(
      `A apostila oficial encontrada (${h1.titulo}) não corresponde à semana de ${periodo}.`,
    );
  }

  let leitura = '';
  let secaoAtual = 'Abertura';
  const partes: Parte[] = [];
  const idsUsados = new Set<string>();
  let joiasPerguntas: string[] = [];
  let viuNumerada = false;

  const idUnico = (base: string): string => {
    let id = base;
    let n = 2;
    while (idsUsados.has(id)) {
      id = `${base}-${n}`;
      n += 1;
    }
    idsUsados.add(id);
    return id;
  };

  for (let i = 0; i < cabecalhos.length; i += 1) {
    const cab = cabecalhos[i];
    const proximo = cabecalhos[i + 1];
    const trecho = textoPuro(html.slice(cab.fim, proximo ? proximo.inicio : html.length));

    if (cab.nivel === 2) {
      const secao = SECOES[normalizar(cab.titulo)];
      if (secao) {
        secaoAtual = secao;
      } else if (!leitura && /\d/.test(cab.titulo)) {
        leitura = formatarLeitura(cab.titulo);
      }
      continue;
    }
    if (cab.nivel !== 3) continue;

    // Um h3 pode juntar duas partes com '|', ex.:
    // 'Cântico 128 e oração | Comentários iniciais (1 min)'.
    for (const subBruto of cab.titulo.split('|')) {
      const sub = subBruto.trim();
      if (!sub) continue;
      const tempoNoTitulo = sub.match(/\((\d+)\s*min\)/);
      const tempoNoTrecho = trecho.match(/\((\d+)\s*min\)/);
      const tempo = tempoNoTitulo
        ? `${tempoNoTitulo[1]} min`
        : tempoNoTrecho
          ? `${tempoNoTrecho[1]} min`
          : undefined;
      const tituloLimpo = sub.replace(/\(\d+\s*min\)/g, '').replace(/\s+/g, ' ').trim();
      const norm = normalizar(tituloLimpo);
      const numerada = tituloLimpo.match(/^(\d+)\.\s+(.+)$/);

      if (numerada) {
        viuNumerada = true;
        const numero = Number(numerada[1]);
        let titulo = numerada[2].trim();
        const idBase = idPorTitulo(numero, titulo);
        const secao = secaoAtual === 'Abertura' ? secaoPorNumero(numero) : secaoAtual;
        let contexto = `Parte ${numero} da reunião do meio de semana (${secao}), semana de ${periodo}, leitura de ${leitura || 'a leitura da semana'}. Tema: ${titulo}.`;

        if (idBase === 'joias') {
          contexto = `Parte ${numero}, Joias espirituais, da leitura da semana: ${leitura}.`;
          joiasPerguntas = extrairPerguntasJoias(trecho, leitura);
        }
        if (idBase === 'leitura-biblia') {
          const ref = extrairReferenciaLeitura(trecho);
          if (ref) {
            const expandida = expandirReferencia(ref, leitura);
            titulo = `Leitura da Bíblia — ${expandida}`;
            contexto = `Leitura da Bíblia da semana: ${expandida}. Comentário sobre um ponto marcante dessa leitura.`;
          }
        }
        if (idBase === 'estudo-congregacao') {
          contexto = `Parte ${numero}, Estudo bíblico de congregação da semana de ${periodo}.`;
        }

        partes.push({
          id: idUnico(idBase),
          secao,
          numero: String(numero),
          titulo,
          tempo,
          comentavel: true,
          contexto,
          modo: idBase === 'joias' ? 'joias' : 'comentario',
        });
        continue;
      }

      if (norm.startsWith('cantico')) {
        const ehFinal = norm.includes('oracao') && viuNumerada;
        const idBase = !viuNumerada ? 'cantico-inicial' : ehFinal ? 'cantico-final' : 'cantico-meio';
        partes.push({
          id: idUnico(idBase),
          secao: !viuNumerada ? 'Abertura' : ehFinal ? 'Encerramento' : 'Nossa Vida Cristã',
          titulo: tituloLimpo,
          comentavel: false,
          contexto: '',
          modo: 'comentario',
        });
        continue;
      }

      if (norm.includes('comentarios iniciais') || norm.includes('comentarios finais')) {
        const finais = norm.includes('finais');
        partes.push({
          id: idUnico(finais ? 'comentarios-finais' : 'comentarios-iniciais'),
          secao: finais ? 'Encerramento' : 'Abertura',
          titulo: finais ? 'Comentários finais' : 'Comentários iniciais',
          tempo,
          comentavel: false,
          contexto: '',
          modo: 'comentario',
        });
        continue;
      }
      // Outro h3 desconhecido: ignora em vez de inventar parte.
    }
  }

  const faltando: string[] = [];
  if (!leitura) faltando.push('a leitura da semana');
  const ids = new Set(partes.map((p) => p.id));
  if (!ids.has('tesouros-discurso')) faltando.push('a parte 1 (Tesouros)');
  if (!ids.has('joias')) faltando.push('a parte 2 (Joias espirituais)');
  if (!ids.has('leitura-biblia')) faltando.push('a parte 3 (Leitura da Bíblia)');
  if (!ids.has('estudo-congregacao')) faltando.push('o Estudo bíblico de congregação');
  if (joiasPerguntas.length === 0) faltando.push('a pergunta das joias espirituais');
  if (faltando.length > 0) {
    throw new Error(
      `Não consegui ler ${faltando.join(', ')} na apostila oficial desta semana.`,
    );
  }

  return { leitura, meioSemana: partes, joiasPerguntas };
}

// Perguntas das joias: a pergunta específica (referência — pergunta?) e a
// pergunta aberta, exatamente como estão na apostila.
function extrairPerguntasJoias(trecho: string, leitura: string): string[] {
  const texto = trecho.replace(/\n/g, ' ').replace(/\s+/g, ' ');
  const perguntas: string[] = [];

  const aberta = texto.match(/Que joias espirituais você encontrou[^?]*\?/i);
  const antesDaAberta = aberta ? texto.slice(0, aberta.index) : texto;

  // Pergunta da apostila: referência (abreviada ou não, ex.: 'Eze. 7:19' ou
  // 'Ezequiel 5:1, 2') seguida de travessão e da pergunta. Se houver mais de
  // uma referência no trecho, vale a última antes da pergunta aberta.
  const reEspecifica =
    /((?:\d\s*)?[A-ZÀ-Ú][A-Za-zÀ-ú]{1,}\.?(?:\s+(?:de|da|do)\s+[A-ZÀ-Ú][A-Za-zÀ-ú]+)?\s+\d+:\d+(?:\s*[-–,]\s*\d+)*\s*[—–-]\s*[^?]+\?)/g;
  const candidatas = [...antesDaAberta.matchAll(reEspecifica)];
  const especifica = candidatas[candidatas.length - 1];
  if (especifica) {
    const limpa = especifica[1].replace(/\s+/g, ' ').trim();
    if (limpa) perguntas.push(limpa);
  }

  if (aberta) {
    let pergunta = aberta[0].replace(/\s+/g, ' ').trim();
    if (leitura && !pergunta.includes(leitura)) {
      pergunta = pergunta.replace(/\?$/, ` (${leitura})?`);
    }
    perguntas.push(pergunta);
  }
  return perguntas;
}

// Referência da leitura (ex.: 'Eze. 8:7-18') logo após o título da parte 3.
function extrairReferenciaLeitura(trecho: string): string | null {
  const texto = trecho.replace(/\n/g, ' ').replace(/\s+/g, ' ');
  const semTempo = texto.replace(/^.*?\(\d+\s*min\)\s*/, '');
  const m = semTempo.match(
    /^((?:\d\s*)?[A-Za-zÀ-ú]{2,}(?:\s+(?:de|da|do)\s+[A-Za-zÀ-ú]+)?\.?\s+\d+:\d+(?:\s*[-–,]\s*\d+)*)/,
  );
  return m ? m[1].replace(/\s+/g, ' ').trim() : null;
}

// Título do artigo de A Sentinela a partir do link da página de reuniões:
// "Com bons amigos ‘podemos resistir’ A Sentinela (Estudo) — 2026 | outubro"
function parsearArtigoSentinela(tituloLink: string): { artigo: string; edicao?: string } {
  const m = tituloLink.match(/^(.*?)\s+A Sentinela \(Estudo\)\s*[—–-]\s*(\d{4})\s*\|\s*(.+)$/i);
  if (m) {
    return {
      artigo: m[1].trim(),
      edicao: `edição de estudo de ${m[3].trim()} de ${m[2]}`,
    };
  }
  return { artigo: tituloLink.trim() };
}

// ---------------------------------------------------------------------------
// Busca oficial
// ---------------------------------------------------------------------------

async function buscarTexto(http: HttpFn, url: string, descricao: string): Promise<string> {
  let resposta;
  try {
    resposta = await http(url, { metodo: 'GET', timeoutMs: 20000 });
  } catch {
    throw new Error(`Sem conexão para buscar ${descricao} no site oficial (wol.jw.org).`);
  }
  if (resposta.status !== 200 || !resposta.texto) {
    throw new Error(
      `O site oficial respondeu ${resposta.status} ao buscar ${descricao}. Tente de novo mais tarde.`,
    );
  }
  return resposta.texto;
}

// Busca a semana na fonte oficial. deslocamento 0 = semana de dataBase,
// 1 = próxima, -1 = anterior. dataBase existe para testes; no app é hoje.
export async function buscarSemana(
  http: HttpFn,
  deslocamento = 0,
  dataBase: Date = new Date(),
): Promise<SemanaDados> {
  const { ano, semana, chave, segunda } = chaveSemana(dataBase, deslocamento);
  const periodo = periodoLegivel(segunda);
  const urlReunioes = `https://wol.jw.org/pt/wol/meetings/r5/lp-t/${ano}/${semana}`;

  const htmlReunioes = await buscarTexto(http, urlReunioes, 'as reuniões da semana');
  const documentos = extrairDocumentos(htmlReunioes);
  const apostila =
    documentos.find((d) => normalizar(d.titulo).includes('apostila vida e ministerio')) ??
    documentos[0];
  const sentinela =
    documentos.find((d) => normalizar(d.titulo).includes('a sentinela (estudo)')) ??
    documentos.find((d) => d.docid !== apostila?.docid);
  if (!apostila) {
    throw new Error('Não encontrei a apostila da semana na página oficial de reuniões.');
  }
  if (!sentinela || !sentinela.titulo) {
    throw new Error('Não encontrei o artigo de A Sentinela da semana na página oficial.');
  }

  const htmlApostila = await buscarTexto(http, apostila.url, 'a apostila da semana');
  const { leitura, meioSemana, joiasPerguntas } = parsearApostila(htmlApostila, periodo, segunda);

  const { artigo, edicao } = parsearArtigoSentinela(sentinela.titulo);
  const fimSemana: Parte[] = [
    {
      id: 'discurso-publico',
      secao: 'Reunião do fim de semana',
      titulo: 'Discurso público',
      comentavel: true,
      modo: 'comentario',
      contexto: `Discurso público da reunião do fim de semana de ${periodo}. Comentário sobre um ponto que chamou a atenção.`,
    },
    {
      id: 'estudo-sentinela',
      secao: 'Reunião do fim de semana',
      titulo: `Estudo de A Sentinela — “${artigo}”`,
      tempo: edicao,
      comentavel: true,
      modo: 'comentario',
      contexto:
        `Estudo de A Sentinela da semana de ${periodo}, artigo “${artigo}”` +
        `${edicao ? ` (${edicao})` : ''}. Fonte oficial: ${sentinela.url}`,
      fonteUrl: sentinela.url,
    },
  ];

  return {
    chave,
    periodo,
    leitura,
    meioSemana,
    fimSemana,
    joiasPerguntas,
    fonteUrl: apostila.url,
    buscadaEm: new Date().toISOString(),
    origem: 'oficial',
  };
}

// ---------------------------------------------------------------------------
// Cache local das semanas (até 4, 100% no aparelho)
// ---------------------------------------------------------------------------

function lerMapaCache(): Record<string, SemanaDados> {
  try {
    const bruto = obterArmazenamento().getItem(CHAVE_CACHE_SEMANAS);
    if (!bruto) return {};
    const dados = JSON.parse(bruto) as unknown;
    return dados && typeof dados === 'object' && !Array.isArray(dados)
      ? (dados as Record<string, SemanaDados>)
      : {};
  } catch {
    return {};
  }
}

export function salvarSemanaCache(semana: SemanaDados): void {
  try {
    const mapa = lerMapaCache();
    mapa[semana.chave] = { ...semana, origem: 'oficial' };
    const ordenadas = Object.values(mapa).sort((a, b) =>
      (b.buscadaEm || '').localeCompare(a.buscadaEm || ''),
    );
    const podado: Record<string, SemanaDados> = {};
    for (const s of ordenadas.slice(0, MAX_SEMANAS_CACHE)) podado[s.chave] = s;
    obterArmazenamento().setItem(CHAVE_CACHE_SEMANAS, JSON.stringify(podado));
  } catch {
    // cache é opcional; sem ele o app busca de novo
  }
}

export function lerSemanaCache(chave: string): SemanaDados | null {
  const semana = lerMapaCache()[chave];
  if (
    !semana ||
    typeof semana.periodo !== 'string' ||
    typeof semana.leitura !== 'string' ||
    !Array.isArray(semana.meioSemana) ||
    !Array.isArray(semana.fimSemana) ||
    !Array.isArray(semana.joiasPerguntas)
  ) {
    return null;
  }
  return { ...semana, origem: 'cache' };
}

// Ordem: cache fresco (<12h) → rede oficial → cache velho → semana embutida
// (só na semana atual). O aviso explica honestamente quando houve reserva.
export async function obterSemana(
  http: HttpFn,
  deslocamento = 0,
  dataBase: Date = new Date(),
): Promise<ResultadoObterSemana> {
  const { chave } = chaveSemana(dataBase, deslocamento);
  const cache = lerSemanaCache(chave);
  // Cache gravado por versão antiga pode não ter o link oficial do artigo
  // de A Sentinela: nesse caso busca de novo (o cache velho continua de
  // reserva se a rede falhar).
  const cacheCompleto = cache?.fimSemana.some(
    (p) => p.id === 'estudo-sentinela' && p.fonteUrl,
  );
  if (cache && cacheCompleto) {
    const idade = Date.now() - Date.parse(cache.buscadaEm);
    if (Number.isFinite(idade) && idade >= 0 && idade < CACHE_FRESCO_MS) {
      return { semana: cache, aviso: '' };
    }
  }

  try {
    const semana = await buscarSemana(http, deslocamento, dataBase);
    salvarSemanaCache(semana);
    return { semana, aviso: '' };
  } catch (erro) {
    const detalhe = erro instanceof Error ? erro.message : 'Erro ao buscar a semana oficial.';
    if (cache) {
      return {
        semana: cache,
        aviso: `${detalhe} Mostrando a semana salva neste aparelho.`,
      };
    }
    if (deslocamento === 0) {
      const embutida = semanaEmbutida();
      return {
        semana: embutida,
        aviso: `${detalhe} Mostrando a semana embutida no app (${embutida.periodo}).`,
      };
    }
    throw erro instanceof Error ? erro : new Error(detalhe);
  }
}
