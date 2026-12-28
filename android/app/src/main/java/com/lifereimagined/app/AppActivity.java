package com.lifereimagined.app;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class AppActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(ApkInstallerPlugin.class);
        registerPlugin(PauseGuardPlugin.class);
        registerPlugin(BackupPlugin.class);
        registerPlugin(PaymentNoticesPlugin.class);
        registerPlugin(PeopleTimePlugin.class);
        registerPlugin(StretchNudgePlugin.class);
        registerPlugin(CalmPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().setBackgroundColor(android.graphics.Color.TRANSPARENT);
        }
    }
}
