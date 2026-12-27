// Comenta Aí — aprendizado local do estilo do usuário.
//
// Analisa os comentários salvos NESTE aparelho para descrever o estilo
// (tamanho, abertura, aplicação) e montar um guia curto para o modelo.
// O guia descreve padrões; nunca copia frases do usuário. Nada sai do
// aparelho. "Apagar aprendizado" guarda um marco de tempo: salvos anteriores
// a ele deixam de contar na análise (sem apagar os salvos).

import type { Salvo } from '../types';
import { obterArmazenamento } from './cache';

const CHAVE_APAGAR = 'comenta-ai-estilo-apagar-v1';

export interface EstiloAnalisado {
  total: number;
  tamanhoMedioPalavras: number;
  aberturasFrequentes: string[];
  aplicacoesFrequentes: string[];
  usaPrimeiraPessoa: boolean;
  resumo: string[];
  guiaPrompt: string; // '' enquanto houver menos de 3 comentários
}

// Marco "apagar aprendizado": salvos criados até esse instante são ignorados.
export function lerApagarAprendizado(): string | null {
  try {
    const valor = obterArmazenamento().getItem(CHAVE_APAGAR);
    return valor && Number.isFinite(Date.parse(valor)) ? valor : null;
  } catch {
    return null;
  }
}

export function gravarApagarAprendizado(quando: Date = new Date()): string {
  const iso = quando.toISOString();
  try {
    obterArmazenamento().setItem(CHAVE_APAGAR, iso);
  } catch {
    // se não gravar, a análise continua como estava
  }
  return iso;
}

export function limparApagarAprendizado(): void {
  try {
    obterArmazenamento().removeItem(CHAVE_APAGAR);
  } catch {
    // ignora
  }
}

