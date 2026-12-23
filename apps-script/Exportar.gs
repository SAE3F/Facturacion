// Exportar memos y órdenes de servicio a PDF en Drive (menú 🖨️ Exportar PDF y página SAE Facturación).
// Basado en el script que ya estaba. Cambios:
//  · Los datos de la factura salen de la hoja IMPRESION (la misma que usan los memos), no de la
//    última fila: así el nombre del PDF y la carpeta siempre coinciden con lo que dice el memo.
//  · La parte de Drive quedó en guardarPDF(), para que la use también la página.
//  · Antes de exportar una orden de servicio se acomodan los bordes (desde la página no corre onEdit).

// Nombre exacto de la carpeta principal y de la carpeta puente para imprimir (planilla oficial)
const NOMBRE_CARPETA_RAIZ = "PAGOS SUMINISTROS 2026";
const NOMBRE_CARPETA_IMPRESION = "COLA_DE_IMPRESION";
// Carpetas de PRUEBA: se usan solas si el nombre de la planilla dice "PRUEBA".
// Así la copia de prueba nunca manda PDF a la cola de impresión de verdad, sin tener que tocar nada.
const NOMBRE_CARPETA_RAIZ_PRUEBA = "PAGOS SUMINISTROS 2026 - PRUEBA";
const NOMBRE_CARPETA_IMPRESION_PRUEBA = "COLA_DE_IMPRESION - PRUEBA";

function esPlanillaPrueba() { return /prueba/i.test(SpreadsheetApp.getActiveSpreadsheet().getName()); }
function carpetaRaizNombre() { return esPlanillaPrueba() ? NOMBRE_CARPETA_RAIZ_PRUEBA : NOMBRE_CARPETA_RAIZ; }
function carpetaImpresionNombre() { return esPlanillaPrueba() ? NOMBRE_CARPETA_IMPRESION_PRUEBA : NOMBRE_CARPETA_IMPRESION; }

function onOpen() {
  const ui = SpreadsheetApp.getUi();
  ui.createMenu('🖨️ Exportar PDF')
      .addItem('📄 Orden de Servicio ITEMS', 'exportarOrdenItems')
      .addItem('📄 Memo ITEMS', 'exportarMemoItems')
      .addSeparator()
      .addItem('📄 Orden de Servicio (Unidad)', 'exportarOrdenServicio')
      .addItem('📄 Memo (Unidad)', 'exportarMemoUnidad')
      .addItem('📄 Memo (SAE)', 'exportarMemoSae')
      .addToUi();
}

// --- FUNCIONES DE ACCESO RÁPIDO ---
function exportarOrdenItems()   { ejecutarExportacion("ORDEN DE SERVICIO ITEMS", "FACTURACION ITEMS"); }
function exportarMemoItems()    { ejecutarExportacion("MEMOS ITEMS", "FACTURACION ITEMS"); }
function exportarOrdenServicio(){ ejecutarExportacion("ORDEN DE SERVICIO", "FACTURACION UNIDADES"); }
function exportarMemoUnidad()   { ejecutarExportacion("MEMOS UNIDAD", "FACTURACION UNIDADES"); }
function exportarMemoSae()      { ejecutarExportacion("MEMOS UNIDAD SAE", "FACTURACION UNIDADES"); }

// Qué hoja se exporta para cada pedido de la página
const HOJAS_EXPORTAR = {
  u: { memo: "MEMOS UNIDAD", memoSae: "MEMOS UNIDAD SAE", orden: "ORDEN DE SERVICIO" },
  i: { memo: "MEMOS ITEMS", memoSae: "MEMOS ITEMS", orden: "ORDEN DE SERVICIO ITEMS" }
};

// --- DATOS DE LA FACTURA ELEGIDA (hoja IMPRESION) ---
// Columna B = unidades, columna E = ítems. Filas: 7 factura, 8 proveedor, 9 SUM, 10 OC.
function leerFacturaElegida(ss, esItems) {
  const hoja = ss.getSheetByName("IMPRESION");
  if (!hoja) throw new Error('No encuentro la hoja "IMPRESION"');
  const v = hoja.getRange(7, esItems ? 5 : 2, 4, 1).getValues();
  return { factura: v[0][0], proveedor: v[1][0], sum: v[2][0], oc: v[3][0] };
}

