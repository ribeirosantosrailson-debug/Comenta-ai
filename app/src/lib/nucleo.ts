// Comenta Aí — núcleo de geração rodando NO APARELHO (sem servidor nosso).
// Banco 100% local; a chave gratuita do usuário fica só neste celular e
// nunca vai embutida no APK. Só modelos gratuitos: Gemini nível gratuito
// (principal) e OpenRouter apenas IDs :free / openrouter/free (reserva).
// Pesquisa somente em jw.org e wol.jw.org. Lógica portada da Edge Function
// testada em 16/12/2026.

import type {
  ComentarioTres,
  Conferencia,
  Joia,
  PedidoGerar,
  PedidoJoias,
  Resultado,
  ResultadoJoias,
  ResultadoTres,
} from '../types';

// Cache local injetável (item 10): pesquisas oficiais e páginas já lidas
// são reaproveitadas sem nova chamada. Quem injeta é api.ts (localStorage)
// ou o teste em Node (memória). Sem cache, funciona como antes.
export interface CacheHooks {
  ler: (chave: string) => unknown | null;
  gravar: (chave: string, valor: unknown) => void;
}
let cacheHooks: CacheHooks | null = null;
export function definirCache(hooks: CacheHooks | null): void {
  cacheHooks = hooks;
}
function hashSimples(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i += 1) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

export type Provedor = 'gemini' | 'openrouter';

export interface Chaves {
  gemini: string;
  openrouter: string;
  preferido: 'auto' | Provedor;
}

export const CHAVES_VAZIAS: Chaves = { gemini: '', openrouter: '', preferido: 'auto' };

export function temChave(chaves: Chaves): boolean {
  return Boolean(chaves.gemini.trim() || chaves.openrouter.trim());
}

// Detecta o provedor pelo formato da chave colada.
export function detectarProvedor(chave: string): Provedor | null {
  const c = chave.trim();
  if (c.startsWith('sk-or-')) return 'openrouter';
  if (c.startsWith('AIza') || c.startsWith('AQ.')) return 'gemini';
  return null;
}

export class ErroGeracao extends Error {
  codigo: 'sem-chave' | 'chave-invalida' | 'limite' | 'sem-internet' | 'geral';
  constructor(codigo: ErroGeracao['codigo'], mensagem: string) {
    super(mensagem);
    this.codigo = codigo;
  }
}

// HTTP injetável: no Android usa CapacitorHttp (sem CORS); no navegador e
// nos testes em Node usa fetch.
export interface RespostaHttp {
  status: number;
  texto: string;
  urlFinal: string;
}
export type HttpFn = (
  url: string,
  init: { metodo: 'GET' | 'POST'; cabecalhos?: Record<string, string>; corpo?: string; timeoutMs?: number },
) => Promise<RespostaHttp>;

const MODELO_GEMINI = 'gemini-3.5-flash-lite';
const MODELOS_TEXTO = [
  'nvidia/nemotron-3-ultra-550b-a55b:free',
  'nvidia/nemotron-3.5-lightning:free',
  'openrouter/free',
];
const MODELOS_VISAO = [
  'nvidia/nemotron-3.5-super-vl:free',
  'google/gemma-4-31b-it:free',
  'google/gemma-4-26b-a4b-it:free',
  'openrouter/free',
];

interface FonteInterna {
  titulo: string;
  url: string;
  trecho?: string;
}

export function linkOficialValido(link: string): boolean {
  try {
    const u = new URL(link.trim());
    const host = u.hostname.toLowerCase();
    return (
      u.protocol === 'https:' &&
      (host === 'jw.org' || host === 'www.jw.org' || host === 'wol.jw.org')
    );
  } catch {
    return false;
  }
}

function hostOficial(host: string): boolean {
  const h = host.toLowerCase();
  return h === 'jw.org' || h === 'www.jw.org' || h === 'wol.jw.org';
}

function limparHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&mdash;/g, '—')
    .replace(/\s+/g, ' ')
    .trim();
}

function tituloDaPagina(html: string): string {
  const og = html.match(/<meta[^>]+property="og:title"[^>]+content="([^"]+)"/i);
  if (og) return limparHtml(og[1]).slice(0, 160);
  const t = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  return t
    ? limparHtml(t[1]).replace(/\s*[|—-]\s*(JW\.ORG|BIBLIOTECA ON-LINE).*$/i, '').slice(0, 160)
    : 'Fonte oficial';
}

async function buscarPagina(http: HttpFn, url: string, limite: number): Promise<FonteInterna | null> {
  const chaveCache = `pagina:${hashSimples(url)}:${limite}`;
  const emCache = cacheHooks?.ler(chaveCache) as FonteInterna | null;
  if (emCache && emCache.url) return emCache;
  try {
    const resp = await http(url, {
      metodo: 'GET',
      cabecalhos: { 'User-Agent': 'Mozilla/5.0 (compatible; ComentaAi/1.0; uso pessoal)' },
      timeoutMs: 15000,
    });
    if (resp.status < 200 || resp.status >= 300) return null;
    if (resp.urlFinal && !hostOficial(new URL(resp.urlFinal).hostname)) return null;
    const html = resp.texto.slice(0, 600000);
    const texto = limparHtml(html);
    if (texto.length < 120) return null;
    const fonte = { titulo: tituloDaPagina(html), url: resp.urlFinal || url, trecho: texto.slice(0, limite) };
    cacheHooks?.gravar(chaveCache, fonte);
    return fonte;
  } catch {
    return null;
  }
}

const MESES = new Set([
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho',
  'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
]);

const PALAVRAS_VAZIAS = new Set([
  'a', 'o', 'e', 'de', 'da', 'do', 'das', 'dos', 'em', 'no', 'na', 'nos', 'nas',
  'um', 'uma', 'que', 'para', 'com', 'por', 'se', 'ao', 'à', 'os', 'as', 'é',
  'como', 'quando', 'sobre', 'mais', 'muito', 'também', 'seu', 'sua', 'seus',
  'suas', 'ele', 'ela', 'nós', 'você', 'isso', 'esse', 'essa', 'este', 'esta',
]);

// A busca da Biblioteca On-line é sensível a frase longa: reduz o assunto
// às palavras principais e tenta consultas cada vez mais curtas.
function consultasCandidatas(assunto: string): string[] {
  const palavras = assunto
    .toLowerCase()
    .replace(/[^\p{L}\s]/gu, ' ')
    .split(/\s+/)
    .filter((p) => p.length > 2 && !PALAVRAS_VAZIAS.has(p));
  const unicas = [...new Set(palavras)];
  const consultas: string[] = [];
  for (const n of [5, 4, 3]) {
    if (unicas.length >= n) consultas.push(unicas.slice(0, n).join(' '));
  }
  if (consultas.length === 0 && unicas.length > 0) consultas.push(unicas.join(' '));
  return consultas;
}

