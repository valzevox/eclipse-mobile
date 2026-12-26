package io.github.cloverscripts.muriel;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

/**
 * A small CONNECT proxy on this phone, for SoundCloud only. Some internet providers reset the connections to the
 * SoundCloud servers nearest to the user, while the same service answers from its servers in other regions. The
 * proxy takes the first message of the encrypted connection and offers it to one server after another until one
 * answers. The encryption stays between the app and SoundCloud: nothing is read or changed here.
 * Same thing on iPhone: RouteProxy.swift.
 */
final class RouteProxy {
    static final String[] DOMAINS = {"soundcloud.com", "sndcdn.com", "soundcloud.cloud"};

    // the content network behind all those names; any of its servers answers for any of them
    private static final String POOL_HOST = "secure.soundcloud.com";
    // public example networks in Korea, Hong Kong, Australia, Germany and Britain: "which servers would they get?"
    private static final String[] REGIONS = {"1.208.0.0/16", "1.64.0.0/16", "49.255.0.0/16", "91.0.0.0/16", "81.2.69.0/24"};
    private static final long POOL_TTL_MS = 60 * 60 * 1000L;
    private static final int CONNECT_MS = 4000;
    private static final int ANSWER_MS = 5000;
    private static final int MAX_TRIES = 10;

    private static final ExecutorService threads = Executors.newCachedThreadPool(r -> {
        Thread t = new Thread(r, "eclipse-route");
        t.setDaemon(true);
        return t;
    });
    // the server that answered last, per host name (only names under DOMAINS get here)
    private static final Map<String, String> good = new ConcurrentHashMap<>();
    private static volatile String lastGood = null;
    private static ServerSocket server;
    private static List<String> pool = new ArrayList<>();
    private static long poolAt = 0;

    private RouteProxy() {}

    static boolean handles(String host) {
        String h = host == null ? "" : host.toLowerCase(java.util.Locale.ROOT);
        for (String d : DOMAINS) if (h.equals(d) || h.endsWith("." + d)) return true;
        return false;
    }

    /** Starts it if it is not running; returns its port on 127.0.0.1. */
    static synchronized int start() throws IOException {
        if (server != null && !server.isClosed()) return server.getLocalPort();
        final ServerSocket s = new ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"));
        server = s;
        threads.execute(() -> {
            while (!s.isClosed()) {
                try {
                    Socket client = s.accept();
                    threads.execute(() -> serve(client));
                } catch (IOException e) {
                    try { s.close(); } catch (IOException ignored) {}
                }
            }
        });
        return s.getLocalPort();
    }

    private static void serve(Socket client) {
        Socket upstream = null;
        try {
            client.setSoTimeout(15000);
            client.setTcpNoDelay(true);
            InputStream in = client.getInputStream();
            OutputStream out = client.getOutputStream();
            String[] ask = readHead(in).split("\r\n", 2)[0].split(" ");
            int colon = ask.length > 1 ? ask[1].lastIndexOf(':') : -1;
            String host = colon > 0 ? ask[1].substring(0, colon) : "";
            // other apps can reach a port on 127.0.0.1 too: it leads to SoundCloud and nowhere else
            if (!"CONNECT".equals(ask[0]) || !handles(host) || !ask[1].endsWith(":443")) {
                out.write("HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".getBytes(StandardCharsets.US_ASCII));
                return;
            }
            out.write("HTTP/1.1 200 Connection established\r\n\r\n".getBytes(StandardCharsets.US_ASCII));
            out.flush();
            byte[] hello = readRecord(in);
            byte[] first = new byte[16384];
            int[] n = {0};
            upstream = open(host, hello, first, n);
            if (upstream == null) return;
            client.setSoTimeout(0);
            upstream.setSoTimeout(0);
            out.write(first, 0, n[0]);
            out.flush();
            final Socket up = upstream;
            threads.execute(() -> pump(client, up));
            pump(up, client);
        } catch (Exception ignored) {
            // the page sees a closed connection and reports it
        } finally {
            close(client);
            close(upstream);
        }
    }

    private static Socket open(String host, byte[] hello, byte[] first, int[] n) {
        Set<String> tried = new LinkedHashSet<>();
        String known = good.get(host);
        // where another SoundCloud name was blocked and answered elsewhere, start there
        if (known == null) known = lastGood;
        if (known != null) {
            Socket s = attempt(known, hello, first, n);
            if (s != null) { good.put(host, known); return s; }
            tried.add(known);
            good.remove(host);
            if (known.equals(lastGood)) lastGood = null;
        }
        // the address the phone itself would use
        try {
            String own = InetAddress.getByName(host).getHostAddress();
            if (own != null && tried.add(own)) {
                Socket s = attempt(own, hello, first, n);
                if (s != null) { good.put(host, own); return s; }
            }
        } catch (IOException ignored) {}
        for (String ip : otherServers()) {
            if (tried.size() >= MAX_TRIES) break;
            if (!tried.add(ip)) continue;
            Socket s = attempt(ip, hello, first, n);
            if (s != null) { good.put(host, ip); lastGood = ip; return s; }
        }
        return null;
    }

