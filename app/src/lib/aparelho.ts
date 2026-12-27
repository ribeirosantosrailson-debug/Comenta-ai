import { Capacitor, registerPlugin } from '@capacitor/core';

/**
 * Utilidades do aparelho: manter a tela acesa (Modo reunião) e
 * compartilhar texto/arquivo pela folha nativa.
 *
 * No Android usa o plugin nativo Aparelho (AparelhoPlugin.java:
 * FLAG_KEEP_SCREEN_ON e ACTION_SEND com FileProvider). Na web usa o
 * que o navegador tiver — Wake Lock, Web Share, download do arquivo
 * ou área de transferência — e diz a verdade quando não der.
 */

interface AparelhoNativePlugin {
  manterTelaAcesa(options: { ativo: boolean }): Promise<{
    ok: boolean;
    ativo: boolean;
  }>;
  compartilharArquivo(options: {
    nome: string;
    conteudo: string;
    tipo: string;
  }): Promise<{ ok: boolean }>;
  compartilharTexto(options: {
    titulo: string;
    texto: string;
  }): Promise<{ ok: boolean }>;
}

const Aparelho = registerPlugin<AparelhoNativePlugin>('Aparelho');

function nativo(): boolean {
  return Capacitor.isNativePlatform();
}

/**
 * Mantém (ou libera) a tela acesa enquanto o app está aberto — para o
 * Modo reunião não apagar no meio. Devolve se foi aplicado de verdade
 * (na web, false quando o navegador não tem Wake Lock).
 */
export async function manterTelaAcesa(ativo: boolean): Promise<boolean> {
  if (nativo()) {
    const resultado = await Aparelho.manterTelaAcesa({ ativo });
    return resultado.ok;
  }
  return manterTelaAcesaWeb(ativo);
}

/**
 * Compartilha um arquivo de texto (ex.: preparação da semana em .txt)
 * pela folha nativa; a pessoa escolhe o destino. Na web, compartilha
 * se o navegador souber, senão baixa o arquivo.
 */
export async function compartilharArquivo(opcoes: {
  nome: string;
  conteudo: string;
  tipo?: string;
}): Promise<{ ok: true; via: 'folha-nativa' | 'compartilhar-web' | 'download' }> {
  const tipo = opcoes.tipo ?? 'text/plain';
  if (nativo()) {
    await Aparelho.compartilharArquivo({
      nome: opcoes.nome,
      conteudo: opcoes.conteudo,
      tipo,
    });
    return { ok: true, via: 'folha-nativa' };
  }
  const arquivo = new File([opcoes.conteudo], opcoes.nome, { type: tipo });
  if (navigator.canShare?.({ files: [arquivo] })) {
    await navigator.share({ files: [arquivo], title: opcoes.nome });
    return { ok: true, via: 'compartilhar-web' };
  }
  const url = URL.createObjectURL(arquivo);
  const link = document.createElement('a');
  link.href = url;
  link.download = opcoes.nome;
  link.click();
  URL.revokeObjectURL(url);
  return { ok: true, via: 'download' };
}

/**
 * Compartilha texto pela folha nativa; a pessoa escolhe o destino.
 * Na web, usa Web Share ou copia para a área de transferência.
 */
export async function compartilharTexto(opcoes: {
  titulo?: string;
  texto: string;
}): Promise<{ ok: true; via: 'folha-nativa' | 'compartilhar-web' | 'copiado' }> {
  if (!opcoes.texto.trim()) {
    throw new Error('Não há texto para compartilhar.');
  }
  const titulo = opcoes.titulo ?? 'Comenta Aí';
  if (nativo()) {
    await Aparelho.compartilharTexto({ titulo, texto: opcoes.texto });
    return { ok: true, via: 'folha-nativa' };
  }
  if (navigator.share) {
    await navigator.share({ title: titulo, text: opcoes.texto });
    return { ok: true, via: 'compartilhar-web' };
  }
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(opcoes.texto);
    return { ok: true, via: 'copiado' };
  }
  throw new Error('Compartilhar não está disponível neste navegador.');
}

// ====================================================================
// Fallback web
// ====================================================================

interface WakeLockSentinelWeb {
  release(): Promise<void>;
}

let wakeLockWeb: WakeLockSentinelWeb | null = null;

async function manterTelaAcesaWeb(ativo: boolean): Promise<boolean> {
  const wakeLock = (
    navigator as unknown as {
      wakeLock?: { request(tipo: 'screen'): Promise<WakeLockSentinelWeb> };
    }
  ).wakeLock;
  if (!ativo) {
    if (wakeLockWeb) {
      await wakeLockWeb.release().catch(() => undefined);
      wakeLockWeb = null;
    }
    return true;
  }
  if (!wakeLock) return false;
  try {
    wakeLockWeb = await wakeLock.request('screen');
    return true;
  } catch {
    wakeLockWeb = null;
    return false;
  }
}
