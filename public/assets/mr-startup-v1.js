/* runs even when the application bundle cannot be downloaded */
(function () {
  'use strict';
  var boot = document.getElementById('mr-boot');
  if (!boot) return;
  var message = document.getElementById('mr-boot-message');
  var counter = document.getElementById('mr-boot-attempt');
  var button = document.getElementById('mr-boot-retry');
  var key = 'masterrunning.startupAttempt';
  var deadlines = [25000, 35000, 50000, 65000];
  var delays = [1200, 3000, 6000];
  var attempt = 1, storage = true, timer = 0, retryTimer = 0, waitingForNetwork = false;
  var lang = new URL(location.href).searchParams.get('lang');
  try { if (!lang) lang = localStorage.getItem('masterrunning.language'); } catch (_) {}
  var english = lang === 'en';
  function text(ru, en) { return english ? en : ru; }
  try {
    attempt = Number(sessionStorage.getItem(key)) || 1;
    if (attempt < 1 || attempt > deadlines.length || attempt % 1) attempt = 1;
    sessionStorage.setItem(key, String(attempt));
  } catch (_) { storage = false; }

  function show(ru, en, number, canRetry) {
    if (!boot.isConnected) return;
    message.textContent = text(ru, en);
    counter.textContent = number ? text('Попытка', 'Attempt') + ' ' + number + ' / ' + deadlines.length : '';
    button.hidden = !canRetry;
    boot.setAttribute('aria-busy', canRetry ? 'false' : 'true');
  }
  function stopTimers() {
    clearTimeout(timer);
    clearTimeout(retryTimer);
    timer = retryTimer = 0;
  }
  function finish() {
    stopTimers();
    window.removeEventListener('error', scriptError, true);
    window.removeEventListener('online', online);
    window.removeEventListener('offline', offline);
    try { sessionStorage.removeItem(key); } catch (_) {}
  }
  function offline() {
    stopTimers();
    waitingForNetwork = true;
    show('Нет подключения к интернету. Ожидаем сеть…', 'No internet connection. Waiting for the network…', 0, true);
  }
  function reload(manual) {
    stopTimers();
    if (!boot.isConnected) return;
    if (navigator.onLine === false) { offline(); return; }
    // If storage is restricted, keep recovery manual instead of reloading forever.
    try { sessionStorage.setItem(key, String(manual ? 1 : attempt + 1)); }
    catch (_) { if (!manual) { unavailable(); return; } }
    location.reload();
  }
  function unavailable() {
    show('Не удалось загрузить приложение', 'Couldn’t load the app', 0, true);
  }
  function failed() {
    if (!boot.isConnected || retryTimer) return;
    if (navigator.onLine === false) { offline(); return; }
    stopTimers();
    if (!storage || attempt >= deadlines.length) { unavailable(); return; }
    show('Повторяем подключение…', 'Reconnecting…', attempt + 1, false);
    retryTimer = setTimeout(function () { reload(false); }, delays[attempt - 1]);
  }
  function scriptError(event) {
    var target = event.target;
    if (target && ((target.tagName === 'SCRIPT' && target.type === 'module') ||
      (target.tagName === 'LINK' && target.rel === 'modulepreload'))) failed();
  }
  function online() {
    if (waitingForNetwork && boot.isConnected) reload(true);
  }
  button.textContent = text('Повторить', 'Try again');
  button.addEventListener('click', function () { reload(true); });
  window.addEventListener('error', scriptError, true);
  window.addEventListener('online', online);
  window.addEventListener('offline', offline);
  window.addEventListener('mr:boot-ready', finish, { once: true });
  if (navigator.onLine === false) offline();
  else {
    show(attempt > 1 ? 'Повторяем подключение…' : 'Открываем MasterRunning…',
      attempt > 1 ? 'Reconnecting…' : 'Opening MasterRunning…', attempt, false);
    timer = setTimeout(failed, deadlines[attempt - 1]);
  }
})();
