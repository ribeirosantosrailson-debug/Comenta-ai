package br.com.comentaai.app;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.os.Build;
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
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.atomic.AtomicBoolean;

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

    private final AtomicBoolean downloading = new AtomicBoolean(false);
    private static final String OTA_HOST = "koxaensqziukcgisreoy.supabase.co";
    private static final String OTA_PATH = "/storage/v1/object/public/app-releases/comenta-ai/";
    private static final long MAX_BYTES = 200L * 1024 * 1024;

    static boolean urlAutorizada(String valor) {
        try {
            URL url = new URL(valor);
            String path = url.getPath();
            return "https".equals(url.getProtocol()) && OTA_HOST.equalsIgnoreCase(url.getHost())
                    && (url.getPort() == -1 || url.getPort() == 443)
                    && url.getUserInfo() == null && url.getQuery() == null && url.getRef() == null
                    && path.startsWith(OTA_PATH) && !path.contains("..")
                    && path.substring(OTA_PATH.length()).matches("comenta-ai-[A-Za-z0-9][A-Za-z0-9._-]*[.]apk");
        } catch (Exception ignored) { return false; }
    }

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
     * obrigatório e abre o instalador do Android.
     * Argumentos: url (obrigatório), sha256 e versionCode (obrigatórios), fileName (opcional).
     */
    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        final String url = call.getString("url");
        final String expectedSha256 = call.getString("sha256");
        final Integer version = call.getInt("versionCode");
        if (!urlAutorizada(url)) {
            call.reject("Endereço de atualização não autorizado.", "INVALID_URL");
            return;
        }
        if (expectedSha256 == null || !expectedSha256.matches("[a-fA-F0-9]{64}")) {
            call.reject("A atualização não informou um SHA-256 válido.", "INVALID_HASH");
            return;
        }
        if (version == null || version < 1 || version > 2100000000) {
            call.reject("Código da versão inválido.", "INVALID_VERSION");
            return;
        }
        if (!getContext().getPackageManager().canRequestPackageInstalls()) {
            call.reject("Instalação ainda não liberada pelo usuário", "PERMISSION");
            return;
        }
        if (!downloading.compareAndSet(false, true)) {
            call.reject("Já existe um download de atualização em andamento", "BUSY");
            return;
        }
        final String targetName = "comenta-ai-update-" + version + ".apk";
        new Thread(() -> {
            File apk = null;
            boolean launched = false;
            try {
                apk = downloadApk(url, targetName);
                String actual = sha256Hex(apk);
                if (!actual.equalsIgnoreCase(expectedSha256)) {
                    call.reject("O arquivo baixado não confere (SHA-256). Tente novamente.", "HASH_MISMATCH");
                    return;
                }
                verificarPacote(apk, version);
                launchInstaller(apk);
                launched = true;
                JSObject result = new JSObject();
                result.put("installerLaunched", true);
                call.resolve(result);
            } catch (SecurityException e) {
                call.reject("Pacote, versão ou assinatura da atualização não confere.", "INVALID_PACKAGE");
            } catch (Exception e) {
                call.reject("Falha ao verificar ou baixar a atualização.", "DOWNLOAD_ERROR");
            } finally {
                if (apk != null && !launched) apk.delete();
                downloading.set(false);
            }
        }).start();
    }

    @SuppressWarnings("deprecation")
    private void verificarPacote(File apk, int esperado) throws Exception {
        Context context = getContext();
        PackageManager pm = context.getPackageManager();
        int flags = Build.VERSION.SDK_INT >= 28
                ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
        PackageInfo instalado = pm.getPackageInfo(context.getPackageName(), flags);
        PackageInfo novo = pm.getPackageArchiveInfo(apk.getAbsolutePath(), flags);
        if (novo == null || !context.getPackageName().equals(novo.packageName)
                || versao(novo) != esperado || versao(novo) <= versao(instalado)) {
            throw new SecurityException();
        }
        Set<String> atuais = assinaturas(instalado);
        Set<String> recebidas = assinaturas(novo);
        // O pacote oficial conserva a identidade de assinatura; rotação desconhecida
        // não é autorizada pelo manifesto OTA.
        if (atuais.isEmpty() || !atuais.equals(recebidas)) throw new SecurityException();
    }

    @SuppressWarnings("deprecation")
    private static long versao(PackageInfo info) {
        return Build.VERSION.SDK_INT >= 28 ? info.getLongVersionCode() : info.versionCode;
    }

    @SuppressWarnings("deprecation")
    private static Set<String> assinaturas(PackageInfo info) throws Exception {
        Signature[] certs = Build.VERSION.SDK_INT >= 28
                ? (info.signingInfo == null ? null : info.signingInfo.getApkContentsSigners())
                : info.signatures;
        Set<String> hashes = new HashSet<>();
        if (certs != null) for (Signature cert : certs) {
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(cert.toByteArray());
            hashes.add(android.util.Base64.encodeToString(hash, android.util.Base64.NO_WRAP));
        }
        return hashes;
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
        if (total == 0 || total > MAX_BYTES) {
            connection.disconnect();
            throw new Exception("APK inválido");
        }
        long downloaded = 0;
        int lastPercent = -1;
        try (InputStream in = connection.getInputStream();
             FileOutputStream out = new FileOutputStream(partial)) {
            byte[] buffer = new byte[64 * 1024];
            int read;
            while ((read = in.read(buffer)) != -1) {
                downloaded += read;
                if (downloaded > MAX_BYTES) throw new Exception("APK grande demais");
                out.write(buffer, 0, read);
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
            if (downloaded == 0 || (total > 0 && downloaded != total)) throw new Exception("Download incompleto");
        } catch (Exception e) {
            partial.delete();
            throw e;
        } finally {
            connection.disconnect();
        }
        if (target.exists()) target.delete();
        if (!partial.renameTo(target)) {
            partial.delete();
            throw new Exception("não foi possível concluir o arquivo baixado");
        }
        return target;
    }

    private HttpURLConnection openFollowingRedirects(String url) throws Exception {
        String current = url;
        for (int hop = 0; hop < 5; hop++) {
            if (!urlAutorizada(current)) throw new SecurityException();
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
