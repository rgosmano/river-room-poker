const $ = id => document.getElementById(id);
const pct = v => Math.round(100*v)+'%';
const signed = n => (n>0?'+':'')+n;
const sn = n => String(n).padStart(3,'0');
const cardsText = a => a.map(Poker.face).join(' ');
const key = 'riverroom.practice.v1';
let session, saveIssue=false;
try {session=JSON.parse(localStorage.getItem(key)||'null');}catch{saveIssue=true;}
if(!session || session.version!==1 || !session.game?.p || !Array.isArray(session.archive)){
  session={version:1,game:Poker.newHand(),archive:[],hands:0,net:0,decisions:0,speed:'Standard',lessons:{}};
}
let g=session.game,view='table',chapter=0,timer=null,preview=null,showCoach=false,modal=null,selectedSize=null,quizResponse=null,returnFocus=null,chartPos='CO';
function save(){try{localStorage.setItem(key,JSON.stringify(session));}catch{saveIssue=true;}}
function card(c){return '<span class="card '+([1,2].includes(Poker.suit(c))?'redcard':'')+'" aria-label="'+Poker.face(c)+'"><b>'+Poker.ranks[c%13].replace('T','10')+'</b><em>'+Poker.suits[Poker.suit(c)]+'</em></span>';}
function playerSeat(i){
  const p=g.p[i],pos=Poker.pos(g,i),shown=i===0||(g.done&&!p.fold&&g.p.filter(v=>!v.fold).length>1);
  return '<div class="seat s'+i+(p.fold?' folded':'')+(g.turn===i?' acting':'')+'">'+(shown?'<div class="hole">'+p.hole.map(card).join('')+'</div>':'<div class="backpair" aria-label="Two hidden cards"><i class="back"></i><i class="back"></i></div>')+
  '<div class="plaque" title="'+Poker.styles[i]+'"><span class="avatar" aria-hidden="true">'+['♠','M','E','J'][i]+'</span><div><div class="seatname">'+p.name+' <span class="seatpos">'+pos+'</span></div><div class="stack">'+p.stack+' chips</div></div></div>'+
  '<span class="last">'+(p.fold?'Folded':p.last || (g.turn===i?(i===0?'Your turn':'Thinking…'):(!p.stack&&!g.done?'All-in':p.bet&&!g.done?'Posted '+p.bet:'')))+'</span></div>';
}
function board(){return Array.from({length:5},(_,i)=>i<g.board.length?card(g.board[i]):'<span class="slot" aria-hidden="true">♢</span>').join('');}
function wording(a){return a.type==='raise'?(a.level?'Raise to ':'Bet ')+a.to:a.type==='call'?'Call '+a.call:a.type==='check'?'Check':'Fold';}
function head(k,title,sub,right=''){return '<div class="pagehead"><div><div class="kicker">'+k+'</div><h1>'+title+'</h1><p class="sub">'+sub+'</p></div>'+right+'</div>';}
function feed(log,all=false){
  let prev=-1;return (all?log:log.slice(-12)).map(e=>{
    const tag=e.st!==prev?'<div class="feedstreet">'+Poker.streets[e.st]+'</div>':'';prev=e.st;
    return tag+'<div class="logline"><span>'+Poker.names[e.i]+'</span><span>'+e.msg+'</span></div>';
  }).join('');
}
function decision(){
  if(g.done)return '<div class="between"><div><h3>'+outcome(g)+'</h3><p class="hintline">Hand '+sn(g.num)+' complete</p></div></div><div class="actions"><button data-do="review">Review hand</button><button class="primary" data-do="next">Deal next hand →</button></div>';
  if(g.turn!==0)return '<h3>'+Poker.names[g.turn]+' is thinking<span aria-hidden="true">…</span></h3><p class="hintline">'+Poker.styles[g.turn]+' · '+Poker.pos(g,g.turn)+'</p><button class="thinbtn" data-do="skip">'+(g.p[0].fold?'Finish hand':'Skip to my decision')+' →</button>';
  const l=Poker.legal(g,0),type=l.call?'Call '+l.call:'Check',raise=g.level?'Raise':'Bet';
  if(selectedSize===null)selectedSize=Math.max(l.min,Math.min(l.max,g.st===0?(g.level===2?5:g.level*3):g.level+Math.round((Poker.pot(g)+l.call)*.5)));
  return '<div class="between"><h3>Your decision</h3><span class="pill">'+Poker.pos(g,0)+' · '+(g.st?Poker.handName([...g.p[0].hole,...g.board]):cardsText(g.p[0].hole))+'</span></div><p class="hintline">'+(l.call?l.call+' chips to call.':'You can check for free.')+' You have '+g.p[0].stack+' chips behind.</p><div class="actions"><button class="foldbtn" data-do="fold" '+(!l.call?'disabled':'')+'>Fold</button><button class="callbtn" data-do="pass">'+type+'</button><button class="primary" id="raiseBtn" data-do="raise" '+(!l.raise?'disabled':'')+'>'+raise+(l.raise?' '+(g.level?'to ':'')+selectedSize:'')+'</button></div>'+
  (l.raise?'<div class="raisebox"><div class="quick"><label>'+raise+' size <input id="size" type="number" step="1" min="'+l.min+'" max="'+l.max+'" value="'+selectedSize+'"></label><button data-size="min">Min</button><button data-size="half">½ pot</button><button data-size="pot">Pot</button><button data-size="all">All-in</button></div><div id="sizeError" class="warning" role="status" hidden></div></div>':'');
}
function coach(){
  const own=g.turn===0&&!g.done, l=own?Poker.legal(g,0):null;
  let body='<div class="contextgrid"><div class="metric"><small>Your position</small><b>'+Poker.pos(g,0)+'</b></div><div class="metric"><small>Call price</small><b>'+(l?(l.call?l.call+' chips':'Free'):'—')+'</b></div></div>';
  if(own && showCoach){
    const a=getAdvice();body+='<p class="coachtxt"><strong>'+wording(a)+'</strong> · '+pct(a.eq)+' estimated equity. '+a.why+'</p><button class="coachbtn" data-do="hint">Hide hint</button>';
  }else if(own){body+='<p class="coachtxt">Choose your play first, or ask the coach for a range-based read.</p><button class="coachbtn" data-do="hint">◇ &nbsp; Reveal a hint</button>';}
  else body+='<p class="coachtxt">'+(g.done?'Your decisions are ready to review.':'The coach will weigh the price, position and opposing ranges when action reaches you.')+'</p>';
  const completed=g.reviews.filter(a=>a.st<g.st);
  if(!g.done&&completed.length)body+='<button class="coachbtn" data-do="streetReview">Review completed streets →</button>';
  return body;
}
function table(){
  const speed='<label class="speed">Bot pace <select id="speed">'+['Standard','Quick','Instant'].map(x=>'<option '+(session.speed===x?'selected':'')+'>'+x+'</option>').join('')+'</select></label>';
  return head('Live practice','Practice table','No-limit Texas Hold’em &nbsp;·&nbsp; Four-handed cash game',speed)+
  '<div class="layout"><section class="panel"><div class="panelhead between"><div><span class="handnum">Hand '+sn(g.num)+'</span><span class="pill street">'+(g.done?'Complete':Poker.streets[g.st])+'</span></div><span class="blind">Blinds <b>1 / 2</b> &nbsp;·&nbsp; Play chips</span></div><div class="arena"><div class="felt"></div><div class="centerfelt"><div class="potbadge"><i class="chipicon"></i> Pot &nbsp;'+Poker.pot(g)+'</div><div class="boards" aria-label="Community cards">'+board()+'</div></div>'+[1,2,3,0].map(playerSeat).join('')+'</div><div class="decision">'+decision()+'</div></section>'+
  '<aside class="rail"><section class="railbox"><div class="railtop"><span class="symbol">◇</span><h2>Decision coach</h2></div>'+coach()+'</section><section class="railbox"><div class="railtop"><span class="symbol">≡</span><h2>Table action</h2></div><div class="feed" id="feed">'+feed(g.log)+'</div></section><section class="railbox"><div class="between" style="margin-bottom:14px"><h2>Your practice</h2><button class="thinbtn" data-nav="archive">History ↗</button></div><div class="sessionstats"><div><b>'+session.hands+'</b><small>Hands played</small></div><div><b>'+session.decisions+'</b><small>Decisions</small></div><div><b>'+signed(session.net)+'</b><small>Net chips</small></div></div></section></aside></div><p class="practicefoot">'+(saveIssue?'Browser storage is unavailable. Progress lasts for this visit.':'Progress saves in this browser when local storage is available.')+'</p>';
}
function outcome(h){
  const paid=h.payout.filter(x=>!x.refund), ws=[...new Set(paid.flatMap(x=>x.winners))];
  if(ws.length>1){return paid.every(x=>x.winners.length>1)?'Split pot':'Shared pots';}
  const winner=ws[0]??h.p.findIndex(p=>!p.fold);
  return (winner===0?'You win':Poker.names[winner]+' wins')+' '+paid.reduce((a,x)=>a+x.amount,0)+' chips';
}
function sourceList(){return '<details class="sources"><summary>Sources and further reading</summary>'+sources.map(x=>'<a target="_blank" rel="noopener" href="'+x[2]+'">'+x[0]+' · '+x[1]+' ↗</a>').join('')+'</details>';}
function mathLab(){return '<section class="example"><div class="kicker">Pot odds calculator</div><div class="inline-lab"><label>Pot before bet<input type="number" min="0" id="labPot" value="60"></label><label>Opponent bet<input type="number" min="0" id="labBet" value="30"></label></div><p id="labResult">Call 30 to contest 120. Break even at 25% equity.</p></section>';}
function rangeChart(){
  let cells='',cutoff={CO:.50,BTN:.39,SB:.44}[chartPos],opened=0;
  const rs=Poker.ranks.split('').reverse();
  for(let row=0;row<13;row++)for(let col=0;col<13;col++){
    const suited=row<col,pair=row===col,cards=[12-row,12-col+(suited?0:13)],raise=Poker.quality(cards)>=cutoff;
    if(raise)opened+=pair?6:suited?4:12;
    const label=rs[Math.min(row,col)]+rs[Math.max(row,col)]+(pair?'':suited?'s':'o');
    cells+='<span class="'+(raise?'openhand':'')+'" title="'+label+' · '+(raise?'Raise':'Fold')+'">'+label+'<i class="sr">'+(raise?' raise':' fold')+'</i></span>';
  }
  return '<section class="example"><div class="kicker">Opening range explorer</div><h3 style="margin-top:0">First in at 100 BB</h3><p>Choose a seat to see the trainer’s baseline when everyone before you has folded. Highlighted hands open for a raise. Pairs run diagonally, suited hands above, offsuit below.</p><div class="choices">'+['CO','BTN','SB'].map(x=>'<button aria-pressed="'+(chartPos===x)+'" data-chart="'+x+'">'+x+'</button>').join('')+'</div><div class="rangegrid">'+cells+'</div><p class="snap">'+(opened/1326*100).toFixed(1)+'% of starting combinations open from '+chartPos+'. This practice chart uses a simplified hand score. Re-evaluate borderline hands against the players in the blinds.</p></section>';
}
function lessonContent(c){return c.sections.map(([t,s])=>'<h3>'+t+'</h3><p>'+s+'</p>').join('')+'<div class="example"><div class="kicker">Worked hand</div><p>'+c.example+'</p></div>';}
function guide(){
  const c=chapters[chapter];let prev='';
  return head('Study library','Strategy guide',Object.keys(session.lessons).length+' of '+chapters.length+' chapter checks passed')+'<div class="guidegrid"><aside class="panel toc" aria-label="Chapters">'+chapters.map((l,i)=>{
    const grp=l.group===prev?'':'<div class="tocgroup">'+l.group+'</div>';prev=l.group;
    return grp+'<button data-chapter="'+i+'" class="'+(i===chapter?'selected':'')+'">'+(session.lessons[i]?'✓ &nbsp;':'')+l.title+'</button>';
  }).join('')+'</aside><article class="panel article"><div class="kicker">'+c.group+' · Chapter '+(chapter+1)+'</div><h2>'+c.title+'</h2><p class="intro">'+c.intro+'</p>'+lessonContent(c)+(chapter===3?mathLab():chapter===2?rangeChart():'')+
  '<div class="quiz"><div class="kicker">Check your read</div><p>'+c.q+'</p><div class="choices">'+c.opts.map((v,i)=>'<button data-quiz="'+i+'">'+v+'</button>').join('')+'</div><p role="status">'+(quizResponse===null?'':quizResponse===c.answer?'<span class="correct">Correct.</span> '+c.why:'<span class="wrong">Try again.</span> Revisit the worked hand above.')+'</p></div>'+sourceList()+'<div class="study-nav"><button data-chapter="'+(chapter-1)+'" '+(!chapter?'disabled':'')+'>← Previous</button>'+(chapter===chapters.length-1?'<button class="primary" data-nav="table">Practice a hand →</button>':'<button class="primary" data-chapter="'+(chapter+1)+'">Next chapter →</button>')+'</div></article></div>';
}
function archive(){
  return head('Session notebook','Hand history','Revisit your last 120 hands, one decision at a time.')+'<section class="panel sheet">'+(session.archive.length?session.archive.map((h,i)=>{
    const net=h.p[0].stack-h.p[0].start;
    return '<button class="archrow" data-history="'+i+'"><b>#'+sn(h.num)+'</b><span class="cardtext">'+cardsText(h.p[0].hole)+'</span><span>'+outcome(h)+'</span><span class="'+(net>=0?'positive':'negative')+'">'+signed(net)+' &nbsp; ›</span></button>';
  }).join(''):'<div class="empty"><h2>Your first hand is at the table</h2><p class="muted">Completed hands appear here with the board, betting action and decision reviews.</p><button class="primary" data-nav="table">Return to table</button></div>')+'</section>';
}
function review(h){
  if(h.partial)return '<div class="dialoghead between"><div><div class="kicker">Hand '+sn(h.num)+' · Live review</div><h2 id="dialogTitle">Completed streets</h2></div><button class="thinbtn" data-do="close">Close ×</button></div>'+decisionCards(h.reviews)+'<div class="dialogfoot"><button class="primary" data-do="close">Resume hand →</button></div>';
  const hero=h.p[0],net=hero.stack-hero.start,sd=h.p.filter(p=>!p.fold).length>1;
  return '<div class="dialoghead between"><div><div class="kicker">Hand '+sn(h.num)+' · Debrief</div><h2 id="dialogTitle">Hand review</h2></div><button class="thinbtn" data-do="close" aria-label="Close review">Close ×</button></div><div class="resultsummary"><h3>'+outcome(h)+'</h3><p>Your result <b class="'+(net>=0?'positive':'negative')+'">'+signed(net)+' chips</b> · '+(sd?'Showdown':'Won by folds')+'</p><p>Board &nbsp;<span class="cardtext">'+(cardsText(h.board)||'No community cards')+'</span></p><div class="showrow">'+h.p.map((p,i)=>i===0||(!p.fold&&sd)?'<span>'+p.name+' · '+cardsText(p.hole)+(sd&&!p.fold?' · '+Poker.handName([...p.hole,...h.board]):'')+'</span>':'').join('')+'</div>'+
  (h.payout.some(x=>x.refund)||new Set(h.payout.filter(x=>!x.refund).map(x=>x.winners.join(','))).size>1?h.payout.map(x=>'<div class="showrow">'+(x.refund?'Uncalled return':'Pot layer')+' · '+x.amount+' → '+x.winners.map(i=>Poker.names[i]).join(' + ')+'</div>').join(''):'')+'</div><div class="between"><h3>Your decisions</h3><span class="label">'+h.reviews.length+' reviewed</span></div>'+
  decisionCards(h.reviews)+'<p class="coachtxt">Coach picks use estimated ranges and betting rules. They use only information available at the decision and do not establish a solver-optimal play. Earlier streets can require additional bets to realize equity.</p><details class="reviewactions"><summary>Full action history</summary>'+feed(h.log,true)+'</details><div class="dialogfoot"><button data-do="close">Close review</button>'+(h.num===g.num&&g.done?'<button class="primary" data-do="next">Deal next hand →</button>':'')+'</div>';
}
function decisionCards(reviews){
  return reviews.map((a,i)=>{
    const same=a.type===a.play.type, diff=same&&a.type==='raise'&&a.to!==a.play.to;
    let sizing='';
    if(diff)sizing=a.play.to>a.to?'Your larger size asks more of weaker hands. Identify the worse hands that would still call before choosing it.':'Your smaller size gives opponents a cheaper continue. Consider whether you want more calls or a higher price for draws.';
    const ev=a.endsBetting?(a.eq*(a.pot+a.call)-a.call):null;
    return '<section class="reviewcard"><div class="kicker">'+Poker.streets[a.st]+' · Decision '+(i+1)+'</div><p class="snap">'+a.position+' · '+a.opp+' opponent'+(a.opp===1?'':'s')+' · '+a.stack+' behind · Pot '+a.pot+' · '+a.call+' to call</p><p class="snap">Your cards '+cardsText(a.hole)+' &nbsp;|&nbsp; Board '+(cardsText(a.board)||'Undealt')+'</p><p class="snap">'+(a.actionLine||'First to act on this street')+'</p><h3>You chose '+wording({...a,...a.play}).toLowerCase()+'</h3><p class="read">Coach pick · '+wording(a)+(a.close?' · Close decision':'')+'</p><p>'+a.why+'</p>'+(sizing?'<p>'+sizing+'</p>':'')+'<p class="snap" style="margin:8px 0 0">Estimated equity '+pct(a.eq)+' · '+(a.call?'Break-even call equity '+pct(a.odds):'No call required')+(a.hinted?' · Hint viewed':'')+'</p>'+(ev!==null?'<p class="snap">Estimated call value vs. folding: '+signed(Math.round(ev*10)/10)+' chips, assuming the modeled opponent range.</p>':'')+'</section>';
  }).join('')||'<p class="coachtxt">Action ended before you had a betting decision.</p>';
}
function openReview(h){returnFocus=document.activeElement;modal=h;render();}
function getAdvice(){if(!preview)preview=Poker.advise(g,0);return preview;}
function finish(){
  if(!g.done || session.archive[0]?.num===g.num)return;
  session.archive.unshift(g);session.archive=session.archive.slice(0,120);session.hands++;session.decisions+=g.reviews.length;session.net+=g.p[0].stack-g.p[0].start;modal=g;
}
function schedule(){clearTimeout(timer);if(view==='table'&&!modal&&!g.done&&g.turn!==0){
  timer=setTimeout(()=>botStep(false),{Standard:950,Quick:320,Instant:20}[session.speed]||950);
}}
function render(){
  const top=$('main');top.innerHTML=view==='table'?table():view==='guide'?guide():archive();
  document.querySelectorAll('.nav').forEach(n=>{n.classList.toggle('active',n.dataset.nav===view);if(n.dataset.nav===view)n.setAttribute('aria-current','page');else n.removeAttribute('aria-current');});
  if($('feed'))$('feed').scrollTop=$('feed').scrollHeight;
  const root=$('modalRoot');root.innerHTML=modal?'<div class="overlay"><section class="dialog" role="dialog" aria-modal="true" aria-labelledby="dialogTitle">'+review(modal)+'</section></div>':'';
  $('shell').inert=!!modal;
  if(modal){root.querySelector('button').focus({preventScroll:true});}
  schedule();
}
function botStep(skip){
  clearTimeout(timer);
  do{if(g.done||g.turn===0)break;const i=g.turn,a=Poker.advise(g,i,true);Poker.act(g,i,a);}
  while(skip&&!g.done&&g.turn!==0);
  finish();save();render();
}
function hero(type){
  if(g.done||g.turn!==0)return;
  const a=getAdvice(),l=Poker.legal(g,0),play={type:type==='pass'?(l.call?'call':'check'):type,to:selectedSize};
  if(play.type==='raise'){
    play.to=Number($('size').value);
    if(!Number.isInteger(play.to)||play.to<l.min||play.to>l.max){const el=$('sizeError');el.hidden=false;el.textContent='Enter a whole-chip amount from '+l.min+' to '+l.max+'.';return;}
  }
  g.reviews.push({...a,play,hinted:!!a.hinted});Poker.act(g,0,play);
  preview=null;showCoach=false;selectedSize=null;finish();save();render();
}
function closeModal(){modal=null;render();if(returnFocus?.isConnected)returnFocus.focus();else (document.querySelector('[data-do="review"]')||document.querySelector('.nav.active'))?.focus();}
document.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b||b.disabled)return;
  if(b.dataset.nav){view=b.dataset.nav;render();window.scrollTo(0,0);return;}
  if(b.dataset.chapter!==undefined){chapter=Number(b.dataset.chapter);quizResponse=null;render();window.scrollTo(0,0);return;}
  if(b.dataset.chart){chartPos=b.dataset.chart;const y=window.scrollY;render();window.scrollTo(0,y);document.querySelector('[data-chart="'+chartPos+'"]').focus({preventScroll:true});return;}
  if(b.dataset.quiz!==undefined){quizResponse=Number(b.dataset.quiz);if(quizResponse===chapters[chapter].answer){session.lessons[chapter]=true;save();}const y=window.scrollY;render();window.scrollTo(0,y);return;}
  if(b.dataset.history!==undefined){openReview(session.archive[Number(b.dataset.history)]);return;}
  if(b.dataset.size){
    const l=Poker.legal(g,0),n={min:l.min,half:g.level+Math.round((Poker.pot(g)+l.call)/2),pot:g.level+Poker.pot(g)+l.call,all:l.max}[b.dataset.size];
    selectedSize=Math.max(l.min,Math.min(l.max,n));render();return;
  }
  switch(b.dataset.do){
    case 'raise':case 'pass':case 'fold':hero(b.dataset.do);break;
    case 'skip':botStep(true);break;
    case 'hint':showCoach=!showCoach;if(showCoach)getAdvice().hinted=true;render();break;
    case 'review':openReview(g);break;
    case 'streetReview':openReview({partial:true,num:g.num,reviews:g.reviews.filter(a=>a.st<g.st)});break;
    case 'close':closeModal();break;
    case 'next':if(!g.done)break;modal=null;g=Poker.newHand(g);session.game=g;view='table';preview=null;selectedSize=null;showCoach=false;finish();save();render();window.scrollTo(0,0);break;
  }
});
document.addEventListener('input',e=>{
  if(e.target.id==='size'){selectedSize=Number(e.target.value);$('raiseBtn').textContent=(g.level?'Raise to ':'Bet ')+e.target.value;$('sizeError').hidden=true;}
  if(['labPot','labBet'].includes(e.target.id)){const p=Number($('labPot').value),b=Number($('labBet').value);$('labResult').textContent=p>=0&&b>0?'Call '+b+' to contest '+(p+2*b)+'. Break even at '+pct(b/(p+2*b))+' equity.':'Enter a nonnegative pot and a positive bet.';}
});
document.addEventListener('change',e=>{if(e.target.id==='speed'){session.speed=e.target.value;save();schedule();}});
document.addEventListener('keydown',e=>{
  if(modal&&e.key==='Escape'){closeModal();return;}
  if(modal&&e.key==='Tab'){
    const els=[...$('modalRoot').querySelectorAll('button, summary, a[href]')],first=els[0],last=els.at(-1);
    if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
  }
});
finish();save();render();