    /** One server: it is taken only when it answers the first message with a handshake of its own. */
    private static Socket attempt(String ip, byte[] hello, byte[] first, int[] n) {
        Socket s = new Socket();
        try {
            s.connect(new InetSocketAddress(ip, 443), CONNECT_MS);
            s.setTcpNoDelay(true);
            s.setSoTimeout(ANSWER_MS);
            s.getOutputStream().write(hello);
            s.getOutputStream().flush();
            int got = s.getInputStream().read(first);
            if (got > 0 && first[0] == 0x16) { n[0] = got; return s; }
        } catch (IOException ignored) {}
        close(s);
        return null;
    }

    private static synchronized List<String> otherServers() {
        if (!pool.isEmpty() && System.currentTimeMillis() - poolAt < POOL_TTL_MS) return pool;
        List<Future<List<String>>> asks = new ArrayList<>();
        for (String region : REGIONS) asks.add(threads.submit(() -> lookUp(region)));
        List<List<String>> answers = new ArrayList<>();
        for (Future<List<String>> f : asks) {
            try { answers.add(f.get(7, TimeUnit.SECONDS)); } catch (Exception ignored) {}
        }
        // one server of each region in turn, so a blocked region costs one try, not four
        Set<String> mixed = new LinkedHashSet<>();
        for (int i = 0; i < 4; i++) for (List<String> a : answers) if (i < a.size()) mixed.add(a.get(i));
        if (!mixed.isEmpty()) { pool = new ArrayList<>(mixed); poolAt = System.currentTimeMillis(); }
        return pool;
    }

    private static List<String> lookUp(String region) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL("https://dns.google/resolve?name=" + POOL_HOST + "&type=A&edns_client_subnet=" + region).openConnection();
        c.setConnectTimeout(5000);
        c.setReadTimeout(5000);
        List<String> ips = new ArrayList<>();
        try (InputStream in = c.getInputStream()) {
            ByteArrayOutputStream buf = new ByteArrayOutputStream();
            byte[] b = new byte[4096];
            for (int r; (r = in.read(b)) > 0 && buf.size() < 65536; ) buf.write(b, 0, r);
            JSONArray answer = new JSONObject(buf.toString("UTF-8")).optJSONArray("Answer");
            for (int i = 0; answer != null && i < answer.length(); i++) {
                JSONObject a = answer.getJSONObject(i);
                String ip = a.optString("data");
                if (a.optInt("type") == 1 && ip.matches("\\d{1,3}(\\.\\d{1,3}){3}")) ips.add(ip);
            }
        } finally {
            c.disconnect();
        }
        return ips;
    }

    private static String readHead(InputStream in) throws IOException {
        StringBuilder sb = new StringBuilder();
        while (sb.length() < 8192) {
            int c = in.read();
            if (c < 0) break;
            sb.append((char) c);
            if (c == '\n' && sb.length() >= 4 && sb.substring(sb.length() - 4).equals("\r\n\r\n")) break;
        }
        return sb.toString();
    }

    /** The first TLS record: 5 bytes that say how long it is, then its content. */
    private static byte[] readRecord(InputStream in) throws IOException {
        byte[] head = new byte[5];
        readFully(in, head, 0, 5);
        int len = ((head[3] & 0xff) << 8) | (head[4] & 0xff);
        if (head[0] != 0x16 || len > 16640) throw new IOException("not a TLS handshake");
        byte[] all = new byte[5 + len];
        System.arraycopy(head, 0, all, 0, 5);
        readFully(in, all, 5, len);
        return all;
    }

    private static void readFully(InputStream in, byte[] b, int off, int len) throws IOException {
        while (len > 0) {
            int r = in.read(b, off, len);
            if (r < 0) throw new IOException("closed");
            off += r;
            len -= r;
        }
    }

    private static void pump(Socket from, Socket to) {
        try {
            byte[] b = new byte[16384];
            InputStream in = from.getInputStream();
            OutputStream out = to.getOutputStream();
            for (int r; (r = in.read(b)) > 0; ) { out.write(b, 0, r); out.flush(); }
        } catch (IOException ignored) {
        } finally {
            close(from);
            close(to);
        }
    }

    private static void close(Socket s) {
        if (s != null) try { s.close(); } catch (IOException ignored) {}
    }
}
