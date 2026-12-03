const Poker = (() => {
  const names = ['You', 'Mara', 'Ellis', 'Juno'];
  const styles = ['Hero', 'Tight-aggressive', 'Loose-passive', 'Loose-aggressive'];
  const streets = ['Preflop', 'Flop', 'Turn', 'River'];
  const classes = ['High card','One pair','Two pair','Three of a kind','Straight','Flush','Full house','Four of a kind','Straight flush'];
  const ranks = '23456789TJQKA', suits = '♠♥♦♣';
  const rank = c => c % 13 + 2, suit = c => Math.floor(c / 13);
  const face = c => ranks[c % 13].replace('T','10') + suits[suit(c)];
  const sum = a => a.reduce((v,x)=>v+x,0);
  const pot = g => sum(g.p.map(p=>p.total));
  function shuffle() {
    const d = Array.from({length:52},(_,i)=>i), buf = new Uint32Array(1);
    for(let i=51;i>0;i--){
      const bound = 4294967296 - 4294967296 % (i+1);
      do { crypto.getRandomValues(buf); } while(buf[0]>=bound);
      const j=buf[0]%(i+1); [d[i],d[j]]=[d[j],d[i]];
    }
    return d;
  }
  function straight(mask){
    if(mask & (1<<14)) mask |= 2;
    let run = mask & (mask<<1) & (mask<<2) & (mask<<3) & (mask<<4);
    return run ? 31-Math.clz32(run) : 0;
  }
  function score(cat, rs){
    let n=cat;
    for(let i=0;i<5;i++) n=n*15+(rs[i]||0);
    return n;
  }
  function evaluate(cards){
    const counts=new Uint8Array(15), sm=[0,0,0,0], sc=[0,0,0,0];
    let mask=0;
    for(const c of cards){const r=rank(c),s=suit(c); counts[r]++; sm[s]|=1<<r; sc[s]++; mask|=1<<r;}
    const groups=[[],[],[],[],[]], all=[];
    for(let r=14;r>=2;r--) if(counts[r]){groups[counts[r]].push(r);all.push(r);}
    const fs=sc.findIndex(x=>x>=5), sf=fs>=0?straight(sm[fs]):0;
    if(sf) return score(8,[sf]);
    if(groups[4].length){const q=groups[4][0];return score(7,[q,all.find(r=>r!==q)]);}
    const t=groups[3][0], pair=all.find(r=>r!==t&&counts[r]>=2);
    if(t&&pair) return score(6,[t,pair]);
    if(fs>=0) return score(5,all.filter(r=>sm[fs]&(1<<r)));
    const st=straight(mask); if(st) return score(4,[st]);
    if(t) return score(3,[t,...all.filter(r=>r!==t).slice(0,2)]);
    if(groups[2].length>=2){const [a,b]=groups[2];return score(2,[a,b,all.find(r=>r!==a&&r!==b)]);}
    if(pair) return score(1,[pair,...all.filter(r=>r!==pair).slice(0,3)]);
    return score(0,all);
  }
  function handName(cards){return classes[Math.floor(evaluate(cards)/15**5)];}
  function pos(g,i){return ['BTN','SB','BB','CO'][(i-g.btn+4)%4];}
  function pay(p,n){p.stack-=n;p.bet+=n;p.total+=n;}
  function line(g,i,msg,kind='',to=0){g.log.push({st:g.st,i,msg,kind,to});}
  function newHand(old){
    const d=shuffle(), num=old?old.num+1:1, btn=old?(old.btn+1)%4:1;
    const p=names.map((name,i)=>{
      const stack=old?.p[i].stack||200;
      return {name,stack,start:stack,hole:[d.pop(),d.pop()],bet:0,total:0,fold:false,acted:null,last:''};
    });
    const g={num,btn,p,d,board:[],st:0,level:2,inc:2,turn:0,done:false,log:[],reviews:[],payout:[]};
    for(const [offset,amt] of [[1,1],[2,2]]){
      const i=(btn+offset)%4, n=Math.min(p[i].stack,amt);pay(p[i],n);line(g,i,'posts '+n,'blind',n);
    }
    advance(g,(btn+2)%4);
    return g;
  }
  const active=g=>g.p.filter(p=>!p.fold);
  function legal(g,i){
    const p=g.p[i], others=g.p.filter((q,j)=>i!==j&&!q.fold), match=Math.max(0,...others.map(q=>q.bet+q.stack));
    const max=p.bet+p.stack, min=g.level+g.inc;
    const call=Math.min(p.stack,Math.max(0,Math.min(g.level,match)-p.bet));
    const open=p.acted===null||g.level-p.acted>=g.inc;
    const raise=open&&match>g.level&&others.some(q=>q.stack>0)&&max>g.level;
    return {call,raise,min:Math.min(min,max),max,check:call===0};
  }
  function act(g,i,a){
    if(g.done||g.turn!==i)throw Error('Action out of turn');
    const p=g.p[i],l=legal(g,i);
    if(a.type==='fold' && l.call){p.fold=true;p.last='Fold';line(g,i,'folds','fold');}
    else if(a.type==='call' && l.call){pay(p,l.call);p.last='Call '+l.call;line(g,i,'calls '+l.call+(p.stack?'':' · all-in'),'call',p.bet);}
    else if(a.type==='check' && !l.call){p.last='Check';line(g,i,'checks','check');}
    else if(a.type==='raise'&&l.raise&&Number.isInteger(a.to)&&a.to>=l.min&&a.to<=l.max){
      const was=g.level, delta=a.to-was;pay(p,a.to-p.bet);
      g.inc=Math.max(g.inc,delta);g.level=a.to;
      p.last=(was?'Raise to ':'Bet ')+a.to;line(g,i,(was?'raises to ':'bets ')+a.to+(p.stack?'':' · all-in'),'raise',a.to);
    } else throw Error('Illegal action');
    p.acted=g.level;
    advance(g,i);
  }
  function advance(g,after){
    while(true){
      const live=active(g), able=live.filter(p=>p.stack>0);
      if(live.length===1){settle(g);return;}
      for(let k=1;k<=4;k++){
        const i=(after+k)%4,p=g.p[i];
        if(!p.fold&&p.stack>0 && ((able.length>1 && p.acted===null)||p.bet<Math.min(g.level,Math.max(...live.filter(q=>q!==p).map(q=>q.bet+q.stack))))){g.turn=i;return;}
      }
      if(g.st===3){settle(g);return;}
      g.st++;g.d.pop();
      for(let j=0;j<(g.st===1?3:1);j++)g.board.push(g.d.pop());
      g.level=0;g.inc=2;
      g.p.forEach(p=>{p.bet=0;p.acted=null;if(!p.fold)p.last='';});
      after=g.btn;
    }
  }
  function settle(g){
    const levels=[...new Set(g.p.map(p=>p.total).filter(Boolean))].sort((a,b)=>a-b);
    let prev=0; g.payout=[];g.won=[0,0,0,0];
    for(const n of levels){
      const paid=g.p.map((p,i)=>p.total>=n?i:-1).filter(i=>i>=0),amount=(n-prev)*paid.length;
      prev=n;
      let eligible=paid.filter(i=>!g.p[i].fold),winners=eligible;
      if(paid.length===1) winners=paid;
      else if(eligible.length>1){
        const vals=eligible.map(i=>evaluate([...g.p[i].hole,...g.board])),best=Math.max(...vals);
        winners=eligible.filter((i,j)=>vals[j]===best);
      }
      winners.sort((a,b)=>(a-g.btn+3+4)%4-(b-g.btn+3+4)%4);
      winners.forEach((i,k)=>{const award=Math.floor(amount/winners.length)+(k<amount%winners.length?1:0);g.p[i].stack+=award;g.won[i]+=award;});
      g.payout.push({amount,winners,refund:paid.length===1});
    }
    g.done=true;g.turn=-1;
  }
  // A deliberately simple ordering for four-handed cash practice, in [0,1].
  function quality(h){
    let [a,b]=h.map(rank).sort((a,b)=>b-a);
    if(a===b)return .53+(a-2)*.038;
    return Math.min(.97,.025*(a-2)+.025*(b-2)+(a>=11?.09:0)+(a===14?.08:0)+(suit(h[0])===suit(h[1])?.11:0)+(a-b<=2?.08:0));
  }
  function visiblePot(g,i){
    const limit=g.p[i].total+g.p[i].stack;
    return sum(g.p.map(p=>Math.min(p.total,limit)));
  }
  function publicRange(g,i){
    let raises=0,floor=0;
    const style=[0,.07,-.08,-.04][i], position=pos(g,i);
    for(const e of g.log.filter(e=>e.st===0)){
      if(e.kind==='raise')raises++;
      if(e.i!==i)continue;
      if(e.kind==='raise')floor=Math.max(floor,raises===1?({BTN:.39,CO:.50,SB:.44,BB:.63})[position]+style:raises===2?.84+style/3:.92+style/3);
      if(e.kind==='call')floor=Math.max(floor,(raises>=2?.68:raises===1?.45:.31)+style);
    }
    return {floor,post:g.log.filter(e=>e.i===i&&e.st>0&&['raise','call'].includes(e.kind))};
  }
  function drawPotential(h,board){
    if(board.length<3||board.length>4)return false;
    const all=[...h,...board],mask=all.reduce((m,c)=>m|(1<<rank(c))|(rank(c)===14?2:0),0);
    if(h.some(c=>all.filter(x=>suit(x)===suit(c)).length===4))return true;
    if(straight(mask))return false;
    const boardMask=board.reduce((m,c)=>m|(1<<rank(c))|(rank(c)===14?2:0),0);
    let outs=0;
    for(let r=2;r<=14;r++){
      const bit=(1<<r)|(r===14?2:0);
      if(!(mask&(1<<r))&&straight(mask|bit)>straight(boardMask|bit))outs++;
    }
    return outs>1;
  }
  function weightedRange(deck,r,g){
    const pairs=[],edges=[];let weight=0;
    for(let a=0;a<deck.length;a++)for(let b=0;b<a;b++){
      const h=[deck[a],deck[b]],q=quality(h);
      let w=q>=r.floor?1:q>=r.floor-.10?.22:r.floor>.75?.008:.045;
      for(const e of r.post){
        const board=g.board.slice(0,e.st+2),cat=Math.floor(evaluate([...h,...board])/15**5);
        const boardCat=Math.floor(evaluate(board)/15**5), pairOnBoard=board.some(c=>h.some(x=>rank(c)===rank(x)));
        const personal=cat>boardCat || pairOnBoard || rank(h[0])===rank(h[1]);
        const strong=personal&&cat>=2, pair=personal&&cat>=1, draw=drawPotential(h,board);
        const top=pair && (h.some(x=>rank(x)===Math.max(...board.map(rank))) || (rank(h[0])===rank(h[1])&&rank(h[0])>Math.max(...board.map(rank))));
        w*=strong?1:top?.79:pair?(e.kind==='call'?.58:.28):draw?.45:(e.kind==='call'?.09:.12);
      }
      weight+=w;pairs.push(h);edges.push(weight);
    }
    return {pairs,edges,weight};
  }
  function samplePair(range,used){
    while(true){
      const x=Math.random()*range.weight;let lo=0,hi=range.edges.length-1;
      while(lo<hi){const mid=(lo+hi)>>1;if(range.edges[mid]<=x)lo=mid+1;else hi=mid;}
      const h=range.pairs[lo];if(!used.has(h[0])&&!used.has(h[1]))return h;
    }
  }
  function equity(g,i,trials){
    const known=[...g.p[i].hole,...g.board], deck=Array.from({length:52},(_,k)=>k).filter(c=>!known.includes(c));
    const rivals=g.p.map((p,j)=>!p.fold&&j!==i?publicRange(g,j):null).filter(Boolean);
    const ranges=rivals.map(r=>weightedRange(deck,r,g));
    let total=0;
    for(let t=0;t<trials;t++){
      const used=new Set(),opponents=[];
      for(const r of ranges){
        const hole=samplePair(r,used);used.add(hole[0]);used.add(hole[1]);opponents.push(hole);
      }
      const board=g.board.slice();while(board.length<5){const c=deck[Math.floor(Math.random()*deck.length)];if(!used.has(c)){used.add(c);board.push(c);}}
      const me=evaluate([...g.p[i].hole,...board]),others=opponents.map(h=>evaluate([...h,...board]));
      if(others.every(s=>s<=me))total+=1/(1+others.filter(s=>s===me).length);
    }
    return total/trials;
  }
  function advise(g,i,bot=false){
    const l=legal(g,i),p=g.p[i], position=pos(g,i), q=quality(p.hole), opp=active(g).length-1;
    const ep=visiblePot(g,i),odds=l.call/(ep+l.call||1), eq=equity(g,i,bot?60:900);
    const pref=g.st===0, unopened=pref&&g.level===2;
    let type=l.call?'call':'check', why='',close=false;
    const inPosition=position==='BTN'||g.p.every((v,j)=>j===i||v.fold||!v.stack||((j-g.btn+3+4)%4)<((i-g.btn+3+4)%4));
    const noise=bot?(Math.random()-.5)*.18:0, style=bot?[0,.08,-.09,-.04][i]:0;
    const deep=Math.min(p.stack,Math.max(...g.p.filter(v=>v!==p&&!v.fold).map(v=>v.stack)));
    const limps=g.log.filter(e=>e.st===0&&e.kind==='call').length;
    let target=pref?(unopened?5+2*limps:Math.round(g.level*(inPosition?3:3.5))):Math.round(g.level+(ep+l.call)*(eq>.76?.70:.52));
    target=Math.min(l.max,Math.max(l.min,target));
    const edge=eq-odds, margin=g.st===3||l.call===p.stack?0:(inPosition?.025:.065);
    if(unopened){
      const cutoff=({BTN:.39,CO:.50,SB:.44,BB:.63})[position]+style+.025*limps;
      close=Math.abs(q-cutoff)<.065;
      if(l.raise&&q+noise>=cutoff){type='raise';why='A raise can win the blinds and build a pot against weaker hands. Your '+position+' seat and '+limps+' limper'+(limps===1?'':'s')+' shape the suggested size.';}
      else if(!l.raise&&l.call&&eq>=odds){type='call';why='Raising is unavailable and your estimated equity covers the price of continuing.';}
      else if(!l.call){type='check';why='You can see the flop for free from the big blind. Raising would build a larger pot with a marginal holding.';}
      else if((bot&&i===2&&q+noise>.28)||(unopened&&limps&&position==='SB'&&q>.35)){type='call';why='The small price and existing callers make completing reasonable. Keep the pot small when you miss.';}
      else {type='fold';why='This hand falls below the practice opening range from '+position+'. Weak kickers and acting early can make later streets expensive.';}
    }else if(l.call){
      const value=pref?q+noise>(g.level>=16?.945:.865)+style/3:eq+noise>(opp>1?.74:.70)+style/2 && edge>.23;
      if(value&&l.raise){type='raise';why='Your hand is strong against the range suggested by the action. Raise for value if enough weaker hands can continue at this size.';}
      else if(edge+noise<margin+style*.4 || (pref && g.level>=8 && q+noise<.54+style && l.call>ep*.16)){
        type='fold';why=edge<0?'The estimated share of the pot falls short of the call price. Folding preserves the chips you would have to add.':'The immediate price understates the difficulty of realizing equity against this action. Domination and future bets favor a fold.';}
      else{type='call';why=margin===0?'Your estimated share covers the price. Calling keeps weaker hands in and avoids isolating yourself against stronger holdings.':'The price and estimated equity support continuing. A call keeps the pot manageable while preserving weaker hands in the opposing range.';}
      close=Math.abs(edge-margin)<.055;
    } else {
      const value=eq+noise>(opp===1?.61:.52)+style*.5;
      const semi=opp===1&&inPosition&&drawPotential(p.hole,g.board)&&eq>.28&&deep>ep*.75;
      const bluff=bot&&i!==2&&opp===1&&Math.random()<(i===3?.17:.08);
      if(l.raise&&(value||semi||bluff)){type='raise';why=value?'Worse hands can continue against a moderate value bet. Size with the remaining stacks and the number of opponents in mind.':'A semi-bluff can fold out better hands now, and your draw can improve when called. Checking back is attractive against a persistent caller.';if(semi&&!value)close=true;}
      else{type='check';why='Checking realizes equity without growing the pot. Against this many opponents, a bet needs enough worse calls or better folds.';}
      close=close||Math.abs(eq-(opp===1?.61:.52))<.07;
    }
    if(type==='raise'&&deep<ep*.8&&!pref)target=Math.min(l.max,Math.max(l.min,g.level+deep));
    const actionLine=g.log.filter(e=>e.st===g.st).map(e=>names[e.i]+' '+e.msg).join(' → ');
    const endsBetting=(g.st===3||l.call===p.stack||!g.p.some(v=>v!==p&&!v.fold&&v.stack>0))&&opp===1&&l.call>0;
    return {type,to:type==='raise'?target:0,eq,odds,why,close,call:l.call,pot:ep,st:g.st,board:g.board.slice(),hole:p.hole.slice(),position,opp,stack:p.stack,level:g.level,deep,actionLine,endsBetting};
  }
  return {names,styles,streets,classes,ranks,suits,rank,suit,face,pos,pot,quality,evaluate,handName,newHand,legal,act,advise,settle,equity};
})();
