package com.soverixnet.sharika;

import android.app.Activity;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.content.SharedPreferences;
import android.graphics.ImageDecoder;
import android.graphics.drawable.Animatable;
import android.graphics.drawable.BitmapDrawable;
import android.graphics.drawable.Drawable;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PixelFormat;
import android.graphics.ColorFilter;
import android.os.Build;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseUser;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.BooleanSupplier;

/** Top-of-screen virtual coin and gift announcements from verified staging events. */
final class SharikaWinnerTicker {
    static final String VIEW_TAG="sharika_verified_winner_overlay";
    private static final String ROUTE="/api/v1/top-announcements";
    private static final String API="https://sharika-api-staging.soverixnet.workers.dev";
    private final Activity activity;
    private final SharedPreferences seen;
    private final BooleanSupplier coveredByGame;
    private final Handler main=new Handler(Looper.getMainLooper());
    private final ExecutorService io=Executors.newSingleThreadExecutor();
    private static final int MAX_PENDING=7;
    private static final long PENDING_TTL_MS=25000;
    private static final class Pending {
        final JSONObject event;
        final long expiresAt=android.os.SystemClock.elapsedRealtime()+PENDING_TTL_MS;
        Pending(JSONObject event){this.event=event;}
    }
    private final ArrayDeque<Pending> pending=new ArrayDeque<>();
    private final LinearLayout ticker;
    private final ImageView avatar;
    private final TextView nameText;
    private final TextView idText;
    private final TextView amountText;
    private volatile boolean running=false;
    private volatile boolean closed=false;
    private volatile boolean fetching=false;
    private boolean showing=false;
    private long highestWinnerId=0;
    private String feedUser="";
    private long generation=0;
    private final Runnable poll=new Runnable(){
        @Override public void run(){
            if(!running||closed)return;
            if(coveredByGame.getAsBoolean()){
                pending.clear();
            }else fetchVerifiedFeed();
            main.postDelayed(this,7500);
        }
    };

