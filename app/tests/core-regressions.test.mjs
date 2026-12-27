import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
registerHooks({resolve(spec,ctx,next){try{return next(spec,ctx)}catch(e){if(spec.startsWith('.')&&ctx.parentURL){const u=new URL(spec+'.ts',ctx.parentURL);if(existsSync(fileURLToPath(u)))return {url:u.href,shortCircuit:true}}throw e}}});
const {conferirFidelidade,gerarTresNoAparelho,linkOficialValido}=await import('../src/lib/nucleo.ts');
const {chaveSemana,semanaVazia,salvarSemanaCache,obterSemana,urlProgramacaoOficial}=await import('../src/lib/semanaAuto.ts');
const {validateStudy,LIMIT}=await import('../src/lib/studyEngine.ts');
const {importarBackup,exportarBackup,restaurarBackupDados}=await import('../src/lib/backup.ts');
const {gravarPreparacao,lerPreparacao}=await import('../src/lib/storage.ts');
const map=new Map();
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k),key:i=>[...map.keys()][i],get length(){return map.size}}});
globalThis.window=new EventTarget();
test('fonte com URL apenas nunca gera selo de fidelidade confirmado',()=>{
 const url='https://wol.jw.org/pt/wol/d/r5/lp-t/12345',source={titulo:'Fonte de teste',url};
 assert.notEqual(conferirFidelidade(['Texto sem apoio'],[source],[source],'').estado,'com-fontes');
 assert.equal(linkOficialValido('https://jw.org.evil.example/'),false);
});
test('repetição de JSON mantém os comentários e a base da mesma resposta',async()=>{
 const source={titulo:'Fonte de teste',url:'https://wol.jw.org/pt/'};const words=(p,n)=>Array.from({length:n},(_,i)=>p+i).join(' ');
 const first={comentarios:[{rotulo:'Curto',titulo:'primeiro',texto:words('alfa',40)},{rotulo:'Natural',titulo:'segundo',texto:words('beta',80)}],base:{fontes:[source],textos:[],pontos:['BASE PRIMEIRA']}};
 const second={comentarios:[{rotulo:'Curto',titulo:'terceiro',texto:words('gama',40)}],base:{fontes:[],textos:[],pontos:['BASE SEGUNDA']}};
 let calls=0;const http=async (u,i)=>{assert.equal(i.metodo,'POST');return {status:200,urlFinal:u,texto:JSON.stringify({candidates:[{content:{parts:[{text:JSON.stringify(calls++===0?first:second)}]}}]})}};
 const result=await gerarTresNoAparelho(http,{gemini:'fixture',openrouter:'',preferido:'gemini'},{modo:'comentario',tema:'Material de teste',link:source.url,anteriores:[]});
 assert.deepEqual(result.comentarios.map(c=>c.titulo),['primeiro','segundo']);assert.deepEqual(result.base.pontos,['BASE PRIMEIRA']);assert.equal(calls,2);
});
test('ISO virada do ano, semana manual e progresso não contaminam outras semanas',async()=>{
 assert.equal(chaveSemana(new Date(2026,11,27)).chave,'2026-52');assert.equal(chaveSemana(new Date(2026,11,28)).chave,'2026-53');assert.equal(chaveSemana(new Date(2027,0,4)).chave,'2027-01');
 const s=semanaVazia(new Date(2026,11,27));salvarSemanaCache({...s,leitura:'referência manual',confirmada:true});
 const h=async()=>{throw Error('nenhuma extração permitida')};
 assert.equal((await obterSemana(h,0,new Date(2026,11,27))).semana.leitura,'referência manual');
 const next=(await obterSemana(h,1,new Date(2026,11,27))).semana;assert.equal(next.confirmada,true);assert.equal(next.leitura,'Ezequiel 9–10');assert.equal(next.fonteUrl,'https://wol.jw.org/pt/wol/meetings/r5/lp-t/2026/53');
 assert.equal((await obterSemana(h,2,new Date(2026,11,27))).semana.confirmada,false);assert.equal(urlProgramacaoOficial('2027-01'),'https://wol.jw.org/pt/wol/meetings/r5/lp-t/2027/1');assert.throws(()=>urlProgramacaoOficial('2027-00'));
 gravarPreparacao({semanaChave:s.chave,itens:[],atualizadoEm:'2026-12-27T00:00:00Z'});
 gravarPreparacao({semanaChave:'2026-53',itens:[],atualizadoEm:'2026-12-28T00:00:00Z'});
 assert.equal(lerPreparacao(s.chave).semanaChave,s.chave);
});
test('afirmação documentada exige trecho fornecido e citação exata, nunca selo automático',()=>{
 const req={title:'Teste',task:'teste',material:'nota',evidence:[{id:'s',title:'Fonte',url:'https://wol.jw.org/pt/',reference:'Referência escolhida',excerpt:'Trecho curto sintético e autorizado.',confirmed:true}],sections:['Contexto bíblico'],reflection:true};
 const mk=q=>({sections:[{title:'Contexto bíblico',text:'explicação',kind:'documentado',evidenceIds:['s'],evidenceQuotes:[{id:'s',quote:q}]}],comment:'Sugestão',limitations:[]});
 assert.equal(validateStudy(mk('trecho inventado'),req).sections[0].text,LIMIT);
 const ok=validateStudy(mk('Trecho curto sintético'),req);assert.equal(ok.sections[0].text,'explicação');assert.equal(ok.references[0].verified,false);
});
test('backup não exporta chave e recusa extras internos malformados',()=>{
 const raw=exportarBackup([],{},true,{gemini:'fake-secret',openrouter:'',preferido:'gemini'});assert.ok(!raw.includes('fake-secret'));
 const corrupted=JSON.stringify({app:'comenta-ai',versao:1,salvos:[],extras:{'comenta-ai-conversas-v2':[{id:'x',title:'t',turns:[{question:'q',result:{title:'t',comment:'c',sections:[null],references:[],limitations:[]}}]}]}});
 assert.throws(()=>importarBackup(corrupted),/Backup inválido/);
 const backup=importarBackup(raw);restaurarBackupDados(backup);assert.deepEqual(JSON.parse(localStorage.getItem('comenta-ai-salvos-v1')),[]);
});

test('rascunhos de leitura exportam apenas dados pessoais e recusam campo de trecho bruto',()=>{
 const d={id:'r',week:'2026-52',url:'https://wol.jw.org/pt/wol/meetings/r5/lp-t/2026/52',title:'Teste',reference:'Ref',question:'Pergunta',notes:'Nota pessoal',category:'Comentários',style:'Natural',seconds:30,updatedAt:'2026-12-27T15:00:00Z'};
 const good=JSON.stringify({app:'comenta-ai',versao:1,salvos:[],extras:{'comenta-ai-leitor-preparacao-v1':[d]}});assert.equal(importarBackup(good).extras['comenta-ai-leitor-preparacao-v1'].length,1);
 const bad=JSON.stringify({app:'comenta-ai',versao:1,salvos:[],extras:{'comenta-ai-leitor-preparacao-v1':[{...d,excerpt:'trecho cru'}]}});assert.throws(()=>importarBackup(bad),/Backup inválido/);
});
