// X (x.com, formerly Twitter)
//
// X changes its page markup often. In December 2026 it rebuilt its posts:
// it dropped the data-testid names and <time> tags that this file used to
// read, and made its ad label a link. So this file now reads only things
// that X cannot change without changing what its readers see, or without
// breaking links to X from all over the web:
//
//   - the <article> around each post, and the lang attribute on the text
//     the author wrote, which X kept through that rebuild;
//   - X's addresses: a profile is at /example and a post is at
//     /example/status/123;
//   - where the label sits on the screen.
//
// A post counts as an ad only when it shows X's ad label ("Ad" or
// "Promoted") AND one of two separate checks agrees:
//
//   1. The label sits on the same line as the author's handle, such as
//      @example, and after it. (This is where X puts the label today.)
//   2. The post has no timestamp of its own. A timestamp links to the post
//      itself. (Normal posts show one. Ads do not.)
//
// If X changes one of these things, the other check still works. Each check
// fails safe: if X changes its page so that a check no longer works, that
// check stops finding ads instead of marking normal posts.

(() => {
  'use strict';

  // The exact text of X's ad label, in English. If your X is in another
  // language, add the word it shows on ads here.
  const AD_LABELS = new Set(['Ad', 'Promoted']);

  // A post that X shows inside this post, such as a quoted post. X draws a
  // quoted post in a frame with role="link". Since December 2026 the frame
  // holds an <article> too.
  const INNER_POST = 'div[role="link"], article';

  // The text the author wrote. X tags it with its language.
  const AUTHOR_TEXT = '[lang]';

  // Places where the word "Ad" can be part of the post itself instead of
  // X's label. Text inside any of these is never treated as the label, and
  // neither is text in a link to another site, such as a link card (see
  // linksAway). X's own label is a link to the advertiser's profile, so a
  // link on X can hold the label.
  const NOT_A_LABEL = [AUTHOR_TEXT, INNER_POST].join(',');

  // The address of a profile on X, such as /example.
  const PROFILE = /^\/\w+$/;

  // The address of a post on X, such as /example/status/123. A post's
  // timestamp links to the post. Other links to the post, such as its view
  // count at /example/status/123/analytics, have more after the number.
  const POST = /^\/\w+\/status\/\d+$/;

  // Photos and videos.
  const MEDIA = 'img, video';

  // How far, in pixels, the area that X gives a post can reach past the
  // post's <article> on each side. Since December 2026 X leaves 16 pixels
  // of space at the sides of the <article>, and 12 above and below it.
  const AREA_MARGIN = 24;

  // True when element is in a link to another site.
  function linksAway(element) {
    const link = element.closest('a[href]');
    return link !== null && link.host !== location.host;
  }

  // The links to X in post whose address matches pattern. A link inside a
  // part that matches the CSS selector skip does not count.
  function ownLinks(post, pattern, skip) {
    return [...post.querySelectorAll('a[href]')].filter(
      (link) => link.host === location.host && pattern.test(link.pathname) && !adHighlighter.insideWithin(link, skip, post),
    );
  }

  // The post's timestamp: a link to a post on X, but not one inside a
  // quoted post. Or null.
  function ownTimestamp(post) {
    return ownLinks(post, POST, INNER_POST)[0] ?? null;
  }

  // The author's handle, such as @example: a link to the profile at
  // /example whose text is @example. The text the author wrote can hold
  // other people's handles, so those do not count. Or null.
  function ownHandle(post) {
    const handle = ownLinks(post, PROFILE, `${INNER_POST},${AUTHOR_TEXT}`).find(
      (link) => adHighlighter.visibleText(link.textContent).toLowerCase() === `@${link.pathname.slice(1)}`.toLowerCase(),
    );
    return handle ?? null;
  }

  // True when label comes after handle in the page and a reader sees the
  // two on the same line. The author's name also sits on that line, but
  // before the handle, so a name that reads "Ad" never counts.
  function afterOnSameLine(label, handle) {
    const after = handle.compareDocumentPosition(label) & Node.DOCUMENT_POSITION_FOLLOWING;
    return after !== 0 && !handle.contains(label) && adHighlighter.onSameLine(label, handle);
  }

  // The area that X gives post, an <article>: the post with the space
  // around it, down to the line under it. It is the largest element around
  // post that holds no other post and reaches at most AREA_MARGIN pixels
  // past post on each side. An element without a box of its own, such as
  // one with display: contents, is passed over. When no element fits, the
  // area is post itself.
  function areaAround(post) {
    const inner = post.getBoundingClientRect();
    if (inner.width === 0 || inner.height === 0) return post;
    const articles = post.getElementsByTagName('article').length + 1;
    let area = post;
    for (let parent = post.parentElement; parent !== null && parent !== document.body; parent = parent.parentElement) {
      if (parent.getElementsByTagName('article').length !== articles) break;
      const outer = parent.getBoundingClientRect();
      if (outer.width === 0 && outer.height === 0) continue;
      const fits =
        outer.left >= inner.left - AREA_MARGIN &&
        outer.right <= inner.right + AREA_MARGIN &&
        outer.top >= inner.top - AREA_MARGIN &&
        outer.bottom <= inner.bottom + AREA_MARGIN;
      if (!fits) break;
      area = parent;
    }
    return area;
  }

  // True when at least one post on the page shows a timestamp of its own.
  // Check 2 counts only then: if X stopped linking timestamps to posts,
  // every post would pass it. The loop stops at the first one it finds, so
  // it is fast.
  function pageShowsOwnTimestamps() {
    for (const link of document.querySelectorAll('article a[href*="/status/"]')) {
      if (link.host !== location.host || !POST.test(link.pathname)) continue;
      const holder = link.closest(INNER_POST);
      if (holder?.matches('article') && holder.parentElement?.closest('article') === null) return true;
    }
    return false;
  }

  adHighlighter.watch({
    // X shows ads in one way today. Add a way here if X starts to show ads
    // in another way.
    ways: [
      {
        // X shows each post as an <article>. A post shown inside another
        // post is part of that post, so only the outermost articles count.
        // The whole area around each post takes the highlight color, so
        // that the space X leaves around the post does too.
        posts: () => adHighlighter.outermost('article').map(areaAround),

        // area is one of the areas that posts() returns. The checks read
        // only the <article> in it. X also lays a link to the post over the
        // whole area, and that link is not a timestamp.
        isAd(area) {
          const post = area.matches('article') ? area : area.querySelector('article');
          const labels = adHighlighter.findLabels(post, AD_LABELS, NOT_A_LABEL).filter((label) => !linksAway(label));
          if (labels.length === 0) return false;

          // Check 2: the post shows no timestamp of its own.
          if (ownTimestamp(post) === null && pageShowsOwnTimestamps()) return true;

          // Check 1: the label sits on the same line as the author's handle,
          // after it.
          const handle = ownHandle(post);
          return handle !== null && labels.some((label) => afterOnSameLine(label, handle));
        },
      },
    ],

    // Photos and videos keep X's colors, and so does text drawn on top of
    // them, so it stays readable. (The core also keeps the colors of a
    // smaller part with its own background, such as a "Watch now" button.
    // It paints a part with its own background that is as wide as the post
    // like the ad.)
    keepColors: MEDIA,
  });
})();
