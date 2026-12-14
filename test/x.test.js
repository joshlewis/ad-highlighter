// Tests for src/sites/x.js and the CSS files.
//
// The suite loads the extension into Chromium once and serves sample posts
// at https://x.com. The tests share one page and run in the order of this
// file, so a test that changes a post uses a post of its own.
// test/core.test.js tests src/core.js on its own.
//
// Run: npm install, then npx playwright install chromium, then npm test.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

const EXTENSION = path.join(__dirname, '..');
const YELLOW = 'rgb(255, 229, 0)';
const DARK = 'rgb(15, 20, 25)';
const LIGHT = 'rgb(231, 233, 234)';
const WHITE = 'rgb(255, 255, 255)';

// The pages the tests open. Any other request comes from the extension.
const PAGES = ['https://x.com/home', 'https://x.com/no-timestamps'];

// One sample post, built like a post on X. X rebuilt its posts in December
// 2026, and the sample follows the new markup unless old is true. In the
// new markup, the <article> sits in an area with space around it and a
// line under it, as on X. The area holds a link to the post that covers it
// all. The area gets the id, because it is what an ad paints.
//   old         Build the post with X's markup from before December 2026:
//               data-testid names, a <time> tag in the timestamp, and a
//               label that is not a link. The <article> gets the id.
//   contents    Put an element with display: contents between the area
//               and the <article>.
//   time        The post shows a timestamp of its own.
//   label       Text placed where X puts its ad label, or null for none.
//               In the new markup the label is a link to the author's
//               profile, as on X.
//   labelPlace  'author-line' (after the author's handle), 'top' (on a
//               line above it) or 'bottom'.
//   labelStyle  CSS for the label, to hide it.
//   author      The author's display name.
//   handle      false to leave out the author's handle, @author.
//   style       CSS for the element with the id.
//   extra       More HTML inside the post: media, a quoted post, a card.
//
// Every post links to its view count at /author/status/1/analytics, as on
// X. That link is not a timestamp, so ads must still be found with it.
function post(id, options = {}) {
  const {
    old = false,
    contents = false,
    time = true,
    label = null,
    labelPlace = 'author-line',
    labelStyle = '',
    author = 'Author',
    handle = true,
    style = '',
    extra = '',
  } = options;
  const timeHtml = old
    ? '<a href="/author/status/1" role="link"><time datetime="2026-11-23T00:00:00Z">1h</time></a>'
    : '<span><a href="/author/status/1">1h</a></span>';
  const labelHtml = old
    ? `<div><div dir="ltr"><span class="label" style="${labelStyle}">${label}</span></div></div>`
    : `<span><a class="label" href="/author" style="${labelStyle}">${label}</a></span>`;
  const labelAt = (place) => (label !== null && labelPlace === place ? labelHtml : '');
  const nameHtml = old
    ? `<div data-testid="User-Name" class="name"><a href="/author" role="link"><span>${author}</span></a>` +
      (handle ? '<a href="/author" role="link" tabindex="-1"><span>@author</span></a>' : '') +
      (time ? timeHtml : '') +
      '</div>'
    : `<div class="name"><span><a href="/author"><div dir="auto">${author}</div></a></span>` +
      (handle ? '<span><a tabindex="-1" href="/author"><span dir="ltr">@author</span></a></span>' : '') +
      '</div>' +
      (time ? timeHtml : '');
  const article = `
    <article ${old ? `data-testid="tweet" role="article" id="${id}" style="${style}"` : 'role="none"'}>
      ${labelAt('top')}
      <div class="header">
        <a tabindex="-1" href="/author"><img class="avatar" width="20" height="20" alt=""></a>
        ${nameHtml}
        ${labelAt('author-line')}
        <span class="slot">Hi</span>
        <button aria-label="More">More</button>
      </div>
      <div ${old ? 'data-testid="tweetText" ' : ''}lang="en" dir="auto"><span>Hello</span> <a href="https://example.com" style="text-decoration:none">example.com</a></div>
      ${extra}
      ${labelAt('bottom')}
      <div><a href="/author/status/1/analytics">174</a></div>
    </article>`;
  if (old) return article;
  return (
    `<div class="area" role="article" id="${id}" style="${style}">` +
    '<a class="cover" href="/author/status/1" aria-hidden="true" tabindex="-1"></a>' +
    (contents ? `<div style="display:contents">${article}</div>` : article) +
    '</div>'
  );
}

// A photo or video with text drawn on top of it, such as "Watch now".
const media = (tag, id) =>
  `<div style="position:relative;width:320px;height:180px">` +
  `<${tag} width="320" height="180" style="display:block"></${tag}>` +
  `<div id="${id}" style="position:absolute;left:8px;bottom:8px;color:${WHITE}">Watch now</div></div>`;

