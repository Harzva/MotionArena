"use strict";
const engine=require('./upstream/engine.js');
function wrap(raw,botIds){
 const ended=['won','lost'].includes(raw.status);
 return {game:'zuma',botIds:[...botIds],current:0,turn:raw.tick,payload:raw,
  result:ended?{winnerBotIds:raw.status==='won'?[botIds[0]]:[],scores:{[botIds[0]]:raw.score},details:{status:raw.status,score:raw.score,tick:raw.tick}}:null};
}
function start(ids,seed=1){
 if(!Array.isArray(ids)||ids.length!==1||typeof ids[0]!=='string'||!ids[0])throw Error('Zuma requires one player');
 return wrap(engine.start(seed),ids);
}
function legalActions(state){return state.result?[]:engine.legalActions(state.payload);}
function observe(state){return {...engine.observe(state.payload),game:'zuma',currentBotId:state.result?null:state.botIds[0],result:structuredClone(state.result)};}
function apply(state,actionId){
 if(!legalActions(state).some(action=>action.id===actionId))throw Error('Illegal Zuma action');
 const raw=engine.step(state.payload,actionId);
 return {state:wrap(raw,state.botIds),event:{...raw.lastEvent,turn:raw.tick,actionId,botId:state.botIds[0]}};
}
function choose(state){return engine.choose(state.payload);}
module.exports={start,observe,legalActions,apply,choose};
