# 專案交接（booth-caliper）

## 目標與使用情境
「名片即卡尺（BoothCaliper）」為展場與 B2B 業務拜訪用的純靜態零上傳 Web App：把客戶標準 **90×54 mm** 名片（支援切換 ISO 85.6×53.98 mm／美規 88.9×50.8 mm 與旋轉 90°）平放在小樣品旁一拍，透過純 JS DLT Homography 透視校正完成：
1. 名片面積比例 ≥ 5% 防透視誤差閘門與正視拉平預覽。
2. 共面 1:1 毫米多段量測（附 3× 手指偏移放大鏡與部位備註）。
3. 對照拉平後名片縮圖建立聯絡人資訊（刻意不做易錯離線中文 OCR），一鍵匯出 **工廠估價規格卡 PNG**、**vCard (.vcf)** 與 **交期 .ics 行事曆提醒**。

## 使用者已確認的偏好、專案例外及原因
- 使用者批次啟動授權（2026-12-25）：一次完成規格設計、實作、低 Token 自動化驗收、`offline.html` 打包、本機 Git 提交、GitHub 公開建庫、Pages 正式發布、`webApps` 與 Local 清單登記（標記 `v001 · Beta`）並收尾。
- 署名與授權：`v001 · Beta by TaiOne`（`version.js` 維持 `v001`，`Beta` 與 `by TaiOne` 獨立於純文字版號旁）；MIT License；`?` 底部原生連結指向 `https://peterkuo.github.io/webApps/`。
- **R053 分享動機歸類**：屬「成果輸出型」，`分享規格卡` 按鈕位於 Step 3 輸出區，不塞滿首頁。
- **刻意省略 OCR**：改顯示 Homography 拉平名片縮圖供人工核對或手機鍵盤聽寫，確保零上傳與零辨識幻覺。

## 檔案分工、資料保存、版本與快取機制
- 核心模組：`homography.js`（純 JS Hartley 正規化 DLT Solver）、`export.js`（vCard 3.0 / RFC 5545 `.ics` / 規格卡 PNG 渲染）、`demo.js`（1280×900 真實透視變形示範圖，90×54 mm 名片＋62×38 mm 鋁件孔距 44 mm）、`app.js`（介面控制器、相機/上傳/畫布/放大鏡/Undo/全域錯誤邊界）。
- 語系與系統：`locales.js`（18 語系架構，英／繁中完整、其餘 Beta 階段精簡並安全 fallback 英文）、`version.js`、`site.js`（SW + GoatCounter `/booth-caliper/` + `canApplyUpdate()`）、`download.js`、`versions.js`、`sw.js`（browser/manual 快取隔離）。
- 資料保存：圖片與量測座標只留記憶體絕不上傳；僅 `localStorage` 以 `try/catch` 儲存語言偏好（`booth-caliper.language`）及非影像草稿中繼資料（`booth-caliper.draft`，`schemaVersion: 1`）。

## 單檔離線版產生與驗收、授權和素材來源
- `node tools/offline.mjs` 產生完全離線單檔 `offline.html`（無外部 CDN、無統計、僅保留 R042 `moreApps` 原生外連）。
- `tools/icons.mjs` 自製幾何 PNG 圖示（180 / 192 / 512 px），MIT 授權（© 2026 TaiOne）。
- `tools/history.mjs` 與 `tools/verify.mjs` 僅放行唯一的 R042 `https://peterkuo.github.io/webApps/` 連結並阻擋其他外部 `href`/`src`、網路呼叫與未隔離儲存。

## 本次更新的通用偏好與範本同步狀態
- 開工前已完整閱讀 `webapp-kit` 的 `AGENTS.md`、`START.md`、`design.md`、`languages.md`、`legal.md`、`publishing.md`（2026-12-25）。
- 保留 `.webapp-kit` 基準與 `docs/WEBAPP-RULES.md` 快照。

