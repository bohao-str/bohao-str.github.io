import {cloud} from './cloud.js';
import {grades, nextReview, shuffled, studyDate, waitLabel} from './schedule.js';

export function mountBook(book, signal) {
  const grammar = book.kind === 'Grammar';
  const lessons = grammar ? book.lessons : [];
  const level = 'N' + book.level;
  const kind = grammar ? '语法' : '词汇';
  const unitWord = grammar ? '条' : '个';
  const items = new Map(book.items.map(item => [item.id, item]));
  const key = level + '_' + book.kind;
  const app = document.getElementById('app');
  const one = s => document.querySelector(s);
  const pageSize = 15;
  const on=(target,event,callback)=>target.addEventListener(event,callback,{signal});
  let noticeTimer, orderDate, orderedIds;
  const filters = {q:'', tag:'', status:'all', page:0};
  function readState() {
    const saved = cloud.get(key);
    const session = saved.session;
    // Older vocabulary lessons used the same word IDs and ratings as regular cards.
    if (!grammar && session && session.unit >= 0) {
      session.title = '词汇练习';
      session.unit = -1;
      session.quiz = null;
    }
    return saved;
  }
  let state=readState();
  function order() {
    if (grammar) return book.order;
    const date=studyDate();
    if (orderDate!==date) {orderDate=date; orderedIds=shuffled(book.order,key,date);}
    return orderedIds;
  }
  function save(sessionChanged=false) {
    if(sessionChanged) state.sessionAt=Math.max(Date.now(),state.sessionAt+1);
    cloud.put(state);updateNav();
  }
  function record(id) {
    return state.records[id] || {seen:false,star:false,weak:false,interval:0,due:0,last:0,starAt:0};
  }
  function patch(id,data) {state.records[id]={...record(id),...data};}
  function due(id) {const r=record(id);return r.seen&&r.due<=Date.now();}
  const fmt=n=>n.toLocaleString('en-US');
  const H=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const plain=s=>String(s??'').replace(/\{([^{}|]+)\|([^{}|]+)\}/g,'$1');
  function ruby(s) {return H(s).replace(/\{([^{}|]+)\|([^{}|]+)\}/g,'<ruby>$1<rt>$2</rt></ruby>');}
  function norm(s) {
    return String(s??'').normalize('NFKC').toLowerCase()
      .replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-96)).normalize('NFC');
  }
  function latinLoose(s) {
    return norm(s).replace(/ō/g,'o').replace(/ū/g,'u').replace(/ā/g,'a').replace(/ē/g,'e').replace(/ī/g,'i')
      .replace(/ou/g,'o').replace(/oo/g,'o').replace(/uu/g,'u').replace(/[\s’'\-]/g,'');
  }
  const searchFields=new Map(book.items.map(e=>[e.id,norm([e.w,e.r,e.rm,e.zh,e.m,e.f,e.n,...(e.a||[]),...(e.ar||[]),...e.tags].filter(Boolean).join(' '))]));
  const groups=Object.entries(book.items.reduce((m,e)=>{e.tags.forEach(t=>m[t]=(m[t]||0)+1);return m;},{})).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
  const tagLabels={'n':'名词','v1':'一段动词','v1-s':'一段动词（くれる）','vk':'来る动词','vs':'可接する','vs-i':'する动词','vs-s':'特殊する动词','vi':'自动词','vt':'他动词','adj-i':'い形容词','adj-ix':'い形容词（いい型）','adj-na':'な形容词','adj-no':'可用の修饰名词','adj-pn':'连体词','adv':'副词','adv-to':'と型副词','pn':'代词','exp':'常用表达','ctr':'量词','conj':'接续词','pref':'前缀','suf':'后缀','prt':'助词','int':'感叹词','num':'数词','n-pref':'名词性前缀','n-suf':'名词性后缀','particle':'助词','negation':'否定','conjugation':'活用','time':'时间','politeness':'礼貌','tense':'时态','comparison':'比较','copula':'判断','sequence':'先后','addition':'并列／追加','range':'范围','question':'疑问','casual':'口语','invitation':'邀请','condition':'条件','conjecture':'推测','giving-receiving':'授受','intention':'意图','reason':'原因','change':'变化','purpose':'目的','state':'状态','appearance':'外观','emphasis':'强调','relation':'关系','manner':'方式','tendency':'倾向','degree':'程度','concession':'让步','advice':'建议','formal':'正式','literary':'书面','contrast':'对照','obligation':'义务','evaluation':'评价','discovery':'发现','topic':'话题','subject':'主语','object':'宾语','limitation':'限定','possibility':'可能性','emotion':'感受'};
  function tagName(t){
    if(tagLabels[t])return tagLabels[t];
    if(t.startsWith('v5')){const ends={u:'う',k:'く',g:'ぐ',s:'す',t:'つ',n:'ぬ',b:'ぶ',m:'む',r:'る'};return '五段动词'+(ends[t[2]]?'（'+ends[t[2]]+'）':'');}
    return grammar?t.replace(/-/g,' '):(book.pos[t]||t);
  }
  const statusSet = ['all','new','seen','due','star','weak'];
  const labels={all:'全部',new:'未学',seen:'已练',due:'到期',star:'收藏',weak:'待巩固'};
  function matchStatus(id,f){const r=record(id);return f==='all'||(f==='new'&&!r.seen)||(f==='seen'&&r.seen)||(f==='due'&&due(id))||(f==='star'&&r.star)||(f==='weak'&&r.weak);}
  function counts(){let seen=0,star=0,d=0,weak=0;for(const [i,r] of Object.entries(state.records)){if(r.seen)seen++;if(r.star)star++;if(r.weak)weak++;if(due(i))d++;}return {seen,star,d,weak};}
  function progress(n,max) {return '<span class="meter" aria-hidden="true"><b style="width:'+Math.min(100,100*n/Math.max(max,1))+'%"></b></span>';}
  function updateNav(){
    const e=one('#dueBadge');if(e){const n=counts().d;e.textContent=n?' '+fmt(n):'';}
    document.body.classList.toggle('no-ruby',!state.settings.ruby);
  }
  function toast(t){const elem=one('#toast');elem.textContent=t;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>elem.textContent='',2600);}
  function show(view) {if(location.hash==='#'+view)render();else location.hash=view;}
  function route(){const s=location.hash.slice(1);return ['home','card','browse','review','guide'].includes(s)?s:'home';}
  function button(label,action,klass='alt',extra='') {return '<button type="button" class="'+klass+'" data-action="'+action+'" '+extra+'>'+label+'</button>';}
  function starBtn(id) {const on=record(id).star;return button(on?'★':'☆','star','iconbtn','data-id="'+H(id)+'" aria-pressed="'+on+'" aria-label="'+(on?'取消收藏':'收藏本项')+'"');}
  function title(en,name,desc){return '<div class="titlebar"><div class="kicker">'+H(en)+'</div><h1>'+H(name)+'</h1><p>'+H(desc)+'</p></div>';}
  function pron(e){const parts=[];if(e.r)parts.push('<span lang="ja">'+H(e.r)+'</span>');if(e.ar?.length)parts.push('<span lang="ja">'+H(e.ar.join('／'))+'</span>');if(state.settings.roman&&e.rm)parts.push('<span lang="en">'+H(e.rm)+'</span>');return parts.join(' · ');}
  function jpterm(e){const i=e.w.indexOf('（');return i<0?H(e.w):H(e.w.substring(0,i))+' <small style="font:500 .55em var(--sans)">'+H(e.w.slice(i+1,-1))+'</small>';}
  function examples(e) {
    const card=(a)=>'<div class="example"><div lang="ja" class="jp">'+ruby(a[0])+'</div><div lang="en" class="en">'+H(a[1])+'</div>'+
      (a[2]?'<a class="source" target="_blank" rel="noopener" href="https://tatoeba.org/sentences/show/'+Number(a[2])+'">Tatoeba #'+Number(a[2])+'</a>':'')+'</div>';
    return card(e.e[0])+(e.e.length>1?'<details class="more"><summary>其他例句（'+(e.e.length-1)+'）</summary>'+e.e.slice(1).map(card).join('')+'</details>':'');
  }
  function answer(e,details=false,meaningOnFront=false){
    const form=e.f?'<div class="field"><strong>接续</strong><span lang="en">'+H(e.f)+'</span></div>':'';
    let supplementary='';
    if(e.n)supplementary+='<p class="smallnote" lang="en">'+H(e.n)+'</p>';
    if(e.a?.length)supplementary+='<p class="smallnote">其他写法 <span lang="ja">'+H(e.a.join('・'))+'</span></p>';
    if(e.index)supplementary+='<p class="smallnote">相关句型索引 <span lang="ja">'+H(e.index)+'</span> · Nihongo Mono</p>';
    if(e.ref)supplementary+='<a class="source" href="'+H(e.ref[0])+'" target="_blank" rel="noopener">'+H(e.ref[1])+' ↗</a>';
    return (meaningOnFront?'':'<div class="meaning">'+H(e.zh||e.m)+'</div>')+(e.zh?'<div class="en" lang="en">'+H(e.m)+'</div>':'')+
      '<div class="pron">'+pron(e)+'</div>'+
      '<div class="fine">'+H(e.tags.map(tagName).join(' · '))+'</div>'+form+examples(e)+
      (supplementary?'<details class="more" '+(details&&e.n?'open':'')+'><summary>用法与备注</summary>'+supplementary+'</details>':'');
  }
  function nextUnit(){return lessons.findIndex(c=>c.items.some(i=>!record(i).seen));}
  function incomingIds(){return order().filter(id=>!record(id).seen).slice(0,5);}
  function homePreview(lesson, ids) {
    if (grammar) {
      const example = (items.get(ids[0]) || book.items[0]).e[0];
      return '<span class="mini">用一句日语</span><div class="jp" lang="ja">'+ruby(lesson ? lesson.line : example[0])+'</div><p class="translation">'+H(lesson ? lesson.translation : example[1])+'</p>';
    }
    const words = ids.length ? ids : order().slice(0,5);
    const label = ids.length ? '本组单词' : '本册单词';
    return '<span class="mini">'+label+'</span><ul class="word-preview" lang="ja">'+
      words.map(id=>'<li>'+jpterm(items.get(id))+'</li>').join('')+'</ul>';
  }
  function home(){
    const c=counts(),u=nextUnit(),session=state.session,active=session&&session.answers.length<session.ids.length;
    const fresh=incomingIds(),preview=lessons[active?session.unit:u];
    const name=active?session.title:(preview?preview.title:(fresh.length?(grammar?'继续本册学习':'今天的随机新词'):'本册已全部练过'));
    const aim=active?'从上次停下的那一项继续。':(preview?preview.aim:(fresh.length?(grammar?'每次学一组新内容，最多五项。':'每组最多五个新词，按北京时间每天换序。'):'从到期项目开始，或用反向卡再试一次。'));
    const sample=homePreview(preview,active?session.ids.slice(session.answers.length):fresh);
    const n=preview?preview.items.length:fresh.length;
    const action=active?'resume':preview?'unit':n?'new':'viewReview';
    const btn=active?(grammar?'继续学习':'继续背词'):n?'开始学这 '+n+(grammar?' 项':' 个词'):'打开复习本';
    const groupsHtml=lessons.map((unit,i)=>{
      const done=unit.items.filter(id=>record(id).seen).length;
      return '<button type="button" class="unit" data-action="unit" data-num="'+i+'"><span class="mini">'+(done?done+' / 5 已练':'5 项 · 情境练习')+'</span><strong class="ctitle">'+H(unit.title)+'</strong><span class="fine">'+H(unit.aim)+'</span><span class="corner" aria-hidden="true">↗</span></button>';
    }).join('');
    return '<section class="hero"><div class="heroleft"><div class="kicker">'+level+' '+kind+' · '+(active?'上次学到':preview?'情境入门':'整册练习')+'</div><h1>'+H(name)+'</h1><p class="sub">'+H(aim)+'</p><div class="actions">'+button(btn+' <span aria-hidden="true">→</span>',action,'primary','data-num="'+u+'"')+button(grammar?'查阅全册':'查看词表','viewBrowse','alt')+'</div></div><div class="spec">'+sample+'</div></section>'+
      '<div class="stats"><button class="metric" data-action="status" data-value="seen"><strong>'+fmt(c.seen)+' <small>/ '+fmt(items.size)+'</small></strong><small>本册已练</small>'+progress(c.seen,items.size)+'</button><button class="metric" data-action="viewReview"><strong>'+fmt(c.d)+'</strong><small>到期复习</small></button><button class="metric" data-action="status" data-value="star"><strong>'+fmt(c.star)+'</strong><small>我的收藏</small></button></div>'+
      (groupsHtml?'<div class="linehead"><h2>情境小课</h2><small>用学过的内容开口</small></div><div class="units">'+groupsHtml+'</div>':'')+
      (grammar||(active&&fresh.length)?'<button class="catalog" data-action="new" '+(!fresh.length?'disabled':'')+'><span>'+(grammar?'按进度学新语法':'随机学新词')+' <span aria-hidden="true">→</span></span><small>剩余 '+fmt(items.size-c.seen)+(grammar?' 项':' 个词')+'</small></button>':'');
  }
  function start(ids,title,unit=-1){
    ids=[...new Set(ids)].filter(x=>items.has(x)).slice(0,5);
    if(!ids.length){toast('这个范围内暂时没有可练的项目。');return;}
    const active=state.session;
    if(active&&active.answers.length<active.ids.length){
      if(active.ids.join('|')===ids.join('|')){show('card');return;}
      if(!window.confirm('切换到新的一组？已练过的项目和复习日期都会保留。'))return;
    }
    state.session={ids,answers:[],title,unit,show:false,quiz:null};save(true);show('card');
  }
  function dueIds(){return order().filter(due).sort((a,b)=>record(a).due-record(b).due||record(a).last-record(b).last);}
  function rate(which){
    const s=state.session;if(!s||!s.show||s.answers.length>=s.ids.length)return;
    const id=s.ids[s.answers.length],r=record(id);
    patch(id,nextReview(r,which,Math.max(Date.now(),r.last+1)));
    s.answers.push(which);s.show=false;save(true);render();
  }
  function card(){
    const s=state.session;if(!s)return home();
    const pos=s.answers.length;
    if(pos>=s.ids.length)return finish(s);
    const e=items.get(s.ids[pos]),rev=state.settings.reverse;
    const headline=rev?H(e.zh||e.m):jpterm(e);
    const shown=!!s.show,pronunciation=pron(e);
    const cue=rev?'试着用日语说出来，再翻看答案。':(grammar?'想一想这个句型怎么接、什么时候用。':'先回想读音和意思，再翻看答案。');
    const reveal=shown?'<div class="answer">'+(rev?'<div class="jp" lang="ja" style="font-size:1.65rem">'+jpterm(e)+'</div>':'')+answer(e,false,rev)+'</div>':'';
    const moment=Date.now();
    const actions=shown?Object.entries(grades).map(([grade,label])=>{
      const scheduled=nextReview(record(e.id),grade,moment);
      return button(label+'<small>'+waitLabel(scheduled.due-moment)+'后</small>', grade,
        grade==='again'?'dangerlite':grade==='good'?'primary':'alt');
    }).join(''):button('查看答案','reveal','primary');
    return '<div class="study"><div class="studyhead">'+button('← 学习首页','viewHome','back')+'<h1>'+H(s.title)+'</h1></div><section class="card"><div class="toprow"><span class="mini">'+level+' '+kind+' · '+(pos+1)+' / '+s.ids.length+'</span>'+starBtn(e.id)+'</div>'+progress(pos,s.ids.length)+
      '<div class="cardface"><p class="hint">'+(rev?'回想日语':'回想'+(grammar?'用法':'词义'))+'</p><div class="cardword '+(rev?'long':'')+'" '+(!rev?'lang="ja"':'')+'>'+headline+'</div>'+(shown?'':'<p class="hint">'+cue+'</p>')+'</div>'+reveal+'<div class="cardactions '+(shown?'rating-grid':'')+'">'+actions+'</div></section>'+
      '<div class="pronchoice">'+button(rev?'切换为日语 → 释义':'切换为释义 → 日语','reverse','smallbtn')+'<span>'+(shown&&pronunciation?'可在速查与设置调整读音':'按自己的回忆情况评分')+'</span></div></div>';
  }
  function finishedQuiz(s,unit){
    const chosen=s.quiz;
    const opts=unit.choices.map((x,i)=>{
      let cl='alt';if(chosen!==null){if(i===unit.right)cl+=' correct';else if(chosen===i)cl+=' wrong';}
      return button(H(x),'quiz',cl,'data-num="'+i+'" '+(chosen!==null?'disabled':''));
    }).join('');
    return '<div class="challenge"><div class="mini">情境自测</div><h3>'+H(unit.question)+'</h3><div class="options">'+opts+'</div>'+
      (chosen===null?'':'<div class="feedback" role="status"><strong>'+(chosen===unit.right?'答对了。':'答案是「'+H(unit.choices[unit.right])+'」。')+'</strong> '+H(unit.why)+'</div>')+'</div>';
  }
  function practiceText(ids,unit){
    const goal=unit?unit.scene:'Make up one short situation that suits the terms where possible.';
    const patterns=ids.map(id=>{const e=items.get(id);return e.w+' ('+e.m+')';}).join(', ');
    return 'I am studying '+level+' Japanese. '+goal+' Today’s patterns are '+patterns+'. Use two or three of them naturally. Ask me one short question in Japanese and wait for my reply. '+(book.level>=4?'Keep the Japanese very simple. Add a short reading or an easy English hint if I need it. ':'Use natural Japanese at this level, including the right level of formality. ')+'After each reply, briefly correct one important point in simple English and let me try again. Start with your first line.';
  }
  function promptbox(ids,unit){
    return '<details class="legacy"><summary>用这 '+ids.length+' 项和我练对话</summary><div class="legacybody"><p class="smallnote">复制到项目对话里即可开始。也可以先自己说一句，再让我纠正。</p><textarea id="practiceText" class="prompttext" aria-label="对话练习提示" readonly>'+H(practiceText(ids,unit))+'</textarea><div class="actions">'+button('复制对话提示','copy','smallbtn')+'</div></div></details>';
  }
  function studiedTerms(ids) {
    return '<p class="fine" lang="ja">'+ids.map(id=>H(items.get(id).w)).join('　·　')+'</p>';
  }
  function finish(s){
    const unit=lessons[s.unit],bad=s.ids.filter((_,i)=>s.answers[i]==='again'),good=s.ids.length-bad.length;
    return '<div class="study">'+title(level+' '+kind,'这一组练完了',s.title)+'<div class="finish"><div class="linehead"><h2>回想成功 '+good+' / '+s.ids.length+' 项</h2><small>'+(bad.length?bad.length+' 项待巩固':'已安排下次复习')+'</small></div>'+progress(good,s.ids.length)+
      studiedTerms(s.ids)+'</div>'+(unit?finishedQuiz(s,unit):'')+(grammar?promptbox(s.ids,unit):'')+
      '<div class="actions">'+(bad.length?button('重练这 '+bad.length+' 项','retry','primary'):'')+(incomingIds().length?button(grammar?'继续学新内容':'继续背新词','new',bad.length?'alt':'primary'):'')+button('回到首页','viewHome','alt')+'</div></div>';
  }
  function filtered(){
    const q=norm(filters.q.trim()),label=filters.tag,latin=q&&/^[a-zA-Zāīūēō'’\s-]+$/i.test(q);
    return order().map(id=>items.get(id)).filter(e=>matchStatus(e.id,filters.status)&&(!label||e.tags.includes(label))&&(!q||
      searchFields.get(e.id).includes(q)||(latin&&latinLoose(e.rm).includes(latinLoose(q)))));
  }
  function entry(e){
    const r=record(e.id);
    return '<details class="entry" data-entry="'+H(e.id)+'"><summary><span class="entryword" lang="ja">'+jpterm(e)+(r.star?'<span class="rowtype" aria-label="已收藏">★</span>':'')+'</span><span class="entrydesc">'+H(e.zh||e.m)+'</span></summary><div class="entryinner">'+answer(e,true)+'<div class="tools">'+starBtn(e.id)+button('练这一项','single','smallbtn','data-id="'+H(e.id)+'"')+'</div></div></details>';
  }
  function statusButtons(){
    return statusSet.map(s=>button(labels[s],'filter','chip','aria-pressed="'+(filters.status===s)+'" data-value="'+s+'"')).join('');
  }
  function browse(){
    return title(level+' '+kind,'查阅全册','本册共 '+fmt(items.size)+' '+unitWord+'。展开条目可看读音、释义和例句。')+
      '<div class="tools"><label class="searchwrap"><input id="searchBox" type="search" autocomplete="off" placeholder="'+(grammar?'查句型、假名、罗马字、中英文释义':'查日语、假名、罗马字或英文词义')+'" aria-label="搜索本册" value="'+H(filters.q)+'"></label>'+
      '<select id="tagFilter" aria-label="'+(grammar?'语法功能':'词类')+'"><option value="">'+(grammar?'所有语法功能':'所有词类')+'</option>'+groups.map(([t,n])=>'<option value="'+H(t)+'" '+(t===filters.tag?'selected':'')+'>'+H(tagName(t))+' ('+n+')</option>').join('')+'</select></div>'+
      '<div id="filterBtns" class="filters">'+statusButtons()+'</div><div id="listResult"></div>';
  }
  function listResult(){
    const el=one('#listResult');if(!el)return;
    const rows=filtered(),pages=Math.max(1,Math.ceil(rows.length/pageSize));filters.page=Math.min(filters.page,pages-1);
    const start=filters.page*pageSize,batch=rows.slice(start,start+pageSize);
    el.innerHTML=rows.length?'<div class="rowsplit"><p class="rescount" aria-live="polite">显示 '+fmt(start+1)+'–'+fmt(start+batch.length)+'，共 '+fmt(rows.length)+' 项</p>'+button('练当前结果','filtered','smallbtn')+'</div><div class="entries">'+batch.map(entry).join('')+'</div><div class="pager">'+button('上一页','prev','smallbtn',filters.page===0?'disabled':'')+'<span>'+fmt(filters.page+1)+' / '+fmt(pages)+'</span>'+button('下一页','next','smallbtn',filters.page>=pages-1?'disabled':'')+'</div>':
      '<div class="empty"><h3>没有匹配的条目</h3><p class="secondary">试试其他写法，或清除筛选后查看全册。</p>'+button('清除搜索与筛选','clear','smallbtn')+'</div>';
  }
  function review(){
    const c=counts(),ds=dueIds(),preview=ds.slice(0,5).map(id=>items.get(id).w).join('　·　');
    const future=Object.values(state.records).filter(r=>r.seen&&r.due>Date.now()).map(r=>r.due);
    let timing=c.seen?'当前没有到期项目。':'学完第一组卡片后，这里就会出现你的复习安排。';
    if(!ds.length&&future.length)timing='下一次复习在 '+waitLabel(Math.min(...future)-Date.now())+'后。';
    return title(level+' '+kind,'复习本','先回想，再看答案。按回忆难度选一档。忘了会在 10 分钟后回来，记得越稳，复习间隔越长。')+
      '<section class="paper"><div class="reviewtitle"><div><div class="mini">现在可练</div><h2>到期复习 · '+fmt(c.d)+' 项</h2></div>'+
      button('开始复习','due','primary',ds.length?'':'disabled')+'</div><p class="smallnote">'+H(preview||timing)+'</p></section>'+
      '<div class="guidegrid"><section class="guidebox"><h2>待巩固 · '+fmt(c.weak)+'</h2><p class="smallnote">上一次选了「忘了」或「吃力」的项目。</p>'+button('重练待巩固项','weak','smallbtn',c.weak?'':'disabled')+'</section>'+
      '<section class="guidebox"><h2>收藏 · '+fmt(c.star)+'</h2><p class="smallnote">'+(grammar?'保留想再看或想拿来造句的内容。':'在词卡上点星标，就能在这里复习这个词。')+'</p>'+button('练收藏','starSet','smallbtn',c.star?'':'disabled')+' '+button('查看列表','status','smallbtn','data-value="star"')+'</section></div>'+
      (state.session&&state.session.answers.length===state.session.ids.length?
        (grammar?'<div class="linehead" style="margin-top:20px"><h2>上次练习</h2></div>'+promptbox(state.session.ids,lessons[state.session.unit]):
          '<section class="paper"><h2>上次练过的词</h2>'+studiedTerms(state.session.ids)+'</section>'):'');
  }
  const kanaRows=['あいうえお アイウエオ','かきくけこ カキクケコ','さしすせそ サシスセソ','たちつてと タチツテト','なにぬねの ナニヌネノ','はひふへほ ハヒフヘホ','まみむめも マミムメモ','や・ゆ・よ ヤ・ユ・ヨ','らりるれろ ラリルレロ','わ・・・を ワ・・・ヲ','ん・・・・ ン・・・・'];
  function kanaChart(){
    const names=['a','k','s','t','n','h','m','y','r','w','n'];
    const body=kanaRows.map((row,i)=>{const [hi,ka]=row.split(' ');return '<tr><th>'+names[i]+'</th>'+Array.from(hi).map((c,j)=>'<td lang="ja">'+(c==='・'?'—':c+' '+ka[j])+'</td>').join('')+'</tr>';}).join('');
    return '<details class="legacy"><summary>五十音速查 · 平假名和片假名</summary><div class="legacybody"><div class="tablewrap"><table class="keytable"><thead><tr><th>行</th><th>a</th><th>i</th><th>u</th><th>e</th><th>o</th></tr></thead><tbody>'+body+'</tbody></table></div><p>し shi、ち chi、つ tsu、ふ fu。ん 独立占一拍。小写っ表示促音，きゃ等拗音合为一拍。</p></div></details>';
  }
  function notation(){
    const rows=[['Verb-dict','辞书形','書く・食べる'],['Verb-stem','ます形去掉ます','書き・食べ'],['Verb-te / Verb-ta','て形／た形','書いて／書いた'],['Verb-nai','保留ない的否定形','書かない・食べない'],['Verb-nai stem','ない形去掉ない','書か・食べ'],['Verb-plain','从句所需的简体，有肯定、否定、过去等','行く・行かない・行った'],['i-Adj stem / na-Adj','い形容词去い／な形容词词干','高い → 高；静かだ → 静か']];
    return '<details class="legacy"><summary>怎样读接续公式</summary><div class="legacybody"><table class="keytable"><tbody>'+rows.map(x=>'<tr><th>'+H(x[0])+'</th><td>'+H(x[1])+'</td><td lang="ja">'+H(x[2])+'</td></tr>').join('')+'</tbody></table></div></details>';
  }
  function guide(){
    const sample=grammar?'先读接续，再把例句里的名词或动词换成自己的说法。':'先回想单词的读音和词义，再翻面核对、查看例句。';
    const snapshot='https://github.com/evanclan/OpenJLPT/tree/0d1d3410bec90bd4098a7c72de820543cb4f707c';
    const ext=(url,text)=>'<a href="'+H(url)+'" target="_blank" rel="noopener">'+H(text)+' ↗</a>';
    return title(level+' '+kind,'速查与设置',sample)+
      '<div class="guidegrid"><section class="guidebox"><h2>阅读设置</h2><div class="switches"><label><input id="rubyToggle" type="checkbox" '+(state.settings.ruby?'checked':'')+'>例句振假名</label><label><input id="romanToggle" type="checkbox" '+(state.settings.roman?'checked':'')+'>显示罗马字</label></div><p class="fine">有注音的例句可切换显示。卡片翻面前会遮住读音和释义。</p></section>'+
      '<section class="guidebox"><h2>线上学习进度</h2><p class="fine">连接 GitHub 后，卡片评分、下次复习时间和收藏会写入自己的私有仓库。换设备连接同一账号即可继续。</p>'+button('管理 GitHub 连接','showAccount','smallbtn')+'</section></div>'+
      '<div class="linehead" style="margin-top:22px"><h2>学习速查</h2></div>'+
      (book.level>=4?kanaChart():'')+(grammar?notation():'')+one('#legacyData').innerHTML+
      '<details class="legacy"><summary>数据、分级与来源</summary><div class="legacybody"><p>本册包含 OpenJLPT v0.3.0 的全部 '+fmt(items.size)+' '+unitWord+'，保留原来的等级归属。上面的前版速查表单独保留；本册计数以主清单为准。JLPT 官方自 2010 年改版后不再公开逐项考纲。</p>'+
      '<p>'+ext(snapshot,'OpenJLPT · 固定版本')+' · '+ext('https://www.jlpt.jp/e/faq/','JLPT 官方说明')+'</p>'+
      (grammar?'<p>中文释义、情境小课和自测为本版编写。接续与英文例句以 OpenJLPT 为底本；句型另对照 Nihongo Mono 的 Bunpro／JLPT Sensei 合并索引。复合条目可能对应多个索引标题。基础活用、指示词、敬语及若干易混句型另参照以下资料。</p><p>'+ext('https://github.com/stndaru/nihongo-mono/blob/master/src/data/grammar/inventory.json','Nihongo Mono 句型索引')+' · '+ext('https://www.coelang.tufs.ac.jp/mt/ja/gmod/steplist.html','东京外国语大学')+' · '+ext('https://www.jpf.go.jp/j/project/japanese/teach/tsushin/bn/dw_pdfs/nk67.pdf','国际交流基金 · そうだ')+' · '+ext('https://jlptsensei.com/jlpt-n'+book.level+'-grammar-list/','JLPT Sensei 本级目录')+'</p>':
      '<p>词汇分级和基础英释来自 '+ext('https://www.tanos.co.uk/jlpt/','Jonathan Waller')+'，读音、词类等来自 '+ext('https://www.edrdg.org/jmdict/j_jmdict.html','EDRDG / JMdict')+'。OpenJLPT 亦使用 EDRDG 的 KANJIDIC2。本册为原库缺例的 '+fmt(book.extraExamples)+' 个词补写短例，部分英释、常用读音和入门例句经过整理。原库的自然语料可能含有高于词条等级的语法。</p>'+
      '<p>带编号的词汇例句来自 '+ext('https://tatoeba.org','Tatoeba')+'，编号链接通往句子及贡献者。许可为 '+ext('https://creativecommons.org/licenses/by/2.0/fr/','CC BY 2.0 FR')+'。</p>')+
      '<p>语法原文来自 Evan Clan 与 OpenJLPT contributors。数据及本版改编内容按 '+ext('https://creativecommons.org/licenses/by-sa/4.0/','CC BY-SA 4.0')+' 分发。'+ext(snapshot.replace('/tree/','/blob/')+'/NOTICE.md','完整署名')+'</p></div></details>';
  }
  function render(){
    const view=route(),page=view==='card'&&!state.session?'home':view;
    one('#shelf').hidden=true;one('#shelfBtn').setAttribute('aria-expanded','false');
    const nav=page==='card'?'home':page;
    document.querySelectorAll('#nav a').forEach(link=>{if(link.dataset.view===nav)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');});
    const pages={home,card,review,browse,guide};
    app.innerHTML=pages[page]();
    if(page==='browse')listResult();
    updateNav();
  }
  function restorePosition(id){
    const el=Array.from(app.querySelectorAll('[data-entry]')).find(d=>d.dataset.entry===id);
    if(el)el.open=true;
  }
  function toggleStar(id,target){
    if(!items.has(id))return;
    patch(id,{star:!record(id).star,starAt:Math.max(Date.now(),record(id).starAt+1)});save();
    if(route()==='browse'){
      listResult();restorePosition(id);
    } else if(route()==='card'){
      target.innerHTML=record(id).star?'★':'☆';target.setAttribute('aria-pressed',String(record(id).star));target.setAttribute('aria-label',record(id).star?'取消收藏':'收藏本项');
    }
    toast(record(id).star?'已加入本册收藏。':'已取消收藏。');
  }
  async function copyPrompt(){
    const box=one('#practiceText');if(!box)return;
    try{if(!navigator.clipboard)throw Error();await navigator.clipboard.writeText(box.value);toast('已复制，可粘贴到项目对话。');}
    catch{box.focus();box.select();try{if(document.execCommand('copy')){toast('已复制，可粘贴到项目对话。');return;}}catch{}toast('文字已选中，可长按或使用复制快捷键。');}
  }
  function setStatus(value){
    filters.q='';filters.tag='';filters.status=statusSet.includes(value)?value:'all';filters.page=0;show('browse');
  }
  const actions={
    viewHome:()=>show('home'),viewReview:()=>show('review'),viewBrowse:()=>setStatus('all'),status:b=>setStatus(b.dataset.value),
    resume:()=>show('card'),
    unit:b=>{const i=Number(b.dataset.num),u=lessons[i];if(u)start(u.items,u.title,i);},
    new:()=>{const ids=incomingIds(),i=nextUnit(),u=lessons[i];if(u&&ids.length===5&&u.items.join('|')===ids.join('|'))start(ids,u.title,i);else start(ids,grammar?'本册新语法':'随机新词');},
    single:b=>start([b.dataset.id],'单项练习'),
    filtered:()=>{const results=filtered().slice(filters.page*pageSize);start(results.slice(0,5).map(e=>e.id),'当前查阅结果');},
    due:()=>start(dueIds().slice(0,5),'到期复习'),
    weak:()=>start(order().filter(i=>record(i).weak).sort((a,b)=>record(a).last-record(b).last).slice(0,5),'待巩固项'),
    starSet:()=>{const ids=order().filter(i=>record(i).star).sort((a,b)=>record(a).last-record(b).last||record(a).due-record(b).due);start(ids.slice(0,5),'我的收藏');},
    star:b=>toggleStar(b.dataset.id,b),
    reveal:()=>{if(state.session){state.session.show=true;render();one('[data-action="good"]')?.focus({preventScroll:true});}},
    again:()=>rate('again'),hard:()=>rate('hard'),good:()=>rate('good'),easy:()=>rate('easy'),
    reverse:()=>{state.settings.reverse=!state.settings.reverse;state.settingsAt.reverse=Math.max(Date.now(),(state.settingsAt.reverse||0)+1);if(state.session)state.session.show=false;save();render();},
    retry:()=>{const s=state.session;if(s)start(s.ids.filter((_,i)=>s.answers[i]==='again'),'重练本组');},
    quiz:b=>{const s=state.session,i=Number(b.dataset.num);if(s&&lessons[s.unit]&&s.quiz===null&&i>=0&&i<3){s.quiz=i;save(true);render();}},
    copy:copyPrompt,showAccount:()=>one('#cloudButton').click(),
    filter:b=>{filters.status=b.dataset.value;filters.page=0;one('#filterBtns').innerHTML=statusButtons();listResult();},
    clear:()=>setStatus('all'),
    prev:()=>{filters.page=Math.max(0,filters.page-1);listResult();one('#listResult').scrollIntoView({block:'start'});},
    next:()=>{filters.page++;listResult();one('#listResult').scrollIntoView({block:'start'});}
  };
  on(document,'click',evt=>{
    const b=evt.target.closest('[data-action]');
    if(b&&!b.disabled&&Object.hasOwn(actions,b.dataset.action)){actions[b.dataset.action](b);return;}
    if(evt.target.closest('#shelfBtn')){
      const open=one('#shelf').hidden;one('#shelf').hidden=!open;one('#shelfBtn').setAttribute('aria-expanded',String(open));return;
    }
    if(!evt.target.closest('.books')){one('#shelf').hidden=true;one('#shelfBtn').setAttribute('aria-expanded','false');}
  });
  on(document,'input',e=>{if(e.target.id==='searchBox'){filters.q=e.target.value;filters.page=0;listResult();}});
  on(document,'change',e=>{
    const t=e.target;
    if(t.id==='tagFilter'){filters.tag=t.value;filters.page=0;listResult();}
    if(t.id==='rubyToggle'||t.id==='romanToggle'){
      const setting=t.id==='rubyToggle'?'ruby':'roman';
      state.settings[setting]=t.checked;state.settingsAt[setting]=Math.max(Date.now(),(state.settingsAt[setting]||0)+1);save();
    }
  });
  on(document,'keydown',e=>{
    if(e.key==='Escape'&&!one('#shelf').hidden){one('#shelf').hidden=true;one('#shelfBtn').setAttribute('aria-expanded','false');one('#shelfBtn').focus();return;}
    if(e.repeat||e.ctrlKey||e.metaKey||e.altKey||route()!=='card'||!state.session||state.session.answers.length>=state.session.ids.length||e.target.closest('input,textarea,select,button,a,summary'))return;
    if(!state.session.show&&e.code==='Space'){e.preventDefault();actions.reveal();}
    else if(state.session.show&&e.key==='1')rate('again');
    else if(state.session.show&&e.key==='2')rate('hard');
    else if(state.session.show&&e.key==='3')rate('good');
    else if(state.session.show&&e.key==='4')rate('easy');
  });
  function initShelf(){
    const html=[];
    for(let n=5;n>=1;n--){html.push('<div class="shelfrow"><b>N'+n+'</b>');for(const k of ['Grammar','Vocabulary']){const label=k==='Grammar'?'语法':'词汇';
      if(n===book.level&&k===book.kind)html.push('<span aria-current="page">'+label+'</span>');
      else {
        const filename=n===5&&k==='Vocabulary'?'index.html':'N'+n+'_'+k+'.html';
        html.push('<a data-book-link href="./'+filename+'">'+label+'</a>');
      }
    }html.push('</div>');} one('#bookgrid').innerHTML=html.join('');
  }
  on(window,'hashchange',()=>{render();window.scrollTo(0,0);app.focus({preventScroll:true});});
  on(cloud.events,'book',event=>{
    if(event.detail!==key)return;
    const incoming=readState();
    if(state.session?.show && incoming.session && state.sessionAt===incoming.sessionAt)incoming.session.show=true;
    state=incoming;render();
  });
  const timer=setInterval(()=>{
    if(document.hidden)return;
    updateNav();
    if(route()==='review')render();
  },30_000);
  signal.addEventListener('abort',()=>{clearInterval(timer);clearTimeout(noticeTimer);},{once:true});
  initShelf();
  cloud.activate(key);
  render();
}
