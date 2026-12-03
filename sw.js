const CACHE_NAME='hanwords-v8-bracket-alternatives';
const CORE=['./','./index.html','./style.css','./app.js','./variants.js','./manifest.json','./icons/icon-192.png','./icons/icon-512.png'];
self.addEventListener('install',e=>e.waitUntil((async()=>{const c=await caches.open(CACHE_NAME);await c.addAll(CORE.map(u=>new Request(u,{cache:'reload'})));try{await c.add(new Request('./words.csv',{cache:'reload'}))}catch{}await self.skipWaiting()})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{await self.clients.claim()})()));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==self.location.origin)return;e.respondWith((async()=>{const c=await caches.open(CACHE_NAME);const hit=await c.match(e.request);if(hit)return hit;try{const r=await fetch(e.request);if(r.ok)await c.put(e.request,r.clone());return r}catch{if(e.request.mode==='navigate')return await c.match('./index.html')||Response.error();return Response.error()}})())});
