package br.com.comentaai.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Reagenda os lembretes de reunião quando o aparelho reinicia.
 *
 * Alarmes do AlarmManager não sobrevivem a um reboot; sem isto, os
 * lembretes sumiriam silenciosamente até a pessoa abrir o app de novo.
 * A configuração vem das SharedPreferences (ver LembreteReceiver).
 * Requer RECEIVE_BOOT_COMPLETED no AndroidManifest.
 */
public class BootReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        if (!Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())) return;
        LembreteReceiver.agendarTodos(context);
    }
}
