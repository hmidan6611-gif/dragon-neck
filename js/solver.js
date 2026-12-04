/* Dragon Neck — tile model, connection check and solver.
 * Works in the browser (window.DNSolver) and in Node (require('./js/solver.js')).
 *
 * Directions are bit flags: N=1, E=2, S=4, W=8.
 * One click turns a tile a quarter turn clockwise: rot 0→1→2→3→0.
 * The body (start) sits under the bottom row and enters its cell from S.
 * The head (end) sits above the top row and enters its cell from N.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.DNSolver=factory();
})(typeof self!=='undefined'?self:this,function(){
  'use strict';
  const N=1,E=2,S=4,W=8;
  const DIRS=[[N,-1,0],[E,0,1],[S,1,0],[W,0,-1]];
  const OPP={1:4,2:8,4:1,8:2};
  /* Openings of each type at rot 0. */
  const BASE={straight:N|S,corner:N|E,tee:N|E|S,cross:N|E|S|W,empty:0};
  const TYPES=Object.keys(BASE);

  const rotMask=(m,r)=>{r=((r%4)+4)%4;for(let i=0;i<r;i++)m=((m<<1)|(m>>3))&15;return m};
  const maskOf=(tile,rot)=>rotMask(BASE[tile.type],rot==null?tile.rot:rot);
  const rotsOf=lv=>lv.tiles.map(t=>t.rot);

  /* Cells reachable from the head through mutually open edges.
   * Returns {lit:[cell...] in BFS order, dist:{cell:steps}, win}. */
  function connect(lv,rots){
    rots=rots||rotsOf(lv);
    const {rows,cols}=lv,head=lv.end.row*cols+lv.end.col,goal=lv.start.row*cols+lv.start.col;
    const mask=i=>maskOf(lv.tiles[i],rots[i]);
    const lit=[],dist={};
    if(!(mask(head)&N))return{lit,dist,win:false};
    const q=[head];dist[head]=0;
    while(q.length){
      const i=q.shift();lit.push(i);
      const r=Math.floor(i/cols),c=i%cols,m=mask(i);
      for(const[d,dr,dc]of DIRS){
        if(!(m&d))continue;
        const nr=r+dr,nc=c+dc;if(nr<0||nr>=rows||nc<0||nc>=cols)continue;
        const j=nr*cols+nc;if(dist[j]!=null||!(mask(j)&OPP[d]))continue;
        dist[j]=dist[i]+1;q.push(j);
      }
    }
    return{lit,dist,win:dist[goal]!=null&&!!(mask(goal)&S)};
  }
  const isConnected=(lv,rots)=>connect(lv,rots).win;

  /* Clicks needed to turn tile i from rot `from` so that it opens both a and b.
   * Infinity if impossible (empty, locked in a wrong way, or the shape can't). */
  function costFor(tile,from,need){
    for(let k=0;k<4;k++){
      if(k>0&&tile.locked)break;
      if((rotMask(BASE[tile.type],from+k)&need)===need)return{k,rot:(from+k)%4};
    }
    return null;
  }

  /* Fewest clicks that connect head to body, from rotation state `rots`.
   * A solved board always contains a simple path head→body, and only the tiles on
   * that path ever need turning, so we search simple paths (each cell once) and add
   * up each cell's cheapest turn. Depth-first branch and bound, pruned with an
   * admissible estimate (the same search with revisits allowed, run backwards).
   * Returns {moves, rots, path} or null if unsolvable. */
  function solve(lv,rots){
    rots=(rots||rotsOf(lv)).slice();
    const {rows,cols}=lv,n=rows*cols,head=lv.end.row*cols+lv.end.col,goal=lv.start.row*cols+lv.start.col;
    const cell=(i,need)=>costFor(lv.tiles[i],rots[i],need);
    const nb=(i,d)=>{const r=Math.floor(i/cols)+(d===S)-(d===N),c=i%cols+(d===E)-(d===W);return r<0||r>=rows||c<0||c>=cols?-1:r*cols+c};
    /* h[i*16+enter] = cheapest cost to finish from cell i entered through side `enter` (relaxed). */
    const h=new Float64Array(n*16).fill(Infinity);
    {
      const pq=[];
      const push=(i,e,v)=>{if(v<h[i*16+e]){h[i*16+e]=v;pq.push([v,i,e])}};
      for(const e of[N,E,S,W]){const c=cell(goal,e|S);if(c&&e!==S)push(goal,e,c.k)}
      while(pq.length){
        let b=0;for(let k=1;k<pq.length;k++)if(pq[k][0]<pq[b][0])b=k;
        const[v,i,e]=pq.splice(b,1)[0];if(v>h[i*16+e])continue;
        /* cell i entered via e costs v to finish; the neighbour on side e exits towards i. */
        const j=nb(i,e);if(j<0)continue;const out=OPP[e];
        for(const ein of[N,E,S,W]){if(ein===out)continue;const c=cell(j,ein|out);if(c)push(j,ein,v+c.k)}
      }
    }
    let best=Infinity,bestPath=null;
    const used=new Uint8Array(n),path=[];
    const go=(i,enter,acc)=>{
      if(acc+h[i*16+enter]>=best)return;
      used[i]=1;
      if(i===goal){const c=cell(i,enter|S);if(c&&acc+c.k<best){best=acc+c.k;bestPath=path.concat([[i,c.rot]])}}
      for(const out of[N,E,S,W]){
        if(out===enter)continue;
        const j=nb(i,out);if(j<0||used[j])continue;
        const c=cell(i,enter|out);if(!c)continue;
        path.push([i,c.rot]);go(j,OPP[out],acc+c.k);path.pop();
      }
      used[i]=0;
    };
    go(head,N,0);
    if(!bestPath)return null;
    const out=rots.slice();for(const[i,r]of bestPath)out[i]=r;
    return{moves:best,rots:out,path:bestPath.map(p=>p[0])};
  }

  /* Checks a level's shape; returns a list of problems (empty = fine). */
  function check(lv){
    const err=[];
    if(!lv||typeof lv!=='object')return['not an object'];
    if(!(lv.rows>=1&&lv.cols>=1))err.push('bad rows/cols');
    if(!Array.isArray(lv.tiles)||lv.tiles.length!==lv.rows*lv.cols)err.push(`tiles must have rows*cols = ${lv.rows*lv.cols} entries`);
    else lv.tiles.forEach((t,i)=>{
      if(!TYPES.includes(t.type))err.push(`tile ${i}: unknown type "${t.type}"`);
      if(!(Number.isInteger(t.rot)&&t.rot>=0&&t.rot<=3))err.push(`tile ${i}: rot must be 0..3`);
    });
    if(!lv.start||lv.start.row!==lv.rows-1||!(lv.start.col>=0&&lv.start.col<lv.cols))err.push('start (body) must be on the bottom row');
    if(!lv.end||lv.end.row!==0||!(lv.end.col>=0&&lv.end.col<lv.cols))err.push('end (head) must be on the top row');
    return err;
  }

  return{N,E,S,W,DIRS,OPP,BASE,TYPES,rotMask,maskOf,connect,isConnected,solve,check};
});
