function onEdit(e) {
  // 1. Bordes para UNIDADES (3 columnas)
  // CAMBIO: en ORDEN DE SERVICIO los encabezados están en la fila 17 (antes decía 23 y
  // las primeras filas de datos quedaban sin borde).
  ajustarBordes("ORDEN DE SERVICIO", 17, 1, 3);

  // 2. Bordes para ITEMS (5 columnas)
  // CAMBIO: en ORDEN DE SERVICIO ITEMS los encabezados están en la fila 22 (antes decía 23).
  ajustarBordes("ORDEN DE SERVICIO ITEMS", 22, 1, 5);

  // 3. Desplegable Inteligente (Solo en Facturación Unidades)
  crearDesplegableDetalle(e);

  // 4. NUEVO: completar OC, renglón/ítem y precio al cargar a mano en la planilla (está en Pagina.gs)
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
