import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { linkFonteOficial } from './shareInbox';
export interface ReaderBounds {left:number;top:number;width:number;height:number;viewportWidth:number}
export interface ReaderEvent {url?:string;status?:string;message?:string;session?:string}
interface InlineReaderPlugin {
  abrir(options:{url:string;bounds:ReaderBounds;session?:string}):Promise<void>;
  mover(options:{bounds:ReaderBounds;session?:string}):Promise<void>;
  ocultar(options:{session?:string}):Promise<void>;
  voltar():Promise<{canGoBack:boolean}>;
  recarregar():Promise<void>;
  addListener(eventName:'estado',callback:(e:ReaderEvent)=>void):Promise<PluginListenerHandle>;
}
const Reader=registerPlugin<InlineReaderPlugin>('InlineReader');
export const nativeInlineReader=()=>Capacitor.getPlatform()==='android' && Capacitor.isPluginAvailable('InlineReader');
export async function openInlineReader(url:string,bounds:ReaderBounds,session?:string):Promise<void>{
  if(!linkFonteOficial(url))throw Error('Use apenas fontes HTTPS oficiais.');
  if(!nativeInlineReader())throw Error('O leitor integrado exige o aplicativo Android.');
  await Reader.abrir({url:new URL(url).href,bounds,session});
}
export async function moveInlineReader(bounds:ReaderBounds,session?:string):Promise<void>{if(nativeInlineReader())await Reader.mover({bounds,session});}
export async function hideInlineReader(session?:string):Promise<void>{if(nativeInlineReader())await Reader.ocultar({session});}
export async function inlineReaderBack():Promise<{canGoBack:boolean}>{return nativeInlineReader()?Reader.voltar():{canGoBack:false};}
export async function reloadInlineReader():Promise<void>{if(nativeInlineReader())await Reader.recarregar();}
export async function listenInlineReader(listener:(event:ReaderEvent)=>void):Promise<()=>void>{
  if(!nativeInlineReader())return ()=>undefined;
  const h=await Reader.addListener('estado',listener);
  return ()=>{void h.remove();};
}
