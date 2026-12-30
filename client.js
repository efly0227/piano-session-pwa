import {state,activate,cleanup,gameURL,base} from './store.js';

const $=id=>document.getElementById(id);
const query=new URLSearchParams(location.search);
const current=query.get('play');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const code=id=>id.slice(0,7);
let installEvent;
window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault();
  installEvent=event;
  const button=$('installApp');
  if(button)button.hidden=false;
});
window.addEventListener('appinstalled',()=>{if($('installApp'))$('installApp').hidden=true});

function check(){
  return new Promise((resolve,reject)=>{
    const channel=new MessageChannel();
    const timer=setTimeout(()=>{channel.port1.close();reject(Error('GitHub 檢查逾時，請稍後再試。'))},26000);
    channel.port1.onmessage=({data})=>{
      clearTimeout(timer);
      channel.port1.close();
      if(data.error)reject(Error(data.error));
      else resolve(data.id||null);
    };
    navigator.serviceWorker.controller.postMessage('check',[channel.port2]);
  });
}

function tools(){
  const buttons=[$('checkUpdates'),$('settingsUpdate')].filter(Boolean);
  const install=document.createElement('button');
  install.id='installApp';
  install.textContent='安裝應用程式';
  install.hidden=!installEvent;
  install.onclick=async()=>{
    if(!installEvent)return;
    await installEvent.prompt();
    install.hidden=true;
    installEvent=null;
  };
  $('checkUpdates').before(install);
  const panel=document.createElement('dialog');
  panel.id='pianoUpdateDialog';
  panel.innerHTML='<h2>遊戲與曲庫更新</h2><p></p><small></small>'+
    '<footer><button id="manageAccess">管理授權</button><button id="closeUpdate">關閉</button><button id="applyUpdate" hidden>下載並套用</button></footer>';
  const style=document.createElement('style');
  style.textContent=
    '#pianoUpdateDialog{background:#102634;color:#f2f9fc;border:1px solid #38647a;border-radius:16px;padding:26px;width:min(400px,90vw);box-shadow:0 24px 65px #0007;font:16px/1.6 "Segoe UI","Microsoft JhengHei UI",sans-serif}'+
    '#pianoUpdateDialog::backdrop{background:#06121abc}#pianoUpdateDialog h2{font-size:21px;margin:0}'+
    '#pianoUpdateDialog p{white-space:pre-line;color:#c8dfeb}#pianoUpdateDialog small{color:#99bacb}'+
    '#pianoUpdateDialog footer{display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;margin-top:22px}'+
    '#pianoUpdateDialog progress{accent-color:#79ebd1;width:100%}#applyUpdate,#installApp{background:#79ebd1;color:#102634}'+
    '#pianoUpdateDialog [hidden],#installApp[hidden]{display:none!important}';
  document.head.append(style);
  document.body.append(panel);
  const description=panel.querySelector('p');
  const close=$('closeUpdate'),apply=$('applyUpdate');
  panel.querySelector('small').textContent='codex/piano  ·  '+code(current);
  let offer,last=0,checking;
  function render(){
    for(const button of buttons){
      button.hidden=false;
      button.textContent=offer?'立即更新':'檢查更新';
      button.classList.toggle('update-available',!!offer);
      button.title='目前版本 '+code(current);
    }
  }
  async function refresh(manual=false){
    if(!manual && (panel.open || document.hidden || Date.now()-last<120000))return;
    if(manual){
      if(!panel.open)panel.showModal();
      description.textContent='正在檢查 GitHub…';
      apply.hidden=true;
    }
    last=Date.now();
    try{
      const id=await (checking??=check());
      offer=id===current?null:id;
      render();
      if(panel.open){
        apply.hidden=!offer;
        description.textContent=!id?'尚未記住更新授權，可在「管理授權」開啟自動檢查。':offer?
          '發現版本 '+code(offer)+'。套用後會結束目前練習並重新載入歌單。':
          '遊戲與曲庫已是最新版本，可以離線演奏。';
      }
    }catch(err){
      if(panel.open){
        description.textContent=err.message+'\n已儲存的曲庫可照常使用。';
        apply.hidden=true;
      }
    }finally{checking=null}
  }
  close.onclick=()=>panel.close();
  panel.addEventListener('keydown',e=>e.stopPropagation());
  $('manageAccess').onclick=()=>location.replace(base('?manage=1'));
  apply.onclick=()=>{
    if(!offer)return;
    sessionStorage.setItem('piano-session-request',offer);
    location.replace(base('?manage=apply'));
  };
  for(const button of buttons)button.onclick=()=>{button.blur();refresh(true)};
  render();
  if(query.has('rollback')){
    description.textContent='新版歌單載入失敗，已恢復原本的版本。';
    panel.showModal();
  }
  window.addEventListener('focus',()=>refresh());
  window.addEventListener('online',()=>{last=0;refresh()});
  document.addEventListener('visibilitychange',()=>refresh());
  refresh();
  setInterval(()=>refresh(),15*60*1000);
}

async function play(){
  navigator.locks.request('piano-play-'+current,{mode:'shared'},()=>new Promise(resolve=>
    window.addEventListener('pagehide',()=>resolve(),{once:true})));
  const previous=query.get('trial');
  try{
    for(let i=0;i<300;i++){
      if($('start') && !$('start').disabled && /^PIANO\s*\d+\s*\/\s*\d+/.test($('libraryCount')?.textContent)){
        if(previous!==null){
          await activate(current,previous);
          history.replaceState(null,'',gameURL(current));
          cleanup().catch(()=>{});
        }
        tools();
        return;
      }
      await wait(100);
    }
  }catch(err){console.warn('無法啟用曲庫',err.name)}
  const active=await state();
  if(previous!==null && active.current && active.current!==current){
    location.replace(gameURL(active.current)+'&rollback=1');
  }else if(active.previous && active.current===current && !query.has('rollback')){
    await activate(active.previous,current);
    location.replace(gameURL(active.previous)+'&rollback=1');
  }else location.replace(base('?repair=1'));
}

play();
