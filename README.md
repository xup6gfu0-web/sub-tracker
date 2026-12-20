# 訂閱小帳｜個人訂閱費用管理
不需要後端、資料庫、npm 安裝或建置。網站是繁體中文靜態前端，資料先寫入瀏覽器，Google Drive 同步可選。專案沒有放入你的資料、Google Client ID 或密鑰。

## 先試用
1. 解壓縮，進入包含 `index.html` 的資料夾。若有 Python，在該資料夾執行 `python -m http.server 8000`（Windows 也可用 `py -m http.server 8000`）。
2. 打開 `http://localhost:8000`。請透過 HTTP 網址開啟，不要直接點兩下 HTML，以免瀏覽器限制模組與登入。
3. 可先用不含個資的測試訂閱試算；有 Node.js 20 或更新版本時，可在資料夾執行 `npm test`，不用先安裝套件。

## 發布到 GitHub Pages
**GitHub Free 只能從 Public 儲存庫發布；若個人帳號要從 Private 儲存庫發布，需要 GitHub Pro。** 一般 GitHub Pages 網站網址仍可被公開開啟，即使來源儲存庫是 Private。只有程式碼被上傳，訂閱資料不會跟著發布。若不想公開程式碼、不想付費，仍可在本機用這個網站；「免費＋Private 儲存庫＋GitHub Pages」無法同時滿足。請參考 [GitHub Pages 發布設定](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)與[網站可見性](https://docs.github.com/en/pages/getting-started-with-github-pages/about-github-pages)。

1. 登入自己的 GitHub 帳號，選 **New repository**，例如取名 `sub-tracker`。免費方案選 **Public**，已有 Pro 且想隱藏程式碼就選 **Private**。
2. 在儲存庫選 **Add file → Upload files**。上傳解壓後資料夾**裡面**的檔案到 `main` 的根目錄，不是上傳 ZIP，也不要多包一層。確認 `index.html`、`app.js`、`core.js`、`drive.js`、`styles.css`、`sw.js`、`manifest.webmanifest` 在同一層；保留 `icons/` 結構與 `.nojekyll`。README、測試和 `package.json` 可一起上傳，但不是網站執行必需。
   - 若網頁上傳沒帶入隱藏檔，回到 GitHub 選 **Add file → Create new file**，補一個根目錄的空白 `.nojekyll`。也可以使用 GitHub Desktop 提交整個專案。
   - **不要上傳** JSON 備份、Client Secret、存取權杖或任何私人資料。
3. **Settings → Pages → Build and deployment**，選 **Deploy from a branch**、分支 `main`、路徑 `/(root)`，再選 **Save**。
4. 發布完成後按 **Visit site**，例如 `https://你的帳號.github.io/sub-tracker/`。手機可從瀏覽器選單將網站加入主畫面。先在線開啟一次並等資源載入後，才可離線使用核心功能。

## 用自己的 Google 帳號開啟 Drive 同步
1. 用要保存資料的私人 Google 帳號開啟 [Google Auth Platform](https://console.cloud.google.com/auth/overview)。如提供[個人模式](https://console.cloud.google.com/auth/overview/personal)，優先使用個人模式專案：僅建立者本人可授權，不受外部測試使用者的七天期限限制。若沒有個人模式，用一般專案設定品牌與支援信箱，選 **Audience → External → Testing → Add users**，加上自己的 Gmail。外部測試授權通常七天到期。
2. 在**同一個專案**打開 [Google Drive API](https://console.cloud.google.com/apis/library/drive.googleapis.com)，點 **Enable**。在 Google Auth Platform 的 **Data Access** 加入 `https://www.googleapis.com/auth/drive.appdata`。這個範圍只允許存取本應用程式的資料，不會列出你的其他 Drive 檔案。個人用量通常遠低於標準配額。
3. **Clients → Create client → Web application**。在 **Authorized JavaScript origins** 輸入 `https://你的帳號.github.io`，**不加 `/sub-tracker/`、尾端斜線或其他路徑**。若要本機測試，可再加 `http://localhost` 和 `http://localhost:8000`。**Authorized redirect URIs** 留白；本專案使用 GIS 彈出式視窗，不使用回呼頁面。
4. 複製以 `.apps.googleusercontent.com` 結尾的 **Client ID**，**不要複製 Client Secret**。回網站 **設定**，貼上 Client ID、輸入裝置簡稱、按 **儲存設定**，再按 **連接 Google 雲端**，用正確帳號授權。
5. 先用一筆測試訂閱驗證：看見「已同步」後，用另一台裝置開同一網站，輸入同一 Client ID、登入同一 Google 帳號，確認看得到該筆訂閱及異動記錄。

### 同步與備份怎麼運作
- `sub-tracker-data.json` 儲存在私人 Google Drive 的 **appDataFolder**，一般不顯示在「我的雲端硬碟」。資料包含訂閱、信用卡繳款日、異動和匯率。需取回副本時，在網站設定裡匯出 JSON。
- 每次修改會先儲存本機，停下操作 1.5 秒後再比對並上傳。回到前景、恢復網路、使用「立即同步」，或頁面保持開啟時的定期檢查，也會比對。以資料中的 `updatedAt` 決定哪個版本較新，不是以檔名、瀏覽器快取或 GitHub 檔案日期判定。
- 如果兩台裝置各自離線修改，**不會逐項合併**，較新的版本優先；本機未上傳版本若被載入的雲端版本取代，會留一份可在設定下載的復原版本。建議等「已同步」再換裝置操作，避免同時編輯。
- OAuth 權杖只留在目前頁面記憶體。關閉或重新整理頁面、權杖過期後，需按按鈕重新授權。沒有伺服器，不能在網站關閉時同步。每台裝置的 Client ID、裝置簡稱存 localStorage；使用無痕模式、清除網站資料或切換瀏覽器會影響本機存檔。
- 同一個瀏覽器使用者設定檔會綁定首次連接的 Google 帳號，以避免誤傳到其他帳號。如要用不同帳號請開另一個瀏覽器使用者設定檔。共用電腦建議另開自己的使用者設定檔；不要在同一個網站來源託管不信任的程式。
- 自訂圖示網址會由瀏覽器向該圖片網站取得；在意隱私或希望離線可用時，選內建圖示。
- 存取權杖、Google 密碼、信用卡資訊不會儲存到 GitHub 或備份。付款管道只記「信用卡」等類型，不需要填卡號。

### 金額與扣款規則
- 月均與年化是預估，週繳以 52 期換算，月曆依實際日期列出每次預估扣款。若同一個月有 5 個週扣日，會列出 5 筆。
- 月／季／半年／年均沿用起始日；月份沒有同一日，就用該月最後一日。試用期的首次付費日成為後續扣款錨點。暫停期間不列入扣款，恢復後沿用原週期。
- 信用卡繳款截止日：在 **設定 → 信用卡繳款日** 新增卡片名稱、每月結帳日和每月繳款截止日（不需要卡號）。訂閱的付款管道選「信用卡」後，可指定是哪一張卡。
  - 結帳日當天（含）以前的扣款算進這一期帳單；截止日數字大於結帳日就在同月，否則在下個月。月份沒有那一天時用該月最後一天，若因此不晚於結帳日則順延一天。
  - 扣款月曆用 💳 標出每張卡的截止日，點進去可看帳單期間、包含哪些訂閱和合計；總覽也會列出接下來 30 天的卡費截止日。合計只含這裡記錄的訂閱，實際卡費以銀行帳單為準；銀行入帳若晚一兩天，可能落到下一期。
  - 刪除卡片不會刪除訂閱，綁定的訂閱會改成「未指定哪一張」。
- 月曆是用目前的金額與匯率回算，不等於實際付款歷史。刪除訂閱會移出月曆但保留異動記錄；網站不會代你付款、暫停或退訂服務。

### 設定參考
- [Google OAuth 用戶端與 Authorized JavaScript origins](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid)
- [Google Identity Services 瀏覽器權杖生命週期](https://developers.google.com/identity/oauth2/web/guides/use-token-model)
- [Google Drive appDataFolder](https://developers.google.com/workspace/drive/api/guides/appdata)
- [Google Drive API 配額](https://developers.google.com/workspace/drive/api/guides/limits)
