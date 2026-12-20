package com.homevoice.app;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.net.nsd.NsdManager;
import android.net.nsd.NsdServiceInfo;
import android.os.Bundle;
import android.text.InputType;
import android.view.View;
import android.view.WindowManager;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebStorage;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.util.ArrayDeque;
import java.util.HashSet;
import java.util.Set;

/** The voice page from Home Assistant in its own window, so the power button can open it. */
public class MainActivity extends Activity {
    private WebView web;
    private Uri base = Uri.EMPTY; // the only site the page may load from
    private String address = ""; // what the user chose, normalised: https://name[:port] or http://ip:port
    private LinearLayout setup; // the address screen while it is open, else null
    private LinearLayout found; // homes found on the Wi-Fi, inside it
    private NsdManager.DiscoveryListener search;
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
        s.setUserAgentString(s.getUserAgentString() + " HomeVoice/4"); // the page then shows "Change address"
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri uri = r.getUrl();
                if (isHome(uri)) return false;
                if ("homevoice".equals(uri.getScheme())) { // buttons in the page's settings
                    if ("address".equals(uri.getHost())) showSetup("");
                    else if ("share".equals(uri.getHost())) {
                        startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain")
                                .putExtra(Intent.EXTRA_TEXT, uri.getQueryParameter("text")), null));
                    }
                    return true;
                }
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri)); // other sites open in the browser
                } catch (ActivityNotFoundException ignored) { }
                return true;
            }

            @Override
            public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) showSetup("Can't reach Home Assistant at " + address);
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                // Microphone only, and only for our own Home Assistant.
                if (isHome(request.getOrigin())) {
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
        address = getPreferences(MODE_PRIVATE).getString("address", old.isEmpty() ? "" : "https://" + old);
        if (address.isEmpty()) showSetup(""); else open();
        // Not again when Android restores the activity with its old invitation.
        if (state == null) invitation(getIntent());
    }

    private boolean fromSideButton() {
        return Intent.ACTION_ASSIST.equals(getIntent().getAction());
    }

    /** Same scheme, name and port as the page we opened. */
    private boolean isHome(Uri uri) {
        return base.getScheme() != null && base.getScheme().equals(uri.getScheme())
                && base.getHost().equals(uri.getHost()) && port(base) == port(uri);
    }

    private static int port(Uri uri) {
        return uri.getPort() > 0 ? uri.getPort() : "https".equals(uri.getScheme()) ? 443 : 80;
    }

    private void open() {
        closeSetup();
        Uri uri = Uri.parse(address);
        if ("http".equals(uri.getScheme())) {
            if (!startRelay(uri.getHost(), uri.getPort())) {
                // Whoever holds the port would receive the sign-in: never load the page from it.
                base = Uri.EMPTY;
                showSetup("Another app on this phone is blocking the connection. Restart the phone, or use an https address.");
                return;
            }
            base = Uri.parse("http://127.0.0.1:" + RELAY);
        } else {
            base = uri;
        }
        web.loadUrl(base + "/local/voice/index.html?v=" + System.currentTimeMillis() + "&home=" + Uri.encode(address)
                + (fromSideButton() ? "&assist=1" : ""));
    }

    private static boolean startRelay(String target, int port) {
        ServerSocket server;
        try {
            if (relay != null) relay.close();
            relay = server = new ServerSocket();
            server.setReuseAddress(true);
            server.bind(new InetSocketAddress(InetAddress.getLoopbackAddress(), RELAY)); // the phone itself only
        } catch (IOException e) {
            return false;
        }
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
        return true;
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

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        invitation(intent);
        // Side button pressed while the app is already open: start listening.
        if (fromSideButton() && setup == null) {
            web.evaluateJavascript("window.homeVoiceAssist && homeVoiceAssist()", null);
        }
    }

    // Leaving the app ends the conversation, so the microphone is never left on.
    @Override
    protected void onPause() {
        super.onPause();
        web.evaluateJavascript("window.endSession && endSession()", null);
    }

    @Override
    protected void onDestroy() {
        stopSearch();
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (setup != null && !address.isEmpty()) open(); else super.onBackPressed();
    }

    /** homevoice://connect?address=... from an invitation. Any web page can send one, so always ask. */
    private void invitation(Intent intent) {
        Uri uri = intent.getData();
        if (uri == null || !"homevoice".equals(uri.getScheme()) || !"connect".equals(uri.getHost())) return;
        String invited = uri.getQueryParameter("address");
        invited = invited == null ? "" : normalise(invited);
        if (invited.isEmpty() || invited.equals(address)) return;
        String to = invited;
        new AlertDialog.Builder(this)
                .setTitle("Connect to this home?")
                .setMessage(to + "\n\nContinue only if someone you trust invited you. You will sign in there next."
                        + (address.isEmpty() ? "" : "\n\nThis replaces " + address + "."))
                .setPositiveButton("Connect", (dialog, which) -> connect(to))
                .setNegativeButton("Cancel", null)
                .show();
    }

    private void connect(String chosen) {
        // A different home behind the same relay address must not reuse the old sign-in.
        if (!chosen.equals(address)) WebStorage.getInstance().deleteAllData();
        address = chosen;
        getPreferences(MODE_PRIVATE).edit().putString("address", chosen).apply();
        open();
    }

    // ---- Address screen, in the page's style ----

    private void showSetup(String problem) {
        closeSetup();
        web.evaluateJavascript("window.endSession && endSession()", null);
        setup = new LinearLayout(this);
        setup.setOrientation(LinearLayout.VERTICAL);
        setup.setPadding(dp(26), dp(72), dp(26), dp(26));
        addText(setup, "Connect your home", 26, 0xFFEEF3F8);
        addText(setup, "Choose your Home Assistant, or type its address. You sign in on the next screen.", 15, 0xFF8B949D);
        if (!problem.isEmpty()) addText(setup, problem, 15, 0xFFFF8A8A);
        found = new LinearLayout(this);
        found.setOrientation(LinearLayout.VERTICAL);
        setup.addView(found);
        EditText input = new EditText(this);
        input.setText(address);
        input.setHint("xxxx.ui.nabu.casa or 100.x.y.z:8123");
        input.setContentDescription("Home Assistant address");
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        input.setTextColor(0xFFEEF3F8);
        input.setHintTextColor(0xFF66707A);
        input.setPadding(dp(16), dp(15), dp(16), dp(15));
        input.setBackground(rounded(0xFF151C24));
        add(setup, input, 20);
        TextView note = new TextView(this);
        note.setTextColor(0xFFFF8A8A);
        add(setup, button("Connect", 0xFF5FD4FF, 0xFF03141C, v -> {
            String typed = normalise(input.getText().toString());
            if (typed.isEmpty()) note.setText("That isn't a valid address."); else connect(typed);
        }), 12);
        add(setup, note, 10);
        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(0xFF030508);
        scroll.addView(setup);
        setContentView(scroll);
        startSearch();
    }

    private void closeSetup() {
        stopSearch();
        if (setup == null) return;
        setup = found = null;
        setContentView(web);
    }

    private int dp(int n) {
        return Math.round(n * getResources().getDisplayMetrics().density);
    }

    private GradientDrawable rounded(int colour) {
        GradientDrawable d = new GradientDrawable();
        d.setColor(colour);
        d.setCornerRadius(dp(16));
        return d;
    }

    private void add(LinearLayout to, View v, int gap) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        p.topMargin = dp(gap);
        to.addView(v, p);
    }

    private void addText(LinearLayout to, String text, int size, int colour) {
        TextView v = new TextView(this);
        v.setText(text);
        v.setTextSize(size);
        v.setTextColor(colour);
        add(to, v, 10);
    }

    private Button button(String text, int colour, int textColour, View.OnClickListener click) {
        Button b = new Button(this);
        b.setText(text);
        b.setAllCaps(false);
        b.setTextSize(16);
        b.setTextColor(textColour);
        b.setPadding(dp(16), dp(14), dp(16), dp(14));
        b.setBackground(rounded(colour));
        b.setOnClickListener(click);
        return b;
    }

    // ---- Homes on this Wi-Fi: Home Assistant announces itself there ----

    private void startSearch() {
        NsdManager nsd = (NsdManager) getSystemService(NSD_SERVICE);
        ArrayDeque<NsdServiceInfo> queue = new ArrayDeque<>(); // Android resolves one at a time
        Set<String> shown = new HashSet<>();
        NsdManager.DiscoveryListener mine = new NsdManager.DiscoveryListener() {
            @Override public void onServiceFound(NsdServiceInfo info) {
                runOnUiThread(() -> { queue.add(info); if (queue.size() == 1) next(); });
            }

            private void next() {
                if (search != this || queue.isEmpty()) return;
                nsd.resolveService(queue.peek(), new NsdManager.ResolveListener() {
                    @Override public void onServiceResolved(NsdServiceInfo info) { runOnUiThread(() -> { show(info); done(); }); }
                    @Override public void onResolveFailed(NsdServiceInfo info, int code) { runOnUiThread(() -> done()); }
                });
            }

            private void done() { queue.poll(); next(); }

            private void show(NsdServiceInfo info) {
                if (search != this) return;
                byte[] internal = info.getAttributes().get("internal_url");
                String url = internal == null ? "" : normalise(new String(internal, java.nio.charset.StandardCharsets.UTF_8));
                if (url.isEmpty() && info.getHost() instanceof Inet4Address) url = "http://" + info.getHost().getHostAddress() + ":" + info.getPort();
                if (url.isEmpty() || !shown.add(url)) return;
                String home = url;
                add(found, button(info.getServiceName() + "\n" + home, 0xFF151C24, 0xFFEEF3F8, v -> connect(home)), 12);
            }

            @Override public void onStartDiscoveryFailed(String type, int code) { runOnUiThread(() -> { if (search == this) search = null; }); }
            @Override public void onStopDiscoveryFailed(String type, int code) { }
            @Override public void onDiscoveryStarted(String type) { }
            @Override public void onDiscoveryStopped(String type) { }
            @Override public void onServiceLost(NsdServiceInfo info) { }
        };
        search = mine;
        nsd.discoverServices("_home-assistant._tcp", NsdManager.PROTOCOL_DNS_SD, mine);
    }

    private void stopSearch() {
        if (search == null) return;
        NsdManager.DiscoveryListener old = search;
        search = null;
        try { ((NsdManager) getSystemService(NSD_SERVICE)).stopServiceDiscovery(old); } catch (IllegalArgumentException ignored) { }
    }
}