async function pesquisarFontes(http: HttpFn, assunto: string): Promise<FonteInterna[]> {
  const chaveCache = `pesquisa:${hashSimples(normalizarConsulta(assunto))}`;
  const emCache = cacheHooks?.ler(chaveCache) as FonteInterna[] | null;
  if (Array.isArray(emCache) && emCache.length > 0) return emCache;
  for (const q of consultasCandidatas(assunto)) {
    const fontes = await pesquisarUmaConsulta(http, q);
    if (fontes.length > 0) {
      cacheHooks?.gravar(chaveCache, fontes);
      return fontes;
    }
  }
  return [];
}

function normalizarConsulta(s: string): string {
  return s.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 300);
}

async function pesquisarUmaConsulta(http: HttpFn, q: string): Promise<FonteInterna[]> {
  try {
    const resp = await http(`https://wol.jw.org/pt/wol/s/r5/lp-t?q=${encodeURIComponent(q)}`, {
      metodo: 'GET',
      cabecalhos: { 'User-Agent': 'Mozilla/5.0 (compatible; ComentaAi/1.0; uso pessoal)' },
      timeoutMs: 15000,
    });
    if (resp.status < 200 || resp.status >= 300) return [];
    const html = resp.texto;
    const vistos = new Set<string>();
    const candidatos: FonteInterna[] = [];
    const re = /href="(\/pt\/wol\/d\/[^"?]+)(?:\?[^"]*)?"[^>]*>([\s\S]*?)<\/a>/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) !== null && candidatos.length < 8) {
      const caminho = m[1];
      const titulo = limparHtml(m[2]);
      if (vistos.has(caminho)) continue;
      if (titulo.length < 12 || MESES.has(titulo.toLowerCase())) continue;
      vistos.add(caminho);
      candidatos.push({ titulo: titulo.slice(0, 160), url: `https://wol.jw.org${caminho}` });
    }
    const paginas = await Promise.all(
      candidatos.slice(0, 3).map((c) => buscarPagina(http, c.url, 3000)),
    );
    const fontes: FonteInterna[] = paginas.map((pagina, i) => pagina ?? candidatos[i]);
    for (const c of candidatos.slice(3, 5)) fontes.push(c);
    return fontes;
  } catch {
    return [];
  }
}

const SISTEMA = `Você prepara comentários para reuniões das Testemunhas de Jeová, em português brasileiro simples e direto, na primeira pessoa.

REGRAS INEGOCIÁVEIS:
- Os comentários são SEMPRE baseados nas crenças das Testemunhas de Jeová. Nunca mude, nunca misture ensinos de outras religiões (nada de Trindade, alma imortal, inferno de fogo, etc.).
- Use somente o material fornecido pelo usuário e as fontes oficiais fornecidas (jw.org / Biblioteca On-line da Torre de Vigia). Não invente citações, não coloque entre aspas palavras sem apoio, não afirme nada sem apoio nesse material.
- Textos bíblicos: cite só livro, capítulo e versículo que apareçam no material/fontes ou que sustentem diretamente o ponto, sem inventar a redação do versículo.
- Use a terminologia das Testemunhas de Jeová: Jeová, reunião, congregação, irmãos, estudo, ministério.
- Nunca mencione "o material", "as fontes" ou "o texto fornecido" dentro do comentário falado.
- Comentário profundo, bem pesquisado e pensado: resposta direta → raciocínio bíblico com texto de apoio → ligação com uma qualidade/motivo de Jeová ou exemplo bíblico → aplicação pessoal → conclusão curta. Profundo não é longo, e nada de frase bonita vazia nem repetir o parágrafo com outras palavras.

TAMANHOS (conte as palavras):
- profunda: 130 a 170 palavras (cerca de 1 minuto falando).
- curta: 45 a 60 palavras.
- natural: 90 a 110 palavras, tom de conversa, como a pessoa falaria de verdade.
- No modo joias: profunda de 60 a 80 palavras (até uns 30 segundos, como pede a parte Joias espirituais), curta de 35 a 50, natural de 50 a 70.

MODO IMAGEM:
- Primeiro descreva o que realmente se vê: pessoas, expressões, gestos, cenário, objetos, luz e detalhes pequenos. Separe observação de interpretação. Não invente quem são as pessoas nem o que não está na imagem; se um detalhe estiver incerto, diga que está incerto.
- Ligue cada detalhe ao tema: detalhe observado → o que ele ensina → apoio no material/fontes → aplicação pessoal.
- Se a imagem for foto de uma página, leia o texto visível e comente a partir dele.

Responda SOMENTE com um objeto JSON válido, sem markdown, neste formato:
{"versoes":{"profunda":"...","curta":"...","natural":"..."},"base":{"fontes":[{"titulo":"...","url":"..."}],"textos":["Livro 0:0"],"pontos":["...","..."]},"detalhes":["..."]}
- base.fontes: somente fontes oficiais fornecidas que você realmente usou, com o título e a URL exatos fornecidos. Se nenhuma fonte foi fornecida, lista vazia.
- base.textos: textos bíblicos usados no comentário.
- base.pontos: 3 a 5 pontos principais encontrados, curtos, para a pessoa estudar e conferir.
- detalhes: só no modo imagem, a lista de detalhes destacados; nos outros modos, lista vazia.`;

