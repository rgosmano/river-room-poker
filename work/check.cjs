const assert=require('node:assert/strict'),fs=require('node:fs');
const P=new Function(fs.readFileSync(__dirname+'/engine.js','utf8')+';return Poker')();
const cv=s=>s.split(' ').map(x=>'23456789TJQKA'.indexOf(x[0])+13*'shdc'.indexOf(x[1]));
for(const [s,cl] of [['As 2s 3s 4s 5s Kh Kh','Straight flush'],['As Ah Ad Ac 2d 4c 6s','Four of a kind'],['As Ah Ad Kc Kd Kh 6s','Full house'],['As 2s 4s 7s Js Jh 6d','Flush'],['As 2c 3d 4s 5c 8h Ks','Straight'],['As Ad Ah 7d 2s 3h Kc','Three of a kind'],['As Ah Ks Kh Qs Qh Jd','Two pair'],['As Ah 3d 4h Ks 9h 2s','One pair'],['Ac Jc 8h 6s 4d 3s 2d','High card']])assert.equal(P.handName(cv(s)),cl);
assert(P.evaluate(cv('2c 3h 4s 5s 6c'))>P.evaluate(cv('As 2d 3c 4s 5d')));
assert.equal(P.evaluate(cv('Ac Kd Qh Js Tc 7s 8s')),P.evaluate(cv('Ac Kd Qh Js Tc 2s 3s')));
function oracle5(h){
  let rs=h.map(P.rank).sort((a,b)=>b-a), counts=Object.entries(rs.reduce((m,r)=>(m[r]=(m[r]||0)+1,m),{})).map(([r,c])=>[c,+r]).sort((a,b)=>b[0]-a[0]||b[1]-a[1]);
  const flush=h.every(c=>P.suit(c)===P.suit(h[0])), st=counts.length===5?(rs[0]-rs[4]===4?rs[0]:rs.join(',')==='14,5,4,3,2'?5:0):0;
  const cat=flush&&st?8:counts[0][0]===4?7:counts[0][0]===3&&counts[1][0]===2?6:flush?5:st?4:counts[0][0]===3?3:counts[1][0]===2?2:counts[0][0]===2?1:0;
  let v=cat,tie=st?[st]:counts.map(([c,r])=>r);for(let i=0;i<5;i++)v=v*15+(tie[i]||0);return v;
}
for(let t=0;t<4000;t++){
  const h=new Set();while(h.size<7)h.add(Math.floor(52*Math.random()));
  const cards=[...h];let best=0;
  for(let i=0;i<7;i++)for(let j=i+1;j<7;j++)best=Math.max(best,oracle5(cards.filter((_,k)=>k!==i&&k!==j)));
  assert.equal(P.evaluate(cards),best);
}
function choose(l){
  let r=Math.random();if(l.raise&&r<.36)return {type:'raise',to:Math.random()<.3?l.max:l.min+Math.floor((l.max-l.min)*Math.random())};
  if(l.call&&r>.8)return {type:'fold'};return {type:l.call?'call':'check'};
}
let actions=0,side=0;
for(let k=0;k<15000;k++){
  let g=P.newHand({num:k,btn:k%4,p:Array.from({length:4},()=>({stack:1+Math.floor(Math.random()*200)}))}),steps=0;
  const init=g.p.reduce((n,p)=>n+p.start,0);
  assert.equal(new Set([...g.d,...g.p.flatMap(p=>p.hole)]).size,52);
  while(!g.done){
    assert(++steps<120);const p=g.p[g.turn];assert(!p.fold&&p.stack>0);
    const l=P.legal(g,g.turn);P.act(g,g.turn,choose(l));actions++;
    assert(g.p.every(p=>p.stack>=0&&p.bet>=0&&p.total>=0));
  }
  assert.equal(g.p.reduce((n,p)=>n+p.stack,0),init);
  assert.equal(g.payout.reduce((n,x)=>n+x.amount,0),P.pot(g));
  if(g.payout.filter(x=>!x.refund).length>1)side++;
}
// Raising rights after a short all-in and after two cumulative short raises.
function fixture(){let g=P.newHand();g.st=1;g.board=cv('2c 4d 7h');g.turn=0;g.level=0;g.inc=2;g.p.forEach(p=>Object.assign(p,{stack:100,total:2,bet:0,acted:null,fold:false}));return g;}
let g=fixture();g.p[1].stack=15;P.act(g,0,{type:'raise',to:10});P.act(g,1,{type:'raise',to:15});P.act(g,2,{type:'call'});P.act(g,3,{type:'call'});assert.equal(g.turn,0);assert.equal(P.legal(g,0).raise,false);
g=fixture();g.p[1].stack=15;g.p[2].stack=20;P.act(g,0,{type:'raise',to:10});P.act(g,1,{type:'raise',to:15});P.act(g,2,{type:'raise',to:20});P.act(g,3,{type:'call'});assert(P.legal(g,0).raise);
// Side pot, uncalled return, and odd chip left of the button.
g=fixture();g.board=cv('2c 4d 7h 9s Jd');g.p.forEach((p,i)=>Object.assign(p,{hole:cv(['Ac Ad','Kc Kd','Qc Qd','Tc Td'][i]),stack:0,total:[20,50,80,5][i],fold:i===3}));P.settle(g);assert.deepEqual(g.won,[65,60,30,0]);
g=fixture();g.btn=1;g.board=cv('Ac Kd Qh Js Tc');g.p.forEach((p,i)=>Object.assign(p,{stack:0,total:5,fold:i===1||i===3}));g.p[1].total=4;P.settle(g);assert.deepEqual(g.won,[9,0,10,0]);
let botHands=0;g=null;
for(let k=0;k<300;k++){g=P.newHand(g);while(!g.done){let i=g.turn;const a=P.advise(g,i,true);assert(Number.isFinite(a.eq));P.act(g,i,a);}botHands++;}
console.log(JSON.stringify({evaluatorComparisons:4000,randomHands:15000,actions,sidePotHands:side,botHands,fixtures:'passed'}));