// --- LÓGICA PRINCIPAL (menú de la planilla) ---
function ejecutarExportacion(nombreHojaExportar, nombreHojaOrigen) {
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(30000)) {
    SpreadsheetApp.getUi().alert('La planilla está ocupada (otra exportación en curso). Probá de nuevo en un momento.');
    return;
  }
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const hojaExportar = ss.getSheetByName(nombreHojaExportar);
    const hojaOrigen = ss.getSheetByName(nombreHojaOrigen);

    if (!hojaExportar || !hojaOrigen) {
      SpreadsheetApp.getUi().alert(`Error: No se encuentra la hoja "${nombreHojaExportar}" o "${nombreHojaOrigen}".`);
      return;
    }

    const datos = leerFacturaElegida(ss, nombreHojaOrigen === "FACTURACION ITEMS");

    if (!datos.factura || !datos.sum || String(datos.proveedor).indexOf("No encuentro") === 0) {
      SpreadsheetApp.getUi().alert(`No encuentro la factura elegida en la hoja IMPRESION.\nRevisá el N° de factura y el proveedor.`);
      return;
    }

    if (nombreHojaExportar === "ORDEN DE SERVICIO") ajustarBordes("ORDEN DE SERVICIO", 21, 1, 3);
    if (nombreHojaExportar === "ORDEN DE SERVICIO ITEMS") ajustarBordes("ORDEN DE SERVICIO ITEMS", 23, 1, 5);
    SpreadsheetApp.flush();
    ajustarAltoLeyenda(hojaExportar);

    const r = guardarPDF(ss, hojaExportar, datos);

    // MOSTRAR RESULTADO
    const htmlOutput = HtmlService.createHtmlOutput(`
      <div style="font-family: 'Segoe UI', sans-serif; text-align: center; padding: 25px;">
         <div style="color: #0F9D58; font-size: 50px; margin-bottom: 10px;">✓</div>
         <h3 style="color: #333; margin: 0; font-weight: 600;">PDF Generado y Enviado a Imprimir</h3>
         <p style="color: #666; font-size: 13px; margin-top:5px; margin-bottom: 25px;">${r.nombre}</p>

         <a href="${r.urlCarpeta}" target="_blank" style="display: block; background-color: #4285F4; color: white; text-decoration: none; padding: 16px 20px; font-size: 16px; font-weight: bold; border-radius: 8px; margin-bottom: 20px;">📂 ABRIR CARPETA</a>

         <a href="${r.urlArchivo}" target="_blank" style="display: inline-block; background-color: #f1f3f4; color: #333; text-decoration: none; padding: 10px 20px; font-size: 13px; font-weight: 600; border-radius: 6px; border: 1px solid #dcdcdc;">🖨️ Ver PDF Original</a>

         <div style="margin-top: 35px;">
           <button onclick="google.script.host.close()" style="background:none; border:none; color:#999; cursor:pointer; font-size:12px; text-decoration: underline;">Cerrar ventana</button>
         </div>
      </div>
    `).setWidth(420).setHeight(420);

    SpreadsheetApp.getUi().showModalDialog(htmlOutput, 'Proceso Terminado');
  } catch (e) {
    SpreadsheetApp.getUi().alert("❌ Error: " + e.toString());
  } finally {
    lock.releaseLock();
  }
}

// --- GUARDAR EN DRIVE (la usan el menú y la página) ---
function guardarPDF(ss, hojaExportar, datos) {
  const nombreHojaExportar = hojaExportar.getName();
  const nombreCarpetaSuministro = `SUM ${datos.sum}`;
  const nombreCarpetaFinal = `SUM ${datos.sum} - OC ${datos.oc} - ${datos.factura} - ${datos.proveedor}`;
  const nombreArchivoPDF = `${nombreHojaExportar} - ${datos.factura} - ${datos.proveedor}.pdf`;

  const nombreRaiz = carpetaRaizNombre();
  const carpetas = DriveApp.getFoldersByName(nombreRaiz);
  // La de prueba se crea sola; la oficial tiene que existir (si no, algo está mal y conviene avisar)
  if (!carpetas.hasNext() && !esPlanillaPrueba()) throw new Error(`No encuentro la carpeta "${nombreRaiz}".`);
  const carpetaRaiz = carpetas.hasNext() ? carpetas.next() : DriveApp.createFolder(nombreRaiz);

  const carpetaSuministro = getOrCreateFolder(carpetaRaiz, nombreCarpetaSuministro);
  const carpetaDestino = getOrCreateFolder(carpetaSuministro, nombreCarpetaFinal);

  // Generar PDF y crear el archivo original
  const blobPDF = crearBlobPDF(ss.getId(), hojaExportar.getSheetId());
  const archivoDrive = carpetaDestino.createFile(blobPDF).setName(nombreArchivoPDF);

  // Copia a la cola de impresión
  const nombreImpresion = carpetaImpresionNombre();
  const carpetasImpresion = DriveApp.getFoldersByName(nombreImpresion);
  const carpetaImpresionNube = carpetasImpresion.hasNext() ? carpetasImpresion.next() : DriveApp.createFolder(nombreImpresion);
  carpetaImpresionNube.createFile(blobPDF).setName(nombreArchivoPDF);

  return {
    nombre: nombreArchivoPDF,
    urlCarpeta: carpetaDestino.getUrl(),
    urlArchivo: "https://drive.google.com/file/d/" + archivoDrive.getId() + "/view"
  };
}

