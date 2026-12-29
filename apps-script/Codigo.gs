/**
 * SAE Facturación · Apps Script
 * Va pegado en la planilla de facturación (Extensiones → Apps Script) y se publica
 * como aplicación web. La página lee y carga facturas a través de este script.
 *
 * Columnas que escribe el script (las demás las calculan las fórmulas de la planilla):
 *   FACTURACION UNIDADES: A fecha · B servicio · C detalle · F OC · G renglón · I unidades ·
 *                         K factura · L remito · M observaciones/escuela · N precio · O ajuste ·
 *                         P id de envío · Q cargado por
 *   FACTURACION ITEMS:    A fecha · B servicio · E OC · F ítem · H unidades · J factura ·
 *                         K remito · L escuela · M observaciones · N precio · O ajuste ·
 *                         P id de envío · Q cargado por
 * La columna REVISAR (R en las dos hojas; el script la busca por su título) la calcula la planilla y el script solo la lee.
 * Este archivo convive con Exportar.gs (menú 🖨️ Exportar PDF), en el mismo proyecto.
 * NUEVO 1.13.0: planificación (crear y editar planes desde la página; con la OC, carga los contratos en la base).
 * NUEVO 1.12.0: pedidos reconocidos solos por el SUM del nombre de la pestaña; adjudicación desde otro cuadro;
 *   sub-renglones de colores aparte.
 * NUEVO 1.11.0: pedidos por institución (pestaña PEDIDOS): la página carga una factura desde el pedido.
 * NUEVO 1.10.0: leyendas del memo y de la orden de servicio (columnas LEYENDA MEMO y LEYENDA ORDEN),
 *   guardadas con la factura; las hojas de memo y orden las toman de la pestaña IMPRESION.
 * NUEVO 1.9.3: remito propio por línea (facturas con un remito por escuela) y la cantidad negativa se rechaza.
 * CAMBIO 1.9.2: el link de los PDF se lee solo hasta la última factura (antes leía miles de filas vacías y la
 *   lectura tardaba tanto que la página daba "La planilla tardó demasiado en responder").
 * CAMBIO 1.9.1: la fila libre se busca por la columna OC (no por SERVICIO): así una nota escrita más abajo
 *   en la columna B no hace que la factura nueva quede lejos, al final de la hoja. Las filas sin OC no se leen como facturas.
 * NUEVO 1.9.0: subir el PDF de la factura desde la página (se guarda en Drive y el link va a PDF FACTURA).
 * NUEVO 1.8.1: borrar instituciones de la lista desde la página.
 * NUEVO 1.8.0: pestaña ESCUELAS con la lista de instituciones del buscador de destinos de la página.
 * NUEVO 1.7.0: el mismo archivo sirve para otras planillas con la misma estructura (por ejemplo la de
 * Suministros). Si la planilla tiene las columnas PDF FACTURA, FECHA INGRESO CONTA, NOTAS, OP, MONTO OP y
 * FECHA PAGO (se buscan por su título), la página las muestra y deja editarlas. Si el proyecto no tiene
 * Exportar.gs o la planilla no tiene la pestaña IMPRESION, la página no ofrece "Guardar en Drive".
 * Nunca escribe en D, E, H, J (unidades) ni en C, D, G, I (ítems): ahí hay fórmulas que se
 * rompen si una celda tiene un valor.
 */

// =====================================================================
// PARTE 1 · Lo que ya estaba en la planilla (bordes y desplegable)
// Cambios marcados con "CAMBIO" o "NUEVO".
// =====================================================================

function onEdit(e) {
  // 1. Bordes para UNIDADES (3 columnas)
  // CAMBIO: en ORDEN DE SERVICIO los encabezados están en la fila 21 (antes decía 23 y
  // las dos primeras filas de datos quedaban sin borde).
  ajustarBordes("ORDEN DE SERVICIO", 21, 1, 3);

  // 2. Bordes para ITEMS (5 columnas)
  ajustarBordes("ORDEN DE SERVICIO ITEMS", 23, 1, 5);

  // 3. Desplegable Inteligente (Solo en Facturación Unidades)
  crearDesplegableDetalle(e);

  // 4. NUEVO: completar OC, renglón/ítem y precio al cargar a mano en la planilla
  completarOcYPrecio(e);
}


// --- FUNCIÓN AUXILIAR 1: LOS BORDES ---
function ajustarBordes(nombreHoja, filaEncabezados, colInicial, numColumnas) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var hoja = ss.getSheetByName(nombreHoja);
  if (!hoja) return;

  var filaDatos = filaEncabezados + 1;
  var maxFilas = hoja.getMaxRows();

  // A. Limpieza de bordes viejos
  if (maxFilas >= filaDatos) {
    var rangoLimpieza = hoja.getRange(filaDatos, colInicial, maxFilas - filaDatos + 1, numColumnas);
    rangoLimpieza.setBorder(false, false, false, false, false, false);
  }

  // B. Detección de filas con datos
  var lastRow = hoja.getLastRow();
  if (lastRow < filaDatos) return;

  // C. Aplicación de nuevos bordes
  var filasConDatos = lastRow - filaDatos + 1;
  var rangoDatos = hoja.getRange(filaDatos, colInicial, filasConDatos, numColumnas);
  rangoDatos.setBorder(true, true, true, true, true, true); 
}


// --- FUNCIÓN AUXILIAR 2: DESPLEGABLES ---
function crearDesplegableDetalle(e) {
  var hojaActiva = e.source.getActiveSheet();
  var nombreHojaEdicion = "FACTURACION UNIDADES"; 
  var nombreHojaBase    = "BASE SUMINISTROS UNIDADES";
  
  // Verificamos que estamos en la hoja correcta
  if (hojaActiva.getName() !== nombreHojaEdicion) return;

  // --- CONFIGURACIÓN DE COLUMNAS ---
  var colServicio = 2; // Columna B (Origen)
  var colDetalle  = 3; // Columna C (Destino del desplegable)

  var rangoEditado = e.range;
  var colEditada = rangoEditado.getColumn();
  
  // Solo actuamos si se edita la columna Servicio (B) y no es encabezado
  if (colEditada !== colServicio) return;
  if (rangoEditado.getRow() < 2) return; 

  var fila = rangoEditado.getRow();
  var valorServicio = hojaActiva.getRange(fila, colServicio).getValue();
  var celdaDetalle  = hojaActiva.getRange(fila, colDetalle);

  // Si se borra el servicio, limpiamos el detalle y salimos
  if (valorServicio === "") {
    celdaDetalle.clearDataValidations().clearContent();
    return;
  }

  // --- BÚSQUEDA EN BASE DE DATOS ---
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var hojaBase = ss.getSheetByName(nombreHojaBase);
  if (!hojaBase) return;

  var ultimaFilaBase = hojaBase.getLastRow();
  if (ultimaFilaBase < 2) return;
  
  // Leemos columnas A(1) a G(7) de la base
  var datosBase = hojaBase.getRange(2, 1, ultimaFilaBase - 1, 7).getValues();

  var opciones = [];

  for (var i = 0; i < datosBase.length; i++) {
    // En la Base: Col A (Servicio) es índice [0], Col G (Detalle) es índice [6]
    var sBase = datosBase[i][0]; 
    var dBase = datosBase[i][6]; 
    
    // Si coincide el servicio, guardamos el detalle
    if (sBase.toString() === valorServicio.toString() && dBase !== "") {
      opciones.push(dBase);
    }
  }

  // --- APLICAR VALIDACIÓN EN COLUMNA C ---
  if (opciones.length > 0) {
    var opcionesUnicas = [...new Set(opciones)]; // Eliminar duplicados
    var regla = SpreadsheetApp.newDataValidation()
      .requireValueInList(opcionesUnicas, true)
      .setAllowInvalid(false)
      .build();
    celdaDetalle.setDataValidation(regla);
  } else {
    // Si no hay opciones, avisamos
    celdaDetalle.clearDataValidations().setValue("Sin opciones");
  }
}


// --- NUEVO · FUNCIÓN AUXILIAR 3: OC, RENGLÓN Y PRECIO ---
// Desde los arreglos, la OC y el renglón ya no los calcula una fórmula: hay que escribirlos.
// Esto los completa solo cuando se carga a mano en la planilla:
//   FACTURACION UNIDADES: al elegir el DETALLE (C) → OC (F), renglón (G) y precio (N).
//   FACTURACION ITEMS:    al elegir el SERVICIO (B) → OC (E); al escribir el ÍTEM (F) → precio (N).
function completarOcYPrecio(e) {
  if (!e || !e.range) return;
  var h = e.range.getSheet();
  var nombre = h.getName();
  if (nombre !== "FACTURACION UNIDADES" && nombre !== "FACTURACION ITEMS") return;

  var f1 = Math.max(2, e.range.getRow());
  var f2 = e.range.getLastRow();
  if (f2 < f1) return;
  var c1 = e.range.getColumn(), c2 = e.range.getLastColumn();
  var toca = function (col) { return c1 <= col && col <= c2; };
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var n = f2 - f1 + 1;

  if (nombre === "FACTURACION UNIDADES") {
    if (!toca(3)) return;
    var base = ss.getSheetByName("BASE SUMINISTROS UNIDADES");
    var datos = base.getRange(2, 1, Math.max(1, base.getLastRow() - 1), 9).getValues();
    var filas = h.getRange(f1, 2, n, 2).getValues();                 // B y C
    var ocRen = [], precio = [];
    filas.forEach(function (r) {
      var serv = String(r[0]).trim(), det = String(r[1]).trim(), hallado = null;
      if (serv && det && det !== "Sin opciones") {
        for (var i = 0; i < datos.length; i++) {
          if (String(datos[i][0]).trim() === serv && String(datos[i][6]).trim() === det) { hallado = datos[i]; break; }
        }
      }
      ocRen.push(hallado ? [hallado[2], hallado[5]] : ["", ""]);
      precio.push([hallado ? hallado[8] : ""]);
    });
    h.getRange(f1, 6, n, 2).setValues(ocRen);                         // F y G
    var colPrecioU = colPorTitulo(h, 'PRECIO UNITARIO');
    if (colPrecioU) h.getRange(f1, colPrecioU, n, 1).setValues(precio);
    return;
  }

  // FACTURACION ITEMS
  if (!toca(2) && !toca(6)) return;
  var baseI = ss.getSheetByName("BASE SUMINISTROS ITEMS");
  var datosI = baseI.getRange(2, 1, Math.max(1, baseI.getLastRow() - 1), 8).getValues();
  if (toca(2)) {
    var servs = h.getRange(f1, 2, n, 1).getValues();
    h.getRange(f1, 5, n, 1).setValues(servs.map(function (r) {
      var s = String(r[0]).trim();
      if (!s) return [""];
      for (var i = 0; i < datosI.length; i++) if (String(datosI[i][0]).trim() === s) return [datosI[i][2]];
      return [""];
    }));
  }
  var colPrecioI = colPorTitulo(h, 'PRECIO UNITARIO');
  if (colPrecioI) {
    var ocItem = h.getRange(f1, 5, n, 2).getValues();                   // E y F
    h.getRange(f1, colPrecioI, n, 1).setValues(ocItem.map(function (r) {
      var oc = String(r[0]).trim(), it = String(r[1]).trim();
      if (!oc || !it) return [""];
      for (var i = 0; i < datosI.length; i++) {
        if (String(datosI[i][2]).trim() === oc && String(datosI[i][5]).trim() === it) return [datosI[i][7]];
      }
      return [""];
    }));
  }
}


// =====================================================================
// PARTE 2 · Aplicación web para la página SAE Facturación
// =====================================================================

var VERSION_SCRIPT = '1.16.5';

// NUEVO 1.9.0: carpeta de Drive donde se guardan los PDF de facturas que se suben desde la página
// (solo en planillas con la columna PDF FACTURA). Vacío = hay que configurarla. En una planilla cuyo
// nombre dice PRUEBA se usa una carpeta aparte, "PDF facturas - PRUEBA PÁGINA", para no mezclar.
var CARPETA_PDF_FACTURAS = '';

var HOJA = {
  baseU: 'BASE SUMINISTROS UNIDADES',
  baseI: 'BASE SUMINISTROS ITEMS',
  factU: 'FACTURACION UNIDADES',
  factI: 'FACTURACION ITEMS',
  general: 'GENERAL',
  totales: 'TOTALES MANUALES',
  proveedores: 'ANEXO PROVEEDORES',
  historial: 'HISTORIAL CAMBIOS',
  flexibles: 'CONTRATOS FLEXIBLES',
  escuelas: 'ESCUELAS',
  entregas: 'ENTREGAS MANUALES',   // NUEVO 1.15.0
  grupos: 'GRUPOS',                // NUEVO 1.16.0: grupos de instituciones guardados (GRUPO | INSTITUCIÓN)
  planEnt: 'PLAN ENTREGAS',        // NUEVO 1.16.0: plan por contrato (escuela · ítem · cantidad · hecho)
  pedidos: 'PEDIDOS'        // NUEVO 1.11.0: une cada OC con la pestaña del pedido por institución
};

/** Contratos con límite flexible (pueden pasar del 100% sin ser un error). Pestaña CONTRATOS FLEXIBLES: OC, SUM, AÑO. */
function leerFlexibles() {
  var h = SpreadsheetApp.getActive().getSheetByName(HOJA.flexibles);
  if (!h || h.getLastRow() < 2) return [];
  return h.getRange(2, 1, h.getLastRow() - 1, 3).getValues()
    .filter(function (r) { return !vacio(r[0]); })
    .map(function (r) { return { oc: txt(r[0]), sum: txt(r[1]), anio: txt(r[2]) }; });
}
function esFlexible(lista, oc, sum, anio) {
  return lista.some(function (f) { return f.oc === txt(oc) && f.sum === txt(sum) && f.anio === txt(anio); });
}

/** Nombres de servicio usados por contratos distintos (otra OC u otro proveedor). */
function nombresRepetidos() {
  var porNombre = {};
  [HOJA.baseU, HOJA.baseI].forEach(function (n) {
    filas(n, 5, 2).forEach(function (r) {
      if (vacio(r[0]) || vacio(r[2])) return;
      var k = txt(r[0]); porNombre[k] = porNombre[k] || {};
      porNombre[k][txt(r[2]) + ' (' + txt(r[4]) + ', ' + txt(r[3]) + ')'] = true;
    });
  });
  return Object.keys(porNombre).filter(function (k) { return Object.keys(porNombre[k]).length > 1; })
    .map(function (k) { return { nombre: k, contratos: Object.keys(porNombre[k]) }; });
}

// ---------------------------------------------------------------- entrada

/**
 * Control de acceso opcional del lado del servidor (se activa sin tocar código desde Propiedades del script):
 * - REQUIRE_SSO_TOKEN = '1' → exige ssoToken válido verificado contra /api/sso-verify (se cachea 5 min).
 * - API_SECRET = '...'      → exige apiKey coincidente (o ssoToken válido).
 * Devuelve el usuario verificado (string) o null si no está activado. Lanza Error si falla la verificación.
 */
function verificarAcceso_(e, pedido) {
  var props = PropertiesService.getScriptProperties();
  var exigirSso = props.getProperty('REQUIRE_SSO_TOKEN') === '1';
  var apiSecret = props.getProperty('API_SECRET') || '';
  if (!exigirSso && !apiSecret) return null;

  var key = (pedido && pedido.apiKey) || (e && e.parameter && e.parameter.apiKey) || '';
  if (apiSecret && key && String(key) === String(apiSecret)) return null;

  var token = (pedido && pedido.ssoToken) || (e && e.parameter && e.parameter.ssoToken) || '';
  if (token) {
    var cache = CacheService.getScriptCache();
    var cacheKey = 'sso_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(token))).slice(0, 40);
    var cached = cache.get(cacheKey);
    if (cached) return cached;
    var resp = UrlFetchApp.fetch('https://portaleducacion-3f.vercel.app/api/sso-verify', {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({ token: String(token), appId: 'facturacion-sae' }),
      muteHttpExceptions: true
    });
    if (resp.getResponseCode() === 200) {
      var data = JSON.parse(resp.getContentText() || '{}');
      if (data && data.valid && data.user) {
        var who = String(data.user.email || data.user.nombre || '').trim();
        if (who) cache.put(cacheKey, who, 300);
        return who;
      }
    }
  }
  throw new Error('No autorizado: se requiere sesión SSO válida o clave de API.');
}

function doGet(e) {
  var accion = (e && e.parameter && e.parameter.accion) || 'datos';
  try {
    verificarAcceso_(e, null);
    if (accion === 'version') return json({ ok: true, version: VERSION_SCRIPT });
    if (accion === 'datos') return json(leerTodo());
    if (accion === 'estado') return json(estadoSistema());          // más abajo, PARTE 3
    if (accion === 'historial') return json(leerHistorial());       // más abajo, PARTE 4
    if (accion === 'plan') return json(leerPlan(e.parameter.pestana));  // NUEVO 1.13.0
    if (accion === 'catalogo') return json(leerCatalogo());             // NUEVO 1.14.0
    return json({ ok: false, error: 'Acción desconocida' });
  } catch (err) {
    return json({ ok: false, error: String(err && err.message || err) });
  }
}

