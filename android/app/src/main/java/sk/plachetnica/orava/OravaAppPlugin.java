package sk.plachetnica.orava;

import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import android.app.PendingIntent;
import android.content.Context;
import android.content.pm.PackageInstaller;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Natívne služby pre hru (JS: registerPlugin('OravaApp')):
 *  - exit(): ukončenie hry z menu,
 *  - installUpdate({ url }): stiahne novú verziu APK z GitHub Releases a otvorí systémový inštalátor
 *    a nainštaluje ju cez PackageInstaller (Android vždy vyžaduje potvrdenie používateľa – zobrazí ho UpdateReceiver;
 *    pri prvom použití aj povolenie „Inštalovať neznáme aplikácie“).
 */
@CapacitorPlugin(name = "OravaApp")
public class OravaAppPlugin extends Plugin {
    private static final String ALLOWED = "https://github.com/malecpte-prog/plachetnica-orava/releases/download/";

    @PluginMethod
    public void exit(PluginCall call) {
        call.resolve();
        getActivity().runOnUiThread(() -> getActivity().finishAndRemoveTask());
    }

    @PluginMethod
    public void installUpdate(PluginCall call) {
        String url = call.getString("url", "");
        if (!url.startsWith(ALLOWED)) { call.reject("neplatná adresa"); return; }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getContext().getPackageManager().canRequestPackageInstalls()) {
            Intent s = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName()));
            s.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(s);
            call.reject("povolenie");
            return;
        }
        new Thread(() -> {
            try {
                File dir = new File(getContext().getCacheDir(), "update");
                dir.mkdirs();
                File apk = new File(dir, "Plachetnica-Orava.apk");
                HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                c.setInstanceFollowRedirects(true);
                c.setConnectTimeout(20000);
                c.setReadTimeout(30000);
                int total = c.getContentLength(), done = 0, lastP = -1;
                try (InputStream in = c.getInputStream(); FileOutputStream out = new FileOutputStream(apk)) {
                    byte[] buf = new byte[65536];
                    int n;
                    while ((n = in.read(buf)) > 0) {
                        out.write(buf, 0, n);
                        done += n;
                        int p = total > 0 ? (int) (100L * done / total) : -1;
                        if (p != lastP && p >= 0) {
                            lastP = p;
                            JSObject e = new JSObject();
                            e.put("p", p);
                            notifyListeners("progress", e);
                        }
                    }
                }
                // inštalácia cez inštalačnú reláciu (PackageInstaller) – rovnako ako aplikácia SAI;
                // systémový inštalátor cez ACTION_VIEW na niektorých tabletoch (Lenovo Tab M9) zamrzne a zlyhá
                installSession(apk);
                call.resolve();
            } catch (Exception ex) {
                call.reject("chyba sťahovania: " + ex.getMessage());
            }
        }).start();
    }

    private void installSession(File apk) throws IOException {
        Context ctx = getContext();
        PackageInstaller pi = ctx.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        params.setAppPackageName(ctx.getPackageName());
        params.setSize(apk.length());
        int id = pi.createSession(params);
        try (PackageInstaller.Session session = pi.openSession(id)) {
            try (InputStream in = new FileInputStream(apk); OutputStream out = session.openWrite("base.apk", 0, apk.length())) {
                byte[] buf = new byte[65536];
                int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                session.fsync(out);
            }
            Intent cb = new Intent(ctx, UpdateReceiver.class).setAction(UpdateReceiver.ACTION);
            int fl = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? PendingIntent.FLAG_MUTABLE : 0);
            PendingIntent pend = PendingIntent.getBroadcast(ctx, id, cb, fl);
            session.commit(pend.getIntentSender());
        }
    }
}
