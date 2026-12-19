package com.homevoice.app;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.text.InputType;
import android.view.WindowManager;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebStorage;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;

/** The voice page from Home Assistant in its own window, so the power button can open it. */
public class MainActivity extends Activity {
    private WebView web;
    private String host = "";    // the only host the page may load from
    private String address = ""; // what the user typed, normalised: https://name[:port] or http://ip:port
    // Plain http (local Wi-Fi, Tailscale): the page is served through this phone-only relay,
    // because Android allows the microphone only on https or on the phone itself.
    private static final int RELAY = 48123;
    private static ServerSocket relay;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().setStatusBarColor(0xFF030508);
        getWindow().setNavigationBarColor(0xFF030508);
        web = new WebView(this);
        web.setBackgroundColor(0xFF030508);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);              // the page keeps its keys in localStorage
        s.setCacheMode(WebSettings.LOAD_NO_CACHE); // always the latest page
        s.setMediaPlaybackRequiresUserGesture(false); // the side button starts listening without a tap
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                if (host.equals(r.getUrl().getHost())) return false;
                startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl())); // other sites open in the browser
                return true;
            }

            @Override
            public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) askForAddress("Can't reach Home Assistant");
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                // Microphone only, and only for our own Home Assistant.
                if (host.equals(request.getOrigin().getHost())) {
                    request.grant(new String[] {PermissionRequest.RESOURCE_AUDIO_CAPTURE});
                } else {
                    request.deny();
                }
            }
        });
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[] {Manifest.permission.RECORD_AUDIO}, 1);
        }
        String old = getPreferences(MODE_PRIVATE).getString("host", ""); // version 2 kept only the name
        String saved = getPreferences(MODE_PRIVATE).getString("address", old.isEmpty() ? "" : "https://" + old);
        if (saved.isEmpty()) askForAddress("Home Assistant address"); else open(saved);
    }

    private boolean fromSideButton() {
        return Intent.ACTION_ASSIST.equals(getIntent().getAction());
    }

    private void open(String saved) {
        address = saved;
        Uri uri = Uri.parse(saved);
        String base = saved;
        if ("http".equals(uri.getScheme())) {
            startRelay(uri.getHost(), uri.getPort());
            base = "http://127.0.0.1:" + RELAY;
        }
        host = Uri.parse(base).getHost();
        web.loadUrl(base + "/local/voice/index.html?v=" + System.currentTimeMillis()
                + (fromSideButton() ? "&assist=1" : ""));
    }

    private static void startRelay(String target, int port) {
        try {
            if (relay != null) relay.close();
            relay = new ServerSocket();
            relay.setReuseAddress(true);
            relay.bind(new InetSocketAddress(InetAddress.getLoopbackAddress(), RELAY)); // the phone itself only
        } catch (IOException e) {
            return; // the page load then fails and asks for the address again
        }
        ServerSocket server = relay;
        new Thread(() -> {
            while (!server.isClosed()) {
                try {
                    Socket in = server.accept();
                    new Thread(() -> bridge(in, target, port)).start();
                } catch (IOException e) {
                    return;
                }
            }
        }).start();
    }

    private static void bridge(Socket in, String target, int port) {
        try (Socket out = new Socket()) {
            out.connect(new InetSocketAddress(target, port), 5000);
            Thread up = new Thread(() -> pump(in, out));
            up.start();
            pump(out, in);
            up.join();
        } catch (Exception ignored) {
        } finally {
            try { in.close(); } catch (IOException ignored) { }
        }
    }

    private static void pump(Socket from, Socket to) {
        byte[] buf = new byte[16384];
        try {
            InputStream i = from.getInputStream();
            OutputStream o = to.getOutputStream();
            for (int n; (n = i.read(buf)) > 0; ) { o.write(buf, 0, n); o.flush(); }
        } catch (IOException ignored) { }
        try { to.shutdownOutput(); } catch (IOException ignored) { }
    }

    /** "x.ui.nabu.casa" -> https; "192.168.1.10:8123", "100.x.y.z" or "http://..." -> http, port 8123 if none. */
    static String normalise(String text) {
        text = text.trim();
        if (!text.contains("://")) {
            String name = text.split("[:/]")[0];
            boolean plain = text.matches("[^/]*:\\d+.*") || name.matches("[0-9.]+") || name.endsWith(".local");
            text = (plain ? "http://" : "https://") + text;
        }
        java.net.URI uri;
        try { uri = java.net.URI.create(text); } catch (IllegalArgumentException e) { return ""; }
        String h = uri.getHost();
        if (h == null || h.isEmpty() || !(uri.getScheme().equals("http") || uri.getScheme().equals("https"))) return "";
        int port = uri.getPort() > 0 ? uri.getPort() : uri.getScheme().equals("http") ? 8123 : -1;
        return uri.getScheme() + "://" + h + (port > 0 ? ":" + port : "");
    }

    // Side button pressed while the app is already open: start listening.
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (fromSideButton() && !host.isEmpty()) {
            web.evaluateJavascript("window.homeVoiceAssist && homeVoiceAssist()", null);
        }
    }

    // Leaving the app ends the conversation, so the microphone is never left on.
    @Override
    protected void onPause() {
        super.onPause();
        web.evaluateJavascript("window.endSession && endSession()", null);
    }

    private void askForAddress(String title) {
        EditText input = new EditText(this);
        input.setText(address);
        input.setHint("xxxx.ui.nabu.casa or 192.168.1.10:8123");
        input.setInputType(InputType.TYPE_TEXT_VARIATION_URI);
        new AlertDialog.Builder(this)
                .setTitle(title)
                .setView(input)
                .setCancelable(false)
                .setPositiveButton("Open", (dialog, which) -> {
                    String typed = normalise(input.getText().toString());
                    if (typed.isEmpty()) {
                        askForAddress(title);
                        return;
                    }
                    // A different home behind the same relay address must not reuse the old sign-in.
                    if (!typed.equals(address)) WebStorage.getInstance().deleteAllData();
                    getPreferences(MODE_PRIVATE).edit().putString("address", typed).apply();
                    open(typed);
                })
                .show();
    }
}
