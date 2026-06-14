const fs=require('fs');
let code=fs.readFileSync(__dirname+'/game.js','utf8');
const i=code.indexOf('// ── init ──');
const c=i>=0?code.slice(0,i):code;
global.localStorage={_d:{},getItem(k){return this._d[k]||null;},setItem(k,v){this._d[k]=v;}};
const stub={textContent:'',innerHTML:'',value:'',style:{},classList:{add(){},remove(){},toggle(){}},querySelector:()=>null,appendChild(){}};
global.window={};
global.document={getElementById:()=>stub,querySelector:()=>({scrollTop:0,scrollHeight:0,innerHTML:''}),querySelectorAll:()=>[]};
global.setTimeout=()=>0; global.clearTimeout=()=>{}; global.fetch=async()=>({json:async()=>({})});
eval(c + '\nglobal.REALMS=REALMS; global.initLife=initLife; global.cultivationWord=cultivationWord; global.cultivationLifespan=cultivationLifespan; global.gs=gs; global.clamp=clamp;');

console.log('--- 境界標籤（最終版） ---');
[0,1,2,3,4,5,8,9,12,13,16,17,20,21,24,25,28,29,32,33,34,35,36,37].forEach(v=>console.log('境界',v,'->',cultivationWord(v)));

console.log('\n--- 壽元上限 ---');
initLife('cultivator','male',[],false);
[0,1,4,5,8,9,12,16,20,24,28,32,33,36,37].forEach(v=>{
  gs.stats['境界']=v;
  console.log('境界',v,cultivationWord(v),'-> 壽元',cultivationLifespan());
});
