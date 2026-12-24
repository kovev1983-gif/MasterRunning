package ru.vergin42.sport;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebChromeClient;
import android.webkit.ValueCallback;
import android.webkit.GeolocationPermissions;
import android.Manifest;
import android.content.pm.PackageManager;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Collections;

public final class MainActivity extends Activity {
    private static final String DEMO = "https://demo.virgin42.invalid/";
    private volatile Uri service = Uri.parse(BuildConfig.APP_URL);
    // Keep the verified legacy origin usable for one propagation window only.
    // This does not relax TLS validation. Each new activity tries the canonical origin first.
    private static final long DNS_FALLBACK_END = 1797724800000L; // 2026-12-20T00:00Z
    private LinearLayout root;
    private WebView web;
    private final Handler startupHandler = new Handler(Looper.getMainLooper());
    private static final long[] STARTUP_TIMEOUTS = {25000,35000,50000,65000};
    private static final long[] STARTUP_DELAYS = {1200,3000,6000};
    private int startupAttempt = 1;
    private boolean startupFailed;
    private LinearLayout startupOverlay;
    private TextView startupStatus, startupCounter;
    private static final boolean PREVIEW = "preview".equals(BuildConfig.BUILD_TYPE);
    private boolean demo;
    private final WorkoutFiles workouts = new WorkoutFiles();
    private AppUpdates updates;
    private final HealthConnection phoneHealth = new HealthConnection(this);

    void healthStatus(String data) {
        if (isHealthPage()) web.evaluateJavascript("window.virgin42HealthStatus="+data+
            ";window.dispatchEvent(new Event('virgin42-health-status'))",null);
    }

    private void healthVisible() {
        if (isHealthPage()) phoneHealth.onVisible();
    }

