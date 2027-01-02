/** Native, narrative-only actor type. No synthetic Rank 7 or combat statistics. */
import {portraitSource, watchPortrait} from './portrait-images.mjs';

export const RANK_X_TYPE = 'rankx';
export const RANK_X_LISTS = Object.freeze({
  traits: 'Traits', tags: 'Tags', narrativePowers: 'Powers',
  narrativeLimitations: 'Limitations', narrativeItems: 'Items'
});
export const RANK_X_BIO = Object.freeze({
  otherNames: 'Other Names', identity: 'Identity', gender: 'Gender',
  height: 'Height', weight: 'Weight', size: 'Size', eyes: 'Eyes', hair: 'Hair',
  distinguishingFeatures: 'Distinguishing Features', origin: 'Origin',
  occupation: 'Occupation', teams: 'Teams', base: 'Base of Operations'
});
export const isRankXActor = actor => actor?.type === RANK_X_TYPE;
export const rankXWarning = () => globalThis.ui?.notifications?.warn?.(
  'Rank X: este ator é narrativo e não utiliza as automações de combate.');
const own = (obj, key) => Object.hasOwn(obj, key);
const string = value => String(value ?? '');
const listRows = value => Array.from(value ?? [], entry => ({
  name: string(entry?.name), description: string(entry?.description)
}));
const editableField = path => path === 'name' || path === 'system.history' ||
  path === 'system.standardBehavior' || (path.startsWith('system.biography.') &&
    own(RANK_X_BIO, path.slice('system.biography.'.length)));

/** A patch refers only to the edited field or the requested list.
 * Always read the current list, not a snapshot of the rendered sheet. */
export function rankXEditPatch(actor, edit) {
  if (!isRankXActor(actor)) throw Error('Rank X actor required.');
  if (edit.kind === 'field') {
    if (!editableField(edit.path)) throw Error('Invalid Rank X field.');
    return {[edit.path]: string(edit.value)};
  }
  if (!own(RANK_X_LISTS, edit.list)) throw Error('Invalid Rank X list.');
  const rows = listRows(actor.system?.[edit.list]);
  if (edit.kind === 'add') rows.push({name:'',description:''});
  else {
    if (!Number.isInteger(edit.index) || edit.index < 0 || edit.index >= rows.length)
      throw Error('Invalid Rank X item index.');
    if (edit.kind === 'remove') rows.splice(edit.index, 1);
    else if (edit.kind === 'entry' && ['name','description'].includes(edit.field))
      rows[edit.index][edit.field] = string(edit.value);
    else throw Error('Invalid Rank X edit.');
  }
  return {['system.' + edit.list]: rows};
}

// Accept both nested and Foundry flattened update paths. Reject ordinary
// mechanical system data even when a macro attempts to update it directly.
export function rankXUpdateAllowed(changes) {
  for (const [key, value] of Object.entries(changes ?? {})) {
    if (key === 'system') {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
      for (const [field, fieldValue] of Object.entries(value))
        if (!rankXUpdateAllowed({['system.' + field]: fieldValue})) return false;
    } else if (key === 'system.biography') {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
      if (!Object.keys(value).every(k => own(RANK_X_BIO,k))) return false;
    } else if (key === 'system.history' || key === 'system.standardBehavior') {
      if (typeof value !== 'string') return false;
    } else if (key.startsWith('system.biography.')) {
      if (!own(RANK_X_BIO,key.slice('system.biography.'.length))) return false;
    } else if (key.startsWith('system.')) {
      if (!own(RANK_X_LISTS,key.slice('system.'.length)) || !Array.isArray(value)) return false;
    } else if (key === 'type' && value !== RANK_X_TYPE) return false;
    else if (key === 'items' || key === 'effects') {
      // Native JSON import and synthetic Actor deltas may carry empty collections.
      if (!Array.isArray(value) || value.length) return false;
    } else if (key.startsWith('items.') || key.startsWith('effects.')) return false;
  }
  return true;
}

