package com.soverixnet.sharika;

import android.app.Activity;
import android.webkit.CookieManager;
import android.webkit.WebView;
import androidx.webkit.WebViewFeature;

import androidx.webkit.WebViewCompat;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Set;
import java.util.HashSet;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

final class SharikaHostedGameBridge {
    static final String ORIGIN = "https://sharika-private-center-staging.soverixnet.workers.dev";
    private static final String GAME_ASSET_ORIGIN = "https://games-private-staging.sharika.app";
    // Session redemption and its host-only __Host cookie belong to the game Worker,
    // not the top-level private-center origin used for parent postMessage traffic.

    private static final Set<String> WALLET_GAMES = Collections.unmodifiableSet(new HashSet<>(Arrays.asList(
            "star-royal-1", "star-royal-2", "star-royal-3",
            "star-orbit-1", "star-orbit-2", "star-orbit-3",
            "star-football-1", "star-football-2", "star-football-3",
            "star-racing-1", "star-racing-2", "star-racing-3",
            "star-monkey-1", "star-monkey-2", "star-monkey-3",
            "star-forest-1", "star-forest-2", "star-forest-3",
            "star-77", "star-777", "star-777-pro", "star-rocket",
            "star-food", "lantern", "star-fruit", "star-tp", "star-tpjp", "star-lion"
    )));
    private static final Set<String> FREE_GAMES = Collections.unmodifiableSet(new HashSet<>(Arrays.asList(
            "star-ludo-1", "star-ludo-2", "star-ludo-3",
            "star-domino-1", "star-domino-2", "star-domino-3",
            "star-jackaroo-1", "star-jackaroo-2", "star-jackaroo-3"
    )));

