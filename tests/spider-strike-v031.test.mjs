import test from 'node:test';
import assert from 'node:assert/strict';
import { testDocument } from './helpers/mmc-test-dom.mjs';
import { readCompendiumItems } from './helpers/read-compendium.mjs';
import { resolvePowerRoll } from '../scripts/power-rolls.mjs';
import { getPowerDamageFactor } from '../scripts/power-fantastic-damage.mjs';
import { syncPowerConditions, confirmPowerDamageFromCard } from '../scripts/power-conditions.mjs';
import { POWER_ESCAPE_RULES, attemptPowerEscape, listPowerEscapes, resolvePowerEscapeMessage, canReactToEscape, registerPowerEscapeHooks } from '../scripts/power-escapes.mjs';
import { rollSignature } from '../scripts/multi-target-combat.mjs';

const SYS = 'multiverse-d616';
const powers = readCompendiumItems('powers');
const spider = powers.find(p => p.name === 'Spider-Strike');
const gm = {id:'gm',isGM:true,active:true};
const player = {id:'player',isGM:false,active:true};
globalThis.window={innerWidth:1500,innerHeight:900,addEventListener(){}};
const {NativeActionHud} = await import('../scripts/native-action-hud.mjs');

function chat(id, flags={}, total=22, fantastic=true) {
  return {id,author:gm,rolls:[{total,isFantastic:fantastic,terms:[]}],
    getFlag:(_,key)=>flags[key],async setFlag(_,key,v){flags[key]=v;}};
}
function element(tag='div'){
  const el=testDocument.createElement(tag);
  const names=()=>el.className.split(/\s+/).filter(Boolean);
  el.classList={
    contains:c=>names().includes(c),add:c=>{el.className=[...names(),c].join(' ');},
    remove:c=>{el.className=names().filter(x=>x!==c).join(' ');},
    toggle(c,yes){if(yes)this.add(c);else this.remove(c);}
  };
  el.style.setProperty=(k,v)=>el.style[k]=v;
  el.removeAttribute=k=>delete el.attrs[k];
  el.closest=selectors=>{
    for(let e=el;e;e=e.parent)if(selectors.split(',').some(s=>e.matches(s.trim())))return e;
    return null;
  };
  return el;
}
function sceneFixture({fantastic=true,secondDefense=16,one=false}={}) {
  const scene={id:'s',tokens:new Map()};
  const docs=new Map(), users=new Map([[gm.id,gm],[player.id,player]]), posted=[];
  users.activeGM=gm;
  let sequence=0;
  function token(id,defense){
    const actor={id,uuid:'Actor.'+id,name:id,type:'character',effects:[],items:new Map(),statuses:new Set(),
      system:{abilities:{mle:{value:6,defense}},health:{value:60,max:60},focus:{value:30,max:30}},
      testUserPermission:u=>u?.id===player.id,getRollData(){return this.system;},
      async createEmbeddedDocuments(kind,entries){
        assert.equal(kind,'ActiveEffect');
        for(const data of entries)this.effects.push({...data,id:'fx'+(++sequence),parent:this});
      },
      async deleteEmbeddedDocuments(kind,ids){
        assert.equal(kind,'ActiveEffect');
        this.effects=this.effects.filter(e=>!ids.includes(e.id));
      }};
    const doc={id,uuid:'Scene.s.Token.'+id,documentName:'Token',actor,parent:scene};
    scene.tokens.set(id,doc);docs.set(doc.uuid,doc);docs.set(actor.uuid,actor);
    return doc;
  }
  const source=token('source',15), a=token('a',15), b=token('b',secondDefense);
  const power={...spider,id:'ownedPower'};
  source.actor.items.set(power.id,power);
  const refs=(one?[a]:[a,b]).map(t=>({uuid:t.uuid,actorUuid:t.actor.uuid}));
  const flags={itemId:power.id,targets:refs,attackTarget:resolvePowerRoll(power).attackTarget};
  const attack=chat('attack',flags,22,fantastic);
  attack.speaker={actor:source.id,scene:scene.id,token:source.id};
  const turns=[source,a,b].map(t=>({id:'c'+t.id,actor:t.actor,tokenId:t.id,sceneId:scene.id,
    state:{actionMax:1,reactionMax:1,actionUsed:0,reactionUsed:0}}));
  const combat={started:true,id:'combat',round:1,turn:0,turns,combatants:turns,combatant:turns[0]};
  globalThis.game={user:gm,users,combat,scenes:new Map([['s',scene]]),messages:new Map([[attack.id,attack]]),
    actors:new Map([...scene.tokens.values()].map(t=>[t.id,t.actor])),
    settings:{get:(_s,k)=>k==='nativeActionHudPersistent'?true:undefined},
    i18n:{lang:'pt-BR',localize:k=>k},multiverseD616:{turnTracker:{
      getState:c=>c.state,consumeReaction:async c=>++c.state.reactionUsed===1,consumeAction:async c=>++c.state.actionUsed===1}}};
  globalThis.fromUuid=async uuid=>docs.get(uuid);
  globalThis.document={createElement:element};
  globalThis.canvas={scene,tokens:{controlled:[]}};
  globalThis.CONST={DOCUMENT_OWNERSHIP_LEVELS:{OWNER:3}};
  globalThis.foundry={...globalThis.foundry,applications:{api:{DialogV2:{wait:async cfg=>cfg.buttons.find(b=>b.action==='action').callback({}, {})}}}};
  globalThis.ui={notifications:{error:assert.fail,warn:assert.fail}};
  globalThis.ChatMessage={getSpeaker:({actor})=>({actor:actor.id})};
  globalThis.CONFIG={statusEffects:[],Dice:{MarvelMultiverseRoll:class {
    constructor(formula){assert.match(formula,/@abilities\.mle\.value/);}
    async evaluate(){return this;}
    async toMessage(data){posted.push(data);return data;}
  }}};
  const hud=new NativeActionHud();
  const shortcuts=t=>{
    canvas.tokens.controlled=[{document:t,actor:t.actor}];
    const body=element();
    hud.renderPowers(body,t.actor);
    hud.decorateFavoriteShortcuts(body,t.actor);
    if(game.settings.get(SYS,'nativeActionHudPersistent'))hud.decoratePersistentHotbar(body);
    return body.children;
  };
  const buttons=t=>shortcuts(t).filter(b=>b.dataset.action==='escape');
  const confirm=(...targets)=>confirmPowerDamageFromCard(chat('damage'+(++sequence),{
    sourceMessageId:attack.id,damageApplication:{rollSignature:rollSignature(attack.rolls[0])}
  }),'full',targets.map(t=>({targetUuid:t.uuid,category:'health',delta:12})));
  const click=async(t,total,beforeResolve=()=>{})=>{
    game.user=player;
    const btn=buttons(t)[0];
    assert.ok(btn && !btn.disabled,'M disponível para o proprietário');
    const before=posted.length;
    await hud.onClick({target:btn.querySelector('img')});
    assert.equal(posted.length,before+1);
    const roll=chat('escape'+(++sequence),posted.at(-1).flags[SYS],total,false);
    roll.author=player;
    await beforeResolve(roll);
    game.user=gm;
    assert.equal(await resolvePowerEscapeMessage(roll),true);
    return roll;
  };
  return {a,b,source,attack,flags,turns,combat,buttons,shortcuts,confirm,click,docs,posted,hud};
}

