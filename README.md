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

## 碰撞、深度與回歸測試

新版碰撞核心採用統一的 8×4px 角色腳底橢圓、8px 網格，以及掃過的每個遮罩格子驗證；同一套規則負責手動移動、A*、出生點與門口轉場。NPC／寵物仍不會形成額外的實體阻擋。

- `navigation.js`：碰撞與導航核心，主連通區限制、合法網格邊、轉場路點。
- `depth.js`：角色腳底深度、家具局部深度線、單一人物透明畫布遮擋。
- `scene_overrides.json`：以 1500×1000 原圖座標手工校正的物件輪廓及硬性底座。包含大廳、遊戲館、中庭、珍品館、影音館、小夥伴起居室；更換房間美術時請重新核對。舊輪廓排除使用 Y 與框選範圍比對，以免誤刪其他家具。
- 房間圖片目前仍是合成圖，原始獨立家具透明圖不在本 repo。舊輪廓採相對深度線推估；重新匯出素材時 `export.py` 可保留真實接地深度線。正式逐件透明圖層拆分仍須原始素材。
- 開啟遊戲時網址加上 `?debug=1`，可顯示主連通區（綠）、非主區（紫）、遮擋輪廓／深度線（金）、角色路線（青）、腳底橢圓（白）。

不需要安裝 npm 套件即可驗證：

```sh
node tools/museum2/tests/navigation.test.cjs
node tools/museum2/tests/runtime.test.cjs
REDUCED_MOTION=1 node tools/museum2/tests/runtime.test.cjs
```

第一項檢查所有房間、網格邊、門口、互動點及移動；後兩項使用 Node 中的 DOM/Canvas stub 啟動生成後的 `index.html`，驗證正常與降低動態效果模式的遊戲控制器。它們不代替桌機與手機瀏覽器的視覺實機測試。