function parentActor(document) {
  const parent = document?.parent;
  return isRankXActor(parent) ? parent : parent?.actor ?? parent?.parent;
}

export function registerRankXHooks(hooks, {getGame = () => globalThis.game,
  warn = rankXWarning} = {}) {
  const gm = userId => {
    const game = getGame();
    return userId ? (game?.users?.get?.(userId)?.isGM ?? (game?.user?.id === userId && game.user.isGM)) : game?.user?.isGM;
  };
  hooks.on('preCreateActor', (actor, data, _options, userId) => {
    if (!isRankXActor(actor) && data?.type !== RANK_X_TYPE) return;
    if (!gm(userId) || data?.items?.length || data?.effects?.length || actor.items?.size || actor.effects?.size) {warn(); return false;}
    // Preserve imported art, size, position and other prototype-token choices.
    actor.updateSource({
      'prototypeToken.bar1.attribute': null, 'prototypeToken.bar2.attribute': null,
      'prototypeToken.displayBars': 0
    });
  });
  hooks.on('preUpdateActor', (actor, changes, _options, userId) => {
    if (!isRankXActor(actor)) {
      if (changes?.type === RANK_X_TYPE) {warn(); return false;}
      return;
    }
    if (!gm(userId) || !rankXUpdateAllowed(changes)) {warn(); return false;}
  });
  hooks.on('preUpdateToken', (token,changes,_options,userId) => {
    if (!isRankXActor(token.actor)) return;
    if (!gm(userId)) {warn(); return false;}
    // Synthetic actors can also be changed via Token.delta.
    const delta = changes?.delta;
    if (delta && !rankXUpdateAllowed(delta)) {warn(); return false;}
    const flat = Object.fromEntries(Object.entries(changes??{}).filter(([key])=>key.startsWith('delta.')).map(([key,value])=>[key.slice(6),value]));
    if (!rankXUpdateAllowed(flat)) {warn(); return false;}
  });
  hooks.on('preCreateCombatant', (combatant, data) => {
    const game = getGame();
    const scene = combatant.parent?.scene ?? game?.scenes?.get?.(data?.sceneId) ?? globalThis.canvas?.scene;
    const actor = combatant.actor ?? combatant.token?.actor ??
      scene?.tokens?.get?.(data?.tokenId ?? combatant.tokenId)?.actor ??
      game?.actors?.get?.(data?.actorId ?? combatant.actorId);
    if (isRankXActor(actor)) {warn(); return false;}
  });
  for (const hook of ['preCreateItem','preCreateActiveEffect']) {
    hooks.on(hook, document => {
      if (isRankXActor(parentActor(document))) {warn(); return false;}
    });
  }
  hooks.on('targetToken', (user,token,targeted) => {
    if (!targeted || user?.id !== getGame()?.user?.id || !isRankXActor(token?.actor)) return;
    token.setTarget?.(false,{user,releaseOthers:false});
    warn();
  });
}

export function rankXContext(actor, canEdit, canRead = true) {
  const system = actor.system ?? {};
  const section = (list, title) => ({list,title,rows:listRows(system[list]).map((row,index)=>({...row,index,list,canEdit}))});
  return {
    rankXEditable: canEdit, rankXReadable: canRead,
    actorName: actor.name, portrait: portraitSource(actor.img),
    // Limited access receives the portrait/name only, not the data.
    biography: canRead ? Object.entries(RANK_X_BIO).map(([key,label])=>({
      path:'system.biography.'+key, label, value:string(system.biography?.[key]), canEdit
    })) : [],
    identitySections: canRead ? ['traits','tags'].map(key=>section(key,RANK_X_LISTS[key])) : [],
    narrativeSections: canRead ? ['narrativePowers','narrativeLimitations','narrativeItems'].map(key=>section(key,RANK_X_LISTS[key])) : [],
    history: canRead ? string(system.history) : '',
    standardBehavior: canRead ? string(system.standardBehavior) : ''
  };
}

