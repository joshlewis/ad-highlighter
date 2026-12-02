// Tests for src/sites/instagram.js.
//
// The suite loads the extension into Chromium once and serves sample pages
// at https://www.instagram.com: the home feed, a feed where no post shows a
// timestamp, and the Reels page. The sample posts and reels copy the parts
// of Instagram's pages that the site file reads. The feed tests share one
// page and run in the order of this file, so a test that changes a post
// uses a post of its own.
//
// Run: npm install, then npx playwright install chromium, then npm test.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

const EXTENSION = path.join(__dirname, '..');
const PAGE_URL = 'https://www.instagram.com/';
// A feed where no post shows a timestamp.
const NO_TIMES_URL = 'https://www.instagram.com/explore/';
const REELS_URL = 'https://www.instagram.com/reels/';
const YELLOW = 'rgb(255, 229, 0)';
const DARK = 'rgb(15, 20, 25)';
const TEXT = 'rgb(12, 16, 20)';
const WHITE = 'rgb(255, 255, 255)';
const CLEAR = 'rgba(0, 0, 0, 0)';
const BUTTON = 'rgb(243, 245, 247)';
// Instagram's colors in dark mode: text, and the box under a photo.
const LIGHT = 'rgb(245, 245, 245)';
const BLACK = 'rgb(0, 0, 0)';
// The yellow layer that src/highlight.css paints over a full-width part.
const YELLOW_LAYER = `linear-gradient(${YELLOW}, ${YELLOW})`;

// The author's name, as a link, and the timestamp after it.
const NAME = '<a href="/author/" role="link"><span dir="auto">author</span></a>';
const TIME = '<span> • </span><a href="/p/example/" role="link"><time datetime="2026-11-18T00:00:00.000Z">1w</time></a>';
const PHOTO = '<img class="photo" alt="">';
const VIDEO = '<video class="photo"></video>';
// The bar under the photo of most ads.
const SHOP_NOW = '<div class="shop"><a href="https://example.com/"><div dir="auto">Shop now</div></a></div>';
// A name long enough to take two lines.
const LONG_NAME = `<a href="/author/" role="link"><span dir="auto">${'author and friends '.repeat(5)}</span></a>`;

// One sample post, built like a post in Instagram's feed: an <article>
// that holds one element with the whole post, and a space under it.
//   name        HTML for the author's name.
//   time        Whether the post shows a timestamp after the name.
//   beforeName  HTML before the name, in the same block.
//   lines       HTML for each line under the name.
//   media       HTML for the photo or video.
//   onVideo     Whether the name and the lines sit on top of the video, as
//               Instagram shows them on a video.
//   extra       HTML between the photo and the icons.
//   caption     HTML for the post's text.
//   after       HTML inside the <article>, after the post.
//   classes     Classes on the <article>.
function post(id, options = {}) {
  const {
    name = NAME,
    time = true,
    beforeName = '',
    lines = [],
    media = PHOTO,
    onVideo = false,
    extra = '',
    caption = '<span dir="auto">Hello <a href="/friend/" role="link">@friend</a></span>',
    after = '',
    classes = '',
  } = options;
  const header = `
    <div class="header">
      <span role="link" tabindex="0"><img class="avatar" alt=""></span>
      <div class="names">
        ${beforeName}
        <div class="line">${name}${time ? TIME : ''}</div>
        ${lines.map((line) => `<div class="line">${line}</div>`).join('')}
      </div>
    </div>`;
  return `
    <article id="${id}" class="${classes}">
      <div class="card">
        ${onVideo ? '' : header}
        ${media === '' ? '' : `<div class="media">${media}${onVideo ? header : ''}</div>`}
        ${extra}
        <div class="actions">
          <div class="box">
            <div class="icons"><span role="button" tabindex="0"><svg width="24" height="24"><rect width="24" height="24" fill="currentColor"></rect></svg></span></div>
            <div class="caption"><a href="/author/" role="link">author</a> ${caption}</div>
          </div>
        </div>
      </div>
      ${after}
    </article>`;
}

// A label that a reader cannot see, in each way that CSS can hide it.
const INVISIBLE = {
  'normal-invisible-hidden': '<span style="visibility:hidden">Ad</span>',
  'normal-invisible-see-through': '<span style="opacity:0"><span>Ad</span></span>',
  'normal-invisible-display-none': '<span style="display:none">Ad</span>',
  'normal-invisible-tiny': '<span style="position:absolute;width:1px;height:1px;overflow:hidden">Ad</span>',
  'normal-invisible-outside': '<span style="position:absolute;left:-9999px">Ad</span>',
};

