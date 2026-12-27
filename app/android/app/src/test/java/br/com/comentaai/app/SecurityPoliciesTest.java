package br.com.comentaai.app;

import org.junit.Test;
import static org.junit.Assert.*;

public class SecurityPoliciesTest {
    private static final String APK = "https://koxaensqziukcgisreoy.supabase.co/storage/v1/object/public/app-releases/comenta-ai/comenta-ai-1.3.0.apk";
    @Test public void otaOnlyOwnHttpsChannel() {
        assertTrue(AppUpdaterPlugin.urlAutorizada(APK));
        assertFalse(AppUpdaterPlugin.urlAutorizada(APK.replace("https:", "http:")));
        assertFalse(AppUpdaterPlugin.urlAutorizada(APK.replace("koxaensqziukcgisreoy.supabase.co", "evil.example")));
        assertFalse(AppUpdaterPlugin.urlAutorizada(APK.replace("/comenta-ai/", "/")));
        assertFalse(AppUpdaterPlugin.urlAutorizada(APK+"?redirect=other"));
        assertFalse(AppUpdaterPlugin.urlAutorizada(APK.replace("comenta-ai-1.3.0.apk", "../other.apk")));
        assertFalse(AppUpdaterPlugin.urlAutorizada(APK.replace("https://", "https://evil@")));
        assertFalse(AppUpdaterPlugin.urlAutorizada(null));
    }
    @Test public void sourceOnlyOfficialHttps() {
        assertTrue(ShareInboxPlugin.fonteOficial("https://www.jw.org/pt/"));
        assertTrue(ShareInboxPlugin.fonteOficial("https://wol.jw.org/pt/"));
        assertTrue(ShareInboxPlugin.fonteOficial("https://wol.jw.org/pt/wol/meetings/r5/lp-t/2026/52"));
        assertFalse(ShareInboxPlugin.fonteOficial("file:///sdcard/documento.html"));
        assertFalse(ShareInboxPlugin.fonteOficial("javascript:alert(1)"));
        assertFalse(ShareInboxPlugin.fonteOficial("https://wol.jw.org.evil.example/pt/"));
        assertFalse(ShareInboxPlugin.fonteOficial("https://jw.org.evil.example/pt/"));
        assertFalse(ShareInboxPlugin.fonteOficial("https://www.jw.org@evil.example/pt/"));
        assertFalse(ShareInboxPlugin.fonteOficial("http://wol.jw.org/pt/"));
        assertFalse(ShareInboxPlugin.fonteOficial("https://jw.org:8080/pt/"));
        assertFalse(ShareInboxPlugin.fonteOficial("jwlibrary://unknown"));
        assertFalse(ShareInboxPlugin.fonteOficial(null));
    }
    @Test public void inlineReaderBoundsAreScaledAndClipped() {
        assertArrayEquals(new int[]{20,140,620,740},InlineReaderPlugin.calcularLimites(10,50,300,300,360,720,1200,0,40,720,1280));
        assertArrayEquals(new int[]{0,40,720,1240},InlineReaderPlugin.calcularLimites(-100,-100,1000,1000,360,720,1200,0,40,720,1280));
        assertArrayEquals(new int[]{0,0,0,0},InlineReaderPlugin.calcularLimites(0,900,300,300,360,720,1200,0,40,720,1280));
        assertArrayEquals(new int[]{0,0,0,0},InlineReaderPlugin.calcularLimites(0,0,300,300,0,720,1200,0,40,720,1280));
        assertArrayEquals(new int[]{0,0,0,0},InlineReaderPlugin.calcularLimites(Double.NaN,0,300,300,360,720,1200,0,40,720,1280));
    }
}