function doPost(e) {
  try {
    var pedido = JSON.parse(e.postData.contents);
    var usuarioVerificado = verificarAcceso_(e, pedido);
    if (usuarioVerificado) pedido.usuario = usuarioVerificado;
    if (pedido.accion === 'guardar') return json(guardarFactura(pedido));
    if (pedido.accion === 'exportar') {                                          // está en Exportar.gs
      if (!puedeExportar()) return json({ ok: false, error: 'Esta planilla no tiene la exportación a PDF (falta Exportar.gs o la pestaña IMPRESION)' });
      return json(exportarDesdePagina(pedido));
    }
    if (pedido.accion === 'bases') return json(cambiarBases(pedido));            // más abajo, PARTE 4
    if (pedido.accion === 'facturas') return json(cambiarFacturas(pedido));      // más abajo, PARTE 5
    if (pedido.accion === 'escuelas') return json(agregarEscuelas(pedido));      // NUEVO 1.8.0
    if (pedido.accion === 'pdf') return json(subirPdf(pedido));                  // NUEVO 1.9.0
    if (pedido.accion === 'plan') return json(cambiarPlan(pedido));              // NUEVO 1.13.0
    if (pedido.accion === 'entregas') return json(cambiarEntregas(pedido));      // NUEVO 1.15.0
    if (pedido.accion === 'grupos') return json(cambiarGrupos(pedido));          // NUEVO 1.16.0
    if (pedido.accion === 'planEntregas') return json(cambiarPlanEntregas(pedido)); // NUEVO 1.16.0
    return json({ ok: false, error: 'Acción desconocida' });
  } catch (err) {
    // tipo 'dato': algo de lo cargado está mal (la página marca el campo o la línea).
    // tipo 'sistema': problema de la planilla, permisos o Google; lo cargado está bien.
    return json({ ok: false, error: String(err && err.message || err), tipo: (err && err.tipo) || 'sistema',
                  campo: err && err.campo, linea: err && err.linea });
  }
}

