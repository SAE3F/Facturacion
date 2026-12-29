/* SAE Facturación · pantalla */
(function () {
  'use strict';

  // ------------------------------------------------------------ utilidades
  var $ = function (id) { return document.getElementById(id); };
  var D = null;                 // datos leídos de la planilla
  var contratos = [];           // contratos con tipo y avance
  var S = { contrato: null, lineas: [], verFacturas: 50 };
  var MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function plata(n) { return '$ ' + (Number(n) || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function plataCorta(n) { return '$ ' + Math.round(Number(n) || 0).toLocaleString('es-AR'); }
  function numero(n) { return (Number(n) || 0).toLocaleString('es-AR', { maximumFractionDigits: 2 }); }
  // Porcentaje con 1 decimal; si está pegado al 100% muestra 2 (99,96% no es 100%)
  function pct(n) {
    var v = n * 100, d = 1;
    if (v < 100 && v >= 99.95) { d = 2; v = Math.floor(v * 100) / 100; }
    else if (v > 100 && v < 100.05) { d = 2; v = Math.ceil(v * 100) / 100; }
    return v.toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d }) + '%';
  }
  // Nombre para mostrar: con el prefijo del equipo (SAE) adelante, si no lo tiene ya
  // NUEVO 1.12.0: planilla de Noe (Suministros): sin prefijo SAE y con "Destinatario" en unidades
  function esNoe() { return window.Datos && Datos.planilla === 'noe'; }
  function infoPlanilla() { return (window.Datos && Datos.planillas && Datos.planillas[Datos.planilla]) || null; }
  function lblDestino() { return esNoe() ? 'Destinatario' : 'Destino'; }
  function hayPagos() { return !!(D && D.planilla && D.planilla.pagos); }
  function nombre(servicio) {
    var ip = infoPlanilla();
    var pre = ip ? (ip.prefijo || '') : ((window.CONFIG && CONFIG.PREFIJO_EQUIPO) || '');
    var t = String(servicio || '');
    if (!pre || !t) return t;
    return new RegExp('^' + pre + '\\b', 'i').test(t) ? t : pre + ' ' + t;
  }
  function etiquetaPct(c) {
    if (c.estado === 'flexible') return '<span class="pill azul" title="Límite flexible: puede pasar del 100%">🔄 Flexible · ' + pct(c.pct) + '</span>';
    if (c.estado === 'pasado') return '<span class="pill rojo">❌ ' + pct(c.pct) + '</span>';
    if (c.estado === 'alerta') return '<span class="pill pendiente">⚠️ ' + pct(c.pct) + '</span>';
    return '<span class="pill resuelto">' + pct(c.pct) + '</span>';
  }
  function claseBarra(c) { return c.estado === 'pasado' ? 'pasado' : (c.estado === 'alerta' ? 'alerta' : (c.estado === 'flexible' ? 'flexible' : '')); }
  // Lo que queda del contrato, o cuánto se pasó (en rojo solo si no es de límite flexible)
  function montoDisponible(c) {
    if (c.disponible >= 0) return '<span>' + plataCorta(c.disponible) + '</span><div class="sub">disponible</div>';
    if (c.flexible) return '<span class="txt-flexible">' + plataCorta(-c.disponible) + '</span><div class="sub">por encima del total</div>';
    return '<span style="color:var(--danger)">' + plataCorta(c.disponible) + '</span><div class="sub">pasado</div>';
  }
  function lineaTotales(c) { return '<span class="nw">Total ' + plataCorta(c.total) + '</span> · <span class="nw">Facturado ' + plataCorta(c.ejecutado) + '</span>'; }
  function anioActual() { return contratos.reduce(function (m, c) { return c.anio > m ? c.anio : m; }, ''); }
  function porAnio(lista) {
    var g = {};
    lista.forEach(function (c) { (g[c.anio] = g[c.anio] || []).push(c); });
    return Object.keys(g).sort().reverse().map(function (a) { return { anio: a, lista: g[a] }; });
  }
  function coincide(c, q) { return !q || q.split(' ').every(function (p) { return c.texto.indexOf(p) >= 0; }); }
  // CAMBIO 1.17.0: "1.5" es 1,5 (antes daba 15). El punto es de miles solo si van grupos de 3 cifras
  // ("1.500", "12.000.000"); con coma, los puntos siempre son de miles ("1.500,25"). Letras = 0.
  function leerNum(v) {
    if (v === '' || v == null) return 0;
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    var t = String(v).replace(/\s+/g, '').replace(/^\+/, '');
    if (!t) return 0;
    if (t.indexOf(',') >= 0) t = t.replace(/\./g, '').replace(',', '.');
    else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
    if (!/^-?(\d+\.?\d*|\.\d+)$/.test(t)) return 0;
    var n = Number(t);
    return isFinite(n) ? n : 0;
  }
  function normal(t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim(); }
  function normFactura(t) {
    var s = String(t == null ? '' : t).replace(/^'/, '').trim().toUpperCase();
    if (!s) return '';
    return s.split(/[^0-9A-Z]+/).filter(String).map(function (x) { return /^\d+$/.test(x) ? String(Number(x)) : x; }).join('-');
  }
  function fechaTxt(iso) { if (!iso) return 'Sin fecha'; var p = String(iso).split('-'); return p.length === 3 ? (+p[2]) + '/' + (+p[1]) + '/' + p[0] : iso; }
  function hoyISO() { var d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); }
  function claveContrato(x) { return x.oc + '|' + x.sum + '|' + x.anio; }
  function usuario() { var u = window.PORTAL_3F_USER || {}; return u.email || u.nombre || ''; }

  function toast(txt, tipo) {
    var t = document.createElement('div');
    t.className = 'toast ' + (tipo || '');
    t.textContent = txt;
    $('toasts').appendChild(t);
    setTimeout(function () { t.remove(); }, tipo === 'error' ? 8000 : 4000);
  }

  // Aviso al costado con botones. botones = [{ texto, clase, accion }]. Se cierra solo o con la ✕.
  function avisoLado(opc) {
    var caja = $('avisosLado');
    if (opc.clave) { var viejo = caja.querySelector('[data-clave="' + opc.clave + '"]'); if (viejo) viejo.remove(); }
    var a = document.createElement('div');
    a.className = 'aviso-lado ' + (opc.tipo || '');
    a.setAttribute('role', 'alert');
    if (opc.clave) a.dataset.clave = opc.clave;
    a.innerHTML = '<div class="cab"><strong>' + opc.titulo + '</strong><button type="button" class="btn-x" data-cerrar aria-label="Cerrar aviso">✕</button></div>' +
      (opc.texto ? '<p>' + opc.texto + '</p>' : '') +
      ((opc.botones || []).length ? '<div class="botones">' + opc.botones.map(function (b, i) {
        return '<button type="button" class="btn btn-sm ' + (b.clase || 'btn-secondary') + '" data-boton="' + i + '">' + b.texto + '</button>';
      }).join('') + '</div>' : '');
    var cerrar = function () { a.remove(); };
    a.addEventListener('click', function (e) {
      if (e.target.closest('[data-cerrar]')) { cerrar(); return; }
      var b = e.target.closest('[data-boton]');
      if (b) { cerrar(); opc.botones[+b.dataset.boton].accion(); }
    });
    caja.appendChild(a);
    if (opc.segundos) setTimeout(cerrar, opc.segundos * 1000);
    return a;
  }

  function toastGirando(txt) {
    var viejo = document.querySelector('#toasts .toast-girando'); if (viejo) viejo.remove();
    var t = document.createElement('div');
    t.className = 'toast toast-girando';
    t.innerHTML = '<span class="girando" aria-hidden="true"></span> ' + esc(txt);
    $('toasts').appendChild(t);
    setTimeout(function () { t.remove(); }, 70000);
  }
  function quitarToastGirando() { var v = document.querySelector('#toasts .toast-girando'); if (v) v.remove(); }

  function estado(txt, clase) { var e = $('estadoConexion'); e.textContent = txt; e.className = 'pill ' + (clase || 'sin'); }

  // ------------------------------------------------------------ carga de datos
  // NUEVO 1.14.0: los datos se muestran desde la copia guardada en la compu y la planilla se vuelve a
  // leer solo si esa copia tiene más de MINUTOS_COPIA minutos (o con 🔄). La lectura de fondo no cierra
  // lo que esté abierto: si hay una factura desplegada o en edición, esa lista se repinta después.
  var MINUTOS_COPIA = 5;
  function usarDatos(d, op) {
    op = op || {};
    D = d;
    ordenarProvisorias(true);
    armarContratos();
    var avisos = [];
    Datos.pintarFranja(d.planilla);
    var hora = new Date(d.leidoEn || d.leido).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
    if (d.desdeCopia) {
      avisos.push('<div class="aviso rojo">⚠️ No pude leer la planilla (' + esc(d.errorLectura) + '). Estás viendo la última copia guardada en esta compu (' + hora + '). Tocá 🔄 para reintentar.</div>');
      estado('⚠️ Sin conexión', 'pendiente');
    } else if (op.copia) {
      estado((Datos.modoPrueba ? '🧪 Prueba · ' : '✅ ') + 'Copia de las ' + hora + (op.leyendo ? ' · actualizando…' : ''), op.leyendo ? 'sin' : (Datos.modoPrueba ? 'pendiente' : 'resuelto'));
    } else {
      estado((Datos.modoPrueba ? '🧪 Prueba · ' : '✅ Al día · ') + hora, Datos.modoPrueba ? 'pendiente' : 'resuelto');
    }
    if (d.scriptViejo) avisos.push('<div class="aviso naranja">ℹ️ El Apps Script de la planilla es una versión vieja (' + esc(d.version) + '). Hay que publicar la versión nueva.</div>');
    $('avisosGenerales').innerHTML = avisos.join('');
    pintarVersionScript();
    pintarTodo({ fondo: op.fondo });
  }
  // NUEVO 1.18.0: versión del script de la planilla que se está viendo, en el pie (naranja si no es la última)
  function pintarVersionScript() {
    var pie = $('versionScriptPie'); if (!pie) return;
    if (!D || !D.version) { pie.innerHTML = ''; return; }
    var ult = CONFIG.VERSION_SCRIPT_ACTUAL, atrasado = ult && Datos.compararVersion(D.version, ult) < 0;
    pie.innerHTML = ' · script <span class="' + (atrasado ? 'version-atrasada' : '') + '"' + (atrasado ? ' title="La última versión del script es la ' + esc(ult) + '"' : '') + '>' + esc(D.version) + (atrasado ? ' ⚠️' : '') + '</span>';
  }
  function hayAlgoAbierto() {
    return !!document.querySelector('#listaFacturas details[open], #listaFacturas .editar-factura, dialog[open]');
  }
  function leer(op) {
    op = op || {};
    if (!op.fondo) estado('⏳ Leyendo planilla…');
    else if (D) estado($('estadoConexion').textContent.replace(/ · actualizando…$/, '') + ' · actualizando…', 'sin');
    return Datos.cargar().then(function (d) {
      if (op.fondo && d.desdeCopia && D) {
        // Falló la lectura de fondo: se sigue con la copia que ya se ve, sin borrar nada
        estado('⚠️ Sin conexión · copia de las ' + new Date(D.leidoEn || D.leido).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }), 'pendiente');
        D.errorLectura = d.errorLectura;
        return false;
      }
      usarDatos(d, { fondo: op.fondo });
      return !d.desdeCopia;
    }).catch(function (err) {
      estado('❌ Error', 'pendiente');
      $('avisosGenerales').innerHTML = '<div class="aviso rojo">❌ No pude leer la planilla: ' + esc(err.message) + '. Tocá 🔄 para reintentar.</div>';
      D = D || {}; D.errorLectura = err.message;
      return false;
    });
  }

  function armarContratos() {
    var flex = D.flexibles || [];
    contratos = D.contratos.map(function (c) {
      var esFlex = flex.some(function (f) { return f.oc === c.oc && f.sum === c.sum && f.anio === c.anio; });
      var ren = D.renglones.filter(function (r) { return r.oc === c.oc && r.sum === c.sum && r.anio === c.anio; });
      var its = D.items.filter(function (r) { return r.oc === c.oc && r.sum === c.sum && (!r.anio || r.anio === c.anio); });
      var p = c.total ? c.ejecutado / c.total : 0;
      return Object.assign({}, c, {
        clave: claveContrato(c), tipo: ren.length ? 'u' : (its.length ? 'i' : 'x'), renglones: ren, items: its, pct: p,
        flexible: esFlex,
        estado: p > 1.00001 ? (esFlex ? 'flexible' : 'pasado') : (p >= 0.9 ? 'alerta' : 'ok'),
        texto: normal([nombre(c.servicio), c.proveedor, 'oc ' + c.oc, 'sum ' + c.sum, c.anio].join(' '))
      });
    });
  }

  function pintarTodo(op) {
    op = op || {};
    $('cuentaContratos').textContent = contratos.length;
    $('cuentaFacturas').textContent = agruparFacturas(D.facturas).length;
    llenarFiltros();
    pintarSelectorContrato();
    if (S.contrato) {
      var c = contratos.filter(function (x) { return x.clave === S.contrato.clave; })[0];
      if (c) { S.contrato = c; pintarFicha(); pintarLineas(); }
    }
    pintarContratos();
    // En una lectura de fondo no se cierra la factura que el usuario tiene abierta
    if (op.fondo && hayAlgoAbierto()) S.repintarFacturas = true;
    else { S.repintarFacturas = false; pintarFacturas(); }
    pintarCola();
    pintarEntregas();
    if (window.Planificacion) Planificacion.pintar();
    if (window.Bases) Bases.pintar(D, contratos);
  }

  // ------------------------------------------------------------ pestañas
  function irA(tab) {
    document.querySelectorAll('.pestana').forEach(function (b) { b.setAttribute('aria-selected', b.dataset.tab === tab ? 'true' : 'false'); });
    document.querySelectorAll('.tab').forEach(function (s) { s.hidden = s.id !== 'tab-' + tab; });
    try { localStorage.setItem('facturacion-tab', tab); } catch (e) {}
  }

  // ============================================================ CARGAR
  function pintarSelectorContrato() {
    $('elegirCaja').hidden = !!S.contrato;
    if (S.contrato) return;
    var q = normal($('buscarContrato').value), actual = anioActual();
    var lista = contratos.filter(function (c) { return c.tipo !== 'x' && coincide(c, q); })
      .sort(function (a, b) { return a.servicio.localeCompare(b.servicio); });
    var grupos = porAnio(lista);
    var viejos = grupos.filter(function (g) { return g.anio !== actual; });
    var verViejos = S.verViejos || !!q;
    var html = grupos.filter(function (g) { return g.anio === actual || verViejos; }).map(function (g) {
      return '<div class="grupo-elegir"><div class="anio-titulo">' + esc(g.anio) + ' <span>· ' + g.lista.length + ' contrato' + (g.lista.length > 1 ? 's' : '') + '</span></div><div class="opciones">' +
        g.lista.map(function (c) {
          return '<button type="button" class="opcion-contrato" data-clave="' + esc(c.clave) + '">' +
            '<span class="t">' + esc(nombre(c.servicio)) + '</span>' + etiquetaPct(c) +
            '<span class="s">' + esc(c.proveedor) + ' · SUM ' + esc(c.sum) + ' · OC ' + esc(c.oc) + '</span>' +
            '<span class="s">' + lineaTotales(c) + ' · ' + (c.disponible >= 0 ? 'Disponible ' + plataCorta(c.disponible) : (c.flexible ? 'Por encima del total ' + plataCorta(-c.disponible) : 'Pasado ' + plataCorta(-c.disponible))) + '</span>' +
            '<span class="barra ' + claseBarra(c) + '"><i style="width:' + Math.min(100, c.pct * 100) + '%"></i></span></button>';
        }).join('') + '</div></div>';
    }).join('');
    if (!lista.length) html = '<div class="vacio">No hay contratos que coincidan con "' + esc($('buscarContrato').value) + '".</div>';
    if (viejos.length && !q) {
      var n = viejos.reduce(function (s, g) { return s + g.lista.length; }, 0);
      var anios = viejos.map(function (g) { return g.anio; }).join(' y ');
      html += '<button type="button" class="btn btn-secondary btn-sm btn-viejos" data-viejos="1">' +
        (verViejos ? '🔼 Ocultar contratos de ' + esc(anios) : '🔽 Ver contratos de ' + esc(anios) + ' (' + n + ')') + '</button>';
    }
    $('listaElegir').innerHTML = html;
  }

  // NUEVO 1.18.0: contratos con muchos renglones (más de RENGLONES_BUSCADOR) se cargan con buscador,
  // como los de ítems: la tabla arranca vacía y se agregan los renglones que se facturan.
  var RENGLONES_BUSCADOR = 8;
  function conBuscador(c) { return !!c && (c.tipo === 'i' || (c.tipo === 'u' && c.renglones.length > RENGLONES_BUSCADOR)); }
  // Lista para el buscador: { item, detalle, precio, restantes? } (renglones o ítems)
  function codigosContrato(c) {
    if (!c) return [];
    if (c.tipo === 'u') return c.renglones.map(function (r) { return { item: r.renglon, detalle: r.detalle, precio: r.precio, restantes: r.restantes }; });
    return c.items;
  }
  function elegirContrato(clave) {
    var c = contratos.filter(function (x) { return x.clave === clave; })[0];
    if (!c) return;
    S.contrato = c;
    $('elegirCaja').hidden = true;
    S.lineas = c.tipo === 'u' && !conBuscador(c)
      ? c.renglones.map(function (r) { return { clase: 'normal', ren: r.renglon, unidades: '', escuela: '' }; })
      : [];
    $('formFactura').hidden = false;
    $('buscarItemCaja').hidden = !conBuscador(c);
    $('lblBuscarItem').textContent = c.tipo === 'u' ? 'Agregar renglón (' + c.renglones.length + ' en el contrato)' : 'Agregar ítem';
    $('buscarItem').placeholder = c.tipo === 'u' ? 'N° de renglón + Enter, o parte del detalle (ej: arcilla)…' : 'N° de ítem (ej: 02.08) + Enter, o parte del detalle…';
    $('buscarItem').value = ''; cerrarTodos(); $('resultadosItem').innerHTML = '';
    $('lblObs').textContent = c.tipo === 'u' ? (esNoe() ? 'Destinatario / observación' : 'Mes / destino') : 'Observaciones';
    $('fObs').placeholder = c.tipo === 'u' ? (esNoe() ? 'Ej: EP 27 o Octubre' : 'Ej: Octubre o JI 905') : 'Opcional';
    if (!$('fFecha').value) $('fFecha').value = hoyISO();
    pintarFicha();
    pintarLineas();
    pintarPdf();
    guardarBorrador();
  }

  // ============================================================ PEDIDO POR INSTITUCIÓN (NUEVO 1.21.0)
  // La planilla dice (pestaña PEDIDOS) qué pestaña tiene el pedido de cada OC: instituciones en columnas
  // y la cantidad pedida por renglón. Con eso se carga una factura de una institución con un toque y se
  // avisa si lo facturado no coincide con lo pedido.
  // CAMBIO 1.22.0: el script nuevo devuelve { lista, pestanas }; el anterior, solo la lista
  function pedidosLista() { return !D || !D.pedidos ? [] : (Array.isArray(D.pedidos) ? D.pedidos : (D.pedidos.lista || [])); }
  // Nombre de proveedor reducido para comparar ("ERRE DE SRL" = "20366-ERRE DE SOCIEDAD DE RESPONSABILIDAD LIMITADA")
  function provCorto(t) {
    return normal(t).replace(/^\d+\s*-\s*/, '')
      .replace(/\b(de responsabilidad limitada|responsabilidad limitada|sociedad anonima|sociedad|anonima|s\.?\s?a\.?|s\.?\s?r\.?\s?l\.?|srl|sa|sas)\b/g, ' ')
      .replace(/[^a-z0-9]/g, '');
  }
  function mismoProveedor(a, b) {
    var x = provCorto(a), y = provCorto(b);
    return x.length >= 3 && y.length >= 3 && (x.indexOf(y) >= 0 || y.indexOf(x) >= 0);
  }
  // Pedido de un contrato: atado a mano por OC (pestaña PEDIDOS) o, si no, por SUM + proveedor
  function pedidoDe(c) {
    if (!c) return null;
    var L = pedidosLista();
    return L.filter(function (p) { return p.oc && String(p.oc) === String(c.oc); })[0] ||
      L.filter(function (p) { return !p.oc && p.sum && String(p.sum) === String(c.sum) && mismoProveedor(p.adj, c.proveedor); })[0] || null;
  }
  // Contrato de un pedido (si la OC ya está en la base)
  function contratoDePedido(p) {
    return contratos.filter(function (c) { return c.tipo === 'u' && pedidoDe(c) === p; })[0] || null;
  }
  // Institución del pedido que aparece en un texto de destino (la de nombre más largo que esté contenida)
  function instEnTexto(ped, texto) {
    var t = ' ' + normal(texto).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ') + ' ', mejor = -1, largo = 0;
    ped.instituciones.forEach(function (nm, i) {
      var n = normal(nm).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
      if (!n || n.length <= largo) return;
      var exacto = t.indexOf(' ' + n + ' ') >= 0;
      var subOk = false;
      if (!exacto && n.length >= 8) {
        var idx = t.indexOf(n);
        if (idx >= 0) {
          var sig = t.charAt(idx + n.length), ult = n.charAt(n.length - 1);
          // No coincidir "escuela 1" dentro de "escuela 12"
          subOk = !(/\d/.test(ult) && /\d/.test(sig));
        }
      }
      if (exacto || subOk) { mejor = i; largo = n.length; }
    });
    return mejor;
  }
  function facturasDelContrato(c) {
    return D.facturas.filter(function (f) { return f.tipo === c.tipo && f.oc === c.oc && (!f.sum || f.sum === c.sum) && (!f.anio || !c.anio || f.anio === c.anio); });
  }
  // CAMBIO 1.21.1: el número de renglón puede venir con formato de la planilla ("$1,00", "1,00", "1.00")
  function claveRen(x) {
    var t = String(x == null ? '' : x).replace(/[^\d.,]/g, '');
    var m = /^(\d+)(?:[.,]0+)?$/.exec(t);
    return m ? String(+m[1]) : normCodigo(x);
  }
  function renglonContrato(c, ren) {
    var n = claveRen(ren);
    return c.renglones.filter(function (r) { return claveRen(r.renglon) === n; })[0] || null;
  }
  function pintarPedidoCaja() {
    var c = S.contrato, ped = c && c.tipo === 'u' ? pedidoDe(c) : null;
    $('pedidoCaja').hidden = !ped;
    if (ped) $('pedidoTxt').innerHTML = '📋 Este contrato tiene <strong>pedido por institución</strong> (pestaña "' + esc(ped.pestana) + '"): ' + ped.instituciones.length + ' instituciones, ' + ped.renglones.length + ' renglones.';
  }
  function abrirPedido() {
    var c = S.contrato, ped = pedidoDe(c); if (!ped) return;
    $('pedSub').textContent = nombre(c.servicio) + ' · ' + c.proveedor + ' · OC ' + c.oc + '. Tocá una institución para cargar su pedido; o marcá varias y sumalas.';
    $('pedBuscar').value = '';
    pintarListaPedido();
    $('dlgPedido').showModal();
    setTimeout(function () { $('pedBuscar').focus(); }, 50);
  }
  function pintarListaPedido() {
    var c = S.contrato, ped = pedidoDe(c), q = normal($('pedBuscar').value);
    var facturadas = {};
    facturasDelContrato(c).forEach(function (f) {
      var i = instEnTexto(ped, f.escuela || f.obs || ''); if (i < 0) return;
      (facturadas[i] = facturadas[i] || {})[String(f.factura).replace(/^'/, '')] = true;
    });
    $('pedLista').innerHTML = ped.instituciones.map(function (nm, i) {
      var n = 0, total = 0;
      ped.renglones.forEach(function (r) { var x = r.cant[i]; if (x) { n++; var rc = renglonContrato(c, r.ren); total += x * (rc ? rc.precio : 0); } });
      if (!n || (q && normal(nm).indexOf(q) < 0)) return '';
      var ya = facturadas[i] ? Object.keys(facturadas[i]) : [];
      return '<div class="ped-fila' + (ya.length ? ' ya' : '') + '"><input type="checkbox" data-ped-marca="' + i + '" aria-label="Marcar ' + esc(nm) + '">' +
        '<button type="button" class="ped-nombre" data-ped-inst="' + i + '"><strong>' + esc(nm) + '</strong><span class="sub">' + n + (n === 1 ? ' renglón · ' : ' renglones · ') + plata(total) + '</span></button>' +
        (ya.length ? '<span class="pill verde" title="Ya hay facturas cargadas para esta institución">✓ ' + esc(ya.slice(0, 2).join(', ')) + (ya.length > 2 ? '…' : '') + '</span>' : '<span class="pill naranja">Sin facturar</span>') + '</div>';
    }).join('') || '<div class="vacio" style="padding:.8rem">No hay instituciones con ese nombre.</div>';
    $('pedVarias').disabled = true;
  }
  // Carga las líneas: cant = { renglónOC: cantidad }
  function aplicarPedido(cant, destino, obsGeneral, titulo) {
    var c = S.contrato;
    var conDatos = S.lineas.some(function (l) { return leerNum(l.unidades) > 0 || leerNum(l.ajuste) !== 0; });
    if (conDatos && !confirm('Ya hay cantidades cargadas. ¿Las reemplazo por las del pedido?')) return;
    var faltan = [], lineas = [];
    Object.keys(cant).forEach(function (ren) {
      var rc = renglonContrato(c, ren);
      if (!rc) { faltan.push(ren); return; }
      lineas.push({ clase: 'normal', ren: rc.renglon, unidades: String(cant[ren]), escuela: destino || '' });
    });
    lineas.sort(function (a, b) { return Number(a.ren) - Number(b.ren); });
    if (!conBuscador(c)) {
      lineas = c.renglones.map(function (r) {
        var l = lineas.filter(function (x) { return claveRen(x.ren) === claveRen(r.renglon); })[0];
        return l || { clase: 'normal', ren: r.renglon, unidades: '', escuela: '' };
      });
    }
    S.lineas = lineas;
    if (obsGeneral && !$('fObs').value.trim()) $('fObs').value = obsGeneral;
    $('dlgPedido').close();
    pintarLineas(); pintarAvisos(); guardarBorrador();
    toast('📋 ' + titulo + (faltan.length ? ' · ⚠️ ' + faltan.length + ' renglón(es) del pedido no están en el contrato: ' + faltan.join(', ') : ''), faltan.length ? 'error' : 'ok');
  }
  function pedidoDeInst(ped, indices) {
    var cant = {};
    ped.renglones.forEach(function (r) { var k = claveRen(r.ren); indices.forEach(function (i) { if (r.cant[i]) cant[k] = (cant[k] || 0) + r.cant[i]; }); });
    return cant;
  }
  function pedidoQueFalta() {
    var c = S.contrato, ped = pedidoDe(c), hecho = {};
    facturasDelContrato(c).forEach(function (f) { var k = claveRen(f.renglon); hecho[k] = (hecho[k] || 0) + (Number(f.unidades) || 0); });
    var cant = {};
    ped.renglones.forEach(function (r) {
      var total = Object.keys(r.cant).reduce(function (t, i) { return t + r.cant[i]; }, 0);
      var falta = total - (hecho[claveRen(r.ren)] || 0);
      if (falta > 0) cant[claveRen(r.ren)] = Math.round(falta * 100) / 100;
    });
    if (!Object.keys(cant).length) { toast('Ya está facturado todo el pedido de este contrato', 'ok'); return; }
    aplicarPedido(cant, '', '', 'Se cargó todo lo que falta facturar del pedido (' + Object.keys(cant).length + (Object.keys(cant).length === 1 ? ' renglón' : ' renglones') + '). Completá el destinatario.');
  }
  // Aviso: lo facturado a una institución no coincide con lo que pidió
  function avisoPedido(c, obs) {
    var ped = c.tipo === 'u' ? pedidoDe(c) : null; if (!ped) return '';
    var lineas = S.lineas.filter(function (l) { return l.clase === 'normal' && leerNum(l.unidades) > 0; });
    if (!lineas.length) return '';
    var insts = {};
    lineas.forEach(function (l) { insts[instEnTexto(ped, String(l.escuela || '').trim() || obs)] = true; });
    var ks = Object.keys(insts);
    if (ks.length !== 1 || ks[0] === '-1') return '';
    var i = +ks[0], pedido = pedidoDeInst(ped, [i]), fact = {}, dif = [];
    lineas.forEach(function (l) { var k = claveRen(l.ren); fact[k] = (fact[k] || 0) + leerNum(l.unidades); });
    var pedN = {}; Object.keys(pedido).forEach(function (r) { pedN[claveRen(r)] = pedido[r]; });
    Object.keys(fact).forEach(function (k) { if (pedN[k] !== fact[k]) dif.push('renglón ' + k + ': pidió ' + numero(pedN[k] || 0) + ', facturás ' + numero(fact[k])); });
    var faltan = Object.keys(pedN).filter(function (k) { return !fact[k]; });
    if (!dif.length && !faltan.length) return '';
    return '⚠️ No coincide con el pedido de <strong>' + esc(ped.instituciones[i]) + '</strong>: ' +
      (dif.length ? esc(dif.slice(0, 6).join('; ')) + (dif.length > 6 ? ' y ' + (dif.length - 6) + ' más' : '') : '') +
      (faltan.length ? (dif.length ? '. ' : '') + 'Pidió también ' + (faltan.length === 1 ? 'el renglón ' : 'los renglones ') + esc(faltan.join(', ')) + ' (¿entrega parcial?)' : '') + '.';
  }

  // ============================================================ ENTREGAS (NUEVO 1.22.0)
  // Por cada pedido (pestaña · proveedor): qué pidió cada institución, qué ya se le facturó y qué falta.
  // Se ve aunque la OC todavía no esté en la base (entonces no hay facturas).
  var MESES_C = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  function pintarEntregas() {
    var L = pedidosLista(), PC = window.PlanContrato ? PlanContrato.opcionesEntregas() : [];   // CAMBIO 1.26.0: también los planes por contrato
    $('pestanaEntregas').hidden = !L.length && !PC.length;
    if (!L.length && !PC.length) return;
    var sel = $('entPedido'), antes = sel.value;
    sel.innerHTML = PC.map(function (o) { return '<option value="' + esc(o.valor) + '">' + esc(o.texto) + '</option>'; }).join('') +
      L.map(function (p, i) {
        var c = contratoDePedido(p);
        return '<option value="' + i + '">' + esc(p.pestana + ' · ' + p.adj + (c ? ' · OC ' + c.oc : ' · (OC sin cargar)')) + '</option>';
      }).join('');
    if (antes && Array.prototype.some.call(sel.options, function (o) { return o.value === antes; })) sel.value = antes;
    pintarListaEntregas();
  }
  function datosEntrega(p) {
    var c = contratoDePedido(p), porInst = {};
    if (c) facturasDelContrato(c).forEach(function (f) {
      var i = instEnTexto(p, f.escuela || f.obs || ''); if (i < 0) return;
      var e = porInst[i] = porInst[i] || { ren: {}, facturas: {}, meses: {} };
      var k = claveRen(f.renglon); e.ren[k] = (e.ren[k] || 0) + (Number(f.unidades) || 0);
      e.facturas[String(f.factura).replace(/^'/, '')] = true;
      if (f.fecha) e.meses[MESES_C[+String(f.fecha).slice(5, 7) - 1] || ''] = true;
    });
    // NUEVO 1.25.0: entregas marcadas a mano (remito sin factura). Van por renglón del pliego, así sirven antes y después de la OC.
    (D.entregasManuales || []).forEach(function (m) {
      if (m.pestana !== p.pestana || !(normal(m.adj) === normal(p.adj) || mismoProveedor(m.adj, p.adj))) return;
      var i = p.instituciones.map(normal).indexOf(normal(m.inst)); if (i < 0) i = instEnTexto(p, m.inst); if (i < 0) return;
      var e = porInst[i] = porInst[i] || { ren: {}, facturas: {}, meses: {} };
      e.man = e.man || {}; e.marcas = e.marcas || [];
      var k = claveRen(m.ren); e.man[k] = (e.man[k] || 0) + (Number(m.cant) || 0); e.marcas.push(m);
    });
    return { c: c, porInst: porInst };
  }
  // las marcas de un mismo guardado (misma fecha, nota y usuario) se muestran juntas
  function gruposMarcas(ms) {
    var g = {}, orden = [];
    ms.forEach(function (m) { var k = (m.fecha || '') + '|' + (m.nota || '') + '|' + (m.usuario || ''); if (!g[k]) { g[k] = { fecha: m.fecha, nota: m.nota, usuario: m.usuario, items: [] }; orden.push(k); } g[k].items.push(m); });
    return orden.map(function (k) { return g[k]; });
  }
  function clavePliego(r) { return claveRen(r.pliego || r.ren); }
  // lo entregado de un renglón: lo facturado o, si es más, lo marcado a mano
  function entregadoDe(e, r) {
    var fa = e.ren[claveRen(r.ren)] || 0, ma = e.man ? (e.man[clavePliego(r)] || 0) : 0;
    return { fa: fa, ma: ma, ent: Math.max(fa, ma) };
  }
  var entAbiertas = {}, entEditando = null;
  function pintarListaEntregas() {
    var v = $('entPedido').value || '';
    $('entMes').hidden = v.indexOf('c:') !== 0;
    if (v.indexOf('c:') === 0) { PlanContrato.pintarEntregas(v, $('entBuscar').value, $('entEstado').value, $('entMes').value); return; }
    var L = pedidosLista(), p = L[+v || 0]; if (!p) return;
    var de = datosEntrega(p), q = normal($('entBuscar').value), fe = $('entEstado').value;
    var precioDe = function (r) { var rc = de.c ? renglonContrato(de.c, r.ren) : null; return rc ? rc.precio : (r.precio || 0); };
    var tot = { inst: 0, ok: 0, parc: 0, pend: 0, monto: 0, entregado: 0 };
    var filas = p.instituciones.map(function (nm, i) {
      var pedido = p.renglones.filter(function (r) { return r.cant[i]; });
      if (!pedido.length) return null;
      var e = de.porInst[i] || { ren: {}, facturas: {}, meses: {} };
      var monto = 0, ent = 0, completos = 0, alguno = false;
      var aMano = false;
      pedido.forEach(function (r) {
        var pr = precioDe(r), pe = r.cant[i], x = entregadoDe(e, r), fa = x.ent;
        monto += pe * pr; ent += Math.min(fa, pe) * pr;
        if (fa >= pe) completos++; if (fa > 0) alguno = true;
        if (x.ma > x.fa) aMano = true;
      });
      if (aMano) tot.mano = (tot.mano || 0) + 1;
      var estado = completos === pedido.length ? 'ok' : (alguno ? 'parc' : 'pend');
      tot.inst++; tot[estado]++; tot.monto += monto; tot.entregado += ent;
      return { i: i, nm: nm, pedido: pedido, e: e, monto: monto, estado: estado, completos: completos, aMano: aMano };
    }).filter(Boolean);
    $('entResumen').innerHTML = (de.c ? '' : '⚠️ La OC de este proveedor todavía no está en la base: se ve el pedido, pero no hay facturas para comparar. ') +
      '<strong>' + tot.inst + '</strong> instituciones · ✅ ' + tot.ok + ' entregadas · 🟠 ' + tot.parc + ' parciales · ⏳ ' + tot.pend + ' sin entregar' +
      (tot.monto ? ' · ' + plata(tot.entregado) + ' de ' + plata(tot.monto) : '') +
      (tot.mano ? ' · 📝 ' + tot.mano + ' con entregas marcadas a mano (sin factura)' : '');
    var pill = { ok: '<span class="pill verde">✅ Entregada</span>', parc: '<span class="pill naranja">🟠 Parcial</span>', pend: '<span class="pill sin">⏳ Sin entregar</span>' };
    $('entLista').innerHTML = filas.filter(function (f) { return (!q || normal(f.nm).indexOf(q) >= 0) && (!fe || f.estado === fe); }).map(function (f) {
      var facts = Object.keys(f.e.facturas), meses = Object.keys(f.e.meses).filter(Boolean);
      var editando = entEditando === f.i;
      return '<details class="item ent-item" data-ent-inst="' + f.i + '"' + (entAbiertas[f.i] || editando ? ' open' : '') + '><summary><div class="ent-cab"><strong>' + esc(f.nm) + '</strong>' +
        '<span class="sub">' + f.pedido.length + (f.pedido.length === 1 ? ' renglón' : ' renglones') + (f.monto ? ' · ' + plata(f.monto) : '') +
        (facts.length ? ' · Factura' + (facts.length > 1 ? 's ' : ' ') + esc(facts.join(', ')) + (meses.length ? ' (' + esc(meses.join(', ')) + ')' : '') : '') + '</span></div>' +
        (f.aMano ? '<span class="pill azul" title="Tiene entregas marcadas a mano que todavía no están facturadas">📝</span> ' : '') + pill[f.estado] + '</summary><div class="cuerpo">' +
        '<div class="ent-acciones">' + (editando
          ? '<span class="sub">Poné lo que se entregó con el remito (lo que ya está facturado no hace falta).</span><button type="button" class="btn btn-secondary btn-sm" data-ent-todo="' + f.i + '">Todo lo que falta</button>'
          : '<button type="button" class="btn btn-secondary btn-sm" data-ent-marcar="' + f.i + '" title="Para entregas con remito que todavía no tienen factura">📝 Marcar entrega</button>') + '</div>' +
        '<div class="tabla-caja"><table class="tabla-chica"><thead><tr><th>Rengl.</th><th>Detalle</th><th class="num">Pidió</th><th class="num">Entregado</th><th class="num">Falta</th>' + (editando ? '<th class="num">Entregó ahora</th>' : '') + '</tr></thead><tbody>' +
        f.pedido.map(function (r) {
          var pe = r.cant[f.i], x = entregadoDe(f.e, r), fa = x.ent, falta = Math.max(0, pe - fa);
          var celdaEnt = !fa ? '—' : (x.ma > x.fa ? '<span title="' + esc(numero(x.ma) + ' marcado a mano' + (x.fa ? ', ' + numero(x.fa) + ' facturado' : ', sin factura todavía')) + '">📝 ' + numero(fa) + '</span>' : numero(fa));
          var colores = (r.colores || []).filter(function (x) { return x.cant[f.i]; });
          return '<tr' + (falta ? '' : ' class="ok-fila"') + '><td>' + esc(r.ren) + (r.pliego && String(r.pliego) !== String(r.ren) ? ' <span class="sub">(pliego ' + esc(r.pliego) + ')</span>' : '') + '</td>' +
            '<td>' + esc(r.detalle) + (colores.length ? '<div class="sub">🎨 ' + colores.map(function (x) { return esc(x.detalle.replace(/\s+/g, ' ').trim()) + ': ' + numero(x.cant[f.i]); }).join(' · ') + '</div>' : '') + '</td>' +
            '<td class="num">' + numero(pe) + '</td><td class="num">' + celdaEnt + '</td><td class="num">' + (falta ? '<strong>' + numero(falta) + '</strong>' : '✓') + '</td>' +
            (editando ? '<td class="num"><input class="ent-cant" inputmode="decimal" data-ent-ren="' + esc(clavePliego(r)) + '" data-falta="' + falta + '" placeholder="0" aria-label="Entregó ahora, renglón ' + esc(r.ren) + '"></td>' : '') + '</tr>';
        }).join('') + '</tbody></table></div>' +
        (editando ? '<div class="ent-guardar"><input id="entNota" placeholder="N° de remito o nota (opcional)" aria-label="Remito o nota">' +
          '<button type="button" class="btn btn-primary btn-sm" data-ent-guardar="' + f.i + '">Guardar entrega</button><button type="button" class="btn btn-secondary btn-sm" data-ent-cancelar="1">Cancelar</button></div>' : '') +
        ((f.e.marcas || []).length ? '<div class="ent-marcas"><div class="sub"><strong>📝 Marcado a mano</strong> (cuenta como entregado hasta que llega la factura):</div>' + gruposMarcas(f.e.marcas).map(function (g) {
          var det = g.items.map(function (m) { var r = f.pedido.filter(function (x) { return clavePliego(x) === claveRen(m.ren); })[0]; return 'renglón ' + (r ? r.ren : m.ren) + ': ' + numero(m.cant); });
          return '<div class="ent-marca"><span title="' + esc(det.join(' · ')) + '">' + esc(g.fecha || 's/f') + (g.nota ? ' · <strong>' + esc(g.nota) + '</strong>' : '') + ' · ' + g.items.length + (g.items.length === 1 ? ' renglón' : ' renglones') +
            (g.items.length <= 4 ? ' (' + esc(det.join(' · ')) + ')' : '') + (g.usuario ? ' <span class="sub">· ' + esc(g.usuario) + '</span>' : '') + '</span>' +
            '<button type="button" class="btn-x" data-ent-borrar="' + g.items.map(function (m) { return m.fila; }).join(',') + '" data-inst="' + f.i + '" title="Borrar esta entrega marcada">🗑</button></div>';
        }).join('') + '</div>' : '') +
        '</div></details>';
    }).join('') || '<div class="vacio">No hay instituciones con ese filtro.</div>';
  }

  function pintarFicha() {
    var c = S.contrato;
    pintarPedidoCaja();
    var cls = claseBarra(c);
    $('infoContrato').innerHTML = '<div class="ficha">' +
      '<div class="dato"><span>Contrato</span><strong>' + esc(nombre(c.servicio)) + '</strong></div>' +
      '<div class="dato"><span>Proveedor</span><span>' + esc(c.proveedor) + '</span></div>' +
      '<div class="dato"><span>SUM / OC</span><span>' + esc(c.sum) + ' / ' + esc(c.oc) + ' (' + esc(c.anio) + ')</span></div>' +
      '<div class="dato"><span>Total / facturado</span><span>' + plataCorta(c.total) + ' / ' + plataCorta(c.ejecutado) + '</span></div>' +
      '<div class="dato"><span>' + (c.disponible >= 0 ? 'Disponible' : 'Por encima del total') + '</span><span>' + plataCorta(Math.abs(c.disponible)) + '</span></div>' +
      '<div class="dato" style="flex:1;min-width:140px"><span>Facturado ' + pct(c.pct) + '</span><div class="barra ' + cls + '"><i style="width:' + Math.min(100, c.pct * 100) + '%"></i></div></div>' +
      '<button type="button" class="btn btn-secondary btn-sm" data-cambiar="1">🔄 Cambiar contrato</button>' +
      '</div>' + (c.estado === 'pasado' ? '<div class="aviso rojo" style="margin-bottom:.75rem">❌ Este contrato ya está pasado del 100%: lo facturado supera el total.</div>'
        : (c.estado === 'flexible' ? '<div class="aviso" style="margin-bottom:.75rem">🔄 Contrato con límite flexible: puede pasar del total, así que podés cargar normalmente.</div>' : ''));
  }

  function normCodigo(t) {
    return String(t == null ? '' : t).trim().replace(/^'/, '').replace(/[,\-\s]+/g, '.').split('.')
      .filter(function (x) { return x !== ''; }).map(function (x) { return x.replace(/^0+(?=\d)/, ''); }).join('.').toLowerCase();
  }
  function itemPorCodigo(txt) {
    var n = normCodigo(txt);
    if (!n || !S.contrato) return null;
    return codigosContrato(S.contrato).filter(function (it) { return normCodigo(it.item) === n; })[0] || null;
  }

  function datoRen(ren) {
    var c = S.contrato;
    if (c.tipo === 'u') return c.renglones.filter(function (r) { return r.renglon === ren; })[0];
    return c.items.filter(function (r) { return r.item === ren; })[0];
  }

  // Agrega un ítem y deja el cursor en la cantidad; la escuela se repite de la línea anterior
  function agregarItem(codigo) {
    // el código llega como texto (del botón): se usa el valor tal cual está en el contrato (el renglón puede ser número)
    var real = itemPorCodigo(codigo); if (real) codigo = real.item;
    var enLista = S.verTodos, caja = $('resultadosItem'), scroll = caja.scrollTop;
    avisarRepetidas();
    var previas = S.lineas.filter(function (l) { return l.clase === 'normal'; });
    var escuela = previas.length ? previas[previas.length - 1].escuela : '';
    S.lineas.push({ clase: 'normal', ren: codigo, unidades: S.contrato.tipo === 'u' ? '' : '1', escuela: escuela });
    pintarLineas();
    guardarBorrador();
    // Con la lista completa abierta se pueden tocar varios seguidos: la lista queda abierta y marcada
    if (enLista) { S.verTodos = false; verTodos(); caja.scrollTop = scroll; return; }
    $('buscarItem').value = ''; $('resultadosItem').innerHTML = '';
    var ins = document.querySelectorAll('#tablaLineas [data-campo="unidades"]');
    if (ins.length) { ins[ins.length - 1].focus(); ins[ins.length - 1].select(); }
  }

  // ---------------------------------------------------------- líneas repetidas
  // Repetida = mismo renglón/ítem, misma cantidad y misma escuela/destino que otra línea de la factura
  function claveLinea(l) {
    if (l.clase !== 'normal' || !(leerNum(l.unidades) > 0)) return '';
    return normCodigo(l.ren) + '|' + leerNum(l.unidades) + '|' + normal(l.escuela);
  }
  function gruposRepetidos() {
    var g = {};
    S.lineas.forEach(function (l, i) { var k = claveLinea(l); if (k) (g[k] = g[k] || []).push(i); });
    return Object.keys(g).filter(function (k) { return g[k].length > 1; }).map(function (k) { return { clave: k, indices: g[k] }; });
  }
  function textoLinea(l) {
    var r = datoRen(l.ren) || {};
    return esc(l.ren) + ' ' + esc(r.detalle || '') + ' · ' + numero(leerNum(l.unidades)) + ' · ' + esc(l.escuela || (S.contrato.tipo === 'u' ? $('fObs').value || 'sin destino' : 'sin escuela'));
  }
  // Muestra el aviso al costado solo para repeticiones nuevas (no repite el mismo aviso a cada tecla)
  function avisarRepetidas() {
    if (!S.contrato) return;
    var grupos = gruposRepetidos(), ahora = {};
    grupos.forEach(function (g) {
      ahora[g.clave] = true;
      if (S.repAvisadas && S.repAvisadas[g.clave]) return;
      var l = S.lineas[g.indices[0]];
      avisoLado({
        clave: 'rep-' + g.clave, tipo: 'error', segundos: 12,
        titulo: '⚠️ Línea repetida',
        texto: '<strong>' + textoLinea(l) + '</strong> está cargada ' + g.indices.length + ' veces. Si es a propósito, dejala y marcá la confirmación antes de guardar.',
        botones: [{ texto: '🗑️ Quitar repetida', clase: 'btn-primary', accion: function () { quitarRepetida(g.clave); } }]
      });
    });
    S.repAvisadas = ahora;
  }
  function quitarRepetida(clave) {
    var g = gruposRepetidos().filter(function (x) { return x.clave === clave; })[0];
    if (!g) { toast('Esa línea ya no está repetida'); return; }
    S.lineas.splice(g.indices[g.indices.length - 1], 1);
    pintarLineas();
    toast('🗑️ Se quitó la línea repetida', 'ok');
  }

  function pintarLineas() {
    var c = S.contrato, esU = c.tipo === 'u';
    // NUEVO 1.19.0: en Noe cada línea puede tener su propio remito (facturas con un remito por escuela)
    var conRem = remitoPorLinea(), remGen = $('fRemito').value.trim();
    var thRem = conRem ? '<th style="width:110px" title="Solo si esta línea tiene otro remito que el de la factura">Remito</th>' : '';
    var cab = esU
      ? '<tr><th>Rengl.</th><th>Detalle</th><th class="num">Quedan</th><th class="num">Precio</th><th class="num" style="width:120px">Cantidad</th><th style="width:210px">' + lblDestino() + '</th><th style="width:' + (conRem ? 160 : 190) + 'px">Observación</th>' + thRem + '<th class="num">Subtotal</th><th></th></tr>'
      : '<tr><th>Ítem</th><th>Detalle</th><th class="num">Precio</th><th class="num" style="width:110px">Cantidad</th><th style="width:170px">Escuela</th><th style="width:' + (conRem ? 160 : 190) + 'px">Observación</th>' + thRem + '<th class="num">Subtotal</th><th></th></tr>';
    var filas = S.lineas.map(function (l, i) {
      if (l.clase === 'ajuste') {
        var opciones = (esU ? c.renglones.map(function (r) { return [r.renglon, r.detalle]; }) : c.items.map(function (r) { return [r.item, r.detalle]; }))
          .map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === l.ren ? ' selected' : '') + '>' + esc(o[0]) + ' · ' + esc(o[1].slice(0, 50)) + '</option>'; }).join('');
        return '<tr class="linea-ajuste" data-i="' + i + '"><td colspan="' + (esU ? 4 : 3) + '"><label>Ajuste en $ sobre</label><select data-campo="ren" aria-label="Renglón del ajuste">' + opciones + '</select></td>' +
          '<td><input class="num" data-campo="ajuste" inputmode="decimal" placeholder="$" value="' + esc(l.ajuste) + '" aria-label="Monto del ajuste"></td>' +
          '<td><input data-campo="escuela" value="' + esc(l.escuela) + '" placeholder="Ej: Redeterminación" aria-label="Detalle del ajuste"></td><td></td>' + (conRem ? '<td></td>' : '') +
          '<td class="num" data-sub="' + i + '"></td><td><button type="button" class="btn-x" data-quitar="' + i + '" aria-label="Quitar">✕</button></td></tr>';
      }
      var r = datoRen(l.ren) || {};
      var repetido = S.lineas.filter(function (x) { return x.clase === 'normal' && x.ren === l.ren; }).length > 1;
      var boton = esU && conBuscador(c)
        ? '<span class="nw"><button type="button" class="btn-x" data-otra="' + i + '" title="Otra línea de este renglón (otro destino)" aria-label="Agregar otro destino">＋</button><button type="button" class="btn-x" data-quitar="' + i + '" aria-label="Quitar esta línea">✕</button></span>'
        : esU
        ? (repetido ? '<button type="button" class="btn-x" data-quitar="' + i + '" aria-label="Quitar esta línea">✕</button>' : '<button type="button" class="btn-x" data-otra="' + i + '" title="Otra línea de este renglón (otra escuela)" aria-label="Agregar otra escuela">＋</button>')
        : '<button type="button" class="btn-x" data-quitar="' + i + '" aria-label="Quitar">✕</button>';
      return '<tr data-i="' + i + '"' + (!esU && !datoRen(l.ren) ? ' class="excede"' : '') + '>' +
        (esU ? '<td>' + esc(l.ren) + '</td>' : '<td><input class="cod" data-campo="codigo" value="' + esc(l.ren) + '" aria-label="N° de ítem" autocomplete="off"></td>') +
        '<td class="det">' + esc(r.detalle || '¿?') + '</td>' +
        (esU ? '<td class="num" data-quedan="' + i + '">' + numero(r.restantes) + '</td>' : '') +
        '<td class="num">' + plata(r.precio) + '</td>' +
        '<td><input class="num" data-campo="unidades" inputmode="decimal" value="' + esc(l.unidades) + '" aria-label="Cantidad"></td>' +
        '<td><div class="con-boton">' + campoDestino('campo', l.escuela, esU ? (esNoe() ? 'Escribí o tocá 🏫' : 'Usa el mes') : 'Ej: EP 27 o EP 5, JI 903', esU ? lblDestino() : 'Escuela') +
          '<button type="button" class="btn-esc" data-armar="' + i + '" title="Elegir instituciones de la lista" aria-label="Elegir instituciones">🏫</button></div></td>' +
        '<td><input data-campo="obs" value="' + esc(l.obs || '') + '" placeholder="Opcional" aria-label="Observación de esta línea" autocomplete="off"></td>' +
        (conRem ? '<td><input data-campo="remito" class="remito-linea" value="' + esc(l.remito || '') + '" placeholder="' + esc(remGen ? '= ' + remGen : 'Opcional') + '" aria-label="Remito de esta línea" autocomplete="off"></td>' : '') +
        '<td class="num" data-sub="' + i + '"></td><td>' + boton + '</td></tr>';
    }).join('');
    if (!S.lineas.length) filas = '<tr><td colspan="' + (conRem ? 10 : 9) + '" class="vacio">' + (esU ? 'Escribí el N° de renglón arriba y apretá Enter, buscalo por el detalle o tocá 📋 Ver todos.' : 'Escribí el N° de ítem arriba (ej: 02.08) y apretá Enter, o buscalo por el detalle.') + '</td></tr>';
    $('tablaLineas').innerHTML = '<thead>' + cab + '</thead><tbody>' + filas + '</tbody>';
    recalcular();
  }

  function remitoPorLinea() { return esNoe(); }
  // Remito de una línea, solo si es distinto del de la factura
  function remitoPropio(l) {
    var r = String(l.remito || '').trim();
    return r && r.replace(/^'/, '') !== $('fRemito').value.trim() ? r : '';
  }
  function subtotal(l) {
    if (l.clase === 'ajuste') return leerNum(l.ajuste);
    var r = datoRen(l.ren);
    return r ? leerNum(l.unidades) * r.precio : 0;
  }

  function recalcular() {
    var total = 0;
    S.lineas.forEach(function (l, i) {
      var s = subtotal(l); total += s;
      var td = document.querySelector('[data-sub="' + i + '"]');
      if (td) td.textContent = s ? plata(s) : '';
    });
    $('totalCarga').textContent = plata(total);
    pintarAvisos();
  }

  function calcularAvisos() {
    var c = S.contrato, esU = c.tipo === 'u';
    var bloqueos = [], avisos = [], excedidos = {};
    var fact = $('fFactura').value.trim(), obs = $('fObs').value.trim();
    var conDatos = S.lineas.filter(function (l) { return l.clase === 'ajuste' ? leerNum(l.ajuste) !== 0 : leerNum(l.unidades) > 0; });
    if (!fact) bloqueos.push('Falta el N° de factura.');
    if (D && D.scriptViejo && S.lineas.some(function (l) { return l.clase !== 'ajuste' && String(l.obs || '').trim(); }))
      bloqueos.push('Para guardar observaciones por línea hay que actualizar el Apps Script de la planilla (versión ' + window.CONFIG.VERSION_SCRIPT_MINIMA + '). Mientras tanto, usá la observación general de arriba.');
    if (!conDatos.length) bloqueos.push('Cargá al menos una cantidad.');
    // NUEVO 1.17.0: una cantidad negativa ya no se descarta en silencio al guardar
    S.lineas.forEach(function (l) {
      if (l.clase === 'normal' && leerNum(l.unidades) < 0) bloqueos.push('Hay una cantidad negativa (' + (c.tipo === 'u' ? 'renglón ' : 'ítem ') + l.ren + '): para descontar usá "Ajuste en $".');
    });
    if (!$('fFecha').value) bloqueos.push('Falta la fecha.');
    if (!esU) S.lineas.forEach(function (l) {
      if (l.clase === 'normal' && !datoRen(l.ren)) bloqueos.push('El ítem "' + l.ren + '" no existe en este contrato.');
    });

    // ---------- NUEVO 1.19.0: controles de cosas que no tienen sentido
    var total = S.lineas.reduce(function (t, l) { return t + subtotal(l); }, 0);
    if (conDatos.length && total <= 0) bloqueos.push('El total de la factura da ' + plata(total) + ': revisá las cantidades y los ajustes.');
    if (S.pdf && S.pdf.error) bloqueos.push('El PDF no se pudo subir: tocá "Probar otra vez" o "Quitar".');
    var conRemPropio = S.lineas.filter(function (l) { return l.clase === 'normal' && leerNum(l.unidades) > 0 && remitoPropio(l); });
    if (conRemPropio.length && D && D.version && Datos.compararVersion(D.version, '1.9.3') < 0)
      bloqueos.push('Para guardar un remito distinto en cada línea hay que actualizar el Apps Script de la planilla (versión 1.9.3). Mientras tanto, cargá esas líneas en facturas separadas o dejá un solo remito.');
    var fFecha = $('fFecha').value;
    if (fFecha) {
      var hoy = hoyISO(), anioF = +fFecha.slice(0, 4), anioC = +c.anio || 0;
      if (fFecha > hoy) avisos.push('⚠️ La fecha de la factura (' + fechaTxt(fFecha) + ') es posterior a hoy. ¿Está bien el día y el año?');
      else if (anioC && (anioF < anioC || anioF > anioC + 1)) avisos.push('⚠️ La fecha es del ' + anioF + ' y el contrato es del ' + anioC + '. ¿Está bien el año?');
      else if (fFecha < (new Date().getFullYear() - 1) + '-01-01') avisos.push('⚠️ La fecha (' + fechaTxt(fFecha) + ') es de hace más de un año. ¿Está bien el año?');
    }
    var sinPrecio = {};
    S.lineas.forEach(function (l) { var r = datoRen(l.ren); if (l.clase === 'normal' && leerNum(l.unidades) > 0 && r && !(r.precio > 0)) sinPrecio[l.ren] = true; });
    if (Object.keys(sinPrecio).length) avisos.push('⚠️ ' + (esU ? 'Renglón' : 'Ítem') + ' sin precio en la base: <strong>' + Object.keys(sinPrecio).map(esc).join(', ') + '</strong>. Esas líneas quedan en $ 0: revisá la base del contrato.');
    if (esNoe()) {
      var sinDest = S.lineas.filter(function (l) { return l.clase === 'normal' && leerNum(l.unidades) > 0 && !String(l.escuela || '').trim(); });
      if (sinDest.length && !obs) avisos.push('⚠️ Hay ' + (sinDest.length === 1 ? 'una línea' : sinDest.length + ' líneas') + ' sin ' + (esU ? 'destinatario' : 'escuela') + ' (' + sinDest.map(function (l) { return l.ren; }).map(esc).join(', ') + '). ' + (esU ? 'Completalo' : 'Completala') + ' para saber a dónde fue.');
      if (fact && !/^\d{1,5}\s*-\s*\d{1,8}$/.test(fact)) avisos.push('⚠️ El N° de factura <strong>' + esc(fact) + '</strong> no tiene la forma de siempre (punto de venta - número, ej: 003-8227). Revisá que esté bien escrito.');
    }
    // Remito ya usado por otra factura del mismo proveedor
    var remitos = {};
    if ($('fRemito').value.trim()) remitos[$('fRemito').value.trim()] = true;
    conRemPropio.forEach(function (l) { remitos[String(l.remito).trim()] = true; });
    Object.keys(remitos).forEach(function (rm) {
      var nr = normFactura(rm), otra = D.facturas.filter(function (f) { return f.proveedor === c.proveedor && f.remito && normFactura(f.remito) === nr && (!fact || normFactura(f.factura) !== normFactura(fact)); })[0];
      if (otra) avisos.push('⚠️ El remito <strong>' + esc(rm) + '</strong> ya figura en la factura ' + esc(String(otra.factura).replace(/^'/, '')) + ' (' + fechaTxt(otra.fecha) + ') de este proveedor. ¿No es la misma entrega?');
    });

    var avPed = avisoPedido(c, obs); if (avPed) avisos.push(avPed);

    // Líneas repetidas
    gruposRepetidos().forEach(function (g) {
      avisos.push('⚠️ Línea repetida ' + g.indices.length + ' veces: <strong>' + textoLinea(S.lineas[g.indices[0]]) + '</strong>. Quitala o confirmá que es a propósito.');
    });

    // Cantidad mayor a lo que queda
    if (esU) {
      var porRen = {};
      S.lineas.forEach(function (l) { if (l.clase === 'normal') porRen[l.ren] = (porRen[l.ren] || 0) + leerNum(l.unidades); });
      Object.keys(porRen).forEach(function (ren) {
        var r = datoRen(ren);
        if (r && porRen[ren] > 0 && porRen[ren] > r.restantes) {
          excedidos[ren] = true;
          avisos.push('⚠️ Renglón ' + esc(ren) + ': estás facturando ' + numero(porRen[ren]) + ' y ' + (r.restantes > 0 ? 'quedan ' + numero(r.restantes) : 'no queda nada (' + numero(r.restantes) + ')') + '.');
        }
      });
    }

    // Factura ya cargada (en la planilla o esperando en la cola)
    if (fact) {
      var nf = normFactura(fact);
      var previas = D.facturas.filter(function (f) { return f.proveedor === c.proveedor && normFactura(f.factura) === nf; });
      if (previas.length) avisos.push('❌ La factura <strong>' + esc(fact) + '</strong> de este proveedor ya está cargada (' + previas.length + ' línea' + (previas.length > 1 ? 's' : '') + ', ' + fechaTxt(previas[0].fecha) + ').');
      var enCola = Datos.pendientes().filter(function (p) { return normFactura(p.cabecera.factura) === nf && p.proveedor === c.proveedor; });
      if (enCola.length) avisos.push('❌ Esa factura ya está en la cola para guardarse.');
    }

    // Mismo mes / mismas cantidades que otra factura del contrato
    if (esU && obs) {
      // CAMBIO 1.17.0: misma OC y mismo SUM (y mismo año si la fila lo trae): las OC se repiten entre años
      var mismoMes = D.facturas.filter(function (f) { return f.tipo === 'u' && f.oc === c.oc && (!f.sum || f.sum === c.sum) && (!f.anio || f.anio === c.anio) && normal(f.escuela) === normal(obs); });
      if (mismoMes.length) {
        var nums = {}; mismoMes.forEach(function (f) { nums[f.factura || '(sin N°)'] = true; });
        if (!esNoe()) avisos.push('⚠️ Ya hay facturas de "' + esc(obs) + '" en este contrato: ' + Object.keys(nums).map(esc).join(', ') + '.');
        var iguales = conDatos.length && conDatos.every(function (l) {
          return l.clase === 'normal' && mismoMes.some(function (f) { return f.renglon === l.ren && f.unidades === leerNum(l.unidades); });
        });
        if (iguales) avisos.push('❌ Las cantidades son <strong>idénticas</strong> a otra factura del mismo mes. ¿No es la misma?');
      }
    }
    return { bloqueos: bloqueos, avisos: avisos, excedidos: excedidos };
  }

  function pintarAvisos() {
    var a = calcularAvisos();
    S.ultimosAvisos = a;
    var rep = {};
    gruposRepetidos().forEach(function (g) { g.indices.forEach(function (i) { rep[i] = true; }); });
    var E = S.errorCarga;
    document.querySelectorAll('#tablaLineas tbody tr').forEach(function (tr) {
      var i = +tr.dataset.i, l = S.lineas[i];
      tr.classList.toggle('excede', !!(l && l.clase === 'normal' && a.excedidos[l.ren] && leerNum(l.unidades) > 0));
      tr.classList.toggle('repetida', !!rep[i]);
      tr.classList.toggle('con-error', !!(E && E.indice === i) || !!(l && l.clase === 'normal' && leerNum(l.unidades) < 0));
    });
    $('fFactura').classList.toggle('con-error', !!(E && E.campo === 'factura') || !!(S.intentoGuardar && !$('fFactura').value.trim()));
    $('fFecha').classList.toggle('con-error', !!(E && E.campo === 'fecha') || !!(S.intentoGuardar && !$('fFecha').value));
    var html = (E ? '<div class="aviso rojo">' + (E.tipo === 'dato'
        ? '❌ <strong>La planilla no aceptó esta factura:</strong> ' + esc(E.mensaje) + (E.indice != null ? ' La línea está marcada en rojo.' : '') + ' Corregilo y volvé a guardar.'
        : '⚠️ <strong>La factura no se guardó, pero no es un error de lo que cargaste:</strong> ' + esc(explicarError(E.mensaje)) + ' Podés volver a guardarla tal cual.') + '</div>' : '') +
      a.bloqueos.filter(function (t) { return !/^(Falta el N° de factura|Falta la fecha|Cargá al menos una cantidad)/.test(t); })
      .map(function (t) { return '<div class="aviso rojo">❌ ' + esc(t) + (t.indexOf('El ítem') === 0 ? ' Corregí el número o quitá la línea.' : '') + '</div>'; }).join('') +
      a.avisos.map(function (t) { return '<div class="aviso ' + (t.indexOf('❌') === 0 ? 'rojo' : 'naranja') + '">' + t + '</div>'; }).join('');
    $('avisosCarga').innerHTML = html;
    $('confirmarCaja').hidden = !a.avisos.length;
    if (!a.avisos.length) $('chkConfirmar').checked = false;
    var listo = !a.bloqueos.length && (!a.avisos.length || $('chkConfirmar').checked);
    // CAMBIO 1.16.0: el botón ya no se desactiva (no se entendía por qué no guardaba). Se ve atenuado
    // y abajo dice qué falta; si se toca igual, avisa y lleva al dato que falta.
    $('btnGuardar').disabled = false;
    $('btnGuardar').classList.toggle('incompleto', !listo);
    var falta = faltantes(a);
    $('faltaTxt').hidden = !falta.length || !S.intentoGuardar;
    $('faltaTxt').innerHTML = falta.length ? '⚠️ Para guardar falta: ' + falta.map(function (x) { return '<strong>' + esc(x) + '</strong>'; }).join(' · ') : '';
    $('btnGuardar').title = falta.length ? 'Falta: ' + falta.join(' · ') : '';
  }

  // Lo que falta para poder guardar, en palabras cortas
  function faltantes(a) {
    var f = [];
    a.bloqueos.forEach(function (t) {
      if (t === 'Falta el N° de factura.') f.push('el N° de factura');
      else if (t === 'Falta la fecha.') f.push('la fecha');
      else if (t === 'Cargá al menos una cantidad.') f.push('al menos una cantidad');
      else if (/^Hay una cantidad negativa/.test(t)) f.push(t.replace(/:.*$/, ''));
      else f.push(t.replace(/\.$/, ''));
    });
    if (!a.bloqueos.length && a.avisos.length && !$('chkConfirmar').checked) f.push('marcar "Revisé los avisos"');
    return f;
  }
  function llevarAlFaltante(a) {
    var t = a.bloqueos.join(' '), el = null;
    var neg = S.lineas.map(function (l) { return l.clase === 'normal' && leerNum(l.unidades) < 0; }).indexOf(true);
    if (/Falta el N° de factura/.test(t)) { el = $('fFactura'); el.classList.add('con-error'); }
    else if (/Falta la fecha/.test(t)) { el = $('fFecha'); el.classList.add('con-error'); }
    else if (neg >= 0) el = document.querySelector('#tablaLineas tr[data-i="' + neg + '"] [data-campo="unidades"]');
    else if (/Cargá al menos una cantidad/.test(t)) el = document.querySelector('#tablaLineas [data-campo="unidades"]') || $('buscarItem');
    else if (!a.bloqueos.length) el = $('chkConfirmar');
    if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); setTimeout(function () { el.focus(); }, 350); }
  }
  function guardar() {
    if (S.pdf && S.pdf.subiendo) { toast('⏳ Esperá a que termine de subir el PDF de la factura', 'error'); return; }
    var a = calcularAvisos();
    var falta = faltantes(a);
    if (falta.length) {
      S.intentoGuardar = true;
      pintarAvisos();
      toast('⚠️ No se puede guardar todavía. Falta: ' + falta.join(', ') + '.', 'error');
      llevarAlFaltante(a);
      return;
    }
    S.intentoGuardar = false;
    var c = S.contrato;
    var mapa = [];   // posición de cada línea enviada dentro del formulario (para marcar la que falle)
    var lineas = S.lineas.filter(function (l, i) { var ok = l.clase === 'ajuste' ? leerNum(l.ajuste) !== 0 : leerNum(l.unidades) > 0; if (ok) mapa.push(i); return ok; })
      .map(function (l) {
        return { oc: c.oc, renglon: l.ren, unidades: l.clase === 'ajuste' ? 0 : leerNum(l.unidades),
                 ajuste: l.clase === 'ajuste' ? leerNum(l.ajuste) : 0, escuela: String(l.escuela || '').trim(),
                 obs: l.clase === 'ajuste' ? '' : String(l.obs || '').trim(), remito: l.clase === 'ajuste' ? '' : remitoPropio(l) };
      });
    var pedido = {
      tipo: c.tipo, usuario: usuario(), proveedor: c.proveedor, contrato: c.servicio,
      cabecera: { fecha: $('fFecha').value, factura: $('fFactura').value.trim(), remito: $('fRemito').value.trim(), obs: $('fObs').value.trim(),
                  pdf: S.pdf && S.pdf.url ? S.pdf.url : '', pdfNombre: S.pdf && S.pdf.url ? S.pdf.nombre : '' },
      lineas: lineas,
      // Copia del formulario: si la planilla rechaza la factura, se vuelve a cargar tal cual para corregirla
      formulario: { clave: c.clave, lineas: JSON.parse(JSON.stringify(S.lineas)), mapa: mapa,
                    fecha: $('fFecha').value, factura: $('fFactura').value, remito: $('fRemito').value, obs: $('fObs').value }
    };
    S.errorCarga = null;
    Datos.encolar(pedido);
    agregarProvisorias(pedido);
    toast('⏳ Guardando la factura ' + pedido.cabecera.factura + '…');
    limpiar(true);
    guardarBorradorYa();
    pintarCola();
  }

  // ---------------------------------------------------------- facturas "en camino"
  // Apenas se toca Guardar, la factura aparece en Facturas (marcada "guardando…"), sin esperar
  // a que se vuelva a leer toda la planilla. Cuando llega la lectura nueva, se reemplaza sola.
  function unirObs(general, propia) {
    var a = String(general || '').trim(), b = String(propia || '').trim();
    if (!b || b === a) return a;
    return a ? a + ' · ' + b : b;
  }
  function agregarProvisorias(p) {
    var c = S.contrato; if (!c || !D) return;
    var esU = p.tipo === 'u', cab = p.cabecera;
    var filas = p.lineas.map(function (l) {
      var r = datoRen(l.renglon) || {}, precio = r.precio || 0;
      return { tipo: p.tipo, fila: 1e6, fecha: cab.fecha, servicio: c.servicio, detalle: r.detalle || '', proveedor: c.proveedor,
        sum: c.sum, oc: c.oc, renglon: l.renglon, unidades: l.unidades, precio: precio, ajuste: l.ajuste || 0,
        monto: l.unidades * precio + (l.ajuste || 0), factura: cab.factura, remito: l.remito || cab.remito,
        escuela: esU ? unirObs(l.escuela || cab.obs, l.obs) : l.escuela, obs: esU ? '' : unirObs(cab.obs, l.obs),
        idEnvio: p.idEnvio, usuario: p.usuario, revisar: '', provisoria: true };
    });
    S.provisorias = (S.provisorias || []).concat(filas);
    D.facturas = D.facturas.concat(filas);
    $('cuentaFacturas').textContent = agruparFacturas(D.facturas).length;
    pintarFacturas();
  }
  // Deja solo las que siguen en camino: en la cola, o guardadas pero todavía no leídas de la planilla
  function ordenarProvisorias(recienLeido) {
    if (!S.provisorias || !S.provisorias.length || !D) return;
    var enCola = {};
    Datos.pendientes().forEach(function (x) { enCola[x.idEnvio] = true; });
    var enPlanilla = {};
    D.facturas.forEach(function (f) { if (!f.provisoria && f.idEnvio) enPlanilla[f.idEnvio] = true; });
    S.provisorias = S.provisorias.filter(function (f) {
      if (enPlanilla[f.idEnvio]) return false;
      return enCola[f.idEnvio] || (!recienLeido && S.guardadas && S.guardadas[f.idEnvio]);
    });
    D.facturas = D.facturas.filter(function (f) { return !f.provisoria; }).concat(S.provisorias);
  }

  function limpiar(mantenerContrato) {
    S.intentoGuardar = false;
    $('fFactura').value = ''; $('fRemito').value = '';
    S.pdf = null; pintarPdf();
    S.errorCarga = null; S.repAvisadas = {};
    $('chkConfirmar').checked = false;
    if (mantenerContrato && S.contrato) { elegirContrato(S.contrato.clave); return; }
    cambiarContrato();
  }

  function cambiarContrato() {
    S.contrato = null; S.lineas = []; S.errorCarga = null; S.repAvisadas = {};
    S.pdf = null; pintarPdf();
    guardarBorradorYa();
    $('formFactura').hidden = true; $('infoContrato').innerHTML = '';
    pintarSelectorContrato();
    $('buscarContrato').focus();
  }

  function resultadosItem() {
    var crudo = $('buscarItem').value, q = normal(crudo), c = S.contrato;
    if (!q || !c) return [];
    var nq = normCodigo(crudo), esCodigo = /^[\d.,\-\s]+$/.test(crudo.trim());
    var exactos = [], empiezan = [], texto = [];
    codigosContrato(c).forEach(function (it) {
      var nc = normCodigo(it.item);
      if (nc === nq) exactos.push(it);
      else if (esCodigo && nc.indexOf(nq) === 0) empiezan.push(it);
      else if (!esCodigo && normal(it.detalle).indexOf(q) >= 0) texto.push(it);
    });
    return { exactos: exactos, lista: exactos.concat(empiezan, texto).slice(0, 30) };
  }

  function buscarItems() {
    var r = resultadosItem();
    if (!r.lista) { if (!S.verTodos) $('resultadosItem').innerHTML = ''; return; }
    cerrarTodos();
    $('resultadosItem').innerHTML = r.lista.map(function (it) {
      return botonCodigo(it, r.exactos.indexOf(it) >= 0);
    }).join('') || '<div class="vacio">No encontré ese ' + (S.contrato.tipo === 'u' ? 'renglón' : 'ítem') + ' en este contrato.</div>';
  }
  function botonCodigo(it, exacto) {
    var yaEsta = S.lineas.some(function (l) { return l.clase === 'normal' && normCodigo(l.ren) === normCodigo(it.item); });
    return '<button type="button" data-item="' + esc(it.item) + '" class="' + (exacto ? 'exacto' : '') + (yaEsta ? ' ya-esta' : '') + '"><b>' + esc(it.item) + '</b>' + esc(it.detalle) + ' · ' + plata(it.precio) +
      (it.restantes != null ? ' · quedan ' + numero(it.restantes) : '') + (yaEsta ? ' <span class="pill verde">✓ cargado</span>' : '') +
      (exacto ? ' <span class="tecla">Enter ↵</span>' : '') + '</button>';
  }
  // "📋 Ver todos": la lista completa del contrato para elegir sin escribir
  function verTodos() {
    if (S.verTodos) { cerrarTodos(); $('resultadosItem').innerHTML = ''; return; }
    var lista = codigosContrato(S.contrato);
    $('buscarItem').value = '';
    S.verTodos = true;
    $('btnVerTodos').setAttribute('aria-expanded', 'true'); $('btnVerTodos').textContent = '✕ Cerrar lista';
    $('resultadosItem').classList.add('todos');
    $('resultadosItem').innerHTML = '<div class="sub">' + lista.length + ' ' + (S.contrato.tipo === 'u' ? 'renglones' : 'ítems') + ' · tocá los que se facturan</div>' +
      lista.map(function (it) { return botonCodigo(it, false); }).join('');
  }
  function cerrarTodos() {
    if (!S.verTodos) return;
    S.verTodos = false;
    $('btnVerTodos').setAttribute('aria-expanded', 'false'); $('btnVerTodos').textContent = '📋 Ver todos';
    $('resultadosItem').classList.remove('todos');
  }

  // ---------------------------------------------------------- cuando la planilla rechaza una factura
  // Traduce los errores de Google que no son de la carga a algo entendible
  function explicarError(t) {
    t = String(t || '');
    if (/formato de n[uú]mero|number format|columna con texto/i.test(t)) return 'Google no dejó darle formato ($ o fecha) a una columna de la planilla.';
    if (/permis|permission|autoriz|access/i.test(t)) return 'La planilla no le dio permiso al script (' + t + '). Avisá a quien administra la planilla.';
    if (/ocupada|lock/i.test(t)) return 'La planilla estaba ocupada guardando otra factura.';
    if (/no encuentro la hoja/i.test(t)) return t + '. Alguien borró o renombró una pestaña.';
    // NUEVO 1.17.0: errores del navegador, en palabras
    if (/failed to fetch|networkerror|load failed|network request failed/i.test(t)) return 'No hay conexión con la planilla: revisá internet. Se vuelve a intentar sola.';
    if (/unexpected token|not valid json|json\.parse|unexpected end of json/i.test(t)) return 'Google contestó con una página en vez de datos: puede que haya que volver a iniciar sesión en Google, o que el script no esté publicado para "Cualquier persona".';
    if (/tard[oó] demasiado/i.test(t)) return 'La planilla tardó demasiado en contestar. Se vuelve a intentar sola.';
    return t;
  }
  function formularioVacio() {
    if (!S.contrato) return true;
    if ($('fFactura').value.trim()) return false;
    return !S.lineas.some(function (l) { return l.clase === 'ajuste' ? leerNum(l.ajuste) !== 0 : leerNum(l.unidades) > 0; });
  }
  // Vuelve a poner en el formulario una factura que no se guardó, con el error marcado
  function recuperar(idEnvio) {
    var p = Datos.pendientes().filter(function (x) { return x.idEnvio === idEnvio; })[0];
    if (!p || !p.formulario) { toast('No tengo la copia de esa factura para volver a cargarla', 'error'); return; }
    var f = p.formulario;
    var c = contratos.filter(function (x) { return x.clave === f.clave; })[0];
    if (!c) { toast('El contrato de esa factura ya no está en la planilla: no la puedo volver a cargar', 'error'); return; }
    Datos.sacar(idEnvio);
    var avisoViejo = document.querySelector('#avisosLado [data-clave="err-' + idEnvio + '"]'); if (avisoViejo) avisoViejo.remove();
    irA('cargar');
    S.contrato = null;
    elegirContrato(c.clave);
    S.lineas = f.lineas;
    $('fFecha').value = f.fecha || hoyISO(); $('fFactura').value = f.factura || ''; $('fRemito').value = f.remito || ''; $('fObs').value = f.obs || '';
    var indice = p.errorLinea != null && f.mapa ? f.mapa[p.errorLinea] : null;
    S.errorCarga = { tipo: p.errorTipo || 'sistema', mensaje: p.error || '', campo: p.errorCampo || '', indice: indice == null ? null : indice };
    S.repAvisadas = {};
    pintarLineas();
    pintarCola();
    $('formFactura').scrollIntoView({ behavior: 'smooth', block: 'start' });
    var foco = S.errorCarga.campo === 'factura' ? $('fFactura')
      : (indice != null ? document.querySelector('#tablaLineas tr[data-i="' + indice + '"] input') : null);
    if (foco) setTimeout(function () { foco.focus(); }, 300);
  }
  function alFallarEnvio(p) {
    var dato = p.errorTipo === 'dato';
    var nf = esc(p.cabecera.factura);
    if (dato && p.formulario && formularioVacio()) {
      recuperar(p.idEnvio);
      avisoLado({ clave: 'err-' + p.idEnvio, tipo: 'error', segundos: 15, titulo: '❌ La factura ' + nf + ' no se guardó',
        texto: esc(p.error) + '. Te la volví a cargar en el formulario con el problema marcado en rojo.' });
      return;
    }
    var botones = [];
    if (!dato) botones.push({ texto: '🔁 Reintentar', clase: 'btn-primary', accion: function () { reintentar(); } });
    if (p.formulario) botones.push({ texto: '✏️ Recuperar para corregir', clase: dato ? 'btn-primary' : 'btn-secondary', accion: function () { recuperar(p.idEnvio); } });
    avisoLado({ clave: 'err-' + p.idEnvio, tipo: 'error', titulo: (dato ? '❌ ' : '⚠️ ') + 'La factura ' + nf + ' no se guardó',
      texto: dato ? esc(p.error) + '. No se perdió nada: tocá "Recuperar" para corregirla.'
                  : 'No es un error de lo que cargaste: ' + esc(explicarError(p.error)) + ' Tus datos están a salvo.' +
                    '<br><small class="detalle-tecnico">Detalle de Google: ' + esc(p.error) + '</small>',
      botones: botones });
  }

  // Reintentar con aviso: el botón gira mientras la planilla contesta y después se ve el resultado
  function reintentar() {
    var n = Datos.pendientes().length;
    if (!n) return;
    S.reintentando = true;
    clearTimeout(S.reintentoReloj);
    // si en 70 s no contestó nada, se libera el botón (la cola sigue intentando sola)
    S.reintentoReloj = setTimeout(function () { if (S.reintentando) { S.reintentando = false; pintarCola(); toast('⏳ La planilla todavía no contestó. Se sigue intentando sola.'); } }, 70000);
    document.querySelectorAll('#avisosLado [data-clave^="err-"]').forEach(function (a) { a.remove(); });
    toastGirando('Reintentando ' + (n > 1 ? 'las ' + n + ' facturas' : 'la factura ' + Datos.pendientes()[0].cabecera.factura) + '…');
    Datos.reintentar();
    pintarCola();
  }
  function finReintento() {
    if (!S.reintentando) return;
    S.reintentando = false;
    clearTimeout(S.reintentoReloj);
    var g = document.querySelector('#toasts .toast-girando'); if (g) g.remove();
  }

  function pintarCola() {
    var p = Datos.pendientes();
    if (!p.length) { $('colaPendiente').innerHTML = ''; return; }
    var conError = p.some(function (x) { return x.error; });
    $('colaPendiente').innerHTML = '<article class="card"><div class="card-header"><div><h2>⏳ Esperando para guardarse</h2><p class="card-subtitle">' +
      (conError ? 'Las que tienen error esperan a que las corrijas o toques Reintentar. Lo cargado no se pierde.' : 'Se reintenta sola. No cierres la página hasta que termine.') + '</p></div></div><div class="card-body">' +
      p.map(function (x) {
        var dato = x.errorTipo === 'dato';
        var txtError = !x.error ? '' : (dato ? '<br>❌ <strong>Error en lo cargado:</strong> ' + esc(x.error)
          : (x.pausado ? '<br>⚠️ <strong>No es un error de lo que cargaste:</strong> ' + esc(explicarError(x.error))
            : (S.reintentando ? '<br>🔄 Preguntándole a la planilla…' : '<br>⏳ ' + esc(explicarError(x.error)))));
        return '<div class="aviso ' + (x.error ? 'rojo' : '') + '" style="margin-bottom:.4rem;display:flex;justify-content:space-between;gap:.5rem;flex-wrap:wrap;align-items:center">' +
          '<span>Factura <strong>' + esc(x.cabecera.factura) + '</strong> · ' + esc(nombre(x.contrato)) + ' · ' + x.lineas.length + ' línea(s)' + txtError + '</span>' +
          '<span class="botones">' +
          (dato ? '' : (S.reintentando && x.pausado !== true && x.error
            ? '<button type="button" class="btn btn-secondary btn-sm" disabled><span class="girando" aria-hidden="true"></span> Reintentando…</button>'
            : '<button type="button" class="btn btn-secondary btn-sm" data-reintentar="1">🔁 Reintentar</button>')) +
          (x.error && x.formulario ? '<button type="button" class="btn ' + (dato ? 'btn-primary' : 'btn-secondary') + ' btn-sm" data-recuperar="' + esc(x.idEnvio) + '">✏️ Recuperar para corregir</button>' : '') +
          '<button type="button" class="btn btn-secondary btn-sm" data-descartar="' + esc(x.idEnvio) + '">Descartar</button></span></div>';
      }).join('') + '</div></article>';
  }

  // ============================================================ CONTRATOS
  function llenarFiltros() {
    var anios = {}; contratos.forEach(function (c) { anios[c.anio] = true; });
    var selA = $('filtroAnio'), vA = selA.value;
    selA.innerHTML = '<option value="">Todos los años</option>' + Object.keys(anios).sort().reverse().map(function (a) { return '<option>' + esc(a) + '</option>'; }).join('');
    selA.value = vA;
    var selC = $('filtroFactContrato'), vC = selC.value || (S.filtrosGuardados || {}).contrato || '';
    selC.innerHTML = '<option value="">Todos los contratos</option>' + contratos.slice().sort(function (a, b) { return a.servicio.localeCompare(b.servicio); })
      .map(function (c) { return '<option value="' + esc(c.oc + '|' + c.sum) + '">' + esc(nombre(c.servicio)) + ' · OC ' + esc(c.oc) + ' · ' + esc(c.proveedor) + '</option>'; }).join('');
    selC.value = vC;
    llenarFiltrosFacturas(anios);
  }

  // ---------------------------------------------------------- filtros de facturas
  var CLAVE_FILTROS = 'facturacion-filtros-facturas' + (window.Datos && Datos.planilla !== 'sae' ? '-' + Datos.planilla : '');
  var CAMPOS_FILTRO = [
    { id: 'fProv', k: 'prov', nombre: 'Proveedor' }, { id: 'fEsc', k: 'esc', nombre: 'Escuela' },
    { id: 'filtroFactContrato', k: 'contrato', nombre: 'Contrato' }, { id: 'fAnio', k: 'anio', nombre: 'Año' },
    { id: 'fTipo', k: 'tipo', nombre: 'Tipo' }, { id: 'fUsuario', k: 'usuario', nombre: 'Cargó' },
    { id: 'fOc', k: 'oc', nombre: 'OC' }, { id: 'fRen', k: 'ren', nombre: 'Renglón/ítem' },
    { id: 'fDesde', k: 'desde', nombre: 'Desde' }, { id: 'fHasta', k: 'hasta', nombre: 'Hasta' },
    { id: 'fPago', k: 'pago', nombre: 'Pago' }
  ];
  function filtrosGuardados() {
    if (S.filtrosGuardados) return S.filtrosGuardados;
    try { S.filtrosGuardados = JSON.parse(localStorage.getItem(CLAVE_FILTROS)) || null; } catch (e) { S.filtrosGuardados = null; }
    return S.filtrosGuardados;
  }
  function llenarFiltrosFacturas(anios) {
    var g = filtrosGuardados();
    var selA = $('fAnio'), vA = S.filtrosListos ? selA.value : (g ? g.anio || '' : anioActual());
    selA.innerHTML = '<option value="">Todos los años</option>' + Object.keys(anios).sort().reverse().map(function (a) { return '<option>' + esc(a) + '</option>'; }).join('');
    selA.value = vA;
    var provs = {}, escs = {}, usus = {};
    D.facturas.forEach(function (f) {
      if (f.proveedor) provs[f.proveedor] = true;
      if (f.escuela) escs[f.escuela.trim()] = true;
      usus[f.usuario || ''] = true;
    });
    $('listaProvFact').innerHTML = Object.keys(provs).sort().map(function (x) { return '<option value="' + esc(x) + '">'; }).join('');
    $('listaEscFact').innerHTML = Object.keys(escs).sort().map(function (x) { return '<option value="' + esc(x) + '">'; }).join('');
    var selU = $('fUsuario'), vU = S.filtrosListos ? selU.value : (g ? g.usuario || '' : '');
    selU.innerHTML = '<option value="">Cualquiera</option>' + Object.keys(usus).sort().map(function (u) {
      return '<option value="' + (u ? esc(u) : '__planilla') + '">' + (u ? esc(u) : 'Cargadas a mano en la planilla') + '</option>';
    }).join('');
    selU.value = vU;
    if (!S.filtrosListos && g) {
      ['fProv', 'fEsc', 'fTipo', 'fOc', 'fRen', 'fDesde', 'fHasta', 'fPago'].forEach(function (id) {
        var c = CAMPOS_FILTRO.filter(function (x) { return x.id === id; })[0];
        $(id).value = g[c.k] || '';
      });
      $('fOrden').value = g.orden || 'nuevas';
    }
    $('campoPago').hidden = !hayPagos();
    if (!hayPagos()) $('fPago').value = '';
    S.filtrosListos = true;
  }
  function leerFiltros() {
    var F = { orden: $('fOrden').value || 'nuevas' };
    CAMPOS_FILTRO.forEach(function (c) { F[c.k] = $(c.id).value.trim(); });
    try { localStorage.setItem(CLAVE_FILTROS, JSON.stringify(F)); } catch (e) {}
    S.filtrosGuardados = F;
    return F;
  }
  function textoFiltro(c, v) {
    if (c.k === 'tipo') return v === 'u' ? 'Unidades' : 'Ítems';
    if (c.k === 'pago') return { pagada: 'pagadas', impaga: 'sin pagar', sinConta: 'sin ingresar a Contaduría' }[v] || v;
    if (c.k === 'usuario') return v === '__planilla' ? 'a mano en la planilla' : v;
    if (c.k === 'desde' || c.k === 'hasta') return fechaTxt(v);
    if (c.k === 'contrato') { var o = $('filtroFactContrato').selectedOptions[0]; return o ? o.textContent.split(' · ')[0] + ' · OC ' + v.split('|')[0] : v; }
    return v;
  }
  function pintarChips(F) {
    var activos = CAMPOS_FILTRO.filter(function (c) { return F[c.k]; });
    $('cuentaFiltros').textContent = activos.length ? activos.length : '';
    $('chipsFiltros').innerHTML = activos.map(function (c) {
      return '<button type="button" class="chip-filtro" data-quitar-filtro="' + c.id + '" aria-label="Quitar filtro ' + esc(c.nombre) + '">' + esc(c.nombre) + ': ' + esc(textoFiltro(c, F[c.k])) + ' <span aria-hidden="true">✕</span></button>';
    }).join('') + (activos.length > 1 ? '<button type="button" class="chip-filtro chip-limpiar" data-limpiar-filtros="1">Limpiar filtros</button>' : '');
  }
  function isoDe(d) { d = new Date(d); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); }
  function atajoFecha(que) {
    var hoy = new Date(), desde = new Date(hoy), hasta = new Date(hoy);
    if (que === 'semana') desde.setDate(hoy.getDate() - ((hoy.getDay() + 6) % 7));
    if (que === 'mes') desde = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
    if (que === 'pasado') { desde = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1); hasta = new Date(hoy.getFullYear(), hoy.getMonth(), 0); }
    $('fDesde').value = isoDe(desde); $('fHasta').value = isoDe(hasta);
  }

  function abiertosGuardados() {
    try { var a = JSON.parse(localStorage.getItem('facturacion-anios-abiertos')); if (Array.isArray(a)) return a; } catch (e) {}
    return [anioActual()];
  }

  function contratosFiltrados() {
    var q = normal($('filtroContratos').value), anio = $('filtroAnio').value, est = $('filtroEstado').value;
    return contratos.filter(function (c) {
      if (anio && c.anio !== anio) return false;
      if (est === 'pasado' && c.estado !== 'pasado' && c.estado !== 'flexible') return false;
      if (est === 'alerta' && c.pct < 0.9) return false;
      if (est === 'saldo' && c.disponible <= 0) return false;
      if (est === 'cero' && c.ejecutado !== 0) return false;
      return coincide(c, q);
    });
  }

  // ============================================================ INFORMES (NUEVO 1.18.0)
  // Excel (con una hoja de resumen y una por contrato) o PDF (para imprimir). Se arman en la página con
  // los datos ya leídos: no hacen esperar a la planilla.
  function datosInforme(lista) {
    var ip = infoPlanilla();
    return {
      planilla: (ip ? ip.nombre : 'SAE') + (D.planilla && D.planilla.nombre ? ' · ' + D.planilla.nombre : ''),
      equipo: ip ? ip.nombre : 'SAE Facturación',
      conPagos: hayPagos(), lblDestino: lblDestino(),
      filtros: [$('filtroContratos').value.trim() ? 'búsqueda "' + $('filtroContratos').value.trim() + '"' : '',
                $('filtroAnio').value ? 'año ' + $('filtroAnio').value : '',
                $('filtroEstado').value ? $('filtroEstado').selectedOptions[0].textContent.replace(/^\W+/, '') : ''].filter(Boolean).join(' · '),
      usuario: usuario(),
      contratos: lista.slice().sort(function (a, b) { return b.anio.localeCompare(a.anio) || a.servicio.localeCompare(b.servicio); }).map(function (c) {
        var fs = D.facturas.filter(function (f) { return !f.provisoria && f.oc === c.oc && f.sum === c.sum && (!f.tipo || c.tipo === 'x' || f.tipo === c.tipo); });
        fs = fs.slice().sort(function (a, b) { return String(a.fecha || '').localeCompare(String(b.fecha || '')) || a.fila - b.fila; });
        return { nombre: nombre(c.servicio), c: c, facturas: fs, nFacturas: agruparFacturas(fs.slice()).length,
          estadoTxt: c.estado === 'pasado' ? 'Pasado del 100%' : c.estado === 'alerta' ? (c.pct >= 0.99995 ? 'Completo (100%)' : 'Más del 90%') : c.estado === 'flexible' ? 'Límite flexible' : 'OK' };
      })
    };
  }
  function informe(boton) {
    if (!D || !contratos.length) { toast('Todavía no se leyó la planilla', 'error'); return; }
    var clave = boton.dataset.informeContrato;
    var lista = clave ? contratos.filter(function (c) { return c.clave === clave; }) : contratosFiltrados();
    if (!lista.length) { toast('No hay contratos con esos filtros para el informe', 'error'); return; }
    var datos = datosInforme(lista);
    if (boton.dataset.informe === 'pdf') { Informe.pdf(datos, $('areaImpresion')); return; }
    var txt = boton.textContent;
    boton.disabled = true; boton.textContent = '⏳ Armando…';
    Informe.excel(datos).then(function (n) {
      toast('📥 Informe descargado: ' + n, 'ok');
    }).catch(function (err) {
      toast('❌ No pude armar el Excel: ' + err.message, 'error');
    }).then(function () { boton.disabled = false; boton.textContent = txt; });
  }

  function pintarContratos() {
    var q = normal($('filtroContratos').value), anio = $('filtroAnio').value, est = $('filtroEstado').value;
    var lista = contratos.filter(function (c) {
      if (anio && c.anio !== anio) return false;
      if (est === 'pasado' && c.estado !== 'pasado' && c.estado !== 'flexible') return false;
      if (est === 'alerta' && c.pct < 0.9) return false;
      if (est === 'saldo' && c.disponible <= 0) return false;
      if (est === 'cero' && c.ejecutado !== 0) return false;
      return coincide(c, q);
    }).sort(function (a, b) { return b.pct - a.pct; });

    // Los recuadros cuentan el año elegido (o el más reciente)
    var anioRes = anio || anioActual();
    var delAnio = contratos.filter(function (c) { return c.anio === anioRes; });
    var n = function (f) { return delAnio.filter(f).length; };
    $('resumenContratos').innerHTML =
      '<div class="dato-grande"><span>Contratos ' + esc(anioRes) + '</span><strong>' + delAnio.length + '</strong></div>' +
      '<div class="dato-grande"><span>❌ Pasados del 100%</span><strong>' + n(function (c) { return c.estado === 'pasado'; }) + '</strong></div>' +
      '<div class="dato-grande"><span>⚠️ Más del 90%</span><strong>' + n(function (c) { return c.estado === 'alerta'; }) + '</strong></div>' +
      '<div class="dato-grande"><span>Sin facturar</span><strong>' + n(function (c) { return c.ejecutado === 0; }) + '</strong></div>' +
      (n(function (c) { return c.flexible; }) ? '<div class="dato-grande"><span>🔄 Límite flexible</span><strong>' + n(function (c) { return c.flexible; }) + '</strong></div>' : '');

    // Con búsqueda o filtros se abren todos los años que tengan resultados
    S.forzarAbiertos = !!(q || anio || est);
    var abiertos = abiertosGuardados();
    $('listaContratos').innerHTML = porAnio(lista).map(function (g) {
      var pas = g.lista.filter(function (c) { return c.estado === 'pasado'; }).length;
      var ale = g.lista.filter(function (c) { return c.estado === 'alerta'; }).length;
      var abierto = S.forzarAbiertos || abiertos.indexOf(g.anio) >= 0;
      return '<details class="anio-grupo" data-anio="' + esc(g.anio) + '"' + (abierto ? ' open' : '') + '><summary>' +
        '<span class="anio-titulo">' + esc(g.anio) + '</span><span class="anio-resumen">' + g.lista.length + ' contrato' + (g.lista.length > 1 ? 's' : '') +
        (pas ? ' · ❌ ' + pas + ' pasado' + (pas > 1 ? 's' : '') : '') + (ale ? ' · ⚠️ ' + ale + ' con más del 90%' : '') + '</span></summary><div class="anio-lista">' +
        g.lista.map(function (c) {
          return '<details class="item" data-contrato="' + esc(c.clave) + '"><summary>' +
            '<div><div class="titulo">' + esc(nombre(c.servicio)) + '</div><div class="sub">' + esc(c.proveedor) + ' · SUM ' + esc(c.sum) + ' · OC ' + esc(c.oc) + ' · ' + esc(c.anio) + '</div></div>' +
            '<div class="col-barra"><div class="barra ' + claseBarra(c) + '"><i style="width:' + Math.min(100, c.pct * 100) + '%"></i></div><div class="sub totales-contrato">' + lineaTotales(c) + '</div></div>' +
            '<div class="monto">' + montoDisponible(c) + '</div>' +
            '<div class="col-extra">' + etiquetaPct(c) + '</div></summary><div class="cuerpo"></div></details>';
        }).join('') + '</div></details>';
    }).join('') || '<div class="vacio">No hay contratos con esos filtros.</div>';
  }

  function detalleContrato(det) {
    var c = contratos.filter(function (x) { return x.clave === det.dataset.contrato; })[0];
    var cuerpo = det.querySelector('.cuerpo');
    if (!c || cuerpo.dataset.listo) return;
    cuerpo.dataset.listo = '1';
    var html = '<div class="resumen">' +
      '<div class="dato-grande"><span>Total</span><strong>' + plataCorta(c.total) + '</strong></div>' +
      '<div class="dato-grande"><span>Facturado</span><strong>' + plataCorta(c.ejecutado) + '</strong></div>' +
      '<div class="dato-grande"><span>Disponible</span><strong>' + plataCorta(c.disponible) + '</strong></div></div>';
    if (c.tipo === 'u') {
      html += '<div class="tabla-caja"><table><thead><tr><th>Rengl.</th><th>Detalle</th><th class="num">Contratadas</th><th class="num">Facturadas</th><th class="num">Quedan</th><th class="num">Precio</th><th class="num">Facturado</th></tr></thead><tbody>' +
        c.renglones.map(function (r) {
          return '<tr' + (r.restantes < 0 ? ' class="excede"' : '') + '><td>' + esc(r.renglon) + '</td><td class="det">' + esc(r.detalle) + '</td><td class="num">' + numero(r.unidades) + '</td><td class="num">' + numero(r.ejecutadas) +
            '</td><td class="num">' + (r.restantes < 0 ? '❌ ' : '') + numero(r.restantes) + '</td><td class="num">' + plata(r.precio) + '</td><td class="num">' + plataCorta(r.ejecutado) + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    } else if (c.tipo === 'i') {
      var usados = c.items.filter(function (r) { return r.ejecutadas; });
      html += '<p class="card-subtitle">' + c.items.length + ' ítems en la lista de precios · ' + usados.length + ' usados</p>' +
        '<div class="tabla-caja"><table><thead><tr><th>Ítem</th><th>Detalle</th><th class="num">Precio</th><th class="num">Usados</th><th class="num">Facturado</th></tr></thead><tbody>' +
        usados.sort(function (a, b) { return b.ejecutado - a.ejecutado; }).map(function (r) {
          return '<tr><td>' + esc(r.item) + '</td><td class="det">' + esc(r.detalle) + '</td><td class="num">' + plata(r.precio) + '</td><td class="num">' + numero(r.ejecutadas) + '</td><td class="num">' + plataCorta(r.ejecutado) + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    }
    var fs = agruparFacturas(D.facturas.filter(function (f) { return f.oc === c.oc && f.sum === c.sum; })).slice(0, 5);
    if (fs.length) html += '<h3 class="subtitulo">Últimas facturas</h3>' + fs.map(function (g) {
      return '<div class="sub">' + fechaTxt(g.fecha) + ' · Factura <strong>' + esc(g.factura || '(sin N°)') + '</strong> · ' + esc(g.meses.join(', ')) + ' · ' + plataCorta(g.total) + '</div>';
    }).join('');
    html += '<div class="acciones-lineas">' + (c.tipo !== 'x' ? '<button type="button" class="btn btn-primary btn-sm" data-cargar="' + esc(c.clave) + '">📥 Cargar una factura de este contrato</button>' : '') +
      '<button type="button" class="btn btn-secondary btn-sm" data-informe="xlsx" data-informe-contrato="' + esc(c.clave) + '">📥 Informe Excel</button>' +
      '<button type="button" class="btn btn-secondary btn-sm" data-informe="pdf" data-informe-contrato="' + esc(c.clave) + '">🖨️ Informe PDF</button></div>';
    cuerpo.innerHTML = html;
  }

  // ============================================================ FACTURAS
  // Fecha para ordenar: si una fila no tiene fecha, toma la más nueva de las filas anteriores de su hoja
  // (la planilla se carga en orden), así lo último cargado queda arriba aunque le falte la fecha.
  function fechasParaOrdenar(fs) {
    ['u', 'i'].forEach(function (t) {
      var max = '';
      fs.filter(function (f) { return f.tipo === t; }).sort(function (a, b) { return a.fila - b.fila; }).forEach(function (f) {
        if (f.fecha && f.fecha > max) max = f.fecha;
        f.fechaOrden = f.fecha || max;
      });
    });
  }

  function agruparFacturas(fs) {
    fechasParaOrdenar(fs);
    var grupos = {}, orden = [];
    fs.forEach(function (f) {
      var k = f.factura ? f.tipo + '|' + f.proveedor + '|' + normFactura(f.factura) : f.tipo + '|' + f.proveedor + '|sin|' + f.fecha + '|' + f.oc;
      if (!grupos[k]) { grupos[k] = { clave: k, tipo: f.tipo, proveedor: f.proveedor, factura: f.factura, fecha: f.fecha, servicios: {}, mesesO: {}, lineas: [], total: 0, revisar: false }; orden.push(k); }
      var g = grupos[k];
      g.lineas.push(f); g.total += f.monto; g.servicios[f.servicio] = true;
      if (f.escuela) g.mesesO[f.escuela] = true;
      if (f.revisar) g.revisar = true;
      if (f.provisoria) g.provisoria = true;
      if (f.fecha && (!g.fecha || f.fecha > g.fecha)) g.fecha = f.fecha;
      if (!g.orden || f.fechaOrden > g.orden) g.orden = f.fechaOrden;
      if (!g.filaMax || f.fila > g.filaMax) g.filaMax = f.fila;
    });
    return orden.map(function (k) {
      var g = grupos[k];
      g.servicioTxt = Object.keys(g.servicios).join(' + ');
      g.servicioVer = Object.keys(g.servicios).map(nombre).join(' + ');
      g.meses = Object.keys(g.mesesO).slice(0, 6);
      var f0 = g.lineas[0] || {};
      g.texto = normal([g.factura, g.proveedor, g.servicioVer, Object.keys(g.mesesO).join(' '), f0.op ? 'op ' + f0.op : '', f0.notas || ''].join(' '));
      return g;
    }).sort(function (a, b) { return (b.orden || '').localeCompare(a.orden || '') || (b.filaMax - a.filaMax); });
  }

  function pintarFacturas() {
    var q = normal($('filtroFacturas').value), rev = $('filtroRevisar').checked;
    var F = leerFiltros();
    pintarChips(F);
    var anioDe = {};
    contratos.forEach(function (c) { anioDe[c.oc + '|' + c.sum] = c.anio; });
    var prov = normal(F.prov), escF = normal(F.esc), ren = F.ren ? normCodigo(F.ren) : '';
    var conLinea = function (g, f) { return g.lineas.some(f); };
    var grupos = agruparFacturas(D.facturas).filter(function (g) {
      if (rev && !g.revisar) return false;
      if (F.tipo && g.tipo !== F.tipo) return false;
      if (F.pago && hayPagos()) {
        var f0 = g.lineas[0] || {};
        if (F.pago === 'pagada' && !f0.fechaPago) return false;
        if (F.pago === 'impaga' && f0.fechaPago) return false;
        if (F.pago === 'sinConta' && (f0.conta || f0.fechaPago)) return false;
      }
      if (prov && normal(g.proveedor).indexOf(prov) < 0) return false;
      if (F.contrato && !conLinea(g, function (f) { return f.oc + '|' + f.sum === F.contrato; })) return false;
      if (F.anio && !conLinea(g, function (f) { return anioDe[f.oc + '|' + f.sum] === F.anio; })) return false;
      if (F.oc && !conLinea(g, function (f) { return String(f.oc) === F.oc; })) return false;
      if (ren && !conLinea(g, function (f) { return normCodigo(f.renglon) === ren; })) return false;
      if (escF && !conLinea(g, function (f) { return normal(f.escuela).indexOf(escF) >= 0; })) return false;
      if (F.usuario && !conLinea(g, function (f) { return F.usuario === '__planilla' ? !f.usuario : f.usuario === F.usuario; })) return false;
      if ((F.desde || F.hasta) && !g.fecha) return false;
      if (F.desde && g.fecha < F.desde) return false;
      if (F.hasta && g.fecha > F.hasta) return false;
      return !q || q.split(' ').every(function (p) { return g.texto.indexOf(p) >= 0; });
    });
    var numFactura = function (t) { return String(t || '').replace(/^'/, '').split(/[^\d]+/).filter(Boolean).map(Number); };
    if (F.orden === 'viejas') grupos.reverse();
    if (F.orden === 'mayor') grupos.sort(function (a, b) { return b.total - a.total; });
    if (F.orden === 'menor') grupos.sort(function (a, b) { return a.total - b.total; });
    if (F.orden === 'numero') grupos.sort(function (a, b) {
      var x = numFactura(a.factura), y = numFactura(b.factura);
      for (var i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); }
      return 0;
    });
    var total = grupos.reduce(function (t, g) { return t + g.total; }, 0);
    $('resumenFacturas').innerHTML = grupos.length
      ? '<strong>' + grupos.length.toLocaleString('es-AR') + '</strong> factura' + (grupos.length > 1 ? 's' : '') + ' · <strong>' + plataCorta(total) + '</strong>' +
        (grupos.length > S.verFacturas ? ' · mostrando las primeras ' + S.verFacturas : '')
      : '';
    S.gruposFactura = grupos;
    var visibles = grupos.slice(0, S.verFacturas);
    $('listaFacturas').classList.toggle('modo-multi', !!S.multi);
    $('listaFacturas').innerHTML = visibles.map(function (g, i) {
      var marca = S.multi ? '<label class="multi-marca" title="Marcar para imprimir"><input type="checkbox" data-marca="' + i + '"' + (S.marcadas[claveGrupo(g)] ? ' checked' : '') + (g.provisoria ? ' disabled' : '') + ' aria-label="Marcar factura ' + esc(g.factura || '(sin N°)') + '"></label>' : '';
      return (S.multi ? '<div class="multi-fila">' + marca : '') + '<details class="item' + (g.revisar ? ' revisar' : '') + '" data-grupo="' + i + '"><summary>' +
        '<div><div class="titulo">Factura ' + esc(g.factura || '(sin N°)') + ' · ' + esc(g.proveedor) + (g.provisoria ? ' <span class="pill azul nw">⏳ Guardando…</span>' : '') + '</div><div class="sub">' + esc(g.servicioVer) + '</div></div>' +
        '<div class="sub col-barra">' + fechaTxt(g.fecha) + '<br>' + esc(g.meses.join(', ')) + '</div>' +
        '<div class="monto">' + plataCorta(g.total) + '<div class="sub">' + g.lineas.length + ' línea' + (g.lineas.length > 1 ? 's' : '') + '</div></div>' +
        '<div class="col-extra etiquetas">' + (g.revisar ? '<span class="pill rojo">⚠️ Revisar</span>' : '') +
        (hayPagos() && !g.provisoria ? (function (e) { return '<span class="pill ' + e.clase + '">' + e.txt + '</span>'; })(estadoPago(g)) : '') + '</div></summary><div class="cuerpo"></div></details>' + (S.multi ? '</div>' : '');
    }).join('') || '<div class="vacio">No hay facturas con esos filtros.</div>';
    if (grupos.length > S.verFacturas) $('listaFacturas').innerHTML += '<div class="mas"><button type="button" class="btn btn-secondary btn-sm" id="btnVerMas">Ver más (' + (grupos.length - S.verFacturas) + ')</button></div>';
  }

  // ---------------------------------------------------------- imprimir varias (NUEVO 1.22.0)
  function claveGrupo(g) { return g.tipo + '|' + String(g.factura || '') + '|' + g.proveedor + '|' + (g.lineas[0] ? g.lineas[0].fila : ''); }
  function marcadasGrupos() { return (S.gruposFactura || []).filter(function (g) { return S.marcadas[claveGrupo(g)]; }); }
  function pintarBarraMulti() {
    $('barraMulti').hidden = !S.multi;
    $('btnMulti').setAttribute('aria-pressed', S.multi ? 'true' : 'false');
    $('btnMulti').textContent = S.multi ? '✕ Salir de imprimir varias' : '🖨️ Imprimir varias';
    var n = marcadasGrupos().length;
    $('multiTxt').innerHTML = n ? '<strong>' + n + '</strong> factura' + (n > 1 ? 's marcadas' : ' marcada') + ' para imprimir.' : 'Marcá las facturas que querés imprimir (podés usar la búsqueda y los filtros).';
    $('multiImprimir').disabled = !n;
  }
  function modoMulti(on) {
    S.multi = on; if (!on) S.marcadas = {};
    pintarFacturas(); pintarBarraMulti();
  }
  function abrirImprimirVarias() {
    var gs = marcadasGrupos(); if (!gs.length) return;
    S.imprimirVarias = gs;
    abrirImprimir(gs[0], null);
    var sinN = gs.filter(function (g) { return !g.factura; }).length;
    $('dlgImprimirTxt').textContent = gs.length + ' facturas: ' + gs.slice(0, 6).map(function (g) { return g.factura || '(sin N°)'; }).join(', ') + (gs.length > 6 ? ' y ' + (gs.length - 6) + ' más' : '');
    $('impQue').value = gs.every(function (g) { return g.tipo === 'u' && /^(SAE|MESA)/i.test(g.servicioTxt); }) ? 'memoSae' : 'ambos';
    $('impFecha').value = ''; $('lblImpFecha').textContent = 'Fecha del memo (vacía = la fecha de cada factura)';
    $('impLeyMemo').value = ''; $('impLeyOrden').value = '';
    $('leyendaNota').textContent = 'Si escribís una leyenda, va en todas las facturas marcadas' + (hayLeyendas() ? ' y se guarda en cada una' : '') + '. Si la dejás vacía, cada factura usa la suya.';
    $('btnDrive').disabled = sinN === gs.length;
    $('btnDrive').title = sinN ? sinN + ' sin número no se pueden guardar en Drive (se saltean)' : '';
  }
  // Leyenda que va en la hoja de una factura
  function leyendaDe(g, k) {
    var typed = $(k === 'leyMemo' ? 'impLeyMemo' : 'impLeyOrden').value.trim();
    if (S.imprimirVarias) return typed || String((g.lineas[0] || {})[k] || '');
    return typed;
  }

  // ---------------------------------------------------------- seguimiento y pago (NUEVO 1.12.0)
  // Solo en planillas que tienen las columnas PDF FACTURA, FECHA INGRESO CONTA, NOTAS, OP, MONTO OP y
  // FECHA PAGO (la de Noe). Son de toda la factura: se leen de su primera línea y se guardan en todas.
  var CAMPOS_PAGO = [
    { k: 'conta', t: 'Ingreso a Contaduría', tipo: 'date' },
    { k: 'op', t: 'N° de OP', tipo: 'text' },
    { k: 'montoOp', t: 'Monto de la OP', tipo: 'plata' },
    { k: 'fechaPago', t: 'Fecha de pago', tipo: 'date' },
    { k: 'pdf', t: 'PDF de la factura (link)', tipo: 'text' },
    { k: 'notas', t: 'Notas', tipo: 'text' }
  ];
  function estadoPago(g) {
    var f = g.lineas[0] || {};
    if (f.fechaPago) return { clase: 'verde', txt: '💰 Pagada' };
    if (f.op) return { clase: 'azul', txt: '🧾 Con OP' };
    if (f.conta) return { clase: 'naranja', txt: '📥 En Contaduría' };
    return { clase: 'sin', txt: '⏳ Sin ingresar' };
  }
  function bloquePago(g) {
    var f = g.lineas[0] || {}, e = estadoPago(g);
    var dato = function (t, v) { return v ? '<div><span class="sub">' + t + '</span><br><strong>' + v + '</strong></div>' : ''; };
    var rawPdfUrl = f.pdfUrl || f.pdf || '';
    var urlPdf = /^https?:\/\//i.test(rawPdfUrl) ? rawPdfUrl : '';
    var pdf = urlPdf ? '<a href="' + esc(urlPdf) + '" target="_blank" rel="noopener">📄 ' + esc(f.pdf && !/^https?:/i.test(f.pdf) ? f.pdf : 'Abrir PDF') + '</a>' : esc(f.pdf || '');
    var difOp = f.montoOp !== '' && f.montoOp != null && Math.abs(Number(f.montoOp) - g.total) > 0.5;
    return '<div class="pago-caja"><div class="pago-titulo"><strong>Seguimiento y pago</strong> <span class="pill ' + e.clase + '">' + e.txt + '</span></div>' +
      '<div class="pago-grilla">' + dato('Ingreso a Contaduría', f.conta ? fechaTxt(f.conta) : '') + dato('N° de OP', esc(f.op || '')) +
      dato('Monto de la OP', f.montoOp !== '' && f.montoOp != null ? plata(f.montoOp) + (difOp ? ' <span class="pill naranja">≠ factura ' + plataCorta(g.total) + '</span>' : '') : '') +
      dato('Fecha de pago', f.fechaPago ? fechaTxt(f.fechaPago) : '') + dato('PDF de la factura', pdf) + dato('Notas', esc(f.notas || '')) +
      (!f.conta && !f.op && !f.fechaPago && !f.pdf && !f.notas ? '<div class="sub">Todavía no hay datos de seguimiento. Tocá ✏️ Editar para cargarlos.</div>' : '') +
      '</div></div>';
  }

  function detalleFactura(det) {
    var g = S.gruposFactura[+det.dataset.grupo], cuerpo = det.querySelector('.cuerpo');
    if (!g || cuerpo.dataset.listo) return;
    cuerpo.dataset.listo = '1';
    var esU = g.tipo === 'u';
    cuerpo.innerHTML = '<div class="tabla-caja"><table><thead><tr><th>' + (esU ? 'Rengl.' : 'Ítem') + '</th><th>Detalle</th><th>' + (esU ? lblDestino() + (esNoe() ? ' · observación' : ' / mes · observación') : 'Escuela</th><th>Observación') + '</th><th class="num">Unid.</th><th class="num">Precio</th><th class="num">Monto</th><th>Revisar</th><th></th></tr></thead><tbody>' +
      g.lineas.map(function (f) {
        return '<tr' + (f.revisar ? ' class="excede"' : '') + '><td>' + esc(f.renglon) + '</td><td class="det">' + esc(f.detalle) + (f.ajuste ? '<small>Ajuste: ' + plata(f.ajuste) + '</small>' : '') + '</td><td class="destino-txt">' + esc(f.escuela) + (esU ? '' : '</td><td>' + esc(f.obs || '')) +
          '</td><td class="num">' + numero(f.unidades) + '</td><td class="num">' + (f.precio ? plata(f.precio) : '') + '</td><td class="num">' + plata(f.monto) + '</td><td>' + (f.revisar ? '⚠️ ' + esc(f.revisar) : '') + '</td>' +
          '<td>' + (f.provisoria ? '' : '<button type="button" class="btn-x" data-ver-filas="' + f.fila + '" data-ver-tipo="' + g.tipo + '" title="Ver la fila ' + f.fila + ' en la planilla" aria-label="Ver la fila ' + f.fila + ' en la planilla">📄</button>') + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<p class="sub">' + (g.provisoria ? '⏳ Guardando en la planilla…' : 'Fila' + (g.lineas.length > 1 ? 's' : '') + ' en la planilla: ' + g.lineas.map(function (f) { return f.fila; }).join(', ')) + (function () {
        var rs = []; g.lineas.forEach(function (f) { var r = String(f.remito || '').replace(/^'/, '').trim(); if (r && rs.indexOf(r) < 0) rs.push(r); });
        return rs.length ? ' · Remito' + (rs.length > 1 ? 's' : '') + ' ' + esc(rs.slice(0, 8).join(', ')) + (rs.length > 8 ? ' y ' + (rs.length - 8) + ' más' : '') : '';
      })() + (g.lineas[0].usuario ? ' · Cargó ' + esc(g.lineas[0].usuario) : '') + '</p>' +
      (hayPagos() && !g.provisoria ? bloquePago(g) : '') +
      '<div class="acciones-lineas"><button type="button" class="btn btn-secondary btn-sm" data-imprimir="' + det.dataset.grupo + '">🖨️ Memo / orden de servicio</button>' +
      '<button type="button" class="btn btn-secondary btn-sm" data-ver-filas="' + g.lineas.map(function (f) { return f.fila; }).join(',') + '" data-ver-tipo="' + g.tipo + '">📄 Ver en planilla</button>' +
      (g.provisoria ? '' : '<button type="button" class="btn btn-secondary btn-sm" data-editar="' + det.dataset.grupo + '">✏️ Editar</button>' +
        '<button type="button" class="btn btn-secondary btn-sm btn-peligro" data-eliminar="' + det.dataset.grupo + '">🗑️ Eliminar factura</button>') + '</div>';
  }

  // ---------------------------------------------------------- editar / eliminar una factura cargada
  // Cualquiera puede hacerlo. Se manda solo lo que cambió; el script revisa que las filas sigan iguales
  // y anota cada cambio en HISTORIAL CAMBIOS.
  function editarFactura(det) {
    var g = S.gruposFactura[+det.dataset.grupo], cuerpo = det.querySelector('.cuerpo'), esU = g.tipo === 'u';
    if (!g) return;
    var f0 = g.lineas[0];
    cuerpo.innerHTML = '<div class="editar-factura" data-grupo="' + det.dataset.grupo + '">' +
      '<p class="sub">Modificá lo que haga falta y tocá <strong>Guardar cambios</strong>. El precio unitario y el ítem no se cambian: si están mal, quitá la línea y cargala de nuevo.</p>' +
      '<div class="grilla-cab">' +
        '<div class="campo"><label>Fecha</label><input type="date" data-cab="fecha" value="' + esc(f0.fecha || '') + '"></div>' +
        '<div class="campo"><label>N° de factura</label><input type="text" data-cab="factura" value="' + esc(String(f0.factura || '').replace(/^\'/, '')) + '" autocomplete="off"></div>' +
        (function () {
          var rems = {}; g.lineas.forEach(function (f) { rems[String(f.remito || '').replace(/^'/, '').trim()] = true; });
          var varios = Object.keys(rems).length > 1;
          return '<div class="campo"><label>N° de remito' + (varios && remitoPorLinea() ? ' <span class="sub">(hay varios: escribir acá lo pone en todas las líneas)</span>' : '') + '</label><input type="text" data-cab="remito" value="' + (varios && remitoPorLinea() ? '' : esc(String(f0.remito || '').replace(/^'/, ''))) + '"' + (varios && remitoPorLinea() ? ' placeholder="Varios (ver cada línea)"' : '') + ' autocomplete="off"></div>';
        })() +
      '</div>' +
      (hayPagos() ? '<p class="sub" style="margin-top:.75rem"><strong>Seguimiento y pago</strong> (vale para toda la factura)</p><div class="grilla-cab">' +
        CAMPOS_PAGO.map(function (c) {
          var v = f0[c.k]; v = v == null ? '' : (c.tipo === 'plata' && v !== '' ? String(v).replace('.', ',') : String(v));
          return '<div class="campo' + (c.k === 'pdf' || c.k === 'notas' ? ' ancho' : '') + '"><label>' + c.t + '</label><input type="' + (c.tipo === 'date' ? 'date' : 'text') + '"' +
            (c.tipo === 'plata' ? ' inputmode="decimal" placeholder="$"' : '') + ' data-pago="' + c.k + '" value="' + esc(v) + '" autocomplete="off">' +
            (c.k === 'pdf' && puedePdf() ? '<button type="button" class="btn btn-secondary btn-sm" data-pdf-ed style="margin-top:.3rem">📎 Subir PDF</button>' : '') + '</div>';
        }).join('') + '</div>' : '') +
      '<div class="tabla-caja"><table><thead><tr><th>' + (esU ? 'Rengl.' : 'Ítem') + '</th><th>Detalle</th><th style="width:170px">' + (esU ? lblDestino() + (esNoe() ? ' · observación' : ' / mes · observación') : 'Escuela') + '</th>' +
        (esU ? '' : '<th style="width:190px">Observación</th>') +
        (remitoPorLinea() ? '<th style="width:110px">Remito</th>' : '') +
        '<th class="num" style="width:100px">Cantidad</th><th class="num" style="width:120px">Ajuste $</th><th class="num">Precio</th><th class="num">Monto</th><th></th></tr></thead><tbody>' +
      g.lineas.map(function (f, i) {
        return '<tr data-l="' + i + '"><td>' + esc(f.renglon) + '</td><td class="det">' + esc(f.detalle) + '</td>' +
          '<td><div class="con-boton">' + campoDestino('ed', f.escuela, '', lblDestino()) + '<button type="button" class="btn-esc" data-armar-ed title="Elegir instituciones de la lista" aria-label="Elegir instituciones">🏫</button></div></td>' +
          (esU ? '' : '<td><input data-ed="obs" value="' + esc(f.obs || '') + '"></td>') +
          (remitoPorLinea() ? '<td><input data-ed="remito" value="' + esc(String(f.remito || '').replace(/^\'/, '')) + '" aria-label="Remito de esta línea" autocomplete="off"></td>' : '') +
          '<td><input class="num" data-ed="unidades" inputmode="decimal" value="' + esc(String(f.unidades).replace('.', ',')) + '"></td>' +
          '<td><input class="num" data-ed="ajuste" inputmode="decimal" value="' + (f.ajuste ? esc(String(f.ajuste).replace('.', ',')) : '') + '" placeholder="$"></td>' +
          '<td class="num">' + plata(f.precio) + '</td><td class="num" data-monto="' + i + '">' + plata(f.monto) + '</td>' +
          '<td><button type="button" class="btn-x" data-quitar-linea="' + i + '" title="Quitar esta línea de la factura" aria-label="Quitar esta línea">✕</button></td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<div class="acciones-lineas"><button type="button" class="btn btn-primary btn-sm" data-guardar-edicion="' + det.dataset.grupo + '">💾 Guardar cambios</button>' +
      '<button type="button" class="btn btn-secondary btn-sm" data-cancelar-edicion="' + det.dataset.grupo + '">Cancelar</button></div></div>';
  }
  function recalcularEdicion(caja) {
    var g = S.gruposFactura[+caja.dataset.grupo];
    caja.querySelectorAll('tr[data-l]').forEach(function (tr) {
      var f = g.lineas[+tr.dataset.l];
      var u = leerNum(tr.querySelector('[data-ed="unidades"]').value), a = leerNum(tr.querySelector('[data-ed="ajuste"]').value);
      tr.querySelector('[data-monto]').textContent = tr.classList.contains('quitada') ? 'se quita' : plata(u * (f.precio || 0) + a);
    });
  }
  function cerrarEdicion(det) {
    var cuerpo = det.querySelector('.cuerpo');
    delete cuerpo.dataset.listo;
    detalleFactura(det);
  }
  function guardarEdicion(det) {
    var caja = det.querySelector('.editar-factura'), g = S.gruposFactura[+caja.dataset.grupo], esU = g.tipo === 'u', f0 = g.lineas[0];
    var limpio = function (t) { return String(t == null ? '' : t).replace(/^'/, '').trim(); };
    var cab = {}, nCambios = 0;
    var fecha = caja.querySelector('[data-cab="fecha"]').value, fac = caja.querySelector('[data-cab="factura"]').value.trim(), rem = caja.querySelector('[data-cab="remito"]').value.trim();
    if (!fac) { toast('⚠️ Falta el N° de factura', 'error'); return; }
    if (fecha && fecha !== (f0.fecha || '')) { cab.fecha = fecha; nCambios++; }
    if (fac !== limpio(f0.factura)) { cab.factura = fac; nCambios++; }
    // CAMBIO 1.19.0: en Noe el remito va por línea (el de arriba solo copia a todas)
    if (!remitoPorLinea() && rem !== limpio(f0.remito)) { cab.remito = rem; nCambios++; }
    caja.querySelectorAll('[data-pago]').forEach(function (inp) {
      var k = inp.dataset.pago, c = CAMPOS_PAGO.filter(function (x) { return x.k === k; })[0];
      var v = inp.value.trim(), antes = f0[k] == null ? '' : f0[k];
      if (c.tipo === 'plata') { var nv = v === '' ? '' : leerNum(v); if (String(nv) !== String(antes === '' ? '' : Number(antes))) { cab[k] = nv === '' ? '' : String(nv); nCambios++; } }
      else if (v !== String(antes)) { cab[k] = v; nCambios++; if (k === 'pdf' && inp.dataset.nombre) cab.pdfNombre = inp.dataset.nombre; }
    });
    var lineas = [], quitadas = 0, error = '';
    caja.querySelectorAll('tr[data-l]').forEach(function (tr) {
      var f = g.lineas[+tr.dataset.l];
      var l = { fila: f.fila, oc: f.oc, renglon: f.renglon, factura: f.factura };
      if (tr.classList.contains('quitada')) { l.quitar = true; quitadas++; nCambios++; lineas.push(l); return; }
      var esc1 = tr.querySelector('[data-ed="escuela"]').value.trim();
      var u = leerNum(tr.querySelector('[data-ed="unidades"]').value), a = leerNum(tr.querySelector('[data-ed="ajuste"]').value);
      if (esc1 !== limpio(f.escuela)) { l.escuela = esc1; nCambios++; }
      var edRem = tr.querySelector('[data-ed="remito"]');
      if (edRem && edRem.value.trim() !== limpio(f.remito)) { l.remito = edRem.value.trim(); nCambios++; }
      if (!esU) { var o = tr.querySelector('[data-ed="obs"]').value.trim(); if (o !== limpio(f.obs)) { l.obs = o; nCambios++; } }
      if (u !== Number(f.unidades)) { l.unidades = u; nCambios++; }
      if (a !== Number(f.ajuste || 0)) { l.ajuste = a; nCambios++; }
      if (u < 0) error = error || 'La cantidad no puede ser negativa: para descontar usá "Ajuste $".';
      else if (!(u > 0) && !a) error = error || 'Hay una línea con cantidad 0: poné la cantidad o quitala con ✕.';
      lineas.push(l);
    });
    if (error) { toast('⚠️ ' + error, 'error'); return; }
    // Remitos por línea: si quedan todos iguales se manda como remito de la factura (anda con cualquier versión del script)
    var conRemL = lineas.filter(function (l) { return l.remito !== undefined; });
    if (conRemL.length) {
      var finales = {};
      caja.querySelectorAll('tr[data-l]:not(.quitada) [data-ed="remito"]').forEach(function (inp) { finales[inp.value.trim()] = true; });
      var unico = Object.keys(finales);
      if (unico.length === 1) { conRemL.forEach(function (l) { delete l.remito; }); cab.remito = unico[0]; }
      else if (D && D.version && Datos.compararVersion(D.version, '1.9.3') < 0) { toast('⚠️ Para guardar un remito distinto en cada línea hay que actualizar el Apps Script de la planilla (versión 1.9.3).', 'error'); return; }
    }
    // NUEVO 1.19.0: controles del seguimiento y pago
    var malPago = '', avisoPago = [];
    caja.querySelectorAll('[data-pago]').forEach(function (inp) {
      var c = CAMPOS_PAGO.filter(function (x) { return x.k === inp.dataset.pago; })[0], v = inp.value.trim();
      if (c.tipo === 'plata' && v !== '' && !(leerNum(v) > 0)) malPago = malPago || 'El monto de la OP tiene que ser un número mayor a cero (ej: 1.250.000,50).';
    });
    if (malPago) { toast('⚠️ ' + malPago, 'error'); return; }
    if (hayPagos() && (CAMPOS_PAGO.some(function (c) { return cab[c.k] !== undefined; }) || cab.fecha)) {
      var val = function (k) { return cab[k] !== undefined ? cab[k] : (f0[k] == null ? '' : String(f0[k])); };
      var fF = cab.fecha || f0.fecha || '', fC = val('conta'), fP = val('fechaPago'), hoy = hoyISO();
      [['Ingreso a Contaduría', fC], ['Fecha de pago', fP]].forEach(function (x) { if (x[1] && x[1] > hoy) avisoPago.push(x[0] + ' (' + fechaTxt(x[1]) + ') es posterior a hoy'); });
      if (fC && fF && fC < fF) avisoPago.push('el ingreso a Contaduría (' + fechaTxt(fC) + ') es anterior a la fecha de la factura (' + fechaTxt(fF) + ')');
      if (fP && fC && fP < fC) avisoPago.push('la fecha de pago (' + fechaTxt(fP) + ') es anterior al ingreso a Contaduría (' + fechaTxt(fC) + ')');
      else if (fP && fF && fP < fF) avisoPago.push('la fecha de pago (' + fechaTxt(fP) + ') es anterior a la fecha de la factura');
      if (fP && !val('op')) avisoPago.push('tiene fecha de pago pero no N° de OP');
      var mOp = val('montoOp');
      if (mOp !== '' && Math.abs(Number(mOp) - g.total) > 0.5 && cab.montoOp !== undefined) avisoPago.push('el monto de la OP (' + plata(mOp) + ') no coincide con el total de la factura (' + plata(g.total) + ')');
    }
    if (avisoPago.length) {
      var firma = avisoPago.join('|');
      if (!(caja.dataset.pagoOk === firma && Date.now() - (+caja.dataset.pagoCuando || 0) < 20000)) {
        caja.dataset.pagoOk = firma; caja.dataset.pagoCuando = Date.now();
        toast('⚠️ Revisá: ' + avisoPago.join('; ') + '. Si está bien así, tocá Guardar cambios de nuevo.', 'error');
        return;
      }
    }
    if (quitadas === g.lineas.length) { toast('⚠️ Quitaste todas las líneas: para eso usá "Eliminar factura"', 'error'); return; }
    if (!nCambios) { toast('No hay cambios para guardar'); cerrarEdicion(det); return; }
    // NUEVO 1.17.0: el número nuevo ya existe para este proveedor → hay que tocar Guardar otra vez para confirmar
    if (cab.factura) {
      var propias = {}; g.lineas.forEach(function (f) { propias[g.tipo + f.fila] = true; });
      var otra = D.facturas.filter(function (f) { return f.proveedor === f0.proveedor && !propias[f.tipo + f.fila] && normFactura(f.factura) === normFactura(cab.factura); })[0];
      var confirmo = caja.dataset.dupOk === normFactura(cab.factura) && Date.now() - (+caja.dataset.dupCuando || 0) < 15000;
      if (otra && !confirmo) {
        caja.dataset.dupOk = normFactura(cab.factura); caja.dataset.dupCuando = Date.now();
        toast('⚠️ La factura ' + cab.factura + ' de este proveedor ya está cargada (' + fechaTxt(otra.fecha) + '). Si igual es correcto, tocá Guardar cambios de nuevo.', 'error');
        return;
      }
    }
    if (CAMPOS_PAGO.some(function (c) { return cab[c.k] !== undefined; }) && D && D.version && Datos.compararVersion(D.version, '1.7.0') < 0) { toast('⚠️ Para guardar el seguimiento y pago hay que actualizar el Apps Script de la planilla (versión 1.7.0).', 'error'); return; }
    if (D && D.scriptViejo) { toast('⚠️ Para editar facturas hay que actualizar el Apps Script de la planilla (versión ' + window.CONFIG.VERSION_SCRIPT_MINIMA + ').', 'error'); return; }
    var boton = caja.querySelector('[data-guardar-edicion]');
    boton.disabled = true; boton.textContent = '⏳ Guardando…';
    Datos.facturas({ op: 'editar', tipo: g.tipo, usuario: usuario(), factura: f0.factura, cabecera: cab, lineas: lineas }).then(function (r) {
      // Reflejo instantáneo en la lista; después se relee la planilla
      lineas.forEach(function (l) {
        var f = D.facturas.filter(function (x) { return x.tipo === g.tipo && x.fila === l.fila; })[0]; if (!f) return;
        if (l.quitar) { D.facturas.splice(D.facturas.indexOf(f), 1); return; }
        if (cab.fecha) f.fecha = cab.fecha;
        if (cab.factura) f.factura = cab.factura;
        if (cab.remito !== undefined) f.remito = cab.remito;
        CAMPOS_PAGO.forEach(function (c) { if (cab[c.k] !== undefined) f[c.k] = c.tipo === 'plata' && cab[c.k] !== '' ? Number(cab[c.k]) : cab[c.k]; });
        if (cab.pdf !== undefined) { f.pdfUrl = /^https?:/i.test(cab.pdf) ? cab.pdf : ''; if (cab.pdfNombre) f.pdf = cab.pdfNombre; }
        if (l.escuela !== undefined) f.escuela = l.escuela;
        if (l.remito !== undefined) f.remito = l.remito;
        if (l.obs !== undefined) f.obs = l.obs;
        if (l.unidades !== undefined) f.unidades = l.unidades;
        if (l.ajuste !== undefined) f.ajuste = l.ajuste;
        f.monto = f.unidades * (f.precio || 0) + (f.ajuste || 0);
      });
      pintarFacturas();
      toast('✅ Factura ' + (cab.factura || f0.factura) + ' actualizada (' + (r.cambios || nCambios) + ' cambio' + ((r.cambios || nCambios) > 1 ? 's' : '') + ')', 'ok');
      leer();
    }).catch(function (err) {
      boton.disabled = false; boton.textContent = '💾 Guardar cambios';
      toast('❌ No se guardaron los cambios: ' + err.message, 'error');
    });
  }
  // Eliminar: dos confirmaciones (el mismo botón cambia de texto; si pasan 8 segundos, vuelve a empezar)
  function eliminarFactura(boton) {
    var g = S.gruposFactura[+boton.dataset.eliminar]; if (!g) return;
    var paso = +(boton.dataset.paso || 0), ahora = Date.now();
    if (paso && ahora - (+boton.dataset.cuando || 0) > 8000) paso = 0;
    if (paso < 2) {
      boton.dataset.paso = paso + 1; boton.dataset.cuando = ahora;
      boton.textContent = paso === 0
        ? '⚠️ ¿Eliminar la factura ' + String(g.factura || '').replace(/^'/, '') + '? Tocá de nuevo (1/2)'
        : '⚠️ Se borran ' + g.lineas.length + ' línea' + (g.lineas.length > 1 ? 's' : '') + ' de la planilla. Confirmá (2/2)';
      return;
    }
    if (D && D.scriptViejo) { boton.dataset.paso = 0; boton.textContent = '🗑️ Eliminar factura'; toast('⚠️ Para eliminar facturas hay que actualizar el Apps Script de la planilla (versión ' + window.CONFIG.VERSION_SCRIPT_MINIMA + ').', 'error'); return; }
    boton.disabled = true; boton.textContent = '⏳ Eliminando…';
    Datos.facturas({ op: 'eliminar', tipo: g.tipo, usuario: usuario(), factura: g.factura,
      lineas: g.lineas.map(function (f) { return { fila: f.fila, oc: f.oc, renglon: f.renglon, factura: f.factura }; }) }).then(function () {
      var filas = g.lineas.map(function (f) { return f.fila; });
      D.facturas = D.facturas.filter(function (x) { return !(x.tipo === g.tipo && filas.indexOf(x.fila) >= 0); });
      $('cuentaFacturas').textContent = agruparFacturas(D.facturas).length;
      pintarFacturas();
      toast('🗑️ Factura ' + String(g.factura || '').replace(/^'/, '') + ' eliminada', 'ok');
      leer();
    }).catch(function (err) {
      boton.disabled = false; boton.dataset.paso = 0; boton.textContent = '🗑️ Eliminar factura';
      toast('❌ No se eliminó: ' + err.message, 'error');
    });
  }

  // ============================================================ VER EN PLANILLA
  // Abre la planilla en la hoja de facturación con las filas seleccionadas. Usa siempre la misma
  // pestaña ('facturacion-planilla'): si ya la abrió la página, la reutiliza en lugar de abrir otra.
  function verEnPlanilla(tipo, filasTxt) {
    if (!D.planilla || !D.planilla.id) { toast('En modo prueba con datos inventados no hay planilla para abrir', 'error'); return; }
    var filas = filasTxt.split(',').map(Number).filter(Boolean).sort(function (a, b) { return a - b; });
    if (!filas.length) return;
    var juntas = filas[filas.length - 1] - filas[0] === filas.length - 1;
    var hasta = juntas ? filas[filas.length - 1] : filas[0];
    var ultCol = hayPagos() ? 'X' : (tipo === 'u' ? 'R' : 'V');
    var gid = tipo === 'u' ? D.planilla.gidU : D.planilla.gidI;
    var url = 'https://docs.google.com/spreadsheets/d/' + encodeURIComponent(D.planilla.id) + '/edit#gid=' + gid + '&range=A' + filas[0] + ':' + ultCol + hasta;
    // CAMBIO 1.18.0: además del nombre de la pestaña, se guarda la referencia: si la pestaña que abrió la
    // página sigue abierta, se la lleva a la fila nueva en vez de abrir otra
    var w = null, previa = S.ventanaPlanilla;
    try { if (previa && !previa.closed) { previa.location.href = url; w = previa; } } catch (e) { w = null; }
    if (!w) w = window.open(url, 'facturacion-planilla');
    if (w) { S.ventanaPlanilla = w; try { w.focus(); } catch (e) {} } else toast('El navegador bloqueó la ventana: permití las ventanas emergentes para esta página', 'error');
    if (!juntas) toast('Las filas no están seguidas: te muestro la fila ' + filas[0] + '. Las otras son: ' + filas.slice(1).join(', '));
  }

  // ============================================================ IMPRIMIR
  var grupoImprimir = null, idxImprimir = null;
  function abrirImprimir(g, idx) {
    grupoImprimir = g; idxImprimir = idx;
    $('btnDrive').hidden = !!(D && D.planilla && D.planilla.exportar === false);
    $('btnDrive').disabled = !g.factura;
    $('btnDrive').title = g.factura ? '' : 'Esta factura no tiene número: no se puede guardar en Drive';
    $('dlgImprimirTxt').textContent = 'Factura ' + (g.factura || '(sin N°)') + ' · ' + g.proveedor;
    $('impQue').value = g.tipo === 'u' && /^(SAE|MESA)/i.test(g.servicioTxt) ? 'memoSae' : 'ambos';
    $('impFecha').value = g.fecha || hoyISO();
    // NUEVO 1.20.0: leyendas (guardadas con la factura si la planilla tiene las columnas)
    var f0 = g.lineas[0] || {};
    $('impLeyMemo').value = f0.leyMemo || ''; $('impLeyOrden').value = f0.leyOrden || '';
    $('leyendaNota').textContent = hayLeyendas()
      ? '💾 Las leyendas se guardan con la factura: la próxima vez que la imprimas aparecen solas.'
      : '⚠️ Esta planilla todavía no tiene las columnas LEYENDA MEMO y LEYENDA ORDEN: la leyenda sale solo en lo que imprimas desde acá' + (D && D.planilla && D.planilla.exportar !== false ? ' (no en Drive).' : '.');
    pintarChipsLeyenda();
    mostrarLeyendas();
    $('dlgImprimir').showModal();
  }
  function hayLeyendas() { return !!(D && D.planilla && D.planilla.leyendas); }
  // Qué campos de leyenda se ven según lo que se va a imprimir
  function mostrarLeyendas() {
    var q = $('impQue').value;
    $('cajaLeyMemo').hidden = q === 'orden';
    $('cajaLeyOrden').hidden = q === 'memo' || q === 'memoSae';
  }
  // Las leyendas más usadas, para elegirlas con un toque
  function pintarChipsLeyenda() {
    ['leyMemo', 'leyOrden'].forEach(function (k) {
      var cuenta = {};
      agruparFacturas(D ? D.facturas : []).forEach(function (g) { var t = String((g.lineas[0] || {})[k] || '').trim(); if (t) cuenta[t] = (cuenta[t] || 0) + 1; });
      var top = Object.keys(cuenta).sort(function (a, b) { return cuenta[b] - cuenta[a]; }).slice(0, 6);
      var caja = document.querySelector('.chips-leyenda[data-para="' + (k === 'leyMemo' ? 'impLeyMemo' : 'impLeyOrden') + '"]');
      caja.innerHTML = top.map(function (t) { return '<button type="button" class="chip-filtro" data-leyenda="' + esc(t) + '" title="' + esc(t) + '">' + esc(t.length > 50 ? t.slice(0, 48) + '…' : t) + '</button>'; }).join('');
    });
  }
  // Guarda las leyendas en la factura si cambiaron. Devuelve una promesa (resuelta enseguida si no hay cambios).
  function guardarLeyendas(g) {
    var f0 = g.lineas[0] || {}, cab = {};
    var lm = $('impLeyMemo').value.trim(), lo = $('impLeyOrden').value.trim();
    if (!$('cajaLeyMemo').hidden && lm !== String(f0.leyMemo || '') && (lm || !S.imprimirVarias)) cab.leyMemo = lm;
    if (!$('cajaLeyOrden').hidden && lo !== String(f0.leyOrden || '') && (lo || !S.imprimirVarias)) cab.leyOrden = lo;
    if (!Object.keys(cab).length || !hayLeyendas() || !g.factura) return Promise.resolve(false);
    return Datos.facturas({ op: 'editar', tipo: g.tipo, usuario: usuario(), factura: f0.factura, cabecera: cab,
      lineas: g.lineas.map(function (f) { return { fila: f.fila, oc: f.oc, renglon: f.renglon, factura: f.factura }; }) }).then(function () {
      g.lineas.forEach(function (f) { Object.keys(cab).forEach(function (k) { f[k] = cab[k]; }); });
      return true;
    });
  }
  function leyendaHtml(t) {
    t = String(t || '').trim();
    return t ? '<div class="renglon leyenda">' + esc(t).replace(/\n/g, '<br>') + '</div>' : '';
  }

  function fechaLarga(iso) {
    var p = iso.split('-');
    return 'Caseros, ' + (+p[2]) + ' de ' + MESES[+p[1] - 1].toLowerCase() + ' de ' + p[0];
  }

  function hojaMemo(g, fecha, sae) {
    var f0 = g.lineas[0];
    var c = contratos.filter(function (x) { return x.oc === f0.oc && x.sum === f0.sum; })[0] || {};
    var aa = String(c.anio || '').slice(-2);
    var texto = sae
      ? 'Se solicita pago de la FACTURA ' + esc(g.factura) + ' del proveedor ' + esc(g.proveedor) + ' correspondiente a la entrega de ' + esc(f0.detalle) + ' de ' + esc(f0.escuela)
      : 'Se solicita pago de la FACTURA del proveedor ' + esc(g.proveedor) + ' correspondiente a:';
    return '<div class="hoja"><picture><source srcset="assets/logo_3f_grande.webp" type="image/webp"><img src="assets/logo_3f_grande.png" alt="Municipalidad de Tres de Febrero"></picture>' +
      '<div class="fecha">' + fechaLarga(fecha) + '</div><h1>Memorándum</h1>' +
      '<div class="renglon">De: Dirección general de educación</div><div class="renglon">Para: Dirección de Contaduría</div><br>' +
      '<div class="renglon">' + texto + '</div><br>' +
      '<div class="renglon"><strong>SUMINISTRO N° ' + esc(f0.sum) + '/' + esc(aa) + '</strong></div>' +
      '<div class="renglon"><strong>OC N° ' + esc(f0.oc) + '/' + esc(aa) + '</strong></div><br>' +
      '<div class="renglon">ADJUNTO:</div><div class="renglon">FACTURA N° ' + esc(g.factura) + ', ORDEN DE SERVICIO</div>' +
      (leyendaHtml(leyendaDe(g, 'leyMemo')) ? '<br>' + leyendaHtml(leyendaDe(g, 'leyMemo')) : '') +
      '<div class="firma">LP</div></div>';
  }

  function hojaOrden(g, fecha) {
    var esU = g.tipo === 'u';
    var filas = g.lineas.map(function (f) {
      return esU
        ? '<tr><td class="destino-txt">' + esc(f.escuela) + '</td><td class="num">' + numero(f.unidades) + '</td><td>' + esc(f.detalle) + '</td></tr>'
        : '<tr><td class="destino-txt">' + esc(f.escuela) + '</td><td class="num">' + numero(f.unidades) + '</td><td class="num">' + plata(f.unidades ? f.monto / f.unidades : 0) + '</td><td>' + esc(f.renglon) + '</td><td>' + esc(f.detalle) + '</td></tr>';
    }).join('');
    return '<div class="hoja"><picture><source srcset="assets/logo_3f_grande.webp" type="image/webp"><img src="assets/logo_3f_grande.png" alt="Municipalidad de Tres de Febrero"></picture>' +
      '<div class="fecha">' + fechaLarga(fecha) + '</div><h1>Orden de Servicio</h1>' +
      '<div class="renglon">De: Dirección general de educación</div><div class="renglon">Para: Dirección de Contaduría</div><br>' +
      '<div class="renglon">Se eleva detalle de los servicios realizados por el agente ' + esc(g.proveedor) + ' correspondiente a la FAC N° ' + esc(g.factura) + '</div>' +
      leyendaHtml(leyendaDe(g, 'leyOrden')) +
      '<table><thead><tr>' + (esU ? '<th>Escuela</th><th>Unidad</th><th>Detalle</th>' : '<th>Escuela</th><th>Unidad</th><th>Unitario</th><th>Ítem</th><th>Detalle</th>') + '</tr></thead><tbody>' + filas + '</tbody></table>' +
      '<div class="firma">LP</div></div>';
  }

  function imprimir() {
    if (S.imprimirVarias) return imprimirVarias();
    var g = grupoImprimir, que = $('impQue').value, fecha = $('impFecha').value || hoyISO();
    guardarLeyendas(g).then(function (ok) { if (ok) toast('💾 Leyenda guardada con la factura ' + String(g.factura).replace(/^'/, ''), 'ok'); })
      .catch(function (err) { toast('⚠️ Se imprimió, pero no se pudo guardar la leyenda en la planilla: ' + err.message, 'error'); });
    var html = '';
    if (que === 'memo' || que === 'ambos') html += hojaMemo(g, fecha, false);
    if (que === 'memoSae') html += hojaMemo(g, fecha, true);
    if (que === 'orden' || que === 'ambos') html += hojaOrden(g, fecha);
    $('areaImpresion').innerHTML = html;
    setTimeout(function () { window.print(); }, 300);
  }

  function imprimirVarias() {
    var gs = S.imprimirVarias, que = $('impQue').value, html = '', guardar = [];
    gs.forEach(function (g) {
      var fecha = $('impFecha').value || g.fecha || hoyISO();
      if (que === 'memo' || que === 'ambos') html += hojaMemo(g, fecha, false);
      if (que === 'memoSae') html += hojaMemo(g, fecha, true);
      if (que === 'orden' || que === 'ambos') html += hojaOrden(g, fecha);
      guardar.push(g);
    });
    // leyendas escritas: se guardan en cada factura (de a una, para no trabar la planilla)
    guardar.reduce(function (pr, g) { return pr.then(function () { return guardarLeyendas(g).catch(function () {}); }); }, Promise.resolve())
      .then(function () { S.imprimirVarias = null; });
    $('areaImpresion').innerHTML = html;
    setTimeout(function () { window.print(); }, 300);
    toast('🖨️ ' + gs.length + ' facturas en un solo documento', 'ok');
  }
  function guardarVariasEnDrive() {
    var gs = S.imprimirVarias.filter(function (g) { return g.factura; }), que = $('impQue').value, hechos = 0, errores = [];
    S.imprimirVarias = null;
    toastGirando('Guardando ' + gs.length + ' PDF en Drive… (0 de ' + gs.length + ')');
    gs.reduce(function (pr, g) {
      return pr.then(function () {
        return guardarLeyendas(g).then(function () { return Datos.exportar({ tipo: g.tipo, que: que, factura: g.factura, proveedor: g.proveedor }); })
          .then(function () { hechos++; }).catch(function (err) { errores.push(String(g.factura).replace(/^'/, '') + ': ' + err.message); })
          .then(function () { toastGirando('Guardando PDF en Drive… (' + (hechos + errores.length) + ' de ' + gs.length + ')'); });
      });
    }, Promise.resolve()).then(function () {
      quitarToastGirando();
      if (errores.length) toast('⚠️ Se guardaron ' + hechos + ' de ' + gs.length + '. No se pudo: ' + errores.join(' · '), 'error');
      else toast('✅ ' + hechos + ' PDF guardados en Drive y enviados a la cola de impresión', 'ok');
    });
  }

  function guardarEnDrive() {
    if (S.imprimirVarias) return guardarVariasEnDrive();
    var g = grupoImprimir, idx = idxImprimir, que = $('impQue').value;
    var caja = document.querySelector('#listaFacturas details[data-grupo="' + idx + '"] .cuerpo');
    var nota = document.createElement('div');
    nota.className = 'aviso'; nota.style.marginTop = '.5rem';
    nota.textContent = '⏳ Generando el PDF en Drive… (puede tardar unos segundos)';
    if (caja) caja.appendChild(nota);
    // Primero se guardan las leyendas (las hojas de la planilla las toman de la factura) y después se exporta
    guardarLeyendas(g).catch(function (err) { throw new Error('no se pudo guardar la leyenda (' + err.message + ')'); }).then(function () {
      return Datos.exportar({ tipo: g.tipo, que: que, factura: g.factura, proveedor: g.proveedor });
    }).then(function (r) {
      nota.className = 'aviso verde';
      nota.innerHTML = '✅ ' + (r.prueba ? '(Modo prueba, no se guardó nada) ' : '') + 'Guardado en Drive y enviado a la cola de impresión:' +
        r.archivos.map(function (a) {
          return '<br>📄 ' + esc(a.nombre) + ' · <a href="' + esc(a.urlArchivo) + '" target="_blank" rel="noopener">Ver PDF</a> · <a href="' + esc(a.urlCarpeta) + '" target="_blank" rel="noopener">Abrir carpeta</a>';
        }).join('');
      toast('✅ PDF guardado en Drive', 'ok');
    }).catch(function (err) {
      nota.className = 'aviso rojo';
      nota.textContent = '❌ No se pudo guardar en Drive: ' + err.message;
      toast('❌ No se pudo guardar en Drive', 'error');
    });
  }

  // ============================================================ campo destino (NUEVO 1.15.0)
  // Siempre es un cuadro de texto: en una línea muestra el principio (y el texto entero al pasar el
  // mouse); al hacer clic o escribir crece para leerlo todo. Con varios renglones se ve completo.
  // Texto con fechas, guiones o varios renglones (lo arma el armador o se pega): no se separa por comas
  function textoArmado(t) { return /\n/.test(t) || /\d{1,2}\s*\/\s*\d{1,2}/.test(t) || /\s-\s/.test(t); }
  function campoDestino(tipo, valor, placeholder, etiqueta) {
    var v = String(valor == null ? '' : valor), n = v.split('\n').length;
    return '<textarea data-' + tipo + '="escuela" class="destino-auto' + (n > 1 ? ' destino-varios' : '') + '" rows="' + Math.min(8, n) + '"' +
      (placeholder ? ' placeholder="' + esc(placeholder) + '"' : '') + ' aria-label="' + esc(etiqueta) + '" title="' + esc(v) + '">' + esc(v) + '</textarea>';
  }
  function ajustarDestino(el, abierto) {
    if (!el || !el.classList.contains('destino-auto')) return;
    el.title = el.value;
    var varios = /\n/.test(el.value);
    el.classList.toggle('destino-varios', varios);
    el.rows = varios ? Math.min(8, el.value.split('\n').length) : 1;
    el.style.height = '';
    if (abierto || varios || document.activeElement === el) { el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight + 2, 260) + 'px'; }
  }
  document.addEventListener('focusin', function (e) { if (e.target.classList && e.target.classList.contains('destino-auto')) { e.target.classList.add('abierto'); ajustarDestino(e.target, true); } });
  document.addEventListener('focusout', function (e) { if (e.target.classList && e.target.classList.contains('destino-auto')) { e.target.classList.remove('abierto'); ajustarDestino(e.target); } });
  document.addEventListener('input', function (e) { if (e.target.classList && e.target.classList.contains('destino-auto')) ajustarDestino(e.target, true); });

  // ============================================================ PDF de la factura (NUEVO 1.15.0)
  // Solo en planillas con la columna PDF FACTURA (la de Noe). El PDF se sube a Drive apenas se elige
  // (mientras se completa el resto) y al guardar la factura el link va a la planilla.
  function puedePdf() { return hayPagos() && !!(D && D.version && Datos.compararVersion(D.version, '1.9.0') >= 0); }
  function pintarPdf() {
    pintarPdfCaja();
    if (S.contrato && !$('formFactura').hidden) pintarAvisos();   // un PDF que no subió no deja guardar
  }
  function pintarPdfCaja() {
    var caja = $('pdfCaja'); if (!caja) return;
    caja.hidden = !(S.contrato && hayPagos());
    if (caja.hidden) return;
    var p = S.pdf;
    if (!puedePdf()) { $('btnPdf').disabled = true; $('pdfEstado').innerHTML = 'Para adjuntar el PDF hay que actualizar el Apps Script de la planilla (versión 1.9.0).'; return; }
    $('btnPdf').disabled = !!(p && p.subiendo);
    if (!p) { $('btnPdf').textContent = '📎 Adjuntar PDF de la factura'; $('pdfEstado').textContent = 'Opcional. Se guarda en Drive y el link queda en la planilla.'; return; }
    if (p.subiendo) { $('btnPdf').textContent = '📎 Adjuntar PDF de la factura'; $('pdfEstado').innerHTML = '<span class="girando" aria-hidden="true"></span> Subiendo <strong>' + esc(p.nombre) + '</strong> a Drive…'; return; }
    if (p.error) { $('btnPdf').textContent = '📎 Probar otra vez'; $('pdfEstado').innerHTML = '❌ No se pudo subir <strong>' + esc(p.nombre) + '</strong>: ' + esc(p.error) + ' <button type="button" class="btn-x" data-pdf-quitar>Quitar</button>'; return; }
    $('btnPdf').textContent = '📎 Cambiar PDF';
    $('pdfEstado').innerHTML = '✅ <a href="' + esc(p.url) + '" target="_blank" rel="noopener">' + esc(p.nombre) + '</a> subido a Drive. <button type="button" class="btn-x" data-pdf-quitar title="No adjuntar este PDF">Quitar</button>';
  }
  function elegirPdf(archivo, alTerminar) {
    if (!archivo) return;
    if (!/\.pdf$/i.test(archivo.name) && archivo.type !== 'application/pdf') { toast('Elegí un archivo PDF', 'error'); return; }
    if (archivo.size > 20 * 1024 * 1024) { toast('El PDF pesa más de 20 MB: es demasiado grande para subirlo desde acá', 'error'); return; }
    var estado1 = { nombre: archivo.name, subiendo: true };
    if (!alTerminar) { S.pdf = estado1; pintarPdf(); }
    Datos.subirPdf(archivo).then(function (r) {
      var fin = { nombre: r.nombre || archivo.name, url: r.url };
      if (alTerminar) { alTerminar(fin); return; }
      if (S.pdf !== estado1) return;   // se cambió o quitó mientras subía
      S.pdf = fin; pintarPdf(); guardarBorrador();
      toast('📎 PDF subido a Drive' + (r.carpeta ? ' (' + r.carpeta + ')' : ''), 'ok');
    }).catch(function (err) {
      if (alTerminar) { toast('❌ No se pudo subir el PDF: ' + err.message, 'error'); alTerminar(null); return; }
      if (S.pdf !== estado1) return;
      S.pdf = { nombre: archivo.name, error: err.message, archivo: archivo }; pintarPdf();
    });
  }

  // ============================================================ borrador (NUEVO 1.15.0)
  // La factura que se está cargando se guarda sola en esta compu (una por planilla: SAE y Noe por
  // separado). Si la página se recarga, se va a Estado del sistema o se cambia de planilla, al volver
  // aparece como estaba. Se borra al guardar la factura o al tocar Limpiar.
  var CLAVE_BORRADOR = Datos.claveLocal ? Datos.claveLocal('facturacion-borrador') : 'facturacion-borrador';
  function borradorActual() {
    if (!S.contrato) return null;
    return { clave: S.contrato.clave, fecha: $('fFecha').value, factura: $('fFactura').value, remito: $('fRemito').value,
             obs: $('fObs').value, lineas: S.lineas, pdf: S.pdf && S.pdf.url ? { url: S.pdf.url, nombre: S.pdf.nombre } : null, cuando: Date.now() };
  }
  function borradorConDatos(b) {
    if (!b) return false;
    if (String(b.factura || '').trim() || String(b.remito || '').trim() || String(b.obs || '').trim() || b.pdf) return true;
    return (b.lineas || []).some(function (l) { return String(l.unidades || '').trim() || String(l.escuela || '').trim() || String(l.obs || '').trim() || String(l.ajuste || '').trim() || l.clase !== 'normal'; })
      || (b.lineas || []).length && conBuscador(S.contrato);
  }
  var tBorrador = null;
  function guardarBorrador() {
    clearTimeout(tBorrador);
    tBorrador = setTimeout(guardarBorradorYa, 300);
  }
  function guardarBorradorYa() {
    clearTimeout(tBorrador);
    if (S.restaurandoBorrador || !S.borradorListo) return;
    var b = borradorActual();
    try {
      if (borradorConDatos(b)) Datos.guardarTexto(CLAVE_BORRADOR, JSON.stringify(b));
      else localStorage.removeItem(CLAVE_BORRADOR);
    } catch (e) {}
  }
  function restaurarBorrador() {
    var b = null;
    try { b = JSON.parse(localStorage.getItem(CLAVE_BORRADOR) || 'null'); } catch (e) {}
    if (S.contrato) return;   // ya hay una factura en curso en pantalla
    if (!b || !borradorConDatosCrudo(b)) return;
    var c = contratos.filter(function (x) { return x.clave === b.clave; })[0];
    if (!c) return;
    S.restaurandoBorrador = true;
    irA('cargar');
    S.contrato = null;
    elegirContrato(c.clave);
    S.lineas = b.lineas || S.lineas;
    $('fFecha').value = b.fecha || hoyISO(); $('fFactura').value = b.factura || ''; $('fRemito').value = b.remito || ''; $('fObs').value = b.obs || '';
    S.pdf = b.pdf || null; pintarPdf();
    S.restaurandoBorrador = false;
    pintarLineas();
    var hora = new Date(b.cuando).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
    avisoLado({
      clave: 'borrador', titulo: '📝 Recuperé la factura que estabas cargando',
      texto: (b.factura ? 'Factura ' + esc(b.factura) + ' · ' : '') + esc(nombre(c.servicio)) + ' · guardada a las ' + hora,
      botones: [{ texto: 'Seguir', clase: 'btn-primary', accion: function () {} },
                { texto: 'Descartar', accion: function () { limpiar(false); try { localStorage.removeItem(CLAVE_BORRADOR); } catch (e) {} toast('Se descartó el borrador'); } }],
      segundos: 20
    });
  }
  function borradorConDatosCrudo(b) {
    if (String(b.factura || '').trim() || String(b.remito || '').trim() || String(b.obs || '').trim() || b.pdf) return true;
    return (b.lineas || []).some(function (l) { return String(l.unidades || '').trim() || String(l.escuela || '').trim() || String(l.obs || '').trim() || String(l.ajuste || '').trim() || l.clase !== 'normal' || l.ren; });
  }

  // ============================================================ armador de destinos (NUEVO 1.13.0)
  function opcionesArmador() {
    return {
      D: D, toast: toast,
      enPlanilla: !!(D && D.version && Datos.compararVersion(D.version, '1.8.0') >= 0),
      enPlanillaBorrar: !!(D && D.version && Datos.compararVersion(D.version, '1.8.1') >= 0),
      alAgregar: function (r) { if (r && Array.isArray(r.escuelas)) D.escuelas = r.escuelas; }
    };
  }
  function abrirArmador(i) {
    var l = S.lineas[i]; if (!l) return;
    var op = opcionesArmador();
    op.valor = l.escuela;
    op.anio = ($('fFecha').value || hoyISO()).slice(0, 4);
    op.permiteSeparadas = l.clase === 'normal';
    op.puedeCantidad = true;
    op.alAplicar = function (r) {
      if (r.modo === 'juntas') {
        l.escuela = r.texto; l.armado = true;
        if (r.usarTotal && r.total) l.unidades = String(r.total);
        pintarLineas();
        toast(r.filas.length === 1 ? 'Listo: se cargó el destino.' : 'Listo: ' + r.filas.length + ' destinos en la línea' + (r.usarTotal && r.total ? ', cantidad ' + r.total : '') + '.', 'ok');
      } else {
        var f0 = r.filas[0];
        l.escuela = f0.nombre; l.armado = false;
        if (f0.cant !== '' && f0.cant != null) l.unidades = String(f0.cant);
        var nuevas = r.filas.slice(1).map(function (f) {
          return { clase: 'normal', ren: l.ren, unidades: f.cant !== '' && f.cant != null ? String(f.cant) : l.unidades, escuela: f.nombre };
        });
        Array.prototype.splice.apply(S.lineas, [i + 1, 0].concat(nuevas));
        pintarLineas();
        toast(r.filas.length === 1 ? 'Listo: se cargó el destino.' : 'Se armaron ' + r.filas.length + ' líneas, una por institución. Revisá las cantidades.', 'ok');
      }
      setTimeout(avisarRepetidas, 0);
    };
    Armador.abrir(op);
  }
  function abrirArmadorEdicion(boton) {
    var tr = boton.closest('tr'), inp = tr.querySelector('[data-ed="escuela"]'), caja = boton.closest('.editar-factura');
    var op = opcionesArmador();
    op.valor = inp.value;
    op.anio = ((caja.querySelector('[data-cab="fecha"]') || {}).value || hoyISO()).slice(0, 4);
    op.permiteSeparadas = false;
    op.puedeCantidad = true;
    op.alAplicar = function (r) {
      inp.value = r.texto;
      ajustarDestino(inp);
      var u = tr.querySelector('[data-ed="unidades"]');
      if (r.usarTotal && r.total && u) u.value = String(r.total);
      recalcularEdicion(caja);
      toast('Listo: destino armado. Acordate de tocar 💾 Guardar cambios.', 'ok');
    };
    Armador.abrir(op);
  }

  // ============================================================ actualizar (NUEVO 1.13.0)
  // El botón 🔄 gira mientras lee y al terminar avisa si salió bien o no.
  function recargar() {
    var b = $('btnRecargar');
    if (b.classList.contains('cargando')) return;
    b.classList.add('cargando'); b.disabled = true; b.setAttribute('aria-busy', 'true');
    toastGirando('Actualizando datos de la planilla…');
    // NUEVO 1.17.0: si hay facturas esperando (sin conexión), se reintentan ya, sin esperar el próximo turno
    if (Datos.pendientes().some(function (x) { return !x.pausado || x.errorTipo !== 'dato'; })) Datos.reintentarConexion();
    leer().then(function (ok) {
      b.classList.remove('cargando'); b.disabled = false; b.removeAttribute('aria-busy');
      var g = document.querySelector('#toasts .toast-girando'); if (g) g.remove();
      var hora = new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
      if (ok) toast('✅ Datos actualizados · ' + hora, 'ok');
      else toast('❌ No pude actualizar: ' + (D && D.errorLectura ? D.errorLectura : 'revisá la conexión') + '. Sigue la última copia guardada.', 'error');
    });
  }

  // ============================================================ planilla (NUEVO 1.12.0 / producción 1.31.0)
  // Muestra el selector para pasar de SAE a otras planillas (ej. Noe · Suministros).
  // En modo oficial solo lista las que tengan SCRIPT_URL configurada; en modo prueba lista todas.
  function pintarSelectorPlanilla() {
    var ip = infoPlanilla();
    if (ip) {
      var h1 = document.querySelector('.brand-text h1');
      if (h1) h1.innerHTML = esc(ip.nombre.split(' · ')[0]) + ' <span class="highlight">' + esc(ip.titulo || 'Facturación') + '</span>';
      var tg = document.querySelector('.brand-text .tagline'); if (tg) tg.textContent = 'Municipalidad de Tres de Febrero · Facturación, seguimiento y pago';
      document.title = ip.nombre + ' · Facturación';
    }
    var disponibles = Datos.planillas ? Object.keys(Datos.planillas).filter(function (k) {
      return Datos.pruebaElegida || !!Datos.planillas[k].SCRIPT_URL;
    }) : [];
    if (!disponibles.length) return;
    var sel = document.createElement('select');
    sel.id = 'selPlanilla'; sel.className = 'sel-planilla'; sel.setAttribute('aria-label', 'Planilla');
    sel.title = Datos.pruebaElegida ? 'Elegir planilla (modo prueba)' : 'Elegir planilla oficial';
    sel.innerHTML = '<option value="sae">SAE</option>' + disponibles.map(function (k) {
      return '<option value="' + esc(k) + '">' + esc(Datos.planillas[k].nombre) + '</option>';
    }).join('');
    sel.value = Datos.planilla;
    sel.addEventListener('change', function () { Datos.elegirPlanilla(sel.value); });
    var acc = document.querySelector('.header-acciones');
    if (acc) acc.insertBefore(sel, acc.firstChild);
  }

  // ============================================================ eventos
  function iniciar() {
    $('versionPagina').textContent = CONFIG.VERSION;
    pintarSelectorPlanilla();
    $('meses').innerHTML = MESES.map(function (m) { return '<option value="' + m + '">'; }).join('');

    // modo oscuro
    var b = $('btnModo'), h = document.documentElement;
    var ICO_SOL = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>';
    var ICO_LUNA = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
    function pintarModo() { var o = h.classList.contains('dark'); b.innerHTML = o ? ICO_SOL : ICO_LUNA; b.setAttribute('aria-label', o ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'); }
    b.addEventListener('click', function () { var o = h.classList.toggle('dark'); try { localStorage.setItem('modo-oscuro', o); } catch (e) {} pintarModo(); });
    pintarModo();

    document.querySelectorAll('.pestana').forEach(function (p) { p.addEventListener('click', function () { irA(p.dataset.tab); }); });
    var guardada = null; try { guardada = localStorage.getItem('facturacion-tab'); } catch (e) {}
    irA(guardada || 'cargar');

    $('btnRecargar').addEventListener('click', recargar);
    Bases.alGuardar = leer;

    // cargar
    $('buscarContrato').addEventListener('input', pintarSelectorContrato);
    $('listaElegir').addEventListener('click', function (e) {
      var op = e.target.closest('[data-clave]');
      if (op) { elegirContrato(op.dataset.clave); return; }
      if (e.target.closest('[data-viejos]')) { S.verViejos = !S.verViejos; pintarSelectorContrato(); }
    });
    $('infoContrato').addEventListener('click', function (e) { if (e.target.closest('[data-cambiar]')) cambiarContrato(); });
    ['fFactura', 'fObs', 'fFecha', 'fRemito'].forEach(function (id) {
      $(id).addEventListener('input', function () {
        if (S.errorCarga && ((id === 'fFactura' && S.errorCarga.campo === 'factura') || (id === 'fFecha' && S.errorCarga.campo === 'fecha'))) S.errorCarga.campo = '';
        if (id === 'fRemito') document.querySelectorAll('#tablaLineas .remito-linea').forEach(function (inp) { inp.placeholder = $('fRemito').value.trim() ? '= ' + $('fRemito').value.trim() : 'Opcional'; });
        pintarAvisos();
      });
    });
    $('chkConfirmar').addEventListener('change', pintarAvisos);
    $('btnGuardar').addEventListener('click', guardar);
    $('btnLimpiar').addEventListener('click', function () { limpiar(false); });
    $('btnAjuste').addEventListener('click', function () {
      var c = S.contrato; if (!c) return;
      var primero = c.tipo === 'u' ? c.renglones[0].renglon : (S.lineas[0] ? S.lineas[0].ren : (c.items[0] || {}).item);
      S.lineas.push({ clase: 'ajuste', ren: primero, ajuste: '', escuela: 'Redeterminación de precios' });
      pintarLineas();
    });
    $('buscarItem').addEventListener('input', buscarItems);
    $('buscarItem').addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      var r = resultadosItem();
      if (!r.lista) return;
      if (r.exactos.length === 1) agregarItem(r.exactos[0].item);
      else if (r.lista.length === 1) agregarItem(r.lista[0].item);
      else toast(r.lista.length ? 'Hay varios ítems parecidos: tocá el que corresponde en la lista' : 'No encontré "' + $('buscarItem').value + '" en este contrato', r.lista.length ? '' : 'error');
    });
    $('resultadosItem').addEventListener('click', function (e) {
      var bt = e.target.closest('[data-item]'); if (bt) agregarItem(bt.dataset.item);
    });
    $('btnPdf').addEventListener('click', function () {
      if (S.pdf && S.pdf.error && S.pdf.archivo) { elegirPdf(S.pdf.archivo); return; }
      $('fPdf').value = ''; $('fPdf').click();
    });
    $('fPdf').addEventListener('change', function () { elegirPdf($('fPdf').files[0]); });
    $('pdfCaja').addEventListener('click', function (e) { if (e.target.closest('[data-pdf-quitar]')) { S.pdf = null; pintarPdf(); guardarBorrador(); } });
    // Arrastrar el PDF sobre el formulario
    $('formFactura').addEventListener('dragover', function (e) { if (hayPagos() && puedePdf()) { e.preventDefault(); $('formFactura').classList.add('soltando'); } });
    $('formFactura').addEventListener('dragleave', function () { $('formFactura').classList.remove('soltando'); });
    $('formFactura').addEventListener('drop', function (e) {
      $('formFactura').classList.remove('soltando');
      if (!(hayPagos() && puedePdf())) return;
      e.preventDefault();
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f) elegirPdf(f);
    });
    // Cualquier cambio en la factura que se está cargando actualiza el borrador
    ['input', 'change', 'click'].forEach(function (ev) { $('formFactura').addEventListener(ev, function () { guardarBorrador(); }); });
    window.addEventListener('pagehide', guardarBorradorYa);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') guardarBorradorYa(); });
    $('tablaLineas').addEventListener('input', function (e) {
      var tr = e.target.closest('tr[data-i]'), campo = e.target.dataset.campo; if (!tr || !campo || campo === 'codigo') return;
      S.lineas[+tr.dataset.i][campo] = e.target.value;
      if (S.errorCarga && S.errorCarga.indice === +tr.dataset.i) S.errorCarga.indice = null;
      recalcular();
    });
    $('tablaLineas').addEventListener('change', function (e) {
      var tr = e.target.closest('tr[data-i]'); if (!tr) return;
      if (e.target.dataset.campo === 'unidades' || (e.target.dataset.campo === 'escuela' && (!/[,;]/.test(e.target.value) || S.lineas[+tr.dataset.i].armado || textoArmado(e.target.value)))) setTimeout(avisarRepetidas, 0);
      if (e.target.tagName === 'SELECT') { S.lineas[+tr.dataset.i].ren = e.target.value; recalcular(); }
      if (e.target.dataset.campo === 'escuela' && /[,;]/.test(e.target.value) && !S.lineas[+tr.dataset.i].armado && !textoArmado(e.target.value)) {
        // Varias escuelas separadas por coma → una línea por escuela, mismo ítem y misma cantidad
        var i = +tr.dataset.i, base = S.lineas[i];
        var escuelas = e.target.value.split(/[,;]+/).map(function (x) { return x.trim(); }).filter(Boolean);
        if (base.clase === 'normal' && escuelas.length > 1) {
          base.escuela = escuelas[0];
          var nuevas = escuelas.slice(1).map(function (esc1) { return { clase: 'normal', ren: base.ren, unidades: base.unidades, escuela: esc1 }; });
          Array.prototype.splice.apply(S.lineas, [i + 1, 0].concat(nuevas));
          pintarLineas();
          toast('Se armaron ' + escuelas.length + ' líneas, una por escuela. Revisá las cantidades.', 'ok');
          setTimeout(avisarRepetidas, 0);
          // Ítems: seguir con el próximo ítem. Unidades: ir a la cantidad de la segunda escuela.
          setTimeout(function () {
            if (S.contrato.tipo === 'i') { $('buscarItem').focus(); return; }
            var q = document.querySelector('#tablaLineas tr[data-i="' + (i + 1) + '"] [data-campo="unidades"]');
            if (q) { q.focus(); q.select(); }
          }, 0);
        } else if (base.clase === 'normal') {
          base.escuela = escuelas[0] || ''; e.target.value = base.escuela;
        }
        return;
      }
      if (e.target.dataset.campo === 'codigo') {
        // N° de ítem escrito a mano en la tabla: se busca y se completan detalle y precio
        var it = itemPorCodigo(e.target.value);
        S.lineas[+tr.dataset.i].ren = it ? it.item : e.target.value.trim();
        if (S.errorCarga && S.errorCarga.indice === +tr.dataset.i) S.errorCarga.indice = null;
        setTimeout(avisarRepetidas, 0);
        if (!it) toast('No encontré el ítem "' + e.target.value.trim() + '" en este contrato', 'error');
        pintarLineas();
      }
    });
    // Con Enter se avanza como en la planilla: ítem → cantidad → escuela → próximo ítem
    $('tablaLineas').addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      // En el destino: Enter pasa al campo siguiente; Shift+Enter hace un renglón nuevo
      if (e.target.tagName === 'TEXTAREA' && (e.shiftKey || /\n/.test(e.target.value))) return;
      if (e.target.tagName !== 'INPUT' && e.target.tagName !== 'TEXTAREA') return;
      e.preventDefault();
      var tr = e.target.closest('tr[data-i]'), campo = e.target.dataset.campo, esU = S.contrato.tipo === 'u';
      if (campo === 'codigo') { e.target.blur(); return; }
      if (campo === 'unidades') { tr.querySelector('[data-campo="escuela"]').focus(); return; }
      if (campo === 'escuela' && tr.querySelector('[data-campo="obs"]')) { tr.querySelector('[data-campo="obs"]').focus(); return; }
      if (campo === 'escuela' || campo === 'obs' || campo === 'ajuste') {
        if (!esU) { $('buscarItem').focus(); return; }
        var sig = tr.nextElementSibling && tr.nextElementSibling.querySelector('[data-campo="unidades"]');
        if (sig) sig.focus(); else $('btnGuardar').focus();
      }
    });
    $('tablaLineas').addEventListener('click', function (e) {
      var ar = e.target.closest('[data-armar]'); if (ar) { abrirArmador(+ar.dataset.armar); return; }
      var q = e.target.closest('[data-quitar]'), o = e.target.closest('[data-otra]');
      if (q) {
        var iq = +q.dataset.quitar;
        S.lineas.splice(iq, 1);
        if (S.errorCarga && S.errorCarga.indice != null) S.errorCarga.indice = S.errorCarga.indice === iq ? null : (S.errorCarga.indice > iq ? S.errorCarga.indice - 1 : S.errorCarga.indice);
        pintarLineas();
      }
      if (o) { var l = S.lineas[+o.dataset.otra]; S.lineas.splice(+o.dataset.otra + 1, 0, { clase: 'normal', ren: l.ren, unidades: '', escuela: '' }); pintarLineas(); }
    });
    $('colaPendiente').addEventListener('click', function (e) {
      if (e.target.closest('[data-reintentar]')) reintentar();
      var rc = e.target.closest('[data-recuperar]'); if (rc) recuperar(rc.dataset.recuperar);
      var d = e.target.closest('[data-descartar]');
      if (d && confirmarTexto()) { Datos.descartar(d.dataset.descartar); pintarCola(); }
    });

    // contratos
    ['filtroContratos', 'filtroAnio', 'filtroEstado'].forEach(function (id) { $(id).addEventListener('input', pintarContratos); });
    $('listaContratos').addEventListener('toggle', function (e) {
      var d = e.target;
      if (d.dataset.contrato && d.open) detalleContrato(d);
      if (d.classList.contains('anio-grupo') && !S.forzarAbiertos) {
        var a = abiertosGuardados().filter(function (x) { return x !== d.dataset.anio; });
        if (d.open) a.push(d.dataset.anio);
        try { localStorage.setItem('facturacion-anios-abiertos', JSON.stringify(a)); } catch (err) {}
      }
    }, true);
    document.querySelector('#tab-contratos .botones-informe').addEventListener('click', function (e) {
      var b = e.target.closest('[data-informe]'); if (b) informe(b);
    });
    $('btnVerTodos').addEventListener('click', verTodos);
    $('listaContratos').addEventListener('click', function (e) {
      var inf = e.target.closest('[data-informe]'); if (inf) { informe(inf); return; }
      var bt = e.target.closest('[data-cargar]'); if (!bt) return;
      irA('cargar'); $('buscarContrato').value = '';
      elegirContrato(bt.dataset.cargar);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    // facturas
    ['filtroFacturas', 'filtroRevisar', 'fOrden'].concat(CAMPOS_FILTRO.map(function (c) { return c.id; })).forEach(function (id) {
      $(id).addEventListener('input', function () { S.verFacturas = 50; pintarFacturas(); });
    });
    $('btnFiltros').addEventListener('click', function () {
      var abrir = $('panelFiltros').hidden;
      $('panelFiltros').hidden = !abrir;
      $('btnFiltros').setAttribute('aria-expanded', abrir ? 'true' : 'false');
      try { localStorage.setItem('facturacion-filtros-abiertos', abrir ? '1' : ''); } catch (e) {}
    });
    try { if (localStorage.getItem('facturacion-filtros-abiertos')) { $('panelFiltros').hidden = false; $('btnFiltros').setAttribute('aria-expanded', 'true'); } } catch (e) {}
    $('panelFiltros').addEventListener('click', function (e) {
      var a = e.target.closest('[data-atajo]'); if (!a) return;
      atajoFecha(a.dataset.atajo); S.verFacturas = 50; pintarFacturas();
    });
    $('chipsFiltros').addEventListener('click', function (e) {
      var c = e.target.closest('[data-quitar-filtro]');
      if (c) { $(c.dataset.quitarFiltro).value = ''; }
      if (e.target.closest('[data-limpiar-filtros]')) CAMPOS_FILTRO.forEach(function (x) { $(x.id).value = ''; });
      if (c || e.target.closest('[data-limpiar-filtros]')) { S.verFacturas = 50; pintarFacturas(); }
    });
    $('listaFacturas').addEventListener('toggle', function (e) { if (e.target.open) detalleFactura(e.target); }, true);
    $('listaFacturas').addEventListener('click', function (e) {
      if (e.target.id === 'btnVerMas') { S.verFacturas += 50; pintarFacturas(); }
      var p = e.target.closest('[data-imprimir]'); if (p) abrirImprimir(S.gruposFactura[+p.dataset.imprimir], p.dataset.imprimir);
      var v = e.target.closest('[data-ver-filas]'); if (v) verEnPlanilla(v.dataset.verTipo, v.dataset.verFilas);
      var det = e.target.closest('details[data-grupo]');
      if (e.target.closest('[data-editar]')) editarFactura(det);
      if (e.target.closest('[data-cancelar-edicion]')) cerrarEdicion(det);
      var are = e.target.closest('[data-armar-ed]'); if (are) abrirArmadorEdicion(are);
      var pe = e.target.closest('[data-pdf-ed]');
      if (pe) {
        var inpPdf = pe.parentNode.querySelector('[data-pago="pdf"]'), sel = document.createElement('input');
        sel.type = 'file'; sel.accept = 'application/pdf,.pdf';
        sel.addEventListener('change', function () {
          if (!sel.files[0]) return;
          pe.disabled = true; pe.textContent = '⏳ Subiendo…';
          elegirPdf(sel.files[0], function (r) {
            pe.disabled = false; pe.textContent = '📎 Subir PDF';
            if (!r) return;
            inpPdf.value = r.url; inpPdf.dataset.nombre = r.nombre;
            toast('📎 PDF subido. Tocá 💾 Guardar cambios para que quede en la factura.', 'ok');
          });
        });
        sel.click();
      }
      if (e.target.closest('[data-guardar-edicion]')) guardarEdicion(det);
      var el = e.target.closest('[data-eliminar]'); if (el) eliminarFactura(el);
      var q = e.target.closest('[data-quitar-linea]');
      if (q) {
        var tr = q.closest('tr'); tr.classList.toggle('quitada');
        q.textContent = tr.classList.contains('quitada') ? '↩' : '✕';
        q.title = tr.classList.contains('quitada') ? 'No quitar' : 'Quitar esta línea de la factura';
        recalcularEdicion(tr.closest('.editar-factura'));
      }
    });
    $('listaFacturas').addEventListener('input', function (e) {
      var caja = e.target.closest('.editar-factura'); if (caja && e.target.dataset.ed) recalcularEdicion(caja);
      // Noe: el remito de arriba se copia a todas las líneas
      if (caja && e.target.dataset.cab === 'remito') caja.querySelectorAll('[data-ed="remito"]').forEach(function (inp) { inp.value = e.target.value; });
    });
    $('impQue').addEventListener('change', mostrarLeyendas);
    $('btnPedido').addEventListener('click', abrirPedido);
    $('entPedido').addEventListener('change', function () { entAbiertas = {}; entEditando = null; pintarListaEntregas(); });
    $('entLista').addEventListener('toggle', function (e) { var d = e.target; if (d.dataset && d.dataset.entInst != null) entAbiertas[d.dataset.entInst] = d.open; }, true);
    $('entMes').addEventListener('change', pintarListaEntregas);
    $('entLista').addEventListener('click', function (e) {
      if (($('entPedido').value || '').indexOf('c:') === 0) return;
      var t = e.target, L = pedidosLista(), p = L[+$('entPedido').value || 0]; if (!p) return;
      var b;
      if ((b = t.closest('[data-ent-marcar]'))) { entEditando = +b.dataset.entMarcar; entAbiertas[entEditando] = true; pintarListaEntregas(); var x = document.querySelector('#entLista .ent-cant'); if (x) x.focus(); return; }
      if (t.closest('[data-ent-cancelar]')) { entEditando = null; pintarListaEntregas(); return; }
      if ((b = t.closest('[data-ent-todo]'))) { document.querySelectorAll('#entLista .ent-cant').forEach(function (inp) { var fl = +inp.dataset.falta; inp.value = fl > 0 ? fl : ''; }); return; }
      if ((b = t.closest('[data-ent-guardar]'))) {
        var i = +b.dataset.entGuardar, nota = ($('entNota') || {}).value || '', filas = [];
        var malas = false;
        document.querySelectorAll('#entLista .ent-cant').forEach(function (inp) {
          var v = inp.value.trim(); if (!v) return;
          var n = leerNum(v); if (!(n > 0)) { malas = true; return; }
          filas.push({ pestana: p.pestana, adj: p.adj, inst: p.instituciones[i], ren: inp.dataset.entRen, cant: n, nota: nota.trim() });
        });
        if (malas) { toast('⚠️ Hay cantidades que no son números mayores a 0', 'error'); return; }
        var demas = [];
        document.querySelectorAll('#entLista .ent-cant').forEach(function (inp) { var n = leerNum(inp.value.trim() || '0'); if (n > 0 && n > +inp.dataset.falta) demas.push(inp.getAttribute('aria-label').replace(/^.*renglón /, '')); });
        if (demas.length && !confirm('En ' + (demas.length === 1 ? 'el renglón ' : 'los renglones ') + demas.join(', ') + ' ponés más de lo que falta entregar. ¿Guardo igual?')) return;
        if (!filas.length) { toast('⚠️ Poné al menos una cantidad entregada', 'error'); return; }
        b.disabled = true;
        Datos.entregas({ op: 'marcar', filas: filas }).then(function (r) {
          D.entregasManuales = r.entregas; entEditando = null; entAbiertas[i] = true;
          pintarListaEntregas(); toast('📝 Entrega marcada: ' + p.instituciones[i] + ' · ' + filas.length + (filas.length === 1 ? ' renglón' : ' renglones'), 'ok');
        }).catch(function (err) { b.disabled = false; toast('❌ No se pudo guardar: ' + err.message, 'error'); });
        return;
      }
      if ((b = t.closest('[data-ent-borrar]'))) {
        var ii = +b.dataset.inst;
        if (!confirm('¿Borro esta entrega marcada a mano?')) return;
        b.disabled = true;
        Datos.entregas({ op: 'borrar', filas: b.dataset.entBorrar.split(',').map(Number), pestana: p.pestana, inst: p.instituciones[ii] }).then(function (r) {
          D.entregasManuales = r.entregas; entAbiertas[ii] = true; pintarListaEntregas(); toast('🗑 Marca borrada', 'ok');
        }).catch(function (err) { b.disabled = false; toast('❌ ' + err.message, 'error'); });
      }
    });
    if (window.PlanContrato) PlanContrato.iniciar({
      esc: esc, toast: toast, normal: normal, leerNum: leerNum, plata: plata, numero: numero, nombre: nombre, esNoe: esNoe,
      D: function () { return D; }, contratos: function () { return contratos; }, facturasDelContrato: facturasDelContrato,
      claveRen: claveRen, normCodigo: normCodigo, pintarEntregas: pintarEntregas
    });
    if (window.Planificacion) Planificacion.iniciar({
      esc: esc, toast: toast, toastGirando: toastGirando, quitarToastGirando: quitarToastGirando, plata: plata, numero: numero,
      normal: normal, leerNum: leerNum, usuario: usuario, D: function () { return D; }, recargar: function () { return leer({ fondo: true }); },
      pedidosLista: pedidosLista, contratoDePedido: contratoDePedido, mismoProveedor: mismoProveedor
    });
    S.marcadas = {};
    $('btnMulti').addEventListener('click', function () { modoMulti(!S.multi); });
    $('multiCancelar').addEventListener('click', function () { modoMulti(false); });
    $('multiNinguna').addEventListener('click', function () { S.marcadas = {}; pintarFacturas(); pintarBarraMulti(); });
    $('multiTodas').addEventListener('click', function () {
      (S.gruposFactura || []).slice(0, S.verFacturas).forEach(function (g) { if (!g.provisoria) S.marcadas[claveGrupo(g)] = true; });
      pintarFacturas(); pintarBarraMulti();
    });
    $('multiImprimir').addEventListener('click', abrirImprimirVarias);
    $('listaFacturas').addEventListener('change', function (e) {
      var m = e.target.closest('[data-marca]'); if (!m) return;
      var g = S.gruposFactura[+m.dataset.marca]; if (!g) return;
      if (m.checked) S.marcadas[claveGrupo(g)] = true; else delete S.marcadas[claveGrupo(g)];
      pintarBarraMulti();
    });
    $('entBuscar').addEventListener('input', pintarListaEntregas);
    $('entEstado').addEventListener('change', pintarListaEntregas);
    $('pedCerrar').addEventListener('click', function () { $('dlgPedido').close(); });
    $('pedBuscar').addEventListener('input', pintarListaPedido);
    $('pedBuscar').addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return; e.preventDefault();
      var b = $('pedLista').querySelectorAll('[data-ped-inst]'); if (b.length === 1) b[0].click();
    });
    $('pedLista').addEventListener('click', function (e) {
      var b = e.target.closest('[data-ped-inst]'); if (!b) return;
      var ped = pedidoDe(S.contrato), i = +b.dataset.pedInst, nm = ped.instituciones[i];
      aplicarPedido(pedidoDeInst(ped, [i]), nm, '', 'Se cargó el pedido de ' + nm + '. Completá N° de factura, remito y fecha.');
    });
    $('pedLista').addEventListener('change', function () {
      $('pedVarias').disabled = !$('pedLista').querySelectorAll('[data-ped-marca]:checked').length;
    });
    $('pedVarias').addEventListener('click', function () {
      var ped = pedidoDe(S.contrato);
      var idx = Array.prototype.map.call($('pedLista').querySelectorAll('[data-ped-marca]:checked'), function (x) { return +x.dataset.pedMarca; });
      if (!idx.length) return;
      if (idx.length === 1) { var nm = ped.instituciones[idx[0]]; aplicarPedido(pedidoDeInst(ped, idx), nm, '', 'Se cargó el pedido de ' + nm + '.'); return; }
      var nombres = idx.map(function (i) { return ped.instituciones[i]; });
      aplicarPedido(pedidoDeInst(ped, idx), '', 'Entrega en ' + idx.length + ' instituciones: ' + nombres.join(', '), 'Se sumó el pedido de ' + idx.length + ' instituciones.');
    });
    $('pedFalta').addEventListener('click', pedidoQueFalta);
    document.querySelectorAll('.chips-leyenda').forEach(function (c) {
      c.addEventListener('click', function (e) { var b = e.target.closest('[data-leyenda]'); if (b) { $(c.dataset.para).value = b.dataset.leyenda; $(c.dataset.para).focus(); } });
    });
    $('dlgImprimir').addEventListener('close', function () {
      var v = $('dlgImprimir').returnValue;
      $('lblImpFecha').textContent = 'Fecha del memo (solo para imprimir desde acá)';
      if (v === 'ok') imprimir();
      else if (v === 'drive') guardarEnDrive();
      else S.imprimirVarias = null;
    });
    window.addEventListener('afterprint', function () { $('areaImpresion').innerHTML = ''; });

    // cola de envíos
    Datos.alCambiar(function (ev) {
      if (ev.tipo === 'guardado' || ev.tipo === 'error' || ev.tipo === 'reintento') {
        var quedan = Datos.pendientes().filter(function (x) { return !x.pausado; }).length;
        if (!quedan || ev.tipo !== 'guardado') finReintento();
      }
      if (ev.tipo === 'guardado') { S.guardadas = S.guardadas || {}; S.guardadas[ev.pedido.idEnvio] = true; }
      if (ev.tipo === 'guardado') {
        toast(ev.duplicado ? 'ℹ️ La factura ' + ev.pedido.cabecera.factura + ' ya estaba guardada' : '✅ Factura ' + ev.pedido.cabecera.factura + ' guardada en la planilla', 'ok');
        if (ev.advertencia) toast('ℹ️ Se guardó bien, pero ' + ev.advertencia.charAt(0).toLowerCase() + ev.advertencia.slice(1) + '. Se ve en Estado del sistema.');
        var viejo = document.querySelector('#avisosLado [data-clave="err-' + ev.pedido.idEnvio + '"]'); if (viejo) viejo.remove();
        leer();
      }
      if (ev.tipo === 'error') alFallarEnvio(ev.pedido);
      if (S.provisorias && S.provisorias.length && D) { ordenarProvisorias(false); $('cuentaFacturas').textContent = agruparFacturas(D.facturas).length; pintarFacturas(); }
      if (ev.tipo === 'reintento') toast('⏳ Sin conexión con la planilla, reintento en un rato…');
      pintarCola();
    });

    // Arranque: si hay una copia guardada, se muestra al instante; se lee la planilla solo si es vieja
    var copia = Datos.copiaGuardada();
    if (copia) {
      var minutos = (Date.now() - copia.leidoEn) / 60000;
      var vieja = !(minutos >= 0 && minutos < MINUTOS_COPIA);
      usarDatos(copia.datos, { copia: true, leyendo: vieja });
      restaurarBorrador(); S.borradorListo = true;
      Datos.procesar();
      if (vieja) leer({ fondo: true });
    } else {
      leer().then(function () { if (D && D.contratos) restaurarBorrador(); S.borradorListo = true; Datos.procesar(); });
    }
    // Cuando se cierra una factura abierta, si había datos nuevos pendientes se repinta la lista
    $('listaFacturas').addEventListener('toggle', function () {
      if (S.repintarFacturas && !hayAlgoAbierto()) setTimeout(function () { if (S.repintarFacturas && !hayAlgoAbierto()) { S.repintarFacturas = false; pintarFacturas(); } }, 0);
    }, true);
  }

  // Sin alert(): el descarte pide una segunda confirmación con el propio botón
  var confirmarHasta = 0;
  function confirmarTexto() {
    if (Date.now() < confirmarHasta) { confirmarHasta = 0; return true; }
    confirmarHasta = Date.now() + 4000;
    toast('Tocá "Descartar" otra vez para borrar este envío sin guardarlo');
    return false;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
