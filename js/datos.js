/* Datos: lectura desde el Apps Script, cola de envíos, modo prueba y franja de aviso.
   Modos:
     real   → planilla oficial (CONFIG.SCRIPT_URL)
     prueba → planilla de prueba (CONFIG.SCRIPT_URL_PRUEBA); se prende desde Estado del sistema
     demo   → datos inventados (no hay dirección de script para el modo elegido)            */
(function () {
  'use strict';
  var CFG = window.CONFIG;

  function leerLS(k, def) { try { var t = localStorage.getItem(k); return t ? JSON.parse(t) : def; } catch (e) { return def; } }
  // CAMBIO 1.17.0: si la compu se queda sin lugar (el navegador da unos 5 MB), primero se borran las copias
  // de la planilla (se vuelven a leer solas) para que la cola y el borrador siempre se puedan guardar.
  function liberarEspacio(salvo) {
    var borrar = [];
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k !== salvo && /^facturacion-(copia-v1|estado-copia)/.test(k)) borrar.push(k);
      }
      borrar.forEach(function (k) { localStorage.removeItem(k); });
    } catch (e) {}
    return borrar.length;
  }
  function guardarTexto(k, t) {
    try { localStorage.setItem(k, t); return true; } catch (e) {}
    if (!liberarEspacio(k)) return false;
    try { localStorage.setItem(k, t); return true; } catch (e) { return false; }
  }
  function guardarLS(k, v) { return guardarTexto(k, JSON.stringify(v)); }

  // NUEVO 1.17.0: la copia de la planilla se guarda por columnas (los nombres de cada dato una sola vez):
  // ocupa casi la mitad y entra más en la compu.
  function comprimir(d) {
    var c = Object.assign({}, d);
    ['facturas', 'renglones', 'items'].forEach(function (k) {
      var lista = d[k];
      if (!Array.isArray(lista) || !lista.length) return;
      var cols = {}; lista.forEach(function (o) { Object.keys(o).forEach(function (x) { cols[x] = true; }); });
      cols = Object.keys(cols);
      c[k] = { _cols: cols, filas: lista.map(function (o) { return cols.map(function (x) { return o[x] === undefined ? null : o[x]; }); }) };
    });
    return c;
  }
  function descomprimir(c) {
    if (!c) return c;
    ['facturas', 'renglones', 'items'].forEach(function (k) {
      var t = c[k];
      if (!t || !t._cols) return;
      c[k] = t.filas.map(function (f) { var o = {}; t._cols.forEach(function (x, i) { if (f[i] !== null) o[x] = f[i]; }); return o; });
    });
    return c;
  }
  // Errores del navegador en palabras (se ven en avisos, en la cola y al editar)
  function traducir(err) {
    var t = String((err && err.message) || err || '');
    if (/failed to fetch|networkerror|load failed|network request failed/i.test(t)) t = 'No hay conexión con la planilla (revisá internet)';
    else if (/unexpected token|not valid json|json\.parse|unexpected end of json/i.test(t)) t = 'Google contestó con una página en vez de datos (puede que haya que volver a iniciar sesión en Google, o que el script no esté publicado para "Cualquier persona")';
    var e = new Error(t); return e;
  }

  var pruebaElegida = false;
  try { pruebaElegida = localStorage.getItem('facturacion-modo-prueba') === '1'; } catch (e) {}
  var PLANILLAS = CFG.PLANILLAS || {};
  function planillaPorDefectoUsuario() {
    var u = window.PORTAL_3F_USER || {};
    var mail = String(u.email || '').trim().toLowerCase();
    if (!mail) return 'sae';
    var ks = Object.keys(PLANILLAS);
    for (var i = 0; i < ks.length; i++) {
      var lista = PLANILLAS[ks[i]].usuariosPorDefecto || [];
      if (lista.some(function (m) { return String(m || '').trim().toLowerCase() === mail; })) return ks[i];
    }
    return 'sae';
  }
  var planilla = 'sae';
  try { planilla = localStorage.getItem('facturacion-planilla') || planillaPorDefectoUsuario(); } catch (e) { planilla = planillaPorDefectoUsuario(); }
  if (planilla !== 'sae') {
    var pCfg = PLANILLAS[planilla];
    if (!pCfg || (!pruebaElegida && !pCfg.SCRIPT_URL)) planilla = 'sae';
  }
  var url = planilla !== 'sae'
    ? (pruebaElegida ? (PLANILLAS[planilla].SCRIPT_URL_PRUEBA || '') : (PLANILLAS[planilla].SCRIPT_URL || ''))
    : (pruebaElegida ? (CFG.SCRIPT_URL_PRUEBA || '') : (CFG.SCRIPT_URL || ''));
  var modo = !url ? 'demo' : (pruebaElegida ? 'prueba' : 'real');
  // Cada modo (y cada planilla) tiene su propia cola y su propia copia: nunca se mezclan envíos
  var sufijo = (modo === 'real' ? '' : '-' + modo) + (planilla === 'sae' ? '' : '-' + planilla);
  var CLAVE_COLA = 'facturacion-cola-v1' + sufijo;
  var CLAVE_COPIA = 'facturacion-copia-v1' + sufijo;

  function compararVersion(a, b) {
    var x = String(a || '0').split('.').map(Number), y = String(b || '0').split('.').map(Number);
    for (var i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); }
    return 0;
  }

  function conTiempo(promesa, ms) {
    return Promise.race([promesa, new Promise(function (_, no) { setTimeout(function () { no(new Error('La planilla tardó demasiado en responder')); }, ms); })]);
  }

  function demora(valor, ms) { return new Promise(function (ok) { setTimeout(function () { ok(typeof valor === 'function' ? valor() : valor); }, ms || 500); }); }

  // Token SSO opcional (si el Portal/Guardián lo expone en window.PORTAL_3F_SSO_TOKEN o sessionStorage)
  function ssoTokenActual() {
    if (window.PORTAL_3F_SSO_TOKEN) return String(window.PORTAL_3F_SSO_TOKEN);
    try { return sessionStorage.getItem('portal3f_sso_token') || localStorage.getItem('portal3f_sso_token') || ''; } catch (e) { return ''; }
  }

  // GET al script (datos, estado, historial, version)
  function pedir(accion, ms) {
    if (modo === 'demo') {
      if (accion === 'datos') return Promise.resolve(window.DEMO_DATOS());
      if (accion === 'estado') return demora(window.DEMO_ESTADO, 400);
      if (accion === 'historial') return demora(window.DEMO_HISTORIAL, 300);
      if (accion === 'version') return demora({ ok: true, version: CFG.VERSION_SCRIPT_ACTUAL || CFG.VERSION_SCRIPT_MINIMA }, 200);
    }
    var tok = ssoTokenActual();
    var q = url + '?accion=' + accion + (tok ? '&ssoToken=' + encodeURIComponent(tok) : '');
    return conTiempo(fetch(q, { redirect: 'follow' }), ms || 45000)
      .then(function (r) { return r.json(); })
      .catch(function (e) { throw traducir(e); })
      .then(function (d) { if (!d.ok) throw new Error(d.error || 'El script devolvió un error'); return d; });
  }

  // POST al script. text/plain: así el navegador no hace la consulta previa (CORS) que Apps Script no contesta
  function postear(obj, ms) {
    var tok = ssoTokenActual();
    var bodyObj = tok ? Object.assign({ ssoToken: tok }, obj) : obj;
    return conTiempo(fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(bodyObj), redirect: 'follow' }), ms || 60000)
      .then(function (r) { return r.json(); })
      .catch(function (e) { throw traducir(e); });
  }

  // NUEVO 1.23.0: planificación (pestañas de pedido)
  // NUEVO 1.24.0: ítems ya pedidos (script 1.14.0). Con un script viejo devuelve { items: [] } y la página usa lo que ya tiene.
  function leerCatalogo() {
    if (modo === 'demo') return Promise.resolve({ ok: true, items: [] });
    return pedir('catalogo', 60000).then(function (r) { return r && r.items ? r : { ok: false, items: [] }; }).catch(function () { return { ok: false, items: [] }; });
  }
  // NUEVO 1.25.0: entregas marcadas a mano (con remito, antes de la factura)
  var entregasDemo = [];
  function entregas(obj) {
    var u = window.PORTAL_3F_USER || {};
    obj = Object.assign({ accion: 'entregas', usuario: u.email || u.nombre || '' }, obj);
    if (modo === 'demo') return demora(function () {
      if (obj.op === 'marcar') obj.filas.forEach(function (x) { entregasDemo.push(Object.assign({ fila: entregasDemo.length + 2 + Math.round(Math.random() * 1e6), fecha: new Date().toISOString().slice(0, 10), usuario: obj.usuario }, x)); });
      else entregasDemo = entregasDemo.filter(function (x) { return obj.filas.indexOf(x.fila) < 0; });
      return { ok: true, entregas: entregasDemo.slice() };
    }, 300);
    return postear(obj, 45000).then(function (r) { if (!r.ok) throw new Error(r.error || 'El script devolvió un error'); return r; });
  }
  // NUEVO 1.26.0: grupos de instituciones guardados en la planilla (pestaña GRUPOS). Sin script nuevo o en demo,
  // quedan en este navegador (como los grupos de antes).
  function gruposLocales(nuevos) {
    var k = 'facturacion-grupos-' + planilla;
    if (nuevos) { try { localStorage.setItem(k, JSON.stringify(nuevos)); } catch (e) {} return nuevos; }
    try { return JSON.parse(localStorage.getItem(k) || '[]'); } catch (e) { return []; }
  }
  function grupos(obj) {
    var u = window.PORTAL_3F_USER || {};
    var local = function () {
      var n = String(obj.nombre || '').trim().toLowerCase();
      var gs = gruposLocales().filter(function (g) { return String(g.nombre).trim().toLowerCase() !== n; });
      if (obj.op === 'guardar') gs.push({ nombre: obj.nombre, lista: obj.lista });
      gruposLocales(gs); return { ok: true, local: true };
    };
    if (modo === 'demo') return Promise.resolve(local());
    return postear(Object.assign({ accion: 'grupos', usuario: u.email || u.nombre || '' }, obj), 45000)
      .then(function (r) { if (!r.ok) throw new Error(r.error || 'El script devolvió un error'); return r; })
      .catch(function (e) { if (/acci[oó]n|desconocid|unknown/i.test(e.message)) return local(); throw e; });
  }
  // NUEVO 1.26.0: plan por contrato (PLAN ENTREGAS)
  var planEntDemo = null;
  function planEntregas(obj) {
    var u = window.PORTAL_3F_USER || {};
    obj = Object.assign({ accion: 'planEntregas', usuario: u.email || u.nombre || '' }, obj);
    if (modo === 'demo') return demora(function () {
      planEntDemo = planEntDemo || (obj.actuales || []).slice();
      if (obj.op === 'guardar') obj.filas.forEach(function (x) {
        var i = planEntDemo.map(function (y) { return y.id; }).indexOf(x.id);
        var nueva = Object.assign({}, x, { usuario: obj.usuario });
        if (i >= 0) planEntDemo[i] = nueva; else planEntDemo.push(nueva);
      });
      else planEntDemo = planEntDemo.filter(function (x) { return obj.ids.indexOf(x.id) < 0; });
      return { ok: true, planEntregas: planEntDemo.slice() };
    }, 250);
    delete obj.actuales;
    return postear(obj, 60000).then(function (r) { if (!r.ok) throw new Error(r.error || 'El script devolvió un error'); return r; });
  }
  function leerPlan(pestana) {
    if (modo === 'demo') return demora(function () { return window.DEMO_PLAN_LEER(pestana); }, 300);
    return pedir('plan&pestana=' + encodeURIComponent(pestana), 60000);
  }
  function plan(obj) {
    if (modo === 'demo') return demora(function () { return window.DEMO_PLAN(JSON.parse(JSON.stringify(obj))); }, 400)
      .then(function (r) { if (!r.ok) throw new Error(r.error); return r; });
    return postear(Object.assign({ accion: 'plan' }, obj), 90000).then(function (r) { if (!r.ok) throw new Error(r.error || 'El script devolvió un error'); return r; });
  }

  // ------------------------------------------------------------ lectura
  function cargar() {
    if (modo === 'demo') return Promise.resolve(window.DEMO_DATOS());
    // 1.16.2: hasta 90 s (las planillas grandes tardan; antes cortaba a los 45 s)
    return pedir('datos', 90000).then(function (d) {
      d.scriptViejo = compararVersion(d.version, CFG.VERSION_SCRIPT_MINIMA) < 0;
      d.leidoEn = Date.now();
      // Si no entra ni liberando lugar, se borra la vieja (mejor sin copia que con una desactualizada)
      if (!guardarLS(CLAVE_COPIA, { version: d.version, datos: comprimir(d), leidoEn: d.leidoEn, comprimida: true })) {
        try { localStorage.removeItem(CLAVE_COPIA); } catch (e) {}
      }
      return d;
    }).catch(function (err) {
      var copia = leerLS(CLAVE_COPIA, null);
      if (copia && copia.datos) {
        descomprimir(copia.datos);
        copia.datos.desdeCopia = true;
        copia.datos.errorLectura = err.message;
        return copia.datos;
      }
      throw err;
    });
  }

  // NUEVO 1.14.0: última copia leída, para mostrarla al instante al abrir la página
  function copiaGuardada() {
    if (modo === 'demo') return null;
    var c = leerLS(CLAVE_COPIA, null);
    if (!c || !c.datos) return null;
    descomprimir(c.datos);
    c.datos.scriptViejo = compararVersion(c.datos.version, CFG.VERSION_SCRIPT_MINIMA) < 0;
    return { datos: c.datos, leidoEn: c.leidoEn || Date.parse(c.datos.leido) || 0 };
  }

  // ------------------------------------------------------------ cola de envíos
  var cola = leerLS(CLAVE_COLA, []);
  var procesando = false;
  var oyentes = [];

  function avisar(evento) { oyentes.forEach(function (f) { try { f(evento); } catch (e) {} }); }
  function persistir() { guardarLS(CLAVE_COLA, cola); }
  function nuevoId() { return 'F' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8); }

  function encolar(pedido) {
    pedido.idEnvio = pedido.idEnvio || nuevoId();
    pedido.intentos = 0;
    pedido.encolado = new Date().toISOString();
    cola.push(pedido);
    persistir();
    avisar({ tipo: 'cola', pendientes: cola.length });
    procesar();
    return pedido.idEnvio;
  }

  function enviar(pedido) {
    // Solo viaja lo que la planilla necesita (la copia del formulario queda en esta compu)
    var cuerpo = { accion: 'guardar', tipo: pedido.tipo, idEnvio: pedido.idEnvio, usuario: pedido.usuario, cabecera: pedido.cabecera, lineas: pedido.lineas };
    if (modo === 'demo') return demora(function () { return window.DEMO_GUARDAR(JSON.parse(JSON.stringify(cuerpo))); }, 600);
    return postear(cuerpo, 60000);
  }

  // Un envío con error queda en pausa (no traba a los que vienen atrás) hasta que se toque Reintentar
  function procesar() {
    if (procesando) return;
    var p = cola.filter(function (x) { return !x.pausado; })[0];
    if (!p) return;
    procesando = true;
    enviar(p).then(function (res) {
      if (res && res.ok) {
        cola = cola.filter(function (x) { return x.idEnvio !== p.idEnvio; }); persistir();
        avisar({ tipo: 'guardado', pedido: p, duplicado: !!res.duplicado, advertencia: res.advertencia || '', pendientes: cola.length });
        procesando = false;
        procesar();
      } else {
        // Error de datos (no de conexión): no tiene sentido reintentar solo
        p.error = (res && res.error) || 'Error desconocido';
        p.errorTipo = clasificar(res);
        p.errorCampo = (res && res.campo) || '';
        p.errorLinea = res && typeof res.linea === 'number' ? res.linea : null;
        p.pausado = !/ocupada/i.test(p.error);
        p.intentos++; persistir();
        avisar({ tipo: 'error', pedido: p, pendientes: cola.length });
        procesando = false;
        if (p.pausado) procesar(); else setTimeout(procesar, 8000);
      }
    }).catch(function (err) {
      p.intentos++; p.error = err.message; persistir();
      avisar({ tipo: 'reintento', pedido: p, pendientes: cola.length });
      procesando = false;
      setTimeout(procesar, Math.min(60000, 4000 * Math.pow(2, Math.min(p.intentos, 4))));
    });
  }

  // 'dato' = algo de lo cargado está mal · 'sistema' = la planilla, permisos o Google (lo cargado está bien).
  // Los scripts viejos no mandan el tipo: se deduce del mensaje.
  function clasificar(res) {
    if (res && (res.tipo === 'dato' || res.tipo === 'sistema')) return res.tipo;
    var t = String((res && res.error) || '');
    return /no encuentro oc|no existe en la base|falta el n° de factura|no tiene líneas|cantidad/i.test(t) ? 'dato' : 'sistema';
  }

  function reintentar() {
    cola.forEach(function (x) { x.pausado = false; });
    persistir();
    procesar();
  }
  // NUEVO 1.17.0 (🔄): reintenta ya las que esperan por falta de conexión; las que tienen un error en lo
  // cargado siguen esperando a que se corrijan
  function reintentarConexion() {
    cola.forEach(function (x) { if (x.errorTipo !== 'dato') x.pausado = false; });
    persistir();
    procesar();
  }

  // Saca un envío de la cola y lo devuelve (para volver a cargarlo en el formulario)
  function sacar(idEnvio) {
    var p = cola.filter(function (x) { return x.idEnvio === idEnvio; })[0] || null;
    if (p) descartar(idEnvio);
    return p;
  }

  function descartar(idEnvio) {
    cola = cola.filter(function (p) { return p.idEnvio !== idEnvio; });
    persistir();
    avisar({ tipo: 'cola', pendientes: cola.length });
  }

  // ------------------------------------------------------------ PDF en Drive
  // No pasa por la cola: es una acción que la persona espera ver terminar.
  function exportar(p) {
    if (modo === 'demo') {
      return demora(function () {
        var hojas = p.que === 'ambos' ? ['memo', 'orden'] : [p.que];
        return { ok: true, prueba: true, archivos: hojas.map(function (h) { return { nombre: h + ' - ' + p.factura + ' - ' + p.proveedor + '.pdf', urlCarpeta: '#', urlArchivo: '#' }; }) };
      }, 800);
    }
    return postear({ accion: 'exportar', tipo: p.tipo, que: p.que, factura: p.factura, proveedor: p.proveedor }, 90000)
      .then(function (r) { if (!r.ok) throw new Error(r.error || 'El script devolvió un error'); return r; });
  }

  // ------------------------------------------------------------ cambios en las bases
  function bases(p) {
    if (modo === 'demo') return demora(function () { return window.DEMO_BASES(JSON.parse(JSON.stringify(p))); }, 500)
      .then(function (r) { if (!r.ok) throw new Error(r.error); return r; });
    p.accion = 'bases';
    return postear(p, 60000).then(function (r) { if (!r.ok) throw new Error(r.error || 'El script devolvió un error'); return r; });
  }

  // ------------------------------------------------------------ editar / eliminar facturas cargadas
  function facturas(p) {
    if (modo === 'demo') return demora(function () { return window.DEMO_FACTURAS(JSON.parse(JSON.stringify(p))); }, 500)
      .then(function (r) { if (!r.ok) throw new Error(r.error); return r; });
    p.accion = 'facturas';
    return postear(p, 60000).then(function (r) { if (!r.ok) throw new Error(r.error || 'El script devolvió un error'); return r; });
  }

  // ------------------------------------------------------------ escuelas (NUEVO 1.13.0)
  // Instituciones agregadas a mano. Si el script es 1.8.0 o más nuevo se guardan en la pestaña ESCUELAS
  // (las ven todas las compus); si no, quedan guardadas solo en esta compu.
  var CLAVE_ESCUELAS = 'facturacion-escuelas-extra' + sufijo;
  function escuelasLocales() { return leerLS(CLAVE_ESCUELAS, []); }
  function agregarEscuelas(nombres, enPlanilla) {
    var guardarLocal = function () {
      var ya = escuelasLocales();
      nombres.forEach(function (n) { if (ya.indexOf(n) < 0) ya.push(n); });
      guardarLS(CLAVE_ESCUELAS, ya);
      return { ok: true, local: true, agregadas: nombres };
    };
    if (modo === 'demo' || !enPlanilla) return Promise.resolve(guardarLocal());
    var u = window.PORTAL_3F_USER || {};
    return postear({ accion: 'escuelas', nombres: nombres, usuario: u.email || u.nombre || '' }, 45000)
      .then(function (r) { if (!r.ok) throw new Error(r.error || 'El script devolvió un error'); return r; })
      .catch(function (e) { var r = guardarLocal(); r.error = e.message; return r; });
  }

  // NUEVO 1.15.0: subir el PDF de una factura a Drive (script 1.9.0). Devuelve { url, nombre }.
  function subirPdf(archivo) {
    return new Promise(function (ok, mal) {
      var lector = new FileReader();
      lector.onerror = function () { mal(new Error('No pude leer el archivo')); };
      lector.onload = function () { ok(String(lector.result).split(',')[1] || ''); };
      lector.readAsDataURL(archivo);
    }).then(function (base64) {
      if (modo === 'demo') return demora({ ok: true, url: 'https://drive.google.com/file/d/DEMO-' + Date.now() + '/view', nombre: archivo.name, carpeta: 'DEMO' }, 900);
      var u = window.PORTAL_3F_USER || {};
      return postear({ accion: 'pdf', nombre: archivo.name, base64: base64, usuario: u.email || u.nombre || '' }, 180000);
    }).then(function (r) { if (!r || !r.ok) throw new Error((r && r.error) || 'El script devolvió un error'); return r; });
  }

  // Borrar instituciones de la lista. Con script 1.8.1 o más nuevo se borran de la pestaña ESCUELAS;
  // si no, se ocultan solo en esta compu.
  var CLAVE_OCULTAS = 'facturacion-escuelas-ocultas' + sufijo;
  function borrarEscuelas(nombres, enPlanilla) {
    var clave = function (t) { return String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim(); };
    var ks = nombres.map(clave);
    guardarLS(CLAVE_ESCUELAS, escuelasLocales().filter(function (n) { return ks.indexOf(clave(n)) < 0; }));
    var ocultarLocal = function () {
      var o = leerLS(CLAVE_OCULTAS, []);
      ks.forEach(function (k) { if (o.indexOf(k) < 0) o.push(k); });
      guardarLS(CLAVE_OCULTAS, o);
      return { ok: true, local: true, borradas: nombres };
    };
    if (modo === 'demo' || !enPlanilla) return Promise.resolve(ocultarLocal());
    var u = window.PORTAL_3F_USER || {};
    return postear({ accion: 'escuelas', op: 'borrar', nombres: nombres, usuario: u.email || u.nombre || '' }, 45000)
      .then(function (r) { if (!r.ok) throw new Error(r.error || 'El script devolvió un error'); return r; })
      .catch(function (e) { var r = ocultarLocal(); r.error = e.message; return r; });
  }
  function escuelasOcultas() { return leerLS(CLAVE_OCULTAS, []); }

  // ------------------------------------------------------------ modo prueba
  function activarPrueba(si) {
    try {
      if (si) localStorage.setItem('facturacion-modo-prueba', '1');
      else { localStorage.removeItem('facturacion-modo-prueba'); localStorage.removeItem('facturacion-planilla'); }
    } catch (e) {}
    location.reload();
  }

  function elegirPlanilla(p) {
    try { localStorage.setItem('facturacion-planilla', p || 'sae'); } catch (e) {}
    location.reload();
  }

  // Franja rayada arriba de todo mientras no se esté usando la planilla oficial.
  // planilla = { nombre } cuando ya se leyó (sirve para avisar si SCRIPT_URL apunta a una copia de prueba)
  function pintarFranja(planilla) {
    var texto = '', boton = false;
    var deQuien = planillaElegida !== 'sae' ? ' de ' + PLANILLAS[planillaElegida].nombre : '';
    if (modo === 'prueba') { texto = 'MODO PRUEBA — lo que guardes va a la planilla de prueba' + deQuien + (planilla ? ' (' + planilla.nombre + ')' : '') + ', no a la planilla oficial.'; boton = true; }
    else if (modo === 'demo' && deQuien) { texto = 'MODO PRUEBA' + deQuien + ' — todavía no está conectada su planilla de prueba: datos inventados, no se guarda nada.'; boton = true; }
    else if (modo === 'demo' && pruebaElegida) { texto = 'MODO PRUEBA — datos inventados: no se guarda nada en ninguna planilla.'; boton = true; }
    else if (modo === 'demo') { texto = 'MODO PRUEBA — no hay planilla conectada (falta SCRIPT_URL en js/config.js): datos inventados, no se guarda nada.'; }
    else if (planilla && /prueba/i.test(planilla.nombre)) { texto = 'Conectada a una planilla de PRUEBA: "' + planilla.nombre + '". Lo que guardes no va a la planilla oficial.'; }
    var f = document.getElementById('franjaPrueba');
    if (!texto) { if (f) f.remove(); return; }
    if (!f) { f = document.createElement('div'); f.id = 'franjaPrueba'; f.className = 'franja-prueba no-print'; f.setAttribute('role', 'status'); document.body.insertBefore(f, document.body.firstChild); }
    f.innerHTML = '<span>🧪 ' + texto.replace(/[&<>"]/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }) + '</span>' +
      (boton ? '<button type="button" id="btnSalirPrueba">Salir del modo prueba</button>' : '');
    var b = document.getElementById('btnSalirPrueba');
    if (b) b.addEventListener('click', function () { activarPrueba(false); });
  }

  var planillaElegida = planilla;
  window.addEventListener('online', procesar);

  window.Datos = {
    modo: modo,
    modoPrueba: modo !== 'real',
    pruebaElegida: pruebaElegida,
    planilla: planilla,
    planillas: PLANILLAS,
    elegirPlanilla: elegirPlanilla,
    hayPlanillaPrueba: !!CFG.SCRIPT_URL_PRUEBA,
    cargar: cargar,
    pedir: pedir,
    encolar: encolar,
    procesar: procesar,
    descartar: descartar,
    sacar: sacar,
    reintentar: reintentar,
    reintentarConexion: reintentarConexion,
    leerPlan: leerPlan,
    leerCatalogo: leerCatalogo,
    entregas: entregas,
    planEntregas: planEntregas,
    grupos: grupos,
    gruposLocales: function () { return gruposLocales(); },
    plan: plan,
    guardarTexto: guardarTexto,
    exportar: exportar,
    facturas: facturas,
    agregarEscuelas: agregarEscuelas,
    borrarEscuelas: borrarEscuelas,
    subirPdf: subirPdf,
    copiaGuardada: copiaGuardada,
    claveLocal: function (k) { return k + sufijo; },
    escuelasLocales: escuelasLocales,
    escuelasOcultas: escuelasOcultas,
    bases: bases,
    activarPrueba: activarPrueba,
    pintarFranja: pintarFranja,
    compararVersion: compararVersion,
    pendientes: function () { return cola.slice(); },
    pendientesDe: function (m, pl) { return leerLS('facturacion-cola-v1' + (m === 'real' ? '' : '-' + m) + (pl && pl !== 'sae' ? '-' + pl : ''), []); },
    alCambiar: function (f) { oyentes.push(f); }
  };
})();