    private static final String DOCUMENT_START_SCRIPT =
            "(function(){try{" +
            "if(location.origin!=='" + ORIGIN + "'&&location.origin!=='" + GAME_ASSET_ORIGIN + "')return;" +
            "var hit=location.pathname.match(/^\\/games\\/([a-z0-9-]+)\\/index\\.html$/);" +
            "if(!hit)return;var slug=hit[1];" +
            "var allowed=new Set(" +
            "['star-royal-1','star-royal-2','star-royal-3','star-orbit-1','star-orbit-2','star-orbit-3'," +
            "'star-football-1','star-football-2','star-football-3','star-racing-1','star-racing-2','star-racing-3'," +
            "'star-monkey-1','star-monkey-2','star-monkey-3','star-forest-1','star-forest-2','star-forest-3'," +
            "'star-77','star-777','star-777-pro','star-rocket','star-food','lantern','star-fruit','star-tp','star-tpjp','star-lion'," +
            "'star-ludo-1','star-ludo-2','star-ludo-3','star-domino-1','star-domino-2','star-domino-3'," +
            "'star-jackaroo-1','star-jackaroo-2','star-jackaroo-3','mrmar']);" +
            "if(!allowed.has(slug))return;" +
            "var q=new URLSearchParams(location.search),roomId=q.get('roomId')||'center',tableId=q.get('tableId')||'main';" +
            "var mode=q.get('gameMode')==='room'?'2':'3';" +
            "var code=(slug==='star-777'||slug==='star-777-pro')?'SSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSS':'sharika-cookie-session';" +
            "var cfg={appChannel:'sharika',appId:21397507,userId:q.get('userId')||'sharika',code:code,roomId:roomId,tableId:tableId," +
            "gameMode:mode,orientation:1,language:'en',gameConfig:{sceneMode:1,currencyIcon:'COIN'},gsp:301,safeHeight:0};" +
            "var send=function(type){try{window.parent.postMessage({type:type},'https://sharika-private-center-staging.soverixnet.workers.dev')}catch(e){}};" +
            "window.NativeBridge=Object.assign({},window.NativeBridge||{},{getConfig:function(){return JSON.stringify(cfg)}," +
            "gameLoaded:function(){send('sharika:hosted-game-loaded')},gameRecharge:function(){send('sharika:hosted-game-recharge')}," +
            "destroy:function(){send('sharika:hosted-game-exit')}});" +
            "if(slug.indexOf('star-ludo-')===0){try{" +
            "var translateText=function(v){return String(v).split('Match ID পাওয়া যায়নি। টেবিল থেকে আবার প্রবেশ করুন।').join('Match ID not found. Please re-enter from the table.')" +
            ".split('প্রতিটি খেলোয়াড়ের dice তার নিজের কোণায়। উজ্জ্বল বর্ডার দেখায় কার চাল চলছে।').join('Each player\\'s dice is in their own corner. The highlighted border shows whose turn it is.')" +
            ".split('নিরাপদ সংযোগ চালু হয়নি:').join('Secure connection could not be started:')};" +
            "var translateNode=function(root){if(!root)return;if(root.nodeType===3){var v=translateText(root.nodeValue||'');if(v!==root.nodeValue)root.nodeValue=v;return;}" +
            "var walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);var n;while((n=walker.nextNode())){var v=translateText(n.nodeValue||'');if(v!==n.nodeValue)n.nodeValue=v;}};" +
            "var observer=new MutationObserver(function(records){if(document.documentElement){document.documentElement.lang='en';document.documentElement.dir='ltr';}" +
            "records.forEach(function(r){if(r.type==='characterData')translateNode(r.target);r.addedNodes.forEach(translateNode);});});" +
            "observer.observe(document,{subtree:true,childList:true,characterData:true});" +
            "if(document.documentElement){document.documentElement.lang='en';document.documentElement.dir='ltr';}translateNode(document);" +
            "}catch(e){}}" +
            "if(slug.indexOf('star-ludo-')===0&&q.get('ticket')){" +
            "var originalFetch=window.fetch.bind(window);" +
            "window.fetch=function(input,init){var u;try{u=new URL(typeof input==='string'?input:input.url,location.href)}catch(e){}" +
            "if(u&&u.origin===location.origin&&u.pathname==='/api/sharika/session/redeem')" +
            "return Promise.resolve(new Response(JSON.stringify({ok:true,game_slug:slug,room_id:roomId,table_id:tableId,game_mode:q.get('gameMode')||'center',expires_in_seconds:1800})," +
            "{status:201,headers:{'content-type':'application/json'}}));" +
            "return originalFetch(input,init)}" +
            "}" +
            "window.addEventListener('message',function(e){if(e.origin!=='https://sharika-private-center-staging.soverixnet.workers.dev')return;" +
            "var d=e.data;if(!d||d.type!=='SHARIKA_PROFILE_INIT'||!d.profile||document.getElementById('sharika-player-profile'))return;" +
            "var p=d.profile,box=document.createElement('button');box.id='sharika-player-profile';box.type='button';box.setAttribute('aria-label','Open Sharika profile');" +
            "box.style.cssText='position:fixed;z-index:2147483000;top:8px;left:8px;display:flex;align-items:center;gap:8px;max-width:min(76vw,310px);padding:6px 11px 6px 6px;border:1px solid rgba(255,218,132,.8);border-radius:28px;background:linear-gradient(135deg,rgba(22,17,43,.96),rgba(61,37,83,.94));color:#fff;font:600 12px/1.2 system-ui;box-shadow:0 3px 16px #0007;cursor:pointer;text-align:left';" +
            "var img=document.createElement('img');img.alt='';img.src=typeof p.pic==='string'?p.pic:'';img.style.cssText='width:34px;height:34px;border-radius:50%;object-fit:cover;background:#8a6b9b;border:1px solid #e9c77b';img.onerror=function(){img.style.display='none'};" +
            "var text=document.createElement('span');text.style.cssText='min-width:0;display:flex;flex-direction:column;gap:2px';" +
            "var name=document.createElement('span');name.textContent=(typeof p.name==='string'?p.name:'Sharika Player');name.style.cssText='overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:230px';" +
            "var meta=document.createElement('span');meta.textContent='ID '+String(p.displayId||p.publicId||'')+'  •  Wealth Lv.'+String(p.wealthLevel||1)+'  •  Charm Lv.'+String(p.charmLevel||1);meta.style.cssText='color:#f4d99a;font-size:10px;font-weight:500';" +
            "text.append(name,meta);box.append(img,text);box.addEventListener('click',function(){if(/^[0-9]{8}$/.test(String(p.publicId||'')))window.parent.postMessage({type:'SHARIKA_OPEN_PROFILE',publicId:String(p.publicId),displayId:String(p.displayId||p.publicId)},'https://sharika-private-center-staging.soverixnet.workers.dev')});" +
            "(document.body||document.documentElement).append(box);" +
            "});" +
            "}catch(e){}})();";

