import { useState } from 'react';
import type { Parte } from '../data/semana';
import { salvarSemanaCache,type SemanaDados } from '../lib/semanaAuto';
import { salvarArtigoManual,type ArtigoEstudo,type GrupoEstudo } from '../lib/artigo';
import { linkOficialValido } from '../lib/nucleo';
import { Btn,Card,Choice,Field,Message,OfficialLink,uid,now,err } from './common';
const secoes=['Tesouros da Palavra de Deus','Faça Seu Melhor no Ministério','Nossa Vida Cristã','Abertura','Encerramento','Reunião do fim de semana'];
export function MeetingEditor({semana,onSave}:{semana:SemanaDados,onSave:(s:SemanaDados)=>void}){
 const [s,set]=useState(semana);const [section,setSection]=useState(secoes[0]);const [title,setTitle]=useState('');const [context,setContext]=useState('');const [tempo,setTempo]=useState('');const [url,setUrl]=useState('');const [msg,setMsg]=useState('');const [confirmed,setConfirmed]=useState(!!semana.confirmada);const [editing,setEditing]=useState<string|null>(null);
 const put=(p:Partial<SemanaDados>)=>set(v=>({...v,...p}));
 const add=()=>{if(!title.trim()||url&&!linkOficialValido(url)){setMsg('Informe um título e, se houver, um link oficial.');return}const study=section===secoes[5]&&/sentinela/i.test(title);const id=editing||(study?'estudo-sentinela':/joias/i.test(title)?'joias':uid());const field=section===secoes[5]?'fimSemana':'meioSemana';const p:Parte={id,secao:section,titulo:title.trim(),contexto:context.trim(),tempo:tempo.trim(),comentavel:!/^cântico/i.test(title),modo:id==='joias'?'joias':'comentario',fonteUrl:url||undefined};
 const other=field==='fimSemana'?'meioSemana':'fimSemana'; const existing=s[field].findIndex(x=>x.id===id); const rows=existing>=0?s[field].map(x=>x.id===id?{...x,...p}:x):[...s[field],p];put({[field]:rows,[other]:s[other].filter(x=>x.id!==id)});setEditing(null);setTitle('');setContext('');setTempo('');setUrl('');setMsg('Parte adicionada. Confirme e salve a programação.')};
 return <Card title="Cadastrar programação" description="Consulte a fonte oficial ou compartilhe referências do JW Library. Registre apenas títulos, datas e suas próprias anotações.">
 <OfficialLink url={s.fonteUrl} label="Consultar programação oficial"/>
 <Field label="Link oficial da semana" value={s.fonteUrl} onChange={fonteUrl=>put({fonteUrl})}/>
 <Field label="Data(s) da reunião" value={s.datas||''} onChange={datas=>put({datas})} placeholder="Ex.: terça 19h e domingo 9h"/>
 <Field label="Leitura bíblica da semana" value={s.leitura} onChange={leitura=>put({leitura})}/>
 <Field label="Texto temático (referência)" value={s.textoTema||''} onChange={textoTema=>put({textoTema})}/>
 <Field label="Anotações pessoais da semana" value={s.notas||''} onChange={notas=>put({notas})} multi/>
 <Choice label="Seção" options={secoes} value={section} onChange={setSection}/>
 <Field label="Título da parte ou cântico" value={title} onChange={setTitle}/>
 <Field label="Duração" value={tempo} onChange={setTempo}/>
 <Field label="Pergunta ou suas anotações" value={context} onChange={setContext} multi/>
 <Field label="Link da parte (opcional)" value={url} onChange={setUrl}/>
 <Btn secondary run={add}>{editing?'Salvar alterações da parte':'Adicionar parte'}</Btn>
 <div className="my-3 space-y-2">{[...s.meioSemana,...s.fimSemana].map(p=><div key={p.id} className="flex justify-between gap-2 text-sm"><span>{p.secao} · {p.titulo}</span><div className="flex gap-2"><button className="text-roxo" onClick={()=>{setEditing(p.id);setSection(secoes.includes(p.secao)?p.secao:secoes[5]);setTitle(p.titulo);setContext(p.contexto);setTempo(p.tempo||'');setUrl(p.fonteUrl||'');setMsg('Edite os campos acima e salve as alterações.')}}>Editar</button><button className="text-red-600" onClick={()=>{if(confirm('Remover esta parte da programação?'))put({meioSemana:s.meioSemana.filter(x=>x.id!==p.id),fimSemana:s.fimSemana.filter(x=>x.id!==p.id)})}}>Remover</button></div></div>)}</div>
 <label className="flex gap-2 text-sm mb-3"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> Conferi a programação na fonte oficial</label>
 <Btn run={()=>{try{if(confirmed&&!s.meioSemana.length&&!s.fimSemana.length)throw new Error('Adicione ao menos uma parte antes de confirmar.');const v={...s,confirmada:confirmed,buscadaEm:now(),origem:'manual' as const};salvarSemanaCache(v);onSave(v);setMsg('Programação salva neste aparelho.')}catch(e){setMsg(err(e))}}}>Salvar programação</Btn><Message text={msg}/>
 </Card>
}
export function ArticleEditor({url,initial,onSave}:{url:string,initial?:ArtigoEstudo|null,onSave:(s:ArtigoEstudo)=>void}){
 const [title,setTitle]=useState(initial?.titulo||''); const [theme,setTheme]=useState(initial?.textoTema||'');const [groups,setGroups]=useState<GrupoEstudo[]>(initial?.grupos||[]);const [number,setNumber]=useState('');const [question,setQuestion]=useState('');const [note,setNote]=useState('');const [refs,setRefs]=useState('');const [msg,setMsg]=useState('');
 return <Card title="Preparar parágrafos" description="Abra o artigo no JW Library ou site oficial. Cadastre sua pergunta e anotações/trecho selecionado que tem direito a usar. Nenhuma publicação será baixada.">
 <OfficialLink url={url} label="Abrir artigo oficial"/><Field label="Título do estudo" value={title} onChange={setTitle}/><Field label="Texto temático (referência)" value={theme} onChange={setTheme}/>
 <Field label="Número do parágrafo (ex.: 1-2)" value={number} onChange={setNumber}/><Field label="Pergunta do estudo" multi value={question} onChange={setQuestion}/><Field label="Anotação ou trecho selecionado" multi value={note} onChange={setNote}/><Field label="Referências bíblicas que você conferiu" value={refs} onChange={setRefs}/>
 <Btn secondary run={()=>{const nums=(number.match(/\d+/g)||[]).map(Number).filter(n=>n>0&&n<1000);if(!nums.length||!question.trim()){setMsg('Informe o número e a pergunta.');return}const id='par-'+nums.join('-');setGroups(g=>[...g.filter(x=>x.id!==id),{id,numeros:nums,pergunta:question.trim(),paragrafos:[{numero:nums[0],texto:note.trim(),referencias:refs.split(';').map(x=>x.trim()).filter(Boolean)}]}].sort((a,b)=>a.numeros[0]-b.numeros[0]));setNumber('');setQuestion('');setNote('');setRefs('');setMsg('Parágrafo cadastrado.')}}>Adicionar parágrafo</Btn>
 <div className="my-3 space-y-2">{groups.map(g=><div key={g.id} className="flex justify-between text-sm gap-2"><span>{g.numeros.join('-')} · {g.pergunta}</span><button onClick={()=>{if(confirm('Remover parágrafo?'))setGroups(x=>x.filter(p=>p.id!==g.id))}} className="text-red-600">Remover</button></div>)}</div>
 <Btn run={()=>{try{if(!title.trim()||!groups.length)throw new Error('Informe título e pelo menos um parágrafo.');const a:ArtigoEstudo={titulo:title.trim(),textoTema:theme,grupos:groups,quadros:[],notas:[],url,buscadoEm:now(),origem:'manual'};salvarArtigoManual(a);onSave(a);setMsg('Estudo salvo.')}catch(e){setMsg(err(e))}}}>Salvar estudo</Btn><Message text={msg}/></Card>
}
