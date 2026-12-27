/** Minimal DOM simulation for wizard interaction tests; intentionally not a browser.
 * Implements only the selectors, children and delegated events used by these tests.
 */
const camel=s=>s.replace(/-([a-z])/g,(_,c)=>c.toUpperCase());
class Element{
  constructor(tag){this.tagName=tag.toLowerCase();this.children=[];this.dataset={};this.attrs={};this.parent=null;this.listeners={};this.scrollTop=0;this.value='';this.disabled=false;this.className='';this._html='';this.style={};this.selectionEnd=0;}
  appendChild(child){if(child.parent)child.parent.children=child.parent.children.filter(c=>c!==child);child.parent=this;this.children.push(child);return child;}
  append(...nodes){for(const n of nodes)this.appendChild(n);}
  replaceChildren(...nodes){for(const n of this.children)n.parent=null;this.children=[];for(const n of nodes)this.appendChild(n);}
  setAttribute(name,value=''){this.attrs[name]=String(value);if(name.startsWith('data-'))this.dataset[camel(name.slice(5))]=String(value);if(name==='class')this.className=String(value);if(name==='disabled')this.disabled=true;if(name==='value')this.value=String(value);if(name==='name')this.name=String(value);}
  set innerHTML(html){
    this._html=String(html);this.replaceChildren();
    // Parse only the interactive elements of stored markup, leaving display
    // text in innerHTML. Real layout/accessibility are verified separately.
    for(const match of this._html.matchAll(/<(input|button|textarea|div)\b([^>]*?)>/gi)){
      const [_,tag,attributes]=match;
      const el=new Element(tag);
      for(const a of attributes.matchAll(/([\w-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)){
        el.setAttribute(a[1],a[2]??a[3]??a[4]??'');
      }
      this.appendChild(el);
    }
  }
  get innerHTML(){return this._html;}
  matches(sel){
    if(sel.startsWith('.'))return this.className.split(/\s+/).includes(sel.slice(1));
    if(sel.startsWith('#'))return this.attrs.id===sel.slice(1);
    const m=sel.match(/^([a-z]+)?\[([\w-]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\]]+)))?\]$/i);
    if(m){
      const [,tag,key,a,b,c]=m;if(tag&&tag!==this.tagName)return false;
      const v=a??b??c;
      const got=this.attrs[key]??(key.startsWith('data-')?this.dataset[camel(key.slice(5))]:this[key]);
      return v===undefined?got!==undefined:got===v;
    }
    return this.tagName===sel;
  }
  querySelectorAll(sel){const result=[];for(const child of this.children){if(child.matches(sel))result.push(child);result.push(...child.querySelectorAll(sel));}return result;}
  querySelector(sel){return this.querySelectorAll(sel)[0]??null;}
  closest(sel){for(let e=this;e;e=e.parent)if(e.matches(sel))return e;return null;}
  contains(node){for(let e=node;e;e=e.parent)if(e===this)return true;return false;}
  addEventListener(name,handler){(this.listeners[name]??=[]).push(handler);}
  emit(name,extra={}){
    if(name==='click'&&this.disabled)return;
    let stopped=false;
    const event={target:this,preventDefault(){},stopPropagation(){stopped=true;},...extra};
    for(let current=this;current&&!stopped;current=current.parent){
      event.currentTarget=current;
      for(const cb of current.listeners[name]??[])cb(event);
    }
  }
  focus(){}
  select(){}
}
export const testDocument={createElement:tag=>new Element(tag)};
