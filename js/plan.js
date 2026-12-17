/* Planificación (NUEVO 1.23.0)
   Armar y completar un plan de "pedido por institución" (librería, limpieza, kits…) antes de que exista
   la OC: renglones y sub-renglones, instituciones, cantidades, adjudicación y, al final, la OC, que carga
   los contratos en la base. Cada plan es una pestaña de la planilla ("492 - LIBRERIA 2"), con el mismo
   formato que las de hoy. Todo se guarda solo mientras se escribe.
   app.js llama a Planificacion.iniciar(ctx) una vez y a Planificacion.pintar() cuando cambian los datos. */
(function () {
  'use strict';
  var C = null;               // contexto que pasa app.js (helpers y datos)
  var P = null;               // plan abierto (lo que devuelve el script)
  var vista = 'cantidades';   // sub-pestaña abierta
  var cola = {}, timer = null, guardando = false, pendiente = false;
  var CAT_SCRIPT = null, elegido = null, catSel = {}, catFiltro = '';   // NUEVO 1.24.0: catálogo de ítems

  function $(id) { return document.getElementById(id); }
  function esc(t) { return C.esc(t); }
  function claveLS() { return 'facturacion-plan-pend-' + (P ? P.pestana : ''); }

  // ------------------------------------------------------------ lista de planes
  function planes() {
    var D = C.D(); var ped = D && D.pedidos;
    return ped && !Array.isArray(ped) && ped.pestanas ? ped.pestanas.filter(function (x) { return x.estado !== 'no'; }) : [];
  }
  function hayPlanificacion() { var D = C.D(); return !!(D && D.pedidos && !Array.isArray(D.pedidos)); }

  function pintar() {
    var pc = window.PlanContrato && PlanContrato.disponible();
    $('pestanaPlan').hidden = !hayPlanificacion() && !pc;
    if (window.PlanContrato) PlanContrato.pintar();
    if (window.PlanContrato && PlanContrato.abierto()) return;
    if (P) { pintarFaltas(); return; }
    if (!hayPlanificacion()) return;
    var L = planes();
    $('planLista').innerHTML = (L.length ? L.map(function (x) {
      return '<div class="plan-card"><div><strong>' + esc(x.pestana) + '</strong><div class="sub">' +
        (x.renglones != null ? x.renglones + ' renglones · ' + x.instituciones + ' instituciones · ' : '') +
        (x.estado === 'ok' ? 'Adjudicado: ' + esc(x.detalle) : '⏳ Sin adjudicar todavía') + '</div></div>' +
        '<button type="button" class="btn btn-primary btn-sm" data-abrir-plan="' + esc(x.pestana) + '">Abrir</button></div>';
    }).join('') : '<div class="vacio">Todavía no hay planes. Creá el primero con "＋ Nuevo plan".</div>');
    $('planEditor').hidden = true; $('planInicio').hidden = false;
  }

  function abrir(pestana) {
    C.toastGirando('Abriendo "' + pestana + '"…');
    Datos.leerPlan(pestana).then(function (r) {
      C.quitarToastGirando();
      P = r; cola = leerPend();
      $('planInicio').hidden = true; $('planEditor').hidden = false;
      $('planTitulo').textContent = '📝 ' + r.pestana;
      pintarEditor();
      cargarCatalogo();
      if (Object.keys(cola).length) { estadoGuardado('pend'); programar(); } else estadoGuardado('ok');
    }).catch(function (err) { C.quitarToastGirando(); C.toast('❌ No pude abrir el plan: ' + err.message, 'error'); });
  }
  function cerrar() { ponerGrande(false); if (Object.keys(cola).length) guardarYa(); P = null; pintar(); }

  // ------------------------------------------------------------ guardado automático
  function leerPend() { try { return JSON.parse(localStorage.getItem(claveLS()) || '{}'); } catch (e) { return {}; } }
  function guardarPend() { try { if (Object.keys(cola).length) localStorage.setItem(claveLS(), JSON.stringify(cola)); else localStorage.removeItem(claveLS()); } catch (e) {} }
  function estadoGuardado(e, txt) {
    var el = $('planGuardado');
    var m = { ok: ['verde', '✅ Guardado'], pend: ['naranja', '✏️ Sin guardar…'], guardando: ['azul', '⏳ Guardando…'], error: ['rojo', '⚠️ ' + (txt || 'No se pudo guardar: se reintenta')] }[e];
    el.className = 'pill ' + m[0]; el.textContent = m[1] + (e === 'ok' ? ' · ' + new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }) : '');
  }
  // cambio = { f, c, v, cod, cc, texto }
  function anotarCambio(ch) {
    cola[ch.f + ':' + ch.c] = ch; guardarPend(); estadoGuardado('pend'); programar();
    clearTimeout(anotarCambio._t); anotarCambio._t = setTimeout(pintarFaltas, 500);
  }

  // ---- qué le falta al plan (NUEVO 1.25.0): una línea chica que se actualiza sola
  var faltasAbiertas = false;
  function faltas() {
    var L = [], ps = principales(), vivos = ps.filter(function (f) { return !f.fracaso; });
    var lista = function (fs) { var c = fs.map(codigoTxt); return c.slice(0, 12).join(', ') + (c.length > 12 ? ' y ' + (c.length - 12) + ' más' : ''); };
    var sinDet = ps.filter(function (f) { return !String(f.detalle || '').trim(); });
    if (!ps.length) L.push({ v: 'renglones', t: 'no tiene renglones', n: 1 });
    if (sinDet.length) L.push({ v: 'renglones', t: sinDet.length + ' sin detalle', d: 'Renglones ' + lista(sinDet), n: sinDet.length });
    if (!P.instituciones.length) L.push({ v: 'instituciones', t: 'no tiene instituciones', n: 1 });
    else {
      var sinCant = vivos.filter(function (f) { return !totalFila(f); });
      if (sinCant.length) L.push({ v: 'cantidades', t: sinCant.length + ' sin cantidades', d: 'Renglones ' + lista(sinCant), n: sinCant.length });
    }
    var sinProv = vivos.filter(function (f) { return !String(f.adj || '').trim(); });
    if (sinProv.length) L.push({ v: 'adjudicacion', t: sinProv.length + ' sin proveedor', d: 'Renglones ' + lista(sinProv), n: sinProv.length });
    var sinPrecio = vivos.filter(function (f) { return String(f.adj || '').trim() && !(f.precio > 0); });
    if (sinPrecio.length) L.push({ v: 'adjudicacion', t: sinPrecio.length + ' sin precio', d: 'Renglones ' + lista(sinPrecio), n: sinPrecio.length });
    var provs = {};
    vivos.forEach(function (f) { if (String(f.adj || '').trim()) provs[C.normal(f.adj)] = f.adj; });
    var sinOC = Object.keys(provs).filter(function (k) {
      var ped = C.pedidosLista().filter(function (x) { return x.pestana === P.pestana && C.normal(x.adj) === k; })[0];
      return !(ped && C.contratoDePedido(ped));
    });
    if (sinOC.length) L.push({ v: 'oc', t: sinOC.length + (sinOC.length === 1 ? ' OC sin cargar' : ' OC sin cargar'), d: sinOC.map(function (k) { return provs[k]; }).join(' · '), n: sinOC.length });
    if (controlOn()) {   // NUEVO 1.28.0: renglones que no cierran con el total a distribuir
      var noCierran = P.filas.filter(function (f) { var d = faltaDist(f); return d !== null && d !== 0; });
      if (noCierran.length) L.push({ v: 'cantidades', t: noCierran.length + (noCierran.length === 1 ? ' no cierra' : ' no cierran') + ' con el total a distribuir', d: 'Renglones ' + lista(noCierran), n: noCierran.length });
    }
    // sugerencia (no cuenta como falta): sub-renglones sin cantidad
    var subsVacios = P.filas.filter(function (f) { return f.sub && P.instituciones.length && !totalFila(f); });
    if (subsVacios.length) L.push({ v: 'cantidades', t: subsVacios.length + ' sub-renglones sin cantidad', d: lista(subsVacios), n: subsVacios.length, sug: true });
    return L;
  }
  function pintarFaltas() {
    if (!P) return;
    var L = faltas(), reales = L.filter(function (x) { return !x.sug; }), caja = $('planFalta');
    var porVista = {}; reales.forEach(function (x) { porVista[x.v] = true; });
    document.querySelectorAll('#planSubTabs [data-plan-vista]').forEach(function (b) { b.classList.toggle('con-falta', !!porVista[b.dataset.planVista]); b.title = porVista[b.dataset.planVista] ? 'Acá falta completar algo' : ''; });
    if (!L.length) { caja.innerHTML = '<span class="falta-ok">✅ Completo</span>'; return; }
    caja.innerHTML = '<button type="button" class="falta-linea" data-faltas aria-expanded="' + faltasAbiertas + '">' +
      (reales.length ? '<span class="falta-punto"></span>Falta: ' + reales.map(function (x) { return esc(x.t); }).join(' · ') : '✅ Completo') +
      (L.length > reales.length ? '<span class="falta-sug"> · ' + L.filter(function (x) { return x.sug; }).map(function (x) { return esc(x.t); }).join(' · ') + '</span>' : '') +
      ' <span class="falta-flecha">' + (faltasAbiertas ? '▴' : '▾') + '</span></button>' +
      (faltasAbiertas ? '<div class="falta-detalle">' + L.map(function (x) {
        return '<button type="button" class="falta-item' + (x.sug ? ' sug' : '') + '" data-ir-vista="' + x.v + '"><strong>' + esc(x.t) + '</strong>' + (x.d ? ' <span>' + esc(x.d) + '</span>' : '') + ' <span class="falta-ir">ir →</span></button>';
      }).join('') + '</div>' : '');
  }
  function programar() { clearTimeout(timer); timer = setTimeout(guardarYa, 1400); }
  function guardarYa() {
    if (!P) return;
    if (guardando) { pendiente = true; return; }
    var lote = cola, claves = Object.keys(lote); if (!claves.length) return;
    cola = {}; guardando = true; estadoGuardado('guardando');
    var pest = P.pestana;
    Datos.plan({ op: 'celdas', pestana: pest, usuario: C.usuario(), cambios: claves.map(function (k) { return lote[k]; }), resumen: claves.length + ' cambio(s)' })
      .then(function (r) {
        guardando = false; guardarPend();
        if (r.saltadas) C.toast('ℹ️ ' + r.saltadas + ' celda(s) tienen fórmula en la planilla y no se tocaron', 'ok');
        if (Object.keys(cola).length || pendiente) { pendiente = false; programar(); estadoGuardado('pend'); } else estadoGuardado('ok');
      }).catch(function (err) {
        guardando = false;
        claves.forEach(function (k) { if (!cola[k]) cola[k] = lote[k]; });   // vuelven a la cola
        guardarPend(); estadoGuardado('error', err.message);
        if (/la pestaña cambió/i.test(err.message)) C.toast('⚠️ ' + err.message, 'error');
        else { clearTimeout(timer); timer = setTimeout(guardarYa, 8000); }
      });
  }
  // operaciones que cambian filas o columnas: primero se guarda lo pendiente, después se relee el plan
  function operar(obj, txtOk) {
    return new Promise(function (ok) {
      var esperar = function () { if (guardando || Object.keys(cola).length) { guardarYa(); setTimeout(esperar, 500); } else ok(); };
      esperar();
    }).then(function () {
      C.toastGirando('Guardando en la planilla…');
      return Datos.plan(Object.assign({ pestana: P ? P.pestana : '', usuario: C.usuario() }, obj));
    }).then(function (r) {
      C.quitarToastGirando();
      if (r.plan) { P = r.plan; pintarEditor(); }
      if (txtOk) C.toast(txtOk, 'ok');
      estadoGuardado('ok');
      return r;
    }).catch(function (err) { C.quitarToastGirando(); C.toast('❌ ' + err.message, 'error'); throw err; });
  }

  // ------------------------------------------------------------ editor
  function principales() { return P.filas.filter(function (f) { return !f.sub; }); }
  // CAMBIO 1.27.1: los sub-renglones de cada renglón se calculan una vez (antes se buscaban celda por celda)
  var cacheSubs = { p: null, n: -1, m: {} };
  function subsDe(f) {
    if (cacheSubs.p !== P || cacheSubs.n !== P.filas.length) {
      var m = {}; P.filas.forEach(function (x) { if (x.sub) (m[x.pliego] = m[x.pliego] || []).push(x); });
      cacheSubs = { p: P, n: P.filas.length, m: m };
    }
    return cacheSubs.m[f.pliego] || [];
  }
  function valor(f, i) {
    var subs = f.sub ? [] : subsDe(f);
    if (subs.length) return subs.reduce(function (t, s) { return t + (Number(s.cant[i]) || 0); }, 0);
    return Number(f.cant[i]) || 0;
  }
  function totalFila(f) { var t = 0; P.instituciones.forEach(function (_, i) { t += valor(f, i); }); return t; }
  function codigoTxt(f) { return String(f.codigo).replace(/\.00$|,00$/, ''); }

  function pintarEditor() {
    document.querySelectorAll('#planSubTabs [data-plan-vista]').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.planVista === vista ? 'true' : 'false'); });
    var n = principales().length, nsub = P.filas.length - n;
    $('planResumen').textContent = n + ' renglones' + (nsub ? ' (+' + nsub + ' sub-renglones)' : '') + ' · ' + P.instituciones.length + ' instituciones';
    pintarFaltas();
    ({ renglones: vRenglones, instituciones: vInstituciones, cantidades: vCantidades, adjudicacion: vAdjudicacion, oc: vOC })[vista]();
  }

  // ---- 1. Renglones
  function vRenglones() {
    var sig = principales().reduce(function (m, f) { return Math.max(m, +f.pliego || 0); }, 0) + 1;
    $('planCuerpo').innerHTML =
      '<p class="card-subtitle">Cada renglón puede tener <strong>sub-renglones</strong> (colores, tamaños, modelos…). Se factura el renglón; los sub-renglones dicen qué lleva cada institución. Si un renglón tiene sub-renglones, su cantidad es la suma de ellos.</p>' +
      '<div class="plan-agregar"><input id="prNum" value="' + sig + '" aria-label="N° de renglón" title="N° de renglón (12) o de sub-renglón (12.01)">' +
      '<input id="prUni" value="UNIDAD" aria-label="Unidad"><div class="cat-caja"><input id="prDet" placeholder="🔎 Buscá un ítem ya pedido (ej: marcador, témpera) o escribí uno nuevo…" aria-label="Detalle" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="catSug">' +
      '<div id="catSug" class="cat-sug" role="listbox" hidden></div></div>' +
      '<button type="button" class="btn btn-primary btn-sm" id="prAgregar">＋ Agregar</button></div>' +
      '<div id="prSubs" class="cat-subs" hidden></div>' +
      '<details class="plan-pegar" id="catVarios"' + (catAbierto ? ' open' : '') + '><summary>📚 Agregar varios del catálogo</summary><div id="catVariosCuerpo"></div></details>' +
      '<details class="plan-pegar"><summary>📋 Pegar varios desde Excel</summary><p class="sub">Una fila por renglón: N° · Unidad · Detalle (copiadas tal cual del Excel, separadas por tabulación). Para un sub-renglón, el N° con punto: 12.01.</p>' +
      '<textarea id="prPegar" rows="5" placeholder="12&#9;UNIDAD&#9;Témpera 250 g&#10;12.01&#9;UNIDAD&#9;rojo"></textarea><button type="button" class="btn btn-secondary btn-sm" id="prPegarOk">Agregar las filas pegadas</button></details>' +
      '<div class="tabla-caja"><table class="tabla-chica plan-tabla"><thead><tr><th>N°</th><th>Unidad</th><th>Detalle</th><th>Sub-renglones de…</th><th></th></tr></thead><tbody>' +
      P.filas.map(function (f) {
        var subs = f.sub ? [] : subsDe(f);
        return '<tr class="' + (f.sub ? 'es-sub' : '') + '"><td>' + (f.sub ? '↳ ' : '') + esc(codigoTxt(f)) + '</td>' +
          '<td><input data-campo-plan="unidad" data-fila="' + f.fila + '" value="' + esc(f.unidad) + '"' + (P.columnas.unidad ? '' : ' disabled') + '></td>' +
          '<td><input data-campo-plan="detalle" data-fila="' + f.fila + '" value="' + esc(f.detalle) + '"></td>' +
          '<td>' + (f.sub ? '' : (subs.length ? '<input data-campo-plan="aclaracion" data-fila="' + f.fila + '" value="' + esc(f.aclaracion) + '" placeholder="ej: color, tamaño…" list="planAclaraciones">' : '<span class="sub">—</span>')) + '</td>' +
          '<td class="nw">' + (f.sub ? '' : '<button type="button" class="btn-x" data-sub-de="' + f.fila + '" title="Agregar un sub-renglón">＋ sub</button>') +
          '<button type="button" class="btn-x" data-borrar-ren="' + f.fila + '" title="Borrar este renglón">🗑</button></td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<datalist id="planAclaraciones"><option value="Color"><option value="Tamaño"><option value="Modelo"><option value="Número"><option value="Variante"></datalist>';
    elegido = null; pintarVarios();
  }
  // ---- catálogo de ítems ya pedidos (NUEVO 1.24.0)
  var catAbierto = false;
  function cargarCatalogo() {
    if (CAT_SCRIPT) return;
    Datos.leerCatalogo().then(function (r) { CAT_SCRIPT = r.items || []; if (P && vista === 'renglones') { pintarVarios(); } });
  }
  // junta lo del script (todas las pestañas de pedido) con lo que la página ya tiene: la base y el plan abierto
  function catalogo() {
    var m = {}, D = C.D() || {};
    var meter = function (det, o) {
      var k = C.normal(det); if (!k || k.length < 3) return;
      var it = m[k] || (m[k] = { detalle: det, unidad: '', veces: 0, subs: [], precio: 0, proveedor: '', cant: 0, de: {} });
      if (o.de && !it.de[o.de]) { it.de[o.de] = 1; it.veces++; }
      if (o.unidad && !it.unidad) it.unidad = o.unidad;
      (o.subs || []).forEach(function (x) { if (x && it.subs.indexOf(x) < 0) it.subs.push(x); });
      if (o.precio > 0 && !it.precio) { it.precio = o.precio; it.proveedor = o.proveedor || ''; }
      it.cant += o.cant || 0;
    };
    (CAT_SCRIPT || []).forEach(function (x) { meter(x.detalle, { unidad: x.unidad, subs: x.subs, precio: x.precio, proveedor: x.proveedor, cant: x.cant }); var it = m[C.normal(x.detalle)]; if (it) { (x.pestanas || []).forEach(function (pp) { if (P && pp === P.pestana) return; if (!it.de[pp]) { it.de[pp] = 1; it.veces++; } }); } });
    (D.pedidos && D.pedidos.lista || []).forEach(function (pd) { if (P && pd.pestana === P.pestana) return; (pd.renglones || []).forEach(function (r) { meter(r.detalle, { de: pd.pestana, subs: (r.colores || []).map(function (c) { return c.detalle; }), precio: r.precio, proveedor: pd.adj }); }); });
    (D.renglones || []).forEach(function (r) { meter(r.detalle, { de: 'SUM ' + r.sum, precio: r.precio, proveedor: r.proveedor, cant: r.unidades }); });
    if (P) P.filas.forEach(function (f) { if (!f.sub) meter(f.detalle, { unidad: f.unidad, subs: subsDe(f).map(function (x) { return x.detalle; }) }); });
    var enPlan = {}; if (P) P.filas.forEach(function (f) { if (!f.sub) enPlan[C.normal(f.detalle)] = codigoTxt(f); });
    return Object.keys(m).map(function (k) { var it = m[k]; it.clave = k; it.enPlan = enPlan[k] || ''; return it; })
      .sort(function (a, b) { return b.veces - a.veces || b.cant - a.cant || (a.detalle < b.detalle ? -1 : 1); });
  }
  function buscarCat(q, max) {
    var pal = C.normal(q).split(' ').filter(Boolean); if (!pal.length) return [];
    return catalogo().filter(function (it) { return pal.every(function (w) { return it.clave.indexOf(w) >= 0; }); }).slice(0, max || 12);
  }
  function infoCat(it) {
    return [it.unidad || '', it.veces ? 'en ' + it.veces + (it.veces === 1 ? ' pedido' : ' pedidos') : '', it.precio ? 'último ' + C.plata(it.precio) + (it.proveedor ? ' (' + it.proveedor + ')' : '') : '', it.subs.length ? it.subs.length + ' sub-renglones' : '']
      .filter(Boolean).join(' · ');
  }
  function resaltar(txt, q) {
    var t = esc(txt), pal = C.normal(q).split(' ').filter(function (w) { return w.length > 1; });
    if (!pal.length) return t;
    // marca las palabras buscadas sin depender de tildes: se compara letra a letra sobre la versión normalizada
    var n = C.normal(txt), marcas = new Array(txt.length).fill(false);
    if (n.length !== txt.length) return t;
    pal.forEach(function (w) { var i = n.indexOf(w); while (i >= 0) { for (var k = i; k < i + w.length; k++) marcas[k] = true; i = n.indexOf(w, i + 1); } });
    var out = '', dentro = false;
    for (var i = 0; i < txt.length; i++) { if (marcas[i] && !dentro) { out += '<mark>'; dentro = true; } if (!marcas[i] && dentro) { out += '</mark>'; dentro = false; } out += esc(txt[i]); }
    return out + (dentro ? '</mark>' : '');
  }
  var sugIdx = -1, sugLista = [];
  function pintarSug() {
    var q = $('prDet').value, caja = $('catSug');
    sugLista = q.trim().length >= 2 ? buscarCat(q, 12) : [];
    if (!sugLista.length) { caja.hidden = true; $('prDet').setAttribute('aria-expanded', 'false'); return; }
    if (sugIdx >= sugLista.length) sugIdx = sugLista.length - 1;
    caja.innerHTML = sugLista.map(function (it, i) {
      return '<div class="cat-op' + (i === sugIdx ? ' activo' : '') + (it.enPlan ? ' ya' : '') + '" role="option" data-sug="' + i + '"><div>' + resaltar(it.detalle, q) + '</div>' +
        '<div class="sub">' + esc(infoCat(it)) + (it.enPlan ? ' · <strong>ya está en el renglón ' + esc(it.enPlan) + '</strong>' : '') + '</div></div>';
    }).join('') + '<div class="cat-pie sub">↑↓ para moverte · Enter para elegir · Esc para cerrar' + (CAT_SCRIPT ? '' : ' · cargando el catálogo completo…') + '</div>';
    caja.hidden = false; $('prDet').setAttribute('aria-expanded', 'true');
  }
  function elegir(it) {
    elegido = it; $('prDet').value = it.detalle; if (it.unidad) $('prUni').value = it.unidad;
    $('catSug').hidden = true; sugIdx = -1;
    var caja = $('prSubs');
    if (it.subs.length) {
      caja.innerHTML = '<label class="chk"><input type="checkbox" id="prConSubs" checked> Crear también sus sub-renglones:</label> ' +
        it.subs.map(function (x, i) { return '<label class="chip-filtro"><input type="checkbox" data-sub-cat="' + i + '" checked> ' + esc(x) + '</label>'; }).join(' ');
      caja.hidden = false;
    } else { caja.hidden = true; caja.innerHTML = ''; }
    if (it.enPlan) C.toast('ℹ️ Ese ítem ya está en el renglón ' + it.enPlan + ' de este plan', 'ok');
    $('prAgregar').focus();
  }
  function subsElegidos() {
    if (!elegido || !elegido.subs.length || !$('prConSubs') || !$('prConSubs').checked) return [];
    return elegido.subs.filter(function (_, i) { var c = document.querySelector('[data-sub-cat="' + i + '"]'); return c && c.checked; });
  }
  // varios renglones de una (con sus sub-renglones), en una sola llamada al script
  function agregarVarios(items, desde) {
    var lista = [], n = desde;
    items.forEach(function (x) {
      var cod = String(n++);
      lista.push({ codigo: cod, unidad: x.unidad || 'UNIDAD', detalle: x.detalle });
      (x.subs || []).forEach(function (sd, k) { lista.push({ codigo: cod + '.' + ('0' + (k + 1)).slice(-2), unidad: x.unidad || 'UNIDAD', detalle: sd }); });
    });
    return operar({ op: 'renglones', renglones: lista }).then(function (r) {
      if (r.errores && r.errores.length) C.toast('⚠️ No se pudieron agregar: ' + r.errores.join(' · '), 'error');
      else C.toast('✅ Se agregaron ' + items.length + ' renglones' + (lista.length > items.length ? ' (+' + (lista.length - items.length) + ' sub-renglones)' : ''), 'ok');
      return r;
    });
  }
  function pintarVarios() {
    var cuerpo = $('catVariosCuerpo'); if (!cuerpo) return;
    var todos = catalogo(), q = C.normal(catFiltro);
    var lista = todos.filter(function (it) { return !q || q.split(' ').every(function (w) { return it.clave.indexOf(w) >= 0; }); });
    var n = Object.keys(catSel).length;
    cuerpo.innerHTML = '<p class="sub">' + todos.length + ' ítems ya pedidos' + (CAT_SCRIPT ? '' : ' (cargando el resto…)') + ', primero los más pedidos. Marcá los que querés y se agregan al final, numerados en orden, con sus sub-renglones.</p>' +
      '<div class="filtros-linea"><input id="catFiltro" placeholder="Filtrar el catálogo…" value="' + esc(catFiltro) + '">' +
      '<button type="button" class="btn btn-primary btn-sm" id="catAgregar"' + (n ? '' : ' disabled') + '>＋ Agregar ' + (n ? 'los ' + n + ' marcados' : 'los marcados') + '</button>' +
      (n ? '<button type="button" class="btn btn-secondary btn-sm" id="catLimpiar">Desmarcar todo</button>' : '') + '</div>' +
      '<div class="cat-lista">' + lista.slice(0, 300).map(function (it) {
        return '<label class="cat-item' + (it.enPlan ? ' ya' : '') + '"><input type="checkbox" data-cat="' + esc(it.clave) + '"' + (catSel[it.clave] ? ' checked' : '') + (it.enPlan ? ' disabled' : '') + '>' +
          '<span><span>' + resaltar(it.detalle, catFiltro) + '</span><span class="sub">' + esc(infoCat(it)) + (it.enPlan ? ' · ya está (renglón ' + esc(it.enPlan) + ')' : '') +
          (it.subs.length ? '<br>↳ ' + esc(it.subs.slice(0, 8).join(', ')) + (it.subs.length > 8 ? '…' : '') : '') + '</span></span></label>';
      }).join('') + (lista.length > 300 ? '<div class="sub">… y ' + (lista.length - 300) + ' más: usá el filtro.</div>' : '') + (lista.length ? '' : '<div class="vacio">No hay ítems con ese texto.</div>') + '</div>';
  }

  function agregarRenglon(cod, uni, det) {
    return operar({ op: 'renglon', codigo: cod, unidad: uni, detalle: det }, '✅ Renglón ' + cod + ' agregado');
  }

  // ---- 2. Instituciones
  function vInstituciones() {
    var usados = P.instituciones.map(function (_, i) { return P.filas.filter(function (f) { return !f.sub && valor(f, i); }).length; });
    var nombres = window.Armador && Armador.nombres ? Armador.nombres(C.D()) : [];
    $('planCuerpo').innerHTML =
      '<p class="card-subtitle">Cada institución es una columna del plan. Se agregan al final (antes de CANT TOTAL).</p>' +
      '<div class="plan-agregar"><input id="piNombre" list="planEscuelas" placeholder="Nombre de la institución (escribí y elegí de la lista)" aria-label="Institución">' +
      '<button type="button" class="btn btn-primary btn-sm" id="piAgregar">＋ Agregar</button></div>' +
      '<datalist id="planEscuelas">' + nombres.map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') + '</datalist>' +
      htmlGrupos() +
      '<div class="plan-chips">' + P.instituciones.map(function (n, i) {
        return '<span class="chip-filtro" title="' + usados[i] + ' renglones con cantidad">' + esc(n) + ' <span class="sub">· ' + usados[i] + '</span></span>';
      }).join('') + '</div>';
  }
  // ---- grupos de instituciones (NUEVO 1.26.0)
  // "ALADINO" (columna del plan) = "JIM ALADINO" (lista ESCUELAS): coincide si una contiene a la otra entera
  function claveI(t) { return C.normal(t).replace(/[^a-z0-9 ]/g, ' ').replace(/\b0+(\d)/g, '$1').replace(/\s+/g, ' ').trim(); }
  function yaEsta(n, lista) {
    var x = claveI(n);
    return lista.some(function (m) {
      var y = claveI(m); if (x === y) return true;
      var corto = x.length < y.length ? x : y, largo = x.length < y.length ? y : x;
      return corto.length >= 4 && (' ' + largo + ' ').indexOf(' ' + corto + ' ') >= 0;
    });
  }
  function grupos() { return window.Armador && Armador.grupos ? Armador.grupos(C.D()) : []; }
  function htmlGrupos() {
    var gs = grupos();
    return '<div class="grupos-plan"><span class="sub">Agregar un grupo entero:</span> ' + gs.map(function (g, i) {
      var faltan = g.lista.filter(function (n) { return !yaEsta(n, P.instituciones); }).length;
      return '<span class="grupo-caja"><button type="button" class="chip-filtro chip-grupo' + (faltan ? '' : ' completo') + '" data-plan-grupo="' + i + '" title="' + esc(g.lista.join(', ')) + '"' + (faltan ? '' : ' disabled') + '>' +
        (g.fijo ? '' : '⭐ ') + esc(g.nombre) + ' <span class="sub">· ' + (faltan ? 'faltan ' + faltan : '✓ están todas') + '</span></button>' +
        (g.fijo ? '' : '<button type="button" class="btn-x" data-plan-borrar-grupo="' + i + '" title="Borrar el grupo ' + esc(g.nombre) + '">✕</button>') + '</span>';
    }).join('') + '</div>' +
      '<details class="plan-pegar"><summary>⭐ Crear un grupo</summary><p class="sub">Queda guardado en la planilla (pestaña GRUPOS) y lo ven todos. Sirve acá y en el armador de instituciones.</p>' +
      '<div class="plan-agregar"><input id="pgNombre" placeholder="Nombre del grupo (ej: Jardines zona 1)" aria-label="Nombre del grupo">' +
      '<button type="button" class="btn btn-secondary btn-sm" id="pgDeEste" title="Las ' + P.instituciones.length + ' instituciones de este plan">Con las de este plan</button>' +
      '<button type="button" class="btn btn-primary btn-sm" id="pgGuardar">Guardar grupo</button></div>' +
      '<textarea id="pgLista" rows="4" placeholder="Una institución por renglón (o tocá &quot;Con las de este plan&quot;)"></textarea></details>';
  }

  // ---- 3. Cantidades
  var filtroInst = '', filtroRen = '';
  // ---- control "total a distribuir" (NUEVO 1.28.0, opcional): cuánto se compra de cada renglón y cuánto falta repartir
  function claveDist() { return 'facturacion-plan-dist-' + (P ? P.pestana : ''); }
  function controlOn() {
    if (!P) return false;
    var v = null; try { v = localStorage.getItem(claveDist()); } catch (e) {}
    if (v === '1') return !!P.columnas.distribuir;
    if (v === '0') return false;
    return !!P.columnas.distribuir && P.filas.some(function (f) { return f.objetivo > 0; });
  }
  function ponerControl(si) { try { localStorage.setItem(claveDist(), si ? '1' : '0'); } catch (e) {} }
  function faltaDist(f) { return f.objetivo > 0 ? Math.round((f.objetivo - totalFila(f)) * 100) / 100 : null; }
  function faltaHtml(f) {
    var d = faltaDist(f); if (d === null) return '';
    return d === 0 ? '<span class="dist-ok" title="Coincide con el total">✓</span>'
      : (d > 0 ? '<span class="dist-falta" title="Falta repartir">' + C.numero(d) + '</span>' : '<span class="dist-pasa" title="Se repartió de más">+' + C.numero(-d) + '</span>');
  }
  function resumenDist() {
    var ps = principales().filter(function (f) { return !f.fracaso; }), con = ps.filter(function (f) { return f.objetivo > 0; });
    var obj = 0, dist = 0, mObj = 0, mDist = 0;
    con.forEach(function (f) { var t = totalFila(f), pr = f.precio || 0; obj += f.objetivo; dist += t; mObj += f.objetivo * pr; mDist += t * pr; });
    var noCierran = P.filas.filter(function (f) { var d = faltaDist(f); return d !== null && d !== 0; });
    var sin = ps.length - con.length;
    if (!con.length) return '🎯 Cargá en la columna <strong>A distribuir</strong> cuánto se compra de cada renglón y acá vas a ver cuánto falta repartir.';
    var falta = obj - dist;
    return '🎯 A distribuir: <strong>' + C.numero(obj) + '</strong> ítems' + (mObj ? ' (' + C.plata(mObj) + ')' : '') +
      ' · cargado <strong>' + C.numero(dist) + '</strong>' + (mObj ? ' (' + C.plata(mDist) + ')' : '') +
      (falta > 0 ? ' · <span class="dist-falta">faltan ' + C.numero(falta) + (mObj ? ' (' + C.plata(mObj - mDist) + ')' : '') + '</span>'
        : (falta < 0 ? ' · <span class="dist-pasa">sobran ' + C.numero(-falta) + (mObj ? ' (' + C.plata(mDist - mObj) + ')' : '') + '</span>' : ' · <span class="dist-ok">✅ todo repartido</span>')) +
      (noCierran.length ? ' · ' + noCierran.length + (noCierran.length === 1 ? ' renglón no cierra' : ' renglones no cierran') : '') +
      (sin ? ' <span class="sub">· ' + sin + ' sin total cargado</span>' : '');
  }

  function vCantidades() {
    var q = C.normal(filtroInst), qr = C.normal(filtroRen), ctrl = controlOn();
    var cols = colsVisibles();
    var filas = P.filas.filter(function (f) { return !qr || C.normal(f.codigo + ' ' + f.detalle).indexOf(qr) >= 0 || (f.sub && P.filas.some(function (p) { return !p.sub && p.pliego === f.pliego && C.normal(p.detalle).indexOf(qr) >= 0; })); });
    var totCol = cols.map(function (i) { return principales().reduce(function (t, f) { return t + valor(f, i); }, 0); });
    $('planCuerpo').innerHTML =
      '<div class="filtros-linea"><input id="pcRen" placeholder="Filtrar renglones…" value="' + esc(filtroRen) + '"><input id="pcInst" placeholder="Filtrar instituciones (ej: jardín, EPI)…" value="' + esc(filtroInst) + '">' +
      '<button type="button" class="btn btn-secondary btn-sm" id="pcVarios" title="La misma cantidad en varios renglones y varias instituciones a la vez">⇉ Cargar en varios renglones</button>' +
      '<button type="button" class="btn btn-secondary btn-sm" id="pcCopiar">⧉ Copiar de una institución a otra</button>' +
      '<button type="button" class="btn btn-secondary btn-sm' + (ctrl ? ' activo' : '') + '" id="pcDist" aria-pressed="' + ctrl + '" title="Opcional: controlar que lo repartido coincida con lo que se compra">🎯 Total a distribuir: ' + (ctrl ? 'sí' : 'no') + '</button>' +
      '<button type="button" class="btn btn-secondary btn-sm" id="pcGrande" title="Ver solo la grilla (Esc para salir)">' + (grande() ? '✕ Salir de pantalla completa' : '⛶ Pantalla completa') + '</button></div>' +
      (ctrl ? '<div class="dist-resumen" id="distResumen">' + resumenDist() + '</div>' : '') +
      '<p class="sub">Tip: flechas para moverte · pegá un bloque copiado del Excel en cualquier celda · los renglones con sub-renglones se completan en sus sub-renglones. <strong>⇉</strong> carga la misma cantidad en todas, en un grupo o en las que elijas.</p>' +
      // CAMBIO 1.28.1: con el control prendido, Total · A distribuir · Falta van al principio (fijas, al lado del detalle)
      '<div class="tabla-caja plan-grilla-caja' + (ctrl ? ' con-dist' : '') + '"><table class="plan-grilla"><thead><tr><th class="fija">N°</th><th class="fija2">Detalle</th>' +
      (ctrl ? '<th class="num c-tot fija-x">Total</th><th class="num dist-th c-dist fija-x">A distribuir</th><th class="num dist-th c-falta fija-x fija-ult">Falta</th>' : '') +
      cols.map(function (i) { return '<th class="inst" title="' + esc(P.instituciones[i]) + '"><span>' + esc(P.instituciones[i]) + '</span></th>'; }).join('') +
      (ctrl ? '' : '<th class="num">Total</th>') + '</tr></thead><tbody>' +
      filas.map(function (f) {
        var conSubs = !f.sub && subsDe(f).length;
        return '<tr class="' + (f.sub ? 'es-sub' : '') + (conSubs ? ' con-subs' : '') + '" data-fila="' + f.fila + '"><td class="fija">' + (f.sub ? '↳ ' : '') + esc(codigoTxt(f)) + '</td>' +
          '<td class="fija2" title="' + esc(f.detalle) + '"><div class="det-cel"><span class="det-txt">' + esc(f.detalle) + '</span>' + (conSubs || f.formula && Object.keys(f.formula).length >= P.instituciones.length ? '' : '<button type="button" class="btn-x btn-todas" data-todas="' + f.fila + '" title="Cargar la misma cantidad en varias instituciones">⇉</button>') + '</div></td>' +
          (ctrl ? '<td class="num tot-fila c-tot fija-x"><strong>' + C.numero(totalFila(f)) + '</strong></td>' +
            '<td class="dist-td c-dist fija-x"><input class="celda-obj" inputmode="decimal" data-obj="' + f.fila + '" value="' + (f.objetivo || '') + '" placeholder="—" aria-label="Total a distribuir del renglón ' + esc(codigoTxt(f)) + '"></td>' +
            '<td class="num falta-dist c-falta fija-x fija-ult">' + faltaHtml(f) + '</td>' : '') +
          cols.map(function (i) {
            var v = valor(f, i);
            if (conSubs || f.formula[i]) return '<td class="num calc" data-ci="' + i + '">' + (v ? C.numero(v) : '') + '</td>';
            return '<td><input class="celda" inputmode="decimal" data-f="' + f.fila + '" data-i="' + i + '" value="' + (v ? v : '') + '"></td>';
          }).join('') + (ctrl ? '' : '<td class="num tot-fila"><strong>' + C.numero(totalFila(f)) + '</strong></td>') + '</tr>';
      }).join('') +
      '</tbody><tfoot><tr><td class="fija"></td><td class="fija2"><strong>Total (renglones)</strong></td>' + (ctrl ? '<td class="c-tot fija-x"></td><td class="c-dist fija-x"></td><td class="c-falta fija-x fija-ult"></td>' : '') +
      totCol.map(function (t, k) { return '<td class="num" data-tc="' + cols[k] + '">' + (t ? C.numero(t) : '') + '</td>'; }).join('') + (ctrl ? '' : '<td></td>') + '</tr></tfoot></table></div>';
  }
  function colsVisibles() {
    var q = C.normal(filtroInst);
    return P.instituciones.map(function (n, i) { return i; }).filter(function (i) { return !q || C.normal(P.instituciones[i]).indexOf(q) >= 0; });
  }
  // actualiza en pantalla los totales de una fila (y de su renglón, si es sub-renglón) sin redibujar la grilla
  function refrescarFila(f, i) {
    var caja = $('planCuerpo'), filas = [f];
    if (f.sub) { var padre = principales().filter(function (x) { return x.pliego === f.pliego; })[0]; if (padre) filas.push(padre); }
    filas.forEach(function (x) {
      var tr = caja.querySelector('tr[data-fila="' + x.fila + '"]'); if (!tr) return;
      var tt = tr.querySelector('.tot-fila'); if (tt) tt.innerHTML = '<strong>' + C.numero(totalFila(x)) + '</strong>';
      var fd = tr.querySelector('.falta-dist'); if (fd) fd.innerHTML = faltaHtml(x);
      if (i != null && x !== f) { var cc = tr.querySelector('[data-ci="' + i + '"]'); if (cc) { var v = valor(x, i); cc.textContent = v ? C.numero(v) : ''; } }
    });
    if (i != null) { var tc = caja.querySelector('[data-tc="' + i + '"]'); if (tc) { var t = principales().reduce(function (s, x) { return s + valor(x, i); }, 0); tc.textContent = t ? C.numero(t) : ''; } }
    var rs = $('distResumen'); if (rs) rs.innerHTML = resumenDist();
  }

  // ---- cargar en varias a la vez (NUEVO 1.28.0; CAMBIO 1.29.0: también en varios renglones juntos)
  var vaFila = null;   // null = varios renglones
  function filasFiltradas() {
    var qr = C.normal(filtroRen);
    return P.filas.filter(function (f) { return !qr || C.normal(f.codigo + ' ' + f.detalle).indexOf(qr) >= 0 || (f.sub && P.filas.some(function (p) { return !p.sub && p.pliego === f.pliego && C.normal(p.detalle).indexOf(qr) >= 0; })); });
  }
  // renglones donde se puede escribir (los que tienen sub-renglones se completan en sus sub-renglones; los fracasados no)
  function editable(f) { return !(!f.sub && subsDe(f).length) && !f.fracaso; }
  function idxDeGrupo(g) { return P.instituciones.map(function (n, i) { return g.lista.some(function (m) { return yaEsta(n, [m]); }) ? i : -1; }).filter(function (i) { return i >= 0; }); }
  function abrirVarias(f) {
    vaFila = f || null;
    var gs = grupos().map(function (g) { return { g: g, idx: idxDeGrupo(g) }; }).filter(function (x) { return x.idx.length; });
    $('vaTitulo').textContent = f ? '⇉ Cargar en varias instituciones' : '⇉ Cargar en varios renglones';
    $('vaSub').textContent = f ? 'Renglón ' + codigoTxt(f) + ' · ' + f.detalle : 'Elegí los renglones y las instituciones: se carga la misma cantidad en cada cruce.';
    $('vaCant').value = '';
    $('vaGrupo').innerHTML = gs.length ? gs.map(function (x, k) { return '<option value="' + k + '">' + esc((x.g.fijo ? '' : '⭐ ') + x.g.nombre) + ' (' + x.idx.length + ')</option>'; }).join('') : '<option value="">No hay grupos con instituciones de este plan</option>';
    $('vaGrupo')._gs = gs;
    $('vaFiltroN').textContent = colsVisibles().length;
    document.querySelector('[name="vaModo"][value="filtro"]').disabled = !filtroInst;
    document.querySelector('[name="vaModo"][value="grupo"]').disabled = !gs.length;
    document.querySelector('[name="vaModo"][value="' + (filtroInst ? 'filtro' : 'todas') + '"]').checked = true;
    $('vaVacias').checked = false; $('vaBuscar').value = ''; $('vaBuscarRen').value = '';
    $('vaLista').innerHTML = P.instituciones.map(function (n, i) {
      if (f && f.formula[i]) return '';
      return '<label class="va-item"><input type="checkbox" data-va="' + i + '"> <span>' + esc(n) + '</span>' + (f && f.cant[i] ? ' <span class="sub">(' + C.numero(f.cant[i]) + ')</span>' : '') + '</label>';
    }).join('');
    // renglones (solo en "varios renglones")
    $('vaRenCaja').hidden = !!f; $('vaInstH3').hidden = !!f;
    if (!f) {
      var visibles = filasFiltradas().filter(editable), todos = P.filas.filter(editable);
      $('vaRenFiltroN').textContent = visibles.length; $('vaRenTodosN').textContent = todos.length;
      document.querySelector('[name="vaRenModo"][value="filtro"]').disabled = !filtroRen;
      document.querySelector('[name="vaRenModo"][value="' + (filtroRen ? 'filtro' : 'elegir') + '"]').checked = true;
      $('vaRenLista').innerHTML = todos.map(function (x) {
        return '<label class="va-item va-ren"><input type="checkbox" data-va-ren="' + x.fila + '"> <span><strong>' + esc(codigoTxt(x)) + '</strong> ' + esc(x.detalle) + '</span></label>';
      }).join('');
    }
    resumenVarias();
    $('dlgVarias').showModal();
    setTimeout(function () { (f ? $('vaCant') : (filtroRen ? $('vaCant') : $('vaBuscarRen'))).focus(); }, 30);
  }
  function modoVarias() { var m = document.querySelector('[name="vaModo"]:checked'); return m ? m.value : 'todas'; }
  function modoRen() { var m = document.querySelector('[name="vaRenModo"]:checked'); return m ? m.value : 'elegir'; }
  function instElegidas() {
    var m = modoVarias();
    if (m === 'todas') return P.instituciones.map(function (_, i) { return i; });
    if (m === 'filtro') return colsVisibles();
    if (m === 'grupo') { var x = ($('vaGrupo')._gs || [])[+$('vaGrupo').value]; return x ? x.idx : []; }
    return Array.prototype.map.call(document.querySelectorAll('#vaLista [data-va]:checked'), function (c) { return +c.dataset.va; });
  }
  function renElegidos() {
    if (vaFila) return [vaFila];
    var m = modoRen();
    if (m === 'todos') return P.filas.filter(editable);
    if (m === 'filtro') return filasFiltradas().filter(editable);
    return Array.prototype.map.call(document.querySelectorAll('#vaRenLista [data-va-ren]:checked'), function (c) { return filaDe(c.dataset.vaRen); }).filter(Boolean);
  }
  // cruces renglón × institución que se van a escribir
  function celdasVarias() {
    var insts = instElegidas(), vac = $('vaVacias').checked, out = [];
    renElegidos().forEach(function (f) { insts.forEach(function (i) { if (!f.formula[i] && (!vac || !f.cant[i])) out.push({ f: f, i: i }); }); });
    return out;
  }
  function resumenVarias() {
    $('vaElegir').hidden = modoVarias() !== 'elegir';
    $('vaRenElegir').hidden = !!vaFila || modoRen() !== 'elegir';
    var cs = celdasVarias(), v = $('vaCant').value.trim(), n = v === '' ? 0 : C.leerNum(v);
    var nRen = {}, nInst = {}; cs.forEach(function (x) { nRen[x.f.fila] = 1; nInst[x.i] = 1; });
    var pisan = cs.filter(function (x) { return x.f.cant[x.i]; }).length;
    var txtInst = Object.keys(nInst).length + (Object.keys(nInst).length === 1 ? ' institución' : ' instituciones');
    var txtRen = vaFila ? '' : ' × ' + Object.keys(nRen).length + (Object.keys(nRen).length === 1 ? ' renglón' : ' renglones') + ' = ' + cs.length + (cs.length === 1 ? ' celda' : ' celdas');
    $('vaResumen').innerHTML = !cs.length ? (vaFila ? 'No hay instituciones elegidas.' : 'Elegí al menos un renglón y una institución.')
      : (v === '' || n === 0 ? 'Se <strong>borra</strong> la cantidad en ' + txtInst + txtRen + '.'
        : (!(n > 0) ? '⚠️ La cantidad tiene que ser un número.' : 'Se carga <strong>' + C.numero(n) + '</strong> en <strong>' + txtInst + '</strong>' + txtRen +
          (pisan ? ' (' + (pisan === 1 ? '1 ya tenía cantidad y se reemplaza' : pisan + ' ya tenían cantidad y se reemplazan') + ')' : '') +
          (vaFila ? ' · total del renglón: ' + C.numero(n * cs.length) : ' · suma ' + C.numero(n * cs.length) + ' en total') + '.'));
    $('vaAplicar').disabled = !cs.length || (v !== '' && !(n >= 0));
  }
  function aplicarVarias() {
    var cs = celdasVarias(), v = $('vaCant').value.trim();
    if (!cs.length) return;
    if (cs.length > 400 && !confirm('Se van a cambiar ' + cs.length + ' celdas. ¿Sigo?')) return;
    cs.forEach(function (x) { ponerCant(x.f, x.i, v); });
    $('dlgVarias').close();
    vCantidades();
    var nRen = {}; cs.forEach(function (x) { nRen[x.f.fila] = 1; });
    C.toast('⇉ ' + (v === '' || C.leerNum(v) === 0 ? 'Se borró' : 'Se cargó ' + v) + ' en ' + cs.length + (cs.length === 1 ? ' celda' : ' celdas') +
      (vaFila ? ' (renglón ' + codigoTxt(vaFila) + ')' : ' (' + Object.keys(nRen).length + ' renglones)'), 'ok');
  }
  function grande() { return document.body.classList.contains('plan-grande'); }
  function ponerGrande(si) { document.body.classList.toggle('plan-grande', !!si); if (P && vista === 'cantidades') vCantidades(); var card = document.querySelector('#tab-plan > .card'); if (!card) return;
    card.scrollTop = 0;
    // que no quede tapada por las barras fijas de arriba (modo prueba, SSO)
    var arriba = 0;
    if (si) {
      var barras = Array.prototype.filter.call(document.body.querySelectorAll('body > *, body > * > *'), function (el) {
        if (card.contains(el) || el.contains(card)) return false;
        var cs = getComputedStyle(el); return cs.position !== 'static' && (+cs.zIndex || 0) > 1000 && el.getBoundingClientRect().height;
      }).map(function (el) { return el.getBoundingClientRect(); }).sort(function (x, y) { return x.top - y.top; });
      barras.forEach(function (r) { if (r.top <= arriba + 1 && r.bottom > arriba) arriba = r.bottom; });
    }
    card.style.top = si ? arriba + 'px' : '';
    card.style.setProperty('--plan-arriba', arriba + 'px'); }
  // va a la celda editable más cercana en esa dirección (saltea las que son suma de sub-renglones)
  function moverCelda(t, dy, dx) {
    var trs = Array.prototype.slice.call(document.querySelectorAll('#planCuerpo .plan-grilla tbody tr'));
    var tr = t.closest('tr'), fila = trs.indexOf(tr), col = Array.prototype.indexOf.call(tr.children, t.closest('td')), inp = null;
    if (dy) for (var k = fila + dy; k >= 0 && k < trs.length && !inp; k += dy) { var td = trs[k].children[col]; inp = td && td.querySelector('.celda, .celda-obj'); }
    else for (var j = col + dx; j >= 0 && j < tr.children.length && !inp; j += dx) inp = tr.children[j].querySelector('.celda, .celda-obj');
    if (!inp) return;
    inp.focus({ preventScroll: true }); inp.select();
    // que no quede tapada por el encabezado o las columnas fijas (N° y Detalle)
    var caja = inp.closest('.plan-grilla-caja'); if (!caja) return;
    var rc = caja.getBoundingClientRect(), ri = inp.closest('td').getBoundingClientRect();
    var fija = caja.querySelector('tbody .fija-ult') || caja.querySelector('tbody .fija2'), cab = caja.querySelector('thead th');
    var esFija = inp.closest('td').classList.contains('fija-x');
    var izq = fija ? fija.getBoundingClientRect().right : rc.left, arriba = cab ? cab.getBoundingClientRect().bottom : rc.top;
    var abajo = rc.bottom - 34;   // la fila de totales también es fija
    if (esFija) { /* columnas fijas: siempre a la vista */ }
    else if (ri.left < izq) caja.scrollLeft -= (izq - ri.left) + 4;
    else if (ri.right > rc.right - 14) caja.scrollLeft += ri.right - rc.right + 18;
    if (ri.top < arriba) caja.scrollTop -= (arriba - ri.top) + 2;
    else if (ri.bottom > abajo) caja.scrollTop += ri.bottom - abajo + 2;
    // y que se vea en la ventana (la grilla puede ser más alta que la pantalla)
    var rv = inp.getBoundingClientRect(), techo = 90;   // barras fijas de arriba
    if (rv.bottom > window.innerHeight - 8) window.scrollBy({ top: rv.bottom - window.innerHeight + 40, behavior: 'instant' });
    else if (rv.top < techo) window.scrollBy({ top: rv.top - techo - 10, behavior: 'instant' });
  }
  // NUEVO 1.27.1: las instituciones nuevas se suman a la lista sin volver a leer toda la planilla
  function sumarEscuelasLocal(r) {
    var D = C.D(); if (!r || !r.escuelasNuevas || !r.escuelasNuevas.length || !D) return;
    D.escuelas = (Array.isArray(D.escuelas) ? D.escuelas : []).concat(r.escuelasNuevas);
  }
  function filaDe(n) { return P.filas.filter(function (f) { return f.fila === +n; })[0]; }
  function ponerCant(f, i, v) {
    var n = v === '' ? '' : C.leerNum(v);
    if (n === '' || n === 0) delete f.cant[i]; else f.cant[i] = n;
    anotarCambio({ f: f.fila, c: P.columnas.primeraInst + i, v: n === 0 ? '' : n, cod: f.codigo, cc: P.columnas.renglon });
  }

  // ---- 4. Adjudicación
  function vAdjudicacion() {
    var provs = {};
    principales().forEach(function (f) { if (f.adj) { var k = C.normal(f.adj); provs[k] = provs[k] || { nombre: f.adj, n: 0, total: 0 }; provs[k].n++; provs[k].total += totalFila(f) * (f.precio || 0); } });
    var sinAdj = principales().filter(function (f) { return !f.adj && !f.fracaso; }).length;
    $('planCuerpo').innerHTML =
      '<div class="plan-chips">' + Object.keys(provs).map(function (k) { var p = provs[k]; return '<span class="chip-filtro"><strong>' + esc(p.nombre) + '</strong> · ' + p.n + ' renglones · ' + C.plata(p.total) + '</span>'; }).join('') +
      (sinAdj ? '<span class="pill naranja">' + sinAdj + ' sin adjudicar</span>' : '') + '</div>' +
      '<p class="sub">Escribí el proveedor ganador y el precio unitario de cada renglón (los sub-renglones no llevan). Usá siempre el mismo nombre para el mismo proveedor.</p>' +
      '<div class="tabla-caja"><table class="tabla-chica plan-tabla"><thead><tr><th>N°</th><th>Detalle</th><th class="num">Cantidad</th><th>Proveedor</th><th class="num">Precio unitario</th><th class="num">Subtotal</th></tr></thead><tbody>' +
      principales().map(function (f) {
        var tot = totalFila(f);
        return '<tr' + (f.fracaso ? ' class="es-sub"' : '') + '><td>' + esc(codigoTxt(f)) + '</td><td>' + esc(f.detalle) + '</td><td class="num">' + C.numero(tot) + '</td>' +
          (f.fracaso ? '<td colspan="3"><span class="pill sin">Fracasado</span></td>' :
          '<td><input data-adj="' + f.fila + '" value="' + esc(f.adj) + '" list="planProvs"' + (f.dondeAdj ? '' : ' disabled title="Esta pestaña no tiene columna de adjudicación"') + '></td>' +
          '<td><input class="num" inputmode="decimal" data-precio="' + f.fila + '" value="' + (f.precio || '') + '"' + (f.dondePrecio ? '' : ' disabled title="El precio de este renglón sale de una fórmula de la planilla"') + '></td>' +
          '<td class="num">' + (f.precio ? C.plata(tot * f.precio) : '') + '</td>') + '</tr>';
      }).join('') + '</tbody></table></div>' +
      '<datalist id="planProvs">' + Object.keys(provs).map(function (k) { return '<option value="' + esc(provs[k].nombre) + '">'; }).join('') + '</datalist>';
  }

  // ---- 5. OC y contratos
  function vOC() {
    var provs = {};
    principales().forEach(function (f) { if (f.adj && !f.fracaso) { var k = C.normal(f.adj); (provs[k] = provs[k] || { nombre: f.adj, filas: [] }).filas.push(f); } });
    var D = C.D(), nombresProv = (D.proveedores || []).map(function (p) { return p.nombre; }).filter(Boolean);
    var m = /^\s*(\d+)\s*[-\/]\s*(.*)$/.exec(P.pestana) || [];
    $('planCuerpo').innerHTML =
      '<p class="card-subtitle">Cuando Compras emite la <strong>orden de compra (OC)</strong> de cada proveedor, completá su número y tocá <strong>Crear contratos</strong>: se cargan solos los renglones en BASE SUMINISTROS UNIDADES (numerados 1, 2, 3… en el orden del plan) y desde ahí ya se puede facturar con "Cargar desde el pedido".</p>' +
      (Object.keys(provs).length ? Object.keys(provs).map(function (k) {
        var p = provs[k], total = p.filas.reduce(function (t, f) { return t + totalFila(f) * (f.precio || 0); }, 0);
        var sinPrecio = p.filas.filter(function (f) { return !(f.precio > 0); }).length;
        var ped = C.pedidosLista().filter(function (x) { return x.pestana === P.pestana && C.normal(x.adj) === k; })[0];
        var c = ped ? C.contratoDePedido(ped) : null;
        var sugerido = nombresProv.filter(function (n) { return C.mismoProveedor(n, p.nombre); })[0] || '';
        return '<div class="plan-oc" data-adj-oc="' + esc(p.nombre) + '"><div><strong>' + esc(p.nombre) + '</strong><div class="sub">' + p.filas.length + ' renglones · ' + C.plata(total) + (sinPrecio ? ' · ⚠️ ' + sinPrecio + ' sin precio' : '') + '</div></div>' +
          (c ? '<span class="pill verde">✅ OC ' + esc(c.oc) + ' cargada en la base</span>' :
          '<div class="plan-oc-campos"><input data-oc-num placeholder="N° de OC" inputmode="numeric" aria-label="N° de OC"><input data-oc-anio value="' + new Date().getFullYear() + '" inputmode="numeric" aria-label="Año" style="width:5.5rem">' +
          '<input data-oc-prov list="planAnexo" value="' + esc(sugerido) + '" placeholder="Proveedor como figura en ANEXO PROVEEDORES" aria-label="Proveedor">' +
          '<button type="button" class="btn btn-primary btn-sm" data-crear-oc' + (sinPrecio ? ' disabled title="Faltan precios"' : '') + '>Crear contratos</button></div>') + '</div>';
      }).join('') : '<div class="vacio">Todavía no hay renglones adjudicados. Completá la adjudicación primero.</div>') +
      '<datalist id="planAnexo">' + nombresProv.map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') + '</datalist>' +
      '<p class="sub">Nombre del contrato en la base: <strong>' + esc((m[2] || P.pestana).trim()) + '</strong> · SUM ' + esc(m[1] || '?') + '.</p>';
  }

  // ------------------------------------------------------------ nuevo plan
  function nuevoPlan() {
    var sum = $('npSum').value.trim(), nom = $('npNombre').value.trim();
    if (!/^\d+$/.test(sum)) { C.toast('⚠️ El SUM tiene que ser un número', 'error'); return; }
    if (!nom) { C.toast('⚠️ Poné el nombre del plan (ej: LIBRERIA 3)', 'error'); return; }
    C.toastGirando('Creando el plan…');
    Datos.plan({ op: 'crear', sum: sum, nombre: nom, usuario: C.usuario() }).then(function (r) {
      C.quitarToastGirando(); C.toast('✅ Plan "' + r.plan.pestana + '" creado', 'ok');
      $('npSum').value = ''; $('npNombre').value = ''; $('planNuevo').open = false;
      P = r.plan; vista = 'renglones'; cola = {};
      $('planInicio').hidden = true; $('planEditor').hidden = false; $('planTitulo').textContent = '📝 ' + P.pestana;
      pintarEditor(); estadoGuardado('ok'); cargarCatalogo();
      C.recargar();
    }).catch(function (err) { C.quitarToastGirando(); C.toast('❌ ' + err.message, 'error'); });
  }

  // ------------------------------------------------------------ eventos
  function iniciar(ctx) {
    C = ctx;
    $('planLista').addEventListener('click', function (e) { var b = e.target.closest('[data-abrir-plan]'); if (b) abrir(b.dataset.abrirPlan); });
    $('npCrear').addEventListener('click', nuevoPlan);
    $('planVolver').addEventListener('click', cerrar);
    $('planReleer').addEventListener('click', function () { if (P) abrir(P.pestana); });
    $('planFalta').addEventListener('click', function (e) {
      if (e.target.closest('[data-faltas]')) { faltasAbiertas = !faltasAbiertas; pintarFaltas(); return; }
      var b = e.target.closest('[data-ir-vista]'); if (!b) return;
      vista = b.dataset.irVista; if (vista !== 'cantidades') document.body.classList.remove('plan-grande'); pintarEditor();
    });
    $('planSubTabs').addEventListener('click', function (e) { var b = e.target.closest('[data-plan-vista]'); if (!b || !P) return; vista = b.dataset.planVista; if (vista !== 'cantidades') document.body.classList.remove('plan-grande'); pintarEditor(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && grande()) ponerGrande(false); });
    document.addEventListener('click', function (e) { if (grande() && e.target.closest('[data-tab]') && !e.target.closest('#tab-plan')) ponerGrande(false); });
    var cuerpo = $('planCuerpo');
    cuerpo.addEventListener('change', function (e) {
      var t = e.target;
      if (t.dataset.cat !== undefined) { if (t.checked) catSel[t.dataset.cat] = 1; else delete catSel[t.dataset.cat]; var bt = $('catAgregar'), n = Object.keys(catSel).length; bt.disabled = !n; bt.textContent = '＋ Agregar ' + (n ? 'los ' + n + ' marcados' : 'los marcados'); return; }
      if (t.id === 'prConSubs') { document.querySelectorAll('[data-sub-cat]').forEach(function (c) { c.disabled = !t.checked; }); return; }
      if (t.dataset.campoPlan) {
        var f = filaDe(t.dataset.fila), campo = t.dataset.campoPlan, v = t.value.trim();
        var col = P.columnas[campo];
        if (!col) {
          if (campo !== 'aclaracion') return;
          operar({ op: 'columna', nombre: 'ACLARACIÓN' }).then(function () {
            var f2 = filaDe(t.dataset.fila); f2.aclaracion = v;
            anotarCambio({ f: f2.fila, c: P.columnas.aclaracion, v: v, cod: f2.codigo, cc: P.columnas.renglon });
          });
          return;
        }
        f[campo] = v;
        anotarCambio({ f: f.fila, c: col, v: v, cod: f.codigo, cc: P.columnas.renglon });
      }
      if (t.dataset.adj) {
        var fa = filaDe(t.dataset.adj); fa.adj = t.value.trim();
        anotarCambio({ f: fa.dondeAdj[0], c: fa.dondeAdj[1], v: fa.adj, cod: fa.codigo, cc: fa.dondeAdj[2] });
      }
      if (t.dataset.precio) {
        var fp = filaDe(t.dataset.precio); fp.precio = C.leerNum(t.value) || 0;
        anotarCambio({ f: fp.dondePrecio[0], c: fp.dondePrecio[1], v: fp.precio || '', cod: fp.codigo, cc: fp.dondePrecio[2] });
        if (vista === 'adjudicacion') pintarEditor();
      }
    });
    cuerpo.addEventListener('input', function (e) {
      var t = e.target;
      if (t.id === 'prDet') { if (elegido && C.normal(elegido.detalle) !== C.normal(t.value)) { elegido = null; $('prSubs').hidden = true; } sugIdx = -1; pintarSug(); return; }
      if (t.id === 'catFiltro') { catFiltro = t.value; clearTimeout(t._t); t._t = setTimeout(function () { pintarVarios(); var f = $('catFiltro'); f.focus(); f.setSelectionRange(9999, 9999); }, 250); return; }
      if (t.classList.contains('celda')) { var fc = filaDe(t.dataset.f); ponerCant(fc, +t.dataset.i, t.value.trim()); refrescarFila(fc, +t.dataset.i); }
      if (t.classList.contains('celda-obj')) {
        var fo = filaDe(t.dataset.obj), vo = t.value.trim(), no = vo === '' ? 0 : C.leerNum(vo);
        if (vo !== '' && !(no >= 0)) return;
        fo.objetivo = no || 0;
        anotarCambio({ f: fo.fila, c: P.columnas.distribuir, v: no || '', cod: fo.codigo, cc: P.columnas.renglon });
        refrescarFila(fo);
      }
      if (t.id === 'pcInst') { filtroInst = t.value; clearTimeout(t._t); t._t = setTimeout(function () { vCantidades(); $('pcInst').focus(); $('pcInst').setSelectionRange(9999, 9999); }, 300); }
      if (t.id === 'pcRen') { filtroRen = t.value; clearTimeout(t._t); t._t = setTimeout(function () { vCantidades(); $('pcRen').focus(); $('pcRen').setSelectionRange(9999, 9999); }, 300); }
    });
    // al salir de una celda de cantidad se recalculan los totales
    // pegar un bloque del Excel en la grilla
    cuerpo.addEventListener('paste', function (e) {
      var t = e.target; if (!t.classList.contains('celda')) return;
      var txt = (e.clipboardData || window.clipboardData).getData('text');
      if (!/[\t\n]/.test(txt.trim())) return;
      e.preventDefault();
      var filasTxt = txt.replace(/\r/g, '').replace(/\n$/, '').split('\n').map(function (l) { return l.split('\t'); });
      var trs = Array.prototype.slice.call(cuerpo.querySelectorAll('.plan-grilla tbody tr'));
      var r0 = trs.indexOf(t.closest('tr')), tds = Array.prototype.slice.call(t.closest('tr').children), c0 = tds.indexOf(t.closest('td')), n = 0;
      filasTxt.forEach(function (fila, dr) {
        var tr = trs[r0 + dr]; if (!tr) return;
        fila.forEach(function (v, dc) {
          var td = tr.children[c0 + dc], inp = td && td.querySelector('.celda'); if (!inp) return;
          inp.value = v.trim(); ponerCant(filaDe(inp.dataset.f), +inp.dataset.i, v.trim()); n++;
        });
      });
      vCantidades(); C.toast('📋 Se pegaron ' + n + ' cantidades', 'ok');
    });
    cuerpo.addEventListener('keydown', function (e) {
      if (e.target.id === 'prDet') {
        var abierta = !$('catSug').hidden && sugLista.length;
        if (e.key === 'ArrowDown' && abierta) { e.preventDefault(); sugIdx = Math.min(sugLista.length - 1, sugIdx + 1); pintarSug(); }
        else if (e.key === 'ArrowUp' && abierta) { e.preventDefault(); sugIdx = Math.max(0, sugIdx - 1); pintarSug(); }
        else if (e.key === 'Enter') { e.preventDefault(); if (abierta && sugIdx >= 0) elegir(sugLista[sugIdx]); else { $('catSug').hidden = true; $('prAgregar').click(); } }
        else if (e.key === 'Escape') { $('catSug').hidden = true; }
        return;
      }
      // CAMBIO 1.27.1: moverse por la grilla con las flechas (como en el Excel) y con Enter hacia abajo.
      // ← → mueven de celda si el texto está todo seleccionado o el cursor está en el borde.
      var t = e.target; if (!t.classList.contains('celda') && !t.classList.contains('celda-obj')) return;
      var dir = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], Enter: [1, 0] }[e.key];
      if (!dir || e.altKey || e.ctrlKey || e.metaKey) return;
      if (dir[1]) {
        var largo = t.value.length, a = t.selectionStart, z = t.selectionEnd, todo = a === 0 && z === largo;
        if (!todo && ((dir[1] < 0 && a > 0) || (dir[1] > 0 && z < largo))) return;
      }
      e.preventDefault();
      moverCelda(t, dir[0], dir[1]);
    });
    cuerpo.addEventListener('click', function (e) {
      var t = e.target;
      if (t.id === 'prAgregar') {
        var cod = $('prNum').value.trim(), det = $('prDet').value.trim();
        if (!det) { C.toast('⚠️ Falta el detalle', 'error'); return; }
        var subsCat = elegido && C.normal(elegido.detalle) === C.normal(det) ? subsElegidos() : [];
        if (subsCat.length && /^\d+$/.test(cod)) agregarVarios([{ detalle: det, unidad: $('prUni').value.trim(), subs: subsCat }], +cod);
        else agregarRenglon(cod, $('prUni').value.trim(), det);
      }
      var op = t.closest('[data-sug]');
      if (op) { elegir(sugLista[+op.dataset.sug]); return; }
      if (t.id === 'catAgregar') {
        var cat = catalogo(), elegidos = cat.filter(function (it) { return catSel[it.clave] && !it.enPlan; });
        if (!elegidos.length) return;
        var desde = principales().reduce(function (m, f) { return Math.max(m, +f.pliego || 0); }, 0) + 1;
        var nsub = elegidos.reduce(function (t2, it) { return t2 + it.subs.length; }, 0);
        if (!confirm('Se agregan ' + elegidos.length + ' renglones (del ' + desde + ' al ' + (desde + elegidos.length - 1) + ')' + (nsub ? ' y ' + nsub + ' sub-renglones' : '') + '. ¿Sigo?')) return;
        catAbierto = true;
        agregarVarios(elegidos, desde).then(function () { catSel = {}; pintarVarios(); }).catch(function () {});
      }
      if (t.id === 'catLimpiar') { catSel = {}; pintarVarios(); }
      if (t.id === 'prPegarOk') {
        var lineas = $('prPegar').value.replace(/\r/g, '').split('\n').map(function (l) { return l.split('\t'); }).filter(function (c) { return c[0] && c[0].trim(); });
        if (!lineas.length) return;
        var i = 0;
        var sig = function () {
          if (i >= lineas.length) { C.toast('✅ Se agregaron ' + lineas.length + ' renglones', 'ok'); $('prPegar').value = ''; return; }
          var c = lineas[i++], cod = c[0].trim(), uni = c.length > 2 ? c[1].trim() : 'UNIDAD', det = (c.length > 2 ? c[2] : c[1] || '').trim();
          operar({ op: 'renglon', codigo: cod, unidad: uni, detalle: det }).then(sig).catch(function () {});
        };
        sig();
      }
      var bs = t.closest('[data-sub-de]');
      if (bs) {
        var pf = filaDe(bs.dataset.subDe), subs = subsDe(pf);
        var n = subs.length ? Math.max.apply(null, subs.map(function (s) { return +String(s.codigo).split(/[.,]/)[1] || 0; })) + 1 : 1;
        var cod2 = pf.pliego + '.' + ('0' + n).slice(-2);
        var det2 = prompt('Sub-renglón ' + cod2 + ' de "' + pf.detalle + '"\n¿Qué es? (ej: rojo, A4, N° 8)');
        if (det2 && det2.trim()) agregarRenglon(cod2, pf.unidad || 'UNIDAD', det2.trim());
      }
      var bb = t.closest('[data-borrar-ren]');
      if (bb) {
        var fb = filaDe(bb.dataset.borrarRen);
        if (totalFila(fb) && !confirm('El renglón ' + codigoTxt(fb) + ' tiene cantidades cargadas. ¿Lo borro igual?')) return;
        if (!totalFila(fb) && !confirm('¿Borro el renglón ' + codigoTxt(fb) + ' "' + fb.detalle + '"?')) return;
        operar({ op: 'borrarRenglon', fila: fb.fila, codigo: fb.codigo }, '🗑 Renglón borrado');
      }
      var bgp = t.closest('[data-plan-grupo]');
      if (bgp) {
        var g = grupos()[+bgp.dataset.planGrupo]; if (!g) return;
        var nuevas = g.lista.filter(function (n) { return !yaEsta(n, P.instituciones); });
        if (!nuevas.length) return;
        if (!confirm('Se agregan ' + nuevas.length + ' instituciones de "' + g.nombre + '":\n' + nuevas.slice(0, 15).join(', ') + (nuevas.length > 15 ? '…' : '') + '\n\n¿Sigo?')) return;
        operar({ op: 'instituciones', nombres: nuevas }).then(function (r) {
          C.toast('✅ Se agregaron ' + (r.agregadas || nuevas).length + ' instituciones de "' + g.nombre + '"', 'ok');
          if (r.escuelasNuevas) sumarEscuelasLocal(r); else if (r.aLista) C.recargar();
          vista = 'instituciones'; pintarEditor();
        }).catch(function () {});
        return;
      }
      var bgb = t.closest('[data-plan-borrar-grupo]');
      if (bgb) {
        var gb = grupos()[+bgb.dataset.planBorrarGrupo]; if (!gb || !confirm('¿Borro el grupo "' + gb.nombre + '"? (no toca los planes)')) return;
        Armador.cambiarGrupo('borrar', gb.nombre, null, C.D()).then(function () { C.toast('Se borró el grupo "' + gb.nombre + '"', 'ok'); vInstituciones(); })
          .catch(function (err) { C.toast('❌ ' + err.message, 'error'); });
        return;
      }
      if (t.id === 'pgDeEste') { $('pgLista').value = P.instituciones.join('\n'); return; }
      if (t.id === 'pgGuardar') {
        var gn = $('pgNombre').value.trim(), gl = $('pgLista').value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
        if (!gn) { $('pgNombre').focus(); return; }
        if (!gl.length) { C.toast('⚠️ El grupo no tiene instituciones', 'error'); return; }
        Armador.cambiarGrupo('guardar', gn, gl, C.D()).then(function (r) {
          C.toast('⭐ Se guardó el grupo "' + gn + '" (' + gl.length + ' instituciones)' + (r.local ? ' en este navegador' : ''), 'ok'); vInstituciones();
        }).catch(function (err) { C.toast('❌ ' + err.message, 'error'); });
        return;
      }
      if (t.id === 'piAgregar') {
        var nom = $('piNombre').value.trim(); if (!nom) return;
        operar({ op: 'institucion', nombre: nom }).then(function (r) {
          C.toast('✅ Se agregó ' + nom + (r.aLista ? ' (y se sumó a la lista ESCUELAS)' : ''), 'ok');
          if (r.escuelasNuevas) sumarEscuelasLocal(r); else if (r.aLista) C.recargar();
          vista = 'instituciones'; pintarEditor();
        }).catch(function () {});
      }
      var bt = t.closest('[data-todas]');
      if (bt) {
        abrirVarias(filaDe(bt.dataset.todas)); return;
      }
      if (t.id === 'pcGrande') { ponerGrande(!grande()); return; }
      if (t.id === 'pcVarios') { abrirVarias(null); return; }
      if (t.id === 'pcDist') {
        if (controlOn()) { ponerControl(false); vCantidades(); pintarFaltas(); return; }
        if (P.columnas.distribuir) { ponerControl(true); vCantidades(); pintarFaltas(); return; }
        operar({ op: 'columna', nombre: 'TOTAL A DISTRIBUIR' }).then(function () {
          ponerControl(true); vista = 'cantidades'; pintarEditor();
          C.toast('🎯 Se agregó la columna TOTAL A DISTRIBUIR al plan. Cargá cuánto se compra de cada renglón.', 'ok');
        }).catch(function () {});
        return;
      }
      if (t.id === 'pcCopiar') {
        var lista = P.instituciones.map(function (n, i) { return (i + 1) + '. ' + n; }).join('\n');
        var de = prompt('¿De qué institución copio? (número)\n' + lista); if (!de) return;
        var a = prompt('¿A cuál? (número)\n' + lista); if (!a) return;
        var id = +de - 1, ia = +a - 1;
        if (!P.instituciones[id] || !P.instituciones[ia] || id === ia) { C.toast('⚠️ Números no válidos', 'error'); return; }
        P.filas.forEach(function (f) { if (!f.formula[ia] && !(!f.sub && subsDe(f).length)) ponerCant(f, ia, f.cant[id] ? String(f.cant[id]) : ''); });
        vCantidades(); C.toast('⧉ Se copió ' + P.instituciones[id] + ' → ' + P.instituciones[ia], 'ok');
      }
      var bo = t.closest('[data-crear-oc]');
      if (bo) {
        var caja = bo.closest('[data-adj-oc]'), adj = caja.dataset.adjOc;
        var oc = caja.querySelector('[data-oc-num]').value.trim(), anio = caja.querySelector('[data-oc-anio]').value.trim(), prov = caja.querySelector('[data-oc-prov]').value.trim();
        if (!/^\d+$/.test(oc)) { C.toast('⚠️ Poné el N° de OC', 'error'); return; }
        if (!prov) { C.toast('⚠️ Elegí el proveedor como figura en ANEXO PROVEEDORES', 'error'); return; }
        if (!confirm('Se van a cargar en BASE SUMINISTROS UNIDADES los renglones de ' + adj + ' con la OC ' + oc + ' (' + anio + '). ¿Sigo?')) return;
        operar({ op: 'contratos', adj: adj, oc: oc, anio: anio, proveedor: prov }).then(function (r) {
          C.toast('✅ OC ' + oc + ': ' + r.renglones + ' renglones cargados en la base. Ya se puede facturar.', 'ok');
          C.recargar(); return Datos.leerPlan(P.pestana);
        }).then(function (r) { if (r) { P = r; pintarEditor(); } }).catch(function () {});
      }
    });
    cuerpo.addEventListener('toggle', function (e) { if (e.target.id === 'catVarios') catAbierto = e.target.open; }, true);
    cuerpo.addEventListener('focusout', function (e) { if (e.target.id === 'prDet') setTimeout(function () { var c = $('catSug'); if (c && !c.contains(document.activeElement)) c.hidden = true; }, 200); });
    cuerpo.addEventListener('mousedown', function (e) { if (e.target.closest('#catSug')) e.preventDefault(); });
    window.addEventListener('beforeunload', function () { if (Object.keys(cola).length) guardarPend(); });
    if ($('dlgVarias')) {
      $('dlgVarias').addEventListener('input', function (e) {
        if (e.target.id === 'vaBuscar') { var q = C.normal(e.target.value); document.querySelectorAll('#vaLista .va-item').forEach(function (l) { l.hidden = q && C.normal(l.textContent).indexOf(q) < 0; }); return; }
        if (e.target.id === 'vaBuscarRen') { var qr = C.normal(e.target.value); document.querySelectorAll('#vaRenLista .va-item').forEach(function (l) { l.hidden = qr && C.normal(l.textContent).indexOf(qr) < 0; }); return; }
        resumenVarias();
      });
      $('dlgVarias').addEventListener('change', resumenVarias);
      $('vaCant').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); if (!$('vaAplicar').disabled) aplicarVarias(); } });
      $('vaAplicar').addEventListener('click', aplicarVarias);
      $('vaCancelar').addEventListener('click', function () { $('dlgVarias').close(); });
      $('vaMarcar').addEventListener('click', function () { document.querySelectorAll('#vaLista .va-item:not([hidden]) [data-va]').forEach(function (c) { c.checked = true; }); resumenVarias(); });
      $('vaNinguna').addEventListener('click', function () { document.querySelectorAll('#vaLista [data-va]').forEach(function (c) { c.checked = false; }); resumenVarias(); });
      $('vaRenMarcar').addEventListener('click', function () { document.querySelectorAll('#vaRenLista .va-item:not([hidden]) [data-va-ren]').forEach(function (c) { c.checked = true; }); resumenVarias(); });
      $('vaRenNinguno').addEventListener('click', function () { document.querySelectorAll('#vaRenLista [data-va-ren]').forEach(function (c) { c.checked = false; }); resumenVarias(); });
    }
  }

  window.Planificacion = { iniciar: iniciar, pintar: pintar, abierto: function () { return !!P; } };
})();
