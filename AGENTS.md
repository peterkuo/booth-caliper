# booth-caliper 專案規範

本專案為獨立靜態 Web App「名片即卡尺（BoothCaliper）」，遵循 `../webapp-kit/AGENTS.md` 及相關規範（`design.md`、`languages.md`、`legal.md`、`publishing.md`）。

## 定位與專案例外

- **版本狀態**：首版以 `v001 · Beta` 發表（依 `publishing.md` 沿用 `v001` 版號於 `version.js`，頁首與公開清單標示 `Beta`）。
- **核心設計取捨**：
  - 採「100% 本機零上傳 DLT Homography」，**刻意不做**易錯的離線中文名片 OCR，改於 Step 3 顯示「Homography 拉平後名片縮圖」供人工核對或手機語音聽寫輸入。
  - **強制名片面積比例 ≥ 5% 防呆警告**：小於 5% 即亮橘紅警語並在輸出規格卡 PNG 加蓋 `LOW ACCURACY` 印記。
  - 畫布區（`#mainCanvas`）於拖曳角點與量測端點時設 `touch-action: none` 與 `user-select: none`，周圍文字保持自由選取複製。
  - **R053 分享歸類**：屬「成果輸出型」，`分享規格卡` 按鈕置於 Step 3 輸出區。
  - **R042 署名與清單連結**：`offline.html` 與歷史封存僅允許唯一的 `https://peterkuo.github.io/webApps/` 原生連結，其餘外部 `href`/`src` 一律禁止。
- **語系**：內建 18 語系架構，繁體中文（`zh-TW`）與英文（`en`）為完整精修翻譯；其餘語系於 Beta 階段涵蓋安裝/說明/核心標籤並以英文安全 fallback（轉正前可補齊剩餘次要文案）。
- **本機驗證指令**：`node tools/icons.mjs`、`node tools/offline.mjs`、`node --test tools/verify.mjs`、`node tools/preview.mjs`。
