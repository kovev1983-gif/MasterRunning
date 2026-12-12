package ru.vergin42.sport;

import android.app.*;
import android.content.*;
import android.location.*;
import android.os.*;
import android.util.AtomicFile;
import org.json.*;
import java.io.*;
import java.nio.charset.StandardCharsets;

/** A workout exists only after an explicit start. Draft files stay in private app storage. */
public final class RunTrackingService extends Service implements LocationListener {
    static final String STOP="ru.vergin42.sport.STOP_WORKOUT";
    static final int NOTICE=4218;
    static String active=null,starting=null;
    static RunTrackingService instance;
    private JSONObject run;
    private LocationManager locations;
    private long lastWrite;
    private static AtomicFile file(Context c,String token){if(token==null||!token.matches("[a-f0-9]{32}"))throw new IllegalArgumentException();return new AtomicFile(new File(c.getFilesDir(),"run-"+token+".json"));}
    private static JSONObject read(Context c,String k){try{return new JSONObject(new String(file(c,k).readFully(),StandardCharsets.UTF_8));}catch(FileNotFoundException missing){return null;}catch(Exception problem){throw new IllegalStateException(MasterLanguage.text("Черновик GPS недоступен", "GPS draft unavailable"),problem);}}
    private static void write(Context c,String k,JSONObject d)throws IOException{
        AtomicFile f=file(c,k);FileOutputStream out=null;try{out=f.startWrite();out.write(d.toString().getBytes(StandardCharsets.UTF_8));f.finishWrite(out);}catch(IOException e){if(out!=null)f.failWrite(out);throw e;}
    }
    static JSONObject state(Context c,String k,long known)throws Exception{
        JSONObject d=active!=null&&active.equals(k)&&instance!=null?instance.run:read(c,k);
        if(d==null)return new JSONObject().put("state",k.equals(starting)?"starting":"idle");
        if(!k.equals(active)&&d.optBoolean("running")){d.put("running",false);write(c,k,d);}
        String st=d.optBoolean("running")?"running":"stopped";long rev=d.getLong("rev");
        JSONObject s=new JSONObject().put("state",st).put("rev",rev).put("start",d.getLong("start")).put("end",d.getLong("end")).put("distance",d.getDouble("distance"));
        if(rev!=known)s.put("points",d.getJSONArray("points"));return s;
    }
    static boolean available(Context c,String k){return active==null&&starting==null&&read(c,k)==null;}
    static void drop(Context c,String k){if(!k.equals(active)&&!k.equals(starting))file(c,k).delete();}
    static void finish(Context c,String k){if(k.equals(active)&&instance!=null)instance.end();}
    private Notification notification(){
        NotificationManager nm=getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel("run-gps",MasterLanguage.text("Запись пробежки", "Run recording"),NotificationManager.IMPORTANCE_LOW));
        Intent open=new Intent(this,MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP|Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent view=PendingIntent.getActivity(this,19,open,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
        PendingIntent stop=PendingIntent.getService(this,20,new Intent(this,RunTrackingService.class).setAction(STOP),PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Builder(this,"run-gps").setSmallIcon(R.drawable.mr_notification).setContentTitle(MasterLanguage.text("MasterRunning · идёт запись GPS", "MasterRunning · GPS recording")).setContentText(MasterLanguage.text("После остановки пробежку можно сохранить на карте.", "After you stop, save your run on the map.")).setContentIntent(view).setVisibility(Notification.VISIBILITY_PRIVATE).setOnlyAlertOnce(true).setOngoing(true).addAction(android.R.drawable.ic_media_pause,MasterLanguage.text("Завершить", "Finish"),stop).build();
    }
    @Override public int onStartCommand(Intent i,int flags,int id){
        if(i==null||STOP.equals(i.getAction())){end();return START_NOT_STICKY;}
        String k=i.getStringExtra("token");
        try{
            if(active!=null||k==null||!k.equals(starting)){if(active==null)stopSelf();return START_NOT_STICKY;}
            startForeground(NOTICE,notification());
            if(read(this,k)!=null)throw new IllegalStateException();
            long now=System.currentTimeMillis()/1000;
            run=new JSONObject().put("start",now).put("end",now).put("distance",0d).put("points",new JSONArray()).put("rev",1).put("running",true);
            active=k;instance=this;starting=null;write(this,k,run);locations=getSystemService(LocationManager.class);
            if(!locations.isProviderEnabled(LocationManager.GPS_PROVIDER))throw new IllegalStateException();
            locations.requestLocationUpdates(LocationManager.GPS_PROVIDER,2000,0f,this,Looper.getMainLooper());
        }catch(Exception e){end();}
        return START_NOT_STICKY;
    }
    @Override public void onLocationChanged(Location l){
        if(run==null||active==null||!l.hasAccuracy()||l.getAccuracy()>60||SystemClock.elapsedRealtimeNanos()-l.getElapsedRealtimeNanos()>15000000000L)return;
        try{long t=l.getTime()/1000,now=System.currentTimeMillis()/1000;double lat=l.getLatitude(),lon=l.getLongitude();if(t<run.getLong("start")||t>now+3||!Double.isFinite(lat)||!Double.isFinite(lon))return;
            JSONArray pts=run.getJSONArray("points");double total=run.getDouble("distance");
            if(pts.length()>0){JSONArray p=pts.getJSONArray(pts.length()-1);long dt=t-p.getLong(2);if(dt<=0)return;float[] metres=new float[1];Location.distanceBetween(p.getDouble(0),p.getDouble(1),lat,lon,metres);if(metres[0]<4||metres[0]>Math.max(55,dt*22))return;total+=metres[0];}
            if(pts.length()>=4096){JSONArray shortPts=new JSONArray();for(int n=0;n<pts.length();n+=2)shortPts.put(pts.get(n));shortPts.put(pts.get(pts.length()-1));pts=shortPts;run.put("points",pts);}
            pts.put(new JSONArray().put(lat).put(lon).put(t).put(total));run.put("distance",total).put("end",t).put("rev",run.getLong("rev")+1);
            if(SystemClock.elapsedRealtime()-lastWrite>=4000||pts.length()<3){write(this,active,run);lastWrite=SystemClock.elapsedRealtime();}
        }catch(Exception e){end();}
    }
    private void end(){if(locations!=null){try{locations.removeUpdates(this);}catch(Exception ignored){}locations=null;}
        if(run!=null&&active!=null)try{run.put("running",false).put("end",Math.max(System.currentTimeMillis()/1000,run.getLong("end"))).put("rev",run.getLong("rev")+1);write(this,active,run);}catch(Exception ignored){}
        starting=null;active=null;instance=null;run=null;stopForeground(STOP_FOREGROUND_REMOVE);stopSelf();
    }
    @Override public void onDestroy(){if(instance==this)end();super.onDestroy();}
    @Override public IBinder onBind(Intent i){return null;}
    @Override public void onStatusChanged(String p,int status,Bundle b){}
    @Override public void onProviderEnabled(String p){}
    @Override public void onProviderDisabled(String p){}
}
