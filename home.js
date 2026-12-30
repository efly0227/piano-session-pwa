import {state,stage,version,gameURL,base} from './store.js';
import {credential,remember,forget,check,validID} from './github.js';
const $=id=>document.getElementById(id);
const query=new URLSearchParams(location.search);
const meter=document.querySelector('progress');
const controls=['auth','forget','retry','back'];
const mb=n=>(n/1048576).toFixed(1);
let current, saved=false, busy=false;
for(let i=0;i<14;i++)$('keys').append(document.createElement('i'));
const dots=[[0,55,34],[1,28,24],[2,66,35],[3,4,37],[4,38,24],[5,75,34],[7,32,45],[8,64,23],[9,16,29],[10,58,32],[12,78,30],[13,34,45],[5,5,22],[11,5,26]];
for(const [n,y,h] of dots){
  const light=document.createElement('i');
  light.style.left=(n*100/14+1.15)+'%';
  light.style.top=y+'%';
  light.style.height=h+'%';
  $('lights').append(light);
}
if(window!==top)throw Error('請直接開啟網站。');
window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault();
  $('installApp').hidden=false;
  $('installApp').onclick=async()=>{
    await event.prompt();
    $('installApp').hidden=true;
  };
});
function show(title,message,buttons=[]){
  $('heading').textContent=title;
  $('info').textContent=message;
  $('error').textContent='';
  meter.hidden=true;
  for(const name of controls)$(name).hidden=!buttons.includes(name);
}
function settings(){
  const options=['auth'];
  if(saved)options.push('forget','retry');
  if(current)options.push('back');
  show(current?'管理更新授權':'下載遊戲與曲庫',saved?'已記住這台裝置的 GitHub 授權。可繼續下載或換用新的唯讀權杖。':
    '第一次下載需要有權讀取私人曲庫的 GitHub 帳號。',options);
  $('retry').textContent=current?'使用已儲存的授權更新':'繼續下載';
  $('remember').textContent=current?'授權並檢查更新':'下載並啟用自動檢查';
  $('once').hidden=saved;
}
function problem(error){
  $('error').textContent=error.name==='QuotaExceededError'?'裝置可用空間不足，請騰出空間後再試。':
    (error.message||'目前無法儲存遊戲，請重試。');
}
async function download(mode,expected){
  if(busy)return;
  const supplied=mode!=='saved';
  let token=supplied?$('token').value.trim():null;
  if(supplied && !/^github_pat_[A-Za-z0-9_]+$/.test(token)){
    $('error').textContent='請填入 github_pat_ 開頭的 fine-grained token，請勿輸入密碼。';
    return;
  }
  busy=true;
  $('token').value='';
  show('正在檢查曲庫','正在確認 GitHub 授權和最新版本…');
  try{
    if(!supplied)token=await credential();
    const record=await check(token);
    if(expected && record.id!==expected)throw Error('有其他版本剛發佈，請返回歌單重新檢查。');
    if(mode==='save'){
      await remember(token);
      saved=true;
    }
    if(current===record.id && !query.has('repair')){
      show('已是最新版本','本機曲庫已可離線使用。',['back']);
      return;
    }
    show(current?'正在更新曲庫':'正在準備離線遊戲','請保留這個視窗直到歌單出現。');
    meter.hidden=false;
    const id=await stage(record,token,(done,total)=>{
      meter.max=total;
      meter.value=done;
      $('info').textContent='已驗證 '+mb(done)+' / '+mb(total)+' MB\n離線曲庫準備好後會自動進入歌單。';
    });
    navigator.storage.persist?.().catch(()=>{});
    location.replace(gameURL(id)+'&trial='+(current||''));
  }catch(error){
    settings();
    problem(error);
  }finally{busy=false;token=null}
}
async function home(){
  if(!navigator.serviceWorker || !navigator.locks || !window.caches)
    throw Error('請用新版 Edge 或 Chrome 的一般視窗開啟這個網址。');
  if(!navigator.serviceWorker.controller){
    await navigator.serviceWorker.register(base('sw.js'),{scope:base('./'),type:'module',updateViaCache:'none'});
    const timeout=new Promise((_,reject)=>setTimeout(()=>reject(Error('尚未完成離線安裝，請重新整理。')),30000));
    await Promise.race([navigator.serviceWorker.ready,timeout]);
    if(!navigator.serviceWorker.controller)await Promise.race([timeout,new Promise(resolve=>
      navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true}))]);
  }else navigator.serviceWorker.getRegistration().then(r=>r?.update()).catch(()=>{});
  const active=await state();
  current=await version(active.current)?active.current:null;
  if(current && !query.has('manage') && !query.has('repair')){
    location.replace(gameURL(current));
    return;
  }
  $('back').onclick=()=>location.replace(gameURL(current));
  $('remember').onclick=()=>download('save');
  $('once').onclick=()=>download('once');
  $('retry').onclick=()=>download('saved');
  $('forget').onclick=async()=>{
    await forget();
    saved=false;
    settings();
    $('info').textContent='已移除這台裝置的授權。離線檔案與練習紀錄仍會保留。';
  };
  try{saved=!!await credential()}
  catch{saved=true}
  if(current && saved && query.has('manage')){
    const target=sessionStorage.getItem('piano-session-request');
    sessionStorage.removeItem('piano-session-request');
    if(validID(target) && query.get('manage')==='apply')return download('saved',target);
  }
  settings();
  if(query.has('repair'))$('error').textContent='離線檔案不完整。請重新驗證並下載缺少的檔案。';
}
home().catch(e=>{
  show('無法啟動離線曲庫','請檢查瀏覽器是否允許網站儲存資料。',['retry']);
  $('retry').textContent='重新整理';
  $('retry').onclick=()=>location.reload();
  problem(e);
});