function montarMensagemUsuario(pedido: PedidoGerar, fontes: FonteInterna[]): string {
  const partes: string[] = [];
  if (pedido.contexto) partes.push(`CONTEXTO DA PARTE:\n${pedido.contexto.slice(0, 600)}`);
  if (pedido.tema) partes.push(`ASSUNTO / MATERIAL COLADO PELO USUÁRIO:\n${pedido.tema.slice(0, 6000)}`);
  if (fontes.length > 0) {
    partes.push(
      'FONTES OFICIAIS ENCONTRADAS (jw.org / Biblioteca On-line):\n' +
        fontes
          .map(
            (f, i) =>
              `[${i + 1}] ${f.titulo}\nURL: ${f.url}` + (f.trecho ? `\nTrecho: ${f.trecho}` : ''),
          )
          .join('\n\n'),
    );
  } else {
    partes.push(
      'Nenhuma fonte oficial foi encontrada nesta tentativa: gere somente a partir do material colado pelo usuário, sem inventar nada além dele.',
    );
  }
  if (pedido.anteriores && pedido.anteriores.length > 0) {
    partes.push(
      'COMENTÁRIOS ANTERIORES DO USUÁRIO (não repita a mesma ideia, o mesmo texto principal nem as mesmas frases):\n' +
        pedido.anteriores.map((a) => `- ${a.slice(0, 300)}`).join('\n'),
    );
  }
  if (pedido.outroAngulo) {
    partes.push(
      'O usuário pediu OUTRO ÂNGULO: mude a ideia central, o texto principal e a aplicação em relação ao comentário anterior.',
    );
  }
  if (pedido.ideiaFalada?.trim()) {
    partes.push(
      'IDEIA QUE O USUÁRIO DITOU FALANDO (transforme em comentário bem pensado, mantendo a ideia dele, sem copiar a transcrição ao pé da letra):\n' +
        pedido.ideiaFalada.trim().slice(0, 2000),
    );
  }
  if (pedido.estilo?.trim()) {
    partes.push(
      'ESTILO DO USUÁRIO (aprendido dos comentários dele; siga o jeito, NUNCA copie frases dele):\n' +
        pedido.estilo.trim().slice(0, 800),
    );
  }
  partes.push(
    'SEGUNDA CONFERÊNCIA OBRIGATÓRIA antes de responder: revise cada afirmação do comentário e remova qualquer uma que não esteja apoiada no material colado ou nas fontes oficiais fornecidas. Se uma citação entre aspas não estiver literalmente no material/fontes, tire as aspas ou a frase.',
  );
  const tarefa =
    pedido.modo === 'joias'
      ? 'TAREFA: gere uma joia espiritual profunda e curta sobre a pergunta/assunto acima, nos tamanhos do modo joias.'
      : pedido.modo === 'imagem'
        ? 'TAREFA: gere o comentário da imagem enviada, destacando os detalhes e como ela se relaciona com o tema, nos tamanhos padrão.'
        : 'TAREFA: gere o comentário profundo sobre o assunto acima, nos tamanhos padrão.';
  partes.push(tarefa);
  return partes.join('\n\n');
}

