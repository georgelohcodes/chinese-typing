# Brief for the feature video

For whoever makes the video, person or AI. Everything here is true of the site as it is now. This project's own session makes no video.

## The product in one line

Learn Chinese by typing it, or by reading it aloud. Free to try, no sign-up, on a phone or a computer.

- Live: https://georgelohcodes.github.io/chinese-typing/
- Name on screen: "Chinese typing practice". It is a working name.
- For: people who learn Mandarin, and their teachers. HSK is the official Chinese test; the site has passages for HSK 1 to 9.

## What to show, most important first

| # | Feature | What the viewer sees | Picture |
|---|---|---|---|
| 1 | **Type a passage** | Yellow square: type this character. Right ones turn blue. A counter grows: "10 in a row" | `2-type` |
| 2 | **Read it aloud** | Press Speak. Characters turn blue as you read. A word it did not hear: say it again; the second time the site helps with the pinyin and, where the device has a Chinese voice, says the word | `3-speak` |
| 3 | **Both** | Read a sentence aloud, then type it | live site |
| 4 | **The end of a passage** | Red stamp 满分 "Full marks", five stars, points, falling red paper | `4-finished` |
| 5 | **See yourself improve** | Two lines, accuracy and speed | `6-improve` |
| 6 | **What you have done** | A map of all 70 passages, with stars | `7-map` |
| 7 | **Words come back** | "Review 4": words return after 1, 3, 7, 14, 30 and 90 days | `11-home` |
| 8 | **Days in a row** | One exercise a day keeps the row; one day off a week is fine | `5-progress` |
| 9 | **Your own book** | Take a photo of a page; its Chinese becomes practice. The photo stays on the device | `10-photo` |
| 10 | **Two games** | Word rain: type each word before it lands. Pick the word: same sound, choose the right one | `9-games` |
| 11 | **Ranks and seals** | From 童生 Beginner to 状元 First in the palace exam; 16 red seals | `8-seals` |

Also there: fill the gaps, type from pinyin, tap a word for its meaning, show pinyin, Simplified and Traditional text, dark mode, works offline after the first visit (speaking needs the internet).

## The way through the app

First visit: "Pick the hardest line you can read" (`1-start`). Then every time: home with one big button (`11-home`), "How do you want to practise?" Type, Speak or Both (`12-choose`), then a screen with only the text. Back leads home. At home the top line and the button change with the student: a warm-up of known words after some days away, "Continue" when a text is half done.

## A 30-second order that fits

1. 0 to 3 s: one character on the yellow square, typed, turns blue. Words: "Learn Chinese by typing it."
2. 3 to 9 s: a sentence is typed fast, "10 in a row", the characters hop.
3. 9 to 15 s: press Speak, a voice reads, the characters turn blue. "Or read it aloud."
4. 15 to 19 s: stamp, stars, red paper.
5. 19 to 24 s: the two rising lines, then the map. "See how you improve."
6. 24 to 28 s: photo of a book page, then the same text as an exercise.
7. 28 to 30 s: the name and the web address.

## Look and sound

- Blue `#2141a8`, seal red `#c8321f`, yellow `#ffe06b` (the current square), white paper, thin red grid lines as in a Chinese exercise book.
- Font: Figtree for English (`vendor`), Kaiti style for Chinese.
- Feeling: calm, warm, a scholar's desk. Not loud, not childish.
- The site makes its own small sounds: a rising five-note scale while you type right, a stamp, firecrackers at a new rank.

## Pictures

`video/pictures`: `phone-*.png` (1170 x 2532) and `laptop-*.png` (2880 x 1800). To take them again: `npm install`, then `node video/pictures.js` (needs Playwright's Chromium).

The progress in the pictures (points, days, lines) is **made up** for the pictures. For moving pictures, record the live site.

## Do not say

- That it grades **tones** or pronunciation. It only checks which words were heard.
- That speaking works in every browser. It is made for Chrome and Safari. Firefox has no speech input. It has **not been tried with a real voice yet**: try it before you film it.
- That there is an app in the App Store, a login, a class page or a leaderboard. Those are plans.
- Numbers of users, quotes from students, or "learn twice as fast". There are none.
- That it belongs to HSK, TypingClub, Type Chinese or Duolingo. Do not show their names or logos.
