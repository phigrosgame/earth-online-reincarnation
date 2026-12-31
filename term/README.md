# 終端機版（直接跑原本的 game.js）

    node term/cli.js --traits transmigrator:5,lucky     # 自己玩
    node term/cli.js --auto 500 --traits lucky:2        # 和不帶詞條比較
    GEMINI_API_KEY=... node term/cli.js                 # 用真的 Gemini（需 Node 18+）

預設是假 AI：文字是固定的，只能測規則和數值，測不出劇情好壞。
日常小事的小選項在終端機版略過。
