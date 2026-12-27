// Comenta Aí — cache local genérico (100% no aparelho).
// Guarda resultados reutilizáveis (ex.: pesquisas oficiais já feitas) no
// localStorage do WebView, com validade e limite de itens. Nada sai do
// aparelho. Em ambiente sem localStorage (testes em Node), usa memória
// temporária do processo, só para o código não quebrar.

const PREFIXO = 'comenta-ai-cache-v1:';
const LIMITE_ITENS = 60;

export interface Armazenamento {
  getItem(chave: string): string | null;
  setItem(chave: string, valor: string): void;
  removeItem(chave: string): void;
  chaves(): string[];
}

const memoria = new Map<string, string>();
const armazenamentoMemoria: Armazenamento = {
  getItem: (chave) => memoria.get(chave) ?? null,
  setItem: (chave, valor) => {
    memoria.set(chave, valor);
  },
  removeItem: (chave) => {
    memoria.delete(chave);
  },
  chaves: () => [...memoria.keys()],
};

// Utilitário interno compartilhado pelas outras bibliotecas locais.
export function obterArmazenamento(): Armazenamento {
  try {
    if (typeof localStorage === 'undefined') return armazenamentoMemoria;
    const ls = localStorage;
    // Alguns WebViews lançam erro só ao acessar; testa uma leitura.
    ls.getItem(PREFIXO + '__teste__');
    return {
      getItem: (chave) => ls.getItem(chave),
      setItem: (chave, valor) => ls.setItem(chave, valor),
      removeItem: (chave) => ls.removeItem(chave),
      chaves: () => {
        const lista: string[] = [];
        for (let i = 0; i < ls.length; i += 1) {
          const k = ls.key(i);
          if (k) lista.push(k);
        }
        return lista;
      },
    };
  } catch {
    return armazenamentoMemoria;
  }
}

// Hash simples e estável (FNV-1a 32 bits), em hexadecimal de 8 caracteres.
// Serve para transformar textos longos (ex.: assunto pesquisado) em chave
// curta de cache, sem guardar o texto na chave.
export function hashTexto(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

interface Envelope<T> {
  gravadoEm: string;
  valor: T;
}

function chavesDoCache(arm: Armazenamento): string[] {
  return arm.chaves().filter((k) => k.startsWith(PREFIXO));
}

function lerEnvelope(arm: Armazenamento, chaveCompleta: string): Envelope<unknown> | null {
  try {
    const bruto = arm.getItem(chaveCompleta);
    if (!bruto) return null;
    const dados = JSON.parse(bruto) as Partial<Envelope<unknown>>;
    if (typeof dados.gravadoEm !== 'string' || !('valor' in dados)) return null;
    return dados as Envelope<unknown>;
  } catch {
    return null;
  }
}

// Lê um item do cache. Se validadeMs for informado e o item estiver mais
// velho que isso, ele é removido e a leitura devolve null.
export function lerCache<T>(chave: string, validadeMs?: number): T | null {
  const arm = obterArmazenamento();
  const completa = PREFIXO + chave;
  const envelope = lerEnvelope(arm, completa);
  if (!envelope) return null;
  if (validadeMs !== undefined) {
    const idade = Date.now() - Date.parse(envelope.gravadoEm);
    if (!Number.isFinite(idade) || idade > validadeMs) {
      try {
        arm.removeItem(completa);
      } catch {
        // sem problema: a próxima gravação sobrescreve
      }
      return null;
    }
  }
  return envelope.valor as T;
}

function podar(arm: Armazenamento, manter: number): void {
  const chaves = chavesDoCache(arm);
  if (chaves.length <= manter) return;
  const ordenadas = chaves
    .map((k) => ({ k, em: lerEnvelope(arm, k)?.gravadoEm ?? '' }))
    .sort((a, b) => a.em.localeCompare(b.em));
  for (const item of ordenadas.slice(0, chaves.length - manter)) {
    try {
      arm.removeItem(item.k);
    } catch {
      // ignora: poda é só faxina
    }
  }
}

// Grava um item no cache, removendo os mais antigos se passar do limite.
export function gravarCache(chave: string, valor: unknown): void {
  const arm = obterArmazenamento();
  const completa = PREFIXO + chave;
  const envelope: Envelope<unknown> = { gravadoEm: new Date().toISOString(), valor };
  const texto = JSON.stringify(envelope);
  try {
    arm.setItem(completa, texto);
  } catch {
    // Armazenamento cheio: libera metade do cache e tenta uma vez mais.
    try {
      podar(arm, Math.floor(LIMITE_ITENS / 2));
      arm.setItem(completa, texto);
    } catch {
      return; // cache é opcional; o app continua sem ele
    }
  }
  podar(arm, LIMITE_ITENS);
}

export function removerCache(chave: string): void {
  try {
    obterArmazenamento().removeItem(PREFIXO + chave);
  } catch {
    // ignora
  }
}

// Apaga todo o cache genérico. Devolve quantos itens foram removidos.
export function limparCache(): number {
  const arm = obterArmazenamento();
  const chaves = chavesDoCache(arm);
  let removidos = 0;
  for (const k of chaves) {
    try {
      arm.removeItem(k);
      removidos += 1;
    } catch {
      // ignora item teimoso
    }
  }
  return removidos;
}

export function estatisticasCache(): { itens: number; bytesAprox: number } {
  const arm = obterArmazenamento();
  const chaves = chavesDoCache(arm);
  let bytes = 0;
  const codificador = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
  for (const k of chaves) {
    const valor = arm.getItem(k) ?? '';
    bytes += codificador
      ? codificador.encode(k).length + codificador.encode(valor).length
      : k.length + valor.length;
  }
  return { itens: chaves.length, bytesAprox: bytes };
}
