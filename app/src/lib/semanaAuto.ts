import { metadadosConfirmados } from '../data/semanaConfirmada';
import type { Parte } from '../data/semana';
import type { HttpFn } from './nucleo';
import { linkOficialValido } from './nucleo';
import { obterArmazenamento } from './cache';
export interface SemanaDados {
  chave:string; periodo:string; leitura:string; meioSemana:Parte[]; fimSemana:Parte[];
  joiasPerguntas:string[]; fonteUrl:string; buscadaEm:string;
  origem:'oficial'|'cache'|'embutida'|'manual'; confirmada?:boolean; conferidaEm?:string; datas?:string; notas?:string; textoTema?:string;
}
export interface ChaveSemana { ano:number; semana:number; chave:string; segunda:Date }
export interface ResultadoObterSemana {semana:SemanaDados; aviso:string}
const KEY='comenta-ai-semanas-manuais-v2';
export function chaveSemana(data:Date, deslocamentoSemanas=0):ChaveSemana {
 const base=new Date(Date.UTC(data.getFullYear(),data.getMonth(),data.getDate()+deslocamentoSemanas*7));
 const segundaUtc=new Date(base); segundaUtc.setUTCDate(base.getUTCDate()-((base.getUTCDay()+6)%7));
 const quinta=new Date(segundaUtc);quinta.setUTCDate(segundaUtc.getUTCDate()+3);
 const ano=quinta.getUTCFullYear(); const semana=Math.floor((quinta.getTime()-Date.UTC(ano,0,1))/604800000)+1;
 return {ano,semana,chave:ano+'-'+String(semana).padStart(2,'0'),segunda:new Date(segundaUtc.getUTCFullYear(),segundaUtc.getUTCMonth(),segundaUtc.getUTCDate())};
}
export function urlProgramacaoOficial(chave:string):string{const m=chave.match(/^(\d{4})-(\d{2})$/);if(!m||Number(m[2])<1||Number(m[2])>53)throw new Error('Semana inválida.');return 'https://wol.jw.org/pt/wol/meetings/r5/lp-t/'+m[1]+'/'+Number(m[2]);}
export function semanaVazia(data=new Date(), deslocamento=0):SemanaDados{
 const {chave,segunda}=chaveSemana(data,deslocamento);
 const domingo=new Date(segunda);domingo.setDate(domingo.getDate()+6);
 const fmt=(d:Date)=>d.toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit',year:'numeric'});
 return {chave,periodo:fmt(segunda)+' a '+fmt(domingo),leitura:'',meioSemana:[],fimSemana:[],joiasPerguntas:[],fonteUrl:urlProgramacaoOficial(chave),buscadaEm:'',origem:'manual',confirmada:false};
}
function semanaOficialInicial(data:Date,deslocamento=0):SemanaDados{
 const vazia=semanaVazia(data,deslocamento);const meta=metadadosConfirmados(vazia.chave);
 return meta?{...vazia,...meta,confirmada:true,origem:'oficial',buscadaEm:meta.conferidaEm}:vazia;
}
export function semanaEmbutida():SemanaDados { return lerSemanaCache(chaveSemana(new Date()).chave) ?? semanaOficialInicial(new Date()); }
function todas():Record<string,SemanaDados>{try{return JSON.parse(obterArmazenamento().getItem(KEY)||'{}')||{}}catch{return {}}}
export function lerSemanaCache(chave:string):SemanaDados|null{
 const s=todas()[chave]; return s?.chave===chave && Array.isArray(s.meioSemana)&&Array.isArray(s.fimSemana)&&linkOficialValido(s.fonteUrl)?s:null;
}
export function salvarSemanaCache(s:SemanaDados){if(!linkOficialValido(s.fonteUrl)||!s.chave)throw new Error('Informe um link oficial válido.');const map=todas();map[s.chave]={...s,origem:'manual'};obterArmazenamento().setItem(KEY,JSON.stringify(map))}
export async function buscarSemana(_http:HttpFn,deslocamento=0,dataBase=new Date()):Promise<SemanaDados>{const s=semanaVazia(dataBase,deslocamento);const saved=lerSemanaCache(s.chave);const initial=semanaOficialInicial(dataBase,deslocamento);if(saved){if(!saved.confirmada&&!saved.meioSemana.length&&!saved.fimSemana.length&&initial.confirmada)return {...initial,notas:saved.notas,datas:saved.datas};return saved}return initial}
export async function obterSemana(http:HttpFn,deslocamento=0,dataBase=new Date()):Promise<ResultadoObterSemana>{const semana=await buscarSemana(http,deslocamento,dataBase);return {semana,aviso:semana.origem==='oficial'?'Metadados conferidos em 27/12/2026. Abra a programação oficial ao vivo para consultar os detalhes.':semana.confirmada?'Programação confirmada por você; consulte a fonte original.':'A programação oficial está disponível ao vivo pelo link desta semana; confirme os dados locais para preparar seus comentários.'}}
