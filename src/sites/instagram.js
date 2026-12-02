// Instagram (instagram.com)
//
// Instagram changes its page markup often, so this file never uses its
// generated class names. It finds ads in two places: the home feed, and the
// list of reels on the Reels page.
//
// A post in the feed counts as an ad only when it shows Instagram's ad
// label ("Ad" or "Sponsored") in its header AND one of two separate checks
// agrees. The header is the top of the post, down to the bottom of its
// photo or video: on a video, Instagram draws the header on top of the
// video. The post's text and comments sit below it.
//
//   1. The label sits on the author's line or the line just under it.
//      (Instagram puts the label under the author's name today.)
//   2. The post has no timestamp of its own. (Normal posts show one, after
//      the author's name. Ads do not.)
//
// If Instagram changes one of these things, the other check still works.
// Each check fails safe: if Instagram changes its page so that a check no
// longer works, that check stops finding ads instead of marking normal
// posts.
//
// Reels show no timestamps, so a reel counts as an ad when a reader can
// see the label as plain text in the reel's details, beside its video on
// the side where a line of text starts. The reel's own text is a button,
// so the same word there never counts.

(() => {
  'use strict';

  // The exact text of Instagram's ad label, in English. If your Instagram
  // is in another language, add the word it shows on ads here.
  const AD_LABELS = new Set(['Ad', 'Sponsored']);

  // Photos and videos.
  const MEDIA = 'img, video';

  // Places where the word "Ad" can be part of a post itself instead of
  // Instagram's label: names, places, songs and other links. Text inside
  // any of these is never treated as the label.
  const NOT_A_LABEL = 'a[href], [role="link"]';

  // The same for a reel, and also buttons, such as the reel's text, which
  // opens when clicked.
  const NOT_A_REEL_LABEL = `${NOT_A_LABEL}, [role="button"]`;

  // Instagram shows each post in the feed as an <article>. The <article>
  // holds one element with the whole post, and below it a space that
  // belongs to no post. That one element counts as the post, so the
  // highlight color stays out of the space and does not touch the next
  // post. If the <article> ever holds more than one element, it counts as
  // the post itself.
  function feedPosts() {
    return adHighlighter
      .outermost('article')
      .map((article) => (article.childElementCount === 1 ? article.firstElementChild : article));
  }

  // The post's photo or video: the first one that is at least half as wide
  // as the post, so that a profile picture does not count. null when the
  // post has none.
  function mainMedia(post) {
    const width = post.getBoundingClientRect().width;
    for (const media of post.querySelectorAll(MEDIA)) {
      if (media.getBoundingClientRect().width >= width / 2) return media;
    }
    return null;
  }

  // The labels in the post's header, down to the bottom of its photo or
  // video. The post's text and comments sit below the photo or video, so
  // the same word there never counts. A post with no photo or video has no
  // header that this file knows, so it has no labels. Almost no post has a
  // label at all, so the fast search for labels comes first.
  function headerLabels(post) {
    const labels = adHighlighter.findLabels(post, AD_LABELS, NOT_A_LABEL);
    if (labels.length === 0) return [];
    const media = mainMedia(post);
    if (media === null) return [];
    const bottom = media.getBoundingClientRect().bottom;
    return labels.filter((label) => label.getBoundingClientRect().bottom <= bottom + 1);
  }

  // The element that holds the first text a reader can see in post: the
  // author's name, at the top of the post. null when there is none.
  function authorName(post) {
    const walker = document.createTreeWalker(post, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (adHighlighter.visibleText(node.nodeValue) === '') continue;
      if (adHighlighter.isVisible(node.parentElement, post)) return node.parentElement;
    }
    return null;
  }

  // True when at least one post on the page shows a timestamp of its own
  // with <time>. Check 2 counts only then: if Instagram stopped using <time>
  // for timestamps, every post would pass it. The loop stops at the first
  // one it finds, so it is fast.
  function pageShowsTimestamps() {
    for (const time of document.getElementsByTagName('time')) {
      if (time.closest('article') !== null) return true;
    }
    return false;
  }

  // The reels on the page. Instagram shows reels in a list that snaps to
  // one reel at a time as you scroll, and each reel is one element in that
  // list. The list is the nearest element around a video whose CSS makes
  // the elements in it snap. A video in a feed post is not in a reel.
  function reels() {
    const lists = new Set();
    for (const video of document.getElementsByTagName('video')) {
      if (video.closest('article') !== null) continue;
      if ([...lists].some((list) => list.contains(video))) continue;
      const list = snappingList(video);
      if (list !== null) lists.add(list);
    }
    return [...lists].flatMap((list) => [...list.children]);
  }

  // The nearest element around element whose CSS makes the elements in it
  // snap into place as it scrolls, or null when there is none.
  function snappingList(element) {
    for (let parent = element.parentElement; parent !== null; parent = parent.parentElement) {
      if (getComputedStyle(parent).scrollSnapType !== 'none') return parent;
    }
    return null;
  }

  adHighlighter.watch({
    // Instagram shows ads in two ways today. Add a way here if Instagram
    // starts to show ads in another way.
    ways: [
      // 1. Posts in the home feed.
      {
        posts: feedPosts,

        isAd(post) {
          const labels = headerLabels(post);
          if (labels.length === 0) return false;

          // Check 2: the post shows no timestamp of its own.
          if (post.querySelector('time') === null && pageShowsTimestamps()) return true;

          // Check 1: the label sits on the author's line or the line just
          // under it. When the first text in the post is itself a label,
          // the author's name is not where this check expects it.
          const name = authorName(post);
          if (name === null || AD_LABELS.has(adHighlighter.visibleText(name.textContent))) return false;
          return labels.some((label) => adHighlighter.onLineOrJustUnder(label, name));
        },
      },

      // 2. Reels. The label counts only in the reel's details, which sit
      // wholly beside the video on the side where a line of text starts:
      // left of it, or right of it on a page that reads right to left. On
      // the video, Instagram can show text such as subtitles, and the
      // icons sit on its other side. A reel with no video has no details
      // that this file knows, so it is never an ad.
      {
        posts: reels,

        isAd(reel) {
          const video = reel.querySelector('video');
          if (video === null) return false;
          const box = video.getBoundingClientRect();
          const rightToLeft = getComputedStyle(reel).direction === 'rtl';
          return adHighlighter.findLabels(reel, AD_LABELS, NOT_A_REEL_LABEL).some((label) => {
            const labelBox = label.getBoundingClientRect();
            return rightToLeft ? labelBox.left >= box.right : labelBox.right <= box.left;
          });
        },
      },
    ],

    // Photos and videos keep Instagram's colors. (The core also keeps the
    // colors of a layer on a photo or video, such as the author's name on
    // a video, and of a smaller part with its own background, such as the
    // "Shop now" button beside a reel.)
    keepColors: MEDIA,

    // Instagram sets the icons and text under a photo in the feed 12 pixels
    // in from each side of the post, on a background of their own. They
    // count as the full width of the post, so they take the highlight color
    // too.
    fullWidthInset: 12,
  });
})();