// The shapes of ad that check 1 must find by itself, on a page with no
// timestamps.
const AD_SHAPES = (prefix) => [
  post(`${prefix}-video`, { time: false, lines: ['<span>Ad</span>'], media: VIDEO, onVideo: true }),
  post(`${prefix}-sponsored`, { time: false, lines: ['<span>​Sponsored​</span>'] }),
  post(`${prefix}-name-not-a-link`, { name: '<span dir="auto">Example Brand</span>', time: false, lines: ['<span>Ad</span>'] }),
  post(`${prefix}-two-authors`, { name: `${NAME}<span> and </span><a href="/brand/" role="link">brand</a>`, time: false, lines: ['<span>Ad</span>'] }),
];

// The sample feed. Ids that start with "ad" are ads; all others are not.
const FEED = [
  post('normal', { lines: ['<a href="/explore/locations/1/example/" role="link">Example Place</a>'] }),
  // A narrow bar with its own background keeps its colors.
  post('ad', { time: false, lines: ['<span>Ad</span>'], extra: `${SHOP_NOW}<div class="narrow-bar">Narrow</div>` }),
  ...AD_SHAPES('ad'),
  // Check 1 alone: the ad shows a timestamp, and the label sits under the
  // name.
  post('ad-with-time', { lines: ['<span>Ad</span>'] }),
  // Check 2 alone: the label is two lines under the name, and the ad shows
  // no timestamp.
  post('ad-label-two-lines-under', { time: false, lines: ['<span>Suggested for you</span>', '<span>Ad</span>'] }),
  post('ad-dark', { time: false, lines: ['<span>Ad</span>'], extra: SHOP_NOW, classes: 'dark' }),
  post('ad-to-normal', { time: false, lines: ['<span id="changing-label">Ad</span>'] }),
  // An <article> that holds more than the post counts as the post itself.
  post('ad-article-holds-more', { time: false, lines: ['<span>Ad</span>'], after: '<div>More</div>' }),
  // Each of these places matches exactly one entry of NOT_A_LABEL.
  post('normal-tag-named-ad', { time: false, lines: ['<a href="/explore/tags/ad/">Ad</a>'] }),
  post('normal-song-named-ad', { time: false, lines: ['<span role="link" tabindex="0">Ad</span>'] }),
  post('normal-ad-in-text', { time: false, caption: '<span dir="auto">Ad</span>' }),
  post('normal-ad-in-text-under-video', { time: false, media: VIDEO, onVideo: true, caption: '<span dir="auto">Ad</span>' }),
  post('normal-no-photo', { time: false, lines: ['<span>Ad</span>'], media: '' }),
  post('normal-label-two-lines-under', { lines: ['<span>Suggested for you</span>', '<span>Ad</span>'] }),
  // The line under a name on two lines is one line tall, not two.
  post('normal-two-line-name', { name: LONG_NAME, lines: ['<span>Suggested for you</span>', '<span>Ad</span>'] }),
  // A label above the name is not on the name's line or under it.
  post('normal-label-above-name', { lines: ['<span class="above-name">Ad</span>'], classes: 'roomy' }),
  // Text that a reader cannot see is not the author's name, so a label
  // next to it does not count.
  post('normal-hidden-text-before-name', {
    beforeName: '<span class="hidden-before-name">Hidden</span>',
    lines: ['<span>Suggested for you</span>', '<span>Ad</span>'],
  }),
  post('normal-named-ad', { name: '<span dir="auto">Ad</span>' }),
  post('normal-ads', { time: false, lines: ['<span>Ads</span>'] }),
  ...Object.entries(INVISIBLE).map(([id, line]) => post(id, { time: false, lines: [line] })),
].join('');

// The page with no timestamps in posts. The <time> beside the feed is not a
// post's, so it does not count.
const NO_TIMES_FEED = [
  '<aside><time datetime="2026-11-18T00:00:00.000Z">5m</time></aside>',
  post('ad-under-name', { time: false, lines: ['<span>Ad</span>'] }),
  ...AD_SHAPES('ad-under-name'),
  post('normal-two-lines-under', { time: false, lines: ['<span>Suggested for you</span>', '<span>Ad</span>'] }),
  post('normal-two-lines-under-video', { time: false, lines: ['<span>Suggested for you</span>', '<span>Ad</span>'], media: VIDEO, onVideo: true }),
].join('');

