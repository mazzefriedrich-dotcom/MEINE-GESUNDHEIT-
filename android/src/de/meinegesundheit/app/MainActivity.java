package de.meinegesundheit.app;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipDescription;
import android.content.ClipboardManager;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PersistableBundle;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.DocumentsContract;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.os.CancellationSignal;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyPermanentlyInvalidatedException;
import android.security.keystore.KeyProperties;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.util.Base64;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Hülle für die Offline-App "Meine Gesundheit".
 * - Lädt die App ausschließlich aus den eingebauten Dateien (assets/www).
 * - Jede andere Adresse wird blockiert; die App hat keine Internet-Berechtigung.
 * - Bildschirmfotos und die Vorschau in der App-Übersicht sind gesperrt (FLAG_SECURE).
 * - Dateien werden nur gespeichert/geteilt, wenn der Nutzer das ausdrücklich auswählt.
 */
public class MainActivity extends Activity {
    static final String HOST = "appassets.androidplatform.net";
    static final String ORIGIN = "https://" + HOST;
    private static final int REQ_FILE_CHOOSER = 11;
    private static final int REQ_CREATE_DOC = 12;
    private static final int REQ_OPEN_TREE = 13;
    private static final int REQ_CAMERA_PERM = 14;
    private static final int REQ_AUDIO_PERM = 15;
    private static final int REQ_STICK_TREE = 16;
    private SpeechRecognizer recognizer;

    private WebView web;
    private ValueCallback<Uri[]> fileCallback;
    private PermissionRequest pendingPermission;

    // Zwischenspeicher NUR im Arbeitsspeicher für Dateien, die gerade gespeichert/geteilt werden.
    private final Map<String, ByteArrayOutputStream> buffers = new HashMap<>();
    private final Map<String, String[]> bufferMeta = new HashMap<>(); // id -> {name, mime}
    private String pendingJob;          // JS-Rückruf-Kennung
    private List<String> pendingFiles;  // Datei-IDs des laufenden Auftrags

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
        if (Build.VERSION.SDK_INT >= 33) setRecentsScreenshotEnabled(false);

        WebView.setWebContentsDebuggingEnabled(false);
        web = new WebView(this);
        android.widget.FrameLayout root = new android.widget.FrameLayout(this);
        root.setBackgroundColor(0xFF0F766E);
        root.addView(web, new android.widget.FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        // Auf allen Android-Versionen gleich randlos zeichnen, Abstände setzt der Listener unten
        getWindow().setStatusBarColor(0x00000000);
        getWindow().setNavigationBarColor(0x00000000);
        if (Build.VERSION.SDK_INT >= 30) getWindow().setDecorFitsSystemWindows(false);
        else root.setSystemUiVisibility(android.view.View.SYSTEM_UI_FLAG_LAYOUT_STABLE
            | android.view.View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | android.view.View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        // Android 15 zeichnet randlos: Platz für Statusleiste, Navigationsleiste und Tastatur freihalten
        root.setOnApplyWindowInsetsListener((v, ins) -> {
            int l, t, r, b;
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets i = ins.getInsets(android.view.WindowInsets.Type.systemBars()
                    | android.view.WindowInsets.Type.ime() | android.view.WindowInsets.Type.displayCutout());
                l = i.left; t = i.top; r = i.right; b = i.bottom;
            } else {
                l = ins.getSystemWindowInsetLeft(); t = ins.getSystemWindowInsetTop();
                r = ins.getSystemWindowInsetRight(); b = ins.getSystemWindowInsetBottom();
            }
            v.setPadding(l, t, r, b);
            return ins;
        });

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true); // nötig, damit ausgewählte Dateien (content://) gelesen werden können
        s.setAllowFileAccessFromFileURLs(false);
        s.setAllowUniversalAccessFromFileURLs(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setSupportMultipleWindows(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setGeolocationEnabled(false);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        s.setSaveFormData(false);
        s.setTextZoom(100);
        if (Build.VERSION.SDK_INT >= 26) s.setSafeBrowsingEnabled(false);
        if (Build.VERSION.SDK_INT >= 29) s.setForceDark(WebSettings.FORCE_DARK_OFF);
        CookieManager.getInstance().setAcceptCookie(false);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);

        web.addJavascriptInterface(new Bridge(), "MGAndroid");
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());

