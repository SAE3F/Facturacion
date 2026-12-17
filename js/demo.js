/* Modo prueba: datos INVENTADOS para ver la página sin la planilla.
   El repo es público: acá no va ningún proveedor, monto ni factura real. */
(function () {
  'use strict';
  var base = {
    renglones: [
      ['SAE DEMO VIANDAS', '901', '9001', '2026', '99001-PROVEEDOR DEMO UNO', '1', 'Desayuno/merienda', 50000, 700],
      ['SAE DEMO VIANDAS', '901', '9001', '2026', '99001-PROVEEDOR DEMO UNO', '2', 'Comedor/almuerzo', 20000, 1400],
      ['SAE DEMO VIANDAS', '901', '9001', '2026', '99001-PROVEEDOR DEMO UNO', '3', 'Comedor patologías', 600, 1650],
      ['EQUIPAMIENTO DEMO 2026', '902', '9002', '2026', '99002-PROVEEDOR DEMO DOS', '1', 'Heladera familiar', 6, 750000],
      ['EQUIPAMIENTO DEMO 2026', '902', '9002', '2026', '99002-PROVEEDOR DEMO DOS', '2', 'Termotanque eléctrico 40 lts', 10, 320000],
      ['EQUIPAMIENTO DEMO 2026', '902', '9002', '2026', '99002-PROVEEDOR DEMO DOS', '3', 'Anafe eléctrico 2 hornallas', 10, 35000],
      ['UTENSILIOS DEMO 2025', '801', '8001', '2025', '99004-PROVEEDOR DEMO CUATRO', '1', 'Olla 20 lts', 10, 50000],
      ['EQUIPAMIENTO DEMO 2024', '701', '7001', '2024', '99002-PROVEEDOR DEMO DOS', '1', 'Freezer horizontal', 3, 900000]
    ],
    items: [
      ['MANTENIMIENTO DEMO 2026', '903', '9003', '2026', '99003-PROVEEDOR DEMO TRES', '01.01', 'Visita de diagnóstico', 85000],
      ['MANTENIMIENTO DEMO 2026', '903', '9003', '2026', '99003-PROVEEDOR DEMO TRES', '02.01', 'Acondicionar termotanque', 270000],
      ['MANTENIMIENTO DEMO 2026', '903', '9003', '2026', '99003-PROVEEDOR DEMO TRES', '02.07', 'Limpieza integral de cocina', 270000],
      ['MANTENIMIENTO DEMO 2026', '903', '9003', '2026', '99003-PROVEEDOR DEMO TRES', '02.10', 'Válvula de seguridad', 140000],
      ['MANTENIMIENTO DEMO 2026', '903', '9003', '2026', '99003-PROVEEDOR DEMO TRES', '02.08', 'Robinete', 140000]
    ],
    totalesManuales: { '9003|903|2026': 20000000 },
    facturas: [
      ['u', '2026-09-10', '9001', '1', 18000, 'D-101', '', 'Agosto'],
      ['u', '2026-09-10', '9001', '2', 7500, 'D-102', '', 'Agosto'],
      ['u', '2026-10-09', '9001', '1', 19000, 'D-110', '', 'Septiembre'],
      ['u', '2026-10-09', '9001', '2', 7800, 'D-111', '', 'Septiembre'],
      ['u', '2026-10-20', '9001', '2', 7800, 'D-111', '', 'Septiembre'],
      ['u', '2026-11-26', '9002', '1', 1, 'E-55', 'R-12', 'JI 999'],
      ['u', '2026-11-26', '9002', '2', 2, 'E-55', 'R-12', 'EP 99'],
      ['i', '2026-11-12', '9003', '01.01', 1, 'M-7', '', 'EP 98'],
      ['i', '2026-11-12', '9003', '02.07', 2, 'M-7', '', 'JI 998'],
      ['u', '2025-12-01', '8001', '1', 10, 'V-1', '', 'Jardines'],
      ['u', '2024-11-20', '7001', '1', 3, 'W-9', '', 'EP 97']
    ]
  };

  var datos = null;

  function armar() {
    var d = { ok: true, version: window.CONFIG.VERSION_SCRIPT_ACTUAL || window.CONFIG.VERSION_SCRIPT_MINIMA, leido: new Date().toISOString(), planilla: { leyendas: true },
              renglones: [], items: [], contratos: [], facturas: [], totales: [], proveedores: [], flexibles: [], planEntregas: [], grupos: [], entregasManuales: [] };
    base.renglones.forEach(function (r, i) {
      d.renglones.push({ fila: i + 2, servicio: r[0], sum: r[1], oc: r[2], anio: r[3], proveedor: r[4], renglon: r[5], detalle: r[6], unidades: r[7], precio: r[8] });
    });
    base.items.forEach(function (r, i) {
      d.items.push({ fila: i + 2, servicio: r[0], sum: r[1], oc: r[2], anio: r[3], proveedor: r[4], item: r[5], detalle: r[6], precio: r[7] });
    });
    Object.keys(base.totalesManuales).forEach(function (k, i) {
      var p = k.split('|'), it = base.items.filter(function (x) { return x[2] === p[0]; })[0];
      d.totales.push({ fila: i + 2, servicio: it[0], sum: p[1], oc: p[0], anio: p[2], proveedor: it[4], total: base.totalesManuales[k] });
    });
    [['99001', 'PROVEEDOR DEMO UNO', '30-00000001-0'], ['99002', 'PROVEEDOR DEMO DOS', '30-00000002-0'], ['99003', 'PROVEEDOR DEMO TRES', '30-00000003-0'],
     ['99004', 'PROVEEDOR DEMO CUATRO', '30-00000004-0'], ['99005', 'PROVEEDOR DEMO CINCO', '30-00000005-0']].forEach(function (p, i) {
      d.proveedores.push({ fila: i + 2, codigo: p[0], razon: p[1], nombre: p[0] + '-' + p[1], cp: '1678', calle: 'CALLE FALSA', localidad: 'CASEROS', altura: '123', cuit: p[2], estado: 'NORMAL' });
    });
    base.facturas.forEach(function (f, i) { agregarFactura(d, f[0], f[1], f[2], f[3], f[4], f[5], f[6], f[7], 0, i + 2); });
    recalcular(d);
    // El primer contrato pasado del 100% se marca como de límite flexible, para ver cómo se muestra
    var pas = d.contratos.filter(function (c) { return c.total && c.ejecutado > c.total; })[0];
    if (pas) d.flexibles.push({ oc: pas.oc, sum: pas.sum, anio: pas.anio });
    return d;
  }

  function agregarFactura(d, tipo, fecha, oc, ren, unidades, factura, remito, escuela, ajuste, fila, usuario, obs) {
    var r = tipo === 'u'
      ? d.renglones.filter(function (x) { return x.oc === oc && x.renglon === ren; })[0]
      : d.items.filter(function (x) { return x.oc === oc && x.item === ren; })[0];
    d.facturas.push({ tipo: tipo, fila: fila, fecha: fecha, servicio: r.servicio, detalle: r.detalle, proveedor: r.proveedor, sum: r.sum,
      oc: oc, renglon: ren, unidades: unidades, precio: r.precio, ajuste: ajuste || 0, monto: unidades * r.precio + (ajuste || 0),
      factura: factura, remito: remito, escuela: escuela, obs: obs || '', idEnvio: '', usuario: usuario || '' });
  }

  function recalcular(d) {
    d.renglones.forEach(function (r) {
      var f = d.facturas.filter(function (x) { return x.tipo === 'u' && x.oc === r.oc && x.renglon === r.renglon; });
      r.total = r.unidades * r.precio;
      r.ejecutadas = f.reduce(function (s, x) { return s + x.unidades; }, 0);
      r.restantes = r.unidades - r.ejecutadas;
      r.ejecutado = f.reduce(function (s, x) { return s + x.monto; }, 0);
      r.disponible = r.total - r.ejecutado;
    });
    d.items.forEach(function (r) {
      var f = d.facturas.filter(function (x) { return x.tipo === 'i' && x.oc === r.oc && x.renglon === r.item; });
      r.ejecutadas = f.reduce(function (s, x) { return s + x.unidades; }, 0);
      r.ejecutado = f.reduce(function (s, x) { return s + x.monto; }, 0);
    });
    var cuenta = {};
    d.facturas.forEach(function (f) { var k = [f.proveedor, f.oc, f.renglon, f.unidades, String(f.escuela).toLowerCase()].join('|'); cuenta[k] = (cuenta[k] || 0) + 1; });
    d.facturas.forEach(function (f) {
      var k = [f.proveedor, f.oc, f.renglon, f.unidades, String(f.escuela).toLowerCase()].join('|');
      f.revisar = f.tipo === 'u' && f.escuela && cuenta[k] > 1 ? 'Mismas cantidades y mes que otra fila' : '';
    });
    var vistos = {};
    d.contratos = [];
    d.renglones.concat(d.items).forEach(function (r) {
      var k = r.oc + '|' + r.sum + '|' + r.anio;
      if (vistos[k]) return;
      vistos[k] = true;
      var deU = d.renglones.filter(function (x) { return x.oc === r.oc && x.sum === r.sum; });
      var deI = d.items.filter(function (x) { return x.oc === r.oc && x.sum === r.sum; });
      var tm = (d.totales || []).filter(function (t) { return t.oc === r.oc && t.sum === r.sum && t.anio === r.anio; })[0];
      var total = deU.length ? deU.reduce(function (s, x) { return s + x.total; }, 0) : (tm ? tm.total : 0);
      var ej = deU.concat(deI).reduce(function (s, x) { return s + x.ejecutado; }, 0);
      d.contratos.push({ servicio: r.servicio, sum: r.sum, oc: r.oc, anio: r.anio, proveedor: r.proveedor, total: total, ejecutado: ej, disponible: total - ej });
    });
    return d;
  }

  // Planilla de Noe (1.12.0): sin exportación a Drive y con seguimiento y pago
  function comoNoe(d) {
    d.planilla = { id: '', nombre: 'DEMO Noe', exportar: false, pagos: true, leyendas: true, destino: 'DESTINATARIO' };
    d.version = window.CONFIG.VERSION_SCRIPT_ACTUAL || '1.9.2';
    // 1.21.0: pedido por institución de ejemplo para el contrato de viandas
    d.pedidos = { lista: [
      { sum: '901', oc: '', adj: 'PROVEEDOR DEMO UNO S.A', pestana: '901 - DEMO PEDIDO', instituciones: ['Jardín Aladino', 'EPI Mi Casita', 'UDI Mi Mamita', 'Dirección de Niñez'],
        renglones: [{ ren: '1', pliego: '1', detalle: 'Desayuno/merienda', precio: 700, cant: { 0: 20, 1: 30, 3: 10 }, colores: [] },
                    { ren: '2', pliego: '3', detalle: 'Comedor/almuerzo', precio: 1400, cant: { 0: 5, 2: 4 }, colores: [{ ren: '3.01', detalle: 'con postre', cant: { 0: 3, 2: 4 } }, { ren: '3.02', detalle: 'sin postre', cant: { 0: 2 } }] },
                    { ren: '3', pliego: '4', detalle: 'Comedor patologías', precio: 1650, cant: { 1: 2 }, colores: [] }] },
      { sum: '999', oc: '', adj: 'ENFOQUE DEMO S.A', pestana: '999 - DEMO LIBRERIA 2', instituciones: ['Jardín Aladino', 'EPI Mi Casita'],
        renglones: [{ ren: '1', pliego: '5', detalle: 'Block de dibujo', precio: 1502, cant: { 0: 10, 1: 15 }, colores: [] },
                    { ren: '2', pliego: '54', detalle: 'Témpera 250 g', precio: 1633, cant: { 0: 24 }, colores: [{ ren: '54.01', detalle: 'rojo', cant: { 0: 12 } }, { ren: '54.02', detalle: 'azul', cant: { 0: 12 } }] }] }
    ], pestanas: [{ pestana: '901 - DEMO PEDIDO', sum: '901', estado: 'ok', detalle: 'PROVEEDOR DEMO UNO S.A' }] };
    var vistas = {};
    d.facturas.forEach(function (f, i) {
      ['pdf', 'conta', 'notas', 'op', 'montoOp', 'fechaPago'].forEach(function (k) { f[k] = ''; });
      var k = f.tipo + '|' + f.factura; if (vistas[k] === undefined) vistas[k] = Object.keys(vistas).length;
      var n = vistas[k] % 4;
      if (n >= 1) f.conta = f.fecha || '2026-11-02';
      if (n >= 2) { f.op = String(4100 + vistas[k]); }
      if (n === 3) f.fechaPago = '2026-11-28';
    });
    d.facturas.forEach(function (f) {
      if (f.op) f.montoOp = d.facturas.filter(function (x) { return x.tipo === f.tipo && x.factura === f.factura; }).reduce(function (s, x) { return s + x.monto; }, 0);
    });
  }

  window.DEMO_DATOS = function () {
    if (!datos) { datos = armar(); if (window.Datos && Datos.planilla === 'noe') comoNoe(datos); }
    return JSON.parse(JSON.stringify(datos));
  };

  function unirObs(general, propia) {
    var x = String(general || '').trim(), y = String(propia || '').trim();
    if (!y || y === x) return x;
    return x ? x + ' · ' + y : y;
  }

  window.DEMO_GUARDAR = function (p) {
    if (!datos) datos = armar();
    // Para probar los errores sin planilla: factura que termine en "ERR" o en "SIS"
    if (/err$/i.test(p.cabecera.factura)) return { ok: false, tipo: 'dato', campo: 'codigo', linea: p.lineas.length - 1, error: 'El ítem ' + p.lineas[p.lineas.length - 1].renglon + ' no existe en la base de la OC ' + p.lineas[0].oc + ' (error simulado)' };
    if (/sis$/i.test(p.cabecera.factura)) return { ok: false, tipo: 'sistema', error: 'No puedes configurar el formato de número de las celdas de una columna con texto. (error simulado)' };
    var fila = datos.facturas.length + 2;
    p.lineas.forEach(function (l, i) {
      agregarFactura(datos, p.tipo, p.cabecera.fecha, String(l.oc), String(l.renglon), Number(l.unidades) || 0,
        p.cabecera.factura, l.remito || p.cabecera.remito,
        p.tipo === 'u' ? unirObs(l.escuela || p.cabecera.obs, l.obs) : l.escuela, Number(l.ajuste) || 0, fila + i, p.usuario,
        p.tipo === 'u' ? '' : unirObs(p.cabecera.obs, l.obs));
    });
    recalcular(datos);
    return { ok: true };
  };

  // ------------------------------------------------------------ bases, historial y estado (modo prueba)
  var historial = [];
  function anotar(p, hoja, fila, que, antes, despues) {
    var d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    historial.unshift({ fecha: d.toISOString().slice(0, 16).replace('T', ' '), usuario: p.usuario || '', hoja: hoja, fila: fila, que: que, antes: String(antes == null ? '' : antes), despues: String(despues == null ? '' : despues) });
  }
  function lista(tipo) { return tipo === 'u' ? datos.renglones : datos.items; }
  function clave(tipo) { return tipo === 'u' ? 'renglon' : 'item'; }
  function nFacturas(tipo, oc, ren) {
    return datos.facturas.filter(function (f) { return f.tipo === tipo && f.oc === String(oc) && (ren === undefined || f.renglon === String(ren)); }).length;
  }
  function fallo(t) { return { ok: false, error: t }; }

  window.DEMO_FACTURAS = function (p) {
    if (!datos) datos = armar();
    var hoja = p.tipo === 'u' ? 'FACTURACION UNIDADES' : 'FACTURACION ITEMS';
    var nf = function (t) { return String(t || '').replace(/^'/, '').trim(); };
    var filas = p.lineas.map(function (l) {
      var f = datos.facturas.filter(function (x) { return x.tipo === p.tipo && x.fila === l.fila; })[0];
      if (!f || f.oc !== String(l.oc) || f.renglon !== String(l.renglon) || nf(f.factura) !== nf(l.factura)) return null;
      return f;
    });
    if (filas.some(function (f) { return !f; })) return fallo('Alguna fila cambió desde que abriste la página. Tocá 🔄 y volvé a intentar.');
    var borrar = [], cambios = 0, cab = p.cabecera || {};
    p.lineas.forEach(function (l, i) {
      var f = filas[i];
      if (p.op === 'eliminar' || l.quitar) { borrar.push(f); anotar(p, hoja, f.fila, (p.op === 'eliminar' ? 'Eliminó' : 'Quitó línea de') + ' factura ' + nf(p.factura), f.detalle, ''); return; }
      ['fecha', 'factura', 'remito', 'pdf', 'conta', 'notas', 'op', 'montoOp', 'fechaPago', 'leyMemo', 'leyOrden'].forEach(function (c) { if (cab[c] !== undefined && nf(f[c]) !== nf(cab[c])) { anotar(p, hoja, f.fila, c, f[c], cab[c]); f[c] = cab[c]; cambios++; } });
      ['escuela', 'obs', 'unidades', 'ajuste', 'remito'].forEach(function (c) { if (l[c] !== undefined && String(f[c]) !== String(l[c])) { anotar(p, hoja, f.fila, c, f[c], l[c]); f[c] = l[c]; cambios++; } });
      f.monto = Number(f.unidades) * f.precio + (Number(f.ajuste) || 0);
    });
    borrar.sort(function (a, b) { return b.fila - a.fila; }).forEach(function (f) {
      datos.facturas.splice(datos.facturas.indexOf(f), 1);
      datos.facturas.forEach(function (x) { if (x.tipo === f.tipo && x.fila > f.fila) x.fila--; });
      cambios++;
    });
    recalcular(datos);
    return { ok: true, cambios: cambios };
  };

  window.DEMO_BASES = function (p) {
    if (!datos) datos = armar();
    var L, k, a = p.antes || {}, d = p.despues || {}, hoja = p.tipo === 'u' ? 'BASE SUMINISTROS UNIDADES' : 'BASE SUMINISTROS ITEMS';
    if (p.tipo) { L = lista(p.tipo); k = clave(p.tipo); }
    if (p.op === 'editarRenglon' || p.op === 'borrarFila') {
      var r = L.filter(function (x) { return x.fila === p.fila; })[0];
      if (!r || r.oc !== String(a.oc) || r[k] !== String(a.renglon)) return fallo('La fila ' + p.fila + ' cambió desde que abriste la página. Tocá 🔄 y volvé a intentar.');
      var n = nFacturas(p.tipo, a.oc, a.renglon);
      if (p.op === 'borrarFila') {
        if (n) return fallo('No se puede borrar: el N° ' + a.renglon + ' de la OC ' + a.oc + ' ya tiene ' + n + ' fila(s) de facturación.');
        L.splice(L.indexOf(r), 1);
        L.forEach(function (x) { if (x.fila > p.fila) x.fila--; });
        anotar(p, hoja, p.fila, 'Borró renglón ' + a.renglon + ' de OC ' + a.oc, r.detalle, '');
      } else {
        if (String(d.renglon) !== String(a.renglon)) {
          if (n) return fallo('No se puede cambiar el N° ' + a.renglon + ': ya tiene ' + n + ' fila(s) de facturación. Si está mal, cargá un renglón nuevo con el número correcto.');
          if (L.some(function (x) { return x !== r && x.oc === r.oc && x[k] === String(d.renglon); })) return fallo('Ya existe el N° ' + d.renglon + ' en la OC ' + a.oc);
          anotar(p, hoja, p.fila, 'OC ' + a.oc + ' · ' + (p.tipo === 'u' ? 'renglón' : 'ítem'), a.renglon, d.renglon); r[k] = String(d.renglon);
        }
        if (d.detalle !== a.detalle) { anotar(p, hoja, p.fila, 'OC ' + a.oc + ' · detalle', a.detalle, d.detalle); r.detalle = d.detalle; }
        if (p.tipo === 'u' && Number(d.unidades) !== Number(a.unidades)) { anotar(p, hoja, p.fila, 'OC ' + a.oc + ' · unidades', a.unidades, d.unidades); r.unidades = Number(d.unidades); }
        if (Number(d.precio) !== Number(a.precio)) { anotar(p, hoja, p.fila, 'OC ' + a.oc + ' · precio', a.precio, d.precio); r.precio = Number(d.precio); }
      }
    } else if (p.op === 'editarContrato') {
      var del = L.filter(function (x) { return x.oc === a.oc && x.sum === a.sum && x.anio === a.anio; });
      if (!del.length) return fallo('No encuentro ese contrato. Tocá 🔄 y volvé a intentar.');
      if (d.oc !== a.oc && nFacturas(p.tipo, a.oc)) return fallo('No se puede cambiar la OC ' + a.oc + ': ya tiene facturas cargadas.');
      ['servicio', 'sum', 'oc', 'anio', 'proveedor'].forEach(function (c) {
        if (a[c] !== d[c]) anotar(p, hoja, del.map(function (x) { return x.fila; }).join(','), 'Contrato OC ' + a.oc + ' · ' + c, a[c], d[c]);
        del.forEach(function (x) { x[c] = d[c]; });
      });
      datos.facturas.forEach(function (f) { if (f.tipo === p.tipo && f.oc === a.oc) { f.servicio = d.servicio; f.sum = d.sum; f.oc = d.oc; f.proveedor = d.proveedor; } });
      if (p.tipo === 'i') guardarTotal(p, a, d, p.total);
    } else if (p.op === 'agregarFilas') {
      var c = p.contrato, vistos = {};
      for (var i = 0; i < p.filas.length; i++) {
        var ren = String(p.filas[i].renglon);
        if (L.some(function (x) { return x.oc === c.oc && x[k] === ren; })) return fallo('El N° ' + ren + ' ya existe en la OC ' + c.oc);
        if (vistos[ren]) return fallo('El N° ' + ren + ' está repetido en lo que pegaste');
        vistos[ren] = true;
      }
      var desde = L.length + 2;
      p.filas.forEach(function (f, j) {
        var nuevo = { fila: desde + j, servicio: c.servicio, sum: String(c.sum), oc: String(c.oc), anio: String(c.anio), proveedor: c.proveedor, detalle: f.detalle, precio: Number(f.precio) };
        nuevo[k] = String(f.renglon);
        if (p.tipo === 'u') nuevo.unidades = Number(f.unidades);
        L.push(nuevo);
      });
      anotar(p, hoja, desde, 'Agregó ' + p.filas.length + ' renglón(es) a OC ' + c.oc, '', p.filas.map(function (f) { return f.renglon; }).join(', '));
      if (p.tipo === 'i' && p.total !== undefined && p.total !== '') guardarTotal(p, c, c, p.total);
    } else if (p.op === 'proveedor') {
      var q = p.datos;
      if (datos.proveedores.some(function (x) { return x.codigo === String(q.codigo) && x.fila !== p.fila; })) return fallo('Ya hay un proveedor con el código ' + q.codigo);
      var pr = p.fila ? datos.proveedores.filter(function (x) { return x.fila === p.fila; })[0] : null;
      var viejo = pr ? pr.nombre : '';
      if (!pr) { pr = { fila: datos.proveedores.length + 2 }; datos.proveedores.push(pr); }
      ['codigo', 'razon', 'cp', 'calle', 'localidad', 'altura', 'cuit', 'estado'].forEach(function (c2) { pr[c2] = String(q[c2] || ''); });
      pr.nombre = pr.codigo + '-' + pr.razon;
      anotar(p, 'ANEXO PROVEEDORES', pr.fila, viejo ? 'Modificó proveedor' : 'Nuevo proveedor', viejo, pr.nombre);
      if (viejo && viejo !== pr.nombre) datos.renglones.concat(datos.items).forEach(function (x) { if (x.proveedor === viejo) x.proveedor = pr.nombre; });
    } else if (p.op === 'flexible') {
      var ya = datos.flexibles.some(function (f) { return f.oc === String(p.oc) && f.sum === String(p.sum) && f.anio === String(p.anio); });
      if (p.si && !ya) datos.flexibles.push({ oc: String(p.oc), sum: String(p.sum), anio: String(p.anio) });
      if (!p.si) datos.flexibles = datos.flexibles.filter(function (f) { return !(f.oc === String(p.oc) && f.sum === String(p.sum) && f.anio === String(p.anio)); });
      if (p.si !== ya) anotar(p, 'CONTRATOS FLEXIBLES', '', 'Límite flexible · ' + p.servicio + ' (OC ' + p.oc + ')', ya ? 'sí' : 'no', p.si ? 'sí' : 'no');
    } else if (p.op === 'editarTotal') {
      var t = datos.totales.filter(function (x) { return x.fila === p.fila; })[0];
      anotar(p, 'TOTALES MANUALES', p.fila, 'Total manual OC ' + t.oc, t.total, p.total); t.total = Number(p.total);
    } else return fallo('Operación desconocida');
    recalcular(datos);
    return { ok: true };
  };
  function guardarTotal(p, a, d, total) {
    var t = datos.totales.filter(function (x) { return x.oc === a.oc && x.sum === a.sum && x.anio === a.anio; })[0];
    if (!t) { t = { fila: datos.totales.length + 2, total: 0 }; datos.totales.push(t); }
    var antes = t.total;
    t.servicio = d.servicio; t.sum = String(d.sum); t.oc = String(d.oc); t.anio = String(d.anio); t.proveedor = d.proveedor;
    if (total !== undefined && total !== '') t.total = Number(total);
    if (antes !== t.total) anotar(p, 'TOTALES MANUALES', t.fila, 'Total manual OC ' + t.oc, antes, t.total);
  }

  window.DEMO_HISTORIAL = function () { return { ok: true, historial: historial.slice() }; };

  window.DEMO_ESTADO = function () {
    if (!datos) datos = armar();
    var rev = datos.facturas.filter(function (f) { return f.revisar; }).length;
    var pas = datos.contratos.filter(function (c) { return c.anio === '2026' && c.total && c.ejecutado / c.total > 1.00001; });
    var ch = [
      { grupo: 'Conexión', estado: 'aviso', titulo: 'Sin planilla: datos inventados', detalle: 'Es el modo prueba con datos inventados. Nada se guarda en ninguna planilla.' },
      { grupo: 'Chequeo de la hoja', estado: 'ok', titulo: 'Están todas las pestañas necesarias', detalle: '13 pestañas revisadas (simulado).' },
      { grupo: 'Chequeo de la hoja', estado: 'ok', titulo: 'Columnas de precio, ajuste, envío y REVISAR en su lugar', detalle: '' },
      { grupo: 'Chequeo de la hoja', estado: 'ok', titulo: 'Las fórmulas de las columnas automáticas están bien', detalle: '' },
      { grupo: 'Chequeo de la hoja', estado: rev ? 'aviso' : 'ok', titulo: rev ? rev + ' filas marcadas para REVISAR' : 'No hay filas marcadas para revisar', detalle: '' },
      { grupo: 'Contratos 2026', estado: pas.length ? 'aviso' : 'ok', titulo: pas.length ? pas.length + ' contratos pasados del 100%' : 'Ningún contrato pasado del 100%', detalle: pas.map(function (c) { return c.servicio; }).join(' · ') },
      { grupo: 'Drive', estado: 'aviso', titulo: 'Drive no se revisa en modo prueba', detalle: 'Con datos inventados no hay carpetas de Drive.' }
    ];
    return { ok: true, version: window.CONFIG.VERSION_SCRIPT_ACTUAL || window.CONFIG.VERSION_SCRIPT_MINIMA, planilla: { nombre: 'Datos inventados (modo prueba)', id: '' }, chequeos: ch };
  };
})();
