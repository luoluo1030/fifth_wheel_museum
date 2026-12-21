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
- `audio.js`：每間房的 BGM 與音效，全部用 Web Audio 即時合成（沒有外部音檔）。改曲子就改裡面的 `SONGS`（速度、和弦進行、音色、伴奏型、鼓組、環境音），旋律由每首的固定種子產生。

## 碰撞、深度與回歸測試

新版碰撞核心採用統一的 8×4px 角色腳底橢圓、8px 網格，以及掃過的每個遮罩格子驗證；同一套規則負責手動移動、A*、出生點與門口轉場。NPC／寵物仍不會形成額外的實體阻擋。

- `navigation.js`：碰撞與導航核心，主連通區限制、合法網格邊、轉場路點。
- `depth.js`：角色腳底深度、家具局部深度線、單一人物透明畫布遮擋。
- `scene_overrides.json`：以 1500×1000 原圖座標手工校正的物件輪廓及硬性底座。包含 1F 全部 9 間（大廳、遊戲館、音樂館、珍品館、小夥伴起居室、中庭天井、影音館、生活館、旅途館）及 2F 創作工坊、電梯廊廳、藏書閣、街機廳的碰撞與遮擋；更換房間美術時請重新核對。舊輪廓排除使用 Y 與框選範圍比對，以免誤刪其他家具。
- 房間圖片目前仍是合成圖，原始獨立家具透明圖不在本 repo。舊輪廓採相對深度線推估；重新匯出素材時 `export.py` 可保留真實接地深度線。正式逐件透明圖層拆分仍須原始素材。
- 開啟遊戲時網址加上 `?debug=1`，可顯示主連通區（綠）、非主區（紫）、遮擋輪廓／深度線（金）、角色路線（青）、腳底橢圓（白）。

不需要安裝 npm 套件即可驗證：

```sh
node tools/museum2/tests/navigation.test.cjs
node tools/museum2/tests/runtime.test.cjs
REDUCED_MOTION=1 node tools/museum2/tests/runtime.test.cjs
```

第一項檢查所有房間、網格邊、門口、互動點及移動；後兩項使用 Node 中的 DOM/Canvas stub 啟動生成後的 `index.html`，驗證正常與降低動態效果模式的遊戲控制器。它們不代替桌機與手機瀏覽器的視覺實機測試。

## 場景編輯器

打開專案中的 **`editor/index.html`**（可使用 GitHub Pages 的 `/editor/` 路徑，或下載整份專案 ZIP 後離線開啟），直接在各房間的白天原圖上進行校正。它使用和遊戲本體完全相同的 `navigation.js`、`depth.js` 與位置設定模型：

- 四種工作模式：「碰撞區」、「前後圖層」、「門與位置」、「試走」，自動切換相關顯示及物件清單。
- 預設使用矩形框：按住滑鼠／手指拖曳新增阻擋區、通行區、家具遮擋或固定前景；亦可改為多邊形逐點繪製，點回起始點或按完成。繪圖時可取消或撤回上一點。
- 點選物件後可拖曳輪廓整體或白色頂點；雙擊邊線新增頂點。家具可設定依人物腳底排序或始終置於人物前方，並直接畫接地線；精確座標與基準 Y 收在進階設定。
- 頂部切換房間、復原／重做、匯入／匯出。畫面自動適合可用空間，提供縮放、物件搜尋及顯示選單。
- 調整門口、進房落點、互動位置及 NPC／寵物出生點；「試走」預設隱藏輔助輪廓，點擊目的地或 WASD／方向鍵模擬移動。
- 房間驗證檢查主連通區、站位吸附與門口路線。舊版本本地草稿和 JSON 格式保持相容。
編輯器不會自行寫入 GitHub。完成後匯出 `scene_overrides.json`，替換 `tools/museum2/scene_overrides.json`，執行 `python3 tools/museum2/build.py` 重建遊戲和編輯器，再執行回歸測試。位置覆寫使用 `points.center`、`points.doors`、`points.hot`、`points.npc` 與 `points.pets`；只可調整原有位置，不能直接修改房間拓撲。

要產生包含圖片的單一 HTML（完整 repo 內執行）：

```sh
python3 tools/museum2/build_editor.py --standalone museum-editor-offline.html
node tools/museum2/tests/editor.test.cjs
TEST_EDITOR_POINTS=1 node tools/museum2/tests/runtime.test.cjs
```

