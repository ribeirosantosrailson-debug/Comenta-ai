import { Capacitor, registerPlugin } from '@capacitor/core';

/**
 * Lembretes de reunião do Comenta Aí.
 *
 * No Android usa o plugin nativo Lembretes (LembretesPlugin.java +
 * LembreteReceiver/BootReceiver): um alarme semanal por dia escolhido
 * (AlarmManager inexacto — pode atrasar alguns minutos em economia de
 * bateria; não pedimos alarme exato), notificação no canal próprio
 * "lembretes" e reagendamento após reiniciar o aparelho. A permissão
 * de notificações só é pedida quando a pessoa ativa os lembretes.
 *
 * Na web (preview) não há como agendar de verdade: agendarLembretes
 * rejeita com mensagem honesta em pt-BR em vez de fingir que agendou.
 */

export interface ConfiguracaoLembretes {
  ativo: boolean;
  /** Dias da semana: 1 = segunda ... 7 = domingo. */
  dias: number[];
  /** 0–23 */
  hora: number;
  /** 0–59 */
  minuto: number;
  titulo: string;
  texto: string;
}

export interface EstadoLembretes {
  permissaoNotificacoes: boolean;
  /** Quantos dias têm lembrete agendado (0 se desativado). */
  agendados: number;
}

interface LembretesNativePlugin {
  agendar(options: ConfiguracaoLembretes): Promise<{
    ok: boolean;
    agendados: number;
  }>;
  pedirPermissaoNotificacoes(): Promise<{ concedida: boolean }>;
  estado(): Promise<EstadoLembretes>;
}

const Lembretes = registerPlugin<LembretesNativePlugin>('Lembretes');

function nativo(): boolean {
  return Capacitor.isNativePlatform();
}

/**
 * Salva e agenda os lembretes (ou cancela tudo, se ativo=false).
 * Devolve quantos dias ficaram agendados.
 */
export async function agendarLembretes(
  configuracao: ConfiguracaoLembretes,
): Promise<number> {
  if (!nativo()) {
    throw new Error(
      'Os lembretes de reunião só funcionam no aparelho Android. ' +
        'Aqui no navegador nada foi agendado.',
    );
  }
  const dias = [...new Set(configuracao.dias.filter((d) => d >= 1 && d <= 7))];
  const { agendados } = await Lembretes.agendar({ ...configuracao, dias });
  return agendados;
}

/** Cancela todos os lembretes agendados. */
export async function cancelarLembretes(): Promise<void> {
  if (!nativo()) return;
  await Lembretes.agendar({
    ativo: false,
    dias: [],
    hora: 19,
    minuto: 0,
    titulo: 'Comenta Aí',
    texto: 'Hoje tem reunião. Já preparou seu comentário?',
  });
}

/**
 * Pede a permissão de notificações (Android 13+). Chamar só quando a
 * pessoa ativar os lembretes. Devolve se ficou concedida.
 */
export async function pedirPermissaoNotificacoes(): Promise<boolean> {
  if (nativo()) {
    const { concedida } = await Lembretes.pedirPermissaoNotificacoes();
    return concedida;
  }
  if (!('Notification' in window)) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  return (await Notification.requestPermission()) === 'granted';
}

export async function estadoLembretes(): Promise<EstadoLembretes> {
  if (nativo()) return Lembretes.estado();
  return {
    permissaoNotificacoes:
      'Notification' in window && Notification.permission === 'granted',
    agendados: 0,
  };
}
