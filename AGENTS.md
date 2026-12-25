# 給 AI 助手和協作者的說明（fifth_wheel_museum）

伍輪奇物博物館小遊戲。**這個 repo 是公開的。** 對話、註解、commit 一律用繁體中文。詳細說明看 README.md。

## 不能直接改的檔案（都是產生出來的）

| 檔案 | 要改哪裡 |
|---|---|
| `index.html` | `tools/museum2/museum2.html` 和同資料夾的 `.js`，再跑 `python3 tools/museum2/build.py` |
| `tools/museum2/rooms.json`、`scene_overrides.json`、`actors.json`、`music.json`、`festivals.json`、`arcade.json`、`print.json`、`img/rooms/`、`img/spr/u_*`、`img/arcade/u_*`、`img/ticket/u_*`、`img/guide/u_*` | `tools/museum2/scene.json`，再跑 `npm run build:scene` |
| `tools/museum2/texts_catalog.json` | 改了 `museum2.html`、`doodle.js`、`gene.js`、`board.js`、`badge.js` 或 `guide_view.js` 後跑 `npm run texts` |

`scene.json` 平常由編輯器（`editor/`，也嵌在伍輪後台）按「💾 存到網站」寫入。站長可能隨時在存檔，所以改之前先拿最新的 main，只改需要的欄位，不要整份重新產生。

## 建置與測試

```sh
npm ci
npm run build:scene && python3 tools/museum2/build.py
npm test              # PR 會自動跑
npm run test:nav      # 導航與門口（改到碰撞、門、出生點時一定要跑）
```

## 規則

- `tools/museum2/badge_card.js`（館員工作證卡片）是 fifth_wheel_v2 `tools/phaseE/fw-badge.js` 的複本，兩份要一模一樣；工作證內容在伍輪後台「🪪 館員證」改，這裡的 `scene.json` 只存哪裡會打開。

- `scene.json` 進 main 後，Action 會自動重建；主網站的 `/museum/` 由 fifth_wheel_v2 的 sync-museum 複製（編輯器存檔後自動、其餘每 6 小時），不要到那邊改。
- 不要放任何 token、價格、店家或其他私人資料。
- 合併 PR 要等站長同意。
