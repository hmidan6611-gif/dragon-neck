/* Dragon Neck — builds endless-mode levels off the main thread so the game never freezes.
 * Message in: n (1, 2, 3...). Message out: {n, lv}. */
importScripts('solver.js','generator.js');
onmessage=e=>{const n=e.data;postMessage({n,lv:DNGenerator.endless(n)})};
