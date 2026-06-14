const fs=require('fs');
let code=fs.readFileSync(__dirname+'/game.js','utf8');
const i=code.indexOf('// ── init ──');
const c=i>=0?code.slice(0,i):code;
global.localStorage={_d:{},getItem(k){return this._d[k]||null;},setItem(k,v){this._d[k]=v;}};
const stub={textContent:'',innerHTML:'',value:'',style:{},classList:{add(){},remove(){},toggle(){}},querySelector:()=>null,appendChild(){}};
global.window={};
global.document={getElementById:()=>stub,querySelector:()=>({scrollTop:0,scrollHeight:0,innerHTML:''}),querySelectorAll:()=>[]};
global.setTimeout=()=>0; global.clearTimeout=()=>{}; global.fetch=async()=>({json:async()=>({})});
eval(c + '\nglobal.REALMS=REALMS; global.fmtMoney=fmtMoney; global.initLife=initLife; global.clampShownCaps=clampShownCaps;');

console.log('--- 修仙境界文字 + 顯示 clamp ---');
initLife('cultivator','male',[],false);
const r=REALMS.cultivator;
console.log('r.name =', r.name);
console.log('境界 0/1/3/5/7/8 ->', [0,1,3,5,7,8].map(v=>fmtMoney(v,'境界',r)).join(' / '));
console.log('境界=25 -> fmt:', fmtMoney(25,'境界',r), '(應為「渡劫」)');
clampShownCaps();
console.log('境界=25 經 clampShownCaps 後 ->', fmtMoney(25,'境界',r), '(應為「渡劫」)');

console.log('\\n--- 官品 / 神格 clamp ---');
initLife('noble','male',[],false);
gs.stats['官品']=99; clampShownCaps();
console.log('官品=99 經 clamp ->', gs.stats['官品']);
initLife('immortal','male',[],false);
gs.stats['神格']=99; clampShownCaps();
console.log('神格=99 經 clamp ->', gs.stats['神格']);
