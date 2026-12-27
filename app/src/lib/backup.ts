// Comenta Aí — backup local em JSON e texto da semana para compartilhar.
//
// O backup é um arquivo que o próprio usuário guarda/compartilha; nada é
// enviado para servidor. A chave gratuita da API só entra no arquivo se o
// usuário pedir explicitamente (incluirChave), porque quem tiver o arquivo
// terá a chave.

import { linkOficialValido } from './nucleo';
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
  _incluirChave: boolean,
  _chaves?: Chaves,
): string {
  if (!Array.isArray(salvos)) {
    throw new Error('Não foi possível exportar: a lista de salvos está inválida.');
  }
  const pacote: Record<string, unknown> = {
    app: 'comenta-ai',
    versao: 1,
    exportadoEm: new Date().toISOString(),
    salvos,
    extras: { ...coletarExtrasPessoais(), ...extras },
  };
  // A partir da 1.3, nunca exportar credenciais. Backups legados ainda são importáveis.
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
    typeof versoes.natural === 'string' &&
    ['comentario','joias','imagem'].includes(String(s.modo)) &&
    !!s.resultado?.base && Array.isArray(s.resultado.base.fontes) && s.resultado.base.fontes.every(f=>f&&typeof f.titulo==='string'&&typeof f.url==='string'&&linkOficialValido(f.url)) &&
    Array.isArray(s.resultado.base.textos) && s.resultado.base.textos.every(t=>typeof t==='string') &&
    Array.isArray(s.resultado.base.pontos) && s.resultado.base.pontos.every(t=>typeof t==='string') &&
    (!s.etiquetas || Array.isArray(s.etiquetas)&&s.etiquetas.every(t=>typeof t==='string'))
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
  if (!Array.isArray(pacote.salvos) || pacote.salvos.length>20000) {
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
  for(const [key,value] of Object.entries(extras))if(EXTRAS_KEYS.includes(key)&&!valido(key,value))throw new Error('Backup inválido: dados pessoais ou configurações incompatíveis.');
  const registros = pacote.salvos as Salvo[];
  const resultado: BackupImportado = { salvos: [...new Map(registros.map(s=>[s.id,s])).values()], extras };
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

const READER_FIELDS=new Set(['id','week','url','title','reference','question','notes','partId','category','style','seconds','result','updatedAt']);
const EXTRAS_KEYS=['comenta-ai-leitor-preparacao-v1','comenta-ai-style-v2','comenta-ai-semanas-manuais-v2','comenta-ai-preparacao-v1','comenta-ai-preparacoes-v2','comenta-ai-lembretes-v1','comenta-ai-prefs-v1','comenta-ai-theme-v1','comenta-ai-reuniao-position-v2','comenta-ai-conversas-v2','comenta-ai-conexoes-v2','comenta-ai-discurso-draft-v2'];
export function coletarExtrasPessoais():Record<string,unknown>{
 const out:Record<string,unknown>={};
 try{for(const key of EXTRAS_KEYS){const raw=localStorage.getItem(key);if(raw===null)continue;if(key==='comenta-ai-theme-v1'){out[key]=raw;continue}let v=JSON.parse(raw);if(key==='comenta-ai-discurso-draft-v2'){v={...v,material:''}}if(key==='comenta-ai-leitor-preparacao-v1'&&Array.isArray(v)){v=v.map(({id,week,url,title,reference,question,notes,partId,category,style,seconds,result,updatedAt})=>({id,week,url,title,reference,question,notes,partId,category,style,seconds,result,updatedAt}))}out[key]=v}}catch{/* existing items not erased */}
 return out;
}
function plain(v:unknown):v is Record<string,unknown>{return !!v&&typeof v==='object'&&!Array.isArray(v)}
function stringArray(v:unknown):boolean{return Array.isArray(v)&&v.every(x=>typeof x==='string')}
function validStudy(r:unknown):boolean{return plain(r)&&typeof r.title==='string'&&typeof r.comment==='string'&&Array.isArray(r.sections)&&r.sections.every(x=>plain(x)&&typeof x.title==='string'&&typeof x.text==='string'&&['documentado','reflexao','observacao'].includes(String(x.kind))&&stringArray(x.evidenceIds))&&Array.isArray(r.references)&&r.references.every(x=>plain(x)&&typeof x.reference==='string'&&typeof x.sourceUrl==='string'&&linkOficialValido(x.sourceUrl)&&x.verified===false&&typeof x.confirmedByUser==='boolean')&&stringArray(r.limitations)}
function validPart(v:unknown):boolean{return plain(v)&&typeof v.id==='string'&&typeof v.secao==='string'&&typeof v.titulo==='string'&&typeof v.contexto==='string'&&typeof v.comentavel==='boolean'&&['comentario','joias'].includes(String(v.modo))&&(!v.fonteUrl||typeof v.fonteUrl==='string'&&linkOficialValido(v.fonteUrl))}
function validPrep(v:unknown):boolean{return plain(v)&&typeof v.semanaChave==='string'&&typeof v.atualizadoEm==='string'&&Array.isArray(v.itens)&&v.itens.every(x=>plain(x)&&typeof x.parteId==='string'&&typeof x.titulo==='string'&&['pendente','gerando','pronto','erro'].includes(String(x.estado))&&(!x.resultado||plain(x.resultado)&&plain(x.resultado.versoes)&&typeof x.resultado.versoes.profunda==='string'))}
function valido(key:string,v:unknown):boolean{
 if(key==='comenta-ai-theme-v1')return ['light','dark','system'].includes(String(v));
 if(key==='comenta-ai-leitor-preparacao-v1')return Array.isArray(v)&&v.length<=1000&&v.every(d=>plain(d)&&Object.keys(d).every(k=>READER_FIELDS.has(k))&&typeof d.id==='string'&&typeof d.week==='string'&&typeof d.url==='string'&&linkOficialValido(d.url)&&['title','reference','question','notes','style','category','updatedAt'].every(k=>typeof d[k]==='string')&&[15,20,30,40,60].includes(Number(d.seconds))&&(!d.result||validStudy(d.result)));
 if(key==='comenta-ai-conversas-v2')return Array.isArray(v)&&v.length<=2000&&v.every(c=>plain(c)&&typeof c.id==='string'&&typeof c.title==='string'&&Array.isArray(c.turns)&&c.turns.every(t=>plain(t)&&typeof t.question==='string'&&validStudy(t.result)));
 if(!plain(v))return false;
 switch(key){
 case 'comenta-ai-style-v2': return typeof v.style==='string'&&typeof v.seconds==='number'&&typeof v.wpm==='number'&&v.wpm>=60&&v.wpm<=240&&[15,20,30,40,60].includes(Number(v.seconds))&&stringArray(v.preferences)&&Array.isArray(v.feedback)&&v.feedback.every(f=>plain(f)&&typeof f.action==='string'&&typeof f.note==='string'&&typeof f.at==='string');
 case 'comenta-ai-semanas-manuais-v2': return Object.entries(v).every(([id,w])=>plain(w)&&w.chave===id&&typeof w.periodo==='string'&&typeof w.leitura==='string'&&typeof w.fonteUrl==='string'&&linkOficialValido(w.fonteUrl)&&Array.isArray(w.meioSemana)&&w.meioSemana.every(validPart)&&Array.isArray(w.fimSemana)&&w.fimSemana.every(validPart)&&stringArray(w.joiasPerguntas));
 case 'comenta-ai-preparacoes-v2':return Object.values(v).every(validPrep);
 case 'comenta-ai-preparacao-v1':return validPrep(v);
 case 'comenta-ai-lembretes-v1':return typeof v.ativo==='boolean'&&Array.isArray(v.dias)&&Number.isInteger(v.hora)&&Number(v.hora)>=0&&Number(v.hora)<24&&Number.isInteger(v.minuto)&&Number(v.minuto)>=0&&Number(v.minuto)<60&&v.dias.every(d=>Number.isInteger(d)&&Number(d)>=1&&Number(d)<=7);
 case 'comenta-ai-prefs-v1':return typeof v.fonteReuniao==='number'&&typeof v.fonteEstudo==='number';
 case 'comenta-ai-reuniao-position-v2':return Object.values(v).every(x=>typeof x==='string');
 case 'comenta-ai-conexoes-v2':return typeof v.root==='string'&&Array.isArray(v.nodes)&&v.nodes.every(n=>plain(n)&&typeof n.id==='string'&&typeof n.ref==='string'&&typeof n.title==='string'&&typeof n.description==='string'&&typeof n.url==='string'&&linkOficialValido(n.url)&&typeof n.x==='number'&&Number.isFinite(n.x)&&typeof n.y==='number'&&Number.isFinite(n.y)&&typeof n.parent==='string'&&typeof n.kind==='string');
 case 'comenta-ai-discurso-draft-v2':return ['tool','title','goal','duration','refs','notes','outline'].every(k=>typeof v[k]==='string');
 default:return false;
 }
}
export function restaurarExtrasPessoais(extras:Record<string,unknown>){
 const entries=Object.entries(extras).filter(([k])=>EXTRAS_KEYS.includes(k));
 for(const [key,val] of entries)if(!valido(key,val))throw new Error('Backup inválido: configurações ou histórico incompatíveis.');
 const before=entries.map(([key])=>[key,localStorage.getItem(key)] as const);
 try{for(const [key,v] of entries)localStorage.setItem(key,key==='comenta-ai-theme-v1'?String(v):JSON.stringify(v));}
 catch{for(const [key,v] of before){try{v===null?localStorage.removeItem(key):localStorage.setItem(key,v)}catch{/* keep error */}}throw new Error('Armazenamento insuficiente para restaurar o backup.')}
 window.dispatchEvent(new Event('comenta:restore'));
}

export function restaurarBackupDados(dados:BackupImportado){
 const KEY='comenta-ai-salvos-v1';const antigo=localStorage.getItem(KEY);
 try{localStorage.setItem(KEY,JSON.stringify(dados.salvos));restaurarExtrasPessoais(dados.extras)}
 catch(e){try{antigo===null?localStorage.removeItem(KEY):localStorage.setItem(KEY,antigo)}catch{/* failure reported */}throw e}
}
