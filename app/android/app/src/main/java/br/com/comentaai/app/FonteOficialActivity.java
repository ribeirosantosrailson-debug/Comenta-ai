package br.com.comentaai.app;

import android.content.res.Configuration;
import android.graphics.Color;
import android.net.http.SslError;
import android.os.Bundle;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.SslErrorHandler;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import java.net.URI;
import java.io.ByteArrayInputStream;
import java.util.Collections;
import java.util.Locale;

/**
 * Visor normal de navegação, independente do WebView Capacitor.
 * Não lê o DOM, não injeta scripts, não possui ponte JS/IA, não copia artigos
 * e não converte nenhum conteúdo da página em dados do Comenta Aí.
 * As páginas e os recursos são renderizados diretamente pelo motor WebView.
 */
public final class FonteOficialActivity extends AppCompatActivity {
    static final String EXTRA_URL = "fonte_url";
    static final String EXTRA_DARK = "fonte_dark";
    private WebView web;
    private TextView fonte;
    private ProgressBar progresso;
    private LinearLayout falha;
    private TextView mensagemFalha;
    private String urlAtual;
    private boolean falhou;
    private int fundo, texto, primario, superficie;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        String inicial = state != null ? state.getString(EXTRA_URL) : getIntent().getStringExtra(EXTRA_URL);
        if (!ShareInboxPlugin.fonteOficial(inicial)) {
            Toast.makeText(this, "Endereço não autorizado. Abra uma fonte HTTPS oficial.", Toast.LENGTH_LONG).show();
            finish();
            return;
        }
        boolean sistemaEscuro = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
        boolean escuro = getIntent().getBooleanExtra(EXTRA_DARK, sistemaEscuro);
        fundo = Color.parseColor(escuro ? "#111218" : "#F8F9FC");
        superficie = Color.parseColor(escuro ? "#191B24" : "#FFFFFF");
        texto = Color.parseColor(escuro ? "#F4F4F7" : "#20212A");
        primario = Color.parseColor(escuro ? "#A69BFF" : "#5146A5");

