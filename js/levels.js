/* Dragon Neck — loads the level list from levels.json.
 * DNLevels.load() resolves to [{id, rows, cols, start, end, par, tiles:[{type, rot, locked}]}, ...] */
(function(root){
  'use strict';
  const URL='levels.json';
  let cache=null;
  async function load(){
    if(cache)return cache;
    const res=await fetch(URL,{cache:'no-cache'});
    if(!res.ok)throw new Error(`${URL}: HTTP ${res.status}`);
    const data=await res.json();
    const list=Array.isArray(data)?data:data.levels;
    if(!Array.isArray(list)||!list.length)throw new Error(`${URL}: no levels`);
    const bad=[];
    list.forEach((lv,i)=>{
      lv.tiles.forEach(t=>{t.rot=t.rot|0;t.locked=!!t.locked});
      const err=root.DNSolver.check(lv);if(err.length)bad.push(`level ${lv.id??i+1}: ${err.join('; ')}`);
    });
    if(bad.length)throw new Error(bad.join('\n'));
    cache=list;return list;
  }
  root.DNLevels={load,URL};
})(self);
