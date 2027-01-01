# Daily English · 常用詞彙庫與單字卡

繁體中文介面的英文詞彙參考網站，以原生 HTML、CSS、JavaScript 製作，不需套件安裝或建置。

- [首頁](https://ehvacr9.github.io/English_site/) 提供單字卡、常用詞彙庫與兩份 PDF 詞表的入口。點選任一頁的 Daily English 標誌會重新載入首頁。
- [單字卡](https://ehvacr9.github.io/English_site/flashcards.html)
- [常用詞彙庫](https://ehvacr9.github.io/English_site/library.html)
- 原始碼：https://github.com/ehvacr9/English_site

## 常用詞彙庫

| 詞庫 | 依據 | 收錄方式 | 每頁 50 筆 |
| --- | --- | --- | --- |
| 全部（預設） | 兩份詞表 | 保留 Oxford 的 3,000 筆詞條，另加入 Longman 獨有的 578 個詞頭，共 3,578 筆。 | 72 頁 |
| Oxford 3000 | [單字與詞性版 PDF](./The_Oxford_3000.pdf) | 3,000 筆詞條、3,308 組詞性。保留來源的同形詞編號及括號註記，a、an 共用一筆詞條。 | 60 頁 |
| Longman 3000 | [Longman Communication 3000 PDF](./longman_3000_list.pdf) | 3,591 筆原表記錄依拼法整理為 3,160 個詞頭。不同詞性依出現順序列出，a 和 an 各自一筆。 | 64 頁 |

「全部」「Oxford 3000」「Longman 3000」三種篩選均依字母排序，可搭配關鍵字和字首。切換詞表會保留搜尋條件，並回到第一頁。兩表共有的 2,582 個拼法在兩邊都可查閱，詞性以各自的 PDF 為準。例如 Oxford 的 map 有名詞及動詞，Longman 的 map 僅列名詞。Oxford 的 bank (money) 和 bank (river) 分列，Longman 只有一筆 bank。

- 可同時使用關鍵字搜尋與 A–Z 字首篩選。搜尋忽略大小寫、前後空白與彎／直單引號差異。變更條件會回到第一頁，「清除篩選」可重設兩項條件。
- 每筆附 Oxford、Cambridge、Longman、Collins、Merriam-Webster 五家官方查閱連結。a、an 各自提供五家連結。已移除逐筆 PDF 頁碼連結，仍保留側邊及頁尾的完整詞表入口；資料檔中的頁碼保留供來源驗證。
- Oxford 與 Longman 的連結分別以紫色 ● 與綠色 ◆ 標記是否出現在對應的 3000 詞表；有多個 Oxford 連結時附上拼法或詞性。標記依兩份 PDF 逐詞核對，Oxford 同詞頭的不同義項也會分別標示；不推論 Cambridge、Collins 或 Merriam-Webster 的詞表收錄狀況。
- 辭典查詢會移除詞頭後方的來源編號與括號說明，保留片語，將彎單引號正規化。Oxford 按詞性列出核對過的直接詞條連結（例如 map 的 noun、verb）；其他辭典採官方詞條網址格式。
- 辭典可能收錄在其他拼法或詞義下；連結並不保證直接跳到同一詞性或詞義。各家可用性與反自動化限制由原站決定，未逐一在線驗證所有外部頁面。網站不複製辭典釋義。
- 原生表格、鍵盤可操作的搜尋與分頁，窄螢幕以卡片顯示單字、詞性與五家辭典連結。
- 資料未載入時顯示明確警告，不以空詞庫假裝載入成功。停用 JavaScript 時提供 PDF 替代入口。

## 單字卡

[單字卡](./flashcards.html) 與詞彙庫共用 [vocabulary.js](./vocabulary.js)。每輪用 Fisher–Yates 洗牌，從「全部」3,578 筆詞條隨機抽出一張顯示，不受詞庫頁的篩選影響。按「再抽一張」沿洗牌順序前進，「上一張」可回顧。每筆詞條在一輪中只出現一次，不同義項可能共用同一拼法。重新洗牌或重新載入會開始新一輪。

按「再抽一張」時，若有辭典資料待載入，畫面會顯示轉圈提示及半透明遮罩。各家查詢完成、失敗或逾時後，提示會自動關閉。已有完整快取時直接顯示新卡。

每張卡片先列出單字、詞性、收錄詞表與發音控制。「Definitions」集中顯示各家英文釋義，「Examples」按相同的辭典順序列出例句及朗讀按鈕。其餘連結集中放在「辭典查詢」。所有內容直接展開。

### 美式與英式朗讀

- 單字、重播及例句都使用所選口音。每次播放時先查詢裝置上的美式（`en-US`）或英式（`en-GB`）語音。若沒有相符語音、語音合成出錯或四秒內未開始，會使用 Google 翻譯的線上朗讀。
- 線上朗讀只在點選播放後，將該單字或例句和所選口音送到 `translate.googleapis.com/translate_tts`，由瀏覽器直接播放 MP3。頁面不傳送來源網址，也不預先下載其他單字或例句的語音。最近播完的線上音檔可在同一張卡上重播。
- 此[非官方介面](https://github.com/pndurette/gTTS#disclaimer)目前免金鑰，可能限流或變更。連線失敗或等待音訊超過八秒時會顯示提示，可再次點選播放。程式不會自動改用其他口音。切換口音、換卡或離開頁面會停止當前朗讀。

### 點選單字查詢

點選卡面詞條、定義或例句中的英文單字可開啟[查詞選單](./word-lookup.js)。卡面上的完整詞組可一起查詢，內文的撇號及連字號會保留在單字中。選單只在選擇辭典後才以查詢詞開啟新分頁，各家收錄範圍不同。原有的辭典來源連結和朗讀按鈕仍可直接使用。

- Oxford 優先開啟卡片依詞性及同形詞編號選取的官方詞條，例如月份 May 與情態動詞 may 會開啟不同頁面。括號說明、定義和例句中的字，只有在 Oxford 詞表有大小寫相符的唯一連結時才直接開啟，其他情形使用官方搜尋。
- Longman 詞表中的單字直接開啟官方詞條，網址用小寫和連字號，例如 `ice-cream`、`o-clock`。若所選拼法沒有獨立詞條，且可對應到詞表中唯一的規則複數來源，會查詢單數詞條（例如 plants 查 plant）。其餘拼法保留官方搜尋，原文顯示不變。

用 Tab 移到單字，按 Enter 或空白鍵開啟選單，可用 Tab、方向鍵、Home 和 End 選擇辭典。按 Escape 關閉並回到原單字，也可以點選選單外部關閉。

[card-answers.js](./card-answers.js) 保存離線例句與義項比對資料。[自編筆記](./scripts/card-notes.json) 和 [WordNet 3.0](./wordnet-license.txt) 的釋義只供程式比對，不顯示在卡片上。WordNet 授權聲明保留在資料檔與 [wordnet-license.txt](./wordnet-license.txt)。

### 辭典釋義與例句

每家辭典最多選一個相符義項。可讀取釋義時會顯示英文原文，同一義項有完整例句時附上例句及朗讀按鈕。找不到合適內容時保留官方查詢連結。

- [dictionary-examples.json](./scripts/dictionary-examples.json) 依單字卡的完整詞條名稱及官方詞條網址保存核對過的原句。新增例句時，請使用該卡對應的查詢網址，確認詞義及詞性，然後重建單字卡資料。重建後即可離線顯示。
- 換卡時依序顯示 Oxford、Cambridge、Longman、Collins、Merriam-Webster 的結果。每家最多發出一次請求，同時取得釋義與例句。已有本站核對的例句時優先顯示，仍會查詢該家釋義。
- Oxford 會依詞性和同形詞編號選取本站已核對的 Oxford Learner’s Dictionaries 詞條網址，透過 [CORS.dev 的免金鑰 API](https://cors.dev/docs) 讀取官方網頁。瀏覽器會核對網頁標示的正式網址、詞條編號、詞頭及詞性，只從符合義項的釋義及例句擷取純文字。只有搜尋入口或沒有對應詞性連結時不送出請求。
- CORS.dev 是第三方網頁讀取服務。若服務限流或暫時無法使用並回傳 `Retry-After`，該頁會等到指定時間後再接受該服務的新查詢。這段期間仍可查看已收錄的原句、點選官方連結及使用其他辭典。
- Cambridge 使用 [chenelias 的非官方 API](https://github.com/chenelias/cambridge-dictionary-api)（`https://dictionary-api.eliaschen.dev/api/dictionary/en/{word}`），Longman 直接讀取辭典詞條。兩家使用卡片的第一個查詢詞。
- 比對時將直撇號、彎撇號和全形撇號視為相同字元，顯示時保留原文。`o’clock` 只採用報時副詞義，例句須包含一至十二點的數字或英文寫法。Longman 的[主詞條](https://www.ldoceonline.com/dictionary/o-clock)只列出交叉參照，因此直接讀取[報時片語](https://www.ldoceonline.com/dictionary/one-o-clock-two-o-clock-etc)，核對正式網址、片語詞頭和回指主詞條的連結。沒有合適例句時，查詢連結仍指向主詞條。
- Collins 透過 CORS.dev 以第一個查詢詞請求有道詞典的免金鑰 JSON 介面（`https://dict.youdao.com/jsonapi`），限定 `collins` 資料。只採用[《柯林斯英漢雙解大詞典》](https://dict.youdao.com/w/eng/bank/#collinsResult)對應義項下的英文釋義（`tran` 的英文部分）和原句（`exam_sents.sent[].eng_sent`），排除省略片段、翻譯及其他來源的例句。雙解版用例可能與 Collins 官網不同，練習說明提供當前詞條的雙解版連結。
- Merriam-Webster 透過 CORS.dev 讀取[官方詞條](https://www.merriam-webster.com/dictionary/kind)，核對正式網址、詞頭和編號詞性。只使用主辭典中同一義項的釋義與例句，排除新聞用例、其他詞條及子義項的例句。
- 五家都先核對詞頭與詞性，並辨識 `noun [C/U]`、`noun (2)` 等標記。自編筆記可用 `pos` 指定詞表中的一種詞性，重建時會檢查。WordNet 排在第一的義項不一定適合初學者，例如 `soil` 採名詞「土壤」，`plant` 採名詞「植物」。這些詞和 `bank (river)` 等分列義項還須符合各自的義項提示。
- 一般單字若已指定詞性、沒有義項提示或離線例句，且某家釋義和本機筆記沒有共同關鍵字，會再比較該家符合詞性的第一筆釋義。至少三家釋義須共有兩個關鍵字，排除單字本身和常見泛用詞。已有直接匹配的結果時，至少一家直接匹配的辭典須參與這次比對。這個步驟不會額外發送請求。
- 只顯示所選義項下含目標詞的完整原句，名詞也接受常見規則複數。缺少合適原句時保留該家的查詢連結，即使已有定義也不從其他義項借用例句。自動比對仍可能漏選或誤判。
- 成功取得的釋義與原句只按辭典和完整卡名暫存於本頁，換卡時取消未完成的請求。服務逾時、跨來源讀取受限或找不到合適原句時，保留查詢連結。

需要重建單字卡資料時，下載 [NLTK 的 WordNet 3.0 壓縮檔](https://raw.githubusercontent.com/nltk/nltk_data/gh-pages/packages/corpora/wordnet.zip)，直接執行下列指令，無須解壓。

```powershell
py scripts\import_card_answers.py "C:\path\wordnet.zip"
```

### 盤點與批次匯入原文例句

執行第一行可查看各家已收錄的原句數，統計不含線上暫存。第二行會輸出 3,578 張卡片與五家辭典共 17,890 列的 UTF-8 CSV，空白例句表示本機尚未收錄。輸出不會覆蓋現有檔案。

```powershell
py scripts\import_card_answers.py
py scripts\import_card_answers.py --export-csv coverage.csv
```

將可公開展示且已確認出處、詞性與義項的資料依 CSV 格式匯入。必填欄位為完整卡名 `word`、辭典名稱 `dictionary`、詞條網址 `url`、原句 `example`。可保留匯出時的 `pos` 與 `term` 做額外核對。若改用 `other_urls` 中的另一個詞條網址，請同步核對查詢詞。Oxford 搜尋頁只供查詢，無法作為原句出處。

```powershell
py scripts\import_card_answers.py "C:\path\wordnet.zip" --import-csv verified-examples.csv
py -m unittest discover -s scripts
```

每張卡每家辭典保留既有原句，缺少時依檔案順序選取第一句符合拼法及標點檢查的候選句。空白與不符合的候選句會略過。來源不符或同一網址的同一句被分配到不同義項時，程式會中止並指出問題。匯入會更新 `scripts/dictionary-examples.json` 及 `card-answers.js`，發布時請同步更新 `flashcards.html` 中資料檔的版本參數。

## 本機預覽

直接開啟 [首頁](./index.html)、[單字卡](./flashcards.html) 或 [常用詞彙庫](./library.html)，也可以使用 VS Code 靜態網站工具預覽。首頁不會載入詞庫資料。Oxford 詞庫、Oxford 詞性連結、Longman 詞庫及兩份詞表共用的拼法清單分別以 [oxford-words.js](./oxford-words.js)、[oxford-links.js](./oxford-links.js)、[longman-words.js](./longman-words.js)、[wordlist-membership.js](./wordlist-membership.js) 載入。五家辭典的線上釋義和例句使用 `fetch`。共用樣式為 [styles.css](./styles.css)，搜尋、表格與分頁為 [library.js](./library.js)，單字卡互動為 [flashcards.js](./flashcards.js)。

Google Fonts 是可選字型，無網路時自動使用系統字型。

## 重新匯入與驗證

[scripts/import_oxford.py](./scripts/import_oxford.py) 使用 Python 與 PyMuPDF，解析每頁與跨行條目，以「·」區隔詞性群組，未知格式、重複詞頭或數量不等於 3000 時報錯，不略過錯誤。保留來源中的 `noun.` 等原始寫法。

```powershell
py scripts\import_oxford.py
py scripts\import_longman.py
py scripts\import_wordlist_membership.py
py -m unittest discover -s scripts -p "test_*.py"
```

若缺少 PyMuPDF 再執行 `py -m pip install PyMuPDF`。請透過上述指令更新資料檔。正常瀏覽網站不需要 Python。

首頁導覽與單字卡的瀏覽器測試使用 Node.js 和 Playwright，模擬 GitHub Pages 的專案路徑與五家辭典的回應。已安裝 Playwright 和 Chromium 時可執行 `node --test scripts/test_home.js scripts/test_flashcards.js`。若要使用本機的 Microsoft Edge，先在 PowerShell 執行 `$env:BROWSER_CHANNEL = "msedge"`。

[scripts/import_wordlist_membership.py](./scripts/import_wordlist_membership.py) 從兩份 PDF 計算共同拼法，移除 Oxford 註記和編號、拆分 a 和 an，忽略大小寫、彎／直單引號及多餘空白。這份清單僅控制收錄標記。

### Oxford 詞性連結

[oxford-links.js](./oxford-links.js) 於 2026-11-03 依 [Oxford 官方詞表](https://www.oxfordlearnersdictionaries.com/wordlists/oxford3000-5000) 核對，並補查該表未涵蓋的 13 個單字官方詞條頁，共 **3,817 個詞性連結，涵蓋全部 3,000 筆 PDF 詞條**。727 筆顯示多個連結。只保存詞頭、詞性與網址，不複製釋義、例句或音訊。

PDF 的 `v.` 可配對線上的 verb、linking verb、modal verb、auxiliary verb；例如 cannot 在 PDF 是 v.，線上為 modal verb，表格原始詞性不改，連結標籤使用線上分類。同一詞性如有多個官方詞條皆保留，不以詞義文字猜測網址。同字不同義可能共用一頁，請在辭典中確認所需詞義。

更新連結時先下載官方詞表 HTML 至本機；對未配對的單字另下載 Oxford 官方搜尋結果／詞條頁，命名為 `oxford-entry-單字.html`。執行：

```powershell
py scripts\import_oxford_links.py "C:\path\oxford-wordlist.html" --entries "C:\path\entry-pages"
```

[scripts/import_oxford_links.py](./scripts/import_oxford_links.py) 擷取官方詞表的詞性／href，並從補查頁的 canonical、描述及其他結果連結補足資料。任何 PDF 詞性未配對便報錯，不以猜測編號或搜尋入口冒充直接連結。原始 HTML 為開發時參考，不部署。詞庫或連結資料缺少時，頁面顯示載入失敗，不悄悄省略。

## 來源 PDF

使用者提供的 Oxford 與 [Longman PDF](./longman_3000_list.pdf) 均保存於專案、GitHub 與網站。使用者已授權本次複製及公開；原文件權利仍屬其權利人，本專案不授予第三方額外轉授權。

### Longman 詞性與辭典連結

[scripts/import_longman.py](./scripts/import_longman.py) 從 Longman PDF 擷取全部詞頭。逗號分列的詞性會拆開，相同詞性只列一次。原表 to 有一列未標詞性、另一列標為 prep，頁面只顯示明列的 prep。網站不顯示 S/W 頻率。

- Oxford 連結按拼法及 Longman 詞性配對。離線匯入使用 [Oxford 詞性連結](./oxford-links.js) 與[補充連結](./scripts/oxford-extra-links.json)。無法核對的詞性提供「Oxford 搜尋」入口。更新 Oxford 連結後請重新執行 Longman 匯入。
- [Cambridge 連結資料](./scripts/cambridge-links.json) 保存原有 578 個詞頭的查詢網址、核對日期及狀態。其餘詞頭使用辭典的通用查詢網址格式。
- [scripts/select_words.py](./scripts/select_words.py) 也可作離線抽樣工具。

## GitHub Pages

[部署流程](./.github/workflows/pages.yml) 發布三個 HTML 頁面、CSS、首頁插圖、九個 JavaScript 檔、WordNet 授權聲明與兩份 PDF。推送到 `main` 後自動部署，Pages 的 Source 應設為 **GitHub Actions**。修改後提交並執行 `git push origin main` 即可更新，部署狀態可於 Actions 查看。
