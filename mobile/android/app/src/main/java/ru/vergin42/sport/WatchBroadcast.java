package ru.vergin42.sport;
import android.Manifest;
import android.app.*;
import android.bluetooth.*;
import android.bluetooth.le.*;
import android.content.pm.PackageManager;
import android.os.*;
import android.widget.TextView;
import java.util.*;

final class WatchBroadcast {
 static final int PERMISSION=66;
 final MainActivity a;final Handler h=new Handler(Looper.getMainLooper());
 static UUID id(int x){return UUID.fromString(String.format(Locale.ROOT,"0000%04x-0000-1000-8000-00805f9b34fb",x));}
 final UUID hr=id(0x180d),rsc=id(0x1814),pulse=id(0x2a37),steps=id(0x2a53),cccd=id(0x2902);
 final LinkedHashMap<String,BluetoothDevice> seen=new LinkedHashMap<>();final ArrayDeque<BluetoothGattCharacteristic> queue=new ArrayDeque<>();
 BluetoothLeScanner scanner;BluetoothGatt gatt;ScanCallback scan;AlertDialog dialog;TextView status;int generation,heart=-1,cad=-1;double speed=-1;
 WatchBroadcast(MainActivity host){a=host;}
 void begin(){
  if(!a.isHealthPage())return;
  List<String> need=new ArrayList<>();
  if(Build.VERSION.SDK_INT>=31){need.add(Manifest.permission.BLUETOOTH_SCAN);need.add(Manifest.permission.BLUETOOTH_CONNECT);}else need.add(Manifest.permission.ACCESS_FINE_LOCATION);
  need.removeIf(p->a.checkSelfPermission(p)==PackageManager.PERMISSION_GRANTED);
  if(!need.isEmpty()){a.requestPermissions(need.toArray(new String[0]),PERMISSION);return;}scan();
 }
 void permitted(int[] result){for(int p:result)if(p!=PackageManager.PERMISSION_GRANTED){note(MasterLanguage.text("Поиск отменён. Привязка часов к COROS сохранена.", "Search canceled. Your COROS pairing is unchanged."));return;}if(result.length>0)scan();}
 boolean active(int g){return g==generation&&a.isHealthPage();}
 void note(String s){if(a.isHealthPage())new AlertDialog.Builder(a).setMessage(s).setPositiveButton(MasterLanguage.text("Понятно", "Got it"),null).show();}
 void stopScan(){if(scanner!=null&&scan!=null)try{scanner.stopScan(scan);}catch(RuntimeException ignored){}scan=null;scanner=null;}
 void close(){generation++;stopScan();queue.clear();if(gatt!=null){BluetoothGatt old=gatt;gatt=null;try{old.disconnect();old.close();}catch(RuntimeException ignored){}}if(dialog!=null){AlertDialog d=dialog;dialog=null;d.setOnDismissListener(null);d.dismiss();}status=null;seen.clear();}
 @android.annotation.SuppressLint("MissingPermission")
 void scan(){
  close();final int g=generation;BluetoothManager mgr=a.getSystemService(BluetoothManager.class);
  try{BluetoothAdapter adapter=mgr==null?null:mgr.getAdapter();scanner=adapter==null?null:adapter.getBluetoothLeScanner();if(scanner==null){note(MasterLanguage.text("Bluetooth недоступен или выключен.", "Bluetooth is unavailable or off."));return;}
   scan=new ScanCallback(){public void onScanResult(int kind,ScanResult r){if(active(g)&&r.getDevice()!=null){seen.put(r.getDevice().getAddress(),r.getDevice());if(status!=null)status.setText(MasterLanguage.text("Найдено устройств: ", "Devices found ")+seen.size());}}
    public void onScanFailed(int code){if(active(g)){close();note(MasterLanguage.text("Не удалось начать поиск Bluetooth.", "Couldn’t start Bluetooth scan."));}}};
   status=new TextView(a);status.setPadding(36,24,36,24);status.setText(MasterLanguage.text("Включи «Трансляцию пульса» или Virtual Run на совместимых часах. Поиск занимает до 10 секунд.", "Enable heart rate broadcast or Virtual Run on a compatible watch. Scanning takes up to 10 seconds."));dialog=new AlertDialog.Builder(a).setTitle(MasterLanguage.text("Трансляция часов", "Watch broadcast")).setView(status).setNegativeButton(MasterLanguage.text("Отмена", "Cancel"),(d,i)->close()).create();dialog.setOnCancelListener(d->close());dialog.show();
   scanner.startScan(Arrays.asList(new ScanFilter.Builder().setServiceUuid(new ParcelUuid(hr)).build(),new ScanFilter.Builder().setServiceUuid(new ParcelUuid(rsc)).build()),new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(),scan);
   h.postDelayed(()->{if(!active(g))return;stopScan();if(dialog!=null){dialog.dismiss();dialog=null;}if(seen.isEmpty()){note(MasterLanguage.text("Совместимая трансляция не найдена. Оставь часы в приложении COROS. Полная пробежка и маршрут доступны через аккаунт или FIT.", "No compatible broadcast found. Keep your watch linked to COROS. Sync via your account or import FIT for the full run and route."));return;}ArrayList<BluetoothDevice> list=new ArrayList<>(seen.values());String[] names=new String[list.size()];for(int i=0;i<names.length;i++){String name=list.get(i).getName();names[i]=(name==null?MasterLanguage.text("Спортивное устройство", "Fitness device"):name)+" · "+list.get(i).getAddress().substring(12);}
    dialog=new AlertDialog.Builder(a).setTitle(MasterLanguage.text("Выбери свои часы", "Choose your watch")).setItems(names,(d,i)->connect(list.get(i))).setNegativeButton(MasterLanguage.text("Отмена", "Cancel"),(d,i)->close()).create();dialog.show();},10000);
  }catch(RuntimeException e){close();note(MasterLanguage.text("Поиск Bluetooth недоступен.", "Bluetooth scan unavailable."));}
 }
 void next(BluetoothGatt bt){
  while(!queue.isEmpty()){BluetoothGattCharacteristic ch=queue.removeFirst();BluetoothGattDescriptor d=ch.getDescriptor(cccd);if(d==null||!bt.setCharacteristicNotification(ch,true))continue;
  boolean accepted;if(Build.VERSION.SDK_INT>=33)accepted=bt.writeDescriptor(d,BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE)==BluetoothStatusCodes.SUCCESS;else{d.setValue(BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE);accepted=bt.writeDescriptor(d);}if(accepted)return;}
 }
 void connect(BluetoothDevice device){close();final int g=generation;heart=-1;cad=-1;speed=-1;
  status=new TextView(a);status.setPadding(40,32,40,32);status.setText(MasterLanguage.text("Подключение к трансляции…", "Connecting to watch…"));dialog=new AlertDialog.Builder(a).setTitle(MasterLanguage.text("Показания часов", "Watch readings")).setView(status).setNegativeButton(MasterLanguage.text("Завершить", "Finish"),(d,i)->close()).create();dialog.setOnCancelListener(d->close());dialog.show();
  try{gatt=device.connectGatt(a,false,new BluetoothGattCallback(){
   public void onConnectionStateChange(BluetoothGatt b,int code,int state){h.post(()->{if(!active(g))return;if(code==BluetoothGatt.GATT_SUCCESS&&state==BluetoothProfile.STATE_CONNECTED)b.discoverServices();else if(state==BluetoothProfile.STATE_DISCONNECTED){close();note(MasterLanguage.text("Трансляция завершена. Сопряжение часов не изменено.", "Broadcast ended. Watch pairing unchanged."));}});}
   public void onServicesDiscovered(BluetoothGatt b,int code){h.post(()->{if(!active(g))return;for(BluetoothGattService s:b.getServices())for(BluetoothGattCharacteristic ch:s.getCharacteristics())if(ch.getUuid().equals(pulse)||ch.getUuid().equals(steps))queue.add(ch);
   if(queue.isEmpty()){close();note(MasterLanguage.text("Часы не передают стандартные беговые показатели в этом режиме.", "The watch doesn’t broadcast standard running data in this mode."));return;}if(status!=null)status.setText(MasterLanguage.text("Ждём показания часов…", "Waiting for watch data…"));next(b);});}
   public void onDescriptorWrite(BluetoothGatt b,BluetoothGattDescriptor d,int code){h.post(()->{if(active(g))next(b);});}
   @SuppressWarnings("deprecation") public void onCharacteristicChanged(BluetoothGatt b,BluetoothGattCharacteristic c){byte[] v=c.getValue();if(v!=null)metric(g,c.getUuid(),v.clone());}
   public void onCharacteristicChanged(BluetoothGatt b,BluetoothGattCharacteristic c,byte[] v){metric(g,c.getUuid(),v.clone());}
  },BluetoothDevice.TRANSPORT_LE);if(gatt==null){close();note(MasterLanguage.text("Не удалось открыть трансляцию.", "Couldn’t open broadcast."));}else h.postDelayed(()->{if(active(g)&&heart<0&&speed<0){close();note(MasterLanguage.text("Часы не передали показаний. Сохранённое сопряжение не изменилось.", "No readings received. Watch pairing unchanged."));}},30000);
  }catch(RuntimeException e){close();note(MasterLanguage.text("Нет доступа к трансляции Bluetooth.", "Bluetooth broadcast access denied."));}
 }
 void metric(int g,UUID kind,byte[] v){h.post(()->{if(!active(g)||status==null)return;if(kind.equals(pulse)&&v.length>=2){if((v[0]&1)==0)heart=v[1]&255;else if(v.length>=3)heart=(v[1]&255)|((v[2]&255)<<8);}if(kind.equals(steps)&&v.length>=4){speed=((v[1]&255)|((v[2]&255)<<8))*3.6/256;cad=v[3]&255;}
 status.setText((heart<0?"":MasterLanguage.text("Пульс   ", "Heart rate   ")+heart+MasterLanguage.text(" уд/мин\n", " bpm\n"))+(speed<0?"":MasterLanguage.text("Скорость   ", "Speed   ")+String.format(Locale.getDefault(),"%.1f",speed)+MasterLanguage.text(" км/ч\nКаденс   ", " km/h\nCadence   ")+cad+MasterLanguage.text(" шаг/мин", " steps/min")));});}
}
