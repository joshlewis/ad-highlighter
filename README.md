# Ad Highlighter

A Chrome extension that paints ads bright yellow (or a color you pick), so you can tell at a glance what is an ad and what isn't.

![Without Ad Highlighter, an ad on X looks like the posts around it. With Ad Highlighter, the same ad is bright yellow with dark text, and the posts around it stay as they were.](screenshots/before-after.png)

**Works on:** X (x.com), Facebook (facebook.com) and Instagram (instagram.com)

## What it does

On a supported site, Ad Highlighter finds the posts that the site labels as ads and paints each one bright yellow with dark text. Every other post stays exactly as it was. Inside an ad, wide parts with their own background, such as the bar under a link, turn yellow too. Photos, videos, captions on them, and smaller parts such as a "Shop now" button keep their own colors, so they stay readable. On Facebook, it also paints the "Sponsored" box at the side of the page.

To pick another color, click Ad Highlighter's button in the toolbar. Click one of the colors, mix your own with the sliders, or type a hex code. Ads get dark text on a bright color and white text on a deep one, whichever is easier to read. Open tabs change at once. The color is the only setting.

## Privacy

Ad Highlighter never phones home and stores nothing about you.

- It makes no network requests of any kind.
- It saves one thing, the color you pick, in your browser on this computer. Nothing else: no history, no cookies, no data.
- It asks Chrome for one permission, storage, to keep that color. Beyond that it can reach only the sites it supports, and runs nowhere else.
- On those sites, it reads the page as it loads and as new posts appear, finds the ads, and colors them. Nothing else.

The code is short, so you can check this yourself in [`src/`](src/).

## Performance

It has no noticeable effect on speed. One frame on a 60 Hz screen lasts 16.7 ms. An average scan takes a small part of that, and the slowest scan took less than half of it:

| Measured on a live feed | X | Facebook | Instagram |
|---|---|---|---|
| Scans a second while you scroll | about 8 | about 9 | about 3 to 5 |
| Time for one scan, on average | 0.5 ms | 1.4 ms | 1.1 ms |
| Time for one scan, at most | 4 ms | 7 ms | 4 ms |
| Share of the browser's time while you scroll | less than 0.5% | about 1% | less than 0.5% |
| Share of the browser's time while the page sits still | less than 0.1% | less than 0.1% | less than 0.4% |

Facebook was measured in November 2026. X was measured in December 2026, on the home feed after X rebuilt its posts, while scrolling about one screen a second. Instagram was measured in December 2026, on the home feed and the Reels page. The Facebook numbers come from scrolling much faster than people read. On the Reels page, a playing video changes the page a few times a second, so scans go on while the page sits still. The yellow coloring adds no cost that could be measured when the browser redraws the page.

## Install

Ad Highlighter is not in the Chrome Web Store, so you load it from a folder.

1. Download this repository: click **Code**, then **Download ZIP**, and unzip it. Or clone it with git.
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and choose the folder.
5. Reload any open x.com, facebook.com or instagram.com tab.
6. To pick the color, pin Ad Highlighter from the Extensions menu (the puzzle piece) in the toolbar, then click its button.

To update, get the new version the same way, click the reload button on Ad Highlighter's card in `chrome://extensions`, and reload the site's tabs.

It also works in Brave, and it should work in other browsers built on Chrome, such as Edge and Arc.

## How it finds ads on X

X marks each ad with the word "Ad" on the line with the author's name and handle (older ads say "Promoted"), and ads show no timestamp. A post is highlighted only when it has that label and at least one of these two checks agrees:

1. The label is on the same line as the author's handle (such as @example), after it.
2. The post has no timestamp of its own.

If X changes one of these, the other check still finds ads. Each check fails safe: if a change on X stops a check from working, that check stops finding ads instead of marking normal posts.

X changes its page markup often. In December 2026 it rebuilt its posts, and the names and tags that Ad Highlighter used to read went away. So Ad Highlighter now finds the handle and the timestamp by where they link, which X has kept the same for many years: a handle links to a profile, such as x.com/example, and a timestamp links to its post, such as x.com/example/status/123.

The label counts only when the word stands alone and a reader can see it. In a post's text, a quoted post or a link to another site, such as a link card, it never counts. The author's name comes before the handle, so a name that reads "Ad" never counts either.

