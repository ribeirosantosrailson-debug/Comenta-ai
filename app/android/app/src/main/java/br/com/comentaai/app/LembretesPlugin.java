package br.com.comentaai.app;

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONException;

/**
 * Lembretes de reunião do Comenta Aí.
 *
 * Interface JS (src/lib/lembretes.ts):
 *   agendar({ ativo, dias: [1..7 seg..dom], hora, minuto, titulo, texto })
 *   pedirPermissaoNotificacoes() -> { concedida }
 *   estado() -> { permissaoNotificacoes, agendados }
 *
 * O agendamento em si (AlarmManager inexacto, canal "lembretes",
 * reagendamento semanal e após reboot) vive em LembreteReceiver /
 * BootReceiver. A permissão POST_NOTIFICATIONS (Android 13+) só é
 * pedida quando a pessoa ativa os lembretes — nunca na abertura.
 */
@CapacitorPlugin(
        name = "Lembretes",
        permissions = @Permission(
                strings = { Manifest.permission.POST_NOTIFICATIONS },
                alias = "notificacoes"))
public class LembretesPlugin extends Plugin {

    @PluginMethod
    public void agendar(PluginCall call) {
        boolean ativo = Boolean.TRUE.equals(call.getBoolean("ativo", false));
        int hora = call.getInt("hora", 19);
        int minuto = call.getInt("minuto", 0);
        String titulo = call.getString("titulo", "Comenta Aí");
        String texto = call.getString("texto",
                "Hoje tem reunião. Já preparou seu comentário?");

        if (hora < 0 || hora > 23 || minuto < 0 || minuto > 59) {
            call.reject("Horário do lembrete inválido.", "HORARIO_INVALIDO");
            return;
        }

        List<Integer> dias = new ArrayList<>();
        JSArray diasJs = call.getArray("dias");
        if (diasJs != null) {
            for (int i = 0; i < diasJs.length(); i++) {
                try {
                    int dia = diasJs.getInt(i);
                    if (dia >= 1 && dia <= 7 && !dias.contains(dia)) dias.add(dia);
                } catch (JSONException ignored) {
                    // item inválido na lista: ignora, mantém os válidos
                }
            }
        }
        if (ativo && dias.isEmpty()) {
            call.reject("Escolha pelo menos um dia da semana para o lembrete.",
                    "SEM_DIAS");
            return;
        }

        LembreteReceiver.salvarConfiguracao(
                getContext(), ativo, dias, hora, minuto, titulo, texto);
        int agendados = ativo ? LembreteReceiver.agendarTodos(getContext()) : 0;
        if (!ativo) {
            LembreteReceiver.cancelarTodos(getContext());
        }

        JSObject resultado = new JSObject();
        resultado.put("ok", true);
        resultado.put("agendados", agendados);
        call.resolve(resultado);
    }

    @PluginMethod
    public void pedirPermissaoNotificacoes(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            // Antes do Android 13 não há permissão em tempo de execução;
            // vale o liga/desliga geral de notificações do app.
            JSObject resultado = new JSObject();
            resultado.put("concedida",
                    NotificationManagerCompat.from(getContext())
                            .areNotificationsEnabled());
            call.resolve(resultado);
            return;
        }
        if (getPermissionState("notificacoes") == PermissionState.GRANTED) {
            JSObject resultado = new JSObject();
            resultado.put("concedida", true);
            call.resolve(resultado);
            return;
        }
        requestPermissionForAlias("notificacoes", call, "notificacoesCallback");
    }

    @PermissionCallback
    private void notificacoesCallback(PluginCall call) {
        JSObject resultado = new JSObject();
        resultado.put("concedida",
                getPermissionState("notificacoes") == PermissionState.GRANTED);
        call.resolve(resultado);
    }

    @PluginMethod
    public void estado(PluginCall call) {
        boolean permissao;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            permissao = ContextCompat.checkSelfPermission(
                    getContext(), Manifest.permission.POST_NOTIFICATIONS)
                    == PackageManager.PERMISSION_GRANTED;
        } else {
            permissao = true;
        }
        // Mesmo com a permissão, se a pessoa desligou as notificações do
        // app nas configurações, o lembrete não aparece: dizer a verdade.
        permissao = permissao
                && NotificationManagerCompat.from(getContext())
                        .areNotificationsEnabled();

        boolean ativo = LembreteReceiver.prefs(getContext())
                .getBoolean("ativo", false);
        int agendados = ativo
                ? LembreteReceiver.diasSalvos(getContext()).size()
                : 0;

        JSObject resultado = new JSObject();
        resultado.put("permissaoNotificacoes", permissao);
        resultado.put("agendados", agendados);
        call.resolve(resultado);
    }
}
