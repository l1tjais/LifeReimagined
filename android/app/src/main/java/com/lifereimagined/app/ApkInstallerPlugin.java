package com.lifereimagined.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Locale;

/**
 * Downloads a signed release APK from GitHub inside the app and hands it to Android's
 * package installer, so updates never need the browser or a manual download.
 */
@CapacitorPlugin(name = "ApkInstaller")
public class ApkInstallerPlugin extends Plugin {

    private static final String APK_MIME = "application/vnd.android.package-archive";
    private volatile boolean busy = false;

    @PluginMethod
    public void canInstall(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("allowed", canRequestInstalls());
        call.resolve(ret);
    }

    @PluginMethod
    public void openInstallSettings(PluginCall call) {
        try {
            Intent intent = new Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + getContext().getPackageName())
            );
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not open install settings", e);
        }
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        final String url = call.getString("url");
        final String expectedSha = call.getString("sha256", "");
        if (url == null || !url.startsWith("https://")) {
            call.reject("A valid https APK URL is required");
            return;
        }
        if (busy) {
            call.reject("An update is already downloading");
            return;
        }
        busy = true;
        new Thread(() -> {
            try {
                File apk = download(url);
                if (expectedSha != null && !expectedSha.isEmpty()) {
                    String actual = sha256(apk);
                    if (!actual.equalsIgnoreCase(expectedSha.trim())) {
                        //noinspection ResultOfMethodCallIgnored
                        apk.delete();
                        throw new Exception("Downloaded update failed its checksum check");
                    }
                }
                launchInstaller(apk);
                JSObject ret = new JSObject();
                ret.put("launched", true);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "Update download failed", e);
            } finally {
                busy = false;
            }
        }).start();
    }

    private boolean canRequestInstalls() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return true;
        return getContext().getPackageManager().canRequestPackageInstalls();
    }

    private File download(String startUrl) throws Exception {
        File dir = new File(getContext().getCacheDir(), "updates");
        if (!dir.exists() && !dir.mkdirs()) throw new Exception("Could not prepare update folder");
        File[] old = dir.listFiles();
        if (old != null) {
            for (File f : old) {
                //noinspection ResultOfMethodCallIgnored
                f.delete();
            }
        }
        File out = new File(dir, "LifeReimagined-update.apk");

        HttpURLConnection conn = null;
        String current = startUrl;
        // GitHub release assets redirect to a CDN host; follow up to 5 https redirects.
        for (int hops = 0; hops < 6; hops++) {
            conn = (HttpURLConnection) new URL(current).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(20000);
            conn.setReadTimeout(30000);
            conn.setRequestProperty("Accept", "application/octet-stream");
            int code = conn.getResponseCode();
            if (code >= 300 && code < 400) {
                String loc = conn.getHeaderField("Location");
                conn.disconnect();
                if (loc == null) throw new Exception("Update download redirect was empty");
                URL next = new URL(new URL(current), loc);
                if (!"https".equals(next.getProtocol())) throw new Exception("Refusing non-https update download");
                current = next.toString();
                continue;
            }
            if (code != 200) {
                conn.disconnect();
                throw new Exception("Update download failed (HTTP " + code + ")");
            }
            break;
        }
        if (conn == null) throw new Exception("Update download failed");

        long total = conn.getContentLengthLong();
        long done = 0;
        int lastPercent = -1;
        byte[] buf = new byte[64 * 1024];
        try (InputStream in = conn.getInputStream(); FileOutputStream fos = new FileOutputStream(out)) {
            int n;
            while ((n = in.read(buf)) != -1) {
                fos.write(buf, 0, n);
                done += n;
                if (total > 0) {
                    int percent = (int) Math.min(100, (done * 100) / total);
                    if (percent != lastPercent) {
                        lastPercent = percent;
                        JSObject p = new JSObject();
                        p.put("percent", percent);
                        notifyListeners("progress", p);
                    }
                }
            }
        } finally {
            conn.disconnect();
        }
        if (total > 0 && done != total) throw new Exception("Update download was interrupted");
        return out;
    }

    private static String sha256(File f) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        byte[] buf = new byte[64 * 1024];
        try (InputStream in = new java.io.FileInputStream(f)) {
            int n;
            while ((n = in.read(buf)) != -1) md.update(buf, 0, n);
        }
        StringBuilder sb = new StringBuilder();
        for (byte b : md.digest()) sb.append(String.format(Locale.ROOT, "%02x", b));
        return sb.toString();
    }

    private void launchInstaller(File apk) {
        Uri uri = FileProvider.getUriForFile(
            getContext(),
            getContext().getPackageName() + ".fileprovider",
            apk
        );
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(uri, APK_MIME);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        // If "install unknown apps" is off for LifeReimagined, Android shows its own prompt
        // with a Settings shortcut and resumes this install after it is allowed.
        getContext().startActivity(intent);
    }
}
