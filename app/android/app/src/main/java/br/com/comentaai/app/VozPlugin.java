package br.com.comentaai.app;

import android.Manifest;
import android.content.Intent;
import android.media.MediaPlayer;
import android.media.MediaRecorder;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.Base64;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.io.FileInputStream;
import java.io.ByteArrayOutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Voz do Comenta Aí: ditado (fala -> texto), leitura em voz alta
 * (texto -> fala) e gravação de treino (gravar / ouvir a própria voz).
 *
 * Tudo usa os serviços do próprio Android (SpeechRecognizer,
 * TextToSpeech, MediaRecorder/MediaPlayer): a gravação é local; o reconhecimento padrão do Android pode usar rede
 * conforme o serviço instalado e nenhuma chave é necessária. A permissão
 * de microfone (RECORD_AUDIO) só é pedida no momento em que a pessoa
 * toca em ditar ou gravar — nunca na abertura do app.
 *
 * Interface JS (src/lib/voz.ts): reconhecer, falar, pararFala,
 * iniciarGravacao, pararGravacao, reproduzirGravacao, pararReproducao,
 * estado. Erros rejeitam com mensagem em pt-BR pronta para mostrar.
 */
@CapacitorPlugin(
        name = "Voz",
        permissions = @Permission(
                strings = { Manifest.permission.RECORD_AUDIO },
                alias = "microfone"))
public class VozPlugin extends Plugin {

    // ---- Ditado ------------------------------------------------------
    private SpeechRecognizer recognizer;
    private PluginCall reconhecerCall;

    // ---- Leitura em voz alta -----------------------------------------
    private TextToSpeech tts;
    private boolean ttsInicializando = false;
    private boolean ttsPronto = false;
    private boolean ttsIdiomaOk = false;
    /** Chamadas esperando o TextToSpeech terminar de inicializar. */
    private final List<PluginCall> ttsPendentes = new ArrayList<>();
    private final List<Runnable> pendentesAcoes = new ArrayList<>();
    private final List<Runnable> pendentesFalhas = new ArrayList<>();

    // ---- Gravação de treino ------------------------------------------
    private MediaRecorder recorder;
    private File arquivoGravacao;
    private long gravacaoInicioMs = 0;
    private long gravacaoPausadaMs = 0;
    private long pausasTotalMs = 0;
    private static final int MAX_AUDIO_BYTES = 5 * 1024 * 1024;

    // ---- Reprodução da gravação --------------------------------------
    private MediaPlayer player;
    private PluginCall reproduzirCall;

    @Override
    public void load() {
        File antiga = new File(getContext().getCacheDir(), "gravacao-treino.aac");
        if (antiga.exists()) antiga.delete();
        File anterior = new File(getContext().getCacheDir(), "gravacao-treino.m4a");
        if (anterior.exists()) anterior.delete();
    }

    // ==================================================================
    // Ditado: reconhecer({ idioma }) -> { texto }
    // ==================================================================

    @PluginMethod
    public void reconhecer(PluginCall call) {
        if (getPermissionState("microfone") != PermissionState.GRANTED) {
            // Pede só agora, ao usar. O callback continua ou rejeita.
            requestPermissionForAlias("microfone", call, "microfoneReconhecerCallback");
            return;
        }
        iniciarReconhecimento(call);
    }

    @PermissionCallback
    private void microfoneReconhecerCallback(PluginCall call) {
        if (getPermissionState("microfone") == PermissionState.GRANTED) {
            iniciarReconhecimento(call);
        } else {
            call.reject("Sem permissão de microfone não dá para ditar. "
                    + "Você pode liberar o microfone nas configurações do aparelho.",
                    "SEM_PERMISSAO_MICROFONE");
        }
    }