## 共用 webApps.html 與 GitHub 公開 webApps 目錄各自的登記及驗收狀態
- 發布後同步登記於 `webApps` 公開目錄與本機 `webapp-kit/webApps.html` 清單（標記 `Beta`）；最終結果以回覆摘要為準。

## 本機預覽、測試、建置及發布指令
```sh
node tools/icons.mjs
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
```

## GitHub 儲存庫、分支、Pages 來源、正式網址
- 儲存庫：`https://github.com/peterkuo/booth-caliper`（公開、`main` 根目錄）
- Pages 正式網址：`https://peterkuo.github.io/booth-caliper/`
- 版本：`v003`

## 如何查核線上版本與本機待發布內容
- 線上 `version.js` 應回傳 `const RELEASE = 'v003';`，頁首顯示 `v003 by TaiOne`。

## 統計、搜尋驗證及索引狀態
- GoatCounter：`https://taione.goatcounter.com/count?p=/booth-caliper/&t=booth-caliper`（僅於正式站連線頂層視窗送出一次瀏覽，排除本機/離線/私人參數）。
- Search Console：待使用者有需求再個別驗證。

## 已測項目與結果、實機待測項目
- **v003 修繕摘要（2026-12-26，依 `docs/REVIEW.md`）**：
  1. **Step 1 首屏歸位與選照解鎖**：移除 `#filePhoto` 的 `capture="environment"` 鎖定，手機可自由選擇拍照或相簿照片；將「拍照／選擇照片」升格為唯一 `.btn-primary` 主按鈕，`#btnLoadDemo` 改為 `.btn-ghost` 且不覆寫 `localStorage` 草稿；移除 Step 1 重複名片規格列並精簡 `.guide-frame` 高度讓首屏零捲動可用。
  2. **Step 2 點測同步開放大鏡與防誤觸**：實作「按住預覽 3× 偏移放大鏡＋即時距離預覽線、放手落點」手勢；`#btnResetCorners` 移離 Undo 區並納入 `undoSnapshot` 復原（連同單條刪除與 `Ctrl+Z` 快捷鍵）；手機版 `.tool-bar` 下移至畫布下方拇指熱區、固定 `#calBadge` 防折行抖動、補齊 44px 熱區與 `R098` Top Layer `popover="manual"` Toast。
  3. **Step 3 效能與匯出升級**：為 `buildCardCropCanvas()` 加上快取鍵與 120ms 預覽 debounce 消除打字卡頓；折疊職稱／MOQ／交期／備註至 `<details>`；`export.js` 改用自動換行取代 `.slice(0, 38)` 截斷，並新增「複製文字報價摘要」按鈕與桌面端自動隱藏不支援的 `#btnSharePng`。
- 單元測試（`node --test tools/verify.mjs`）：23/23 PASS（含 `buildPlainSummary` 與無 `capture` 鎖定回歸測試、離線單檔 `offline.html` 一致性）。
- 共用庫檢查：`stability-lint booth-caliper` 0 error / 0 warn；`stability-smoke booth-caliper` 5/5 gates PASS。
- **實機待測**：iPhone/Android Safari/Chrome 實機後鏡頭拍照與相簿選照、高解析度 12MP 圖檔效能、手指觸控「按住預覽 3× 放大鏡＋放手落點」手感、`navigator.share` 原生分享規格卡 PNG、行事曆 App 匯入 `.ics` 與聯絡人匯入 `.vcf`。

## 已知限制與下一步
- 僅支援與名片**共面**之量測，高出桌面的 3D 結構會有視差誤差。
- 目前 GitHub CLI OAuth token 未含 `workflow` 權限範圍，故首版略過 `.github/workflows/verify.yml`，改以本機 `node --test tools/verify.mjs` 驗收。
- 轉正（移除 `Beta`）前建議補齊其餘 16 語系的次要操作文案，並完成 iOS / Android 實機驗收。