// One sample reel, built like a reel on Instagram's Reels page: the video,
// with the reel's details to its left and the icons to its right.
//   label        HTML at the bottom of the details.
//   text         HTML for the reel's text, which is a button.
//   video        Whether the reel has its video.
//   onVideo      HTML on top of the video.
//   icons        HTML under the icons.
//   rightToLeft  Whether the reel reads right to left, with the details to
//                the right of the video and the icons to its left.
function reel(id, options = {}) {
  const { label = '', text = '<span>Hello</span>', video = true, onVideo = '', icons = '', rightToLeft = false } = options;
  return `
    <div id="${id}" class="reel${rightToLeft ? ' rtl' : ''}"${rightToLeft ? ' dir="rtl"' : ''}>
      <div class="stage">
        <div class="details">
          <a class="reel-shop" href="https://example.com/" target="_blank"><div>Shop now</div></a>
          <div><a href="/brand/" role="link"><img class="avatar" alt=""></a> <a href="/brand/" role="link">brand</a> <div role="button" tabindex="0">Follow</div></div>
          <div role="presentation"><div role="button" tabindex="0"><div dir="auto">${text}</div></div></div>
          ${label}
        </div>
        ${video ? '<video class="reel-video"></video>' : ''}
        ${onVideo}
        <div class="reel-icons"><span>12K</span>${icons}</div>
      </div>
    </div>`;
}

// The sample Reels page: a list that snaps to each reel, a list that does
// not, and a feed post in a list that snaps. Ids that start with "ad" are
// ads; all others are not.
const REELS = `
  <div id="reels" class="reels">
    ${reel('ad-reel', { label: '<span dir="auto">Ad</span>' })}
    ${reel('ad-reel-sponsored', { label: '<span dir="auto">Sponsored</span>' })}
    ${reel('ad-reel-right-to-left', { label: '<span dir="auto">Ad</span>', rightToLeft: true })}
    ${reel('normal-reel')}
    ${reel('normal-reel-text-ad', { text: '<span>Ad</span>' })}
    ${reel('normal-reel-label-on-video', { onVideo: '<span class="on-video">Ad</span>' })}
    ${reel('normal-reel-label-right-of-video', { icons: '<span dir="auto">Ad</span>' })}
    ${reel('normal-reel-label-left-of-video-right-to-left', { icons: '<span dir="auto">Ad</span>', rightToLeft: true })}
    ${reel('normal-reel-label-in-link', { label: '<a href="/explore/tags/ad/">Ad</a>' })}
    ${reel('normal-reel-label-role-link', { label: '<span role="link" tabindex="0">Ad</span>' })}
    ${reel('normal-reel-no-video', { label: '<span dir="auto">Ad</span>', video: false })}
    ${reel('normal-reel-hidden-label', { label: '<span dir="auto" style="visibility:hidden">Ad</span>' })}
  </div>
  <div class="no-snap">${reel('normal-reel-in-a-list-that-does-not-snap', { label: '<span dir="auto">Ad</span>' })}</div>
  <div class="snapping-feed">
    <article id="normal-post-in-a-snapping-list">
      <div class="side-by-side">
        <div class="side"><span dir="auto">Ad</span></div>
        <div>${NAME}${TIME}<video class="reel-video"></video></div>
      </div>
    </article>
  </div>`;

