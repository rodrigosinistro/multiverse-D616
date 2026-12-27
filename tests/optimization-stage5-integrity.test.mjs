/** Full package audit, read-only and independent from running Foundry. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync, existsSync, statSync} from 'node:fs';
import {resolve, join, dirname, relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {readCompendiumEntries, readCompendiumItems} from './helpers/read-compendium.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const manifest=JSON.parse(readFileSync(join(root,'system.json'),'utf8'));
const prefix='systems/'+manifest.id+'/';
const counts={powers:400,traits:79,tags:62,origins:41,occupations:18,items:13,'macros-d616':162};
const runtimeFiles=dir=>readdirSync(dir,{withFileTypes:true}).flatMap(ent=>{
  const p=join(dir,ent.name);
  if(ent.isDirectory())return /^(tests|audit|tools|node_modules|\.git)$/.test(ent.name)&&dir===root?[]:runtimeFiles(p);
  return /\.(mjs|js)$/.test(ent.name)?[p]:[];
});
function localPath(path){return join(root,path.startsWith(prefix)?path.slice(prefix.length):path);}
function assertFile(path){assert.ok(existsSync(localPath(path))&&statSync(localPath(path)).isFile(),'Missing file: '+path);}

test('Stage 5: manifest assets, localization JSON, folders and compendium paths exist',()=>{
  for(const path of [...manifest.esmodules,...manifest.styles,manifest.readme,manifest.license,manifest.changelog,manifest.background,...manifest.media.flatMap(m=>[m.url,m.thumbnail])])assertFile(path);
  for(const lang of manifest.languages){assertFile(lang.path);assert.ok(Object.keys(JSON.parse(readFileSync(localPath(lang.path),'utf8'))).length);}
  assert.deepEqual(manifest.packFolders.flatMap(f=>f.packs).sort(),manifest.packs.map(p=>p.name).sort());
  assert.deepEqual(manifest.packs.map(p=>p.name).sort(),Object.keys(counts).sort());
  for(const pack of manifest.packs){assertFile(pack.path+'/CURRENT');assertFile(pack.path+'/000002.log');assert.equal(pack.system,manifest.id);}
  assert.equal(manifest.socket,true);
  assert.ok(Number(manifest.compatibility.minimum)<=14&&Number(manifest.compatibility.verified)>=14);
});

test('Stage 5: every shipped pack is CRC-checked; document IDs, folders, embedded effects and packaged icons resolve',()=>{
  for(const pack of manifest.packs){
    const entries=readCompendiumEntries(pack.name); // actual LevelDB WAL bytes, CRC and fragments
    const docs=pack.type==='Macro'?[...entries].filter(([key])=>key.startsWith('!macros!')).map(([,doc])=>doc):readCompendiumItems(pack.name);
    assert.equal(docs.length,counts[pack.name],pack.name);
    assert.equal(new Set(docs.map(doc=>doc._id)).size,docs.length);
    for(const doc of docs){
      assert.ok(doc._id&&doc.name&&doc.type,pack.name+' missing identity');
      assert.ok(entries.has((pack.type==='Macro'?'!macros!':'!items!')+doc._id));
      if(doc.folder)assert.ok(entries.has('!folders!'+doc.folder),'Missing folder: '+doc.name);
      if(doc.img?.startsWith(prefix))assertFile(doc.img);
      else assert.ok(doc.img?.startsWith('icons/'),'Unexpected packaged document icon: '+doc.img);
    }
    for(const [key,doc] of entries){
      if(key.startsWith('!folders!')&&doc.folder)assert.ok(entries.has('!folders!'+doc.folder));
      if(doc.img?.startsWith(prefix))assertFile(doc.img);
    }
  }
});

test('Stage 5: all literal relative runtime module imports resolve within the package',()=>{
  const files=runtimeFiles(root);assert.ok(files.length>=190);
  // Literal static/re-export, side-effect and dynamic imports; dynamic expressions
  // and URLs supplied by Foundry itself are not part of this static check.
  for(const file of files){
    const input=readFileSync(file,'utf8');
    for(const [,path] of input.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*)["'](\.{1,2}\/[^"'\n]+)["']/g)){
      const target=resolve(dirname(file),path);
      assert.ok(!relative(root,target).startsWith('..')&&existsSync(target)&&statSync(target).isFile(),relative(root,file)+' -> '+path);
    }
  }
});
