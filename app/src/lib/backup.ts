// Comenta Aí — backup local em JSON e texto da semana para compartilhar.
//
// O backup é um arquivo que o próprio usuário guarda/compartilha; nada é
// enviado para servidor. A chave gratuita da API só entra no arquivo se o
// usuário pedir explicitamente (incluirChave), porque quem tiver o arquivo
// terá a chave.

import type { Salvo } from '../types';
import type { Chaves } from './nucleo';

export interface BackupImportado {
  salvos: Salvo[];
  extras: Record<string, unknown>;
  chaves?: Chaves;
}

// extras: outros dados locais do app (ajustes, histórico etc.), como objeto.
// chaves só é incluído se incluirChave for true E chaves for informado.
export function exportarBackup(
  salvos: Salvo[],
  extras: Record<string, unknown>,
  incluirChave: boolean,
  chaves?: Chaves,
): string {
  if (!Array.isArray(salvos)) {
    throw new Error('Não foi possível exportar: a lista de salvos está inválida.');
  }
  const pacote: Record<string, unknown> = {
    app: 'comenta-ai',
    versao: 1,
    exportadoEm: new Date().toISOString(),
    salvos,
    extras: extras ?? {},
  };
  if (incluirChave && chaves) pacote.chaves = chaves;
  return JSON.stringify(pacote, null, 2);
}

function salvoValido(valor: unknown): valor is Salvo {
  if (!valor || typeof valor !== 'object') return false;
  const s = valor as Partial<Salvo>;
  const versoes = s.resultado?.versoes;
  return (
    typeof s.id === 'string' &&
    typeof s.titulo === 'string' &&
    typeof s.criadoEm === 'string' &&
    !!versoes &&
    typeof versoes.profunda === 'string' &&
    typeof versoes.curta === 'string' &&
    typeof versoes.natural === 'string'
  );
}

function chavesValidas(valor: unknown): valor is Chaves {
  if (!valor || typeof valor !== 'object') return false;
  const c = valor as Partial<Chaves>;
  return (
    typeof c.gemini === 'string' &&
    typeof c.openrouter === 'string' &&
    (c.preferido === 'auto' || c.preferido === 'gemini' || c.preferido === 'openrouter')
  );
}

// Valida o formato antes de devolver qualquer coisa; arquivo de outro app,
// versão desconhecida ou item quebrado geram erro em pt-BR, sem importar
// nada pela metade.
export function importarBackup(json: string): BackupImportado {
  let dados: unknown;
  try {
    dados = JSON.parse(json);
  } catch {
    throw new Error('Este arquivo não é um backup válido do Comenta Aí (JSON ilegível).');
  }
  if (!dados || typeof dados !== 'object' || Array.isArray(dados)) {
    throw new Error('Este arquivo não é um backup válido do Comenta Aí.');
  }
  const pacote = dados as Record<string, unknown>;
  if (pacote.app !== 'comenta-ai') {
    throw new Error('Este arquivo não é um backup do Comenta Aí.');
  }
  if (pacote.versao !== 1) {
    throw new Error(
      `Versão de backup não suportada (${String(pacote.versao)}). Atualize o Comenta Aí e tente de novo.`,
    );
  }
  if (!Array.isArray(pacote.salvos)) {
    throw new Error('Backup inválido: a lista de comentários salvos não foi encontrada.');
  }
  const invalidos = pacote.salvos.filter((s) => !salvoValido(s)).length;
  if (invalidos > 0) {
    throw new Error(
      `Backup inválido: ${invalidos} comentário(s) salvo(s) estão incompletos ou quebrados.`,
    );
  }
  let extras: Record<string, unknown> = {};
  if (pacote.extras !== undefined) {
    if (!pacote.extras || typeof pacote.extras !== 'object' || Array.isArray(pacote.extras)) {
      throw new Error('Backup inválido: os dados extras estão em formato inesperado.');
    }
    extras = pacote.extras as Record<string, unknown>;
  }
  const resultado: BackupImportado = { salvos: pacote.salvos as Salvo[], extras };
  if (pacote.chaves !== undefined) {
    if (!chavesValidas(pacote.chaves)) {
      throw new Error('Backup inválido: a chave guardada no arquivo está em formato inesperado.');
    }
    resultado.chaves = pacote.chaves;
  }
  return resultado;
}

// Texto legível da semana para compartilhar (WhatsApp, notas etc.).
export function textoSemana(periodo: string, itens: { parte: string; texto: string }[]): string {
  const linhas: string[] = [`Comentários da semana — ${periodo}`, ''];
  const validos = itens.filter((i) => i.parte.trim() && i.texto.trim());
  if (validos.length === 0) {
    linhas.push('(Nenhum comentário salvo para esta semana.)');
    return linhas.join('\n');
  }
  for (const item of validos) {
    linhas.push(item.parte.trim(), item.texto.trim(), '');
  }
  return linhas.join('\n').trimEnd();
}
