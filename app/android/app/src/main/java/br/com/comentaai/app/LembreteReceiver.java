package br.com.comentaai.app;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;

/**
 * Lembretes de reunião do Comenta Aí (ex.: "hoje tem reunião, já
 * preparou seu comentário?").
 *
 * A configuração (ativo, dias da semana, hora, título, texto) fica em
 * SharedPreferences e cada dia escolhido ganha um alarme semanal no
 * AlarmManager. Usamos setAndAllowWhileIdle (inexato, RTC_WAKEUP) de
 * propósito: NÃO pedimos SCHEDULE_EXACT_ALARM — um lembrete de reunião
 * pode atrasar alguns minutos no modo de economia de bateria, e isso é
 * preferível a pedir uma permissão sensível. Ao disparar, mostra a
 * notificação no canal próprio "lembretes" e já reagenda a próxima
 * semana daquele dia. O BootReceiver reagenda tudo após reiniciar.
 *
 * Dias: 1 = segunda ... 7 = domingo (convenção da interface JS).
 */
public class LembreteReceiver extends BroadcastReceiver {

    static final String PREFS = "lembretes";
    static final String CANAL_ID = "lembretes";
    private static final String ACAO = "br.com.comentaai.app.LEMBRETE";
    /** requestCode estável por dia: 7101 (seg) ... 7107 (dom). */
    private static final int REQUEST_BASE = 7100;
    private static final int NOTIFICACAO_BASE = 7300;

    @Override
    public void onReceive(Context context, Intent intent) {
        SharedPreferences prefs = prefs(context);
        if (!prefs.getBoolean("ativo", false)) return;
        int dia = intent != null ? intent.getIntExtra("dia", 0) : 0;
        mostrarNotificacao(context, dia);
        // Reagenda a próxima semana deste dia (ou todos, se o dia não veio).
        if (dia >= 1 && dia <= 7) {
            agendarDia(context, dia, System.currentTimeMillis() + 60_000);
        } else {
            agendarTodos(context);
        }
    }

    // ==================================================================
    // Configuração (SharedPreferences)
    // ==================================================================

    static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static List<Integer> diasSalvos(Context context) {
        List<Integer> dias = new ArrayList<>();
        String csv = prefs(context).getString("dias", "");
        if (csv == null || csv.isEmpty()) return dias;
        for (String parte : csv.split(",")) {
            try {
                int dia = Integer.parseInt(parte.trim());
                if (dia >= 1 && dia <= 7 && !dias.contains(dia)) dias.add(dia);
            } catch (NumberFormatException ignored) { }
        }
        return dias;
    }

    static void salvarConfiguracao(Context context, boolean ativo, List<Integer> dias,
                                   int hora, int minuto, String titulo, String texto) {
        StringBuilder csv = new StringBuilder();
        for (int dia : dias) {
            if (csv.length() > 0) csv.append(',');
            csv.append(dia);
        }
        prefs(context).edit()
                .putBoolean("ativo", ativo)
                .putString("dias", csv.toString())
                .putInt("hora", hora)
                .putInt("minuto", minuto)
                .putString("titulo", titulo)
                .putString("texto", texto)
                .apply();
    }

    // ==================================================================
    // Agendamento
    // ==================================================================

    /** Agenda (ou reagenda) todos os dias salvos; cancela se inativo. */
    static int agendarTodos(Context context) {
        cancelarTodos(context);
        if (!prefs(context).getBoolean("ativo", false)) return 0;
        int agendados = 0;
        for (int dia : diasSalvos(context)) {
            if (agendarDia(context, dia, System.currentTimeMillis())) agendados++;
        }
        return agendados;
    }

