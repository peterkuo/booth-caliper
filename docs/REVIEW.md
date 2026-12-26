# 產品評審團審查意見：`booth-caliper`

> 修繕進度：已於 v003 完成 Top 3 與關鍵 Bug 修繕
> 審閱日期：2026-12-26｜審閱模式：多觀點產品評審團（唯讀審閱，未修改任何程式碼）
> 綜合評分：**78 / 100**（🟡 75-89 堪用待打磨）｜美學 84 · 介面合理性 68 · 極簡 72 · 傳播 78 · 護城河 86
> 一句總評：底層透視校正與規格卡輸出是準精品級，卻被鎖死相簿的 capture 屬性、盲點無放大鏡與打字重繪卡頓拖累了實戰手感。

---

## 1. 一句總評與五維短評

**一句總評：** 底層透視演算法與無印風規格卡輸出具備 90 分精品骨架，卻在現場拍照動線、手機單手熱區與效能細節上「自己絆倒自己」。

| 審查維度 | 分數 | 一句短評 |
| --- | --- | --- |
| 🎨 **美學與視覺** | **84 / 100** | 暖紙色系、等寬數字與規格卡 PNG 檢驗單質感極佳，唯首頁佔位的 CSS 示意框與規格卡右欄文字單行截斷略顯粗糙。 |
| 🖐️ **介面合理性** | **68 / 100** | 3× 放大鏡與拉平視圖很貼心，但 `capture="environment"` 鎖死手機相簿、「重置角點」緊鄰復原且無 Undo、打字時逐像素重算透視變形拖慢體驗。 |
| ✂️ **80/20 極簡** | **72 / 100** | 不硬做 OCR 是聰明克制，但 HTML 塞了 30 顆按鈕、名片規格重複出現、Step 3 一次攤開 9 個欄位把真正要按的匯出鈕擠到螢幕外。 |
| 🚀 **傳播與分享** | **78 / 100** | 工廠規格卡 PNG 自帶極高 B2B 傳閱價值，但桌面端「分享鈕」不支援時只會重複下載，且欠缺展場最常用的文字摘要一鍵複製。 |
| 🛡️ **差異化護城河** | **86 / 100** | 「名片即比例尺＋不搞幻覺 OCR 改並列拉平縮圖＋一拍產出 PNG/vCard/ICS」精準打中展場詢價閉環，技術與場景組合極具辨識度。 |

---

## 2. 七問直擊

### 賣點是什麼？誰在什麼情境下最受益？
- **核心賣點：** 業務、採購或工程人員在**展覽攤位或工廠打樣現場**，不用隨身帶游標卡尺，只需把對方給的標準 **90×54 mm 名片**平放在小型零件樣品旁拍一張照，就能 100% 本機離線一次完成「**毫米級共面量測＋對照拉平名片建檔＋產出工廠估價規格卡 PNG / vCard / 交期 .ics**」。
- **真實護城河：** 坊間 AR 量尺在近距小零件上誤差大、一般修圖標註沒比例尺、名片掃描 App 則只管聯絡人。`BoothCaliper` 把「名片」同時當作**空間比例尺**與**客戶來源**，尤其刻意放棄易錯的離線中文 OCR、改顯示 Homography 拉平後的高清名片縮圖讓人眼核對，務實程度遠勝過硬塞 AI 辨識的競品。

### 操作方式與介面配置合理、最佳化了嗎？
動線設計為「1. 拍攝 → 2. 量測 → 3. 匯出」三段式方向正確，但實戰細節存在 **5 個高摩擦卡點**：

1. **Step 1 主次顛倒，且 `capture="environment"` 鎖死手機相簿：**
   - `#stageCapture` 的 `.cta-row` 把最高視覺權重的綠色實心主按鈕（`.btn-primary`）給了 `#btnLoadDemo`（「試用示範」），真正來到工具想拍照或傳圖的 `#filePhoto`（`.btn-action`）與 `#btnOpenCam`（`.btn-secondary`）反而靠邊站。
   - 更致命的是 `#filePhoto` 加了 `capture="environment"`，在多數 iOS/Android 手機瀏覽器上這會**強制直開系統相機、完全隱藏「從照片圖庫選擇」**，導致使用者想匯入 5 分鐘前在攤位拍好的照片時無從下手，且與旁邊的 `#btnOpenCam` 功能高度重疊。
