package com.soverixnet.sharika;

import android.webkit.CookieManager;
import android.webkit.WebView;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

/** Native-only one-time ticket redemption. The game session token is never returned to JS. */
final class HostedGameSessionBridge {
    static final String GAME_ORIGIN = "https://star-games-wallet-staging.soverixnet.workers.dev";
    static final String LEGACY_GAME_ORIGIN = "https://games.sharika.app";
    private static final String COOKIE_NAME = "__Host-sharika_game_session";

    private HostedGameSessionBridge() {}

    static void configure(WebView view) {
        if (view != null) CookieManager.getInstance().setAcceptThirdPartyCookies(view, true);
    }

    static JSONObject redeem(JSONObject launch) throws Exception {
        if (launch == null) throw new IllegalArgumentException("game_launch_missing");
        final String ticket = launch.optString("ticket", "");
        final String slug = launch.optString("game_slug", "");
        if (!ticket.matches("[A-Za-z0-9_-]{43}") ||
            !slug.matches("[a-z0-9][a-z0-9-]{1,63}")) {
            throw new IllegalArgumentException("game_launch_ticket_invalid");
        }

        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(GAME_ORIGIN + "/api/sharika/session/redeem").openConnection();
            connection.setRequestMethod("POST");
            connection.setConnectTimeout(5000);
            connection.setReadTimeout(7000);
            connection.setInstanceFollowRedirects(false);
            connection.setDoOutput(true);
            connection.setRequestProperty("Origin", GAME_ORIGIN);
            connection.setRequestProperty("Accept", "application/json");
            connection.setRequestProperty("Content-Type", "application/json");
            JSONObject body = new JSONObject();
            body.put("launch_ticket", ticket);
            body.put("game_slug", slug);
            byte[] bytes = body.toString().getBytes(StandardCharsets.UTF_8);
            try (java.io.OutputStream output = connection.getOutputStream()) {
                output.write(bytes);
            }

            int status = connection.getResponseCode();
            InputStream stream = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
            JSONObject redeemed = new JSONObject(stream == null ? "{}" : readLimited(stream));
            if (status != 201 || !redeemed.optBoolean("ok") ||
                !slug.equals(redeemed.optString("game_slug"))) {
                throw new IllegalStateException(redeemed.optString("error", "game_session_redeem_failed"));
            }

            String cookie = connection.getHeaderField("Set-Cookie");
            if (cookie == null || !cookie.startsWith(COOKIE_NAME + "=") ||
                !cookie.contains("Path=/") || !cookie.contains("HttpOnly") ||
                !cookie.contains("Secure") || !cookie.contains("SameSite=None")) {
                throw new IllegalStateException("game_session_cookie_missing");
            }

            CountDownLatch latch = new CountDownLatch(1);
            AtomicBoolean saved = new AtomicBoolean(false);
            CookieManager.getInstance().setCookie(GAME_ORIGIN + "/", cookie, accepted -> {
                saved.set(Boolean.TRUE.equals(accepted));
                latch.countDown();
            });
            if (!latch.await(3, TimeUnit.SECONDS) || !saved.get()) {
                throw new IllegalStateException("game_session_cookie_store_failed");
            }
            CookieManager.getInstance().flush();

            // Verify that Android actually retained the HttpOnly host cookie and
            // that the Worker can resolve it before any game document is loaded.
            // This prevents a game with a missing cookie from silently opening
            // its legacy local/demo coin presentation.
            String storedCookies=CookieManager.getInstance().getCookie(GAME_ORIGIN + "/");
            if(storedCookies==null || !storedCookies.contains(COOKIE_NAME + "=")) {
                throw new IllegalStateException("game_session_cookie_not_persisted");
            }
            HttpURLConnection verify=null;
            try {
                verify=(HttpURLConnection)new URL(GAME_ORIGIN + "/api/sharika/session/status").openConnection();
                verify.setRequestMethod("GET");
                verify.setConnectTimeout(5000);
                verify.setReadTimeout(7000);
                verify.setInstanceFollowRedirects(false);
                verify.setRequestProperty("Origin",GAME_ORIGIN);
                verify.setRequestProperty("Cookie",storedCookies);
                verify.setRequestProperty("Accept","application/json");
                int verifyStatus=verify.getResponseCode();
                InputStream verifyStream=verifyStatus>=400?verify.getErrorStream():verify.getInputStream();
                JSONObject status=new JSONObject(verifyStream==null?"{}":readLimited(verifyStream));
                if(verifyStatus!=200 || !status.optBoolean("ok") ||
                    !slug.equals(status.optString("game_slug"))) {
                    throw new IllegalStateException("game_session_cookie_verification_failed");
                }
            } finally {
                if(verify!=null)verify.disconnect();
            }

            // The one-time ticket is consumed and the opaque session is HttpOnly.
            // Never send either credential to the game iframe's JavaScript.
            launch.remove("ticket");
            launch.put("session_ready", true);
            launch.put("session_expires_in_seconds", redeemed.optInt("expires_in_seconds", 0));
            return launch;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    static void clearCookie() {
        try {
            CookieManager.getInstance().setCookie(GAME_ORIGIN + "/",
                COOKIE_NAME + "=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None");
            CookieManager.getInstance().flush();
        } catch (Exception ignored) {}
    }

    private static String readLimited(InputStream stream) throws Exception {
        try (InputStream input = stream; ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[4096];
            int count;
            while ((count = input.read(buffer)) != -1) {
                if (output.size() + count > 64 * 1024) {
                    throw new IllegalArgumentException("game_session_response_too_large");
                }
                output.write(buffer, 0, count);
            }
            return output.toString(StandardCharsets.UTF_8.name());
        }
    }
}
