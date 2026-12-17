package com.soverixnet.sharika;

import android.app.Activity;
import android.app.Dialog;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;

import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseUser;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Room-only, 65%-screen secure hosted game bottom sheet.
 *
 * Important: this is a Dialog inside the existing SharikaActivity, NOT a
 * second Activity. The voice-room WebView, active WebRTC and mic service
 * stay alive in the same Activity while the game is being played.
 * The hosted page has ONLY an origin-scoped, main-frame message listener.
 * It never receives SharikaNative, Firebase tokens or arbitrary HTTP access.
 */
final class SharikaRoomGameDialog {
    private static final String SITE_ORIGIN =
        "https://sharika-private-center-staging.soverixnet.workers.dev";
    private static final String GAME_ASSET_ORIGIN =
        "https://games.sharika.app";
    private final Activity host;
    private final ExecutorService io = Executors.newFixedThreadPool(4);
    private final AtomicInteger outstanding = new AtomicInteger();
    private final AtomicBoolean closed = new AtomicBoolean();
    private final Dialog dialog;
    private android.view.View banner;
    private FrameLayout bannerHome;
    private int bannerIndex;
    private android.view.ViewGroup.LayoutParams bannerLayout;
    private final String initialGame;
    private final String roomId;
    private final String tableId;
    private WebView gameWebView;

    private SharikaRoomGameDialog(Activity host, String initialGame, String roomId, String tableId) {
        this.initialGame=initialGame;
        this.roomId=roomId;
        this.tableId=tableId;
        this.host=host;
        this.dialog=new Dialog(host);
    }