    SharikaWinnerTicker(Activity host,FrameLayout root,BooleanSupplier gameVisible){
        activity=host;coveredByGame=gameVisible;
        seen=host.getSharedPreferences("verified_announcement_cursor",Activity.MODE_PRIVATE);
        ticker=new LinearLayout(host);
        ticker.setTag(VIEW_TAG);
        ticker.setGravity(Gravity.CENTER_VERTICAL);
        ticker.setOrientation(LinearLayout.HORIZONTAL);
        ticker.setPadding(dp(38),dp(13),dp(38),dp(8));
        ticker.setVisibility(View.GONE);
        ticker.setClickable(false);
        ticker.setFocusable(false);
        ticker.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_YES);
        avatar=new ImageView(host);
        avatar.setScaleType(ImageView.ScaleType.CENTER_CROP);
        avatar.setBackgroundColor(Color.rgb(92,64,89));
        LinearLayout.LayoutParams ap=new LinearLayout.LayoutParams(dp(26),dp(26));
        ap.setMargins(dp(6),0,dp(7),0);
        ticker.addView(avatar,ap);
        LinearLayout names=new LinearLayout(host);
        names.setOrientation(LinearLayout.VERTICAL);
        nameText=text(host,12,Color.WHITE,true);
        idText=text(host,10,Color.rgb(255,248,214),false);
        names.addView(nameText);names.addView(idText);
        ticker.addView(names,new LinearLayout.LayoutParams(0,-2,1));
        amountText=text(host,15,Color.rgb(255,240,130),true);
        ticker.addView(amountText,new LinearLayout.LayoutParams(-2,-2));
        int width=host.getResources().getDisplayMetrics().widthPixels-dp(12);
        FrameLayout.LayoutParams pos=new FrameLayout.LayoutParams(
            Math.min(dp(450),width),dp(72),Gravity.TOP|Gravity.CENTER_HORIZONTAL);
        pos.setMargins(0,dp(4),0,0);
        root.addView(ticker,pos);
    }

    private static TextView text(Activity host,int size,int color,boolean bold){
        TextView text=new TextView(host);
        text.setTextColor(color);text.setTextSize(size);
        text.setShadowLayer(3,0,1,Color.BLACK);
        text.setMaxLines(1);text.setSingleLine(true);
        text.setEllipsize(android.text.TextUtils.TruncateAt.END);
        if(bold)text.setTypeface(null,android.graphics.Typeface.BOLD);
        return text;
    }
    private int dp(float value){
        return Math.round(value*activity.getResources().getDisplayMetrics().density);
    }
    void start(){
        if(closed||running||BuildConfig.SHARIKA_PLAY_BUILD ||
            !API.equals(BuildConfig.SHARIKA_API_ORIGIN))return;
        sessionEpoch++;baselinePending=true;
        running=true;main.removeCallbacks(poll);main.post(poll);
    }
    void stop(){
        running=false;
        main.removeCallbacksAndMessages(null);
        pending.clear();showing=false;generation++;
        ticker.animate().cancel();ticker.setVisibility(View.GONE);
    }
    void destroy(){
        stop();closed=true;io.shutdownNow();
    }
    private long sessionEpoch;
    private boolean baselinePending;
    private void fetchVerifiedFeed(){
        if(fetching||FirebaseAuth.getInstance().getCurrentUser()==null)return;
        fetching=true;
        final long epoch=sessionEpoch;
        FirebaseUser user=FirebaseAuth.getInstance().getCurrentUser();
        user.getIdToken(false).addOnSuccessListener(token->{
            if(!running||closed||epoch!=sessionEpoch||token==null||token.getToken()==null){
                fetching=false;return;
            }
            final String jwt=token.getToken();
            io.execute(()->{
                try{
                    HttpURLConnection c=(HttpURLConnection)new URL(API+ROUTE).openConnection();
                    try{
                        c.setConnectTimeout(5500);
                        c.setReadTimeout(5500);
                        c.setInstanceFollowRedirects(false);
                        c.setRequestProperty("Authorization","Bearer "+jwt);
                        c.setRequestProperty("Accept","application/json");
                        if(c.getResponseCode()!=200)return;
                        byte[] raw=readBounded(c.getInputStream(),65536);
                        JSONArray winners=new JSONObject(new String(raw,StandardCharsets.UTF_8))
                            .optJSONArray("events");
                        if(winners!=null)main.post(()->{
                            FirebaseUser viewer=FirebaseAuth.getInstance().getCurrentUser();
                            if(running&&!closed&&epoch==sessionEpoch&&viewer!=null && viewer.getUid().equals(user.getUid())){
                                if(!feedUser.equals(viewer.getUid())){
                                    feedUser=viewer.getUid();baselinePending=true;
                                    highestWinnerId=seen.getLong(feedUser,0);pending.clear();
                                }
                                ingest(winners);
                            }
                        });
                    }finally{c.disconnect();}
                }catch(Exception ignored){
                    // Never fabricate winners on failed or unauthenticated reads.
                }finally{fetching=false;}
            });
        }).addOnFailureListener(error->fetching=false);
    }
    private static byte[] readBounded(InputStream in,int limit)throws Exception{
        try(InputStream body=in;ByteArrayOutputStream out=new ByteArrayOutputStream()){
            byte[] buf=new byte[4096];int n;
            while((n=body.read(buf))!=-1){
                if(out.size()+n>limit)throw new IllegalArgumentException("oversize");
                out.write(buf,0,n);
            }
            return out.toByteArray();
        }
    }
    private void ingest(JSONArray array){
        if(!running||closed)return;
        highestWinnerId=Math.max(highestWinnerId,seen.getLong(feedUser,0));
        long latest=highestWinnerId;
        ArrayDeque<JSONObject> added=new ArrayDeque<>();
        // Backend sorts newest first; enqueue in chronological order.
        for(int i=array.length()-1;i>=0;i--){
            JSONObject item=array.optJSONObject(i);
            if(item==null)continue;
            long id=item.optLong("id",0);
            if(id<=latest || item.optLong("amount",0)<=0 ||
                !item.optString("kind").matches("game|gift|cp|lucky|recharge"))continue;
            latest=Math.max(latest,id);
            added.add(item);
        }
        if(baselinePending){
            baselinePending=false;
            highestWinnerId=latest;
            seen.edit().putLong(feedUser,latest).apply();
            return;
        }
        if(latest==highestWinnerId)return;
        highestWinnerId=latest;
        seen.edit().putLong(feedUser,latest).apply();
        if(coveredByGame.getAsBoolean())return;
        // Keep separate settled winners arriving in the same poll.
        // Old catch-up bursts remain bounded and never survive closing the view.
        for(JSONObject event:added){
            if(pending.size()>=MAX_PENDING)pending.removeFirst();
            pending.addLast(new Pending(event));
        }
        showNext();
    }
    private void showNext(){
        if(!running||closed||showing||pending.isEmpty())return;
        if(coveredByGame.getAsBoolean()){pending.clear();return;}
        while(!pending.isEmpty()&&pending.peekFirst().expiresAt<=android.os.SystemClock.elapsedRealtime())
            pending.removeFirst();
        if(pending.isEmpty())return;
        JSONObject current=pending.removeFirst().event;
        long visibleMs=pending.size()>1?2200:4000;
        final long seq=++generation;
        showing=true;
        String player=current.optString("name","Winner");
        if(player.length()>36)player=player.substring(0,36);
        nameText.setText(player);
        String art,title;
        switch(current.optString("kind")){
            case "gift": art="gift";title="Gift sent";break;
            case "cp": art="lucky";title="CP gift";break;
            case "lucky": art="winner";title="Lucky gift win";break;
            case "recharge": art="recharge";title="Big recharge";break;
            default: art="games";title="Game winner";
        }
        String label=current.optString("label","");
        idText.setText(label.isEmpty()?title:title+" · "+label);
        showArtwork(art);
        drawAccent(art);
        amountText.setText("🪙 "+String.format(java.util.Locale.US,"%,d",current.optLong("amount",0)));
        avatar.setImageDrawable(null);
        loadAvatar(current.optString("avatar",""),seq);
        int width=activity.getResources().getDisplayMetrics().widthPixels;
        ticker.setTranslationX(width);ticker.setAlpha(0);ticker.setVisibility(View.VISIBLE);
        ticker.animate().translationX(0).alpha(1).setDuration(350).start();
        main.postDelayed(()->{
            if(!running||seq!=generation)return;
            ticker.animate().translationX(-width).alpha(0).setDuration(400).start();
        },visibleMs);
        main.postDelayed(()->{
            if(!running||seq!=generation)return;
            ticker.setVisibility(View.GONE);showing=false;showNext();
        },visibleMs+400);
    }
    // The accent is drawn at the actual screen density, including on xxxhdpi displays.
    private void drawAccent(String art){
        int accent;
        switch(art){
            case "games": accent=0xffffd466;break;
            case "gift": accent=0xffffa6ae;break;
            case "lucky": accent=0xffffcbea;break;
            case "winner": accent=0xffc0bbff;break;
            default: accent=0xffffdc87;
        }
        ticker.setForeground(new BannerTrim(accent));
    }
    /** Sharp bezels and faceted end gems are rendered over the original animation. */
    private static final class BannerTrim extends Drawable {
        private final int accent;
        private final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Path facets=new Path();
        BannerTrim(int color){accent=color;}
        @Override public void draw(Canvas canvas){
            canvas.save();
            canvas.translate(getBounds().left,getBounds().top);
            canvas.scale(getBounds().width()/400f,getBounds().height()/72f);
            paint.setStyle(Paint.Style.STROKE);
            paint.setStrokeWidth(1.7f);paint.setColor(accent);
            canvas.drawRoundRect(2,4,398,68,25,25,paint);
            paint.setStrokeWidth(.8f);paint.setColor(0xfffff2c2);
            canvas.drawRoundRect(5,7,395,65,22,22,paint);
            for(int side=0;side<2;side++){
                canvas.save();
                if(side==1){canvas.translate(400,0);canvas.scale(-1,1);}
                facets.reset();
                facets.moveTo(5,36);facets.lineTo(14,24);facets.lineTo(23,36);
                facets.lineTo(14,48);facets.close();
                paint.setStyle(Paint.Style.FILL);paint.setColor(accent);
                canvas.drawPath(facets,paint);
                facets.reset();facets.moveTo(5,36);facets.lineTo(14,24);
                facets.lineTo(14,36);facets.close();
                paint.setColor(Color.WHITE);canvas.drawPath(facets,paint);
                canvas.restore();
            }
            canvas.restore();
        }
        @Override public void setAlpha(int alpha){ }
        @Override public void setColorFilter(ColorFilter filter){ }
        @Override public int getOpacity(){return PixelFormat.TRANSLUCENT;}
    }
    private void showArtwork(String art){
        String path="card-banner-"+art+".webp";
        try{
            Drawable background;
            if(Build.VERSION.SDK_INT>=28){
                background=ImageDecoder.decodeDrawable(ImageDecoder.createSource(activity.getAssets(),path));
            }else{
                try(InputStream input=activity.getAssets().open(path)){
                    background=new BitmapDrawable(activity.getResources(),BitmapFactory.decodeStream(input));
                }
            }
            background.setFilterBitmap(true);
            ticker.setBackground(background);
            if(background instanceof Animatable)((Animatable)background).start();
        }catch(Exception unavailable){
            ticker.setBackgroundColor(Color.rgb(55,25,70));
        }
    }
    private void loadAvatar(String source,long seq){
        if(source==null||source.length()>2048)return;
        try{
            Uri uri=Uri.parse(source);
            if(!"https".equalsIgnoreCase(uri.getScheme()))return;
            final String host=uri.getHost();
            if(!("sharika-api-staging.soverixnet.workers.dev".equals(host)||
                 "lh3.googleusercontent.com".equals(host)||
                 "firebasestorage.googleapis.com".equals(host)||
                 "storage.googleapis.com".equals(host)))return;
            io.execute(()->{
                HttpURLConnection c=null;
                try{
                    c=(HttpURLConnection)new URL(source).openConnection();
                    c.setConnectTimeout(3500);c.setReadTimeout(3500);
                    c.setInstanceFollowRedirects(false);
                    if(c.getResponseCode()!=200)return;
                    byte[] bytes=readBounded(c.getInputStream(),400000);
                    BitmapFactory.Options opts=new BitmapFactory.Options();
                    opts.inSampleSize=2;
                    Bitmap pic=BitmapFactory.decodeByteArray(bytes,0,bytes.length,opts);
                    if(pic!=null)main.post(()->{
                        if(running&&generation==seq&&showing)avatar.setImageBitmap(pic);
                    });
                }catch(Exception ignored){}finally{if(c!=null)c.disconnect();}
            });
        }catch(Exception ignored){}
    }
}
