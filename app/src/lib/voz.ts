import { Capacitor, registerPlugin } from '@capacitor/core';

/**
 * Voz do Comenta Aí: ditado, leitura em voz alta e gravação de treino.
 *
 * No Android usa o plugin nativo Voz (VozPlugin.java — SpeechRecognizer,
 * TextToSpeech e MediaRecorder do próprio aparelho; a permissão de
 * microfone só é pedida ao ditar/gravar). Na web (preview), usa o que o
 * navegador tiver de verdade — speechSynthesis para ler, reconhecimento
 * do navegador e MediaRecorder quando existirem — e rejeita com
 * mensagem honesta em pt-BR quando não der. As gravações são locais; o serviço
 * padrão de ditado pode usar rede. Reconhecimento somente local é opção nativa.
 *
 * Erros rejeitam com Error cuja mensagem já está em pt-BR para mostrar
 * ao usuário.
 */

interface VozNativePlugin {
  reconhecer(options: { idioma: string; somenteLocal?: boolean }): Promise<{ texto: string }>;
  falar(options: { texto: string }): Promise<{ ok: boolean }>;
  pararFala(): Promise<{ ok: boolean }>;
  iniciarGravacao(): Promise<{ ok: boolean }>;
  pararGravacao(): Promise<{ duracaoSegundos: number; caminho: string }>;
  pausarGravacao():Promise<void>;
  continuarGravacao():Promise<void>;
  apagarGravacao():Promise<void>;
  obterAudioGravado():Promise<{base64:string;mimeType:string}>;
  reproduzirGravacao(): Promise<{ ok: boolean }>;
  pararReproducao(): Promise<{ ok: boolean }>;
  estado(): Promise<{
    reconhecimentoDisponivel: boolean;
    ttsDisponivel: boolean;
  }>;
}

const Voz = registerPlugin<VozNativePlugin>('Voz');

function nativo(): boolean {
  return Capacitor.isNativePlatform();
}

export interface EstadoVoz {
  reconhecimentoDisponivel: boolean;
  ttsDisponivel: boolean;
}

export interface GravacaoTreino {
  duracaoSegundos: number;
  /** Android: caminho do arquivo .aac no cache. Web: URL blob: da gravação. */
  caminho: string;
}

/** O que este aparelho/navegador realmente consegue fazer de voz. */
export async function estadoVoz(): Promise<EstadoVoz> {
  if (nativo()) return Voz.estado();
  return {
    reconhecimentoDisponivel: construtorReconhecimentoWeb() !== null,
    ttsDisponivel: 'speechSynthesis' in window,
  };
}

/**
 * Ditado: ouve a pessoa falar e devolve o texto reconhecido.
 * Rejeita em pt-BR se não houver permissão, serviço de voz, rede
 * (quando o aparelho exige) ou se nada for ouvido.
 */
export async function reconhecerFala(idioma = 'pt-BR', somenteLocal = false): Promise<string> {
  if (nativo()) {
    const { texto } = await Voz.reconhecer({ idioma, somenteLocal });
    return texto;
  }
  if (somenteLocal) throw Error("Reconhecimento local não confirmado neste navegador.");
  return reconhecerFalaWeb(idioma);
}

/**
 * Lê o texto em voz alta em pt-BR. Resolve ao enfileirar a leitura
 * (não espera terminar); use pararFala() para interromper.
 */
export async function falarTexto(texto: string): Promise<void> {
  if (!texto.trim()) {
    throw new Error('Não há texto para ler em voz alta.');
  }
  if (nativo()) {
    await Voz.falar({ texto });
    return;
  }
  falarTextoWeb(texto);
}

export async function pararFala(): Promise<void> {
  if (nativo()) {
    await Voz.pararFala();
    return;
  }
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
}

/** Começa a gravação de treino (pede o microfone só agora). */
export async function iniciarGravacao(): Promise<void> {
  if (nativo()) {
    await Voz.iniciarGravacao();
    return;
  }
  await iniciarGravacaoWeb();
}

