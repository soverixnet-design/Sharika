package com.soverixnet.sharika;

import android.app.Activity;
import android.os.Bundle;
import android.graphics.Color;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.CookieManager;
import android.webkit.WebViewClient;
import android.webkit.WebChromeClient;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.content.Context;
import android.content.Intent;

import androidx.activity.OnBackPressedCallback;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseUser;

import org.json.JSONObject;

import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.ByteArrayOutputStream;
import java.util.Collections;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Isolated staging game browser. Crucially, the old SharikaNative JS interface
 * is NEVER added to this WebView. The only channel is origin-scoped and main-frame
 * only; JWTs and app permissions cannot be accessed from the hosted page.
 */
public final class SharikaGameCenterActivity extends Activity {
    private static final String SITE_ORIGIN = "https://sharika-private-center-staging.soverixnet.workers.dev";
    private static final String GAME_ASSET_ORIGIN =
        "https://games-private-staging.sharika.app";
    private static final String ORIGINAL_GREEDY_ORIGIN =
        "https://sharika-games-unified-staging.soverixnet.workers.dev";
    private final ExecutorService io = Executors.newFixedThreadPool(4);
    private final AtomicInteger outstanding = new AtomicInteger();
    private WebView web;

    private SharikaWinnerTicker announcementTicker;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (BuildConfig.SHARIKA_PLAY_BUILD ||
            !"https://sharika-api-staging.soverixnet.workers.dev".equals(BuildConfig.SHARIKA_API_ORIGIN) ||
            FirebaseAuth.getInstance().getCurrentUser() == null) {
            finish();
            return;
        }
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() {
                WebView current = web;
                if (current == null || isFinishing() || isDestroyed()) {
                    finish();
                    return;
                }
                // First let the trusted Game Center close its active iframe.
                // Only leave this Activity when no game is currently open.
                current.evaluateJavascript(
                    "(function(){try{return window.sharikaPremiumBack?window.sharikaPremiumBack():false;}catch(e){return false;}})()",
                    value -> {
                        if (isFinishing() || isDestroyed()) return;
                        if (!"true".equals(value)) finish();
                    }
                );
            }
        });
        FrameLayout layout = new FrameLayout(this);
        layout.setBackgroundColor(Color.rgb(5, 32, 25));
        web = new WebView(this);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web,true);
        web.setBackgroundColor(Color.rgb(5, 32, 25));
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.getSettings().setAllowFileAccessFromFileURLs(false);
        web.getSettings().setAllowUniversalAccessFromFileURLs(false);
        web.getSettings().setJavaScriptCanOpenWindowsAutomatically(false);
        web.getSettings().setMediaPlaybackRequiresUserGesture(false);
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                // An app toolbar Back button closes this Activity only.
                // Main-frame restriction prevents sandboxed game iframes
                // from controlling native navigation or authenticated APIs.
                if (request.isForMainFrame() &&
                    "sharika-app".equals(uri.getScheme()) &&
                    "close".equals(uri.getHost())) {
                    runOnUiThread(SharikaGameCenterActivity.this::finish);
                    return true;
                }
                if (request.isForMainFrame() && "sharika-app".equals(uri.getScheme()) &&
                    "profile".equals(uri.getHost()) && uri.getPathSegments().size() == 1 &&
                    SITE_ORIGIN.equals(Uri.parse(view.getUrl()).getScheme() + "://" +
                        Uri.parse(view.getUrl()).getAuthority())) {
                    // The trusted, top-level Game Center can open a verified
                    // member profile, but no iframe or arbitrary URL can launch it.
                    String publicId = uri.getPathSegments().get(0);
                    if (publicId.matches("[0-9]{8}")) {
                        Intent profile = new Intent(SharikaGameCenterActivity.this, SharikaActivity.class);
                        profile.putExtra("sharika_game_rank_profile",publicId);
                        profile.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
                        startActivity(profile);
                        finish();
                    }
                    return true;
                }
                String origin = uri.getScheme() + "://" + uri.getAuthority();
                // The only allowed external subframe is our unprivileged
                // static game-asset host. Authenticated main-frame navigation
                // and native bridge access remain private-origin-only.
                if (!request.isForMainFrame() && (GAME_ASSET_ORIGIN.equals(origin) || ORIGINAL_GREEDY_ORIGIN.equals(origin) || SharikaHostedGameBridge.ORIGIN.equals(origin)))
                    return false;
                return !SITE_ORIGIN.equals(origin);
            }
        });
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER) || !SharikaHostedGameBridge.install(web)) {
            TextView unsupported = new TextView(this);
            unsupported.setText("Secure game bridge is unavailable on this Android WebView. Update Android System WebView.");
            unsupported.setTextColor(Color.WHITE);
            unsupported.setGravity(Gravity.CENTER);
            layout.addView(unsupported, new FrameLayout.LayoutParams(-1,-1));
            setContentView(layout);
            return;
        }
        WebViewCompat.addWebMessageListener(web, "SharikaGameBridge",
            Collections.singleton(SITE_ORIGIN), (view, message, sourceOrigin, isMainFrame, reply) -> {
                if (!isMainFrame || !SITE_ORIGIN.equals(sourceOrigin.toString())) return;
                if (view != web || isFinishing() || isDestroyed()) return;
                final JSONObject input;
                try { input = new JSONObject(message.getData()); }
                catch (Exception error) { return; }
                String id = input.optString("id","");
                String method = input.optString("method","");
                String path = input.optString("path","");
                if (!id.matches("[0-9]{1,9}") || !allowedGameRoute(method,path)) {
                    respond(reply,id,false,null,"game_route_not_allowed");
                    return;
                }
                if (outstanding.incrementAndGet() > ("GET".equals(method) ? 3 : 4)) {
                    outstanding.decrementAndGet();
                    respond(reply,id,false,null,"too_many_game_requests");
                    return;
                }
                JSONObject body = input.optJSONObject("body");
                requestGameApi(id,method,path,body,reply);
            });
        layout.addView(web,new FrameLayout.LayoutParams(-1,-1));
        // Do not place the former "SHARIKA" button over the game artwork.
        // Android System Back is handled by the dispatcher above: it closes
        // an active game first and exits this Activity only from the catalog.
        announcementTicker=new SharikaWinnerTicker(this,layout,()->false);
        setContentView(layout);
        openAuthenticatedPrivateCenter();
    }

    static boolean allowedGameRoute(String method,String path) {
        if (!"GET".equals(method) && !"POST".equals(method)) return false;
        if (path == null || path.length()>240 || path.contains("%") || path.contains("#")
            || path.contains("..") || path.contains("//")) return false;
        if ("POST".equals(method) && "/api/v1/center/game-launch-session".equals(path)) return true;
        if ("POST".equals(method) && "/native/redeem-hosted-game".equals(path)) return true;
        if ("GET".equals(method) && "/api/v1/game-catalog".equals(path)) return true;
        if ("GET".equals(method) && "/api/v1/center/manifest".equals(path)) return true;
        // A single authenticated read returns the same profile as the main
        // Sharika UI. No user ID can be provided or impersonated by the page.
        if ("GET".equals(method) && "/api/v1/me".equals(path)) return true;
        // The all-game podium reads verified scores for the three displayed periods.
        if ("GET".equals(method) &&
            path.matches("^/api/v1/rankings\\?kind=games&period=(daily|weekly|monthly)$")) return true;
        if ("GET".equals(method) &&
            path.matches("^/api/v1/users/[0-9]{8}$")) return true;
        if (path.matches("^/api/v1/(royal-ace|cleopatra|royal-slots)/state$")) return "GET".equals(method);
        if (path.matches("^/api/v1/(royal-ace|cleopatra|royal-slots)/spin$")) return "POST".equals(method);
        if (path.matches("^/api/v1/greedy-wheel/(state|records)$")) return "GET".equals(method);
        if ("/api/v1/greedy-wheel/bet".equals(path)) return "POST".equals(method);
        // Original recovered Monkey Greedy uses the authenticated native API bridge.
        if ("GET".equals(method) &&
            path.matches("^/api/v1/original-games/greedy/(state|history|rankings)$")) return true;
        if ("POST".equals(method) &&
            "/api/v1/original-games/greedy/bet".equals(path)) return true;
        // Recovered wheel-game bridges call these seven routes through the same
        // origin-scoped native bridge. Cloudflare still enforces Firebase auth,
        // active account, publication and betting gates for every request.
        if ("GET".equals(method) &&
            path.matches("^/api/v1/original-games/(arabnations|b45|geyzargreedy|kurdishwolf|lucky77|luckywheel|roulette|teenpatti)/(state|history|stats|rankings|winners|players)$")) return true;
        // Crash Rocket uses the authenticated native bridge for server-owned bets and cashouts.
        if ("GET".equals(method) &&
            path.matches("^/api/v1/original-games/crashrocket/(state|history|rankings|players|winners|balance)$")) return true;
        if ("POST".equals(method) &&
            path.matches("^/api/v1/original-games/crashrocket/(bet|cashout)$")) return true;
        if ("GET".equals(method) &&
            path.matches("^/api/v1/original-games/crashrocket/rankings\\?period=(daily|weekly|monthly)$")) return true;
        // Ocean Hunter server-side shots, catches, expiry refunds and table selection.
        if ("GET".equals(method) &&
            path.matches("^/api/v1/original-games/oceanhunter/(state|records)$")) return true;
        if ("POST".equals(method) &&
            path.matches("^/api/v1/original-games/oceanhunter/(shot|hit|expire|table)$")) return true;
        // Recovered slot clients use the same Firebase-authenticated bridge.
        if ("GET".equals(method) &&
            path.matches("^/api/v1/original-games/(blackbeard|egyptianqueen|gateszagros|kawayasngar|zeustreasures)/(state|history)$")) return true;
        if ("POST".equals(method) &&
            path.matches("^/api/v1/original-games/(blackbeard|egyptianqueen|gateszagros|kawayasngar|zeustreasures)/spin$")) return true;
        if ("GET".equals(method) &&
            path.matches("^/api/v1/original-games/(arabnations|b45|geyzargreedy|kurdishwolf|lucky77|luckywheel|roulette|teenpatti)/rankings\\?period=(daily|weekly|monthly|lastweek)(?:&metric=(totalWin|totalBet|profitLoss|winCount))?$")) return true;
        if ("POST".equals(method) &&
            path.matches("^/api/v1/original-games/(arabnations|b45|geyzargreedy|kurdishwolf|lucky77|luckywheel|roulette|teenpatti)/(bet|pick)$")) return true;
        // Verified global Food Wheel winners are read-only and require auth.
        if ("/api/v1/original-games/greedy-classic/winners".equals(path))
            return "GET".equals(method);
        if ("GET".equals(method) &&
            path.matches("^/api/v1/original-games/(sovera-food|sovera-gaddy|night-food|jackpot-fruit|food-deluxe|greedybaby|greedy-classic|fruit-royale)/(state|history|stats|rankings)$"))
            return true;
        if ("GET".equals(method) &&
            path.matches("^/api/v1/original-games/(sovera-food|sovera-gaddy|night-food|jackpot-fruit|food-deluxe|greedybaby|greedy-classic|fruit-royale)/rankings\\?period=(daily|weekly|monthly)(?:&metric=(totalWin|totalBet|profitLoss|winCount))?$"))
            return true;
        return "POST".equals(method) && path.matches(
            "^/api/v1/original-games/(sovera-food|sovera-gaddy|night-food|jackpot-fruit|food-deluxe|greedybaby|greedy-classic|fruit-royale)/bet$");
    }

    /** Obtain a one-use site ticket from the already-authenticated Sharika Worker.
     * Never hand Firebase tokens to hosted JS or put them into a URL.
     */
    private void openAuthenticatedPrivateCenter() {
        FirebaseUser signedIn = FirebaseAuth.getInstance().getCurrentUser();
        if (signedIn == null) { finish(); return; }
        signedIn.getIdToken(false).addOnCompleteListener(this, task -> {
            if (!task.isSuccessful() || task.getResult() == null ||
                task.getResult().getToken() == null) {
                showPrivateCenterError("Session unavailable. Sign in again.");
                return;
            }
            String idToken=task.getResult().getToken();
            io.execute(() -> {
                HttpURLConnection connection=null;
                try {
                    connection=(HttpURLConnection)new URL(BuildConfig.SHARIKA_API_ORIGIN+
                        "/api/v1/center/launch-ticket").openConnection();
                    connection.setRequestMethod("POST");
                    connection.setConnectTimeout(12000);
                    connection.setReadTimeout(12000);
                    connection.setInstanceFollowRedirects(false);
                    connection.setDoOutput(true);
                    connection.setRequestProperty("Authorization","Bearer "+idToken);
                    connection.setRequestProperty("Content-Type","application/json");
                    try(OutputStream stream=connection.getOutputStream()) {
                        stream.write("{}".getBytes(StandardCharsets.UTF_8));
                    }
                    if(connection.getResponseCode()!=201)throw new IllegalStateException("launch_unavailable");
                    JSONObject reply;
                    try(InputStream in=connection.getInputStream()){
                        reply=new JSONObject(readLimited(in));
                    }
                    String ticket=reply.optString("ticket","");
                    if(!ticket.matches("[A-Za-z0-9_-]{43}"))
                        throw new IllegalStateException("launch_ticket_invalid");
                    runOnUiThread(() -> {
                        if (web != null && !isFinishing() && !isDestroyed()) {
                            String section = getIntent().getStringExtra("center_section");
                            int eventId = getIntent().getIntExtra("center_event_id", 0);
                            String suffix = "events".equals(section) ? "&tab=events" +
                                (eventId > 0 ? "&event=" + eventId : "") : "";
                            web.loadUrl(SITE_ORIGIN + "/session?ticket=" + ticket + suffix);
                        }
                    });
                } catch (Exception e) {
                    showPrivateCenterError("Private Game Center unavailable.");
                } finally {if(connection!=null)connection.disconnect();}
            });
        });
    }

    private void showPrivateCenterError(String detail){
        runOnUiThread(() -> {
            if(isFinishing()||isDestroyed())return;
            FrameLayout screen=new FrameLayout(this);
            screen.setBackgroundColor(Color.rgb(5,32,25));
            LinearLayout content=new LinearLayout(this);
            content.setOrientation(LinearLayout.VERTICAL);
            content.setGravity(Gravity.CENTER);
            content.setPadding(32,32,32,32);
            TextView message=new TextView(this);
            message.setText(detail);
            message.setTextColor(Color.WHITE);
            message.setGravity(Gravity.CENTER);
            message.setTextSize(16);
            content.addView(message,new LinearLayout.LayoutParams(-1,-2));
            Button retry=new Button(this);
            retry.setText("Retry");
            LinearLayout.LayoutParams retryParams=new LinearLayout.LayoutParams(
                -2,-2);
            retryParams.topMargin=24;
            content.addView(retry,retryParams);
            retry.setOnClickListener(view -> {
                retry.setEnabled(false);
                retry.setText("Retrying…");
                openAuthenticatedPrivateCenter();
            });
            screen.addView(content,new FrameLayout.LayoutParams(-1,-1));
            setContentView(screen);
        });
    }

    private void requestGameApi(String id,String method,String path,JSONObject body,JavaScriptReplyProxy reply) {
        if ("/native/redeem-hosted-game".equals(path)) {
            io.execute(() -> {
                try { respond(reply,id,true,SharikaHostedGameBridge.redeem(SharikaGameCenterActivity.this,body),null); }
                catch (Exception error) { respond(reply,id,false,null,error instanceof IllegalArgumentException ? error.getMessage() : "hosted_game_session_failed"); }
                finally { outstanding.decrementAndGet(); }
            });
            return;
        }
        FirebaseUser user=FirebaseAuth.getInstance().getCurrentUser();
        if (user == null) {
            outstanding.decrementAndGet();
            respond(reply,id,false,null,"login_required");
            return;
        }
        user.getIdToken(false).addOnCompleteListener(this,task->{
            if (!task.isSuccessful() || task.getResult()==null ||
                task.getResult().getToken()==null) {
                outstanding.decrementAndGet();
                respond(reply,id,false,null,"firebase_token_unavailable");
                return;
            }
            final String token=task.getResult().getToken();
            io.execute(()->{
                HttpURLConnection connection=null;
                try {
                    connection=(HttpURLConnection)new URL(BuildConfig.SHARIKA_API_ORIGIN+path).openConnection();
                    connection.setRequestMethod(method);
                    connection.setConnectTimeout("POST".equals(method) ? 8000 : 12000);
                    connection.setReadTimeout("POST".equals(method) ? 9000 : 12000);
                    connection.setInstanceFollowRedirects(false);
                    connection.setRequestProperty("Authorization","Bearer "+token);
                    connection.setRequestProperty("Accept","application/json");
                    if ("POST".equals(method)) {
                        byte[] b=(body==null?"{}":body.toString()).getBytes(StandardCharsets.UTF_8);
                        if(b.length>4096)throw new IllegalArgumentException("bet_request_too_large");
                        connection.setDoOutput(true);
                        connection.setRequestProperty("Content-Type","application/json");
                        try(OutputStream os=connection.getOutputStream()){os.write(b);}
                    }
                    int code=connection.getResponseCode();
                    if(code>=300 && code<400)throw new IllegalArgumentException("game_redirect_denied");
                    try(InputStream stream=code>=400?connection.getErrorStream():connection.getInputStream()) {
                        String raw=stream==null?"{}":readLimited(stream);
                        JSONObject data=new JSONObject(raw);
                        if(code>=200&&code<300)respond(reply,id,true,data,null);
                        else respond(reply,id,false,null,data.optString("error","http_"+code));
                    }
                }catch(Exception error){
                    respond(reply,id,false,null,error instanceof IllegalArgumentException?
                        error.getMessage():"game_network_unavailable");
                }finally {
                    if(connection!=null)connection.disconnect();
                    outstanding.decrementAndGet();
                }
            });
        });
    }

    private static String readLimited(InputStream in) throws Exception {
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        byte[] buffer=new byte[4096];int n;
        while((n=in.read(buffer))!=-1){
            if(out.size()+n>1024*1024)throw new IllegalArgumentException("game_response_too_large");
            out.write(buffer,0,n);
        }
        return out.toString(StandardCharsets.UTF_8.name());
    }

    private void respond(JavaScriptReplyProxy proxy,String id,boolean ok,JSONObject data,String error) {
        JSONObject response=new JSONObject();
        try {
            response.put("id",id);
            response.put("ok",ok);
            if(data!=null)response.put("data",data);
            if(error!=null)response.put("error",error);
        }catch(Exception ignored){return;}
        runOnUiThread(()->{
            if(web!=null && !isFinishing() && !isDestroyed())
                proxy.postMessage(response.toString());
        });
    }
    @Override @SuppressWarnings("deprecation") public void onBackPressed(){
        // Android Back first exits the active iframe to the Premium Games
        // catalog. A second Back closes this Activity. Keep the existing
        // signed-in WebView session and never reload the game center.
        if(web==null){finish();return;}
        web.evaluateJavascript(
            "(function(){return window.sharikaPremiumBack && "+
            "window.sharikaPremiumBack() ? 'handled':'exit';})()",
            result -> {
                if(!isFinishing() && (result==null || !result.contains("handled")))finish();
            });
    }
    @Override protected void onResume(){
        super.onResume();
        if(announcementTicker!=null)announcementTicker.start();
    }
    @Override protected void onPause(){
        if(announcementTicker!=null)announcementTicker.stop();
        super.onPause();
    }
    @Override protected void onDestroy(){
        if(announcementTicker!=null)announcementTicker.destroy();
        if(web!=null){web.stopLoading();web.destroy();web=null;}
        io.shutdownNow();
        super.onDestroy();
    }
}
