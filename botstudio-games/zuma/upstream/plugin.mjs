// Adapted from OpenBot game-space plugin, baseline 2ab79ea7 (MIT).
export const name='openbot-game-zuma';
export const inject=['tools'];
export function apply(ctx,config){
 const {botId,turnRef}=config, allowed=new Set(config.actionIds);
 ctx.effect(()=>ctx.tools.register({name:'game_play',description:'Choose one legal Zuma action for this fixed simulation step.',parameters:{type:'object',properties:{actionId:{type:'string',maxLength:40}},required:['actionId'],additionalProperties:false},output:{schema:{type:'string'},render:(_args,value)=>[{type:'text',text:value}]},async execute(args){if(!args||typeof args!=='object'||Object.keys(args).length!==1||!allowed.has(args.actionId))throw Error('Illegal Zuma action');return JSON.stringify({botId,turnRef,actionId:args.actionId});}}));
}
