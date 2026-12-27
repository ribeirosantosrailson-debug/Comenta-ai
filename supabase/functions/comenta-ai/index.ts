// Comenta Aí — geração de comentários (Supabase Edge Function).
// Chaves só no servidor (secret OPENROUTER_API_KEY). Só modelos gratuitos
// do OpenRouter (IDs :free / openrouter/free). Pesquisa somente em
// jw.org e wol.jw.org. Não loga conteúdo do usuário nem segredos.

interface Fonte {
  titulo: string;
  url: string;
  trecho?: string;
}

interface Pedido {
  modo: 'comentario' | 'joias' | 'imagem';
  tema: string;
  link?: string;
  imagemBase64?: string;
  imagemTipo?: string;
  contexto?: string;
  outroAngulo?: boolean;
  anteriores?: string[];
}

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

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(status: number, corpo: unknown): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function hostOficial(host: string): boolean {
  const h = host.toLowerCase();
  return h === 'jw.org' || h === 'www.jw.org' || h === 'wol.jw.org';
}

function linkOficial(link: string): URL | null {
  try {
    const u = new URL(link);
    return u.protocol === 'https:' && hostOficial(u.hostname) ? u : null;
  } catch {
    return null;
  }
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
  return t ? limparHtml(t[1]).replace(/\s*[|—-]\s*(JW\.ORG|BIBLIOTECA ON-LINE).*$/i, '').slice(0, 160) : 'Fonte oficial';
}

