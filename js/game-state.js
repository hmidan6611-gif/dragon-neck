/* Dragon Neck — game state for "Turn the Stones": moves, undo, restart, stars, saved progress.
 * No drawing here. Needs DNSolver (js/solver.js). */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./solver.js'));
  else root.DNState=factory(root.DNSolver);
})(typeof self!=='undefined'?self:this,function(Solver){
  'use strict';

  /* 3 stars at par or better, 2 stars within par+3, otherwise 1. */
  const starsFor=(moves,par)=>moves<=par?3:moves<=par+3?2:1;

  /* One play-through of one level. */
  function create(lv){
    const g={
      lv,id:lv.id,rows:lv.rows,cols:lv.cols,par:lv.par,
      rots:lv.tiles.map(t=>t.rot),
      angs:lv.tiles.map(t=>t.rot*90),   // keeps growing so the turn animation never spins backwards
      moves:0,hist:[],won:false,stars:0
    };
    g.canTurn=i=>{const t=lv.tiles[i];return!!t&&!g.won&&!t.locked&&t.type!=='empty'};
    g.mask=i=>Solver.maskOf(lv.tiles[i],g.rots[i]);
    g.status=()=>Solver.connect(lv,g.rots);
    /* One click. Returns false if the tile can't turn. */
    g.turn=i=>{
      if(!g.canTurn(i))return false;
      g.rots[i]=(g.rots[i]+1)%4;g.angs[i]+=90;g.moves++;g.hist.push(i);
      if(g.status().win){g.won=true;g.stars=starsFor(g.moves,g.par)}
      return true;
    };
    /* Takes back the last click. Returns the tile index or -1. */
    g.undo=()=>{
      if(!g.hist.length||g.won)return-1;
      const i=g.hist.pop();g.rots[i]=(g.rots[i]+3)%4;g.angs[i]-=90;g.moves--;return i;
    };
    /* A tile that is wrong on the cheapest way to the solution from here: {i, rot}, or null. */
    g.hint=()=>{
      if(g.won)return null;const s=Solver.solve(lv,g.rots);if(!s)return null;
      const i=s.path.find(i=>s.rots[i]!==g.rots[i]);return i==null?null:{i,rot:s.rots[i]};
    };
    return g;
  }

  /* Saved progress, kept by level id (never by position), so adding, inserting or reordering
   * levels in an update never takes anything away from a player.
   *   won[id]   = 1 once the level was beaten
   *   stars[id] = best stars, best[id] = fewest moves
   * A level is open if it is the first one, if it was beaten before, or if the level just
   * before it was beaten. Endless levels use ids "e1", "e2", ... */
  const KEY='dragonNeck.levels';
  function Progress(storage){
    storage=storage||(typeof localStorage!=='undefined'?localStorage:null);
    const blank=()=>({v:2,won:{},stars:{},best:{}});
    let p=blank(),legacy=0;
    try{
      const s=JSON.parse(storage&&storage.getItem(KEY)||'null');
      if(s&&s.v===2)p={...blank(),...s};
      else if(s&&s.v===1){p={...blank(),stars:s.stars||{},best:s.best||{}};for(const id in p.stars)p.won[id]=1;legacy=s.unlocked||1}
    }catch(e){}
    const save=()=>{try{storage&&storage.setItem(KEY,JSON.stringify(p))}catch(e){}};
    return{
      won:id=>!!p.won[id],
      stars:id=>p.stars[id]||0,
      best:id=>p.best[id],
      /* ids = the level ids in play order; k = position. prev = id of the level before (or null). */
      isOpen:(id,prev)=>prev==null||!!p.won[id]||!!p.won[prev],
      /* Old saves (v1) only knew "the first N levels are open": turn that into won ids, once. */
      migrate(ids){if(!legacy)return;ids.slice(0,legacy-1).forEach(id=>{p.won[id]=1});legacy=0;save()},
      record(id,moves,stars){
        p.won[id]=1;
        p.stars[id]=Math.max(p.stars[id]||0,stars);
        p.best[id]=Math.min(p.best[id]??Infinity,moves);save();
      },
      reset(){p=blank();save()}
    };
  }

  return{create,starsFor,Progress};
});
