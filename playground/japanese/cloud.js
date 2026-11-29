const api = 'https://api.github.com';
const repository = 'japanese-study-progress';
const keys = /^N[1-5]_(Grammar|Vocabulary)$/;
const idPattern = /^[a-z0-9][a-z0-9_-]{0,120}$/;
const records = new Map(), dirty = new Map();
const events = new EventTarget();
let account = null, currentBook = '', lastWrite = 0, timer = 0, generation = 0;
let queue = Promise.resolve(), working = 0, error = '', revision = 0, connecting = false;
const clone = value => structuredClone(value);
const changed = () => events.dispatchEvent(new Event('status'));
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const prefs = ['ruby','roman','reverse'];
const blank = key => ({format:3,book:key,records:{},settings:{ruby:true,roman:key.startsWith('N5_'),reverse:false},settingsAt:{},session:null,sessionAt:0});
function stamp(value) { return Number.isSafeInteger(value) && value>=0 ? value : 0; }
function validate(value,key) {
  if (!value || value.format!==3 || value.book!==key || !value.records || typeof value.records!=='object' || Array.isArray(value.records)) throw Error('云端记录格式不匹配，已停止写入。');
  const out=blank(key);
  for (const [id,r] of Object.entries(value.records)) {
    if (!idPattern.test(id) || !r || typeof r!=='object') throw Error('云端卡片记录格式异常，已停止写入。');
    out.records[id]={seen:r.seen===true,weak:r.weak===true,last:stamp(r.last),due:stamp(r.due),interval:Math.min(365,stamp(r.interval)),star:r.star===true,starAt:stamp(r.starAt)};
  }
  for (const name of prefs) {
    if (typeof value.settings?.[name]==='boolean') out.settings[name]=value.settings[name];
    out.settingsAt[name]=stamp(value.settingsAt?.[name]);
  }
  out.sessionAt=stamp(value.sessionAt);
  const s=value.session;
  if (s) {
    if (!Array.isArray(s.ids)||s.ids.length<1||s.ids.length>5||!s.ids.every(id=>idPattern.test(id))||new Set(s.ids).size!==s.ids.length ||
        !Array.isArray(s.answers)||s.answers.length>s.ids.length||!s.answers.every(a=>['again','hard','good','easy'].includes(a))) throw Error('云端练习记录格式异常，已停止写入。');
    out.session={ids:s.ids,answers:s.answers,title:String(s.title||'五项练习').slice(0,90),unit:Number.isInteger(s.unit)?s.unit:-1,show:false,quiz:Number.isInteger(s.quiz)&&s.quiz>=0&&s.quiz<3?s.quiz:null};
  }
  return out;
}
function newer(a,b,at,bt) {
  if (at!==bt) return at>bt?a:b;
  return JSON.stringify(a)>=JSON.stringify(b)?a:b;
}
export function mergeBooks(a,b) {
  const out=blank(a.book);
  for (const id of new Set([...Object.keys(a.records),...Object.keys(b.records)])) {
    const x=a.records[id],y=b.records[id];
    if (!x||!y) {out.records[id]={...(x||y)};continue;}
    const study=newer(x,y,x.last,y.last), starred=newer(x.star,y.star,x.starAt,y.starAt);
    out.records[id]={...study,star:starred,starAt:Math.max(x.starAt,y.starAt)};
  }
  for(const name of prefs) {
    const x=stamp(a.settingsAt[name]),y=stamp(b.settingsAt[name]);
    out.settings[name]=newer(a.settings[name],b.settings[name],x,y);out.settingsAt[name]=Math.max(x,y);
  }
  out.session=clone(newer(a.session,b.session,a.sessionAt,b.sessionAt));out.sessionAt=Math.max(a.sessionAt,b.sessionAt);
  return out;
}
function remember(key,doc) {
  if(same(records.get(key),doc)) return;
  records.set(key,doc);
  events.dispatchEvent(new CustomEvent('book',{detail:key}));
}
function serial(fn) {
  const task=queue.then(async()=>{working++;changed();try{return await fn();}finally{working--;changed();}});
  queue=task.catch(()=>{});return task;
}
function tell(e) {
  if(e instanceof TypeError) return '网络未连接或请求未送达。';
  return e.message || 'GitHub 暂时无法连接。';
}
class ApiError extends Error {
  constructor(code,wait) {
    const messages={401:'凭据已失效，请重新连接。',403:wait?'GitHub 要求稍后重试。':'GitHub 拒绝写入，请检查令牌的 Contents 读写权限或稍后重试。',404:'找不到私有进度仓库，请确认仓库名和令牌授权范围。',409:'进度正由另一台设备更新。',422:'GitHub 拒绝了这次更新，请重试并检查仓库的分支规则。',429:'GitHub 要求稍后重试。'};
    super(messages[code]||'GitHub 暂时无法处理请求（'+code+'）。');this.code=code;
  }
}
async function request(auth,path,options={}) {
  const r=await fetch(api+path,{...options,mode:'cors',cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',headers:{Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',Authorization:'Bearer '+auth.token,...(options.body?{'Content-Type':'application/json'}:{})}});
  if(!r.ok)throw new ApiError(r.status,r.headers.get('Retry-After'));
  return r.json();
}
const repoPath=a=>'/repos/'+encodeURIComponent(a.login)+'/'+repository;
async function checkRepo(a) {
  const r=await request(a,repoPath(a));
  if(r.private!==true || r.owner?.login?.toLowerCase()!==a.login.toLowerCase()) throw Error('请选择自己账号下名为 japanese-study-progress 的私有仓库。');
  if(r.archived || r.permissions?.push===false) throw Error('进度仓库当前不可写。');
}
function encode(doc) {
  const bytes=new TextEncoder().encode(JSON.stringify(doc));
  let str='';for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(str);
}
function decode(data,key) {
  if(data.encoding!=='base64'||typeof data.content!=='string'||!data.sha)throw Error('无法读取云端进度文件。');
  const raw=Uint8Array.from(atob(data.content),c=>c.charCodeAt(0));
  return validate(JSON.parse(new TextDecoder().decode(raw)),key);
}
const filePath=(a,key)=>repoPath(a)+'/contents/progress/'+key+'.json';
async function readFile(a,key) {
  try {const data=await request(a,filePath(a,key));return {doc:decode(data,key),sha:data.sha};}
  catch(e) {if(e.code===404)return {doc:blank(key),sha:null};throw e;}
}
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function writeBook(a,key) {
  const localRevision=dirty.get(key);
  if(localRevision===undefined||a!==account)return;
  await checkRepo(a);
  for(let attempt=0;attempt<4;attempt++) {
    if(a!==account)return;
    const {doc,sha}=await readFile(a,key);
    const merged=mergeBooks(doc,records.get(key));
    if(!sha||!same(doc,merged)){
      await delay(Math.max(0,1100-(Date.now()-lastWrite)));
      if(a!==account)return;
      lastWrite=Date.now();
      try{await request(a,filePath(a,key),{method:'PUT',body:JSON.stringify({message:'Update '+key+' study progress',content:encode(merged),...(sha?{sha}:{})})});}
      catch(e){if((e.code===409||e.code===422)&&attempt<3){await delay(250*(attempt+1));continue;}throw e;}
    }
    if(a!==account)return;
    if(dirty.get(key)===localRevision)dirty.delete(key);
    remember(key,mergeBooks(merged,records.get(key)));return;
  }
}
function schedule() {
  clearTimeout(timer);
  if(!account||!dirty.size||error)return;
  const gen=generation;
  timer=setTimeout(()=>{serial(async()=>{
    if(gen!==generation||error)return;
    try {for(const key of [...dirty.keys()])await writeBook(account,key);}
    catch(e){if(gen===generation)error=tell(e);}
    changed();if(!error&&dirty.size&&gen===generation)schedule();
  });},450);
}
async function refresh(key) {
  const a=account;if(!a||!key)return;
  await checkRepo(a);
  const {doc}=await readFile(a,key);
  if(a===account)remember(key,mergeBooks(doc,cloud.get(key)));
}
export const cloud={
  get:key=>clone(records.get(key)||blank(key)),
  async connect(token) {
    if(connecting)throw Error('正在连接，请稍候。');
    connecting=true;changed();
    const a={token:token.trim(),login:''};
    try{
      const profile=await request(a,'/user');a.login=profile.login;
      if(!a.login)throw Error('无法识别 GitHub 账号。');
      if(account && account.login.toLowerCase()!==a.login.toLowerCase())throw Error('请使用当前账号的凭据，或先断开再切换账号。');
      await checkRepo(a);
      const key=currentBook;const result=key?await readFile(a,key):null;
      account=a;generation++;error='';
      if(result)remember(key,mergeBooks(result.doc,cloud.get(key)));
      if(currentBook!==key)cloud.activate(currentBook);
      schedule();
    }finally{connecting=false;changed();}
  },
  disconnect(){
    generation++;account=null;error='';clearTimeout(timer);dirty.clear();records.clear();
    if(currentBook)events.dispatchEvent(new CustomEvent('book',{detail:currentBook}));
    changed();
  },
  activate(key) {
    if(!keys.test(key))return;
    currentBook=key;
    if(account)cloud.refresh();
  },
  refresh(){
    const gen=generation,key=currentBook;
    if(account)serial(async()=>{try{await refresh(key);if(gen===generation){error='';schedule();}}catch(e){if(gen===generation)error=tell(e);}changed();});
  },
  put(value){
    const doc=validate(value,value.book);
    records.set(doc.book,doc);dirty.set(doc.book,++revision);changed();schedule();
  },
  status(){return {login:account?.login||'',working:working>0||connecting,dirty:dirty.size>0,error};},
  events
};
window.addEventListener('online',()=>{if(account)cloud.refresh();});
window.addEventListener('beforeunload',e=>{if(account&&dirty.size){e.preventDefault();e.returnValue='';}});