async function buscarPagina(url: string, limite: number): Promise<Fonte | null> {
  try {
    const controle = new AbortController();
    const timer = setTimeout(() => controle.abort(), 12000);
    const resp = await fetch(url, {
      signal: controle.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ComentaAi/1.0; uso pessoal)' },
      redirect: 'follow',
    });
    clearTimeout(timer);
    if (!resp.ok || !hostOficial(new URL(resp.url).hostname)) return null;
    const html = (await resp.text()).slice(0, 600000);
    const texto = limparHtml(html);
    if (texto.length < 120) return null;
    return { titulo: tituloDaPagina(html), url: resp.url, trecho: texto.slice(0, limite) };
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

// Pesquisa na Biblioteca On-line (wol.jw.org) e lê as fontes mais relevantes.
async function pesquisarFontes(assunto: string): Promise<Fonte[]> {
  for (const q of consultasCandidatas(assunto)) {
    const fontes = await pesquisarUmaConsulta(q);
    if (fontes.length > 0) return fontes;
  }
  return [];
}

async function pesquisarUmaConsulta(q: string): Promise<Fonte[]> {
  try {
    const controle = new AbortController();
    const timer = setTimeout(() => controle.abort(), 12000);
    const resp = await fetch(
      `https://wol.jw.org/pt/wol/s/r5/lp-t?q=${encodeURIComponent(q)}`,
      {
        signal: controle.signal,
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ComentaAi/1.0; uso pessoal)' },
      },
    );
    clearTimeout(timer);
    if (!resp.ok) return [];
    const html = await resp.text();
    const vistos = new Set<string>();
    const candidatos: Fonte[] = [];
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
      candidatos.slice(0, 3).map((c) => buscarPagina(c.url, 3000)),
    );
    const fontes: Fonte[] = paginas.map((pagina, i) => pagina ?? candidatos[i]);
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

function montarMensagemUsuario(pedido: Pedido, fontes: Fonte[]): string {
  const partes: string[] = [];
  if (pedido.contexto) partes.push(`CONTEXTO DA PARTE:\n${pedido.contexto.slice(0, 600)}`);
  if (pedido.tema) partes.push(`ASSUNTO / MATERIAL COLADO PELO USUÁRIO:\n${pedido.tema.slice(0, 6000)}`);
  if (fontes.length > 0) {
    partes.push(
      'FONTES OFICIAIS ENCONTRADAS (jw.org / Biblioteca On-line):\n' +
        fontes
          .map(
            (f, i) =>
              `[${i + 1}] ${f.titulo}\nURL: ${f.url}` +
              (f.trecho ? `\nTrecho: ${f.trecho}` : ''),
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
    partes.push('O usuário pediu OUTRO ÂNGULO: mude a ideia central, o texto principal e a aplicação em relação ao comentário anterior.');
  }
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
  base: { fontes: Fonte[]; textos: string[]; pontos: string[] };
  detalhes: string[];
}

// Segunda conferência: formato, tamanhos e fontes só as oficiais fornecidas.
function validar(bruto: Record<string, unknown> | null, fontes: Fonte[], modo: string): ResultadoValidado | null {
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
  const fontesUsadas: Fonte[] = [];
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

async function chamarModelo(
  chave: string,
  modelo: string,
  pedido: Pedido,
  mensagem: string,
): Promise<string> {
  const conteudo: unknown[] = [{ type: 'text', text: mensagem }];
  if (pedido.modo === 'imagem' && pedido.imagemBase64) {
    conteudo.push({
      type: 'image_url',
      image_url: { url: `data:${pedido.imagemTipo || 'image/jpeg'};base64,${pedido.imagemBase64}` },
    });
  }
  const controle = new AbortController();
  const timer = setTimeout(() => controle.abort(), 100000);
  try {
    const resp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      signal: controle.signal,
      headers: {
        Authorization: `Bearer ${chave}`,
        'Content-Type': 'application/json',
        'X-Title': 'Comenta Ai',
      },
      body: JSON.stringify({
        model: modelo,
        temperature: 0.6,
        // Modelos de raciocínio gastam tokens "pensando": teto alto e
        // raciocínio moderado para não voltar conteúdo vazio.
        max_tokens: 6000,
        reasoning: { effort: 'medium', exclude: true },
        messages: [
          { role: 'system', content: SISTEMA },
          { role: 'user', content: conteudo },
        ],
      }),
    });
    if (!resp.ok) {
      throw new Error(`modelo ${modelo} respondeu ${resp.status}`);
    }
    const dados = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const texto = dados.choices?.[0]?.message?.content ?? '';
    if (!texto) throw new Error(`modelo ${modelo} respondeu vazio`);
    return texto;
  } finally {
    clearTimeout(timer);
  }
}

export async function tratarPedido(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json(405, { ok: false, erro: 'Método não aceito.' });

  const chave = Deno.env.get('OPENROUTER_API_KEY') ?? '';
  if (!chave) {
    return json(500, { ok: false, erro: 'O servidor de geração não está configurado (falta a chave no servidor).' });
  }

  let pedido: Pedido;
  try {
    const bruto = await req.text();
    if (bruto.length > 3600000) {
      return json(413, { ok: false, erro: 'O envio ficou grande demais. Use uma imagem menor.' });
    }
    pedido = JSON.parse(bruto) as Pedido;
  } catch {
    return json(400, { ok: false, erro: 'Pedido inválido.' });
  }

  if (!['comentario', 'joias', 'imagem'].includes(pedido.modo)) {
    return json(400, { ok: false, erro: 'Modo inválido.' });
  }
  pedido.tema = typeof pedido.tema === 'string' ? pedido.tema.slice(0, 6000) : '';
  pedido.contexto = typeof pedido.contexto === 'string' ? pedido.contexto.slice(0, 600) : undefined;
  pedido.anteriores = Array.isArray(pedido.anteriores)
    ? pedido.anteriores.filter((a) => typeof a === 'string').slice(0, 8)
    : [];
  if (pedido.modo !== 'imagem' && !pedido.tema.trim() && !pedido.link) {
    return json(400, { ok: false, erro: 'Cole o assunto, o parágrafo ou um link oficial para gerar.' });
  }
  if (pedido.modo === 'imagem' && !pedido.imagemBase64) {
    // Sem imagem (ex.: "outro ângulo" depois de um comentário de imagem):
    // gera como comentário comum a partir do tema, sem fingir que viu a foto.
    pedido.modo = 'comentario';
    if (!pedido.tema.trim()) {
      return json(400, { ok: false, erro: 'Envie uma imagem para gerar o comentário dela.' });
    }
  }
  if (pedido.imagemBase64 && pedido.imagemBase64.length > 2900000) {
    return json(413, { ok: false, erro: 'A imagem ficou grande demais. Tente uma foto menor.' });
  }

  // Fontes oficiais: link colado + pesquisa na Biblioteca On-line.
  const fontes: Fonte[] = [];
  let avisoFontes = '';
  if (pedido.link) {
    const url = linkOficial(pedido.link);
    if (!url) {
      return json(400, { ok: false, erro: 'Só aceito links do jw.org ou da Biblioteca On-line (wol.jw.org).' });
    }
    const pagina = await buscarPagina(url.toString(), 6000);
    if (pagina) fontes.push(pagina);
    else avisoFontes = 'Não consegui ler a página do link agora; gerei a partir do material colado e da pesquisa.';
  }
  const consulta = pedido.tema.trim() || pedido.contexto || '';
  const pesquisadas = await pesquisarFontes(consulta);
  for (const f of pesquisadas) {
    if (!fontes.some((x) => x.url === f.url)) fontes.push(f);
  }
  if (fontes.length === 0 && !avisoFontes) {
    avisoFontes = 'A pesquisa nas fontes oficiais não retornou resultados desta vez; o comentário foi gerado só a partir do material que você colou.';
  } else if (fontes.length > 0 && !avisoFontes) {
    avisoFontes = 'Fontes oficiais pesquisadas no jw.org / Biblioteca On-line. Toque numa fonte para conferir.';
  }

  const mensagem = montarMensagemUsuario(pedido, fontes);
  const modelos = pedido.modo === 'imagem' ? MODELOS_VISAO : MODELOS_TEXTO;
  let ultimoErro = '';

  for (const modelo of modelos) {
    try {
      const texto = await chamarModelo(chave, modelo, pedido, mensagem);
      let resultado = validar(extrairJson(texto), fontes, pedido.modo);
      if (!resultado) {
        // Uma segunda tentativa pedindo só a correção do formato/tamanho.
        const correcao =
          mensagem +
          '\n\nA resposta anterior não veio no formato JSON pedido ou passou do tamanho. Responda de novo SOMENTE com o JSON válido, respeitando os limites de palavras.';
        const texto2 = await chamarModelo(chave, modelo, pedido, correcao);
        resultado = validar(extrairJson(texto2), fontes, pedido.modo);
      }
      if (resultado) {
        return json(200, { ok: true, ...resultado, avisoFontes, modelo });
      }
      ultimoErro = 'formato';
      console.error('comenta-ai: resposta fora do formato/tamanho', modelo);
    } catch (e) {
      ultimoErro = e instanceof Error ? e.message : 'erro';
      console.error('comenta-ai: modelo falhou', modelo, ultimoErro);
    }
  }

  const ehLimite = /429/.test(ultimoErro);
  return json(502, {
    ok: false,
    erro: ehLimite
      ? 'Os modelos gratuitos estão no limite temporário agora. Espere alguns minutos e tente de novo — não custa nada.'
      : 'Não consegui gerar agora. Espere um pouco e tente de novo.',
  });
}

// deno-lint-ignore no-explicit-any
const ambiente = globalThis as any;
if (ambiente.Deno?.serve) {
  ambiente.Deno.serve(tratarPedido);
}
