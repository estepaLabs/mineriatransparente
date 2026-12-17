/* Registro de visitas en GoatCounter sin cargar scripts externos.
   Usa la URL de conteo de GoatCounter (la misma que su versión sin JavaScript),
   para que los bloqueadores que filtran gc.zgo.at no impidan contar la visita.
   No usa cookies ni guarda datos en el navegador. */
(function () {
  var ENDPOINT = 'https://mineriatransparente.goatcounter.com/count';

  var host = location.hostname;
  if (location.protocol === 'file:' || host === 'localhost' || host === '127.0.0.1' || host === '') return;
  if (navigator.webdriver) return;

  function contar() {
    var ref = '';
    try {
      if (document.referrer && new URL(document.referrer).hostname !== host) ref = document.referrer;
    } catch (e) {}

    var params = [
      'p=' + encodeURIComponent(location.pathname + location.search),
      't=' + encodeURIComponent(document.title || ''),
      'r=' + encodeURIComponent(ref),
      's=' + encodeURIComponent((screen.width || 0) + ',' + (screen.height || 0) + ',' + (window.devicePixelRatio || 1)),
      'rnd=' + Math.random().toString(36).slice(2)
    ].join('&');

    var img = new Image(1, 1);
    img.referrerPolicy = 'no-referrer-when-downgrade';
    img.src = ENDPOINT + '?' + params;
  }

  if (document.visibilityState === 'prerender') {
    document.addEventListener('visibilitychange', function f() {
      if (document.visibilityState !== 'prerender') {
        document.removeEventListener('visibilitychange', f);
        contar();
      }
    });
  } else {
    contar();
  }
})();