        EdgeToEdge.enable(this);
        LinearLayout raiz = new LinearLayout(this);
        raiz.setOrientation(LinearLayout.VERTICAL);
        raiz.setBackgroundColor(fundo);
        ViewCompat.setOnApplyWindowInsetsListener(raiz, (v, windowInsets) -> {
            Insets medidas = windowInsets.getInsets(WindowInsetsCompat.Type.systemBars()
                    | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
            v.setPadding(medidas.left, medidas.top, medidas.right, medidas.bottom);
            return windowInsets;
        });
        WindowInsetsControllerCompat barras = new WindowInsetsControllerCompat(getWindow(), raiz);
        barras.setAppearanceLightStatusBars(!escuro);
        barras.setAppearanceLightNavigationBars(!escuro);

        LinearLayout toolbar = new LinearLayout(this);
        toolbar.setGravity(Gravity.CENTER_VERTICAL);
        toolbar.setPadding(dp(4), 0, dp(4), 0);
        toolbar.setBackgroundColor(superficie);
        Button voltar = botao("‹ Voltar");
        voltar.setContentDescription("Voltar à página anterior ou fechar o visor");
        voltar.setOnClickListener(v -> voltar());
        Button fechar = botao("Fechar");
        fechar.setContentDescription("Fechar fonte oficial e voltar ao Comenta Aí");
        fechar.setOnClickListener(v -> finish());
        toolbar.addView(voltar, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(52)));
        LinearLayout titulo = new LinearLayout(this);
        titulo.setOrientation(LinearLayout.VERTICAL);
        titulo.setGravity(Gravity.CENTER);
        TextView rotulo = new TextView(this);
        rotulo.setText("Fonte oficial");
        rotulo.setTextSize(15);
        rotulo.setTextColor(texto);
        rotulo.setTypeface(android.graphics.Typeface.DEFAULT, android.graphics.Typeface.BOLD);
        fonte = new TextView(this);
        fonte.setTextSize(12);
        fonte.setTextColor(primario);
        fonte.setSingleLine(true);
        fonte.setEllipsize(TextUtils.TruncateAt.END);
        titulo.addView(rotulo);
        titulo.addView(fonte);
        toolbar.addView(titulo, new LinearLayout.LayoutParams(0, dp(56), 1f));
        toolbar.addView(fechar, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(52)));
        raiz.addView(toolbar);

        progresso = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progresso.setMax(100);
        progresso.setProgressTintList(android.content.res.ColorStateList.valueOf(primario));
        progresso.setContentDescription("Carregando fonte oficial");
        raiz.addView(progresso, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(3)));

        FrameLayout conteudo = new FrameLayout(this);
        web = new WebView(this);
        web.setBackgroundColor(Color.WHITE); // a própria fonte decide a aparência do documento
        conteudo.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        falha = new LinearLayout(this);
        falha.setOrientation(LinearLayout.VERTICAL);
        falha.setGravity(Gravity.CENTER);
        falha.setPadding(dp(24), dp(24), dp(24), dp(24));
        falha.setBackgroundColor(fundo);
        mensagemFalha = new TextView(this);
        mensagemFalha.setTextSize(16);
        mensagemFalha.setTextColor(texto);
        mensagemFalha.setGravity(Gravity.CENTER);
        falha.addView(mensagemFalha, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        Button tentar = botao("Tentar novamente");
        tentar.setOnClickListener(v -> carregar(urlAtual));
        falha.addView(tentar);
        falha.setVisibility(View.GONE);
        conteudo.addView(falha, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        raiz.addView(conteudo, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        setContentView(raiz);
        ViewCompat.requestApplyInsets(raiz);

        configurarWeb();
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() { voltar(); }
        });
        carregar(inicial);
    }

    private int dp(int px) { return Math.round(px * getResources().getDisplayMetrics().density); }

    private Button botao(String titulo) {
        Button b = new Button(this);
        b.setText(titulo);
        b.setAllCaps(false);
        b.setTextSize(13);
        b.setTextColor(primario);
        b.setMinHeight(dp(48));
        b.setMinimumWidth(dp(48));
        b.setPadding(dp(8), 0, dp(8), 0);
        b.setBackgroundColor(Color.TRANSPARENT);
        return b;
    }

    @SuppressWarnings("deprecation")
    private void configurarWeb() {
        WebSettings s = web.getSettings();
        // JS do site pode ser necessário para sua própria experiência de leitura.
        // Jamais se adiciona uma função JavaScriptInterface ou código do app à página.
        s.setJavaScriptEnabled(true);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setSupportMultipleWindows(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setAllowFileAccessFromFileURLs(false);
        s.setAllowUniversalAccessFromFileURLs(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        s.setDomStorageEnabled(false);
        s.setDatabaseEnabled(false);
        s.setSaveFormData(false);
        s.setGeolocationEnabled(false);
        s.setMediaPlaybackRequiresUserGesture(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        s.setSupportZoom(true);
        s.setSafeBrowsingEnabled(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        web.removeJavascriptInterface("searchBoxJavaBridge_");
        web.removeJavascriptInterface("accessibility");
        web.removeJavascriptInterface("accessibilityTraversal");

        web.setDownloadListener((url, agent, disposition, mime, length) ->
                avisar("O visor não baixa publicações. Consulte as opções do site oficial ou do JW Library."));
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                if (!req.isForMainFrame()) return false;
                return impedirDestino(req.getUrl().toString());
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                // Barreira somente de navegação principal, inclusive POST iniciado
                // pela página. Não se lê/intercepta o conteúdo da fonte oficial.
                if (req.isForMainFrame() && !ShareInboxPlugin.fonteOficial(req.getUrl().toString())) {
                    runOnUiThread(() -> avisar("Endereço externo bloqueado no visor."));
                    return new WebResourceResponse("text/plain", "UTF-8", 403, "Forbidden",
                            Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
                }
                return null;
            }
            @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                // Segunda barreira para redirecionamentos ou navegação não interceptada.
                if (!ShareInboxPlugin.fonteOficial(url)) {
                    view.stopLoading();
                    mostrarFalha("A fonte redirecionou para um endereço não autorizado.");
                    return;
                }
                urlAtual = url;
                fonte.setText(host(url));
                falhou = false;
                falha.setVisibility(View.GONE);
                progresso.setVisibility(View.VISIBLE);
            }
            @Override public void onPageFinished(WebView view, String url) {
                progresso.setVisibility(View.INVISIBLE);
                if (!falhou && ShareInboxPlugin.fonteOficial(url)) fonte.setText(host(url));
            }
            @Override public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
                handler.cancel(); // nunca permitir certificados inválidos
                mostrarFalha("Não foi possível confirmar a conexão segura com a fonte oficial.");
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError error) {
                if (req.isForMainFrame()) mostrarFalha("Não foi possível carregar a fonte oficial. Verifique a conexão.");
            }
            @Override public void onReceivedHttpError(WebView view, WebResourceRequest req, WebResourceResponse response) {
                if (req.isForMainFrame()) mostrarFalha("A fonte oficial respondeu com erro HTTP " + response.getStatusCode() + ".");
            }
            @android.annotation.TargetApi(27)
            @Override public void onSafeBrowsingHit(WebView view, WebResourceRequest req, int threatType,
                    android.webkit.SafeBrowsingResponse callback) {
                callback.backToSafety(false);
                if (req.isForMainFrame()) mostrarFalha("O sistema de segurança bloqueou esta página.");
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onProgressChanged(WebView view, int percentual) {
                if (falhou) return;
                progresso.setProgress(percentual);
                progresso.setVisibility(percentual >= 100 ? View.INVISIBLE : View.VISIBLE);
            }
            @Override public boolean onCreateWindow(WebView view, boolean dialog, boolean gesto, android.os.Message result) {
                avisar("Novas janelas não são abertas automaticamente no visor.");
                return false;
            }
            @Override public void onPermissionRequest(PermissionRequest request) { request.deny(); }
            @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                callback.invoke(origin, false, false);
            }
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<android.net.Uri[]> cb, FileChooserParams p) {
                cb.onReceiveValue(null);
                return true;
            }
        });
    }

    private boolean impedirDestino(String url) {
        if (ShareInboxPlugin.fonteOficial(url)) return false;
        avisar("O visor abre somente jw.org e wol.jw.org. Esse endereço foi bloqueado.");
        return true;
    }

    private static String host(String url) {
        try {
            String h = new URI(url).getHost();
            return h != null ? h.toLowerCase(Locale.ROOT) : "jw.org";
        } catch (Exception e) { return "jw.org"; }
    }

    private void carregar(String url) {
        if (!ShareInboxPlugin.fonteOficial(url)) {
            mostrarFalha("Endereço não autorizado.");
            return;
        }
        urlAtual = url;
        fonte.setText(host(url));
        falhou = false;
        falha.setVisibility(View.GONE);
        progresso.setProgress(0);
        progresso.setVisibility(View.VISIBLE);
        web.loadUrl(url);
    }

    private void mostrarFalha(String msg) {
        falhou = true;
        mensagemFalha.setText(msg);
        falha.setVisibility(View.VISIBLE);
        progresso.setVisibility(View.INVISIBLE);
    }

    private void avisar(String msg) { Toast.makeText(this, msg, Toast.LENGTH_LONG).show(); }

    private void voltar() {
        if (web != null && web.canGoBack()) {
            falha.setVisibility(View.GONE);
            web.goBack();
        } else finish();
    }

    @Override protected void onSaveInstanceState(Bundle out) {
        // Apenas o endereço; não persistimos o WebView ou o documento renderizado.
        if (ShareInboxPlugin.fonteOficial(urlAtual)) out.putString(EXTRA_URL, urlAtual);
        super.onSaveInstanceState(out);
    }

    @Override protected void onPause() {
        if (web != null) web.onPause();
        super.onPause();
    }

    @Override protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
    }

    @Override protected void onDestroy() {
        if (web != null) {
            web.stopLoading();
            web.onPause();
            ViewGroup parent = (ViewGroup) web.getParent();
            if (parent != null) parent.removeView(web);
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}
