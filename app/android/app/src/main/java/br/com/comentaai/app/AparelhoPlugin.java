package br.com.comentaai.app;

import android.content.Intent;
import android.net.Uri;
import android.view.WindowManager;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Utilidades do aparelho para o Comenta Aí:
 *   manterTelaAcesa({ ativo })            — Modo reunião sem a tela apagar
 *   compartilharArquivo({ nome, conteudo, tipo })
 *   compartilharTexto({ titulo, texto })
 *
 * O compartilhamento usa a folha nativa do Android (ACTION_SEND): a
 * pessoa escolhe o destino (WhatsApp, e-mail etc.) e nada sai do
 * aparelho sem essa escolha. Arquivos vão para cacheDir/compartilhar/
 * e são expostos via FileProvider (${applicationId}.fileprovider,
 * cache-path já declarado em res/xml/file_paths.xml).
 */
@CapacitorPlugin(name = "Aparelho")
public class AparelhoPlugin extends Plugin {

    @PluginMethod
    public void manterTelaAcesa(PluginCall call) {
        boolean ativo = Boolean.TRUE.equals(call.getBoolean("ativo", false));
        getActivity().runOnUiThread(() -> {
            if (ativo) {
                getActivity().getWindow().addFlags(
                        WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            } else {
                getActivity().getWindow().clearFlags(
                        WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            }
            JSObject resultado = new JSObject();
            resultado.put("ok", true);
            resultado.put("ativo", ativo);
            call.resolve(resultado);
        });
    }

    @PluginMethod
    public void compartilharArquivo(PluginCall call) {
        String nome = call.getString("nome");
        String conteudo = call.getString("conteudo");
        String tipo = call.getString("tipo", "text/plain");
        if (nome == null || nome.trim().isEmpty()) {
            call.reject("O arquivo para compartilhar precisa de um nome.",
                    "SEM_NOME");
            return;
        }
        if (conteudo == null) {
            call.reject("Não há conteúdo para compartilhar.", "SEM_CONTEUDO");
            return;
        }
        // Nome simples e seguro: sem pastas, sem sair de compartilhar/.
        // \p{L} preserva letras acentuadas (ex.: "preparação.txt").
        String nomeSeguro = nome.trim().replaceAll("[^\\p{L}\\p{N}._-]", "_");
        if (nomeSeguro.isEmpty() || nomeSeguro.equals(".")
                || nomeSeguro.equals("..")) {
            nomeSeguro = "comenta-ai.txt";
        }

        try {
            File dir = new File(getContext().getCacheDir(), "compartilhar");
            if (!dir.exists()) dir.mkdirs();
            File arquivo = new File(dir, nomeSeguro);
            try (FileOutputStream out = new FileOutputStream(arquivo)) {
                out.write(conteudo.getBytes(StandardCharsets.UTF_8));
            }

            Uri uri = FileProvider.getUriForFile(
                    getContext(),
                    getContext().getPackageName() + ".fileprovider",
                    arquivo);
            Intent intent = new Intent(Intent.ACTION_SEND);
            intent.setType(tipo);
            intent.putExtra(Intent.EXTRA_STREAM, uri);
            intent.putExtra(Intent.EXTRA_SUBJECT, nomeSeguro);
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

            Intent chooser = Intent.createChooser(intent, "Compartilhar");
            chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(chooser);

            JSObject resultado = new JSObject();
            resultado.put("ok", true);
            call.resolve(resultado);
        } catch (Exception e) {
            call.reject("Não consegui preparar o arquivo para compartilhar.",
                    "COMPARTILHAR_FALHOU", e);
        }
    }

    @PluginMethod
    public void compartilharTexto(PluginCall call) {
        String titulo = call.getString("titulo");
        String texto = call.getString("texto");
        if (texto == null || texto.trim().isEmpty()) {
            call.reject("Não há texto para compartilhar.", "SEM_TEXTO");
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_SEND);
            intent.setType("text/plain");
            if (titulo != null && !titulo.trim().isEmpty()) {
                intent.putExtra(Intent.EXTRA_SUBJECT, titulo);
            }
            intent.putExtra(Intent.EXTRA_TEXT, texto);

            Intent chooser = Intent.createChooser(intent,
                    titulo != null && !titulo.trim().isEmpty()
                            ? titulo : "Compartilhar");
            getActivity().startActivity(chooser);

            JSObject resultado = new JSObject();
            resultado.put("ok", true);
            call.resolve(resultado);
        } catch (Exception e) {
            call.reject("Não consegui abrir o compartilhamento neste aparelho.",
                    "COMPARTILHAR_FALHOU", e);
        }
    }
}
