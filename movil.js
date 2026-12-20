/* Versión de prueba para celular: en pantallas angostas, las listas y tablas largas del caso
   muestran solo los primeros elementos y un botón para ver el resto. En computador no cambia nada.
   Funciona con CSS, así que se mantiene aunque las tablas se vuelvan a dibujar. */
(function () {
  var ANCHO = 640;
  /* [selector del contenedor, selector de los elementos dentro, cuántos se muestran] */
  var BLOQUES = [
    ['table.mp-table[data-source="normales"] > tbody', 'tr', 3],
    ['table.mp-table[data-source="comunicados"] > tbody', 'tr', 3],
    ['table.mp-table[data-source="transparencia"] > tbody', 'tr', 3],
    ['.mp-fase-grid', '.mp-fase-grid > *', 2],
    ['#fuentes ul', 'li', 5],
    ['#card-embalse ul.mp-mlist', 'li', 3],
    ['#metodologia ul.mp-mlist', 'li', 3],
    ['#nr-lista', 'li', 5]
  ];

  var css = document.createElement('style');
  var reglas = '';
  BLOQUES.forEach(function (b, i) {
    reglas += '.mv-corto.mv-b' + i + ' > :nth-child(n+' + (b[2] + 1) + '){display:none !important}';
  });
  css.textContent =
    '.mv-mas{display:none}' +
    '@media (max-width:' + ANCHO + 'px){' + reglas +
    '.mv-mas{display:block;width:100%;margin:8px 0 4px;background:transparent;color:#e8a46a;border:1px solid rgba(232,164,106,.6);border-radius:8px;padding:10px 12px;font:inherit;font-size:.95rem;cursor:pointer;text-align:center}' +
    '.mv-mas[hidden]{display:none!important}' +
    /* Tablas como tarjetas: cada fila es un bloque y cada dato lleva el nombre de su columna. */
    'table.mp-table.mv-tarj, table.mp-table.mv-tarj tbody{display:block;width:100%}' +
    'table.mp-table.mv-tarj thead{display:none}' +
    'table.mp-table.mv-tarj tr{display:block;padding:10px 0;border-bottom:1px solid rgba(255,255,255,.12)}' +
    'table.mp-table.mv-tarj td{display:block;border:0;padding:2px 0;text-align:left!important}' +
    'table.mp-table.mv-tarj td[data-et]::before{content:attr(data-et);display:block;font-size:.78rem;color:#a39a90;margin-top:6px}' +
    'table.mp-table.mv-tarj td:first-child{font-weight:600}' +
    'table.mp-table.mv-tarj td:first-child::before{margin-top:0}' +
    '.mv-mas:focus-visible{outline:2px solid #ece6df;outline-offset:2px}}';
  document.head.appendChild(css);

  function hijos(cont) {
    return [].filter.call(cont.children, function (n) { return n.nodeType === 1; }).length;
  }

  function preparar(cont, i, max) {
    if (cont.__mv) return;
    cont.__mv = true;
    cont.classList.add('mv-b' + i);
    var bt = document.createElement('button');
    bt.type = 'button';
    bt.className = 'mv-mas';
    /* El botón va después de la tabla completa, no dentro del tbody. */
    var ancla = cont.tagName === 'TBODY' ? cont.closest('.mp-table-wrap') || cont.parentNode : cont;
    ancla.parentNode.insertBefore(bt, ancla.nextSibling);
    var abierto = false;
    function texto() {
      var n = hijos(cont), resto = n - max;
      /* Si sobra uno solo, no vale la pena ocultarlo. */
      var corto = !abierto && resto >= 2;
      cont.classList.toggle('mv-corto', corto);
      bt.hidden = resto < 2;
      bt.textContent = abierto ? 'Ver menos' : 'Ver ' + resto + ' más';
    }
    bt.addEventListener('click', function () {
      var cerrar = abierto;
      abierto = !abierto;
      texto();
      if (cerrar) ancla.scrollIntoView({ block: 'start', behavior: 'smooth' });
    });
    new MutationObserver(texto).observe(cont, { childList: true });
    texto();
  }

  /* Pone en cada celda el nombre de su columna, para mostrarlo encima del dato en el celular. */
  function etiquetar(tabla) {
    var th = [].map.call(tabla.querySelectorAll('thead th'), function (n) { return n.textContent.trim(); });
    if (!th.length) return;
    tabla.classList.add('mv-tarj');
    [].forEach.call(tabla.querySelectorAll('tbody tr'), function (tr) {
      [].forEach.call(tr.children, function (td, i) { if (th[i] && !td.hasAttribute('data-et')) td.setAttribute('data-et', th[i]); });
    });
  }

  function aplicar() {
    [].forEach.call(document.querySelectorAll('table.mp-table'), etiquetar);
    BLOQUES.forEach(function (b, i) {
      [].forEach.call(document.querySelectorAll(b[0]), function (cont) { preparar(cont, i, b[2]); });
    });
  }

  /* Las tablas y listas se arman después de cargar los datos: se revisa al inicio y cuando cambia la página. */
  function iniciar() {
    aplicar();
    var pend = null;
    new MutationObserver(function () {
      if (pend) return;
      pend = setTimeout(function () { pend = null; aplicar(); }, 300);
    }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
