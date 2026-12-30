/* Sección "Datos relevantes del día" del caso piloto Los Bronces.
   Se arma sola con los archivos de datos: DGA (mapocho.csv), lo habitual del río y la norma (normales.csv),
   mediciones de manganeso, cronología y noticias. */
(function () {
  var B = 'data/los-bronces/';
  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var LIMITE_RIEGO_MN = 0.2; /* mg/L, norma de riego NCh 1333 */
  var PARAMS = [
    { campo: 'Q', nombre: 'Caudal', unidad: 'm³/s', dec: 1 },
    { campo: 'turb', nombre: 'Turbiedad', unidad: 'NTU', dec: 0 },
    { campo: 'ph', nombre: 'pH (acidez)', unidad: '', dec: 2 },
    { campo: 'ce', nombre: 'Conductividad (sales)', unidad: 'µS/cm', dec: 0 }
  ];

  /* Dos referencias distintas, siempre con el mismo nombre en toda la página:
     "habitual del río" (min y max de normales.csv: lo que el río suele marcar en Los Almendros) y
     "norma" (norma_min y norma_max: lo que permite la norma secundaria del Mapocho alto).
     Verde: dentro de lo habitual. Amarillo: distinto de lo habitual, pero dentro de la norma
     (o sin norma). Rojo: fuera de la norma. En turbiedad y conductividad, un valor bajo lo habitual
     no es una alerta y se muestra sin color. */
  var COLORES = { ok: '#7fb77e', dist: '#e0b04f', fuera: '#ec8467' };
  function nf(x) { var v = parseFloat(x); return isNaN(v) ? null : v; }
  function clasificar(v, n, campo, dec) {
    if (!n || campo === 'Q') return null;
    var mi = nf(n.min), ma = nf(n.max), nmi = nf(n.norma_min), nma = nf(n.norma_max);
    dec = Math.min(dec, 1); /* Los rangos se escriben con un decimal como máximo (7,2 a 7,5). */
    var hab = mi != null && ma != null ? ' (habitual: ' + num(mi, dec) + ' a ' + num(ma, dec) + ')' : '';
    var nor = nmi != null && nma != null ? 'la norma (' + num(nmi, dec) + ' a ' + num(nma, dec) + ')' :
      nma != null ? 'la norma (hasta ' + num(nma, dec) + ')' : nmi != null ? 'la norma (desde ' + num(nmi, dec) + ')' : '';
    if ((nmi != null && v < nmi) || (nma != null && v > nma)) return { c: 'fuera', cls: 'dd-alto', txt: 'fuera de ' + nor + hab };
    if (mi == null || ma == null) return null;
    if (v >= mi && v <= ma) return { c: 'ok', cls: 'dd-ok', txt: 'dentro de lo habitual del río' };
    if (v < mi && (campo === 'turb' || campo === 'ce')) return { c: 'neutro', cls: 'dd-neutro', txt: 'bajo lo habitual del río' + hab };
    return { c: 'dist', cls: 'dd-bajo', txt: (v > ma ? 'sobre' : 'bajo') + ' lo habitual del río' + hab + (nor ? ', dentro de ' + nor : '; no tiene norma') };
  }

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

  /* 1. El río según la DGA: último dato, comparado con lo habitual del río, con la norma y con 24 horas antes. */
  function rio(filas, normales) {
    var c = tarjeta('Estado actual del río según la DGA');
    if (!filas || !filas.length) { c.appendChild(el('p', 'mp-sub', 'No se pudieron cargar los datos de la estación.')); return c; }
    var ult = filas[filas.length - 1];
    var t = ult.fecha.replace(' ', 'T');
    var antes = null, lim = new Date(new Date(t).getTime() - 24 * 3600e3);
    for (var i = filas.length - 1; i >= 0; i--) { if (new Date(filas[i].fecha.replace(' ', 'T')) <= lim) { antes = filas[i]; break; } }
    c.querySelector('h3').insertAdjacentElement('afterend', el('p', 'mp-sub',
      'Estación Río Mapocho en Los Almendros. Último dato: ' + diaTxt(t) + ' a las ' + ult.fecha.slice(11, 16) + '. Se actualiza manualmente, por lo general una vez al día en la mañana y más veces en días con novedades.'));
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
      var est = null;
      /* El caudal cambia con la temporada y la DGA revisó la serie de diciembre: no se compara con lo habitual ni tiene norma. */
      if (p.campo === 'Q') notas.push('la DGA revisó el caudal de diciembre; no se compara con lo habitual del río');
      else { var k = clasificar(v, norm[p.campo], p.campo, p.dec); if (k) est = [k.cls, k.txt]; }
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
    var dl = el('p', 'mp-sub'); var a = el('a', null, 'Descargar todas las mediciones en Excel');
    a.href = 'data/los-bronces/dga/datos_dga_mapocho.xlsx'; a.setAttribute('download', ''); dl.appendChild(a);
    dl.appendChild(document.createTextNode('. Licencia '));
    var lic = el('a', null, 'CC BY 4.0'); lic.href = 'https://creativecommons.org/licenses/by/4.0/deed.es'; lic.rel = 'license noopener'; dl.appendChild(lic);
    dl.appendChild(document.createTextNode(': cita "Minería Transparente, con datos de la DGA".')); c.appendChild(dl);
    /* Botones: pH y conductividad en 24 o 48 horas, y el gráfico interactivo con todos los datos. */
    var bts = el('div', 'dd-botones');
    [24, 48].forEach(function (hh) {
      var bt = el('button', 'dd-boton', 'Ver pH y conductividad de las últimas ' + hh + ' horas');
      bt.type = 'button';
      bt.addEventListener('click', function () { modal24(filas, norm, hh); });
      bts.appendChild(bt);
    });
    /* Botón al gráfico interactivo (rio-mapocho-datos.html): apagado por ahora. */
    c.insertBefore(bts, ul.nextSibling);
    return c;
  }

  /* 1a. Ventana con dos gráficos de las últimas 24 horas (pH y conductividad), con lo habitual del río y la norma. */
  var SVGNS = 'http://www.w3.org/2000/svg';
  function sv(tag, at, txt) {
    var e = document.createElementNS(SVGNS, tag);
    for (var k in at) e.setAttribute(k, at[k]);
    if (txt != null) e.textContent = txt;
    return e;
  }
  function grafico24(datos, campo, cfg, normal, hh) {
    hh = hh || 24;
    var W = Math.max(300, Math.min(640, (window.innerWidth || 640) - 80)), H = W < 480 ? 190 : 220, m = { t: 14, r: 12, b: 28, l: W < 480 ? 40 : 48 };
    var pts = datos.map(function (f) { return { t: new Date(f.fecha.replace(' ', 'T')), v: parseFloat(f[campo]) }; })
      .filter(function (p) { return !isNaN(p.v) && !isNaN(p.t); });
    var caja = el('div', 'dd-g24');
    caja.appendChild(el('h3', null, cfg.titulo));
    if (!pts.length) { caja.appendChild(el('p', 'mp-sub', 'Sin datos en las últimas ' + hh + ' horas.')); return caja; }
    var mi = normal ? parseFloat(normal.min) : NaN, ma = normal ? parseFloat(normal.max) : NaN;
    var nmi = normal ? nf(normal.norma_min) : null, nma = normal ? nf(normal.norma_max) : null;
    var vals = pts.map(function (p) { return p.v; });
    /* La escala incluye lo habitual y los límites de la norma, para que se vea a qué distancia está cada medición. */
    var refs = [mi, ma, nmi, nma].filter(function (r) { return r != null && !isNaN(r); });
    var y0 = Math.min.apply(null, vals.concat(refs)), y1 = Math.max.apply(null, vals.concat(refs));
    if (cfg.cero) y0 = 0;
    var pad = (y1 - y0) * 0.08 || 1; y1 += pad; if (!cfg.cero) y0 -= pad;
    var t0 = pts[0].t.getTime(), t1 = pts[pts.length - 1].t.getTime(); if (t1 === t0) t1 = t0 + 36e5;
    function x(t) { return m.l + (t - t0) / (t1 - t0) * (W - m.l - m.r); }
    function y(v) { return H - m.b - (v - y0) / (y1 - y0) * (H - m.t - m.b); }
    var svg = sv('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': cfg.aria, class: 'dd-g24-svg' });
    if (!isNaN(mi) && !isNaN(ma)) {
      svg.appendChild(sv('rect', { x: m.l, y: y(ma), width: W - m.l - m.r, height: Math.max(0, y(mi) - y(ma)), fill: 'var(--color-ok,#7fb77e)', 'fill-opacity': .14 }));
    }
    var paso = (y1 - y0) / 4;
    var mag = Math.pow(10, Math.floor(Math.log10(paso))); paso = Math.ceil(paso / mag) * mag;
    for (var v = Math.ceil(y0 / paso) * paso; v <= y1; v += paso) {
      svg.appendChild(sv('line', { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v), stroke: 'rgba(255,255,255,.07)' }));
      svg.appendChild(sv('text', { x: m.l - 6, y: y(v) + 4, 'text-anchor': 'end', class: 'dd-g24-ax' }, num(v, cfg.decEje)));
    }
    var h = new Date(t0); h.setMinutes(0, 0, 0);
    while (h.getTime() <= t1) {
      if (h.getTime() >= t0 && h.getHours() % (hh > 24 ? 8 : 4) === 0) {
        var xx = x(h.getTime());
        var etq = hh > 24 && h.getHours() === 0 ? h.getDate() + ' ' + MESES[h.getMonth()].slice(0, 3) : (h.getHours() < 10 ? '0' : '') + h.getHours() + ':00';
        svg.appendChild(sv('line', { x1: xx, x2: xx, y1: m.t, y2: H - m.b, stroke: 'rgba(255,255,255,.05)' }));
        svg.appendChild(sv('text', { x: xx, y: H - 8, 'text-anchor': 'middle', class: 'dd-g24-ax' }, etq));
      }
      h = new Date(h.getTime() + 36e5);
    }
    svg.appendChild(sv('line', { x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b, stroke: 'rgba(255,255,255,.28)' }));
    [nmi, nma].forEach(function (r) {
      if (r == null) return;
      svg.appendChild(sv('line', { x1: m.l, x2: W - m.r, y1: y(r), y2: y(r), stroke: '#ec8467', 'stroke-opacity': .7, 'stroke-dasharray': '5 4' }));
      svg.appendChild(sv('text', { x: W - m.r - 2, y: y(r) - 4, 'text-anchor': 'end', class: 'dd-g24-ax' }, 'Norma ' + num(r, cfg.decEje)));
    });
    var d = pts.map(function (p, i) { return (i ? 'L' : 'M') + x(p.t.getTime()).toFixed(1) + ',' + y(p.v).toFixed(1); }).join('');
    svg.appendChild(sv('path', { d: d, fill: 'none', stroke: '#b5aba1', 'stroke-width': 1.6, 'stroke-linejoin': 'round' }));
    pts.forEach(function (p) {
      /* Mismos colores que la tarjeta del río: verde habitual, amarillo distinto de lo habitual dentro de la norma, rojo fuera de la norma. */
      var k = clasificar(p.v, normal, campo, cfg.dec);
      var col = !k || k.c === 'ok' || k.c === 'neutro' ? COLORES.ok : COLORES[k.c];
      var cc = sv('circle', { cx: x(p.t.getTime()), cy: y(p.v), r: (col === COLORES.fuera ? 3.2 : 2.6) * (hh > 24 ? 0.8 : 1), fill: col });
      cc.appendChild(sv('title', {}, diaTxt(p.t.getFullYear() + '-' + (p.t.getMonth() + 1) + '-' + p.t.getDate()) + ', ' + p.t.toTimeString().slice(0, 5) + ': ' + num(p.v, cfg.dec) + (cfg.unidad ? ' ' + cfg.unidad : '')));
      svg.appendChild(cc);
    });
    caja.appendChild(svg);
    var ult = pts[pts.length - 1];
    var ext = cfg.peorEsMin ? Math.min.apply(null, vals) : Math.max.apply(null, vals);
    var pe = pts.filter(function (p) { return p.v === ext; })[0];
    var cuando = function (t) { return (hh > 24 ? 'el ' + diaTxt(t.getFullYear() + '-' + (t.getMonth() + 1) + '-' + t.getDate()) + ' ' : '') + 'a las ' + t.toTimeString().slice(0, 5); };
    caja.appendChild(el('p', 'mp-sub', 'Último dato: ' + num(ult.v, cfg.dec) + (cfg.unidad ? ' ' + cfg.unidad : '') + ' ' + cuando(ult.t) +
      '. ' + (cfg.peorEsMin ? 'Mínimo' : 'Máximo') + ' en estas ' + hh + ' horas: ' + num(pe.v, cfg.dec) + (cfg.unidad ? ' ' + cfg.unidad : '') + ' ' + cuando(pe.t) +
      '. ' + (normal ? 'La franja verde es lo habitual del río: ' + normal.normal.charAt(0).toLowerCase() + normal.normal.slice(1) + '.' : '') +
      (nmi != null && nma != null ? ' Las líneas rojas punteadas son los límites de la norma secundaria: ' + num(nmi, cfg.decEje) + ' a ' + num(nma, cfg.decEje) + '.' :
        nma != null ? ' La línea roja punteada es el máximo de la norma secundaria: ' + num(nma, cfg.decEje) + (cfg.unidad ? ' ' + cfg.unidad : '') + '.' : '')));
    return caja;
  }
  function descargar(blob, nombre) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }

  /* Botones para compartir el gráfico de 24 horas. El texto solo informa el último dato y la fuente. */
  function compartir24(dlg, datos, ult, hh) {
    hh = hh || 24;
    var url = location.origin + location.pathname + '#datos-dia';
    var fv = function (c, dec) { for (var i = datos.length - 1; i >= 0; i--) { var v = parseFloat(datos[i][c]); if (!isNaN(v)) return num(v, dec); } return 's/d'; };
    var texto = 'Río Mapocho en Los Almendros, ' + diaTxt(ult.fecha) + ' a las ' + ult.fecha.slice(11, 16) + ': pH ' + fv('ph', 2) +
      ' y conductividad ' + fv('ce', 0) + ' µS/cm (datos preliminares de la DGA).';
    var caja = el('div', 'dd-compartir');
    caja.appendChild(el('span', 'dd-comp-t', 'Compartir:'));
    function boton(nombre, href) {
      var a = el('a', 'dd-comp-b', nombre); a.href = href; a.target = '_blank'; a.rel = 'noopener';
      caja.appendChild(a);
    }
    var t = encodeURIComponent(texto), u = encodeURIComponent(url);
    if (navigator.share) {
      var nb = el('button', 'dd-comp-b', 'Compartir…'); nb.type = 'button';
      nb.addEventListener('click', function () {
        imagen24(dlg, ult, null, hh).then(function (blob) {
          var f = blob && window.File ? new File([blob], 'rio-mapocho-' + hh + '-horas.png', { type: 'image/png' }) : null;
          var d = { title: 'El río en las últimas ' + hh + ' horas', text: texto, url: url };
          if (f && navigator.canShare && navigator.canShare({ files: [f] })) d.files = [f];
          return navigator.share(d);
        }).catch(function () {});
      });
      caja.appendChild(nb);
    }
    boton('WhatsApp', 'https://wa.me/?text=' + encodeURIComponent(texto + ' ' + url));
    boton('X', 'https://twitter.com/intent/tweet?text=' + t + '&url=' + u);
    boton('Facebook', 'https://www.facebook.com/sharer/sharer.php?u=' + u);
    boton('LinkedIn', 'https://www.linkedin.com/sharing/share-offsite/?url=' + u);
    /* Instagram no permite publicar desde la web: en el teléfono se comparte la imagen vertical
       (se elige Instagram y luego "Historia"); en el computador se descarga para subirla después. */
    var ig = el('button', 'dd-comp-b', 'Instagram (historia)'); ig.type = 'button';
    ig.addEventListener('click', function () {
      imagen24(dlg, ult, 'historia', hh).then(function (blob) {
        if (!blob) return;
        var nombre = 'rio-mapocho-historia-' + ult.fecha.slice(0, 10) + '.png';
        var f = window.File ? new File([blob], nombre, { type: 'image/png' }) : null;
        if (f && navigator.share && navigator.canShare && navigator.canShare({ files: [f] })) {
          return navigator.share({ files: [f] }).catch(function () {});
        }
        descargar(blob, nombre);
        ayuda.textContent = 'Se descargó la imagen en formato de historia. Para publicarla, súbala a una historia de Instagram desde el teléfono.';
      });
    });
    caja.appendChild(ig);
    var cp = el('button', 'dd-comp-b', 'Copiar enlace'); cp.type = 'button';
    cp.addEventListener('click', function () {
      var ok = function () { cp.textContent = 'Enlace copiado'; setTimeout(function () { cp.textContent = 'Copiar enlace'; }, 2000); };
      if (navigator.clipboard) navigator.clipboard.writeText(texto + ' ' + url).then(ok, function () {}); else { window.prompt('Copie el enlace:', url); }
    });
    caja.appendChild(cp);
    var im = el('button', 'dd-comp-b', 'Descargar imagen'); im.type = 'button';
    im.addEventListener('click', function () {
      imagen24(dlg, ult, null, hh).then(function (blob) { if (blob) descargar(blob, 'rio-mapocho-' + hh + '-horas-' + ult.fecha.slice(0, 10) + '.png'); });
    });
    caja.appendChild(im);
    var ayuda = el('p', 'mp-sub dd-comp-ayuda', '');
    var cont = el('div'); cont.appendChild(caja); cont.appendChild(ayuda);
    return cont;
  }

  /* Imagen PNG con los dos gráficos, el título, la fuente y la fecha, para redes sociales. */
  /* formato 'historia': vertical 1080 x 1920 para historias de Instagram. */
  function imagen24(dlg, ult, formato, hh) {
    hh = hh || 24;
    var historia = formato === 'historia';
    var svgs = [].slice.call(dlg.querySelectorAll('svg.dd-g24-svg'));
    var titulos = [].slice.call(dlg.querySelectorAll('.dd-g24 h3')).map(function (h) { return h.textContent; });
    var esc = 2, W = historia ? 540 : 720, pad = historia ? 32 : 28, cab = historia ? 196 : 128, pie = historia ? 90 : 56;
    var dims = svgs.map(function (sg) { var vb = sg.getAttribute('viewBox').split(' ').map(Number); return { w: vb[2], h: vb[3] }; });
    var contenido = dims.reduce(function (a, d) { return a + 34 + d.h * ((W - 2 * pad) / d.w) + 10; }, 0);
    var alto = historia ? 960 : cab + pie + contenido;
    var arriba = historia ? Math.max(cab, (alto - contenido) / 2) : cab;
    var cv = document.createElement('canvas'); cv.width = W * esc; cv.height = alto * esc;
    var cx = cv.getContext('2d'); cx.scale(esc, esc);
    cx.fillStyle = '#1f1a16'; cx.fillRect(0, 0, W, alto);
    cx.fillStyle = '#ece6df'; cx.font = '600 ' + (historia ? 28 : 22) + 'px system-ui, sans-serif'; cx.fillText('El río en las últimas ' + hh + ' horas', pad, historia ? 84 : 40);
    cx.fillStyle = '#a39a90'; cx.font = (historia ? 15 : 14) + 'px system-ui, sans-serif';
    if (historia) {
      cx.fillText('Río Mapocho en Los Almendros (DGA)', pad, 112);
      cx.fillText('Hasta el ' + diaTxt(ult.fecha) + ' a las ' + ult.fecha.slice(11, 16) + '.', pad, 134);
    } else cx.fillText('Río Mapocho en Los Almendros (DGA), hasta el ' + diaTxt(ult.fecha) + ' a las ' + ult.fecha.slice(11, 16) + '.', pad, 64);
    /* Leyenda: la franja verde es lo habitual del río, las líneas rojas la norma; los puntos indican dónde queda cada medición. */
    function leyenda(x0, y0) {
      cx.font = '13px system-ui, sans-serif';
      cx.fillStyle = 'rgba(127,183,126,.35)'; cx.fillRect(x0, y0 - 10, 22, 12);
      cx.fillStyle = '#a39a90'; cx.fillText('Franja verde: habitual del río. Línea roja: límite de la norma', x0 + 30, y0);
      var xs = x0, yp = y0 + 22;
      [[COLORES.ok, 'habitual'], [COLORES.dist, 'distinto, dentro de la norma'], [COLORES.fuera, 'fuera de la norma']].forEach(function (c) {
        cx.fillStyle = c[0]; cx.beginPath(); cx.arc(xs + 5, yp - 4, 4, 0, 2 * Math.PI); cx.fill();
        cx.fillStyle = '#a39a90'; cx.fillText(c[1], xs + 14, yp); xs += 14 + cx.measureText(c[1]).width + 18;
      });
    }
    leyenda(pad, historia ? 162 : 92);
    var cargas = svgs.map(function (sg) {
      var c = sg.cloneNode(true);
      c.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      [].slice.call(c.querySelectorAll('[fill^="var("]')).forEach(function (n) { n.setAttribute('fill', '#7fb77e'); });
      [].slice.call(c.querySelectorAll('text')).forEach(function (n) { n.setAttribute('fill', '#a39a90'); n.setAttribute('font-size', '11'); n.setAttribute('font-family', 'system-ui, sans-serif'); });
      [].slice.call(c.querySelectorAll('title')).forEach(function (n) { n.remove(); });
      var img = new Image();
      return new Promise(function (ok) {
        img.onload = function () { ok(img); }; img.onerror = function () { ok(null); };
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(c));
      });
    });
    return Promise.all(cargas).then(function (imgs) {
      var yy = arriba;
      imgs.forEach(function (img, i) {
        var d = dims[i], w = W - 2 * pad, h = d.h * (w / d.w);
        cx.fillStyle = '#ece6df'; cx.font = '600 16px system-ui, sans-serif'; cx.fillText(titulos[i] || '', pad, yy + 20);
        if (img) cx.drawImage(img, pad, yy + 30, w, h);
        yy += 34 + h + 10;
      });
      cx.fillStyle = '#a39a90'; cx.font = '13px system-ui, sans-serif';
      if (historia) {
        cx.fillText('Fuente: DGA, Sistema Hidrométrico en Línea (datos preliminares).', pad, alto - 76);
        cx.fillText('La estación no mide metales.', pad, alto - 58);
        cx.fillStyle = '#e8a46a'; cx.font = '600 16px system-ui, sans-serif'; cx.fillText('mineriatransparente.cl', pad, alto - 30);
      } else {
        cx.fillText('Fuente: DGA, Sistema Hidrométrico en Línea (datos preliminares). La estación no mide metales.', pad, alto - 30);
        cx.fillStyle = '#e8a46a'; cx.fillText('mineriatransparente.cl', pad, alto - 12);
      }
      return new Promise(function (ok) { cv.toBlob(ok, 'image/png'); });
    }).catch(function () { return null; });
  }

  function modal24(filas, norm, hh) {
    hh = hh || 24;
    var ult = filas[filas.length - 1];
    var fin = new Date(ult.fecha.replace(' ', 'T')).getTime(), ini = fin - hh * 36e5;
    var datos = filas.filter(function (f) { var t = new Date(f.fecha.replace(' ', 'T')).getTime(); return t >= ini && t <= fin; });
    var dlg = el('dialog', 'dd-modal');
    dlg.setAttribute('aria-labelledby', 'dd-modal-tit');
    var cab = el('div', 'dd-modal-cab');
    var tit = el('h2', null, 'El río en las últimas ' + hh + ' horas'); tit.id = 'dd-modal-tit';
    var x = el('button', 'dd-modal-x', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Cerrar');
    cab.appendChild(tit); cab.appendChild(x); dlg.appendChild(cab);
    dlg.appendChild(el('p', 'mp-sub', 'Estación Río Mapocho en Los Almendros (DGA), una medición cada 30 minutos, hasta el ' + diaTxt(ult.fecha) + ' a las ' + ult.fecha.slice(11, 16) + '. La franja verde es lo habitual del río y las líneas rojas punteadas, los límites de la norma secundaria del Mapocho alto. Puntos verdes: dentro de lo habitual; amarillos: distinto de lo habitual, pero dentro de la norma; rojos: fuera de la norma. Datos preliminares de la DGA.'));
    dlg.appendChild(grafico24(datos, 'ph', { titulo: 'pH (acidez)', aria: 'Gráfico del pH del río en las últimas ' + hh + ' horas', dec: 2, decEje: 1, unidad: '', peorEsMin: true }, norm.ph, hh));
    dlg.appendChild(grafico24(datos, 'ce', { titulo: 'Conductividad (sales)', aria: 'Gráfico de la conductividad del río en las últimas ' + hh + ' horas', dec: 0, decEje: 0, unidad: 'µS/cm', cero: true }, norm.ce, hh));
    dlg.appendChild(el('p', 'mp-sub', 'Un pH más bajo es agua más ácida. Más conductividad es más sales disueltas en el agua. La estación no mide metales.'));
    dlg.appendChild(compartir24(dlg, datos, ult, hh));
    document.body.appendChild(dlg);
    var overflow = document.body.style.overflow;
    function cerrar() { if (dlg.open) dlg.close(); }
    dlg.addEventListener('close', function () { document.body.style.overflow = overflow; dlg.remove(); });
    x.addEventListener('click', cerrar);
    dlg.addEventListener('click', function (e) { if (e.target === dlg) cerrar(); });
    document.body.style.overflow = 'hidden';
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    x.focus();
  }

  /* 1b. Señales de mejora: el peor valor del episodio frente a las últimas 24 horas,
     con los mismos datos de la DGA y lo habitual del río. Se calcula solo. */
  var PARAMS_MEJORA = [
    { campo: 'ph', nombre: 'pH (acidez)', dec: 2, peor: 'min' },
    { campo: 'ce', nombre: 'Conductividad (sales)', unidad: 'µS/cm', dec: 0, peor: 'max' },
    { campo: 'turb', nombre: 'Turbiedad', unidad: 'NTU', dec: 0, peor: 'max' }
  ];
  /* Tolerancia de 5 % sobre lo habitual del río. En sales y turbiedad, un valor bajo lo habitual no es una alerta: solo cuenta el máximo. */
  function dentro(v, mi, ma, p) { return v <= ma * 1.05 && (p.peor === 'max' || v >= mi * 0.95); }
  function mejoras(filas, normales) {
    var c = tarjeta('Lo que ha mejorado', 'Compara el peor valor registrado por la DGA desde el ' + diaTxt(INICIO_EVENTO) + ' con las últimas 24 horas, en la misma estación de Los Almendros.');
    c.classList.add('dd-ancho');
    if (!filas || !filas.length) { c.appendChild(el('p', 'mp-sub', 'No se pudieron cargar los datos de la estación.')); return c; }
    var norm = {}; (normales || []).forEach(function (n) { if (n.campo && n.min !== '' && n.max !== '') norm[n.campo] = { mi: parseFloat(n.min), ma: parseFloat(n.max) }; });
    var evento = filas.filter(function (f) { return f.fecha.slice(0, 10) >= INICIO_EVENTO; });
    var tUlt = new Date(filas[filas.length - 1].fecha.replace(' ', 'T')).getTime();
    var recientes = evento.filter(function (f) { return new Date(f.fecha.replace(' ', 'T')).getTime() > tUlt - 24 * 3600e3; });
    var ul = el('ul', 'dd-lista'), hayMejora = false, fuera = [], peorHoy = [];
    var tRec = tUlt - 24 * 3600e3;
    PARAMS_MEJORA.forEach(function (p) {
      var conDato = evento.filter(function (f) { return !isNaN(parseFloat(f[p.campo])); });
      var rec = recientes.map(function (f) { return parseFloat(f[p.campo]); }).filter(function (v) { return !isNaN(v); });
      if (!conDato.length || !rec.length || !norm[p.campo]) return;
      var peor = conDato.reduce(function (a, f) {
        var v = parseFloat(f[p.campo]), va = parseFloat(a[p.campo]);
        return (p.peor === 'min' ? v < va : v > va) ? f : a;
      });
      var vPeor = parseFloat(peor[p.campo]);
      var rMin = Math.min.apply(null, rec), rMax = Math.max.apply(null, rec);
      var n = norm[p.campo];
      var ok = dentro(rMin, n.mi, n.ma, p) && dentro(rMax, n.mi, n.ma, p);
      var u = p.unidad ? ' ' + p.unidad : '';
      var li = el('li');
      li.appendChild(el('span', 'dd-nom', p.nombre));
      /* Si el valor más desfavorable del episodio es de las últimas 24 horas, no hay mejora que mostrar en ese indicador. */
      var esHoy = new Date(peor.fecha.replace(' ', 'T')).getTime() > tRec;
      if (esHoy) peorHoy.push({ ph: 'el pH', ce: 'la conductividad', turb: 'la turbiedad' }[p.campo] || p.nombre);
      var rango = rMin === rMax ? num(rMin, p.dec) : num(rMin, p.dec) + ' a ' + num(rMax, p.dec);
      li.appendChild(el('span', 'dd-val mp-num', (esHoy ? rango : num(vPeor, p.dec) + ' → ' + rango) + u));
      var det = el('span', 'dd-det');
      det.appendChild(document.createTextNode((esHoy ? 'El valor más desfavorable desde el ' + diaTxt(INICIO_EVENTO) + ' es de las últimas 24 horas: ' + num(vPeor, p.dec) + u + ', el ' + diaTxt(peor.fecha) + ' a las ' + peor.fecha.slice(11, 16) : 'Peor valor: ' + diaTxt(peor.fecha) + ' a las ' + peor.fecha.slice(11, 16)) + '. Últimas 24 horas: '));
      det.appendChild(el('span', ok ? 'dd-ok' : 'dd-bajo', ok ? 'dentro de lo habitual del río' : 'todavía distinto de lo habitual del río'));
      det.appendChild(document.createTextNode((p.peor === 'max' ? ' (habitual: hasta ' + num(n.ma, p.dec) + u + ').' : ' (habitual: ' + num(n.mi, p.dec) + ' a ' + num(n.ma, p.dec) + u + ').')));
      li.appendChild(det);
      ul.appendChild(li);
      if (ok) hayMejora = true; else fuera.push({ ph: 'el pH', ce: 'la conductividad', turb: 'la turbiedad' }[p.campo] || p.nombre);
    });
    if (!ul.children.length) { c.appendChild(el('p', 'mp-sub', 'Sin datos suficientes para comparar.')); return c; }

    /* Días completos seguidos con los tres indicadores dentro de lo habitual (sin contar el día en curso). */
    var porDia = {};
    evento.forEach(function (f) { (porDia[f.fecha.slice(0, 10)] = porDia[f.fecha.slice(0, 10)] || []).push(f); });
    var dias = Object.keys(porDia).sort(), hoyDato = filas[filas.length - 1].fecha.slice(0, 10), racha = 0;
    for (var i = dias.length - 1; i >= 0; i--) {
      if (dias[i] === hoyDato) continue;
      var bien = PARAMS_MEJORA.every(function (p) {
        var vs = porDia[dias[i]].map(function (f) { return parseFloat(f[p.campo]); }).filter(function (v) { return !isNaN(v); });
        var n = norm[p.campo];
        return vs.length && n && vs.every(function (v) { return dentro(v, n.mi, n.ma, p); });
      });
      if (!bien) break;
      racha++;
    }
    if (racha > 0) {
      var big = el('p', 'dd-big');
      big.appendChild(el('span', 'dd-ok', racha === 1 ? 'El último día completo' : 'Los últimos ' + racha + ' días completos'));
      big.appendChild(document.createTextNode(' tuvieron el pH, la conductividad y la turbiedad dentro de lo habitual del río todo el día' + (fuera.length ? ', antes de los cambios de las últimas 24 horas.' : '.')));
      c.appendChild(big);
    } else if (hayMejora) {
      c.appendChild(el('p', 'dd-big', 'Hay indicadores que volvieron a lo habitual del río, pero todavía no un día completo con los tres dentro de lo habitual.'));
    }
    c.appendChild(ul);
    /* El cierre depende del último dato: no afirma que todo volvió a lo habitual si algo sigue fuera. */
    var nota = 'no miden metales: no dicen si el manganeso bajó del límite. La DGA no mide manganeso en esta estación.';
    if (!fuera.length) nota = 'Estos indicadores volvieron a lo habitual del río, pero ' + nota;
    else {
      var nombres = fuera.length === 1 ? fuera[0] : fuera.slice(0, -1).join(', ') + ' y ' + fuera[fuera.length - 1];
      nota = (fuera.length === 1 ? 'En las últimas 24 horas, ' + nombres + ' estuvo' : 'En las últimas 24 horas, ' + nombres + ' estuvieron') +
        ' distinto de lo habitual del río en al menos una medición. Además, estos indicadores ' + nota;
    }
    if (peorHoy.length) nota = 'En las últimas 24 horas ' + (peorHoy.length === 1 ? peorHoy[0] + ' llegó a su valor' : peorHoy.slice(0, -1).join(', ') + ' y ' + peorHoy[peorHoy.length - 1] + ' llegaron a sus valores') + ' más desfavorables desde el ' + diaTxt(INICIO_EVENTO) + '. ' + nota.charAt(0).toUpperCase() + nota.slice(1);
    c.appendChild(el('p', 'mp-sub', nota));
    return c;
  }

  /* 2. Manganeso en el río: los últimos datos publicados (hasta 4, de los 7 días previos al más reciente),
     con su antigüedad y una escala para leerlos. No incluye mediciones dentro de la faena. */
  var LIMITE_CAPTACION_MN = 0.6; /* mg/L, lo que necesita Aguas Andinas para volver a captar */
  var LIMITE_OMS_MN = 0.08; /* mg/L, valor guía de la OMS para agua potable */
  function nivelMn(v) {
    if (v > LIMITE_CAPTACION_MN) return ['dd-alto', 'Sobre el límite para captar agua potable (' + num(LIMITE_CAPTACION_MN, 1) + ' mg/L): ' + veces(v / LIMITE_CAPTACION_MN)];
    if (v > LIMITE_RIEGO_MN) return ['dd-bajo', 'Bajo el límite para captar agua potable, pero sobre el máximo para regar (' + num(LIMITE_RIEGO_MN, 1) + ' mg/L)'];
    return ['dd-ok', 'Bajo el máximo para regar (' + num(LIMITE_RIEGO_MN, 1) + ' mg/L)'];
  }
  function veces(r) { return Number(r).toLocaleString('es-CL', { maximumFractionDigits: r < 10 ? 1 : 0 }) + ' veces'; }
  function diasEntre(a, b) { return Math.round((new Date(b + 'T12:00') - new Date(a + 'T12:00')) / 864e5); }
  function manganeso(meds, hoy) {
    var lista = (meds || []).filter(function (m) { return m.fecha && m.zona !== 'Faena' && /^manganeso/i.test(m.parametro) && !isNaN(parseFloat(m.valor)); });
    var ultima = lista.map(function (m) { return m.fecha; }).sort().pop();
    var c = tarjeta('Manganeso en el río: últimos datos publicados');
    if (!ultima) { c.appendChild(el('p', 'mp-sub', 'Sin mediciones publicadas.')); return c; }
    var dias = diasEntre(ultima, hoy);
    var hace = dias <= 0 ? 'de hoy' : dias === 1 ? 'de ayer' : 'del ' + diaTxt(ultima) + ', hace ' + dias + ' días';
    c.appendChild(el('p', 'mp-sub', 'El manganeso es el metal que más se ha medido en este episodio. La DGA no lo mide: solo hay los datos que publican la SMA, Aguas Andinas, la empresa u otros, cuando los publican. El dato más reciente es ' + hace + '.'));
    var desde = new Date(new Date(ultima + 'T12:00') - 7 * 864e5).toISOString().slice(0, 10);
    var sel = lista.filter(function (m) { return m.fecha >= desde; })
      .sort(function (a, b) { return (b.fecha + (b.hora || '')) < (a.fecha + (a.hora || '')) ? -1 : 1; })
      .slice(0, 4);
    var ul = el('ul', 'dd-lista');
    sel.forEach(function (m) {
      var v = parseFloat(m.valor), nv = nivelMn(v);
      var li = el('li');
      li.appendChild(el('span', 'dd-nom', m.lugar));
      li.appendChild(el('span', 'dd-val mp-num', Number(v).toLocaleString('es-CL', { maximumFractionDigits: v < 10 ? 2 : 1 }) + ' ' + (m.unidad || 'mg/L')));
      var det = el('span', 'dd-det');
      det.appendChild(el('span', nv[0], nv[1]));
      var quien = /ETFA/.test(m.quien) ? 'Lo midió un laboratorio acreditado por la SMA (CEA), contratado por la empresa, en el monitoreo diario que ordenó la SMA'
        : /anglo american/i.test(m.quien) ? 'Lo informó la empresa (' + m.quien + '), sin verificación publicada' : 'Lo midió ' + m.quien;
      det.appendChild(document.createTextNode('. ' + diaTxt(m.fecha) + (m.hora ? ', ' + m.hora : '') + '. ' + quien + '; fuente: '));
      det.appendChild(enlace(m.fuente, m.url));
      li.appendChild(det);
      ul.appendChild(li);
    });
    c.appendChild(ul);
    c.appendChild(el('p', 'mp-sub', 'Para comparar: la OMS recomienda menos de ' + num(LIMITE_OMS_MN, 2) + ' mg/L en el agua potable; para regar, la norma chilena permite hasta ' + num(LIMITE_RIEGO_MN, 1) + ' mg/L, y Aguas Andinas necesita menos de ' + num(LIMITE_CAPTACION_MN, 1) + ' mg/L para volver a captar agua del río.'));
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

  /* Nombre del medio limpio: sin barras sobrantes ni "https://". */
  function medioLimpio(m) {
    return String(m || '').replace(/\s*\|\s*$/, '').replace(/^https?:\/\//, '').replace(/\/$/, '').trim();
  }
  function notasBronces(d) {
    return ((d && d.noticias) || []).filter(function (n) { return n.fecha && (n.faenas || []).indexOf('los-bronces') >= 0; });
  }
  /* Junta las notas por historia (campo "grupo" que calcula el recolector). */
  function historias(notas) {
    var g = {};
    notas.forEach(function (n) {
      var k = n.grupo || n.id;
      (g[k] = g[k] || { notas: [], medios: {} }).notas.push(n);
      var m = medioLimpio(n.medio); if (m) g[k].medios[m.toLowerCase()] = m;
    });
    return Object.keys(g).map(function (k) {
      var h = g[k];
      h.medios = Object.keys(h.medios).map(function (x) { return h.medios[x]; });
      h.ultima = h.notas.reduce(function (a, n) { return n.fecha > a ? n.fecha : a; }, '');
      /* Título que representa la historia: el que trae cifras y, si empatan, el más largo. */
      h.rep = h.notas.slice().sort(function (a, b) {
        var da = /\d/.test(a.titulo) ? 1 : 0, db = /\d/.test(b.titulo) ? 1 : 0;
        return (db - da) || (String(b.titulo).length - String(a.titulo).length);
      })[0];
      h.cifras = /\d/.test(h.rep.titulo);
      return h;
    });
  }

  /* 4. Las historias con más información de las últimas 24 horas. */
  function noticias(d) {
    var desde = new Date(Date.now() - 24 * 3600e3).toISOString();
    var todas = historias(notasBronces(d));
    var lista = todas.filter(function (h) { return h.notas.some(function (n) { return new Date(n.fecha).toISOString() >= desde; }); })
      .sort(function (a, b) {
        return (b.medios.length - a.medios.length) || ((b.cifras ? 1 : 0) - (a.cifras ? 1 : 0)) || b.ultima.localeCompare(a.ultima);
      });
    var c = tarjeta('Las noticias con más información',
      lista.length ? 'Últimas 24 horas. Las notas que cuentan lo mismo se juntan en una sola historia; primero van las que cubrieron más medios y las que traen cifras.' : null);
    if (!lista.length) { c.appendChild(el('p', 'mp-sub', 'No hay noticias en las últimas 24 horas. Se buscan automáticamente tres veces al día.')); return c; }
    var ul = el('ul', 'nr-lista');
    lista.slice(0, 6).forEach(function (h) {
      var li = el('li');
      li.appendChild(enlace(h.rep.titulo, h.rep.enlace));
      var n = h.medios.length;
      var meta = n > 1 ? n + ' medios: ' + h.medios.slice(0, 4).join(', ') + (n > 4 ? ' y ' + (n - 4) + ' más' : '') : (h.medios[0] || '');
      li.appendChild(el('span', 'nr-meta', meta + ' · ' + diaTxt(diaChile(h.ultima)) + ', ' + horaChile(h.ultima)));
      ul.appendChild(li);
    });
    c.appendChild(ul);
    if (lista.length > 6) c.appendChild(el('p', 'mp-sub', 'Hay ' + lista.length + ' historias distintas en las últimas 24 horas. La lista completa está más abajo, en Últimas noticias.'));
    return c;
  }

  /* 5. Contador de noticias del evento, con barras por día desde el inicio. */
  var INICIO_EVENTO = '2026-11-25';
  function contador(d, hoy) {
    var notas = notasBronces(d).filter(function (n) { return diaChile(n.fecha) >= INICIO_EVENTO; });
    var hs = historias(notas), medios = {}, porDia = {};
    notas.forEach(function (n) {
      var m = medioLimpio(n.medio); if (m) medios[m.toLowerCase()] = 1;
      var k = diaChile(n.fecha); porDia[k] = (porDia[k] || 0) + 1;
    });
    var c = tarjeta('Contador de noticias del evento', 'Noticias sobre las descargas de Los Bronces al río San Francisco y al Mapocho, publicadas desde el ' + diaTxt(INICIO_EVENTO) + '.');
    c.classList.add('dd-ancho');
    var k = el('div', 'dd-kpis');
    [[notas.length, 'notas publicadas'], [hs.length, 'historias distintas'], [Object.keys(medios).length, 'medios'], [porDia[hoy] || 0, 'notas hoy']].forEach(function (x) {
      var b = el('div', 'dd-kpi'); b.appendChild(el('span', 'mp-big', num(x[0], 0))); b.appendChild(el('span', 'mp-sub', x[1])); k.appendChild(b);
    });
    c.appendChild(k);

    /* Barras por día (SVG simple). */
    var dias = [], f = new Date(INICIO_EVENTO + 'T12:00:00Z'), fin = new Date(hoy + 'T12:00:00Z');
    while (f <= fin) { dias.push(f.toISOString().slice(0, 10)); f = new Date(f.getTime() + 864e5); }
    var max = Math.max.apply(null, dias.map(function (x) { return porDia[x] || 0; }).concat([1]));
    var W = 100 / dias.length, NS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 100 40'); svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('class', 'dd-barras');
    svg.setAttribute('role', 'img');
    var pico = dias.reduce(function (a, x) { return (porDia[x] || 0) > (porDia[a] || 0) ? x : a; }, dias[0]);
    svg.setAttribute('aria-label', 'Notas por día desde el ' + diaTxt(INICIO_EVENTO) + '. El día con más notas fue el ' + diaTxt(pico) + ', con ' + (porDia[pico] || 0) + '.');
    dias.forEach(function (x, i) {
      var v = porDia[x] || 0, h = v / max * 38;
      var r = document.createElementNS(NS, 'rect');
      r.setAttribute('x', (i * W + W * 0.15).toFixed(3)); r.setAttribute('width', (W * 0.7).toFixed(3));
      r.setAttribute('y', (40 - h).toFixed(3)); r.setAttribute('height', Math.max(h, v ? 0.6 : 0).toFixed(3));
      r.setAttribute('fill', x === hoy ? '#e8a46a' : '#c8763a'); r.setAttribute('opacity', x === hoy ? '1' : '.75');
      var t = document.createElementNS(NS, 'title'); t.textContent = diaTxt(x) + ': ' + v + (v === 1 ? ' nota' : ' notas'); r.appendChild(t);
      svg.appendChild(r);
    });
    var caja = el('div', 'dd-graf'); caja.appendChild(svg);
    var ej = el('div', 'dd-eje'); ej.appendChild(el('span', null, diaTxt(INICIO_EVENTO))); ej.appendChild(el('span', null, 'Más notas: ' + diaTxt(pico) + ' (' + (porDia[pico] || 0) + ')')); ej.appendChild(el('span', null, 'Hoy'));
    caja.appendChild(ej);
    c.appendChild(caja);
    c.appendChild(el('p', 'mp-sub', 'Cuenta las notas que el sitio recolecta tres veces al día desde Google News y Bing News; algunas notas de los primeros días pueden no estar. Una historia junta las notas de distintos medios que cuentan el mismo hecho.'));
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
      '#dd-fecha{display:block;margin:2px 0 0}.dd-ok{color:var(--color-ok,#7fb77e)}.dd-alto{color:var(--color-bad,#ec8467)}.dd-bajo{color:var(--color-warn,#e0b04f)}.dd-neutro{color:var(--color-info,#7fb0e0)}' +
      '.dd-big{margin:4px 0 6px}' +
      '.dd-hechos li{font-size:.94rem;padding:8px 0;border-bottom:1px solid var(--color-border-line,rgba(255,255,255,.1));line-height:1.45}' +
      '.dd-actor{display:block;font-size:var(--cds-font-size-caption,.82rem);color:#e8a46a}' +
      '.dd-fuente{font-size:var(--cds-font-size-caption,.82rem)}' +
      '.dd-ancho{grid-column:1/-1}' +
      '.dd-botones{display:flex;flex-wrap:wrap;gap:8px;margin:4px 0 10px}.dd-botones .dd-boton{margin:0}a.dd-boton{display:inline-block;text-decoration:none}' +
      '.dd-boton{margin:4px 0 10px;background:transparent;color:#e8a46a;border:1px solid rgba(232,164,106,.6);border-radius:var(--cds-radius,8px);padding:7px 12px;font:inherit;font-size:.92rem;cursor:pointer}' +
      '.dd-boton:hover{background:rgba(232,164,106,.1)}.dd-boton:focus-visible,.dd-modal-x:focus-visible{outline:2px solid #ece6df;outline-offset:2px}' +
      '.dd-modal{width:min(720px,calc(100vw - 32px));max-height:calc(100vh - 32px);overflow:auto;background:var(--color-panel,#1f1a16);color:var(--color-fg,#ece6df);border:1px solid rgba(255,255,255,.16);border-radius:12px;padding:18px 20px;box-shadow:0 12px 40px rgba(0,0,0,.5)}' +
      '.dd-modal::backdrop{background:rgba(10,8,6,.72)}' +
      '.dd-compartir{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:12px;padding-top:12px;border-top:1px solid rgba(255,255,255,.1)}' +
      '.dd-comp-ayuda{margin:8px 0 0}.dd-comp-ayuda:empty{display:none}' +
      '.dd-comp-t{font-size:.85rem;color:var(--color-fg-muted,#a39a90);margin-right:4px}' +
      '.dd-comp-b{font:inherit;font-size:.82rem;padding:4px 11px;border-radius:999px;border:1px solid rgba(232,164,106,.5);background:transparent;color:#e8a46a;text-decoration:none;cursor:pointer}' +
      '.dd-comp-b:hover{background:rgba(232,164,106,.12)}.dd-comp-b:focus-visible{outline:2px solid #ece6df;outline-offset:2px}' +
      '.dd-modal-cab{display:flex;justify-content:space-between;align-items:flex-start;gap:12px}' +
      '.dd-modal h2{font-size:1.2rem;font-weight:600;margin:0 0 6px}' +
      '.dd-modal-x{background:transparent;border:0;color:var(--color-fg-muted,#a39a90);font-size:1.6rem;line-height:1;cursor:pointer;padding:0 4px}' +
      '.dd-modal p{margin:0 0 10px}' +
      '.dd-g24{margin:14px 0 6px}.dd-g24 h3{font-size:1rem;margin:0 0 6px}' +
      '.dd-g24-svg{display:block;width:100%;height:auto}' +
      '.dd-g24-ax{font-size:11px;fill:var(--color-fg-muted,#a39a90);font-variant-numeric:tabular-nums}' +
      '.dd-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:6px 0 14px}' +
      '.dd-kpi .mp-sub{display:block;margin:0}' +
      '.dd-graf{margin:0 0 8px}' +
      '.dd-barras{display:block;width:100%;height:110px;border-bottom:1px solid rgba(255,255,255,.28)}' +
      '.dd-eje{display:flex;justify-content:space-between;gap:8px;font-size:var(--cds-font-size-caption,.82rem);color:var(--color-fg-muted,#a39a90);margin-top:4px}' +
      '@media (max-width:640px){.dd-grid{grid-template-columns:1fr}.dd-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}';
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
      grid.appendChild(manganeso(r[2], hoy));
      grid.appendChild(mejoras(r[0], r[1]));
      grid.appendChild(noticias(r[4]));
      grid.appendChild(hechos(r[3], hoy));
      grid.appendChild(contador(r[4], hoy));
      cont.appendChild(grid);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', armar);
  else armar();
})();
