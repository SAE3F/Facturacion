/* Pestaña 🗂️ Bases: ver y modificar las bases, sumar contratos y proveedores, historial.
   Cuidados (también los controla el Apps Script):
   · no se cambia OC ni N° de renglón/ítem si ya tiene facturas, y no se borra una fila con facturas
   · cambiar un precio avisa que cambia el total del contrato (lo facturado no se toca)
   · cada cambio queda en la pestaña HISTORIAL CAMBIOS de la planilla                       */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var D = null, contratos = [], sub = 'u', abiertos = {}, verProv = 100;

  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function plata(n) { return '$ ' + (Number(n) || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function numero(n) { return (Number(n) || 0).toLocaleString('es-AR', { maximumFractionDigits: 2 }); }
  function normal(t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim(); }
  function usuario() { var u = window.PORTAL_3F_USER || {}; return u.email || u.nombre || ''; }
  function toast(txt, tipo) {
    var t = document.createElement('div'); t.className = 'toast ' + (tipo || ''); t.textContent = txt;
    $('toasts').appendChild(t); setTimeout(function () { t.remove(); }, tipo === 'error' ? 9000 : 4000);
  }
  // Montos y cantidades: acepta 1.234,56 · 1234,56 · 1234.56 · 1.2345 · $ 2.376.000
  function leerMonto(v) {
    var t = String(v == null ? '' : v).replace(/[$\s]/g, '').replace(/^\+/, '');
    if (!t) return NaN;
    if (t.indexOf(',') >= 0) t = t.replace(/\./g, '').replace(',', '.');
    else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
    if (!/^-?(\d+\.?\d*|\.\d+)$/.test(t)) return NaN;
    var n = Number(t);
    return isFinite(n) ? n : NaN;
  }

  function esFlexible(c) { return (D.flexibles || []).some(function (f) { return f.oc === c.oc && f.sum === c.sum && f.anio === c.anio; }); }
  // ¿Otro contrato (otra OC) ya usa este nombre?
  function mismoNombre(servicio, c) {
    var n = normal(servicio), vistos = {};
    D.renglones.concat(D.items).forEach(function (r) {
      if (normal(r.servicio) === n && (!c || r.oc !== c.oc || r.anio !== c.anio)) vistos[r.oc + ' (' + r.proveedor + ')'] = true;
    });
    return Object.keys(vistos);
  }

  function facturasDe(tipo, oc, ren, sum) {
    return D.facturas.filter(function (f) { return f.tipo === tipo && f.oc === String(oc) && (!sum || !f.sum || f.sum === String(sum)) && (ren === undefined || f.renglon === String(ren)); }).length;
  }

  // ------------------------------------------------------------ pintar
  function pintar(datos, cs) {
    D = datos; contratos = cs;
    document.querySelectorAll('.sub-pestana').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.sub === sub ? 'true' : 'false'); });
    $('btnNuevoContrato').hidden = !(sub === 'u' || sub === 'i');
    $('btnNuevoProveedor').hidden = sub !== 'p';
    $('buscarBase').hidden = sub === 'h';
    if (sub === 'u' || sub === 'i') pintarContratos();
    if (sub === 'p') pintarProveedores();
    if (sub === 'h') pintarHistorial();
  }

  function contratosDe(tipo) {
    var g = {};
    (tipo === 'u' ? D.renglones : D.items).forEach(function (r) {
      var k = r.oc + '|' + r.sum + '|' + r.anio;
      if (!g[k]) g[k] = { clave: k, tipo: tipo, servicio: r.servicio, sum: r.sum, oc: r.oc, anio: r.anio, proveedor: r.proveedor, filas: [] };
      g[k].filas.push(r);
    });
    return Object.keys(g).map(function (k) {
      var c = g[k];
      var t = (D.totales || []).filter(function (x) { return x.oc === c.oc && x.sum === c.sum && x.anio === c.anio; })[0];
      c.total = tipo === 'u' ? c.filas.reduce(function (s, r) { return s + (r.unidades * r.precio); }, 0) : (t ? t.total : 0);
      c.filaTotal = t ? t.fila : null;
      c.texto = normal([c.servicio, c.proveedor, 'oc ' + c.oc, 'sum ' + c.sum, c.anio].join(' '));
      return c;
    });
  }

  function pintarContratos() {
    var q = normal($('buscarBase').value), tipo = sub;
    var lista = contratosDe(tipo).filter(function (c) {
      if (!q) return true;
      var enFilas = c.filas.some(function (r) { return normal((r.renglon || r.item) + ' ' + r.detalle).indexOf(q) >= 0; });
      return q.split(' ').every(function (p) { return c.texto.indexOf(p) >= 0; }) || enFilas;
    }).sort(function (a, b) { return a.servicio.localeCompare(b.servicio); });
    var anios = {}; lista.forEach(function (c) { (anios[c.anio] = anios[c.anio] || []).push(c); });
    var actual = Object.keys(anios).sort().reverse()[0];
    $('contenidoBases').innerHTML = Object.keys(anios).sort().reverse().map(function (a) {
      return '<details class="anio-grupo"' + (a === actual || q ? ' open' : '') + '><summary><span class="anio-titulo">' + esc(a) + '</span><span class="anio-resumen">' + anios[a].length + ' contrato' + (anios[a].length > 1 ? 's' : '') + '</span></summary><div class="anio-lista">' +
        anios[a].map(function (c) { return tarjetaContrato(c, q); }).join('') + '</div></details>';
    }).join('') || '<div class="vacio">No hay contratos que coincidan.</div>';
  }

  function tarjetaContrato(c, q) {
    var esU = c.tipo === 'u';
    var filas = c.filas.slice().sort(function (a, b) { return a.fila - b.fila; });
    var cab = esU
      ? '<tr><th>Rengl.</th><th>Detalle</th><th class="num">Unidades</th><th class="num">Precio</th><th class="num">Total</th><th class="num">Facturas</th><th></th></tr>'
      : '<tr><th>Ítem</th><th>Detalle</th><th class="num">Precio</th><th class="num">Facturas</th><th></th></tr>';
    var cuerpo = filas.map(function (r) {
      var ren = esU ? r.renglon : r.item, n = facturasDe(c.tipo, c.oc, ren);
      var coincide = q && normal(ren + ' ' + r.detalle).indexOf(q) >= 0;
      return '<tr' + (coincide ? ' class="resaltada"' : '') + '><td>' + esc(ren) + '</td><td class="det">' + esc(r.detalle) + '</td>' +
        (esU ? '<td class="num">' + numero(r.unidades) + '</td>' : '') + '<td class="num">' + plata(r.precio) + '</td>' +
        (esU ? '<td class="num">' + plata(r.unidades * r.precio) + '</td>' : '') +
        '<td class="num">' + (n ? n : '—') + '</td><td class="acciones-fila">' +
        '<button type="button" class="btn-x" data-editar-fila="' + r.fila + '" data-tipo="' + c.tipo + '" aria-label="Modificar ' + esc(ren) + '" title="Modificar">✏️</button>' +
        '<button type="button" class="btn-x" data-borrar-fila="' + r.fila + '" data-tipo="' + c.tipo + '"' + (n ? ' disabled title="No se puede borrar: tiene facturas cargadas"' : ' title="Borrar"') + ' aria-label="Borrar ' + esc(ren) + '">🗑️</button></td></tr>';
    }).join('');
    return '<details class="item" data-base="' + esc(c.tipo + '|' + c.clave) + '"' + (abiertos[c.tipo + '|' + c.clave] || q ? ' open' : '') + '><summary>' +
      '<div><div class="titulo">' + esc(c.servicio) + (esFlexible(c) ? ' <span class="pill azul">🔄 Límite flexible</span>' : '') + '</div><div class="sub">' + esc(c.proveedor) + ' · SUM ' + esc(c.sum) + ' · OC ' + esc(c.oc) + ' · ' + esc(c.anio) + '</div></div>' +
      '<div class="sub col-barra">' + filas.length + (esU ? (filas.length > 1 ? ' renglones' : ' renglón') : (filas.length > 1 ? ' ítems' : ' ítem')) + '</div>' +
      '<div class="monto">' + plata(c.total) + '<div class="sub">total' + (esU ? '' : ' (manual)') + '</div></div><div class="col-extra"></div></summary>' +
      '<div class="cuerpo"><div class="acciones-lineas">' +
      '<button type="button" class="btn btn-secondary btn-sm" data-editar-contrato="' + esc(c.tipo + '|' + c.clave) + '">✏️ Datos del contrato</button>' +
      '<button type="button" class="btn btn-secondary btn-sm" data-agregar-filas="' + esc(c.tipo + '|' + c.clave) + '">➕ Agregar ' + (esU ? 'renglones' : 'ítems') + '</button></div>' +
      '<div class="tabla-caja"><table><thead>' + cab + '</thead><tbody>' + cuerpo + '</tbody></table></div></div></details>';
  }

  function pintarProveedores() {
    var q = normal($('buscarBase').value);
    var uso = {};
    D.renglones.concat(D.items).forEach(function (r) { uso[r.proveedor] = uso[r.proveedor] || {}; uso[r.proveedor][r.oc] = true; });
    var lista = (D.proveedores || []).filter(function (p) { return !q || normal([p.codigo, p.razon, p.cuit, p.localidad].join(' ')).indexOf(q) >= 0; })
      .sort(function (a, b) { return a.razon.localeCompare(b.razon); });
    var vis = lista.slice(0, verProv);
    $('contenidoBases').innerHTML = '<p class="card-subtitle">' + lista.length + ' proveedores' + (q ? ' encontrados' : '') + '</p>' +
      '<div class="tabla-caja"><table><thead><tr><th>Código</th><th>Razón social</th><th>CUIT</th><th>Localidad</th><th>Estado</th><th class="num">Contratos</th><th></th></tr></thead><tbody>' +
      vis.map(function (p) {
        var n = uso[p.nombre] ? Object.keys(uso[p.nombre]).length : 0;
        return '<tr><td>' + esc(p.codigo) + '</td><td class="det">' + esc(p.razon) + '</td><td>' + esc(p.cuit) + '</td><td>' + esc(p.localidad) + '</td><td>' + esc(p.estado) +
          '</td><td class="num">' + (n || '—') + '</td><td><button type="button" class="btn-x" data-editar-prov="' + p.fila + '" aria-label="Modificar ' + esc(p.razon) + '" title="Modificar">✏️</button></td></tr>';
      }).join('') + '</tbody></table></div>' +
      (lista.length > verProv ? '<div class="mas"><button type="button" class="btn btn-secondary btn-sm" data-mas-prov="1">Ver más (' + (lista.length - verProv) + ')</button></div>' : '');
  }

  function pintarHistorial() {
    $('contenidoBases').innerHTML = '<div class="vacio">⏳ Leyendo el historial…</div>';
    Datos.pedir('historial').then(function (r) {
      var h = r.historial || [];
      $('contenidoBases').innerHTML = '<p class="card-subtitle">Últimos ' + h.length + ' cambios hechos desde la página (la lista completa está en la pestaña HISTORIAL CAMBIOS de la planilla).</p>' +
        (h.length ? '<div class="tabla-caja"><table><thead><tr><th>Fecha</th><th>Quién</th><th>Hoja</th><th>Fila</th><th>Qué</th><th>Antes</th><th>Después</th></tr></thead><tbody>' +
          h.map(function (x) {
            return '<tr><td>' + esc(x.fecha) + '</td><td>' + esc(x.usuario) + '</td><td>' + esc(x.hoja) + '</td><td>' + esc(x.fila) + '</td><td class="det">' + esc(x.que) + '</td><td class="det">' + esc(x.antes) + '</td><td class="det">' + esc(x.despues) + '</td></tr>';
          }).join('') + '</tbody></table></div>' : '<div class="vacio">Todavía no hay cambios.</div>');
    }).catch(function (e) { $('contenidoBases').innerHTML = '<div class="aviso rojo">❌ No pude leer el historial: ' + esc(e.message) + '</div>'; });
  }

  // ------------------------------------------------------------ formulario genérico
  // campos: [{ id, label, valor, tipo: 'text'|'numero'|'select'|'textarea', opciones, ayuda, deshabilitado, lista }]
  // validar(valores) → '' si está bien, o un texto de error, o { confirmar: 'texto' } para pedir un segundo toque
  // guardar(valores) → promesa
  function formulario(titulo, campos, validar, guardar, extra) {
    var dlg = $('dlgBase');
    var confirmado = false;
    $('dlgBaseTitulo').textContent = titulo;
    $('dlgBaseCampos').innerHTML = campos.map(function (c) {
      var attrs = ' id="fb_' + c.id + '" name="' + c.id + '"' + (c.deshabilitado ? ' disabled' : '') + (c.lista ? ' list="' + c.lista + '"' : '');
      var ctrl;
      if (c.tipo === 'select') ctrl = '<select' + attrs + '>' + c.opciones.map(function (o) { return '<option' + (String(o) === String(c.valor) ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('') + '</select>';
      else if (c.tipo === 'textarea') ctrl = '<textarea' + attrs + ' rows="7" placeholder="' + esc(c.placeholder || '') + '">' + esc(c.valor) + '</textarea>';
      else ctrl = '<input' + attrs + ' value="' + esc(c.valor) + '"' + (c.tipo === 'numero' ? ' inputmode="decimal"' : '') + ' autocomplete="off" placeholder="' + esc(c.placeholder || '') + '">';
      return '<div class="campo' + (c.ancho ? ' ancho' : '') + '"><label for="fb_' + c.id + '">' + esc(c.label) + '</label>' + ctrl + (c.ayuda ? '<small class="ayuda">' + c.ayuda + '</small>' : '') + '</div>';
    }).join('') + (extra || '');
    $('dlgBaseAviso').innerHTML = '';
    var btn = $('dlgBaseGuardar');
    btn.disabled = false; btn.textContent = '💾 Guardar';
    var leer = function () { var v = {}; campos.forEach(function (c) { var el = $('fb_' + c.id); v[c.id] = el ? el.value : c.valor; }); return v; };
    campos.forEach(function (c) { var el = $('fb_' + c.id); if (el) el.addEventListener('input', function () { confirmado = false; btn.textContent = '💾 Guardar'; if (c.alCambiar) c.alCambiar(leer()); }); });
    btn.onclick = function (e) {
      e.preventDefault();
      var v = leer(), r = validar ? validar(v) : '';
      if (r && r.confirmar && !confirmado) {
        confirmado = true;
        $('dlgBaseAviso').innerHTML = '<div class="aviso naranja">⚠️ ' + r.confirmar + '<br><strong>Tocá "Confirmar" para guardar igual.</strong></div>';
        btn.textContent = '✅ Confirmar';
        return;
      }
      if (r && !r.confirmar) { $('dlgBaseAviso').innerHTML = '<div class="aviso rojo">❌ ' + esc(r) + '</div>'; return; }
      btn.disabled = true; btn.textContent = '⏳ Guardando…';
      guardar(v).then(function () {
        dlg.close();
        toast('✅ Guardado en la planilla', 'ok');
        if (Bases.alGuardar) Bases.alGuardar();
      }).catch(function (err) {
        btn.disabled = false; btn.textContent = '💾 Guardar'; confirmado = false;
        $('dlgBaseAviso').innerHTML = '<div class="aviso rojo">❌ ' + esc(err.message) + '</div>';
      });
    };
    dlg.showModal();
    var primero = dlg.querySelector('input:not([disabled]), select:not([disabled]), textarea:not([disabled])');
    if (primero) primero.focus();
  }

  function nombresProveedores(actual) {
    var n = (D.proveedores || []).map(function (p) { return p.nombre; }).filter(Boolean).sort();
    if (actual && n.indexOf(actual) < 0) n.unshift(actual);
    return n;
  }
  function llenarListaProveedores() {
    $('listaProveedores').innerHTML = nombresProveedores().map(function (n) { return '<option value="' + esc(n) + '">'; }).join('');
  }

  // ------------------------------------------------------------ acciones
  function buscarFila(tipo, fila) { return (tipo === 'u' ? D.renglones : D.items).filter(function (r) { return r.fila === fila; })[0]; }
  function buscarContrato(clave) { var p = clave.split('|'); return contratosDe(p[0]).filter(function (c) { return c.clave === p.slice(1).join('|'); })[0]; }

  function editarFila(tipo, fila) {
    var r = buscarFila(tipo, fila); if (!r) return;
    var esU = tipo === 'u', ren = esU ? r.renglon : r.item, n = facturasDe(tipo, r.oc, ren);
    var campos = [
      { id: 'renglon', label: esU ? 'N° de renglón' : 'N° de ítem', valor: ren, deshabilitado: !!n,
        ayuda: n ? '🔒 No se puede cambiar: tiene ' + n + ' fila(s) de facturación. Si el número está mal, agregá un renglón nuevo con el correcto.' : '' },
      { id: 'detalle', label: 'Detalle', valor: r.detalle, ancho: true }
    ];
    if (esU) campos.push({ id: 'unidades', label: 'Unidades contratadas', valor: numero(r.unidades), tipo: 'numero' });
    campos.push({ id: 'precio', label: 'Precio unitario', valor: numero(r.precio), tipo: 'numero' });
    formulario('✏️ ' + (esU ? 'Renglón ' : 'Ítem ') + ren + ' · OC ' + r.oc, campos, function (v) {
      if (!String(v.renglon).trim()) return 'El número no puede quedar vacío.';
      if (!v.detalle.trim()) return 'El detalle no puede quedar vacío.';
      if (isNaN(leerMonto(v.precio))) return 'El precio no es un número.';
      if (esU && isNaN(leerMonto(v.unidades))) return 'Las unidades no son un número.';
      if (leerMonto(v.precio) !== r.precio) return { confirmar: 'Cambiar el precio de ' + plata(r.precio) + ' a ' + plata(leerMonto(v.precio)) + ' cambia el total del contrato. Lo que ya está facturado <strong>no se modifica</strong>, y las facturas nuevas usan el precio nuevo.' };
      return '';
    }, function (v) {
      return Datos.bases({ op: 'editarRenglon', tipo: tipo, fila: r.fila, usuario: usuario(),
        antes: { oc: r.oc, renglon: ren, detalle: r.detalle, unidades: r.unidades, precio: r.precio },
        despues: { renglon: String(v.renglon).trim(), detalle: v.detalle.trim(), unidades: esU ? leerMonto(v.unidades) : 0, precio: leerMonto(v.precio) } });
    });
  }

  function borrarFila(tipo, fila) {
    var r = buscarFila(tipo, fila); if (!r) return;
    var ren = tipo === 'u' ? r.renglon : r.item;
    formulario('🗑️ Borrar ' + (tipo === 'u' ? 'renglón ' : 'ítem ') + ren, [], function () {
      return { confirmar: 'Se va a borrar el ' + (tipo === 'u' ? 'renglón ' : 'ítem ') + esc(ren) + ' (' + esc(r.detalle) + ') de la OC ' + esc(r.oc) + '. No tiene facturas cargadas. Queda anotado en el historial.' };
    }, function () {
      return Datos.bases({ op: 'borrarFila', tipo: tipo, fila: r.fila, usuario: usuario(), antes: { oc: r.oc, renglon: ren } });
    }, '<p>¿Seguro? Esta fila se borra de la base.</p>');
    $('dlgBaseGuardar').textContent = '🗑️ Borrar';
  }

  function camposContrato(c, tipo) {
    var n = c ? facturasDe(c.tipo, c.oc) : 0;
    var anio = String(new Date().getFullYear());
    var campos = [
      { id: 'servicio', label: 'Detalle SUM (nombre del servicio)', valor: c ? c.servicio : '', ancho: true, placeholder: 'Ej: GAS 2027' },
      { id: 'sum', label: 'SUM', valor: c ? c.sum : '', tipo: 'numero' },
      { id: 'oc', label: 'OC', valor: c ? c.oc : '', tipo: 'numero', deshabilitado: !!n, ayuda: n ? '🔒 No se puede cambiar: ya tiene ' + n + ' fila(s) de facturación.' : '' },
      { id: 'anio', label: 'Año', valor: c ? c.anio : anio, tipo: 'numero' },
      { id: 'proveedor', label: 'Proveedor', valor: c ? c.proveedor : '', ancho: true, lista: 'listaProveedores', placeholder: 'Empezá a escribir el código o el nombre…',
        ayuda: '¿No está? Sumalo primero en la solapa Proveedores.' }
    ];
    if (tipo === 'i') campos.push({ id: 'total', label: 'Total del contrato (va a TOTALES MANUALES)', valor: c ? numero(c.total) : '', tipo: 'numero' });
    return campos;
  }

  function validarContrato(v, tipo, c) {
    if (!v.servicio.trim() || !String(v.sum).trim() || !String(v.oc).trim() || !String(v.anio).trim()) return 'Completá servicio, SUM, OC y año.';
    if (nombresProveedores().indexOf(v.proveedor) < 0) return 'Elegí el proveedor de la lista (tiene que existir en ANEXO PROVEEDORES).';
    if (tipo === 'i' && isNaN(leerMonto(v.total))) return 'El total no es un número.';
    var otro = contratosDe(tipo).filter(function (x) { return x.oc === String(v.oc).trim() && x.anio === String(v.anio).trim() && (!c || x.clave !== c.clave); })[0];
    if (otro) return 'Ya existe la OC ' + v.oc + ' de ' + v.anio + ' (' + otro.servicio + ').';
    var mismo = (!c || normal(v.servicio) !== normal(c.servicio)) ? mismoNombre(v.servicio, c) : [];
    if (mismo.length) return { confirmar: 'Ya hay otro contrato que se llama "' + esc(v.servicio.trim()) + '": OC ' + mismo.map(esc).join(', OC ') +
      '. En la planilla el desplegable de detalle los mezcla. Conviene agregarle el proveedor al nombre (ej: "' + esc(v.servicio.trim()) + ' - ' + esc(String(v.proveedor || '').replace(/^\d+-/, '').split(' ')[0]) + '").' };
    return '';
  }

  function editarContrato(clave) {
    var c = buscarContrato(clave); if (!c) return;
    llenarListaProveedores();
    var flexAntes = esFlexible(c);
    var campos = camposContrato(c, c.tipo).concat([{ id: 'flexible', label: 'Límite flexible', tipo: 'select', opciones: ['No', 'Sí'], valor: flexAntes ? 'Sí' : 'No',
      ayuda: 'Sí = el contrato puede pasar del 100% (por ejemplo, ampliaciones abiertas). No se muestra en rojo ni cuenta como pasado.' }]);
    formulario('✏️ Datos del contrato · OC ' + c.oc, campos, function (v) {
      var e = validarContrato(v, c.tipo, c); if (e && !e.confirmar) return e;
      if (c.tipo === 'i' && leerMonto(v.total) !== c.total) return { confirmar: (e ? e.confirmar + '<br>' : '') + 'El total del contrato pasa de ' + plata(c.total) + ' a ' + plata(leerMonto(v.total)) + '. Cambia el disponible y el % en GENERAL.' };
      return e || '';
    }, function (v) {
      var flexDespues = v.flexible === 'Sí';
      var cambiaDatos = v.servicio.trim() !== c.servicio || String(v.sum).trim() !== c.sum || String(v.oc).trim() !== c.oc ||
        String(v.anio).trim() !== c.anio || v.proveedor !== c.proveedor || (c.tipo === 'i' && leerMonto(v.total) !== c.total);
      var paso1 = cambiaDatos ? Datos.bases({ op: 'editarContrato', tipo: c.tipo, usuario: usuario(),
        antes: { servicio: c.servicio, sum: c.sum, oc: c.oc, anio: c.anio, proveedor: c.proveedor },
        despues: { servicio: v.servicio.trim(), sum: String(v.sum).trim(), oc: String(v.oc).trim(), anio: String(v.anio).trim(), proveedor: v.proveedor },
        total: c.tipo === 'i' ? leerMonto(v.total) : undefined }) : Promise.resolve();
      return paso1.then(function () {
        if (flexDespues === flexAntes) return;
        return Datos.bases({ op: 'flexible', usuario: usuario(), si: flexDespues, servicio: v.servicio.trim(),
          oc: String(v.oc).trim(), sum: String(v.sum).trim(), anio: String(v.anio).trim() });
      });
    }, '<p class="ayuda">Se cambia en todos los ' + c.filas.length + ' renglones del contrato. Si cambiás el nombre del servicio, también se actualiza en las facturas ya cargadas.</p>');
  }

  // Pegar desde Excel: una fila por renglón, columnas separadas por tabulación (o ;)
  function leerPegado(texto, tipo) {
    var filas = [], errores = [];
    String(texto || '').split(/\r?\n/).forEach(function (linea, i) {
      if (!linea.trim()) return;
      var c = linea.split(linea.indexOf('\t') >= 0 ? '\t' : ';').map(function (x) { return x.trim(); });
      var esEncabezado = i === 0 && isNaN(leerMonto(c[c.length - 1]));
      if (esEncabezado) return;
      var f = tipo === 'u'
        ? { renglon: c[0], detalle: c[1], unidades: leerMonto(c[2]), precio: leerMonto(c[3]) }
        : { renglon: c[0], detalle: c[1], precio: leerMonto(c[2]) };
      if (!f.renglon || !f.detalle || isNaN(f.precio) || (tipo === 'u' && isNaN(f.unidades))) errores.push('Línea ' + (i + 1) + ': "' + linea.slice(0, 60) + '"');
      else filas.push(f);
    });
    return { filas: filas, errores: errores };
  }

  function vistaPrevia(texto, tipo) {
    var r = leerPegado(texto, tipo);
    if (!String(texto || '').trim()) return '';
    return (r.errores.length ? '<div class="aviso rojo">❌ No pude leer ' + r.errores.length + ' línea(s): ' + r.errores.slice(0, 3).map(esc).join(' · ') + '</div>' : '') +
      '<p class="ayuda">Se van a cargar <strong>' + r.filas.length + '</strong> ' + (tipo === 'u' ? 'renglones' : 'ítems') + '. Revisá que los números estén bien:</p>' +
      '<div class="tabla-caja previa"><table><thead><tr><th>N°</th><th>Detalle</th>' + (tipo === 'u' ? '<th class="num">Unidades</th>' : '') + '<th class="num">Precio</th></tr></thead><tbody>' +
      r.filas.slice(0, 50).map(function (f) { return '<tr><td>' + esc(f.renglon) + '</td><td class="det">' + esc(f.detalle) + '</td>' + (tipo === 'u' ? '<td class="num">' + numero(f.unidades) + '</td>' : '') + '<td class="num">' + plata(f.precio) + '</td></tr>'; }).join('') +
      '</tbody></table></div>' + (r.filas.length > 50 ? '<p class="ayuda">… y ' + (r.filas.length - 50) + ' más.</p>' : '');
  }

  // Editor dual de renglones/ítems: "Armar tabla" (fila por fila) o "Pegar desde Excel" (detección automática)
  function crearEditorRenglones(tipo, onChange) {
    var esU = tipo === 'u';
    var modo = 'tabla';
    var filasTabla = [{ renglon: esU ? '1' : '', detalle: '', unidades: '', precio: '' }];
    var textoPegado = '';
    var host = null;

    var ICO_MAS = '<svg class="ico ico-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
    var ICO_X = '<svg class="ico ico-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg>';
    var ICO_TABLA = '<svg class="ico ico-sm" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/></svg>';
    var ICO_PEGAR = '<svg class="ico ico-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1"/></svg>';

    function filaVacia(f) {
      return !String(f.renglon || '').trim() && !String(f.detalle || '').trim() && !String(f.precio || '').trim() && (!esU || !String(f.unidades || '').trim());
    }
    function siguienteNumero() {
      if (!esU) return '';
      var max = 0;
      filasTabla.forEach(function (f) {
        var n = parseInt(String(f.renglon || '').trim(), 10);
        if (isFinite(n) && n > max) max = n;
      });
      return String(max + 1);
    }
    function leerFilasTabla() {
      var filas = [], errores = [];
      filasTabla.forEach(function (f, i) {
        if (filaVacia(f)) return;
        var ren = String(f.renglon || '').trim();
        var det = String(f.detalle || '').trim();
        var uni = esU ? leerMonto(f.unidades) : undefined;
        var pre = leerMonto(f.precio);
        var falta = [];
        if (!ren) falta.push('N°');
        if (!det) falta.push('detalle');
        if (esU && (isNaN(uni) || uni <= 0)) falta.push('unidades');
        if (isNaN(pre) || pre < 0) falta.push('precio');
        if (falta.length) errores.push('Fila ' + (i + 1) + ': falta o es inválido ' + falta.join(', '));
        else filas.push(esU ? { renglon: ren, detalle: det, unidades: uni, precio: pre } : { renglon: ren, detalle: det, precio: pre });
      });
      return { filas: filas, errores: errores };
    }
    function obtener() {
      return modo === 'pegar' ? leerPegado(textoPegado, tipo) : leerFilasTabla();
    }
    function actualizarTotales() {
      if (!host || !esU) return;
      var total = 0;
      filasTabla.forEach(function (f, i) {
        var uni = leerMonto(f.unidades), pre = leerMonto(f.precio);
        var sub = (!isNaN(uni) && !isNaN(pre)) ? uni * pre : 0;
        total += sub;
        var cell = host.querySelector('[data-sub="' + i + '"]');
        if (cell) cell.textContent = sub ? plata(sub) : '—';
      });
      var totEl = host.querySelector('#renTotalTabla');
      if (totEl) totEl.textContent = plata(total);
    }
    function render() {
      if (!host) return;
      var html = '<div class="ren-editor">' +
        '<div class="ren-header">' +
          '<label class="ren-titulo">' + (esU ? 'Renglones del contrato' : 'Ítems de la lista de precios') + '</label>' +
          '<div class="ren-modos" role="tablist" aria-label="Modo de carga">' +
            '<button type="button" role="tab" class="ren-modo-btn" data-ren-modo="tabla" aria-selected="' + (modo === 'tabla') + '">' + ICO_TABLA + 'Armar tabla</button>' +
            '<button type="button" role="tab" class="ren-modo-btn" data-ren-modo="pegar" aria-selected="' + (modo === 'pegar') + '">' + ICO_PEGAR + 'Pegar desde Excel</button>' +
          '</div>' +
        '</div>';

      if (modo === 'tabla') {
        html += '<div class="tabla-caja ren-tabla-caja"><table class="ren-tabla"><thead><tr>' +
          '<th class="col-n">N°</th><th>Detalle</th>' +
          (esU ? '<th class="num col-u">Unidades</th>' : '') +
          '<th class="num col-p">Precio unitario</th>' +
          (esU ? '<th class="num col-s">Subtotal</th>' : '') +
          '<th class="col-x"></th></tr></thead><tbody>' +
          filasTabla.map(function (f, i) {
            return '<tr data-ren-i="' + i + '">' +
              '<td><input class="ren-in ren-n" data-ren-k="renglon" value="' + esc(f.renglon) + '" placeholder="' + (esU ? '1' : '01.01') + '" aria-label="N° fila ' + (i + 1) + '"></td>' +
              '<td><input class="ren-in ren-det" data-ren-k="detalle" value="' + esc(f.detalle) + '" placeholder="' + (esU ? 'Descripción del renglón' : 'Descripción del ítem') + '" aria-label="Detalle fila ' + (i + 1) + '"></td>' +
              (esU ? '<td><input class="ren-in num" inputmode="decimal" data-ren-k="unidades" value="' + esc(f.unidades) + '" placeholder="0" aria-label="Unidades fila ' + (i + 1) + '"></td>' : '') +
              '<td><input class="ren-in num" inputmode="decimal" data-ren-k="precio" value="' + esc(f.precio) + '" placeholder="0,00" aria-label="Precio fila ' + (i + 1) + '"></td>' +
              (esU ? '<td class="num ren-sub" data-sub="' + i + '">—</td>' : '') +
              '<td class="col-x"><button type="button" class="btn-x" data-ren-del="' + i + '" title="Quitar fila" aria-label="Quitar fila ' + (i + 1) + '"' + (filasTabla.length <= 1 ? ' disabled' : '') + '>' + ICO_X + '</button></td>' +
            '</tr>';
          }).join('') +
          '</tbody></table></div>' +
          '<div class="ren-pie">' +
            '<button type="button" class="btn btn-secondary btn-sm" id="btnRenAgregar">' + ICO_MAS + 'Agregar ' + (esU ? 'renglón' : 'ítem') + '</button>' +
            (esU ? '<div class="ren-total">Total estimado: <strong id="renTotalTabla">$ 0,00</strong></div>' : '<span class="ayuda">Tip: presioná Enter en el último campo para sumar otra fila.</span>') +
          '</div>';
      } else {
        var rPeg = leerPegado(textoPegado, tipo);
        html += '<div class="campo ancho ren-pegar-campo">' +
          '<textarea id="fb_pegado" rows="7" placeholder="' + esc(esU ? 'N° renglón ⇥ detalle ⇥ unidades ⇥ precio unitario\n1\tHeladera familiar\t5\t750694' : 'N° ítem ⇥ detalle ⇥ precio unitario\n01.01\tVisita de diagnóstico\t85000') + '">' + esc(textoPegado) + '</textarea>' +
          '<small class="ayuda">Copiá del Excel las columnas en este orden: <strong>' + (esU ? 'N° de renglón, detalle, unidades, precio unitario' : 'N° de ítem, detalle, precio unitario') + '</strong>, una fila por renglón. Si viene el encabezado, se saltea solo.</small>' +
          '<div id="vistaPegado">' + vistaPrevia(textoPegado, tipo) + '</div>' +
          (rPeg.filas.length ? '<div class="ren-pasar-wrap"><button type="button" class="btn btn-secondary btn-sm" id="btnRenPasar">' + ICO_TABLA + 'Pasar estas ' + rPeg.filas.length + ' fila(s) a la tabla para editar</button></div>' : '') +
        '</div>';
      }
      html += '</div>';
      host.innerHTML = html;

      host.querySelectorAll('[data-ren-modo]').forEach(function (b) {
        b.addEventListener('click', function () {
          var nuevo = b.dataset.renModo;
          if (nuevo === modo) return;
          modo = nuevo;
          render();
          if (onChange) onChange();
        });
      });

      if (modo === 'tabla') {
        actualizarTotales();
        host.querySelectorAll('.ren-in').forEach(function (inp) {
          inp.addEventListener('input', function () {
            var tr = inp.closest('tr');
            var i = +tr.dataset.renI;
            filasTabla[i][inp.dataset.renK] = inp.value;
            actualizarTotales();
            if (onChange) onChange();
          });
          inp.addEventListener('keydown', function (ev) {
            if (ev.key === 'Enter' && inp.dataset.renK === 'precio') {
              ev.preventDefault();
              var i = +inp.closest('tr').dataset.renI;
              if (i === filasTabla.length - 1) {
                filasTabla.push({ renglon: siguienteNumero(), detalle: '', unidades: '', precio: '' });
                render();
                var next = host.querySelector('tr[data-ren-i="' + (filasTabla.length - 1) + '"] input[data-ren-k="' + (esU ? 'detalle' : 'renglon') + '"]');
                if (next) next.focus();
                if (onChange) onChange();
              } else {
                var sig = host.querySelector('tr[data-ren-i="' + (i + 1) + '"] input[data-ren-k="detalle"]');
                if (sig) sig.focus();
              }
            }
          });
        });
        host.querySelectorAll('[data-ren-del]').forEach(function (b) {
          b.addEventListener('click', function () {
            var i = +b.dataset.renDel;
            if (filasTabla.length <= 1) return;
            filasTabla.splice(i, 1);
            render();
            if (onChange) onChange();
          });
        });
        var btnAdd = host.querySelector('#btnRenAgregar');
        if (btnAdd) {
          btnAdd.addEventListener('click', function () {
            filasTabla.push({ renglon: siguienteNumero(), detalle: '', unidades: '', precio: '' });
            render();
            var last = host.querySelector('tr[data-ren-i="' + (filasTabla.length - 1) + '"] input[data-ren-k="' + (esU ? 'detalle' : 'renglon') + '"]');
            if (last) last.focus();
            if (onChange) onChange();
          });
        }
      } else {
        var ta = host.querySelector('#fb_pegado');
        if (ta) {
          ta.addEventListener('input', function () {
            textoPegado = ta.value;
            var vp = host.querySelector('#vistaPegado');
            if (vp) vp.innerHTML = vistaPrevia(textoPegado, tipo);
            var rNow = leerPegado(textoPegado, tipo);
            var wrap = host.querySelector('.ren-pasar-wrap');
            if (rNow.filas.length && !wrap) {
              var div = document.createElement('div');
              div.className = 'ren-pasar-wrap';
              div.innerHTML = '<button type="button" class="btn btn-secondary btn-sm" id="btnRenPasar">' + ICO_TABLA + 'Pasar estas ' + rNow.filas.length + ' fila(s) a la tabla para editar</button>';
              ta.parentNode.appendChild(div);
              div.querySelector('#btnRenPasar').addEventListener('click', pasarATabla);
            } else if (rNow.filas.length && wrap) {
              wrap.querySelector('#btnRenPasar').innerHTML = ICO_TABLA + 'Pasar estas ' + rNow.filas.length + ' fila(s) a la tabla para editar';
            } else if (!rNow.filas.length && wrap) {
              wrap.remove();
            }
            if (onChange) onChange();
          });
        }
        var btnPasar = host.querySelector('#btnRenPasar');
        if (btnPasar) btnPasar.addEventListener('click', pasarATabla);
      }
    }
    function pasarATabla() {
      var r = leerPegado(textoPegado, tipo);
      if (!r.filas.length) return;
      filasTabla = r.filas.map(function (f) {
        return { renglon: String(f.renglon), detalle: String(f.detalle), unidades: esU ? String(f.unidades) : '', precio: String(f.precio) };
      });
      modo = 'tabla';
      render();
      if (onChange) onChange();
    }
    return {
      montar: function (el) { host = el; render(); },
      obtener: obtener,
      modo: function () { return modo; }
    };
  }

  function nuevoContrato() {
    var tipo = sub;
    llenarListaProveedores();
    var editor = crearEditorRenglones(tipo);
    var campos = camposContrato(null, tipo);
    formulario('Nuevo contrato ' + (tipo === 'u' ? 'por unidades' : 'por ítems (lista de precios)'), campos, function (v) {
      var e = validarContrato(v, tipo, null); if (e && !e.confirmar) return e;
      var r = editor.obtener();
      if (!r.filas.length) return editor.modo() === 'pegar' ? 'Pegá al menos un renglón.' : 'Completá al menos una fila en la tabla.';
      if (r.errores.length) return r.errores[0];
      return e || '';
    }, function (v) {
      return Datos.bases({ op: 'agregarFilas', tipo: tipo, usuario: usuario(),
        contrato: { servicio: v.servicio.trim(), sum: String(v.sum).trim(), oc: String(v.oc).trim(), anio: String(v.anio).trim(), proveedor: v.proveedor },
        filas: editor.obtener().filas, total: tipo === 'i' ? leerMonto(v.total) : undefined });
    }, '<div id="renEditorHost" class="ren-host"></div>');
    editor.montar($('renEditorHost'));
  }

  function agregarFilas(clave) {
    var c = buscarContrato(clave); if (!c) return;
    var editor = crearEditorRenglones(c.tipo);
    formulario('Agregar ' + (c.tipo === 'u' ? 'renglones' : 'ítems') + ' · ' + c.servicio + ' · OC ' + c.oc, [], function () {
      var r = editor.obtener();
      if (!r.filas.length) return editor.modo() === 'pegar' ? 'Pegá al menos un renglón.' : 'Completá al menos una fila en la tabla.';
      if (r.errores.length) return r.errores[0];
      var existe = r.filas.filter(function (f) { return c.filas.some(function (x) { return (c.tipo === 'u' ? x.renglon : x.item) === String(f.renglon); }); });
      if (existe.length) return 'Estos números ya existen en el contrato: ' + existe.map(function (f) { return f.renglon; }).join(', ');
      return '';
    }, function () {
      return Datos.bases({ op: 'agregarFilas', tipo: c.tipo, usuario: usuario(),
        contrato: { servicio: c.servicio, sum: c.sum, oc: c.oc, anio: c.anio, proveedor: c.proveedor }, filas: editor.obtener().filas });
    }, '<div id="renEditorHost" class="ren-host"></div>');
    editor.montar($('renEditorHost'));
  }

  function editarProveedor(fila) {
    var p = fila ? (D.proveedores || []).filter(function (x) { return x.fila === fila; })[0] : null;
    var campos = [
      { id: 'codigo', label: 'Código', valor: p ? p.codigo : '', tipo: 'numero' },
      { id: 'razon', label: 'Razón social', valor: p ? p.razon : '', ancho: true },
      { id: 'cuit', label: 'CUIT', valor: p ? p.cuit : '', placeholder: '30-12345678-9' },
      { id: 'estado', label: 'Estado', valor: p ? p.estado : 'NORMAL', lista: 'listaEstados' },
      { id: 'calle', label: 'Calle', valor: p ? p.calle : '' },
      { id: 'altura', label: 'Altura', valor: p ? p.altura : '' },
      { id: 'localidad', label: 'Localidad', valor: p ? p.localidad : '' },
      { id: 'cp', label: 'CP', valor: p ? p.cp : '' }
    ];
    formulario(p ? '✏️ Proveedor ' + p.codigo : '➕ Nuevo proveedor', campos, function (v) {
      if (!String(v.codigo).trim() || !v.razon.trim()) return 'Completá el código y la razón social.';
      if ((D.proveedores || []).some(function (x) { return x.codigo === String(v.codigo).trim() && (!p || x.fila !== p.fila); })) return 'Ya hay un proveedor con el código ' + v.codigo + '.';
      if (v.cuit && !/^\d{2}-?\d{8}-?\d$/.test(v.cuit.trim())) return 'El CUIT tiene que tener 11 números (ej: 30-12345678-9).';
      if (p && (String(v.codigo).trim() !== p.codigo || v.razon.trim() !== p.razon)) return { confirmar: 'Cambia el nombre "' + esc(p.nombre) + '" por "' + esc(String(v.codigo).trim() + '-' + v.razon.trim()) + '". También se actualiza en los contratos de las bases que lo usan.' };
      return '';
    }, function (v) {
      var datos = {}; Object.keys(v).forEach(function (k) { datos[k] = String(v[k]).trim(); });
      return Datos.bases({ op: 'proveedor', fila: p ? p.fila : 0, usuario: usuario(), antes: p ? { codigo: p.codigo } : null, datos: datos });
    }, p ? '' : '<p class="ayuda">En la planilla se arma solo "código-razón social", que es lo que aparece en los contratos.</p>');
  }

  // ------------------------------------------------------------ eventos
  function iniciar() {
    document.querySelectorAll('.sub-pestana').forEach(function (b) {
      b.addEventListener('click', function () { sub = b.dataset.sub; $('buscarBase').value = ''; verProv = 100; if (D) pintar(D, contratos); });
    });
    $('buscarBase').addEventListener('input', function () { if (D) pintar(D, contratos); });
    $('btnNuevoContrato').addEventListener('click', function () { if (D) nuevoContrato(); });
    $('btnNuevoProveedor').addEventListener('click', function () { if (D) editarProveedor(0); });
    $('contenidoBases').addEventListener('toggle', function (e) { if (e.target.dataset && e.target.dataset.base) abiertos[e.target.dataset.base] = e.target.open; }, true);
    $('contenidoBases').addEventListener('click', function (e) {
      var b;
      if ((b = e.target.closest('[data-editar-fila]'))) editarFila(b.dataset.tipo, +b.dataset.editarFila);
      else if ((b = e.target.closest('[data-borrar-fila]')) && !b.disabled) borrarFila(b.dataset.tipo, +b.dataset.borrarFila);
      else if ((b = e.target.closest('[data-editar-contrato]'))) editarContrato(b.dataset.editarContrato);
      else if ((b = e.target.closest('[data-agregar-filas]'))) agregarFilas(b.dataset.agregarFilas);
      else if ((b = e.target.closest('[data-editar-prov]'))) editarProveedor(+b.dataset.editarProv);
      else if (e.target.closest('[data-mas-prov]')) { verProv += 100; pintarProveedores(); }
    });
    $('dlgBaseCancelar').addEventListener('click', function () { $('dlgBase').close(); });
  }

  window.Bases = { pintar: pintar, alGuardar: null };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
