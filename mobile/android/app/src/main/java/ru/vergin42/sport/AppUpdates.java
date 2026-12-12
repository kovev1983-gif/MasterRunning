package ru.vergin42.sport;
import android.app.*;
import android.content.*;
import android.content.pm.*;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.widget.Toast;
import org.json.JSONObject;
import java.net.*;
import java.io.*;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.concurrent.*;

final class AppUpdates {
    static final int OPTIONS=44;
    private final Activity app;
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private boolean busy=false;
    private long last=0;
    private JSONObject waiting;
    AppUpdates(Activity app){this.app=app;}
    private boolean live(){return !app.isFinishing()&&!app.isDestroyed();}
    private void toast(String s){if(live())Toast.makeText(app,s,Toast.LENGTH_LONG).show();}
    private static HttpURLConnection get(String name)throws Exception{
        URL url=new URL(new URL(BuildConfig.APP_URL),"download/"+name);
        HttpURLConnection c=(HttpURLConnection)url.openConnection();c.setInstanceFollowRedirects(false);c.setConnectTimeout(10000);c.setReadTimeout(18000);
        if(c.getResponseCode()!=200){c.disconnect();throw new IOException("not published");}return c;
    }
    private static long version(PackageInfo p){return Build.VERSION.SDK_INT>=28?p.getLongVersionCode():p.versionCode;}
    private static String hex(byte[] bytes){StringBuilder s=new StringBuilder();for(byte b:bytes)s.append(String.format(java.util.Locale.ROOT,"%02x",b&255));return s.toString();}
    private JSONObject manifest()throws Exception{
        HttpURLConnection c=get("updates.json");try(InputStream in=c.getInputStream();ByteArrayOutputStream buf=new ByteArrayOutputStream()){
            byte[] b=new byte[2048];int n;while((n=in.read(b))!=-1){if(buf.size()+n>16384)throw new IOException();buf.write(b,0,n);}
            JSONObject r=new JSONObject(buf.toString("UTF-8"));int build=r.getInt("build");long size=r.getLong("bytes");String h=r.getString("sha256");
            if(!app.getPackageName().equals(r.getString("packageId"))||build<=0||size<1||size>128*1024*1024||!h.matches("[a-f0-9]{64}")||!r.getString("file").equals("Virgin42-"+build+"-"+h.substring(0,12)+".apk")||!r.getString("version").matches("[0-9]+(\\.[0-9]+){1,3}"))throw new IOException();
            return r;
        }finally{c.disconnect();}
    }
    void check(boolean manual){
        if(!live()||busy)return;long now=System.currentTimeMillis();if(!manual&&now-last<300000)return;
        last=now;busy=true;
        worker.execute(()->{try{JSONObject r=manifest();long installed=version(app.getPackageManager().getPackageInfo(app.getPackageName(),0));
            app.runOnUiThread(()->{busy=false;if(!live())return;if(r.optInt("build")<=installed){if(manual)toast(MasterLanguage.text("Установлена последняя версия MasterRunning", "You have the latest version of MasterRunning"));return;}
                String skip="later-"+r.optInt("build");if(!manual&&app.getSharedPreferences("updates",0).getLong(skip,0)>System.currentTimeMillis())return;
                Runnable later=()->app.getSharedPreferences("updates",0).edit().putLong(skip,System.currentTimeMillis()+86400000L).apply();
                AlertDialog d=new AlertDialog.Builder(app).setTitle(MasterLanguage.text("Обновить MasterRunning?", "Update MasterRunning?")).setMessage(MasterLanguage.text("Версия ", "Version ")+r.optString("version")+"\n\n"+MasterLanguage.text(r.optString("notes"), r.optString("notesEn", r.optString("notes")))+MasterLanguage.text("\n\nТренировки и вход в аккаунт сохранятся.", "\n\nYou’ll stay signed in and keep your workouts."))
                    .setPositiveButton(MasterLanguage.text("Обновить", "Update"),(a,b)->begin(r)).setNegativeButton(MasterLanguage.text("Позже", "Later"),(a,b)->later.run()).create();d.setOnCancelListener(v->later.run());d.show();
            });}catch(Exception e){app.runOnUiThread(()->{busy=false;if(manual)toast(MasterLanguage.text("Не удалось проверить обновления. Попробуй позже.", "Couldn’t check for updates. Try again later."));});}});
    }
    private void begin(JSONObject release){
        if(!app.getPackageManager().canRequestPackageInstalls()){
            waiting=release;
            try{app.startActivityForResult(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+app.getPackageName())),OPTIONS);}
            catch(ActivityNotFoundException e){waiting=null;toast(MasterLanguage.text("Установка обновлений недоступна", "Updates unavailable"));}return;
        }
        if(busy)return;busy=true;toast(MasterLanguage.text("Загружаем и проверяем обновление…", "Downloading and verifying the update…"));
        worker.execute(()->{File tmp=new File(app.getCacheDir(),"virgin42-update.part");try{
            long expected=release.getLong("bytes");MessageDigest md=MessageDigest.getInstance("SHA-256");HttpURLConnection c=get(release.getString("file"));
            try(InputStream in=c.getInputStream();OutputStream out=new FileOutputStream(tmp)){byte[] buf=new byte[32768];long sum=0;int n;
                while((n=in.read(buf))!=-1){sum+=n;if(sum>expected)throw new IOException();out.write(buf,0,n);md.update(buf,0,n);}
                if(sum!=expected||!hex(md.digest()).equals(release.getString("sha256")))throw new IOException();
            }finally{c.disconnect();}
            PackageManager pm=app.getPackageManager();PackageInfo installed=pm.getPackageInfo(app.getPackageName(),PackageManager.GET_SIGNATURES),next=pm.getPackageArchiveInfo(tmp.getAbsolutePath(),PackageManager.GET_SIGNATURES);
            if(next==null||!installed.packageName.equals(next.packageName)||version(next)!=release.getInt("build")||version(next)<=version(installed)||installed.signatures==null||installed.signatures.length==0||!Arrays.equals(installed.signatures,next.signatures))throw new IOException();
            File target=new File(app.getCacheDir(),"virgin42-update.apk");if(!tmp.renameTo(target))throw new IOException();
            app.runOnUiThread(()->{busy=false;if(!live())return;Uri u=Uri.parse("content://"+app.getPackageName()+".updates/update.apk");
                Intent install=new Intent(Intent.ACTION_VIEW).setDataAndType(u,"application/vnd.android.package-archive").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                try{app.startActivity(install);}catch(ActivityNotFoundException e){toast(MasterLanguage.text("Не найден системный установщик Android", "Android package installer not found"));}});
        }catch(Exception e){tmp.delete();app.runOnUiThread(()->{busy=false;toast(MasterLanguage.text("Не удалось загрузить или проверить обновление. Текущая версия сохранена.", "Couldn’t download or verify the update. Your current version is unchanged."));});}});
    }
    void afterSettings(){JSONObject r=waiting;waiting=null;if(r!=null&&app.getPackageManager().canRequestPackageInstalls())begin(r);else toast(MasterLanguage.text("Установку можно включить позже в настройках телефона", "You can allow installation later in phone settings"));}
    void close(){worker.shutdownNow();}
}
