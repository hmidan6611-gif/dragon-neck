/* Dragon Neck — level generator. Builds a correct neck path first, scrambles the stones,
 * adds distractor stones off the path and some fixed (locked) stones, then asks the solver
 * for the exact par. Used by scripts/generate-levels.js and by the game's endless mode.
 * Works in the browser (window.DNGenerator) and in Node. Needs DNSolver. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./solver.js'));
  else root.DNGenerator=factory(root.DNSolver);
})(typeof self!=='undefined'?self:this,function(Solver){
  'use strict';
  const {N,E,S,W,BASE,rotMask}=Solver;
  const rng=seed=>()=>{seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
  const shuffle=(a,R)=>{for(let i=a.length-1;i>0;i--){const j=R()*(i+1)|0;[a[i],a[j]]=[a[j],a[i]]}return a};
  const pick=(a,R)=>a[R()*a.length|0];
  const STEP=[[N,-1,0],[E,0,1],[S,1,0],[W,0,-1]];

  /* Random simple path from the head cell (top row) to the body cell (bottom row). */
  function walk(rows,cols,R,minLen){
    const head=R()*cols|0,body=R()*cols|0,seen=new Set(),path=[];let steps=0;
    const go=(r,c)=>{
      if(++steps>5000)return false;
      seen.add(r*cols+c);path.push([r,c]);
      if(r===rows-1&&c===body&&path.length>=minLen)return true;
      for(const[,dr,dc]of shuffle(STEP.slice(),R)){
        const nr=r+dr,nc=c+dc;
        if(nr<0||nr>=rows||nc<0||nc>=cols||seen.has(nr*cols+nc))continue;
        if(go(nr,nc))return true;
        if(steps>5000)return false;
      }
      seen.delete(r*cols+c);path.pop();return false;
    };
    return go(0,head)?{head,body,cells:path}:null;
  }

  /* Rotations of `type` whose openings include all of `need`. */
  const fits=(type,need)=>[0,1,2,3].filter(r=>(rotMask(BASE[type],r)&need)===need);

  function makeLevel(id,d,R){
    const {rows,cols}=d,n=rows*cols;d={harden:120,maxPar:99,minPar:1,...d};
    for(let attempt=0;attempt<400;attempt++){
      const p=walk(rows,cols,R,Math.min(n,rows+Math.floor(cols/2)+(attempt%3)));
      if(!p)continue;
      const tiles=Array.from({length:n},()=>({type:'empty',rot:0,locked:false}));
      const sol=new Array(n).fill(null),onPath=new Set();
      /* 1) path stones in their solved rotation */
      p.cells.forEach(([r,c],k)=>{
        const dirTo=([r2,c2])=>STEP.find(([,dr,dc])=>r+dr===r2&&c+dc===c2)[0];
        const a=k===0?N:dirTo(p.cells[k-1]),b=k===p.cells.length-1?S:dirTo(p.cells[k+1]),need=a|b;
        let type=(need===(N|S)||need===(E|W))?'straight':'corner';
        if(R()<d.branchy)type=R()<.85?'tee':'cross';
        const i=r*cols+c;tiles[i].type=type;sol[i]=pick(fits(type,need),R);onPath.add(i);
      });
      /* 2) distractor stones off the path; the rest stay empty */
      const off=shuffle([...Array(n).keys()].filter(i=>!onPath.has(i)),R);
      off.slice(0,d.distractors).forEach(i=>{tiles[i].type=pick(['corner','corner','corner','straight','straight','straight','tee','tee','cross'],R);sol[i]=R()*4|0});
      /* 3) locked stones: mostly on the path (fixed in the right way), some distractors */
      const cand=shuffle([...onPath].filter(i=>tiles[i].type!=='cross'),R);
      const offCand=off.slice(0,d.distractors).filter(i=>tiles[i].type!=='cross');
      for(let k=0;k<d.locked;k++){
        const i=(k%3===2&&offCand.length)?offCand.pop():cand.pop();
        if(i!=null)tiles[i].locked=true;
      }
      /* 4) scramble everything that can turn */
      tiles.forEach((t,i)=>{t.rot=t.locked||t.type==='empty'?(sol[i]??0):R()*4|0;if(t.type==='empty')t.rot=0});
      const lv={id,rows,cols,start:{row:rows-1,col:p.body},end:{row:0,col:p.head},par:0,tiles};
      /* 5) harden: re-turn random stones, keep a change only if par doesn't drop */
      const free=tiles.map((t,i)=>i).filter(i=>!tiles[i].locked&&tiles[i].type!=='empty');
      const parOf=()=>{const s=Solver.solve(lv);return s?s.moves:-1};
      let par=parOf();
      for(let k=0;k<d.harden&&par>=0&&par<d.minPar;k++){
        const i=pick(free,R),old=tiles[i].rot;tiles[i].rot=R()*4|0;
        const np=parOf();if(np>=par&&np<=d.maxPar)par=np;else tiles[i].rot=old;
      }
      if(par<d.minPar||par>d.maxPar)continue;
      lv.par=par;
      return lv;
    }
    throw new Error(`could not build level ${id} with ${JSON.stringify(d)}`);
  }

  /* Endless mode, level n (1, 2, 3...): always the same puzzle for the same n.
   * Grows from 5x5 to 7x6 and asks for a higher par as n rises. */
  function endlessParams(n){
    const [rows,cols]=n<=4?[5,5]:n<=9?[6,5]:n<=16?[6,6]:[7,6];
    const minPar=Math.min(18+Math.floor(n/2),rows*cols-8,28);
    return{rows,cols,locked:Math.min(4+Math.floor(n/3),9),distractors:99,branchy:.4,minPar,maxPar:minPar+5,harden:150};
  }
  function endless(n){
    const d=endlessParams(n);
    /* if a seed can't reach the par range, ask for a little less rather than fail */
    for(let relax=0;relax<12;relax++){
      try{return makeLevel('e'+n,{...d,minPar:Math.max(4,d.minPar-relax*2)},rng(1000003*n+relax))}catch(e){}
    }
    return makeLevel('e'+n,{...d,minPar:1},rng(n));
  }

  return{makeLevel,endless,endlessParams,rng};
});