2. **Step 2「點兩點畫線」首點無放大鏡，盲點後才能拖曳：**
   - `app.js` 僅在 `state.drag`（拖曳既有角點或量測端點）時繪製 3× 偏移放大鏡 `drawLoupe()`；當使用者在 `#modeMeasure` 模式下用手指**點下第一點（建立 `pendingPt`）與第二點**時，畫面上完全沒有放大鏡輔助。這迫使手機用戶必須先「隨便盲點兩下產生線段」，再去「拖曳兩個端點對準孔心」，多出兩倍手勢。
3. **手機單手拇指熱區錯位，且「重置角點」無 Undo 防誤觸：**
   - 在 `@media (max-width: 900px)` 手機版型下，高頻切換鈕 `.tool-bar`（`#modeCorners`、`#modeMeasure`、`#toggleView`）與狀態徽章 `#calBadge` 被放在畫布**上方**，單手握持拇指根本按不到。
   - `.action-pair` 把高風險的 `#btnResetCorners` 與高頻的 `#btnUndoMeasure`、`#btnClearMeasures` 並排在一起；`btnClearMeasures` 有寫 `state.undoSnapshot` 可復原，但 **`btnResetCorners` 一按就直接覆寫 `state.corners`、沒有任何確認或 Undo**，誤觸一次就把剛調好的四個名片角點全部歸零。
   - `#calBadge` 文字長短不一且放在 `.tool-bar` 末端，切換狀態在窄螢幕容易引發工具列換行，讓下方畫布跟著上下跳動。
4. **Step 3 打字逐字觸發重繪與 Homography 雙線性插值，手機會卡頓：**
   - `app.js` 第 863–868 行將所有 9 個聯絡欄位綁定 `input` 事件直接呼叫 `renderExportPreview()`，而 `renderExportPreview()` **每次都會執行 `buildCardCropCanvas()`**——這表示使用者在 `#inCompany` 或 `#inNotes` 每打一個字或注音選字，瀏覽器就被迫重新執行 `getImageData` 與整張 450×270 像素的 `BoothHomography.warpToPlane()` 雙線性插值！`ensureFlatCache()` 有做 `key` 快取，唯獨 `buildCardCropCanvas()` 完全沒快取。
5. **試用示範覆寫使用者草稿：**
   - 按下 `#btnLoadDemo` 時，`loadImageCanvas(..., scene.contact)` 會呼叫 `saveDraft()`，把「達峰精密工業 / 林志明」直接寫入 `localStorage`（`booth-caliper.draft`），無聲無息蓋掉使用者原本輸入到一半的客戶資料。
   - 桌面鍵盤流僅支援 `?` 開說明與 `Ctrl+S` 存離線檔，Step 2 缺乏 `Ctrl+Z` 復原量測或方向鍵微調選中點位。

### KISS 了嗎？最簡了嗎？
**還沒到 80/20 的極致，主頁與 Step 3 仍偏重工程師全展開思維：**
- **按鈕與欄位膨脹：** 靜態介面共 30 顆按鈕、9 個 input、3 個 select。
- **重複控件：** 「名片規格選單（`#cardPresetCapture` / `#cardPresetMeasure`）」與「旋轉 90°（`#btnFlipCardCapture` / `#btnFlipCard`）」在 Step 1 與 Step 2 重複出現。Step 1 其實還沒看到照片，讓使用者先猜選橫直旋轉意義不大，直接進 Step 2 看圖調整（或記住上次預設、只在 Step 2 提供）更乾淨。
- **Step 3 表單過度攤平：** 手機螢幕一次垂直列出 9 個輸入框（樣品名、公司、姓名、職稱、電話、Email、數量/MOQ、交期、備註），還外加拉平名片縮圖框，導致「匯出按鈕群 `.export-actions`」與「規格卡預覽 `.preview-pane`」被推到很下方。實務上展場先填「樣品名、公司、姓名、電話/Email」就能出圖，其餘「職稱、MOQ、交期、備註」屬於低頻／後補欄位，應該收進可展開的 `<details>` 折疊區。
- **去工程師腔：** `.coplanar-warn` 常駐黃條佔版面空間，且英文原文如 `Coplanar surfaces only`、`Rectified card for accurate entry`、`Card standard` 偏工程檢驗術語；應改為直白現場用語（如「名片與樣品須同貼桌面」、「拉平名片（方便對照輸入）」），且非錯誤的常駐說明可簡化為一行小註或收進「？」。

