/** Offline read-only Foundry LevelDB WAL reader for development tests.
 * Check CRC32C, operation counts, fragments and embedded effect relationships.
 */
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const table=Array.from({length:256},(_,n)=>{
  for(let i=0;i<8;i++)n=n&1?((n>>>1)^0x82f63b78):(n>>>1);
  return n>>>0;
});
function maskedCrc(kind,data){
  let c=(0xffffffff^0)>>>0;c=(c>>>8)^table[(c^kind)&255];
  for(const b of data)c=(c>>>8)^table[(c^b)&255];
  c=(c^0xffffffff)>>>0;
  return ((((c>>>15)|(c<<17))>>>0)+0xa282ead8)>>>0;
}
function varint(buffer,p){
  let n=0,f=1;
  while(p<buffer.length){
    const b=buffer[p++];n+=(b&127)*f;
    if(!(b&128))return[n,p];f*=128;
  }
  throw Error('Truncated LevelDB varint');
}
export function readCompendiumEntries(kind){
  const file=kind==='macros-d616'?kind:'mmc-'+kind+'-v0186';
  const bytes=readFileSync(new URL('../../packs/'+file+'/000002.log',import.meta.url));
  const batches=[];let fragments=[];
  for(let offset=0;offset<bytes.length;offset+=32768){
    const block=bytes.subarray(offset,offset+32768);
    for(let p=0;p+7<=block.length;){
      const crc=block.readUInt32LE(p),len=block.readUInt16LE(p+4),kind=block[p+6];p+=7;
      if(kind===0){assert.equal(len,0);break;}
      assert.ok(p+len<=block.length,'LevelDB fragment outside block');
      const data=block.subarray(p,p+len);p+=len;
      assert.equal(maskedCrc(kind,data),crc,'LevelDB CRC32C mismatch');
      if(kind===1){assert.equal(fragments.length,0);batches.push(data);}
      else if(kind===2){assert.equal(fragments.length,0);fragments=[data];}
      else if(kind===3){assert.ok(fragments.length);fragments.push(data);}
      else if(kind===4){assert.ok(fragments.length);fragments.push(data);batches.push(Buffer.concat(fragments));fragments=[];}
      else assert.fail('Invalid LevelDB fragment');
    }
  }
  assert.equal(fragments.length,0);
  const docs=new Map();
  for(const batch of batches){
    const count=batch.readUInt32LE(8);let p=12;
    for(let i=0;i<count;i++){
      const mode=batch[p++];let len;[len,p]=varint(batch,p);
      const key=batch.subarray(p,p+len).toString();p+=len;
      if(mode===1){[len,p]=varint(batch,p);docs.set(key,JSON.parse(batch.subarray(p,p+len).toString()));p+=len;}
      else if(mode===0)docs.delete(key);
      else assert.fail('Invalid LevelDB WriteBatch operation');
    }
    assert.equal(p,batch.length);
  }
  return docs;
}
export function readCompendiumItems(kind){
  const docs=readCompendiumEntries(kind);
  const parents=new Map([...docs].filter(([key])=>key.startsWith('!items!')).map(([,d])=>[d._id,{...d,effects:[...(d.effects??[])]}]));
  for(const [key,effect] of docs)if(key.startsWith('!items.effects!')){
    const parent=parents.get(key.slice('!items.effects!'.length).split('.')[0]);
    assert.ok(parent,'Orphan embedded effect '+key);
    const index=parent.effects.findIndex(e=>(typeof e==='string'?e:e._id)===effect._id);
    if(index===-1)parent.effects.push(effect);
    else parent.effects[index]=effect;
  }
  for(const parent of parents.values())assert.ok(parent.effects.every(e=>typeof e==='object'&&e._id),'Unresolved embedded effect '+parent._id);
  return [...parents.values()];
}
