/* Aviso de versión beta. Se muestra una vez por sesión del navegador. */
(function () {
  var CLAVE = 'mt-aviso-beta';
  try { if (sessionStorage.getItem(CLAVE)) return; } catch (e) {}

  function mostrar() {
    var css = document.createElement('style');
    css.textContent =
      '.mt-av-fondo{position:fixed;inset:0;background:rgba(10,8,6,.72);display:flex;align-items:center;justify-content:center;padding:16px;z-index:9999;overflow-y:auto}' +
      /* En pantallas bajas el aviso no puede quedar más alto que la pantalla: se desplaza por dentro. */
      '.mt-av{position:relative;max-height:calc(100vh - 32px);max-height:calc(100dvh - 32px);overflow-y:auto;-webkit-overflow-scrolling:touch;margin:auto}' +
      '.mt-av .mt-av-x{position:absolute;top:8px;right:8px;margin:0;background:transparent;color:#efe6dc;border:1px solid rgba(255,255,255,.25);border-radius:8px;width:34px;height:34px;padding:0;font-size:20px;line-height:1}' +
      '@media (max-width:480px),(max-height:640px){.mt-av{font-size:14px;padding:18px 16px 14px}.mt-av h2{font-size:1.05rem;padding-right:36px}}' +
      '.mt-av{max-width:460px;width:100%;background:#1f1a16;color:#efe6dc;border:1px solid rgba(200,118,58,.6);border-radius:12px;padding:22px 22px 18px;font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;box-shadow:0 12px 40px rgba(0,0,0,.5)}' +
      '.mt-av-et{display:inline-block;font-size:.72rem;letter-spacing:.12em;text-transform:uppercase;color:#e0a172;border:1px solid rgba(224,161,114,.6);border-radius:999px;padding:2px 10px;margin-bottom:10px}' +
      '.mt-av h2{font-size:1.15rem;font-weight:400;margin:0 0 10px}' +
      '.mt-av p{margin:0 0 10px;color:#d8ccc0}' +
      '.mt-av a{color:#e0a172}' +
      '.mt-av p.mt-av-pc{background:rgba(200,118,58,.12);border-left:3px solid #c8763a;border-radius:4px;padding:8px 10px;color:#efe6dc}' +
      '.mt-av button{margin-top:6px;background:#c8763a;color:#1a1410;border:0;border-radius:8px;padding:9px 18px;font:inherit;cursor:pointer}' +
      '.mt-av button:focus-visible{outline:2px solid #efe6dc;outline-offset:2px}';
    document.head.appendChild(css);

    var fondo = document.createElement('div');
    fondo.className = 'mt-av-fondo';
    fondo.innerHTML =
      '<div class="mt-av" role="dialog" aria-modal="true" aria-labelledby="mt-av-tit" aria-describedby="mt-av-txt">' +
      '<button type="button" class="mt-av-x" aria-label="Cerrar">×</button>' +
      '<span class="mt-av-et">Versión beta</span>' +
      '<h2 id="mt-av-tit">Minería Transparente está en versión beta</h2>' +
      '<div id="mt-av-txt">' +
      '<p>Reunimos en un directorio las fuentes públicas sobre la minería y, a partir de ellas, elaboramos casos sobre sucesos relevantes, cada uno con un índice de transparencia. Lo revisa una persona con apoyo de inteligencia artificial, y puede tener errores u omisiones.</p>' +
      '<p>Solo reúne información que ya es pública y siempre indica su fuente. No representa a ningún partido, empresa, organización ni posición política.</p>' +
      '<p>No reemplaza a las fuentes oficiales ni las indicaciones de la autoridad. Mientras estemos en beta, el directorio, el índice y el diseño pueden cambiar.</p>' +
      '<p class="mt-av-pc">Para una mejor experiencia, se recomienda acceder desde un computador. En dispositivos móviles el sitio es funcional, aunque los gráficos y las tablas de los casos pueden visualizarse con menor detalle.</p>' +
      '</div>' +
      '<button type="button" class="mt-av-ok">Entendido</button>' +
      '</div>';
    document.body.appendChild(fondo);

    var previo = document.activeElement;
    var boton = fondo.querySelector('.mt-av-ok');
    var equis = fondo.querySelector('.mt-av-x');
    var overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function cerrar() {
      try { sessionStorage.setItem(CLAVE, '1'); } catch (e) {}
      document.removeEventListener('keydown', tecla);
      fondo.remove();
      document.body.style.overflow = overflow;
      if (previo && previo.focus) previo.focus();
    }
    function tecla(ev) {
      if (ev.key === 'Escape') cerrar();
      if (ev.key === 'Tab') { ev.preventDefault(); (document.activeElement === boton ? equis : boton).focus(); }
    }
    boton.addEventListener('click', cerrar);
    equis.addEventListener('click', cerrar);
    fondo.addEventListener('click', function (ev) { if (ev.target === fondo) cerrar(); });
    document.addEventListener('keydown', tecla);
    boton.focus();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mostrar);
  else mostrar();
})();