/** Termina a gravação e devolve duração e caminho/URL do áudio. */
export async function pararGravacao(): Promise<GravacaoTreino> {
  if (nativo()) return Voz.pararGravacao();
  return pararGravacaoWeb();
}

export async function pausarGravacao():Promise<void> {
  if (nativo()) return Voz.pausarGravacao();
  if (!gravadorWeb || gravadorWeb.state !== 'recording') throw Error('Nenhuma gravação ativa para pausar.');
  gravadorWeb.pause();
  pausaInicioWeb=performance.now();
}

export async function continuarGravacao():Promise<void> {
  if (nativo()) return Voz.continuarGravacao();
  if (!gravadorWeb || gravadorWeb.state !== 'paused') throw Error('Nenhuma gravação pausada.');
  gravadorWeb.resume();
  totalPausasWeb += performance.now() - pausaInicioWeb;
  pausaInicioWeb=0;
}

/** Remove a gravação temporária; não mantém arquivos de treino sem consentimento. */
export async function apagarGravacao():Promise<void> {
  if(nativo()) return Voz.apagarGravacao();
  pararReproducaoWeb();
  if(gravadorWeb) {
    const recorder=gravadorWeb;
    gravadorWeb=null;
    recorder.ondataavailable=null;
    recorder.onstop=null;
    if(recorder.state!=='inactive') recorder.stop();
  }
  fluxoWeb?.getTracks().forEach(t=>t.stop()); fluxoWeb=null;
  pedacosWeb=[];
  if (urlGravacaoWeb) URL.revokeObjectURL(urlGravacaoWeb);
  urlGravacaoWeb=null; blobGravacaoWeb=null;
}

/** Lê localmente os bytes do último treino; enviar a IA exige consentimento separado. */
export async function obterAudioGravado():Promise<{base64:string;mimeType:string}> {
  if(nativo()) return Voz.obterAudioGravado();
  const original=blobGravacaoWeb;
  if(!original || !original.size || original.size>5*1024*1024) throw Error('Gravação ausente, inválida ou grande demais para transcrição.');
  // Gemini documenta WAV; o MediaRecorder web costuma usar WebM/Opus.
  // Decodificamos localmente e fazemos WAV mono PCM16 a 16 kHz, sem upload.
  let blob:Blob;
  try {
    const buffer=await original.arrayBuffer();
    const ctx=new AudioContext();
    let decoded:AudioBuffer;
    try {decoded=await ctx.decodeAudioData(buffer);} finally {await ctx.close();}
    const length=Math.ceil(decoded.duration*16000);
    if(length*2+44>5*1024*1024) throw Error('Gravação grande demais.');
    const off=new OfflineAudioContext(1,length,16000);
    const source=off.createBufferSource();source.buffer=decoded;source.connect(off.destination);source.start();
    const samples=(await off.startRendering()).getChannelData(0);
    const data=new ArrayBuffer(44+samples.length*2);
    const v=new DataView(data);
    function ascii(i:number,t:string){for(let j=0;j<t.length;j++)v.setUint8(i+j,t.charCodeAt(j));}
    ascii(0,'RIFF');v.setUint32(4,data.byteLength-8,true);ascii(8,'WAVE');ascii(12,'fmt ');
    v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,16000,true);
    v.setUint32(28,32000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);ascii(36,'data');
    v.setUint32(40,samples.length*2,true);
    for(let i=0;i<samples.length;i++){const x=Math.max(-1,Math.min(1,samples[i]));v.setInt16(44+2*i,Math.round(x*(x<0?32768:32767)),true);}
    blob=new Blob([data],{type:'audio/wav'});
  } catch {throw Error('Não foi possível preparar esta gravação para transcrição. Grave um trecho menor ou digite a transcrição.');}
  const base64=await new Promise<string>((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result).split(',')[1]??'');
    reader.onerror=()=>reject(Error('Não foi possível ler a gravação.'));
    reader.readAsDataURL(blob);
  });
  return {base64,mimeType:blob.type.split(';')[0]||'audio/webm'};
}

