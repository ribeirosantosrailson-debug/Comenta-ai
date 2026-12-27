package br.com.comentaai.app;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Plugin próprio registra ANTES do super.onCreate(): o
        // registerPlugin() da BridgeActivity alimenta o builder que é
        // consumido na criação da bridge (load() dentro do
        // super.onCreate). Registrar depois, na bridge viva, cria a
        // instância mas NÃO injeta a interface JS na WebView — o botão
        // cai no vazio em qualquer aparelho (lição do Achou Oferta,
        // POCO e Motorola, 14/12/2026).
        // Atualizador OTA: baixa o APK novo e abre o instalador.
        registerPlugin(AppUpdaterPlugin.class);
        registerPlugin(CredenciaisPlugin.class);
        registerPlugin(ShareInboxPlugin.class);
        registerPlugin(InlineReaderPlugin.class);
        ShareInboxPlugin.receber(getIntent());
        // Voz: ditado, leitura em voz alta e gravação de treino.
        registerPlugin(VozPlugin.class);
        // Lembretes de reunião (AlarmManager + notificação).
        registerPlugin(LembretesPlugin.class);
        // Aparelho: tela acesa no Modo reunião e compartilhamento.
        registerPlugin(AparelhoPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
