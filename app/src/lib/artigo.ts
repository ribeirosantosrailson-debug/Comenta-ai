// Comenta Aí — estudo de A Sentinela parágrafo por parágrafo.
//
// Busca o artigo da semana somente na Biblioteca On-line (wol.jw.org), a
// partir do link oficial obtido da página de reuniões, e monta os grupos
// pergunta + parágrafos na ordem do artigo. Direitos (Termos de Uso do
// jw.org): uso pessoal e não comercial. NENHUM texto do artigo vai embutido
// no APK, nada é subido a servidor e o conteúdo NÃO entra no backup — ele é
// buscado no aparelho do usuário e guardado só em cache local, para leitura
// e preparação pessoal daquela semana, sempre com crédito e link oficial.
// Se o formato oficial mudar e o parse não for confiável, lança erro em
// pt-BR em vez de inventar parágrafo ou pergunta.

import { linkOficialValido, type HttpFn } from './nucleo';
import { obterArmazenamento } from './cache';

export interface ParagrafoArtigo {
  numero: number;
  texto: string;
  referencias: string[]; // textos bíblicos citados, como referência
  legenda?: string; // legenda da imagem, quando houver
}

export interface GrupoEstudo {
  id: string; // 'par-1-2' ou 'par-3'
  numeros: number[];
  pergunta: string;
  subtitulo?: string;
  paragrafos: ParagrafoArtigo[];
}

export interface QuadroArtigo {
  titulo: string;
  paragrafos: string[];
  aposGrupo: number; // quantos grupos vêm antes deste quadro na ordem
}

export interface ArtigoEstudo {
  titulo: string;
  canticoInicial?: string;
  textoTema?: string;
  objetivo?: string;
  grupos: GrupoEstudo[];
  quadros: QuadroArtigo[];
  canticoFinal?: string;
  notas: string[];
  url: string;
  buscadoEm: string; // ISO
  origem: 'oficial' | 'cache';
}

export interface ResultadoObterArtigo {
  artigo: ArtigoEstudo;
  aviso: string; // '' quando veio direto da fonte oficial ou do cache
}

const CHAVE_CACHE_ARTIGOS = 'comenta-ai-artigos-v1';
const MAX_ARTIGOS_CACHE = 3;

// ---------------------------------------------------------------------------
// Limpeza de HTML (sem DOM, igual no WebView e em testes Node)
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

function classeDe(atributos: string): string {
  const m = atributos.match(/class="([^"]*)"/i) ?? atributos.match(/class='([^']*)'/i);
  return m ? m[1] : '';
}

function temClasse(atributos: string, classe: string): boolean {
  return classeDe(atributos).split(/\s+/).includes(classe);
}

// Referências bíblicas citadas no parágrafo: links de classe "b" da
// Biblioteca On-line, mostrados só como referência (ex.: "Mat. 15:31").
function referenciasDe(html: string): string[] {
  const refs: string[] = [];
  const re = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    if (!temClasse(m[1], 'b')) continue;
    const ref = textoPuro(m[2]).replace(/\s+/g, ' ').trim();
    if (ref && !refs.includes(ref)) refs.push(ref);
  }
  return refs;
}

// ---------------------------------------------------------------------------
// Parse do artigo oficial
// ---------------------------------------------------------------------------