    private SharikaHostedGameBridge() {}

    static boolean install(WebView webView) {
        if (webView == null || !WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            return false;
        }
        WebViewCompat.addDocumentStartJavaScript(webView, DOCUMENT_START_SCRIPT, new HashSet<>(Arrays.asList(ORIGIN, GAME_ASSET_ORIGIN)));
        return true;
    }

    static JSONObject redeem(Activity host, JSONObject body) throws Exception {
        if (host == null || body == null) throw new IllegalArgumentException("invalid_hosted_game_request");
        String ticket = body.optString("ticket", "");
        String slug = body.optString("game_slug", "");
        String mode = body.optString("game_mode", "");
        String requestedRoom = body.optString("room_id", "");
        String table = body.optString("table_id", "main");

        if (!(WALLET_GAMES.contains(slug) || FREE_GAMES.contains(slug))) {
            throw new IllegalArgumentException("hosted_game_not_allowed");
        }
        if (!ticket.matches("[A-Za-z0-9_-]{43}")) throw new IllegalArgumentException("invalid_launch_ticket");
        if (!("room".equals(mode) || "center".equals(mode))) throw new IllegalArgumentException("invalid_game_mode");
        if ("room".equals(mode) && !requestedRoom.matches("[A-Za-z0-9_-]{8}")) {
            throw new IllegalArgumentException("room_context_required");
        }
        if ("center".equals(mode) && !requestedRoom.isEmpty()) throw new IllegalArgumentException("invalid_center_room");
        if (!table.matches("[A-Za-z0-9_-]{1,40}")) throw new IllegalArgumentException("invalid_table_id");
        if ("star-77".equals(slug) && !"room".equals(mode)) {
            throw new IllegalArgumentException("star_77_requires_room");
        }

        JSONObject redeemBody = new JSONObject();
        redeemBody.put("launch_ticket", ticket);
        redeemBody.put("game_slug", slug);
        HttpResult redeemed = post("/api/sharika/session/redeem", redeemBody, null, 201);
        JSONObject session = redeemed.data;
        String expectedRoom = "room".equals(mode) ? requestedRoom : "center";
        String roomId = session.optString("room_id", "");
        String tableId = session.optString("table_id", "");
        if (!session.optBoolean("ok") || !slug.equals(session.optString("game_slug")) ||
                !expectedRoom.equals(roomId) || !table.equals(tableId)) {
            throw new IllegalStateException("hosted_game_session_mismatch");
        }

        List<String> cookies = redeemed.setCookies;
        if (cookies.isEmpty()) throw new IllegalStateException("hosted_game_cookie_missing");
        CountDownLatch stored = new CountDownLatch(cookies.size());
        AtomicBoolean allStored = new AtomicBoolean(true);
        host.runOnUiThread(() -> {
            CookieManager manager = CookieManager.getInstance();
            manager.setAcceptCookie(true);
            for (String cookie : cookies) {
                manager.setCookie(GAME_ASSET_ORIGIN, cookie, accepted -> {
                    if (!Boolean.TRUE.equals(accepted)) allStored.set(false);
                    stored.countDown();
                });
            }
        });
        if (!stored.await(4, TimeUnit.SECONDS) || !allStored.get()) {
            throw new IllegalStateException("hosted_game_cookie_store_failed");
        }
        CookieManager.getInstance().flush();
        String cookieHeader = CookieManager.getInstance().getCookie(GAME_ASSET_ORIGIN);
        if (cookieHeader == null || !cookieHeader.contains("__Host-sharika_game_session=")) {
            throw new IllegalStateException("hosted_game_cookie_unavailable");
        }

        JSONObject result = new JSONObject();
        result.put("ok", true);
        result.put("game_slug", slug);
        result.put("room_id", roomId);
        result.put("table_id", tableId);
        result.put("game_mode", mode);
        if (slug.startsWith("star-ludo-")) {
            JSONObject matchBody = new JSONObject();
            matchBody.put("gameId", slug);
            matchBody.put("mode", "quick");
            matchBody.put("roomId", roomId);
            matchBody.put("tableId", tableId);
            HttpResult matchResult = post("/api/matches", matchBody, cookieHeader, 201);
            String matchId = matchResult.data.optString("id", "");
            if (matchId.isEmpty() || !slug.equals(matchResult.data.optString("gameId"))) {
                throw new IllegalStateException("free_ludo_match_create_failed");
            }
            result.put("match_id", matchId);
        }
        return result;
    }

