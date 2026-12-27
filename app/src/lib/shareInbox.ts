import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
export type ModoFonte = 'jw-library' | 'seletor' | 'ajuda' | 'navegador';
interface ShareInboxNative {
  abrirFonte(options:{url:string;preferirJwLibrary:boolean}):Promise<{modo:ModoFonte}>;
  abrirBiblioteca():Promise<{modo:ModoFonte}>;
  consumir(): Promise<{texto: string}>;
  addListener(eventName:'disponivel', listener:() => void):Promise<PluginListenerHandle>;
}
const ShareInbox=registerPlugin<ShareInboxNative>('ShareInbox');

/** Consome uma entrada da folha de compartilhamento (memória transitória), não salva. */
export async function consumirCompartilhamento():Promise<string> {
  if(!Capacitor.isNativePlatform())return '';
  return (await ShareInbox.consumir()).texto;
}
/** Escuta novos compartilhamentos sem guardar conteúdo. Mostrar ao usuário para confirmação. */
export async function ouvirCompartilhamentos(callback:(texto:string)=>void):Promise<()=>void> {
  if(!Capacitor.isNativePlatform())return ()=>undefined;
  const receber=async()=>{const texto=await consumirCompartilhamento();if(texto)callback(texto);};
  const handle=await ShareInbox.addListener('disponivel',()=>{void receber().catch(()=>undefined);});
  await receber();
  return ()=>{void handle.remove();};
}

export function linkFonteOficial(url:string):boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && ['jw.org','www.jw.org','wol.jw.org'].includes(u.hostname)
      && !u.username && !u.password && !u.port;
  } catch { return false; }
}
/** Tenta exclusivamente o deep-link HTTPS oficialmente compartilhado; se não
 * houver atividade compatível, abre o seletor Android. Não inventa URI privada. */
export async function abrirFonteOficial(url:string, preferirJwLibrary=true):Promise<ModoFonte> {
  if (!linkFonteOficial(url)) throw Error('Use somente links HTTPS oficiais de jw.org ou wol.jw.org.');
  if (Capacitor.isNativePlatform()) return (await ShareInbox.abrirFonte({url,preferirJwLibrary})).modo;
  window.open(url,'_blank','noopener,noreferrer');
  return 'navegador';
}
export async function abrirJwLibrary():Promise<ModoFonte> {
  if (Capacitor.isNativePlatform()) return (await ShareInbox.abrirBiblioteca()).modo;
  window.open('https://www.jw.org/pt/ajuda-online/jw-library/','_blank','noopener,noreferrer');
  return 'ajuda';
}