### 有達到預期的目標嗎？對照宣稱與程式的落差
- **核心數學與匯出紮實兌現：** `homography.js` 的 Hartley 正規化 DLT 解算器、`< 5%` 名片面積閘門 + `LOW ACCURACY` 印記、`export.js` 的 RFC 3.0 vCard / RFC 5545 `.ics` 與 1200px 規格卡 PNG 均為真實可運作的高品質實作，並非展示空殼。
- **三個明顯落差：**
  1. **文件與版號脫鉤：** `docs/HANDOFF.md` 與 `docs/KNOWLEDGE.md` 仍記為 `v001 · Beta`，但實際 `version.js` 已升至 `v002` 且 `index.html` 移除了 `Beta` 標記（`topbar` 目前顯示 `v002 by TaiOne`）。
  2. **Demo 掩蓋了手調痛點：** `demo.js` 預設給好了完美的 4 個像素角點，讓評測時一秒跳過最費力的對角點步驟；但真實拍照後 `defaultCorners()` 只是左半部固定矩形，在沒有輔助對齊或快速拖曳手感下，實際體驗落差感比 Demo 大。
  3. **規格卡右欄長備註截斷：** `export.js` 第 347 行將聯絡與備註欄位直接 `line.slice(0, 38)` 單行寫死，若使用者照著 `#inNotes`（`maxlength="240"`）輸入較多公差或材質要求，印出來的 PNG 規格卡會默默斷字遺失資訊。

### 有更好的做法嗎？（結構級升級）
1. **Step 1 瘦身為「選圖 / 開相機」雙軌入口 ＋ 右上或底部小字試用：** 把綠色主按鈕還給「選擇或拍攝照片（拿掉 `capture` 讓 iOS/Android 系統原生選單自己提供『拍照』與『照片圖庫』雙選項）」，旁附「開啟即時相機」；把「試用示範」降為輕量文字鏈或次要按鈕，直接砍掉靜態佔位的巨大 `.guide-frame`（改為極簡 2 行圖文或直接內嵌在空白態提示裡），手機一打開首屏零捲動立刻能拍能選。
2. **「即按即現」放大鏡＋手機下置工具列：** 在 Step 2 把模式切換（調角點 / 量距離）與「復原 / 下一步」改為吸底或緊貼畫布下方拇指區；並在 `pointerdown` 還沒放開拖曳確定落點前（即手指按住調整 `pendingPt`、放開才落點，類似 iOS 游標或專業標註 App 的 **touch-down preview + lift-to-place**），全程顯示 3× 偏移放大鏡，一次手勢就精準落點，不必先盲點再回頭拖曳！
3. **Step 3 加「一鍵複製 LINE/Email 報價純文字」＋名片縮圖獨立快取：** 在 `export.js` 增加 `buildPlainSummary()`，按一顆「複製文字摘要」即可把樣品名、尺寸列表、公司與交期複製進剪貼簿；同時把桌機上無用的假分享鈕 `#btnSharePng` 改為在 `!navigator.canShare?.({ files })` 時自動隱藏或改為「複製圖片」。

---

## 3. 六大評審犀利點評

