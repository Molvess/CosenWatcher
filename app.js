const netflixStatus = document.getElementById('netflixStatus');
const recommendationTitle = document.getElementById('recommendationTitle');
const recommendationMeta = document.getElementById('recommendationMeta');
const randomButton = document.getElementById('randomButton');
const posterArt = document.getElementById('posterArt');
const posterCard = document.getElementById('posterCard');

let currentRecommendation = null;
let netflixConnected = false;
let cardPool = [];
let watchedTitleSet = new Set();
const WATCHED_STORAGE_KEY = 'cosenwatcher-watched-titles-v2';

function escapeSvgText(value) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function fallbackPosterSvg(title) {
  const safeTitle = escapeSvgText(title || 'CosenWatcher');
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 1350" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#e50914"/>
          <stop offset="100%" stop-color="#111827"/>
        </linearGradient>
      </defs>
      <rect width="900" height="1350" fill="url(#bg)"/>
      <circle cx="200" cy="320" r="170" fill="#ffffff" fill-opacity="0.08"/>
      <circle cx="700" cy="420" r="210" fill="#ffffff" fill-opacity="0.05"/>
      <path d="M0 1100 C140 980, 300 1020, 460 1080 C620 1140, 760 1110, 900 1010 L900 1350 L0 1350 Z" fill="#000000" fill-opacity="0.25"/>
      <text x="84" y="1110" fill="#ffffff" font-family="Arial, Helvetica, sans-serif" font-size="72" font-weight="700">${safeTitle}</text>
      <text x="84" y="1180" fill="#ffffff" fill-opacity="0.72" font-family="Arial, Helvetica, sans-serif" font-size="34">CosenWatcher</text>
    </svg>
  `;

  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

function normalizeTitle(value) {
  return (value || '')
    .toLowerCase()
    .replace(/[^a-z0-9ığüşöç\s]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function loadWatchedTitles() {
  try {
    const stored = JSON.parse(localStorage.getItem(WATCHED_STORAGE_KEY) || '[]');
    const values = Array.isArray(stored) ? stored : [];
    watchedTitleSet = new Set(values.map(normalizeTitle).filter(Boolean));
    return watchedTitleSet;
  } catch {
    watchedTitleSet = new Set();
    return watchedTitleSet;
  }
}

function saveWatchedTitles(values) {
  const unique = Array.from(new Set(values.map(normalizeTitle).filter(Boolean)));
  localStorage.setItem(WATCHED_STORAGE_KEY, JSON.stringify(unique));
  watchedTitleSet = new Set(unique);
}

function mergeWatchedTitles(values) {
  const merged = new Set(watchedTitleSet);
  values.forEach((value) => {
    const normalized = normalizeTitle(value);
    if (normalized) {
      merged.add(normalized);
    }
  });
  saveWatchedTitles(Array.from(merged));
}

function setStatus(text, isConnected = false) {
  netflixConnected = isConnected;
  if (netflixStatus) {
    netflixStatus.textContent = text;
  }
}

function renderRecommendation(recommendation) {
  currentRecommendation = recommendation;
  recommendationTitle.textContent = recommendation.title;
  recommendationMeta.textContent = recommendation.meta || 'Netflix canlı kartı';
  posterArt.src = recommendation.image || fallbackPosterSvg(recommendation.title);
  posterArt.alt = recommendation.title;
}

function setNoRecommendation(message) {
  currentRecommendation = null;
  recommendationTitle.textContent = 'Öneri bulunamadı';
  recommendationMeta.textContent = message;
  posterArt.src = fallbackPosterSvg('Netflix');
  posterArt.alt = 'Öneri bulunamadı';
}

async function findNetflixTabs() {
  const activeTabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const activeNetflixTabs = activeTabs.filter((tab) => tab.url && tab.url.includes('netflix.com'));

  if (activeNetflixTabs.length > 0) {
    return activeNetflixTabs;
  }

  const tabs = await chrome.tabs.query({ url: ['*://www.netflix.com/*'] });
  return tabs.filter((tab) => tab.url && tab.url.includes('netflix.com'));
}

function uniqueCards(cards) {
  const seen = new Set();
  const unique = [];

  for (const card of cards) {
    const key = normalizeTitle(card.title) || card.url || card.image || '';
    if (!key || seen.has(key)) {
      continue;
    }

    seen.add(key);
    unique.push(card);
  }

  return unique;
}

async function syncNetflixCatalog() {
  const tabs = await findNetflixTabs();
  const collectedCards = [];
  const collectedWatchedTitles = [];

  if (!tabs.length) {
    cardPool = [];
    setStatus('Netflix açık değil. RASTGELE ile açabilirsin.', false);
    return;
  }

  for (const tab of tabs) {
    try {
      const response = await chrome.tabs.sendMessage(tab.id, {
        type: 'COSENWATCHER_NETFLIX_CATALOG',
      });

      if (response?.connected) {
        netflixConnected = true;
      }

      if (Array.isArray(response?.watchedTitles)) {
        collectedWatchedTitles.push(...response.watchedTitles);
      }

      if (Array.isArray(response?.browseCards)) {
        collectedCards.push(...response.browseCards);
      }
    } catch (error) {
      console.error('Netflix catalog sync failed:', error);
    }
  }

  if (collectedWatchedTitles.length > 0) {
    mergeWatchedTitles(collectedWatchedTitles);
  }

  const filtered = uniqueCards(collectedCards).filter((card) => {
    const titleKey = normalizeTitle(card.title);
    return titleKey && !watchedTitleSet.has(titleKey);
  });

  cardPool = filtered;

  if (netflixConnected) {
    setStatus(`Netflix'ten ${cardPool.length} kart hazır.`, true);
  } else {
    setStatus('Netflix açık ama giriş durumu doğrulanamadı.', false);
  }
}

