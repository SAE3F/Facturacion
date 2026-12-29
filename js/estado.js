/* Estado del sistema: revisa la página, el Apps Script y la planilla, y arma un informe para compartir.
   También tiene la herramienta para prender o apagar el modo prueba. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var CFG = window.CONFIG;
  var chequeos = [], revisado = null, planilla = null;
  var ICONO = { ok: '✅', aviso: '⚠️', error: '❌' };
  var NOMBRE = { ok: 'Bien', aviso: 'Aviso', error: 'Problema' };

  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function toast(txt, tipo) {
    var t = document.createElement('div'); t.className = 'toast ' + (tipo || ''); t.textContent = txt;
    $('toasts').appendChild(t); setTimeout(function () { t.remove(); }, 4000);
  }
  function poner(grupo, estado, titulo, detalle) { chequeos.push({ grupo: grupo, estado: estado, titulo: titulo, detalle: detalle || '' }); }
  function nombreModo() {
    if (Datos.modo === 'real') return (planilla && /prueba/i.test(planilla.nombre || '')) ? 'Dirección principal (hoy apunta a una planilla de PRUEBA)' : 'Planilla oficial';
    if (Datos.modo === 'prueba') return 'Modo prueba (planilla de prueba)';
    return Datos.pruebaElegida ? 'Modo prueba (datos inventados)' : 'Sin planilla conectada (datos inventados)';
  }

  // ------------------------------------------------------------ revisar
  // NUEVO 1.14.0: lo que se revisa en la planilla se guarda unos minutos; al volver a esta pantalla se
  // muestra al instante (lo de esta compu, como los envíos pendientes, se revisa siempre de nuevo).
  var MINUTOS_COPIA = 5;
  var CLAVE_ESTADO = Datos.claveLocal ? Datos.claveLocal('facturacion-estado-copia') : 'facturacion-estado-copia';
  function revisarLocal() {

    // Para el equipo: envíos que quedaron en esta compu
    var colas = [['real', 'planilla oficial'], ['prueba', 'planilla de prueba'], ['demo', 'datos inventados']];
    var hubo = false;
    colas.forEach(function (c) {
      var p = Datos.pendientesDe(c[0], Datos.planilla);
      if (!p.length) return;
      hubo = true;
      var conError = p.filter(function (x) { return x.error; });
      poner('Para el equipo', conError.length ? 'error' : 'aviso',
        p.length + ' factura' + (p.length > 1 ? 's' : '') + ' sin guardar (' + c[1] + ')',
        p.map(function (x) { return x.cabecera.factura + (x.error ? ': ' + x.error : ''); }).join(' · ') +
        '. Abrí Facturación en esta compu y esperá a que se guarden, o revisá el error.');
    });
    if (!hubo) poner('Para el equipo', 'ok', 'No hay nada pendiente de guardar', 'Todo lo que se cargó desde esta computadora ya está en la planilla.');

    // Conexión
    poner('Conexión', 'ok', 'Página versión ' + CFG.VERSION, 'Modo: ' + nombreModo() + '.');
    if (Datos.modo === 'demo' && !Datos.pruebaElegida) poner('Conexión', 'error', 'La página no tiene planilla conectada', 'Falta SCRIPT_URL en js/config.js: usa datos inventados y no guarda nada.');
    // NUEVO 1.22.0: pestañas de pedido (las que empiezan con el SUM), según la última lectura de la planilla
    var copia = Datos.copiaGuardada(), ped = copia && copia.datos && copia.datos.pedidos;
    if (ped && ped.pestanas) {
      var ok = ped.pestanas.filter(function (x) { return x.estado === 'ok'; }), sin = ped.pestanas.filter(function (x) { return x.estado === 'sin'; });
      var no = ped.pestanas.filter(function (x) { return x.estado === 'no'; });
      if (ok.length) poner('Pedidos por institución', 'ok', ok.length + ' pestaña' + (ok.length > 1 ? 's' : '') + ' de pedido reconocida' + (ok.length > 1 ? 's' : ''),
        ok.map(function (x) { return '"' + x.pestana + '": ' + x.detalle; }).join(' | ') + '. Se usan en "Cargar desde el pedido" y en 📦 Entregas.');
      if (sin.length) poner('Pedidos por institución', 'aviso', sin.length + ' pestaña' + (sin.length > 1 ? 's' : '') + ' de pedido sin adjudicación todavía',
        sin.map(function (x) { return '"' + x.pestana + '"'; }).join(', ') + '. Cuando se complete la columna ADJUDICACIÓN, aparecen solas.');
      if (no.length) poner('Pedidos por institución', 'ok', no.length + ' pestañas con número de SUM que no son pedidos por institución (se cargan a mano)',
        no.map(function (x) { return '"' + x.pestana + '"'; }).join(', ') + '. Para usarlas con "Cargar desde el pedido" necesitan en la fila 1: "Renglón", "Detalle", las instituciones y "CANT TOTAL". Si no son pedidos por institución, no hace falta hacer nada.');
      if (ped.error) poner('Pedidos por institución', 'error', 'No se pudieron leer las pestañas de pedido', ped.error);
    }
  }

  function revisar() {
    chequeos = []; planilla = null;
    $('resumenEstado').innerHTML = '<div class="card-body"><div class="vacio">⏳ Revisando…</div></div>';
    $('gruposEstado').innerHTML = '';
    revisarLocal();
    var nLocales = chequeos.length;
    var t0 = Date.now();
    Datos.pedir('version', 30000).then(function (r) {
      var ms = Date.now() - t0;
      var viejo = Datos.compararVersion(r.version, CFG.VERSION_SCRIPT_MINIMA) < 0;
      var atrasado = !viejo && CFG.VERSION_SCRIPT_ACTUAL && Datos.compararVersion(r.version, CFG.VERSION_SCRIPT_ACTUAL) < 0;
      poner('Conexión', viejo ? 'error' : (atrasado || ms > 8000 ? 'aviso' : 'ok'),
        viejo ? 'El Apps Script es una versión vieja (' + r.version + ')' : (atrasado ? 'El Apps Script no es la última versión (' + r.version + ', la última es ' + CFG.VERSION_SCRIPT_ACTUAL + ')' : 'El Apps Script responde (versión ' + r.version + ')'),
        viejo ? 'La página necesita la ' + CFG.VERSION_SCRIPT_MINIMA + ' o más nueva: hay que pegar el Codigo.gs nuevo y publicar una versión nueva.' :
        atrasado ? 'Todo sigue andando, pero conviene pegar el Codigo.gs ' + CFG.VERSION_SCRIPT_ACTUAL + ' y publicar una versión nueva (Implementar → Gestionar implementaciones → ✏️ → Nueva versión).' :
          'Tardó ' + (ms / 1000).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + ' s' + (ms > 8000 ? ': está lento, puede ser la conexión o Google.' : '.'));
      return Datos.pedir('estado', 90000);
    }).then(function (r) {
      planilla = r.planilla;
      (r.chequeos || []).forEach(function (c) { chequeos.push(c); });
    }).catch(function (err) {
      poner('Conexión', 'error', 'No pude hablar con el Apps Script', err.message + '. Revisá la conexión a internet, la dirección del script en js/config.js y que el script esté publicado.');
    }).then(function () {
      revisado = new Date();
      try { localStorage.setItem(CLAVE_ESTADO, JSON.stringify({ cuando: revisado.getTime(), planilla: planilla, remotos: chequeos.slice(nLocales) })); } catch (e) {}
      Datos.pintarFranja(planilla && Datos.modo !== 'demo' ? planilla : null);
      pintar();
    });
  }

  // ------------------------------------------------------------ pintar
  function contar(e) { return chequeos.filter(function (c) { return c.estado === e; }).length; }

  function pintar() {
    var err = contar('error'), avi = contar('aviso');
    var estado = err ? 'error' : (avi ? 'aviso' : 'ok');
    var titulo = err ? 'Hay ' + err + ' problema' + (err > 1 ? 's' : '') + (avi ? ' y ' + avi + ' aviso' + (avi > 1 ? 's' : '') : '')
      : (avi ? 'Todo funciona, con ' + avi + ' aviso' + (avi > 1 ? 's' : '') : 'Todo funciona');
    var destacados = chequeos.filter(function (c) { return c.estado !== 'ok'; }).sort(function (a, b) { return a.estado === 'error' ? -1 : (b.estado === 'error' ? 1 : 0); });
    $('resumenEstado').className = 'card resumen-estado ' + estado;
    $('resumenEstado').innerHTML = '<div class="card-body resumen-cuerpo"><div class="resumen-icono" aria-hidden="true">' + ICONO[estado] + '</div><div>' +
      '<h2>' + esc(titulo) + '</h2><p class="card-subtitle">Revisado el ' + revisado.toLocaleDateString('es-AR') + ', ' + revisado.toLocaleTimeString('es-AR') + ' · ' + esc(nombreModo()) +
      (planilla && Datos.modo !== 'demo' ? ' · "' + esc(planilla.nombre) + '"' : '') + '</p>' +
      (destacados.length ? '<button type="button" class="btn btn-secondary btn-sm" id="btnVerAvisos">' + ICONO[estado] + ' Ver ' + (destacados.length > 1 ? 'los avisos' : 'el aviso') + '</button>' +
        '<ul class="lista-destacados">' + destacados.slice(0, 5).map(function (c) { return '<li><span>' + ICONO[c.estado] + ' ' + esc(c.titulo) + '</span><small>' + esc(c.grupo) + '</small></li>'; }).join('') + '</ul>' : '') +
      '</div></div>';
    var b = $('btnVerAvisos');
    if (b) b.addEventListener('click', function () { var x = document.querySelector('.chequeo.error, .chequeo.aviso'); if (x) { x.scrollIntoView({ behavior: 'smooth', block: 'center' }); x.classList.add('parpadeo'); setTimeout(function () { x.classList.remove('parpadeo'); }, 1600); } });

    var grupos = [];
    chequeos.forEach(function (c) { if (grupos.indexOf(c.grupo) < 0) grupos.push(c.grupo); });
    var iconos = { 'Para el equipo': '👥', 'Conexión': '🔌', 'Chequeo de la hoja': '📑', 'Drive': '📂', 'Pedidos por institución': '📦' };
    $('gruposEstado').innerHTML = grupos.map(function (g) {
      return '<article class="card grupo-estado"><div class="card-body"><h2>' + (iconos[g] || (/^Contratos/.test(g) ? '📊' : '•')) + ' ' + esc(g) + '</h2>' +
        chequeos.filter(function (c) { return c.grupo === g; }).map(function (c) {
          return '<div class="chequeo ' + c.estado + '"><span class="chequeo-icono" aria-label="' + NOMBRE[c.estado] + '">' + ICONO[c.estado] + '</span><div><strong>' + esc(c.titulo) + '</strong>' +
            (c.detalle ? '<small>' + esc(c.detalle) + '</small>' : '') + '</div></div>';
        }).join('') + '</div></article>';
    }).join('');
  }

  function informe() {
    var err = contar('error'), avi = contar('aviso');
    var l = ['🩺 Estado del sistema · SAE Facturación v' + CFG.VERSION,
             'Revisado: ' + (revisado ? revisado.toLocaleString('es-AR') : '-') + ' · ' + nombreModo() + (planilla ? ' · "' + planilla.nombre + '"' : ''),
             err ? '❌ ' + err + ' problema(s), ' + avi + ' aviso(s)' : (avi ? '⚠️ Todo funciona, con ' + avi + ' aviso(s)' : '✅ Todo funciona'), ''];
    var grupos = [];
    chequeos.forEach(function (c) { if (grupos.indexOf(c.grupo) < 0) grupos.push(c.grupo); });
    grupos.forEach(function (g) {
      l.push('— ' + g + ' —');
      chequeos.filter(function (c) { return c.grupo === g; }).forEach(function (c) { l.push(ICONO[c.estado] + ' ' + c.titulo + (c.detalle && c.estado !== 'ok' ? ' → ' + c.detalle : '')); });
      l.push('');
    });
    return l.join('\n');
  }

  // ------------------------------------------------------------ herramientas: modo prueba
  function pintarHerramientas() {
    var activo = Datos.pruebaElegida;
    var destino = Datos.hayPlanillaPrueba ? 'la <strong>planilla de prueba</strong> (la copia), con su propio script' : '<strong>datos inventados</strong> (todavía no hay planilla de prueba configurada en <code>SCRIPT_URL_PRUEBA</code>)';
    $('cajaModoPrueba').innerHTML = '<h3 class="subtitulo">🧪 Modo prueba</h3>' +
      '<p>Sirve para probar cambios y actualizaciones sin tocar la planilla oficial. Mientras está prendido, la página usa ' + destino +
      ', muestra una franja naranja arriba de todo y lo que se carga no llega a la planilla oficial.</p>' +
      '<p>Queda prendido <strong>solo en esta computadora</strong> hasta que lo apagues.</p>' +
      '<div class="aviso ' + (activo ? 'naranja' : '') + '">Ahora está: <strong>' + (activo ? '🧪 PRENDIDO' : 'apagado') + '</strong></div>' +
      '<div class="botones" style="margin-top:.6rem"><button type="button" class="btn ' + (activo ? 'btn-secondary' : 'btn-primary') + '" id="btnModoPrueba">' +
      (activo ? 'Apagar el modo prueba' : '🧪 Prender el modo prueba') + '</button></div>';
    $('btnModoPrueba').addEventListener('click', function () { Datos.activarPrueba(!activo); });
    if (activo) $('herramientas').open = true;
  }

  // ------------------------------------------------------------ inicio
  function iniciar() {
    $('versionPagina').textContent = CFG.VERSION;
    var b = $('btnModo'), h = document.documentElement;
    var ICO_SOL = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>';
    var ICO_LUNA = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
    function pintarModo() { var o = h.classList.contains('dark'); b.innerHTML = o ? ICO_SOL : ICO_LUNA; b.setAttribute('aria-label', o ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'); }
    b.addEventListener('click', function () { var o = h.classList.toggle('dark'); try { localStorage.setItem('modo-oscuro', o); } catch (e) {} pintarModo(); });
    pintarModo();
    Datos.pintarFranja(null);
    pintarHerramientas();
    $('btnRevisar').addEventListener('click', revisar);
    $('btnWhatsapp').addEventListener('click', function () { window.open('https://wa.me/?text=' + encodeURIComponent(informe()), '_blank', 'noopener'); });
    $('btnCopiar').addEventListener('click', function () {
      var t = informe();
      var listo = function () { toast('📋 Informe copiado', 'ok'); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(listo, copiarViejo);
      else copiarViejo();
      function copiarViejo() { var a = document.createElement('textarea'); a.value = t; document.body.appendChild(a); a.select(); try { document.execCommand('copy'); listo(); } catch (e) { toast('No pude copiar', 'error'); } a.remove(); }
    });
    // Si se revisó hace poco, se muestra lo guardado sin volver a preguntarle a la planilla
    var copia = null;
    try { copia = JSON.parse(localStorage.getItem(CLAVE_ESTADO) || 'null'); } catch (e) {}
    var min = copia ? (Date.now() - copia.cuando) / 60000 : Infinity;
    if (copia && min >= 0 && min < MINUTOS_COPIA) {
      chequeos = []; revisarLocal();
      planilla = copia.planilla;
      (copia.remotos || []).forEach(function (c) { chequeos.push(c); });
      revisado = new Date(copia.cuando);
      Datos.pintarFranja(planilla && Datos.modo !== 'demo' ? planilla : null);
      pintar();
      toast('Revisado a las ' + revisado.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }) + ' · tocá 🔄 Volver a revisar para hacerlo de nuevo');
    } else revisar();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