test('compêndio atual: todas as teias com fuga explícita têm M e o TN do respectivo poder',()=>{
  const web=powers.filter(p=>/libertar-se da teia/i.test(p.system.effect));
  assert.ok(web.includes(spider));
  for(const p of web){
    const tn=Number(p.system.effect.match(/libertar-se da teia[^.]*?Melee[^.\d]*(\d+)/i)?.[1]);
    assert.ok(tn>0,p.name);
    assert.equal(POWER_ESCAPE_RULES[p.name]?.ability,'mle',p.name);
    assert.equal(POWER_ESCAPE_RULES[p.name].tn,tn,p.name);
  }
  assert.equal(POWER_ESCAPE_RULES['Spider-Strike'].tn,20);
  assert.deepEqual(POWER_ESCAPE_RULES['Spider-Strike'].statuses,['paralyzed']);
});

test('Spider-Strike: duas vítimas confirmadas recebem um M cada, falha 19 e sucesso 20 são independentes',async()=>{
  const {a,b,source,attack,turns,combat,buttons,confirm,click}=sceneFixture();
  await syncPowerConditions(attack);
  assert.equal(buttons(a).length+buttons(b).length,0);
  await confirm(a,b);await syncPowerConditions(attack);
  assert.equal(buttons(source).length,0);
  for(const t of [a,b]){
    assert.deepEqual(t.actor.effects.map(e=>e.statuses[0]),['mmrpg.paralyzed']);
    const bs=buttons(t);
    assert.equal(bs.length,1,'M em '+t.id);
    assert.equal(bs[0].dataset.escapeId,'attack|'+t.uuid);
    assert.match(bs[0].children[0].src,/icons\/m\.svg$/);
    assert.equal(bs[0].children[1].textContent,'Escapar: Spider-Strike');
    assert.match(bs[0].title,/Melee.*TN 20/);
    assert.equal(canReactToEscape(t.actor,listPowerEscapes(t.actor)[0]),true);
  }
  const failure=await click(a,19);
  assert.equal(failure.getFlag(SYS,'escapeResolution').success,false);
  assert.equal(turns[1].state.reactionUsed,1);
  assert.equal(buttons(a).length,1);
  combat.combatant=turns[1];combat.turn=1;
  const manual={id:'manual',statuses:['mmrpg.paralyzed'],flags:{}};
  a.actor.effects.push(manual);
  const success=await click(a,20);
  assert.equal(success.getFlag(SYS,'escapeAttempt').mode,'action');
  assert.equal(success.getFlag(SYS,'escapeResolution').removed,1);
  assert.equal(turns[1].state.actionUsed,1);
  assert.deepEqual(a.actor.effects,[manual]);
  assert.equal(buttons(a).length,0);
  assert.equal(buttons(b).length,1);
  assert.equal(turns[2].state.reactionUsed,0);
});

