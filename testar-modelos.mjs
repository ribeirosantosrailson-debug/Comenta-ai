#!/usr/bin/env node
// Testa modelos gratuitos do OpenRouter para o Comenta Aí.
// Lê a chave já guardada no servidor (nunca imprime a chave).
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const envTexto = readFileSync(join(homedir(), 'workspace/achou-oferta/intelligence/.env'), 'utf8');
const chave = envTexto.split('\n').find(l => l.startsWith('OPENROUTER_API_KEY='))?.split('=').slice(1).join('=').trim().replace(/^["']|["']$/g, '');
if (!chave) throw new Error('OPENROUTER_API_KEY não encontrada no .env do servidor');

const API = 'https://openrouter.ai/api/v1';
async function chamar(caminho, corpo) {
  const res = await fetch(API + caminho, {
    method: corpo ? 'POST' : 'GET',
    headers: {
      Authorization: `Bearer ${chave}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'https://achouoferta.app',
      'X-Title': 'Comenta Ai - teste de modelos',
    },
    body: corpo ? JSON.stringify(corpo) : undefined,
    signal: AbortSignal.timeout(180_000),
  });
  const texto = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${texto.slice(0, 400)}`);
  return JSON.parse(texto);
}

const catalogo = (await chamar('/models')).data;
const gratuitos = catalogo
  .filter(m => m.id.endsWith(':free') || (Number(m.pricing?.prompt) === 0 && Number(m.pricing?.completion) === 0))
  .map(m => m.id)
  .sort();
console.log(`MODELOS GRATUITOS ATUAIS (${gratuitos.length}):`);
for (const id of gratuitos) console.log(' -', id);

const preferidos = [
  'google/gemma-4-31b-it:free',
  'nvidia/nemotron-3-ultra-550b-a55b:free',
  'google/gemma-4-26b-a4b-it:free',
  'meta/muse-ember-1.1:free',
  'openrouter/free',
];
const candidatos = preferidos.filter(m => gratuitos.includes(m) || m === 'openrouter/free').slice(0, 3);
console.log('\nCANDIDATOS A TESTAR:', candidatos.join(', '));

const SISTEMA = `Você ajuda uma Testemunha de Jeová a preparar comentários para as reuniões.
REGRAS OBRIGATÓRIAS, SEM EXCEÇÃO:
- Baseie-se somente nas crenças e ensinos das Testemunhas de Jeová, como apresentados em jw.org e na Biblioteca On-line da Torre de Vigia (wol.jw.org). Nunca misture ensinos de outras religiões e nunca altere uma crença.
- Use o nome Jeová para Deus. Jesus é o Filho de Deus, não Deus Todo-Poderoso; não há Trindade, alma imortal nem inferno de fogo.
- Não invente citações: só cite textos bíblicos que você conhece com certeza, indicando livro, capítulo e versículo. Não coloque entre aspas palavras que não sejam citação fiel.
- Se não tiver certeza de um ensino, diga que é preciso conferir no jw.org em vez de inventar.
- Escreva em português brasileiro simples e natural, como uma pessoa falando na reunião, em primeira pessoa.
- Nada de linguagem de outras igrejas (por exemplo: "amém, irmão", "glória a Deus", "culto", "pastor"). Use termos das Testemunhas de Jeová: reunião, congregação, irmãos, Jeová, estudo.`;

const PEDIDO = `Pergunta da reunião: "Por que podemos confiar em Jeová mesmo quando enfrentamos problemas?"
Gere 3 versões de comentário, cada uma com título:
1. CURTA (cerca de 20 segundos falando)
2. NATURAL (cerca de 40 segundos)
3. PESSOAL (cerca de 40 segundos, com aplicação pessoal genérica, sem inventar uma história específica)
No fim, liste os textos bíblicos citados.`;

for (const modelo of candidatos) {
  console.log('\n' + '='.repeat(70));
  console.log('MODELO:', modelo);
  const inicio = Date.now();
  try {
    const resp = await chamar('/chat/completions', {
      model: modelo,
      messages: [
        { role: 'system', content: SISTEMA },
        { role: 'user', content: PEDIDO },
      ],
      temperature: 0.4,
      max_tokens: 900,
    });
    console.log(`tempo: ${((Date.now() - inicio) / 1000).toFixed(1)}s | respondeu: ${resp.model} | tokens: ${resp.usage?.total_tokens}`);
    console.log(resp.choices[0].message.content.trim());
  } catch (e) {
    console.log('ERRO:', e.message);
  }
}
