import {validID,blob} from './github.js';
export const root=new URL('./',import.meta.url);
export const CACHE='piano-session-objects-v1';
export const base=path=>new URL(path,root).href;
export const gameURL=id=>base('?play='+id);
const json=value=>new Response(JSON.stringify(value),{headers:{'content-type':'application/json'}});
export async function state(){
  const pointer=await (await caches.open(CACHE)).match(base('_active'));
  return pointer?pointer.json():{};
}
export async function version(id){
  if(!validID(id))return null;
  const entry=await (await caches.open(CACHE)).match(base('_version/'+id));
  return entry?entry.json():null;
}
async function gitHash(bytes){
  const header=new TextEncoder().encode('blob '+bytes.byteLength+'\0');
  const input=new Uint8Array(header.length+bytes.byteLength);
  input.set(header);
  input.set(new Uint8Array(bytes),header.length);
  const digest=await crypto.subtle.digest('SHA-1',input);
  return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('');
}

// Stage only objects missing from the current cache. A partial transfer cannot
// advance the version pointer. The game confirms readiness after loading its menu.
export function stage(record,token,progress){
  return navigator.locks.request('piano-session-download',async()=>{
    const cache=await caches.open(CACHE);
    const queue=[...new Map(Object.values(record.files))];
    const total=queue.reduce((n,[,size])=>n+size,0);
    let done=0,failed=false;
    progress(done,total);
    async function worker(){
      while(queue.length && !failed){
        const [sha,size]=queue.shift();
        const key=base('_blob/'+sha);
        const cached=await cache.match(key);
        const bytes=cached?await cached.arrayBuffer():null;
        if(!bytes || bytes.byteLength!==size || await gitHash(bytes)!==sha){
          const raw=await blob(sha,size,token);
          if(await gitHash(raw)!==sha)throw Error('檔案驗證未通過，請重試。');
          await cache.put(key,new Response(raw));
        }
        done+=size;
        progress(done,total);
      }
    }
    const results=await Promise.allSettled(Array.from({length:3},()=>worker().catch(e=>{failed=true;throw e})));
    const bad=results.find(item=>item.status==='rejected');
    if(bad)throw bad.reason;
    const index=await (await cache.match(base('_blob/'+record.files['index.html'][0]))).text();
    if(!index.includes('<base href="/piano/">') || !index.includes('id="libraryCount"'))
      throw Error('這個遊戲版本與啟動頁不相容。');
    await cache.put(base('_version/'+record.id),json(record));
    return record.id;
  });
}
export async function activate(id,expected){
  return navigator.locks.request('piano-session-download',async()=>{
    const old=await state();
    if(old.current===id)return;
    if((old.current||'')!==expected || !await version(id))throw Error('其他視窗已更新，請重新開啟。');
    await (await caches.open(CACHE)).put(base('_active'),json({current:id,previous:old.current}));
  });
}
export async function cleanup(){
  await navigator.locks.request('piano-session-download',async()=>{
    const {current,previous}=await state();
    const cache=await caches.open(CACHE);
    const versions=new Set([current,previous].filter(Boolean));
    const keys=await cache.keys();
    for(const key of keys){
      if(!key.url.startsWith(base('_version/')))continue;
      const id=key.url.split('/').pop();
      if(!versions.has(id)){
        const busy=await navigator.locks.request('piano-play-'+id,{ifAvailable:true},lock=>!lock);
        if(busy)versions.add(id);
        else await cache.delete(key);
      }
    }
    const keep=new Set();
    for(const id of versions){
      const record=await version(id);
      if(record)for(const [sha] of Object.values(record.files))keep.add(sha);
    }
    for(const key of keys)
      if(key.url.startsWith(base('_blob/'))&&!keep.has(key.url.split('/').pop()))await cache.delete(key);
  });
}
