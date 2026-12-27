import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidManifest, urlOtaValida } from '../src/lib/updateService.ts';
import { linkFonteOficial } from '../src/lib/shareInbox.ts';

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
 for(const ok of ['https://jw.org/pt/','https://www.jw.org/pt/','https://wol.jw.org/pt/'])assert.equal(linkFonteOficial(ok),true);
 for(const ruim of ['http://jw.org/','https://jw.org.evil.example/','https://jw.org@evil.example/','https://jw.org:8080/','jwlibrary://unknown'])assert.equal(linkFonteOficial(ruim),false);
});
