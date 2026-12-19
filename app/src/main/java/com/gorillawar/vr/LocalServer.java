package com.gorillawar.vr;

import android.content.res.AssetManager;

import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Tiny web server that only listens on 127.0.0.1 (this device) and serves the game files
 * from the app's assets/www folder. Because the address is "localhost", the browser engine
 * treats it as a secure page, which WebXR (VR) needs.
 */
public class LocalServer {
    /** Same port every launch, so the game's saved data (localStorage) is still there next time. */
    public static final int PREFERRED_PORT = 47821;

    private final AssetManager assets;
    private final ExecutorService pool = Executors.newFixedThreadPool(8);
    private final Map<String, String> mime = new HashMap<String, String>();
    private ServerSocket server;
    private volatile boolean running;

    public LocalServer(AssetManager assets) {
        this.assets = assets;
        mime.put("html", "text/html; charset=utf-8");
        mime.put("js", "application/javascript; charset=utf-8");
        mime.put("mjs", "application/javascript; charset=utf-8");
        mime.put("css", "text/css; charset=utf-8");
        mime.put("json", "application/json; charset=utf-8");
        mime.put("webmanifest", "application/manifest+json; charset=utf-8");
        mime.put("txt", "text/plain; charset=utf-8");
        mime.put("png", "image/png");
        mime.put("jpg", "image/jpeg");
        mime.put("jpeg", "image/jpeg");
        mime.put("svg", "image/svg+xml");
        mime.put("ico", "image/x-icon");
        mime.put("mp3", "audio/mpeg");
        mime.put("ogg", "audio/ogg");
        mime.put("wav", "audio/wav");
        mime.put("glb", "model/gltf-binary");
        mime.put("wasm", "application/wasm");
    }

    /** Starts listening and returns the port number. */
    public int start() throws IOException {
        InetAddress local = InetAddress.getByName("127.0.0.1");
        try {
            server = new ServerSocket(PREFERRED_PORT, 50, local);
        } catch (IOException busy) {
            server = new ServerSocket(0, 50, local);   // port taken: let the system pick one
        }
        running = true;
        Thread t = new Thread(new Runnable() {
            @Override public void run() { acceptLoop(); }
        }, "local-server");
        t.setDaemon(true);
        t.start();
        return server.getLocalPort();
    }

    public void stop() {
        running = false;
        try { if (server != null) server.close(); } catch (IOException ignored) { }
        pool.shutdownNow();
    }

    private void acceptLoop() {
        while (running) {
            try {
                final Socket s = server.accept();
                pool.execute(new Runnable() {
                    @Override public void run() { handle(s); }
                });
            } catch (IOException e) {
                if (!running) return;
            }
        }
    }

    private String readLine(InputStream in) throws IOException {
        StringBuilder sb = new StringBuilder();
        int c;
        while ((c = in.read()) != -1) {
            if (c == '\n') break;
            if (c != '\r') sb.append((char) c);
            if (sb.length() > 8192) throw new IOException("line too long");
        }
        if (c == -1 && sb.length() == 0) return null;
        return sb.toString();
    }

    private void handle(Socket sock) {
        try {
            sock.setSoTimeout(10000);
            InputStream in = sock.getInputStream();
            OutputStream out = new BufferedOutputStream(sock.getOutputStream());
            String request = readLine(in);
            if (request == null) return;
            String line;
            while ((line = readLine(in)) != null && line.length() > 0) { /* skip headers */ }

            String[] parts = request.split(" ");
            if (parts.length < 2) { send(out, 400, "text/plain", "Bad request".getBytes("UTF-8"), true); return; }
            boolean head = parts[0].equals("HEAD");
            if (!head && !parts[0].equals("GET")) { send(out, 405, "text/plain", "Method not allowed".getBytes("UTF-8"), true); return; }

            String path = parts[1];
            int cut = path.indexOf('?'); if (cut >= 0) path = path.substring(0, cut);
            cut = path.indexOf('#');     if (cut >= 0) path = path.substring(0, cut);
            path = URLDecoder.decode(path, "UTF-8");
            if (path.equals("/")) path = "/index.html";
            if (path.contains("..") || path.contains("\\")) { send(out, 403, "text/plain", "Forbidden".getBytes("UTF-8"), true); return; }

            byte[] body = readAsset("www" + path);
            if (body == null) { send(out, 404, "text/plain", "Not found".getBytes("UTF-8"), !head); return; }
            String ext = path.substring(path.lastIndexOf('.') + 1).toLowerCase();
            String type = mime.containsKey(ext) ? mime.get(ext) : "application/octet-stream";
            send(out, 200, type, body, !head);
        } catch (IOException ignored) {
        } finally {
            try { sock.close(); } catch (IOException ignored) { }
        }
    }

    private byte[] readAsset(String name) {
        InputStream is = null;
        try {
            is = assets.open(name);
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int n;
            while ((n = is.read(buf)) > 0) bos.write(buf, 0, n);
            return bos.toByteArray();
        } catch (IOException notFound) {
            return null;
        } finally {
            try { if (is != null) is.close(); } catch (IOException ignored) { }
        }
    }

    private void send(OutputStream out, int code, String type, byte[] body, boolean includeBody) throws IOException {
        String status = code == 200 ? "OK" : code == 404 ? "Not Found" : code == 403 ? "Forbidden" : code == 405 ? "Method Not Allowed" : "Bad Request";
        String header = "HTTP/1.1 " + code + " " + status + "\r\n"
                + "Content-Type: " + type + "\r\n"
                + "Content-Length: " + body.length + "\r\n"
                + "Cache-Control: no-cache\r\n"
                + "Connection: close\r\n\r\n";
        out.write(header.getBytes("ISO-8859-1"));
        if (includeBody) out.write(body);
        out.flush();
    }
}
