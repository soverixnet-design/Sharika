import {createReadStream} from 'node:fs';
import {mkdtemp,mkdir,readFile,writeFile,rename,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {Readable} from 'node:stream';
export function mediaBucket(root,readOnly=true){
  function dir(key){
    if(!/^studio\/[a-zA-Z0-9-]+\.[a-z0-9]+$/.test(key))throw Error('Invalid media key');
    return join(root,key);
  }
  async function head(key){
    try{return JSON.parse(await readFile(join(dir(key),'metadata.json'),'utf8'));}
    catch(error){if(error.code==='ENOENT')return null;throw error;}
  }
  return {head,async put(key,input,metadata){
    if(readOnly)throw Error('Standby is read-only');
    const dest=dir(key),bytes=Buffer.from(input);
    await mkdir(join(root,'studio'),{recursive:true});
    const tmp=await mkdtemp(join(root,'studio','.upload-'));
    try{
      await writeFile(join(tmp,'body'),bytes);
      await writeFile(join(tmp,'metadata.json'),JSON.stringify({...metadata,size:bytes.length,
        httpEtag:'"'+createHash('sha256').update(bytes).digest('hex')+'"'}));
      await rename(tmp,dest);
    }finally{await rm(tmp,{recursive:true,force:true});}
  },async get(key,{range}={}){
    const meta=await head(key);
    if(!meta)return null;
    const opts=range?{start:range.offset,end:range.offset+range.length-1}:{};
    return {...meta,body:Readable.toWeb(createReadStream(join(dir(key),'body'),opts))};
  }};
}
