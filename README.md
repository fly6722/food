# 池上木片便當｜線上訂餐

使用純 HTML、CSS 和 JavaScript 製作的繁體中文訂餐頁面，餐點圖片取自專案中的菜單照片。

## 使用方式

直接開啟 `index.html`，或在專案資料夾執行：

```bash
python -m http.server 8000
```

然後前往 `http://localhost:8000`。

## 功能

- 七款便當與蔬食品項
- 餐點分類、關鍵字搜尋和價格排序
- 可調整數量的購物車
- 自取／外送資料表單、訂購者 Email 與訂單確認信

## 啟用訂單 Email

網站託管在 GitHub Pages，前端不會保存 Gmail 密碼。寄信由 Google Apps Script 執行，並以部署該 Apps Script 的 Gmail 帳號寄送訂單確認信；同一封信會密件副本寄到店家帳號。

1. 到 [Google Apps Script](https://script.google.com/) 建立專案，將 `apps-script/Code.gs` 的內容貼入 `Code.gs`。
2. 在 Apps Script「部署」→「新增部署」選擇「網頁應用程式」，設定「執行身分」為自己，存取權設為「任何人」，完成授權並部署。
3. 複製部署頁提供、結尾為 `/exec` 的網址。
4. 將該網址填入 `index.html` 的 `ORDER_WEB_APP_URL`，再提交變更到 GitHub。

若店家收件地址和部署 Apps Script 的帳號不同，請在 Apps Script「專案設定」→「指令碼屬性」新增 `ORDER_OWNER_EMAIL`，值填入店家收件地址。預設會使用部署者的帳號。

訂單表單在設定 `ORDER_WEB_APP_URL` 前不會假裝完成寄送。Apps Script 的 Web App 必須保持可供「任何人」呼叫，才能讓顧客送出訂單。

