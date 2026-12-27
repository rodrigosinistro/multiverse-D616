import {magicSources,windsRadius} from './lot31-magic-rules.mjs';
import {weatherSources,weatherRadiusSpaces} from './lot29-weather-rules.mjs';
// Client-side drawing only: no scene writes, no permission changes.
export function weatherAreaPolygon(scene,token,diameter){
 const g=Number(scene?.grid?.size)||100, r=weatherRadiusSpaces(diameter)*g;
 const c={x:Number(token.x)+Number(token.width??1)*g/2,y:Number(token.y)+Number(token.height??1)*g/2};
 const rect=scene?.dimensions?.sceneRect??globalThis.canvas?.dimensions?.sceneRect;
 if(!rect||![r,c.x,c.y,rect.x,rect.y,rect.width,rect.height].every(Number.isFinite)||r<=0||rect.width<=0||rect.height<=0)return [];
 const x=rect.x,y=rect.y,X=x+rect.width,Y=y+rect.height;
 const corners=[{x,y},{x:X,y},{x:X,y:Y},{x,y:Y}];
 if(corners.every(p=>Math.hypot(p.x-c.x,p.y-c.y)<=r))return corners;
 if(Math.hypot(c.x-Math.max(x,Math.min(X,c.x)),c.y-Math.max(y,Math.min(Y,c.y)))>=r)return [];
 // Include exact intersections with the map's edges in the sampled circle.
 const angles=Array.from({length:512},(_,i)=>i*Math.PI/256);
 for(const bound of [x,X]){const v=(bound-c.x)/r;if(Math.abs(v)<=1){const a=Math.acos(v);angles.push(a,2*Math.PI-a);}}
 for(const bound of [y,Y]){const v=(bound-c.y)/r;if(Math.abs(v)<=1){const a=Math.asin(v);angles.push((a+2*Math.PI)%(2*Math.PI),Math.PI-a);}}
 let points=angles.sort((a,b)=>a-b).map(a=>({x:c.x+r*Math.cos(a),y:c.y+r*Math.sin(a)}));
 for(const [axis,bound,sign] of [['x',x,1],['x',X,-1],['y',y,1],['y',Y,-1]]){
  const out=[];for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length],inside=p=>(p[axis]-bound)*sign>=0,A=inside(a),B=inside(b);if(A)out.push(a);if(A!==B){const t=(bound-a[axis])/(b[axis]-a[axis]);out.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,[axis]:bound});}}points=out;
 }
 return points;
}
let root=null,signature='',queued=false,epoch=0;
export function clearWeatherOverlay(){epoch++;queued=false;if(root){root.parent?.removeChild(root);root.destroy?.({children:true});root=null;}signature='';}
export function refreshWeatherOverlay(){
 const c=globalThis.canvas,scene=c?.scene,host=c?.interface,P=globalThis.PIXI;
 if(!scene||!host?.addChild||!P?.Graphics||!P?.Container){clearWeatherOverlay();return;}
 const zones=[...weatherSources(scene),...magicSources(scene).filter(z=>z.state.kind==='winds').map(z=>({...z,state:{...z.state,level:5,diameter:windsRadius(z.token.actor)/528}}))].filter(z=>globalThis.game?.user?.isGM||!z.token.hidden);
 const rect=scene.dimensions?.sceneRect??c.dimensions?.sceneRect;
 const next=JSON.stringify([scene.id,scene.grid?.size,[rect?.x,rect?.y,rect?.width,rect?.height],zones.map(({token:t,state:s})=>[t.id,t.x,t.y,t.width,t.height,s.level,s.diameter])]);
 if(next===signature&&root?.parent===host)return;
 clearWeatherOverlay();if(!zones.length)return;
 const group=new P.Container();group.eventMode='none';group.interactiveChildren=false;group.name='m616-weather-area';
 try{for(const {token,state} of zones){const pts=weatherAreaPolygon(scene,token,state.diameter);if(pts.length<3)continue;const flat=pts.flatMap(p=>[p.x,p.y]),color=[0,0x55b5ed,0x427dcc,0x9a73e8,0xdb8560,0x57c7ae][state.level];const graphic=new P.Graphics();graphic.eventMode='none';if(typeof graphic.poly==='function')graphic.poly(flat).fill({color,alpha:.085}).stroke({color,width:3,alpha:.8});else graphic.lineStyle(3,color,.8).beginFill(color,.085).drawPolygon(flat).endFill();group.addChild(graphic);}
 host.addChild(group);root=group;signature=next;}catch(e){group.destroy?.({children:true});console.warn('[D616] Área climática visual:',e);}
}
function schedule(){if(queued)return;queued=true;const generation=epoch;const run=()=>{if(generation!==epoch)return;queued=false;refreshWeatherOverlay();};if(typeof requestAnimationFrame==='function')requestAnimationFrame(run);else queueMicrotask(run);}
export function registerWeatherOverlay(hooks=globalThis.Hooks){for(const name of ['canvasReady','createActiveEffect','updateActiveEffect','deleteActiveEffect','createToken','updateToken','deleteToken','updateActor','updateItem','deleteItem','updateScene'])hooks.on(name,schedule);hooks.on('canvasTearDown',clearWeatherOverlay);schedule();}