// --- PEDIDO DESDE LA PÁGINA ---
// pedido = { accion: 'exportar', tipo: 'u'|'i', que: 'memo'|'memoSae'|'orden'|'ambos', factura, proveedor }
// Pone la factura en la hoja IMPRESION, exporta y deja IMPRESION como estaba.
function exportarDesdePagina(pedido) {
  const esItems = pedido.tipo === 'i';
  const hojas = HOJAS_EXPORTAR[esItems ? 'i' : 'u'];
  const que = pedido.que === 'ambos' ? ['memo', 'orden'] : [pedido.que];
  if (!pedido.factura) throw new Error('Falta el N° de factura');

  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(30000)) throw new Error('La planilla está ocupada, probá de nuevo en un momento');
  const ss = SpreadsheetApp.getActive();
  const imp = ss.getSheetByName("IMPRESION");
  const celdas = imp.getRange(4, esItems ? 5 : 2, 2, 1);          // N° de factura y proveedor
  const antes = celdas.getValues();
  try {
    celdas.setValues([[String(pedido.factura)], [String(pedido.proveedor || '')]]);
    SpreadsheetApp.flush();
    const datos = leerFacturaElegida(ss, esItems);
    if (String(datos.proveedor).indexOf("No encuentro") === 0 || !datos.sum) throw new Error('No encuentro esa factura en la planilla');

    const resultados = que.map(function (q) {
      const nombre = hojas[q];
      if (!nombre) throw new Error('No sé qué hoja exportar para "' + q + '"');
      if (nombre === "ORDEN DE SERVICIO") ajustarBordes(nombre, 21, 1, 3);
      if (nombre === "ORDEN DE SERVICIO ITEMS") ajustarBordes(nombre, 23, 1, 5);
      SpreadsheetApp.flush();
      ajustarAltoLeyenda(ss.getSheetByName(nombre));
      return guardarPDF(ss, ss.getSheetByName(nombre), datos);
    });
    return { ok: true, archivos: resultados };
  } finally {
    celdas.setValues(antes);
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
}

// --- NUEVO (página 1.20.0): LEYENDA DEL MEMO / DE LA ORDEN ---
// Cada hoja tiene una fila para la leyenda (toma el texto de IMPRESION, que lo busca en las columnas
// LEYENDA MEMO / LEYENDA ORDEN de la factura). Antes de exportar se ajusta el alto de esa fila al texto:
// vacía queda como un renglón más; con texto, crece lo necesario.
const FILA_LEYENDA = { "MEMOS UNIDAD": 29, "MEMOS UNIDAD SAE": 29, "MEMOS ITEMS": 31, "ORDEN DE SERVICIO": 20, "ORDEN DE SERVICIO ITEMS": 22 };
function ajustarAltoLeyenda(hoja) {
  if (!hoja || !FILA_LEYENDA[hoja.getName()]) return;
  try {
    const fila = FILA_LEYENDA[hoja.getName()];
    const texto = String(hoja.getRange(fila, 1).getDisplayValue() || '').trim();
    const renglones = texto ? texto.split('\n').reduce(function (n, r) { return n + Math.max(1, Math.ceil(r.length / 85)); }, 0) : 1;
    hoja.setRowHeight(fila, Math.max(21, renglones * 18 + 6));
    SpreadsheetApp.flush();
  } catch (e) {}
}

// --- FUNCIONES AUXILIARES ---
function getOrCreateFolder(parentFolder, folderName) {
  const folders = parentFolder.getFoldersByName(folderName);
  if (folders.hasNext()) {
    return folders.next();
  } else {
    return parentFolder.createFolder(folderName);
  }
}

function crearBlobPDF(ssId, sheetId) {
  const url = "https://docs.google.com/spreadsheets/d/" + ssId + "/export" +
              "?format=pdf&gid=" + sheetId + "&size=A4&portrait=true&fitw=true" +
              "&gridlines=false&printtitle=false&sheetnames=false&pagenumbers=false&fzr=false";

  const token = ScriptApp.getOAuthToken();
  const response = UrlFetchApp.fetch(url, { headers: { 'Authorization': 'Bearer ' + token } });
  return response.getBlob();
}