test('Spider-Strike: confirmar o segundo alvo depois da fuga do primeiro não recoloca a teia',async()=>{
  const {a,b,attack,buttons,confirm,click}=sceneFixture();
  await confirm(a);
  assert.equal(buttons(b).length,0);
  await click(a,21);
  assert.equal(buttons(a).length,0);
  await confirm(b);
  await syncPowerConditions(attack);
  assert.equal(buttons(a).length,0);
  assert.equal(a.actor.effects.length,0);
  assert.equal(buttons(b).length,1);
  attack.rolls[0].total=23;
  await syncPowerConditions(attack);
  assert.equal(buttons(b).length,0,'rerrolagem invalida a confirmação anterior');
  await confirm(a);
  assert.equal(buttons(a).length,1,'a nova rolagem confirmada pode prender novamente');
});

test('Spider-Strike: só o acerto Fantástico prende, com defesa e confirmação por alvo',async()=>{
  let e=sceneFixture({fantastic:false});
  assert.equal(getPowerDamageFactor(spider.name,{fantastic:false}),0.5);
  assert.equal(getPowerDamageFactor(spider.name,{fantastic:true}),1);
  await e.confirm(e.a,e.b);
  assert.equal(e.buttons(e.a).length+e.buttons(e.b).length,0);
  e=sceneFixture({secondDefense:30});
  await e.confirm(e.a,e.b);
  assert.equal(e.buttons(e.a).length,1);
  assert.equal(e.buttons(e.b).length,0);
  e=sceneFixture({one:true});
  await e.confirm(e.a);
  game.messages.clear();
  assert.equal(e.buttons(e.a).length,1,'efeito persistido sem card visível');
  e.a.actor.effects[0].disabled=true;
  assert.equal(e.buttons(e.a).length,0);
});

test('Spider-Strike: bloqueio, cura e automação desativada não prendem o alvo',async()=>{
  const {a,b,buttons,confirm}=sceneFixture();
  await confirmPowerDamageFromCard(chat('blocked',{sourceMessageId:'attack'}),'full',[
    {targetUuid:a.uuid,blocked:true,delta:0},{targetUuid:b.uuid,heal:true,delta:10}]);
  assert.equal(buttons(a).length+buttons(b).length,0);
  game.settings.get=(_,k)=>k==='automationPowerOverrides'?{'powerConditions::Spider-Strike':false}:undefined;
  await confirm(a,b);
  assert.equal(buttons(a).length+buttons(b).length,0);
});

