package com.lifereimagined.app;

import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Saves backup files where they outlive the app: Downloads/LifeReimagined on Android 10 and
 * newer (no permission needed, and the files stay if the app is removed). On Android 8 and 9
 * they go to the app's own documents folder instead, which needs no permission either.
 * Only files this app made are listed, read or deleted.
 */
@CapacitorPlugin(name = "Backup")
public class BackupPlugin extends Plugin {

    private static final String FOLDER = "LifeReimagined";
    private static final String RELATIVE_PATH = Environment.DIRECTORY_DOWNLOADS + "/" + FOLDER + "/";
    private static final String PREFIX = "lifereimagined-";

    private boolean useMediaStore() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q;
    }

    private File legacyDir() {
        File base = getContext().getExternalFilesDir(Environment.DIRECTORY_DOCUMENTS);
        if (base == null) base = getContext().getFilesDir();
        File dir = new File(base, FOLDER);
        //noinspection ResultOfMethodCallIgnored
        dir.mkdirs();
        return dir;
    }

    private static boolean safeName(String name) {
        return name != null && name.startsWith(PREFIX) && name.endsWith(".json")
            && !name.contains("/") && !name.contains("\\") && name.length() < 120;
    }

    @PluginMethod
    public void where(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("place", useMediaStore() ? "Downloads › " + FOLDER : "the app's own folder");
        ret.put("keepsAfterUninstall", useMediaStore());
        call.resolve(ret);
    }

    @PluginMethod
    public void save(PluginCall call) {
        final String name = call.getString("name");
        final String json = call.getString("json");
        if (!safeName(name) || json == null) {
            call.reject("A backup name and contents are needed");
            return;
        }
        new Thread(() -> {
            try {
                byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
                String id;
                if (useMediaStore()) {
                    // Same name twice in a day replaces the earlier file instead of piling up copies.
                    for (JSObject f : listMediaStore()) {
                        if (name.equals(f.getString("name"))) deleteId(f.getString("id"));
                    }
                    ContentResolver cr = getContext().getContentResolver();
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                    values.put(MediaStore.MediaColumns.MIME_TYPE, "application/json");
                    values.put(MediaStore.MediaColumns.RELATIVE_PATH, RELATIVE_PATH);
                    values.put(MediaStore.MediaColumns.IS_PENDING, 1);
                    Uri uri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) throw new Exception("Could not make the backup file");
                    try (OutputStream out = cr.openOutputStream(uri, "w")) {
                        if (out == null) throw new Exception("Could not open the backup file");
                        out.write(bytes);
                    } catch (Exception e) {
                        cr.delete(uri, null, null);
                        throw e;
                    }
                    ContentValues done = new ContentValues();
                    done.put(MediaStore.MediaColumns.IS_PENDING, 0);
                    cr.update(uri, done, null, null);
                    id = uri.toString();
                } else {
                    File file = new File(legacyDir(), name);
                    File tmp = new File(legacyDir(), name + ".tmp");
                    try (FileOutputStream out = new FileOutputStream(tmp)) {
                        out.write(bytes);
                        out.getFD().sync();
                    }
                    //noinspection ResultOfMethodCallIgnored
                    file.delete();
                    if (!tmp.renameTo(file)) throw new Exception("Could not finish the backup file");
                    id = file.getAbsolutePath();
                }
                JSObject ret = new JSObject();
                ret.put("id", id);
                ret.put("name", name);
                ret.put("size", bytes.length);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "Backup failed", e);
            }
        }).start();
    }

    @PluginMethod
    public void list(PluginCall call) {
        new Thread(() -> {
            try {
                JSArray files = new JSArray();
                if (useMediaStore()) {
                    for (JSObject f : listMediaStore()) files.put(f);
                } else {
                    File[] all = legacyDir().listFiles();
                    if (all != null) {
                        for (File f : all) {
                            if (!safeName(f.getName())) continue;
                            JSObject o = new JSObject();
                            o.put("id", f.getAbsolutePath());
                            o.put("name", f.getName());
                            o.put("size", f.length());
                            o.put("modified", f.lastModified());
                            files.put(o);
                        }
                    }
                }
                JSObject ret = new JSObject();
                ret.put("files", files);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Could not list backups", e);
            }
        }).start();
    }

    @PluginMethod
    public void read(PluginCall call) {
        final String id = call.getString("id");
        if (id == null) {
            call.reject("Which backup?");
            return;
        }
        new Thread(() -> {
            try (InputStream in = openId(id)) {
                if (in == null) throw new Exception("Backup not found");
                ByteArrayOutputStream buf = new ByteArrayOutputStream();
                byte[] chunk = new byte[16384];
                int n;
                while ((n = in.read(chunk)) > 0) buf.write(chunk, 0, n);
                JSObject ret = new JSObject();
                ret.put("json", new String(buf.toByteArray(), StandardCharsets.UTF_8));
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Could not open that backup", e);
            }
        }).start();
    }

    @PluginMethod
    public void remove(PluginCall call) {
        final String id = call.getString("id");
        if (id == null) {
            call.reject("Which backup?");
            return;
        }
        new Thread(() -> {
            try {
                deleteId(id);
                call.resolve();
            } catch (Exception e) {
                call.reject("Could not delete that backup", e);
            }
        }).start();
    }

    // ---- helpers ----

    private java.util.List<JSObject> listMediaStore() {
        java.util.List<JSObject> out = new java.util.ArrayList<>();
        ContentResolver cr = getContext().getContentResolver();
        String[] cols = {
            MediaStore.MediaColumns._ID,
            MediaStore.MediaColumns.DISPLAY_NAME,
            MediaStore.MediaColumns.SIZE,
            MediaStore.MediaColumns.DATE_MODIFIED,
        };
        String sel = MediaStore.MediaColumns.RELATIVE_PATH + "=? AND " + MediaStore.MediaColumns.DISPLAY_NAME + " LIKE ?";
        String[] args = { RELATIVE_PATH, PREFIX + "%" };
        try (Cursor c = cr.query(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cols, sel, args, null)) {
            if (c == null) return out;
            while (c.moveToNext()) {
                String name = c.getString(1);
                if (!safeName(name)) continue;
                Uri uri = ContentUris.withAppendedId(MediaStore.Downloads.EXTERNAL_CONTENT_URI, c.getLong(0));
                JSObject o = new JSObject();
                o.put("id", uri.toString());
                o.put("name", name);
                o.put("size", c.getLong(2));
                o.put("modified", c.getLong(3) * 1000L);
                out.add(o);
            }
        }
        return out;
    }

    private boolean isOurs(String id) {
        if (id.startsWith("content://")) {
            return id.startsWith(MediaStore.Downloads.EXTERNAL_CONTENT_URI.toString() + "/");
        }
        File f = new File(id);
        File parent = f.getParentFile();
        return parent != null && parent.getAbsolutePath().equals(legacyDir().getAbsolutePath()) && safeName(f.getName());
    }

    private InputStream openId(String id) throws Exception {
        if (!isOurs(id)) throw new Exception("Not a backup from this app");
        if (id.startsWith("content://")) return getContext().getContentResolver().openInputStream(Uri.parse(id));
        return new FileInputStream(new File(id));
    }

    private void deleteId(String id) throws Exception {
        if (!isOurs(id)) throw new Exception("Not a backup from this app");
        if (id.startsWith("content://")) {
            getContext().getContentResolver().delete(Uri.parse(id), null, null);
        } else {
            //noinspection ResultOfMethodCallIgnored
            new File(id).delete();
        }
    }
}
