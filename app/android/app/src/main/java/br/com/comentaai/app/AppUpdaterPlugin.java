package br.com.comentaai.app;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;

/**
 * Atualizador OTA do Comenta Aí (fora da Play Store).
 *
 * Fluxo: o TypeScript (src/lib/updateService.ts) lê o version.json
 * publicado no Supabase Storage; havendo versão nova, a tela de aviso
 * (src/components/UpdatePrompt.tsx) chama downloadAndInstall() aqui.
 * Este plugin baixa o APK com progresso, confere o SHA-256 e abre a
 * tela de instalação do Android. A confirmação final é sempre do
 * usuário (regra do Android para apps fora da Play Store).
 *
 * Permissões: REQUEST_INSTALL_PACKAGES no AndroidManifest e a
 * liberação "instalar apps desconhecidos" do usuário (uma vez só),
 * guiada por canInstall()/requestInstallPermission().
 */
@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {

    private volatile boolean downloading = false;

    /** O usuário já liberou este app para instalar atualizações? */
    @PluginMethod
    public void canInstall(PluginCall call) {
        JSObject result = new JSObject();
        result.put("canInstall",
                getContext().getPackageManager().canRequestPackageInstalls());
        call.resolve(result);
    }

    /** Abre a tela do Android onde o usuário libera a instalação. */
    @PluginMethod
    public void requestInstallPermission(PluginCall call) {
        Context context = getContext();
        // Xiaomi/HyperOS ignora silenciosamente o intent
        // ACTION_MANAGE_UNKNOWN_APP_SOURCES (startActivity "funciona",
        // mas nenhuma tela abre — confirmado no POCO X4 GT do Railson
        // em 11 e 13/12/2026). Nesses aparelhos, abrir direto a página
        // do app nas Configurações, onde fica "Instalar apps
        // desconhecidos". Nos demais, caminho principal é a tela
        // "Instalar apps desconhecidos" já neste app.
        boolean xiaomi = android.os.Build.MANUFACTURER != null
                && android.os.Build.MANUFACTURER.equalsIgnoreCase("Xiaomi");
        Intent appDetails = new Intent(
                Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.parse("package:" + context.getPackageName()));
        Intent unknownSources = new Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + context.getPackageName()));
        Intent unknownSourcesList = new Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES);
        Intent[] attempts = xiaomi
                ? new Intent[]{appDetails, unknownSources, unknownSourcesList}
                : new Intent[]{unknownSources, unknownSourcesList, appDetails};
        for (Intent intent : attempts) {
            try {
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(intent);
                call.resolve();
                return;
            } catch (Exception e) {
                // tenta o próximo caminho
            }
        }
        call.reject("Não foi possível abrir as configurações de instalação.",
                "SETTINGS_UNAVAILABLE");
    }

    /**
     * Baixa o APK (com eventos "downloadProgress"), confere o SHA-256
     * quando informado e abre o instalador do Android.
     * Argumentos: url (obrigatório), sha256 (opcional), fileName (opcional).
     */
    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        final String url = call.getString("url");
        final String expectedSha256 = call.getString("sha256");
        String fileName = call.getString("fileName");
        if (url == null || url.isEmpty()) {
            call.reject("downloadAndInstall precisa da url do APK", "NO_URL");
            return;
        }
        if (fileName == null || fileName.isEmpty()) {
            fileName = "comenta-ai-update.apk";
        }
        // Nome simples e seguro dentro da pasta de atualizações.
        fileName = fileName.replaceAll("[^A-Za-z0-9._-]", "_");
        if (!getContext().getPackageManager().canRequestPackageInstalls()) {
            call.reject("Instalação ainda não liberada pelo usuário", "PERMISSION");
            return;
        }
        if (downloading) {
            call.reject("Já existe um download de atualização em andamento", "BUSY");
            return;
        }
        downloading = true;
        final String targetName = fileName;
        new Thread(() -> {
            try {
                File apk = downloadApk(url, targetName);
                if (expectedSha256 != null && !expectedSha256.isEmpty()) {
                    String actual = sha256Hex(apk);
                    if (!actual.equalsIgnoreCase(expectedSha256.trim())) {
                        // Arquivo íntegro é condição para instalar: apaga e avisa.
                        apk.delete();
                        call.reject("O arquivo baixado não confere (SHA-256). "
                                + "Tente novamente.", "HASH_MISMATCH");
                        return;
                    }
                }
                launchInstaller(apk);
                JSObject result = new JSObject();
                result.put("installerLaunched", true);
                call.resolve(result);
            } catch (Exception e) {
                call.reject("Falha ao baixar a atualização: " + e.getMessage(),
                        "DOWNLOAD_ERROR", e);
            } finally {
                downloading = false;
            }
        }).start();
    }

    private File downloadApk(String url, String fileName) throws Exception {
        Context context = getContext();
        File dir = new File(context.getCacheDir(), "updates");
        if (!dir.exists()) dir.mkdirs();
        File target = new File(dir, fileName);
        File partial = new File(dir, fileName + ".part");

        HttpURLConnection connection = openFollowingRedirects(url);
        int status = connection.getResponseCode();
        if (status != HttpURLConnection.HTTP_OK) {
            connection.disconnect();
            throw new Exception("servidor respondeu HTTP " + status);
        }
        long total = connection.getContentLengthLong();
        long downloaded = 0;
        int lastPercent = -1;
        try (InputStream in = connection.getInputStream();
             FileOutputStream out = new FileOutputStream(partial)) {
            byte[] buffer = new byte[64 * 1024];
            int read;
            while ((read = in.read(buffer)) != -1) {
                out.write(buffer, 0, read);
                downloaded += read;
                if (total > 0) {
                    int percent = (int) (downloaded * 100 / total);
                    if (percent != lastPercent) {
                        lastPercent = percent;
                        JSObject event = new JSObject();
                        event.put("percent", percent);
                        event.put("downloadedBytes", downloaded);
                        event.put("totalBytes", total);
                        notifyListeners("downloadProgress", event);
                    }
                }
            }
        } finally {
            connection.disconnect();
        }
        if (target.exists()) target.delete();
        if (!partial.renameTo(target)) {
            throw new Exception("não foi possível concluir o arquivo baixado");
        }
        return target;
    }

    private HttpURLConnection openFollowingRedirects(String url) throws Exception {
        String current = url;
        for (int hop = 0; hop < 5; hop++) {
            HttpURLConnection connection =
                    (HttpURLConnection) new URL(current).openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(30_000);
            connection.setReadTimeout(60_000);
            connection.setRequestProperty("User-Agent", "ComentaAi-Atualizador");
            int status = connection.getResponseCode();
            if (status == HttpURLConnection.HTTP_MOVED_PERM
                    || status == HttpURLConnection.HTTP_MOVED_TEMP
                    || status == HttpURLConnection.HTTP_SEE_OTHER
                    || status == 307 || status == 308) {
                String location = connection.getHeaderField("Location");
                connection.disconnect();
                if (location == null) throw new Exception("redirecionamento sem destino");
                current = new URL(new URL(current), location).toString();
                continue;
            }
            return connection;
        }
        throw new Exception("redirecionamentos demais ao baixar a atualização");
    }

    private String sha256Hex(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new FileInputStream(file)) {
            byte[] buffer = new byte[64 * 1024];
            int read;
            while ((read = in.read(buffer)) != -1) {
                digest.update(buffer, 0, read);
            }
        }
        StringBuilder hex = new StringBuilder();
        for (byte b : digest.digest()) {
            hex.append(String.format("%02x", b));
        }
        return hex.toString();
    }

    private void launchInstaller(File apk) {
        Context context = getContext();
        Uri uri = FileProvider.getUriForFile(
                context, context.getPackageName() + ".fileprovider", apk);
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(uri, "application/vnd.android.package-archive");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        context.startActivity(intent);
    }
}
