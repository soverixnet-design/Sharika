package com.soverixnet.sharika;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.media.AudioDeviceCallback;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.net.Uri;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Rect;
import android.graphics.ImageDecoder;
import android.graphics.drawable.GradientDrawable;
import android.database.Cursor;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.util.Base64;
import android.util.Size;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.Looper;
import android.os.ResultReceiver;
import android.os.SystemClock;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.view.Gravity;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ImageView;
import android.widget.TextView;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.credentials.ClearCredentialStateRequest;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.ClearCredentialException;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.NoCredentialException;

import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GetGoogleIdOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.GoogleAuthProvider;
import com.google.firebase.auth.FirebaseUser;
import com.google.firebase.messaging.FirebaseMessaging;
import com.android.installreferrer.api.InstallReferrerClient;
import com.android.installreferrer.api.InstallReferrerStateListener;
import com.android.installreferrer.api.ReferrerDetails;

import org.json.JSONObject;
import org.json.JSONException;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Consumer;

/**
 * Hybrid Android shell for the unchanged original Sharika HTML design.
 * Native Firebase authentication and an allowlisted Cloudflare staging HTTP
 * bridge are the only privileged capabilities. No service keys reach JS.
 *
 * The current feature branch is an isolated staging candidate, not production.
 */
public final class SharikaActivity extends Activity {
    private static final String API_ORIGIN = BuildConfig.SHARIKA_API_ORIGIN;
    private static final int MIC_PERMISSION_REQUEST = 3412;
    // 1.0.41: real-money Play Billing purchase UI is hidden. Flip to true
    // only when the Worker flag SHARIKA_PLAY_BILLING_ENABLED is on AND the
    // Play service account is configured. This never enables billing by itself.
    private static final boolean PLAY_BILLING_PURCHASE_ENABLED = false;
    private static final int BLUETOOTH_PERMISSION_REQUEST = 3416;
    private static final int IMAGE_PICKER_REQUEST = 3413;
    private static final int PROFILE_PHOTO_PICKER_REQUEST = 3414;
    private static final int NOTIFICATION_PERMISSION_REQUEST = 3415;
    // Background polling must not queue microphone negotiation behind slow image,
// chat or presence requests on congested mobile networks.
    private final ExecutorService io = Executors.newFixedThreadPool(4);
    private final ExecutorService voiceIo = Executors.newFixedThreadPool(3);
    private FirebaseAuth auth;
    private SharikaPlayBilling playBilling;
    private CredentialManager credentials;
    private WebView browser;
    private SharikaRoomGameDialog roomGameDialog;
    private SharikaWinnerTicker globalWinnerTicker;
    private DailyTaskBanner dailyTaskBanner;
    private View openingOverlay;
    private boolean backInProgress;
    private Runnable unregisterModernBack;
    private PermissionRequest pendingMic;
    private String pendingBluetoothRoomAudioId;
    private boolean bluetoothAudioDeniedNoticeShown;
    // A runtime notification prompt is only started from the user's
    // Notifications page, never as part of signing in.
    private String pendingNotificationRequestId;
    private boolean roomAudioRouteActive;
    private boolean roomAudioRequested;
    private boolean roomAudioStarting;
    private boolean roomAudioListeningReady;
    private boolean roomMicrophonePrepared;
    private int roomAudioGeneration;
    private final Handler roomAudioHandler = new Handler(Looper.getMainLooper());
    private int priorAudioMode = AudioManager.MODE_NORMAL;
    private boolean priorSpeakerphone;
    private boolean legacyBluetoothScoActive;
    private AudioDeviceCallback roomAudioDeviceCallback;
    private ValueCallback<Uri[]> pendingImageSelection;
    private String pendingProfilePhotoId;
    private static final long GOOGLE_SIGN_IN_TIMEOUT_MS = 45000L;
    private final Handler googleHandler = new Handler(Looper.getMainLooper());
    private boolean googlePending;
    // A cancellation can also mean the explicit Google provider UI could not
    // complete. Only the NEXT user tap may try the alternative account picker.
    private boolean googleTryAccountChooserNext;
    private int googleAttempt;
    private long googleStartedAtMs;
    private String googleRequestId;
    private CancellationSignal googleCancellation;
    private Runnable googleTimeout;
    private String pendingInviteCode = "";
    private boolean installReferrerResolved;
    private boolean lastRoomImeVisible;
    private int lastRoomImeInsetPx = -1;
    // The parent WebView container consumes system-bar insets so all pages
    // share one safe viewport. Keep the original navigation height for IME math.
    private int navigationBarBottomInsetPx;
    private InstallReferrerClient installReferrerClient;
    private final ArrayList<String> pendingInviteRequests = new ArrayList<>();
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        restorePendingInvite();
        captureInviteLink(getIntent());
        readPlayInstallReferrer();
        // Preserve the microphone seats and top room card while Gboard opens.
        // Resizing the full WebView recalculates the iframe's flex geometry;
        // panning it pushes the first seats offscreen. With ADJUST_NOTHING,
        // native IME insets move ONLY the chat composer in royal-room-ui.js.
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING);
        // Keep cutout support; Android now reserves its top inset normally.
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.P) {
            WindowManager.LayoutParams window = getWindow().getAttributes();
            window.layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(window);
        }
        getWindow().setNavigationBarColor(Color.rgb(10, 7, 29));
        auth = FirebaseAuth.getInstance();
        if (BuildConfig.SHARIKA_PLAY_BUILD) playBilling = new SharikaPlayBilling(this);
        credentials = CredentialManager.create(this);
        browser = new WebView(this);
        // ADJUST_NOTHING deliberately keeps the WebView at its original height.
        // Its visualViewport therefore may never shrink, so the room composer
        // needs the *actual* IME obstruction height from Android. Re-dispatch
        // while the IME animates or its suggestion toolbar changes height.
        if (android.os.Build.VERSION.SDK_INT >= 30) {
            browser.setOnApplyWindowInsetsListener((view, insets) -> {
                boolean imeVisible = insets.isVisible(WindowInsets.Type.ime());
                int imeInsetPx = imeVisible ? Math.max(0,
                    insets.getInsets(WindowInsets.Type.ime()).bottom -
                    navigationBarBottomInsetPx) : 0;
                if (imeVisible != lastRoomImeVisible || imeInsetPx != lastRoomImeInsetPx) {
                    lastRoomImeVisible = imeVisible;
                    lastRoomImeInsetPx = imeInsetPx;
                    browser.post(() -> {
                        if (browser != view) return;
                        browser.evaluateJavascript(
                            "(function(){var f=document.getElementById('rf');" +
                            "f?.contentWindow?.SharikaRoyalKeyboard?.setNativeIme(" +
                            (imeVisible ? "true" : "false") + "," +
                            imeInsetPx + ");})()", null);
                    });
                }
                return insets;
            });
        }
        // Never paint the legacy HTML before the packaged Royal sheets load.
        browser.setVisibility(View.INVISIBLE);
        browser.setBackgroundColor(Color.rgb(7, 3, 26));
        browser.getSettings().setJavaScriptEnabled(true);
        browser.getSettings().setDomStorageEnabled(true);
        browser.getSettings().setAllowFileAccess(true);
        browser.getSettings().setAllowFileAccessFromFileURLs(false);
        browser.getSettings().setAllowUniversalAccessFromFileURLs(false);
        browser.getSettings().setJavaScriptCanOpenWindowsAutomatically(false);
        browser.getSettings().setMediaPlaybackRequiresUserGesture(false);
        browser.addJavascriptInterface(new NativeBridge(), "SharikaNative");
        browser.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                // The JavascriptInterface is injected into *every* frame. Block
                // third-party iframe navigation as well as top-level navigation.
                String destination = request.getUrl().toString();
                if (!request.isForMainFrame()) {
                    return !("about:blank".equals(destination) ||
                        "about:srcdoc".equals(destination) ||
                        destination.startsWith("file:///android_asset/"));
                }
                return !destination.startsWith("file:///android_asset/");
            }
            @Override public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if (!"file:///android_asset/index.html".equals(url)) return;
                // Inject only into the packaged staging UI, never a remote page.
                view.evaluateJavascript(
                    "(function(){if(!document.getElementById('sharika-android-back')){" +
                    "var s=document.createElement('script');s.id='sharika-android-back';" +
                    "s.src='./back-navigation.js';document.head.appendChild(s);}})()",
                    null);
                // One-time new-user claim popup. The backend remains the only
                // authority for eligibility, inventory ownership and expiration.
                view.evaluateJavascript(
                    "(function(){if(!document.getElementById('sharika-new-user-welcome')){" +
                    "var s=document.createElement('script');s.id='sharika-new-user-welcome';" +
                    "s.src='./welcome-new-user.js';document.head.appendChild(s);}})()",
                    null);
                // Visual-only Royal Premium layer; the native bridge and
                // verified voice/wallet/game adapters are intentionally untouched.
                view.evaluateJavascript(
                    "(function(){if(!document.getElementById('sharika-royal-ui')){" +
                    "var s=document.createElement('script');s.id='sharika-royal-ui';" +
                    "s.src='./royal-premium.js';document.head.appendChild(s);}})()",
                    null);
                // Fail open after a bounded delay if an asset fails to load.
                view.postDelayed(() -> {
                    if (browser == view && view.getVisibility() != View.VISIBLE)
                        showVerifiedWebView();
                }, 5500);
            }
        });
        browser.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> requestMicrophone(request));
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest request) {
                runOnUiThread(() -> {
                    if (pendingMic == request) pendingMic = null;
                });
            }
            @Override public boolean onShowFileChooser(WebView view,
                    ValueCallback<Uri[]> callback, WebChromeClient.FileChooserParams params) {
                // Android grants access only to the selected image or audio
                // file. Never request blanket media storage permissions.
                if (pendingImageSelection != null) pendingImageSelection.onReceiveValue(null);
                pendingImageSelection = callback;
                Intent chooser = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                chooser.addCategory(Intent.CATEGORY_OPENABLE);
                boolean audioPicker = false;
                for (String accepted : params.getAcceptTypes()) {
                    if (accepted != null && (accepted.startsWith("audio/") ||
                            accepted.equalsIgnoreCase(".mp3") ||
                            accepted.equalsIgnoreCase(".m4a"))) {
                        audioPicker = true;
                        break;
                    }
                }
                chooser.setType(audioPicker ? "audio/*" : "image/*");
                chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                try {
                    startActivityForResult(chooser, IMAGE_PICKER_REQUEST);
                    return true;
                } catch (RuntimeException error) {
                    pendingImageSelection = null;
                    callback.onReceiveValue(null);
                    return true;
                }
            }
        });
        // A native, branded opening layer appears from the first Android
        // frame. Waiting for WebView without it used to show a blank dark
        // screen on slower phones before the Royal page was decoded.
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(7, 3, 26));
        // All screens (home, rooms, profile, games, shop, overlays) share
        // this WebView, so keep its entire viewport outside system bars and
        // notches. Android 15+ targets draw under those bars by default.
        // After using these insets natively, zero only those types before
        // forwarding to the WebView; otherwise newer WebViews can add a
        // second CSS safe-area inset and create a ghost gap. Keep the IME
        // untouched so the room composer still follows the keyboard.
        if (android.os.Build.VERSION.SDK_INT >= 30) {
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                int barTypes = WindowInsets.Type.systemBars()
                    | WindowInsets.Type.displayCutout();
                Insets safe = insets.getInsets(barTypes);
                navigationBarBottomInsetPx =
                    insets.getInsets(WindowInsets.Type.navigationBars()).bottom;
                if (view.getPaddingLeft() != safe.left
                    || view.getPaddingTop() != safe.top
                    || view.getPaddingRight() != safe.right
                    || view.getPaddingBottom() != safe.bottom) {
                    view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
                }
                return new WindowInsets.Builder(insets)
                    .setInsets(barTypes, Insets.NONE)
                    .build();
            });
        }
        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.addView(browser, new LinearLayout.LayoutParams(-1, 0, 1));
        root.addView(content, new FrameLayout.LayoutParams(-1, -1));
        // The same authenticated 10-second ticker spans home, profiles and voice rooms.
        // A 65%-height room-game Dialog leaves the top 35% of the room visible.
        // Keep one native ticker at that true screen top while its hosted
        // counterpart stays disabled in room mode. The game Activity has
        // its own full-screen ticker and pauses this Activity automatically.
        globalWinnerTicker = new SharikaWinnerTicker(this,root,() -> false);
        if (BuildConfig.SHARIKA_PLAY_BUILD) dailyTaskBanner = new DailyTaskBanner(this, content);
        FrameLayout opening = new FrameLayout(this);
        opening.setBackground(new GradientDrawable(
            GradientDrawable.Orientation.TL_BR,
            new int[]{Color.rgb(48, 16, 87), Color.rgb(11, 5, 36), Color.rgb(7, 3, 26)}));
        LinearLayout brand = new LinearLayout(this);
        brand.setOrientation(LinearLayout.VERTICAL);
        brand.setGravity(Gravity.CENTER);
        ImageView logo = new ImageView(this);
        logo.setImageResource(R.mipmap.sharika_logo);
        logo.setScaleType(ImageView.ScaleType.CENTER_CROP);
        int logoSize = (int)(122 * getResources().getDisplayMetrics().density + 0.5f);
        LinearLayout.LayoutParams logoParams = new LinearLayout.LayoutParams(logoSize, logoSize);
        logoParams.bottomMargin = (int)(22 * getResources().getDisplayMetrics().density + 0.5f);
        brand.addView(logo, logoParams);
        TextView name = new TextView(this);
        name.setText("Sharika Voice Chat App");
        name.setTextSize(25);
        name.setTypeface(null, android.graphics.Typeface.BOLD);
        name.setTextColor(Color.rgb(255, 233, 175));
        name.setGravity(Gravity.CENTER);
        brand.addView(name);
        TextView loading = new TextView(this);
        loading.setText("Opening…");
        loading.setTextSize(15);
        loading.setTextColor(Color.rgb(220, 190, 242));
        loading.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams loadingParams = new LinearLayout.LayoutParams(-1, -2);
        loadingParams.topMargin = (int)(12 * getResources().getDisplayMetrics().density + 0.5f);
        brand.addView(loading, loadingParams);
        opening.addView(brand, new FrameLayout.LayoutParams(-1, -2, Gravity.CENTER));
        root.addView(opening, new FrameLayout.LayoutParams(-1, -1));
        openingOverlay = opening;
        setContentView(root);
        browser.loadUrl("file:///android_asset/index.html");
        if (android.os.Build.VERSION.SDK_INT >= 33) {
            unregisterModernBack = Api33BackHandler.register(this);
        }
    }

    private void showVerifiedWebView() {
        if(browser==null)return;
        browser.setVisibility(View.VISIBLE);
        if(openingOverlay!=null)openingOverlay.setVisibility(View.GONE);
    }

    private void restorePendingInvite() {
        android.content.SharedPreferences pref=getSharedPreferences("sharika_pending_invite",MODE_PRIVATE);
        long saved=pref.getLong("saved_ms",0L);
        if(saved>0 && System.currentTimeMillis()-saved<30L*86400000L) {
            String code=pref.getString("code","");
            if(code!=null && code.matches("[0-9]{8}"))pendingInviteCode=code;
        } else pref.edit().clear().apply();
    }

    private void savePendingInvite(String code) {
        if(code==null || !code.matches("[0-9]{8}"))return;
        pendingInviteCode=code;
        getSharedPreferences("sharika_pending_invite",MODE_PRIVATE).edit()
            .putString("code",code).putLong("saved_ms",System.currentTimeMillis()).apply();
        if(browser!=null)browser.evaluateJavascript(
            "window.SharikaIncomingInvite && window.SharikaIncomingInvite('"+code+"')",null);
    }

    private void captureInviteLink(Intent intent) {
        Uri uri=intent==null?null:intent.getData();
        if(uri==null)return;
        boolean custom="sharika".equals(uri.getScheme()) && "invite".equals(uri.getHost()) &&
            uri.getPathSegments().size()==1;
        boolean web="https".equals(uri.getScheme()) &&
            Uri.parse(API_ORIGIN).getHost().equals(uri.getHost()) &&
            uri.getPathSegments().size()==2 && "invite".equals(uri.getPathSegments().get(0));
        if(!custom&&!web)return;
        String code=uri.getLastPathSegment();
        if(code==null || !code.matches("[0-9]{8}"))return;
        savePendingInvite(code);
        finishPlayInviteLookup();
    }

    private void finishPlayInviteLookup() {
        if(installReferrerResolved)return;
        installReferrerResolved=true;
        if(installReferrerClient!=null) {
            try { installReferrerClient.endConnection(); }
            catch (RuntimeException ignored) {}
            installReferrerClient=null;
        }
        for(String requestId:pendingInviteRequests) {
            JSONObject pending=object();
            try { pending.put("code",pendingInviteCode); }
            catch(JSONException ignored) {}
            sendResult(requestId,result(true,pending,null));
        }
        pendingInviteRequests.clear();
    }

    private void readPlayInstallReferrer() {
        if(!pendingInviteCode.isEmpty() ||
            getSharedPreferences("sharika_play_install_referrer_v1",MODE_PRIVATE)
                .getBoolean("checked",false)) {
            finishPlayInviteLookup();
            return;
        }
        try {
            installReferrerClient=InstallReferrerClient.newBuilder(this).build();
            final InstallReferrerClient referrer=installReferrerClient;
            // Do not block Google/email sign-in if the Play Store service is slow.
            googleHandler.postDelayed(this::finishPlayInviteLookup,3000);
            referrer.startConnection(new InstallReferrerStateListener() {
                @Override public void onInstallReferrerSetupFinished(int status) {
                    runOnUiThread(() -> {
                        if(installReferrerResolved)return;
                        if(status==InstallReferrerClient.InstallReferrerResponse.OK) {
                            try {
                                ReferrerDetails details=referrer.getInstallReferrer();
                                Uri params=Uri.parse("https://sharika.app/?"+
                                    details.getInstallReferrer());
                                String code=params.getQueryParameter("sharika_invite");
                                if(code!=null && code.matches("[0-9]{8}") &&
                                    pendingInviteCode.isEmpty())savePendingInvite(code);
                                getSharedPreferences("sharika_play_install_referrer_v1",MODE_PRIVATE)
                                    .edit().putBoolean("checked",true).apply();
                            } catch(Exception ignored) {
                                // Offline/unsupported Play installation: original app still opens.
                            }
                        } else if(status==InstallReferrerClient.InstallReferrerResponse.FEATURE_NOT_SUPPORTED) {
                            getSharedPreferences("sharika_play_install_referrer_v1",MODE_PRIVATE)
                                .edit().putBoolean("checked",true).apply();
                        }
                        finishPlayInviteLookup();
                    });
                }
                @Override public void onInstallReferrerServiceDisconnected() {
                    runOnUiThread(SharikaActivity.this::finishPlayInviteLookup);
                }
            });
        } catch(RuntimeException error) {
            finishPlayInviteLookup();
        }
    }

    // A verified eight-digit public ID is delivered by the isolated Game Center.
    // This is a display action only; the main app refetches the user from D1.
    private void openRankedGameProfile(Intent intent) {
        if (intent == null || browser == null) return;
        String publicId = intent.getStringExtra("sharika_game_rank_profile");
        if (publicId == null || !publicId.matches("[0-9]{8}")) return;
        intent.removeExtra("sharika_game_rank_profile");
        browser.post(() -> browser.evaluateJavascript(
            "window.sharikaOpenGameRankedProfile && " +
            "window.sharikaOpenGameRankedProfile('" + publicId + "');", null));
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        captureInviteLink(intent);
        openRankedGameProfile(intent);
    }

    // One route handles the hardware Back key and Android 13+ back gestures.
    @Override @SuppressWarnings("deprecation")
    public void onBackPressed() {
        handleSystemBack();
    }

    private void handleSystemBack() {
        if (backInProgress || isFinishing() || isDestroyed()) return;
        if (browser == null) { confirmExit(); return; }
        backInProgress = true;
        browser.evaluateJavascript(
            "(function(){try{return typeof window.sharikaHandleAndroidBack==='function'" +
            "?window.sharikaHandleAndroidBack():'exit';}catch(e){return 'exit';}})()",
            result -> {
                backInProgress = false;
                if (!isFinishing() && !isDestroyed() && !"\"handled\"".equals(result)) {
                    confirmExit();
                }
            });
    }

    private void confirmExit() {
        if (isFinishing() || isDestroyed()) return;
        new AlertDialog.Builder(this)
            .setTitle("Exit Sharika?")
            .setMessage("Do you want to exit the app? An active voice room will disconnect.")
            .setNegativeButton("Stay", null)
            .setPositiveButton("Exit", (dialog, which) -> {
                if (browser == null) { finish(); return; }
                // Best-effort voice/seat cleanup through the existing room
                // lifecycle. Never make the Back button instantly quit a room.
                browser.evaluateJavascript(
                    "(function(){try{if(window.cur&&typeof window.leaveRoom==='function')" +
                    "window.leaveRoom();}catch(e){}})()", null);
                browser.postDelayed(this::finish, 400);
            })
            .show();
    }

    // Keep API 33-only types isolated for Android 8-12 installations.
    private static final class Api33BackHandler {
        static Runnable register(SharikaActivity activity) {
            android.window.OnBackInvokedCallback callback = activity::handleSystemBack;
            activity.getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, callback);
            return () -> activity.getOnBackInvokedDispatcher()
                .unregisterOnBackInvokedCallback(callback);
        }
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == PROFILE_PHOTO_PICKER_REQUEST) {
            final String id = pendingProfilePhotoId;
            pendingProfilePhotoId = null;
            if (id == null) return;
            Uri uri = resultCode == Activity.RESULT_OK && data != null ? data.getData() : null;
            if (uri == null) {
                sendResult(id, result(false,null,"profile_photo_cancelled"));
                return;
            }
            io.execute(() -> {
                try {
                    JSONObject image = object();
                    image.put("image_data", makeProfileJpeg(uri));
                    sendResult(id, result(true,image,null));
                } catch (Exception error) {
                    sendResult(id, result(false,null,safe(error)));
                }
            });
            return;
        }
        if (requestCode != IMAGE_PICKER_REQUEST) return;
        ValueCallback<Uri[]> callback = pendingImageSelection;
        pendingImageSelection = null;
        if (callback == null) return;
        Uri selected = resultCode == Activity.RESULT_OK && data != null ? data.getData() : null;
        callback.onReceiveValue(selected == null ? null : new Uri[]{selected});
    }


    // Selected-media access only. This avoids browser-specific file:// canvas
    // decoding failures and works with JPEG, PNG and Android's HEIC photos.
    // No full gallery/storage permission is ever requested.
    private void pickNativeProfilePhoto(String id) {
        if (auth.getCurrentUser() == null) {
            sendResult(id, result(false,null,"login_required")); return;
        }
        if (pendingProfilePhotoId != null) {
            sendResult(id, result(false,null,"profile_photo_picker_busy")); return;
        }
        Intent picker = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        picker.addCategory(Intent.CATEGORY_OPENABLE);
        picker.setType("image/*");
        picker.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        pendingProfilePhotoId = id;
        try {
            startActivityForResult(picker, PROFILE_PHOTO_PICKER_REQUEST);
        } catch (RuntimeException error) {
            pendingProfilePhotoId = null;
            sendResult(id, result(false,null,"gallery_unavailable"));
        }
    }

    private Bitmap decodeProfilePhoto(Uri uri) throws IOException {
        String type = getContentResolver().getType(uri);
        if (type != null && !type.startsWith("image/"))
            throw new IOException("Choose an image from the gallery");
        try (Cursor cursor = getContentResolver().query(uri,
                new String[]{OpenableColumns.SIZE}, null, null, null)) {
            if (cursor != null && cursor.moveToFirst() && !cursor.isNull(0)
                    && cursor.getLong(0) > 15L * 1024 * 1024)
                throw new IOException("Choose a photo smaller than 15 MB");
        } catch (SecurityException error) {
            throw new IOException("Gallery photo permission expired");
        }
        if (android.os.Build.VERSION.SDK_INT >= 28) {
            ImageDecoder.Source source = ImageDecoder.createSource(getContentResolver(), uri);
            return ImageDecoder.decodeBitmap(source, (decoder, info, imageSource) -> {
                Size dimensions = info.getSize();
                float fraction = Math.min(1f, 960f /
                    Math.max(dimensions.getWidth(), dimensions.getHeight()));
                decoder.setTargetSize(Math.max(1, Math.round(dimensions.getWidth() * fraction)),
                    Math.max(1, Math.round(dimensions.getHeight() * fraction)));
                decoder.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
            });
        }
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        try (InputStream stream = getContentResolver().openInputStream(uri)) {
            if (stream == null) throw new IOException("Gallery photo unavailable");
            BitmapFactory.decodeStream(stream, null, bounds);
        }
        if (bounds.outWidth < 1 || bounds.outHeight < 1)
            throw new IOException("Invalid gallery image");
        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inSampleSize = 1;
        while ((Math.max(bounds.outWidth,bounds.outHeight) / options.inSampleSize) > 960)
            options.inSampleSize *= 2;
        try (InputStream stream = getContentResolver().openInputStream(uri)) {
            if (stream == null) throw new IOException("Gallery photo unavailable");
            Bitmap bitmap = BitmapFactory.decodeStream(stream, null, options);
            if (bitmap == null) throw new IOException("Could not decode gallery photo");
            return bitmap;
        }
    }

    private String makeProfileJpeg(Uri uri) throws IOException {
        Bitmap source = decodeProfilePhoto(uri);
        try {
            if (source.getWidth() < 1 || source.getHeight() < 1)
                throw new IOException("Invalid gallery photo");
            for (int maximum : new int[]{880,720,560,440,320,240}) {
                float scale = Math.min(1f, maximum /
                    (float)Math.max(source.getWidth(),source.getHeight()));
                int width=Math.max(1,Math.round(source.getWidth()*scale));
                int height=Math.max(1,Math.round(source.getHeight()*scale));
                Bitmap output=Bitmap.createBitmap(width,height,Bitmap.Config.ARGB_8888);
                try {
                    Canvas canvas=new Canvas(output);
                    canvas.drawColor(Color.rgb(22,16,41));
                    canvas.drawBitmap(source,null,new Rect(0,0,width,height),
                        new Paint(Paint.FILTER_BITMAP_FLAG));
                    for (int quality : new int[]{78,65,50,38}) {
                        ByteArrayOutputStream bytes=new ByteArrayOutputStream();
                        if (!output.compress(Bitmap.CompressFormat.JPEG,quality,bytes))
                            throw new IOException("Could not prepare profile photo");
                        if (bytes.size() > 32 && bytes.size() <= 88000)
                            return "data:image/jpeg;base64,"+
                                Base64.encodeToString(bytes.toByteArray(),Base64.NO_WRAP);
                    }
                } finally {
                    output.recycle();
                }
            }
            throw new IOException("Photo is too large after resizing");
        } finally {
            source.recycle();
        }
    }

    // WebRTC in an Android WebView can route incoming voices to the earpiece
    // while the microphone is active. Use the loudspeaker for a room unless
    // the user has plugged in a headset or connected a Bluetooth audio device.
    // Keep the previous route so leaving a room restores Android's settings.
    private boolean hasPersonalAudioOutput(AudioManager manager) {
        for (AudioDeviceInfo device : manager.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) {
            switch (device.getType()) {
                case AudioDeviceInfo.TYPE_WIRED_HEADSET:
                case AudioDeviceInfo.TYPE_WIRED_HEADPHONES:
                case AudioDeviceInfo.TYPE_USB_HEADSET:
                case AudioDeviceInfo.TYPE_BLUETOOTH_SCO:
                case AudioDeviceInfo.TYPE_BLUETOOTH_A2DP:
                case AudioDeviceInfo.TYPE_BLE_HEADSET:
                    return true;
                default:
                    break;
            }
        }
        return false;
    }

    // Prefer a headset communication route over the built-in speaker. Merely
    // detecting Bluetooth in getDevices() is insufficient: WebRTC can remain
    // attached to an old earpiece/speaker route after a headset connects.
    private void selectRoomCommunicationDevice(AudioManager manager) {
        if (android.os.Build.VERSION.SDK_INT >= 31) {
            boolean selected = RoomAudioRoutePolicy.select(
                manager.getAvailableCommunicationDevices(),
                device -> {
                    switch (device.getType()) {
                        case AudioDeviceInfo.TYPE_BLUETOOTH_SCO:
                        case AudioDeviceInfo.TYPE_BLE_HEADSET:
                            return 0;
                        case AudioDeviceInfo.TYPE_WIRED_HEADSET:
                        case AudioDeviceInfo.TYPE_WIRED_HEADPHONES:
                        case AudioDeviceInfo.TYPE_USB_HEADSET:
                            return 1;
                        case AudioDeviceInfo.TYPE_BUILTIN_SPEAKER:
                            return 2;
                        default:
                            return -1;
                    }
                },
                manager::setCommunicationDevice);
            if (!selected) manager.clearCommunicationDevice();
        } else {
            boolean bluetoothScoConnected = false;
            for (AudioDeviceInfo device : manager.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) {
                if (device.getType() == AudioDeviceInfo.TYPE_BLUETOOTH_SCO) {
                    bluetoothScoConnected = true;
                    break;
                }
            }
            if (bluetoothScoConnected) {
                if (!legacyBluetoothScoActive) {
                    manager.startBluetoothSco();
                    legacyBluetoothScoActive = true;
                }
                manager.setBluetoothScoOn(true);
                manager.setSpeakerphoneOn(false);
            } else {
                if (legacyBluetoothScoActive) {
                    manager.setBluetoothScoOn(false);
                    manager.stopBluetoothSco();
                    legacyBluetoothScoActive = false;
                }
                if(!hasPersonalAudioOutput(manager)) {
                    manager.setSpeakerphoneOn(true);
                } else {
                    manager.setSpeakerphoneOn(false);
                }
            }
        }
    }

    private void setRoomAudioRoute(boolean enabled) {
        AudioManager manager = (AudioManager) getSystemService(AUDIO_SERVICE);
        if (manager == null) return;
        if (enabled) {
            if (!roomAudioRouteActive) {
                priorAudioMode = manager.getMode();
                priorSpeakerphone = manager.isSpeakerphoneOn();
                roomAudioRouteActive = true;
                roomAudioDeviceCallback = new AudioDeviceCallback() {
                    @Override public void onAudioDevicesAdded(AudioDeviceInfo[] devices) {
                        if (roomAudioRouteActive && roomAudioDeviceCallback == this) setRoomAudioRoute(true);
                    }
                    @Override public void onAudioDevicesRemoved(AudioDeviceInfo[] devices) {
                        if (roomAudioRouteActive && roomAudioDeviceCallback == this) setRoomAudioRoute(true);
                    }
                };
                // Hot-plug handling matters: a user may connect Bluetooth
                // after entering the voice room or disconnect during a call.
                manager.registerAudioDeviceCallback(roomAudioDeviceCallback, roomAudioHandler);
            }
            try {
                manager.setMode(AudioManager.MODE_IN_COMMUNICATION);
                selectRoomCommunicationDevice(manager);
            } catch (RuntimeException ignored) {
                // A device may reject a route; don't crash the voice room.
            }
            return;
        }
        if (!roomAudioRouteActive) return;
        roomAudioRouteActive = false;
        if (roomAudioDeviceCallback != null) {
            manager.unregisterAudioDeviceCallback(roomAudioDeviceCallback);
            roomAudioDeviceCallback = null;
        }
        try {
            if (android.os.Build.VERSION.SDK_INT >= 31) {
                manager.clearCommunicationDevice();
            } else {
                if (legacyBluetoothScoActive) {
                    manager.setBluetoothScoOn(false);
                    manager.stopBluetoothSco();
                    legacyBluetoothScoActive = false;
                }
                manager.setSpeakerphoneOn(priorSpeakerphone);
            }
        } catch (RuntimeException ignored) {
            // Hot-unplug can invalidate a previously selected audio route.
        } finally {
            try {
                manager.setMode(priorAudioMode);
            } catch (RuntimeException ignored) {
                // Android may have switched ownership to another call.
            }
        }
    }

    private void requestRoomAudioService(String action, Consumer<Boolean> completed) {
        int generation = roomAudioGeneration;
        ResultReceiver callback = new ResultReceiver(roomAudioHandler) {
            @Override protected void onReceiveResult(int code, Bundle extras) {
                if (!roomAudioRequested || generation != roomAudioGeneration) {
                    completed.accept(false);
                    return;
                }
                if (code == RoomAudioService.LEFT) {
                    stopRoomAudio();
                    if (browser != null) browser.evaluateJavascript(
                        "window.leaveRoom && window.leaveRoom()", null);
                    return;
                }
                completed.accept(code == RoomAudioService.READY);
            }
        };
        try {
            startForegroundService(new Intent(this, RoomAudioService.class)
                .setAction(action).putExtra(RoomAudioService.CALLBACK, callback));
        } catch (RuntimeException backgroundRestricted) {
            completed.accept(false);
        }
    }

    private void stopRoomAudio() {
        roomAudioRequested = false;
        roomAudioStarting = false;
        roomAudioListeningReady = false;
        roomMicrophonePrepared = false;
        roomAudioGeneration++;
        if (pendingMic != null) { pendingMic.deny(); pendingMic = null; }
        stopService(new Intent(this, RoomAudioService.class));
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        setRoomAudioRoute(false);
    }

    private void prepareRoomMicrophone(Consumer<Boolean> completed) {
        if (!roomAudioRequested || auth.getCurrentUser() == null) {
            completed.accept(false);
            return;
        }
        if (roomMicrophonePrepared) {
            completed.accept(true);
            return;
        }
        requestRoomAudioService(RoomAudioService.PREPARE_MIC, success -> {
            if (success) roomMicrophonePrepared = true;
            completed.accept(success);
        });
    }

    private void grantPreparedMicrophone(PermissionRequest request) {
        prepareRoomMicrophone(success -> {
            if (pendingMic != request) return;
            pendingMic = null;
            if (success) request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
            else request.deny();
        });
    }

    private void requestMicrophone(PermissionRequest request) {
        // Never grant capture to an embedded remote page. Only the packaged
        // Sharika document may ask for WebRTC microphone access.
        Uri origin = request.getOrigin();
        if (browser == null ||
            !"file:///android_asset/index.html".equals(browser.getUrl()) ||
            origin == null || !"file".equalsIgnoreCase(origin.getScheme())) {
            request.deny();
            return;
        }
        // Grant only microphone, only after the Android runtime permission.
        boolean isAudio = false;
        for (String resource : request.getResources()) {
            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) isAudio = true;
            else { request.deny(); return; }
        }
        if (!isAudio || !roomAudioRequested || pendingMic != null) {
            request.deny();
            return;
        }
        pendingMic = request;
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            grantPreparedMicrophone(request);
        } else {
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, MIC_PERMISSION_REQUEST);
        }
    }

    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] grants) {
        super.onRequestPermissionsResult(code, permissions, grants);
        if (code == NOTIFICATION_PERMISSION_REQUEST) {
            String id = pendingNotificationRequestId;
            pendingNotificationRequestId = null;
            if (id == null) return;
            if (grants.length > 0 && grants[0] == PackageManager.PERMISSION_GRANTED)
                sendPushToken(id);
            else sendResult(id, result(false,null,"notification_permission_denied"));
            return;
        }
        if (code == BLUETOOTH_PERMISSION_REQUEST) {
            String audioId = pendingBluetoothRoomAudioId;
            pendingBluetoothRoomAudioId = null;
            if (audioId == null) return;
            if (grants.length > 0 && grants[0] == PackageManager.PERMISSION_GRANTED) {
                beginRoomListening(audioId);
            } else {
                // Denial must never strand the room on the earpiece: route
                // explicitly to the speaker and tell the user why Bluetooth
                // audio is unavailable. selectRoomCommunicationDevice() will
                // also pick the built-in speaker (priority 2) on its own.
                beginRoomListening(audioId);
                try {
                    AudioManager fallback = (AudioManager) getSystemService(AUDIO_SERVICE);
                    if (fallback != null) fallback.setSpeakerphoneOn(true);
                } catch (RuntimeException ignored) {
                    // Speaker fallback is best-effort; the room stays audible
                    // through the priority-2 speaker route above.
                }
                if (!bluetoothAudioDeniedNoticeShown) {
                    bluetoothAudioDeniedNoticeShown = true;
                    if (browser != null) browser.evaluateJavascript(
                        "window.toast && window.toast(" +
                        JSONObject.quote("Bluetooth audio unavailable — using phone speaker") +
                        ")", null);
                }
            }
            return;
        }
        if (code != MIC_PERMISSION_REQUEST || pendingMic == null) return;
        PermissionRequest request = pendingMic;
        if (grants.length > 0 && grants[0] == PackageManager.PERMISSION_GRANTED) {
            grantPreparedMicrophone(request);
        } else {
            pendingMic = null;
            request.deny();
        }
    }

    private JSONObject object() { return new JSONObject(); }
    private JSONObject result(boolean ok, JSONObject data, String error) {
        JSONObject output = object();
        try {
            output.put("ok", ok);
            if (data != null) output.put("data", data);
            if (error != null) output.put("error", error);
        } catch (JSONException ignored) {}
        return output;
    }
    private JSONObject identity(FirebaseUser user) {
        JSONObject data = object();
        try {
            data.put("signedIn", user != null);
            if (user != null) {
                data.put("email", user.getEmail() == null ? "" : user.getEmail());
                data.put("emailVerified", user.isEmailVerified());
                data.put("displayName", user.getDisplayName() == null ? "" : user.getDisplayName());
            }
        } catch (JSONException ignored) {}
        return data;
    }
    private String safe(Exception exception) {
        if (exception == null) return "unknown_error";
        String message = exception.getLocalizedMessage();
        if (message == null) return "unknown_error";
        String cleaned = message.replaceAll("[\\r\\n]", " ");
        return cleaned.substring(0, Math.min(cleaned.length(), 240));
    }

    private void sendResult(String id, JSONObject response) {
        // JSON.quote ensures an untrusted request ID/response cannot inject JS.
        String expression = "window.SharikaNativeReply && window.SharikaNativeReply("
            + JSONObject.quote(id) + "," + JSONObject.quote(response.toString()) + ");";
        runOnUiThread(() -> {
            if (browser != null) browser.evaluateJavascript(expression, null);
        });
    }

    private final class NativeBridge {
        @JavascriptInterface public void call(String id, String action, String json) {
            if (id == null || id.length() > 50 || !id.matches("[0-9]+")) return;
            final JSONObject input;
            try {
                input = json == null ? object() : new JSONObject(json);
            } catch (JSONException error) {
                sendResult(id, result(false, null, "invalid_request"));
                return;
            }
            runOnUiThread(() -> handle(id, action, input));
        }
    }

    private void handle(String id, String action, JSONObject data) {
        if (action == null) { sendResult(id, result(false,null,"unknown_action")); return; }
        switch (action) {
            case "openHostedEventCenter":
                if(BuildConfig.SHARIKA_PLAY_BUILD||!BuildConfig.DEBUG||
                   auth.getCurrentUser()==null){
                    sendResult(id,result(false,null,"private_event_center_unavailable"));
                    break;
                }
                Intent eventIntent=new Intent(this,SharikaGameCenterActivity.class);
                eventIntent.putExtra("center_section","events");
                int eventId=data.optInt("eventId",0);
                if(eventId>0)eventIntent.putExtra("center_event_id",eventId);
                startActivity(eventIntent);
                sendResult(id,result(true,object(),null));
                break;
            case "openHostedGameCenter":
                // Debug game access uses BuildConfig's configured API origin.
                // Release/Play builds are still blocked independently below.
                if (!BuildConfig.SHARIKA_GAME_CENTER_ENABLED && BuildConfig.SHARIKA_PLAY_BUILD ||
                    auth.getCurrentUser()==null) {
                    sendResult(id,result(false,null,"hosted_game_center_unavailable"));
                    break;
                }
                if (data.optBoolean("insideRoom",false)) {
                    if (roomGameDialog!=null&&roomGameDialog.isShowing()) {
                        sendResult(id,result(true,object(),null));break;
                    }
                    String gameId=data.optString("gameId","");
                    roomGameDialog=gameId.isEmpty()?SharikaRoomGameDialog.show(this):
                        SharikaRoomGameDialog.show(this,gameId);
                    sendResult(id,roomGameDialog==null?
                        result(false,null,"secure_room_game_unavailable"):
                        result(true,object(),null));
                } else {
                    startActivity(new Intent(this,SharikaGameCenterActivity.class));
                    sendResult(id,result(true,object(),null));
                }
                break;
            case "visualReady":
                // A read-only signal from the packaged visual layer.
                if (browser != null &&
                    "file:///android_asset/index.html".equals(browser.getUrl()))
                    showVerifiedWebView();
                sendResult(id, result(true, object(), null));
                break;
            case "session":
                FirebaseUser signedIn = auth.getCurrentUser();
                if (signedIn == null) {
                    sendResult(id, result(true, identity(null), null));
                    return;
                }
                // A verified Firebase session is already durable. Calling
                // reload() on every app launch can hang or throw during a
                // temporary network outage and incorrectly show login again.
                if (signedIn.isEmailVerified()) {
                    sendResult(id, result(true, identity(signedIn), null));
                    return;
                }
                // Unverified email accounts still need to refresh the flag
                // after the member taps the verification email link.
                signedIn.reload().addOnCompleteListener(this, task -> {
                    FirebaseUser user = auth.getCurrentUser();
                    if (!task.isSuccessful() || user == null)
                        sendResult(id, result(false, null, safe(task.getException())));
                    else sendResult(id, result(true, identity(user), null));
                });
                break;
            case "emailSignIn": emailSignIn(id, data); break;
            case "emailSignUp": emailSignUp(id, data); break;
            case "passwordReset": passwordReset(id, data); break;
            case "googleSignIn": googleSignIn(id); break;
            case "signOut":
                stopRoomAudio();
                auth.signOut();
                credentials.clearCredentialStateAsync(
                    new ClearCredentialStateRequest(), new CancellationSignal(),
                    this::runOnUiThread, new CredentialManagerCallback<Void, ClearCredentialException>() {
                        @Override public void onResult(Void ignored) {}
                        @Override public void onError(ClearCredentialException error) {}
                    });
                sendResult(id, result(true, identity(null), null));
                break;
            case "pushToken":
                // Push is optional. Android 13+ must never show its runtime
                // permission dialog in the middle of Firebase sign-in.
                if (auth.getCurrentUser() == null) {
                    sendResult(id, result(false,null,"login_required")); break;
                }
                if (android.os.Build.VERSION.SDK_INT >= 33 &&
                    checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) !=
                        PackageManager.PERMISSION_GRANTED) {
                    if (data.optBoolean("promptPermission", false)) {
                        if (pendingNotificationRequestId != null) {
                            sendResult(id,result(false,null,"notification_prompt_in_progress"));
                            break;
                        }
                        pendingNotificationRequestId=id;
                        requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},
                            NOTIFICATION_PERMISSION_REQUEST);
                    } else {
                        sendResult(id,result(false,null,"notification_permission_required"));
                    }
                    break;
                }
                sendPushToken(id);
                break;
            case "api": callStagingApi(id, data); break;
            case "clientMode":
                JSONObject mode = object();
                try {
                    mode.put("play_store", BuildConfig.SHARIKA_PLAY_BUILD);
                    mode.put("api_origin", BuildConfig.SHARIKA_API_ORIGIN);
                }
                catch (JSONException ignored) {}
                sendResult(id, result(true,mode,null));
                break;
            case "dailyTaskBanner":
                if (dailyTaskBanner != null) dailyTaskBanner.setVisible(
                    auth.getCurrentUser() != null && data.optBoolean("visible", false));
                sendResult(id, result(true, object(), null));
                break;
            case "playBillingProducts":
                if (!BuildConfig.SHARIKA_PLAY_BUILD || playBilling == null ||
                    auth.getCurrentUser() == null) {
                    sendResult(id, result(false,null,"play_billing_unavailable")); break;
                }
                playBilling.catalog((value,error) ->
                    sendResult(id,result(error==null,value,error)));
                break;
            case "playBillingPurchase":
                FirebaseUser buyer = auth.getCurrentUser();
                if (!PLAY_BILLING_PURCHASE_ENABLED || !BuildConfig.SHARIKA_PLAY_BUILD ||
                    playBilling == null || buyer == null ||
                    (!buyer.isEmailVerified())) {
                    sendResult(id,result(false,null,"play_billing_unavailable")); break;
                }
                playBilling.purchase(data.optString("product_id", ""), buyer.getUid(),
                    (value,error) -> sendResult(id,result(error==null,value,error)));
                break;
            case "roomScreenAwake":
                if (!data.optBoolean("enabled", false)) {
                    stopRoomAudio();
                    sendResult(id, result(true, object(), null));
                    break;
                }
                if (auth.getCurrentUser() == null) {
                    sendResult(id, result(false, null, "login_required"));
                    break;
                }
                getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                // Android 12+ needs BLUETOOTH_CONNECT before setCommunicationDevice().
                // Ask first; the room-audio start below runs from beginRoomListening()
                // once the answer arrives, so a headset can be selected on entry.
                if (android.os.Build.VERSION.SDK_INT >= 31 &&
                    checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) !=
                        PackageManager.PERMISSION_GRANTED) {
                    pendingBluetoothRoomAudioId = id;
                    requestPermissions(new String[]{Manifest.permission.BLUETOOTH_CONNECT},
                        BLUETOOTH_PERMISSION_REQUEST);
                    break;
                }
                beginRoomListening(id);
                break;
            case "prepareRoomMicrophone":
                if (!roomAudioRequested || auth.getCurrentUser() == null) {
                    sendResult(id, result(false, null, "join_room_first"));
                    break;
                }
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                    // WebChromeClient prompts for the permission, then prepares the service.
                    sendResult(id, result(true, object(), null));
                    break;
                }
                prepareRoomMicrophone(success -> sendResult(id, result(success, object(),
                    success ? null : "open_sharika_to_enable_room_microphone")));
                break;
            case "releaseRoomMicrophone":
                if (roomAudioRequested && roomMicrophonePrepared) {
                    roomMicrophonePrepared = false;
                    requestRoomAudioService(RoomAudioService.RELEASE_MIC, ignored -> {});
                }
                sendResult(id, result(true, object(), null));
                break;
            case "invitePending":
                if(!installReferrerResolved) {
                    pendingInviteRequests.add(id);
                } else {
                    JSONObject pending=object();
                    try { pending.put("code",pendingInviteCode); }
                    catch (JSONException ignored) {}
                    sendResult(id,result(true,pending,null));
                }
                break;
            case "inviteClear":
                pendingInviteCode="";
                getSharedPreferences("sharika_pending_invite",MODE_PRIVATE).edit().clear().apply();
                sendResult(id,result(true,object(),null));
                break;
            case "pickProfilePhoto": pickNativeProfilePhoto(id); break;
            case "copyInviteCode":
                String inviteCode = data.optString("code", "");
                if (!inviteCode.matches("[0-9]{8}")) {
                    sendResult(id, result(false, null, "invalid_invite_code"));
                    break;
                }
                android.content.ClipboardManager clipboard =
                    (android.content.ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
                clipboard.setPrimaryClip(android.content.ClipData.newPlainText("Sharika invite code", inviteCode));
                sendResult(id, result(true, object(), null));
                break;
            case "copyInviteLink":
                String linkCode=data.optString("code","");
                if(!linkCode.matches("[0-9]{8}")) {
                    sendResult(id,result(false,null,"invalid_invite_code"));break;
                }
                android.content.ClipboardManager linkClipboard=
                    (android.content.ClipboardManager)getSystemService(CLIPBOARD_SERVICE);
                linkClipboard.setPrimaryClip(android.content.ClipData.newPlainText(
                    "Sharika invitation",API_ORIGIN+"/invite/"+linkCode));
                sendResult(id,result(true,object(),null));
                break;
            case "shareInvite":
                String invitation = data.optString("text", "");
                if (invitation.length() < 10 || invitation.length() > 320 ||
                    !invitation.startsWith("Join me on Sharika")) {
                    sendResult(id, result(false, null, "invalid_invite_message"));
                    break;
                }
                Intent share = new Intent(Intent.ACTION_SEND);
                share.setType("text/plain");
                share.putExtra(Intent.EXTRA_TEXT, invitation);
                try {
                    startActivity(Intent.createChooser(share, "Invite friends to Sharika"));
                    sendResult(id, result(true, object(), null));
                } catch (Exception error) {
                    sendResult(id, result(false, null, "share_unavailable"));
                }
                break;
            default: sendResult(id, result(false, null, "unsupported_action"));
        }
    }

    // Continues a room entry after the Bluetooth permission answer (or when no
    // request was needed). Split out of "roomScreenAwake" so the permission
    // callback can resume the exact same flow without duplicating it.
    private void beginRoomListening(String id) {
        setRoomAudioRoute(true);
        roomAudioRequested = true;
        if (roomAudioListeningReady || roomAudioStarting) {
            sendResult(id, result(true, object(), null));
            return;
        }
        roomAudioStarting = true;
        int audioGeneration = roomAudioGeneration;
        requestRoomAudioService(RoomAudioService.START_LISTENING, success -> {
            if (audioGeneration == roomAudioGeneration) {
                roomAudioStarting = false;
                roomAudioListeningReady = success;
            }
            sendResult(id, result(success, object(),
                success ? null : "background_room_audio_unavailable"));
        });
    }

    private static final String PHONE_ACCOUNT_SUFFIX = "@phone.sharika.invalid";

    private String passwordAccountEmail(String id, JSONObject data) {
        String phone = data.optString("phone", "");
        if (!phone.isEmpty()) {
            // A phone number here is a login name. Firebase verifies the password.
            // Access is limited to the existing unverified-identity Play edition.
            if (!isIsolatedPlayVirtualBuild()) {
                sendResult(id, result(false, null, "phone_sign_in_unavailable"));
                return null;
            }
            if (!phone.matches("[+][1-9][0-9]{7,14}")) {
                sendResult(id, result(false, null, "phone_country_code_required"));
                return null;
            }
            try {
                byte[] digest = MessageDigest.getInstance("SHA-256").digest(
                    phone.getBytes(StandardCharsets.UTF_8));
                StringBuilder alias = new StringBuilder(64);
                for (byte value : digest)
                    alias.append(String.format(java.util.Locale.ROOT, "%02x", value & 0xff));
                return alias + PHONE_ACCOUNT_SUFFIX;
            } catch (java.security.NoSuchAlgorithmException unavailable) {
                sendResult(id, result(false, null, "phone_sign_in_unavailable"));
                return null;
            }
        }
        String email = data.optString("email", "").trim();
        if (!android.util.Patterns.EMAIL_ADDRESS.matcher(email).matches()
                || email.toLowerCase(java.util.Locale.ROOT).endsWith(PHONE_ACCOUNT_SUFFIX)) {
            sendResult(id, result(false, null, "valid_email_required"));
            return null;
        }
        return email;
    }

    private void emailSignIn(String id, JSONObject data) {
        String email = passwordAccountEmail(id, data);
        if (email == null) return;
        String password = data.optString("password", "");
        auth.signInWithEmailAndPassword(email, password).addOnCompleteListener(this, task -> {
            if (!task.isSuccessful())
                sendResult(id, result(false, null, safe(task.getException())));
            else {
                FirebaseUser current = auth.getCurrentUser();
                if (current == null) {
                    sendResult(id, result(false,null,"firebase_session_missing"));
                    return;
                }
                current.reload().addOnCompleteListener(this, refreshed -> {
                    FirebaseUser updated = auth.getCurrentUser();
                    if (!refreshed.isSuccessful() || updated == null)
                        sendResult(id, result(false,null,"firebase_session_refresh_failed"));
                    else sendResult(id, result(true, identity(updated), null));
                });
            }
        });
    }

    private void passwordReset(String id, JSONObject data) {
        // Firebase owns password recovery; never expose whether this email has an account.
        String email = passwordAccountEmail(id, data);
        if (email == null) return;
        if (email.endsWith(PHONE_ACCOUNT_SUFFIX)) {
            sendResult(id, result(false, null, "password_reset_requires_email"));
            return;
        }
        auth.sendPasswordResetEmail(email).addOnCompleteListener(this, task -> {
            if (task.isSuccessful())
                sendResult(id, result(true, object(), null));
            else
                sendResult(id, result(false, null, "password_reset_unavailable_try_later"));
        });
    }

    private void emailSignUp(String id, JSONObject data) {
        String email = passwordAccountEmail(id, data);
        if (email == null) return;
        String password = data.optString("password", "");
        if (password.length() < 8) {
            sendResult(id, result(false,null,"8_character_password_required"));
            return;
        }
        auth.createUserWithEmailAndPassword(email, password).addOnCompleteListener(this, task -> {
            FirebaseUser user = auth.getCurrentUser();
            if (!task.isSuccessful() || user == null) {
                sendResult(id, result(false, null, safe(task.getException())));
                return;
            }
            // In the isolated Play virtual-only test edition, Firebase's
            // password credential is enough to start a virtual profile.
            // The standard staging build retains email verification.
            if (isIsolatedPlayVirtualBuild()) {
                sendResult(id, result(true, identity(user), null));
                return;
            }
            user.sendEmailVerification().addOnCompleteListener(this, sent -> {
                JSONObject account = identity(user);
                try { account.put("verificationSent", sent.isSuccessful()); }
                catch (JSONException ignored) {}
                sendResult(id, result(true, account, null));
            });
        });
    }

    // Only the isolated non-redeemable Play testing app may send a valid
    // Firebase ID token before email verification. Its separate Worker still
    // verifies the token and independently enforces the isolated D1 gate.
    // All staging and production endpoints retain their verification rule.
    private static boolean isIsolatedPlayVirtualBuild() {
        return BuildConfig.SHARIKA_PLAY_BUILD &&
            "https://sharika-api-play-virtual.soverixnet.workers.dev".equals(BuildConfig.SHARIKA_API_ORIGIN);
    }

    // Credential Manager may never call back when an Android provider/picker
    // hangs. A bounded request and per-attempt ID avoid permanently locking
    // Google login or allowing a late callback to complete a newer attempt.
    private void finishGoogleSignIn(int attempt, JSONObject response) {
        if (!googlePending || googleAttempt != attempt) return;
        googlePending = false;
        googleStartedAtMs = 0L;
        if (googleTimeout != null) googleHandler.removeCallbacks(googleTimeout);
        googleTimeout = null;
        googleCancellation = null;
        String requestId = googleRequestId;
        googleRequestId = null;
        if (requestId != null) sendResult(requestId, response);
    }

    private void expireGoogleSignIn(int attempt) {
        if (!googlePending || googleAttempt != attempt) return;
        CancellationSignal stale = googleCancellation;
        finishGoogleSignIn(attempt, result(false, null, "google_sign_in_timed_out"));
        // Invalidate the request before cancel() invokes a synchronous callback.
        // The stale callback cannot reset or return for a newer attempt.
        if (stale != null && !stale.isCanceled()) stale.cancel();
    }

    private void googleSignIn(String id) {
        // Recover even when the Activity was backgrounded while a provider UI
        // stalled and its scheduled main-thread watchdog was delayed.
        if (googlePending &&
            SystemClock.elapsedRealtime() - googleStartedAtMs >= GOOGLE_SIGN_IN_TIMEOUT_MS)
            expireGoogleSignIn(googleAttempt);
        if (googlePending) {
            sendResult(id, result(false, null, "google_sign_in_in_progress"));
            return;
        }
        googlePending = true;
        final boolean useAccountChooser = googleTryAccountChooserNext;
        googleTryAccountChooserNext = false;
        googleStartedAtMs = SystemClock.elapsedRealtime();
        googleRequestId = id;
        final int attempt = ++googleAttempt;
        final CancellationSignal cancellation = new CancellationSignal();
        googleCancellation = cancellation;
        googleTimeout = () -> expireGoogleSignIn(attempt);
        googleHandler.postDelayed(googleTimeout, GOOGLE_SIGN_IN_TIMEOUT_MS);
        try {
            GetCredentialRequest.Builder builder = new GetCredentialRequest.Builder();
            if (useAccountChooser) {
                // This Firebase-supported picker can show all device accounts.
                // Never auto-select or retry after consent is not obtained.
                builder.addCredentialOption(new GetGoogleIdOption.Builder()
                    .setServerClientId(getString(R.string.default_web_client_id))
                    .setFilterByAuthorizedAccounts(false)
                    .setAutoSelectEnabled(false)
                    .build());
            } else {
                builder.addCredentialOption(new GetSignInWithGoogleOption.Builder(
                    getString(R.string.default_web_client_id)).build());
            }
            GetCredentialRequest request = builder.build();
            credentials.getCredentialAsync(
                this, request, cancellation, this::runOnUiThread,
                new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                    @Override public void onResult(GetCredentialResponse response) {
                        if (!googlePending || googleAttempt != attempt) return;
                        Credential returned = response.getCredential();
                        if (!(returned instanceof CustomCredential)
                            || !GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(returned.getType())) {
                            finishGoogleSignIn(attempt, result(false,null,"google_token_missing"));
                            return;
                        }
                        try {
                            String token = GoogleIdTokenCredential
                                .createFrom(((CustomCredential) returned).getData()).getIdToken();
                            auth.signInWithCredential(GoogleAuthProvider.getCredential(token, null))
                                .addOnCompleteListener(SharikaActivity.this, task -> {
                                    if (!task.isSuccessful())
                                        finishGoogleSignIn(attempt,
                                            result(false, null, safe(task.getException())));
                                    else
                                        finishGoogleSignIn(attempt,
                                            result(true, identity(auth.getCurrentUser()), null));
                                });
                        } catch (RuntimeException error) {
                            finishGoogleSignIn(attempt, result(false,null,safe(error)));
                        }
                    }
                    @Override public void onError(GetCredentialException error) {
                        // Android documents that "cancellation" can be a
                        // provider/configuration failure, not a user dismissal.
                        // A second attempt requires a fresh user tap.
                        // An explicit Google provider option can be unavailable
                        // on some devices even when a device account is present.
                        // Offer the unfiltered account chooser on a *new user tap*,
                        // never automatically re-open a cancelled consent dialog.
                        boolean providerUnavailable =
                            error instanceof NoCredentialException;
                        if (!useAccountChooser && providerUnavailable)
                            googleTryAccountChooserNext = true;
                        final String message = error instanceof GetCredentialCancellationException
                            ? "google_sign_in_cancelled" :
                            providerUnavailable
                            ? (useAccountChooser ? "google_account_not_available" :
                                "google_sign_in_picker_retry") : safe(error);
                        finishGoogleSignIn(attempt, result(false,null,message));
                    }
                });
        } catch (Exception error) {
            finishGoogleSignIn(attempt, result(false,null,safe(error)));
        }
    }

    private boolean allowedApi(String method, String path) {
        // Authenticated, read-only room-name search legitimately carries a
        // percent-encoded UTF-8 query. Handle this single route before the
        // general deny-encoded/dynamic-query guard below; all other routes
        // retain their existing strict allowlist.
        if (method.equals("GET") && path != null &&
            path.matches("^/api/v1/rooms/search\\?q=(?:[A-Za-z0-9._~-]|%[0-9A-Fa-f]{2}){1,540}$"))
            return true;
        // Room banners are filtered by the room owner's ISO country code
        // (2 uppercase letters; empty when the room has no country).
        // Same shape as rooms/search above; must stay above the general
        // "?" guard or every call is rejected.
        if (method.equals("GET") && path != null &&
            path.matches("^/api/v1/room-banners\\?country=[A-Z]{0,2}$"))
            return true;
        if (path == null || !path.startsWith("/api/v1/") ||
            path.contains("%") || path.contains("#") || path.contains("..") ||
            !(method.equals("GET") || method.equals("POST") ||
              method.equals("PATCH") || method.equals("PUT") || method.equals("DELETE")))
            return false;
        // Apply Play restrictions before every allowed route. In particular,
        // the family Crystal transfer is whitelisted further below and must
        // never return early before this test-only finance gate executes.
        if (BuildConfig.SHARIKA_PLAY_BUILD) {
            if (path.matches("^/api/v1/(admin|agency|family|sellers|games|original-games|fruit-royale|game-catalog|cleopatra|royal-ace|lucky-box|events|role-applications)(/.*|\\?.*)?$") ||
                path.matches("^/api/v1/rankings(?:/rewards)?\\?.*kind=(games|recharge|lucky)(?:&.*)?$") ||
                path.equals("/api/v1/celebrations") ||
                path.matches("^/api/v1/(games|original-games)/[^/]+/bet$") ||
                path.equals("/api/v1/sellers") ||
                path.startsWith("/api/v1/sellers/") ||
                path.equals("/api/v1/invites/withdrawals") ||
                path.equals("/api/v1/invites/rankings") ||
                path.equals("/api/v1/family/crystal/transfer") ||
                path.equals("/api/v1/agency/salary/transfer")) return false;
        }
        // A fixed-origin bridge, with explicit route/method allowlisting.
        // No /admin, arbitrary URLs, billing, redirects or platform credentials.
        if (path.matches("^/api/v1/rankings\\?period=(daily|weekly|monthly)&kind=(lucky|rich|charm|room|noble|games|recharge)$"))
            return method.equals("GET");
        if (path.matches("^/api/v1/rankings/rewards\\?kind=(lucky|rich|charm|room|noble|games|recharge)$"))
            return method.equals("GET");
        if (path.matches("^/api/v1/rankings\\?period=weekly&kind=(lucky|rich|charm|room|noble|games|recharge)&week_offset=1$"))
            return method.equals("GET");
        if (path.matches("^/api/v1/users/[0-9]{1,10}/showcase\\?section=(friends|followers|following|supporters|medal|vehicle|headwear|gift|impression)&offset=(0|[1-9][0-9]{0,4})$"))
            return method.equals("GET");
        if (path.matches("^/api/v1/bonds/rankings\\?type=(cp|friendship)&period=(daily|weekly|monthly)$"))
            return method.equals("GET");
        if (path.matches("^/api/v1/games/(food-wheel|jackpot-fruit)/rankings\\?period=(daily|weekly|monthly)$"))
            return method.equals("GET");
        if (path.matches("^/api/v1/original-games/(sovera-food|sovera-gaddy|night-food|jackpot-fruit|food-deluxe|greedybaby|greedy-classic|fruit-royale)/rankings\\?period=(daily|weekly|monthly)(?:&metric=(totalWin|totalBet|profitLoss|winCount))?$"))
            return method.equals("GET");
        // Only a numeric cursor on the verified room-chat route may carry a
        // query string. All other arbitrary query parameters stay blocked.
        if (path.matches("^/api/v1/rooms/[0-9]{8}/chat\\?after=(0|[1-9][0-9]{0,11})$"))
            return method.equals("GET");
        if (path.matches("^/api/v1/rooms/[0-9]{8}/entries\\?after=(0|[1-9][0-9]{0,11})$"))
            return method.equals("GET");
        if (path.matches("^/api/v1/rooms/[0-9]{8}/reactions\\?after=(0|[1-9][0-9]{0,11})$"))
            return method.equals("GET");
        // Signed-in room rankings are read-only. Their exact, bounded query
        // patterns must be recognized before arbitrary query strings are blocked.
        if (path.matches("^/api/v1/rooms/[0-9]{8}/contributors\\?period=(daily|weekly|monthly)(?:&offset=[0-9]{1,9})?$"))
            return method.equals("GET");
        if (path.matches("^/api/v1/rooms/[0-9]{8}/contributors\\?period=(daily|weekly|monthly)&offset=[0-9]{1,9}&kind=(riches|lucky)$"))
            return method.equals("GET");
        if (path.matches("^/api/v1/clubs/sbf\\?user=[0-9]{1,10}$"))
            return method.equals("GET");
        if (path.contains("?")) return false;
        // Explicit Room Tools allowlist; the server verifies room membership
        // and moderator privileges for each action.
        if (path.matches("^/api/v1/rooms/[0-9]{8}/tools/(counter|wheel|smash-eggs|dice|number|rps|pk|mic-pk|jackpot|red-envelope)$"))
            return method.equals("GET") || method.equals("POST");
        if (path.matches("^/api/v1/rooms/[0-9]{8}/tools/effects$"))
            return method.equals("GET") || method.equals("POST");
        if (path.matches("^/api/v1/rooms/[0-9]{8}/tools/coin-envelope$"))
            return method.equals("GET") || method.equals("POST");
        if (path.matches("^/api/v1/rooms/[0-9]{8}/tools/gift-count$"))
            return method.equals("GET");
        if (path.matches("^/api/v1/rooms/[0-9]{8}/tools/clean-text$"))
            return method.equals("POST");
        if (path.equals("/api/v1/presence/heartbeat")) return method.equals("POST");
        if (path.equals("/api/v1/me/location")) return method.equals("GET") || method.equals("PUT");
        if (path.equals("/api/v1/me/avatar")) return method.equals("PUT");
        if (path.equals("/api/v1/me/cover-image")) return method.equals("PUT");
        if (path.equals("/api/v1/me"))
            return method.equals("GET") || method.equals("POST") || method.equals("PATCH");
        if (path.equals("/api/v1/me/room")) return method.equals("GET");
        if (path.equals("/api/v1/banners")) return method.equals("GET");
        if (path.equals("/api/v1/profile-layout")) return method.equals("GET");
        if (path.equals("/api/v1/celebrations")) return method.equals("GET");
        // Read-only authenticated packet notices across all rooms.
        if (path.equals("/api/v1/room-party/announcements")) return method.equals("GET");
        if (path.equals("/api/v1/opening/next")) return method.equals("POST");
        if (path.equals("/api/v1/events")) return method.equals("GET");
        if (path.equals("/api/v1/role-applications"))
            return method.equals("GET") || method.equals("POST");
        // Published event rankings are read-only and require an exact event ID.
        // They do not grant rewards or authorize arbitrary event operations.
        if (path.matches("^/api/v1/events/[1-9][0-9]*/ranking$"))
            return method.equals("GET");
        // Notifications are authenticated and recipient-scoped by the Worker.
        if (path.equals("/api/v1/notifications")) return method.equals("GET");
        if (path.matches("^/api/v1/notifications/history/[1-9][0-9]*$"))
            return method.equals("GET");
        if (path.equals("/api/v1/notifications/read-all")) return method.equals("POST");
        if (path.equals("/api/v1/notifications/devices"))
            return method.equals("POST") || method.equals("DELETE");
        if (path.matches("^/api/v1/notifications/[1-9][0-9]*/read$"))
            return method.equals("PATCH");
        if (path.startsWith("/api/v1/clubs/")) {
            if (path.equals("/api/v1/clubs/home")) return method.equals("GET");
            return method.equals("POST") && path.matches("^/api/v1/clubs/(create|apply|accept|decline|leave|invite|approve|reject|promote|demote|remove|offer|take|announce|avatar|dissolve)$");
        }
        // Family routes are authenticated and identity-scoped by the Worker.
        // Keep this explicit; allowing an arbitrary /family/* path could expose
        // the separate Admin API to a normal signed-in Android user.
        if (path.equals("/api/v1/family/me") ||
            path.equals("/api/v1/family/discover") ||
            path.equals("/api/v1/family/creation/requests") ||
            path.equals("/api/v1/family/ledger") ||
            path.equals("/api/v1/family/bd/families") ||
            path.equals("/api/v1/family/bd/overview") ||
            path.equals("/api/v1/family/host/statement") ||
            path.equals("/api/v1/family/agency/hosts") ||
            path.equals("/api/v1/family/requests") ||
            path.equals("/api/v1/family/invites"))
            return method.equals("GET");
        if (path.matches("^/api/v1/family/members/[0-9]{8}/report$"))
            return method.equals("GET");
        if (path.equals("/api/v1/family/invite") ||
            path.equals("/api/v1/family/creation/request") ||
            path.equals("/api/v1/family/bd/grant") ||
            path.equals("/api/v1/family/join") ||
            path.equals("/api/v1/family/leave") ||
            path.equals("/api/v1/family/crystal/transfer") ||
            path.equals("/api/v1/family/ownership/transfer"))
            return method.equals("POST");
        if (path.matches("^/api/v1/family/invites/[1-9][0-9]{0,9}/(accept|decline)$") ||
            path.matches("^/api/v1/family/requests/[1-9][0-9]{0,9}/(accept|reject)$") ||
            path.matches("^/api/v1/family/members/[0-9]{8}/(role|remove)$"))
            return method.equals("POST");
        if (path.matches("^/api/v1/family/members/[0-9]{8}/activity(\\?date=[0-9]{4}-[0-9]{2}-[0-9]{2})?$"))
            return method.equals("GET");
        if (path.equals("/api/v1/welcome")) return method.equals("GET");
        if (path.equals("/api/v1/welcome/claim")) return method.equals("POST");
        if (path.equals("/api/v1/cosmetics")) return method.equals("GET");
        if (path.equals("/api/v1/cosmetics/purchase") ||
            path.equals("/api/v1/cosmetics/equip")) return method.equals("POST");
        if (path.equals("/api/v1/music-library")) return method.equals("GET");
        if (path.equals("/api/v1/wallet")) return method.equals("GET");
        if (path.equals("/api/v1/play-billing/catalog")) return method.equals("GET");
        if (path.equals("/api/v1/play-billing/claim"))
            return BuildConfig.SHARIKA_PLAY_BUILD && method.equals("POST");
        if (path.equals("/api/v1/wallet/exchange-rate")) return method.equals("GET");
        if (path.equals("/api/v1/wallet/exchange")) return method.equals("POST");
        if (path.equals("/api/v1/follows") || path.equals("/api/v1/messages") ||
            path.equals("/api/v1/gifts")) return method.equals("GET");
        if (path.equals("/api/v1/support/messages"))
            return method.equals("GET") || method.equals("POST");
        if (path.matches("^/api/v1/users/[0-9]{1,10}$")) return method.equals("GET");
        if (path.matches("^/api/v1/users/[0-9]{1,10}/follow$"))
            return method.equals("GET") || method.equals("PUT") || method.equals("DELETE");
        if (path.matches("^/api/v1/messages/[0-9]{8}/block$"))
            return method.equals("PUT") || method.equals("DELETE");
        if (path.matches("^/api/v1/messages/[0-9]{8}$"))
            return method.equals("GET") || method.equals("POST");
        if (path.matches("^/api/v1/games/(food-wheel|jackpot-fruit)/(state|history|rounds|stats|rankings)$"))
            return method.equals("GET");
        if (path.matches("^/api/v1/games/(food-wheel|jackpot-fruit)/bet$"))
            return method.equals("POST");
        if (path.matches("^/api/v1/original-games/(sovera-food|sovera-gaddy|night-food|jackpot-fruit|food-deluxe|greedybaby|greedy-classic|fruit-royale)/(state|history|stats|rankings)$"))
            return method.equals("GET");
        if (path.matches("^/api/v1/original-games/(sovera-food|sovera-gaddy|night-food|jackpot-fruit|food-deluxe|greedybaby|greedy-classic|fruit-royale)/bet$"))
            return method.equals("POST");
        if (path.matches("^/api/v1/greedy-wheel/(state|records|winners)$"))
            return method.equals("GET");
        if (path.equals("/api/v1/greedy-wheel/bet"))
            return method.equals("POST");
        // The original game-card picker reads the server-controlled catalog.
        // Keep the route GET-only; bets stay confined to the existing game APIs.
        if (path.equals("/api/v1/cleopatra/state")) return method.equals("GET");
        if (path.equals("/api/v1/cleopatra/spin")) return method.equals("POST");
        if (path.equals("/api/v1/royal-ace/state")) return method.equals("GET");
        if (path.equals("/api/v1/royal-ace/spin")) return method.equals("POST");
        if (path.equals("/api/v1/center/manifest"))
            return !BuildConfig.SHARIKA_PLAY_BUILD && method.equals("GET");
        if (path.equals("/api/v1/game-catalog")) return method.equals("GET");
        if (path.equals("/api/v1/games")) return method.equals("GET");
        if (path.equals("/api/v1/lucky-box")) return method.equals("GET");
        if (path.equals("/api/v1/lucky-box/open")) return method.equals("POST");
        if (path.matches("^/api/v1/rooms/[0-9]{8}/announcement$"))
            return method.equals("GET") || method.equals("PUT");
        if (path.matches("^/api/v1/rooms/[0-9]{8}/music$"))
            return method.equals("GET") || method.equals("PUT");
        if (path.equals("/api/v1/daily")) return method.equals("GET");
        if (path.equals("/api/v1/invites")) return method.equals("GET");
        if (path.equals("/api/v1/invites/rankings")) return method.equals("GET");
        if (path.equals("/api/v1/invites/redeem")) return method.equals("POST");
        if (path.equals("/api/v1/invites/device")) return method.equals("POST");
        if (path.equals("/api/v1/invites/withdrawals"))
            return method.equals("GET") || method.equals("POST");
        if (path.equals("/api/v1/daily/check-in")) return method.equals("POST");
        if (path.equals("/api/v1/daily/tasks/claim")) return method.equals("POST");
        if (path.equals("/api/v1/premium")) return method.equals("GET");
        if (path.equals("/api/v1/premium/purchase") ||
            path.equals("/api/v1/premium/daily/claim")) return method.equals("POST");
        if (path.equals("/api/v1/bonds/catalog") || path.equals("/api/v1/bonds/me") ||
            path.equals("/api/v1/bonds/rewards"))
            return method.equals("GET");
        if (path.matches("^/api/v1/bonds/room/[0-9]{8}/effects\\?after=(0|[1-9][0-9]{0,12})$"))
            return method.equals("GET");
        if (path.matches("^/api/v1/bonds/profile/[0-9]{8}$") ||
            path.matches("^/api/v1/bonds/room/[0-9]{8}$"))
            return method.equals("GET");
        if (path.matches("^/api/v1/bonds/visits/[0-9]{8}$") ||
            path.equals("/api/v1/bonds/invite") ||
            path.equals("/api/v1/bonds/gift") ||
            path.matches("^/api/v1/bonds/invites/[1-9][0-9]{0,11}/respond$") ||
            path.matches("^/api/v1/bonds/[1-9][0-9]{0,11}/unbind$"))
            return method.equals("POST");
        if (path.equals("/api/v1/sellers") || path.equals("/api/v1/sellers/me") ||
            path.equals("/api/v1/sellers/transfers") || path.equals("/api/v1/sellers/allocations") ||
            path.equals("/api/v1/sellers/salary-incoming"))
            return method.equals("GET");
        if (path.equals("/api/v1/sellers/transfer")) return method.equals("POST");
        if (path.equals("/api/v1/rooms"))
            return method.equals("GET") || method.equals("POST");
        if (path.equals("/api/v1/room-themes") || path.equals("/api/v1/me/room-theme-shop")) return method.equals("GET");
        if (path.matches("^/api/v1/rooms/[0-9]{8}$"))
            return method.equals("GET") || method.equals("PATCH");
        if (path.matches("^/api/v1/rooms/[0-9]{8}/members$") ||
            path.matches("^/api/v1/rooms/[0-9]{8}/bans$") ||
            path.matches("^/api/v1/rooms/[0-9]{8}/kick-history$"))
            return method.equals("GET");
        if (path.matches("^/api/v1/rooms/[0-9]{8}/policy$"))
            return method.equals("GET") || method.equals("PUT");
        if (path.matches("^/api/v1/rooms/[0-9]{8}/details$"))
            return method.equals("GET") || method.equals("PUT");
        if (path.matches("^/api/v1/rooms/[0-9]{8}/rewards$"))
            return method.equals("GET") || method.equals("POST");
        if (path.matches("^/api/v1/rooms/[0-9]{8}/announcement$"))
            return method.equals("GET") || method.equals("PUT");
        if (path.matches("^/api/v1/rooms/[0-9]{8}/access-lock$"))
            return method.equals("GET") || method.equals("PUT");
        if (path.matches("^/api/v1/rooms/[0-9]{8}/cover$"))
            return method.equals("PUT");
        if (path.matches("^/api/v1/rooms/[0-9]{8}/theme-image$"))
            return method.equals("PUT");
        if (path.matches("^/api/v1/rooms/[0-9]{8}/locks$") ||
            path.matches("^/api/v1/rooms/[0-9]{8}/locks/all$"))
            return method.equals("PUT");
        if (path.matches("^/api/v1/rooms/[0-9]{8}/invitations$"))
            return method.equals("GET") || method.equals("POST");
        if (path.matches("^/api/v1/rooms/[0-9]{8}/invitations/respond$"))
            return method.equals("POST");
        if (path.matches("^/api/v1/rooms/[0-9]{8}/chat$"))
            return method.equals("POST");
        if (path.matches("^/api/v1/rooms/[0-9]{8}/reactions$"))
            return method.equals("POST");
        if (path.matches("^/api/v1/rooms/[0-9]{8}/(join|leave)$"))
            return method.equals("POST");
        if (path.matches("^/api/v1/rooms/[0-9]{8}/moderate$"))
            return method.equals("POST");
        // Room admin grants are owner-only and checked again by the Worker.
        if (path.matches("^/api/v1/rooms/[0-9]{8}/admins$"))
            return method.equals("GET") || method.equals("POST");
        if (path.matches("^/api/v1/rooms/[0-9]{8}/seat$"))
            return method.equals("PUT");
        if (path.matches("^/api/v1/rooms/[0-9]{8}/gifts$"))
            return method.equals("GET") || method.equals("POST");
        if (path.matches("^/api/v1/rooms/[0-9]{8}/voice-token$"))
            return method.equals("POST");
        // Preserve the already permitted voice transport routes byte-for-byte.
        return path.matches("^/api/v1/rooms/[0-9]{8}/voice/(config|session|publish|ready|subscribe|renegotiate|publications|heartbeat|leave)$")
            && (method.equals("GET") || method.equals("POST") || method.equals("PUT"));
    }

    private void callStagingApi(String id, JSONObject data) {
        String method = data.optString("method", "GET").toUpperCase(java.util.Locale.ROOT);
        String path = data.optString("path", "");
        if (!allowedApi(method, path)) {
            sendResult(id, result(false,null,"staging_route_not_available"));
            return;
        }
        FirebaseUser user = auth.getCurrentUser();
        if (user == null) {
            sendResult(id, result(false,null,"login_required")); return;
        }
        // A Firebase-issued ID token is validated by the Worker for every
        // API request. Do not also block all wallet/room requests on a
        // periodic network reload; that made a successful login appear lost.
        if (user.isEmailVerified() || isIsolatedPlayVirtualBuild()) {
            requestStagingToken(id, method, path, data, user);
            return;
        }
        // An email/password member may have verified since the last app use.
        user.reload().addOnCompleteListener(this, reload -> {
            FirebaseUser current = auth.getCurrentUser();
            if (!reload.isSuccessful() || current == null) {
                sendResult(id, result(false,null,"login_refresh_failed")); return;
            }
            if (!current.isEmailVerified()) {
                sendResult(id, result(false,null,"email_verification_required")); return;
            }
            requestStagingToken(id, method, path, data, current);
        });
    }

    private boolean isRealtimeVoiceRoute(String path) {
        return path.matches("^/api/v1/rooms/[0-9]{8}/(seat|voice/(config|session|publish|ready|subscribe|renegotiate|publications|heartbeat|leave))$");
    }

    private void sendPushToken(String id) {
        // An FCM device token is never an authentication credential.
        FirebaseMessaging.getInstance().getToken().addOnCompleteListener(this, task -> {
            if (!task.isSuccessful() || task.getResult() == null) {
                sendResult(id, result(false,null,"fcm_device_token_unavailable")); return;
            }
            JSONObject payload = object();
            try { payload.put("token",task.getResult()); }
            catch (JSONException error) {
                sendResult(id,result(false,null,"invalid_fcm_device_token"));return;
            }
            sendResult(id,result(true,payload,null));
        });
    }

    private void requestStagingToken(String id, String method, String path,
                                    JSONObject data, FirebaseUser user) {
        user.getIdToken(false).addOnCompleteListener(this, token -> {
            if (!token.isSuccessful() || token.getResult() == null
                || token.getResult().getToken() == null) {
                sendResult(id, result(false,null,"firebase_token_unavailable")); return;
            }
            JSONObject body = data.optJSONObject("body");
            ExecutorService queue = isRealtimeVoiceRoute(path) ? voiceIo : io;
            queue.execute(() -> stageHttp(id, method, path, body, token.getResult().getToken(), false));
        });
    }

    private void stageHttp(String id, String method, String path, JSONObject body, String jwt, boolean retried) {
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(API_ORIGIN + path).openConnection();
            connection.setRequestMethod(method);
            // Photo uploads carry an optimized JPEG across a mobile connection.
            // Keep normal requests short, but allow a slower gallery save to
            // finish and return its server commit confirmation.
            boolean savingImage = method.equals("PUT") &&
                (path.equals("/api/v1/me/avatar") ||
                 path.matches("^/api/v1/rooms/[0-9]{8}/(cover|theme-image)$"));
            connection.setConnectTimeout(savingImage ? 20000 : 12000);
            connection.setReadTimeout(savingImage ? 60000 : 12000);
            connection.setRequestProperty("Accept","application/json");
            connection.setRequestProperty("Authorization","Bearer " + jwt);
            // ANDROID_ID is scoped to app signing key + Android user, and is
            // NOT a secure hardware attestation. Hash locally; Worker HMACs it
            // again with a server-only pepper. Never send the raw identifier.
            try {
                String androidId=Settings.Secure.getString(getContentResolver(),
                    Settings.Secure.ANDROID_ID);
                if (androidId!=null && !androidId.isEmpty()) {
                    byte[] proof=MessageDigest.getInstance("SHA-256").digest(
                        (getPackageName()+":"+androidId).getBytes(StandardCharsets.UTF_8));
                    StringBuilder hexProof=new StringBuilder(64);
                    for(byte value:proof)hexProof.append(String.format(java.util.Locale.ROOT,
                        "%02x",value&0xff));
                    connection.setRequestProperty("x-sharika-device-proof",hexProof.toString());
                }
            } catch(Exception ignored) { /* No proof means no invite cash eligibility. */ }
            if (body != null) {
                connection.setDoOutput(true);
                connection.setRequestProperty("Content-Type","application/json; charset=utf-8");
                try (OutputStream stream = connection.getOutputStream()) {
                    stream.write(body.toString().getBytes(StandardCharsets.UTF_8));
                }
            }
            int status = connection.getResponseCode();
            InputStream raw = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
            StringBuilder data = new StringBuilder();
            if (raw != null) {
                try (BufferedReader lines = new BufferedReader(
                    new InputStreamReader(raw, StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = lines.readLine()) != null && data.length() < 100_000)
                        data.append(line);
                }
            }
            JSONObject payload = new JSONObject(data.toString());
            if (status >= 200 && status < 300) {
                sendResult(id, result(true, payload, null));
            } else if (status == 401 && !retried) {
                // Expired Firebase token: force one refresh, then replay this exact
                // request once. Never loop: a second 401 is a real auth failure.
                FirebaseUser current = auth.getCurrentUser();
                if (current == null) {
                    sendResult(id, result(false, null, "login_required")); return;
                }
                current.getIdToken(true).addOnCompleteListener(this, refreshed -> {
                    if (!refreshed.isSuccessful() || refreshed.getResult() == null
                        || refreshed.getResult().getToken() == null) {
                        sendResult(id, result(false, null, "login_required")); return;
                    }
                    ExecutorService retryQueue = isRealtimeVoiceRoute(path) ? voiceIo : io;
                    retryQueue.execute(() -> stageHttp(id, method, path, body,
                        refreshed.getResult().getToken(), true));
                });
            } else {
                sendResult(id, result(false, null,
                    payload.optString("error", "http_" + status)));
            }
        } catch (Exception error) {
            sendResult(id, result(false,null,safe(error)));
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    @Override protected void onResume() {
        super.onResume();
        if (globalWinnerTicker != null) globalWinnerTicker.start();
    }

    @Override protected void onPause() {
        if (globalWinnerTicker != null) globalWinnerTicker.stop();
        super.onPause();
    }

    @Override protected void onDestroy() {
        if (globalWinnerTicker != null) {
            globalWinnerTicker.destroy();
            globalWinnerTicker = null;
        }
        if (roomGameDialog!=null){roomGameDialog.dismiss();roomGameDialog=null;}
        if (dailyTaskBanner != null) dailyTaskBanner.destroy();
        if (playBilling != null) { playBilling.close(); playBilling = null; }
        if (googlePending) expireGoogleSignIn(googleAttempt);
        stopRoomAudio();
        if (unregisterModernBack != null) {
            unregisterModernBack.run();
            unregisterModernBack = null;
        }
        if (pendingMic != null) { pendingMic.deny(); pendingMic = null; }
        pendingNotificationRequestId = null;
        if (browser != null) {
            browser.removeJavascriptInterface("SharikaNative");
            browser.destroy();
            browser = null;
        }
        io.shutdownNow();
        voiceIo.shutdownNow();
        super.onDestroy();
    }
}
