/* Contador de visitas en el pie de página, desde GoatCounter.
   Si GoatCounter no responde, no se muestra nada. */
(function () {
  var URL = 'https://mineriatransparente.goatcounter.com/counter/TOTAL.json';

  function mostrar() {
    var pie = document.querySelector('footer') || document.querySelector('.pie');
    if (!pie) return;
    fetch(URL, { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (d) {
        var n = parseInt(String(d.count || '').replace(/[^0-9]/g, ''), 10);
        if (isNaN(n)) return;
        var linea = document.createElement('span');
        linea.className = 'visitas';
        linea.style.display = 'block';
        linea.textContent = 'Visitas al sitio desde el 17 de diciembre de 2026: ' + n.toLocaleString('es-CL');
        pie.appendChild(linea);
      })
      .catch(function () {});
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mostrar);
  else mostrar();
})();
