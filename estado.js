/* Franja de estado: cuándo se actualizó el sitio y cada cuánto se actualiza cada fuente. */
(function () {
  var MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

  function fechaChile(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return null;
    try {
      return d.toLocaleString('es-CL', {
        timeZone: 'America/Santiago', day: 'numeric', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
      }).replace(',', ' a las');
    } catch (e) { return d.toISOString().slice(0, 16).replace('T', ' '); }
  }

  /* Las fechas de la DGA ya vienen en hora local: "2026-12-16 08:44:00". */
  function fechaDGA(txt) {
    var m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(txt || '');
    if (!m) return null;
    return (+m[3]) + ' ' + MESES[+m[2] - 1] + ' ' + m[1] + ' a las ' + m[4] + ':' + m[5];
  }

  function mostrar() {
    var css = document.createElement('style');
    css.textContent =
      '.mt-estado{background:#1f1a16;color:#d8ccc0;border-bottom:1px solid rgba(200,118,58,.35);font:13px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;padding:7px 16px;text-align:center}' +
      '.mt-estado>span{display:inline-block;margin:0 6px}' +
      '.mt-estado .mt-et{margin:0;color:#e8a46a}' +
      '.mt-estado .mt-sep{color:#6f655c;margin:0}' +
      '.mt-estado .mt-idioma{display:inline-block;margin:0 0 0 10px;background:transparent;color:#e8a46a;border:1px solid rgba(232,164,106,.6);border-radius:6px;padding:1px 9px;font:inherit;cursor:pointer}' +
      '.mt-estado .mt-idioma:hover,.mt-estado .mt-idioma:focus-visible{background:rgba(232,164,106,.14)}' +
      '.mt-estado .mt-trad{display:block;margin:2px 0 0;color:#a39a90;font-size:12px}' +
      /* Oculta la barra y los globos del traductor de Google; el sitio usa su propio botón. */
      'iframe.skiptranslate,.goog-te-banner-frame,#goog-gt-tt,.goog-te-balloon-frame,.goog-tooltip,#mt-gt{display:none!important}body{top:0!important}' +
      'font[style]{background:none!important;box-shadow:none!important}' +
      '@media (max-width:640px){.mt-estado{text-align:left}.mt-estado>span{display:block;margin:0}.mt-estado .mt-sep{display:none}.mt-estado .mt-idioma{margin:4px 0 0}}';
    document.head.appendChild(css);

    var barra = document.createElement('div');
    barra.className = 'mt-estado';
    barra.setAttribute('role', 'note');
    barra.setAttribute('aria-label', 'Estado de actualización del sitio');
    barra.innerHTML =
      '<span><span class="mt-et">Sitio actualizado:</span> <span id="mt-est-sitio" style="margin:0">cargando...</span></span>' +
      '<span class="mt-sep">·</span>' +
      '<span><span class="mt-et">Noticias:</span> se buscan automáticamente tres veces al día</span>' +
      '<span class="mt-sep">·</span>' +
      '<span><span class="mt-et">Datos de la DGA:</span> se actualizan manualmente, por lo general una vez al día en la mañana y más veces en días con novedades<span id="mt-est-dga" style="margin:0"></span></span>';
    document.body.insertBefore(barra, document.body.firstChild);
    idioma(barra);

    /* "Sitio actualizado" es el cambio más reciente publicado en el sitio, sea de noticias,
       datos de la DGA u otro contenido: la fecha del último cambio en el repositorio público.
       Si GitHub no responde, se usa la fecha de la última búsqueda de noticias. */
    var ultimoCambio = fetch('https://api.github.com/repos/estepaLabs/mineriatransparente/commits?sha=main&per_page=1', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (c) { return c && c[0] && c[0].commit && c[0].commit.committer ? c[0].commit.committer.date : null; })
      .catch(function () { return null; });
    var ultimaBusqueda = fetch('data/noticias.json', { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (d) { return d && d.actualizado ? d.actualizado : null; })
      .catch(function () { return null; });
    Promise.all([ultimoCambio, ultimaBusqueda]).then(function (f) {
      var fechas = f.filter(Boolean).map(function (x) { return new Date(x); }).filter(function (d) { return !isNaN(d); });
      var max = fechas.length ? new Date(Math.max.apply(null, fechas)) : null;
      document.getElementById('mt-est-sitio').textContent = max ? fechaChile(max.toISOString()) : 'sin información';
    });

    fetch('data/los-bronces/mapocho.csv', { cache: 'no-store' })
      .then(function (r) { return r.text(); })
      .then(function (t) {
        var filas = t.trim().split('\n');
        var f = fechaDGA((filas[filas.length - 1] || '').split(',')[0]);
        if (f) document.getElementById('mt-est-dga').textContent = ' (último dato: ' + f + ')';
      })
      .catch(function () {});
  }

  /* Idioma: el original del sitio es en español. "English" activa la traducción automática
     de Google para todo el sitio (se recuerda al cambiar de página) y "Español" la quita. */
  function enIngles() { return /(?:^|;\s*)googtrans=\/es\/en(?:;|$)/.test(document.cookie); }

  function fijarCookie(valor) {
    var dom = location.hostname.replace(/^www\./, '');
    var exp = valor ? '' : ';expires=Thu, 01 Jan 1970 00:00:00 GMT';
    var v = 'googtrans=' + (valor || '') + ';path=/' + exp;
    document.cookie = v;
    if (dom.indexOf('.') > 0) { document.cookie = v + ';domain=' + dom; document.cookie = v + ';domain=.' + dom; }
  }

  function cargarTraductor() {
    if (window.__mtGT) return; window.__mtGT = true;
    var cont = document.createElement('div'); cont.id = 'mt-gt'; document.body.appendChild(cont);
    window.mtIniciarTraductor = function () {
      try {
        new google.translate.TranslateElement({ pageLanguage: 'es', includedLanguages: 'en', autoDisplay: false }, 'mt-gt');
      } catch (e) {}
    };
    var sc = document.createElement('script');
    sc.src = 'https://translate.google.com/translate_a/element.js?cb=mtIniciarTraductor';
    sc.onerror = function () {
      var n = document.querySelector('.mt-trad');
      if (n) n.textContent = 'The automatic translation could not be loaded. The site is shown in Spanish.';
    };
    document.head.appendChild(sc);
  }

  function idioma(barra) {
    var en = enIngles();
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'mt-idioma notranslate';
    b.setAttribute('translate', 'no');
    b.lang = en ? 'es' : 'en';
    b.textContent = en ? 'Español' : 'English';
    b.setAttribute('aria-label', en ? 'Ver el sitio en español (original)' : 'View this site in English (automatic translation)');
    b.addEventListener('click', function () {
      fijarCookie(en ? null : '/es/en');
      location.reload();
    });
    barra.appendChild(b);
    if (en) {
      var nota = document.createElement('span');
      nota.className = 'mt-trad notranslate';
      nota.setAttribute('translate', 'no');
      nota.lang = 'en';
      nota.textContent = 'Automatic translation by Google. The original version of this site is in Spanish.';
      barra.appendChild(nota);
      cargarTraductor();
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mostrar);
  else mostrar();
})();
