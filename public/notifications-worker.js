self.addEventListener('push',event=>{
 let v;try{v=event.data.json()}catch{return}
 const t=typeof v.title==='string'?v.title.slice(0,80):'MasterRunning';
 event.waitUntil(self.registration.showNotification(t,{body:String(v.body||'').slice(0,160),icon:'/v42-winter.png',data:{event:typeof v.event==='string'?v.event:''}}));
});
self.addEventListener('notificationclick',event=>{event.notification.close();const id=event.notification.data?.event;const url=new URL('/',self.location.origin);if(/^[\w-]{10,85}$/.test(id||''))url.searchParams.set('showEvent',id);else url.searchParams.set('notices','1');event.waitUntil(clients.openWindow(url.href));});