const style = `
  body { background: ${WHITE}; color: ${TEXT}; font: 14px sans-serif; margin: 0 }
  main { width: 470px; padding-bottom: 100vh }
  /* Instagram's <article> keeps the space under the post inside it. */
  article { display: flex; flex-direction: column }
  .card { padding-bottom: 16px; margin-bottom: 20px; border-bottom: 1px solid rgb(219, 223, 228) }
  .header { display: flex; gap: 10px; padding: 0 10px 12px 14px }
  .roomy .header { padding-top: 24px }
  .names { position: relative; min-width: 0 }
  .avatar { display: block; width: 32px; height: 32px; border-radius: 50%; background: ${BUTTON} }
  .line { line-height: 18px; min-height: 16px }
  .above-name { position: absolute; left: 0; top: -22px }
  .hidden-before-name { position: absolute; left: 0; top: 36px; visibility: hidden }
  .media { position: relative; background: rgb(12, 16, 20) }
  .photo { display: block; width: 100%; height: 240px }
  .media .header { position: absolute; top: 0; left: 0; right: 0; padding-top: 8px; color: ${WHITE} }
  .shop { margin: 0 1px; padding: 12px; background: ${WHITE} }
  .narrow-bar { margin: 0 25px; background: ${BUTTON} }
  .actions { padding: 0 12px }
  .box { background: ${WHITE}; padding: 4px 0 }
  /* The icons get their color on the icon itself, not from the post. */
  .icons svg { color: ${TEXT} }
  a { color: rgb(65, 80, 247); text-decoration: none }
  .dark .card { color: ${LIGHT} }
  .dark .icons svg { color: ${LIGHT} }
  .dark .box { background: ${BLACK} }
  .dark .shop { background: rgb(38, 38, 38) }
  .reels { width: 900px; height: 100vh; overflow-y: auto; scroll-snap-type: y mandatory }
  .no-snap { width: 900px }
  .reel { height: 100vh; scroll-snap-align: start }
  .stage { position: relative; width: 300px; height: 500px; margin: 16px auto 0 }
  .details { position: absolute; right: calc(100% + 16px); bottom: 0; width: 240px }
  .reel-shop { display: block; padding: 12px; background: ${BUTTON}; color: ${TEXT} }
  .reel-video { display: block; width: 300px; height: 500px }
  .on-video { position: absolute; left: 140px; top: 240px; color: ${WHITE} }
  .reel-icons { position: absolute; left: calc(100% + 16px); bottom: 0 }
  .rtl .details { right: auto; left: calc(100% + 16px) }
  .rtl .reel-icons { left: auto; right: calc(100% + 16px) }
  .snapping-feed { width: 900px; height: 600px; overflow-y: auto; scroll-snap-type: y mandatory }
  .side-by-side { display: flex; align-items: flex-end; gap: 16px }
  .side { width: 240px }`;

const page = (body) => `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><style>${style}</style></head>
<body><main id="feed">${body}</main></body>
</html>`;

let context;
let tab;
const errors = [];
const requests = [];
const PAGES = { [PAGE_URL]: page(FEED), [NO_TIMES_URL]: page(NO_TIMES_FEED), [REELS_URL]: page(REELS) };

