/* Sección "Datos relevantes del día" del caso piloto Los Bronces.
   Se arma sola con los archivos de datos: DGA (mapocho.csv), rangos normales,
   mediciones de manganeso, cronología y noticias. */
(function () {
  var B = 'data/los-bronces/';
  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var LIMITE_RIEGO_MN = 0.2; /* mg/L, norma de riego NCh 1333 */
  var PARAMS = [
    { campo: 'Q', nombre: 'Caudal', unidad: 'm³/s', dec: 1 },
    { campo: 'turb', nombre: 'Turbiedad (barro)', unidad: 'NTU', dec: 0 },
    { campo: 'ph', nombre: 'pH (acidez)', unidad: '', dec: 2 },
    { campo: 'ce', nombre: 'Conductividad (sales)', unidad: 'µS/cm', dec: 0 }
  ];

  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function num(v, dec) { return Number(v).toLocaleString('es-CL', { minimumFractionDigits: dec, maximumFractionDigits: dec }); }
  function diaTxt(iso) { var p = String(iso).slice(0, 10).split('-'); return (+p[2]) + ' de ' + MESES[+p[1] - 1]; }
  function hoyChile() {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
    catch (e) { return new Date().toISOString().slice(0, 10); }
  }
  function diaChile(iso) {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso)); }
    catch (e) { return String(iso).slice(0, 10); }
  }
  function horaChile(iso) {
    try { return new Date(iso).toLocaleTimeString('es-CL', { timeZone: 'America/Santiago', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); }
    catch (e) { return ''; }
  }

  /* Lector de CSV con comillas. */
  function csv(texto) {
    var filas = [], fila = [], campo = '', comillas = false;
    for (var i = 0; i < texto.length; i++) {
      var c = texto[i];
      if (comillas) {
        if (c === '"') { if (texto[i + 1] === '"') { campo += '"'; i++; } else comillas = false; }
        else campo += c;
      } else if (c === '"') comillas = true;
      else if (c === ',') { fila.push(campo); campo = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && texto[i + 1] === '\n') i++;
        fila.push(campo); campo = '';
        if (fila.length > 1 || fila[0] !== '') filas.push(fila);
        fila = [];
      } else campo += c;
    }
    if (campo !== '' || fila.length) { fila.push(campo); filas.push(fila); }
    var cab = filas.shift() || [];
    return filas.map(function (f) { var o = {}; cab.forEach(function (k, j) { o[k] = f[j] == null ? '' : f[j]; }); return o; });
  }
  function cargar(n) {
    return fetch(n, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error(n);
      return /\.json$/.test(n) ? r.json() : r.text().then(csv);
    }).catch(function () { return null; });
  }

  function tarjeta(titulo, sub) {
    var c = el('div', 'mp-card dd-card');
    c.appendChild(el('h3', null, titulo));
    if (sub) c.appendChild(el('p', 'mp-sub', sub));
    return c;
  }
  function enlace(texto, url) {
    if (!/^https?:\/\//.test(url || '')) return document.createTextNode(texto);
    var a = el('a', null, texto); a.href = url; a.target = '_blank'; a.rel = 'noopener'; return a;
  }

  /* 1. El río según la DGA: último dato, comparado con lo normal y con 24 horas antes. */
  function rio(filas, normales) {
    var c = tarjeta('El río ahora, según la DGA');
    if (!filas || !filas.length) { c.appendChild(el('p', 'mp-sub', 'No se pudieron cargar los datos de la estación.')); return c; }
    var ult = filas[filas.length - 1];
    var t = ult.fecha.replace(' ', 'T');
    var antes = null, lim = new Date(new Date(t).getTime() - 24 * 3600e3);
    for (var i = filas.length - 1; i >= 0; i--) { if (new Date(filas[i].fecha.replace(' ', 'T')) <= lim) { antes = filas[i]; break; } }
    c.querySelector('h3').insertAdjacentElement('afterend', el('p', 'mp-sub',
      'Estación Río Mapocho en Los Almendros. Último dato: ' + diaTxt(t) + ' a las ' + ult.fecha.slice(11, 16) + '. Se actualiza a mano una vez al día, en la mañana.'));
    var norm = {}; (normales || []).forEach(function (n) { if (n.campo) norm[n.campo] = n; });
    var ul = el('ul', 'dd-lista');
    PARAMS.forEach(function (p) {
      var v = parseFloat(ult[p.campo]);
      if (isNaN(v)) return;
      var li = el('li');
      var izq = el('span', 'dd-nom', p.nombre);
      var val = el('span', 'dd-val mp-num', num(v, p.dec) + (p.unidad ? ' ' + p.unidad : ''));
      li.appendChild(izq); li.appendChild(val);
      var notas = [];
      var n = norm[p.campo], est = null;
      if (n && n.min !== '' && n.max !== '') {
        var mi = parseFloat(n.min), ma = parseFloat(n.max);
        var rango = ' (normal: ' + num(mi, p.dec) + ' a ' + num(ma, p.dec) + ')';
        /* Fuera del rango por menos de 5 %: se marca como leve, para no alarmar por diferencias mínimas. */
        var leve = (v > ma && v - ma < 0.05 * ma) || (v < mi && mi - v < 0.05 * mi);
        if (v > ma) est = leve ? ['dd-bajo', 'levemente sobre lo normal' + rango] : ['dd-alto', 'sobre lo normal' + rango];
        else if (v < mi) est = leve ? ['dd-bajo', 'levemente bajo lo normal' + rango] : ['dd-alto', 'bajo lo normal' + rango];
        else est = ['dd-ok', 'dentro de lo normal'];
      }
      if (antes && !isNaN(parseFloat(antes[p.campo]))) {
        var d = v - parseFloat(antes[p.campo]);
        var rel = Math.abs(d) / Math.max(Math.abs(parseFloat(antes[p.campo])), 1e-9);
        notas.push(rel < 0.02 ? 'casi igual que hace 24 horas' : (d > 0 ? 'sube ' : 'baja ') + num(Math.abs(d), p.dec) + ' en 24 horas');
      }
      var det = el('span', 'dd-det');
      if (est) { var s = el('span', est[0], est[1]); det.appendChild(s); if (notas.length) det.appendChild(document.createTextNode(', ')); }
      det.appendChild(document.createTextNode(notas.join(', ')));
      li.appendChild(det);
      ul.appendChild(li);
    });
    c.appendChild(ul);
    c.appendChild(el('p', 'mp-sub', 'La DGA no mide manganeso en esta estación. Sus datos en línea son preliminares hasta que los valida.'));
    return c;
  }

  /* 2. Últimas mediciones de manganeso publicadas (todas las del día más reciente). */
  function manganeso(meds) {
    var lista = (meds || []).filter(function (m) { return m.fecha && /manganeso/i.test(m.parametro) && !isNaN(parseFloat(m.valor)); });
    var ultima = lista.map(function (m) { return m.fecha; }).sort().pop();
    var del = lista.filter(function (m) { return m.fecha === ultima; })
      .sort(function (a, b) { return parseFloat(b.valor) - parseFloat(a.valor); });
    var c = tarjeta('Últimas mediciones de manganeso', ultima ? 'Las más recientes publicadas, del ' + diaTxt(ultima) + '. El máximo para riego es ' + num(LIMITE_RIEGO_MN, 1) + ' mg/L.' : null);
    if (!del.length) { c.appendChild(el('p', 'mp-sub', 'Sin mediciones publicadas.')); return c; }
    var ul = el('ul', 'dd-lista');
    del.forEach(function (m) {
      var v = parseFloat(m.valor);
      var li = el('li');
      li.appendChild(el('span', 'dd-nom', m.lugar + (m.hora ? ', ' + m.hora : '')));
      li.appendChild(el('span', 'dd-val mp-num', num(v, 2) + ' ' + (m.unidad || 'mg/L')));
      var det = el('span', 'dd-det');
      det.appendChild(el('span', v > LIMITE_RIEGO_MN ? 'dd-alto' : 'dd-ok', num(v / LIMITE_RIEGO_MN, 0) + ' veces el máximo para riego'));
      det.appendChild(document.createTextNode('. Medido por ' + m.quien + ', fuente: '));
      det.appendChild(enlace(m.fuente, m.url));
      li.appendChild(det);
      ul.appendChild(li);
    });
    c.appendChild(ul);
    c.appendChild(el('p', 'mp-sub', 'Nadie publica estas mediciones todos los días: vienen de la SMA, Aguas Andinas, la empresa y otras fuentes, según se conocen.'));
    return c;
  }

  /* 3. Hechos del día según la cronología. */
  function hechos(crono, hoy) {
    var fechas = (crono || []).map(function (h) { return h.fecha; }).filter(Boolean).sort();
    var ultima = fechas[fechas.length - 1];
    var titulo = ultima === hoy ? 'Hechos de hoy' : 'Últimos hechos registrados';
    var c = tarjeta(titulo, ultima ? (ultima === hoy ? diaTxt(ultima) : 'Del ' + diaTxt(ultima) + '. Todavía no hay hechos de hoy en la cronología.') : null);
    var ul = el('ul', 'dd-hechos');
    (crono || []).filter(function (h) { return h.fecha === ultima; }).forEach(function (h) {
      var li = el('li');
      li.appendChild(el('span', 'dd-actor', h.actor + (h.hora ? ', ' + h.hora : '')));
      li.appendChild(document.createTextNode(h.hecho + ' '));
      if (h.url) { var a = enlace('(' + h.fuente + ')', h.url); a.className = 'dd-fuente'; li.appendChild(a); }
      ul.appendChild(li);
    });
    if (!ul.children.length) c.appendChild(el('p', 'mp-sub', 'Sin hechos registrados.'));
    c.appendChild(ul);
    return c;
  }

  /* 4. Noticias de hoy. */
  function noticias(d, hoy) {
    var vistos = {};
    var lista = ((d && d.noticias) || []).filter(function (n) { return n.fecha && (n.faenas || []).indexOf('los-bronces') >= 0 && diaChile(n.fecha) === hoy; })
      .sort(function (a, b) { return String(b.fecha).localeCompare(String(a.fecha)); })
      .filter(function (n) { var k = n.grupo || n.id; if (vistos[k]) return false; vistos[k] = 1; return true; });
    var c = tarjeta('Noticias de hoy', lista.length === 1 ? '1 noticia sobre Los Bronces.' : lista.length + ' noticias sobre Los Bronces.');
    var ul = el('ul', 'nr-lista');
    lista.slice(0, 6).forEach(function (n) {
      var li = el('li');
      li.appendChild(enlace(n.titulo, n.enlace));
      li.appendChild(el('span', 'nr-meta', String(n.medio || '').replace(/\s*\|\s*$/, '') + ' · ' + horaChile(n.fecha)));
      ul.appendChild(li);
    });
    if (lista.length) c.appendChild(ul);
    else c.appendChild(el('p', 'mp-sub', 'Todavía no hay noticias de hoy. Se buscan automáticamente cada hora.'));
    if (lista.length > 6) { var p = el('p', 'mp-sub'); var a = el('a', null, 'Ver las ' + lista.length + ' noticias de hoy'); a.href = '#noticias-recientes'; p.appendChild(a); c.appendChild(p); }
    return c;
  }

  function armar() {
    var cont = document.getElementById('dd-contenido');
    if (!cont) return;
    var css = el('style');
    css.textContent =
      '.dd-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--cds-gap-md,14px)}' +
      '.dd-card p{margin:0 0 8px}' +
      '.dd-lista,.dd-hechos{list-style:none;margin:0 0 8px;padding:0}' +
      '.dd-lista li{display:grid;grid-template-columns:1fr auto;column-gap:10px;padding:8px 0;border-bottom:1px solid var(--color-border-line,rgba(255,255,255,.1))}' +
      '.dd-nom{color:var(--color-fg-muted,#a39a90)}' +
      '.dd-val{text-align:right;font-variant-numeric:tabular-nums}' +
      '.dd-det{grid-column:1/-1;font-size:var(--cds-font-size-caption,.82rem);color:var(--color-fg-muted,#a39a90)}' +
      '#dd-fecha{display:block;margin:2px 0 0}.dd-ok{color:var(--color-ok,#7fb77e)}.dd-alto{color:var(--color-bad,#ec8467)}.dd-bajo{color:var(--color-warn,#e0b04f)}' +
      '.dd-big{margin:4px 0 6px}' +
      '.dd-hechos li{font-size:.94rem;padding:8px 0;border-bottom:1px solid var(--color-border-line,rgba(255,255,255,.1));line-height:1.45}' +
      '.dd-actor{display:block;font-size:var(--cds-font-size-caption,.82rem);color:#e8a46a}' +
      '.dd-fuente{font-size:var(--cds-font-size-caption,.82rem)}' +
      '@media (max-width:640px){.dd-grid{grid-template-columns:1fr}}';
    document.head.appendChild(css);

    var hoy = hoyChile();
    var tit = document.getElementById('dd-fecha');
    if (tit) tit.textContent = diaTxt(hoy) + ' de ' + hoy.slice(0, 4);

    Promise.all([
      cargar(B + 'mapocho.csv'), cargar(B + 'normales.csv'), cargar(B + 'mediciones.csv'),
      cargar(B + 'cronologia.csv'), cargar('data/noticias.json')
    ]).then(function (r) {
      cont.replaceChildren();
      var grid = el('div', 'dd-grid');
      grid.appendChild(rio(r[0], r[1]));
      grid.appendChild(manganeso(r[2]));
      grid.appendChild(noticias(r[4], hoy));
      grid.appendChild(hechos(r[3], hoy));
      cont.appendChild(grid);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', armar);
  else armar();
})();
