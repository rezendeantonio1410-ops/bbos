package com.bispocoffees.campo;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.speech.RecognizerIntent;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;

/** Uses Android's explicit speech dialog; no background recording or stored audio. */
@CapacitorPlugin(name = "VisitSpeech")
public class VisitSpeechPlugin extends Plugin {
    private boolean running = false;

    @PluginMethod
    public void recognize(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (running) {
                call.reject("Uma gravação de relato já está em andamento.");
                return;
            }
            Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "pt-BR");
            intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
            intent.putExtra(RecognizerIntent.EXTRA_PROMPT, "Conte como foi a visita. Você poderá revisar o texto antes de salvar.");
            running = true;
            try {
                startActivityForResult(call, intent, "speechResult");
            } catch (ActivityNotFoundException error) {
                running = false;
                call.reject("Ative um serviço de reconhecimento de voz no Android ou use o microfone do teclado.", error);
            } catch (Exception error) {
                running = false;
                call.reject("Não foi possível abrir a gravação do relato. Tente novamente.", error);
            }
        });
    }

    @ActivityCallback
    private void speechResult(PluginCall call, ActivityResult result) {
        running = false;
        if (call == null) return;
        JSObject response = new JSObject();
        Intent data = result.getData();
        ArrayList<String> matches = data == null ? null : data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
        boolean cancelled = result.getResultCode() != Activity.RESULT_OK;
        response.put("cancelled", cancelled);
        response.put("text", !cancelled && matches != null && !matches.isEmpty() ? matches.get(0) : "");
        call.resolve(response);
    }
}
