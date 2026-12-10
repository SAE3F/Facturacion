/* Informes de contratos (NUEVO 1.18.0)
   Informe.excel(datos) → descarga un .xlsx con una hoja "Resumen" y una hoja por contrato.
   Informe.pdf(datos, caja) → arma el informe en la caja de impresión y abre Imprimir (Guardar como PDF).
   datos = { planilla, equipo, conPagos, lblDestino, filtros, usuario,
             contratos: [{ nombre, c (contrato con renglones/ítems y avance), facturas (líneas), nFacturas, estadoTxt }] }
   La librería de Excel (js/vendor/exceljs.min.js) se carga recién la primera vez que se pide un Excel. */
(function () {
  'use strict';

  var PAGOS = [
    { k: 'conta', t: 'Ingreso Contaduría', tipo: 'fecha' },
    { k: 'op', t: 'N° OP', tipo: 'texto' },
    { k: 'montoOp', t: 'Monto OP', tipo: 'plata' },
    { k: 'fechaPago', t: 'Fecha de pago', tipo: 'fecha' },
    { k: 'pdf', t: 'PDF factura', tipo: 'pdf' },
    { k: 'notas', t: 'Notas', tipo: 'texto' }
  ];

  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function num(n) { n = Number(n); return isFinite(n) ? n : 0; }
  function plata(n) { return '$ ' + num(n).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function plataCorta(n) { return '$ ' + Math.round(num(n)).toLocaleString('es-AR'); }
  function cant(n) { return num(n).toLocaleString('es-AR', { maximumFractionDigits: 2 }); }
  function pct(n) { return (num(n) * 100).toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%'; }
  function sinComilla(t) { return String(t == null ? '' : t).replace(/^'/, ''); }
  function fechaTxt(iso) { if (!iso) return ''; var p = String(iso).slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : String(iso); }
  function fechaDate(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
  }
  function ahoraTxt() { return new Date().toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
  function hoyArchivo() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function limpioArchivo(t) { return String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 ._-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80); }
  function pdfUrl(f) { return f.pdfUrl || (/^https?:/i.test(f.pdf || '') ? f.pdf : ''); }
  function destino(f) { return [f.escuela, f.obs].filter(function (x) { return String(x || '').trim(); }).join(' · '); }

  // Renglones / ítems que van en el informe: unidades = todos; ítems = solo los usados (la lista de precios puede ser enorme)
  function filasContrato(c) {
    if (c.tipo === 'u') return c.renglones.map(function (r) { return { cod: r.renglon, det: r.detalle, contr: r.unidades, fact: r.ejecutadas, quedan: r.restantes, precio: r.precio, monto: r.ejecutado }; });
    if (c.tipo === 'i') return c.items.filter(function (r) { return r.ejecutadas; }).sort(function (a, b) { return b.ejecutado - a.ejecutado; })
      .map(function (r) { return { cod: r.item, det: r.detalle, contr: null, fact: r.ejecutadas, quedan: null, precio: r.precio, monto: r.ejecutado }; });
    return [];
  }

  // ============================================================ EXCEL
  var cargaLib = null;
  function libreria() {
    if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
    if (cargaLib) return cargaLib;
    cargaLib = new Promise(function (ok, mal) {
      var s = document.createElement('script');
      s.src = 'js/vendor/exceljs.min.js?v=4.4.0';
      s.onload = function () { window.ExcelJS ? ok(window.ExcelJS) : mal(new Error('no se cargó la librería de Excel')); };
      s.onerror = function () { cargaLib = null; mal(new Error('no se pudo cargar la librería de Excel (¿sin conexión?)')); };
      document.head.appendChild(s);
    });
    return cargaLib;
  }

  var AZUL = 'FF0E2A49', GRIS = 'FFE6ECF3', ROJO = 'FFFBE3E3', NARANJA = 'FFFDF0DC', CELESTE = 'FFE3EEFB';
  var F_PLATA = '"$" #,##0.00', F_PLATA0 = '"$" #,##0', F_CANT = '#,##0.##', F_PCT = '0.0%', F_FECHA = 'dd/mm/yyyy';
  function relleno(c) { return { type: 'pattern', pattern: 'solid', fgColor: { argb: c } }; }
  var BORDE = { top: { style: 'thin', color: { argb: 'FFBFC7D2' } }, bottom: { style: 'thin', color: { argb: 'FFBFC7D2' } }, left: { style: 'thin', color: { argb: 'FFBFC7D2' } }, right: { style: 'thin', color: { argb: 'FFBFC7D2' } } };

  // Escribe una tabla: columnas [{ t, w, f (formato), k }], filas = arrays. Devuelve { desde, hasta } (filas de datos)
  function tabla(ws, fila, cols, filas, op) {
    op = op || {};
    var cab = ws.getRow(fila);
    cols.forEach(function (c, i) {
      var cel = cab.getCell(i + 1);
      cel.value = c.t; cel.font = { bold: true, color: { argb: AZUL } }; cel.fill = relleno(GRIS); cel.border = BORDE;
      cel.alignment = { vertical: 'middle', wrapText: true, horizontal: c.f ? 'right' : 'left' };
    });
    cab.height = 30;
    filas.forEach(function (vals, j) {
      var r = ws.getRow(fila + 1 + j);
      vals.forEach(function (v, i) {
        var cel = r.getCell(i + 1);
        cel.value = v;
        if (cols[i].f) cel.numFmt = cols[i].f;
        cel.border = BORDE;
        cel.alignment = { vertical: 'top', wrapText: !!cols[i].ajustar };
        if (op.color && op.color[j]) cel.fill = relleno(op.color[j]);
      });
    });
    return { desde: fila + 1, hasta: fila + filas.length };
  }
  function filaTotal(ws, fila, cols, sumar, rango, texto) {
    var r = ws.getRow(fila);
    r.getCell(1).value = texto || 'TOTAL';
    cols.forEach(function (c, i) {
      var cel = r.getCell(i + 1);
      cel.font = { bold: true }; cel.fill = relleno(GRIS); cel.border = BORDE;
      if (sumar.indexOf(i) >= 0 && rango.hasta >= rango.desde) {
        var L = ws.getColumn(i + 1).letter;
        cel.value = { formula: 'SUM(' + L + rango.desde + ':' + L + rango.hasta + ')' };
        cel.numFmt = c.f;
      }
    });
  }
  function anchos(ws, cols) { cols.forEach(function (c, i) { ws.getColumn(i + 1).width = c.w || 14; }); }
  function titulo(ws, texto, sub, nCols) {
    ws.getCell('A1').value = texto; ws.getCell('A1').font = { bold: true, size: 14, color: { argb: AZUL } };
    ws.getCell('A2').value = sub; ws.getCell('A2').font = { size: 9, color: { argb: 'FF555555' } };
    if (nCols > 1) { ws.mergeCells(1, 1, 1, nCols); ws.mergeCells(2, 1, 2, nCols); }
  }
  function nombreHoja(t, usados) {
    var base = String(t).replace(/[\[\]:*?\/\\]/g, ' ').replace(/^SAE\s+/i, '').replace(/\s+/g, ' ').trim().slice(0, 28) || 'Contrato';
    var n = base, i = 2;
    while (usados[n.toLowerCase()]) { n = base.slice(0, 26) + ' ' + i++; }
    usados[n.toLowerCase()] = true;
    return n;
  }

  function excel(datos) {
    return libreria().then(function (ExcelJS) {
      var wb = new ExcelJS.Workbook();
      wb.creator = datos.usuario || 'SAE Facturación'; wb.created = new Date();
      var usados = { resumen: true };
      var sub = datos.planilla + ' · generado el ' + ahoraTxt() + (datos.filtros ? ' · filtros: ' + datos.filtros : '');

      // ---- Resumen
      var ws = wb.addWorksheet('Resumen', { views: [{ state: 'frozen', ySplit: 4 }], pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 } });
      var cols = [{ t: 'Contrato', w: 40, ajustar: true }, { t: 'Proveedor', w: 32, ajustar: true }, { t: 'SUM', w: 8 }, { t: 'OC', w: 8 }, { t: 'Año', w: 7 },
        { t: 'Total', w: 17, f: F_PLATA0 }, { t: 'Facturado', w: 17, f: F_PLATA0 }, { t: 'Disponible', w: 17, f: F_PLATA0 }, { t: '% facturado', w: 11, f: F_PCT },
        { t: 'Estado', w: 15 }, { t: 'Facturas', w: 9, f: '0' }];
      titulo(ws, 'Informe de contratos · ' + datos.equipo, sub, cols.length);
      var colores = datos.contratos.map(function (x) { return x.c.estado === 'pasado' ? ROJO : x.c.estado === 'alerta' ? NARANJA : x.c.estado === 'flexible' ? CELESTE : null; });
      var r = tabla(ws, 4, cols, datos.contratos.map(function (x) {
        var c = x.c;
        return [x.nombre, c.proveedor, c.sum, c.oc, c.anio, num(c.total), num(c.ejecutado), num(c.disponible), num(c.pct), x.estadoTxt, x.nFacturas];
      }), { color: colores });
      filaTotal(ws, r.hasta + 1, cols, [5, 6, 7, 10], r);
      ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: r.hasta, column: cols.length } };
      anchos(ws, cols);
      var leyenda = r.hasta + 3;
      ws.getCell('A' + leyenda).value = 'Colores: rojo = pasado del 100% · naranja = más del 90% · celeste = límite flexible. Cada contrato tiene su hoja con renglones y facturas.';
      ws.getCell('A' + leyenda).font = { italic: true, size: 9, color: { argb: 'FF555555' } };

      // ---- Una hoja por contrato
      datos.contratos.forEach(function (x, idx) {
        var c = x.c, nom = nombreHoja(x.nombre + (datos.contratos.some(function (y, j) { return j !== idx && y.nombre === x.nombre; }) ? ' ' + c.anio : ''), usados);
        ws.getCell('A' + (4 + 1 + idx)).value = { text: x.nombre, hyperlink: "#'" + nom.replace(/'/g, "''") + "'!A1" };
        ws.getCell('A' + (4 + 1 + idx)).font = { color: { argb: 'FF1F5FBF' }, underline: true };
        var h = wb.addWorksheet(nom, { pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 } });
        var esU = c.tipo === 'u';
        var colsR = [{ t: esU ? 'Renglón' : 'Ítem', w: 10 }, { t: 'Detalle', w: 48, ajustar: true },
          { t: 'Contratadas', w: 13, f: F_CANT }, { t: 'Facturadas', w: 13, f: F_CANT }, { t: 'Quedan', w: 12, f: F_CANT },
          { t: 'Precio', w: 15, f: F_PLATA }, { t: 'Facturado', w: 17, f: F_PLATA0 }];
        // columnas de facturas (definen el ancho de la hoja)
        var colsF = [{ t: 'Fecha', w: 11, f: F_FECHA }, { t: 'Factura', w: 13 }, { t: 'Remito', w: 11 }, { t: esU ? 'Rengl.' : 'Ítem', w: 9 },
          { t: 'Detalle', w: 34, ajustar: true }, { t: esU ? datos.lblDestino + ' / mes' : 'Escuela · observación', w: 30, ajustar: true },
          { t: 'Cantidad', w: 10, f: F_CANT }, { t: 'Precio', w: 14, f: F_PLATA }, { t: 'Ajuste', w: 12, f: F_PLATA }, { t: 'Monto', w: 16, f: F_PLATA }];
        if (datos.conPagos) PAGOS.forEach(function (p) { colsF.push({ t: p.t, w: p.tipo === 'texto' ? 18 : 14, f: p.tipo === 'fecha' ? F_FECHA : p.tipo === 'plata' ? F_PLATA : undefined, ajustar: p.k === 'notas' }); });
        colsF.push({ t: 'Cargó', w: 22 });
        var nCols = Math.max(colsR.length, colsF.length);
        titulo(h, x.nombre, c.proveedor + ' · SUM ' + c.sum + ' · OC ' + c.oc + ' · ' + c.anio + ' · ' + sub, nCols);
        // datos del contrato
        var dd = [['Total', num(c.total), F_PLATA0], ['Facturado', num(c.ejecutado), F_PLATA0], ['Disponible', num(c.disponible), F_PLATA0], ['% facturado', num(c.pct), F_PCT], ['Estado', x.estadoTxt], ['Facturas', x.nFacturas, '0']];
        dd.forEach(function (d, i) {
          var a = h.getCell(4, 1 + i * 2), b = h.getCell(4, 2 + i * 2);
          a.value = d[0]; a.font = { bold: true, color: { argb: AZUL } };
          b.value = d[1]; if (d[2]) b.numFmt = d[2]; b.font = { bold: true };
          if (d[0] === 'Estado' && c.estado !== 'ok') b.fill = relleno(c.estado === 'pasado' ? ROJO : c.estado === 'alerta' ? NARANJA : CELESTE);
        });
        var fila = 6;
        var fr = filasContrato(c);
        if (fr.length) {
          h.getCell(fila, 1).value = esU ? 'Renglones del contrato' : 'Ítems usados (' + fr.length + ' de ' + c.items.length + ' en la lista de precios)';
          h.getCell(fila, 1).font = { bold: true, size: 12, color: { argb: AZUL } };
          var rr = tabla(h, fila + 1, colsR, fr.map(function (z) { return [z.cod, z.det, z.contr, z.fact, z.quedan, num(z.precio), num(z.monto)]; }),
            { color: fr.map(function (z) { return z.quedan != null && z.quedan < 0 ? ROJO : null; }) });
          filaTotal(h, rr.hasta + 1, colsR, [6], rr);
          fila = rr.hasta + 3;
        }
        h.getCell(fila, 1).value = 'Facturas (' + x.nFacturas + ' · ' + x.facturas.length + ' líneas)';
        h.getCell(fila, 1).font = { bold: true, size: 12, color: { argb: AZUL } };
        if (x.facturas.length) {
          var rf = tabla(h, fila + 1, colsF, x.facturas.map(function (f) {
            var v = [fechaDate(f.fecha), sinComilla(f.factura), sinComilla(f.remito), f.renglon, f.detalle, destino(f), num(f.unidades), num(f.precio), num(f.ajuste) || null, num(f.monto)];
            if (datos.conPagos) PAGOS.forEach(function (p) {
              var val = f[p.k];
              if (p.tipo === 'fecha') v.push(fechaDate(val));
              else if (p.tipo === 'plata') v.push(val === '' || val == null ? null : num(val));
              else if (p.tipo === 'pdf') { var u = pdfUrl(f); v.push(u ? { text: f.pdf && !/^https?:/i.test(f.pdf) ? f.pdf : 'Abrir PDF', hyperlink: u } : (f.pdf || null)); }
              else v.push(val == null ? '' : String(val));
            });
            v.push(f.usuario || '');
            return v;
          }));
          filaTotal(h, rf.hasta + 1, colsF, [9], rf);
          h.views = [{ state: 'frozen', ySplit: 0 }];
        } else {
          h.getCell(fila + 1, 1).value = 'Todavía no hay facturas cargadas para este contrato.';
        }
        // anchos: el mayor de cada columna entre las dos tablas
        for (var i = 0; i < nCols; i++) h.getColumn(i + 1).width = Math.max((colsR[i] || {}).w || 0, (colsF[i] || {}).w || 0, 10);
      });

      return wb.xlsx.writeBuffer().then(function (buf) {
        var nombre = limpioArchivo('Informe ' + (datos.contratos.length === 1 ? datos.contratos[0].nombre : datos.equipo + ' contratos') + ' ' + hoyArchivo()) + '.xlsx';
        var blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = nombre;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000);
        return nombre;
      });
    });
  }

  // ============================================================ PDF (imprimir)
  function cabecera(datos, tituloTxt, sub) {
    return '<div class="inf-cab"><div><h1>' + esc(tituloTxt) + '</h1><div class="inf-sub">' + esc(sub) + '</div></div>' +
      '<img src="assets/logo_3f_96.png" alt=""></div>';
  }
  function pdf(datos, caja) {
    var sub = datos.planilla + ' · ' + ahoraTxt() + (datos.filtros ? ' · filtros: ' + datos.filtros : '');
    var html = '<div class="informe">';
    var unico = datos.contratos.length === 1;
    if (!unico) {
      var t = { total: 0, fact: 0, disp: 0, n: 0 };
      html += '<section class="inf-hoja">' + cabecera(datos, 'Informe de contratos · ' + datos.equipo, sub) +
        '<table><thead><tr><th>Contrato</th><th>Proveedor</th><th>SUM</th><th>OC</th><th>Año</th><th class="num">Total</th><th class="num">Facturado</th><th class="num">Disponible</th><th class="num">%</th><th>Estado</th><th class="num">Facturas</th></tr></thead><tbody>' +
        datos.contratos.map(function (x) {
          var c = x.c; t.total += num(c.total); t.fact += num(c.ejecutado); t.disp += num(c.disponible); t.n += x.nFacturas;
          var cl = c.estado === 'pasado' ? 'inf-rojo' : c.estado === 'alerta' ? 'inf-naranja' : c.estado === 'flexible' ? 'inf-azul' : '';
          return '<tr class="' + cl + '"><td>' + esc(x.nombre) + '</td><td>' + esc(c.proveedor) + '</td><td>' + esc(c.sum) + '</td><td>' + esc(c.oc) + '</td><td>' + esc(c.anio) + '</td>' +
            '<td class="num">' + plataCorta(c.total) + '</td><td class="num">' + plataCorta(c.ejecutado) + '</td><td class="num">' + plataCorta(c.disponible) + '</td><td class="num">' + pct(c.pct) + '</td><td>' + esc(x.estadoTxt) + '</td><td class="num">' + x.nFacturas + '</td></tr>';
        }).join('') +
        '<tr class="inf-total"><td colspan="5">TOTAL (' + datos.contratos.length + ' contratos)</td><td class="num">' + plataCorta(t.total) + '</td><td class="num">' + plataCorta(t.fact) + '</td><td class="num">' + plataCorta(t.disp) + '</td><td class="num">' + (t.total ? pct(t.fact / t.total) : '') + '</td><td></td><td class="num">' + t.n + '</td></tr>' +
        '</tbody></table><div class="inf-pie">Colores: rojo = pasado del 100% · naranja = más del 90% · celeste = límite flexible. En las páginas siguientes, el detalle de cada contrato.</div></section>';
    }
    datos.contratos.forEach(function (x) {
      var c = x.c, esU = c.tipo === 'u', fr = filasContrato(c);
      html += '<section class="inf-hoja">' + cabecera(datos, x.nombre, c.proveedor + ' · SUM ' + c.sum + ' · OC ' + c.oc + ' · ' + c.anio + (unico ? ' · ' + sub : '')) +
        '<div class="inf-datos">' + [['Total', plataCorta(c.total)], ['Facturado', plataCorta(c.ejecutado)], ['Disponible', plataCorta(c.disponible)], ['% facturado', pct(c.pct)], ['Estado', x.estadoTxt], ['Facturas', x.nFacturas]]
          .map(function (d) { return '<div><span>' + d[0] + '</span><strong>' + esc(d[1]) + '</strong></div>'; }).join('') + '</div>';
      if (fr.length) {
        var sumR = fr.reduce(function (s, z) { return s + num(z.monto); }, 0);
        html += '<h2>' + (esU ? 'Renglones del contrato' : 'Ítems usados (' + fr.length + ' de ' + c.items.length + ')') + '</h2>' +
          '<table><thead><tr><th>' + (esU ? 'Rengl.' : 'Ítem') + '</th><th>Detalle</th>' + (esU ? '<th class="num">Contratadas</th>' : '') + '<th class="num">Facturadas</th>' + (esU ? '<th class="num">Quedan</th>' : '') + '<th class="num">Precio</th><th class="num">Facturado</th></tr></thead><tbody>' +
          fr.map(function (z) {
            return '<tr' + (z.quedan != null && z.quedan < 0 ? ' class="inf-rojo"' : '') + '><td>' + esc(z.cod) + '</td><td>' + esc(z.det) + '</td>' + (esU ? '<td class="num">' + cant(z.contr) + '</td>' : '') +
              '<td class="num">' + cant(z.fact) + '</td>' + (esU ? '<td class="num">' + cant(z.quedan) + '</td>' : '') + '<td class="num">' + plata(z.precio) + '</td><td class="num">' + plataCorta(z.monto) + '</td></tr>';
          }).join('') + '<tr class="inf-total"><td colspan="' + (esU ? 6 : 4) + '">TOTAL</td><td class="num">' + plataCorta(sumR) + '</td></tr></tbody></table>';
      }
      html += '<h2>Facturas (' + x.nFacturas + ' · ' + x.facturas.length + ' líneas)</h2>';
      if (!x.facturas.length) html += '<p>Todavía no hay facturas cargadas para este contrato.</p>';
      else {
        var sumF = 0;
        html += '<table><thead><tr><th>Fecha</th><th>Factura</th><th>Remito</th><th>' + (esU ? 'Rengl.' : 'Ítem') + '</th><th>Detalle</th><th>' + (esU ? esc(datos.lblDestino) + ' / mes' : 'Escuela · obs.') + '</th><th class="num">Cant.</th><th class="num">Precio</th><th class="num">Ajuste</th><th class="num">Monto</th>' +
          (datos.conPagos ? '<th>Contaduría</th><th>OP</th><th class="num">Monto OP</th><th>Pago</th><th>PDF</th>' : '') + '</tr></thead><tbody>' +
          x.facturas.map(function (f) {
            sumF += num(f.monto);
            return '<tr><td>' + fechaTxt(f.fecha) + '</td><td>' + esc(sinComilla(f.factura)) + '</td><td>' + esc(sinComilla(f.remito)) + '</td><td>' + esc(f.renglon) + '</td><td>' + esc(f.detalle) + '</td><td>' + esc(destino(f)) + '</td>' +
              '<td class="num">' + cant(f.unidades) + '</td><td class="num">' + plata(f.precio) + '</td><td class="num">' + (num(f.ajuste) ? plata(f.ajuste) : '') + '</td><td class="num">' + plata(f.monto) + '</td>' +
              (datos.conPagos ? '<td>' + fechaTxt(f.conta) + '</td><td>' + esc(f.op || '') + '</td><td class="num">' + (f.montoOp !== '' && f.montoOp != null ? plata(f.montoOp) : '') + '</td><td>' + fechaTxt(f.fechaPago) + '</td><td>' + (pdfUrl(f) || f.pdf ? '✓' : '') + '</td>' : '') + '</tr>';
          }).join('') +
          '<tr class="inf-total"><td colspan="9">TOTAL FACTURADO</td><td class="num">' + plata(sumF) + '</td>' + (datos.conPagos ? '<td colspan="5"></td>' : '') + '</tr></tbody></table>';
      }
      html += '<div class="inf-pie">' + esc(datos.equipo) + ' · ' + esc(x.nombre) + ' · ' + ahoraTxt() + '</div></section>';
    });
    html += '</div>';
    caja.innerHTML = html;
    // espera a que cargue el logo antes de abrir Imprimir
    var img = caja.querySelector('img'), ya = false;
    var abrir = function () { if (ya) return; ya = true; setTimeout(function () { window.print(); }, 150); };
    if (img && !img.complete) { img.onload = img.onerror = abrir; setTimeout(abrir, 2500); } else abrir();
  }

  window.Informe = { excel: excel, pdf: pdf };
})();