test('HUD clássico e persistente: a fuga vem antes dos favoritos, mantém o TN e aceita clique no ícone',async()=>{
  for(const persistent of [false,true]){
    const {a,confirm,shortcuts,click}=sceneFixture({one:true});
    const items=[{id:'alpha',name:'Alpha',type:'power',system:{duration:'Instantâneo'}}];
    items.get=id=>items.find(i=>i.id===id);
    a.actor.items=items;
    const prefs={nativeActionHudFavorites:{[a.actor.uuid]:['power:alpha']},nativeActionHudPersistent:persistent};
    game.settings.get=(_,k)=>prefs[k];
    await confirm(a);
    const [m,fav]=shortcuts(a);
    assert.equal(m.dataset.action,'escape');
    assert.ok(fav.classList.contains('is-favorite'));
    assert.match(m.title,/Spider-Strike.*Melee contra TN 20/);
    assert.ok(m.classList.contains('is-hotbar-slot')===persistent);
    assert.equal(m.dataset.mmhtTitle,'Escapar: Spider-Strike');
    assert.equal(m.dataset.mmhtDesc,'Melee contra TN 20');
    await click(a,20);
    assert.deepEqual(shortcuts(a).map(b=>b.dataset.itemId),['alpha']);
  }
});

test('Uma oferta de Reação por alvo, sem gastar recursos ao escolher Depois',async t=>{
  const {a,b,confirm,buttons,turns}=sceneFixture();
  const handlers=new Map(),dialogs=[];
  t.mock.method(Hooks,'on',(name,fn)=>handlers.set(name,fn));
  registerPowerEscapeHooks();
  globalThis.foundry={applications:{api:{DialogV2:{wait:async cfg=>{
    dialogs.push(cfg.content);
    return cfg.buttons.find(b=>b.action==='later').callback({},{});
  }}}}};
  await confirm(a,b);
  game.user=player;
  const created=handlers.get('createActiveEffect');
  for(const doc of [a,b]){created(doc.actor.effects[0]);created(doc.actor.effects[0]);}
  await new Promise(done=>setTimeout(done,230));
  assert.equal(dialogs.length,2);
  assert.ok(dialogs.every(html=>html.includes('Spider-Strike') && html.includes('TN 20')));
  assert.equal(buttons(a).length+buttons(b).length,2);
  assert.equal(turns[1].state.reactionUsed+turns[2].state.reactionUsed,0);
});

test('Fuga continua possível sem o ataque no chat e preserva a teia de outra rolagem e efeitos expirados',async()=>{
  const {a,confirm,click,buttons}=sceneFixture({one:true});
  await confirm(a);
  const fx=a.actor.effects[0];
  const another={...fx,id:'other',flags:{[SYS]:{powerCondition:{...fx.flags[SYS].powerCondition,messageId:'other'}}}};
  const expired={...fx,id:'expired',duration:{expired:true}};
  a.actor.effects.push(another,expired);
  game.messages.clear();
  assert.equal(buttons(a).length,2);
  await click(a,20);
  assert.deepEqual(a.actor.effects.map(e=>e.id),['other','expired']);
  assert.equal(buttons(a).length,1);
});

