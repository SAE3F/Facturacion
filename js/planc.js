/* Plan por contrato (NUEVO 1.26.0) — pensado para SAE.
   Para contratos que ya existen (gas, electricidad, plomería, equipamiento, utensilios…): qué escuela lleva qué
   ítem o renglón, cuánto, en qué mes y cuánto ya se hizo. Se guarda en la pestaña PLAN ENTREGAS (una fila por
   escuela e ítem) y se cruza solo con las facturas, que en SAE siempre dicen la escuela.
   app.js llama a PlanContrato.iniciar(ctx); plan.js llama a PlanContrato.pintar(); Entregas usa
   PlanContrato.opcionesEntregas() y PlanContrato.pintarEntregas(). */
(function () {
  'use strict';
  var C = null, Cc = null;                 // contexto y contrato abierto
  var cola = {}, timer = null, guardando = false;
  var abiertas = {}, filtro = { q: '', mes: '', estado: '' };
  var MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

  function $(id) { return document.getElementById(id); }
  function esc(t) { return C.esc(t); }
  function lista() { var D = C.D(); return D && Array.isArray(D.planEntregas) ? D.planEntregas : null; }
  function disponible() { return !!lista() && !C.esNoe(); }
  function claveDe(x) { return [x.tipo, String(x.oc), String(x.sum), String(x.anio || '')].join('|'); }
  function contratoDe(clave) { return C.contratos().filter(function (c) { return (c.tipo === 'u' || c.tipo === 'i') && claveDe(c) === clave; })[0] || null; }
  function filasDe(c) { var k = claveDe(c); return (lista() || []).filter(function (x) { return claveDe(x) === k; }); }
  function codigos(c) {
    return c.tipo === 'u' ? c.renglones.map(function (r) { return { cod: String(r.renglon), det: r.detalle, precio: r.precio }; })
      : c.items.map(function (r) { return { cod: String(r.item), det: r.detalle, precio: r.precio }; });
  }
  function claveCod(c, x) { return c.tipo === 'u' ? C.claveRen(x) : C.normCodigo(x); }
  function precioDe(c, cod) { var k = claveCod(c, cod); var x = codigos(c).filter(function (y) { return claveCod(c, y.cod) === k; })[0]; return x ? (x.precio || 0) : 0; }
  // "EP 08" = "EP 8" = "E.P. N° 8"; una escuela coincide con un texto si son iguales o si el texto la contiene entera
  function claveInst(t) { return C.normal(t).replace(/\bn[°º]?\s*(?=\d)/g, ' ').replace(/[^a-z0-9 ]/g, ' ').replace(/\b0+(\d)/g, '$1').replace(/\s+/g, ' ').trim(); }
  function mismaInst(a, b) {
    var x = claveInst(a), y = claveInst(b); if (!x || !y) return false;
    if (x === y) return true;
    var corto = x.length < y.length ? x : y, largo = x.length < y.length ? y : x;
    return corto.length >= 4 && (' ' + largo + ' ').indexOf(' ' + corto + ' ') >= 0;
  }
  function nuevoId() { return 'pe-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7); }
  function mesDeFecha(f) { var m = /^\d{4}-(\d{2})/.exec(f || ''); return m ? MESES[+m[1] - 1] : ''; }

  // ------------------------------------------------------------ cruce con facturas
  // { [claveInst]: { [claveCod]: { cant, meses:{}, facturas:{} } } } y la lista de escuelas facturadas (nombre tal cual)
  function facturado(c) {
    var porInst = {}, nombres = {};
    C.facturasDelContrato(c).forEach(function (f) {
      var nom = String(f.escuela || '').trim(); if (!nom) return;
      var ki = claveInst(nom); if (!ki) return;
      // en SAE, en las de unidades muchas veces el destino es el mes ("Junio") o un grupo: no es una escuela
      if (/^(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre|redeterminacion|colonias?)\b/.test(ki)) { ki = '__mes__'; nom = 'Sin escuela (la factura dice el mes)'; }
      nombres[ki] = nombres[ki] || nom;
      var kc = claveCod(c, f.renglon), e = (porInst[ki] = porInst[ki] || {});
      var x = e[kc] = e[kc] || { cant: 0, meses: {}, facturas: {}, porMes: {}, monto: 0, cod: String(f.renglon), det: f.detalle || '' };
      x.cant += Number(f.unidades) || 0; x.monto += Number(f.monto) || 0;
      var m = mesDeFecha(f.fecha); if (m) { x.meses[m] = true; x.porMes[m] = (x.porMes[m] || 0) + (Number(f.unidades) || 0); }
      if (f.factura) x.facturas[String(f.factura).replace(/^'/, '')] = true;
    });
    return { porInst: porInst, nombres: nombres };
  }
  function factDe(fa, inst, cod, c) {
    var k = claveCod(c, cod), tot = { cant: 0, meses: {}, facturas: {} };
    Object.keys(fa.porInst).forEach(function (ki) {
      if (!mismaInst(ki, inst)) return;
      var x = fa.porInst[ki][k]; if (!x) return;
      tot.cant += x.cant; Object.assign(tot.meses, x.meses); Object.assign(tot.facturas, x.facturas);
    });
    return tot;
  }

  // ------------------------------------------------------------ inicio: lista de planes por contrato
  function pintar() {
    var caja = $('pcInicio'); if (!caja) return;
    caja.hidden = !disponible();
    if (!disponible()) return;
    if (Cc) { pintarEditor(); return; }
    var grupos = {};
    lista().forEach(function (x) { var k = claveDe(x); (grupos[k] = grupos[k] || []).push(x); });
    var ks = Object.keys(grupos);
    $('pcLista').innerHTML = ks.length ? ks.map(function (k) {
      var c = contratoDe(k), fs = grupos[k], esc_ = {};
      fs.forEach(function (x) { esc_[claveInst(x.inst)] = 1; });
      var pl = 0, he = 0; fs.forEach(function (x) { pl += x.cant; he += Math.min(x.hecho, x.cant); });
      var t = c ? C.nombre(c.servicio) + ' · ' + c.proveedor + ' · OC ' + c.oc : 'Contrato OC ' + fs[0].oc + ' (no está en la base)';
      return '<div class="plan-card"><div><strong>' + esc(t) + '</strong> ' + badge(fs[0].tipo) + '<div class="sub">' + Object.keys(esc_).length + ' escuelas · ' + fs.length + ' líneas · hecho ' + C.numero(he) + ' de ' + C.numero(pl) + '</div></div>' +
        (c ? '<button type="button" class="btn btn-primary btn-sm" data-pc-abrir="' + esc(k) + '">Abrir</button>' : '') + '</div>';
    }).join('') : '<div class="vacio">Todavía no hay contratos planificados. Buscá uno arriba para empezar.</div>';
  }
  function badge(t) { return t === 'i' ? '<span class="pill azul pc-tipo">ÍTEMS</span>' : '<span class="pill verde pc-tipo">UNIDADES</span>'; }
  function sugContratos() {
    var q = C.normal($('pcBuscarC').value), caja = $('pcSugC');
    if (q.length < 2) { caja.hidden = true; return; }
    var pal = q.split(' ').filter(Boolean);
    var L = C.contratos().filter(function (c) { return (c.tipo === 'u' || c.tipo === 'i') && pal.every(function (w) { return c.texto.indexOf(w) >= 0; }); }).slice(0, 12);
    caja.innerHTML = L.length ? L.map(function (c) {
      var n = filasDe(c).length;
      return '<div class="cat-op" data-pc-abrir="' + esc(claveDe(c)) + '"><div>' + esc(C.nombre(c.servicio)) + ' ' + badge(c.tipo) + '</div><div class="sub">' + esc(c.proveedor + ' · SUM ' + c.sum + ' · OC ' + c.oc + ' (' + c.anio + ')' + (n ? ' · ya tiene plan (' + n + ' líneas)' : '')) + '</div></div>';
    }).join('') : '<div class="cat-op sub">No hay contratos con ese texto.</div>';
    caja.hidden = false;
  }

  // ------------------------------------------------------------ editor
  function abrir(clave) {
    var c = contratoDe(clave); if (!c) { C.toast('⚠️ Ese contrato no está en la base', 'error'); return; }
    Cc = c; abiertas = {}; vacias = []; filtro = { q: '', mes: '', estado: '' };
    $('pcBuscarC').value = ''; $('pcSugC').hidden = true;
    $('planInicio').hidden = true; $('pcEditor').hidden = false;
    pintarEditor(); estado('ok');
    if (!filasDe(c).length) setTimeout(function () { var x = $('pcNuevaEsc'); if (x) x.focus(); }, 50);
  }
  function cerrar() { if (Object.keys(cola).length) guardarYa(); Cc = null; $('pcEditor').hidden = true; $('planInicio').hidden = false; pintar(); }
  function estado(e, txt) {
    var el = $('pcGuardado'); if (!el) return;
    var m = { ok: ['verde', '✅ Guardado'], pend: ['naranja', '✏️ Sin guardar…'], guardando: ['azul', '⏳ Guardando…'], error: ['rojo', '⚠️ ' + (txt || 'No se pudo guardar: se reintenta')] }[e];
    el.className = 'pill ' + m[0]; el.id = 'pcGuardado'; el.textContent = m[1];
  }
  // cambia una fila en memoria y la manda a la cola de guardado
  function tocar(x) {
    var L = lista(), i = L.map(function (y) { return y.id; }).indexOf(x.id);
    if (i >= 0) L[i] = x; else L.push(x);
    cola[x.id] = x; estado('pend');
    clearTimeout(timer); timer = setTimeout(guardarYa, 1200);
  }
  function guardarYa() {
    if (guardando) { clearTimeout(timer); timer = setTimeout(guardarYa, 800); return; }
    var ids = Object.keys(cola); if (!ids.length) return;
    var lote = ids.map(function (k) { return cola[k]; }); cola = {}; guardando = true; estado('guardando');
    Datos.planEntregas({ op: 'guardar', filas: lote, actuales: lista() }).then(function (r) {
      guardando = false;
      if (!Object.keys(cola).length) { C.D().planEntregas = r.planEntregas; estado('ok'); if (C.pintarEntregas) C.pintarEntregas(); }
    }).catch(function (err) {
      guardando = false; lote.forEach(function (x) { if (!cola[x.id]) cola[x.id] = x; });
      estado('error', err.message); clearTimeout(timer); timer = setTimeout(guardarYa, 8000);
    });
  }
  function borrar(ids, inst) {
    var L = lista(); C.D().planEntregas = L.filter(function (x) { return ids.indexOf(x.id) < 0; });
    ids.forEach(function (id) { delete cola[id]; });
    pintarEditor(); estado('guardando');
    Datos.planEntregas({ op: 'borrar', ids: ids, inst: inst, actuales: L }).then(function (r) {
      if (!Object.keys(cola).length) C.D().planEntregas = r.planEntregas; estado('ok'); if (C.pintarEntregas) C.pintarEntregas();
    }).catch(function (err) { C.toast('❌ No se pudo borrar: ' + err.message, 'error'); estado('error', err.message); });
  }

  function escuelasDelPlan(fs) {
    var orden = [], g = {};
    fs.forEach(function (x) { var k = claveInst(x.inst); if (!g[k]) { g[k] = { nombre: x.inst, filas: [] }; orden.push(k); } g[k].filas.push(x); });
    return orden.map(function (k) { return g[k]; });
  }
  function estadoEsc(c, fa, e) {
    var tot = 0, comp = 0, alguno = false;
    e.filas.forEach(function (x) { if (!(x.cant > 0)) return; tot++; var f = factDe(fa, e.nombre, x.cod, c).cant, ent = Math.max(f, x.hecho); if (ent >= x.cant) comp++; if (ent > 0) alguno = true; });
    return !tot ? 'pend' : (comp === tot ? 'ok' : (alguno ? 'parc' : 'pend'));
  }
  var PILL = { ok: '<span class="pill verde">✅ Hecho</span>', parc: '<span class="pill naranja">🟠 Parcial</span>', pend: '<span class="pill sin">⏳ Pendiente</span>' };

  function pintarEditor() {
    var c = Cc; if (!c) return;
    var fs = filasDe(c), fa = facturado(c), escs = escuelasDelPlan(fs);
    vacias = vacias.filter(function (n) { return !escs.some(function (e) { return mismaInst(e.nombre, n); }); });
    escs = escs.concat(vacias.map(function (n) { return { nombre: n, filas: [] }; }));
    var pl = 0, he = 0, monto = 0, montoHecho = 0;
    fs.forEach(function (x) { var pr = precioDe(c, x.cod), ent = Math.min(Math.max(x.hecho, factDe(fa, x.inst, x.cod, c).cant), x.cant); pl += x.cant; he += ent; monto += x.cant * pr; montoHecho += ent * pr; });
    $('pcTitulo').innerHTML = '📋 ' + esc(C.nombre(c.servicio)) + ' ' + badge(c.tipo);
    $('pcResumen').textContent = c.proveedor + ' · SUM ' + c.sum + ' · OC ' + c.oc + ' (' + c.anio + ') · ' + escs.length + ' ' + (escs.length === 1 ? 'escuela' : 'escuelas') + ' · ' + fs.length + (fs.length === 1 ? ' línea' : ' líneas') +
      (monto ? ' · hecho ' + C.plata(montoHecho) + ' de ' + C.plata(monto) : '');
    var q = claveInst(filtro.q);
    var visibles = escs.filter(function (e) {
      if (q && claveInst(e.nombre).indexOf(q) < 0) return false;
      if (filtro.estado && estadoEsc(c, fa, e) !== filtro.estado) return false;
      if (filtro.mes && !e.filas.some(function (x) { return x.mes === filtro.mes || mesDeFecha(x.fechaHecho) === filtro.mes; })) return false;
      return true;
    });
    // escuelas que ya tienen facturas en este contrato pero no están en el plan: se pueden sumar de un toque
    var enPlan = escs.map(function (e) { return e.nombre; });
    var sinPlan = Object.keys(fa.nombres).filter(function (ki) { return ki !== '__mes__' && !enPlan.some(function (n) { return mismaInst(n, ki); }); }).map(function (ki) { return fa.nombres[ki]; });
    var nombres = window.Armador && Armador.nombres ? Armador.nombres(C.D()) : [];
    $('pcCuerpo').innerHTML =
      '<div class="plan-agregar"><input id="pcNuevaEsc" list="pcEscuelas" placeholder="＋ Agregar una escuela al plan (escribí y elegí)" aria-label="Escuela">' +
      '<button type="button" class="btn btn-primary btn-sm" id="pcAgregarEsc">＋ Agregar escuela</button></div>' +
      '<datalist id="pcEscuelas">' + nombres.map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') + '</datalist>' +
      (function () {   // NUEVO 1.26.0: agregar un grupo entero (todos los JM, las UDI, un grupo propio…)
        var gs = window.Armador && Armador.grupos ? Armador.grupos(C.D()) : [];
        if (!gs.length) return '';
        return '<div class="grupos-plan"><span class="sub">Agregar un grupo:</span> ' + gs.map(function (g, i) {
          var faltan = g.lista.filter(function (n) { return !escs.some(function (e) { return mismaInst(e.nombre, n); }); }).length;
          return '<button type="button" class="chip-filtro chip-grupo' + (faltan ? '' : ' completo') + '" data-pc-grupo="' + i + '" title="' + esc(g.lista.join(', ')) + '"' + (faltan ? '' : ' disabled') + '>' +
            (g.fijo ? '' : '⭐ ') + esc(g.nombre) + ' <span class="sub">· ' + (faltan ? faltan : '✓') + '</span></button>';
        }).join('') + '</div>';
      })() +
      (sinPlan.length ? '<details class="plan-pegar"><summary>🧾 ' + sinPlan.length + (sinPlan.length === 1 ? ' escuela tiene' : ' escuelas tienen') + ' facturas de este contrato y no ' + (sinPlan.length === 1 ? 'está' : 'están') + ' en el plan</summary><div class="plan-chips">' +
        sinPlan.map(function (n) { return '<button type="button" class="chip-filtro" data-pc-desde-fact="' + esc(n) + '" title="Agregarla al plan con lo que ya se le facturó">＋ ' + esc(n) + '</button>'; }).join('') + '</div></details>' : '') +
      '<div class="filtros-linea"><input id="pcFiltroQ" placeholder="Filtrar escuelas…" value="' + esc(filtro.q) + '">' +
      '<select id="pcFiltroMes" aria-label="Mes"><option value="">Todos los meses</option>' + MESES.map(function (m) { return '<option' + (filtro.mes === m ? ' selected' : '') + '>' + m + '</option>'; }).join('') + '</select>' +
      '<select id="pcFiltroEstado" aria-label="Estado"><option value="">Todos los estados</option><option value="pend"' + (filtro.estado === 'pend' ? ' selected' : '') + '>⏳ Pendientes</option><option value="parc"' + (filtro.estado === 'parc' ? ' selected' : '') + '>🟠 Parciales</option><option value="ok"' + (filtro.estado === 'ok' ? ' selected' : '') + '>✅ Hechas</option></select></div>' +
      '<div id="pcEscs">' + (visibles.length ? visibles.map(function (e) { return tarjeta(c, fa, e); }).join('') : '<div class="vacio">' + (escs.length ? 'No hay escuelas con ese filtro.' : 'Agregá la primera escuela arriba.') + '</div>') + '</div>';
  }
  function tarjeta(c, fa, e) {
    var k = claveInst(e.nombre), est = estadoEsc(c, fa, e), monto = 0;
    e.filas.forEach(function (x) { monto += x.cant * precioDe(c, x.cod); });
    var esU = c.tipo === 'u';
    return '<details class="item ent-item pc-esc" data-pc-esc="' + esc(k) + '"' + (abiertas[k] ? ' open' : '') + '><summary><div class="ent-cab"><strong>' + esc(e.nombre) + '</strong>' +
      '<span class="sub">' + e.filas.length + (e.filas.length === 1 ? ' línea' : ' líneas') + (monto ? ' · ' + C.plata(monto) : '') + '</span></div>' + PILL[est] + '</summary><div class="cuerpo">' +
      '<div class="tabla-caja"><table class="tabla-chica pc-tabla"><thead><tr><th>' + (esU ? 'Rengl.' : 'Ítem') + '</th><th>Detalle</th><th class="num">Cant.</th><th>Mes</th><th class="num">Hecho</th><th class="num">Facturado</th><th>Nota</th><th></th></tr></thead><tbody>' +
      e.filas.map(function (x) {
        var f = factDe(fa, e.nombre, x.cod, c), ent = Math.max(f.cant, x.hecho), ok = x.cant > 0 && ent >= x.cant;
        return '<tr' + (ok ? ' class="ok-fila"' : '') + ' data-pc-id="' + esc(x.id) + '"><td>' + esc(x.cod) + '</td><td>' + esc(x.det) + '</td>' +
          '<td class="num"><input class="pc-num" data-pc-campo="cant" inputmode="decimal" value="' + (x.cant || '') + '" aria-label="Cantidad"></td>' +
          '<td><select data-pc-campo="mes" aria-label="Mes previsto"><option value="">—</option>' + MESES.map(function (m) { return '<option' + (x.mes === m ? ' selected' : '') + '>' + m + '</option>'; }).join('') + '</select></td>' +
          '<td class="num nw"><input class="pc-num" data-pc-campo="hecho" inputmode="decimal" value="' + (x.hecho || '') + '" placeholder="0" aria-label="Hecho"><button type="button" class="btn-x" data-pc-hecho="1" title="Marcar todo hecho (' + C.numero(x.cant) + ')">✓</button>' +
          (x.fechaHecho ? '<div class="sub">' + esc(x.fechaHecho) + '</div>' : '') + '</td>' +
          '<td class="num" title="' + esc(Object.keys(f.facturas).join(', ')) + '">' + (f.cant ? C.numero(f.cant) + '<div class="sub">' + esc(Object.keys(f.meses).join(', ')) + '</div>' : '—') + '</td>' +
          '<td><input data-pc-campo="nota" value="' + esc(x.nota) + '" placeholder="Acta, remito…" aria-label="Nota"></td>' +
          '<td><button type="button" class="btn-x" data-pc-borrar="1" title="Quitar esta línea">🗑</button></td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<div class="plan-agregar pc-agregar"><div class="cat-caja"><input data-pc-buscar="' + esc(e.nombre) + '" placeholder="🔎 ' + (esU ? 'Renglón' : 'Código o texto del ítem (ej: 2.7, termocupla)') + '…" autocomplete="off" aria-label="Agregar ' + (esU ? 'renglón' : 'ítem') + '"><div class="cat-sug" hidden></div></div>' +
      '<input class="pc-num" data-pc-nueva-cant placeholder="Cant." inputmode="decimal" value="1" aria-label="Cantidad">' +
      '<select data-pc-nueva-mes aria-label="Mes previsto"><option value="">Mes…</option>' + MESES.map(function (m) { return '<option' + (filtro.mes === m ? ' selected' : '') + '>' + m + '</option>'; }).join('') + '</select></div>' +
      '<div class="ent-acciones"><button type="button" class="btn btn-secondary btn-sm" data-pc-todo-hecho="' + esc(e.nombre) + '">✓ Todo hecho</button>' +
      '<button type="button" class="btn btn-secondary btn-sm" data-pc-quitar-esc="' + esc(e.nombre) + '">🗑 Quitar escuela</button></div>' +
      '</div></details>';
  }
  function filaPorId(id) { return (lista() || []).filter(function (x) { return x.id === id; })[0]; }
  function hoy() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function base(c, inst) { return { tipo: c.tipo, sum: c.sum, oc: c.oc, anio: c.anio, inst: inst, cod: '', det: '', cant: 0, mes: '', hecho: 0, fechaHecho: '', nota: '' }; }
  function agregarLinea(inst, cod, cant, mes) {
    var c = Cc, it = codigos(c).filter(function (y) { return claveCod(c, y.cod) === claveCod(c, cod); })[0];
    if (!it) { C.toast('⚠️ "' + cod + '" no está en la lista del contrato', 'error'); return false; }
    var ya = filasDe(c).filter(function (x) { return mismaInst(x.inst, inst) && claveCod(c, x.cod) === claveCod(c, it.cod) && (x.mes || '') === (mes || ''); })[0];
    if (ya) { ya = Object.assign({}, ya, { cant: (ya.cant || 0) + cant }); tocar(ya); C.toast('➕ Se sumó a la línea que ya estaba (' + it.cod + ')', 'ok'); }
    else tocar(Object.assign(base(c, inst), { id: nuevoId(), cod: it.cod, det: it.det, cant: cant, mes: mes || '' }));
    abiertas[claveInst(inst)] = true;
    return true;
  }
  var sugActual = [];
  function pintarSugItems(inp) {
    var caja = inp.parentNode.querySelector('.cat-sug'), q = inp.value.trim(), c = Cc;
    if (!q) { caja.hidden = true; return; }
    var nq = C.normal(q), nc = claveCod(c, q), pal = nq.split(' ').filter(Boolean);
    sugActual = codigos(c).filter(function (y) {
      var k = claveCod(c, y.cod);
      return k === nc || k.indexOf(nc + '.') === 0 || pal.every(function (w) { return C.normal(y.cod + ' ' + y.det).indexOf(w) >= 0; });
    }).slice(0, 12);
    caja.innerHTML = sugActual.length ? sugActual.map(function (y, i) {
      return '<div class="cat-op' + (i === 0 ? ' activo' : '') + '" data-pc-sug="' + i + '"><div><strong>' + esc(y.cod) + '</strong> · ' + esc(y.det) + '</div>' + (y.precio ? '<div class="sub">' + C.plata(y.precio) + '</div>' : '') + '</div>';
    }).join('') : '<div class="cat-op sub">No hay ' + (c.tipo === 'u' ? 'renglones' : 'ítems') + ' con eso en este contrato.</div>';
    caja.hidden = false;
  }
  function elegirSug(inp, y) {
    var card = inp.closest('.cuerpo');
    var cant = C.leerNum(card.querySelector('[data-pc-nueva-cant]').value) || 1, mes = card.querySelector('[data-pc-nueva-mes]').value;
    if (agregarLinea(inp.dataset.pcBuscar, y.cod, cant, mes)) {
      pintarEditor();
      var nuevo = document.querySelector('#pcEscs [data-pc-esc="' + claveInst(inp.dataset.pcBuscar) + '"] [data-pc-buscar]');
      if (nuevo) nuevo.focus();
    }
  }

  // ------------------------------------------------------------ Entregas (escuela y mes)
  // CAMBIO 1.27.0: en SAE aparecen todos los contratos; primero los que tienen plan (📋), después el resto (🧾, solo lo facturado)
  function opcionesEntregas() {
    if (!disponible()) return [];
    var ks = {}; lista().forEach(function (x) { ks[claveDe(x)] = 1; });
    var txt = function (c) { return C.nombre(c.servicio) + ' · ' + c.proveedor + ' · OC ' + c.oc + (c.tipo === 'i' ? ' (ÍTEMS)' : ' (UNIDADES)'); };
    var todos = C.contratos().filter(function (c) { return c.tipo === 'u' || c.tipo === 'i'; });
    var con = todos.filter(function (c) { return ks[claveDe(c)]; }), sin = todos.filter(function (c) { return !ks[claveDe(c)]; });
    sin.sort(function (a, b) { return (b.anio || '').localeCompare(a.anio || '') || C.nombre(a.servicio).localeCompare(C.nombre(b.servicio)); });
    return con.map(function (c) { return { valor: 'c:' + claveDe(c), texto: '📋 ' + txt(c) }; })
      .concat(sin.map(function (c) { return { valor: 'c:' + claveDe(c), texto: '🧾 ' + txt(c) + ' · sin plan' }; }));
  }
  // tarjeta de una escuela con lo facturado (sin plan): código, detalle, cantidad, meses y facturas
  function tarjetaFacturado(c, fa, ki, mes, titulo) {
    var lineas = Object.keys(fa.porInst[ki] || {}).map(function (kc) { return fa.porInst[ki][kc]; })
      .filter(function (x) { return !mes || x.porMes[mes]; })
      .sort(function (a, b) { return String(a.cod).localeCompare(String(b.cod), 'es', { numeric: true }); });
    if (!lineas.length) return null;
    var monto = lineas.reduce(function (t, x) { return t + (mes ? (x.porMes[mes] || 0) * precioDe(c, x.cod) : x.monto); }, 0);
    var facts = {}; lineas.forEach(function (x) { Object.assign(facts, x.facturas); });
    var html = '<details class="item ent-item"><summary><div class="ent-cab"><strong>' + esc(titulo || fa.nombres[ki]) + '</strong><span class="sub">' + lineas.length + (lineas.length === 1 ? ' línea' : ' líneas') +
      (monto ? ' · ' + C.plata(monto) : '') + ' · Factura' + (Object.keys(facts).length > 1 ? 's ' : ' ') + esc(Object.keys(facts).slice(0, 4).join(', ')) + (Object.keys(facts).length > 4 ? '…' : '') + '</span></div><span class="pill sin">🧾 Facturado</span></summary>' +
      '<div class="cuerpo"><div class="tabla-caja"><table class="tabla-chica"><thead><tr><th>' + (c.tipo === 'u' ? 'Rengl.' : 'Ítem') + '</th><th>Detalle</th><th class="num">Facturado</th><th>Meses</th><th>Facturas</th></tr></thead><tbody>' +
      lineas.map(function (x) {
        var it = codigos(c).filter(function (y) { return claveCod(c, y.cod) === claveCod(c, x.cod); })[0];
        return '<tr><td>' + esc(x.cod) + '</td><td>' + esc(it ? it.det : x.det) + '</td><td class="num">' + C.numero(mes ? x.porMes[mes] : x.cant) + '</td>' +
          '<td>' + esc(MESES.filter(function (m) { return x.meses[m]; }).map(function (m) { return m + (mes ? '' : ' (' + C.numero(x.porMes[m]) + ')'); }).join(', ') || '—') + '</td><td class="sub">' + esc(Object.keys(x.facturas).join(', ')) + '</td></tr>';
      }).join('') + '</tbody></table></div></div></details>';
    return { html: html, monto: monto };
  }
  function pintarEntregas(valor, q, fe, mes) {
    var c = contratoDe(valor.slice(2)); if (!c) return;
    var fs = filasDe(c), fa = facturado(c);
    if (!fs.length) {   // sin plan: solo lo facturado, por escuela y mes
      var nq0 = claveInst(q || ''), monto0 = 0;
      var cards = Object.keys(fa.nombres).sort(function (a, b) { return fa.nombres[a].localeCompare(fa.nombres[b], 'es', { numeric: true }); })
        .filter(function (ki) { return !nq0 || ki.indexOf(nq0) >= 0; })
        .map(function (ki) { var t = tarjetaFacturado(c, fa, ki, mes); if (t) monto0 += t.monto; return t; }).filter(Boolean);
      $('entResumen').innerHTML = badge(c.tipo) + ' 🧾 <strong>Sin plan</strong>: se ve lo facturado por escuela' + (mes ? ' en ' + esc(mes) : '') + ' · <strong>' + cards.length + '</strong> escuelas' + (monto0 ? ' · ' + C.plata(monto0) : '') +
        ' · <button type="button" class="btn-link" data-pc-ir-plan="' + esc(claveDe(c)) + '">📋 Armarle el plan</button> para ver qué falta.';
      $('entLista').innerHTML = fe ? '<div class="vacio">Sin plan no hay estados (hecho / parcial / pendiente): armale el plan para verlos.</div>'
        : (cards.map(function (t) { return t.html; }).join('') || '<div class="vacio">' + (mes || nq0 ? 'No hay facturas con ese filtro.' : 'Este contrato todavía no tiene facturas con escuela.') + '</div>');
      return;
    }
    var escs = escuelasDelPlan(fs), tot = { n: 0, ok: 0, parc: 0, pend: 0, monto: 0, hecho: 0 };
    var nq = claveInst(q || '');
    var filtroMes = function (x, f) { return !mes || x.mes === mes || mesDeFecha(x.fechaHecho) === mes || f.meses[mes]; };
    var tarjetas = escs.map(function (e) {
      var filas = e.filas.map(function (x) { var f = factDe(fa, e.nombre, x.cod, c); return { x: x, f: f, ent: Math.max(f.cant, x.hecho) }; })
        .filter(function (r) { return filtroMes(r.x, r.f); });
      if (!filas.length) return null;
      var comp = 0, alguno = false, monto = 0, hecho = 0;
      filas.forEach(function (r) { var pr = precioDe(c, r.x.cod); monto += r.x.cant * pr; hecho += Math.min(r.ent, r.x.cant) * pr; if (r.ent >= r.x.cant && r.x.cant > 0) comp++; if (r.ent > 0) alguno = true; });
      var est = comp === filas.length ? 'ok' : (alguno ? 'parc' : 'pend');
      tot.n++; tot[est]++; tot.monto += monto; tot.hecho += hecho;
      return { e: e, filas: filas, est: est, monto: monto };
    }).filter(Boolean);
    // facturado a escuelas que no están en el plan
    var enPlan = escs.map(function (e) { return e.nombre; });
    var fuera = Object.keys(fa.nombres).filter(function (ki) { return !enPlan.some(function (n) { return mismaInst(n, ki); }); });
    $('entResumen').innerHTML = badge(c.tipo) + ' <strong>' + tot.n + '</strong> escuelas' + (mes ? ' con algo en ' + esc(mes) : '') + ' · ✅ ' + tot.ok + ' hechas · 🟠 ' + tot.parc + ' parciales · ⏳ ' + tot.pend + ' pendientes' +
      (tot.monto ? ' · ' + C.plata(tot.hecho) + ' de ' + C.plata(tot.monto) : '') + (fuera.length ? ' · 🧾 ' + fuera.length + ' escuelas facturadas fuera del plan' : '');
    var html = tarjetas.filter(function (t) { return (!nq || claveInst(t.e.nombre).indexOf(nq) >= 0) && (!fe || t.est === fe); }).map(function (t) {
      return '<details class="item ent-item"><summary><div class="ent-cab"><strong>' + esc(t.e.nombre) + '</strong><span class="sub">' + t.filas.length + (t.filas.length === 1 ? ' línea' : ' líneas') + (t.monto ? ' · ' + C.plata(t.monto) : '') + '</span></div>' + PILL[t.est] + '</summary>' +
        '<div class="cuerpo"><div class="tabla-caja"><table class="tabla-chica"><thead><tr><th>' + (c.tipo === 'u' ? 'Rengl.' : 'Ítem') + '</th><th>Detalle</th><th>Mes previsto</th><th class="num">Plan</th><th class="num">Hecho</th><th class="num">Facturado</th><th class="num">Falta</th></tr></thead><tbody>' +
        t.filas.map(function (r) {
          var falta = Math.max(0, r.x.cant - r.ent);
          return '<tr' + (falta ? '' : ' class="ok-fila"') + '><td>' + esc(r.x.cod) + '</td><td>' + esc(r.x.det) + (r.x.nota ? '<div class="sub">' + esc(r.x.nota) + '</div>' : '') + '</td><td>' + esc(r.x.mes || '—') + '</td>' +
            '<td class="num">' + C.numero(r.x.cant) + '</td><td class="num">' + (r.x.hecho ? C.numero(r.x.hecho) + (r.x.fechaHecho ? '<div class="sub">' + esc(r.x.fechaHecho) + '</div>' : '') : '—') + '</td>' +
            '<td class="num" title="' + esc(Object.keys(r.f.facturas).join(', ')) + '">' + (r.f.cant ? C.numero(r.f.cant) + '<div class="sub">' + esc(Object.keys(r.f.meses).join(', ')) + '</div>' : '—') + '</td>' +
            '<td class="num">' + (falta ? '<strong>' + C.numero(falta) + '</strong>' : '✓') + '</td></tr>';
        }).join('') + '</tbody></table></div></div></details>';
    }).join('');
    if (fuera.length && !fe) {
      var fueraHtml = fuera.filter(function (ki) { return !nq || ki.indexOf(nq) >= 0; }).map(function (ki) { var t = tarjetaFacturado(c, fa, ki, mes, '🧾 ' + fa.nombres[ki] + ' (fuera del plan)'); return t ? t.html : ''; }).join('');
      if (fueraHtml) html += '<p class="sub" style="margin:.8rem 0 .3rem">Facturado a escuelas que no están en el plan (para controlarlas, sumalas desde Planificación):</p>' + fueraHtml;
    }
    $('entLista').innerHTML = html || '<div class="vacio">No hay escuelas con ese filtro.</div>';
  }

  // ------------------------------------------------------------ eventos
  function iniciar(ctx) {
    C = ctx;
    if (!$('pcInicio')) return;
    $('pcBuscarC').addEventListener('input', sugContratos);
    $('pcBuscarC').addEventListener('keydown', function (e) { if (e.key === 'Enter') { var o = $('pcSugC').querySelector('[data-pc-abrir]'); if (o) abrir(o.dataset.pcAbrir); } if (e.key === 'Escape') $('pcSugC').hidden = true; });
    $('pcBuscarC').addEventListener('blur', function () { setTimeout(function () { $('pcSugC').hidden = true; }, 200); });
    document.getElementById('entResumen').addEventListener('click', function (e) {
      var b = e.target.closest('[data-pc-ir-plan]'); if (!b) return;
      var tab = document.querySelector('[data-tab=plan]'); if (tab) tab.click();
      abrir(b.dataset.pcIrPlan);
    });
    document.getElementById('tab-plan').addEventListener('click', function (e) { var b = e.target.closest('[data-pc-abrir]'); if (b) abrir(b.dataset.pcAbrir); });
    $('pcVolver').addEventListener('click', cerrar);
    var cuerpo = $('pcCuerpo');
    cuerpo.addEventListener('toggle', function (e) { var d = e.target; if (d.dataset && d.dataset.pcEsc) abiertas[d.dataset.pcEsc] = d.open; }, true);
    cuerpo.addEventListener('mousedown', function (e) { if (e.target.closest('.cat-sug')) e.preventDefault(); });
    cuerpo.addEventListener('input', function (e) {
      var t = e.target;
      if (t.dataset.pcBuscar !== undefined) { pintarSugItems(t); return; }
      if (t.id === 'pcFiltroQ') { filtro.q = t.value; clearTimeout(t._t); t._t = setTimeout(function () { pintarEditor(); var f = $('pcFiltroQ'); f.focus(); f.setSelectionRange(9999, 9999); }, 300); }
    });
    cuerpo.addEventListener('keydown', function (e) {
      var t = e.target;
      if (t.dataset.pcBuscar !== undefined && e.key === 'Enter') { e.preventDefault(); if (sugActual[0]) elegirSug(t, sugActual[0]); }
      if (t.dataset.pcBuscar !== undefined && e.key === 'Escape') t.parentNode.querySelector('.cat-sug').hidden = true;
      if (t.id === 'pcNuevaEsc' && e.key === 'Enter') { e.preventDefault(); $('pcAgregarEsc').click(); }
    });
    cuerpo.addEventListener('focusout', function (e) { var t = e.target; if (t.dataset && t.dataset.pcBuscar !== undefined) setTimeout(function () { var s = t.parentNode && t.parentNode.querySelector('.cat-sug'); if (s) s.hidden = true; }, 200); });
    cuerpo.addEventListener('change', function (e) {
      var t = e.target;
      if (t.id === 'pcFiltroMes') { filtro.mes = t.value; pintarEditor(); return; }
      if (t.id === 'pcFiltroEstado') { filtro.estado = t.value; pintarEditor(); return; }
      var campo = t.dataset.pcCampo; if (!campo) return;
      var x = filaPorId(t.closest('[data-pc-id]').dataset.pcId); if (!x) return;
      x = Object.assign({}, x);
      if (campo === 'cant' || campo === 'hecho') {
        var v = t.value.trim() === '' ? 0 : C.leerNum(t.value);
        if (!(v >= 0)) { C.toast('⚠️ Tiene que ser un número (0 o más)', 'error'); t.value = x[campo] || ''; return; }
        if (campo === 'hecho' && v > x.cant && !confirm('Ponés más hecho (' + C.numero(v) + ') que lo planificado (' + C.numero(x.cant) + '). ¿Sigo?')) { t.value = x.hecho || ''; return; }
        x[campo] = v;
        if (campo === 'hecho') x.fechaHecho = v ? (x.fechaHecho || hoy()) : '';
      } else x[campo] = t.value.trim();
      tocar(x); pintarEditor();
    });
    cuerpo.addEventListener('click', function (e) {
      var t = e.target, b;
      if (t.id === 'pcAgregarEsc') {
        var nom = $('pcNuevaEsc').value.trim(); if (!nom) { $('pcNuevaEsc').focus(); return; }
        var ya = filasDe(Cc).filter(function (x) { return mismaInst(x.inst, nom); })[0];
        if (ya) { abiertas[claveInst(ya.inst)] = true; pintarEditor(); C.toast('Esa escuela ya está en el plan', 'ok'); return; }
        // queda guardada recién cuando tenga su primera línea; mientras, se muestra vacía
        tocarVacia(nom); return;
      }
      if ((b = t.closest('[data-pc-grupo]'))) {
        var g = Armador.grupos(C.D())[+b.dataset.pcGrupo]; if (!g) return;
        var actuales = escuelasDelPlan(filasDe(Cc)).map(function (e) { return e.nombre; }).concat(vacias);
        var nuevas = g.lista.filter(function (n) { return !actuales.some(function (a) { return mismaInst(a, n); }); });
        if (nuevas.length > 15 && !confirm('Se agregan ' + nuevas.length + ' escuelas de "' + g.nombre + '". ¿Sigo?')) return;
        vacias = vacias.concat(nuevas);
        pintarEditor(); C.toast('➕ ' + nuevas.length + ' escuelas de "' + g.nombre + '": cargales lo que lleva cada una (las que queden vacías no se guardan)', 'ok');
        return;
      }
      if ((b = t.closest('[data-pc-sug]'))) { var inp = b.closest('.cat-caja').querySelector('[data-pc-buscar]'); elegirSug(inp, sugActual[+b.dataset.pcSug]); return; }
      if ((b = t.closest('[data-pc-hecho]'))) {
        var x = Object.assign({}, filaPorId(b.closest('[data-pc-id]').dataset.pcId));
        x.hecho = x.hecho >= x.cant ? 0 : x.cant; x.fechaHecho = x.hecho ? hoy() : '';
        tocar(x); pintarEditor(); return;
      }
      if ((b = t.closest('[data-pc-borrar]'))) {
        var id = b.closest('[data-pc-id]').dataset.pcId, xb = filaPorId(id);
        if (xb && xb.hecho && !confirm('Esa línea ya tiene algo hecho. ¿La quito igual?')) return;
        borrar([id], xb ? xb.inst : ''); return;
      }
      if ((b = t.closest('[data-pc-todo-hecho]'))) {
        var inst = b.dataset.pcTodoHecho, nota = prompt('Todo hecho en ' + inst + '. ¿Querés anotar el acta o remito? (opcional)', '');
        if (nota === null) return;
        filasDe(Cc).filter(function (x) { return mismaInst(x.inst, inst) && x.cant > 0 && x.hecho < x.cant; }).forEach(function (x) {
          tocar(Object.assign({}, x, { hecho: x.cant, fechaHecho: hoy(), nota: nota.trim() || x.nota }));
        });
        abiertas[claveInst(inst)] = true; pintarEditor(); return;
      }
      if ((b = t.closest('[data-pc-quitar-esc]'))) {
        var ie = b.dataset.pcQuitarEsc, ids = filasDe(Cc).filter(function (x) { return mismaInst(x.inst, ie); }).map(function (x) { return x.id; });
        vacias = vacias.filter(function (n) { return !mismaInst(n, ie); });
        if (!ids.length) { pintarEditor(); return; }
        if (!confirm('¿Quito ' + ie + ' del plan (' + ids.length + ' líneas)?')) return;
        borrar(ids, ie); return;
      }
      if ((b = t.closest('[data-pc-desde-fact]'))) {
        var n = b.dataset.pcDesdeFact, fa = facturado(Cc), k = claveInst(n), lineas = fa.porInst[k] || {};
        Object.keys(lineas).forEach(function (kc) {
          var it = codigos(Cc).filter(function (y) { return claveCod(Cc, y.cod) === kc; })[0]; if (!it) return;
          var meses = Object.keys(lineas[kc].meses);
          tocar(Object.assign(base(Cc, n), { id: nuevoId(), cod: it.cod, det: it.det, cant: lineas[kc].cant, mes: meses.length === 1 ? meses[0] : '' }));
        });
        abiertas[k] = true; pintarEditor(); C.toast('➕ ' + n + ' se sumó al plan con lo que ya se le facturó', 'ok');
      }
    });
    window.addEventListener('beforeunload', function () { if (Object.keys(cola).length) guardarYa(); });
  }
  // escuela recién agregada sin líneas: se muestra (solo en pantalla) hasta que se le carga la primera
  var vacias = [];
  function tocarVacia(nom) {
    vacias.push(nom);
    abiertas[claveInst(nom)] = true; $('pcNuevaEsc').value = '';
    pintarEditor();
    var inp = document.querySelector('#pcEscs [data-pc-esc="' + claveInst(nom) + '"] [data-pc-buscar]'); if (inp) inp.focus();
  }

  window.PlanContrato = { iniciar: iniciar, pintar: pintar, disponible: disponible, opcionesEntregas: opcionesEntregas, pintarEntregas: pintarEntregas, abierto: function () { return !!Cc; } };
})();
