# 領域共備GO Gemini 技能（domain-meeting-go-skill）

把「[領域共備GO](https://cagoooo.github.io/domain-meeting-go/)」教師社群會議紀錄網站的產出流程，改寫成 Gemini 技能（SKILL.md）。
老師用**自己的 Gemini 帳號額度**產生照片描述與會議總結，不受原網站每個帳號每天 5 份的限制；再用免費排版工具匯出和原網站一模一樣的 Word／PDF。

🌐 網站：https://cagoooo.github.io/domain-meeting-go-skill/

## 內容

- `skill/SKILL.md`：技能本體（收齊會議資訊 → 逐張照片描述 → 依會議類別寫總結 → 輸出「報告資料包」）
- `skill/references/`：6 種會議類別寫法、照片描述規則、報告與資料包格式
- 網站：下載技能 zip、安裝教學、沒有技能功能時的「複製貼上」替代方法
- 免費報告排版工具：貼上資料包＋放照片，匯出 Word（簽到表、2×2 照片、總結）與 PDF（期刊雙欄版），全部在瀏覽器裡完成

## 安裝到 Gemini

1. 到網站下載 `domain-meeting-report.zip`（不用解壓縮）
2. 電腦開 Gemini 網頁版 → Customize → Skills → Create → Upload → 選 zip
3. 對話框輸入 `/`（或 `@`）選 `domain-meeting-report`，上傳會議照片

> 依 Google 官方說明，技能目前開放給 18 歲以上的個人 Google 帳號；學校帳號之後才開放。

## 開發

```bash
npm install
npm run dev     # 會先把 skill/ 打包成 public/domain-meeting-report.zip
npm run build
```

---

Made with ❤️ by [阿凱老師](https://cagoooo.github.io/Akai/)・桃園市龍潭區石門國民小學