export function parsearArtigo(html: string, url: string): ArtigoEstudo {
  const inicioArtigo = html.search(/<article\b/i);
  const fimArtigo = html.toLowerCase().lastIndexOf('</article>');
  if (inicioArtigo < 0 || fimArtigo <= inicioArtigo) {
    throw new Error('Não encontrei o artigo na página oficial. O formato pode ter mudado.');
  }
  const corpo = html.slice(inicioArtigo, fimArtigo);

  let titulo = '';
  let canticoInicial: string | undefined;
  let canticoFinal: string | undefined;
  let textoTema: string | undefined;
  let objetivo: string | undefined;
  let esperandoObjetivo = false;
  let subtituloPendente: string | undefined;
  let quadroAtual: QuadroArtigo | null = null;
  const grupos: GrupoEstudo[] = [];
  const quadros: QuadroArtigo[] = [];
  const notas: string[] = [];

  const re = /<(h1|h2|p|figure)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(corpo)) !== null) {
    const tag = m[1].toLowerCase();
    const atributos = m[2];
    const interno = m[3];

    if (tag === 'figure') {
      const legendaMatch = interno.match(/<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/i);
      const legenda = legendaMatch
        ? textoPuro(legendaMatch[1]).replace(/\n/g, ' ').trim()
        : '';
      const ultimoGrupo = grupos[grupos.length - 1];
      const ultimoParagrafo = ultimoGrupo?.paragrafos[ultimoGrupo.paragrafos.length - 1];
      if (legenda && ultimoParagrafo && !ultimoParagrafo.legenda) {
        ultimoParagrafo.legenda = legenda;
      }
      continue;
    }

    const texto = textoPuro(interno).replace(/\n/g, ' ').replace(/\s+/g, ' ').trim();
    if (!texto) continue;

    if (tag === 'h1') {
      if (!titulo) titulo = texto;
      continue;
    }

    if (tag === 'h2') {
      quadroAtual = null;
      if (/data-pid="/i.test(atributos)) {
        // Subtítulo de seção do artigo (vem antes da próxima pergunta).
        subtituloPendente = texto;
      } else {
        // Quadro ou revisão no fim: título sem data-pid.
        quadroAtual = { titulo: texto, paragrafos: [], aposGrupo: grupos.length };
        quadros.push(quadroAtual);
      }
      continue;
    }

    // tag === 'p'
    if (temClasse(atributos, 'contextTtl')) continue;
    if (temClasse(atributos, 'themeScrp')) {
      textoTema = texto;
      continue;
    }
    if (temClasse(atributos, 'pubRefs')) {
      if (/^OBJETIVO$/i.test(texto)) {
        esperandoObjetivo = true;
      } else if (esperandoObjetivo) {
        objetivo = texto;
        esperandoObjetivo = false;
      } else if (/c[âa]ntico/i.test(texto)) {
        if (grupos.length === 0) canticoInicial = texto;
        else {
          canticoFinal = texto;
          quadroAtual = null; // nota de rodapé depois do cântico não é do quadro
        }
      }
      continue;
    }

    if (temClasse(atributos, 'qu')) {
      quadroAtual = null;
      const faixa = texto.match(/^(\d+)(?:\s*[-–]\s*(\d+))?\.\s*(.*)$/);
      if (!faixa || !faixa[3]) {
        throw new Error('Encontrei uma pergunta do estudo em formato inesperado na página oficial.');
      }
      const primeiro = Number(faixa[1]);
      const ultimo = faixa[2] ? Number(faixa[2]) : primeiro;
      const numeros: number[] = [];
      for (let n = primeiro; n <= ultimo; n += 1) numeros.push(n);
      grupos.push({
        id: numeros.length > 1 ? `par-${primeiro}-${ultimo}` : `par-${primeiro}`,
        numeros,
        pergunta: faixa[3].trim(),
        subtitulo: subtituloPendente,
        paragrafos: [],
      });
      subtituloPendente = undefined;
      continue;
    }

    const numeroMatch = interno.match(/class="[^"]*\bparNum\b[^"]*"[^>]*data-pnum="(\d+)"/i)
      ?? interno.match(/data-pnum="(\d+)"[^>]*class="[^"]*\bparNum\b/i);
    if (numeroMatch) {
      quadroAtual = null;
      const grupo = grupos[grupos.length - 1];
      if (!grupo) {
        throw new Error('Encontrei parágrafo numerado sem pergunta no artigo oficial.');
      }
      // Remove o marcador do número para o texto começar no conteúdo.
      const semNumero = interno.replace(
        /<span\b[^>]*class="[^"]*\bparNum\b[^"]*"[^>]*>[\s\S]*?<\/span>/i,
        ' ',
      );
      const textoParagrafo = textoPuro(semNumero).replace(/\n/g, ' ').replace(/\s+/g, ' ').trim();
      if (!textoParagrafo) {
        throw new Error('Encontrei um parágrafo vazio no artigo oficial.');
      }
      grupo.paragrafos.push({
        numero: Number(numeroMatch[1]),
        texto: textoParagrafo,
        referencias: referenciasDe(interno),
      });
      continue;
    }

    if (quadroAtual) {
      quadroAtual.paragrafos.push(texto);
      continue;
    }
    if (grupos.length > 0) {
      // Nota de rodapé ou texto avulso depois dos parágrafos.
      notas.push(texto);
    }
  }

  // Conferência de confiança: título, grupos suficientes, parágrafos
  // sequenciais 1..N e cada grupo com os parágrafos da sua pergunta.
  if (!titulo) throw new Error('Não encontrei o título do artigo na página oficial.');
  if (grupos.length < 5) {
    throw new Error('O artigo oficial veio incompleto; não vou montar o estudo pela metade.');
  }
  let esperado = 1;
  for (const grupo of grupos) {
    const numerosDoGrupo = grupo.paragrafos.map((p) => p.numero);
    if (JSON.stringify(numerosDoGrupo) !== JSON.stringify(grupo.numeros)) {
      throw new Error(
        `Os parágrafos da pergunta ${grupo.numeros.join('-')} não conferem na página oficial.`,
      );
    }
    for (const p of grupo.paragrafos) {
      if (p.numero !== esperado) {
        throw new Error('A numeração dos parágrafos do artigo oficial não está sequencial.');
      }
      esperado += 1;
    }
  }

  return {
    titulo,
    canticoInicial,
    textoTema,
    objetivo,
    grupos,
    quadros: quadros.filter((q) => q.paragrafos.length > 0),
    canticoFinal,
    notas,
    url,
    buscadoEm: new Date().toISOString(),
    origem: 'oficial',
  };
}

