import type { Resultado, Salvo } from '../types';
import { CHAVES_VAZIAS, type Chaves } from './nucleo';

const CHAVE = 'comenta-ai-salvos-v1';
const CHAVE_AJUSTES = 'comenta-ai-ajustes-v1';

// Banco 100% local: salvos, histórico e a chave gratuita do usuário ficam
// só neste aparelho (localStorage do WebView). Nada vai para servidor nosso.
export function lerChaves(): Chaves {
  try {
    const bruto = localStorage.getItem(CHAVE_AJUSTES);
    if (!bruto) return { ...CHAVES_VAZIAS };
    const dados = JSON.parse(bruto) as Partial<Chaves>;
    return {
      gemini: typeof dados.gemini === 'string' ? dados.gemini : '',
      openrouter: typeof dados.openrouter === 'string' ? dados.openrouter : '',
      preferido:
        dados.preferido === 'gemini' || dados.preferido === 'openrouter'
          ? dados.preferido
          : 'auto',
    };
  } catch {
    return { ...CHAVES_VAZIAS };
  }
}

export function gravarChaves(chaves: Chaves): void {
  try {
    localStorage.setItem(CHAVE_AJUSTES, JSON.stringify(chaves));
  } catch {
    // armazenamento indisponível: o app continua sem travar
  }
}

export function lerSalvos(): Salvo[] {
  try {
    const bruto = localStorage.getItem(CHAVE);
    if (!bruto) return [];
    const lista = JSON.parse(bruto);
    return Array.isArray(lista) ? lista : [];
  } catch {
    return [];
  }
}

export function gravarSalvos(lista: Salvo[]): void {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(lista));
  } catch {
    throw new Error('Armazenamento cheio ou indisponível.');
  }
}

function palavras(texto: string): Set<string> {
  const limpo = texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ');
  return new Set(limpo.split(/\s+/).filter((p) => p.length > 3));
}

// Semelhança simples por palavras em comum (0 a 1), para o aviso de repetição.
export function semelhanca(a: string, b: string): number {
  const pa = palavras(a);
  const pb = palavras(b);
  if (pa.size === 0 || pb.size === 0) return 0;
  let comuns = 0;
  for (const p of pa) if (pb.has(p)) comuns += 1;
  return comuns / Math.min(pa.size, pb.size);
}

export function maisParecido(texto: string, salvos: Salvo[]): { salvo: Salvo; grau: number } | null {
  let melhor: { salvo: Salvo; grau: number } | null = null;
  for (const s of salvos) {
    const grau = semelhanca(texto, s.resultado.versoes.profunda);
    if (!melhor || grau > melhor.grau) melhor = { salvo: s, grau };
  }
  return melhor && melhor.grau >= 0.45 ? melhor : null;
}

// Resumos curtos dos comentários anteriores, para o modelo evitar repetição.
export function resumosAnteriores(salvos: Salvo[]): string[] {
  return salvos.slice(0, 8).map((s) => s.resultado.versoes.curta.slice(0, 220));
}

// ---------------------------------------------------------------------------
// v1.1.0: preparação da reunião inteira, lembretes e preferências locais.
// ---------------------------------------------------------------------------

export interface ItemPreparacao {
  parteId: string;
  titulo: string;
  estado: 'pendente' | 'gerando' | 'pronto' | 'erro';
  resultado?: Resultado;
  erro?: string;
}

export interface Preparacao {
  semanaChave: string;
  itens: ItemPreparacao[];
  atualizadoEm: string;
}

const CHAVE_PREPARACAO = 'comenta-ai-preparacao-v1';
const CHAVE_LEMBRETES = 'comenta-ai-lembretes-v1';
const CHAVE_PREFS = 'comenta-ai-prefs-v1';

const CHAVE_PREPARACOES = 'comenta-ai-preparacoes-v2';
function mapaPreparacao():Record<string,Preparacao>{
 try{const map=JSON.parse(localStorage.getItem(CHAVE_PREPARACOES)||'{}') as Record<string,Preparacao>;
 const antigo=JSON.parse(localStorage.getItem(CHAVE_PREPARACAO)||'null') as Preparacao|null;
 if(antigo&&antigo.semanaChave&&Array.isArray(antigo.itens)&&!map[antigo.semanaChave])map[antigo.semanaChave]=antigo;
 return map}catch{return {}}
}
export function lerPreparacao(semanaChave?:string):Preparacao|null{
 const map=mapaPreparacao();if(semanaChave)return map[semanaChave]??null;
 return Object.values(map).sort((a,b)=>b.atualizadoEm.localeCompare(a.atualizadoEm))[0]??null;
}
export function gravarPreparacao(p:Preparacao|null):void{
 if(!p)return;const map=mapaPreparacao();map[p.semanaChave]=p;
 try{localStorage.setItem(CHAVE_PREPARACOES,JSON.stringify(map))}catch{throw new Error('O progresso não pôde ser gravado no armazenamento do aparelho.')}
}

export interface ConfigLembretes {
  ativo: boolean;
  dias: number[]; // 1=segunda ... 7=domingo
  hora: number;
  minuto: number;
}

export const LEMBRETES_PADRAO: ConfigLembretes = { ativo: false, dias: [2, 5], hora: 19, minuto: 0 };

export function lerLembretes(): ConfigLembretes {
  try {
    const bruto = localStorage.getItem(CHAVE_LEMBRETES);
    if (!bruto) return { ...LEMBRETES_PADRAO };
    const d = JSON.parse(bruto) as Partial<ConfigLembretes>;
    return {
      ativo: Boolean(d.ativo),
      dias: Array.isArray(d.dias) ? d.dias.filter((x) => x >= 1 && x <= 7) : [...LEMBRETES_PADRAO.dias],
      hora: typeof d.hora === 'number' ? Math.min(23, Math.max(0, d.hora)) : 19,
      minuto: typeof d.minuto === 'number' ? Math.min(59, Math.max(0, d.minuto)) : 0,
    };
  } catch {
    return { ...LEMBRETES_PADRAO };
  }
}

export function gravarLembretes(c: ConfigLembretes): void {
  try {
    localStorage.setItem(CHAVE_LEMBRETES, JSON.stringify(c));
  } catch {
    // idem
  }
}

export interface Prefs {
  fonteReuniao: number; // px
  fonteEstudo: number; // px, leitura do estudo de A Sentinela
}

export function lerPrefs(): Prefs {
  try {
    const bruto = localStorage.getItem(CHAVE_PREFS);
    if (!bruto) return { fonteReuniao: 19, fonteEstudo: 16 };
    const d = JSON.parse(bruto) as Partial<Prefs>;
    return {
      fonteReuniao: typeof d.fonteReuniao === 'number' ? Math.min(30, Math.max(15, d.fonteReuniao)) : 19,
      fonteEstudo: typeof d.fonteEstudo === 'number' ? Math.min(26, Math.max(14, d.fonteEstudo)) : 16,
    };
  } catch {
    return { fonteReuniao: 19, fonteEstudo: 16 };
  }
}

export function gravarPrefs(p: Prefs): void {
  try {
    localStorage.setItem(CHAVE_PREFS, JSON.stringify(p));
  } catch {
    // idem
  }
}