    private void iniciarReconhecimento(PluginCall call) {
        boolean somenteLocal = Boolean.TRUE.equals(call.getBoolean("somenteLocal", false));
        if (somenteLocal && (Build.VERSION.SDK_INT < Build.VERSION_CODES.S
                || !SpeechRecognizer.isOnDeviceRecognitionAvailable(getContext()))) {
            call.reject("Reconhecimento local indisponível neste aparelho.", "LOCAL_INDISPONIVEL");
            return;
        }
        if (!somenteLocal && !SpeechRecognizer.isRecognitionAvailable(getContext())) {
            call.reject("O reconhecimento de voz não está disponível neste aparelho.",
                    "RECONHECIMENTO_INDISPONIVEL");
            return;
        }
        if (reconhecerCall != null || recorder != null) {
            call.reject("Já estou ouvindo. Termine o ditado atual primeiro.", "OCUPADO");
            return;
        }
        String idioma = call.getString("idioma", "pt-BR");
        reconhecerCall = call;
        // SpeechRecognizer precisa nascer e ser usado na thread principal.
        getActivity().runOnUiThread(() -> {
            try {
                destruirRecognizer();
                recognizer = somenteLocal && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
                        ? SpeechRecognizer.createOnDeviceSpeechRecognizer(getContext())
                        : SpeechRecognizer.createSpeechRecognizer(getContext());
                recognizer.setRecognitionListener(new RecognitionListener() {
                    @Override
                    public void onResults(Bundle results) {
                        ArrayList<String> textos = results.getStringArrayList(
                                SpeechRecognizer.RESULTS_RECOGNITION);
                        if (textos == null || textos.isEmpty()
                                || textos.get(0) == null || textos.get(0).trim().isEmpty()) {
                            terminarReconhecimento(null,
                                    "Não consegui entender. Tente falar de novo, "
                                            + "mais perto do celular.",
                                    "NADA_OUVIDO");
                            return;
                        }
                        JSObject resultado = new JSObject();
                        resultado.put("texto", textos.get(0).trim());
                        terminarReconhecimento(resultado, null, null);
                    }

                    @Override
                    public void onError(int error) {
                        switch (error) {
                            case SpeechRecognizer.ERROR_NO_MATCH:
                            case SpeechRecognizer.ERROR_SPEECH_TIMEOUT:
                                terminarReconhecimento(null,
                                        "Não ouvi nada. Toque no microfone e fale de novo.",
                                        "NADA_OUVIDO");
                                break;
                            case SpeechRecognizer.ERROR_NETWORK:
                            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
                            case SpeechRecognizer.ERROR_SERVER:
                            case SpeechRecognizer.ERROR_SERVER_DISCONNECTED:
                                terminarReconhecimento(null,
                                        "O ditado precisa de internet neste aparelho "
                                                + "e a conexão falhou. Verifique a internet "
                                                + "e tente de novo.",
                                        "ERRO_REDE");
                                break;
                            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS:
                                terminarReconhecimento(null,
                                        "Sem permissão de microfone não dá para ditar. "
                                                + "Você pode liberar o microfone nas "
                                                + "configurações do aparelho.",
                                        "SEM_PERMISSAO_MICROFONE");
                                break;
                            case SpeechRecognizer.ERROR_RECOGNIZER_BUSY:
                                terminarReconhecimento(null,
                                        "O ditado já está em uso. Aguarde um instante "
                                                + "e tente de novo.",
                                        "OCUPADO");
                                break;
                            case SpeechRecognizer.ERROR_AUDIO:
                                terminarReconhecimento(null,
                                        "Não consegui captar o áudio do microfone. "
                                                + "Tente de novo.",
                                        "ERRO_AUDIO");
                                break;
                            default:
                                terminarReconhecimento(null,
                                        "O serviço de voz falhou neste aparelho. "
                                                + "Tente de novo em instantes.",
                                        "ERRO_RECONHECIMENTO");
                                break;
                        }
                    }

                    @Override public void onReadyForSpeech(Bundle params) { }
                    @Override public void onBeginningOfSpeech() { }
                    @Override public void onRmsChanged(float rmsdB) { }
                    @Override public void onBufferReceived(byte[] buffer) { }
                    @Override public void onEndOfSpeech() { }
                    @Override public void onPartialResults(Bundle partialResults) { }
                    @Override public void onEvent(int eventType, Bundle params) { }
                });

                Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                        RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, idioma);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, idioma);
                intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
                intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false);
                if (somenteLocal) intent.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
                recognizer.startListening(intent);
            } catch (Exception e) {
                terminarReconhecimento(null,
                        "O reconhecimento de voz não está disponível neste aparelho.",
                        "RECONHECIMENTO_INDISPONIVEL");
            }
        });
    }

    /** Resolve ou rejeita o ditado uma única vez e destrói o recognizer. */
    private void terminarReconhecimento(JSObject resultado, String erro, String codigo) {
        PluginCall call = reconhecerCall;
        reconhecerCall = null;
        destruirRecognizer();
        if (call == null) return;
        if (resultado != null) {
            call.resolve(resultado);
        } else {
            call.reject(erro, codigo);
        }
    }

    private void destruirRecognizer() {
        if (recognizer != null) {
            try {
                recognizer.cancel();
            } catch (Exception ignored) { }
            try {
                recognizer.destroy();
            } catch (Exception ignored) { }
            recognizer = null;
        }
    }

    // ==================================================================
    // Leitura em voz alta: falar({ texto }) / pararFala()
    // ==================================================================

    @PluginMethod
    public void falar(PluginCall call) {
        String texto = call.getString("texto");
        if (texto == null || texto.trim().isEmpty()) {
            call.reject("Não há texto para ler em voz alta.", "SEM_TEXTO");
            return;
        }
        garantirTts(call, () -> {
            if (!ttsIdiomaOk) {
                call.reject("A voz em português não está instalada neste aparelho. "
                        + "Instale a voz pt-BR nas configurações de acessibilidade/"
                        + "texto para fala do Android.",
                        "TTS_SEM_PORTUGUES");
                return;
            }
            int resultado = tts.speak(texto, TextToSpeech.QUEUE_FLUSH, null,
                    "comenta-ai-leitura");
            if (resultado == TextToSpeech.SUCCESS) {
                // Resolve ao enfileirar: a leitura continua em segundo plano
                // e pode ser interrompida com pararFala().
                JSObject ok = new JSObject();
                ok.put("ok", true);
                call.resolve(ok);
            } else {
                call.reject("Não consegui iniciar a leitura em voz alta neste aparelho.",
                        "TTS_FALHOU");
            }
        }, () -> call.reject(
                "A leitura em voz alta não está disponível neste aparelho.",
                "TTS_INDISPONIVEL"));
    }

    @PluginMethod
    public void pararFala(PluginCall call) {
        if (tts != null) {
            try {
                tts.stop();
            } catch (Exception ignored) { }
        }
        JSObject ok = new JSObject();
        ok.put("ok", true);
        call.resolve(ok);
    }

    /**
     * Garante o TextToSpeech inicializado (a inicialização é assíncrona).
     * Se ainda estiver inicializando, a chamada espera na fila; se o
     * serviço falhar, rejeita com mensagem honesta em pt-BR.
     */
    private synchronized void garantirTts(PluginCall call, Runnable aoPronto,
                                          Runnable aoFalhar) {
        if (ttsPronto) {
            aoPronto.run();
            return;
        }
        ttsPendentes.add(call);
        pendentesAcoes.add(aoPronto);
        pendentesFalhas.add(aoFalhar);
        if (ttsInicializando) return;
        ttsInicializando = true;
        tts = new TextToSpeech(getContext(), status -> {
            List<PluginCall> chamadas;
            List<Runnable> acoes;
            List<Runnable> falhas;
            synchronized (VozPlugin.this) {
                ttsInicializando = false;
                if (status == TextToSpeech.SUCCESS && tts != null) {
                    int idioma = tts.setLanguage(Locale.forLanguageTag("pt-BR"));
                    ttsIdiomaOk = idioma != TextToSpeech.LANG_MISSING_DATA
                            && idioma != TextToSpeech.LANG_NOT_SUPPORTED;
                    ttsPronto = true;
                } else {
                    ttsPronto = false;
                    ttsIdiomaOk = false;
                    if (tts != null) {
                        try {
                            tts.shutdown();
                        } catch (Exception ignored) { }
                        tts = null;
                    }
                }
                chamadas = new ArrayList<>(ttsPendentes);
                acoes = new ArrayList<>(pendentesAcoes);
                falhas = new ArrayList<>(pendentesFalhas);
                ttsPendentes.clear();
                pendentesAcoes.clear();
                pendentesFalhas.clear();
            }
            for (int i = 0; i < chamadas.size(); i++) {
                if (ttsPronto) {
                    acoes.get(i).run();
                } else {
                    falhas.get(i).run();
                }
            }
        });
    }


    // ==================================================================
    // Gravação de treino
    // ==================================================================

    @PluginMethod
    public void iniciarGravacao(PluginCall call) {
        if (getPermissionState("microfone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microfone", call, "microfoneGravarCallback");
            return;
        }
        comecarGravacao(call);
    }

    @PermissionCallback
    private void microfoneGravarCallback(PluginCall call) {
        if (getPermissionState("microfone") == PermissionState.GRANTED) {
            comecarGravacao(call);
        } else {
            call.reject("Sem permissão de microfone não dá para gravar. "
                    + "Você pode liberar o microfone nas configurações do aparelho.",
                    "SEM_PERMISSAO_MICROFONE");
        }
    }

    private void comecarGravacao(PluginCall call) {
        if (recorder != null || reconhecerCall != null) {
            call.reject("Já existe uma gravação em andamento.", "OCUPADO");
            return;
        }
        pararPlayerInterno(true);
        try {
            // Uma gravação de treino por vez, sempre no cache do app
            // (some se o Android limpar o cache; não é arquivo do usuário).
            arquivoGravacao = new File(getContext().getCacheDir(),
                    "gravacao-treino.aac");
            if (arquivoGravacao.exists()) arquivoGravacao.delete();

            recorder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
                    ? new MediaRecorder(getContext())
                    : new MediaRecorder();
            recorder.setAudioSource(MediaRecorder.AudioSource.MIC);
            recorder.setOutputFormat(MediaRecorder.OutputFormat.AAC_ADTS);
            recorder.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
            recorder.setAudioEncodingBitRate(128_000);
            recorder.setAudioSamplingRate(44_100);
            recorder.setOutputFile(arquivoGravacao.getAbsolutePath());
            recorder.prepare();
            recorder.start();
            gravacaoInicioMs = SystemClock.elapsedRealtime();
            pausasTotalMs = 0;
            gravacaoPausadaMs = 0;
            JSObject ok = new JSObject();
            ok.put("ok", true);
            call.resolve(ok);
        } catch (Exception e) {
            liberarRecorder();
            if (arquivoGravacao != null) arquivoGravacao.delete();
            arquivoGravacao = null;
            call.reject("Não consegui iniciar a gravação neste aparelho.",
                    "GRAVACAO_FALHOU", e);
        }
    }

    @PluginMethod
    public void pararGravacao(PluginCall call) {
        if (recorder == null) {
            call.reject("Nenhuma gravação em andamento.", "SEM_GRAVACAO");
            return;
        }
        double duracaoSegundos =
                (Math.max(0, (gravacaoPausadaMs > 0 ? gravacaoPausadaMs : SystemClock.elapsedRealtime())
                        - gravacaoInicioMs - pausasTotalMs)) / 1000.0;
        try {
            recorder.stop();
        } catch (RuntimeException e) {
            // stop() logo após start() (gravação curtíssima) lança
            // RuntimeException e o arquivo fica inválido.
            liberarRecorder();
            if (arquivoGravacao != null) arquivoGravacao.delete();
            arquivoGravacao = null;
            call.reject("A gravação foi curta demais. Grave de novo, "
                    + "falando por pelo menos alguns segundos.", "GRAVACAO_CURTA");
            return;
        }
        liberarRecorder();
        JSObject resultado = new JSObject();
        resultado.put("duracaoSegundos", Math.round(duracaoSegundos * 10) / 10.0);
        resultado.put("caminho",
                arquivoGravacao != null ? arquivoGravacao.getAbsolutePath() : "");
        call.resolve(resultado);
    }

    @PluginMethod
    public void pausarGravacao(PluginCall call) {
        if (recorder == null || gravacaoPausadaMs > 0) {
            call.reject("Nenhuma gravação ativa para pausar.", "SEM_GRAVACAO"); return;
        }
        try {
            recorder.pause();
            gravacaoPausadaMs = SystemClock.elapsedRealtime();
            call.resolve();
        } catch (Exception e) { call.reject("Não consegui pausar a gravação.", "GRAVACAO_FALHOU"); }
    }

    @PluginMethod
    public void continuarGravacao(PluginCall call) {
        if (recorder == null || gravacaoPausadaMs == 0) {
            call.reject("Nenhuma gravação pausada.", "SEM_GRAVACAO"); return;
        }
        try {
            recorder.resume();
            pausasTotalMs += SystemClock.elapsedRealtime() - gravacaoPausadaMs;
            gravacaoPausadaMs = 0;
            call.resolve();
        } catch (Exception e) { call.reject("Não consegui retomar a gravação.", "GRAVACAO_FALHOU"); }
    }

    @PluginMethod
    public void apagarGravacao(PluginCall call) {
        liberarRecorder();
        pararPlayerInterno(true);
        if (arquivoGravacao != null && arquivoGravacao.exists() && !arquivoGravacao.delete()) {
            call.reject("Não consegui apagar a gravação.", "FALHA_EXCLUSAO"); return;
        }
        arquivoGravacao = null;
        call.resolve();
    }

    /** Os bytes só são devolvidos ao WebView se a pessoa escolher transcrever
     * o áudio via provedor de IA (nenhuma chamada a rede aqui). */
    @PluginMethod
    public void obterAudioGravado(PluginCall call) {
        if (recorder != null || arquivoGravacao == null || !arquivoGravacao.exists()) {
            call.reject("Finalize a gravação antes de transcrever.", "SEM_GRAVACAO"); return;
        }
        if (arquivoGravacao.length() <= 0 || arquivoGravacao.length() > MAX_AUDIO_BYTES) {
            call.reject("Gravação grande demais ou inválida para transcrição. Grave um trecho menor.", "AUDIO_INVALIDO"); return;
        }
        try (FileInputStream in = new FileInputStream(arquivoGravacao);
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192];
            int count;
            while ((count = in.read(buffer)) != -1) {
                if ((long)out.size() + count > MAX_AUDIO_BYTES) throw new IllegalStateException();
                out.write(buffer, 0, count);
            }
            JSObject dados = new JSObject();
            dados.put("base64", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP));
            dados.put("mimeType", "audio/aac");
            call.resolve(dados);
        } catch (Exception e) {
            call.reject("Não foi possível ler a gravação.", "AUDIO_INVALIDO");
        }
    }

    private void liberarRecorder() {
        gravacaoPausadaMs = 0;
        pausasTotalMs = 0;
        if (recorder != null) {
            try {
                recorder.release();
            } catch (Exception ignored) { }
            recorder = null;
        }
    }

    // ==================================================================
    // Reprodução da última gravação
    // ==================================================================

    @PluginMethod
    public void reproduzirGravacao(PluginCall call) {
        if (arquivoGravacao == null || !arquivoGravacao.exists()) {
            call.reject("Ainda não há gravação para ouvir. Grave primeiro.",
                    "SEM_GRAVACAO");
            return;
        }
        if (recorder != null) {
            call.reject("Pare a gravação antes de ouvir.", "OCUPADO");
            return;
        }
        pararPlayerInterno(true);
        try {
            player = new MediaPlayer();
            player.setDataSource(arquivoGravacao.getAbsolutePath());
            reproduzirCall = call;
            player.setOnCompletionListener(mp -> {
                pararPlayerInterno(true);
            });
            player.setOnErrorListener((mp, what, extra) -> {
                PluginCall pendente = reproduzirCall;
                reproduzirCall = null;
                pararPlayerInterno(false);
                if (pendente != null) {
                    pendente.reject("Não consegui reproduzir a gravação neste aparelho.",
                            "REPRODUCAO_FALHOU");
                }
                return true;
            });
            player.prepare();
            player.start();
            // A chamada só resolve quando a reprodução terminar
            // (ou quando pararReproducao() for chamado).
        } catch (Exception e) {
            reproduzirCall = null;
            pararPlayerInterno(false);
            call.reject("Não consegui reproduzir a gravação neste aparelho.",
                    "REPRODUCAO_FALHOU", e);
        }
    }

    @PluginMethod
    public void pararReproducao(PluginCall call) {
        pararPlayerInterno(true);
        JSObject ok = new JSObject();
        ok.put("ok", true);
        call.resolve(ok);
    }

    /**
     * Para e libera o MediaPlayer. Se resolverPendente, a chamada de
     * reproduzirGravacao() que estava esperando resolve com { ok: true }.
     */
    private void pararPlayerInterno(boolean resolverPendente) {
        if (player != null) {
            try {
                player.stop();
            } catch (Exception ignored) { }
            try {
                player.release();
            } catch (Exception ignored) { }
            player = null;
        }
        if (resolverPendente && reproduzirCall != null) {
            PluginCall pendente = reproduzirCall;
            reproduzirCall = null;
            JSObject ok = new JSObject();
            ok.put("ok", true);
            pendente.resolve(ok);
        } else if (!resolverPendente) {
            reproduzirCall = null;
        }
    }

    // ==================================================================
    // Estado honesto dos serviços de voz
    // ==================================================================

    @PluginMethod
    public void estado(PluginCall call) {
        boolean reconhecimento =
                SpeechRecognizer.isRecognitionAvailable(getContext());
        // Para o TTS ser honesto, inicializa (se preciso) e só responde
        // depois de saber se o serviço e a voz pt-BR existem de verdade.
        garantirTts(call, () -> {
            JSObject resultado = new JSObject();
            resultado.put("reconhecimentoDisponivel", reconhecimento);
            resultado.put("ttsDisponivel", ttsPronto && ttsIdiomaOk);
            call.resolve(resultado);
        }, () -> {
            // Serviço de TTS nem inicializou: estado() responde os
            // booleanos honestos em vez de rejeitar.
            JSObject resultado = new JSObject();
            resultado.put("reconhecimentoDisponivel", reconhecimento);
            resultado.put("ttsDisponivel", false);
            call.resolve(resultado);
        });
    }

    @Override
    protected void handleOnDestroy() {
        destruirRecognizer();
        reconhecerCall = null;
        liberarRecorder();
        pararPlayerInterno(false);
        if (arquivoGravacao != null) arquivoGravacao.delete();
        arquivoGravacao = null;
        if (tts != null) {
            try {
                tts.stop();
                tts.shutdown();
            } catch (Exception ignored) { }
            tts = null;
        }
        ttsPronto = false;
        super.handleOnDestroy();
    }
}
