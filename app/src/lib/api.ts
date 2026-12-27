// Geração direta do aparelho.
// No Android usa CapacitorHttp (evita CORS); no navegador usa fetch.
// Cache local (item 10): pesquisas oficiais, páginas e resultados iguais
// são reaproveitados sem nova chamada — mais rápido e sem gastar cota.

import { Capacitor, CapacitorHttp } from '@capacitor/core';
import type { PedidoGerar, PedidoJoias, Resultado, ResultadoJoias, ResultadoTres } from '../types';
import {
  definirCache,
  gerarJoiasNoAparelho,
  gerarNoAparelho,
  gerarTresNoAparelho,
  type Chaves,
  type HttpFn,
} from './nucleo';
import { gravarCache, hashTexto, lerCache } from './cache';

export { linkOficialValido, ErroGeracao, detectarProvedor, temChave } from './nucleo';
export type { Chaves, Provedor, HttpFn } from './nucleo';

const VALIDADE_PESQUISA_MS = 7 * 24 * 60 * 60 * 1000; // 7 dias
const VALIDADE_RESULTADO_MS = 30 * 24 * 60 * 60 * 1000; // 30 dias

definirCache({
  ler: (chave) => lerCache(chave, VALIDADE_PESQUISA_MS),
  gravar: (chave, valor) => gravarCache(chave, valor),
});

const httpNativo: HttpFn = async (url, init) => {
  const resp =
    init.metodo === 'GET'
      ? await CapacitorHttp.get({
          url,
          headers: init.cabecalhos,
          responseType: 'text',
          connectTimeout: init.timeoutMs ?? 15000,
          readTimeout: init.timeoutMs ?? 15000,
        })
      : await CapacitorHttp.post({
          url,
          headers: init.cabecalhos,
          data: init.corpo,
          responseType: 'text',
          connectTimeout: init.timeoutMs ?? 120000,
          readTimeout: init.timeoutMs ?? 120000,
        });
  return {
    status: resp.status,
    texto: typeof resp.data === 'string' ? resp.data : JSON.stringify(resp.data ?? ''),
    urlFinal: resp.url || url,
  };
};

const httpFetch: HttpFn = async (url, init) => {
  const controle = new AbortController();
  const timer = setTimeout(() => controle.abort(), init.timeoutMs ?? 120000);
  try {
    const resp = await fetch(url, {
      method: init.metodo,
      headers: init.cabecalhos,
      body: init.corpo,
      signal: controle.signal,
      redirect: 'follow',
    });
    return { status: resp.status, texto: await resp.text(), urlFinal: resp.url || url };
  } finally {
    clearTimeout(timer);
  }
};

export function httpDoAparelho(): HttpFn {
  return Capacitor.isNativePlatform() ? httpNativo : httpFetch;
}

function chaveResultado(prefixo: string, pedido: PedidoGerar): string {
  return `v2:${prefixo}:${hashTexto(
    [pedido.modo, pedido.tema, pedido.link ?? '', pedido.contexto ?? '', pedido.ideiaFalada ?? '', pedido.estilo ?? '', JSON.stringify(pedido.anteriores ?? [])].join('|'),
  )}`;
}

export async function gerarComentario(pedido: PedidoGerar, chaves: Chaves): Promise<Resultado> {
  const cacheavel = !pedido.outroAngulo && pedido.modo !== 'imagem';
  const chave = chaveResultado('resultado', pedido);
  if (cacheavel) {
    const emCache = lerCache<Resultado>(chave, VALIDADE_RESULTADO_MS);
    if (emCache?.versoes?.profunda) return { ...emCache, doCache: true };
  }
  const r = await gerarNoAparelho(httpDoAparelho(), chaves, pedido);
  if (cacheavel) gravarCache(chave, r);
  return r;
}

export async function gerarTresComentarios(
  pedido: PedidoGerar,
  chaves: Chaves,
  evitar: string[] = [],
): Promise<ResultadoTres> {
  const cacheavel = evitar.length === 0 && !pedido.outroAngulo;
  const chave = chaveResultado('tres', pedido);
  if (cacheavel) {
    const emCache = lerCache<ResultadoTres>(chave, VALIDADE_RESULTADO_MS);
    if (emCache?.comentarios?.length===3) return { ...emCache, doCache: true };
  }
  const r = await gerarTresNoAparelho(httpDoAparelho(), chaves, pedido, evitar);
  if (cacheavel && r.comentarios.length===3) gravarCache(chave, r);
  return r;
}

export async function gerarJoias(pedido: PedidoJoias, chaves: Chaves): Promise<ResultadoJoias> {
  return gerarJoiasNoAparelho(httpDoAparelho(), chaves, pedido);
}
