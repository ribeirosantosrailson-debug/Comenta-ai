// Metadata manually checked on 27/12/2026 against the original official pages.
// Titles are short labels/paraphrases, dates, duration, song numbers and references.
// No article text, paragraphs, illustrations, automated collection, or database access.
import type { Parte } from './semana';
type ConfirmedMeta={leitura:string;meioSemana:Parte[];fimSemana:Parte[];joiasPerguntas:string[];textoTema?:string;conferidaEm:string};
const WOL='https://wol.jw.org/pt/wol/d/r5/lp-t/';
function meta(week:'52'|'53'):ConfirmedMeta{
 const is52=week==='52';const program=WOL+(is52?'202026408':'202026409');const article=WOL+(is52?'2026604':'2026605');
 const p=(id:string,secao:string,titulo:string,tempo?:string,numero?:string,comentavel=true,modo:'comentario'|'joias'='comentario',fonteUrl=program):Parte=>({id,secao,titulo,tempo,numero,comentavel,modo,fonteUrl,contexto:''});
 const t='Tesouros da Palavra de Deus',m='Faça Seu Melhor no Ministério',v='Nossa Vida Cristã';
 return {leitura:is52?'Ezequiel 7–8':'Ezequiel 9–10',conferidaEm:'2026-12-27',textoTema:is52?'Eclesiastes 4:12':undefined,meioSemana:[
 p('cantico-inicial','Abertura','Cântico '+(is52?'128':'119')+' e oração',undefined,undefined,false),
 p('comentarios-iniciais','Abertura','Introdução da reunião','1 min',undefined,false),
 p('tesouros-discurso',t,is52?'O momento escolhido por Jeová':'Preparar outros para sobreviver ao Armagedom','10 min','1'),
 p('joias',t,'Joias espirituais','10 min','2',true,'joias'),
 p('leitura-biblia',t,is52?'Leitura: Ezequiel 8:7-18':'Leitura: Ezequiel 9:1-11','4 min','3'),
 p('iniciando-conversas',m,'Inicio de conversa no ministério','3 min','4'),
 p('cultivando-interesse',m,'Cultivar o interesse do morador','4 min','5'),
 p(is52?'fazendo-discipulos':'explicando-crencas',m,is52?'Ajudar o estudante no testemunho':'Demonstração: explicar crenças','5 min','6'),
 p('cantico-meio',v,'Cântico '+(is52?'139':'60'),undefined,undefined,false),
 p('vida-crista',v,is52?'Refletir sobre as consequências das escolhas':'Cuidar de si e do ensino','15 min','7'),
 p('estudo-congregacao',v,is52?'Estudo bíblico: seção 2 e capítulo 22':'Estudo bíblico: capítulo 23','30 min','8'),
 p('comentarios-finais','Encerramento','Encerramento da reunião','3 min',undefined,false),
 p('cantico-final','Encerramento','Cântico '+(is52?'154':'135')+' e oração',undefined,undefined,false)
 ],fimSemana:[
 p('discurso-publico','Reunião do fim de semana','Discurso público (tema da congregação a confirmar)',undefined,undefined,true),
 p('estudo-sentinela','Estudo de A Sentinela',is52?'Com bons amigos ‘podemos resistir’':'Tire tempo para o texto diário',is52?'Outubro de 2026, pp. 18–23':'Outubro de 2026',undefined,true,'comentario',article)
 ],joiasPerguntas:is52?['Reflexão sobre Ezequiel 7:19','Joias da leitura de Ezequiel 7–8']:['Reflexão sobre Ezequiel 9:9','Joias da leitura de Ezequiel 9–10']};
}
export function metadadosConfirmados(chave:string):ConfirmedMeta|null{return chave==='2026-52'?meta('52'):chave==='2026-53'?meta('53'):null}
