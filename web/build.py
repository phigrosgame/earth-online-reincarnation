"""把遊戲打包成單一 Claude artifact 頁面（用 Claude 代替 Gemini，不用金鑰）。用法：python3 web/build.py 輸出路徑"""
import re,sys,pathlib
root=pathlib.Path(__file__).resolve().parent.parent
html=(root/'index.html').read_text(encoding='utf-8')
css=(root/'style.css').read_text(encoding='utf-8')
game=(root/'game.js').read_text(encoding='utf-8')
# 測試版：新玩家直接帶三個詞條，方便試效果
assert game.count("  inventory: {},")==1
game=game.replace("  inventory: {},","  inventory: {transmigrator:{count:1,level:2,equipped:true},heaven_eye:{count:1,level:1,equipped:true},tough_fate:{count:1,level:1,equipped:true}},")
a=game.index('async function callAI(');b=game.index('function parseJSON(')
game=game[:a]+'''async function callAI(prompt){
  const sample = await window.claude?.use?.('sample');
  if(!sample){ showToast('請用自己的 Claude 帳號打開這一頁', 5000); return null; }
  for(let i=0;i<3;i++){
    const stop=new AbortController(), timer=setTimeout(()=>stop.abort(), 60000);   // 卡住超過一分鐘就重來
    try{ const s=(await sample(prompt, {cache:false, modelTier:window.__tier||'quick', signal:stop.signal})).text; if(s) return s; }
    catch(e){
      if(e.code==='rate_limited'){ showToast('用量到上限了，等一下再試', 5000); return null; }
      if(e.code==='not_granted'){ showToast('沒有允許使用 AI，重新整理後按允許', 5000); return null; }
      showToast('AI 沒回應（'+(e.code||e.message)+'），自動重試中', 3000);
    }
    finally{ clearTimeout(timer); }
    await new Promise(r=>setTimeout(r, 2000*(i+1)));
  }
  return null;
}
'''+game[b:]
# 預覽框裡 confirm() 不能用：改成同一顆按鈕點兩次
shim='''<script>let __c={};window.confirm=m=>{if(__c[m]&&Date.now()-__c[m]<5000){delete __c[m];return true}__c[m]=Date.now();setTimeout(()=>showToast('再點一次確認：'+m,4000),0);return false};</script>'''
assert re.search(r'function showKeyModal\(\)\{.*\n',game)
game=re.sub(r'function showKeyModal\(\)\{.*\n','function showKeyModal(){}\n',game)
game+="\nfunction getKeys(){ return ['claude']; }  // 網頁版不用金鑰\n"
html=re.sub(r'<button class="back-btn" onclick="showKeyModal\(\)"[^\n]*\n','',html)
html=html.replace('<link rel="stylesheet" href="style.css">','<style>\n'+css+'\n</style>')
html=html.replace('<title>','<meta name="claude:search" content="人生轉生模擬文字遊戲。可自己輸入任何行動，詞條有實際效果。由 Claude 即時生成劇情。">\n<title>')
html=html.replace('<script src="game.js"></script>',shim+'\n<script>\n'+game+'\n</script>\n<script>\n'+(root/'web'/'console.js').read_text(encoding='utf-8')+'</script>')
assert 'key=' not in game[:0]
pathlib.Path(sys.argv[1]).write_text(html,encoding='utf-8')
