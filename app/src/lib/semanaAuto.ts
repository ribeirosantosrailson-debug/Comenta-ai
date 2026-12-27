import type { Parte } from '../data/semana';
import type { HttpFn } from './nucleo';
import { linkOficialValido } from './nucleo';
import { obterArmazenamento } from './cache';
export interface SemanaDados {
  chave:string; periodo:string; leitura:string; meioSemana:Parte[]; fimSemana:Parte[];
  joiasPerguntas:string[]; fonteUrl:string; buscadaEm:string;
  origem:'oficial'|'cache'|'embutida'|'manual'; confirmada?:boolean; datas?:string; notas?:string; textoTema?:string;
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
export function semanaVazia(data=new Date(), deslocamento=0):SemanaDados{
 const {ano,semana,chave,segunda}=chaveSemana(data,deslocamento);
 const domingo=new Date(segunda);domingo.setDate(domingo.getDate()+6);
 const fmt=(d:Date)=>d.toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit',year:'numeric'});
 return {chave,periodo:fmt(segunda)+' a '+fmt(domingo),leitura:'',meioSemana:[],fimSemana:[],joiasPerguntas:[],fonteUrl:'https://wol.jw.org/pt/wol/meetings/r5/lp-t/'+ano+'/'+semana,buscadaEm:'',origem:'manual',confirmada:false};
}
export function semanaEmbutida():SemanaDados { return lerSemanaCache(chaveSemana(new Date()).chave) ?? semanaVazia(); }
function todas():Record<string,SemanaDados>{try{return JSON.parse(obterArmazenamento().getItem(KEY)||'{}')||{}}catch{return {}}}
export function lerSemanaCache(chave:string):SemanaDados|null{
 const s=todas()[chave]; return s?.chave===chave && Array.isArray(s.meioSemana)&&Array.isArray(s.fimSemana)&&linkOficialValido(s.fonteUrl)?s:null;
}
export function salvarSemanaCache(s:SemanaDados){if(!linkOficialValido(s.fonteUrl)||!s.chave)throw new Error('Informe um link oficial válido.');const map=todas();map[s.chave]={...s,origem:'manual'};obterArmazenamento().setItem(KEY,JSON.stringify(map))}
export async function buscarSemana(_http:HttpFn,deslocamento=0,dataBase=new Date()):Promise<SemanaDados>{const s=semanaVazia(dataBase,deslocamento);return lerSemanaCache(s.chave)??s}
export async function obterSemana(http:HttpFn,deslocamento=0,dataBase=new Date()):Promise<ResultadoObterSemana>{const semana=await buscarSemana(http,deslocamento,dataBase);return {semana,aviso:semana.confirmada?'Programação confirmada por você, consulte a fonte original.':'Consulte a programação oficial e confirme os dados. Não fazemos extração automática.'}}