// A part with a background of its own, such as the "Shop now" bar under a
// link card.
const bar = (id, background) => `<div id="${id}" style="background:${background};color:${WHITE}">Shop now</div>`;

// Parts of a link card, each with a background of a different opacity. The
// bar is the last part inside the card, so the parts after the card only get
// checked if the scan climbs back out of it.
const cardParts = `
  <div class="card">${bar('card-bar', 'rgb(0, 0, 0)')}</div>
  ${bar('image-label', 'rgba(0, 0, 0, 0.77)')}
  ${bar('half-tint', 'rgba(0, 0, 0, 0.5)')}
  ${bar('p3-solid', 'color(display-p3 0 0 0)')}
  <div id="faint-tint" style="background:rgba(255, 255, 255, 0.1);color:${LIGHT}">Tinted</div>
  <div id="p3-faint" style="background:color(display-p3 0 0 0 / 0.2);color:${LIGHT}">Faint</div>`;

// A quoted post, as X shows it: a frame with role="link" around a post of
// its own, with its own handle and timestamp.
const quotedPost =
  '<div role="link"><article role="none"><div class="name"><a href="/other"><div dir="auto">Other</div></a>' +
  '<a href="/other"><span dir="ltr">@other</span></a></div><a href="/other/status/2">2h</a>' +
  '<div lang="en">Quoted text</div></article></div>';

// The sample feed. Ids that start with "ad" are ads; all others are not.
const FEED = [
  post('normal'),
  post('ad', { time: false, label: 'Ad', extra: media('video', 'video-overlay') }),
  post('ad-with-photo', { time: false, label: 'Ad', extra: media('img', 'photo-overlay') }),
  post('ad-with-card', { time: false, label: 'Ad', extra: cardParts }),
  post('ad-with-time', { label: 'Ad', style: 'background-color: rgb(0, 0, 0)' }), // check 1 alone
  post('ad-label-at-bottom', { time: false, label: '\n  Promoted\n', labelPlace: 'bottom' }), // check 2 alone
  post('ad-quoting-a-post', { time: false, label: 'Ad', labelPlace: 'bottom', extra: quotedPost }),
  post('ad-to-normal', { time: false, label: 'Ad', extra: media('img', 'reused-overlay') }),
  post('ad-loses-colors', { time: false, label: 'Ad', extra: media('video', 'lost-overlay') + bar('lost-bar', 'rgb(0, 0, 0)') }),
  post('ad-with-contents-between', { time: false, label: 'Ad', contents: true }),
  // An ad alone under a heading. The heading is not part of the ad's area.
  `<section id="section-with-heading"><h2>Who to follow</h2>${post('ad-alone-under-heading', { time: false, label: 'Ad' })}</section>`,
  // An ad that shares an element with a hidden post. That element is not
  // part of the ad's area, though it is no bigger than the area.
  `<div id="holds-two-posts">${post('ad-beside-hidden-post', { time: false, label: 'Ad' })}${post('normal-hidden', { style: 'display:none' })}</div>`,
  // X's markup from before December 2026, which both checks still read.
  post('ad-old-markup', { old: true, time: false, label: 'Ad' }),
  post('ad-old-markup-with-time', { old: true, label: 'Promoted' }), // check 1 alone
  post('normal-old-markup', { old: true }),
  post('normal-old-markup-label-at-bottom', { old: true, label: 'Ad', labelPlace: 'bottom' }),
  post('normal-label-at-bottom', { label: 'Ad', labelPlace: 'bottom' }),
  post('normal-label-above-author', { label: 'Ad', labelPlace: 'top' }),
  // The name sits on the author's line, but before the handle.
  post('normal-author-named-ad', { author: 'Ad' }),
  post('normal-ads-on-author-line', { label: 'Ads' }),
  post('normal-no-handle', { label: 'Ad', handle: false }),
  post('normal-quote-handle-beside-label', {
    handle: false,
    extra:
      '<div style="display:flex"><div role="link"><article><a href="/other"><span dir="ltr">@other</span></a>' +
      '<a href="/other/status/2">2h</a></article></div><span>Ad</span></div>',
  }),
  post('normal-hidden-label', { label: 'Ad', labelStyle: 'display:none' }),
  post('normal-text-becomes-ad'),
  // Posts with no timestamp, so check 2 agrees. Each holds the word "Ad"
  // only where it is part of the post, so none of them is an ad. Each of
  // these places is one kind of place that src/sites/x.js never reads a
  // label from.
  post('normal-ad-in-text', { time: false, extra: '<div lang="en"><span>Ad</span></div>' }),
  post('normal-ad-in-link-to-other-site', { time: false, extra: '<a href="https://example.com/ad"><div><span>Ad</span></div></a>' }),
  post('normal-ad-in-inner-post', { time: false, extra: '<article id="inner-post"><span>Ad</span></article>' }),
  post('normal-ad-in-quote', { time: false, extra: '<div role="link"><span>Ad</span></div>' }),
  // The label must be the whole text of its element.
  post('normal-ad-starts-word', { time: false, extra: '<div>Ad<span>vertising</span></div>' }),
].join('');

