"""Offline, scoped v0.3.16 correction of bundled grant snapshots only.
Run on an unpacked release; never on a live Foundry world.
No top-level IDs, rule text or grant lists are changed.
"""
from pathlib import Path
from copy import deepcopy
import importlib
import unicodedata
import re
db = importlib.import_module('d616-leveldb')
ROOT = Path(__file__).resolve().parents[1]

def load(kind):
    path = ROOT / 'packs' / f'mmc-{kind}-v0186' / '000002.log'
    return path, db.read_entries(path)

def canon(v):
    return ' '.join(''.join(c for c in unicodedata.normalize('NFD',str(v or '')) if not unicodedata.combining(c)).replace('–','-').replace('—','-').lower().split())

def key(item):
    if item['type']=='power':
        return (item['type'],re.sub(r'\s*-\s*','-',canon(item['system'].get('powerSet') or 'Basic')),canon(item['name']))
    return (item['type'],canon(item['name']))

catalog = {}
for kind in ['powers','traits','tags']:
    _, entries = load(kind)
    for k,item in entries.items():
        if not k.startswith('!items!'): continue
        c = deepcopy(item)
        c['effects'] = [entries[f"!items.effects!{item['_id']}.{e}"] if isinstance(e,str) else e for e in item.get('effects',[])]
        catalog.setdefault(key(item),[]).append(c)

counts={}
def hit(label):
    counts[label]=counts.get(label,0)+1

for pack in ['origins','occupations']:
    path, entries=load(pack)
    original=deepcopy(entries)
    for parent in entries.values():
        for category in ['powers','traits','tags']:
            for child in parent['system'].get(category,[]):
                if child.get('name')=='Villianous' and category=='tags':
                    child['name']='Villainous'
                    hit('tag spelling')
                matches=catalog.get(key(child),[])
                if len(matches)!=1:
                    # Preserve specialized grants (e.g. Zombie) and any ambiguity.
                    continue
                master=matches[0]
                s,ms=child['system'],master['system']
                if category=='powers':
                    changed_id=child['_id']!=master['_id'] and (not canon(s.get('effect') or s.get('description')) or canon(s.get('effect') or s.get('description'))!=canon(ms.get('effect') or ms.get('description')))
                    if changed_id:
                        child['_id']=master['_id']
                        child.pop('_key',None)
                        hit('power identity')
                    if child['name'] in ('Mighty 1','Elemental Protection 2') and s.get('prerequisites')!=ms.get('prerequisites'):
                        s['prerequisites']=ms['prerequisites'];hit('prerequisite '+child['name'])
                    if child['name']=='Elemental Protection 2' and s.get('isElemental')!=ms.get('isElemental'):
                        s['isElemental']=ms['isElemental'];hit('elemental flag')
                elif ms.get('multiple') is True and s.get('multiple') is not True:
                    s['multiple']=True;hit('repeatable grant')
                # Source copies carry old v13 effect layouts. Use the current, already
                # validated canonical effect for the same grant, preserving old local
                # effect identifiers. This also retains current non-stacking semantics.
                old=child.get('effects',[])
                if any('changes' in e for e in old):
                    assert len(old)==len(master['effects']), (parent['name'],child['name'])
                    effects=[]
                    for prev,current in zip(old,master['effects']):
                        assert prev['name']==current['name'], (parent['name'],child['name'],prev['name'],current['name'])
                        effect=deepcopy(current)
                        effect['_id']=prev['_id']
                        effect['origin']=f"Item.{child['_id']}"
                        effects.append(effect)
                    child['effects']=effects
                    hit('legacy effects '+category)
    if entries!=original:
        # Fresh offline WAL, same verified descriptor; no changes to keys or parent IDs.
        assert entries.keys()==original.keys()
        temp=path.with_suffix('.tmp')
        db.write_log(temp,[db.make_batch(list(entries.items()))])
        assert db.read_entries(temp)==entries
        temp.replace(path)
print(counts)
