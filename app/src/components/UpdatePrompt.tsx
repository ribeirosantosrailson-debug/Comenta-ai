import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, RefreshCw, ShieldCheck, Sparkles, TriangleAlert } from 'lucide-react';
import {
  OPEN_UPDATE_EVENT,
  canInstallUpdates,
  checkForUpdate,
  dismissUpdate,
  downloadAndInstallUpdate,
  isNativeApp,
  isUpdateDismissed,
  requestInstallPermission,
  type UpdateManifest,
} from '../lib/updateService';

type Phase = 'hidden' | 'available' | 'permission' | 'downloading' | 'installer' | 'error';

/**
 * Tela de atualização OTA: ao abrir o app, confere se há versão nova
 * publicada e oferece a atualização sem sair do aplicativo. O botão
 * "Verificar atualizações" dos Ajustes abre esta mesma tela pelo evento
 * OPEN_UPDATE_EVENT. Visual no padrão do app (roxo e dourado, cartões, Lucide).
 */
export function UpdatePrompt() {
  const [phase, setPhase] = useState<Phase>('hidden');
  const [manifest, setManifest] = useState<UpdateManifest | null>(null);
  const [forced, setForced] = useState(false);
  const [percent, setPercent] = useState(0);
  const [errorMessage, setErrorMessage] = useState('');
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const openWith = useCallback((next: UpdateManifest, nextForced: boolean) => {
    setManifest(next);
    setForced(nextForced);
    setPercent(0);
    setErrorMessage('');
    setPhase('available');
  }, []);

  // Verificação automática ao abrir (só no Android, sem travar a abertura).
  useEffect(() => {
    if (!isNativeApp()) return;
    const timer = window.setTimeout(() => {
      void (async () => {
        const result = await checkForUpdate();
        if (result.status !== 'available') return;
        if (!result.forced && isUpdateDismissed(result.manifest.versionCode)) return;
        if (phaseRef.current === 'hidden') openWith(result.manifest, result.forced);
      })();
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [openWith]);

  // Abertura manual pelos Ajustes (ignora o "Depois" anterior).
  useEffect(() => {
    const onOpen = (event: Event) => {
      const detail = (event as CustomEvent<{ manifest: UpdateManifest; forced: boolean }>).detail;
      if (detail?.manifest) openWith(detail.manifest, detail.forced);
    };
    window.addEventListener(OPEN_UPDATE_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_UPDATE_EVENT, onOpen);
  }, [openWith]);

  const startDownload = useCallback(async () => {
    if (!manifest) return;
    setPhase('downloading');
    setPercent(0);
    setErrorMessage('');
    try {
      await downloadAndInstallUpdate(manifest, setPercent);
      // Instalador do Android aberto: se a pessoa cancelar lá, o botão
      // dos Ajustes permite tentar de novo sem o aviso reaparecer sozinho.
      if (!forced) dismissUpdate(manifest.versionCode);
      setPhase('installer');
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === 'PERMISSION') {
        setPhase('permission');
        return;
      }
      setErrorMessage(
        error instanceof Error && error.message
          ? error.message
          : 'Não foi possível baixar a atualização. Confira sua internet e tente de novo.',
      );
      setPhase('error');
    }
  }, [manifest, forced]);

  const onUpdateTap = useCallback(async () => {
    if (await canInstallUpdates()) {
      void startDownload();
    } else {
      setPhase('permission');
    }
  }, [startDownload]);

  // Depois de liberar nas configurações do Android, ao voltar para o
  // app a atualização continua sozinha.
  useEffect(() => {
    if (phase !== 'permission') return;
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      void (async () => {
        if (await canInstallUpdates()) void startDownload();
      })();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [phase, startDownload]);

  if (phase === 'hidden' || !manifest) return null;

  const closeLater = () => {
    dismissUpdate(manifest.versionCode);
    setPhase('hidden');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-roxo-deep/50 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Atualização do aplicativo"
    >
      <div className="w-full max-w-sm rounded-card bg-white p-6 shadow-card">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-roxo text-white">
            {phase === 'error' ? (
              <TriangleAlert className="h-5 w-5" aria-hidden />
            ) : phase === 'permission' ? (
              <ShieldCheck className="h-5 w-5" aria-hidden />
            ) : (
              <Sparkles className="h-5 w-5" aria-hidden />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-bold text-tinta">
              {phase === 'available' && 'Nova versão disponível'}
              {phase === 'permission' && 'Falta uma permissão'}
              {phase === 'downloading' && 'Baixando a atualização'}
              {phase === 'installer' && 'Quase lá'}
              {phase === 'error' && 'Não deu para atualizar'}
            </h2>
            <p className="mt-0.5 text-sm font-semibold text-roxo">
              Versão {manifest.versionName}
            </p>
          </div>
        </div>

        {phase === 'available' && (
          <>
            <p className="mt-4 whitespace-pre-line text-sm leading-relaxed text-suave">
              {manifest.notes?.trim()
                ? manifest.notes
                : 'Uma nova versão do Comenta Aí está pronta, com melhorias e correções.'}
            </p>
            <p className="mt-3 text-xs leading-relaxed text-suave">
              A atualização acontece aqui mesmo, sem desinstalar e sem perder seus comentários salvos nem sua chave.
            </p>
            <button
              type="button"
              onClick={() => void onUpdateTap()}
              className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-roxo text-[15px] font-bold text-white transition-colors hover:opacity-90 active:scale-[0.99]"
            >
              <Download className="h-5 w-5" aria-hidden />
              Atualizar agora
            </button>
            {!forced && (
              <button
                type="button"
                onClick={closeLater}
                className="mt-3 h-11 w-full rounded-xl border border-linha bg-fundo text-sm font-semibold text-tinta transition-colors hover:border-roxo/40"
              >
                Depois
              </button>
            )}
            {forced && (
              <p className="mt-3 text-center text-xs font-semibold text-suave">
                Esta atualização é necessária para continuar usando o aplicativo.
              </p>
            )}
          </>
        )}

        {phase === 'permission' && (
          <>
            <p className="mt-4 text-sm leading-relaxed text-suave">
              Para o Comenta Aí se atualizar sozinho, o Android pede uma liberação única:
              toque em <strong className="text-tinta">Liberar instalação</strong>, ative a opção
              para o Comenta Aí e volte para cá — a atualização continua automaticamente.
              Se nada abrir, libere manualmente em Configurações &gt; Aplicativos &gt;
              Comenta Aí &gt; Instalar apps desconhecidos.
            </p>
            <button
              type="button"
              onClick={() => void requestInstallPermission()}
              className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-roxo text-[15px] font-bold text-white transition-colors hover:opacity-90 active:scale-[0.99]"
            >
              <ShieldCheck className="h-5 w-5" aria-hidden />
              Liberar instalação
            </button>
            <button
              type="button"
              onClick={() => void onUpdateTap()}
              className="mt-3 h-11 w-full rounded-xl border border-linha bg-fundo text-sm font-semibold text-tinta transition-colors hover:border-roxo/40"
            >
              Já liberei, continuar
            </button>
            {!forced && (
              <button
                type="button"
                onClick={closeLater}
                className="mt-3 h-11 w-full text-sm font-semibold text-suave"
              >
                Depois
              </button>
            )}
          </>
        )}

        {phase === 'downloading' && (
          <>
            <div
              className="mt-5 h-3 overflow-hidden rounded-full bg-roxo-light"
              role="progressbar"
              aria-valuenow={percent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Progresso do download"
            >
              <div
                className="h-full rounded-full bg-roxo transition-[width] duration-300"
                style={{ width: `${percent}%` }}
              />
            </div>
            <p className="mt-3 text-center text-sm font-semibold text-tinta">{percent}%</p>
            <p className="mt-1 text-center text-xs leading-relaxed text-suave">
              Não feche o aplicativo durante o download.
            </p>
          </>
        )}

        {phase === 'installer' && (
          <>
            <p className="mt-4 text-sm leading-relaxed text-suave">
              O download terminou e a tela de instalação do Android foi aberta. Toque em{' '}
              <strong className="text-tinta">Atualizar</strong> para concluir. Se você cancelou,
              pode tentar de novo em Ajustes &gt; Verificar atualizações.
            </p>
            <button
              type="button"
              onClick={() => setPhase('hidden')}
              className="mt-5 h-12 w-full rounded-xl bg-roxo text-[15px] font-bold text-white transition-colors hover:opacity-90 active:scale-[0.99]"
            >
              Entendi
            </button>
          </>
        )}

        {phase === 'error' && (
          <>
            <p className="mt-4 text-sm leading-relaxed text-suave">{errorMessage}</p>
            <button
              type="button"
              onClick={() => void onUpdateTap()}
              className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-roxo text-[15px] font-bold text-white transition-colors hover:opacity-90 active:scale-[0.99]"
            >
              <RefreshCw className="h-5 w-5" aria-hidden />
              Tentar de novo
            </button>
            {!forced && (
              <button
                type="button"
                onClick={closeLater}
                className="mt-3 h-11 w-full rounded-xl border border-linha bg-fundo text-sm font-semibold text-tinta transition-colors hover:border-roxo/40"
              >
                Depois
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
