package br.com.comentaai.app;

import android.content.Intent;
import android.net.Uri;
import java.net.URI;
import java.util.Locale;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Android Share Sheet: recebe somente compartilhamentos de texto iniciados pelo usuário.
 *  Não consulta nem acessa o armazenamento de outros aplicativos. */
@CapacitorPlugin(name = "ShareInbox")
public class ShareInboxPlugin extends Plugin {
    private static String pendente;

    public static synchronized boolean receber(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())
                || !"text/plain".equals(intent.getType())) return false;
        CharSequence extra = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        // Não reprocessar o mesmo Intent após rotação/recriação.
        intent.removeExtra(Intent.EXTRA_TEXT);
        if (extra == null || extra.length() == 0) return false;
        pendente = extra.subSequence(0, Math.min(extra.length(), 100000)).toString();
        return true;
    }

    @PluginMethod
    public synchronized void consumir(PluginCall call) {
        JSObject r = new JSObject();
        synchronized (ShareInboxPlugin.class) {
            r.put("texto", pendente == null ? "" : pendente);
            pendente = null;
        }
        call.resolve(r);
    }

    private static final String JW_LIBRARY = "org.jw.jwlibrary.mobile";
    private static final String AJUDA = "https://www.jw.org/pt/ajuda-online/jw-library/";

    static boolean fonteOficial(String link) {
        try {
            URI uri = new URI(link);
            String host = uri.getHost();
            if (host == null) return false;
            host = host.toLowerCase(Locale.ROOT);
            return "https".equalsIgnoreCase(uri.getScheme())
                    && (host.equals("jw.org") || host.equals("www.jw.org") || host.equals("wol.jw.org"))
                    && uri.getUserInfo() == null && (uri.getPort() == -1 || uri.getPort() == 443);
        } catch (Exception e) { return false; }
    }

    @PluginMethod
    public void abrirFonte(PluginCall call) {
        String url = call.getString("url");
        if (!fonteOficial(url)) {
            call.reject("Use somente links HTTPS oficiais de jw.org ou wol.jw.org.", "LINK_INVALIDO");
            return;
        }
        boolean jw = Boolean.TRUE.equals(call.getBoolean("preferirJwLibrary", true));
        getActivity().runOnUiThread(() -> {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.addCategory(Intent.CATEGORY_BROWSABLE);
            if (jw) {
                try {
                    intent.setPackage(JW_LIBRARY);
                    if (intent.resolveActivity(getContext().getPackageManager()) != null) {
                        getActivity().startActivity(intent);
                        JSObject r = new JSObject(); r.put("modo", "jw-library"); call.resolve(r);
                        return;
                    }
                } catch (Exception ignored) { }
            }
            try {
                intent.setPackage(null);
                Intent chooser = Intent.createChooser(intent, "Abrir fonte oficial");
                getActivity().startActivity(chooser);
                JSObject r = new JSObject(); r.put("modo", "seletor"); call.resolve(r);
            } catch (Exception e) {
                call.reject("Nenhum aplicativo pôde abrir esta fonte oficial.", "SEM_APLICATIVO");
            }
        });
    }

    /** Abre a página HTTPS no visor WebView separado, sem ponte com o app. */
    @PluginMethod
    public void abrirFonteInterna(PluginCall call) {
        String url = call.getString("url");
        if (!fonteOficial(url)) {
            call.reject("Use somente links HTTPS oficiais de jw.org ou wol.jw.org.", "LINK_INVALIDO");
            return;
        }
        Boolean escuro = call.getBoolean("escuro");
        getActivity().runOnUiThread(() -> {
            try {
                Intent intent = new Intent(getActivity(), FonteOficialActivity.class);
                intent.putExtra(FonteOficialActivity.EXTRA_URL, url);
                if (escuro != null) intent.putExtra(FonteOficialActivity.EXTRA_DARK, escuro);
                getActivity().startActivity(intent);
                JSObject r = new JSObject(); r.put("modo", "interno"); call.resolve(r);
            } catch (Exception e) {
                call.reject("Não foi possível abrir o visor de fontes oficiais.", "VISOR_INDISPONIVEL");
            }
        });
    }

    @PluginMethod
    public void abrirBiblioteca(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                Intent launch = getContext().getPackageManager().getLaunchIntentForPackage(JW_LIBRARY);
                if (launch != null) {
                    getActivity().startActivity(launch);
                    JSObject r = new JSObject(); r.put("modo", "jw-library"); call.resolve(r);
                    return;
                }
            } catch (Exception ignored) { }
            try {
                Intent chooser = Intent.createChooser(new Intent(Intent.ACTION_VIEW, Uri.parse(AJUDA)), "Abrir ajuda oficial");
                getActivity().startActivity(chooser);
                JSObject r = new JSObject(); r.put("modo", "ajuda"); call.resolve(r);
            } catch (Exception e) {
                call.reject("Não encontrei o JW Library nem um aplicativo para abrir a ajuda.", "SEM_APLICATIVO");
            }
        });
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        if (receber(intent)) notifyListeners("disponivel", new JSObject(), true);
        super.handleOnNewIntent(intent);
    }
}
