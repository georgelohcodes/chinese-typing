# Chinese typing practice

A website where students learn Chinese by typing it or reading it aloud: 70 graded passages (HSK 1 to 9), games, words that come back for review, progress charts, and practice made from a photo of a workbook page.

Making a video about it? Start with [video/BRIEF.md](video/BRIEF.md).

The way through: home (one big button), then "Type, Speak or Both", then a screen with only the text. `node test/stages.js --shots=<folder>` shows the home screen of ten made-up students, from the first visit to four months in.

If the microphone fails on a real phone: open the site with `#mic` at the end of the address. A black strip shows what the microphone did and when, never what was said. Press Copy and send it.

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

In the student's browser: progress, missed words, settings and the text of their own pages. For a student who signs in, also on the server (see below); without an account nothing leaves the browser. Photos never leave the device and are not saved.

Clearing the browser's data deletes the progress. Safari may also do so after seven days without a visit, unless the site is on the home screen. "Save a copy" on the Progress screen makes a file that can be loaded on another device.

## Accounts and reminders

The server is online and tested (Supabase project `eugzuprezptfhdxukcht`, Singapore, free plan). The site uses it: see `config.js`. A student signs in with a code by email. Points, stars, days, words, settings and own texts are then on every device. Photos stay on the device. A reminder comes at most once a day, never on a day with practice, and stops by itself when it is ignored.

- `account.js`: sign-in, saving, reminders. `merge.js`: puts two devices together. `sw.js`: shows the notification.
- `supabase/`: tables and rules (`migrations`), the reminder sender (`functions/remind`), the mail with the code (`templates`).

### Try it on this computer

Needs Docker. No account, no cost, and no mail leaves the computer.

1. `npm run server` starts it. The first time it downloads about 2 GB. It prints a line for `config.js` and the address of the pretend mailbox.
2. `node test/all.js account school` tests it. Without the server they are skipped.
3. To click through it: put the printed line into `config.js`, open the site from a local web server, and take the code from the mailbox. Do not commit that line.
4. `npm run server -- stop` stops it.

`npm run world` plays six weeks with 389 made-up students, their teachers and schools against a small real server with a movable clock, and counts every number a second time (2 minutes; needs Docker once, Postgres 16 and `libfaketime`). `npm run cast -- --shots=FOLDER` does the same with nine people in a real browser and saves pictures (5 minutes). How often people come and what they get wrong is assumed in `test/world/people.js`: it is no forecast.

### Put it online

Done on 25 December 2026: 1 to 6. Step 2 uses Gmail (about 500 mails a day), so `MAIL_KEY` and `MAIL_FROM` are not set and reminders come as notifications only. The site offers reminders by mail only with `mail: true` in `config.js`: add it when those two are set. Do step 2 before step 3: on the free plan Supabase refuses the mail text without an own mail service. Not done: 7.

`PUSH_PUBLIC` is `BOWMx2KZARMZ1dGXjeEs4P7sc-1Q8UR-PW5a0WCGcxObKrbb5_2530FYw7ZEEnYHIVf03AXjgwUV_ZadlGZDFAM`.

1. Make a project at supabase.com. The free plan is enough to try. It goes to sleep after a week without use.
2. Add a mail service (Supabase: Authentication, Emails, SMTP). The built-in one is only for trying. The reminder mails are written for Resend; another service needs a change in `functions/remind/index.js`.
3. `npx supabase@3.8.0 link`, then `db push`, `config push` and `functions deploy remind cards`. Read what `config push` wants to change before you say yes.
4. `npx supabase@3.8.0 secrets set` for `PUSH_PUBLIC`, `PUSH_PRIVATE`, `PUSH_CONTACT`, `REMIND_KEY`, `SITE_URL`, `MAIL_KEY`, `MAIL_FROM`. Make new keys, not the ones in `supabase/functions/.env`. Never set `PUSH_TEST_HOST` there.
5. In the SQL editor: `select vault.create_secret('https://PROJECT.supabase.co/functions/v1/remind', 'remind_url'); select vault.create_secret('THE REMIND_KEY', 'remind_key');`
6. Put the address, the publishable key and `PUSH_PUBLIC` into `config.js`, and your name and mail address as `OWNER`: the privacy page needs them. Then publish the site.
7. Test with a real iPhone, a real Android phone and a real mailbox.

Before students use it: the privacy page (`#privacy`, text in `index.html`) is a draft. Have someone who knows the law of your country read it, above all the part about children. A student who may be under 13 cannot make an account with an email address, only use a card from a school. Some countries set a higher age. Schools often ask for a data processing contract too.

## Schools and teachers

Switched on together with accounts.

- School > teachers > classes > students. A teacher alone is a school with one person. Students open a link or type a 6-letter code.
- An admin sees every class, invites and removes teachers. A teacher sees only the classes they teach. A class can have several teachers. No school sees another.
- Teachers see the student's name in the class, points, days, results and missed words. Never the email address or own texts. A student can leave at any time.
- Selling: each school has `seats` (students) and `until` (last paid day). A new school gets 30 free seats. After the paid time 30 counts again: nobody is thrown out, but no new student can join a school above it.
- There is no payment page. After an invoice is paid, open the site with `#owner` at the end of the address: it lists all schools, and there you set seats and the last day. Only the owner can open it. Once, in the SQL editor: `insert into owners select id from auth.users where email = 'YOUR ADDRESS';`
- Homework: a passage of the app, or a page from the teacher's own "My pages" (so also a photo), one exercise, a last day. The student sees it first on the home screen. Finished without internet, it is handed in later. Teachers see who did it, how well, and who was late.
- Student cards: for children without an email address. The teacher types first names and prints cards with a code. The code is shown once and only its hash is kept; a lost card gets a new code. A card is deleted with its progress when the child is in no class any more. The school is responsible for the parents' consent.

Rules: `supabase/migrations/20261226000000_schools.sql` and `20261227000000_homework_cards.sql`. Making cards: `functions/cards`. Tests: `test/school-server.js` (who sees what), `test/school.js` and `test/homework.js` (the screens).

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
