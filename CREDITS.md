# Credits

The parts of this site that other people made, and their licences.

| Part | Files | From | Licence |
|---|---|---|---|
| Photo reader: models | `ocr/det.js`, `ocr/rec.js` | PP-OCRv6 small by [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR), ONNX files of [RapidOCR](https://github.com/RapidAI/RapidOCR) 3.10.0, made smaller by us | Apache 2.0 |
| Photo reader: engine | `ocr/engine.js`, `ocr/wasm.js`, `ocr/wasm-old.js` | [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) 1.18.0 | MIT |
| Photo reader: unpacking | inside `ocr/engine.js` | [fflate](https://github.com/101arrowz/fflate) 0.8.2 | MIT |
| Pinyin | `vendor/pinyin-pro.js` | [pinyin-pro](https://github.com/zh-lx/pinyin-pro) | MIT, text in the file |
| Simplified and Traditional | used to build `passages.js` and `hsk.js` | [opencc-js](https://github.com/nk2028/opencc-js) and [OpenCC](https://github.com/BYVoid/OpenCC) | MIT, Apache 2.0 |
| Letters | `vendor/figtree.woff2`, `vendor/figtree-ext.woff2` | [Figtree](https://github.com/erikdkennedy/figtree) by Erik Kennedy | SIL Open Font License 1.1, text in `vendor/figtree-LICENSE.txt` |
| English word meanings | `meanings.js`, `data/meanings-source.csv`, `data/meanings-fixes.json` | [CC-CEDICT](https://www.mdbg.net/chinese/dictionary?page=cedict) through the HSK 3.0 vocabulary lists by [HSKStory](https://github.com/bezlant/hsk-3-vocabulary), shortened and corrected by us | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/): changed versions of these three files must keep this licence |
| HSK word levels | `data/hsk-words.csv`, `hsk.js` | The HSK 3.0 syllabus of November 2025, Center for Language Education and Cooperation, [chinesetest.cn](https://www.chinesetest.cn/HSK) | Word list of a public exam standard |

Licence texts: Apache 2.0 and MIT for the photo reader in `ocr/LICENSES.txt` (the Apache text there also covers the OpenCC data), the Open Font License in `vendor/figtree-LICENSE.txt`, MIT for pinyin-pro at the top of `vendor/pinyin-pro.js`. The single-file version carries this page and these texts at its end.

The character on the icons was drawn with the typeface LXGW WenKai TC (SIL Open Font License 1.1); the typeface itself is not included. Sources and licences of the test photos, which are not part of the site: `test/photos/truth.json`.

HSK is the name of the exam of the Center for Language Education and Cooperation. This site is not made or checked by them.

The passages in `passages.txt` were written for this site.
