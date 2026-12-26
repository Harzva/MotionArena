const e=require('../engine');
const seeds=[1,2,3,4,17,42,99,2026];
const records=seeds.map(seed=>{let s=e.start(seed);while(s.status==='playing')s=e.step(s,e.choose(s));return {seed,status:s.status,score:s.score,steps:s.tick,shots:s.shots,replay:s.log};});
console.log(JSON.stringify({schema:'openbot.zuma-benchmark/1',rulesVersion:e.VERSION,controller:'deterministic-rule-policy',simulation:true,realModelCalls:0,sampleCount:records.length,records},null,2));