    private WatchBroadcast broadcast;
    private GarminLink garmin;
    private final RunTrackingBridge track = new RunTrackingBridge(this);
    private static final java.util.Set<String> RACE_SITES = new java.util.HashSet<>(java.util.Arrays.asList("5verst.ru","aprilrun5km.runc.run","bearrace.ru","begoplan.ru","begy.app","blizkotrail.ru","city-trail.ru","colorrun5km.runc.run","dab-running.ru","dtrail.ru","ea-m.org","events.topliga.ru","fastdogxc.runc.run","foxhillxc.runc.run","gagarinrun.ru","gardenring.runc.run","goldenultra.ru","grom.family","grom.place","heroleague.ru","k-run.ru","marathonec.ru","moscowhalf.ru","moscowhalf.runc.run","moscowmarathon.runc.run","newyear.sport.mos.ru","nightrun10km.runc.run","openskysport.ru","orgeo.ru","pacetrack.ru","probeg.org","racelist.ru","racetime.online","reg.place","reg.russiarunning.com","reg.topliga.ru","runc.run","runfest.runc.run","runspirit.ru","rusathletics.info","scrc.runc.run","ski66.ru","spacemarathon.ru","speedrace.runc.run","sportpautina.ru","sportsauce.ru","steelcharacter.ru","taigatrail.run","topliga.ru","toplist.run","ultras.goldenultra.ru","wildtrail.ru","www.begisveterkom.ru","www.bim-marathon.ru","www.probike.info","www.ski66.ru","www.springrun.ru","zabeg2030.ru"));
    boolean isHealthPage(){return !isFinishing()&&!isDestroyed()&&trustedPage(web);}
    void healthResult(org.json.JSONObject message){if(isHealthPage())web.evaluateJavascript("window.dispatchEvent(new CustomEvent('virgin42-health',{detail:"+message.toString()+"}))",null);}
    private String gpsOrigin;
    private GeolocationPermissions.Callback gpsCallback;

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        updates=new AppUpdates(this);
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.rgb(18,32,76));
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((v,insets) -> {
                android.graphics.Insets b = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime() | WindowInsets.Type.displayCutout());
                v.setPadding(b.left,b.top,b.right,b.bottom);
                return insets;
            });
        } else { root.setFitsSystemWindows(true); }
        setContentView(root);
        if (PREVIEW) { load(true); return; }
        if (saved != null) workouts.restore(saved.getString("sharedFit"));
        workouts.receive(getIntent());
        load(workouts.pending() == null && saved != null && saved.getBoolean("demo"));
    }
    private boolean allowed(Uri uri) {
        if(demo) return "https".equals(uri.getScheme()) && "demo.virgin42.invalid".equals(uri.getAuthority());
        return service.getScheme().equals(uri.getScheme()) && service.getAuthority().equals(uri.getAuthority()) && uri.getPath()!=null && uri.getPath().startsWith(service.getPath());
    }
    private boolean moveCheck(WebResourceRequest request) {
        return !demo && "master-running.com".equals(service.getAuthority())
            && request.isForMainFrame() && "GET".equals(request.getMethod())
            && request.getUrl().toString().matches("https://vergin42\\.ru/api/auth/move/check\\?k=[a-zA-Z0-9_-]{43}");
    }
    private String invite(Intent i){
        if(i==null||!Intent.ACTION_VIEW.equals(i.getAction())||i.getData()==null)return null;
        Uri u=i.getData();String p=u.getPath();if(p==null)return null;
        if("app".equals(u.getScheme())&&("join".equals(u.getAuthority())||"event".equals(u.getAuthority())||"contest".equals(u.getAuthority())))p="/"+u.getAuthority()+p;
        else if(!"https".equals(u.getScheme())||(!"vergin42.ru".equals(u.getAuthority())&&!"master-running.com".equals(u.getAuthority())))return null;
        if("https".equals(u.getScheme())&&"/".equals(p)&&"1".equals(u.getQueryParameter("notices")))return service.toString()+"?notices=1";
        if ("https".equals(u.getScheme()) && "/app/open".equals(p)) {
            return "health-connect".equals(u.getQueryParameter("connections"))
                ? service.toString()+"?connections=health-connect" : service.toString();
        }
        if(!p.matches("/(join|event|contest)/[A-Za-z0-9_-]{10,96}/?"))return null;return service.toString()+p.substring(1);
    }
    private android.speech.tts.TextToSpeech runTts;
    private boolean runVoiceEnabled=false,runVoiceReady=false;
    private long lastRunVoice=0;
    private void voiceState(String msg){if(isHealthPage()) web.evaluateJavascript("window.dispatchEvent(new CustomEvent('virgin42-voice',{detail:"+org.json.JSONObject.quote(msg)+"}))",null);}
    private void sayRun(String v,boolean gesture){
        if("stop".equals(v)){runVoiceEnabled=false;if(runTts!=null)runTts.stop();return;}
        if("enable".equals(v)){if(!gesture)return;runVoiceEnabled=true;if(runTts==null){runTts=new android.speech.tts.TextToSpeech(this,status->runOnUiThread(()->{
            if(runTts==null)return;runVoiceReady=status==android.speech.tts.TextToSpeech.SUCCESS&&runTts.setLanguage(MasterLanguage.voice())>=0;
            if(runVoiceReady&&runVoiceEnabled){runTts.speak(MasterLanguage.text("Голосовые подсказки включены", "Voice cues on"),android.speech.tts.TextToSpeech.QUEUE_FLUSH,null,"v42-enable");}else if(!runVoiceReady){voiceState(MasterLanguage.text("В настройках синтеза речи Android нужен русский голос.", "Install an English voice in Android text-to-speech settings."));}
        }));}else if(runVoiceReady)runTts.speak(MasterLanguage.text("Голосовые подсказки включены", "Voice cues on"),android.speech.tts.TextToSpeech.QUEUE_FLUSH,null,"v42-enable");else voiceState(MasterLanguage.text("Русский голос недоступен.", "English voice unavailable."));return;}
        if(runVoiceEnabled&&runVoiceReady&&hasWindowFocus()&&v.startsWith("say ")&&v.length()<=240&&android.os.SystemClock.elapsedRealtime()-lastRunVoice>650){lastRunVoice=android.os.SystemClock.elapsedRealtime();runTts.speak(v.substring(4),android.speech.tts.TextToSpeech.QUEUE_FLUSH,null,"v42-run");}
    }
    private void clear() {
        startupHandler.removeCallbacksAndMessages(null);
        startupOverlay=null;startupStatus=null;startupCounter=null;
        track.close();
        runVoiceEnabled=false;if(runTts!=null)runTts.stop();
        if(gpsCallback!=null){gpsCallback.invoke(gpsOrigin,false,false);gpsCallback=null;}
        workouts.cancel();
        root.removeAllViews();
        if(web != null){web.stopLoading();web.destroy();web=null;}
    }
    private Button action(String label, Runnable run){
        Button b=new Button(this);b.setText(label);b.setAllCaps(false);b.setOnClickListener(v->run.run());return b;
    }
    private int dp(float value){return Math.round(value*getResources().getDisplayMetrics().density);}
    private TextView startupText(String value,int size,int color,boolean bold){
        TextView text=new TextView(this);text.setText(value);text.setTextSize(size);text.setTextColor(color);text.setGravity(Gravity.CENTER);
        if(bold)text.setTypeface(Typeface.DEFAULT,Typeface.BOLD);
        return text;
    }
    private LinearLayout startupPanel(boolean animated){
        LinearLayout panel=new LinearLayout(this);panel.setOrientation(LinearLayout.VERTICAL);panel.setGravity(Gravity.CENTER);panel.setPadding(dp(20),dp(30),dp(20),dp(30));
        panel.setBackground(new GradientDrawable(GradientDrawable.Orientation.TR_BL,new int[]{Color.rgb(48,62,153),Color.rgb(18,32,76)}));
        panel.addView(new StartupMark(this,animated),new LinearLayout.LayoutParams(dp(100),dp(100)));
        TextView name=startupText("MasterRunning",28,Color.WHITE,true);LinearLayout.LayoutParams nameParams=new LinearLayout.LayoutParams(-1,-2);nameParams.topMargin=dp(14);panel.addView(name,nameParams);
        return panel;
    }
    private void showStartup(FrameLayout frame){
        startupOverlay=startupPanel(true);
        startupStatus=startupText(MasterLanguage.text("Открываем MasterRunning…", "Opening MasterRunning…"),16,Color.rgb(224,231,255),false);
        startupStatus.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        LinearLayout.LayoutParams statusParams=new LinearLayout.LayoutParams(-1,-2);statusParams.topMargin=dp(16);startupOverlay.addView(startupStatus,statusParams);
        startupCounter=startupText("",13,Color.rgb(186,202,244),false);LinearLayout.LayoutParams counterParams=new LinearLayout.LayoutParams(-1,-2);counterParams.topMargin=dp(8);startupOverlay.addView(startupCounter,counterParams);
        frame.addView(startupOverlay,new FrameLayout.LayoutParams(-1,-1));
        updateStartup(startupAttempt);
    }
    private void updateStartup(int attempt){
        if(startupStatus==null||startupCounter==null)return;
        startupStatus.setText(attempt>1?MasterLanguage.text("Повторяем подключение…", "Reconnecting…"):MasterLanguage.text("Открываем MasterRunning…", "Opening MasterRunning…"));
        startupCounter.setText(MasterLanguage.text("Попытка", "Attempt")+" "+attempt+" / "+STARTUP_TIMEOUTS.length);
    }
    private void hideStartup(){
        startupHandler.removeCallbacksAndMessages(null);
        if(startupOverlay!=null && startupOverlay.getParent() instanceof FrameLayout)((FrameLayout)startupOverlay.getParent()).removeView(startupOverlay);
        startupOverlay=null;startupStatus=null;startupCounter=null;
    }
    private void failStartup(WebView view, boolean retryable, boolean useLegacy){
        if(view!=web||startupFailed||startupOverlay==null)return;
        startupFailed=true;
        startupHandler.removeCallbacksAndMessages(null);
        view.post(()->{
            if(view!=web||isFinishing()||isDestroyed())return;
            view.stopLoading();
            if(!retryable||startupAttempt>=STARTUP_TIMEOUTS.length){connectionScreen();return;}
            if(useLegacy)service=Uri.parse("https://vergin42.ru/");
            final int next=startupAttempt+1;
            updateStartup(next);
            startupHandler.postDelayed(()->{
                if(view==web&&!isFinishing()&&!isDestroyed()){startupAttempt=next;loadAttempt(false);}
            },STARTUP_DELAYS[startupAttempt-1]);
        });
    }
    private void load(boolean useDemo) {
        startupAttempt=1;
        loadAttempt(useDemo);
    }
    private void loadAttempt(boolean useDemo) {
        clear(); demo=useDemo;
        startupFailed=false;
        if(demo && !PREVIEW)root.addView(action(MasterLanguage.text("К аккаунту MasterRunning", "Go to MasterRunning account"),()->load(false)));
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        web=new WebView(this);
        FrameLayout frame=new FrameLayout(this);root.addView(frame,new LinearLayout.LayoutParams(-1,0,1));
        frame.addView(web,new FrameLayout.LayoutParams(-1,-1));
        if(!demo)showStartup(frame);
        WebSettings settings=web.getSettings();
        settings.setJavaScriptEnabled(true);settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setUserAgentString(settings.getUserAgentString()+" Virgin42/"+BuildConfig.VERSION_NAME+" (+https://master-running.com/)");
        settings.setGeolocationEnabled(true);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
        web.setWebChromeClient(new WebChromeClient(){
            @Override public void onGeolocationPermissionsShowPrompt(String origin,GeolocationPermissions.Callback cb) {
                Uri u=Uri.parse(origin);
                if(!trustedPage(web)||!service.getAuthority().equals(u.getAuthority())||!service.getScheme().equals(u.getScheme())){cb.invoke(origin,false,false);return;}
                if(checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED||checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION)==PackageManager.PERMISSION_GRANTED){cb.invoke(origin,true,false);return;}
                if(gpsCallback!=null)gpsCallback.invoke(gpsOrigin,false,false);
                gpsOrigin=origin;gpsCallback=cb;requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION},43);
            }
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (!trustedPage(view)) { callback.onReceiveValue(null); return true; }
                boolean imageOnly=false;
                for(String type:params.getAcceptTypes()) if(type.contains("image/jpeg"))imageOnly=true;
                return workouts.pick(MainActivity.this, view, callback,imageOnly);
            }
        });
        String target=invite(getIntent());
        String startup=demo?DEMO:target==null?service.toString():target;
        web.setWebViewClient(new WebViewClient(){
            private boolean committed;
            @Override public void onPageCommitVisible(WebView view, String url) {
                // Don't wait for all map, image or font requests to finish.
                if (!startupFailed && trustedPage(view)) { committed = true; hideStartup(); healthVisible(); }
            }
            @Override public void onPageFinished(WebView view, String url) {
                if (!startupFailed && trustedPage(view)){workouts.signal(view);track.attach(view,service);view.evaluateJavascript("window.virgin42NativeVoice=true;window.masterRunningLanguage=true;document.documentElement.lang",this::syncLanguage);healthVisible(); }
            }
            private void syncLanguage(String value) {
                if (!trustedPage(web)) return;
                if (MasterLanguage.select(value) && runTts != null) runVoiceReady = runTts.setLanguage(MasterLanguage.voice()) >= 0;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest r){
                Uri u=r.getUrl();
                if (trustedPage(view) && r.isForMainFrame() && allowed(u) && u.getQueryParameter("nativeLanguage") != null) {
                    syncLanguage(u.getQueryParameter("nativeLanguage"));
                    return true;
                }
                if(trustedPage(view)&&r.isForMainFrame()&&allowed(u)&&u.getQueryParameter("runVoice")!=null){sayRun(u.getQueryParameter("runVoice"),r.hasGesture());return true;}
                if(trustedPage(view)&&r.isForMainFrame()&&allowed(u)&&"1".equals(u.getQueryParameter("nativeUpdate"))){updates.check(true);return true;}
                if (r.isForMainFrame() && trustedPage(view) && allowed(u) && u.getQueryParameter("nativeHealthSync") != null) {
                    if (r.hasGesture()) phoneHealth.action(u);
                    return true;
                }
                if (r.isForMainFrame() && r.hasGesture() && trustedPage(view) && allowed(u) && u.getQueryParameter("nativeHealth") != null) {
                    String nonce = u.getQueryParameter("nativeHealth");
                    if (nonce.matches("[a-f0-9-]{36}")) phoneHealth.pick(nonce);
                    return true;
                }
                if(!demo&&r.isForMainFrame()&&r.hasGesture()&&trustedPage(view)&&allowed(u)&&u.getQueryParameter("deviceAlerts")!=null){AlertJob.settings(MainActivity.this);return true;}
                if(!demo&&r.isForMainFrame()&&r.hasGesture()&&trustedPage(view)&&allowed(u)&&u.getQueryParameter("garminLink")!=null){String n=u.getQueryParameter("garminLink");if(n.matches("[a-f0-9-]{36}")){if(garmin==null)garmin=new GarminLink(MainActivity.this);garmin.open(n);}return true;}
                if(r.isForMainFrame()&&r.hasGesture()&&trustedPage(view)&&allowed(u)&&"1".equals(u.getQueryParameter("watchBroadcast"))){if(broadcast==null)broadcast=new WatchBroadcast(MainActivity.this);broadcast.begin();return true;}
                boolean connect=allowed(u)&&"1".equals(u.getQueryParameter("externalSync"));
                boolean outside="https".equals(u.getScheme())&&(u.getHost()!=null&&(u.getHost().equals("coros.com")||u.getHost().endsWith(".coros.com")||(u.getHost().equals("yandex.ru")||u.getHost().equals("2gis.ru")||u.getHost().equals("www.openstreetmap.org")||u.getHost().equals("www.strava.com")||u.getHost().equals("runc.run")||u.getHost().endsWith(".runc.run")||u.getHost().equals("goldenringrun.ru"))));
                boolean raceSite=r.hasGesture()&&"https".equals(u.getScheme())&&u.getUserInfo()==null&&(u.getPort()==-1||u.getPort()==443)&&RACE_SITES.contains(u.getHost());
                if(trustedPage(view)&&r.isForMainFrame()&&(connect||outside||raceSite)){
                    try{startActivity(new Intent(Intent.ACTION_VIEW,u));}catch(android.content.ActivityNotFoundException ignored){}
                    return true;
                }return !allowed(u) && !moveCheck(r);
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest r){
                Uri uri=r.getUrl();
                if(!demo && !r.isForMainFrame() && "https".equals(uri.getScheme()) && "tile.openstreetmap.org".equals(uri.getAuthority()) && uri.getPath()!=null && uri.getPath().matches("/[0-9]{1,2}/[0-9]+/[0-9]+\\.png"))return null;
                if(!demo&&!r.isForMainFrame()&&"https".equals(uri.getScheme())&&"gibs.earthdata.nasa.gov".equals(uri.getAuthority())&&uri.getPath()!=null&&uri.getPath().matches("/wmts/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/[0-8]/[0-9]+/[0-9]+\\.jpeg"))return null;
                if(moveCheck(r))return null;
                if(!allowed(uri))return unavailable();
                if(!"demo.virgin42.invalid".equals(uri.getAuthority()))return null;
                String p=uri.getPath();
                if("/".equals(p))p="/index.html";
                if(p==null || !(p.equals("/index.html") || p.equals("/favicon.svg") || p.equals("/favicon-winter.svg") || p.equals("/v42-winter.png") || p.matches("/stickers/v1/winter-0[1-4]\\.webp") || p.matches("/assets/[A-Za-z0-9_.-]+\\.(m?js|css|woff2|png)")))return unavailable();
                try{
                    InputStream stream=getAssets().open(p.substring(1));
                    String mime=(p.endsWith(".js")||p.endsWith(".mjs"))?"text/javascript":p.endsWith(".css")?"text/css":p.endsWith(".svg")?"image/svg+xml":p.endsWith(".woff2")?"font/woff2":p.endsWith(".png")?"image/png":p.endsWith(".webp")?"image/webp":"text/html";
                    return new WebResourceResponse(mime,"UTF-8",stream);
                }catch(IOException e){return unavailable();}
            }
            @Override public void onReceivedError(WebView view,WebResourceRequest request,WebResourceError error){
                if (!request.isForMainFrame() || view != web || demo) return;
                int code = error.getErrorCode();
                boolean networkError = code == ERROR_HOST_LOOKUP || code == ERROR_CONNECT
                    || code == ERROR_TIMEOUT || code == ERROR_FAILED_SSL_HANDSHAKE || code == ERROR_IO || code == ERROR_UNKNOWN;
                boolean useLegacy = networkError && !committed && startup.equals(request.getUrl().toString())
                    && "https://master-running.com/".equals(service.toString())
                    && System.currentTimeMillis() < DNS_FALLBACK_END;
                if (!committed) failStartup(view,networkError,useLegacy);
                else view.post(()->{if(view==web)connectionScreen();});
            }
            @Override public void onReceivedHttpError(WebView view,WebResourceRequest request,WebResourceResponse response){
                int status=response.getStatusCode();
                if(!request.isForMainFrame()||status<400||view!=web||demo)return;
                if(!committed)failStartup(view,status==408||status==429||status>=500,false);
                else view.post(()->{if(view==web)connectionScreen();});
            }
        });
        if(!demo){WebView opening=web;startupHandler.postDelayed(()->failStartup(opening,true,false),STARTUP_TIMEOUTS[startupAttempt-1]);}
        web.loadUrl(startup);
    }
    private WebResourceResponse unavailable(){return new WebResourceResponse("text/plain","UTF-8",404,"Not Found",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));}
    private void connectionScreen(){
        clear();LinearLayout panel=startupPanel(false);root.addView(panel,new LinearLayout.LayoutParams(-1,-1));
        TextView title=startupText(MasterLanguage.text("Не удалось подключиться", "Couldn’t connect"),18,Color.rgb(224,231,255),true);LinearLayout.LayoutParams titleParams=new LinearLayout.LayoutParams(-1,-2);titleParams.topMargin=dp(16);panel.addView(title,titleParams);
        TextView hint=startupText(BuildConfig.DEBUG?MasterLanguage.text("Проверь локальное соединение по USB.", "Check the local USB connection."):MasterLanguage.text("Проверь интернет и повтори попытку.", "Check your internet connection and try again."),14,Color.rgb(186,202,244),false);
        LinearLayout.LayoutParams hintParams=new LinearLayout.LayoutParams(-1,-2);hintParams.topMargin=dp(8);panel.addView(hint,hintParams);
        panel.addView(action(MasterLanguage.text("Повторить подключение", "Retry connection"),()->{service=Uri.parse(BuildConfig.APP_URL);load(false); }));
        panel.addView(action(MasterLanguage.text("Открыть демонстрацию", "Open demo"),()->load(true)));
    }
    @Override public void onBackPressed(){
        if(web==null){super.onBackPressed();return;}
        web.evaluateJavascript("(function(){var d=document.querySelector('dialog[open]');if(d){d.dispatchEvent(new Event('cancel',{cancelable:true}));return true}var n=document.querySelector('nav [aria-current=page]');if(n&&n.dataset.page!=='home'){document.querySelector('nav [data-page=home]')?.click();return true}return false})()",answer->{
            if(!"true".equals(answer)){if(PREVIEW)finish();else if(demo)load(false);else if(web!=null&&web.canGoBack())web.goBack();else finish();}
        });
    }
    private boolean trustedPage(WebView view) {
        return !demo && view != null && view == web && view.getUrl() != null && allowed(Uri.parse(view.getUrl()));
    }
    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (PREVIEW) return;
        setIntent(intent);
        String target=invite(intent);if(target!=null){if(demo||web==null||startupOverlay!=null)load(false);else web.loadUrl(target);return;}
        workouts.receive(intent);
        if (workouts.pending() == null) return;
        if (trustedPage(web)) workouts.signal(web);
        else load(false);
    }
    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == WorkoutFiles.PICK) workouts.selected(this, trustedPage(web) ? web : null, result, data);
        phoneHealth.activityResult(request,result,data);
        if (request == AppUpdates.OPTIONS) updates.afterSettings();
    }
    @Override public void onRequestPermissionsResult(int request,String[] permissions,int[] results){
        super.onRequestPermissionsResult(request,permissions,results);
        if(request==74)track.granted();
        phoneHealth.permissionResult(request);
        if(request==WatchBroadcast.PERMISSION&&broadcast!=null&&isHealthPage())broadcast.permitted(results);
        if(request==AlertJob.PERMISSION&&isHealthPage())AlertJob.permitted(this);
        if(request==43&&gpsCallback!=null){gpsCallback.invoke(gpsOrigin,trustedPage(web)&&(checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED||checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION)==PackageManager.PERMISSION_GRANTED),false);gpsCallback=null;}
    }
    @Override protected void onSaveInstanceState(Bundle out){super.onSaveInstanceState(out);out.putBoolean("demo",demo);out.putString("sharedFit",workouts.pending());}
    @Override protected void onPause(){super.onPause();CookieManager.getInstance().flush();}
    @Override protected void onResume(){super.onResume();if(updates!=null&&!demo)updates.check(false);if(web==null&&!demo&&startupFailed){service=Uri.parse(BuildConfig.APP_URL);load(false);}healthVisible();}
    @Override protected void onStop(){super.onStop();if(broadcast!=null)broadcast.close();}
    @Override protected void onDestroy(){phoneHealth.close();if(garmin!=null)garmin.close();if(broadcast!=null)broadcast.close();clear();if(runTts!=null){runTts.shutdown();runTts=null;}if(updates!=null)updates.close();super.onDestroy();}
}
