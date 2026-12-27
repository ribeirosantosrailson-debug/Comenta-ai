import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidManifest, urlOtaValida } from '../src/lib/updateService.ts';
import { linkFonteOficial, abrirFonteInterna } from '../src/lib/shareInbox.ts';

const apk = 'https://koxaensqziukcgisreoy.supabase.co/storage/v1/object/public/app-releases/comenta-ai/comenta-ai-1.3.0.apk';
const m = {versionName:'1.3.0',versionCode:6,apkUrl:apk,sha256:'a'.repeat(64)};
test('OTA valida hash, canal e versão',()=>{
  assert.equal(isValidManifest(m),true);
  for(const ruim of [
    {...m,sha256:''},{...m,sha256:'g'.repeat(64)},{...m,versionCode:0},{...m,versionCode:6.5},
    {...m,minVersionCode:7},{...m,apkUrl:apk.replace('https:','http:')},
    {...m,apkUrl:apk.replace('koxaensqziukcgisreoy.supabase.co','evil.example')},
    {...m,apkUrl:apk.replace('/comenta-ai/','/')},{...m,apkUrl:apk+'?redirect=other'}
  ])assert.equal(isValidManifest(ruim),false);
  assert.equal(urlOtaValida(apk.replace('https://','https://evil@')),false);
});
test('fonte só aceita domínio oficial HTTPS',()=>{
 for(const ok of ['https://jw.org/pt/','https://www.jw.org/pt/','https://wol.jw.org/pt/','https://wol.jw.org/pt/wol/meetings/r5/lp-t/2026/52'])assert.equal(linkFonteOficial(ok),true);
 for(const ruim of ['http://jw.org/','https://jw.org.evil.example/','https://jw.org@evil.example/','https://jw.org:8080/','jwlibrary://unknown','file:///sdcard/documento.html','javascript:alert(1)','https://wol.jw.org.evil.example/pt/'])assert.equal(linkFonteOficial(ruim),false);
});

test('visor web abre endereço original, sem simular visor Android',async()=>{
  const anterior=globalThis.window;
  const abertos=[];
  globalThis.window={open:(...args)=>abertos.push(args)};
  try{
    const reuniao='https://wol.jw.org/pt/wol/meetings/r5/lp-t/2026/52';
    assert.equal(await abrirFonteInterna(reuniao),'navegador');
    assert.deepEqual(abertos,[[reuniao,'_blank','noopener,noreferrer']]);
    await assert.rejects(abrirFonteInterna('https://wol.jw.org.evil.example/'));
    assert.equal(abertos.length,1);
  }finally{
    if(anterior===undefined)delete globalThis.window;
    else globalThis.window=anterior;
  }
});
