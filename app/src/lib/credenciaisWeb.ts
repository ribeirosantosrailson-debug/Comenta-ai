// Cofre web: AES-GCM com chave WebCrypto não exportável, mantida pelo IndexedDB.
// Protege contra armazenamento em texto simples, não contra código malicioso
// executando no mesmo origin. O Android usa Keystore nativo separadamente.
const DB='comenta-ai-cofre-web-v1';
const STORE='cofre';
type Cifrado={iv:Uint8Array<ArrayBuffer>;dados:ArrayBuffer};
function abrir():Promise<IDBDatabase> {
  if (!globalThis.crypto?.subtle || !globalThis.indexedDB)
    return Promise.reject(Error('Cofre local indisponível. Abra o aplicativo em uma origem HTTPS confiável.'));
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open(DB,1);
    req.onupgradeneeded=()=>req.result.createObjectStore(STORE);
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(Error('Não foi possível acessar o cofre deste navegador.'));
    req.onblocked=()=>reject(Error('Feche outras abas do aplicativo e tente novamente.'));
  });
}
function ler<T>(db:IDBDatabase,id:string):Promise<T|undefined>{
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(STORE,'readonly');
    const req=tx.objectStore(STORE).get(id);
    req.onsuccess=()=>resolve(req.result as T|undefined);
    req.onerror=()=>reject(Error('Não foi possível ler o cofre.'));
    tx.onabort=()=>reject(Error('Leitura do cofre interrompida.'));
  });
}
function gravar(db:IDBDatabase,id:string,valor:unknown,novo=false):Promise<void>{
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(STORE,'readwrite');
    const store=tx.objectStore(STORE);
    if(novo)store.add(valor,id);else store.put(valor,id);
    tx.oncomplete=()=>resolve();
    tx.onabort=()=>reject(Error('Não foi possível salvar no cofre.'));
    tx.onerror=()=>reject(Error('Não foi possível salvar no cofre.'));
  });
}
async function lerChave(db:IDBDatabase):Promise<CryptoKey>{
  const encontrada=await ler<CryptoKey>(db,'key');
  if(encontrada)return encontrada;
  // add (em vez de put) evita sobrescrever a chave criada por outra aba.
  const criada=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  try{await gravar(db,'key',criada,true);return criada;}
  catch{const concorrente=await ler<CryptoKey>(db,'key');if(concorrente)return concorrente;throw Error('Cofre indisponível.');}
}
export async function lerCofreWeb():Promise<string|null>{
  const db=await abrir();
  try{
    const c=await ler<Cifrado>(db,'sealed');
    if(!c)return null;
    const key=await ler<CryptoKey>(db,'key');
    if(!key)throw Error('Chave do cofre indisponível.');
    const dec=await crypto.subtle.decrypt({name:'AES-GCM',iv:c.iv},key,c.dados);
    return new TextDecoder().decode(dec);
  }finally{db.close();}
}
export async function gravarCofreWeb(texto:string):Promise<void>{
  const db=await abrir();
  try{
    const key=await lerChave(db);
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const dados=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(texto));
    await gravar(db,'sealed',{iv,dados});
  }finally{db.close();}
}
