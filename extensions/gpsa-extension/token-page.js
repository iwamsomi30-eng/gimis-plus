// Local token page: the GIMIS button opens the real GIMIS site, where issuing works as before.
(() => {
  const root = document.getElementById('gpsa-host').shadowRoot;
  const css = document.createElement('style');
  css.textContent = '#wsFuel,#wsVeh,#wsBin,.wsep{display:none!important}';   // these need GIMIS
  root.appendChild(css);
  root.getElementById('door').onclick = () => chrome.storage.local.set({gpsaView: 'gimis', gpsaIn: false, gpsaWantLogin: Date.now()}, () => location.assign('https://gimis.gpsa.go.tz/login'));
})();
