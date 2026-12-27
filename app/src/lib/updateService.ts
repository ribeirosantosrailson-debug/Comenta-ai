import { Capacitor, registerPlugin } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';

/**
 * Atualização OTA do Comenta Aí (fora da Play Store), mesmo desenho
 * comprovado do Achou Oferta.
 *
 * Cada versão nova publica o APK e um version.json na pasta pública
 * comenta-ai/ do bucket app-releases (hospedagem gratuita). O app só
 * LÊ esses arquivos públicos: banco continua 100% local, nenhuma
 * chave nem dado do usuário vai para lá. Ao abrir, o app lê o
 * version.json; se o versionCode de lá for maior que o instalado, a
 * tela de aviso (components/UpdatePrompt.tsx) oferece a atualização.
 * Download e instalação são do plugin nativo AppUpdater
 * (android/.../AppUpdaterPlugin.java), com conferência de SHA-256
 * antes de abrir o instalador do Android.
 *
 * Publicar uma versão nova: ver ~/workspace/comenta-ai/docs/ATUALIZACAO-OTA.md.
 */

export interface UpdateManifest {
  versionCode: number;
  versionName: string;
  apkUrl: string;
  sha256: string;
  notes?: string;
  /** Abaixo deste versionCode, a atualização é obrigatória (sem "Depois"). */
  minVersionCode?: number;
  publishedAt?: string;
}

export interface CurrentVersion {
  versionName: string;
  versionCode: number;
}

export type UpdateCheck =
  | { status: 'unsupported' }
  | { status: 'up-to-date'; current: CurrentVersion }
  | { status: 'available'; current: CurrentVersion; manifest: UpdateManifest; forced: boolean }
  | { status: 'error'; message: string };

interface AppUpdaterNativePlugin {
  canInstall(): Promise<{ canInstall: boolean }>;
  requestInstallPermission(): Promise<void>;
  downloadAndInstall(options: {
    url: string;
    sha256: string;
    versionCode: number;
    fileName?: string;
  }): Promise<{ installerLaunched: boolean }>;
  addListener(
    eventName: 'downloadProgress',
    listener: (event: { percent: number; downloadedBytes: number; totalBytes: number }) => void,
  ): Promise<{ remove: () => Promise<void> }>;
}

const AppUpdater = registerPlugin<AppUpdaterNativePlugin>('AppUpdater');

export const VERSION_JSON_URL =
  'https://koxaensqziukcgisreoy.supabase.co/storage/v1/object/public/app-releases/comenta-ai/version.json';

/** Versão mostrada fora do Android (preview web). Manter em sincronia com o build.gradle. */
export const FALLBACK_VERSION_NAME = '1.3.0';

const DISMISSED_KEY = 'comenta-ai:update-dismissed-version-code';

/** Evento interno: Ajustes pede para abrir a tela de atualização. */
export const OPEN_UPDATE_EVENT = 'comenta-ai:open-update';

export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform();
}

export async function getCurrentVersion(): Promise<CurrentVersion | null> {
  if (!isNativeApp()) return null;
  try {
    const info = await CapacitorApp.getInfo();
    const versionCode = Number.parseInt(info.build, 10);
    if (!Number.isFinite(versionCode)) return null;
    return { versionName: info.version, versionCode };
  } catch {
    return null;
  }
}

export function urlOtaValida(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' &&
      url.hostname === 'koxaensqziukcgisreoy.supabase.co' &&
      !url.port && !url.username && !url.password && !url.search && !url.hash &&
      /^\/storage\/v1\/object\/public\/app-releases\/comenta-ai\/comenta-ai-[A-Za-z0-9][A-Za-z0-9._-]*\.apk$/.test(url.pathname) &&
      !url.pathname.includes('..');
  } catch { return false; }
}