before(async () => {
  context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`],
  });
  context.on('request', (request) => requests.push(request.url()));
  // Keep the tests off the real network. Routes added later win.
  await context.route('**', (route) => route.abort());
  for (const [url, body] of Object.entries(PAGES)) {
    await context.route(url, (route) => route.fulfill({ contentType: 'text/html', body }));
  }
  tab = await openPage(PAGE_URL, errors);
  await tab.waitForSelector('#ad [data-ad-highlighter]');
});

after(async () => {
  await context?.close();
});

// Open url in a new page, and keep the errors it shows, both logged and
// uncaught, in list. The core logs an error from a site file with
// console.error.
async function openPage(url, list) {
  const opened = await context.newPage();
  opened.on('pageerror', (error) => list.push(String(error)));
  opened.on('console', (message) => message.type() === 'error' && list.push(message.text()));
  await opened.goto(url);
  return opened;
}

// The ids of the elements that hold a marked post or reel (the <article>
// of a post), in order.
const markedIds = (page = tab) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-ad-highlighter]')].map((element) => (element.closest('article') ?? element).id).sort(),
  );

// The ids of the posts or reels whose ids start with "ad".
const adIds = (page = tab) =>
  page.evaluate(() => [...document.querySelectorAll('article[id^="ad"], .reel[id^="ad"]')].map((element) => element.id).sort());

const addPost = (html) => tab.evaluate((h) => document.getElementById('feed').insertAdjacentHTML('beforeend', h), html);

// Wait for one more scan on page: change the page and wait two frames.
const nextScan = (page) =>
  page.evaluate(() => {
    document.body.append(document.createElement('div'));
    return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });

// A computed style property of the first element that matches selector.
const computed = (selector, property = 'color', page = tab) =>
  page.evaluate(([s, p]) => getComputedStyle(document.querySelector(s))[p], [selector, property]);

const kept = (selector, page = tab) =>
  page.evaluate((s) => document.querySelector(s).hasAttribute('data-ad-highlighter-keep-colors'), selector);

test('marks every ad and only the ads', async () => {
  const ads = await adIds();
  assert.ok(ads.length >= 10);
  assert.deepEqual(await markedIds(), ads);
  // No part of a normal post gets a mark of any kind.
  assert.equal(
    await tab.evaluate(() =>
      document.querySelector(
        '[id^="normal"] :is([data-ad-highlighter], [data-ad-highlighter-keep-colors], [data-ad-highlighter-full-width], [data-ad-highlighter-around-kept])',
      ),
    ),
    null,
  );
});

test('the samples that test the line under the name are laid out as the tests need', async () => {
  const shape = await tab.evaluate(() => {
    const box = (selector) => document.querySelector(selector).getBoundingClientRect();
    return {
      longName: box('#normal-two-line-name .names .line [dir="auto"]').height,
      above: box('#normal-label-above-name .above-name').bottom <= box('#normal-label-above-name .names .line').top,
      hidden: box('#normal-hidden-text-before-name .hidden-before-name').top === box('#normal-hidden-text-before-name .line:last-child').top,
    };
  });
  assert.ok(shape.longName >= 30, `the long name is ${shape.longName}px tall`);
  assert.deepEqual([shape.above, shape.hidden], [true, true]);
});

test('marks the post inside the <article>, so the yellow stays out of the space under it', async () => {
  assert.equal(await computed('#ad > .card', 'backgroundColor'), YELLOW);
  assert.equal(await computed('#ad', 'backgroundColor'), CLEAR);
  // The space under the post lies inside the <article>, as on Instagram.
  // Nothing at the middle of that space, or around it, is yellow.
  const space = await tab.evaluate(() => {
    const article = document.getElementById('ad');
    article.scrollIntoView();
    const card = article.querySelector('.card').getBoundingClientRect();
    const bottom = article.getBoundingClientRect().bottom;
    const colors = [];
    for (let element = document.elementFromPoint(card.left + 10, (card.bottom + bottom) / 2); element; element = element.parentElement) {
      const style = getComputedStyle(element);
      colors.push(`${style.backgroundColor} ${style.backgroundImage}`);
    }
    return { height: bottom - card.bottom, colors };
  });
  assert.equal(space.height, 20);
  assert.ok(space.colors.length > 0);
  for (const color of space.colors) assert.doesNotMatch(color, /255, 229, 0/);
  // An <article> that holds more than one element is the post itself.
  assert.equal(await computed('#ad-article-holds-more', 'backgroundColor'), YELLOW);
});

test('paints the icons, the text and the "Shop now" bar under the photo yellow, with dark text', async () => {
  // The box is 446 pixels wide, set in 12 pixels on each side, and the bar
  // 468, set in 1 pixel. The narrow bar is 420, so it keeps its colors.
  const widths = await tab.evaluate(() =>
    ['.box', '.shop', '.narrow-bar'].map((part) => document.querySelector(`#ad ${part}`).getBoundingClientRect().width),
  );
  assert.deepEqual(widths, [446, 468, 420]);
  assert.equal(await computed('#ad .box', 'backgroundImage'), YELLOW_LAYER);
  assert.equal(await computed('#ad .box', 'backgroundColor'), WHITE);
  assert.equal(await computed('#ad .caption span'), DARK);
  assert.equal(await computed('#ad .caption a'), DARK);
  assert.equal(await computed('#ad .shop', 'backgroundImage'), YELLOW_LAYER);
  assert.equal(await computed('#ad .shop [dir="auto"]'), DARK);
  assert.equal(await computed('#ad .header span'), DARK);
  assert.equal(await computed('#ad .icons rect'), DARK);
  assert.equal(await kept('#ad .narrow-bar'), true);
  assert.equal(await computed('#ad .narrow-bar', 'backgroundImage'), 'none');
});

test('keeps the site colors on photos, videos, profile pictures, and on a name and label on a video', async () => {
  assert.equal(await kept('#ad .photo'), true);
  assert.equal(await kept('#ad .avatar'), true);
  assert.equal(await kept('#ad-video .photo'), true);
  // The name and the label lie on top of the video, so they keep their
  // colors and stay readable on it.
  assert.equal(await kept('#ad-video .media .header'), true);
  assert.equal(await computed('#ad-video .line + .line span'), WHITE);
  // The box around the photo is as wide as the post, so it is painted.
  assert.equal(await computed('#ad .media', 'backgroundImage'), YELLOW_LAYER);
});

test('in dark mode, paints the box and the bar under the photo yellow, with dark text', async () => {
  assert.equal(await computed('#ad-dark .box', 'backgroundImage'), YELLOW_LAYER);
  assert.equal(await computed('#ad-dark .box', 'backgroundColor'), BLACK);
  assert.equal(await computed('#ad-dark .caption span'), DARK);
  assert.equal(await computed('#ad-dark .icons rect'), DARK);
  assert.equal(await computed('#ad-dark .shop', 'backgroundImage'), YELLOW_LAYER);
  assert.equal(await computed('#ad-dark .shop [dir="auto"]'), DARK);
});