- **🎨 美學與視覺總監：** 暖米紙底搭配墨綠與鐵鏽橘告警色非常耐看，規格卡 PNG 本身像日本文具廠出的檢驗單；但首頁 `.guide-frame` 那兩塊 CSS 傾斜假方塊佔了快半個螢幕卻不能點，加上規格卡右欄超過 38 字元就直接被 `slice` 切斷，破壞了整張單據的精緻度。
- **🖐️ 互動與介面合理性審查員：** 我在實戰中最火大的有三件事：手機點「拍照／選照片」竟然因為 `capture="environment"` 無法從相簿選剛拍好的圖；量距離點第一下時沒有放大鏡，一定要盲點再拖曳；還有「重置角點 (`#btnResetCorners`)」就貼在「復原」旁邊，手一滑誤觸連 Undo 都救不回來。
- **✂️ 80/20 減法極簡師：** 30 顆按鈕真的太多了。Step 1 跟 Step 2 重複放名片規格和旋轉 90°；Step 3 一口氣攤開 9 個輸入框，結果在手機上還沒填完就滑到手痠，真正的成果預覽圖和 4 顆匯出按鈕全被壓在螢幕最底部。把職稱、MOQ、交期和備註收進折疊區，首屏才會瞬間呼吸。
- **🚀 病毒傳播與分享顧問：** 輸出的「工廠估價規格卡 PNG」是極強的天然傳播載體，採購轉傳給供應商就會被問「用什麼做的」；但桌機版不支援檔案分享時 `#btnSharePng` 居然默默退化成下載跟左邊 `#btnDownloadPng` 撞車，還不如換成「複製文字報價單（貼 LINE/Teams 秒用）」或「複製圖片」。
- **😈 魔鬼代言人：** 用戶被 Demo 的 62.0 mm / 44.0 mm 完美數據吸引後，拿去拍一個 15 mm 高的射出成型塑膠殼，如果他點在塑膠殼頂面而不是貼桌底緣，因為視差放大整整錯了好幾毫米卻依然顯示綠燈「校準有效」，現場報價出事算誰的？而且 Demo 一點下去就把我原本填一半的客戶草稿用「林志明」覆寫存進 `localStorage`，太冒昧了。
- **🎯 領域／目標族群專家：** 不硬塞離線名片 OCR 改放拉平縮圖對照輸入，完全懂展場光源與中英夾雜名片的痛；但業務逛一天展會收 30 張名片，如果「拍照＋拉四個角點＋點四個端點＋手打聯絡欄」每件樣品要花兩分鐘，他還是會拍完照塞口袋回家整理。把「按住即放大、放手即落點」跟「快速常見尺寸標籤（外寬 / 孔距 / 孔徑）」做出來，才能把單件時間壓進 25 秒內。

> **⚡ 評審團觀點衝突處：**
> - **減法極簡師 vs. 領域專家**：極簡師主張把 `.coplanar-warn` 共面警語與低頻欄位藏起來；魔鬼代言人與領域專家反對完全隱藏共面警語，因為立體零件高度視差會造成實際打樣尺寸誤判。折衷解：保留極簡一行警語在量測區不佔多餘高度，但務必清晰留存，並在點「建立規格卡」遇到異常高長寬比時溫和提醒。
> - **美學總監 vs. 互動審查員**：美學總監喜歡 Step 3 左表單右預覽的雙欄陳列；互動審查員指出手機單欄時必須先把簡化表單與匯出按鈕放在不需長捲動的位置，或將規格卡縮圖預覽置頂、表單改兩段式（常用 4 欄＋進階折疊）。

---

## 4. 🏆 Top 3 最該改的高槓桿升級建議

1. **修正 Step 1 主按鈕優先序、拔除 `capture` 鎖定並解除 Demo 覆寫草稿**（投入小 × 爽度極高）
   - **哪裡改：** `index.html` `#stageCapture` 的 `.cta-row` 與 `#filePhoto`；`app.js` `#btnLoadDemo.onclick`。
   - **怎麼改：** 移除 `<input id="filePhoto">` 上的 `capture="environment"`，讓手機系統同時開放「拍照」與「照片圖庫選圖」；將 `#filePhoto` 的 `.btn-action` 升格為唯一主強調色 `.btn-primary`（文案改「拍攝或選擇照片」），`#btnLoadDemo` 降為輕量 `.btn-ghost` 或文字按鈕並標註「示範模式不覆寫草稿」（`app.js` 載入 Demo 時略過 `saveDraft()`，或僅暫存於記憶體）。順手精簡過高的 `.guide-frame`，把第一屏還給核心動作。

2. **為 Step 2 補齊「按住預覽放大鏡＋放手落點」、保護重置鍵並下移高頻操作區**（投入中 × 現場手感翻倍）
   - **哪裡改：** `app.js` `mainCanvas` `pointerdown` / `pointermove` / `pointerup` 事件與 `btnResetCorners`；`style.css` 手機版 `#stageMeasure` 佈局。
   - **怎麼改：** 在 `#modeMeasure` 新增線段時，改為 `pointerdown` 即顯示 3× 偏移放大鏡預覽準心、`pointermove` 跟隨微調、`pointerup` 才正式落下 `pendingPt` 或完成線段（若拖曳距離極短也能直接完成點選），不需盲點再重拖；`#btnResetCorners` 移出 `.action-pair`（遠離 `#btnUndoMeasure`）並納入 `undoSnapshot` 復原機制；手機版將 `.tool-bar` 與 `.pane-nav` 緊貼畫布下方拇指熱區，固定 `#calBadge` 寬度（`min-width` + 精簡文案）消除折行抖動。

