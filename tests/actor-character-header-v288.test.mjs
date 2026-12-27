import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const sheet=source('../templates/actor/actor-character-sheet.hbs');
const css=source('../css/multiverse-d616.css');
const hud=source('../scripts/native-action-hud.mjs');
const identity=sheet.slice(sheet.indexOf('class="mm-character-identity-grid"'),sheet.indexOf('{{!-- Abilities --}}'));
test('character: remove only the Team Maneuver header controls',()=>{
 assert.doesNotMatch(sheet,/system\.teamManeuver\.(maneuverType|level)|d616-team-open|Preparar manobra/);
 for (const name of ['name','system.health.value','system.focus.value']){
  assert.equal((identity.match(new RegExp('<input[^>]*name="'+name.replaceAll('.','\\.')+'"','g'))??[]).length,1);
 }
 assert.match(identity,/value="\{\{actor.name\}\}"/);
 assert.match(identity,/\{\{system.health.max\}\}/);
 assert.match(identity,/\{\{system.focus.max\}\}/);
 assert.match(identity,/\{\{system.healthDamageReduction\}\}/);
 assert.match(identity,/\{\{system.focusDamageReduction\}\}/);
});
test('Codename spans Health and Focus, Speed occupies the complete right column',()=>{
 assert.match(identity,/mm-character-codename[\s\S]*mm-character-health[\s\S]*mm-character-focus[\s\S]*mm-character-speed/);
 assert.match(css,/form\.character \.mm-character-identity-grid\s*\{[^}]*grid-template-areas:\s*"codename codename speed"\s*"health focus speed";/);
 for(const area of ['codename','health','focus','speed']){
  assert.match(css,new RegExp('form\\.character \\.mm-character-'+area+'\\s*\\{\\s*grid-area: '+area+';'));
 }
 assert.match(identity,/mm-speed-name/);
 assert.match(identity,/mm-speed-value/);
 assert.match(identity,/\{\{#if @root.showCombatMovement\}\}\s*\{\{mvmnt.value\}\}\s*\{\{else\}\}\s*\{\{mvmnt.noncom\}\}/);
 assert.match(identity,/data-mm-roll-initiative="true"/);
});
test('team maneuver continues through both HUDs and existing actor defaults remain available',()=>{
 const actor=source('../multiverse-d616.mjs');
 const dialog=source('../scripts/team-maneuvers.mjs');
 assert.match(actor,/schema\.teamManeuver\s*=/);
 assert.match(dialog,/initialActor\?\.system\?\.teamManeuver\?\.maneuverType/);
 assert.match(dialog,/initialActor\?\.system\?\.teamManeuver\?\.level/);
 assert.match(hud,/team\.dataset\.action = 'team-maneuver'/);
 assert.match(hud,/openTeamManeuverDialog\(actor\)/);
});