// ---------------------------------------------------------------------------
// Cache local do artigo (só neste aparelho, nunca no backup)
// ---------------------------------------------------------------------------

function lerMapaCache(): Record<string, ArtigoEstudo> {
  try {
    const bruto = obterArmazenamento().getItem(CHAVE_CACHE_ARTIGOS);
    if (!bruto) return {};
    const dados = JSON.parse(bruto) as unknown;
    return dados && typeof dados === 'object' && !Array.isArray(dados)
      ? (dados as Record<string, ArtigoEstudo>)
      : {};
  } catch {
    return {};
  }
}

export function lerArtigoCache(url: string): ArtigoEstudo | null {
  const artigo = lerMapaCache()[url];
  if (
    !artigo ||
    typeof artigo.titulo !== 'string' ||
    !Array.isArray(artigo.grupos) ||
    artigo.grupos.length === 0
  ) {
    return null;
  }
  return { ...artigo, origem: 'cache' };
}

export function salvarArtigoCache(artigo: ArtigoEstudo): void {
  try {
    const mapa = lerMapaCache();
    mapa[artigo.url] = { ...artigo, origem: 'oficial' };
    const ordenados = Object.values(mapa).sort((a, b) =>
      (b.buscadoEm || '').localeCompare(a.buscadoEm || ''),
    );
    const podado: Record<string, ArtigoEstudo> = {};
    for (const a of ordenados.slice(0, MAX_ARTIGOS_CACHE)) podado[a.url] = a;
    obterArmazenamento().setItem(CHAVE_CACHE_ARTIGOS, JSON.stringify(podado));
  } catch {
    // cache é opcional; sem ele o app busca de novo na fonte oficial
  }
}

// Ordem: cache local (o artigo da semana não muda) → rede oficial.
// Sem rede e sem cache, erro honesto — nunca inventa conteúdo.
export async function obterArtigo(
  http: HttpFn,
  url: string,
  forcar = false,
): Promise<ResultadoObterArtigo> {
  if (!linkOficialValido(url)) {
    throw new Error('O link do estudo não é de um site oficial (jw.org / wol.jw.org).');
  }
  const cache = lerArtigoCache(url);
  if (cache && !forcar) return { artigo: cache, aviso: '' };

  let resposta;
  try {
    resposta = await http(url, { metodo: 'GET', timeoutMs: 20000 });
  } catch {
    if (cache) {
      return {
        artigo: cache,
        aviso: 'Sem conexão agora; mostrando o estudo guardado neste aparelho.',
      };
    }
    throw new Error('Sem conexão para buscar o estudo na Biblioteca On-line (wol.jw.org).');
  }
  if (resposta.status !== 200 || !resposta.texto) {
    if (cache) {
      return {
        artigo: cache,
        aviso: `O site oficial respondeu ${resposta.status}; mostrando o estudo guardado neste aparelho.`,
      };
    }
    throw new Error(
      `O site oficial respondeu ${resposta.status} ao buscar o estudo. Tente de novo mais tarde.`,
    );
  }
  const artigo = parsearArtigo(resposta.texto, url);
  salvarArtigoCache(artigo);
  return { artigo, aviso: '' };
}

// Material de um grupo para gerar comentários: pergunta + parágrafos, do
// jeito que está na fonte oficial, com as referências citadas.
export function materialDoGrupo(artigo: ArtigoEstudo, grupo: GrupoEstudo): string {
  const faixa =
    grupo.numeros.length > 1
      ? `Parágrafos ${grupo.numeros[0]}-${grupo.numeros[grupo.numeros.length - 1]}`
      : `Parágrafo ${grupo.numeros[0]}`;
  const partes = [
    `Estudo de A Sentinela — “${artigo.titulo}”. ${faixa}.`,
    `Pergunta: ${grupo.pergunta}`,
    ...grupo.paragrafos.map((p) => {
      const refs = p.referencias.length > 0 ? ` (Textos citados: ${p.referencias.join('; ')})` : '';
      const legenda = p.legenda ? `\nLegenda da imagem: ${p.legenda}` : '';
      return `${p.numero}. ${p.texto}${refs}${legenda}`;
    }),
  ];
  return partes.join('\n\n');
}

export function tituloDoGrupo(_artigo: ArtigoEstudo, grupo: GrupoEstudo): string {
  const faixa =
    grupo.numeros.length > 1
      ? `Parágrafos ${grupo.numeros[0]}-${grupo.numeros[grupo.numeros.length - 1]}`
      : `Parágrafo ${grupo.numeros[0]}`;
  return `A Sentinela — ${faixa}: ${grupo.pergunta}`;
}

export function parteIdDoGrupo(semanaChave: string, grupo: GrupoEstudo): string {
  return `estudo-sentinela-${semanaChave}-${grupo.id}`;
}
