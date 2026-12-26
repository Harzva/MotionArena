/* Copyright 2026 OpenBot contributors. MIT. Original deterministic marble rules. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.ZumaEngine=factory();})(typeof globalThis==='object'?globalThis:this,function(){
'use strict';
const VERSION='zuma/1', WIDTH=900,HEIGHT=600,RADIUS=14,SPACING=29;
const PATH=[[70,90],[820,90],[820,245],[80,245],[80,400],[760,400],[760,510],[590,510]];
const SHOOTER={x:440,y:515};
const lengths=PATH.slice(1).map((p,i)=>Math.hypot(p[0]-PATH[i][0],p[1]-PATH[i][1]));
const LENGTH=lengths.reduce((a,b)=>a+b,0);
function point(distance){let d=Math.max(0,Math.min(distance,LENGTH));for(let i=0;i<lengths.length;i++){if(d<=lengths[i]){const t=d/lengths[i];return {x:PATH[i][0]+(PATH[i+1][0]-PATH[i][0])*t,y:PATH[i][1]+(PATH[i+1][1]-PATH[i][1])*t};}d-=lengths[i];}return {x:590,y:510};}
function random(s){s.rng=(Math.imul(s.rng,1664525)+1013904223)>>>0;return s.rng/4294967296;}
function ammo(s){const colors=[...new Set(s.balls.map(b=>b.color))];return colors.length?colors[Math.floor(random(s)*colors.length)]:0;}
function start(seed=1){if(!Number.isSafeInteger(seed))throw Error('Seed must be an integer');const s={rulesVersion:VERSION,seed,rng:seed>>>0,tick:0,progress:30,balls:[],nextId:1,score:0,removed:0,shots:0,misses:0,combo:0,status:'playing',log:[],lastEvent:null};for(let i=0;i<16;i++){const color=Math.floor(random(s)*4);for(let j=0;j<2;j++)s.balls.push({id:s.nextId++,color});}s.current=ammo(s);s.next=ammo(s);return s;}
function positions(s){return s.balls.map((b,i)=>({...b,...point(s.progress+i*SPACING),distance:s.progress+i*SPACING}));}
function aimFor(x,y){return ((Math.round(Math.atan2(y-SHOOTER.y,x-SHOOTER.x)*180/Math.PI/2)*2)%360+360)%360;}
function ray(s,angle){const r=angle*Math.PI/180,dx=Math.cos(r),dy=Math.sin(r);let hit=null;for(const [i,p] of positions(s).entries()){const vx=p.x-SHOOTER.x,vy=p.y-SHOOTER.y,t=vx*dx+vy*dy,perp=vx*vx+vy*vy-t*t;if(t<=0||perp>RADIUS*RADIUS)continue;const enter=t-Math.sqrt(Math.max(0,RADIUS*RADIUS-perp));if(!hit||enter<hit.t){const x=SHOOTER.x+dx*enter,y=SHOOTER.y+dy*enter,before=point(p.distance-3),after=point(p.distance+3),side=(x-p.x)*(after.x-before.x)+(y-p.y)*(after.y-before.y);hit={index:i,insert:i+(side>0?1:0),x,y,t:enter};}}return hit;}
function legalActions(s){if(s.status!=='playing')return [];return [{id:'wait',label:'推进时间'},{id:'swap',label:'交换弹珠'},...Array.from({length:180},(_,i)=>({id:'aim:'+i*2,label:'瞄准 '+i*2+'°'}))];}
function settle(s,index){let focus=index,combo=0;while(focus>=0&&focus<s.balls.length){let a=focus,b=focus;const color=s.balls[focus].color;while(a>0&&s.balls[a-1].color===color)a--;while(b+1<s.balls.length&&s.balls[b+1].color===color)b++;if(b-a+1<3)break;const count=b-a+1;s.balls.splice(a,count);combo++;s.removed+=count;s.score+=count*100*combo;focus=(a>0&&a<s.balls.length&&s.balls[a-1].color===s.balls[a].color)?a:-1;}s.combo=combo;return combo;}
function step(state,actionId){if(state.status!=='playing')throw Error('Round has ended');if(typeof actionId!=='string'||(!['wait','swap'].includes(actionId)&&!/^aim:(?:0|[1-9][0-9]*)$/.test(actionId)))throw Error('Illegal action');const angle=Number(actionId.slice(4));if(actionId.startsWith('aim:')&&(!Number.isInteger(angle)||angle<0||angle>=360||angle%2))throw Error('Illegal angle');const s=JSON.parse(JSON.stringify(state));s.tick++;s.lastEvent={type:actionId};s.combo=0;
if(actionId==='swap'){[s.current,s.next]=[s.next,s.current];}
else if(actionId.startsWith('aim:')){s.shots++;const hit=ray(s,angle);s.lastEvent={type:'shot',angle,hit,color:s.current};if(hit){s.balls.splice(hit.insert,0,{id:s.nextId++,color:s.current});settle(s,hit.insert);}else s.misses++;s.current=s.next;s.next=ammo(s);}
s.progress+=2;s.log.push(actionId);if(!s.balls.length){s.status='won';}else if(s.progress+(s.balls.length-1)*SPACING>=LENGTH||s.tick>=1800){s.status='lost';}return s;}
function choose(s){if(s.status!=='playing')throw Error('Round has ended');let best=null;for(let angle=0;angle<360;angle+=2){const h=ray(s,angle);if(!h)continue;const next=step(s,'aim:'+angle);let same=0;for(const i of [h.insert-1,h.insert])if(s.balls[i]?.color===s.current)same++;const value=(next.score-s.score)*100+same*200-next.balls.length;if(!best||value>best.value)best={value,id:'aim:'+angle};}return best?best.id:'wait';}
function observe(s){const {rng,seed,log,...publicState}=s;return JSON.parse(JSON.stringify({...publicState,positions:positions(s)}));}
function replay(seed,actions){if(!Array.isArray(actions)||actions.length>1800)throw Error('Invalid replay');return actions.reduce(step,start(seed));}
return {VERSION,WIDTH,HEIGHT,RADIUS,SPACING,PATH,SHOOTER,LENGTH,point,start,positions,aimFor,ray,legalActions,step,choose,observe,replay};
});
