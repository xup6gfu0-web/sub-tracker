const CACHE='subscription-ledger:'+self.registration.scope+':v1';
const PREFIX='subscription-ledger:'+self.registration.scope+':';
const SHELL=['./','./index.html','./app.js','./core.js','./drive.js','./styles.css','./manifest.webmanifest','./icons/icon.svg','./icons/icon-192.png','./icons/icon-512.png'];
const FILES=new Set(SHELL.map(path=>new URL(path,self.registration.scope).href));
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL))));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(PREFIX)&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
 const req=event.request;
 if(req.method!=='GET'||!FILES.has(req.url))return;
 event.respondWith(fetch(req).catch(async()=> (await caches.open(CACHE)).match(req) || Response.error()));
});