3. **快取 `buildCardCropCanvas()` 消除打字卡頓，並折疊 Step 3 次要欄位＋修正 PNG 截斷**（投入小 × 效能與流暢度直觀改善）
   - **哪裡改：** `app.js` `buildCardCropCanvas()`、`renderExportPreview()`、`btnSharePng`；`index.html` `#stageExport` `.form-grid`；`export.js` `drawSpecCardCanvas()`。
   - **怎麼改：**
     - 比照 `ensureFlatCache()` 為 `buildCardCropCanvas()` 加上角點與卡規 key 快取，聯絡表單打字時只重繪文字層（或加 120ms debounce），徹底解決手機輸入發熱卡頓。
     - `.form-grid` 首屏只留 4 個核心欄（樣品名稱、公司、聯絡人、電話／Email 擇一或並排），將職稱、Qty/MOQ、交期與備註收進 `<details>`（「＋ 更多報價與交期資訊」），讓 `.export-actions` 在手機不用捲動長頁就能點擊。
     - `export.js` 右側聯絡與備註欄改用自動換行函式取代 `.slice(0, 38)`；桌機不支援 `navigator.canShare({ files })` 時隱藏 `#btnSharePng` 或改為「複製文字報價摘要」。

---

## 5. 💎 最值得保留、千萬別改壞的原亮點

- **「拒做易錯 OCR，改以 Homography 拉平名片縮圖＋人工對照」的務實架構**（`buildCardCropCanvas` 與 Step 3 `#cardCropWrap`）：完全零外部依賴與零上傳，徹底避開展場反光／中英混排辨識錯誤，這正是能安心交給工廠打樣的專業底氣。
- **Hartley 正規化 DLT 解算器＋`≥ 5%` 面積閘門＋`LOW ACCURACY` 自動印記**（`homography.js` & `export.js`）：從數學根源防止大圖數值病態與遠拍透視外推失真，並把風險直接寫進輸出圖保護使用者免於誤開模。
- **無印良品紙張感配色與雙層外框卡尺標註**（`style.css` & `drawAnnotations`）：`#f5f3ec` 暖紙底、白色描邊防吃色量測線、垂線卡尺端點與等寬數字標籤，輸出成 `Spec Card PNG` 時直接像一張可歸檔的正式工業檢驗卡。
- **純本地記憶體處理圖片＋非影像草稿隔離＋防誤更新守衛**（`isBoothBusy()` & `site.js` `canApplyUpdate()`）：照片從未進 `localStorage` 也絕不上傳，並在有未儲存量測時阻擋 Service Worker 自動重整，對隱私與穩定度極為友善。

---

## 6. 📋 給開發窗口的討論起手式（精準改版指令）

> 以下是整理好的 `BoothCaliper v003` 優先打磨提案，請直接評估排程並逐項拆解確認：
> 1. **解除拍照／選照封鎖與首屏歸位（`index.html`、`app.js`）**：移除 `#filePhoto` 的 `capture="environment"` 屬性，讓手機端可自由選擇拍照或相簿舊照；將「拍攝／選擇照片」設為 `.cta-row` 唯一主按鈕（`.btn-primary`），`#btnLoadDemo` 改為次要按鈕且載入時**不可**呼叫 `saveDraft()` 覆寫使用者的 `localStorage` 草稿；精簡 `.guide-frame` 高度讓首屏零捲動可用。
> 2. **補齊 Step 2 點測放大鏡與手機熱區防護（`app.js`、`style.css`）**：為 `#modeMeasure` 新增點位加入「按住預覽 3× 放大鏡、放手落點」手勢；將 `#btnResetCorners` 移離 `#btnUndoMeasure` 並加入 `undoSnapshot` 復原支援；手機版將 `.tool-bar` 移至畫布下方拇指區，固定 `#calBadge` 版面避免折行抖動。
> 3. **解除 Step 3 打字卡頓與表格臃腫（`app.js`、`index.html`、`export.js`）**：為 `buildCardCropCanvas()` 補上類似 `ensureFlatCache()` 的快取鍵（避免打字逐字重算 `warpToPlane`）；將職稱／Qty／交期／備註收進 `<details>` 折疊區；修正 `export.js` 聯絡欄 `.slice(0, 38)` 截斷問題改為自動換行；不支援原生檔案分享時將 `#btnSharePng` 改為「複製文字報價摘要」或隱藏避免與下載重複，並同步更新 `docs/HANDOFF.md` 版號記錄（對齊 `v002`→`v003`）。
