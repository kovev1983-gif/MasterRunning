using Toybox.Application as App;
using Toybox.WatchUi as UI;
using Toybox.Graphics as G;
using Toybox.Activity;
using Toybox.ActivityRecording as Recording;
using Toybox.Time;
using Toybox.Timer;
using Toybox.Position;
using Toybox.Math;
using Toybox.Communications as Comm;

class VirginWatch extends App.AppBase {
 var view;
 function initialize(){AppBase.initialize();}
 function getInitialView(){view=new RunView();return [view,new RunKeys(view)];}
 function onStop(state){if(view!=null){view.stopRecording();}}
}
class RunView extends UI.View {
 var session=null; var clock=null; var start=0; var metres=0; var seconds=0; var track=[]; var records=[]; var selected=-1; var ticks=0; var stride=1; var status="";
 function initialize(){View.initialize();var old=App.Storage.getValue("runs"); if(old!=null){records=old;} }
 function onUpdate(dc){dc.setColor(G.COLOR_WHITE,G.COLOR_BLACK);dc.clear();var w=dc.getWidth()/2,h=dc.getHeight()/2;
 dc.setColor(0x9BFF87,G.COLOR_TRANSPARENT);dc.drawText(w,h-65,G.FONT_SMALL,"running",G.TEXT_JUSTIFY_CENTER);
 var m=metres;var sec=seconds;if(session==null&&selected>=0){m=records[selected]["metres"];sec=records[selected]["seconds"];}
 dc.setColor(G.COLOR_WHITE,G.COLOR_TRANSPARENT);dc.drawText(w,h-27,G.FONT_MEDIUM,(m/1000.0).format("%.2f")+" km",G.TEXT_JUSTIFY_CENTER);
 var line=session!=null?"STOP / SAVE":(selected>=0?"SEND  "+(selected+1)+"/"+records.size():"START");
 dc.drawText(w,h+6,G.FONT_SMALL,line,G.TEXT_JUSTIFY_CENTER);dc.drawText(w,h+40,G.FONT_XTINY,status,G.TEXT_JUSTIFY_CENTER);}
 function gps(info){}
 function sample(){if(session==null){return;}var info=Activity.getActivityInfo();if(info!=null){if(info.elapsedDistance!=null){metres=info.elapsedDistance.toNumber();}if(info.timerTime!=null){seconds=(info.timerTime/1000).toNumber();}
 if(info.currentLocation!=null && (ticks%stride)==0 && (info.currentLocationAccuracy==Position.QUALITY_GOOD||info.currentLocationAccuracy==Position.QUALITY_USABLE)){var xy=info.currentLocation.toDegrees();var p=[Math.round(xy[0]*100000).toNumber(),Math.round(xy[1]*100000).toNumber()];if(track.size()==0||track[track.size()-1][0]!=p[0]||track[track.size()-1][1]!=p[1]){track.add(p);if(track.size()>=26){var slim=[];for(var i=0;i<track.size();i+=2){slim.add(track[i]);}track=slim;stride*=2;}}}}ticks++;UI.requestUpdate();}
 function begin(){start=Time.now().value();metres=0;seconds=0;track=[];ticks=0;stride=1;status="";
 session=Recording.createSession({:name=>"MasterRunning",:sport=>Activity.SPORT_RUNNING,:subSport=>Activity.SUB_SPORT_GENERIC});session.start();Position.enableLocationEvents(Position.LOCATION_CONTINUOUS,method(:gps));clock=new Timer.Timer();clock.start(method(:sample),1000,true);UI.requestUpdate();}
 function stopRecording(){if(session==null){return;}sample();session.stop();session.save();session=null;if(clock!=null){clock.stop();clock=null;}Position.enableLocationEvents(Position.LOCATION_DISABLE,method(:gps));
 if(metres>0&&seconds>0){records.add({"kind"=>"v42.run.1","start"=>start,"metres"=>metres,"seconds"=>seconds,"track"=>track});if(records.size()>5){records=records.slice(1,records.size());}App.Storage.setValue("runs",records);selected=records.size()-1;status="Saved";}else{selected=-1;status="No distance";}UI.requestUpdate();}
 function choose(d){if(session!=null||records.size()==0){return false;}selected+=d;if(selected>=records.size()){selected=-1;}if(selected < -1){selected=records.size()-1;}status="";UI.requestUpdate();return true;}
 function action(){if(session!=null){stopRecording();}else if(selected>=0){status="Sending";Comm.transmit(records[selected],null,new RunSent(self));UI.requestUpdate();}else{begin();}return true;}
}
class RunKeys extends UI.BehaviorDelegate {
 var v;function initialize(view){BehaviorDelegate.initialize();v=view;}
 function onSelect(){return v.action();}function onNextPage(){return v.choose(1);}function onPreviousPage(){return v.choose(-1);}
 function onBack(){if(v.session!=null){v.status="Press STOP to save";UI.requestUpdate();return true;}return false;}
}
class RunSent extends Comm.ConnectionListener{
 var v;function initialize(view){ConnectionListener.initialize();v=view;}
 function onComplete(){v.status="Check phone";UI.requestUpdate();}function onError(){v.status="Retry with phone";UI.requestUpdate();}
}