export function createRankXClasses(foundry) {
  const fields = foundry.data.fields;
  const text = () => new fields.StringField({required:true,nullable:false,blank:true,initial:''});
  const entries = () => new fields.ArrayField(new fields.SchemaField({name:text(),description:text()}),{initial:[]});
  class RankXDataModel extends foundry.abstract.TypeDataModel {
    static defineSchema() {
      return {
        biography: new fields.SchemaField(Object.fromEntries(Object.keys(RANK_X_BIO).map(key=>[key,text()]))),
        history: text(), standardBehavior: text(),
        ...Object.fromEntries(Object.keys(RANK_X_LISTS).map(key=>[key,entries()]))
      };
    }
  }
  const Base = foundry.applications.api.HandlebarsApplicationMixin(foundry.applications.sheets.ActorSheetV2);
  class MarvelMultiverseRankXSheet extends Base {
    static DEFAULT_OPTIONS = {
      classes:['multiverse-d616','sheet','actor','d616-rankx-sheet'],
      position:{width:1040,height:790}, window:{resizable:true},
      form:{submitOnChange:false,closeOnSubmit:false}
    };
    static PARTS = {
      sheet:{template:'systems/multiverse-d616/templates/actor/actor-rankx-sheet.hbs',scrollable:['.rankx-body']}
    };
    _rankXQueue = Promise.resolve();
    _rankXCanEdit() {
      return Boolean(globalThis.game?.user?.isGM && this.isEditable && !this.actor.compendium?.locked);
    }
    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      const gm = globalThis.game?.user?.isGM;
      const observer = globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OBSERVER ?? 2;
      const canRead = Boolean(gm || this.actor.testUserPermission?.(globalThis.game?.user,observer));
      return {...context,...rankXContext(this.actor,this._rankXCanEdit(),canRead)};
    }
    _rankXEdit(edit, rerender=false) {
      // Blur/change saves precede list mutations; no stale whole-form submit.
      this._rankXQueue = this._rankXQueue.then(async ()=>{
        if (!this._rankXCanEdit()) return;
        const update = rankXEditPatch(this.actor,edit);
        await this.actor.update(update,{render:false});
        if (rerender) await this.render({force:true});
      }).catch(error=>{
        console.error('[multiverse-d616] Rank X: erro ao salvar',error);
        globalThis.ui?.notifications?.error?.('Não foi possível salvar a ficha Rank X.');
      });
      return this._rankXQueue;
    }
    async _onRender(context, options) {
      await super._onRender(context,options);
      const root = this.element.querySelector('.rankx-body');
      if (!root) return;
      watchPortrait(root.querySelector('.rankx-portrait img'));
      if (!this._rankXCanEdit()) return;
      root.querySelectorAll('[data-rankx-field]').forEach(input=>{
        input.addEventListener('change',()=>this._rankXEdit({kind:'field',path:input.dataset.rankxField,value:input.value}));
      });
      root.querySelectorAll('[data-rankx-entry]').forEach(input=>{
        input.addEventListener('change',()=>this._rankXEdit({kind:'entry',list:input.dataset.list,index:Number(input.dataset.index),field:input.dataset.rankxEntry,value:input.value}));
      });
      root.querySelectorAll('[data-rankx-action]').forEach(button=>{
        button.addEventListener('click',async event=>{
          event.preventDefault();
          if (!this._rankXCanEdit()) return;
          const {rankxAction,list,index} = button.dataset;
          if (rankxAction === 'portrait') {
            const Picker = foundry.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
            if (Picker) new Picker({type:'image',current:this.actor.img,callback:path=>{
              if (this._rankXCanEdit()) this.actor.update({img:path});
            }}).render(true);
            return;
          }
          button.disabled = true;
          await this._rankXEdit({kind:rankxAction,list,index:Number(index)},true);
          button.disabled = false;
        });
      });
    }
    // Rank X entries are narrative strings, never normal embedded Items.
    async _onDropItem() { rankXWarning(); return false; }
    async _onDropActiveEffect() { rankXWarning(); return false; }
  }
  return {RankXDataModel,MarvelMultiverseRankXSheet};
}
