package ru.vergin42.sport;

import android.Manifest;
import android.app.AlertDialog;
import android.content.*;
import android.content.pm.PackageManager;
import android.location.LocationManager;
import android.net.Uri;
import android.os.Build;
import android.webkit.*;
import org.json.*;

final class RunTrackingBridge {
    private final MainActivity activity;
    private WebMessagePort port;
    private JSONObject pending;
    RunTrackingBridge(MainActivity a){activity=a;}
    void close(){pending=null;if(port!=null){port.close();port=null;}}
    void attach(WebView view,Uri origin){
        close();WebMessagePort[] pair=view.createWebMessageChannel();port=pair[0];
        port.setWebMessageCallback(new WebMessagePort.WebMessageCallback(){@Override public void onMessage(WebMessagePort p,WebMessage msg){
            if(p!=port||!activity.isHealthPage())return;JSONObject req=null;
            try{String raw=msg.getData();if(raw==null||raw.length()>320)return;req=new JSONObject(raw);
                String op=req.getString("op"),k=req.getString("token");if(!k.matches("[a-f0-9]{32}"))return;
                if(op.equals("start")){
                    if(!activity.hasWindowFocus()||pending!=null||!RunTrackingService.available(activity,k))throw new IllegalStateException(MasterLanguage.text("Уже есть запись GPS. Останови её или сохрани черновик.", "A GPS recording already exists. Stop it or save the draft."));
                    pending=req;new AlertDialog.Builder(activity).setTitle(MasterLanguage.text("Записать пробежку?", "Record a run?")).setMessage(MasterLanguage.text("GPS продолжит работать при заблокированном экране. Завершить запись можно на карте или в уведомлении.", "GPS stays on when the screen is locked. Stop recording on the map or in the notification.")).setNegativeButton(MasterLanguage.text("Отмена", "Cancel"),(d,v)->fail(MasterLanguage.text("Запись не начата", "Recording not started"))).setOnCancelListener(d->fail(MasterLanguage.text("Запись не начата", "Recording not started"))).setPositiveButton(MasterLanguage.text("Записать", "Record"),(d,v)->permissions()).show();return;
                }
                if(op.equals("stop"))RunTrackingService.finish(activity,k);
                else if(op.equals("clear"))RunTrackingService.drop(activity,k);
                else if(!op.equals("read"))return;
                reply(req,RunTrackingService.state(activity,k,req.optLong("rev",-1)));
            }catch(Exception e){if(req!=null)error(req,e.getMessage()==null?MasterLanguage.text("Не удалось прочитать запись GPS", "Couldn’t read GPS recording"):e.getMessage());}
        }});
        view.postWebMessage(new WebMessage("virgin42-run-port",new WebMessagePort[]{pair[1]}),Uri.parse(origin.getScheme()+"://"+origin.getAuthority()));
    }
    private void permissions(){
        if(!activity.isHealthPage()||pending==null){fail(MasterLanguage.text("Запись не начата", "Recording not started"));return;}
        java.util.ArrayList<String> required=new java.util.ArrayList<>();
        if(activity.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED){required.add(Manifest.permission.ACCESS_FINE_LOCATION);required.add(Manifest.permission.ACCESS_COARSE_LOCATION);}
        if(Build.VERSION.SDK_INT>=33&&activity.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)required.add(Manifest.permission.POST_NOTIFICATIONS);
        if(!required.isEmpty()){activity.requestPermissions(required.toArray(new String[0]),74);return;}
        granted();
    }
    void granted(){
        if(pending==null)return;
        try{String k=pending.getString("token");
            if(!activity.isHealthPage()||activity.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED){fail(MasterLanguage.text("Для записи разреши точную геопозицию приложения.", "Allow precise location to record runs."));return;}
            if(!activity.getSystemService(android.app.NotificationManager.class).areNotificationsEnabled()){fail(MasterLanguage.text("Включи уведомления MasterRunning, чтобы видеть и остановить запись с экрана блокировки.", "Enable MasterRunning notifications to view and stop recording on the lock screen."));return;}
            if(!activity.getSystemService(LocationManager.class).isProviderEnabled(LocationManager.GPS_PROVIDER)){fail(MasterLanguage.text("Включи геопозицию телефона и попробуй ещё раз.", "Enable location services and try again."));return;}
            if(!RunTrackingService.available(activity,k)){fail(MasterLanguage.text("Уже есть незавершённая запись.", "There’s an unfinished recording."));return;}
            RunTrackingService.starting=k;activity.startForegroundService(new Intent(activity,RunTrackingService.class).putExtra("token",k));
            reply(pending,new JSONObject().put("state","starting"));pending=null;
        }catch(Exception e){RunTrackingService.starting=null;fail(MasterLanguage.text("Не удалось начать запись GPS.", "Couldn’t start GPS recording."));}
    }
    private void fail(String message){if(pending!=null)error(pending,message);pending=null;}
    private void error(JSONObject req,String text){try{reply(req,new JSONObject().put("error",text));}catch(Exception ignored){}}
    private void reply(JSONObject req,JSONObject data){try{if(port!=null&&activity.isHealthPage())port.postMessage(new WebMessage(data.put("id",req.getInt("id")).toString()));}catch(Exception ignored){}}
}