// v0.3.2: use the real compendium documents, not same-name invented powers.
function auditedPower(id,options={}){
  const f=sceneFixture(options);
  const original=powers.find(p=>p._id===id);
  assert.ok(original,id);
  const item={...original,id:f.flags.itemId};
  f.source.actor.items.set(item.id,item);
  f.flags.attackTarget=resolvePowerRoll(item).attackTarget;
  for(const t of [f.a,f.b,f.source])for(const key of ['agl','res','vig','ego','log'])
    t.actor.system.abilities[key]={value:5,defense:15};
  if(item.name==='Coiling Crush')f.source.actor.effects.push({id:'conc',flags:{[SYS]:{concentrationPower:{itemId:item.id}}}});
  return {...f,item};
}
const affectedMulti=[
  ['3YPAuV8JaTpZ0cEy','Banging Heads — Martial Arts','prone'],
  ['zwMNsvxAe63Xdw8S','Flying Double Kick','prone'],
  ['491xrGpqoQAbGdGo','Dance of Death','bleeding'],
  ['LZGpOUPnHc7wRNKe','Orchestra of Overkill','bleeding'],
  ['UTTdPifPgsvPH09T','Snap Shooting','bleeding'],
  ['m7vO6YxeKIWBYlXf','Banging Heads — Super-Strength','prone'],
  ['x6SFDLzVRg3TuLvv','Ground-Shaking Stomp','prone'],
  ['XzTh6gejjmBpBDJk','Unrelenting Smash','prone'],
];
for(const [id,name,status] of affectedMulti)test('v0.3.2 / '+name+' / '+id+': confirmação parcial não ressuscita efeitos',async()=>{
  const f=auditedPower(id);
  assert.equal(await f.confirm(f.a),true);
  const [original]=f.a.actor.effects;
  assert.equal(original.flags[SYS].powerCondition.status,status);
  const manual={id:'manual',statuses:['mmrpg.'+status],flags:{}};
  f.a.actor.effects.push(manual);
  await f.a.actor.deleteEmbeddedDocuments('ActiveEffect',[original.id]);
  // Simulate document reload (no JS closure/old live effect required).
  f.flags.powerConditionApplication=structuredClone(f.flags.powerConditionApplication);
  assert.equal(await f.confirm(f.b),true);
  await syncPowerConditions(f.attack);
  assert.deepEqual(f.a.actor.effects,[manual]);
  assert.equal(f.b.actor.effects.length,1);
  assert.equal(f.b.actor.effects[0].flags[SYS].powerCondition.status,status);
  // Reconfirming the same attack must not restore a recovered condition.
  await f.confirm(f.a);
  assert.deepEqual(f.a.actor.effects,[manual]);
  // A distinct roll can reapply the condition, independently of manual ones.
  f.attack.rolls[0].total++;
  await f.confirm(f.a);
  assert.equal(f.a.actor.effects.length,2);
  assert.ok(f.a.actor.effects.includes(manual));
  assert.equal(f.b.actor.effects.length,0);
  // A new attack with the same result gets its own provenance.
  const next=chat('next',{itemId:f.flags.itemId,targets:f.flags.targets,attackTarget:f.flags.attackTarget},
    f.attack.rolls[0].total);
  next.speaker=f.attack.speaker;game.messages.set(next.id,next);
  assert.equal(await confirmPowerDamageFromCard(chat('next-damage',{sourceMessageId:next.id}),
    'full',[{targetUuid:f.a.uuid,delta:12,category:'health'}]),true);
  assert.equal(f.a.actor.effects.length,3);
  assert.ok(f.a.actor.effects.some(e=>e.flags?.[SYS]?.powerCondition?.messageId==='next'));
});

test('v0.3.2: DANO concorrente de dois alvos mantém ambos os comprovantes; jogador não confirma',async()=>{
  const f=auditedPower(affectedMulti[0][0]);
  game.user=player;
  assert.equal(await f.confirm(f.a),false);assert.equal(f.a.actor.effects.length,0);
  game.user=gm;
  assert.deepEqual(await Promise.all([f.confirm(f.a),f.confirm(f.b)]),[true,true]);
  assert.equal(f.flags.powerConditionDamage.results.length,2);
  assert.equal(f.a.actor.effects.length,1);
  assert.equal(f.b.actor.effects.length,1);
  assert.equal(f.flags.powerConditionApplication.entries.length,2);
});
test('v0.3.2: primeira confirmação de outro alvo preserva remoção feita em card anterior à atualização',async()=>{
  const f=auditedPower(affectedMulti[0][0]);
  await f.confirm(f.a);
  delete f.flags.powerConditionApplication; // legacy card
  await f.a.actor.deleteEmbeddedDocuments('ActiveEffect',f.a.actor.effects.map(e=>e.id));
  await f.confirm(f.b);
  assert.equal(f.a.actor.effects.length,0);
  assert.equal(f.b.actor.effects.length,1);
});
test('v0.3.2: condição expirada permanece ausente após nova confirmação',async()=>{
  const f=auditedPower(affectedMulti[1][0]);
  await f.confirm(f.a);
  const e=f.a.actor.effects[0];
  // Use the real expiry routine with a timed rule's provenance.
  const flag=e.flags[SYS].powerCondition;
  flag.expires='turn';flag.anchorId=f.turns[1].id;
  flag.witnessedTargetTurn='1:1:'+f.turns[1].id;
  f.combat.round=2;f.combat.turn=1;f.combat.combatant=f.turns[1];
  const {expirePowerConditions}=await import('../scripts/power-conditions.mjs');
  await expirePowerConditions(f.combat);assert.equal(f.a.actor.effects.length,0);
  await f.confirm(f.b);assert.equal(f.a.actor.effects.length,0);assert.equal(f.b.actor.effects.length,1);
});