        if (savedInstanceState == null) web.loadUrl(ORIGIN + "/index.html");
        else web.restoreState(savedInstanceState);
    }

    @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }
    @Override protected void onPause() { super.onPause(); web.onPause(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); }
    @Override protected void onDestroy() { if (recognizer != null) recognizer.destroy(); buffers.clear(); if (web != null) web.destroy(); super.onDestroy(); }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("(window.MGBack&&window.MGBack())?1:0", v -> {
            if ("1".equals(v)) return;
            if (web.canGoBack()) web.goBack(); else moveTaskToBack(true);
        });
    }

    // ---------- Laden der eingebauten Dateien ----------
    private class Client extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
            Uri u = req.getUrl();
            if ("https".equals(u.getScheme()) && HOST.equals(u.getHost())) return asset(u.getPath());
            // Alles andere (Internet) wird hart blockiert.
            WebResourceResponse r = new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
            r.setStatusCodeAndReasonPhrase(403, "Blocked");
            return r;
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
            Uri u = req.getUrl();
            String sc = u.getScheme() == null ? "" : u.getScheme();
            if ("https".equals(sc) && HOST.equals(u.getHost())) return false;
            if ("tel".equals(sc)) { startSafe(new Intent(Intent.ACTION_DIAL, u)); return true; }
            if ("mailto".equals(sc)) { startSafe(new Intent(Intent.ACTION_SENDTO, u)); return true; }
            if ("http".equals(sc) || "https".equals(sc)) {
                new AlertDialog.Builder(MainActivity.this)
                    .setTitle("Externen Link öffnen?")
                    .setMessage("Die App selbst geht nie ins Internet. Soll dieser Link im Browser geöffnet werden?\n\n" + u)
                    .setPositiveButton("Im Browser öffnen", (d, w) -> startSafe(new Intent(Intent.ACTION_VIEW, u)))
                    .setNegativeButton("Abbrechen", null).show();
                return true;
            }
            return true; // alles andere ignorieren
        }
    }

    private WebResourceResponse asset(String path) {
        if (path == null || path.equals("/") || path.isEmpty()) path = "/index.html";
        if (path.contains("..")) return notFound();
        try {
            InputStream in = getAssets().open("www" + path);
            String mime = mimeFor(path);
            Map<String, String> h = new HashMap<>();
            h.put("Cache-Control", "no-store");
            h.put("X-Content-Type-Options", "nosniff");
            h.put("Access-Control-Allow-Origin", ORIGIN);
            boolean text = mime.startsWith("text/") || mime.contains("javascript") || mime.contains("json");
            return new WebResourceResponse(mime, text ? "utf-8" : null, 200, "OK", h, in);
        } catch (IOException e) {
            return notFound();
        }
    }

    private WebResourceResponse notFound() {
        WebResourceResponse r = new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
        r.setStatusCodeAndReasonPhrase(404, "Not Found");
        return r;
    }

    static String mimeFor(String p) {
        String l = p.toLowerCase(Locale.ROOT);
        if (l.endsWith(".html")) return "text/html";
        if (l.endsWith(".js") || l.endsWith(".mjs")) return "text/javascript";
        if (l.endsWith(".css")) return "text/css";
        if (l.endsWith(".json") || l.endsWith(".webmanifest")) return "application/json";
        if (l.endsWith(".wasm")) return "application/wasm";
        if (l.endsWith(".png")) return "image/png";
        if (l.endsWith(".svg")) return "image/svg+xml";
        if (l.endsWith(".jpg") || l.endsWith(".jpeg")) return "image/jpeg";
        if (l.endsWith(".txt")) return "text/plain";
        return "application/octet-stream";
    }

    private void startSafe(Intent i) {
        try { startActivity(i); } catch (Exception e) { toastJs("Keine passende App gefunden."); }
    }

    // ---------- Kamera und Dateiauswahl ----------
    private class Chrome extends WebChromeClient {
        @Override
        public void onPermissionRequest(PermissionRequest request) {
            if (!ORIGIN.equals(stripSlash(request.getOrigin().toString()))) { request.deny(); return; }
            boolean wantsVideo = false;
            for (String r : request.getResources()) if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)) wantsVideo = true;
            if (!wantsVideo) { request.deny(); return; }
            if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                request.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
            } else {
                pendingPermission = request;
                requestPermissions(new String[]{Manifest.permission.CAMERA}, REQ_CAMERA_PERM);
            }
        }

        @Override
        public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
            if (fileCallback != null) fileCallback.onReceiveValue(null);
            fileCallback = cb;
            Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            i.addCategory(Intent.CATEGORY_OPENABLE);
            i.setType("*/*");
            String[] types = mimeTypesFromAccept(p.getAcceptTypes());
            if (types.length > 0) i.putExtra(Intent.EXTRA_MIME_TYPES, types);
            if (p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            try { startActivityForResult(i, REQ_FILE_CHOOSER); }
            catch (Exception e) { fileCallback = null; return false; }
            return true;
        }
    }

    static String stripSlash(String s) { return s.endsWith("/") ? s.substring(0, s.length() - 1) : s; }

    static String[] mimeTypesFromAccept(String[] accept) {
        List<String> out = new ArrayList<>();
        if (accept == null) return new String[0];
        for (String a : accept) for (String part : a.split(",")) {
            String t = part.trim().toLowerCase(Locale.ROOT);
            if (t.isEmpty()) continue;
            if (t.contains("/")) { if (!out.contains(t)) out.add(t); continue; }
            // Dateiendungen (.ghb usw.) lassen sich nicht sicher zuordnen -> alles erlauben
            return new String[0];
        }
        return out.toArray(new String[0]);
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] res) {
        if (code == REQ_AUDIO_PERM) {
            if (res.length > 0 && res[0] == PackageManager.PERMISSION_GRANTED) startDictation();
            else dictationResult(null, "Ohne Mikrofon-Erlaubnis ist kein Diktat möglich.");
            return;
        }
        if (code == REQ_CAMERA_PERM && pendingPermission != null) {
            if (res.length > 0 && res[0] == PackageManager.PERMISSION_GRANTED)
                pendingPermission.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
            else pendingPermission.deny();
            pendingPermission = null;
        }
    }

    @Override
    protected void onActivityResult(int req, int result, Intent data) {
        super.onActivityResult(req, result, data);
        if (req == REQ_FILE_CHOOSER) {
            if (fileCallback == null) return;
            Uri[] res = null;
            if (result == RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    ClipData c = data.getClipData();
                    res = new Uri[c.getItemCount()];
                    for (int k = 0; k < c.getItemCount(); k++) res[k] = c.getItemAt(k).getUri();
                } else if (data.getData() != null) res = new Uri[]{data.getData()};
            }
            fileCallback.onReceiveValue(res);
            fileCallback = null;
        } else if (req == REQ_CREATE_DOC) {
            if (result == RESULT_OK && data != null && data.getData() != null && pendingFiles != null && !pendingFiles.isEmpty()) {
                boolean ok = writeTo(data.getData(), pendingFiles.get(0));
                finishJob(ok, ok ? "Gespeichert." : "Speichern fehlgeschlagen.");
            } else finishJob(false, null);
        } else if (req == REQ_STICK_TREE) {
            String name = null;
            if (result == RESULT_OK && data != null && data.getData() != null) {
                Uri tree = data.getData();
                try {
                    getContentResolver().takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                    prefs().edit().putString("stickTree", tree.toString()).apply();
                    name = stickNameNow();
                } catch (Exception ignored) { }
            }
            final String n = name;
            web.evaluateJavascript("window.MGStickChosen&&window.MGStickChosen(" + (n == null ? "null" : jsStr(n)) + ")", null);
        } else if (req == REQ_OPEN_TREE) {
            if (result == RESULT_OK && data != null && data.getData() != null) {
                Uri tree = data.getData();
                try {
                    getContentResolver().takePersistableUriPermission(tree,
                        Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                    prefs().edit().putString("backupTree", tree.toString()).apply();
                } catch (Exception ignored) { }
                saveAllToTree(tree);
            } else finishJob(false, null);
        }
    }

    // ---------- Speichern / Teilen ----------
    private SharedPreferences prefs() { return getSharedPreferences("mg", Context.MODE_PRIVATE); }

    private boolean writeTo(Uri target, String id) {
        ByteArrayOutputStream b = buffers.get(id);
        if (b == null) return false;
        try (OutputStream os = getContentResolver().openOutputStream(target, "wt")) {
            if (os == null) return false;
            b.writeTo(os);
            return true;
        } catch (Exception e) { return false; }
    }

    private void saveAllToTree(Uri tree) {
        ContentResolver cr = getContentResolver();
        try {
            Uri dir = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
            int n = 0;
            for (String id : pendingFiles) {
                String[] m = bufferMeta.get(id);
                Uri existing = findChild(tree, m[0]);
                Uri f = existing != null ? existing : DocumentsContract.createDocument(cr, dir, m[1], m[0]);
                if (f != null && writeTo(f, id)) n++;
            }
            boolean ok = n == pendingFiles.size();
            finishJob(ok, ok ? n + " Datei(en) im gewählten Ordner gespeichert." : "Nicht alle Dateien konnten gespeichert werden.");
        } catch (Exception e) {
            prefs().edit().remove("backupTree").apply();
            finishJob(false, "Ordner nicht erreichbar (Stick abgezogen?). Bitte erneut wählen.");
        }
    }

    private Uri findChild(Uri tree, String name) {
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
        try (android.database.Cursor c = getContentResolver().query(children,
                new String[]{DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME}, null, null, null)) {
            if (c == null) return null;
            while (c.moveToNext()) if (name.equals(c.getString(1))) return DocumentsContract.buildDocumentUriUsingTree(tree, c.getString(0));
        }
        return null;
    }

    private void finishJob(boolean ok, String msg) {
        String job = pendingJob;
        if (pendingFiles != null) for (String id : pendingFiles) { buffers.remove(id); bufferMeta.remove(id); }
        pendingFiles = null; pendingJob = null;
        if (msg != null) toastJs(msg);
        if (job != null) web.evaluateJavascript("window.MGDone&&window.MGDone(" + jsStr(job) + "," + ok + ")", null);
    }

    private void toastJs(String msg) {
        runOnUiThread(() -> web.evaluateJavascript("window.MGToast&&window.MGToast(" + jsStr(msg) + ")", null));
    }

    static String jsStr(String s) {
        StringBuilder b = new StringBuilder("\"");
        for (char c : s.toCharArray()) {
            if (c == '"' || c == '\\') b.append('\\').append(c);
            else if (c < 0x20 || c == 0x2028 || c == 0x2029) b.append(String.format("\\u%04x", (int) c));
            else b.append(c);
        }
        return b.append('"').toString();
    }

    private void chooseAction(String job, List<String> ids) {
        pendingJob = job; pendingFiles = ids;
        if (ids.size() == 1) {
            String[] m = bufferMeta.get(ids.get(0));
            List<String> labels = new ArrayList<>();
            labels.add("Speichern unter … (z. B. USB-Stick)");
            boolean viewable = m[1].equals("application/pdf") || m[1].equals("text/calendar") || m[1].startsWith("image/");
            if (viewable) labels.add(m[1].equals("text/calendar") ? "In Kalender übernehmen" : "Mit App öffnen");
            labels.add("Teilen …");
            final boolean v = viewable;
            new AlertDialog.Builder(this)
                .setTitle(m[0])
                .setItems(labels.toArray(new String[0]), (d, w) -> {
                    if (w == 0) {
                        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                        i.addCategory(Intent.CATEGORY_OPENABLE);
                        i.setType(m[1]);
                        i.putExtra(Intent.EXTRA_TITLE, m[0]);
                        try { startActivityForResult(i, REQ_CREATE_DOC); } catch (Exception e) { finishJob(false, "Speichern nicht möglich."); }
                    } else if (v && w == 1) {
                        Uri u = MemoryFileProvider.put(m[0], m[1], buffers.get(ids.get(0)).toByteArray());
                        Intent i = new Intent(Intent.ACTION_VIEW);
                        i.setDataAndType(u, m[1]);
                        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        startSafe(Intent.createChooser(i, "Öffnen mit"));
                        finishJob(true, null);
                    } else {
                        share(ids);
                    }
                })
                .setOnCancelListener(d -> finishJob(false, null))
                .show();
        } else {
            String saved = prefs().getString("backupTree", null);
            List<String> labels = new ArrayList<>();
            if (saved != null) labels.add("Im gemerkten Ordner speichern");
            labels.add("Ordner wählen (z. B. USB-Stick) und speichern");
            labels.add("Teilen …");
            new AlertDialog.Builder(this)
                .setTitle(ids.size() + " Dateien")
                .setItems(labels.toArray(new String[0]), (d, w) -> {
                    int k = saved != null ? w : w + 1;
                    if (k == 0) saveAllToTree(Uri.parse(saved));
                    else if (k == 1) {
                        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
                        try { startActivityForResult(i, REQ_OPEN_TREE); } catch (Exception e) { finishJob(false, "Ordnerauswahl nicht möglich."); }
                    } else share(ids);
                })
                .setOnCancelListener(d -> finishJob(false, null))
                .show();
        }
    }

    private void share(List<String> ids) {
        ArrayList<Uri> uris = new ArrayList<>();
        String type = null;
        for (String id : ids) {
            String[] m = bufferMeta.get(id);
            uris.add(MemoryFileProvider.put(m[0], m[1], buffers.get(id).toByteArray()));
            type = type == null ? m[1] : (type.equals(m[1]) ? type : "*/*");
        }
        Intent i;
        if (uris.size() == 1) { i = new Intent(Intent.ACTION_SEND); i.putExtra(Intent.EXTRA_STREAM, uris.get(0)); }
        else { i = new Intent(Intent.ACTION_SEND_MULTIPLE); i.putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris); }
        i.setType(type);
        ClipData clip = ClipData.newRawUri("", uris.get(0));
        for (int k = 1; k < uris.size(); k++) clip.addItem(new ClipData.Item(uris.get(k)));
        i.setClipData(clip);
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        startSafe(Intent.createChooser(i, "Teilen / speichern"));
        finishJob(true, null);
    }

    // ---------- USB-Stick / Ordner (Speicherzugriffs-Framework, keine Speicher-Berechtigung nötig) ----------
    private Uri stickTree() { String t = prefs().getString("stickTree", null); return t == null ? null : Uri.parse(t); }

    private String stickNameNow() {
        Uri tree = stickTree();
        if (tree == null) return null;
        Uri dir = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
        try (android.database.Cursor c = getContentResolver().query(dir, new String[]{DocumentsContract.Document.COLUMN_DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst()) return c.getString(0);
        } catch (Exception e) { return null; } // Stick abgezogen
        return null;
    }

    private Uri stickFile(String name, boolean create) throws Exception {
        Uri tree = stickTree();
        if (tree == null) return null;
        Uri f = findChild(tree, name);
        if (f == null && create) {
            Uri dir = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
            f = DocumentsContract.createDocument(getContentResolver(), dir, "application/octet-stream", name);
        }
        return f;
    }

    // ---------- Fingerabdruck: App-Passwort wird mit einem Schlüssel im Sicherheitschip verschlüsselt,
    // den Android nur nach erfolgreichem Fingerabdruck (starke Biometrie) freigibt. Neue Fingerabdrücke am Gerät
    // machen den Schlüssel ungültig → dann ist wieder das Passwort nötig. Ab Android 11.
    private static final String BIO_KEY = "mg_bio_key";

    String bioState() {
        if (Build.VERSION.SDK_INT < 30) return "old";
        BiometricManager bm = getSystemService(BiometricManager.class);
        if (bm == null) return "no_hardware";
        int r = bm.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG);
        if (r == BiometricManager.BIOMETRIC_SUCCESS) return "ok";
        if (r == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED) return "not_enrolled";
        return "no_hardware";
    }

    private void bioResult(String res, String err) {
        runOnUiThread(() -> web.evaluateJavascript("window.MGBio&&window.MGBio(" + (res == null ? "null" : jsStr(res)) + "," + (err == null ? "null" : jsStr(err)) + ")", null));
    }

    private void bioDisableNow() {
        prefs().edit().remove("bioCt").remove("bioIv").apply();
        try { KeyStore ks = KeyStore.getInstance("AndroidKeyStore"); ks.load(null); ks.deleteEntry(BIO_KEY); } catch (Exception ignored) { }
    }

    private SecretKey bioKey(boolean create) throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore"); ks.load(null);
        if (create) {
            ks.deleteEntry(BIO_KEY);
            KeyGenerator kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
            KeyGenParameterSpec.Builder b = new KeyGenParameterSpec.Builder(BIO_KEY, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256)
                .setUserAuthenticationRequired(true).setInvalidatedByBiometricEnrollment(true)
                .setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG);
            kg.init(b.build());
            return kg.generateKey();
        }
        return (SecretKey) ks.getKey(BIO_KEY, null);
    }

    private void bioPrompt(String subtitle, Cipher cipher, java.util.function.Consumer<Cipher> ok) {
        BiometricPrompt p = new BiometricPrompt.Builder(this)
            .setTitle("Meine Gesundheit")
            .setSubtitle(subtitle)
            .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
            .setNegativeButton("Passwort eingeben", getMainExecutor(), (d, w) -> bioResult(null, null))
            .build();
        p.authenticate(new BiometricPrompt.CryptoObject(cipher), new CancellationSignal(), getMainExecutor(), new BiometricPrompt.AuthenticationCallback() {
            @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult r) { ok.accept(r.getCryptoObject().getCipher()); }
            @Override public void onAuthenticationError(int code, CharSequence msg) {
                boolean cancel = code == BiometricPrompt.BIOMETRIC_ERROR_USER_CANCELED || code == BiometricPrompt.BIOMETRIC_ERROR_CANCELED;
                bioResult(null, cancel ? null : String.valueOf(msg));
            }
        });
    }

    private void bioEnrollNow(String password) {
        if (Build.VERSION.SDK_INT < 30 || !"ok".equals(bioState())) { bioResult(null, "Fingerabdruck ist auf diesem Gerät nicht verfügbar."); return; }
        try {
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.ENCRYPT_MODE, bioKey(true));
            bioPrompt("Fingerabdruck zum Einschalten auflegen", c, (ci) -> {
                try {
                    byte[] ct = ci.doFinal(password.getBytes(java.nio.charset.StandardCharsets.UTF_8));
                    prefs().edit().putString("bioCt", Base64.encodeToString(ct, Base64.NO_WRAP)).putString("bioIv", Base64.encodeToString(ci.getIV(), Base64.NO_WRAP)).apply();
                    bioResult("ok", null);
                } catch (Exception e) { bioDisableNow(); bioResult(null, "Einrichten fehlgeschlagen."); }
            });
        } catch (Exception e) { bioDisableNow(); bioResult(null, "Einrichten fehlgeschlagen: " + e.getClass().getSimpleName()); }
    }

    private void bioUnlockNow() {
        String ct = prefs().getString("bioCt", null), iv = prefs().getString("bioIv", null);
        if (Build.VERSION.SDK_INT < 30 || ct == null || iv == null) { bioResult(null, null); return; }
        try {
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, bioKey(false), new GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)));
            bioPrompt("Fingerabdruck auflegen", c, (ci) -> {
                try { bioResult(new String(ci.doFinal(Base64.decode(ct, Base64.NO_WRAP)), java.nio.charset.StandardCharsets.UTF_8), null); }
                catch (Exception e) { bioResult(null, "Fingerabdruck-Entsperren fehlgeschlagen – bitte Passwort eingeben."); }
            });
        } catch (KeyPermanentlyInvalidatedException e) {
            bioDisableNow();
            bioResult(null, "Am Gerät wurden Fingerabdrücke geändert. Aus Sicherheitsgründen bitte das Passwort eingeben und den Fingerabdruck danach neu einschalten.");
        } catch (Exception e) { bioDisableNow(); bioResult(null, "Fingerabdruck nicht mehr gültig – bitte Passwort eingeben und neu einschalten."); }
    }

    // ---------- Diktat: NUR Spracherkennung auf dem Gerät (Android 12+), nie über das Internet ----------
    static boolean onDeviceDictation(Context c) {
        if (Build.VERSION.SDK_INT < 31) return false;
        try { return SpeechRecognizer.isOnDeviceRecognitionAvailable(c); } catch (Exception e) { return false; }
    }

    private void dictationResult(String text, String err) {
        runOnUiThread(() -> web.evaluateJavascript("window.MGDictation&&window.MGDictation(" + (text == null ? "null" : jsStr(text)) + "," + (err == null ? "null" : jsStr(err)) + ")", null));
    }

    private void startDictation() {
        if (!onDeviceDictation(this)) { dictationResult(null, "Auf diesem Gerät gibt es keine Offline-Spracherkennung. Einstellungen → System → Sprache → Spracherkennung auf dem Gerät: Deutsch herunterladen."); return; }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_AUDIO_PERM);
            return;
        }
        if (recognizer != null) recognizer.destroy();
        recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(this);
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "de-DE");
        i.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
        i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 2500L);
        recognizer.setRecognitionListener(new RecognitionListener() {
            @Override public void onReadyForSpeech(Bundle b) { toastJs("🎤 Bitte sprechen …"); }
            @Override public void onBeginningOfSpeech() { }
            @Override public void onRmsChanged(float v) { }
            @Override public void onBufferReceived(byte[] b) { }
            @Override public void onEndOfSpeech() { }
            @Override public void onError(int e) {
                String m = e == SpeechRecognizer.ERROR_NO_MATCH || e == SpeechRecognizer.ERROR_SPEECH_TIMEOUT ? "Nichts verstanden – bitte noch einmal."
                    : e == SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED || e == SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE ? "Deutsches Offline-Sprachpaket fehlt (Einstellungen → Spracherkennung auf dem Gerät)."
                    : e == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS ? "Mikrofon-Erlaubnis fehlt." : "Diktat nicht möglich (Fehler " + e + ").";
                dictationResult(null, m);
            }
            @Override public void onResults(Bundle b) {
                ArrayList<String> r = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                dictationResult(r != null && !r.isEmpty() ? r.get(0) : "", null);
            }
            @Override public void onPartialResults(Bundle b) { }
            @Override public void onEvent(int t, Bundle b) { }
        });
        recognizer.startListening(i);
    }

    // ---------- Schnittstelle für die Web-App ----------
    private class Bridge {
        @JavascriptInterface public boolean isApp() { return true; }

        @JavascriptInterface public void begin(String id, String name, String mime) {
            synchronized (buffers) {
                buffers.put(id, new ByteArrayOutputStream());
                bufferMeta.put(id, new String[]{safeName(name), mime == null || mime.isEmpty() ? "application/octet-stream" : mime});
            }
        }

        @JavascriptInterface public void append(String id, String b64) {
            synchronized (buffers) {
                ByteArrayOutputStream b = buffers.get(id);
                if (b == null) return;
                byte[] d = Base64.decode(b64, Base64.DEFAULT);
                b.write(d, 0, d.length);
            }
        }

        @JavascriptInterface public void deliver(String job, String idsCsv) {
            List<String> ids = new ArrayList<>();
            for (String s : idsCsv.split(",")) if (!s.isEmpty()) ids.add(s);
            runOnUiThread(() -> {
                if (pendingJob != null) finishJob(false, null);
                chooseAction(job, ids);
            });
        }

        @JavascriptInterface public void forgetFolder() { prefs().edit().remove("backupTree").apply(); }

        @JavascriptInterface public void copyText(String text) {
            runOnUiThread(() -> {
                ClipboardManager cm = (ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
                if (cm == null) return;
                if (text == null || text.isEmpty()) {
                    if (Build.VERSION.SDK_INT >= 28) cm.clearPrimaryClip(); else cm.setPrimaryClip(ClipData.newPlainText("", ""));
                    return;
                }
                ClipData c = ClipData.newPlainText("Meine Gesundheit", text);
                if (Build.VERSION.SDK_INT >= 24) {
                    PersistableBundle ex = new PersistableBundle();
                    ex.putBoolean(Build.VERSION.SDK_INT >= 33 ? ClipDescription.EXTRA_IS_SENSITIVE : "android.content.extra.IS_SENSITIVE", true);
                    c.getDescription().setExtras(ex);
                }
                cm.setPrimaryClip(c);
            });
        }

        @JavascriptInterface public void print(String title) {
            runOnUiThread(() -> {
                PrintManager pm = (PrintManager) getSystemService(PRINT_SERVICE);
                if (pm == null) return;
                PrintDocumentAdapter a = web.createPrintDocumentAdapter(title == null || title.isEmpty() ? "Meine Gesundheit" : title);
                pm.print(title == null || title.isEmpty() ? "Meine Gesundheit" : title, a, new PrintAttributes.Builder().build());
            });
        }

        @JavascriptInterface public void stickChoose() {
            runOnUiThread(() -> {
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
                try { startActivityForResult(i, REQ_STICK_TREE); }
                catch (Exception e) { web.evaluateJavascript("window.MGStickChosen&&window.MGStickChosen(null)", null); }
            });
        }
        @JavascriptInterface public boolean stickConfigured() { return stickTree() != null; }
        @JavascriptInterface public String stickName() { return stickNameNow(); }
        @JavascriptInterface public void stickForget() {
            Uri t = stickTree();
            if (t != null) try { getContentResolver().releasePersistableUriPermission(t, Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION); } catch (Exception ignored) { }
            prefs().edit().remove("stickTree").apply();
        }
        @JavascriptInterface public boolean stickWrite(String bufferId, String name) {
            try {
                Uri f = stickFile(safeName(name), true);
                boolean ok = f != null && writeTo(f, bufferId);
                synchronized (buffers) { buffers.remove(bufferId); bufferMeta.remove(bufferId); }
                return ok;
            } catch (Exception e) { synchronized (buffers) { buffers.remove(bufferId); bufferMeta.remove(bufferId); } return false; }
        }
        @JavascriptInterface public String stickRead(String name) {
            try {
                Uri f = stickFile(safeName(name), false);
                if (f == null) return null;
                try (InputStream in = getContentResolver().openInputStream(f)) {
                    if (in == null) return null;
                    ByteArrayOutputStream o = new ByteArrayOutputStream();
                    byte[] b = new byte[65536]; int n;
                    while ((n = in.read(b)) > 0) o.write(b, 0, n);
                    return Base64.encodeToString(o.toByteArray(), Base64.NO_WRAP);
                }
            } catch (Exception e) { return null; }
        }
        @JavascriptInterface public String stickList() {
            Uri tree = stickTree();
            if (tree == null) return "[]";
            Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
            StringBuilder b = new StringBuilder("[");
            try (android.database.Cursor c = getContentResolver().query(children, new String[]{DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                    DocumentsContract.Document.COLUMN_SIZE, DocumentsContract.Document.COLUMN_LAST_MODIFIED, DocumentsContract.Document.COLUMN_MIME_TYPE}, null, null, null)) {
                if (c == null) return "[]";
                boolean first = true;
                while (c.moveToNext()) {
                    if (DocumentsContract.Document.MIME_TYPE_DIR.equals(c.getString(3))) continue;
                    if (!first) b.append(',');
                    first = false;
                    b.append("{\"name\":").append(jsStr(c.getString(0))).append(",\"size\":").append(c.getLong(1)).append(",\"modified\":").append(c.getLong(2)).append('}');
                }
            } catch (Exception e) { return "[]"; }
            return b.append(']').toString();
        }
        @JavascriptInterface public boolean stickDelete(String name) {
            try { Uri f = stickFile(safeName(name), false); return f == null || DocumentsContract.deleteDocument(getContentResolver(), f); } catch (Exception e) { return false; }
        }

        @JavascriptInterface public String bioAvailable() { return bioState(); }
        @JavascriptInterface public boolean bioEnrolled() { return prefs().getString("bioCt", null) != null; }
        @JavascriptInterface public void bioDisable() { bioDisableNow(); }
        @JavascriptInterface public void bioEnroll(String password) { runOnUiThread(() -> bioEnrollNow(password)); }
        @JavascriptInterface public void bioUnlock() { runOnUiThread(MainActivity.this::bioUnlockNow); }

        @JavascriptInterface public boolean dictateAvailable() { return onDeviceDictation(MainActivity.this); }
        @JavascriptInterface public void dictate() { runOnUiThread(MainActivity.this::startDictation); }

        @JavascriptInterface public String version() {
            try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception e) { return "?"; }
        }
    }

    static String safeName(String n) {
        if (n == null || n.trim().isEmpty()) return "datei";
        return n.replaceAll("[\\\\/:*?\"<>|\\x00-\\x1f]", "_");
    }
}