function normalizar(texto: string): string {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

function textoDoSalvo(salvo: Salvo): string {
  const versoes = salvo.resultado?.versoes;
  if (!versoes) return '';
  return (versoes.profunda || versoes.natural || versoes.curta || '').trim();
}

function contarPalavras(texto: string): number {
  return texto.split(/\s+/).filter(Boolean).length;
}

// Padrões de abertura descritos sem copiar a frase: pergunta, primeira
// pessoa, citação de texto, agradecimento etc.
function padraoAbertura(texto: string): string {
  const inicio = texto.slice(0, 140);
  const norm = normalizar(inicio);
  const primeiraFrase = inicio.split(/[.!?]/)[0] ?? '';
  if (inicio.includes('?') && primeiraFrase.length < 120 && inicio.indexOf('?') < 120) {
    return 'abertura com pergunta';
  }
  if (/\b(eu|meu|minha|meus|minhas)\b/.test(norm)) return 'abertura em primeira pessoa';
  if (/\b\d+\s*:\s*\d+\b/.test(inicio)) return 'abertura citando um texto bíblico';
  if (/^(obrigado|obrigada|agradeco|que bom|fico feliz)/.test(norm.trim())) {
    return 'abertura agradecendo';
  }
  if (/^(isso|esse|essa|este|esta)\b/.test(norm.trim())) return 'abertura retomando o ponto';
  return 'abertura direta no tema';
}

const TEMAS_APLICACAO: { rotulo: string; re: RegExp }[] = [
  { rotulo: 'aplicação na família e em casa', re: /\b(familia|casa|filhos?|esposa|marido|conjuge)\b/ },
  { rotulo: 'aplicação no ministério', re: /\b(ministerio|pregacao|pregar|moradores?|revisita|estudo biblico)\b/ },
  { rotulo: 'confiança em Jeová', re: /\b(confiar|confianca|entregar|descansar)\b[^.]{0,40}\bjeova\b|\bjeova\b[^.]{0,40}\b(confiar|confianca|cuidar|ajudar)\b/ },
  { rotulo: 'oração', re: /\b(oracao|orar|orarmos)\b/ },
  { rotulo: 'humildade', re: /\b(humildade|humilde|orgulho)\b/ },
  { rotulo: 'amor ao próximo', re: /\b(amor|amar|bondade|compaixao|perdoar|perdao)\b/ },
  { rotulo: 'perseverança', re: /\b(perseverar|perseveranca|nao desistir|aguentar|firme)\b/ },
  { rotulo: 'gratidão', re: /\b(gratidao|grato|grata|agradecer)\b/ },
  { rotulo: 'obediência e lealdade', re: /\b(obedecer|obediencia|lealdade|leal|fiel|fidelidade)\b/ },
  { rotulo: 'congregação e irmãos', re: /\b(congregacao|irmaos|reuniao|assembleia)\b/ },
];

function frequentes(contagem: Map<string, number>, minimo: number, maximo: number): string[] {
  return [...contagem.entries()]
    .filter(([, n]) => n >= minimo)
    .sort((a, b) => b[1] - a[1])
    .slice(0, maximo)
    .map(([rotulo]) => rotulo);
}

// ignorarAntesDe: ISO a partir do qual os salvos contam. Se omitido, usa o
// marco gravado por gravarApagarAprendizado(); passe '' para não ignorar nada.
export function analisarEstilo(salvos: Salvo[], ignorarAntesDe?: string): EstiloAnalisado {
  const marco = ignorarAntesDe === undefined ? lerApagarAprendizado() : ignorarAntesDe || null;
  const marcoMs = marco ? Date.parse(marco) : NaN;

  const textos = salvos
    .filter((s) => {
      if (!Number.isFinite(marcoMs)) return true;
      const criado = Date.parse(s.criadoEm);
      return Number.isFinite(criado) ? criado > marcoMs : false;
    })
    .map(textoDoSalvo)
    .filter((t) => t.length > 0);

  const total = textos.length;
  if (total < 3) {
    const tamanhoMedio =
      total > 0 ? Math.round(textos.reduce((soma, t) => soma + contarPalavras(t), 0) / total) : 0;
    return {
      total,
      tamanhoMedioPalavras: tamanhoMedio,
      aberturasFrequentes: [],
      aplicacoesFrequentes: [],
      usaPrimeiraPessoa: false,
      resumo: [
        `Ainda aprendendo seu estilo: ${total} de 3 comentários salvos necessários para a análise.`,
      ],
      guiaPrompt: '',
    };
  }

  const tamanhoMedioPalavras = Math.round(
    textos.reduce((soma, t) => soma + contarPalavras(t), 0) / total,
  );

  const comPrimeiraPessoa = textos.filter((t) =>
    /\b(eu|meu|minha|meus|minhas)\b/.test(normalizar(t)),
  ).length;
  const usaPrimeiraPessoa = comPrimeiraPessoa / total >= 0.4;

  const contagemAberturas = new Map<string, number>();
  for (const t of textos) {
    const padrao = padraoAbertura(t);
    contagemAberturas.set(padrao, (contagemAberturas.get(padrao) ?? 0) + 1);
  }
  const aberturasFrequentes = frequentes(contagemAberturas, 2, 3);

  const contagemAplicacoes = new Map<string, number>();
  for (const t of textos) {
    const norm = normalizar(t);
    for (const tema of TEMAS_APLICACAO) {
      if (tema.re.test(norm)) {
        contagemAplicacoes.set(tema.rotulo, (contagemAplicacoes.get(tema.rotulo) ?? 0) + 1);
      }
    }
  }
  const aplicacoesFrequentes = frequentes(contagemAplicacoes, 2, 3);

  const faixaTamanho =
    tamanhoMedioPalavras < 60
      ? 'curtos e diretos'
      : tamanhoMedioPalavras <= 130
        ? 'de tamanho médio'
        : 'mais longos e desenvolvidos';

  const resumo: string[] = [
    `Baseado em ${total} comentários salvos neste aparelho.`,
    `Comentários ${faixaTamanho} (média de ${tamanhoMedioPalavras} palavras).`,
    usaPrimeiraPessoa
      ? 'Você costuma falar em primeira pessoa ("eu", "meu").'
      : 'Você costuma comentar de forma mais impessoal.',
  ];
  if (aberturasFrequentes.length > 0) {
    resumo.push(`Aberturas mais comuns: ${aberturasFrequentes.join('; ')}.`);
  }
  if (aplicacoesFrequentes.length > 0) {
    resumo.push(`Aplicações mais comuns: ${aplicacoesFrequentes.join('; ')}.`);
  }

  // Guia curto para o modelo: só padrões, nenhuma frase copiada do usuário.
  const partesGuia = [
    `Estilo pessoal do usuário, aprendido localmente (não copie frases dele, só siga o padrão):`,
    `comentários ${faixaTamanho}, cerca de ${tamanhoMedioPalavras} palavras;`,
    usaPrimeiraPessoa
      ? 'primeira pessoa de forma natural;'
      : 'tom mais impessoal, sem forçar "eu";',
  ];
  if (aberturasFrequentes.length > 0) {
    partesGuia.push(`abertura típica: ${aberturasFrequentes[0]}, variando as palavras;`);
  } else {
    partesGuia.push('varie a abertura, sem fórmula repetida;');
  }
  partesGuia.push(
    aplicacoesFrequentes.length > 0
      ? `termine com aplicação prática (temas frequentes: ${aplicacoesFrequentes.join(', ')}).`
      : 'termine com uma aplicação prática simples.',
  );

  return {
    total,
    tamanhoMedioPalavras,
    aberturasFrequentes,
    aplicacoesFrequentes,
    usaPrimeiraPessoa,
    resumo,
    guiaPrompt: partesGuia.join(' '),
  };
}
