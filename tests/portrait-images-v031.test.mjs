import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {portraitSource,watchPortrait,onPortraitError,markPortraitUnavailable,PORTRAIT_FALLBACK} from '../scripts/portrait-images.mjs';

function image(src){
  let writes=0;
  return {tagName:'IMG',naturalWidth:0,complete:true,getAttribute:k=>k==='src'?src:null,
    get src(){return src},set src(value){writes++;src=value},get writes(){return writes},
    addEventListener(type,cb){assert.equal(type,'error');this.error=()=>cb({target:this});}};
}
test('Retratos: falha em uma visualização evita novas requisições na mesma sessão durante dois minutos', t=>{
  let now=1000;
  t.mock.method(Date,'now',()=>now);
  const doc=Object.freeze({img:'worlds/demo/missing.webp'});
  const img=image(doc.img);
  assert.equal(portraitSource(doc.img),doc.img);
  watchPortrait(img);
  assert.equal(img.src,PORTRAIT_FALLBACK);
  img.error();
  assert.equal(img.writes,1,'sem ciclo se falhar também o ícone padrão');
  for(let i=0;i<30;i++)assert.equal(portraitSource(doc.img),PORTRAIT_FALLBACK);
  assert.equal(portraitSource('worlds/demo/ok.webp'),'worlds/demo/ok.webp');
  now+=120001;
  assert.equal(portraitSource(doc.img),'worlds/demo/missing.webp');
});
test('Retratos: a troca de personagem durante o carregamento não invalida a nova imagem',()=>{
  const img=image('worlds/demo/valid.webp');
  img.complete=false;
  watchPortrait(img);img.error();
  img.complete=true;img.naturalWidth=128;
  img.error();
  assert.equal(img.writes,0);
  assert.equal(portraitSource(img.src),img.src);
  onPortraitError({target:{tagName:'DIV'}});
  assert.equal(portraitSource(null),PORTRAIT_FALLBACK);
  markPortraitUnavailable('worlds/demo/probe.webp');
  assert.equal(portraitSource('worlds/demo/probe.webp'),PORTRAIT_FALLBACK);
});
test('Templates de ficha não enviam o objeto system ao console ao renderizar',()=>{
  for(const file of ['actor/actor-character','item/item-item','item/item-weapon']){
    const html=readFileSync(new URL('../templates/'+file+'-sheet.hbs',import.meta.url),'utf8');
    assert.doesNotMatch(html,/\{\{\s*log\s+system\s*\}\}/);
  }
});

test('Iniciativa compacta: 12 atualizações depois do erro preservam a imagem provisória e aceitam uma troca imediata',async()=>{
  const hooks=new Map(),listeners=new Map(),dom=new Map();
  const on=(k,fn)=>hooks.set(k,fn);
  globalThis.Hooks={on,once:on};
  globalThis.foundry={utils:{escapeHTML:String}};
  globalThis.requestAnimationFrame=fn=>fn();
  globalThis.window={innerWidth:1500,innerHeight:900,addEventListener(){}};
  globalThis.document={body:{appendChild:n=>dom.set(n.id,n)},getElementById:id=>dom.get(id),
    createElement:()=>({style:{removeProperty(){}},setAttribute(){},addEventListener:(k,f)=>listeners.set(k,f)})};
  const src='worlds/demo/gone.webp';
  const token={id:'tok',texture:{src}};
  const actor={id:'a',img:src};
  const member={id:'c',name:'A',initiative:15,token,actor};
  const scene={id:'s'};
  globalThis.canvas={scene};
  globalThis.game={system:{id:'multiverse-d616'},ready:true,user:{isGM:true},settings:{get:()=>undefined},
    combat:{id:'combat',started:true,round:1,turn:0,scene,turns:[member],combatant:member}};
  await import('../scripts/combat/compact-combat-display.mjs');
  hooks.get('ready')();
  const strip=dom.get('m616-compact-initiative');
  assert.ok(strip.innerHTML.includes(src));
  const failedImage=image(src);
  listeners.get('error')({target:failedImage});
  assert.equal(failedImage.src,PORTRAIT_FALLBACK);
  for(let i=0;i<12;i++){
    game.combat.round++;
    hooks.get('updateCombat')();
    assert.ok(strip.innerHTML.includes(PORTRAIT_FALLBACK));
    assert.ok(!strip.innerHTML.includes(src));
  }
  assert.equal(actor.img,src);
  assert.equal(token.texture.src,src);
  token.texture.src='worlds/demo/replacement.webp';
  hooks.get('updateToken')(token,{texture:token.texture});
  assert.ok(strip.innerHTML.includes(token.texture.src));
});