export function isValidManifest(value: unknown): value is UpdateManifest {
  if (typeof value !== 'object' || value === null) return false;
  const m = value as Record<string, unknown>;
  return (
    Number.isSafeInteger(m.versionCode) && Number(m.versionCode) > 0 &&
    Number(m.versionCode) <= 2100000000 &&
    typeof m.versionName === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(m.versionName) &&
    urlOtaValida(m.apkUrl) &&
    typeof m.sha256 === 'string' && /^[a-fA-F0-9]{64}$/.test(m.sha256) &&
    (m.notes === undefined || typeof m.notes === 'string') &&
    (m.minVersionCode === undefined || (Number.isSafeInteger(m.minVersionCode) &&
      Number(m.minVersionCode) > 0 && Number(m.minVersionCode) <= Number(m.versionCode)))
  );
}

export async function checkForUpdate(): Promise<UpdateCheck> {
  const current = await getCurrentVersion();
  if (!current) return { status: 'unsupported' };
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(`${VERSION_JSON_URL}?t=${Date.now()}`, {
      cache: 'no-store',
      redirect: 'error',
      signal: controller.signal,
    });
    if (response.redirected || (response.url && new URL(response.url).origin + new URL(response.url).pathname !== VERSION_JSON_URL)) {
      return { status: 'error', message: 'O endereço de atualização não é autorizado.' };
    }
    if (!response.ok) {
      return { status: 'error', message: `Servidor respondeu ${response.status}.` };
    }
    const manifest: unknown = await response.json();
    if (!isValidManifest(manifest)) {
      return { status: 'error', message: 'Arquivo de versão inválido.' };
    }
    if (manifest.versionCode <= current.versionCode) {
      return { status: 'up-to-date', current };
    }
    const forced =
      typeof manifest.minVersionCode === 'number' &&
      current.versionCode < manifest.minVersionCode;
    return { status: 'available', current, manifest, forced };
  } catch {
    return { status: 'error', message: 'Sem conexão para verificar a atualização.' };
  } finally {
    window.clearTimeout(timeout);
  }
}

export async function canInstallUpdates(): Promise<boolean> {
  if (!isNativeApp()) return false;
  try {
    const { canInstall } = await AppUpdater.canInstall();
    return canInstall;
  } catch {
    return false;
  }
}

export async function requestInstallPermission(): Promise<void> {
  await AppUpdater.requestInstallPermission();
}

/**
 * Baixa o APK da nova versão (com progresso de 0 a 100) e abre o
 * instalador do Android. Rejeita com Error cuja mensagem já está em
 * português para mostrar ao usuário; `code` distingue a permissão.
 */
export async function downloadAndInstallUpdate(
  manifest: UpdateManifest,
  onProgress: (percent: number) => void,
): Promise<void> {
  if (!isValidManifest(manifest)) throw Error('Arquivo de versão inválido ou sem SHA-256.');
  const handle = await AppUpdater.addListener('downloadProgress', (event) => {
    onProgress(Math.max(0, Math.min(100, event.percent)));
  });
  try {
    await AppUpdater.downloadAndInstall({
      url: manifest.apkUrl,
      sha256: manifest.sha256,
      versionCode: manifest.versionCode,
      fileName: `comenta-ai-${manifest.versionName}.apk`,
    });
  } finally {
    await handle.remove().catch(() => undefined);
  }
}

export function isUpdateDismissed(versionCode: number): boolean {
  try {
    return window.localStorage.getItem(DISMISSED_KEY) === String(versionCode);
  } catch {
    return false;
  }
}

export function dismissUpdate(versionCode: number): void {
  try {
    window.localStorage.setItem(DISMISSED_KEY, String(versionCode));
  } catch {
    /* sem armazenamento: o aviso volta na próxima abertura */
  }
}

/** Pede para a tela de atualização abrir (usado pelo botão dos Ajustes). */
export function requestUpdatePrompt(manifest: UpdateManifest, forced: boolean): void {
  window.dispatchEvent(
    new CustomEvent(OPEN_UPDATE_EVENT, { detail: { manifest, forced } }),
  );
}
