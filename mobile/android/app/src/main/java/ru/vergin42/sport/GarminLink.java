package ru.vergin42.sport;
import android.app.AlertDialog;
import android.os.Handler;
import android.os.Looper;
import com.garmin.android.connectiq.*;
import java.util.*;
import org.json.*;
final class GarminLink {
 static final String APP="725bdf23-b502-425a-8dbd-5d2243144242";
 final MainActivity host; final Handler handler=new Handler(Looper.getMainLooper()); ConnectIQ sdk; String nonce; AlertDialog panel;
 GarminLink(MainActivity host){this.host=host;}
 void open(String key){close();nonce=key;try{sdk=ConnectIQ.getInstance(host,ConnectIQ.IQConnectType.WIRELESS);sdk.initialize(host,false,new ConnectIQ.ConnectIQListener(){
 public void onSdkReady(){host.runOnUiThread(()->devices(key));} public void onInitializeError(ConnectIQ.IQSdkErrorStatus reason){host.runOnUiThread(()->error(key,MasterLanguage.text("Garmin Connect должен быть установлен и подключён к часам.", "Install Garmin Connect and connect your watch.")));}public void onSdkShutDown(){}
 });handler.postDelayed(()->error(key,MasterLanguage.text("Время ожидания истекло. Проверь Garmin Connect или выбери FIT.", "Timed out. Check Garmin Connect or choose a FIT file.")),120000);}catch(Exception e){error(key,MasterLanguage.text("Не удалось запустить Garmin Connect IQ", "Couldn’t start Garmin Connect IQ"));}}
 void devices(String key){if(!key.equals(nonce)||!host.isHealthPage())return;try{List<IQDevice> ds=sdk.getConnectedDevices();if(ds==null||ds.isEmpty()){error(key,MasterLanguage.text("Нет часов на связи с Garmin Connect", "No watches connected to Garmin Connect"));return;}String[] names=new String[ds.size()];for(int i=0;i<ds.size();i++)names[i]=ds.get(i).getFriendlyName();panel=new AlertDialog.Builder(host).setTitle(MasterLanguage.text("Часы в Garmin Connect", "Watches in Garmin Connect")).setItems(names,(d,i)->listen(key,ds.get(i))).setOnCancelListener(d->close()).show();}catch(Exception e){error(key,MasterLanguage.text("Garmin Connect недоступен", "Garmin Connect unavailable"));}}
 void listen(String key,IQDevice device){try{sdk.registerForAppEvents(device,new IQApp(APP),(d,a,items,status)->host.runOnUiThread(()->{
 if(!key.equals(nonce)||status!=ConnectIQ.IQMessageStatus.SUCCESS||d.getDeviceIdentifier()!=device.getDeviceIdentifier()||a==null||!APP.replace("-","").equalsIgnoreCase(a.getApplicationId().replace("-",""))||items==null)return;
 for(Object item:items)if(item instanceof Map){try{Map<?,?> m=(Map<?,?>)item;if(!"v42.run.1".equals(m.get("kind")))continue;
 long start=((Number)m.get("start")).longValue(),metres=((Number)m.get("metres")).longValue(),seconds=((Number)m.get("seconds")).longValue();
 if(start<946684800||start>System.currentTimeMillis()/1000+120||metres<1||metres>1000000||seconds<1||seconds>604800)continue;
 JSONObject run=new JSONObject().put("vendor","garmin").put("start",start).put("distanceM",metres).put("durationSec",seconds);
 JSONArray seg=new JSONArray();if(m.get("track") instanceof List){List<?> coords=(List<?>)m.get("track");if(coords.size()<=32)for(Object p:coords){if(!(p instanceof List)||((List<?>)p).size()!=2)continue;List<?> xy=(List<?>)p;double lat=((Number)xy.get(0)).doubleValue()/100000,lon=((Number)xy.get(1)).doubleValue()/100000;if(Math.abs(lat)<=90&&Math.abs(lon)<=180)seg.put(new JSONArray().put(lat).put(lon));}}
 if(seg.length()>=2)run.put("route",new JSONArray().put(seg));host.healthResult(new JSONObject().put("nonce",key).put("run",run));close();return;
 }catch(Exception ignored){}}
 }));panel=new AlertDialog.Builder(host).setTitle(MasterLanguage.text("Приём с часов", "Receive from watch")).setMessage(MasterLanguage.text("На часах открой MasterRunning, выбери сохранённую пробежку и нажми отправку. Затем подтверди импорт на телефоне.", "Open MasterRunning on your watch, choose a saved run and tap Send. Confirm the import on your phone.")).setNegativeButton(MasterLanguage.text("Отмена", "Cancel"),(d,w)->close()).setOnCancelListener(d->close()).show();}catch(Exception e){error(key,MasterLanguage.text("Не удалось связаться с приложением MasterRunning на часах", "Couldn’t reach MasterRunning on your watch"));}}
 void error(String key,String message){if(!key.equals(nonce))return;try{host.healthResult(new JSONObject().put("nonce",key).put("error",message));}catch(Exception ignored){}close();}
 void close(){nonce=null;handler.removeCallbacksAndMessages(null);if(panel!=null){panel.dismiss();panel=null;}if(sdk!=null){try{sdk.unregisterAllForEvents();sdk.shutdown(host);}catch(Exception ignored){}sdk=null;}}
}