test('v0.3.2 / Coiling Crush / RYfaKNoA6JPVpTEc: M funciona sem o card, falha e sucesso usam defesa real',async()=>{
  const f=auditedPower('RYfaKNoA6JPVpTEc',{one:true});
  f.source.actor.system.abilities.mle.defense=18;
  await syncPowerConditions(f.attack);
  const [hold]=f.a.actor.effects;assert.ok(hold);
  game.messages.delete(f.attack.id);
  const failed=await f.click(f.a,17);
  assert.equal(failed.getFlag(SYS,'escapeAttempt').targetNumber,18);
  assert.equal(failed.getFlag(SYS,'escapeResolution').success,false);
  assert.ok(f.a.actor.effects.includes(hold));
  f.combat.combatant=f.turns[1];f.combat.turn=1;
  const released=await f.click(f.a,18);
  assert.equal(released.getFlag(SYS,'escapeResolution').tn,18);
  assert.equal(released.getFlag(SYS,'escapeResolution').success,true);
  assert.equal(f.a.actor.effects.length,0);assert.equal(f.turns[1].state.actionUsed,1);
});
test('v0.3.2: Coiling Crush card removido entre clique e resolução; referência sintética do controlador',async()=>{
  const f=auditedPower('RYfaKNoA6JPVpTEc',{one:true});
  const source=f.source.actor;
  f.docs.delete(source.uuid);source.uuid=f.source.uuid+'.Actor.synthetic';f.docs.set(source.uuid,source);
  source.system.abilities.mle.defense=19;
  await syncPowerConditions(f.attack);
  const m=await f.click(f.a,19,()=>game.messages.delete(f.attack.id));
  assert.equal(m.getFlag(SYS,'escapeResolution').success,true);
  assert.equal(f.a.actor.effects.length,0);
});
test('v0.3.2: Coiling Crush sem controlador não gasta ação/reação e informa o jogador',async()=>{
  const f=auditedPower('RYfaKNoA6JPVpTEc',{one:true});
  await syncPowerConditions(f.attack);
  game.messages.delete(f.attack.id);f.docs.delete(f.source.actor.uuid);
  game.user=player;
  const warnings=[];ui.notifications.warn=m=>warnings.push(m);
  const [group]=listPowerEscapes(f.a.actor);
  assert.equal(await attemptPowerEscape(f.a.actor,group.id,{mode:'reaction'}),false);
  assert.equal(f.turns[1].state.reactionUsed,0);assert.equal(f.turns[1].state.actionUsed,0);
  assert.equal(f.posted.length,0);assert.equal(f.a.actor.effects.length,1);
  assert.match(warnings[0],/controlador/);
});

test('v0.3.2: confirmação de B não reavalia defesas de A nem remove efeito válido já aplicado',async()=>{
  const f=auditedPower(affectedMulti[0][0]);
  await f.confirm(f.a);
  const [e]=f.a.actor.effects;
  f.a.actor.system.abilities[f.flags.attackTarget].defense=99;
  await f.confirm(f.b);
  assert.deepEqual(f.a.actor.effects,[e]);
  assert.equal(f.b.actor.effects.length,1);
  // GM adjudication of the attack really changed; normal update reconciles.
  f.flags.multiTargetDecisionRollSignature=rollSignature(f.attack.rolls[0]);
  f.flags.multiTargetDecisions={[f.a.uuid]:'miss'};
  await syncPowerConditions(f.attack);
  assert.equal(f.a.actor.effects.length,0);
  assert.equal(f.b.actor.effects.length,1);
});

test('v0.3.3: three victims or a forged damage recipient never create Spider-Strike conditions',async()=>{
 const f=sceneFixture();
 const extra={...f.b,id:'c',uuid:'Scene.s.Token.c',actor:{...f.b.actor,id:'c',uuid:'Actor.c',effects:[]}};
 f.docs.set(extra.uuid,extra);f.b.parent.tokens.set(extra.id,extra);
 f.flags.targets.push({uuid:extra.uuid,actorUuid:extra.actor.uuid});
 assert.equal(await f.confirm(f.a,f.b,extra),false);
 await syncPowerConditions(f.attack);
 for(const t of [f.a,f.b,extra])assert.equal(t.actor.effects.length,0);
 f.flags.targets.pop();
 assert.equal(await f.confirm(extra),false);
 assert.equal(extra.actor.effects.length,0);
 await f.confirm(f.a,f.b);await syncPowerConditions(f.attack);
 assert.equal(f.buttons(f.a).length,1);assert.equal(f.buttons(f.b).length,1);assert.equal(f.buttons(extra).length,0);
});