The extension reads X's English labels. If your X is in another language, add the word X shows on ads to `AD_LABELS` in [`src/sites/x.js`](src/sites/x.js).

## How it finds ads on Facebook

Facebook works hard to stop scripts from reading its ad label. Today the word "Ad" under an advertiser's name is an SVG picture, which points through a chain of other SVGs to a hidden copy of the word. Facebook has also shown the label in other forms, and it often tries new page markup on some users before others. So Ad Highlighter has three ways to find the label ("Ad" or "Sponsored"):

1. An SVG that draws the label.
2. A hidden label that screen readers read.
3. Plain text.

A post is an ad when any of these ways finds the label on the author's line or the line just under it, where Facebook shows it. On ads about social issues or politics, that line reads "Sponsored · Paid for by …", which counts too. A hidden copy of the label never counts, and neither does the same word anywhere else, such as in the post's text, a video or a shared post. A fourth way finds the box at the side of the page whose heading is "Sponsored".

Links in an ad's text lose Facebook's blue on the highlight color, so Ad Highlighter underlines them.

The extension reads Facebook's English labels. If your Facebook is in another language, add the words Facebook shows on ads to `AD_LABELS` in [`src/sites/facebook.js`](src/sites/facebook.js).

## How it finds ads on Instagram

Ad Highlighter finds ads in Instagram's home feed and on the Reels page. Instagram marks each ad in the home feed with the word "Ad" on the line under the author's name (it has also used "Sponsored"), and ads show no timestamp. A post is highlighted only when it has that label in its header and at least one of these two checks agrees:

1. The label is on the author's line or the line just under it.
2. The post has no timestamp of its own.

If Instagram changes one of these, the other check still finds ads. Each check fails safe: if a change on Instagram stops a check from working, that check stops finding ads instead of marking normal posts.

The header is the top of the post, down to the bottom of its photo or video. On a video, Instagram shows the name and the label on top of the video. The label counts only when the word stands alone, a reader can see it, and it is not a link. In the post's text, the comments, a name, a place or a song, it never counts.

Instagram leaves a space under each post. Ad Highlighter keeps that space in the page's own color, so the highlight does not touch the next post. The icons, the text, and the bar under an ad's photo that holds its "Shop now" link take the highlight color too.

On the Reels page, Instagram shows one reel at a time, with the reel's details to the left of its video. An ad shows "Ad" or "Sponsored" at the bottom of those details, and reels show no timestamps. So a reel is highlighted when a reader can see that label in its details. On the video, to the right of it, in the reel's text or in a link, it never counts. On a page that reads right to left, the sides swap. Ad Highlighter finds the reels by the list that snaps to one reel at a time as you scroll. The whole reel takes the highlight color, and the video and the "Shop now" button keep their own colors.

Stories show ads in a different layout, and Ad Highlighter does not mark those yet.

The extension reads Instagram's English labels. If your Instagram is in another language, add the word Instagram shows on ads to `AD_LABELS` in [`src/sites/instagram.js`](src/sites/instagram.js).

## Adding a site

Each site is one small file in `src/sites/`. To add one:

1. Copy `src/sites/x.js` to a new file, such as `src/sites/example.js`.
2. In it, list the site's ways of showing ads. Each way has `posts()`, which returns the posts on the page, and `isAd(post)`, which returns true for an ad. A post is an ad when any way finds it. Sites often show ads in more than one way at once, for example while they test new markup, so add a way for each one you find. `src/sites/facebook.js` shows a site with several ways, and the helpers in `src/core.js` cover the common cases.
3. Add an entry for the site to `content_scripts` in `manifest.json`. List `src/core.js`, `src/color.js` and `src/page-color.js` before the new file, and include `src/highlight.css`.
4. Add tests for the site to `test/`, like `test/x.test.js`, `test/facebook.test.js` or `test/instagram.test.js`. The shared code already has its own tests in `test/core.test.js`.

A site can also have its own CSS file for small changes to the look, like `src/sites/x.css`. List it after `src/highlight.css` in the site's entry.

Inside an ad, a part with its own background takes the highlight color only when it is as wide as the ad. If the site sets such parts a few pixels in from the sides of the post, set `fullWidthInset` to that many pixels, as `src/sites/instagram.js` does.

To run the tests, you need Node.js:

```sh
npm install
npx playwright install chromium
npm test
```

## License

MIT. See [LICENSE](LICENSE).