/** Ouve a última gravação. Resolve quando a reprodução terminar. */
export async function reproduzirGravacao(): Promise<void> {
  if (nativo()) {
    await Voz.reproduzirGravacao();
    return;
  }
  await reproduzirGravacaoWeb();
}

export async function pararReproducao(): Promise<void> {
  if (nativo()) {
    await Voz.pararReproducao();
    return;
  }
  pararReproducaoWeb();
}

// ====================================================================
// Fallback web (preview no navegador) — só o que existir de verdade
// ====================================================================

interface ResultadoReconhecimentoWeb {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

interface ReconhecimentoWeb {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((evento: ResultadoReconhecimentoWeb) => void) | null;
  onerror: ((evento: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

type ConstrutorReconhecimentoWeb = new () => ReconhecimentoWeb;

function construtorReconhecimentoWeb(): ConstrutorReconhecimentoWeb | null {
  const janela = window as unknown as Record<string, unknown>;
  const ctor = janela.SpeechRecognition ?? janela.webkitSpeechRecognition;
  return typeof ctor === 'function'
    ? (ctor as ConstrutorReconhecimentoWeb)
    : null;
}

function reconhecerFalaWeb(idioma: string): Promise<string> {
  const Ctor = construtorReconhecimentoWeb();
  if (!Ctor) {
    return Promise.reject(
      new Error(
        'O ditado por voz só funciona no aparelho Android neste app. ' +
          'Aqui no navegador, digite o texto.',
      ),
    );
  }
  return new Promise<string>((resolve, reject) => {
    const reconhecimento = new Ctor();
    reconhecimento.lang = idioma;
    reconhecimento.interimResults = false;
    reconhecimento.maxAlternatives = 1;
    let terminou = false;
    reconhecimento.onresult = (evento) => {
      terminou = true;
      const texto = evento.results[0]?.[0]?.transcript?.trim() ?? '';
      if (texto) resolve(texto);
      else reject(new Error('Não ouvi nada. Toque no microfone e fale de novo.'));
    };
    reconhecimento.onerror = (evento) => {
      terminou = true;
      if (evento.error === 'not-allowed' || evento.error === 'service-not-allowed') {
        reject(
          new Error(
            'Sem permissão de microfone não dá para ditar. ' +
              'Libere o microfone para este site no navegador.',
          ),
        );
      } else if (evento.error === 'network') {
        reject(new Error('O ditado precisa de internet e a conexão falhou.'));
      } else if (evento.error === 'no-speech') {
        reject(new Error('Não ouvi nada. Toque no microfone e fale de novo.'));
      } else {
        reject(new Error('O serviço de voz do navegador falhou. Tente de novo.'));
      }
    };
    reconhecimento.onend = () => {
      if (!terminou) {
        reject(new Error('Não ouvi nada. Toque no microfone e fale de novo.'));
      }
    };
    reconhecimento.start();
  });
}

function falarTextoWeb(texto: string): void {
  if (!('speechSynthesis' in window)) {
    throw new Error('A leitura em voz alta não está disponível neste navegador.');
  }
  const fala = new SpeechSynthesisUtterance(texto);
  fala.lang = 'pt-BR';
  const vozPt = window.speechSynthesis
    .getVoices()
    .find((voz) => voz.lang.toLowerCase().startsWith('pt'));
  if (vozPt) fala.voice = vozPt;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(fala);
}

// Gravação web: MediaRecorder do navegador, guardada como blob local.
let gravadorWeb: MediaRecorder | null = null;
let pedacosWeb: Blob[] = [];
let fluxoWeb: MediaStream | null = null;
let inicioGravacaoWeb = 0;
let pausaInicioWeb=0;
let totalPausasWeb=0;
let blobGravacaoWeb:Blob|null=null;
let urlGravacaoWeb: string | null = null;
let audioWeb: HTMLAudioElement | null = null;
let resolverReproducaoWeb: (() => void) | null = null;

async function iniciarGravacaoWeb(): Promise<void> {
  if (gravadorWeb) {
    throw new Error('Já existe uma gravação em andamento.');
  }
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    throw new Error(
      'A gravação de treino só funciona no aparelho Android neste app.',
    );
  }
  try {
    fluxoWeb = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    throw new Error(
      'Sem permissão de microfone não dá para gravar. ' +
        'Libere o microfone para este site no navegador.',
    );
  }
  pararReproducaoWeb();
  if(urlGravacaoWeb) URL.revokeObjectURL(urlGravacaoWeb);
  urlGravacaoWeb=null; blobGravacaoWeb=null;
  pedacosWeb = [];
  gravadorWeb = new MediaRecorder(fluxoWeb);
  gravadorWeb.ondataavailable = (evento) => {
    if (evento.data.size > 0) pedacosWeb.push(evento.data);
  };
  gravadorWeb.start();
  inicioGravacaoWeb = performance.now();
  pausaInicioWeb=0;totalPausasWeb=0;
}

function pararGravacaoWeb(): Promise<GravacaoTreino> {
  const gravador = gravadorWeb;
  if (!gravador) {
    return Promise.reject(new Error('Nenhuma gravação em andamento.'));
  }
  const duracaoSegundos = Math.round(((Math.max(0,(pausaInicioWeb || performance.now()) - inicioGravacaoWeb - totalPausasWeb)) / 1000) * 10) / 10;
  return new Promise<GravacaoTreino>((resolve, reject) => {
    gravador.onstop = () => {
      fluxoWeb?.getTracks().forEach((faixa) => faixa.stop());
      fluxoWeb = null;
      gravadorWeb = null;
      if (pedacosWeb.length === 0) {
        reject(
          new Error(
            'A gravação foi curta demais. Grave de novo, ' +
              'falando por pelo menos alguns segundos.',
          ),
        );
        return;
      }
      if (urlGravacaoWeb) URL.revokeObjectURL(urlGravacaoWeb);
      blobGravacaoWeb = new Blob(pedacosWeb, { type: gravador.mimeType || 'audio/webm' });
      pedacosWeb=[];
      urlGravacaoWeb = URL.createObjectURL(blobGravacaoWeb);
      resolve({ duracaoSegundos, caminho: urlGravacaoWeb });
    };
    gravador.onerror=()=>{fluxoWeb?.getTracks().forEach(t=>t.stop());fluxoWeb=null;gravadorWeb=null;pedacosWeb=[];reject(Error("Não consegui finalizar a gravação."));};
    gravador.stop();
  });
}

function reproduzirGravacaoWeb(): Promise<void> {
  if (!urlGravacaoWeb) {
    return Promise.reject(
      new Error('Ainda não há gravação para ouvir. Grave primeiro.'),
    );
  }
  pararReproducaoWeb();
  return new Promise<void>((resolve, reject) => {
    const audio = new Audio(urlGravacaoWeb as string);
    audioWeb = audio;
    resolverReproducaoWeb = resolve;
    audio.onended = () => {
      audioWeb = null;
      resolverReproducaoWeb = null;
      resolve();
    };
    audio.onerror = () => {
      audioWeb = null;
      resolverReproducaoWeb = null;
      reject(new Error('Não consegui reproduzir a gravação neste navegador.'));
    };
    audio.play().catch(() => {
      audioWeb = null;
      resolverReproducaoWeb = null;
      reject(new Error('Não consegui reproduzir a gravação neste navegador.'));
    });
  });
}

function pararReproducaoWeb(): void {
  if (audioWeb) {
    audioWeb.pause();
    audioWeb = null;
  }
  if (resolverReproducaoWeb) {
    const resolver = resolverReproducaoWeb;
    resolverReproducaoWeb = null;
    resolver();
  }
}
