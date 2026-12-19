# 伍輪奇物博物館

伍輪 FIFTH WHEEL 的博物館小遊戲：兩層樓、每層 3×3 間等角視角的房間。角色可以用搖桿走動，進到每一間房間都能蓋章。房間會依台北時間切換白天、傍晚、晚上和凌晨。

- `index.html`：遊戲本體（打開就能玩）
- `img/`：房間圖（四個時段）、角色圖、GIF 動畫影格
- `classic/`：舊版俯視角博物館；新版沿用它的介面素材與展品資料
- `tools/museum2/`：產生房間圖與 `index.html` 的工具

## 重建

需要 Python 3、numpy、scipy、opencv-python、Pillow。房間原圖放在「museum game」素材資料夾，處理過的 raw 檔備份在專案檔案的 museum-v2/raw/。

```
cd tools/museum2/compose
MUSEUM_SRC="<素材資料夾>" python3 export.py <raw 資料夾>   # 底圖＋去背家具組房間，算碰撞底座與遮擋
cd ..
python3 prep.py <raw 資料夾>                               # 房間圖、碰撞遮罩、rooms.json
python3 build.py                                           # 產生 index.html
```

- `rooms_cfg.py`：每間房的門、熱點、NPC、可走或擋路的範圍、特效。
- `compose/anim2.py`：把 GIF 做成房間裡的循環動畫。
- `compose/foot.py`：碰撞只擋家具踩在地上的底座。
