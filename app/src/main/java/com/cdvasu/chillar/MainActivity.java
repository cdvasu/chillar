package com.cdvasu.chillar;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/** One full-screen page from the app's own assets, with SQLite behind it. No network access. */
public final class MainActivity extends Activity {
    private static final int SAVE = 1, OPEN = 2;
    private static final int MAX_BACKUP = 20 * 1024 * 1024;
    private WebView web;
    private Db db;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        db = new Db(getApplicationContext());
        web = new WebView(this);
        web.setBackgroundColor(0xFFFFFFFF);
        web.setOverScrollMode(WebView.OVER_SCROLL_NEVER);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setAllowContentAccess(false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; }
        });
        web.addJavascriptInterface(new Bridge(), "ChillarDb");
        setContentView(web);
        web.loadUrl("file:///android_asset/index.html");
    }

    @Override protected void onResume() { super.onResume(); web.onResume(); call("onShow", null); }

    @Override protected void onPause() { web.onPause(); super.onPause(); }

    @Override protected void onDestroy() { web.destroy(); db.close(); super.onDestroy(); }

    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() {
        web.evaluateJavascript("window.onBack?window.onBack():false", new ValueCallback<String>() {
            @Override public void onReceiveValue(String r) { if (!"true".equals(r)) moveTaskToBack(true); }
        });
    }

    private void call(String fn, String arg) {
        web.evaluateJavascript("window." + fn + "&&window." + fn + "(" + (arg == null ? "" : JSONObject.quote(arg)) + ")", null);
    }

    private final class Bridge {
        @JavascriptInterface public String load() throws Exception { return db.load(); }

        @JavascriptInterface public String apply(String ops) {
            try { db.apply(ops); return ""; }
            catch (Exception e) { return e.getMessage() == null ? "storage error" : e.getMessage(); }
        }

        @JavascriptInterface public void backup(String fileName) {
            pick(new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("application/json").putExtra(Intent.EXTRA_TITLE, fileName), SAVE);
        }

        @JavascriptInterface public void restore() { pick(new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*"), OPEN); }
    }

    private void pick(final Intent i, final int code) {
        runOnUiThread(new Runnable() { @Override public void run() {
            try { startActivityForResult(i.addCategory(Intent.CATEGORY_OPENABLE), code); }
            catch (android.content.ActivityNotFoundException e) { call("onBackup", "No file app found on this phone"); }
        } });
    }

    @Override protected void onActivityResult(final int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (result != RESULT_OK || data == null || data.getData() == null) return;
        final Uri uri = data.getData();
        new Thread(new Runnable() { @Override public void run() {
            final String fn = code == SAVE ? "onBackup" : "onRestored";
            String msg;
            try {
                if (code == SAVE) { write(uri, db.load()); msg = "Backup saved"; }
                else { db.restore(read(uri)); msg = ""; }
            } catch (Exception e) { msg = code == SAVE ? "Backup was not saved" : "That file is not a Chillar backup. Nothing changed"; }
            final String m = msg;
            runOnUiThread(new Runnable() { @Override public void run() { if (!isDestroyed()) call(fn, m); } });
        } }).start();
    }

    private void write(Uri uri, String text) throws IOException {
        try (OutputStream o = getContentResolver().openOutputStream(uri, "wt")) {
            if (o == null) throw new IOException();
            o.write(text.getBytes(StandardCharsets.UTF_8));
        }
    }

    private String read(Uri uri) throws IOException {
        try (InputStream in = getContentResolver().openInputStream(uri)) {
            if (in == null) throw new IOException();
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            for (int n; (n = in.read(buf)) > 0; ) { b.write(buf, 0, n); if (b.size() > MAX_BACKUP) throw new IOException("too large"); }
            return new String(b.toByteArray(), StandardCharsets.UTF_8);
        }
    }
}
