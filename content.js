function isNetflixLoggedIn() {
  const url = location.href;
  const pathname = location.pathname;

  if (pathname.includes('/login') || pathname.includes('/signup')) {
    return false;
  }

  if (url.includes('/browse') || url.includes('/title/') || url.includes('/watch/')) {
    return true;
  }

  const profileButtons = document.querySelectorAll('[data-uia="profile-name"], .profile-name');
  if (profileButtons.length > 0) {
    return true;
  }

  const loginFields = document.querySelectorAll('input[type="email"], input[type="password"]');
  if (loginFields.length > 0) {
    return false;
  }

  const profileMenu = document.querySelector('[data-uia="account-menu"]');
  if (profileMenu) {
    return true;
  }

  return document.title.toLowerCase().includes('netflix') && !pathname.includes('/login');
}

function collectNetflixTitles() {
  const titleSet = new Set();

  const titleSelectors = [
    '[data-uia*="title"]',
    '[aria-label*="title"]',
    'a[role="link"]',
    'button[role="button"]',
    '[class*="title"]',
  ];

  for (const selector of titleSelectors) {
    document.querySelectorAll(selector).forEach((element) => {
      const text = (element.getAttribute('aria-label') || element.textContent || '').trim();
      if (text && text.length > 1 && text.length < 80) {
        titleSet.add(text.replace(/\s+/g, ' '));
      }
    });
  }

  document.querySelectorAll('img[alt]').forEach((image) => {
    const altText = (image.getAttribute('alt') || '').trim();
    if (altText && altText.length > 1 && altText.length < 80) {
      titleSet.add(altText.replace(/\s+/g, ' '));
    }
  });

  return Array.from(titleSet);
}

function isWatchedSectionHeading(text) {
  const value = (text || '').toLowerCase();
  return (
    value.includes('continue watching') ||
    value.includes('watch again') ||
    value.includes('devam') ||
    value.includes('izlemeye') ||
    value.includes('yeniden izle') ||
    value.includes('tekrar izle')
  );
}

function collectNetflixWatchedTitles() {
  const watchedTitles = new Set();
  const headingCandidates = Array.from(document.querySelectorAll('h1, h2, h3, h4, [role="heading"]'));

  for (const heading of headingCandidates) {
    const headingText = (heading.textContent || heading.getAttribute('aria-label') || '').trim();
    if (!isWatchedSectionHeading(headingText)) {
      continue;
    }

    const section = heading.closest('section, div, article, ul, li') || heading.parentElement;
    if (!section) {
      continue;
    }

    const links = section.querySelectorAll('a[href*="/title/"]');
    links.forEach((link) => {
      const title = (
        link.getAttribute('aria-label') ||
        link.querySelector('img[alt]')?.getAttribute('alt') ||
        link.textContent ||
        ''
      )
        .replace(/\s+/g, ' ')
        .trim();

      if (title && title.length < 100) {
        watchedTitles.add(title);
      }
    });
  }

  return Array.from(watchedTitles);
}

function getBackgroundImageUrl(element) {
  const style = window.getComputedStyle(element);
  const backgroundImage = style.backgroundImage || '';
  const match = backgroundImage.match(/url\(["']?([^"')]+)["']?\)/i);
  return match?.[1] || null;
}

function collectNetflixBrowseCards() {
  const cards = [];
  const seen = new Set();
  const cardLinks = document.querySelectorAll('a[href*="/title/"]');

  cardLinks.forEach((link) => {
    const href = link.href || '';
    if (!href.includes('/title/')) {
      return;
    }

    const title = (
      link.getAttribute('aria-label') ||
      link.querySelector('img[alt]')?.getAttribute('alt') ||
      link.textContent ||
      ''
    )
      .replace(/\s+/g, ' ')
      .trim();

    const image =
      link.querySelector('img')?.currentSrc ||
      link.querySelector('img')?.src ||
      getBackgroundImageUrl(link) ||
      getBackgroundImageUrl(link.parentElement || link);

    const posterImage = image && !image.startsWith('data:') ? image : null;

    const normalized = `${title}::${href}`;
    if (!title || seen.has(normalized)) {
      return;
    }

    seen.add(normalized);
    cards.push({
      title,
      url: href.split('?')[0],
      image: posterImage,
    });
  });

  return cards;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (
    message?.type !== 'COSENWATCHER_NETFLIX_STATUS' &&
    message?.type !== 'COSENWATCHER_PING' &&
    message?.type !== 'COSENWATCHER_LIBRARY_TITLES' &&
    message?.type !== 'COSENWATCHER_NETFLIX_CATALOG'
  ) {
    return;
  }

  if (message?.type === 'COSENWATCHER_LIBRARY_TITLES') {
    sendResponse({
      ok: true,
      connected: isNetflixLoggedIn(),
      titles: collectNetflixWatchedTitles(),
      url: location.href,
    });

    return true;
  }

  if (message?.type === 'COSENWATCHER_NETFLIX_CATALOG') {
    sendResponse({
      ok: true,
      connected: isNetflixLoggedIn(),
      watchedTitles: collectNetflixWatchedTitles(),
      browseCards: collectNetflixBrowseCards(),
      url: location.href,
    });

    return true;
  }

  sendResponse({
    ok: true,
    connected: isNetflixLoggedIn(),
    title: document.title,
    url: location.href,
  });

  return true;
});
