package br.com.comentaai.app;

import android.graphics.Color;
import android.graphics.Rect;
import android.net.Uri;
import android.net.http.SslError;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.*;
import android.widget.FrameLayout;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayInputStream;
import java.util.Collections;

/** Visor nativo sobre uma região explicitamente reservada pelo React.
 * Nenhuma ponte JS, injeção de scripts, leitura do DOM ou extração. */
@CapacitorPlugin(name="InlineReader")
public class InlineReaderPlugin extends Plugin {
    private FrameLayout slot;
    private WebView reader;
    private JSObject bounds;
    private String lastUrl;
    private String session;
    private boolean failed;
    private final View.OnLayoutChangeListener layout=(v,l,t,r,b,ol,ot,or,ob)->posicionar();

    static int[] calcularLimites(double left,double top,double width,double height,double viewportWidth,
                         int webWidth,int webHeight,int originX,int originY,int rootWidth,int rootHeight) {
        if (!Double.isFinite(left)||!Double.isFinite(top)||!Double.isFinite(width)||!Double.isFinite(height)
                ||!Double.isFinite(viewportWidth)||viewportWidth<=0||width<=0||height<=0||webWidth<=0||webHeight<=0)
            return new int[4];
        double scale=webWidth/viewportWidth;
        if (!Double.isFinite(scale)||scale<=0||scale>20) return new int[4];
        double l=Math.max(0,Math.max(originX,originX+left*scale));
        double t=Math.max(0,Math.max(originY,originY+top*scale));
        double r=Math.min(rootWidth,Math.min(originX+webWidth,originX+(left+width)*scale));
        double b=Math.min(rootHeight,Math.min(originY+webHeight,originY+(top+height)*scale));
        if(r<=l||b<=t)return new int[4];
        return new int[]{(int)Math.ceil(l),(int)Math.ceil(t),(int)Math.floor(r),(int)Math.floor(b)};
    }
    static Rect calcular(double left,double top,double width,double height,double viewportWidth,
                         int webWidth,int webHeight,int originX,int originY,int rootWidth,int rootHeight) {
        int[] p=calcularLimites(left,top,width,height,viewportWidth,webWidth,webHeight,originX,originY,rootWidth,rootHeight);
        return new Rect(p[0],p[1],p[2],p[3]);
    }
    private FrameLayout root(){return getActivity().findViewById(android.R.id.content);}
    private WebView main(){return getBridge()==null?null:getBridge().getWebView();}
    private void emitir(String status,String url,String msg){
        JSObject e=new JSObject();e.put("status",status);if(session!=null)e.put("session",session);
        if(ShareInboxPlugin.fonteOficial(url)) e.put("url",url);
        if(msg!=null)e.put("message",msg);notifyListeners("estado",e);
    }
    private void posicionar(){
        if(slot==null||bounds==null)return;
        FrameLayout root=root();WebView main=main();
        if(root==null||main==null)return;
        int[] p=new int[2], q=new int[2];main.getLocationInWindow(p);root.getLocationInWindow(q);
        Rect r=calcular(bounds.optDouble("left",Double.NaN),bounds.optDouble("top",Double.NaN),
          bounds.optDouble("width",Double.NaN),bounds.optDouble("height",Double.NaN),
          bounds.optDouble("viewportWidth",Double.NaN),main.getWidth(),main.getHeight(),
          p[0]-q[0],p[1]-q[1],root.getWidth(),root.getHeight());
        if(r.isEmpty()){slot.setVisibility(View.GONE);return;}
        FrameLayout.LayoutParams lp=new FrameLayout.LayoutParams(r.width(),r.height());
        lp.leftMargin=r.left;lp.topMargin=r.top;ViewGroup.LayoutParams old=slot.getLayoutParams();
        if(!(old instanceof FrameLayout.LayoutParams)||old.width!=lp.width||old.height!=lp.height||((FrameLayout.LayoutParams)old).leftMargin!=lp.leftMargin||((FrameLayout.LayoutParams)old).topMargin!=lp.topMargin)slot.setLayoutParams(lp);
        if(slot.getVisibility()!=View.VISIBLE)slot.setVisibility(View.VISIBLE);
    }
    @PluginMethod public void abrir(PluginCall call){
        String url=call.getString("url"); JSObject b=call.getObject("bounds");
        if(!ShareInboxPlugin.fonteOficial(url)||b==null){call.reject("Fonte ou região inválida.");return;}
        getActivity().runOnUiThread(()->{
            try {
              destruir(); bounds=b; lastUrl=url; session=call.getString("session"); failed=false;
              FrameLayout parent=root(); if(parent==null)throw new IllegalStateException();
              slot=new FrameLayout(getContext());slot.setClipChildren(true);slot.setClipToPadding(true);
              reader=new WebView(getContext());reader.setBackgroundColor(Color.WHITE);
              slot.addView(reader,new FrameLayout.LayoutParams(-1,-1));
              parent.addView(slot,new FrameLayout.LayoutParams(1,1));
              // Não se sobrepõe às demais áreas da tela. React atualiza a região ao rolar/medir.
              slot.bringToFront();parent.addOnLayoutChangeListener(layout);main().addOnLayoutChangeListener(layout);
              configurar();posicionar();emitir("loading",url,null);reader.loadUrl(url);call.resolve();
            }catch(Exception e){destruir();call.reject("Não foi possível abrir o leitor integrado.");}
        });
    }
    @PluginMethod public void mover(PluginCall call){
        JSObject b=call.getObject("bounds"); if(b==null){call.reject("Região inválida.");return;}
        getActivity().runOnUiThread(()->{if(call.getString("session")==null||call.getString("session").equals(session)){bounds=b;posicionar();}call.resolve();});
    }
    @PluginMethod public void ocultar(PluginCall call){getActivity().runOnUiThread(()->{if(call.getString("session")==null||call.getString("session").equals(session))destruir();call.resolve();});}
    @PluginMethod public void voltar(PluginCall call){getActivity().runOnUiThread(()->{
        boolean back=reader!=null&&reader.canGoBack(); if(back)reader.goBack();
        JSObject r=new JSObject();r.put("canGoBack",back);call.resolve(r);
    });}
    @PluginMethod public void recarregar(PluginCall call){getActivity().runOnUiThread(()->{
        if(reader!=null&&ShareInboxPlugin.fonteOficial(lastUrl)){failed=false;reader.setVisibility(View.VISIBLE);reader.loadUrl(lastUrl);} call.resolve();
    });}
    private void erro(String msg){failed=true;if(reader!=null)reader.setVisibility(View.INVISIBLE);emitir("error",lastUrl,msg);}
    @SuppressWarnings("deprecation") private void configurar(){
        WebSettings s=reader.getSettings();
        s.setJavaScriptEnabled(true); // somente os scripts do site; jamais do app
        s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setAllowFileAccessFromFileURLs(false);
        s.setAllowUniversalAccessFromFileURLs(false);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setJavaScriptCanOpenWindowsAutomatically(false);s.setSupportMultipleWindows(false);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);s.setDomStorageEnabled(false);s.setDatabaseEnabled(false);
        s.setSaveFormData(false);s.setGeolocationEnabled(false);s.setMediaPlaybackRequiresUserGesture(true);
        s.setSafeBrowsingEnabled(true);s.setBuiltInZoomControls(true);s.setDisplayZoomControls(false);
        CookieManager.getInstance().setAcceptThirdPartyCookies(reader,false);
        reader.removeJavascriptInterface("searchBoxJavaBridge_");reader.removeJavascriptInterface("accessibility");
        reader.removeJavascriptInterface("accessibilityTraversal");
        reader.setDownloadListener((u,a,d,m,l)->emitir("warning",lastUrl,"Downloads não são realizados pelo leitor."));
        reader.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest req){
                if(req.isForMainFrame()&&!ShareInboxPlugin.fonteOficial(req.getUrl().toString())){
                    if(v==reader)emitir("warning",lastUrl,"Endereço externo bloqueado.");return true;}return false;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest req){
                // Bloqueio apenas de destino principal, nunca lemos recursos/documentos.
                if(req.isForMainFrame()&&!ShareInboxPlugin.fonteOficial(req.getUrl().toString())){
                    v.post(()->{if(v==reader)emitir("warning",lastUrl,"Endereço externo bloqueado.");});
                    return new WebResourceResponse("text/plain","UTF-8",403,"Forbidden",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));
                }return null;
            }
            @Override public void onPageStarted(WebView v,String url,android.graphics.Bitmap icon){
                if(v!=reader)return;
                if(!ShareInboxPlugin.fonteOficial(url)){v.stopLoading();erro("Redirecionamento externo bloqueado.");return;}
                lastUrl=url;failed=false;v.setVisibility(View.VISIBLE);emitir("loading",url,null);
            }
            @Override public void onPageFinished(WebView v,String url){
                if(v==reader&&!failed&&ShareInboxPlugin.fonteOficial(url))emitir("ready",url,null);
            }
            @Override public void onReceivedSslError(WebView v,SslErrorHandler handler,SslError err){handler.cancel();if(v==reader)erro("Conexão segura não confirmada.");}
            @Override public void onReceivedError(WebView v,WebResourceRequest req,WebResourceError err){
                if(v==reader&&req.isForMainFrame())erro("Não foi possível carregar a fonte oficial. Verifique a internet.");
            }
            @Override public void onReceivedHttpError(WebView v,WebResourceRequest req,WebResourceResponse res){
                if(v==reader&&req.isForMainFrame())erro("A fonte oficial retornou HTTP "+res.getStatusCode()+".");
            }
            @android.annotation.TargetApi(27)
            @Override public void onSafeBrowsingHit(WebView v,WebResourceRequest req,int threat,SafeBrowsingResponse cb){
                cb.backToSafety(false);if(req.isForMainFrame()&&v==reader)erro("Página bloqueada pelo sistema de segurança.");
            }
        });
        reader.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onCreateWindow(WebView v,boolean dialog,boolean gesto,android.os.Message result){emitir("warning",lastUrl,"Novas janelas não são abertas automaticamente.");return false;}
            @Override public void onPermissionRequest(PermissionRequest req){req.deny();}
            @Override public void onGeolocationPermissionsShowPrompt(String origin,GeolocationPermissions.Callback cb){cb.invoke(origin,false,false);}
            @Override public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> cb,FileChooserParams p){cb.onReceiveValue(null);return true;}
        });
    }
    private void destruir(){
        if(slot!=null){
            FrameLayout p=root();if(p!=null)p.removeOnLayoutChangeListener(layout);
            WebView m=main();if(m!=null)m.removeOnLayoutChangeListener(layout);
            ViewGroup parent=(ViewGroup)slot.getParent();if(parent!=null)parent.removeView(slot);
        }
        if(reader!=null){reader.stopLoading();reader.onPause();slot.removeView(reader);reader.destroy();reader=null;}
        slot=null;bounds=null;lastUrl=null;session=null;failed=false;
    }
    @Override protected void handleOnPause(){if(reader!=null)reader.onPause();super.handleOnPause();}
    @Override protected void handleOnResume(){if(reader!=null){reader.onResume();posicionar();}super.handleOnResume();}
    @Override protected void handleOnDestroy(){destruir();super.handleOnDestroy();}
}