編輯器目前使用白天房間圖片校正共同幾何，尚不提供原始家具圖層切圖或其他時段美術編輯。

## 二樓樓層導覽

在 2F 電梯廊廳靠近「館內地圖桌」後按空白鍵、Enter、手機 A 鍵或點選桌面，即可開啟導覽。

- 切換 1F／2F，選取展間查看房間預覽、主要展品、印章進度及目前位置。
- 平面圖依 rooms.json 的 row、col 與真實門口繪製連線。2F 中庭挑空與預留空房會明確標示。
- 設定目的地後，遊戲顯示下一站與指引標記。可點「前往下一站」沿原有導航走至門口；跨樓層會走到電梯並開啟原有搭乘對話，不會直接跳過房間。
- 抵達時自動結束路線，也可隨時取消。查看導覽本身不會增加印章或改變位置。

## 數位紀念入場券

1F 博物館大廳的服務台提供「製作數位門票」與「查看參觀護照」兩項服務。

- 訪客可輸入暱稱、選擇館內九款角色／小夥伴頭像，以及六款門票配色。
- 門票含台北時區的日期、隨機票號、復古票根與即時預覽；可匯出為 1200 × 620 PNG。
- 最近下載的門票保存在本機瀏覽器 `fw-museum-ticket-v1`，無需登入或傳送個人資料，也不影響原有集章及成就。
- 票號是紀念用途的本機隨機編號，無需伺服器驗證。換新票號會保留已選擇的暱稱、頭像和配色。


## 2026-12-20 物件配置更新

本次使用物件配置工作室匯出的使用者 Layout，更新 14 間房間。新房間使用 `img/rooms/layout-*.webp`，原房間素材未刪除。自訂圖片僅合成在遊戲尺寸房間圖中，未上傳原始素材或未使用的圖片。新場景的傍晚、晚上、凌晨均以原本各房間的時段底圖及家具逐點打光重新合成，與新版白天物件配置一致；空房維持原始時段圖片。三張時段圖合併為 `img/rooms/layout-*-periods.webp`（1500×3000），遊戲只擷取對應 1500×1000 的畫面。碰撞底座及遮擋依照變動後的透明物件與前版校正重算，互動站位吸附至主要可走區。大幅旋轉／變形或刪除物件的局部特效可能需重新指定。原本的手工校正可從前版 Git 歷史取得；若使用 prep.py 重新製作房間，應避免覆蓋本次配置。


## 2026-12-21 恢復原版時段光影

移除新版房間的全畫面色調濾鏡，保留原版時段背景、窗光與局部照明風格。新配置家具與自訂展品依各時段底圖逐點打光，大廳沿用原版以日間格局及時段色彩對應的方式。白天圖片、碰撞、遮擋、互動及時段切換時間均未修改。原始高解析素材未公開。

`node tools/museum2/tests/lighting.test.cjs` 驗證圖集時段擷取與舊空房相容性。


## 物件配置工作室（Object Editor）

開啟 GitHub Pages 的 **[物件配置工作室](https://luoluo1030.github.io/fifth_wheel_museum/object-editor/)**，或下載專案後開啟 `object-editor/index.html`。

- 17 間日間底圖、277 個原始配置物件，依原先 compose/spec.py 和 matches.json 還原。素材經遊戲尺寸縮放、裁切、透明 WebP 圖集封裝，未上傳原始高解析素材。創作工坊已改名的畫架套組使用相同原始圖案對應。
- 可點擊／拖曳物件及素材，使用控制點縮放與旋轉；具水平與垂直鏡像、自由角度、複製、非破壞式裁切、精確位置、透明度、圖層前後順序、鎖定、隱藏、格線吸附、原圖比較與跨房複製。
- 支援 PNG/JPEG/WebP 自訂素材、背景替換、復原／重做、草稿儲存、配置 JSON 匯入/匯出，以及當前房間透明 PNG 成品。
- 布置工作區獨立於遊戲與碰撞編輯器；匯出圖不包含角色、動畫、光效或 UI。移動物件後須重新校正碰撞、深度、門口、展品互動位置及其他日夜美術，不能直接把配置 JSON 當成 scene_overrides.json 套用。
- 重建原始圖集（需要原始素材資料夾及 Pillow、numpy、scipy）：`python3 tools/museum2/build_object_editor_assets.py /path/to/museum_game`。執行 `node tools/museum2/tests/object_editor.test.cjs` 驗證配置模型。

