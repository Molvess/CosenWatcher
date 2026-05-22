const statusText = document.getElementById('statusText');
const helperText = document.getElementById('helperText');
const selectButton = document.getElementById('selectButton');

function setStatus(text, helper) {
	statusText.textContent = text;
	helperText.textContent = helper;
}

async function getActiveTab() {
	const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
	return tab;
}

async function pingContentScript(tabId) {
	return chrome.tabs.sendMessage(tabId, { type: 'COSENWATCHER_PING' });
}

async function refreshState() {
	try {
		const tab = await getActiveTab();

		if (!tab?.id || !tab.url) {
			setStatus('Sekme bilgisi alınamadı.', 'Netflix sayfasını açıp tekrar deneyin.');
			return;
		}

		if (!tab.url.includes('netflix.com')) {
			setStatus('Netflix dışı bir sekmedesin.', 'Öneri akışı yalnızca Netflix açıkken hazır olacak.');
			return;
		}

		const response = await pingContentScript(tab.id);

		if (response?.ok) {
			setStatus('Netflix bağlantısı hazır.', 'Bir sonraki adımda izleme geçmişi okunup öneri üretilecek.');
			return;
		}

		setStatus('Netflix sekmesi bulundu ama bağlantı cevap vermedi.', 'Sayfayı yenileyip tekrar dene.');
	} catch (error) {
		setStatus('Bağlantı durumu okunamadı.', 'İzinler ve Netflix oturumu sonraki adımda bağlanacak.');
		console.error('CosenWatcher popup error:', error);
	}
}

selectButton.addEventListener('click', async () => {
	selectButton.disabled = true;
	selectButton.textContent = 'Yükleniyor...';

	try {
		const tab = await getActiveTab();

		if (tab?.url?.includes('netflix.com')) {
			setStatus('Öneri akışı hazırlanıyor.', 'Bu aşamada içerik okuma ve seçim mantığı bağlanacak.');
			return;
		}

		setStatus('Netflix sayfasına geçmen gerekiyor.', 'SEÇ butonu içerik açıkken film önerisine bağlanacak.');
	} finally {
		selectButton.disabled = false;
		selectButton.textContent = 'SEÇ';
	}
});

refreshState();