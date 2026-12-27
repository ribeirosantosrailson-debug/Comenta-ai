import { abrirFonteInterna } from '../lib/shareInbox';
import { useEffect, useState, type ReactNode } from 'react';
import { ExternalLink, Loader2 } from 'lucide-react';
import { linkOficialValido } from '../lib/nucleo';
export const uid=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
export const now=()=>new Date().toISOString();
export function readLocal<T>(key:string,base:T):T { try {const v=localStorage.getItem(key);return v?JSON.parse(v) as T:base}catch{return base} }
export function writeLocal<T>(key:string,value:T){try{localStorage.setItem(key,JSON.stringify(value))}catch{throw new Error('Não foi possível salvar: armazenamento cheio ou indisponível.')}}
export function useLocal<T>(key:string,base:T){
 const [value,setValue]=useState<T>(()=>readLocal(key,base));const [error,setError]=useState('');
 function save(next:T|((old:T)=>T)){const v=typeof next==='function'?(next as (old:T)=>T)(value):next;try{writeLocal(key,v);setValue(v);setError('');return true}catch(e){setError((e as Error).message);return false}}
 useEffect(()=>{const f=()=>setValue(readLocal(key,base));window.addEventListener('comenta:restore',f);return()=>window.removeEventListener('comenta:restore',f)},[key]);
 return [value,save,error] as const;
}
export function Card({children,title,description}:{children:ReactNode,title?:string,description?:string}){return <section className="rounded-card bg-white p-4 shadow-card mb-4">{title&&<h2 className="text-base font-semibold text-tinta mb-1">{title}</h2>}{description&&<p className="text-sm text-suave mb-3">{description}</p>}{children}</section>}
export function Field({label,value,onChange,placeholder='',multi=false,type='text'}:{label:string,value:string,onChange:(v:string)=>void,placeholder?:string,multi?:boolean,type?:string}){const cls='w-full rounded-xl border border-linha bg-white px-3 py-3 text-sm text-tinta focus:ring-2 focus:ring-roxo/30';return <label className="block mb-3"><span className="block text-sm font-medium text-tinta mb-1">{label}</span>{multi?<textarea className={cls} rows={3} value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder}/>:<input className={cls} type={type} value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder}/>}</label>}
export function Choice({label,value,onChange,options}:{label:string,value:string,onChange:(v:string)=>void,options:string[]}){return <label className="block mb-3"><span className="block text-sm font-medium text-tinta mb-1">{label}</span><select className="w-full rounded-xl border border-linha bg-white px-3 py-3 text-sm text-tinta" value={value} onChange={e=>onChange(e.target.value)}>{options.map(o=><option key={o}>{o}</option>)}</select></label>}
export function Btn({children,run,secondary=false,disabled=false,busy=false}:{children:ReactNode,run:()=>void,secondary?:boolean,disabled?:boolean,busy?:boolean}){return <button type="button" disabled={disabled||busy} onClick={run} className={'min-h-12 rounded-xl px-4 py-2 text-sm font-medium inline-flex items-center justify-center gap-2 disabled:opacity-50 '+(secondary?'bg-roxo-soft text-roxo':'bg-roxo text-white')}>{busy&&<Loader2 className="girando" size={16}/>} {children}</button>}
export function Message({text}:{text:string}){return text?<p role="status" className="mt-2 text-sm text-suave whitespace-pre-wrap">{text}</p>:null}
export function OfficialLink({url,label='Abrir fonte oficial'}:{url:string,label?:string}){return linkOficialValido(url)?<a className="inline-flex items-center gap-1 py-2 text-sm font-medium text-roxo break-all" href={url} target="_blank" rel="noreferrer" onClick={e=>{e.preventDefault();void abrirFonteInterna(url).catch(()=>window.open(url,"_blank","noopener,noreferrer"))}}><ExternalLink size={15}/>{label}</a>:null}
export function Heading({title,sub}:{title:string,sub?:string}){return <div className="mb-4"><h1 className="text-2xl font-semibold text-tinta">{title}</h1>{sub&&<p className="text-sm text-suave mt-1">{sub}</p>}</div>}
export function err(e:unknown){return e instanceof Error?e.message:'Não foi possível concluir.'}