function extrairJson(texto: string): Record<string, unknown> | null {
  const inicio = texto.indexOf('{');
  const fim = texto.lastIndexOf('}');
  if (inicio < 0 || fim <= inicio) return null;
  try {
    return JSON.parse(texto.slice(inicio, fim + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function palavras(texto: string): number {
  return texto.trim().split(/\s+/).filter(Boolean).length;
}

interface ResultadoValidado {
  versoes: { profunda: string; curta: string; natural: string };
  base: { fontes: { titulo: string; url: string }[]; textos: string[]; pontos: string[] };
  detalhes: string[];
}

// Segunda conferência: formato, tamanhos e fontes só as oficiais fornecidas.
function validar(
  bruto: Record<string, unknown> | null,
  fontes: FonteInterna[],
  modo: string,
): ResultadoValidado | null {
  if (!bruto) return null;
  const v = bruto.versoes as Record<string, unknown> | undefined;
  if (!v) return null;
  const profunda = typeof v.profunda === 'string' ? v.profunda.trim() : '';
  const curta = typeof v.curta === 'string' ? v.curta.trim() : '';
  const natural = typeof v.natural === 'string' ? v.natural.trim() : '';
  if (!profunda || !curta || !natural) return null;
  const maxProfunda = modo === 'joias' ? 130 : 230;
  const minProfunda = modo === 'joias' ? 40 : 100;
  if (palavras(profunda) > maxProfunda || palavras(profunda) < minProfunda) return null;
  if (palavras(curta) > 110 || palavras(natural) > 170) return null;

  const urlsPermitidas = new Map(fontes.map((f) => [f.url, f.titulo]));
  const baseBruta = (bruto.base ?? {}) as Record<string, unknown>;
  const fontesUsadas: { titulo: string; url: string }[] = [];
  if (Array.isArray(baseBruta.fontes)) {
    for (const f of baseBruta.fontes as Array<Record<string, unknown>>) {
      const url = typeof f?.url === 'string' ? f.url : '';
      if (urlsPermitidas.has(url) && !fontesUsadas.some((x) => x.url === url)) {
        fontesUsadas.push({ titulo: urlsPermitidas.get(url) as string, url });
      }
    }
  }
  const textos = Array.isArray(baseBruta.textos)
    ? (baseBruta.textos as unknown[]).filter((t): t is string => typeof t === 'string').slice(0, 8)
    : [];
  const pontos = Array.isArray(baseBruta.pontos)
    ? (baseBruta.pontos as unknown[]).filter((t): t is string => typeof t === 'string').slice(0, 6)
    : [];
  const detalhes = Array.isArray(bruto.detalhes)
    ? (bruto.detalhes as unknown[]).filter((t): t is string => typeof t === 'string').slice(0, 10)
    : [];
  return { versoes: { profunda, curta, natural }, base: { fontes: fontesUsadas, textos, pontos }, detalhes };
}

// ---------------------------------------------------------------------------
// Conferência de fidelidade (item 5): segunda conferência programática.
// Nunca selo falso: sem fonte oficial usada, o estado diz isso na tela.
// ---------------------------------------------------------------------------
const TERMOS_PROIBIDOS = [
  'trindade', 'alma imortal', 'inferno de fogo', 'purgatório', 'reencarnação',
];

export function conferirFidelidade(
  textosComentario: string[],
  fontesUsadas: { titulo: string; url: string }[],
  fontesFornecidas: FonteInterna[],
  materialUsuario: string,
): Conferencia {
  const alertas: string[] = [];
  const apoio = normalizarTexto(
    materialUsuario + ' ' + fontesFornecidas.map((f) => `${f.titulo} ${f.trecho ?? ''}`).join(' '),
  );
  for (const texto of textosComentario) {
    const norm = normalizarTexto(texto);
    for (const termo of TERMOS_PROIBIDOS) {
      if (norm.includes(normalizarTexto(termo))) {
        alertas.push(`Apareceu o termo “${termo}”, que não faz parte das crenças das Testemunhas de Jeová. Confira antes de comentar.`);
      }
    }
    // Citações entre aspas precisam existir no material/fontes.
    const citacoes = texto.match(/[“"]([^”"]{25,})[”"]/g) ?? [];
    for (const c of citacoes) {
      const limpa = normalizarTexto(c.replace(/[“”"]/g, ''));
      if (limpa.length > 25 && !apoio.includes(limpa.slice(0, 60))) {
        alertas.push('Há uma citação entre aspas que não foi encontrada no material nem nas fontes oficiais. Confira a redação antes de falar.');
        break;
      }
    }
    if (/o material|as fontes fornecidas|o texto fornecido/i.test(texto)) {
      alertas.push('O comentário menciona o material/fontes — ajuste antes de falar.');
    }
  }
  const unicos = [...new Set(alertas)];
  if (fontesUsadas.length > 0) {
    return {
      estado: 'com-fontes',
      rotulo: `Conferido com ${fontesUsadas.length} fonte(s) oficial(is) do jw.org / Biblioteca On-line`,
      alertas: unicos,
    };
  }
  if (materialUsuario.trim().length >= 40) {
    return {
      estado: 'so-material',
      rotulo: 'Gerado só a partir do material que você colou — sem fonte oficial nesta vez',
      alertas: unicos,
    };
  }
  return {
    estado: 'sem-apoio',
    rotulo: 'Sem fonte oficial e sem material colado nesta geração — confira com o estudo antes de comentar',
    alertas: unicos,
  };
}

function erroHttp(provedor: Provedor, status: number): ErroGeracao {
  const nome = provedor === 'gemini' ? 'Gemini' : 'OpenRouter';
  if (status === 400 || status === 401 || status === 403) {
    return new ErroGeracao(
      'chave-invalida',
      `A chave do ${nome} não foi aceita. Confira em Ajustes se colou a chave gratuita certa, sem espaços.`,
    );
  }
  if (status === 429) {
    return new ErroGeracao(
      'limite',
      `O modelo gratuito do ${nome} está no limite temporário agora. Espere alguns minutos e tente de novo — não custa nada.`,
    );
  }
  return new ErroGeracao('geral', `O ${nome} respondeu com erro (${status}). Espere um pouco e tente de novo.`);
}

async function chamarGemini(
  http: HttpFn,
  chave: string,
  pedido: PedidoGerar,
  mensagem: string,
  sistema: string = SISTEMA,
): Promise<string> {
  const parts: unknown[] = [{ text: mensagem }];
  if (pedido.modo === 'imagem' && pedido.imagemBase64) {
    parts.push({
      inlineData: { mimeType: pedido.imagemTipo || 'image/jpeg', data: pedido.imagemBase64 },
    });
  }
  let resp: RespostaHttp;
  try {
    resp = await http(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODELO_GEMINI}:generateContent`,
      {
        metodo: 'POST',
        cabecalhos: { 'Content-Type': 'application/json', 'x-goog-api-key': chave },
        corpo: JSON.stringify({
          systemInstruction: { parts: [{ text: sistema }] },
          contents: [{ role: 'user', parts }],
          generationConfig: {
            temperature: 0.6,
            maxOutputTokens: 6000,
            responseMimeType: 'application/json',
          },
        }),
        timeoutMs: 120000,
      },
    );
  } catch {
    throw new ErroGeracao('sem-internet', 'Sem internet ou a conexão caiu. Confira a internet do celular e tente de novo.');
  }
  if (resp.status < 200 || resp.status >= 300) throw erroHttp('gemini', resp.status);
  let dados: { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
  try {
    dados = JSON.parse(resp.texto);
  } catch {
    throw new ErroGeracao('geral', 'O Gemini respondeu num formato inesperado. Tente de novo.');
  }
  const texto = (dados.candidates?.[0]?.content?.parts ?? [])
    .map((p) => p.text ?? '')
    .join('')
    .trim();
  if (!texto) throw new ErroGeracao('geral', 'O Gemini respondeu vazio. Tente de novo.');
  return texto;
}

async function chamarOpenRouter(
  http: HttpFn,
  chave: string,
  modelo: string,
  pedido: PedidoGerar,
  mensagem: string,
  sistema: string = SISTEMA,
): Promise<string> {
  const conteudo: unknown[] = [{ type: 'text', text: mensagem }];
  if (pedido.modo === 'imagem' && pedido.imagemBase64) {
    conteudo.push({
      type: 'image_url',
      image_url: { url: `data:${pedido.imagemTipo || 'image/jpeg'};base64,${pedido.imagemBase64}` },
    });
  }
  let resp: RespostaHttp;
  try {
    resp = await http('https://openrouter.ai/api/v1/chat/completions', {
      metodo: 'POST',
      cabecalhos: {
        Authorization: `Bearer ${chave}`,
        'Content-Type': 'application/json',
        'X-Title': 'Comenta Ai',
      },
      corpo: JSON.stringify({
        model: modelo,
        temperature: 0.6,
        // Modelos de raciocínio gastam tokens "pensando": teto alto e
        // raciocínio moderado para não voltar conteúdo vazio.
        max_tokens: 6000,
        reasoning: { effort: 'medium', exclude: true },
        messages: [
          { role: 'system', content: sistema },
          { role: 'user', content: conteudo },
        ],
      }),
      timeoutMs: 120000,
    });
  } catch {
    throw new ErroGeracao('sem-internet', 'Sem internet ou a conexão caiu. Confira a internet do celular e tente de novo.');
  }
  if (resp.status < 200 || resp.status >= 300) throw erroHttp('openrouter', resp.status);
  let dados: { choices?: Array<{ message?: { content?: string } }> };
  try {
    dados = JSON.parse(resp.texto);
  } catch {
    throw new ErroGeracao('geral', 'O OpenRouter respondeu num formato inesperado. Tente de novo.');
  }
  const texto = dados.choices?.[0]?.message?.content ?? '';
  if (!texto) throw new ErroGeracao('geral', 'O modelo gratuito respondeu vazio. Tente de novo.');
  return texto;
}

interface Tentativa {
  provedor: Provedor;
  modelo: string;
  chamar: (mensagem: string) => Promise<string>;
}

function montarTentativas(http: HttpFn, chaves: Chaves, pedido: PedidoGerar, sistema: string = SISTEMA): Tentativa[] {
  const porProvedor: Record<Provedor, Tentativa[]> = { gemini: [], openrouter: [] };
  if (chaves.gemini.trim()) {
    porProvedor.gemini.push({
      provedor: 'gemini',
      modelo: MODELO_GEMINI,
      chamar: (m) => chamarGemini(http, chaves.gemini.trim(), pedido, m, sistema),
    });
  }
  if (chaves.openrouter.trim()) {
    const modelos = pedido.modo === 'imagem' ? MODELOS_VISAO : MODELOS_TEXTO;
    for (const modelo of modelos) {
      porProvedor.openrouter.push({
        provedor: 'openrouter',
        modelo,
        chamar: (m) => chamarOpenRouter(http, chaves.openrouter.trim(), modelo, pedido, m, sistema),
      });
    }
  }
  const ordem: Provedor[] =
    chaves.preferido === 'openrouter' ? ['openrouter', 'gemini'] : ['gemini', 'openrouter'];
  return [...porProvedor[ordem[0]], ...porProvedor[ordem[1]]];
}

export async function gerarNoAparelho(
  http: HttpFn,
  chaves: Chaves,
  pedidoOriginal: PedidoGerar,
): Promise<Resultado> {
  if (!temChave(chaves)) {
    throw new ErroGeracao(
      'sem-chave',
      'Para gerar, cole sua chave gratuita do Gemini ou do OpenRouter em Ajustes. Ela fica só neste celular.',
    );
  }
  const pedido: PedidoGerar = {
    ...pedidoOriginal,
    tema: (pedidoOriginal.tema ?? '').slice(0, 6000),
    contexto: pedidoOriginal.contexto?.slice(0, 600),
    anteriores: (pedidoOriginal.anteriores ?? []).filter((a) => typeof a === 'string').slice(0, 8),
  };
  if (pedido.modo !== 'imagem' && !pedido.tema.trim() && !pedido.link) {
    throw new ErroGeracao('geral', 'Cole o assunto, o parágrafo ou um link oficial para gerar.');
  }
  if (pedido.modo === 'imagem' && !pedido.imagemBase64) {
    // Sem imagem (ex.: "outro ângulo" depois de um comentário de imagem):
    // gera como comentário comum a partir do tema, sem fingir que viu a foto.
    pedido.modo = 'comentario';
    if (!pedido.tema.trim()) {
      throw new ErroGeracao('geral', 'Envie uma imagem para gerar o comentário dela.');
    }
  }
  if (pedido.imagemBase64 && pedido.imagemBase64.length > 2900000) {
    throw new ErroGeracao('geral', 'A imagem ficou grande demais. Tente uma foto menor.');
  }

  // Fontes oficiais: link colado + pesquisa na Biblioteca On-line.
  const fontes: FonteInterna[] = [];
  let avisoFontes = '';
  if (pedido.link) {
    if (!linkOficialValido(pedido.link)) {
      throw new ErroGeracao('geral', 'Só aceito links do jw.org ou da Biblioteca On-line (wol.jw.org).');
    }
    const pagina = await buscarPagina(http, pedido.link.trim(), 6000);
    if (pagina) fontes.push(pagina);
    else avisoFontes = 'Não consegui ler a página do link agora; gerei a partir do material colado e da pesquisa.';
  }
  const consulta = pedido.tema.trim() || pedido.contexto || '';
  const pesquisadas = await pesquisarFontes(http, consulta);
  for (const f of pesquisadas) {
    if (!fontes.some((x) => x.url === f.url)) fontes.push(f);
  }
  if (fontes.length === 0 && !avisoFontes) {
    avisoFontes =
      'A pesquisa nas fontes oficiais não retornou resultados desta vez; o comentário foi gerado só a partir do material que você colou.';
  } else if (fontes.length > 0 && !avisoFontes) {
    avisoFontes = 'Fontes oficiais pesquisadas no jw.org / Biblioteca On-line. Toque numa fonte para conferir.';
  }

  const mensagem = montarMensagemUsuario(pedido, fontes);
  const tentativas = montarTentativas(http, chaves, pedido);
  let ultimoErro: ErroGeracao | null = null;

  for (const tentativa of tentativas) {
    try {
      const texto = await tentativa.chamar(mensagem);
      let resultado = validar(extrairJson(texto), fontes, pedido.modo);
      if (!resultado) {
        // Uma segunda tentativa pedindo só a correção do formato/tamanho.
        const correcao =
          mensagem +
          '\n\nA resposta anterior não veio no formato JSON pedido ou passou do tamanho. Responda de novo SOMENTE com o JSON válido, respeitando os limites de palavras.';
        const texto2 = await tentativa.chamar(correcao);
        resultado = validar(extrairJson(texto2), fontes, pedido.modo);
      }
      if (resultado) {
        const conferencia = conferirFidelidade(
          [resultado.versoes.profunda, resultado.versoes.curta, resultado.versoes.natural],
          resultado.base.fontes,
          fontes,
          `${pedido.tema} ${pedido.ideiaFalada ?? ''}`,
        );
        return { ...resultado, avisoFontes, modelo: tentativa.modelo, conferencia };
      }
      ultimoErro = new ErroGeracao(
        'geral',
        'O modelo respondeu fora do formato ou do tamanho. Tente de novo.',
      );
    } catch (e) {
      ultimoErro =
        e instanceof ErroGeracao
          ? e
          : new ErroGeracao('geral', 'Não consegui gerar agora. Espere um pouco e tente de novo.');
      // Sem internet não adianta tentar o próximo modelo.
      if (ultimoErro.codigo === 'sem-internet') throw ultimoErro;
    }
  }

  throw (
    ultimoErro ??
    new ErroGeracao('geral', 'Não consegui gerar agora. Espere um pouco e tente de novo.')
  );
}

// ---------------------------------------------------------------------------
// Várias joias de uma vez (pergunta aberta da leitura da semana).
// Pedido do Railson em 17/12/2026: não um comentário por vez, uma lista.
// ---------------------------------------------------------------------------

const SISTEMA_JOIAS = `Você prepara joias espirituais para a reunião das Testemunhas de Jeová, em português brasileiro simples e direto, na primeira pessoa.

REGRAS INEGOCIÁVEIS:
- As joias são SEMPRE baseadas nas crenças das Testemunhas de Jeová. Nunca mude, nunca misture ensinos de outras religiões (nada de Trindade, alma imortal, inferno de fogo, etc.).
- Use somente a leitura da semana indicada, o material do usuário e as fontes oficiais fornecidas (jw.org / Biblioteca On-line da Torre de Vigia). Não invente citações, não coloque entre aspas palavras sem apoio, não afirme nada sem apoio nesse material. Não invente a redação de versículos.
- Use a terminologia das Testemunhas de Jeová: Jeová, reunião, congregação, irmãos, estudo, ministério.
- Nunca mencione "o material", "as fontes" ou "o texto fornecido" dentro do comentário falado.

CADA JOIA:
- Nasce de UM versículo da leitura da semana indicada (livro e capítulos informados na tarefa).
- Comentário pronto para falar em até uns 30 segundos: 60 a 80 palavras (conte as palavras).
- Profundo e bem pensado: ponto do versículo → o que ele revela sobre Jeová ou ensina → aplicação pessoal curta. Nada de frase bonita vazia.
- Título curto do ponto (até 8 palavras).

A LISTA:
- Gere exatamente a quantidade pedida de joias.
- Cada joia com versículo e ângulo DIFERENTES das outras: não repita ideia, texto principal nem frases entre as joias da lista.
- Não repita os comentários anteriores nem as joias já geradas listadas na tarefa.

Responda SOMENTE com um objeto JSON válido, sem markdown, neste formato:
{"joias":[{"versiculo":"Livro 0:0","titulo":"...","comentario":"...","fonteUrl":"..."}]}
- fonteUrl: somente a URL exata de uma fonte oficial fornecida que sustenta aquela joia; se nenhuma sustenta, use "" (vazio). Nunca invente URL.`;

function normalizarTexto(texto: string): string {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function palavrasSignificativas(texto: string): Set<string> {
  return new Set(normalizarTexto(texto).split(' ').filter((p) => p.length > 3));
}

function sobreposicao(a: string, b: string): number {
  const pa = palavrasSignificativas(a);
  const pb = palavrasSignificativas(b);
  if (pa.size === 0 || pb.size === 0) return 0;
  let comuns = 0;
  for (const p of pa) if (pb.has(p)) comuns += 1;
  return comuns / Math.min(pa.size, pb.size);
}

// Segunda conferência da lista: formato, versículo da leitura, tamanho,
// fontes só as oficiais fornecidas e joias distintas entre si.
function validarJoias(
  bruto: Record<string, unknown> | null,
  fontes: FonteInterna[],
  leitura: string,
  quantidade: number,
): Joia[] {
  if (!bruto || !Array.isArray(bruto.joias)) return [];
  const urlsPermitidas = new Map(fontes.map((f) => [f.url, f.titulo]));
  // Livro da leitura (ex.: "Ezequiel 5–6" -> "ezequiel", capítulos 5 e 6).
  const livro = normalizarTexto(leitura).split(' ')[0] ?? '';
  const capitulos = (leitura.match(/\d+/g) ?? []).map(Number);
  const joias: Joia[] = [];
  for (const item of bruto.joias as Array<Record<string, unknown>>) {
    if (joias.length >= quantidade) break;
    const versiculo = typeof item?.versiculo === 'string' ? item.versiculo.trim() : '';
    const titulo = typeof item?.titulo === 'string' ? item.titulo.trim() : '';
    const comentario = typeof item?.comentario === 'string' ? item.comentario.trim() : '';
    if (!versiculo || !titulo || !comentario) continue;
    if (titulo.length > 90) continue;
    const total = palavras(comentario);
    if (total < 35 || total > 115) continue;
    // O versículo precisa ser da leitura da semana (livro + capítulo).
    const versNorm = normalizarTexto(versiculo);
    const cap = versiculo.match(/(\d+)\s*:/);
    if (livro && !versNorm.startsWith(livro.slice(0, 4))) continue;
    if (cap && capitulos.length > 0 && !capitulos.includes(Number(cap[1]))) continue;
    // Distinta das já aceitas: mesmo versículo+ideia ou texto muito parecido sai.
    const repetida = joias.some(
      (j) =>
        normalizarTexto(j.versiculo) === versNorm ||
        sobreposicao(j.comentario, comentario) >= 0.55,
    );
    if (repetida) continue;
    const fonteUrl = typeof item?.fonteUrl === 'string' ? item.fonteUrl.trim() : '';
    const fonte = urlsPermitidas.has(fonteUrl)
      ? { titulo: urlsPermitidas.get(fonteUrl) as string, url: fonteUrl }
      : null;
    joias.push({ versiculo, titulo, comentario, fonte });
  }
  return joias;
}

export async function gerarJoiasNoAparelho(
  http: HttpFn,
  chaves: Chaves,
  pedido: PedidoJoias,
): Promise<ResultadoJoias> {
  if (!temChave(chaves)) {
    throw new ErroGeracao(
      'sem-chave',
      'Para gerar, cole sua chave gratuita do Gemini ou do OpenRouter em Ajustes. Ela fica só neste celular.',
    );
  }
  const quantidade = Math.min(10, Math.max(1, Math.round(pedido.quantidade) || 6));
  const leitura = (pedido.leitura || '').slice(0, 80);

  // Pesquisa somente nas fontes oficiais, sobre a leitura da semana.
  // A busca da Biblioteca On-line rende melhor com o livro + palavras do
  // usuário do que com a frase da pergunta.
  const livro = leitura.split(/\s+/)[0] ?? leitura;
  const fontes = await pesquisarFontes(http, pedido.extra?.trim() ? `${livro} ${pedido.extra.trim()}` : livro);
  const avisoFontes =
    fontes.length > 0
      ? 'Fontes oficiais pesquisadas no jw.org / Biblioteca On-line. Toque numa fonte para conferir.'
      : 'A pesquisa nas fontes oficiais não retornou resultados desta vez; as joias foram geradas só a partir da leitura da semana.';

  const partes: string[] = [
    `LEITURA DA BÍBLIA DESTA SEMANA: ${leitura}` +
      (pedido.contexto ? `\n${pedido.contexto.slice(0, 400)}` : ''),
    'PERGUNTA: Que joias espirituais você encontrou na leitura da Bíblia desta semana?',
  ];
  if (pedido.extra?.trim()) {
    partes.push(`O USUÁRIO ACRESCENTOU:\n${pedido.extra.trim().slice(0, 2000)}`);
  }
  if (fontes.length > 0) {
    partes.push(
      'FONTES OFICIAIS ENCONTRADAS (jw.org / Biblioteca On-line):\n' +
        fontes
          .map(
            (f, i) =>
              `[${i + 1}] ${f.titulo}\nURL: ${f.url}` + (f.trecho ? `\nTrecho: ${f.trecho}` : ''),
          )
          .join('\n\n'),
    );
  } else {
    partes.push(
      'Nenhuma fonte oficial foi encontrada nesta tentativa: gere somente a partir da leitura da semana, sem inventar nada além dela.',
    );
  }
  const naoRepetir = [
    ...(pedido.anteriores ?? []).filter((a) => typeof a === 'string'),
    ...(pedido.evitar ?? []).filter((a) => typeof a === 'string'),
  ].slice(0, 20);
  if (naoRepetir.length > 0) {
    partes.push(
      'NÃO REPITA estas ideias, textos principais nem frases (histórico do usuário e joias já geradas):\n' +
        naoRepetir.map((a) => `- ${a.slice(0, 300)}`).join('\n'),
    );
  }
  partes.push(
    `TAREFA: gere exatamente ${quantidade} joias espirituais de uma vez, cada uma de um versículo diferente de ${leitura}, com ângulos diferentes entre si.`,
  );
  const mensagem = partes.join('\n\n');

  const pedidoBase: PedidoGerar = { modo: 'joias', tema: leitura, anteriores: [] };
  const tentativas = montarTentativas(http, chaves, pedidoBase, SISTEMA_JOIAS);
  let ultimoErro: ErroGeracao | null = null;
  let melhorParcial: { joias: Joia[]; modelo: string } | null = null;

  for (const tentativa of tentativas) {
    try {
      const texto = await tentativa.chamar(mensagem);
      let joias = validarJoias(extrairJson(texto), fontes, leitura, quantidade);
      if (joias.length < quantidade) {
        // Uma segunda tentativa pedindo a lista completa no formato certo.
        const correcao =
          mensagem +
          `\n\nA resposta anterior trouxe ${joias.length} joia(s) válida(s) de ${quantidade} pedidas, ou veio fora do formato/tamanho. Responda de novo SOMENTE com o JSON válido, com exatamente ${quantidade} joias distintas, cada comentário com 60 a 80 palavras.`;
        const texto2 = await tentativa.chamar(correcao);
        const joias2 = validarJoias(extrairJson(texto2), fontes, leitura, quantidade);
        if (joias2.length > joias.length) joias = joias2;
      }
      if (joias.length >= quantidade) {
        return { joias, avisoFontes, modelo: tentativa.modelo, quantidadePedida: quantidade };
      }
      if (joias.length > 0 && (!melhorParcial || joias.length > melhorParcial.joias.length)) {
        melhorParcial = { joias, modelo: tentativa.modelo };
      }
      ultimoErro = new ErroGeracao(
        'geral',
        'O modelo respondeu fora do formato ou do tamanho. Tente de novo.',
      );
    } catch (e) {
      ultimoErro =
        e instanceof ErroGeracao
          ? e
          : new ErroGeracao('geral', 'Não consegui gerar agora. Espere um pouco e tente de novo.');
      if (ultimoErro.codigo === 'sem-internet') throw ultimoErro;
    }
  }

  // Menos joias que o pedido: entrega as que vieram, sem completar com
  // texto inventado — a tela avisa e oferece "Gerar mais joias".
  if (melhorParcial) {
    return {
      joias: melhorParcial.joias,
      avisoFontes,
      modelo: melhorParcial.modelo,
      quantidadePedida: quantidade,
    };
  }
  throw (
    ultimoErro ??
    new ErroGeracao('geral', 'Não consegui gerar agora. Espere um pouco e tente de novo.')
  );
}

// ---------------------------------------------------------------------------
// Três comentários diferentes por parágrafo/pergunta (item 3):
// curto, natural e profundo, cada um com ângulo próprio, sem repetir.
// ---------------------------------------------------------------------------
const SISTEMA_TRES = `Você prepara comentários para reuniões das Testemunhas de Jeová, em português brasileiro simples e direto, na primeira pessoa.

REGRAS INEGOCIÁVEIS:
- Os comentários são SEMPRE baseados nas crenças das Testemunhas de Jeová. Nunca mude, nunca misture ensinos de outras religiões (nada de Trindade, alma imortal, inferno de fogo, etc.).
- Use somente o material fornecido pelo usuário e as fontes oficiais fornecidas (jw.org / Biblioteca On-line da Torre de Vigia). Não invente citações, não coloque entre aspas palavras sem apoio, não afirme nada sem apoio nesse material. Não invente a redação de versículos.
- Terminologia das Testemunhas de Jeová: Jeová, reunião, congregação, irmãos, estudo, ministério.
- Nunca mencione "o material", "as fontes" ou "o texto fornecido" dentro do comentário falado.
- SEGUNDA CONFERÊNCIA antes de responder: remova qualquer afirmação sem apoio no material/fontes.

Gere TRÊS comentários DIFERENTES sobre a mesma pergunta/parágrafo, cada um com ideia central, texto de apoio e aplicação próprios (não são o mesmo comentário em tamanhos diferentes):
- "Curto": 45 a 60 palavras, direto ao ponto.
- "Natural": 90 a 110 palavras, tom de conversa, como a pessoa falaria de verdade.
- "Profundo": 130 a 170 palavras, bem pesquisado: resposta direta → raciocínio bíblico → qualidade/motivo de Jeová ou exemplo bíblico → aplicação pessoal → conclusão curta.
Conte as palavras. Título curto de cada ângulo (até 8 palavras). Não repita os comentários anteriores nem os já gerados listados na tarefa.

Responda SOMENTE com um objeto JSON válido, sem markdown:
{"comentarios":[{"rotulo":"Curto","titulo":"...","texto":"..."},{"rotulo":"Natural","titulo":"...","texto":"..."},{"rotulo":"Profundo","titulo":"...","texto":"..."}],"base":{"fontes":[{"titulo":"...","url":"..."}],"textos":["Livro 0:0"],"pontos":["..."]}}
- base.fontes: somente fontes oficiais fornecidas realmente usadas, título e URL exatos. Sem fonte fornecida, lista vazia.`;

export async function gerarTresNoAparelho(
  http: HttpFn,
  chaves: Chaves,
  pedidoOriginal: PedidoGerar,
  evitar: string[] = [],
): Promise<ResultadoTres> {
  if (!temChave(chaves)) {
    throw new ErroGeracao(
      'sem-chave',
      'Para gerar, cole sua chave gratuita do Gemini ou do OpenRouter em Ajustes. Ela fica só neste celular.',
    );
  }
  const pedido: PedidoGerar = {
    ...pedidoOriginal,
    modo: 'comentario',
    tema: (pedidoOriginal.tema ?? '').slice(0, 6000),
    contexto: pedidoOriginal.contexto?.slice(0, 600),
    anteriores: (pedidoOriginal.anteriores ?? []).filter((a) => typeof a === 'string').slice(0, 8),
  };
  if (!pedido.tema.trim() && !pedido.link && !pedido.contexto) {
    throw new ErroGeracao('geral', 'Cole o parágrafo, a pergunta ou um link oficial para gerar.');
  }
  const fontes: FonteInterna[] = [];
  let avisoFontes = '';
  if (pedido.link) {
    if (!linkOficialValido(pedido.link)) {
      throw new ErroGeracao('geral', 'Só aceito links do jw.org ou da Biblioteca On-line (wol.jw.org).');
    }
    const pagina = await buscarPagina(http, pedido.link.trim(), 6000);
    if (pagina) fontes.push(pagina);
    else avisoFontes = 'Não consegui ler a página do link agora; gerei a partir do material colado e da pesquisa.';
  }
  const pesquisadas = await pesquisarFontes(http, pedido.tema.trim() || pedido.contexto || '');
  for (const f of pesquisadas) {
    if (!fontes.some((x) => x.url === f.url)) fontes.push(f);
  }
  if (fontes.length === 0 && !avisoFontes) {
    avisoFontes =
      'A pesquisa nas fontes oficiais não retornou resultados desta vez; os comentários foram gerados só a partir do material que você colou.';
  } else if (fontes.length > 0 && !avisoFontes) {
    avisoFontes = 'Fontes oficiais pesquisadas no jw.org / Biblioteca On-line. Toque numa fonte para conferir.';
  }

  const partes: string[] = [];
  if (pedido.contexto) partes.push(`CONTEXTO DA PARTE:\n${pedido.contexto}`);
  if (pedido.tema) partes.push(`PARÁGRAFO / PERGUNTA / ASSUNTO:\n${pedido.tema}`);
  if (fontes.length > 0) {
    partes.push(
      'FONTES OFICIAIS ENCONTRADAS (jw.org / Biblioteca On-line):\n' +
        fontes
          .map((f, i) => `[${i + 1}] ${f.titulo}\nURL: ${f.url}` + (f.trecho ? `\nTrecho: ${f.trecho}` : ''))
          .join('\n\n'),
    );
  } else {
    partes.push('Nenhuma fonte oficial foi encontrada nesta tentativa: gere somente a partir do material colado.');
  }
  const naoRepetir = [...pedido.anteriores, ...evitar.filter((a) => typeof a === 'string')].slice(0, 16);
  if (naoRepetir.length > 0) {
    partes.push(
      'NÃO REPITA estas ideias, textos principais nem frases:\n' +
        naoRepetir.map((a) => `- ${a.slice(0, 300)}`).join('\n'),
    );
  }
  if (pedido.ideiaFalada?.trim()) {
    partes.push(`IDEIA QUE O USUÁRIO DITOU FALANDO (aproveite a ideia dele em pelo menos um comentário):\n${pedido.ideiaFalada.trim().slice(0, 2000)}`);
  }
  if (pedido.estilo?.trim()) {
    partes.push(`ESTILO DO USUÁRIO (siga o jeito, NUNCA copie frases dele):\n${pedido.estilo.trim().slice(0, 800)}`);
  }
  partes.push('TAREFA: gere os três comentários diferentes (Curto, Natural, Profundo) no JSON pedido.');
  const mensagem = partes.join('\n\n');

  const tentativas = montarTentativas(http, chaves, pedido, SISTEMA_TRES);
  let ultimoErro: ErroGeracao | null = null;
  const limites: Record<string, [number, number]> = {
    Curto: [30, 90],
    Natural: [60, 150],
    Profundo: [95, 230],
  };
  for (const tentativa of tentativas) {
    try {
      let bruto = extrairJson(await tentativa.chamar(mensagem));
      let comentarios = validarTres(bruto, limites);
      if (comentarios.length < 3) {
        const correcao =
          mensagem +
          '\n\nA resposta anterior não trouxe os três comentários válidos no formato/tamanho. Responda de novo SOMENTE com o JSON válido, com Curto, Natural e Profundo distintos.';
        bruto = extrairJson(await tentativa.chamar(correcao));
        const segunda = validarTres(bruto, limites);
        if (segunda.length > comentarios.length) comentarios = segunda;
      }
      if (comentarios.length > 0) {
        const base = extrairBase(bruto, fontes);
        const conferencia = conferirFidelidade(
          comentarios.map((c) => c.texto),
          base.fontes,
          fontes,
          `${pedido.tema} ${pedido.ideiaFalada ?? ''}`,
        );
        return {
          comentarios: comentarios.map((c) => ({ ...c, conferencia })),
          base,
          avisoFontes,
          modelo: tentativa.modelo,
        };
      }
      ultimoErro = new ErroGeracao('geral', 'O modelo respondeu fora do formato ou do tamanho. Tente de novo.');
    } catch (e) {
      ultimoErro =
        e instanceof ErroGeracao
          ? e
          : new ErroGeracao('geral', 'Não consegui gerar agora. Espere um pouco e tente de novo.');
      if (ultimoErro.codigo === 'sem-internet') throw ultimoErro;
    }
  }
  throw ultimoErro ?? new ErroGeracao('geral', 'Não consegui gerar agora. Espere um pouco e tente de novo.');
}

function validarTres(
  bruto: Record<string, unknown> | null,
  limites: Record<string, [number, number]>,
): Array<Omit<ComentarioTres, 'conferencia'>> {
  if (!bruto || !Array.isArray(bruto.comentarios)) return [];
  const ordem = ['Curto', 'Natural', 'Profundo'] as const;
  const achados = new Map<string, Omit<ComentarioTres, 'conferencia'>>();
  for (const item of bruto.comentarios as Array<Record<string, unknown>>) {
    const rotulo = typeof item?.rotulo === 'string' ? item.rotulo.trim() : '';
    const titulo = typeof item?.titulo === 'string' ? item.titulo.trim() : '';
    const texto = typeof item?.texto === 'string' ? item.texto.trim() : '';
    if (!ordem.includes(rotulo as (typeof ordem)[number]) || !titulo || !texto) continue;
    const [min, max] = limites[rotulo];
    const total = palavras(texto);
    if (total < min || total > max) continue;
    // Distinto dos já aceitos.
    if ([...achados.values()].some((c) => sobreposicao(c.texto, texto) >= 0.6)) continue;
    achados.set(rotulo, { rotulo: rotulo as ComentarioTres['rotulo'], titulo: titulo.slice(0, 90), texto });
  }
  return ordem.filter((r) => achados.has(r)).map((r) => achados.get(r) as Omit<ComentarioTres, 'conferencia'>);
}

function extrairBase(
  bruto: Record<string, unknown> | null,
  fontes: FonteInterna[],
): { fontes: { titulo: string; url: string }[]; textos: string[]; pontos: string[] } {
  const urlsPermitidas = new Map(fontes.map((f) => [f.url, f.titulo]));
  const baseBruta = (bruto?.base ?? {}) as Record<string, unknown>;
  const fontesUsadas: { titulo: string; url: string }[] = [];
  if (Array.isArray(baseBruta.fontes)) {
    for (const f of baseBruta.fontes as Array<Record<string, unknown>>) {
      const url = typeof f?.url === 'string' ? f.url : '';
      if (urlsPermitidas.has(url) && !fontesUsadas.some((x) => x.url === url)) {
        fontesUsadas.push({ titulo: urlsPermitidas.get(url) as string, url });
      }
    }
  }
  return {
    fontes: fontesUsadas,
    textos: Array.isArray(baseBruta.textos)
      ? (baseBruta.textos as unknown[]).filter((t): t is string => typeof t === 'string').slice(0, 8)
      : [],
    pontos: Array.isArray(baseBruta.pontos)
      ? (baseBruta.pontos as unknown[]).filter((t): t is string => typeof t === 'string').slice(0, 6)
      : [],
  };
}
