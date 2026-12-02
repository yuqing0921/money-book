# 第三方元件

這個資料夾是在手機上辨識收據文字用的 OCR 引擎，原樣放進來，沒有修改。

- `tesseract.min.js`、`worker.min.js`：[tesseract.js](https://github.com/naptha/tesseract.js) 5.1.1，Apache-2.0 授權
- `core/`：[tesseract.js-core](https://github.com/naptha/tesseract.js-core) 5.1.1，Apache-2.0 授權
- `lang/`：Tesseract 的語言資料（jpn 日文、eng 英文，4.0.0_best_int），來自 [tessdata](https://github.com/tesseract-ocr/tessdata_best)，Apache-2.0 授權

要支援其他語言時，把對應的 `xxx.traineddata.gz` 放進 `lang/`，再改 `js/receipt.js` 裡的 `LANGS`。