    /**
     * Agenda a próxima ocorrência de um dia da semana (1=seg..7=dom) no
     * horário salvo, estritamente depois de {@code depoisDeMs}.
     */
    static boolean agendarDia(Context context, int dia, long depoisDeMs) {
        SharedPreferences prefs = prefs(context);
        if (!prefs.getBoolean("ativo", false)) return false;
        if (!diasSalvos(context).contains(dia)) return false;
        int hora = prefs.getInt("hora", 19);
        int minuto = prefs.getInt("minuto", 0);

        // 1=seg..7=dom -> Calendar: MONDAY=2 ... SATURDAY=7, SUNDAY=1.
        int diaCalendar = dia == 7 ? Calendar.SUNDAY : dia + 1;

        Calendar candidato = Calendar.getInstance();
        candidato.set(Calendar.HOUR_OF_DAY, hora);
        candidato.set(Calendar.MINUTE, minuto);
        candidato.set(Calendar.SECOND, 0);
        candidato.set(Calendar.MILLISECOND, 0);
        int deslocamento = (diaCalendar - candidato.get(Calendar.DAY_OF_WEEK) + 7) % 7;
        candidato.add(Calendar.DAY_OF_YEAR, deslocamento);
        if (candidato.getTimeInMillis() <= depoisDeMs) {
            candidato.add(Calendar.DAY_OF_YEAR, 7);
        }

        AlarmManager alarmManager =
                (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) return false;
        // Inexato de propósito (sem SCHEDULE_EXACT_ALARM): pode atrasar
        // alguns minutos em economia de bateria, mas acorda o aparelho.
        alarmManager.setAndAllowWhileIdle(
                AlarmManager.RTC_WAKEUP,
                candidato.getTimeInMillis(),
                pendingIntentDoDia(context, dia));
        return true;
    }

    static void cancelarTodos(Context context) {
        AlarmManager alarmManager =
                (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        for (int dia = 1; dia <= 7; dia++) {
            PendingIntent pendingIntent = pendingIntentDoDia(context, dia);
            if (alarmManager != null) alarmManager.cancel(pendingIntent);
            pendingIntent.cancel();
        }
    }

    private static PendingIntent pendingIntentDoDia(Context context, int dia) {
        Intent intent = new Intent(context, LembreteReceiver.class);
        intent.setAction(ACAO);
        intent.putExtra("dia", dia);
        return PendingIntent.getBroadcast(
                context,
                REQUEST_BASE + dia,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    // ==================================================================
    // Notificação
    // ==================================================================

    private void mostrarNotificacao(Context context, int dia) {
        SharedPreferences prefs = prefs(context);
        String titulo = prefs.getString("titulo", "Comenta Aí");
        String texto = prefs.getString("texto",
                "Hoje tem reunião. Já preparou seu comentário?");

        criarCanal(context);

        Intent abrirApp = new Intent(context, MainActivity.class);
        abrirApp.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent toque = PendingIntent.getActivity(
                context,
                7200,
                abrirApp,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        NotificationCompat.Builder builder =
                new NotificationCompat.Builder(context, CANAL_ID)
                        .setSmallIcon(R.mipmap.ic_launcher)
                        .setContentTitle(titulo)
                        .setContentText(texto)
                        .setStyle(new NotificationCompat.BigTextStyle().bigText(texto))
                        .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                        .setContentIntent(toque)
                        .setAutoCancel(true);

        try {
            NotificationManagerCompat.from(context)
                    .notify(NOTIFICACAO_BASE + Math.max(dia, 0), builder.build());
        } catch (SecurityException e) {
            // Sem permissão de notificações (Android 13+): nada a mostrar.
            // O lembrete continua agendado para as próximas semanas.
        }
    }

    static void criarCanal(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager =
                (NotificationManager) context.getSystemService(
                        Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        if (manager.getNotificationChannel(CANAL_ID) != null) return;
        NotificationChannel canal = new NotificationChannel(
                CANAL_ID,
                "Lembretes de reunião",
                NotificationManager.IMPORTANCE_DEFAULT);
        canal.setDescription("Avisos nos dias e horário que você escolher "
                + "para preparar seus comentários.");
        manager.createNotificationChannel(canal);
    }
}
