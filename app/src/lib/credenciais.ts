import { Capacitor, registerPlugin } from '@capacitor/core';
import { CHAVES_VAZIAS, type Chaves } from './nucleo';
import { lerCofreWeb, gravarCofreWeb } from './credenciaisWeb';

const LEGADO = 'comenta-ai-ajustes-v1';
interface CofrePlugin {
  carregar(): Promise<{ existe: boolean; texto?: string }>;
  salvar(options: { texto: string }): Promise<void>;
}
const Cofre = registerPlugin<CofrePlugin>('Credenciais');

function decodificar(texto: string): Chaves {
  const d: unknown = JSON.parse(texto);
  if (!d || typeof d !== 'object') throw Error('Credenciais locais inválidas.');
  const p = d as Partial<Chaves>;
  if (typeof p.gemini !== 'string' || typeof p.openrouter !== 'string') throw Error('Credenciais locais inválidas.');
  return { gemini: p.gemini, openrouter: p.openrouter,
    preferido: p.preferido === 'gemini' || p.preferido === 'openrouter' ? p.preferido : 'auto' };
}

function lerLegado(): Chaves | null {
  const texto = localStorage.getItem(LEGADO);
  if (!texto) return null;
  // Versões antigas podiam guardar apenas um dos dois campos.
  const dados:unknown=JSON.parse(texto);
  if (!dados || typeof dados!=='object') throw Error('Credenciais anteriores inválidas.');
  const p=dados as Partial<Chaves>;
  return decodificar(JSON.stringify({gemini:p.gemini??'',openrouter:p.openrouter??'',preferido:p.preferido??'auto'}));
}

/** No Android remove o texto simples somente depois de gravar e reler o cofre. */
export async function carregarChavesSeguras(): Promise<Chaves> {
  if (!Capacitor.isNativePlatform()) {
    const guardado=await lerCofreWeb();
    if(guardado!==null){const atuais=decodificar(guardado);localStorage.removeItem(LEGADO);return atuais;}
    const antigas=lerLegado();
    if(!antigas)return {...CHAVES_VAZIAS};
    await salvarChavesSeguras(antigas);
    return antigas;
  }
  const guardado = await Cofre.carregar();
  if (guardado.existe) {
    const atuais = decodificar(guardado.texto ?? '');
    localStorage.removeItem(LEGADO);
    return atuais;
  }
  const antigas = lerLegado();
  if (!antigas) return {...CHAVES_VAZIAS};
  await salvarChavesSeguras(antigas);
  return antigas;
}

/** Usa Android Keystore no Android e AES-GCM/WebCrypto no navegador. */
export async function salvarChavesSeguras(chaves: Chaves): Promise<void> {
  const normalizado = decodificar(JSON.stringify(chaves));
  if (!Capacitor.isNativePlatform()) {
    const texto=JSON.stringify(normalizado);
    await gravarCofreWeb(texto);
    if(await lerCofreWeb()!==texto)throw Error('Não foi possível confirmar a gravação no cofre web.');
    localStorage.removeItem(LEGADO);
    return;
  }
  const texto = JSON.stringify(normalizado);
  await Cofre.salvar({ texto });
  const copia = await Cofre.carregar();
  if (!copia.existe || copia.texto !== texto) throw Error('Não foi possível confirmar a gravação no cofre.');
  localStorage.removeItem(LEGADO);
}
