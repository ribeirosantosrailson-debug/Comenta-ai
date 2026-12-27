package br.com.comentaai.app;

import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONObject;

/** Chaves da IA cifradas com AES-GCM; a chave criptográfica nunca sai do Android Keystore. */
@CapacitorPlugin(name = "Credenciais")
public class CredenciaisPlugin extends Plugin {
    private static final String ALIAS = "comenta-ai-credenciais-v1";
    private static final String TRANSFORM = "AES/GCM/NoPadding";
    private static final int MAX_LENGTH = 16384;

    private AtomicFile arquivo() {
        return new AtomicFile(new File(getContext().getNoBackupFilesDir(), "credenciais-v1.json"));
    }

    private SecretKey chave(boolean criar) throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        SecretKey existente = (SecretKey) ks.getKey(ALIAS, null);
        if (existente != null) return existente;
        if (!criar) throw new IllegalStateException("Chave local indisponível");
        KeyGenerator gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256).setRandomizedEncryptionRequired(true).build());
        return gen.generateKey();
    }

    @PluginMethod
    public synchronized void carregar(PluginCall call) {
        try {
            AtomicFile file = arquivo();
            JSObject resposta = new JSObject();
            if (!file.getBaseFile().exists() && !new File(file.getBaseFile().getPath() + ".bak").exists()) {
                resposta.put("existe", false);
                call.resolve(resposta);
                return;
            }
            JSONObject dados = new JSONObject(new String(file.readFully(), StandardCharsets.UTF_8));
            byte[] iv = Base64.decode(dados.getString("iv"), Base64.NO_WRAP);
            byte[] criptografado = Base64.decode(dados.getString("c"), Base64.NO_WRAP);
            Cipher cipher = Cipher.getInstance(TRANSFORM);
            cipher.init(Cipher.DECRYPT_MODE, chave(false), new GCMParameterSpec(128, iv));
            String texto = new String(cipher.doFinal(criptografado), StandardCharsets.UTF_8);
            resposta.put("existe", true);
            resposta.put("texto", texto);
            call.resolve(resposta);
        } catch (Exception ignored) {
            // Não registrar valores, stacktrace ou detalhes da credencial.
            call.reject("Não foi possível abrir as credenciais protegidas. Confira os Ajustes.", "COFRE_INDISPONIVEL");
        }
    }

    @PluginMethod
    public synchronized void salvar(PluginCall call) {
        String texto = call.getString("texto");
        if (texto == null || texto.length() > MAX_LENGTH) {
            call.reject("Credenciais inválidas.", "DADOS_INVALIDOS");
            return;
        }
        FileOutputStream out = null;
        AtomicFile file = arquivo();
        try {
            // Valida formato completo antes de persistir.
            JSONObject chaves = new JSONObject(texto);
            if (!(chaves.get("gemini") instanceof String)
                    || !(chaves.get("openrouter") instanceof String)) throw new IllegalArgumentException();
            String p = chaves.getString("preferido");
            if (!p.equals("gemini") && !p.equals("openrouter") && !p.equals("auto")) throw new IllegalArgumentException();
            Cipher cipher = Cipher.getInstance(TRANSFORM);
            cipher.init(Cipher.ENCRYPT_MODE, chave(true));
            byte[] cifrado = cipher.doFinal(texto.getBytes(StandardCharsets.UTF_8));
            JSONObject dados = new JSONObject();
            dados.put("iv", Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP));
            dados.put("c", Base64.encodeToString(cifrado, Base64.NO_WRAP));
            out = file.startWrite();
            out.write(dados.toString().getBytes(StandardCharsets.UTF_8));
            file.finishWrite(out);
            call.resolve();
        } catch (Exception ignored) {
            if (out != null) file.failWrite(out);
            call.reject("Não foi possível salvar as credenciais protegidas. Nada foi confirmado.", "COFRE_FALHOU");
        }
    }
}
