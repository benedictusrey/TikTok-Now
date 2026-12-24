document.addEventListener('DOMContentLoaded', () => {
  const statusText = document.getElementById('status-text');
  const retryBtn = document.getElementById('retry-btn');
  const spinner = document.getElementById('spinner');
  const taglineText = document.getElementById('tagline-text');

  const captions = [
    'Fast desktop playback with zero clutter',
    'Smart audio control and native zoom',
    'Powered by Rust across every platform'
  ];

  const reducedMotion = () =>
    Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  let captionIdx = 0;
  let swapTimer = null;
  const taglineTimer = reducedMotion()
    ? null
    : setInterval(() => {
        if (!taglineText || launched || reducedMotion()) return;
        taglineText.style.opacity = '0';
        swapTimer = setTimeout(() => {
          swapTimer = null;
          if (launched) return;
          captionIdx = (captionIdx + 1) % captions.length;
          taglineText.textContent = captions[captionIdx];
          taglineText.style.opacity = '1';
        }, 180);
      }, 2400);

  let launched = false;
  let stallTimer = null;

  function clearTimers() {
    if (taglineTimer) clearInterval(taglineTimer);
    if (swapTimer) {
      clearTimeout(swapTimer);
      swapTimer = null;
    }
    if (stallTimer) {
      clearTimeout(stallTimer);
      stallTimer = null;
    }
  }

  function setOfflineUi(message) {
    if (spinner) spinner.hidden = true;
    if (retryBtn) retryBtn.hidden = false;
    if (statusText) statusText.textContent = message;
  }

  function launch() {
    if (launched) return;
    launched = true;
    clearTimers();
    window.removeEventListener('online', launch);
    if (spinner) spinner.hidden = false;
    if (retryBtn) retryBtn.hidden = true;
    if (statusText) statusText.textContent = 'Opening TikTok...';
    stallTimer = setTimeout(() => {
      launched = false;
      setOfflineUi('Taking longer than expected. Check your connection and retry.');
    }, 8000);
    setTimeout(() => {
      window.location.replace('https://www.tiktok.com/');
    }, 320);
  }

  function checkOnlineAndRedirect(fromRetry = false) {
    if (launched) return;
    if (navigator.onLine) {
      launch();
      return;
    }
    const stamp = fromRetry ? ' (checked ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) + ')' : '';
    setOfflineUi('No internet connection detected.' + stamp);
    window.addEventListener('online', launch);
  }

  if (retryBtn) {
    retryBtn.addEventListener('click', () => {
      if (launched) return;
      checkOnlineAndRedirect(true);
    });
  }

  checkOnlineAndRedirect(false);
});