    private static HttpResult post(String path, JSONObject body, String cookie, int expectedStatus) throws Exception {
        HttpURLConnection connection = (HttpURLConnection) new URL(GAME_ASSET_ORIGIN + path).openConnection();
        connection.setRequestMethod("POST");
        connection.setDoOutput(true);
        connection.setConnectTimeout(7000);
        connection.setReadTimeout(7000);
        connection.setInstanceFollowRedirects(false);
        connection.setRequestProperty("Origin", GAME_ASSET_ORIGIN);
        connection.setRequestProperty("Sec-Fetch-Site", "same-origin");
        connection.setRequestProperty("Sec-Fetch-Mode", "cors");
        connection.setRequestProperty("Sec-Fetch-Dest", "empty");
        connection.setRequestProperty("Accept", "application/json");
        connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
        connection.setRequestProperty("Cache-Control", "no-store");
        if (cookie != null && !cookie.isEmpty()) connection.setRequestProperty("Cookie", cookie);
        byte[] bytes = body.toString().getBytes(StandardCharsets.UTF_8);
        try (OutputStream out = connection.getOutputStream()) {
            out.write(bytes);
        }
        int status = connection.getResponseCode();
        String raw = read(connection);
        JSONObject data = raw.isEmpty() ? new JSONObject() : new JSONObject(raw);
        List<String> setCookies = connection.getHeaderFields().get("Set-Cookie");
        if (setCookies == null) {
            String one = connection.getHeaderField("Set-Cookie");
            setCookies = one == null ? Collections.emptyList() : Collections.singletonList(one);
        }
        connection.disconnect();
        if (status != expectedStatus) {
            throw new IllegalStateException(data.optString("error", "hosted_game_http_" + status));
        }
        return new HttpResult(data, setCookies);
    }

    private static String read(HttpURLConnection connection) throws Exception {
        InputStream input = connection.getResponseCode() >= 400 ? connection.getErrorStream() : connection.getInputStream();
        if (input == null) return "";
        try (InputStream in = input; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[4096];
            int total = 0, count;
            while ((count = in.read(buffer)) != -1) {
                total += count;
                if (total > 65536) throw new IllegalStateException("hosted_game_response_too_large");
                out.write(buffer, 0, count);
            }
            return out.toString(StandardCharsets.UTF_8.name());
        }
    }

    private static final class HttpResult {
        final JSONObject data;
        final List<String> setCookies;
        HttpResult(JSONObject data, List<String> setCookies) {
            this.data = data;
            this.setCookies = setCookies == null ? Collections.emptyList() : setCookies;
        }
    }
}