test('leaves a normal post exactly as it was', async () => {
  assert.equal(await computed('#normal > .card', 'backgroundColor'), CLEAR);
  assert.equal(await computed('#normal .box', 'backgroundImage'), 'none');
  assert.equal(await computed('#normal .caption span'), TEXT);
});

test('marks an ad that appears later, and unmarks a post when its label goes away', async () => {
  await addPost(post('ad-late', { time: false, lines: ['<span>Ad</span>'] }));
  await tab.waitForSelector('#ad-late [data-ad-highlighter]');
  await tab.evaluate(() => {
    document.getElementById('changing-label').textContent = 'Example Place';
  });
  await tab.waitForSelector('#ad-to-normal > .card:not([data-ad-highlighter])');
  assert.equal(await tab.evaluate(() => document.querySelector('#ad-to-normal [data-ad-highlighter-full-width]')), null);
});

test('ignores a label that a reader cannot see, with each post in view', async () => {
  for (const id of Object.keys(INVISIBLE)) {
    const inView = await tab.evaluate((i) => {
      const element = document.getElementById(i);
      element.scrollIntoView();
      const box = element.getBoundingClientRect();
      return box.top >= 0 && box.top < innerHeight;
    }, id);
    assert.ok(inView, `${id} is in view`);
    await nextScan(tab);
    assert.deepEqual(await markedIds().then((ids) => ids.filter((marked) => marked.startsWith('normal'))), [], id);
  }
});

test('on a page with no timestamps, check 1 finds each shape of ad, and a label two lines under does not count', async () => {
  const plainErrors = [];
  const plain = await openPage(NO_TIMES_URL, plainErrors);
  try {
    await plain.waitForSelector('#ad-under-name [data-ad-highlighter]');
    await nextScan(plain);
    assert.deepEqual(await markedIds(plain), await adIds(plain));
    assert.equal((await adIds(plain)).length, 5);
    assert.deepEqual(plainErrors, []);
  } finally {
    await plain.close();
  }
});

test('on the Reels page, marks every ad reel and only the ad reels, and paints the whole reel', async () => {
  const reelErrors = [];
  const reels = await openPage(REELS_URL, reelErrors);
  try {
    await reels.waitForSelector('#ad-reel[data-ad-highlighter]');
    await nextScan(reels);
    assert.deepEqual(await markedIds(reels), await adIds(reels));
    assert.deepEqual(await adIds(reels), ['ad-reel', 'ad-reel-right-to-left', 'ad-reel-sponsored']);
    // The samples that test the side of the video are laid out as the
    // tests need.
    const sides = await reels.evaluate(() => {
      const box = (selector) => document.querySelector(selector).getBoundingClientRect();
      return [
        box('#ad-reel .details').right <= box('#ad-reel video').left,
        box('#normal-reel-label-right-of-video .reel-icons [dir="auto"]').left >= box('#normal-reel-label-right-of-video video').right,
        box('#ad-reel-right-to-left .details').left >= box('#ad-reel-right-to-left video').right,
        box('#normal-reel-label-left-of-video-right-to-left .reel-icons [dir="auto"]').right <= box('#normal-reel-label-left-of-video-right-to-left video').left,
      ];
    });
    assert.deepEqual(sides, [true, true, true, true]);
    assert.equal(await computed('#ad-reel', 'backgroundColor', reels), YELLOW);
    assert.equal(await computed('#ad-reel .details [dir="auto"]', 'color', reels), DARK);
    assert.equal(await computed('#ad-reel .reel-icons span', 'color', reels), DARK);
    // The video and the "Shop now" button keep their colors.
    assert.equal(await kept('#ad-reel .reel-video', reels), true);
    assert.equal(await kept('#ad-reel .reel-shop', reels), true);
    assert.equal(await computed('#ad-reel .reel-shop', 'backgroundColor', reels), BUTTON);
    assert.equal(await computed('#ad-reel .reel-shop div', 'color', reels), TEXT);
    assert.equal(await computed('#normal-reel', 'backgroundColor', reels), CLEAR);
    assert.deepEqual(reelErrors, []);
  } finally {
    await reels.close();
  }
});

test('the pages show no errors', () => {
  assert.deepEqual(errors, []);
});

test('makes no network requests', () => {
  assert.deepEqual(requests.filter((url) => !(url in PAGES)), []);
});
