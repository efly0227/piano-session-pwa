// The app never takes an API endpoint or repository from a query string.
const API='https://api.github.com/repos/efly0227/piano-session/git/';
export const validID=id=>typeof id==='string' && /^[a-f0-9]{40}$/.test(id);
const filesOK=/^(?:index\.html|style\.css|engine\.js|(?:piano|assets)\/(?:[\p{L}\p{N}_-][\p{L}\p{N}_ .-]*\/)*[\p{L}\p{N}_-][\p{L}\p{N}_ .-]*\.(?:css|flac|jpg|js|json|m4a|mp3|ogg|png|svg|txt|wav|webp|woff2))$/u;
const required=['index.html','style.css','engine.js','piano/app.js','piano/style.css'];
async function get(path,token,raw=false){
  if(!token)throw Error('尚未設定自動檢查。請先授權這台裝置。');
  let response;
  try{
    response=await fetch(API+path,{credentials:'omit',redirect:'error',cache:'no-store',
      referrerPolicy:'no-referrer',signal:AbortSignal.timeout(raw?120000:20000),
      headers:{Accept:raw?'application/vnd.github.raw+json':'application/vnd.github+json',Authorization:'Bearer '+token}});
  }catch{ throw Error('暫時連不上 GitHub。請檢查網路後重試。'); }
  if(response.status===429 || (response.status===403 && response.headers.get('x-ratelimit-remaining')==='0'))
    throw Error('GitHub 暫時限制了請求次數，請稍後再試。');
  if([401,403,404].includes(response.status))
    throw Error('無法讀取私人曲庫。請確認權杖未過期，且已授予 piano-session 的 Contents 唯讀權限。');
  if(!response.ok)throw Error('GitHub 未能提供檔案，請稍後重試。');
  return response;
}
export function manifest(tree){
  if(tree.truncated!==false || !validID(tree.sha) || !Array.isArray(tree.tree))
    throw Error('GitHub 回傳的檔案清單不完整。');
  const files=Object.create(null);
  let total=0;
  for(const item of tree.tree){
    if(!item.path.startsWith('web/') || item.type!=='blob')continue;
    const path=item.path.slice(4);
    if(!filesOK.test(path))continue;
    const {sha,size,mode}=item;
    if(!['100644','100755'].includes(mode) || !validID(sha) || files[path] ||
       !Number.isSafeInteger(size) || size<0 || size>100*1024**2 || (total+=size)>1024**3)
      throw Error('遊戲清單包含不支援的檔案。');
    files[path]=[sha,size];
  }
  if(!required.every(k=>files[k]) || !Object.keys(files).some(k=>k.endsWith('.m4a')))
    throw Error('曲庫或程式不完整，請稍後再試。');
  return {id:tree.sha,files};
}
export async function check(token){
  return manifest(await (await get('trees/codex%2Fpiano?recursive=1',token)).json());
}
export async function blob(sha,size,token){
  if(!validID(sha))throw Error('版本編號錯誤。');
  const response=await get('blobs/'+sha,token,true);
  const reader=response.body.getReader(),data=new Uint8Array(size);
  let offset=0;
  for(;;){
    const {done,value}=await reader.read();
    if(done)break;
    if(offset+value.length>size){await reader.cancel();throw Error('檔案大小不符，已取消下載。')}
    data.set(value,offset);
    offset+=value.length;
  }
  if(offset!==size)throw Error('下載未完成，請重試。');
  return data.buffer;
}

// Opt-in device storage. A non-extractable key helps avoid accidental disclosure.
// It cannot protect against code executing with this site's origin or a compromised PC.
async function vault(mode,action){
  const db=await new Promise((resolve,reject)=>{
    const open=indexedDB.open('piano-session-access',1);
    open.onupgradeneeded=()=>open.result.createObjectStore('auth');
    open.onsuccess=()=>resolve(open.result);
    open.onerror=()=>reject(open.error);
  });
  try{
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('auth',mode);
      const op=action(tx.objectStore('auth'));
      tx.oncomplete=()=>resolve(op.result);
      tx.onabort=()=>reject(tx.error);
    });
  }finally{db.close()}
}
export async function remember(token){
  const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const bytes=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(token));
  return vault('readwrite',s=>s.put({key,iv,bytes},'github'));
}
export async function credential(){
  const entry=await vault('readonly',s=>s.get('github'));
  if(!entry)return null;
  const {iv,key,bytes}=entry;
  return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv},key,bytes));
}
export const forget=()=>vault('readwrite',s=>s.delete('github'));
