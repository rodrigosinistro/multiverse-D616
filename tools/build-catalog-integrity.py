"""Generate an identity-only integrity check from the actual distributed compendia.
The output has no descriptions, rules, attributes, icons or effects. Run when
the official packs change. Do not regenerate it merely to hide an incomplete pack.
"""
from pathlib import Path
import importlib.util,json
root=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('leveldb',root/'tools/d616-leveldb.py')
db=importlib.util.module_from_spec(spec);spec.loader.exec_module(db)
manifest=json.loads((root/'system.json').read_text())
records={}
for pack in manifest['packs']:
    if pack['type']!='Item':continue
    rows=db.read_entries(root/pack['path']/'000002.log')
    records[pack['name']]=sorted([[v['_id'],v['name'],v['type']] for k,v in rows.items() if k.startswith('!items!')])
    assert len(records[pack['name']])==len({r[0] for r in records[pack['name']]})
out=root/'scripts/catalog-integrity.mjs'
out.write_text('// Generated from distributed system packs by tools/build-catalog-integrity.py.\n// Identity only: independent verification, never a source of playable rules.\nexport const CATALOG_IDENTITIES = Object.freeze('+json.dumps(records,ensure_ascii=False,separators=(',',':'))+');\n')
print({k:len(v) for k,v in records.items()})
