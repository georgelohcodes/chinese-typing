# Chinese typing practice

A website where students learn Chinese by typing it or reading it aloud: 70 graded passages (HSK 1 to 9), games, words that come back for review, progress charts, and practice made from a photo of a workbook page.

Making a video about it? Start with [video/BRIEF.md](video/BRIEF.md).

The way through: home (one big button), then "Type, Speak or Both", then a screen with only the text. `node test/stages.js --shots=<folder>` shows the home screen of ten made-up students, from the first visit to four months in.

## Try it

Run `npm install && npm run bundle`, then double-click `dist/chinese-typing.html`. The whole site is in that one file. It is meant for a computer.

## Put it online

Everything a web host needs is in the folder `dist/site`. `dist/chinese-typing-site.zip` holds the same files. Pick one free host:

- **Netlify Drop** (the quickest): open app.netlify.com/drop and drag the folder or the zip file onto the page. Sign up or log in within an hour, or the site is removed. New version: log in and drag the new folder onto the "Deploys" page of the same project.
- **Cloudflare Pages**: log in at dash.cloudflare.com, create a Pages application, choose "Drag and drop your files", give it a name, drop the folder or the zip file, then deploy.
- **GitHub Pages** (this repository): the site is the branch `gh-pages`, a copy of the folder `docs`: https://georgelohcodes.github.io/chinese-typing/. New version: `npm run bundle && npm run docs`, commit, push, then `npm run live`.

These steps come from memory and from search summaries of the official pages (December 2026). The pages themselves could not be opened, so a button may have another name.

Keep the same web address. Students' progress belongs to the address: at a new one they start empty.

## Phones

Give students the web address, not the file.

- iPhone and iPad open a file from Mail, Messages, chat apps or Files as a preview without scripts, so nothing works.
- Android depends on the app: some show a preview without scripts, others open the browser with a temporary `content://` address, where progress may be lost.

This is from memory and was not tested on real phones. At the web address, a student can add the site to the home screen (iPhone: Share, then Add to Home Screen). After one visit it also opens without internet. Photos work without internet once one photo has been read.

## What is saved, and where

Only in the student's browser: progress, missed words, settings and the text of their own pages. There is no account and no server that collects anything. Photos never leave the device and are not saved.

Clearing the browser's data deletes the progress. Safari may also do so after seven days without a visit, unless the site is on the home screen. "Save a copy" on the Progress screen makes a file that can be loaded on another device.

## Change the content

Once: install [Node.js](https://nodejs.org) 22, open a terminal in this folder and run `npm install`.

| To change | Edit | Then run |
|---|---|---|
| Passages | `passages.txt` | `npm run build` |
| Wrong pinyin | `pinyin-fixes.json` | `npm run build` |
| Wrong or missing meaning | `data/meanings-fixes.json` | `node build-meanings.js` |

A passage is three lines, then an empty line. Put spaces between words and around punctuation:

    # 1 | 我的小猫 | My kitten
    我 有 一 只 小 猫 。
    I have a kitten.

`npm run build` lists the words above each passage's level. `node --test test/meanings.test.js` names words without a meaning.

At the end run `npm run bundle`. It makes everything in `dist` again. Then run `npm run docs`, commit, push, and run `npm run live`: GitHub Pages shows the new version.

### A new HSK list

The levels come from the HSK 3.0 syllabus of November 2025: 10,896 words in `data/hsk-words.csv`, columns `word,level` (7 means levels 7 to 9).

1. Replace that file, with the same two columns.
2. Run `npm run build` and read the list of words now above their level.
3. Run `node build-meanings.js`. If it stops with "no meaning for …", add those words to `data/meanings-fixes.json` and run it again.
4. Run `npm run bundle`.

## Tests

Once: `npm install --no-save playwright && npx playwright install chromium`.

- `npm test`: runs the project's tests.
- `npm run bundle`, then `node test/release.js`: checks the two things you give to others.
- `node test/other-browsers.js dist/chinese-typing.html`: Firefox and WebKit, if installed.

The first lines of each file in `test` say what it checks.

## Files

| File | What it does |
|---|---|
| `index.html`, `style.css`, `app.js` | The page, its look, its screens |
| `engine.js` | Typing rules |
| `lesson.js` | Turns a student's text into exercises |
| `progress.js` | Points, stars, ranks, seals |
| `games.js`, `games.css` | The games |
| `sound.js` | Sounds and reading aloud |
| `ocr/` | The photo reader, made from `ocr-src/` |
| `offline.js`, `sw.js`, `manifest.webmanifest`, `icons/` | Use without internet and on the home screen |
| `passages.js`, `hsk.js` | Made by `build.js` |
| `meanings.js` | Made by `build-meanings.js` |
| `vendor/` | Pinyin library and typeface |
| `bundle.js` | Makes `dist` |
| `site/` | The old version with 30 passages, not used |

Other people's work and its licences: `CREDITS.md`.
