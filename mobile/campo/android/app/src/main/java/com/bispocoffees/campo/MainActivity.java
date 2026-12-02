package com.bispocoffees.campo;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(VisitSpeechPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
