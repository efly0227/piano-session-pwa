import {root,base,CACHE,version} from './store.js';
import {validID,credential,check} from './github.js';
const shell='piano-session-shell-3';
const paths=['./','app.webmanifest','home.js','client.js','github.js','store.js','home.css','icon192.png','icon512.png','blue-wave.webp'];
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(shell);
  await cache.addAll(paths.map(p=>new Request(base(p),{cache:'reload'})));
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys())
    if(key.startsWith('piano-session-shell-') && key!==shell)await caches.delete(key);
  await clients.claim();
})()));
self.addEventListener('message',event=>{
  if(event.data!=='check' || !event.source?.url.startsWith(root.href) || !event.ports.length)return;
  const port=event.ports[0];
  event.waitUntil((async()=>{
    try{
      const token=await credential();
      if(!token)return port.postMessage({login:true});
      const record=await check(token);
      port.postMessage({id:record.id});
    }catch(e){port.postMessage({error:e.message})}
  })());
});
const types={css:'text/css',js:'text/javascript',html:'text/html',json:'application/json',svg:'image/svg+xml',
  txt:'text/plain',m4a:'audio/mp4',flac:'audio/flac',ogg:'audio/ogg',mp3:'audio/mpeg',wav:'audio/wav',
  jpg:'image/jpeg',png:'image/png',webp:'image/webp',woff2:'font/woff2'};
const csp="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' data:; media-src 'self' blob: data:; connect-src 'self' blob:; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; worker-src 'none'; form-action 'none'; base-uri 'self'";
const manifests=new Map();
async function game(id,key,entry){
  if(!manifests.has(id)){
    const record=await version(id);
    if(!record)return entry?Response.redirect(root.href):Response.error();
    manifests.set(id,record);
  }
  const ref=manifests.get(id).files[key];
  if(!Array.isArray(ref))return Response.error();
  const file=await (await caches.open(CACHE)).match(base('_blob/'+ref[0]));
  if(!file)return entry?Response.redirect(base('?repair=1')):Response.error();
  const headers={'Content-Type':types[key.split('.').pop()]||'application/octet-stream',
    'X-Content-Type-Options':'nosniff','Cache-Control':'no-store','Content-Security-Policy':csp,
    'Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'same-origin'};
  if(!entry)return new Response(file.body,{headers});
  const html=(await file.text()).replace('<base href="/piano/">',
    '<base href="'+base('files/'+id+'/piano/')+'"><link rel="manifest" href="'+base('app.webmanifest')+'">'+
    '<meta name="theme-color" content="#14232d"><script type="module" src="'+base('client.js')+'"></script>');
  return new Response(html,{headers});
}
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(!url.href.startsWith(root.href) || event.request.method!=='GET')return;
  const path=url.pathname.slice(root.pathname.length);
  const id=url.searchParams.get('play');
  const match=path.match(/^files\/([a-f0-9]{40})\/(.*)$/);
  if(!path && validID(id) && event.request.mode==='navigate')event.respondWith(game(id,'index.html',true));
  else if(match)event.respondWith(event.request.mode==='navigate'?Response.error():game(match[1],decodeURIComponent(match[2]),false));
  else if(paths.includes(path||'./'))event.respondWith(caches.open(shell).then(async c=>
    (await c.match(base(path||'./')))||fetch(event.request)));
});