function pickRecommendation() {
  if (!cardPool.length) {
    return null;
  }

  const index = Math.floor(Math.random() * cardPool.length);
  return cardPool.splice(index, 1)[0];
}

async function openLoginOrBringToFront() {
  const loginTabs = await chrome.tabs.query({ url: ['*://www.netflix.com/login*', '*://www.netflix.com/signup*'] });

  if (loginTabs.length > 0) {
    await chrome.tabs.update(loginTabs[0].id, { active: true });
    return;
  }

  await chrome.tabs.create({ url: 'https://www.netflix.com/login' });
}

async function openNetflixTitle(url) {
  await chrome.tabs.create({ url });
}

async function resolveNetflixPosterUrl(url) {
  if (!url) {
    return null;
  }

  try {
    const response = await fetch(url, {
      credentials: 'include',
    });

    if (!response.ok) {
      return null;
    }

    const html = await response.text();
    const patterns = [
      /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["'][^>]*>/i,
      /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["'][^>]*>/i,
      /<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["'][^>]*>/i,
    ];

    for (const pattern of patterns) {
      const match = html.match(pattern);
      if (match?.[1]) {
        return match[1];
      }
    }

    return null;
  } catch (error) {
    console.error('Netflix poster resolve failed:', error);
    return null;
  }
}

async function hydrateRecommendationArtwork(recommendation) {
  const posterUrl = recommendation.image || (await resolveNetflixPosterUrl(recommendation.url));

  if (!currentRecommendation || currentRecommendation.title !== recommendation.title) {
    return;
  }

  if (!posterUrl) {
    posterArt.src = fallbackPosterSvg(recommendation.title);
    return;
  }

  const image = new Image();
  image.onload = () => {
    if (currentRecommendation?.title === recommendation.title) {
      posterArt.src = posterUrl;
    }
  };
  image.onerror = () => {
    if (currentRecommendation?.title === recommendation.title) {
      posterArt.src = fallbackPosterSvg(recommendation.title);
    }
  };
  image.src = posterUrl;
}

async function handleRandomClick() {
  randomButton.disabled = true;
  randomButton.textContent = 'Seçiliyor...';

  try {
    await syncNetflixCatalog();

    if (!netflixConnected) {
      await openLoginOrBringToFront();
      setStatus('Netflix girişine yönlendirildi. Giriş yaptıktan sonra tekrar RASTGELE’ye bas.', false);
      return;
    }

    const recommendation = pickRecommendation();

    if (!recommendation) {
      setNoRecommendation('Bu oturumda izlenmemiş uygun kart bulunamadı. Netflix sayfasını yenileyip tekrar deneyin.');
      return;
    }

    renderRecommendation(recommendation);
    hydrateRecommendationArtwork(recommendation);
  } finally {
    randomButton.disabled = false;
    randomButton.textContent = 'RASTGELE';
  }
}

async function preloadPosterFromUrl(url, title) {
  if (!url) {
    return fallbackPosterSvg(title);
  }

  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(url);
    image.onerror = () => resolve(fallbackPosterSvg(title));
    image.src = url;
  });
}

randomButton.addEventListener('click', handleRandomClick);

posterCard.addEventListener('click', async () => {
  if (!currentRecommendation?.url) {
    return;
  }

  await openNetflixTitle(currentRecommendation.url);
});

posterCard.addEventListener('keydown', async (event) => {
  if (event.key !== 'Enter' && event.key !== ' ') {
    return;
  }

  event.preventDefault();

  if (!currentRecommendation?.url) {
    return;
  }

  await openNetflixTitle(currentRecommendation.url);
});

loadWatchedTitles();
setStatus('Netflix verisi bekleniyor.', false);
renderRecommendation({
  title: 'CosenWatcher',
  meta: 'Netflix açık olduğunda canlı kartlar buraya gelecek.',
  image: fallbackPosterSvg('CosenWatcher'),
  url: '',
});
syncNetflixCatalog();
