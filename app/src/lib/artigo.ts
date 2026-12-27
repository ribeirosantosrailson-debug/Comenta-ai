// Estudo por referência e trechos selecionados pelo usuário. Sem coleta de HTML.
import { linkOficialValido, type HttpFn } from './nucleo';
import { obterArmazenamento } from './cache';
export interface ParagrafoArtigo {
  numero: number;
  texto: string;
  referencias: string[]; // textos bíblicos citados, como referência
  legenda?: string; // legenda da imagem, quando houver
}

export interface GrupoEstudo {
  id: string; // 'par-1-2' ou 'par-3'
  numeros: number[];
  pergunta: string;
  subtitulo?: string;
  paragrafos: ParagrafoArtigo[];
}

export interface QuadroArtigo {
  titulo: string;
  paragrafos: string[];
  aposGrupo: number; // quantos grupos vêm antes deste quadro na ordem
}

export interface ArtigoEstudo {
  titulo: string;
  canticoInicial?: string;
  textoTema?: string;
  objetivo?: string;
  grupos: GrupoEstudo[];
  quadros: QuadroArtigo[];
  canticoFinal?: string;
  notas: string[];
  url: string;
  buscadoEm: string; // ISO
  origem: 'oficial' | 'cache' | 'manual';
}

export interface ResultadoObterArtigo {
  artigo: ArtigoEstudo;
  aviso: string; // '' quando veio direto da fonte oficial ou do cache
}


const KEY='comenta-ai-artigos-manuais-v2';
function ler():Record<string,ArtigoEstudo>{try{return JSON.parse(obterArmazenamento().getItem(KEY)||'{}')||{}}catch{return {}}}
export function salvarArtigoManual(artigo:ArtigoEstudo) {
 if(!linkOficialValido(artigo.url)||!artigo.titulo.trim())throw new Error('Título e link oficial são obrigatórios.');
 const m=ler(); m[artigo.url]={...artigo,origem:'manual'}; obterArmazenamento().setItem(KEY,JSON.stringify(m));
}
export async function obterArtigo(_http:HttpFn,url:string,_forcar=false):Promise<ResultadoObterArtigo>{
 if(!linkOficialValido(url))throw new Error('Informe um link de publicação oficial.');
 const artigo=ler()[url];
 if(artigo)return {artigo,aviso:'Estudo cadastrado por você. Abra a fonte oficial para conferir.'};
 throw new Error('Cadastre as perguntas e anotações do estudo após consultar o link oficial.');
}
export function materialDoGrupo(artigo: ArtigoEstudo, grupo: GrupoEstudo): string {
  const faixa =
    grupo.numeros.length > 1
      ? `Parágrafos ${grupo.numeros[0]}-${grupo.numeros[grupo.numeros.length - 1]}`
      : `Parágrafo ${grupo.numeros[0]}`;
  const partes = [
    `Estudo de A Sentinela — “${artigo.titulo}”. ${faixa}.`,
    `Pergunta: ${grupo.pergunta}`,
    ...grupo.paragrafos.map((p) => {
      const refs = p.referencias.length > 0 ? ` (Textos citados: ${p.referencias.join('; ')})` : '';
      const legenda = p.legenda ? `\nLegenda da imagem: ${p.legenda}` : '';
      return `${p.numero}. ${p.texto}${refs}${legenda}`;
    }),
  ];
  return partes.join('\n\n');
}

export function tituloDoGrupo(_artigo: ArtigoEstudo, grupo: GrupoEstudo): string {
  const faixa =
    grupo.numeros.length > 1
      ? `Parágrafos ${grupo.numeros[0]}-${grupo.numeros[grupo.numeros.length - 1]}`
      : `Parágrafo ${grupo.numeros[0]}`;
  return `A Sentinela — ${faixa}: ${grupo.pergunta}`;
}

export function parteIdDoGrupo(semanaChave: string, grupo: GrupoEstudo): string {
  return `estudo-sentinela-${semanaChave}-${grupo.id}`;
}
