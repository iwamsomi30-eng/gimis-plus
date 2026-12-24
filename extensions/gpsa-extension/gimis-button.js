// gimis-button.js - kitufe cha "GIMIS Login" juu ya kurasa za Record Management.
(() => {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = 'GIMIS Login';
  b.title = 'Open GIMIS to log in';
  b.style.cssText = 'border:0;border-radius:999px;padding:10px 20px;margin:0 0 0 auto;background:#2563eb;color:#fff;font-weight:700;cursor:pointer;white-space:nowrap';
  b.onclick = () => chrome.storage.local.set({ gpsaView: 'gimis', gpsaIn: false, gpsaWantLogin: Date.now() },
    () => location.assign('https://gimis.gpsa.go.tz/login'));
  const top = document.querySelector('header.top');
  if (top) { b.style.marginRight = '12px'; top.insertBefore(b, top.querySelector('time')); }
  else { b.style.cssText += ';position:fixed;top:10px;right:12px;z-index:10'; document.body.append(b); }
})();