    static SharikaRoomGameDialog show(Activity host, String requestedGame, String roomId, String tableId) {
        if (BuildConfig.SHARIKA_PLAY_BUILD ||
            !"https://sharika-api-staging.soverixnet.workers.dev".equals(BuildConfig.SHARIKA_API_ORIGIN) ||
            FirebaseAuth.getInstance().getCurrentUser()==null)
            return null;
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            Toast.makeText(host,"Please update Android System WebView for secure games",
                Toast.LENGTH_LONG).show();
            return null;
        }
        if(roomId==null||!roomId.matches("[A-Za-z0-9_-]{8}")||
           tableId==null||!tableId.matches("[A-Za-z0-9_-]{1,40}"))return null;
        SharikaRoomGameDialog panel = new SharikaRoomGameDialog(host,
            requestedGame!=null&&requestedGame.matches("[a-z0-9-]{1,48}")?requestedGame:"",
            roomId,tableId);
        panel.open();
        return panel;
    }

    boolean isShowing() { return dialog.isShowing()&&!closed.get(); }

    void dismiss() { if(dialog.isShowing())dialog.dismiss(); }

    private void open() {
        FrameLayout container=new FrameLayout(host);
        // A single opaque, rounded Royal Emerald surface keeps the room
        // seats visible ABOVE the 65% sheet, never through its game icons.
        GradientDrawable sheetBg=new GradientDrawable(
            GradientDrawable.Orientation.TOP_BOTTOM,
            new int[]{Color.rgb(12,55,44),Color.rgb(3,29,23)});
        sheetBg.setCornerRadius(dp(23));
        sheetBg.setStroke(dp(1),Color.rgb(177,141,83));
        container.setBackground(sheetBg);
        container.setClipToOutline(true);

        WebView view=new WebView(host);
        gameWebView=view;
        view.setBackgroundColor(Color.TRANSPARENT);
        view.getSettings().setJavaScriptEnabled(true);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(view,true);
        view.getSettings().setDomStorageEnabled(true);
        view.getSettings().setAllowFileAccess(false);
        view.getSettings().setAllowContentAccess(false);
        view.getSettings().setAllowFileAccessFromFileURLs(false);
        view.getSettings().setAllowUniversalAccessFromFileURLs(false);
        view.getSettings().setJavaScriptCanOpenWindowsAutomatically(false);
        view.getSettings().setMediaPlaybackRequiresUserGesture(false);
        view.setWebChromeClient(new WebChromeClient());
        view.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView browser,WebResourceRequest req) {
                Uri uri=req.getUrl();
                String origin=uri.getScheme()+"://"+uri.getAuthority();
                // Only our first-party static game host can load as a child
                // iframe. Keep all top-level navigation on the private host.
                if(!req.isForMainFrame()&&GAME_ASSET_ORIGIN.equals(origin))return false;
                return !SITE_ORIGIN.equals(origin);
            }
        });
        WebViewCompat.addWebMessageListener(view,"SharikaGameBridge",
            Collections.singleton(SITE_ORIGIN),(browser,message,sourceOrigin,isMainFrame,reply)->{
                if(closed.get()||browser!=gameWebView||!isMainFrame||
                   !SITE_ORIGIN.equals(sourceOrigin.toString()))return;
                final JSONObject input;
                try{input=new JSONObject(message.getData());}catch(Exception error){return;}
                String id=input.optString("id","");
                String method=input.optString("method","");
                String path=input.optString("path","");
                if(!id.matches("[0-9]{1,9}")||
                   !SharikaGameCenterActivity.allowedGameRoute(method,path)){
                    respond(reply,id,false,null,"game_route_not_allowed");
                    return;
                }
                if(outstanding.incrementAndGet()>("GET".equals(method)?3:4)){
                    outstanding.decrementAndGet();
                    respond(reply,id,false,null,"too_many_game_requests");
                    return;
                }
                requestGameApi(id,method,path,input.optJSONObject("body"),reply);
            });

        container.addView(view,new FrameLayout.LayoutParams(-1,-1));
        TextView close=new TextView(host);
        close.setText("×");close.setTextSize(26);close.setTextColor(Color.rgb(255,229,169));
        close.setGravity(Gravity.CENTER);
        GradientDrawable closeBg=new GradientDrawable();
        closeBg.setColor(Color.rgb(10,51,39));
        closeBg.setCornerRadius(dp(18));
        closeBg.setStroke(dp(1),Color.rgb(229,184,104));
        close.setBackground(closeBg);
        close.setContentDescription("Close room game panel");
        FrameLayout.LayoutParams closePos=new FrameLayout.LayoutParams(dp(34),dp(34),
            Gravity.TOP|Gravity.END);
        closePos.setMargins(0,dp(5),dp(6),0);
        container.addView(close,closePos);
        close.setOnClickListener(v->dismiss());

        dialog.setContentView(container);
        dialog.setCancelable(true);
        dialog.setCanceledOnTouchOutside(true);
        dialog.setOnDismissListener(v->cleanup());
        dialog.show();
        // Read the Window after show(): some Android builds return a not-yet
        // attached window before show(), leaving the room sheet at wrap-content
        // height and making the in-room game panel appear not to open.
        Window window=dialog.getWindow();
        if(window!=null){
            window.setBackgroundDrawableResource(android.R.color.transparent);
            window.clearFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND);
            window.setDimAmount(0f);
            window.setGravity(Gravity.BOTTOM);
            window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING);
        }
        if(window!=null){
            int height="greedybaby".equals(initialGame)
                ? WindowManager.LayoutParams.MATCH_PARENT
                : Math.round(host.getResources().getDisplayMetrics().heightPixels*.65f);
            window.setLayout(WindowManager.LayoutParams.MATCH_PARENT,height);
        }
        // Only the full-height game dialog covers the activity's top banner.
        if("greedybaby".equals(initialGame)){
            banner=host.findViewById(android.R.id.content).findViewWithTag(SharikaWinnerTicker.VIEW_TAG);
            if(banner!=null && banner.getParent() instanceof FrameLayout){
                bannerHome=(FrameLayout)banner.getParent();
                bannerIndex=bannerHome.indexOfChild(banner);
                bannerLayout=banner.getLayoutParams();
                FrameLayout.LayoutParams gameLayout=new FrameLayout.LayoutParams((FrameLayout.LayoutParams)bannerLayout);
                gameLayout.width=Math.min(gameLayout.width,host.getResources().getDisplayMetrics().widthPixels-dp(88));
                bannerHome.removeView(banner);
                container.addView(banner,gameLayout);
            }
        }
        openAuthenticatedRoomGames();
    }

    /** Obtain a short-lived Private Center ticket, redeem it natively, and
     * store only the HttpOnly center cookie before loading the page. No ticket
     * or Firebase credential is placed in the URL or exposed to JavaScript.
     */
    private void openAuthenticatedRoomGames() {
        final FirebaseUser user=FirebaseAuth.getInstance().getCurrentUser();
        if(user==null || BuildConfig.SHARIKA_PLAY_BUILD ||
            !"https://sharika-api-staging.soverixnet.workers.dev".equals(BuildConfig.SHARIKA_API_ORIGIN)){
            failRoomLaunch("Sign in to Sharika before opening games.");
            return;
        }
        user.getIdToken(false).addOnCompleteListener(host,task->{
            if(closed.get())return;
            if(!task.isSuccessful()||task.getResult()==null||task.getResult().getToken()==null){
                failRoomLaunch("Unable to verify Sharika login.");return;
            }
            final String firebaseToken=task.getResult().getToken();
            final String pageUrl=SITE_ORIGIN+"/?view=room&surface=app&roomId="+
                Uri.encode(roomId)+"&tableId="+Uri.encode(tableId)+
                (initialGame.isEmpty()?"":"&game="+Uri.encode(initialGame));
            io.execute(()->{
                try{
                    redeemPrivateCenterTicketAndStoreCookie(firebaseToken);
                    host.runOnUiThread(()->{
                        if(!closed.get()&&gameWebView!=null)gameWebView.loadUrl(pageUrl);
                    });
                }catch(Exception error){
                    failRoomLaunch("Unable to open a secure Sharika game session.");
                }
            });
        });
    }

    private void redeemPrivateCenterTicketAndStoreCookie(String firebaseToken)throws Exception{
        HttpURLConnection api=null,center=null;
        try{
            api=(HttpURLConnection)new URL(BuildConfig.SHARIKA_API_ORIGIN+
                "/api/v1/center/launch-ticket").openConnection();
            api.setRequestMethod("POST");
            api.setConnectTimeout(7000);api.setReadTimeout(7000);
            api.setInstanceFollowRedirects(false);
            api.setRequestProperty("Authorization","Bearer "+firebaseToken);
            api.setRequestProperty("Content-Type","application/json");
            api.setRequestProperty("Accept","application/json");
            api.setDoOutput(true);
            try(OutputStream out=api.getOutputStream()){out.write("{}".getBytes(StandardCharsets.UTF_8));}
            int apiStatus=api.getResponseCode();
            if(apiStatus!=201)throw new IllegalArgumentException("center_ticket_issue_failed");
            JSONObject issued;
            try(InputStream in=api.getInputStream()){issued=new JSONObject(readLimited(in));}
            String ticket=issued.optString("ticket","");
            if(!ticket.matches("[A-Za-z0-9_-]{43}"))
                throw new IllegalArgumentException("center_ticket_invalid");

            center=(HttpURLConnection)new URL(SITE_ORIGIN+"/session/redeem").openConnection();
            center.setRequestMethod("POST");
            center.setConnectTimeout(7000);center.setReadTimeout(7000);
            center.setInstanceFollowRedirects(false);
            center.setRequestProperty("Origin",SITE_ORIGIN);
            center.setRequestProperty("Content-Type","application/json");
            center.setRequestProperty("Accept","application/json");
            center.setDoOutput(true);
            JSONObject payload=new JSONObject();payload.put("ticket",ticket);
            try(OutputStream out=center.getOutputStream()){
                out.write(payload.toString().getBytes(StandardCharsets.UTF_8));
            }
            if(center.getResponseCode()!=201)
                throw new IllegalArgumentException("center_ticket_redeem_failed");
            JSONObject redeemed;
            try(InputStream in=center.getInputStream()){redeemed=new JSONObject(readLimited(in));}
            if(!redeemed.optBoolean("ok",false))
                throw new IllegalArgumentException("center_session_invalid");
            String cookie=center.getHeaderField("Set-Cookie");
            if(cookie==null||!cookie.startsWith("__Host-sh_center=")||
                !cookie.contains("HttpOnly")||!cookie.contains("Secure")||
                !cookie.contains("SameSite=Lax"))
                throw new IllegalArgumentException("center_cookie_missing");
            CountDownLatch latch=new CountDownLatch(1);
            java.util.concurrent.atomic.AtomicBoolean stored=new java.util.concurrent.atomic.AtomicBoolean(false);
            host.runOnUiThread(()->{
                try{
                    CookieManager manager=CookieManager.getInstance();
                    manager.setAcceptCookie(true);
                    manager.setCookie(SITE_ORIGIN,cookie,accepted->{
                        stored.set(Boolean.TRUE.equals(accepted));
                        manager.flush();latch.countDown();
                    });
                }catch(Exception error){latch.countDown();}
            });
            if(!latch.await(6,TimeUnit.SECONDS)||!stored.get())
                throw new IllegalArgumentException("center_cookie_store_failed");
        }finally{
            if(api!=null)api.disconnect();
            if(center!=null)center.disconnect();
        }
    }

    private void failRoomLaunch(String message){
        host.runOnUiThread(()->{
            if(closed.get())return;
            Toast.makeText(host,message,Toast.LENGTH_LONG).show();
            dismiss();
        });
    }

    private int dp(float value){
        return Math.round(value*host.getResources().getDisplayMetrics().density);
    }

    private void requestGameApi(String id,String method,String path,JSONObject body,
                                JavaScriptReplyProxy reply){
        FirebaseUser user=FirebaseAuth.getInstance().getCurrentUser();
        if(user==null||closed.get()){
            outstanding.decrementAndGet();
            respond(reply,id,false,null,"login_required");return;
        }
        user.getIdToken(false).addOnCompleteListener(host,task->{
            if(closed.get()||!task.isSuccessful()||task.getResult()==null||
                task.getResult().getToken()==null){
                outstanding.decrementAndGet();
                respond(reply,id,false,null,"firebase_token_unavailable");
                return;
            }
            String token=task.getResult().getToken();
            io.execute(()->{
                HttpURLConnection connection=null;
                try{
                    connection=(HttpURLConnection)new URL(BuildConfig.SHARIKA_API_ORIGIN+path)
                        .openConnection();
                    connection.setRequestMethod(method);
                    connection.setConnectTimeout("POST".equals(method)?4000:12000);
                    connection.setReadTimeout("POST".equals(method)?4500:12000);
                    connection.setInstanceFollowRedirects(false);
                    connection.setRequestProperty("Authorization","Bearer "+token);
                    connection.setRequestProperty("Accept","application/json");
                    if("POST".equals(method)){
                        byte[] bytes=(body==null?"{}":body.toString())
                            .getBytes(StandardCharsets.UTF_8);
                        if(bytes.length>4096)throw new IllegalArgumentException("game_request_too_large");
                        connection.setDoOutput(true);
                        connection.setRequestProperty("Content-Type","application/json");
                        try(OutputStream out=connection.getOutputStream()){out.write(bytes);}
                    }
                    int status=connection.getResponseCode();
                    if(status>=300&&status<400)throw new IllegalArgumentException("game_redirect_denied");
                    try(InputStream stream=status>=400?connection.getErrorStream():connection.getInputStream()){
                        JSONObject data=new JSONObject(stream==null?"{}":readLimited(stream));
                        if(status>=200&&status<300){
                            if("/api/v1/center/game-launch-session".equals(path)){
                                String ticket=data.optString("ticket","");
                                String slug=data.optString("game_slug","");
                                if(!ticket.matches("[A-Za-z0-9_-]{43}")||
                                   !slug.matches("[a-z0-9][a-z0-9-]{1,63}"))
                                    throw new IllegalArgumentException("invalid_game_launch_ticket");
                                redeemGameLaunchTicket(ticket,slug);
                                data.remove("ticket");
                                data.put("session_ready",true);
                            }
                            respond(reply,id,true,data,null);
                        }else respond(reply,id,false,null,data.optString("error","http_"+status));
                    }
                }catch(Exception error){
                    respond(reply,id,false,null,
                        error instanceof IllegalArgumentException?error.getMessage():
                            "game_network_unavailable");
                }finally{
                    if(connection!=null)connection.disconnect();
                    outstanding.decrementAndGet();
                }
            });
        });
    }

    /** Redeem the short-lived Sharika ticket server-to-server from native
     * code. The returned opaque session token is accepted only as an
     * HttpOnly cookie for games.sharika.app; it is never exposed to JS.
     */
    private void redeemGameLaunchTicket(String ticket,String slug)throws Exception{
        HttpURLConnection connection=null;
        try{
            connection=(HttpURLConnection)new URL(GAME_ASSET_ORIGIN+
                "/api/sharika/session/redeem").openConnection();
            connection.setRequestMethod("POST");
            connection.setConnectTimeout(7000);
            connection.setReadTimeout(7000);
            connection.setInstanceFollowRedirects(false);
            connection.setRequestProperty("Origin",GAME_ASSET_ORIGIN);
            connection.setRequestProperty("Content-Type","application/json");
            connection.setRequestProperty("Accept","application/json");
            connection.setDoOutput(true);
            JSONObject payload=new JSONObject();
            payload.put("launch_ticket",ticket);
            payload.put("game_slug",slug);
            try(OutputStream out=connection.getOutputStream()){
                out.write(payload.toString().getBytes(StandardCharsets.UTF_8));
            }
            int status=connection.getResponseCode();
            if(status!=201)throw new IllegalArgumentException("game_session_redemption_failed");
            JSONObject result;
            try(InputStream in=connection.getInputStream()){
                result=new JSONObject(readLimited(in));
            }
            if(!result.optBoolean("ok",false)||!slug.equals(result.optString("game_slug","")))
                throw new IllegalArgumentException("game_session_context_invalid");
            String cookie=connection.getHeaderField("Set-Cookie");
            if(cookie==null||!cookie.startsWith("__Host-sharika_game_session=")||
                !cookie.contains("HttpOnly")||!cookie.contains("Secure")||
                !cookie.contains("SameSite=None"))
                throw new IllegalArgumentException("secure_game_cookie_missing");
            CountDownLatch latch=new CountDownLatch(1);
            java.util.concurrent.atomic.AtomicBoolean stored=new java.util.concurrent.atomic.AtomicBoolean(false);
            host.runOnUiThread(()->{
                try{
                    CookieManager manager=CookieManager.getInstance();
                    manager.setAcceptCookie(true);
                    manager.setCookie(GAME_ASSET_ORIGIN,cookie,accepted->{
                        stored.set(Boolean.TRUE.equals(accepted));
                        manager.flush();
                        latch.countDown();
                    });
                }catch(Exception error){latch.countDown();}
            });
            if(!latch.await(6,TimeUnit.SECONDS)||!stored.get())
                throw new IllegalArgumentException("secure_game_cookie_store_failed");
        }finally{if(connection!=null)connection.disconnect();}
    }

    private static String readLimited(InputStream stream)throws Exception{
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        byte[] buffer=new byte[4096];int n;
        while((n=stream.read(buffer))!=-1){
            if(out.size()+n>1024*1024)throw new IllegalArgumentException("game_response_too_large");
            out.write(buffer,0,n);
        }
        return out.toString(StandardCharsets.UTF_8.name());
    }

    private void respond(JavaScriptReplyProxy reply,String id,boolean ok,JSONObject data,String error){
        if(closed.get())return;
        JSONObject response=new JSONObject();
        try{
            response.put("id",id);response.put("ok",ok);
            if(data!=null)response.put("data",data);
            if(error!=null)response.put("error",error);
        }catch(Exception ignored){return;}
        host.runOnUiThread(()->{
            if(!closed.get()&&gameWebView!=null)reply.postMessage(response.toString());
        });
    }

    private void cleanup(){
        if(!closed.compareAndSet(false,true))return;
        if(bannerHome!=null){
            ((android.view.ViewGroup)banner.getParent()).removeView(banner);
            bannerHome.addView(banner,Math.min(bannerIndex,bannerHome.getChildCount()),bannerLayout);
            bannerHome=null;
        }
        if(gameWebView!=null){
            gameWebView.stopLoading();
            gameWebView.loadUrl("about:blank");
            gameWebView.destroy();
            gameWebView=null;
        }
        io.shutdownNow();
    }
}
