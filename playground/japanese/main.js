import {cloud} from './cloud.js';
import {mountBook} from './study.js?v=word-study';

const dialog=document.createElement('dialog');
dialog.className='account-dialog';
dialog.setAttribute('aria-labelledby','accountTitle');
dialog.innerHTML=`
  <header><h2 id="accountTitle">GitHub 学习进度</h2><button class="smallbtn" type="button" id="closeAccount" aria-label="关闭">关闭</button></header>
  <p id="accountSummary"></p><p id="accountError" role="alert" hidden></p>
  <form id="connectForm">
    <details id="accountSetup"><summary>首次使用：准备私有进度仓库</summary>
      <ol><li><a href="https://github.com/new?name=japanese-study-progress&amp;visibility=private&amp;owner=%40me" target="_blank" rel="noopener noreferrer">新建私有仓库</a>，保留名称 <code>japanese-study-progress</code>，勾选 <b>Add a README file</b> 后创建。</li>
      <li><a href="https://github.com/settings/personal-access-tokens/new?name=Kotobacho+study&amp;contents=write" target="_blank" rel="noopener noreferrer">创建细粒度访问令牌</a>。选择 <b>Only select repositories</b>，只选刚建的仓库，<b>Contents</b> 设为 <b>Read and write</b>。</li></ol>
    </details>
    <label for="studyCredential">私有进度仓库的访问令牌</label>
    <input id="studyCredential" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" required>
    <p class="fine">凭据只在本次打开的页面中使用，直接发给 GitHub。刷新或换设备时需要重新连接，已保存的进度会从仓库读取。</p>
    <button type="submit" class="primary" id="submitCredential">连接并同步</button>
  </form>
  <div id="connectedControls" class="actions" hidden>
    <button id="retryCloud" type="button" class="primary">重新同步</button>
    <button id="disconnectCloud" type="button" class="smallbtn">断开连接</button>
  </div>`;
document.body.append(dialog);
const el=id=>document.getElementById(id);
let formError='',busy=false,activeController,loadedPath='',navigation=0;
function updateStatus() {
  const s=cloud.status();
  const caption=s.login?(s.error?(s.dirty?'保存失败 · 待重试':'同步失败 · 待重试'):s.working?'正在同步…':s.dirty?'等待写入 GitHub…':'已与 GitHub 同步'):'访客练习 · 进度未保存';
  el('cloudStatus').textContent=caption;
  el('cloudButton').textContent=s.login?'管理同步':'连接 GitHub';
  el('accountSummary').textContent=s.login?'已连接 '+s.login+'/japanese-study-progress。'+caption+'。':'连接后，每次评分和下次复习时间都会写入你的私有仓库。';
  el('accountError').textContent=formError||s.error;
  el('accountError').hidden=!(formError||s.error);
  el('connectForm').hidden=Boolean(s.login)&&!s.error;
  el('connectedControls').hidden=!s.login;
  el('submitCredential').disabled=busy;
}
document.addEventListener('click',async event=>{
  const target=event.target.closest('button,a');if(!target)return;
  if(target.id==='cloudButton'){
    formError='';updateStatus();dialog.showModal();
  }else if(target.id==='closeAccount'){dialog.close();}
  else if(target.id==='retryCloud'){formError='';cloud.refresh();}
  else if(target.id==='disconnectCloud'){
    if(cloud.status().dirty&&!window.confirm('还有进度尚未写入 GitHub。断开会丢弃这些未保存的改动，是否继续？'))return;
    formError='';cloud.disconnect();dialog.close();
  }else if(target.hasAttribute('data-book-link') && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey){
    event.preventDefault();await navigate(target.href,true);
  }
});
dialog.addEventListener('close',()=>{el('studyCredential').value='';});
el('connectForm').addEventListener('submit',async event=>{
  event.preventDefault();if(busy)return;
  const input=el('studyCredential'),credential=input.value.trim();input.value='';
  if(!credential)return;
  if(!credential.startsWith('github_pat_')){
    formError='请使用仅授权给私有进度仓库的 fine-grained personal access token。';updateStatus();return;
  }
  busy=true;formError='';updateStatus();
  try {await cloud.connect(credential);dialog.close();}
  catch(e){formError=e instanceof TypeError?'无法连接 GitHub，请检查网络后重试。':e.message;}
  finally{busy=false;updateStatus();}
});
cloud.events.addEventListener('status',updateStatus);
const directory=new URL('./',location.href);
function pagePath(url){
  const path=new URL(url,location.href).pathname;
  return path.endsWith('/')?path+'index.html':path;
}
function start(book){
  loadedPath=pagePath(location.href);
  activeController=new AbortController();
  mountBook(book,activeController.signal);updateStatus();
}
async function navigate(address,push){
  const url=new URL(address,location.href);
  if(url.origin!==location.origin||new URL('./',url).href!==directory.href)return;
  if(!/^(?:index|N[1-5]_(?:Vocabulary|Grammar))\.html$/.test(pagePath(url).split('/').pop()))return;
  const ticket=++navigation;
  if(pagePath(url)===loadedPath)return;
  const status=el('cloudStatus');status.textContent='正在打开手册…';
  try {
    const response=await fetch(url.pathname);
    if(!response.ok)throw Error();
    const page=new DOMParser().parseFromString(await response.text(),'text/html');
    if(ticket!==navigation)return;
    const book=JSON.parse(page.querySelector('#bookdata').textContent);
    const shell=page.querySelector('.shell');if(!shell)throw Error();
    if(push)history.pushState(null,'',url.href);
    activeController.abort();
    document.querySelector('.shell').replaceWith(document.importNode(shell,true));
    document.title=page.title;
    start(book);window.scrollTo(0,0);el('app').focus({preventScroll:true});
  }catch{if(ticket===navigation){status.textContent='手册未能加载，请检查网络后重试。';}}
}
window.addEventListener('popstate',()=>{if(pagePath(location.href)!==loadedPath)navigate(location.href,false);else navigation++;});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)cloud.refresh();});
start(JSON.parse(el('bookdata').textContent));