/** Error de lo cargado: campo = 'factura' | 'fecha' | 'lineas' | 'codigo'; linea = posición en pedido.lineas. */
function errorDato(mensaje, campo, linea) {
  var e = new Error(mensaje);
  e.tipo = 'dato'; e.campo = campo || ''; if (linea !== undefined) e.linea = linea;
  return e;
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ---------------------------------------------------------------- lectura

function hoja(nombre) {
  var h = SpreadsheetApp.getActive().getSheetByName(nombre);
  if (!h) throw new Error('No encuentro la hoja "' + nombre + '"');
  return h;
}

/** Filas con datos (sin encabezado), cortando en la última fila que tenga algo en la columna clave. */
function filas(nombre, columnas, colClave) {
  var h = hoja(nombre);
  var ultima = h.getLastRow();
  if (ultima < 2) return [];
  var valores = h.getRange(2, 1, ultima - 1, columnas).getValues();
  var fin = valores.length;
  while (fin > 0 && vacio(valores[fin - 1][colClave])) fin--;
  return valores.slice(0, fin);
}

/** N° de columna (1 = A) cuyo título en la fila 1 coincide con `titulo` (sin distinguir mayúsculas ni espacios); 0 si no está. */
function colPorTitulo(h, titulo) {
  var enc = h.getRange(1, 1, 1, h.getLastColumn()).getDisplayValues()[0];
  var buscado = String(titulo).trim().toUpperCase();
  for (var i = 0; i < enc.length; i++) if (String(enc[i]).trim().toUpperCase() === buscado) return i + 1;
  return 0;
}
function letraCol(n) { var t = ''; while (n > 0) { var m = (n - 1) % 26; t = String.fromCharCode(65 + m) + t; n = Math.floor((n - 1) / 26); } return t; }
/** NUEVO 1.16.4: detecta las columnas de control por su encabezado (0 si la planilla no las tiene, ej. Noe oficial). */
function colsSistema(h) {
  var enc = h.getRange(1, 1, 1, h.getLastColumn()).getDisplayValues()[0].map(function (t) { return String(t).trim().toUpperCase(); });
  var buscar = function (titulos) {
    for (var i = 0; i < enc.length; i++) if (titulos.indexOf(enc[i]) >= 0) return i + 1;
    return 0;
  };
  var s = {
    precio: buscar(['PRECIO UNITARIO']),
    ajuste: buscar(['AJUSTE $', 'AJUSTE']),
    idEnvio: buscar(['ID ENVIO', 'ID ENVÍO']),
    usuario: buscar(['CARGADO POR']),
    revisar: buscar(['REVISAR'])
  };
  s.completo = !!(s.precio && s.ajuste && s.idEnvio && s.usuario && s.revisar);
  s.ultima = Math.max(s.precio, s.ajuste, s.idEnvio, s.usuario, s.revisar);
  return s;
}
/** En FACTURACION ITEMS, M solo se usa como OBSERVACIONES si su encabezado contiene "OBS" (en Noe oficial M es "OC"). */
function colObsItems(h) {
  var t = String(h.getRange(1, 13).getDisplayValue() || '').trim().toUpperCase();
  return t.indexOf('OBS') >= 0 ? 13 : 0;
}
/** NUEVO 1.7.0: columnas opcionales de seguimiento y pago, buscadas por su título (0 si no están). */
var EXTRAS = { pdf: 'PDF FACTURA', conta: 'FECHA INGRESO CONTA', notas: 'NOTAS', op: 'OP', montoOp: 'MONTO OP', fechaPago: 'FECHA PAGO',
               leyMemo: 'LEYENDA MEMO', leyOrden: 'LEYENDA ORDEN' };
var EXTRAS_LEYENDA = { leyMemo: true, leyOrden: true };   // NUEVO 1.10.0: no son de seguimiento y pago
var EXTRAS_FECHA = { conta: true, fechaPago: true };
var EXTRAS_NUM = { montoOp: true };
function colsExtra(h) {
  var enc = h.getRange(1, 1, 1, h.getLastColumn()).getDisplayValues()[0].map(function (t) { return String(t).trim().toUpperCase(); });
  var c = { hay: false, ultima: 0 };
  Object.keys(EXTRAS).forEach(function (k) {
    var i = enc.indexOf(EXTRAS[k]);
    c[k] = i + 1;
    if (i >= 0) { if (!EXTRAS_LEYENDA[k]) c.hay = true; c.ultima = Math.max(c.ultima, i + 1); }
  });
  c.leyendas = !!(c.leyMemo && c.leyOrden);
  return c;
}
function leerExtras(r, c) {
  var o = {};
  Object.keys(EXTRAS).forEach(function (k) {
    if (!c[k]) return;
    var v = r[c[k] - 1];
    o[k] = EXTRAS_FECHA[k] ? (v instanceof Date ? fecha(v) : txt(v)) : EXTRAS_NUM[k] ? (vacio(v) ? '' : num(v)) : txt(v);
  });
  return o;
}
function puedeExportar() {
  return typeof exportarDesdePagina === 'function' && !!SpreadsheetApp.getActive().getSheetByName('IMPRESION');
}

/** Columna REVISAR de FACTURACION ITEMS (0 si la planilla no la tiene). */
function colRevisarItems() { return colPorTitulo(hoja(HOJA.factI), 'REVISAR'); }

/** Observación general + la propia de la línea, separadas por " · " (sin repetir si son iguales). */
function unirObs(general, propia) {
  var a = txt(general), b = txt(propia);
  if (!b || b === a) return a;
  return a ? a + ' · ' + b : b;
}
/** N° de factura comparable: sin apóstrofo, espacios ni ceros a la izquierda de cada parte ("0001-064" = "1-64"). */
function normFactura(v) {
  var t = String(v === null || v === undefined ? '' : v).replace(/^'/, '').trim().toUpperCase();
  if (!t) return '';
  var partes = t.split(/[^0-9A-Z]+/).filter(String);
  return partes.map(function (x) { return /^\d+$/.test(x) ? String(Number(x)) : x; }).join('-');
}
function vacio(v) { return v === '' || v === null || v === undefined; }
function num(v) {
  if (v === '' || v === null || v === undefined) return 0;
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  var t = String(v).replace(/\s+/g, '').replace(/^\+/, '');
  if (!t) return 0;
  if (t.indexOf(',') >= 0) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(t)) return 0;
  var n = Number(t);
  return isFinite(n) ? n : 0;
}
function textoSeguro(v) {
  var t = vacio(v) ? '' : String(v).trim();
  return /^[=+\-@]/.test(t) ? "'" + t : t;
}
function txt(v) { return vacio(v) ? '' : String(v).trim(); }
function fecha(v) {
  if (v instanceof Date) return Utilities.formatDate(v, 'America/Argentina/Buenos_Aires', 'yyyy-MM-dd');
  return txt(v);
}

function leerTodo() {
  // fila = número de fila en la planilla (lo usa la pestaña Bases para modificar)
  var renglones = [];
  filas(HOJA.baseU, 14, 2).forEach(function (r, i) {
    if (vacio(r[2])) return;
    renglones.push({
      fila: i + 2, servicio: txt(r[0]), sum: txt(r[1]), oc: txt(r[2]), anio: txt(r[3]), proveedor: txt(r[4]),
      renglon: txt(r[5]), detalle: txt(r[6]), unidades: num(r[7]), precio: num(r[8]), total: num(r[9]),
      ejecutadas: num(r[10]), restantes: num(r[11]), ejecutado: num(r[12]), disponible: num(r[13])
    });
  });

  var items = [];
  filas(HOJA.baseI, 10, 2).forEach(function (r, i) {
    if (vacio(r[2])) return;
    items.push({
      fila: i + 2, servicio: txt(r[0]), sum: txt(r[1]), oc: txt(r[2]), anio: txt(r[3]), proveedor: txt(r[4]),
      item: txt(r[5]), detalle: txt(r[6]), precio: num(r[7]), ejecutadas: num(r[8]), ejecutado: num(r[9])
    });
  });

  var totales = [];
  filas(HOJA.totales, 6, 2).forEach(function (r, i) {
    if (vacio(r[2])) return;
    totales.push({ fila: i + 2, servicio: txt(r[0]), sum: txt(r[1]), oc: txt(r[2]), anio: txt(r[3]), proveedor: txt(r[4]), total: num(r[5]) });
  });

  var proveedores = [];
  filas(HOJA.proveedores, 9, 0).forEach(function (r, i) {
    if (vacio(r[0]) && vacio(r[1])) return;
    proveedores.push({ fila: i + 2, codigo: txt(r[0]), razon: txt(r[1]), nombre: txt(r[2]), cp: txt(r[3]), calle: txt(r[4]),
                       localidad: txt(r[5]), altura: txt(r[6]), cuit: txt(r[7]), estado: txt(r[8]) });
  });

  var ss = SpreadsheetApp.getActive();
  var exU = colsExtra(hoja(HOJA.factU)), exI = colsExtra(hoja(HOJA.factI));
  var planilla = { id: ss.getId(), nombre: ss.getName(), gidU: hoja(HOJA.factU).getSheetId(), gidI: hoja(HOJA.factI).getSheetId(),
                   exportar: puedeExportar(), pagos: exU.hay || exI.hay, leyendas: exU.leyendas && exI.leyendas,
                   destino: txt(hoja(HOJA.factU).getRange('M1').getDisplayValue()) };

  var contratos = filas(HOJA.general, 10, 2).filter(function (r) { return !vacio(r[2]); }).map(function (r) {
    return {
      servicio: txt(r[0]), sum: txt(r[1]), oc: txt(r[2]), anio: txt(r[3]), proveedor: txt(r[4]),
      total: num(r[5]), ejecutado: num(r[6]), disponible: num(r[7])
    };
  });

  var hU = hoja(HOJA.factU), hI = hoja(HOJA.factI);
  var sU = colsSistema(hU), sI = colsSistema(hI), cObsI = colObsItems(hI);
  var facturas = [];
  filas(HOJA.factU, Math.max(13, sU.ultima, exU.ultima), 5).forEach(function (r, i) {
    if (vacio(r[1]) || vacio(r[5])) return;   // sin OC no es una factura (notas sueltas)
    facturas.push(Object.assign(leerExtras(r, exU), {
      tipo: 'u', fila: i + 2, fecha: fecha(r[0]), servicio: txt(r[1]), detalle: txt(r[2]), proveedor: txt(r[3]),
      sum: txt(r[4]), oc: txt(r[5]), renglon: txt(r[6]), unidades: num(r[8]), monto: num(r[9]),
      factura: txt(r[10]), remito: txt(r[11]), escuela: txt(r[12]), obs: '',
      precio: sU.precio ? num(r[sU.precio - 1]) : 0,
      ajuste: sU.ajuste ? num(r[sU.ajuste - 1]) : 0,
      idEnvio: sU.idEnvio ? txt(r[sU.idEnvio - 1]) : '',
      usuario: sU.usuario ? txt(r[sU.usuario - 1]) : '',
      revisar: sU.revisar ? txt(r[sU.revisar - 1]) : ''
    }));
  });
  filas(HOJA.factI, Math.max(12, cObsI, sI.ultima, exI.ultima), 4).forEach(function (r, i) {
    if (vacio(r[1]) || vacio(r[4])) return;   // sin OC no es una factura (notas sueltas)
    facturas.push(Object.assign(leerExtras(r, exI), {
      tipo: 'i', fila: i + 2, fecha: fecha(r[0]), servicio: txt(r[1]), proveedor: txt(r[2]), sum: txt(r[3]),
      oc: txt(r[4]), renglon: txt(r[5]), detalle: txt(r[6]), unidades: num(r[7]), monto: num(r[8]),
      factura: txt(r[9]), remito: txt(r[10]), escuela: txt(r[11]), obs: cObsI ? txt(r[cObsI - 1]) : '',
      precio: sI.precio ? num(r[sI.precio - 1]) : 0,
      ajuste: sI.ajuste ? num(r[sI.ajuste - 1]) : 0,
      idEnvio: sI.idEnvio ? txt(r[sI.idEnvio - 1]) : '',
      usuario: sI.usuario ? txt(r[sI.usuario - 1]) : '',
      revisar: sI.revisar ? txt(r[sI.revisar - 1]) : ''
    }));
  });

  // Link de los PDF (la celda muestra el nombre del archivo; el link está adentro)
  [[HOJA.factU, exU, 'u'], [HOJA.factI, exI, 'i']].forEach(function (x) {
    if (!x[1].pdf) return;
    var h = hoja(x[0]), ult = 0;
    facturas.forEach(function (f) { if (f.tipo === x[2] && f.fila > ult) ult = f.fila; });
    if (ult < 2) return;
    var links = {};
    try {
      h.getRange(2, x[1].pdf, ult - 1, 1).getRichTextValues().forEach(function (r, i) {
        var u = r[0] && (r[0].getLinkUrl() || (r[0].getRuns().filter(function (q) { return q.getLinkUrl(); })[0] || { getLinkUrl: function () { return ''; } }).getLinkUrl());
        if (u) links[i + 2] = u;
      });
    } catch (e) {}
    facturas.forEach(function (f) { if (f.tipo === x[2] && links[f.fila]) f.pdfUrl = links[f.fila]; });
  });

  return { ok: true, version: VERSION_SCRIPT, leido: new Date().toISOString(), planilla: planilla,
           renglones: renglones, items: items, contratos: contratos, facturas: facturas,
           totales: totales, proveedores: proveedores, flexibles: leerFlexibles(), escuelas: leerEscuelas(), pedidos: leerPedidos(), entregasManuales: leerEntregasManuales(), planEntregas: leerPlanEntregas(), grupos: leerGrupos() };
}

// ---------------------------------------------------------------- PDF de facturas (NUEVO 1.9.0)
function linkPdf(url, nombre) {
  var t = txt(nombre) || 'PDF factura';
  return SpreadsheetApp.newRichTextValue().setText(t).setLinkUrl(txt(url)).build();
}

function carpetaPdf() {
  var ss = SpreadsheetApp.getActive();
  var id = '';
  try { id = PropertiesService.getScriptProperties().getProperty('CARPETA_PDF_FACTURAS') || ''; } catch (e) {}
  if (!id && /PRUEBA/i.test(ss.getName())) {
    var nombre = 'PDF facturas - PRUEBA PÁGINA', it = DriveApp.getFoldersByName(nombre);
    return it.hasNext() ? it.next() : DriveApp.createFolder(nombre);
  }
  id = id || CARPETA_PDF_FACTURAS;
  if (!id) throw new Error('Falta configurar la carpeta de Drive para los PDF (CARPETA_PDF_FACTURAS en el script)');
  return DriveApp.getFolderById(id);
}

function subirPdf(p) {
  if (!p.base64) return { ok: false, error: 'No llegó el archivo' };
  var b64 = String(p.base64).replace(/^data:application\/pdf;base64,/i, '').replace(/\s+/g, '');
  if (b64.length > 14 * 1024 * 1024) return { ok: false, error: 'El archivo PDF supera el límite permitido (10 MB)' };
  var bytes;
  try { bytes = Utilities.base64Decode(b64); } catch (e) { return { ok: false, error: 'El archivo recibido no es un base64 válido' }; }
  if (bytes.length > 10 * 1024 * 1024) return { ok: false, error: 'El archivo PDF supera el límite permitido (10 MB)' };
  // Verificar firma mágica %PDF- (0x25 0x50 0x44 0x46 0x2D)
  if (bytes.length < 5 || bytes[0] !== 37 || bytes[1] !== 80 || bytes[2] !== 68 || bytes[3] !== 70 || bytes[4] !== 45) {
    return { ok: false, error: 'El archivo no parece ser un PDF válido' };
  }
  var nombre = txt(p.nombre).replace(/[\\\/:*?"<>|\x00-\x1f]+/g, '-').slice(0, 120) || 'factura.pdf';
  if (!/\.pdf$/i.test(nombre)) nombre += '.pdf';
  var blob = Utilities.newBlob(bytes, 'application/pdf', nombre);
  var carpeta = carpetaPdf();
  var archivo = carpeta.createFile(blob);
  anotar(p.usuario, 'DRIVE', '', 'Subió el PDF de una factura', '', nombre + ' → ' + carpeta.getName());
  return { ok: true, url: archivo.getUrl(), id: archivo.getId(), nombre: nombre, carpeta: carpeta.getName() };
}

// ---------------------------------------------------------------- escuelas (NUEVO 1.8.0; borrar desde 1.8.1)
function borrarEscuelas(p) {
  var ks = (p.nombres || []).map(claveEscuela).filter(Boolean);
  if (!ks.length) return { ok: false, error: 'No hay nombres para borrar' };
  var lock = LockService.getDocumentLock();
  lock.waitLock(20000);
  try {
    var h = SpreadsheetApp.getActive().getSheetByName(HOJA.escuelas);
    if (!h || h.getLastRow() < 2) return { ok: true, borradas: [], escuelas: leerEscuelas() };
    var v = h.getRange(2, 1, h.getLastRow() - 1, 1).getDisplayValues(), borradas = [];
    for (var i = v.length - 1; i >= 0; i--) {
      if (ks.indexOf(claveEscuela(v[i][0])) >= 0) {
        h.deleteRow(i + 2);
        borradas.push(v[i][0]);
        anotar(p.usuario, HOJA.escuelas, i + 2, 'Borró una institución de la lista', v[i][0], '');
      }
    }
    return { ok: true, borradas: borradas, escuelas: leerEscuelas() };
  } finally { lock.releaseLock(); }
}

// Lista de instituciones para el buscador de destinos de la página. Vive en la pestaña ESCUELAS
// (columna A). Si la pestaña no existe, la página usa su propia lista.
function leerEscuelas() {
  var h = SpreadsheetApp.getActive().getSheetByName(HOJA.escuelas);
  if (!h || h.getLastRow() < 2) return null;
  return h.getRange(2, 1, h.getLastRow() - 1, 1).getDisplayValues()
    .map(function (r) { return String(r[0]).trim(); }).filter(Boolean);
}

// NUEVO 1.11.0 / CAMBIO 1.12.0 / 1.13.0: PEDIDOS POR INSTITUCIÓN Y PLANIFICACIÓN
// Una pestaña de pedido (o "plan") tiene, en la fila 1: "Renglón", "Detalle", las instituciones en
// columnas y "CANT TOTAL". Se reconoce sola si su nombre empieza con el SUM ("492 - LIBRERIA 2"); la
// pestaña PEDIDOS ata una OC a mano (OC · pestaña · proveedor como figura en la adjudicación).
// - Adjudicación: la columna ADJUDICACION de la tabla; si en un renglón está vacía (y no está
//   "Fracasado"), se busca en otro cuadro de la pestaña con "Renglón" y "ADJUDICACIÓN" (Librería 2).
// - Sub-renglones (11.01, 18.20…): detalle del renglón (colores, tamaños…); no se facturan.
// - N° de renglón en la OC: columna "RENGLÓN OC" si está; si no, en orden por proveedor.
var PLAN = { norm: function (t) { return claveEscuela(t).replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim(); },
             esRen: function (t) { return /^\d+([.,]\d+)?$/.test(String(t).trim()); },
             esSub: function (t) { var m = /^\d+[.,](\d+)$/.exec(String(t).trim()); return !!m && !/^0+$/.test(m[1]); },
             base: function (t) { return String(parseInt(String(t).trim(), 10)); },
             clave: function (t) { return String(t).trim().replace(',', '.'); } };

// Lee una pestaña de pedido con todo lo necesario para mostrarla y editarla
function analizarPestana(h) {
  var N = PLAN.norm, ultCol = h.getLastColumn(), ultFila = h.getLastRow();
  if (ultCol < 4 || ultFila < 1) return { error: 'está vacía' };
  var rango = h.getRange(1, 1, Math.max(1, ultFila), ultCol);
  var T = rango.getDisplayValues(), V = rango.getValues(), F = rango.getFormulas();
  var cab = T[0].map(N);
  var cRen = cab.indexOf('RENGLON'), cDet = cab.indexOf('DETALLE'), cTot = cab.indexOf('CANT TOTAL');
  if (cRen < 0 || cDet < 0 || cTot < 0 || cTot <= cDet)
    return { error: 'no tiene en la fila 1 las columnas "Renglón", "Detalle" y "CANT TOTAL" con las instituciones en el medio' };
  var col = { ren: cRen, det: cDet, tot: cTot, uni: cab.indexOf('UNIDAD DE MEDIDA'), adj: cab.indexOf('ADJUDICACION'),
              crit: cab.indexOf('CRITERIO'), precio: cab.indexOf('PRECIO UNITARIO ORDEN DE COMPRA'), roc: cab.indexOf('RENGLON OC'),
              acl: cab.indexOf('ACLARACION'), dist: cab.indexOf('TOTAL A DISTRIBUIR') };   // NUEVO 1.16.2: opcional
  var inst = T[0].slice(cDet + 1, cTot).map(function (t) { return String(t).replace(/\s+/g, ' ').trim(); });
  // otros cuadros con adjudicación (ej. Librería 2, filas 148+)
  var otro = {};
  for (var r = 1; r < T.length; r++) {
    var fila = T[r].map(N), cr = fila.indexOf('RENGLON'), ca = fila.indexOf('ADJUDICACION');
    if (cr < 0 || ca < 0) continue;
    var k = r + 1;
    // si el mismo renglón aparece en más de un cuadro, vale el primero (en Librería 2, el de las filas 148 a 278)
    for (; k < T.length && PLAN.esRen(T[k][cr]); k++)
      if (!otro[PLAN.clave(T[k][cr])] && txt(T[k][ca])) otro[PLAN.clave(T[k][cr])] = { adj: txt(T[k][ca]), fila: k + 1, colAdj: ca + 1, colPrecio: ca + 2, colRen: cr + 1, precio: typeof V[k][ca + 1] === 'number' ? V[k][ca + 1] : 0,
                                     precioFormula: !!F[k][ca + 1] };
    r = k - 1;
  }
  var filas = [];
  for (var r2 = 1; r2 < T.length; r2++) {
    var rt = String(T[r2][cRen]).trim();
    if (!PLAN.esRen(rt)) break;
    var clave = PLAN.clave(rt), o = otro[clave];
    var adjMain = col.adj >= 0 ? txt(T[r2][col.adj]) : '';
    var fracaso = col.crit >= 0 && /FRACAS/.test(N(T[r2][col.crit]));
    var usaOtro = !adjMain && !fracaso && o && o.adj;
    var cant = {}, formula = {};
    for (var c = cDet + 1; c < cTot; c++) {
      var n = num(V[r2][c]); if (n) cant[c - cDet - 1] = n;
      if (F[r2][c]) formula[c - cDet - 1] = true;
    }
    var precioMainOk = col.precio >= 0 && !F[r2][col.precio];
    var vRoc = col.roc >= 0 ? V[r2][col.roc] : '';
    filas.push({
      fila: r2 + 1, codigo: rt, clave: clave, pliego: PLAN.base(rt), sub: PLAN.esSub(rt), detalle: txt(T[r2][cDet]),
      unidad: col.uni >= 0 ? txt(T[r2][col.uni]) : '', aclaracion: col.acl >= 0 ? txt(T[r2][col.acl]) : '',
      adj: usaOtro ? o.adj : adjMain, fracaso: fracaso,
      precio: usaOtro ? o.precio : (col.precio >= 0 && typeof V[r2][col.precio] === 'number' ? V[r2][col.precio] : (o ? o.precio : 0)),
      // dónde se escribe la adjudicación y el precio de este renglón
      // [fila, columna, columna donde está el N° de renglón en esa fila (para controlar)]
      dondeAdj: o && (usaOtro || col.adj < 0) ? [o.fila, o.colAdj, o.colRen] : (col.adj >= 0 ? [r2 + 1, col.adj + 1, cRen + 1] : null),
      dondePrecio: o && (usaOtro || !precioMainOk) && !o.precioFormula ? [o.fila, o.colPrecio, o.colRen] : (precioMainOk ? [r2 + 1, col.precio + 1, cRen + 1] : null),
      cant: cant, formula: formula,
      objetivo: col.dist >= 0 ? num(V[r2][col.dist]) : 0,
      renOC: vRoc !== '' && vRoc != null ? (typeof vRoc === 'number' ? String(vRoc) : txt(vRoc).replace(/[^\d.,]/g, '').replace(/[.,]0+$/, '')) : ''
    });
  }
  var hayRoc = filas.some(function (f) { return f.renOC; });
  return { inst: inst, filas: filas, col: col, hayRoc: hayRoc, ultFila: filas.length ? filas[filas.length - 1].fila : 1 };
}

// Renglones (para facturar) de un proveedor de la pestaña
// NUEVO 1.14.0: catálogo de ítems ya pedidos en todas las pestañas de pedido (para el buscador de la planificación)
function leerCatalogo() {
  var items = {};
  SpreadsheetApp.getActive().getSheets().forEach(function (h) {
    var cab = h.getRange(1, 1, 1, Math.max(1, h.getLastColumn())).getDisplayValues()[0].map(PLAN.norm);
    if (!(cab.indexOf('RENGLON') >= 0 && cab.indexOf('DETALLE') >= 0 && cab.indexOf('CANT TOTAL') >= 0)) return;
    var i; try { i = analizarPestana(h); } catch (err) { return; }
    i.filas.forEach(function (f) {
      if (f.sub) return;
      var k = PLAN.norm(f.detalle); if (!k) return;
      var it = items[k] || (items[k] = { detalle: f.detalle, unidad: '', veces: 0, pestanas: [], subs: [], precio: 0, proveedor: '', cant: 0 });
      if (it.pestanas.indexOf(h.getName()) < 0) { it.veces++; it.pestanas.push(h.getName()); }
      if (f.unidad) it.unidad = f.unidad;
      i.filas.forEach(function (x) { if (x.sub && x.pliego === f.pliego && x.detalle && it.subs.indexOf(x.detalle) < 0) it.subs.push(x.detalle); });
      if (f.precio > 0) { it.precio = f.precio; it.proveedor = f.adj || ''; }
      Object.keys(f.cant).forEach(function (c) { it.cant += Number(f.cant[c]) || 0; });
    });
  });
  return { ok: true, items: Object.keys(items).map(function (k) { return items[k]; }) };
}

function renglonesDe(info, adjN) {
  var renglones = [], orden = 0, porPliego = {};
  info.filas.forEach(function (f) {
    if (f.sub || f.fracaso || PLAN.norm(f.adj) !== adjN) return;
    if (info.hayRoc && !f.renOC) return;
    orden++;
    var r = { ren: f.renOC || String(orden), pliego: f.pliego, detalle: f.detalle, precio: f.precio, cant: f.cant, colores: [], fila: f.fila };
    porPliego[f.pliego] = r; renglones.push(r);
  });
  info.filas.forEach(function (f) {
    if (f.sub && porPliego[f.pliego]) porPliego[f.pliego].colores.push({ ren: f.codigo, detalle: f.detalle, cant: f.cant });
  });
  return renglones;
}

// Devuelve { lista: [{ sum, oc, adj, pestana, instituciones, renglones }], pestanas: [{ pestana, sum, estado, detalle }] }
function leerPedidos() {
  var res = { lista: [], pestanas: [] };
  try {
    var ss = SpreadsheetApp.getActive(), cache = {}, vistos = {};
    var info = function (h) {
      var nom = h.getName();
      if (cache[nom] === undefined) {
        // primero solo el encabezado, para no leer entera una pestaña que no es pedido
        var cab = h.getRange(1, 1, 1, Math.max(1, h.getLastColumn())).getDisplayValues()[0].map(PLAN.norm);
        cache[nom] = cab.indexOf('RENGLON') >= 0 && cab.indexOf('DETALLE') >= 0 && cab.indexOf('CANT TOTAL') >= 0
          ? analizarPestana(h) : { error: 'no tiene en la fila 1 las columnas "Renglón", "Detalle" y "CANT TOTAL" con las instituciones en el medio' };
      }
      return cache[nom];
    };
    var conf = ss.getSheetByName(HOJA.pedidos);
    if (conf && conf.getLastRow() >= 2) {
      conf.getRange(2, 1, conf.getLastRow() - 1, 3).getDisplayValues().forEach(function (f) {
        var oc = txt(f[0]), pest = txt(f[1]), adjN = PLAN.norm(f[2]);
        if (!/^\d+$/.test(oc) || !pest || !adjN) return;
        var h = ss.getSheetByName(pest); if (!h) return;
        var i = info(h); if (i.error) return;
        var renglones = renglonesDe(i, adjN); if (!renglones.length) return;
        var m = /^\s*(\d+)\s*[-\/]/.exec(pest);
        res.lista.push({ sum: m ? m[1] : '', oc: oc, adj: txt(f[2]), pestana: pest, instituciones: i.inst, renglones: renglones });
        vistos[pest + '|' + adjN] = true;
      });
    }
    ss.getSheets().forEach(function (h) {
      var nom = h.getName(), m = /^\s*(\d+)\s*[-\/]/.exec(nom);
      if (!m) return;
      var i = info(h);
      if (i.error) { res.pestanas.push({ pestana: nom, sum: m[1], estado: 'no', detalle: i.error }); return; }
      var provs = {};
      i.filas.forEach(function (f) { if (!f.sub && !f.fracaso && f.adj) provs[PLAN.norm(f.adj)] = f.adj; });
      var nombres = Object.keys(provs);
      res.pestanas.push({ pestana: nom, sum: m[1], estado: nombres.length ? 'ok' : 'sin', renglones: i.filas.filter(function (f) { return !f.sub; }).length,
                          instituciones: i.inst.length, detalle: nombres.length ? nombres.map(function (k) { return provs[k]; }).join(' · ') : 'todavía no tiene adjudicación' });
      nombres.forEach(function (adjN) {
        if (vistos[nom + '|' + adjN]) return;
        var renglones = renglonesDe(i, adjN);
        if (renglones.length) res.lista.push({ sum: m[1], oc: '', adj: provs[adjN], pestana: nom, instituciones: i.inst, renglones: renglones });
      });
    });
  } catch (e) { res.error = String(e && e.message || e); }
  return res;
}

// ------------------------------------------------------------ PLANIFICACIÓN (NUEVO 1.13.0)
// La página arma y edita los planes (pestañas de pedido). Todo cambio queda en HISTORIAL CAMBIOS.
function leerPlan(pestana) {
  var h = SpreadsheetApp.getActive().getSheetByName(pestana);
  if (!h) throw new Error('No encuentro la pestaña "' + pestana + '"');
  var i = analizarPestana(h);
  if (i.error) throw new Error('La pestaña "' + pestana + '" ' + i.error);
  return { ok: true, pestana: pestana, instituciones: i.inst, filas: i.filas, columnas: { renglon: i.col.ren + 1, primeraInst: i.col.det + 2, total: i.col.tot + 1, unidad: i.col.uni + 1, detalle: i.col.det + 1, aclaracion: i.col.acl + 1, renOC: i.col.roc + 1, distribuir: i.col.dist + 1 } };
}

function cambiarPlan(p) {
  var lock = LockService.getDocumentLock(); lock.waitLock(20000);
  try {
    var ss = SpreadsheetApp.getActive(), usuario = txt(p.usuario) || 'página';
    if (p.op === 'crear') return crearPlan(ss, p, usuario);
    var h = ss.getSheetByName(txt(p.pestana));
    if (!h) throw new Error('No encuentro la pestaña "' + p.pestana + '"');
    var i = analizarPestana(h); if (i.error) throw new Error('La pestaña ' + i.error);
    var historial = function (que, antes, ahora) { try { anotar(usuario, h.getName(), '', que, antes, ahora); } catch (e) {} };
    if (p.op === 'celdas') {
      var saltadas = 0, hechas = 0;
      (p.cambios || []).forEach(function (x) {
        var f = +x.f, c = +x.c; if (!(f >= 1 && c >= 1)) return;
        // control: en esa fila sigue estando el renglón que la página cree (si no, la pestaña cambió)
        if (x.cod != null && x.cc) {
          var cod = String(h.getRange(f, +x.cc).getDisplayValue()).trim().replace(',', '.');
          if (PLAN.clave(cod) !== PLAN.clave(x.cod)) throw new Error('La pestaña cambió (la fila ' + f + ' ya no es el renglón ' + x.cod + '). Volvé a abrir el plan.');
        }
        var cel = h.getRange(f, c);
        if (cel.getFormula()) { saltadas++; return; }
        var v = x.v === '' || x.v == null ? '' : x.v;
        if (x.texto) { cel.setNumberFormat('@'); v = String(v); }
        cel.setValue(v); hechas++;
      });
      if (hechas) historial('Planificación: ' + hechas + ' dato(s)', '', (p.resumen || '').slice(0, 200));
      return { ok: true, hechas: hechas, saltadas: saltadas };
    }
    if (p.op === 'renglon') return agregarRenglonPlan(h, i, p, historial);
    if (p.op === 'renglones') {   // NUEVO 1.14.0: varios de una (del catálogo), con sus sub-renglones
      var lista = p.renglones || [], hechos = 0, errores = [];
      if (lista.length > 120) throw new Error('Son demasiados renglones de una vez (máximo 120)');
      lista.forEach(function (r) {
        try { agregarRenglonPlan(h, analizarPestana(h), { codigo: r.codigo, unidad: r.unidad, detalle: r.detalle }, historial, true); hechos++; }
        catch (err) { errores.push(r.codigo + ': ' + err.message); }
      });
      return { ok: true, hechos: hechos, errores: errores, plan: leerPlan(h.getName()) };
    }
    if (p.op === 'borrarRenglon') {
      var f0 = i.filas.filter(function (x) { return x.fila === +p.fila && x.clave === PLAN.clave(p.codigo); })[0];
      if (!f0) throw new Error('La pestaña cambió: volvé a abrir el plan.');
      var subs = i.filas.filter(function (x) { return x.sub && x.pliego === f0.pliego; });
      if (!f0.sub && subs.length) throw new Error('Primero borrá sus sub-renglones');
      h.deleteRow(f0.fila);
      historial('Planificación: borró el renglón ' + f0.codigo, f0.detalle, '');
      return { ok: true, plan: leerPlan(h.getName()) };
    }
    if (p.op === 'institucion' || p.op === 'instituciones') {   // CAMBIO 1.16.1: varias de una y todo en pocas escrituras (antes, una por celda)
      var pedidas = p.op === 'instituciones' ? (p.nombres || []).map(txt).filter(Boolean) : [txt(p.nombre)];
      if (!pedidas[0]) throw new Error('Falta el nombre de la institución');
      if (pedidas.length > 150) throw new Error('Son demasiadas instituciones de una vez (máximo 150)');
      var yaEn = {}; i.inst.forEach(function (x) { yaEn[PLAN.norm(x)] = true; });
      var nombres = [];
      pedidas.forEach(function (nm) {
        var k = PLAN.norm(nm);
        if (yaEn[k]) { if (p.op === 'institucion') throw new Error('Esa institución ya está en el plan'); return; }
        yaEn[k] = true; nombres.push(nm);
      });
      if (!nombres.length) return { ok: true, plan: leerPlan(h.getName()), agregadas: [], escuelasNuevas: [] };
      var n = nombres.length, nueva = i.col.tot + 1, primera = i.col.det + 2, ultima = nueva + n - 1, colTot = ultima + 1;
      h.insertColumnsBefore(nueva, n);                              // quedan justo antes de CANT TOTAL
      h.getRange(1, nueva, 1, n).setValues([nombres]);
      if (i.filas.length) {
        var L = function (c) { return colLetra(c); };
        var f0 = i.filas[0].fila, alto = i.filas.length;            // los renglones están seguidos desde la fila 2
        // CANT TOTAL: la suma tiene que llegar hasta la última columna nueva
        var totF = h.getRange(f0, colTot, alto, 1).getFormulas();
        h.getRange(f0, colTot, alto, 1).setFormulas(totF.map(function (r, k) {
          var fila = f0 + k, fo = r[0];
          return [/^=SUM\(/i.test(fo) || !fo ? '=SUM(' + L(primera) + fila + ':' + L(ultima) + fila + ')' : fo];
        }));
        // renglones con sub-renglones: en las columnas nuevas, la suma de sus sub-renglones
        var subsDe = {};
        i.filas.forEach(function (f) { if (f.sub) (subsDe[f.pliego] = subsDe[f.pliego] || []).push(f.fila); });
        if (Object.keys(subsDe).length) {
          h.getRange(f0, nueva, alto, n).setFormulas(i.filas.map(function (f) {
            var ss_ = !f.sub && subsDe[f.pliego];
            var out = []; for (var c = nueva; c <= ultima; c++) out.push(ss_ ? '=' + ss_.map(function (x) { return L(c) + x; }).join('+') : '');
            return out;
          }));
        }
      }
      historial('Planificación: agregó ' + (n === 1 ? 'la institución' : n + ' instituciones'), '', nombres.join(', ').slice(0, 300));
      var escNuevas = sumarVariasAEscuelas(nombres, usuario);       // NUEVO 1.15.0: también quedan en la lista ESCUELAS
      return { ok: true, plan: leerPlan(h.getName()), aLista: escNuevas.length > 0, escuelasNuevas: escNuevas, agregadas: nombres };
    }
    if (p.op === 'contratos') return crearContratosPlan(ss, h, i, p, historial);
    if (p.op === 'columna') {   // agrega al final una columna que falta (ACLARACIÓN, RENGLÓN OC, TOTAL A DISTRIBUIR)
      var nom = txt(p.nombre), cabN = h.getRange(1, 1, 1, h.getLastColumn()).getDisplayValues()[0].map(PLAN.norm);
      if (['ACLARACION', 'RENGLON OC', 'TOTAL A DISTRIBUIR'].indexOf(PLAN.norm(nom)) < 0) throw new Error('Columna no permitida');
      if (cabN.indexOf(PLAN.norm(nom)) < 0) h.getRange(1, h.getLastColumn() + 1).setValue(nom).setFontWeight('bold');
      return { ok: true, plan: leerPlan(h.getName()) };
    }
    throw new Error('Operación desconocida');
  } finally { lock.releaseLock(); }
}

function colLetra(c) { var s = ''; while (c > 0) { var m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = (c - m - 1) / 26; } return s; }

function crearPlan(ss, p, usuario) {
  var sum = txt(p.sum), nombre = txt(p.nombre).toUpperCase();
  if (!/^\d+$/.test(sum)) throw new Error('El SUM tiene que ser un número');
  if (!nombre) throw new Error('Falta el nombre del plan');
  var pest = sum + ' - ' + nombre;
  if (ss.getSheets().some(function (h) { var m = /^\s*(\d+)\s*[-\/]/.exec(h.getName()); return m && m[1] === sum; }))
    throw new Error('Ya hay una pestaña del SUM ' + sum + ': abrila desde la lista de planes');
  var h = ss.insertSheet(pest, ss.getSheets().length);
  var cab = ['Renglón', 'Unidad de Medida', 'Detalle'].concat(p.instituciones || []).concat(['CANT TOTAL', 'ADJUDICACION', 'PRECIO UNITARIO ORDEN DE COMPRA', 'RENGLÓN OC', 'ACLARACIÓN']);
  h.getRange(1, 1, 1, cab.length).setValues([cab]).setFontWeight('bold').setBackground('#356854').setFontColor('#ffffff').setWrap(true);
  h.setFrozenRows(1); h.setFrozenColumns(3);
  h.getRange('A:A').setNumberFormat('@');
  h.setColumnWidth(3, 320);
  try { anotar(usuario, pest, '', 'Planificación: creó el plan', '', pest); } catch (e) {}
  return { ok: true, plan: leerPlan(pest) };
}

// Agrega un renglón (al final) o un sub-renglón (debajo de su renglón)
function agregarRenglonPlan(h, i, p, historial, sinLeer) {
  var cod = txt(p.codigo), esSub = PLAN.esSub(cod);
  if (!PLAN.esRen(cod)) throw new Error('El N° de renglón tiene que ser un número (ej: 12, o 12.01 para un sub-renglón)');
  // mismo formato que el resto de la pestaña (1.00, 2.00…)
  if (!esSub && !/[.,]/.test(cod) && i.filas.some(function (x) { return /[.,]00$/.test(x.codigo); })) cod = cod + '.00';
  if (i.filas.some(function (x) { return x.clave === PLAN.clave(cod); })) throw new Error('El renglón ' + cod + ' ya está');
  var despues;
  if (esSub) {
    var padre = i.filas.filter(function (x) { return !x.sub && x.pliego === PLAN.base(cod); })[0];
    if (!padre) throw new Error('Primero tiene que estar el renglón ' + PLAN.base(cod));
    var suyos = i.filas.filter(function (x) { return x.pliego === padre.pliego; });
    despues = suyos[suyos.length - 1].fila;
  } else {
    var antes = i.filas.filter(function (x) { return !x.sub && +x.pliego < +cod; });
    var ult = antes.length ? antes[antes.length - 1] : null;
    if (ult) { var suyos2 = i.filas.filter(function (x) { return x.pliego === ult.pliego; }); despues = suyos2[suyos2.length - 1].fila; }
    else despues = 1;
  }
  // si es el primer sub-renglón, las cantidades que ya tenía el renglón pasan al sub-renglón (no se pierden)
  var heredar = null;
  if (esSub && padre && !i.filas.some(function (x) { return x.sub && x.pliego === padre.pliego; })) {
    heredar = h.getRange(padre.fila, i.col.det + 2, 1, i.col.tot - i.col.det - 1).getValues()[0];
  }
  h.insertRowAfter(despues);
  var f = despues + 1, primera = i.col.det + 2, ultima = i.col.tot;   // columnas de instituciones (1-based)
  h.getRange(f, i.col.ren + 1).setNumberFormat('@').setValue(cod);
  h.getRange(f, i.col.det + 1).setValue(txt(p.detalle));
  if (i.col.uni >= 0) h.getRange(f, i.col.uni + 1).setValue(txt(p.unidad) || 'UNIDAD');
  if (i.inst.length) h.getRange(f, i.col.tot + 1).setFormula('=SUM(' + colLetra(primera) + f + ':' + colLetra(ultima) + f + ')');
  h.getRange(f, 1, 1, h.getLastColumn()).setBackground(esSub ? '#eef1f4' : null);
  if (heredar && heredar.some(function (v) { return v !== '' && v !== 0; })) h.getRange(f, i.col.det + 2, 1, heredar.length).setValues([heredar]);
  if (esSub && i.inst.length) {
    // el renglón principal pasa a ser la suma de sus sub-renglones
    var i2 = analizarPestana(h), pa = i2.filas.filter(function (x) { return !x.sub && x.pliego === PLAN.base(cod); })[0];
    var subs = i2.filas.filter(function (x) { return x.sub && x.pliego === PLAN.base(cod); });
    for (var c = primera; c <= ultima; c++)
      h.getRange(pa.fila, c).setFormula('=' + subs.map(function (x) { return colLetra(c) + x.fila; }).join('+'));
  }
  historial('Planificación: agregó el renglón ' + cod, '', txt(p.detalle));
  return sinLeer ? { ok: true } : { ok: true, plan: leerPlan(h.getName()) };
}

// Con la OC: numera los renglones en la OC, carga los contratos en BASE SUMINISTROS UNIDADES y ata la OC en PEDIDOS
function crearContratosPlan(ss, h, i, p, historial) {
  var adjN = PLAN.norm(p.adj), oc = txt(p.oc), anio = txt(p.anio), prov = txt(p.proveedor);
  if (!/^\d+$/.test(oc)) throw new Error('El N° de OC tiene que ser un número');
  if (!/^\d{4}$/.test(anio)) throw new Error('Falta el año');
  if (!prov) throw new Error('Falta el proveedor como figura en ANEXO PROVEEDORES');
  var m = /^\s*(\d+)\s*[-\/]\s*(.*)$/.exec(h.getName()), sum = m ? m[1] : '', nombre = txt(p.nombre) || (m ? m[2] : h.getName());
  var base = ss.getSheetByName(HOJA.baseU); if (!base) throw new Error('No encuentro la pestaña ' + HOJA.baseU);
  var datos = base.getRange(2, 1, Math.max(1, base.getLastRow() - 1), 5).getDisplayValues();
  if (datos.some(function (r) { return txt(r[1]) === sum && txt(r[2]) === oc && txt(r[3]) === anio; }))
    throw new Error('La OC ' + oc + ' del SUM ' + sum + ' (' + anio + ') ya está en la base');
  var lista = i.filas.filter(function (f) { return !f.sub && !f.fracaso && PLAN.norm(f.adj) === adjN; });
  if (!lista.length) throw new Error('No hay renglones adjudicados a ' + p.adj);
  var sinPrecio = lista.filter(function (f) { return !(f.precio > 0); });
  if (sinPrecio.length) throw new Error('Faltan precios en los renglones ' + sinPrecio.map(function (f) { return f.codigo; }).join(', '));
  // columna RENGLÓN OC (se agrega al final si no está) con la numeración de esta OC
  var cRoc = i.col.roc + 1;
  if (cRoc < 1) { cRoc = h.getLastColumn() + 1; h.getRange(1, cRoc).setValue('RENGLÓN OC').setFontWeight('bold'); }
  var filasBase = lista.map(function (f, k) {
    var n = f.renOC || String(k + 1);
    if (!f.renOC) h.getRange(f.fila, cRoc).setValue(+n);
    var tot = 0; Object.keys(f.cant).forEach(function (x) { tot += f.cant[x]; });
    return [nombre, +sum, +oc, +anio, prov, +n, f.detalle, tot, f.precio];
  });
  // primera fila libre de la base (por la columna A)
  var colA = base.getRange('A:A').getValues(), libre = colA.length;
  while (libre > 1 && txt(colA[libre - 1][0]) === '') libre--;
  libre++;
  if (libre + filasBase.length - 1 > base.getMaxRows()) base.insertRowsAfter(base.getMaxRows(), libre + filasBase.length - 1 - base.getMaxRows());
  base.getRange(libre, 1, filasBase.length, 9).setValues(filasBase);
  // atar la OC en PEDIDOS
  var conf = ss.getSheetByName(HOJA.pedidos);
  if (!conf) { conf = ss.insertSheet(HOJA.pedidos); conf.getRange(1, 1, 1, 3).setValues([['OC', 'PESTAÑA DEL PEDIDO', 'ADJUDICACION (como figura en esa columna)']]); }
  conf.appendRow([+oc, h.getName(), txt(p.adj)]);
  historial('Planificación: creó la OC ' + oc + ' (' + p.adj + ')', '', filasBase.length + ' renglones en la base');
  return { ok: true, renglones: filasBase.length, filaBase: libre };
}

function claveEscuela(t) {
  return String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
}

// NUEVO 1.16.1: varias de una (una sola lectura y una sola escritura). Devuelve las que se sumaron.
function sumarVariasAEscuelas(nombres, usuario) {
  try {
    var ss = SpreadsheetApp.getActive(), h = ss.getSheetByName(HOJA.escuelas);
    if (!h) { h = ss.insertSheet(HOJA.escuelas); h.getRange(1, 1).setValue('INSTITUCIÓN').setFontWeight('bold'); h.setFrozenRows(1); }
    var ya = {}; (leerEscuelas() || []).forEach(function (t) { ya[claveEscuela(t)] = true; });
    var nuevas = [];
    nombres.forEach(function (t) { var k = claveEscuela(t); if (k && !ya[k]) { ya[k] = true; nuevas.push(t); } });
    if (nuevas.length) {
      h.getRange(h.getLastRow() + 1, 1, nuevas.length, 1).setNumberFormat('@').setValues(nuevas.map(function (t) { return [t]; }));
      anotar(usuario, HOJA.escuelas, '', 'Agregó ' + (nuevas.length === 1 ? 'una institución' : nuevas.length + ' instituciones') + ' (desde Planificación)', '', nuevas.join(', ').slice(0, 300));
    }
    return nuevas;
  } catch (err) { return []; }
}
// NUEVO 1.15.0: suma una institución a ESCUELAS si no está (sin lock: se llama desde dentro de otro cambio)
function sumarAEscuelas(nombre, usuario) {
  try {
    var ss = SpreadsheetApp.getActive(), h = ss.getSheetByName(HOJA.escuelas);
    if (!h) { h = ss.insertSheet(HOJA.escuelas); h.getRange(1, 1).setValue('INSTITUCIÓN').setFontWeight('bold'); h.setFrozenRows(1); }
    var k = claveEscuela(nombre);
    if ((leerEscuelas() || []).some(function (t) { return claveEscuela(t) === k; })) return false;
    h.getRange(h.getLastRow() + 1, 1).setNumberFormat('@').setValue(nombre);
    anotar(usuario, HOJA.escuelas, '', 'Agregó una institución (desde Planificación)', '', nombre);
    return true;
  } catch (err) { return false; }
}

// ---------------------------------------------------------------- entregas marcadas a mano (NUEVO 1.15.0)
// Entregas con remito que todavía no tienen factura. Una fila por renglón entregado:
// FECHA | USUARIO | PESTAÑA | PROVEEDOR | INSTITUCIÓN | RENGLÓN (del pliego) | CANTIDAD | NOTA
var CAB_ENTREGAS = ['FECHA', 'USUARIO', 'PESTAÑA', 'PROVEEDOR', 'INSTITUCIÓN', 'RENGLÓN (pliego)', 'CANTIDAD', 'NOTA / REMITO'];
function leerEntregasManuales() {
  try {
    var h = SpreadsheetApp.getActive().getSheetByName(HOJA.entregas);
    if (!h || h.getLastRow() < 2) return [];
    return h.getRange(2, 1, h.getLastRow() - 1, 8).getValues().map(function (r, i) {
      return { fila: i + 2, fecha: r[0] instanceof Date ? Utilities.formatDate(r[0], 'America/Argentina/Buenos_Aires', 'yyyy-MM-dd') : txt(r[0]),
               usuario: txt(r[1]), pestana: txt(r[2]), adj: txt(r[3]), inst: txt(r[4]), ren: txt(r[5]).replace(/^'/, ''), cant: num(r[6]), nota: txt(r[7]) };
    }).filter(function (x) { return x.pestana && x.inst && x.ren && x.cant; });
  } catch (err) { return []; }
}
function cambiarEntregas(p) {
  var lock = LockService.getDocumentLock();
  lock.waitLock(20000);
  try {
    var ss = SpreadsheetApp.getActive(), h = ss.getSheetByName(HOJA.entregas), usuario = txt(p.usuario);
    if (p.op === 'marcar') {
      var filas = (p.filas || []).filter(function (x) { return txt(x.pestana) && txt(x.inst) && txt(x.ren) && Number(x.cant) > 0; });
      if (!filas.length) throw new Error('No hay cantidades para marcar');
      if (!h) {
        h = ss.insertSheet(HOJA.entregas);
        h.getRange(1, 1, 1, CAB_ENTREGAS.length).setValues([CAB_ENTREGAS]).setFontWeight('bold');
        h.setFrozenRows(1);
      }
      var hoy = Utilities.formatDate(new Date(), 'America/Argentina/Buenos_Aires', 'yyyy-MM-dd');
      var desde = h.getLastRow() + 1;
      h.getRange(desde, 1, filas.length, 8).setValues(filas.map(function (x) {
        return [hoy, usuario, txt(x.pestana), txt(x.adj), txt(x.inst), "'" + txt(x.ren), Number(x.cant), txt(x.nota)];
      }));
      anotar(usuario, HOJA.entregas, desde, 'Marcó entregado a mano', '', filas[0].inst + ' · ' + filas.length + ' renglón(es)');
    } else if (p.op === 'borrar') {
      if (!h) throw new Error('No hay entregas marcadas');
      var actuales = leerEntregasManuales();
      (p.filas || []).map(Number).sort(function (a, b) { return b - a; }).forEach(function (f) {
        var x = actuales.filter(function (e) { return e.fila === f; })[0];
        // se controla que la fila siga siendo la misma (alguien pudo haber borrado otra antes)
        if (!x || x.pestana !== txt(p.pestana) || x.inst !== txt(p.inst)) throw new Error('La lista de entregas cambió: actualizá la página y probá de nuevo');
        h.deleteRow(f);
        anotar(usuario, HOJA.entregas, f, 'Borró una entrega marcada a mano', x.inst + ' · renglón ' + x.ren + ' · ' + x.cant, '');
      });
    } else throw new Error('Operación desconocida');
    return { ok: true, entregas: leerEntregasManuales() };
  } finally { lock.releaseLock(); }
}

// ---------------------------------------------------------------- grupos de instituciones (NUEVO 1.16.0)
// Pestaña GRUPOS: una fila por institución de cada grupo (GRUPO | INSTITUCIÓN). Los ven todos los que usan la planilla.
function leerGrupos() {
  try {
    var h = SpreadsheetApp.getActive().getSheetByName(HOJA.grupos);
    if (!h || h.getLastRow() < 2) return [];
    var g = {}, orden = [];
    h.getRange(2, 1, h.getLastRow() - 1, 2).getValues().forEach(function (r) {
      var n = txt(r[0]), i = txt(r[1]); if (!n || !i) return;
      if (!g[n]) { g[n] = []; orden.push(n); }
      if (g[n].indexOf(i) < 0) g[n].push(i);
    });
    return orden.map(function (n) { return { nombre: n, lista: g[n] }; });
  } catch (err) { return []; }
}
function cambiarGrupos(p) {
  var lock = LockService.getDocumentLock();
  lock.waitLock(20000);
  try {
    var ss = SpreadsheetApp.getActive(), h = ss.getSheetByName(HOJA.grupos), usuario = txt(p.usuario), nombre = txt(p.nombre);
    if (!nombre) throw new Error('Falta el nombre del grupo');
    if (!h) { h = ss.insertSheet(HOJA.grupos); h.getRange(1, 1, 1, 2).setValues([['GRUPO', 'INSTITUCIÓN']]).setFontWeight('bold'); h.setFrozenRows(1); }
    // se borran las filas del grupo (de abajo hacia arriba) y, si es guardar, se escriben de nuevo al final
    if (h.getLastRow() >= 2) {
      var v = h.getRange(2, 1, h.getLastRow() - 1, 1).getValues();
      for (var k = v.length - 1; k >= 0; k--) if (PLAN.norm(v[k][0]) === PLAN.norm(nombre)) h.deleteRow(k + 2);
    }
    if (p.op === 'guardar') {
      var lista = (p.lista || []).map(txt).filter(Boolean);
      if (!lista.length) throw new Error('El grupo no tiene instituciones');
      h.getRange(h.getLastRow() + 1, 1, lista.length, 2).setNumberFormat('@').setValues(lista.map(function (i) { return [nombre, i]; }));
      anotar(usuario, HOJA.grupos, '', 'Guardó el grupo "' + nombre + '"', '', lista.length + ' instituciones');
    } else if (p.op === 'borrar') anotar(usuario, HOJA.grupos, '', 'Borró el grupo "' + nombre + '"', '', '');
    else throw new Error('Operación desconocida');
    return { ok: true, grupos: leerGrupos() };
  } finally { lock.releaseLock(); }
}

// ---------------------------------------------------------------- plan por contrato (NUEVO 1.16.0)
// Para contratos que ya existen (SAE: gas, electricidad, equipamiento…): qué escuela lleva qué ítem/renglón,
// cuánto, en qué mes, y cuánto ya se hizo. Una fila por escuela e ítem. ID lo genera la página.
var CAB_PLAN_ENT = ['ID', 'TIPO', 'SUM', 'OC', 'AÑO', 'INSTITUCIÓN', 'CÓDIGO', 'DETALLE', 'CANTIDAD', 'MES PREVISTO', 'HECHO', 'FECHA HECHO', 'NOTA', 'USUARIO', 'ACTUALIZADO'];
function leerPlanEntregas() {
  try {
    var h = SpreadsheetApp.getActive().getSheetByName(HOJA.planEnt);
    if (!h || h.getLastRow() < 2) return [];
    return h.getRange(2, 1, h.getLastRow() - 1, CAB_PLAN_ENT.length).getValues().map(function (r, i) {
      var f = function (v) { return v instanceof Date ? Utilities.formatDate(v, 'America/Argentina/Buenos_Aires', 'yyyy-MM-dd') : txt(v); };
      return { fila: i + 2, id: txt(r[0]), tipo: txt(r[1]).toUpperCase().indexOf('ITEM') === 0 ? 'i' : 'u', sum: txt(r[2]), oc: txt(r[3]), anio: txt(r[4]),
               inst: txt(r[5]), cod: txt(r[6]).replace(/^'/, ''), det: txt(r[7]), cant: num(r[8]), mes: txt(r[9]), hecho: num(r[10]),
               fechaHecho: f(r[11]), nota: txt(r[12]), usuario: txt(r[13]) };
    }).filter(function (x) { return x.id && x.oc && x.inst; });
  } catch (err) { return []; }
}
function cambiarPlanEntregas(p) {
  var lock = LockService.getDocumentLock();
  lock.waitLock(20000);
  try {
    var ss = SpreadsheetApp.getActive(), h = ss.getSheetByName(HOJA.planEnt), usuario = txt(p.usuario);
    if (!h) {
      h = ss.insertSheet(HOJA.planEnt);
      h.getRange(1, 1, 1, CAB_PLAN_ENT.length).setValues([CAB_PLAN_ENT]).setFontWeight('bold');
      h.setFrozenRows(1);
    }
    var n = h.getLastRow(), ids = n >= 2 ? h.getRange(2, 1, n - 1, 1).getValues().map(function (r) { return txt(r[0]); }) : [];
    var donde = {}; ids.forEach(function (id, i) { if (id) donde[id] = i + 2; });
    var ahora = Utilities.formatDate(new Date(), 'America/Argentina/Buenos_Aires', 'yyyy-MM-dd HH:mm');
    if (p.op === 'guardar') {
      var nuevas = [], cambiadas = 0;
      (p.filas || []).forEach(function (x) {
        if (!txt(x.id) || !txt(x.oc) || !txt(x.inst)) return;
        var cant = Number(x.cant) || 0, hecho = Number(x.hecho) || 0;
        if (cant < 0 || hecho < 0) throw new Error('Las cantidades no pueden ser negativas');
        var fila = [txt(x.id), x.tipo === 'i' ? 'ITEMS' : 'UNIDADES', txt(x.sum), txt(x.oc), txt(x.anio), txt(x.inst), "'" + txt(x.cod), txt(x.det),
                    cant, txt(x.mes), hecho, txt(x.fechaHecho), txt(x.nota), usuario, ahora];
        if (donde[x.id]) { h.getRange(donde[x.id], 1, 1, fila.length).setValues([fila]); cambiadas++; }
        else nuevas.push(fila);
      });
      if (nuevas.length) h.getRange(h.getLastRow() + 1, 1, nuevas.length, CAB_PLAN_ENT.length).setValues(nuevas);
      if (nuevas.length || cambiadas) anotar(usuario, HOJA.planEnt, '', 'Plan de entregas: ' + nuevas.length + ' nueva(s), ' + cambiadas + ' cambiada(s)', '', txt((p.filas[0] || {}).inst));
    } else if (p.op === 'borrar') {
      (p.ids || []).map(function (id) { return donde[txt(id)]; }).filter(Boolean).sort(function (a, b) { return b - a; })
        .forEach(function (f) { h.deleteRow(f); });
      anotar(usuario, HOJA.planEnt, '', 'Plan de entregas: borró ' + (p.ids || []).length + ' línea(s)', txt(p.inst), '');
    } else throw new Error('Operación desconocida');
    return { ok: true, planEntregas: leerPlanEntregas() };
  } finally { lock.releaseLock(); }
}

function agregarEscuelas(p) {
  if (p.op === 'borrar') return borrarEscuelas(p);
  var nombres = (p.nombres || []).map(function (t) { return String(t).replace(/\s+/g, ' ').trim(); }).filter(Boolean);
  if (!nombres.length) return { ok: false, error: 'No hay nombres para agregar' };
  var lock = LockService.getDocumentLock();
  lock.waitLock(20000);
  try {
    var ss = SpreadsheetApp.getActive(), h = ss.getSheetByName(HOJA.escuelas);
    if (!h) {
      h = ss.insertSheet(HOJA.escuelas);
      h.getRange(1, 1).setValue('INSTITUCIÓN').setFontWeight('bold');
      h.setFrozenRows(1);
    }
    var ya = {};
    (leerEscuelas() || []).forEach(function (t) { ya[claveEscuela(t)] = true; });
    var nuevas = [];
    nombres.forEach(function (t) { var k = claveEscuela(t); if (!ya[k]) { ya[k] = true; nuevas.push(t); } });
    if (nuevas.length) {
      h.getRange(h.getLastRow() + 1, 1, nuevas.length, 1).setNumberFormat('@').setValues(nuevas.map(function (t) { return [t]; }));
      nuevas.forEach(function (t) { anotar(p.usuario, HOJA.escuelas, '', 'Agregó una institución', '', t); });
    }
    return { ok: true, agregadas: nuevas, escuelas: leerEscuelas() };
  } finally { lock.releaseLock(); }
}

// ---------------------------------------------------------------- carga

/** Fecha de la factura: "aaaa-mm-dd" armada por partes (sin depender de cómo se interpreta el texto).
 *  Si llega vacía usa la de hoy; si llega un texto inválido o una fecha inexistente (ej. 30/02), lanza errorDato. */
function fechaSegura(txtFecha) {
  var raw = txt(txtFecha);
  var hoy = new Date();
  if (!raw) return new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  var m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(raw);
  if (!m) throw errorDato('La fecha "' + raw + '" no es válida (usá formato AAAA-MM-DD)', 'fecha');
  var y = Number(m[1]), mo = Number(m[2]), day = Number(m[3]);
  var d = new Date(y, mo - 1, day);
  if (isNaN(d.getTime()) || d.getFullYear() !== y || d.getMonth() !== mo - 1 || d.getDate() !== day || y < 2000) {
    throw errorDato('La fecha "' + raw + '" no existe en el calendario', 'fecha');
  }
  return d;
}

/**
 * pedido = {
 *   accion: 'guardar', tipo: 'u' | 'i', idEnvio: 'texto único',
 *   usuario: 'mail o nombre del Portal',
 *   cabecera: { fecha: 'yyyy-mm-dd', factura, remito, obs },
 *   lineas: [{ oc, renglon, unidades, ajuste, escuela, obs, remito }]   (obs y remito: propios de la línea, opcionales)
 * }
 */
function guardarFactura(pedido) {
  if (pedido.tipo !== 'u' && pedido.tipo !== 'i') throw new Error('Tipo de carga inválido');
  if (!pedido.idEnvio) throw new Error('Falta el número de envío');
  var cab = pedido.cabecera || {};
  if (!txt(cab.factura)) throw errorDato('Falta el N° de factura', 'factura');
  if (!pedido.lineas || !pedido.lineas.length) throw errorDato('La factura no tiene líneas', 'lineas');

  var lock = LockService.getDocumentLock();
  if (!lock.tryLock(30000)) throw new Error('La planilla está ocupada, se reintenta solo');
  try {
    var esU = pedido.tipo === 'u';
    var h = hoja(esU ? HOJA.factU : HOJA.factI);

    var sCol = colsSistema(h);
    var cObsI = esU ? 0 : colObsItems(h);
    var cacheEnvioKey = 'envio_' + String(pedido.idEnvio).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);

    // 1) ¿Este envío ya se guardó? (reintentos de la cola) → no duplicar
    var ultima = h.getLastRow();
    if (sCol.idEnvio && ultima >= 2) {
      var ids = h.getRange(2, sCol.idEnvio, ultima - 1, 1).getValues();
      for (var k = 0; k < ids.length; k++) {
        if (String(ids[k][0]) === String(pedido.idEnvio)) return { ok: true, duplicado: true, idEnvio: pedido.idEnvio };
      }
    } else if (!sCol.idEnvio) {
      try {
        if (CacheService.getScriptCache().get(cacheEnvioKey)) return { ok: true, duplicado: true, idEnvio: pedido.idEnvio };
      } catch (e) {}
    }

    // 2) Buscar cada línea en la base (precio y servicio salen de la planilla, no de la página)
    var base = esU ? filas(HOJA.baseU, 9, 2) : filas(HOJA.baseI, 8, 2);
    var porClave = {}, porOcRen = {};
    base.forEach(function (r) {
      var kFull = txt(r[2]) + '|' + txt(r[1]) + '|' + txt(r[3]) + '|' + txt(r[5]);
      porClave[kFull] = r;
      if (!porOcRen[txt(r[2]) + '|' + txt(r[5])]) porOcRen[txt(r[2]) + '|' + txt(r[5])] = r;
    });

    var fechaCarga = fechaSegura(cab.fecha);
    var nuevas = pedido.lineas.map(function (l, k) {
      var r = (txt(l.sum) || txt(l.anio)) ? porClave[txt(l.oc) + '|' + txt(l.sum) + '|' + txt(l.anio) + '|' + txt(l.renglon)] : null;
      if (!r) r = porOcRen[txt(l.oc) + '|' + txt(l.renglon)];
      if (!r) throw errorDato('El ' + (esU ? 'renglón ' : 'ítem ') + l.renglon + ' no existe en la base de la OC ' + l.oc, 'codigo', k);
      if (num(l.unidades) < 0) throw errorDato('La cantidad no puede ser negativa (para descontar se usa el ajuste $)', 'unidades', k);
      if (!(num(l.unidades) > 0) && !num(l.ajuste)) throw errorDato('La cantidad tiene que ser mayor a cero', 'unidades', k);
      return { servicio: txt(r[0]), sum: txt(r[1]), anio: txt(r[3]), detalle: txt(r[6]), oc: r[2], renglon: r[5],
               precio: num(esU ? r[8] : r[7]), unidades: num(l.unidades), ajuste: num(l.ajuste), escuela: txt(l.escuela), obs: txt(l.obs),
               remito: txt(l.remito) };   // NUEVO 1.9.3: remito propio de la línea (si no, el de la factura)
    });

    // 3) Primera fila libre: la que sigue a la última con OC (CAMBIO 1.9.1: antes se miraba SERVICIO,
    // y una nota suelta escrita en esa columna, muy abajo, mandaba la factura al final de la hoja)
    var cOcLibre = esU ? 6 : 5;
    var colB = ultima >= 2 ? h.getRange(2, cOcLibre, ultima - 1, 1).getValues() : [];
    var fila = colB.length + 1;
    while (fila > 1 && vacio(colB[fila - 2][0])) fila--;
    fila += 1;
    var n = nuevas.length;

    // 3b) NUEVO 1.6.0: si ya hay una factura con el mismo número y del mismo proveedor,
    // las líneas nuevas se insertan justo debajo de ella (quedan juntas en la planilla).
    var insertadas = false;
    var provDeOc = {}, provDeOcSum = {};
    base.forEach(function (r) {
      provDeOc[txt(r[2])] = txt(r[4]);
      provDeOcSum[txt(r[2]) + '|' + txt(r[1])] = txt(r[4]);
    });
    var provNuevo = provDeOcSum[txt(nuevas[0].oc) + '|' + txt(nuevas[0].sum)] || provDeOc[txt(nuevas[0].oc)] || '';
    var numNuevo = normFactura(cab.factura);
    if (ultima >= 2 && numNuevo) {
      var colFac = esU ? 11 : 10, colOc = esU ? 6 : 5, colSum = esU ? 5 : 4;
      var existentes = h.getRange(2, 1, ultima - 1, Math.max(colFac, colOc, colSum)).getValues();
      var ultimaIgual = 0;
      existentes.forEach(function (r, k) {
        var pv = provDeOcSum[txt(r[colOc - 1]) + '|' + txt(r[colSum - 1])] || provDeOc[txt(r[colOc - 1])] || '';
        if (normFactura(r[colFac - 1]) === numNuevo && pv === provNuevo) ultimaIgual = k + 2;
      });
      if (ultimaIgual && ultimaIgual < fila - 1) {
        h.insertRowsAfter(ultimaIgual, n);
        fila = ultimaIgual + 1;
        insertadas = true;
      }
    }
    if (!insertadas && fila + n - 1 > h.getMaxRows()) h.insertRowsAfter(h.getMaxRows(), fila + n - 1 - h.getMaxRows());

    var col = function (letra) { return letra.charCodeAt(0) - 64; };
    var escritos = [];                               // para deshacer si algo falla a mitad de camino
    // CAMBIO 1.6.1: cada bloque se escribe y se confirma en el momento (flush), así un problema de
    // formato aparece acá y no más adelante. Las columnas de la tabla que tienen tipo (FECHA, N° FACTURA,
    // N° ÍTEM, PRECIO…) a veces rechazan el apóstrofo que se usa para que "1-19" no se vuelva fecha:
    // en ese caso se reintenta sin apóstrofo (la columna de tipo texto ya lo guarda como texto).
    var esFormato = function (e) { return /formato|format|columna con texto|column.*text|tipo de columna|column type/i.test(String(e && e.message || e)); };
    var poner = function (letra, valores) {
      var r = h.getRange(fila, col(letra), n, valores[0].length);
      escritos.push(r);
      try {
        r.setValues(valores);
        SpreadsheetApp.flush();
      } catch (e) {
        if (!esFormato(e)) throw e;
        var sinApostrofo = valores.map(function (fila1) {
          return fila1.map(function (v) {
            if (typeof v === 'string') return v.replace(/^'/, '');
            if (v instanceof Date) return Math.round((v.getTime() - new Date(1899, 11, 30).getTime()) / 86400000);  // fecha como número de serie
            return v;
          });
        });
        r.setValues(sinApostrofo);
        SpreadsheetApp.flush();
      }
    };
    var factura = "'" + txt(cab.factura);           // apóstrofo: que "1-19" no se vuelva fecha
    var remito = txt(cab.remito) ? "'" + txt(cab.remito) : '';

    try {
      poner('A', nuevas.map(function (x) { return [fechaCarga, textoSeguro(x.servicio)]; }));
      if (esU) {
        poner('C', nuevas.map(function (x) { return [textoSeguro(x.detalle)]; }));
        poner('F', nuevas.map(function (x) { return [x.oc, x.renglon]; }));
        poner('I', nuevas.map(function (x) { return [x.unidades]; }));
        poner('K', nuevas.map(function (x) { return [factura, x.remito ? "'" + x.remito : remito, textoSeguro(unirObs(x.escuela || txt(cab.obs), x.obs))]; }));
      } else {
        poner('E', nuevas.map(function (x) { return [x.oc, "'" + txt(x.renglon)]; }));
        poner('H', nuevas.map(function (x) { return [x.unidades]; }));
        if (cObsI) {
          poner('J', nuevas.map(function (x) { return [factura, x.remito ? "'" + x.remito : remito, textoSeguro(x.escuela), textoSeguro(unirObs(cab.obs, x.obs))]; }));
        } else {
          poner('J', nuevas.map(function (x) { return [factura, x.remito ? "'" + x.remito : remito, textoSeguro(x.escuela)]; }));
        }
      }
      var ponerCol = function (numCol, valores) {
        if (!numCol) return;
        var r = h.getRange(fila, numCol, n, 1);
        escritos.push(r);
        r.setValues(valores);
        SpreadsheetApp.flush();
      };
      if (sCol.precio === 14 && sCol.ajuste === 15 && sCol.idEnvio === 16 && sCol.usuario === 17) {
        poner('N', nuevas.map(function (x) { return [x.precio, x.ajuste || '', pedido.idEnvio, textoSeguro(pedido.usuario)]; }));
      } else {
        ponerCol(sCol.precio, nuevas.map(function (x) { return [x.precio]; }));
        ponerCol(sCol.ajuste, nuevas.map(function (x) { return [x.ajuste || '']; }));
        ponerCol(sCol.idEnvio, nuevas.map(function (x) { return [pedido.idEnvio]; }));
        ponerCol(sCol.usuario, nuevas.map(function (x) { return [textoSeguro(pedido.usuario)]; }));
      }
      SpreadsheetApp.flush();
    } catch (errEscritura) {
      // No dejar una factura a medias: se borra lo que se llegó a escribir y se avisa
      escritos.forEach(function (r) { try { r.clearContent(); } catch (e) {} });
      if (insertadas) { try { h.deleteRows(fila, n); } catch (e) {} }
      try { SpreadsheetApp.flush(); } catch (e) {}
      throw new Error('La planilla no dejó escribir la factura (' + (errEscritura.message || errEscritura) + '). No quedó nada guardado a medias.');
    }

    // CAMBIO 1.6.1: ya no se le da formato a mano a la fecha ni al precio. Las columnas de la tabla
    // tienen tipo (fecha y moneda) y toman el formato solas; forzarlo era lo que hacía fallar la carga
    // ("No puedes configurar el formato de número…") aunque los datos estuvieran bien.
    var advertencias = [];
    try { PropertiesService.getScriptProperties().deleteProperty('avisoFormato'); } catch (e) {}
    // NUEVO 1.9.0: link al PDF de la factura (si se subió desde la página y la planilla tiene la columna)
    if (txt(cab.pdf)) {
      try {
        var cp = colsExtra(h);
        if (cp.pdf) {
          var rt = linkPdf(cab.pdf, cab.pdfNombre);
          h.getRange(fila, cp.pdf, n, 1).setRichTextValues(Array.apply(null, Array(n)).map(function () { return [rt]; }));
        }
      } catch (e) { advertencias.push('el link del PDF (' + (e.message || e) + ')'); }
    }
    if (!sCol.idEnvio) {
      try { CacheService.getScriptCache().put(cacheEnvioKey, '1', 21600); } catch (e) {}
    }
    return { ok: true, filas: n, desde: fila, juntoA: insertadas, idEnvio: pedido.idEnvio, advertencia: advertencias.length ? 'No se pudo dar formato a ' + advertencias.join(' · ') : '' };
  } finally {
    lock.releaseLock();
  }
}

/** Guarda el último problema de formato para mostrarlo en Estado del sistema. */
function anotarAvisoFormato(nombreHoja, fila, n, texto) {
  try {
    PropertiesService.getScriptProperties().setProperty('avisoFormato', JSON.stringify({
      hoja: nombreHoja, desde: fila, hasta: fila + n - 1, texto: texto,
      cuando: Utilities.formatDate(new Date(), 'America/Argentina/Buenos_Aires', 'd/MM/yyyy HH:mm')
    }));
  } catch (e) {}
}


// =====================================================================
// PARTE 3 · Estado del sistema (lo muestra la página estado.html)
// =====================================================================

function estadoSistema() {
  var ss = SpreadsheetApp.getActive();
  var ch = [];
  var poner = function (grupo, estado, titulo, detalle) { ch.push({ grupo: grupo, estado: estado, titulo: titulo, detalle: detalle || '' }); };

  // Planilla
  var esPrueba = /prueba/i.test(ss.getName());
  poner('Conexión', esPrueba ? 'aviso' : 'ok', 'Planilla conectada: "' + ss.getName() + '"',
        esPrueba ? 'Es una planilla de PRUEBA: lo que se carga no va a la planilla oficial.' : 'Es la planilla oficial.');

  // Pestañas
  var necesarias = [HOJA.baseU, HOJA.baseI, HOJA.factU, HOJA.factI, HOJA.general, HOJA.totales, HOJA.proveedores];
  // Las pestañas de memos y órdenes solo hacen falta si la planilla usa la exportación a PDF
  if (typeof exportarDesdePagina === 'function') necesarias = necesarias.concat(['IMPRESION', 'MEMOS UNIDAD', 'MEMOS UNIDAD SAE', 'ORDEN DE SERVICIO', 'MEMOS ITEMS', 'ORDEN DE SERVICIO ITEMS']);
  var faltan = necesarias.filter(function (n) { return !ss.getSheetByName(n); });
  poner('Chequeo de la hoja', faltan.length ? 'error' : 'ok', faltan.length ? 'Faltan pestañas: ' + faltan.join(', ') : 'Están todas las pestañas necesarias',
        faltan.length ? 'Alguien las borró o les cambió el nombre. La página no funciona bien sin ellas.' : necesarias.length + ' pestañas revisadas.');
  if (faltan.length) return { ok: true, version: VERSION_SCRIPT, chequeos: ch };

  // Encabezados de las columnas opcionales de control (N:R en SAE; en planillas sin esas columnas como Noe oficial, modo compatible)
  var hUst = hoja(HOJA.factU), hIst = hoja(HOJA.factI);
  var sUst = colsSistema(hUst), sIst = colsSistema(hIst);
  var cRev = sIst.revisar, letraRev = cRev ? letraCol(cRev) : '';
  var cRevU = sUst.revisar, letraRevU = cRevU ? letraCol(cRevU) : '';
  var hayAlguno = sUst.completo && sIst.completo;
  var ninguno = !sUst.ultima && !sIst.ultima;
  if (hayAlguno) {
    poner('Chequeo de la hoja', 'ok', 'Columnas de precio, ajuste, envío y REVISAR en su lugar', '');
  } else if (ninguno) {
    poner('Chequeo de la hoja', 'ok', 'Modo compatible (sin columnas extra N:R)',
          'La app lee y escribe únicamente A–M (Unidades) y A–L (Ítems) sin tocar tus columnas propias.');
  } else {
    poner('Chequeo de la hoja', 'aviso', 'Algunas columnas de control no están en las dos hojas',
          'Se usarán solo las columnas que coincidan por encabezado (precio, ajuste, id envío, cargado por, REVISAR).');
  }

  // Fórmulas que no se pueden pisar (solo verifica REVISAR si la columna existe)
  var colsFormU = ['D2', 'E2', 'H2', 'J2'].concat(cRevU ? [letraRevU + '2'] : []);
  var colsFormI = ['C2', 'D2', 'G2', 'I2'].concat(cRev ? [letraRev + '2'] : []);
  var formulas = [[HOJA.factU, colsFormU], [HOJA.factI, colsFormI],
                  [HOJA.baseU, ['J2', 'K2', 'L2', 'M2', 'N2']], [HOJA.baseI, ['I2', 'J2']], [HOJA.general, ['A2', 'F2', 'G2', 'H2']]];
  var rotas = [];
  formulas.forEach(function (par) {
    var h = hoja(par[0]);
    par[1].forEach(function (a1) {
      var c = h.getRange(a1);
      if (!c.getFormula()) rotas.push(par[0] + ' ' + a1 + ' (se borró la fórmula)');
      else if (/^#REF|^#ERROR|^#N\/A|^#VALUE/.test(c.getDisplayValue())) rotas.push(par[0] + ' ' + a1 + ' (' + c.getDisplayValue() + ': probablemente alguien escribió encima de esa columna)');
    });
  });
  poner('Chequeo de la hoja', rotas.length ? 'error' : 'ok', rotas.length ? 'Hay fórmulas rotas o pisadas' : 'Las fórmulas de las columnas automáticas están bien',
        rotas.length ? rotas.join(' · ') : 'Proveedor, SUM, restantes, monto, ejecutado y GENERAL se calculan solos.');

  // Datos de facturación
  var fu = filas(HOJA.factU, Math.max(13, sUst.ultima), 1), fi = filas(HOJA.factI, Math.max(12, sIst.ultima), 1);
  if (cRevU || cRev) {
    var revisar = (cRevU ? fu.filter(function (r) { return txt(r[cRevU - 1]); }).length : 0) +
                  (cRev ? fi.filter(function (r) { return txt(r[cRev - 1]); }).length : 0);
    poner('Chequeo de la hoja', revisar ? 'aviso' : 'ok', revisar ? revisar + ' filas marcadas para REVISAR' : 'No hay filas marcadas para revisar',
          revisar ? 'Pueden estar cargadas dos veces. Se ven en la pestaña Facturas con "Solo las marcadas para revisar".' : '');
  }
  var sinOc = fu.filter(function (r) { return txt(r[1]) && !txt(r[5]); }).length + fi.filter(function (r) { return txt(r[1]) && !txt(r[4]); }).length;
  poner('Chequeo de la hoja', sinOc ? 'error' : 'ok', sinOc ? sinOc + ' filas de facturación sin OC' : 'Todas las filas de facturación tienen OC',
        sinOc ? 'Sin OC no se sabe a qué contrato van y no suman en GENERAL.' : '');
  if (sUst.precio || sIst.precio) {
    var sinPrecio = (sUst.precio ? fu.filter(function (r) { return txt(r[5]) && num(r[8]) && vacio(r[sUst.precio - 1]); }).length : 0) +
                    (sIst.precio ? fi.filter(function (r) { return txt(r[4]) && num(r[7]) && vacio(r[sIst.precio - 1]); }).length : 0);
    poner('Chequeo de la hoja', sinPrecio ? 'aviso' : 'ok', sinPrecio ? sinPrecio + ' filas sin precio guardado' : 'Todas las filas tienen su precio guardado',
          sinPrecio ? 'Usan el precio actual de la base: si ese precio cambia, cambia su monto.' : '');
  }
  var sinFecha = fu.filter(function (r) { return txt(r[1]) && vacio(r[0]); }).length + fi.filter(function (r) { return txt(r[1]) && vacio(r[0]); }).length;
  poner('Chequeo de la hoja', sinFecha ? 'aviso' : 'ok', sinFecha ? sinFecha + ' filas de facturación sin fecha' : 'Todas las filas de facturación tienen fecha',
        sinFecha ? 'Completá la columna A a mano. En la página se ordenan junto a las filas cargadas antes.' : '');
  var sinFactura = fu.filter(function (r) { return txt(r[5]) && !txt(r[10]); }).length + fi.filter(function (r) { return txt(r[4]) && !txt(r[9]); }).length;
  poner('Chequeo de la hoja', sinFactura ? 'aviso' : 'ok', sinFactura ? sinFactura + ' filas sin N° de factura' : 'Todas las filas tienen N° de factura', '');

  // Formato de precio en las filas cargadas desde la página
  var avisoF = null;
  try { avisoF = JSON.parse(PropertiesService.getScriptProperties().getProperty('avisoFormato') || 'null'); } catch (e) {}
  poner('Chequeo de la hoja', avisoF ? 'aviso' : 'ok', avisoF ? 'La última vez no se pudo dar formato a unas filas' : 'Las facturas se guardan con su formato ($ y fecha)',
        avisoF ? avisoF.hoja + ', filas ' + avisoF.desde + ' a ' + avisoF.hasta + ' (' + avisoF.cuando + '): ' + avisoF.texto +
                 '. Las facturas se guardaron bien; solo se ven sin el signo $. Revisá en la tabla de esa hoja que las columnas PRECIO UNITARIO y AJUSTE $ sean de tipo moneda o número, no texto. Este aviso se borra solo cuando la próxima factura se guarde con formato.' : '');

  // Última carga desde la página
  var ultima = null;
  if (sUst.idEnvio) fu.forEach(function (r, i) { if (txt(r[sUst.idEnvio - 1])) ultima = { hoja: 'unidades', fila: i + 2, fecha: fecha(r[0]), quien: sUst.usuario ? txt(r[sUst.usuario - 1]) : '', factura: txt(r[10]) }; });
  if (sIst.idEnvio) fi.forEach(function (r, i) { if (txt(r[sIst.idEnvio - 1]) && (!ultima || fecha(r[0]) >= ultima.fecha)) ultima = { hoja: 'ítems', fila: i + 2, fecha: fecha(r[0]), quien: sIst.usuario ? txt(r[sIst.usuario - 1]) : '', factura: txt(r[9]) }; });
  if (sUst.idEnvio || sIst.idEnvio) {
    poner('Chequeo de la hoja', 'ok', ultima ? 'Última factura cargada desde la página: ' + ultima.factura : 'Todavía no se cargó ninguna factura desde la página',
          ultima ? 'Fila ' + ultima.fila + ' de facturación ' + ultima.hoja + ' · ' + ultima.fecha + (ultima.quien ? ' · ' + ultima.quien : '') : '');
  }

  // Contratos
  var anioMax = '';
  var gen = filas(HOJA.general, 10, 2).filter(function (r) { return !vacio(r[2]); });
  gen.forEach(function (r) { if (txt(r[3]) > anioMax) anioMax = txt(r[3]); });
  var flex = leerFlexibles();
  var delAnio = gen.filter(function (r) { return txt(r[3]) === anioMax; });
  var pasadoR = function (r) { return num(r[5]) && num(r[6]) / num(r[5]) > 1.00001; };
  var flexR = function (r) { return esFlexible(flex, r[2], r[1], r[3]); };
  var pasados = delAnio.filter(function (r) { return pasadoR(r) && !flexR(r); }).map(function (r) { return txt(r[0]); });
  var flexPasados = delAnio.filter(function (r) { return pasadoR(r) && flexR(r); }).map(function (r) { return txt(r[0]); });
  var casi = delAnio.filter(function (r) { var p = num(r[5]) ? num(r[6]) / num(r[5]) : 0; return p >= 0.9 && p <= 1.00001; }).length;
  poner('Contratos ' + anioMax, pasados.length ? 'aviso' : 'ok', pasados.length ? pasados.length + ' contratos pasados del 100%' : 'Ningún contrato pasado del 100%',
        pasados.join(' · '));
  if (flexPasados.length) poner('Contratos ' + anioMax, 'ok', flexPasados.length + ' contrato' + (flexPasados.length > 1 ? 's' : '') + ' con límite flexible por encima del 100%',
        flexPasados.join(' · ') + '. Están marcados como flexibles en la pestaña CONTRATOS FLEXIBLES: no es un error.');
  var rep = nombresRepetidos();
  poner('Contratos ' + anioMax, rep.length ? 'aviso' : 'ok', rep.length ? rep.length + ' nombre' + (rep.length > 1 ? 's' : '') + ' de contrato usado' + (rep.length > 1 ? 's' : '') + ' por contratos distintos' : 'Cada contrato tiene un nombre distinto',
        rep.length ? rep.map(function (x) { return '"' + x.nombre + '": OC ' + x.contratos.join(' / OC '); }).join(' · ') +
          '. En la planilla, el desplegable de detalle los mezcla. Conviene sumarle el proveedor al nombre (Bases → Datos del contrato).' : '');
  poner('Contratos ' + anioMax, casi ? 'aviso' : 'ok', casi ? casi + ' contratos con más del 90% facturado' : 'Ningún contrato por encima del 90%', casi ? 'Conviene pedir ampliación o nueva OC a tiempo.' : '');

  // Drive (las carpetas dependen de si la planilla es de prueba: ver Exportar.gs)
  if (typeof carpetaRaizNombre === 'function') try {
    var nRaiz = carpetaRaizNombre(), nCola = carpetaImpresionNombre();
    var raiz = DriveApp.getFoldersByName(nRaiz).hasNext();
    var cola = DriveApp.getFoldersByName(nCola).hasNext();
    poner('Drive', raiz ? 'ok' : (esPrueba ? 'aviso' : 'error'), raiz ? 'Carpeta de PDF: "' + nRaiz + '"' : 'No existe todavía la carpeta "' + nRaiz + '"',
          raiz ? (esPrueba ? 'Carpeta de PRUEBA: los PDF de esta planilla no se mezclan con los reales.' : '') :
                 (esPrueba ? 'Se crea sola la primera vez que se guarda un PDF.' : 'Sin esa carpeta, "Guardar en Drive" y el menú de PDF fallan.'));
    poner('Drive', cola ? 'ok' : 'aviso', cola ? 'Cola de impresión: "' + nCola + '"' : 'No existe todavía "' + nCola + '"',
          (esPrueba ? 'Cola de PRUEBA: lo que se guarda acá no se imprime ni se manda a nadie. ' : '') + (cola ? '' : 'Se crea sola la primera vez que se guarda un PDF.'));
  } catch (e) {
    poner('Drive', 'aviso', 'No pude revisar las carpetas de Drive', String(e.message || e));
  }

  return { ok: true, version: VERSION_SCRIPT, planilla: { nombre: ss.getName(), id: ss.getId() }, chequeos: ch };
}


// =====================================================================
// PARTE 4 · Cambios en las bases (pestaña Bases de la página)
// Cuidados: no se cambia OC/renglón ni se borra una fila que ya tiene facturas, se verifica que la
// fila no haya cambiado desde que la página la leyó, y todo queda en la pestaña HISTORIAL CAMBIOS.
// =====================================================================

function hojaHistorial() {
  var ss = SpreadsheetApp.getActive();
  var h = ss.getSheetByName(HOJA.historial);
  if (!h) {
    h = ss.insertSheet(HOJA.historial);
    h.getRange(1, 1, 1, 7).setValues([['FECHA', 'USUARIO', 'HOJA', 'FILA', 'QUÉ', 'ANTES', 'DESPUÉS']]).setFontWeight('bold');
    h.setFrozenRows(1);
  }
  return h;
}

function anotar(usuario, nombreHoja, fila, que, antes, despues) {
  hojaHistorial().appendRow([new Date(), textoSeguro(usuario), textoSeguro(nombreHoja), fila, textoSeguro(que), antes === undefined ? '' : textoSeguro(String(antes)), despues === undefined ? '' : textoSeguro(String(despues))]);
}

function leerHistorial() {
  var h = SpreadsheetApp.getActive().getSheetByName(HOJA.historial);
  if (!h || h.getLastRow() < 2) return { ok: true, historial: [] };
  var n = Math.min(300, h.getLastRow() - 1);
  var v = h.getRange(h.getLastRow() - n + 1, 1, n, 7).getValues().reverse();
  return { ok: true, historial: v.map(function (r) {
    return { fecha: r[0] instanceof Date ? Utilities.formatDate(r[0], 'America/Argentina/Buenos_Aires', 'yyyy-MM-dd HH:mm') : txt(r[0]),
             usuario: txt(r[1]), hoja: txt(r[2]), fila: r[3], que: txt(r[4]), antes: txt(r[5]), despues: txt(r[6]) };
  }) };
}

/** ¿Hay facturas cargadas para esta OC (y renglón/ítem, si se pasa)? */
function cuantasFacturas(tipo, oc, renglon) {
  var esU = tipo === 'u';
  var v = filas(esU ? HOJA.factU : HOJA.factI, esU ? 7 : 6, 1);
  return v.filter(function (r) {
    var o = txt(esU ? r[5] : r[4]), ren = txt(esU ? r[6] : r[5]);
    return o === txt(oc) && (renglon === undefined || ren === txt(renglon));
  }).length;
}

function primeraFilaLibre(h, col) {
  var ultima = h.getLastRow();
  if (ultima < 2) return 2;
  var v = h.getRange(2, col, ultima - 1, 1).getValues();
  var f = v.length;
  while (f > 0 && vacio(v[f - 1][0])) f--;
  return f + 2;
}

function cambiarBases(p) {
  var lock = LockService.getDocumentLock();
  if (!lock.tryLock(30000)) throw new Error('La planilla está ocupada, probá de nuevo en un momento');
  try {
    var r;
    switch (p.op) {
      case 'editarRenglon':  r = editarRenglon(p); break;
      case 'editarContrato': r = editarContrato(p); break;
      case 'agregarFilas':   r = agregarFilas(p); break;
      case 'borrarFila':     r = borrarFila(p); break;
      case 'proveedor':      r = guardarProveedor(p); break;
      case 'editarTotal':    r = editarTotal(p); break;
      case 'flexible':       r = marcarFlexible(p); break;
      default: throw new Error('Operación desconocida');
    }
    SpreadsheetApp.flush();
    return r;
  } finally {
    lock.releaseLock();
  }
}

/** Marca o desmarca un contrato como de límite flexible. p = { oc, sum, anio, servicio, si, usuario } */
function marcarFlexible(p) {
  var ss = SpreadsheetApp.getActive();
  var h = ss.getSheetByName(HOJA.flexibles);
  if (!h) {
    h = ss.insertSheet(HOJA.flexibles);
    h.getRange(1, 1, 1, 5).setValues([['OC', 'SUM', 'AÑO', 'CONTRATO (solo para leer)', 'MARCADO POR']]).setFontWeight('bold');
    h.setFrozenRows(1);
  }
  var lista = leerFlexibles(), ya = esFlexible(lista, p.oc, p.sum, p.anio);
  if (p.si && !ya) h.appendRow([txt(p.oc), txt(p.sum), txt(p.anio), txt(p.servicio), txt(p.usuario)]);
  if (!p.si && ya) {
    var v = h.getRange(2, 1, h.getLastRow() - 1, 3).getValues();
    for (var i = v.length - 1; i >= 0; i--) {
      if (txt(v[i][0]) === txt(p.oc) && txt(v[i][1]) === txt(p.sum) && txt(v[i][2]) === txt(p.anio)) h.deleteRow(i + 2);
    }
  }
  if (p.si !== ya) anotar(p.usuario, HOJA.flexibles, '', 'Límite flexible · ' + txt(p.servicio) + ' (OC ' + txt(p.oc) + ')', ya ? 'sí' : 'no', p.si ? 'sí' : 'no');
  return { ok: true };
}

// Columnas de cada base (1 = A)
function colsBase(tipo) {
  return tipo === 'u'
    ? { hoja: HOJA.baseU, ultimaCol: 9, ren: 6, det: 7, uni: 8, pre: 9 }
    : { hoja: HOJA.baseI, ultimaCol: 8, ren: 6, det: 7, uni: 0, pre: 8 };
}

function verificarFila(h, fila, oc, renglon) {
  var v = h.getRange(fila, 1, 1, 6).getValues()[0];
  if (txt(v[2]) !== txt(oc) || txt(v[5]) !== txt(renglon)) {
    throw new Error('La fila ' + fila + ' cambió desde que abriste la página (alguien la modificó o se borró otra fila). Tocá 🔄 y volvé a intentar.');
  }
  return v;
}

function editarRenglon(p) {
  var c = colsBase(p.tipo), h = hoja(c.hoja), a = p.antes, d = p.despues;
  verificarFila(h, p.fila, a.oc, a.renglon);
  var cambiaClave = txt(d.renglon) !== txt(a.renglon);
  if (cambiaClave) {
    if (!txt(d.renglon)) throw new Error('El N° de renglón/ítem no puede quedar vacío');
    var n = cuantasFacturas(p.tipo, a.oc, a.renglon);
    if (n) throw new Error('No se puede cambiar el N° ' + a.renglon + ': ya tiene ' + n + ' fila(s) de facturación. Si está mal, cargá un renglón nuevo con el número correcto.');
    var repetido = filas(c.hoja, 6, 2).some(function (r, i) { return i + 2 !== p.fila && txt(r[2]) === txt(a.oc) && txt(r[5]) === txt(d.renglon); });
    if (repetido) throw new Error('Ya existe el N° ' + d.renglon + ' en la OC ' + a.oc);
  }
  var cambios = [];
  // escrito = lo que va a la celda; comparar = el valor "limpio" para saber si cambió
  var setear = function (col, escrito, comparar, nombre, anterior) {
    if (!col || String(anterior) === String(comparar)) return;
    h.getRange(p.fila, col).setValue(escrito);
    cambios.push(nombre);
    anotar(p.usuario, c.hoja, p.fila, 'OC ' + a.oc + ' · ' + nombre, anterior, comparar);
  };
  var ren = txt(d.renglon);
  setear(c.ren, p.tipo === 'i' ? "'" + ren : (isNaN(Number(ren)) ? ren : Number(ren)), ren, p.tipo === 'u' ? 'renglón' : 'ítem', txt(a.renglon));
  setear(c.det, d.detalle, txt(d.detalle), 'detalle', txt(a.detalle));
  if (p.tipo === 'u') setear(c.uni, num(d.unidades), num(d.unidades), 'unidades', num(a.unidades));
  setear(c.pre, num(d.precio), num(d.precio), 'precio', num(a.precio));
  return { ok: true, cambios: cambios };
}

function filasDelContrato(c, a) {
  return filas(c.hoja, 5, 2).map(function (r, i) { return { fila: i + 2, r: r }; })
    .filter(function (x) { return txt(x.r[2]) === txt(a.oc) && txt(x.r[1]) === txt(a.sum) && txt(x.r[3]) === txt(a.anio); });
}

function editarContrato(p) {
  var c = colsBase(p.tipo), h = hoja(c.hoja), a = p.antes, d = p.despues;
  var del = filasDelContrato(c, a);
  if (!del.length) throw new Error('No encuentro ese contrato en la base. Tocá 🔄 y volvé a intentar.');
  if (txt(d.oc) !== txt(a.oc)) {
    var n = cuantasFacturas(p.tipo, a.oc);
    if (n) throw new Error('No se puede cambiar la OC ' + a.oc + ': ya tiene ' + n + ' fila(s) de facturación.');
  }
  ['servicio', 'sum', 'oc', 'anio', 'proveedor'].forEach(function (k) { if (!txt(d[k])) throw new Error('Falta completar: ' + k); });
  del.forEach(function (x) { h.getRange(x.fila, 1, 1, 5).setValues([[d.servicio, d.sum, d.oc, d.anio, d.proveedor]]); });
  ['servicio', 'sum', 'oc', 'anio', 'proveedor'].forEach(function (k) {
    if (txt(a[k]) !== txt(d[k])) anotar(p.usuario, c.hoja, del.map(function (x) { return x.fila; }).join(','), 'Contrato OC ' + a.oc + ' · ' + k, a[k], d[k]);
  });
  // El nombre del servicio también figura como texto en la facturación: se actualiza para que no queden dos nombres
  var actualizadas = 0;
  if (txt(d.servicio) !== txt(a.servicio)) {
    var hf = hoja(p.tipo === 'u' ? HOJA.factU : HOJA.factI);
    var colOc = p.tipo === 'u' ? 5 : 4;
    filas(p.tipo === 'u' ? HOJA.factU : HOJA.factI, 6, 1).forEach(function (r, i) {
      if (txt(r[colOc]) === txt(a.oc) && txt(r[1]) === txt(a.servicio)) { hf.getRange(i + 2, 2).setValue(d.servicio); actualizadas++; }
    });
  }
  // Contratos por ítems: el total vive en TOTALES MANUALES
  if (p.tipo === 'i') guardarTotal(p.usuario, a, d, p.total);
  return { ok: true, filas: del.length, facturacionActualizada: actualizadas };
}

function guardarTotal(usuario, a, d, total) {
  var h = hoja(HOJA.totales);
  var t = filas(HOJA.totales, 6, 2).map(function (r, i) { return { fila: i + 2, r: r }; })
    .filter(function (x) { return txt(x.r[2]) === txt(a.oc) && txt(x.r[1]) === txt(a.sum) && txt(x.r[3]) === txt(a.anio); })[0];
  var fila = t ? t.fila : primeraFilaLibre(h, 3);
  var nuevo = [d.servicio, d.sum, d.oc, d.anio, d.proveedor, total === undefined || total === '' ? (t ? t.r[5] : 0) : num(total)];
  h.getRange(fila, 1, 1, 6).setValues([nuevo]);
  anotar(usuario, HOJA.totales, fila, t ? 'Total manual OC ' + d.oc : 'Nuevo total manual OC ' + d.oc, t ? t.r[5] : '', nuevo[5]);
}

function editarTotal(p) {
  var h = hoja(HOJA.totales);
  var v = h.getRange(p.fila, 1, 1, 6).getValues()[0];
  if (txt(v[2]) !== txt(p.antes.oc) || txt(v[1]) !== txt(p.antes.sum)) throw new Error('La fila cambió desde que abriste la página. Tocá 🔄 y volvé a intentar.');
  h.getRange(p.fila, 6).setValue(num(p.total));
  anotar(p.usuario, HOJA.totales, p.fila, 'Total manual OC ' + p.antes.oc, v[5], num(p.total));
  return { ok: true };
}

function agregarFilas(p) {
  var c = colsBase(p.tipo), h = hoja(c.hoja), k = p.contrato;
  ['servicio', 'sum', 'oc', 'anio', 'proveedor'].forEach(function (x) { if (!txt(k[x])) throw new Error('Falta completar: ' + x); });
  if (!p.filas || !p.filas.length) throw new Error('No hay renglones para agregar');
  var existentes = {};
  filas(c.hoja, 6, 2).forEach(function (r) { if (txt(r[2]) === txt(k.oc)) existentes[txt(r[5])] = true; });
  var vistos = {};
  p.filas.forEach(function (f) {
    var ren = txt(f.renglon);
    if (!ren) throw new Error('Hay un renglón sin número');
    if (existentes[ren]) throw new Error('El N° ' + ren + ' ya existe en la OC ' + k.oc);
    if (vistos[ren]) throw new Error('El N° ' + ren + ' está repetido en lo que pegaste');
    vistos[ren] = true;
  });
  var desde = primeraFilaLibre(h, 3);
  var valores = p.filas.map(function (f) {
    return p.tipo === 'u'
      ? [k.servicio, k.sum, k.oc, k.anio, k.proveedor, isNaN(Number(f.renglon)) ? f.renglon : Number(f.renglon), f.detalle, num(f.unidades), num(f.precio)]
      : [k.servicio, k.sum, k.oc, k.anio, k.proveedor, "'" + txt(f.renglon), f.detalle, num(f.precio)];
  });
  if (desde + valores.length - 1 > h.getMaxRows()) h.insertRowsAfter(h.getMaxRows(), desde + valores.length - 1 - h.getMaxRows());
  h.getRange(desde, 1, valores.length, c.ultimaCol).setValues(valores);
  anotar(p.usuario, c.hoja, desde + (valores.length > 1 ? '-' + (desde + valores.length - 1) : ''), 'Agregó ' + valores.length + ' renglón(es) a OC ' + k.oc, '',
         p.filas.map(function (f) { return f.renglon; }).join(', '));
  if (p.tipo === 'i' && p.total !== undefined && p.total !== '') guardarTotal(p.usuario, k, k, p.total);
  return { ok: true, filas: valores.length, desde: desde };
}

function borrarFila(p) {
  var c = colsBase(p.tipo), h = hoja(c.hoja), a = p.antes;
  var v = verificarFila(h, p.fila, a.oc, a.renglon);
  var n = cuantasFacturas(p.tipo, a.oc, a.renglon);
  if (n) throw new Error('No se puede borrar: el N° ' + a.renglon + ' de la OC ' + a.oc + ' ya tiene ' + n + ' fila(s) de facturación.');
  h.deleteRow(p.fila);
  anotar(p.usuario, c.hoja, p.fila, 'Borró renglón ' + a.renglon + ' de OC ' + a.oc, v.join(' | '), '');
  return { ok: true };
}

function guardarProveedor(p) {
  var h = hoja(HOJA.proveedores), d = p.datos;
  if (!txt(d.codigo) || !txt(d.razon)) throw new Error('Faltan el código o la razón social');
  var todos = filas(HOJA.proveedores, 3, 0);
  var repetido = todos.some(function (r, i) { return txt(r[0]) === txt(d.codigo) && (!p.fila || i + 2 !== p.fila); });
  if (repetido) throw new Error('Ya hay un proveedor con el código ' + d.codigo);
  var fila = p.fila;
  var nombreViejo = '';
  if (fila) {
    var v = h.getRange(fila, 1, 1, 3).getDisplayValues()[0];
    if (txt(v[0]) !== txt(p.antes.codigo)) throw new Error('La fila cambió desde que abriste la página. Tocá 🔄 y volvé a intentar.');
    nombreViejo = txt(v[2]);
  } else {
    fila = primeraFilaLibre(h, 1);
  }
  h.getRange(fila, 1, 1, 2).setValues([[isNaN(Number(d.codigo)) ? d.codigo : Number(d.codigo), d.razon]]);
  h.getRange(fila, 3).setFormula('=A' + fila + '& "-" &B' + fila);
  h.getRange(fila, 4, 1, 6).setValues([[d.cp || '', d.calle || '', d.localidad || '', d.altura || '', d.cuit || '', d.estado || 'NORMAL']]);
  SpreadsheetApp.flush();
  var nombreNuevo = txt(h.getRange(fila, 3).getDisplayValue());
  anotar(p.usuario, HOJA.proveedores, fila, p.fila ? 'Modificó proveedor' : 'Nuevo proveedor', nombreViejo, nombreNuevo);
  // Si cambió el "código-razón social", se actualiza en las bases para que los contratos no queden con el nombre viejo
  var actualizados = 0;
  if (nombreViejo && nombreViejo !== nombreNuevo) {
    [HOJA.baseU, HOJA.baseI].forEach(function (nh) {
      var hb = hoja(nh);
      filas(nh, 5, 2).forEach(function (r, i) { if (txt(r[4]) === nombreViejo) { hb.getRange(i + 2, 5).setValue(nombreNuevo); actualizados++; } });
    });
    if (actualizados) anotar(p.usuario, 'BASES', '', 'Proveedor renombrado en ' + actualizados + ' renglón(es)', nombreViejo, nombreNuevo);
  }
  return { ok: true, fila: fila, nombre: nombreNuevo, basesActualizadas: actualizados };
}

// =====================================================================
// PARTE 5 · NUEVO 1.6.0: editar y eliminar facturas desde la página
// Cualquiera puede hacerlo; cada cambio queda en HISTORIAL CAMBIOS.
// Antes de tocar una fila se revisa que siga siendo la misma (nadie la cambió mientras tanto).
// =====================================================================

/** Columnas (1 = A) de cada dato en las hojas de facturación. */
function colsFactura(tipo) {
  var nombre = tipo === 'u' ? HOJA.factU : HOJA.factI;
  var h = hoja(nombre);
  var s = colsSistema(h);
  return tipo === 'u'
    ? { hoja: nombre, fecha: 1, oc: 6, renglon: 7, unidades: 9, factura: 11, remito: 12, escuela: 13, obs: 0, ajuste: s.ajuste }
    : { hoja: nombre, fecha: 1, oc: 5, renglon: 6, unidades: 8, factura: 10, remito: 11, escuela: 12, obs: colObsItems(h), ajuste: s.ajuste };
}

function normCod(v) { return txt(v).replace(/^'/, ''); }

/** Revisa que la fila siga teniendo la misma OC, renglón/ítem y N° de factura que vio la página. */
function verificarFacturaFila(h, c, l) {
  var ancho = Math.max(13, c.ajuste || 0, c.obs || 0);
  var v = h.getRange(l.fila, 1, 1, ancho).getValues()[0];
  var ok = txt(v[c.oc - 1]) === txt(l.oc) && normCod(v[c.renglon - 1]) === normCod(l.renglon) &&
           normFactura(v[c.factura - 1]) === normFactura(l.factura);
  if (!ok) throw new Error('La fila ' + l.fila + ' cambió desde que abriste la página (alguien la modificó o se movieron filas). Tocá 🔄 y volvé a intentar.');
  return v;
}

function cambiarFacturas(p) {
  if (p.tipo !== 'u' && p.tipo !== 'i') throw new Error('Tipo inválido');
  if (!p.lineas || !p.lineas.length) throw new Error('No hay líneas para cambiar');
  var lock = LockService.getDocumentLock();
  if (!lock.tryLock(30000)) throw new Error('La planilla está ocupada, probá de nuevo en un momento');
  try {
    var c = colsFactura(p.tipo), h = hoja(c.hoja);
    // 1) Primero se revisan todas las filas; si alguna cambió, no se toca nada
    var actuales = p.lineas.map(function (l) { return verificarFacturaFila(h, c, l); });
    var r = p.op === 'eliminar' ? eliminarFacturaFilas(p, c, h, actuales)
          : p.op === 'editar' ? editarFacturaFilas(p, c, h, actuales)
          : null;
    if (!r) throw new Error('Operación desconocida');
    SpreadsheetApp.flush();
    return r;
  } finally {
    lock.releaseLock();
  }
}

function eliminarFacturaFilas(p, c, h, actuales) {
  var filasOrden = p.lineas.map(function (l, k) { return { fila: l.fila, v: actuales[k] }; })
    .sort(function (a, b) { return b.fila - a.fila; });           // de abajo hacia arriba, así no se corren
  filasOrden.forEach(function (x) {
    h.deleteRow(x.fila);
    anotar(p.usuario, c.hoja, x.fila, 'Eliminó factura ' + txt(p.factura) + ' (línea ' + normCod(x.v[c.renglon - 1]) + ')',
           x.v.map(function (y) { return y instanceof Date ? fecha(y) : y; }).join(' | '), '');
  });
  return { ok: true, borradas: filasOrden.length };
}

function editarFacturaFilas(p, c, h, actuales) {
  var cab = p.cabecera || {};
  var nuevaFactura = txt(cab.factura);
  if (cab.factura !== undefined && !nuevaFactura) throw errorDato('Falta el N° de factura', 'factura');
  var cambios = 0;
  var poner = function (fila, col, valor, antes, que) {
    var r = h.getRange(fila, col);
    try { r.setValue(valor); SpreadsheetApp.flush(); }
    catch (e) {
      if (typeof valor !== 'string' || valor.charAt(0) !== "'") throw e;
      r.setValue(valor.slice(1)); SpreadsheetApp.flush();     // columna de tipo texto: va sin apóstrofo
    }
    anotar(p.usuario, c.hoja, fila, que, antes, valor instanceof Date ? fecha(valor) : String(valor).replace(/^'/, ''));
    cambios++;
  };
  // 0) Validar cabecera y todas las líneas ANTES de escribir nada (evita ediciones a medias)
  var fechaCab = null;
  if (cab.fecha !== undefined) fechaCab = fechaSegura(cab.fecha);
  var quitarCount = 0;
  p.lineas.forEach(function (l, k) {
    if (l.quitar) { quitarCount++; return; }
    var v = actuales[k];
    if (l.unidades !== undefined) {
      var uVal = num(l.unidades);
      if (uVal < 0) throw errorDato('La cantidad no puede ser negativa', 'unidades', k);
      if (!(uVal > 0) && !num(l.ajuste !== undefined ? l.ajuste : (c.ajuste ? v[c.ajuste - 1] : 0))) throw errorDato('La cantidad tiene que ser mayor a cero (o quitá la línea)', 'unidades', k);
    }
  });
  if (quitarCount === p.lineas.length) throw errorDato('No se pueden quitar todas las líneas: para eso usá "Eliminar factura"', 'lineas');

  var quitar = [];
  // Valores actuales de las columnas de seguimiento y pago de cada fila
  var ex = colsExtra(h); ex.valores = {};
  Object.keys(EXTRAS).forEach(function (k) {
    ex.valores[k] = {};
    if (!ex[k]) return;
    p.lineas.forEach(function (l) { ex.valores[k][l.fila] = h.getRange(l.fila, ex[k]).getValue(); });
  });
  // Pre-validar fechas de campos EXTRAS antes de escribir
  var extrasFechaVal = {};
  Object.keys(EXTRAS).forEach(function (k) {
    if (cab[k] !== undefined && ex[k] && EXTRAS_FECHA[k]) {
      extrasFechaVal[k] = txt(cab[k]) ? fechaSegura(cab[k]) : '';
    }
  });

  p.lineas.forEach(function (l, k) {
    var v = actuales[k], fila = l.fila;
    if (l.quitar) { quitar.push({ fila: fila, v: v }); return; }
    // De toda la factura
    if (cab.fecha !== undefined) {
      var f = fechaCab;
      if (fecha(v[c.fecha - 1]) !== fecha(f)) poner(fila, c.fecha, f, fecha(v[c.fecha - 1]), 'Cambió la fecha de la factura ' + txt(p.factura));
    }
    if (cab.factura !== undefined && normFactura(v[c.factura - 1]) !== normFactura(nuevaFactura))
      poner(fila, c.factura, "'" + nuevaFactura, txt(v[c.factura - 1]), 'Cambió el N° de factura');
    if (cab.remito !== undefined && txt(v[c.remito - 1]).replace(/^'/, '') !== txt(cab.remito))
      poner(fila, c.remito, txt(cab.remito) ? "'" + txt(cab.remito) : '', txt(v[c.remito - 1]), 'Cambió el N° de remito de la factura ' + txt(p.factura));
    // NUEVO 1.7.0: seguimiento y pago (de toda la factura), solo si la planilla tiene esas columnas
    Object.keys(EXTRAS).forEach(function (k) {
      if (cab[k] === undefined || !ex[k]) return;
      var antes = ex.valores[k][fila], nuevo;
      if (EXTRAS_FECHA[k]) nuevo = extrasFechaVal[k];
      else if (EXTRAS_NUM[k]) nuevo = txt(cab[k]) === '' ? '' : num(cab[k]);
      else nuevo = textoSeguro(cab[k]);
      var a = EXTRAS_FECHA[k] ? (antes instanceof Date ? fecha(antes) : txt(antes)) : EXTRAS_NUM[k] ? (vacio(antes) ? '' : num(antes)) : txt(antes);
      var d = nuevo instanceof Date ? fecha(nuevo) : nuevo;
      if (String(a) !== String(d)) {
        poner(fila, ex[k], nuevo, a, 'Cambió ' + EXTRAS[k].toLowerCase() + ' de la factura ' + txt(p.factura));
        if (k === 'pdf' && /^https?:\/\//i.test(txt(cab[k]))) { try { h.getRange(fila, ex.pdf).setRichTextValue(linkPdf(txt(cab[k]), cab.pdfNombre)); } catch (e) {} }
      }
    });
    // De la línea
    if (l.unidades !== undefined) {
      var u = num(l.unidades);
      if (num(v[c.unidades - 1]) !== u) poner(fila, c.unidades, u, num(v[c.unidades - 1]), 'Cambió la cantidad (' + normCod(l.renglon) + ')');
    }
    // NUEVO 1.9.3: remito de una línea (facturas con un remito por escuela)
    if (l.remito !== undefined && txt(v[c.remito - 1]).replace(/^'/, '') !== txt(l.remito))
      poner(fila, c.remito, txt(l.remito) ? "'" + txt(l.remito) : '', txt(v[c.remito - 1]), 'Cambió el N° de remito (' + normCod(l.renglon) + ')');
    if (l.escuela !== undefined && txt(v[c.escuela - 1]) !== txt(l.escuela))
      poner(fila, c.escuela, textoSeguro(l.escuela), txt(v[c.escuela - 1]), 'Cambió ' + (p.tipo === 'u' ? 'destino/observación' : 'escuela') + ' (' + normCod(l.renglon) + ')');
    if (c.obs && l.obs !== undefined && txt(v[c.obs - 1]) !== txt(l.obs))
      poner(fila, c.obs, textoSeguro(l.obs), txt(v[c.obs - 1]), 'Cambió la observación (' + normCod(l.renglon) + ')');
    if (c.ajuste && l.ajuste !== undefined && num(v[c.ajuste - 1]) !== num(l.ajuste))
      poner(fila, c.ajuste, num(l.ajuste) || '', num(v[c.ajuste - 1]), 'Cambió el ajuste $ (' + normCod(l.renglon) + ')');
  });
  quitar.sort(function (a, b) { return b.fila - a.fila; }).forEach(function (x) {
    h.deleteRow(x.fila);
    anotar(p.usuario, c.hoja, x.fila, 'Quitó una línea de la factura ' + txt(p.factura) + ' (' + normCod(x.v[c.renglon - 1]) + ')',
           x.v.map(function (y) { return y instanceof Date ? fecha(y) : y; }).join(' | '), '');
    cambios++;
  });
  return { ok: true, cambios: cambios };
}