const page = (feed) => `<!doctype html>
<html lang="en">
<head><style>
  body { background: #000; color: ${LIGHT}; font: 15px sans-serif; margin: 0 }
  main { padding-bottom: 100vh }
  article { display: block }
  .area, article[data-testid] { position: relative; padding: 12px 16px; border-bottom: 1px solid #333 }
  .cover { position: absolute; inset: 0 }
  .header { display: flex; gap: 8px; align-items: center }
  .name { display: flex; gap: 4px }
  a { color: rgb(29, 155, 240); text-decoration: none }
  button { background: none; border: 0; color: inherit; font: inherit }
</style></head>
<body><main id="feed">${feed}</main></body>
</html>`;

let context;
let tab;
const errors = [];
const requests = [];

before(async () => {
  context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`],
  });
  context.on('request', (request) => requests.push(request.url()));
  // Keep the tests off the real network. Routes added later win.
  await context.route('**', (route) => route.abort());
  await context.route('https://x.com/home', (route) => route.fulfill({ contentType: 'text/html', body: page(FEED) }));
  // A page where no post shows a timestamp of its own. Only posts inside
  // other posts, and parts of the page outside every post, link to a post.
  await context.route('https://x.com/no-timestamps', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: page(
        '<aside><div role="link"><a href="/other/status/5">5m</a></div><a href="/other/status/6">6m</a></aside>' +
          post('ad-no-time-anywhere', { time: false, label: 'Ad' }) +
          post('normal-no-time-anywhere', { time: false, label: 'Ad', labelPlace: 'bottom' }) +
          post('normal-only-quote-has-time', { time: false, label: 'Ad', labelPlace: 'bottom', extra: quotedPost }) +
          post('normal-only-inner-article-has-time', {
            time: false,
            label: 'Ad',
            labelPlace: 'bottom',
            extra: '<article><a href="/other/status/3">3h</a></article>',
          }),
      ),
    }),
  );
  tab = await context.newPage();
  tab.on('pageerror', (error) => errors.push(String(error)));
  tab.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  await tab.goto('https://x.com/home');
  await tab.waitForSelector('#ad[data-ad-highlighter]');
});

after(async () => {
  await context?.close();
});

// The ids of the marked posts on a page.
const markedIds = (page = tab) =>
  page.evaluate(() => [...document.querySelectorAll('[data-ad-highlighter]')].map((element) => element.id).sort());

const isMarked = (id) => tab.evaluate((i) => document.getElementById(i).hasAttribute('data-ad-highlighter'), id);

const addPost = (html) => tab.evaluate((h) => document.getElementById('feed').insertAdjacentHTML('beforeend', h), html);

// A computed style property of the first element that matches selector.
const computed = (selector, property = 'color') =>
  tab.evaluate(([s, p]) => getComputedStyle(document.querySelector(s))[p], [selector, property]);

// Wait for one more scan: add an ad and wait until it is marked, then
// remove it. Use this before checking that something stayed unmarked. It
// works only while new ads get marked, which the test 'marks an ad that
// appears later' checks first.
async function waitForScan() {
  await addPost(post('probe', { time: false, label: 'Ad' }));
  await tab.waitForSelector('#probe[data-ad-highlighter]');
  await tab.evaluate(() => document.getElementById('probe').remove());
}

test('marks every ad and only the ads', async () => {
  const ads = await tab.evaluate(() => [...document.querySelectorAll('[id^="ad"]')].map((a) => a.id).sort());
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

test('paints an ad yellow with dark text and underlined links', async () => {
  // This ad has a black background of its own, so the yellow must win.
  assert.equal(await computed('#ad-with-time', 'backgroundColor'), YELLOW);
  // The whole area takes the color, with the space around the <article>.
  assert.equal(await computed('#ad', 'backgroundColor'), YELLOW);
  assert.equal(await computed('#ad > article', 'backgroundColor'), 'rgba(0, 0, 0, 0)');
  assert.equal(await computed('#section-with-heading', 'backgroundColor'), 'rgba(0, 0, 0, 0)');
  assert.equal(await computed('#section-with-heading h2'), LIGHT);
  assert.equal(await computed('#ad [lang] span'), DARK);
  assert.equal(await computed('#ad .name [dir="auto"]'), DARK);
  assert.equal(await computed('#ad .label'), DARK);
  // The link in the text has text-decoration:none of its own. The author's
  // name is a link too, but it is not in the post's text.
  assert.equal(await computed('#ad [lang] a', 'textDecorationLine'), 'underline');
  assert.equal(await computed('#ad .name a', 'textDecorationLine'), 'none');
});

test('keeps the site colors on text drawn on a photo or video', async () => {
  assert.equal(await computed('#video-overlay'), WHITE);
  assert.equal(await computed('#photo-overlay'), WHITE);
});

test('keeps the site colors on a part with a background that is at least half opaque', async () => {
  assert.equal(await computed('#card-bar'), WHITE);
  assert.equal(await computed('#image-label'), WHITE);
  assert.equal(await computed('#half-tint'), WHITE);
  assert.equal(await computed('#p3-solid'), WHITE);
  assert.equal(await computed('#faint-tint'), DARK);
  assert.equal(await computed('#p3-faint'), DARK);
});

test('leaves a normal post exactly as it was', async () => {
  assert.equal(await computed('#normal', 'backgroundColor'), 'rgba(0, 0, 0, 0)');
  assert.equal(await computed('#normal [lang] span'), LIGHT);
  assert.equal(await computed('#normal [lang] a', 'textDecorationLine'), 'none');
});

test('marks an ad that appears later', async () => {
  await addPost(post('ad-late', { time: false, label: 'Ad' }));
  await tab.waitForSelector('#ad-late[data-ad-highlighter]');
});

test('drops the site colors from a part that no longer keeps them', async () => {
  assert.equal(await computed('#lost-overlay'), WHITE);
  assert.equal(await computed('#lost-bar'), WHITE);
  await tab.evaluate(() => {
    document.querySelector('#ad-loses-colors video').remove();
    document.getElementById('lost-bar').style.background = 'none';
  });
  await waitForScan();
  assert.equal(await computed('#lost-overlay'), DARK);
  assert.equal(await computed('#lost-bar'), DARK);
});

test('unmarks a post, and every part of it, when the site reuses an ad element for a normal post', async () => {
  assert.equal(await isMarked('ad-to-normal'), true);
  assert.equal(await computed('#reused-overlay'), WHITE);
  await tab.evaluate(() => {
    const element = document.getElementById('ad-to-normal');
    element.querySelector('.label').remove();
    element.querySelector('.name').insertAdjacentHTML('afterend', '<span><a href="/author/status/2">2h</a></span>');
  });
  await tab.waitForSelector('#ad-to-normal:not([data-ad-highlighter])');
  assert.equal(await tab.evaluate(() => document.querySelector('#ad-to-normal [data-ad-highlighter-keep-colors]')), null);
});

test('reacts when only the text of a post changes', async () => {
  const setSlot = (text) => tab.evaluate((t) => { document.querySelector('#normal-text-becomes-ad .slot').firstChild.nodeValue = t; }, text);
  await setSlot('Ad');
  await tab.waitForSelector('#normal-text-becomes-ad[data-ad-highlighter]');
  await setSlot('Hi');
  await tab.waitForSelector('#normal-text-becomes-ad:not([data-ad-highlighter])');
});

test('ignores a hidden label, even when the author line crosses the top of the window', async () => {
  const box = await tab.evaluate(() => {
    const name = document.querySelector('#normal-hidden-label .name');
    window.scrollBy(0, name.getBoundingClientRect().top + 4);
    const { top, bottom } = name.getBoundingClientRect();
    return { top, bottom };
  });
  // The test only means something when the author line crosses the top.
  assert.ok(box.top < 0 && box.bottom > 0, `author line at ${box.top} to ${box.bottom}`);
  await waitForScan();
  assert.equal(await isMarked('normal-hidden-label'), false);
});

test('uses check 2 only when some post shows a timestamp of its own', async () => {
  const other = await context.newPage();
  try {
    await other.goto('https://x.com/no-timestamps');
    // Check 1 still finds the ad whose label is on the author line.
    await other.waitForSelector('#ad-no-time-anywhere[data-ad-highlighter]');
    assert.deepEqual(await markedIds(other), ['ad-no-time-anywhere']);
  } finally {
    await other.close();
  }
});

test('the page shows no errors', () => {
  assert.deepEqual(errors, []);
});

test('makes no network requests', () => {
  assert.deepEqual(requests.filter((url) => !PAGES.includes(url)), []);
});
