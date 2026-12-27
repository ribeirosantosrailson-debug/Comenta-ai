import { Capacitor, registerPlugin } from '@capacitor/core';

/**
 * Voz do Comenta Aí: ditado, leitura em voz alta e gravação de treino.
 *
 * No Android usa o plugin nativo Voz (VozPlugin.java — SpeechRecognizer,
 * TextToSpeech e MediaRecorder do próprio aparelho; a permissão de
 * microfone só é pedida ao ditar/gravar). Na web (preview), usa o que o
 * navegador tiver de verdade — speechSynthesis para ler, reconhecimento
 * do navegador e MediaRecorder quando existirem — e rejeita com
 * mensagem honesta em pt-BR quando não der. Nenhum áudio é enviado
 * para servidor por este módulo.
 *
 * Erros rejeitam com Error cuja mensagem já está em pt-BR para mostrar
 * ao usuário.
 */

interface VozNativePlugin {
  reconhecer(options: { idioma: string }): Promise<{ texto: string }>;
  falar(options: { texto: string }): Promise<{ ok: boolean }>;
  pararFala(): Promise<{ ok: boolean }>;
  iniciarGravacao(): Promise<{ ok: boolean }>;
  pararGravacao(): Promise<{ duracaoSegundos: number; caminho: string }>;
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
  /** Android: caminho do arquivo .m4a no cache. Web: URL blob: da gravação. */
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
export async function reconhecerFala(idioma = 'pt-BR'): Promise<string> {
  if (nativo()) {
    const { texto } = await Voz.reconhecer({ idioma });
    return texto;
  }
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
  pedacosWeb = [];
  gravadorWeb = new MediaRecorder(fluxoWeb);
  gravadorWeb.ondataavailable = (evento) => {
    if (evento.data.size > 0) pedacosWeb.push(evento.data);
  };
  gravadorWeb.start();
  inicioGravacaoWeb = Date.now();
}

function pararGravacaoWeb(): Promise<GravacaoTreino> {
  const gravador = gravadorWeb;
  if (!gravador) {
    return Promise.reject(new Error('Nenhuma gravação em andamento.'));
  }
  const duracaoSegundos = Math.round(((Date.now() - inicioGravacaoWeb) / 1000) * 10) / 10;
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
      urlGravacaoWeb = URL.createObjectURL(
        new Blob(pedacosWeb, { type: gravador.mimeType || 'audio/webm' }),
      );
      resolve({ duracaoSegundos, caminho: urlGravacaoWeb });
    };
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
