package de.meinegesundheit.app;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.OutputStream;
import java.security.SecureRandom;
import java.util.HashMap;
import java.util.Map;

/**
 * Stellt Dateien zum Teilen/Öffnen bereit, OHNE sie auf den Speicher zu schreiben:
 * Die Daten liegen nur im Arbeitsspeicher und werden über eine Pipe gestreamt.
 * Nach 15 Minuten werden sie verworfen.
 */
public class MemoryFileProvider extends ContentProvider {
    static final String AUTH = "de.meinegesundheit.app.mem";
    private static final Map<String, Object[]> FILES = new HashMap<>(); // token -> {name, mime, bytes}
    private static final SecureRandom RNG = new SecureRandom();
    private static final Handler H = new Handler(Looper.getMainLooper());

    static Uri put(String name, String mime, byte[] data) {
        byte[] r = new byte[16]; RNG.nextBytes(r);
        StringBuilder t = new StringBuilder();
        for (byte b : r) t.append(String.format("%02x", b));
        final String token = t.toString();
        synchronized (FILES) { FILES.put(token, new Object[]{name, mime, data}); }
        H.postDelayed(() -> { synchronized (FILES) { FILES.remove(token); } }, 15 * 60 * 1000L);
        return new Uri.Builder().scheme("content").authority(AUTH).appendPath(token).appendPath(name).build();
    }

    private static Object[] get(Uri u) {
        if (u.getPathSegments().isEmpty()) return null;
        synchronized (FILES) { return FILES.get(u.getPathSegments().get(0)); }
    }

    @Override public boolean onCreate() { return true; }

    @Override public String getType(Uri uri) { Object[] f = get(uri); return f == null ? null : (String) f[1]; }

    @Override
    public Cursor query(Uri uri, String[] proj, String sel, String[] args, String sort) {
        Object[] f = get(uri);
        if (f == null) return null;
        String[] cols = proj != null ? proj : new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
        MatrixCursor c = new MatrixCursor(cols);
        Object[] row = new Object[cols.length];
        for (int i = 0; i < cols.length; i++) {
            if (OpenableColumns.DISPLAY_NAME.equals(cols[i])) row[i] = f[0];
            else if (OpenableColumns.SIZE.equals(cols[i])) row[i] = (long) ((byte[]) f[2]).length;
        }
        c.addRow(row);
        return c;
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (!"r".equals(mode)) throw new FileNotFoundException("nur lesen");
        Object[] f = get(uri);
        if (f == null) throw new FileNotFoundException("abgelaufen");
        final byte[] data = (byte[]) f[2];
        try {
            ParcelFileDescriptor[] p = ParcelFileDescriptor.createReliablePipe();
            new Thread(() -> {
                try (OutputStream os = new ParcelFileDescriptor.AutoCloseOutputStream(p[1])) {
                    os.write(data);
                } catch (IOException ignored) { }
            }).start();
            return p[0];
        } catch (IOException e) {
            throw new FileNotFoundException(e.getMessage());
        }
    }

    @Override public Uri insert(Uri uri, ContentValues v) { return null; }
    @Override public int delete(Uri uri, String s, String[] a) { return 0; }
    @Override public int update(Uri uri, ContentValues v, String s, String[] a) { return 0; }
}
