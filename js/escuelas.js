// Armador de destinos (NUEVO 1.13.0)
// Buscador de instituciones para no escribir a mano la escuela de cada línea. Se elige una o muchas
// con un clic, cada una con su fecha y cantidad, y la página arma el texto sola. También deja pegar
// una lista ya escrita y sumar instituciones que no están en la lista.
(function () {
  'use strict';

  // Lista inicial, armada con los destinos ya cargados en las planillas. La lista "de verdad" vive en la
  // pestaña ESCUELAS de cada planilla (script 1.8.0); esta se usa si la pestaña todavía no existe.
  var BASE = [
    'EP 1', 'EP 2', 'EP 3', 'EP 4', 'EP 5', 'EP 6', 'EP 7', 'EP 8', 'EP 9', 'EP 11', 'EP 12', 'EP 13', 'EP 14', 'EP 15',
    'EP 16', 'EP 17', 'EP 19', 'EP 20', 'EP 21', 'EP 22', 'EP 23', 'EP 24', 'EP 25', 'EP 26', 'EP 27', 'EP 28', 'EP 29',
    'EP 30', 'EP 31', 'EP 32', 'EP 34', 'EP 35', 'EP 36', 'EP 37', 'EP 38', 'EP 41', 'EP 42', 'EP 43', 'EP 44', 'EP 45',
    'EP 46', 'EP 47', 'EP 48', 'EP 49', 'EP 50', 'EP 51', 'EP 52', 'EP 53',
    'JI 901', 'JI 902', 'JI 903', 'JI 904', 'JI 905', 'JI 906', 'JI 907', 'JI 909', 'JI 910', 'JI 911', 'JI 912', 'JI 913',
    'JI 915', 'JI 916', 'JI 917', 'JI 918', 'JI 919', 'JI 920', 'JI 921', 'JI 922', 'JI 923', 'JI 924', 'JI 925', 'JI 926',
    'JI 927', 'JI 928', 'JI 929', 'JI 931',
    'EES 1', 'EES 2', 'EES 3', 'EES 5', 'EES 8', 'EES 9', 'EES 12', 'EES 15', 'EES 17', 'EES 18', 'EES 20', 'EES 21',
    'EES 22', 'EES 26', 'EES 27', 'EES 28', 'EES 29', 'EES 30', 'EES 32', 'EES 33', 'EES 34', 'EES 36', 'EES 37',
    'EES 15 ANEXO', 'EE 501', 'EE 502', 'EE 503', 'EE 504', 'TEC 1', 'TEC 2', 'TEC 3', 'TEC 4', 'EET 1', 'EET 3', 'SEC 6',
    'EEA 1', 'EPA 701', 'CENS 452', 'CEC 801', 'CEF 123', 'CFI 1', 'CFI 2', 'CFP 404', 'ISFD 34',
    'JM ALADINO', 'JM ANTEOJITO', 'JM ARDILLITAS TRAVIESAS', 'JM ARENALES', 'JM BAMBI', 'JM BICHITO DE LUZ', 'JM CAMINITO',
    'JM CEBOLLITAS', 'JM DESPERTAR', 'JM DUMBO', 'JM EL GAUCHITO', 'JM EL LIBERTADOR', 'JM EVITA', 'JM HORMIGUITA VIAJERA',
    'JM JILGUERILLO', 'JM JOSE HERNANDEZ', 'JM JOSE MANUEL ESTRADA', 'JM LA RONDA', 'JM LEONCITO', 'JM MISIA PEPA',
    'JM NUBECITA', 'JM OSITO MIMOSO', 'JM PEPINO 88', 'JM PIETRO TESTA', 'JM QUINQUELA MARTIN', 'JM REMEDIOS DE ESCALADA',
    'JM TERNURITAS',
    'EPI CASERITOS', 'EPI ESTRELLA DE BELEN', 'EPI MI CASITA', 'UDI MI MAMITA', 'UDI MI REFUGIO', 'UDI MI NUEVA ESPERANZA',
    'SEDE ESPERANZA', 'ENVION EJERCITO DE LOS ANDES', 'ENVION EL LIBERTADOR', 'ENVION EVITA', 'NIÑEZ HOGAR',
    'DIRECCION DE NIÑEZ', 'CAPACYT', 'CATDI', 'TALLER PROTEGIDO', 'EMAC', 'EMMU', 'CEDEM 1', 'CEDEM 2', 'CEDEM 3', 'CEDEM 4',
    'DIRECCION GRAL DE CULTURA', 'SUBSECRETARIA DE CAPITAL HUMANO', 'RECREO DIGITAL', 'UNTREF SEDE LYNCH',
    'ORQUESTA SINFONICA MUNICIPAL'
  ];
  var DIAS = 'lunes|martes|miercoles|miércoles|jueves|viernes|sabado|sábado|domingo';

  function $(id) { return document.getElementById(id); }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  // Clave para comparar: sin acentos, mayúsculas, sin puntos ni "N°", y sin ceros adelante de los números
  function clave(t) {
    return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()
      .replace(/N\s*[°º]\s*/g, ' ').replace(/[.,;:()"]/g, ' ').replace(/\b0+(\d)/g, '$1').replace(/\s+/g, ' ').trim();
  }
  function esNoe() { return window.Datos && Datos.planilla === 'noe'; }
  function ajustarNombre(n) { return esNoe() ? n.replace(/^JM /, 'JIM ') : n; }
  function guardarPref(v) { try { localStorage.setItem('facturacion-armador-' + (window.Datos ? Datos.planilla : ''), JSON.stringify(v)); } catch (e) {} }
  function leerPref() { try { return JSON.parse(localStorage.getItem('facturacion-armador-' + (window.Datos ? Datos.planilla : '')) || '{}'); } catch (e) { return {}; } }

  // ------------------------------------------------------------ catálogo
  var A = null;   // estado del armador abierto

  function catalogo(D) {
    var desdePlanilla = D && Array.isArray(D.escuelas) && D.escuelas.length;
    var lista = (desdePlanilla ? D.escuelas : BASE.map(ajustarNombre)).concat(window.Datos ? Datos.escuelasLocales() : []);
    var vistos = {}, out = [];
    (window.Datos && Datos.escuelasOcultas ? Datos.escuelasOcultas() : []).forEach(function (k) { vistos[clave(k)] = true; });
    lista.forEach(function (n) {
      var k = clave(n); if (!k || vistos[k]) return; vistos[k] = true;
      out.push({ nombre: String(n).trim(), k: k, palabras: k.split(' '), usos: 0 });
    });
    // Las más usadas primero: se cuentan en los destinos ya cargados
    var porClave = {};
    out.forEach(function (e) { porClave[e.k] = e; });
    var textos = ((D && D.facturas) || []).map(function (f) { return ' ' + clave(f.escuela) + ' '; });
    out.forEach(function (e) {
      var alias = [' ' + e.k + ' '];
      if (/^(JM|JIM) /.test(e.k)) { var r = e.k.replace(/^(JM|JIM) /, ''); alias.push(' JM ' + r + ' ', ' JIM ' + r + ' ', ' JARDIN ' + r + ' ', ' JARDIN MUNICIPAL ' + r + ' '); }
      textos.forEach(function (t) { if (alias.some(function (a) { return t.indexOf(a) >= 0; })) e.usos++; });
    });
    return out;
  }

  // Cada palabra buscada tiene que ser el comienzo de alguna palabra del nombre ("JI" encuentra JI 905 y JIM…)
  function coincide(e, q) {
    if (!q.length) return true;
    return q.every(function (p) {
      if (p === 'JARDIN' || p === 'JARDINES') return /^(JM|JIM|JI) /.test(e.k);
      return e.palabras.some(function (w) { return w.indexOf(p) === 0; });
    });
  }

  function buscarEnCatalogo(texto) {
    var k = clave(texto); if (!k) return null;
    var exacto = A.cat.filter(function (e) { return e.k === k; })[0];
    if (exacto) return exacto;
    // "JARDIN BICHITO DE LUZ", "Jardin Municipal Bichito de Luz" → JM/JIM BICHITO DE LUZ
    var sinJardin = k.replace(/^(JARDIN MUNICIPAL|JARDIN|JIM|JM|J M|J I M)\s+/, '');
    if (sinJardin !== k) {
      var j = A.cat.filter(function (e) { return /^(JM|JIM) /.test(e.k) && e.k.replace(/^(JM|JIM) /, '') === sinJardin; })[0];
      if (j) return j;
    }
    k = k.replace(/^ESCUELA PRIMARIA /, 'EP ').replace(/^ESCUELA ESPECIAL /, 'EE ').replace(/^(EEE|ESC ESP) /, 'EE ').replace(/^(ES|ESS|ESCUELA SECUNDARIA) (\d)/, 'EES $2').replace(/^J ?I (\d)/, 'JI $1');
    exacto = A.cat.filter(function (e) { return e.k === k; })[0];
    if (exacto) return exacto;
    // Si no coincide entero se deja el texto como está (ej: "EP 42 Gral Pico 10511…"), marcado como nueva
    return null;
  }

  // ------------------------------------------------------------ grupos
  // Para elegir de una vez todos los jardines, todas las primarias, etc. También se pueden guardar
  // grupos propios (por ejemplo, la lista de entrega de cada mes).
  var GRUPOS = [
    { id: 'jm', t: 'Jardines municipales', re: /^(JM|JIM) / },
    { id: 'ji', t: 'Jardines de infantes (JI)', re: /^JI \d/ },
    { id: 'ep', t: 'Primarias (EP)', re: /^EP \d/ },
    { id: 'ees', t: 'Secundarias (EES)', re: /^EES / },
    { id: 'ee', t: 'Especiales (EE)', re: /^EE \d/ },
    { id: 'epi', t: 'EPI', re: /^EPI / },
    { id: 'udi', t: 'UDI', re: /^UDI / },
    { id: 'cedem', t: 'CEDEM', re: /^CEDEM / },
    { id: 'envion', t: 'Envión', re: /^ENVION / },
    { id: 'todas', t: 'Todas', re: /./ }
  ];
  // CAMBIO 1.26.0: los grupos propios se guardan en la planilla (pestaña GRUPOS) y los ven todos; los que
  // quedaron guardados en este navegador se siguen mostrando.
  var DG = null;   // datos de la planilla (para leer D.grupos)
  function gruposPropios(D) {
    D = D || DG;
    var vistos = {}, out = [];
    ((D && D.grupos) || []).concat(window.Datos && Datos.gruposLocales ? Datos.gruposLocales() : []).forEach(function (g) {
      var k = clave(g.nombre); if (!k || vistos[k]) return; vistos[k] = true; out.push(g);
    });
    return out;
  }
  // guardar o borrar un grupo (op: 'guardar' | 'borrar'); devuelve una promesa
  function cambiarGrupo(op, nombre, lista, D) {
    D = D || DG;
    return Datos.grupos({ op: op, nombre: nombre, lista: lista }).then(function (r) {
      if (r.grupos && D) D.grupos = r.grupos;
      else if (D && D.grupos && !r.local) D.grupos = D.grupos.filter(function (g) { return clave(g.nombre) !== clave(nombre); });
      // si estaba también en este navegador, se saca de ahí (ya queda en la planilla)
      if (!r.local && Datos.gruposLocales().some(function (g) { return clave(g.nombre) === clave(nombre); })) {
        try { localStorage.setItem('facturacion-grupos-' + Datos.planilla, JSON.stringify(Datos.gruposLocales().filter(function (g) { return clave(g.nombre) !== clave(nombre); }))); } catch (e) {}
      }
      return r;
    });
  }
  // todos los grupos con sus miembros (nombres), para Planificación
  function gruposCon(D) {
    var cat = catalogo(D);
    var fijos = GRUPOS.filter(function (g) { return g.id !== 'todas'; }).map(function (g) {
      return { id: g.id, nombre: g.t, fijo: true, lista: cat.filter(function (e) { return g.re.test(e.k); }).sort(function (a, b) { return a.k.localeCompare(b.k, 'es', { numeric: true }); }).map(function (e) { return e.nombre; }) };
    }).filter(function (g) { return g.lista.length; });
    return fijos.concat(gruposPropios(D).map(function (g, i) { return { id: 'p:' + i, nombre: g.nombre, fijo: false, lista: g.lista.slice() }; }));
  }
  function miembros(id) {
    if (id.indexOf('p:') === 0) {
      var g = gruposPropios()[+id.slice(2)]; if (!g) return [];
      return g.lista.map(function (n) { var e = A.cat.filter(function (x) { return x.k === clave(n); })[0]; return e || { nombre: n, k: clave(n), nueva: true }; });
    }
    var gr = GRUPOS.filter(function (x) { return x.id === id; })[0];
    return gr ? A.cat.filter(function (e) { return gr.re.test(e.k); }).sort(function (a, b) { return a.k.localeCompare(b.k, 'es', { numeric: true }); }) : [];
  }
  function pintarGrupos() {
    var elegidas = {}; A.filas.forEach(function (f) { elegidas[clave(f.nombre)] = true; });
    var chip = function (id, t, extra) {
      var m = miembros(id); if (!m.length) return '';
      var todas = m.every(function (e) { return elegidas[e.k]; });
      return '<span class="grupo-caja"><button type="button" class="chip-esc chip-grupo' + (todas ? ' elegida' : '') + '" data-grupo-esc="' + id + '" title="' + (todas ? 'Sacar' : 'Elegir') + ' todas">' +
        (todas ? '✓ ' : '') + esc(t) + ' <small>' + m.length + '</small></button>' + (extra || '') + '</span>';
    };
    $('armGrupos').innerHTML = '<span class="sub">Grupos:</span> ' + GRUPOS.map(function (g) { return chip(g.id, g.t); }).join('') +
      gruposPropios().map(function (g, i) { return chip('p:' + i, '⭐ ' + g.nombre, '<button type="button" class="btn-x" data-borrar-grupo="' + i + '" title="Borrar el grupo ' + esc(g.nombre) + '" aria-label="Borrar grupo">✕</button>'); }).join('');
  }
  function alternarGrupo(id) {
    var m = miembros(id);
    var elegidas = {}; A.filas.forEach(function (f) { elegidas[clave(f.nombre)] = true; });
    if (m.every(function (e) { return elegidas[e.k]; })) {
      var fuera = {}; m.forEach(function (e) { fuera[e.k] = true; });
      A.filas = A.filas.filter(function (f) { return !fuera[clave(f.nombre)]; });
    } else {
      m.forEach(function (e) { if (!elegidas[e.k]) { elegir(e.nombre); if (e.nueva) A.filas[A.filas.length - 1].nueva = true; } });
    }
  }

  // ------------------------------------------------------------ texto ↔ filas
  function plural(p, n) {
    if (!p || Number(n) === 1) return p;
    return /[aeiou]$/i.test(p) ? p + 's' : p + 'es';
  }
  function singular(p) { return String(p || '').replace(/es$/i, '').replace(/s$/i, ''); }
  function textoFecha(iso) {
    if (!iso) return '';
    var d = new Date(iso + 'T12:00:00');
    if (isNaN(d)) return '';
    var dia = d.toLocaleDateString('es-AR', { weekday: 'long' });
    var dd = ('0' + d.getDate()).slice(-2), mm = ('0' + (d.getMonth() + 1)).slice(-2);
    return dia + ', ' + dd + '/' + mm;
  }
  function armarTexto(filas, palabra, formato, titulo) {
    var conFecha = filas.some(function (f) { return f.fecha; });
    var partes = filas.map(function (f) {
      var t = [];
      if (f.fecha) t.push(textoFecha(f.fecha));
      if (palabra && f.cant !== '' && f.cant != null) t.push(f.cant + ' ' + plural(palabra, f.cant));
      else if (f.cant !== '' && f.cant != null && conFecha) t.push(String(f.cant));
      t.push(f.nombre);
      return t.join(' ');
    });
    // Una debajo de la otra: así se ve cada institución en su renglón, en la página y en la planilla
    if (formato === 'lineas') return (titulo ? titulo + '\n' : '') + partes.map(function (t) { return '- ' + t; }).join('\n');
    if (formato === 'lista') return (titulo ? titulo + '\n' : '') + partes.map(function (t, i) { return (i + 1) + '- ' + t; }).join('\n');
    return (titulo ? titulo + ': ' : '') + (conFecha ? '- ' : '') + partes.join(' - ');
  }
  function total(filas) { return filas.reduce(function (s, f) { var n = Number(f.cant); return s + (isFinite(n) ? n : 0); }, 0); }

  // Lee un texto ya escrito (pegado, o lo que tenía la línea) y lo separa en filas
  function leerTexto(t, anio) {
    t = String(t || '').replace(/\r/g, '').trim();
    if (!t) return { filas: [], palabra: '' };
    // "TÍTULO: - jueves, 05/02 …" (formato en un renglón con título)
    var tituloRenglon = '';
    var mT = t.match(new RegExp('^([^\\n:\\-–•\\d][^\\n:]{1,80}):\\s+(?=-\\s|\\d|(?:' + DIAS + ')\\b)', 'i'));
    if (mT && !buscarEnCatalogo(mT[1])) { tituloRenglon = mT[1].trim(); t = t.slice(mT[0].length); }
    var reCorte = new RegExp('\\s-\\s+(?=(?:' + DIAS + ')\\b|\\d{1,2}\\s*\\/\\s*\\d{1,2})', 'i');
    var trozos = [];
    t.split(/\n+/).forEach(function (linea) { linea.split(reCorte).forEach(function (x) { if (x.trim()) trozos.push(x); }); });
    var hayFechas = trozos.some(function (x) { return /\d{1,2}\s*\/\s*\d{1,2}/.test(x); });
    // Sin fechas y con comas: "EP 5, JI 903" → una por institución
    if (!hayFechas && trozos.length === 1 && /[,;]/.test(t)) trozos = t.split(/[,;]+/);
    // Sin fechas, en un renglón con guiones: "1 alarma JIM ALADINO - 1 alarma JIM ANTEOJITO"
    if (!hayFechas && trozos.length === 1 && /\s-\s/.test(t)) {
      var partes = t.replace(/^\s*-\s*/, '').split(/\s+-\s+/);
      if (partes.every(function (x) { return /^\s*\d+\s+\S/.test(x) || buscarEnCatalogo(x); })) trozos = partes;
    }
    var palabra = '', titulo = tituloRenglon, formato = '';
    var filas = [];
    trozos.forEach(function (x, n) {
      // "MES DE AGOSTO 2026" arriba de una lista numerada: es el título
      // También cualquier primer renglón que no sea un destino: no empieza con guion ni número, no tiene
      // fecha y no es una institución de la lista (ej: "ENTREGA DE ALARMAS")
      if (n === 0 && !titulo && (/^\s*MES DE /i.test(x) || (trozos.length > 1 && /\n/.test(t) && !/^\s*[-–•\d]/.test(x) && !/\d{1,2}\s*\/\s*\d{1,2}/.test(x) && !buscarEnCatalogo(x)))) { titulo = x.trim(); return; }
      if (/^\s*\d+\s*-\s+\S/.test(x)) formato = 'lista';
      var s = x.replace(/^\s*[-–•]\s*/, '').replace(/^\s*\d+\s*(?:y\s*\d+\s*)?[)-]\s+/, '').replace(/\t/g, ' ');
      var fecha = '', fechaMala = '';
      var mf = s.match(new RegExp('^(?:(?:' + DIAS + ')\\s*,?\\s*)?(\\d{1,2})\\s*\\/\\s*(\\d{1,2})(?:\\s*\\/\\s*(\\d{2,4}))?\\s*-?\\s*', 'i'));
      if (mf) {
        var y = mf[3] ? (mf[3].length === 2 ? '20' + mf[3] : mf[3]) : String(anio || new Date().getFullYear());
        fecha = y + '-' + ('0' + mf[2]).slice(-2) + '-' + ('0' + mf[1]).slice(-2);
        // NUEVO 1.17.0: una fecha que no existe (31/02, 13/25) no se acomoda sola: se avisa en la fila
        var dt = new Date(+y, +mf[2] - 1, +mf[1]);
        if (dt.getFullYear() !== +y || dt.getMonth() !== +mf[2] - 1 || dt.getDate() !== +mf[1]) { fechaMala = mf[1] + '/' + mf[2]; fecha = ''; }
        s = s.slice(mf[0].length);
      }
      var cant = '';
      // "1 micro …", "2 alarmas …", "3 kits para …": número + palabra de cantidad + institución
      var mc = s.match(/^\s*-?\s*(\d+)\s+([a-záéíóúñü]+)\b\s*(?:para\s+)?-?\s*/i);
      if (mc) {
        var w = singular(mc[2]).toLowerCase(), resto = s.slice(mc[0].length);
        var conocida = /^(micro|servicio|unidad|equipo)$/.test(w) || (A.palabra && w === singular(A.palabra).toLowerCase()) || (palabra && w === palabra);
        if (conocida || (buscarEnCatalogo(resto) && !buscarEnCatalogo(s))) {
          cant = Number(mc[1]); palabra = palabra || w; s = resto;
        }
      }
      // Solo un número adelante (con fecha): "jueves, 03/09 2 EP 41"
      if (!mc || cant === '') { var mn = fecha && s.match(/^\s*(\d+)\s+(?=\S)/); if (mn && buscarEnCatalogo(s.slice(mn[0].length))) { cant = Number(mn[1]); s = s.slice(mn[0].length); } }
      s = s.replace(/^\s*-\s*/, '').replace(/\s+/g, ' ').trim();
      if (!s) return;
      var e = buscarEnCatalogo(s);
      var fila = { nombre: e ? e.nombre : s, fecha: fecha, cant: cant, nueva: !e };
      if (fechaMala) fila.fechaMala = fechaMala;
      filas.push(fila);
    });
    return { filas: filas, palabra: palabra, titulo: titulo, formato: formato };
  }

  // ------------------------------------------------------------ pantalla
  function pintar() {
    var q = clave($('armBuscar').value).split(' ').filter(Boolean);
    var elegidas = {};
    A.filas.forEach(function (f) { elegidas[clave(f.nombre)] = true; });
    var lista = A.cat.filter(function (e) { return coincide(e, q); })
      .sort(function (a, b) { return b.usos - a.usos || a.k.localeCompare(b.k, 'es', { numeric: true }); });
    A.visibles = lista;
    A.resultados = $('armResultados');
    $('armResultados').innerHTML = lista.length
      ? lista.slice(0, 120).map(function (e) {
          if (A.borrando) return '<button type="button" class="chip-esc chip-borrar" data-esc="' + esc(e.nombre) + '">✕ ' + esc(e.nombre) + '</button>';
          return '<button type="button" class="chip-esc' + (elegidas[e.k] ? ' elegida' : '') + '" data-esc="' + esc(e.nombre) + '">' +
            (elegidas[e.k] ? '✓ ' : '') + esc(e.nombre) + (e.usos ? ' <small>' + e.usos + '</small>' : '') + '</button>';
        }).join('') + (lista.length > 120 ? '<span class="sub">…y ' + (lista.length - 120) + ' más: seguí escribiendo para achicar la lista.</span>' : '')
      : '<span class="sub">No hay ninguna con "' + esc($('armBuscar').value) + '". Podés sumarla con ➕ Agregar instituciones.</span>';
    pintarGrupos();
    $('armTodas').hidden = !q.length || !lista.length;
    $('armTodas').textContent = '✓ Elegir las ' + Math.min(lista.length, 120) + ' que aparecen';
    pintarFilas();
  }

  function pintarFilas() {
    var hayFilas = A.filas.length > 0;
    $('armFilasCaja').hidden = !hayFilas;
    $('armVacio').hidden = hayFilas;
    $('armFilas').innerHTML = A.filas.map(function (f, i) {
      return '<tr data-f="' + i + '"><td>' + esc(f.nombre) + (f.nueva ? ' <span class="pill naranja" title="No está en la lista. Podés sumarla con ➕ Agregar instituciones.">nueva</span>' : '') + '</td>' +
        '<td><input type="date" data-arm="fecha" value="' + esc(f.fecha) + '" aria-label="Fecha">' +
          (f.fechaMala ? '<span class="fecha-mala">⚠️ La fecha ' + esc(f.fechaMala) + ' no existe: elegila de nuevo</span>' : '') + '</td>' +
        '<td><input type="number" min="0" step="1" class="num" data-arm="cant" value="' + esc(f.cant) + '" aria-label="Cantidad" placeholder="—"></td>' +
        '<td><button type="button" class="btn-x" data-arm-quitar="' + i + '" aria-label="Quitar">✕</button></td></tr>';
    }).join('');
    pintarFilasSinTabla();
    $('armModoCaja').hidden = !A.permiteSeparadas;
    $('armAplicar').textContent = A.filas.length ? '✓ Usar ' + A.filas.length + (A.filas.length === 1 ? ' institución' : ' instituciones') : '✓ Usar';
    $('armAplicar').disabled = !A.filas.length;
  }

  function elegir(nombre) {
    var k = clave(nombre);
    var i = A.filas.map(function (f) { return clave(f.nombre); }).indexOf(k);
    if (i >= 0) { A.filas.splice(i, 1); return; }
    var ult = A.filas[A.filas.length - 1];
    A.filas.push({ nombre: nombre, fecha: ult ? ult.fecha : '', cant: $('armPalabra').value.trim() ? 1 : '' });
  }

  function agregarNuevas() {
    var t = $('armNuevas').value;
    var nombres = t.split(/[\n,;]+/).map(function (x) { return x.replace(/\s+/g, ' ').trim(); }).filter(Boolean);
    if (!nombres.length) { $('armNuevas').focus(); return; }
    // Las que ya están no se repiten
    var nuevas = nombres.filter(function (n) { return !A.cat.some(function (e) { return e.k === clave(n); }); });
    var bt = $('armNuevasOk');
    var terminar = function (r) {
      bt.disabled = false; bt.textContent = 'Agregar a la lista';
      nuevas.forEach(function (n) { A.cat.push({ nombre: n, k: clave(n), palabras: clave(n).split(' '), usos: 0 }); });
      if (A.alAgregar) A.alAgregar(r);
      nombres.forEach(function (n) {
        var e = A.cat.filter(function (x) { return x.k === clave(n); })[0];
        if (e && !A.filas.some(function (f) { return clave(f.nombre) === e.k; })) elegir(e.nombre);
      });
      A.filas.forEach(function (f) { if (f.nueva && A.cat.some(function (e) { return e.k === clave(f.nombre); })) f.nueva = false; });
      $('armNuevas').value = '';
      $('armNuevasCaja').hidden = true;
      var msg = !nuevas.length ? 'Ya estaban en la lista: quedaron elegidas.'
        : (nuevas.length === 1 ? 'Se sumó "' + nuevas[0] + '"' : 'Se sumaron ' + nuevas.length + ' instituciones') +
          (r && r.local ? (r.error ? ' (solo en esta compu: ' + r.error + ')' : ' (por ahora solo en esta compu)') : ' a la lista de la planilla') + ' y quedaron elegidas.';
      A.toast(msg, r && r.error ? 'error' : 'ok');
      pintar();
    };
    if (!nuevas.length) { terminar(null); return; }
    bt.disabled = true; bt.textContent = '⏳ Guardando…';
    Datos.agregarEscuelas(nuevas, A.enPlanilla).then(terminar);
  }

  // Borrar una institución de la lista: primer toque pregunta, segundo toque borra
  function borrarUna(b) {
    var nombre = b.dataset.esc;
    if (b.dataset.seguro !== '1') {
      A.resultados.querySelectorAll('[data-seguro="1"]').forEach(function (x) { x.dataset.seguro = ''; x.classList.remove('peligro'); x.textContent = '✕ ' + x.dataset.esc; });
      b.dataset.seguro = '1'; b.classList.add('peligro'); b.textContent = '¿Borrar ' + nombre + '? Tocá de nuevo';
      setTimeout(function () { if (b.isConnected && b.dataset.seguro === '1') { b.dataset.seguro = ''; b.classList.remove('peligro'); b.textContent = '✕ ' + nombre; } }, 5000);
      return;
    }
    b.disabled = true; b.textContent = '⏳ Borrando…';
    Datos.borrarEscuelas([nombre], A.enPlanillaBorrar).then(function (r) {
      var k = clave(nombre);
      A.cat = A.cat.filter(function (x) { return x.k !== k; });
      A.filas = A.filas.filter(function (f) { return clave(f.nombre) !== k; });
      if (A.alAgregar) A.alAgregar(r);
      A.toast('Se borró "' + nombre + '" de la lista' + (r.local ? (r.error ? ' (solo en esta compu: ' + r.error + ')' : ' (en esta compu)') : ' de la planilla') + '.', r.error ? 'error' : 'ok');
      pintar();
    });
  }

  function pegar() {
    A.palabra = $('armPalabra').value.trim();
    var r = leerTexto($('armPegado').value, A.anio);
    if (!r.filas.length) { $('armPegado').focus(); return; }
    r.filas.forEach(function (f) { A.filas.push(f); });
    if (r.palabra && !$('armPalabra').value.trim()) $('armPalabra').value = r.palabra;
    if (r.titulo) $('armTitulo2').value = r.titulo;
    if (r.formato === 'lista') ponerFormato('lista');
    $('armPegado').value = '';
    $('armPegarCaja').hidden = true;
    var nuevas = r.filas.filter(function (f) { return f.nueva; }).length;
    A.toast('Se leyeron ' + r.filas.length + ' destinos' + (nuevas ? '. ' + nuevas + ' no están en la lista (marcadas como "nueva"): revisalas.' : '.'), nuevas ? '' : 'ok');
    pintar();
  }

  /**
   * Abre el armador.
   * op = { D, valor (texto actual), anio, permiteSeparadas, puedeCantidad, enPlanilla, toast, alAplicar(res) }
   * res = { modo: 'juntas'|'separadas', texto, filas:[{nombre, fecha, cant}], total, usarTotal }
   */
  function abrir(op) {
    var pref = leerPref();
    DG = op.D || DG;
    A = { cat: catalogo(op.D), filas: [], anio: op.anio, permiteSeparadas: !!op.permiteSeparadas, puedeCantidad: !!op.puedeCantidad,
          enPlanilla: !!op.enPlanilla, enPlanillaBorrar: !!op.enPlanillaBorrar, borrando: false, palabra: '', toast: op.toast || function () {}, alAplicar: op.alAplicar, alAgregar: op.alAgregar };
    $('armPalabra').value = pref.palabra != null ? pref.palabra : (esNoe() ? 'micro' : '');
    var juntas = !op.permiteSeparadas || (pref.modo ? pref.modo === 'juntas' : esNoe());
    $('armModoJuntas').checked = juntas; $('armModoSeparadas').checked = !juntas;
    $('armUsarTotal').checked = pref.usarTotal !== false;
    $('armTitulo2').value = '';
    ponerFormato(pref.formato);
    $('armGuardarGrupoCaja').hidden = true;
    A.palabra = $('armPalabra').value.trim();
    if (op.valor) {
      var r = leerTexto(op.valor, op.anio);
      A.filas = r.filas;
      if (r.palabra) $('armPalabra').value = r.palabra;
      if (r.titulo) $('armTitulo2').value = r.titulo;
      if (r.formato) ponerFormato(r.formato);
      else if (/\n/.test(op.valor)) ponerFormato('lineas');
      else if (r.filas.length > 1) ponerFormato('renglon');
    }
    $('armBuscar').value = '';
    $('armNuevasCaja').hidden = true; $('armPegarCaja').hidden = true;
    $('armModoBorrar').classList.remove('activo'); $('armModoBorrar').textContent = '🗑️ Borrar de la lista'; $('armBorrarAviso').hidden = true;
    pintar();
    $('dlgEscuelas').showModal();
    setTimeout(function () { $('armBuscar').focus(); }, 30);
  }

  function aplicar() {
    if (!A || !A.filas.length) return;
    var mala = A.filas.filter(function (f) { return f.fechaMala; })[0];
    if (mala) { A.toast('⚠️ La fecha ' + mala.fechaMala + ' de ' + mala.nombre + ' no existe: elegila de nuevo o borrala.', 'error'); return; }
    var juntas = $('armModoJuntas').checked, palabra = $('armPalabra').value.trim();
    guardarPref({ palabra: palabra, modo: juntas ? 'juntas' : 'separadas', usarTotal: $('armUsarTotal').checked, formato: formatoElegido() });
    var res = { modo: juntas ? 'juntas' : 'separadas', filas: A.filas.slice(), total: total(A.filas),
                texto: juntas ? armarTexto(A.filas, palabra, formatoElegido(), $('armTitulo2').value.trim()) : '', usarTotal: juntas && A.puedeCantidad && $('armUsarTotal').checked };
    $('dlgEscuelas').close();
    A.alAplicar(res);
  }

  function iniciar() {
    if (!$('dlgEscuelas')) return;
    $('armBuscar').addEventListener('input', pintar);
    $('armBuscar').addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      // Enter: si queda una sola, se elige; si no, se avisa
      if (A.visibles.length === 1) { elegir(A.visibles[0].nombre); $('armBuscar').value = ''; pintar(); }
      else if (!A.visibles.length) { $('armNuevasCaja').hidden = false; $('armNuevas').value = $('armBuscar').value; $('armNuevas').focus(); }
    });
    $('armResultados').addEventListener('click', function (e) {
      var b = e.target.closest('[data-esc]'); if (!b) return;
      if (A.borrando) { borrarUna(b); return; }
      elegir(b.dataset.esc); pintar(); $('armBuscar').focus();
    });
    $('armModoBorrar').addEventListener('click', function () {
      A.borrando = !A.borrando;
      $('armModoBorrar').classList.toggle('activo', A.borrando);
      $('armModoBorrar').textContent = A.borrando ? '✓ Listo, terminar de borrar' : '🗑️ Borrar de la lista';
      $('armBorrarAviso').hidden = !A.borrando;
      pintar();
    });
    $('armGrupos').addEventListener('click', function (e) {
      var bg = e.target.closest('[data-borrar-grupo]');
      if (bg) {
        var gs = gruposPropios(), g = gs[+bg.dataset.borrarGrupo];
        if (bg.dataset.seguro !== '1') { bg.dataset.seguro = '1'; bg.textContent = '¿Borrar?'; setTimeout(function () { if (bg.isConnected) { bg.dataset.seguro = ''; bg.textContent = '✕'; } }, 4000); return; }
        cambiarGrupo('borrar', g.nombre).then(function () { A.toast('Se borró el grupo "' + g.nombre + '".', 'ok'); pintar(); })
          .catch(function (err) { A.toast('❌ No se pudo borrar el grupo: ' + err.message, 'error'); });
        return;
      }
      var b = e.target.closest('[data-grupo-esc]'); if (!b) return;
      alternarGrupo(b.dataset.grupoEsc); pintar();
    });
    $('armGuardarGrupo').addEventListener('click', function () {
      $('armGuardarGrupoCaja').hidden = !$('armGuardarGrupoCaja').hidden;
      if (!$('armGuardarGrupoCaja').hidden) { $('armNombreGrupo').value = $('armTitulo2').value.trim(); $('armNombreGrupo').focus(); }
    });
    $('armGuardarGrupoOk').addEventListener('click', function () {
      var n = $('armNombreGrupo').value.trim();
      if (!n) { $('armNombreGrupo').focus(); return; }
      var cant = A.filas.length;
      cambiarGrupo('guardar', n, A.filas.map(function (f) { return f.nombre; })).then(function (r) {
        $('armGuardarGrupoCaja').hidden = true;
        A.toast('Se guardó el grupo "' + n + '" con ' + cant + ' instituciones' + (r.local ? ' (en este navegador)' : ' en la planilla') + '. Lo vas a ver arriba, en Grupos.', 'ok');
        pintar();
      }).catch(function (err) { A.toast('❌ No se pudo guardar el grupo: ' + err.message, 'error'); });
    });
    $('armNombreGrupo').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); $('armGuardarGrupoOk').click(); } });
    [$('armFormatoLista'), $('armFormatoRenglon'), $('armFormatoLineas')].forEach(function (x) { x.addEventListener('change', pintarFilasSinTabla); });
    $('armTitulo2').addEventListener('input', pintarFilasSinTabla);
    $('armTodas').addEventListener('click', function () {
      A.visibles.slice(0, 120).forEach(function (e) { if (!A.filas.some(function (f) { return clave(f.nombre) === e.k; })) elegir(e.nombre); });
      $('armBuscar').value = ''; pintar();
    });
    $('armFilas').addEventListener('input', function (e) {
      var tr = e.target.closest('tr[data-f]'); if (!tr) return;
      var f = A.filas[+tr.dataset.f];
      if (e.target.dataset.arm === 'fecha') { f.fecha = e.target.value; if (f.fechaMala) { delete f.fechaMala; var m = e.target.parentNode.querySelector('.fecha-mala'); if (m) m.remove(); } }
      if (e.target.dataset.arm === 'cant') f.cant = e.target.value === '' ? '' : Number(e.target.value);
      pintarFilasSinTabla();
    });
    $('armFilas').addEventListener('click', function (e) {
      var q = e.target.closest('[data-arm-quitar]'); if (!q) return;
      A.filas.splice(+q.dataset.armQuitar, 1); pintar();
    });
    $('armPalabra').addEventListener('input', pintarFilasSinTabla);
    [$('armModoJuntas'), $('armModoSeparadas'), $('armUsarTotal')].forEach(function (x) { x.addEventListener('change', pintarFilasSinTabla); });
    $('armFechaTodas').addEventListener('click', function () {
      var f = A.filas.filter(function (x) { return x.fecha; })[0];
      if (!f) { A.toast('Poné la fecha en la primera fila y tocá de nuevo para copiarla a todas.', ''); return; }
      A.filas.forEach(function (x) { x.fecha = f.fecha; }); pintarFilas();
    });
    $('armCantTodas').addEventListener('click', function () {
      var n = $('armCantValor').value.trim();
      if (n === '' || !(Number(n) >= 0)) { $('armCantValor').focus(); return; }
      A.filas.forEach(function (x) { x.cant = Number(n); }); pintarFilas();
    });
    $('armCantValor').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); $('armCantTodas').click(); } });
    $('armOrdenar').addEventListener('click', function () {
      A.filas.sort(function (a, b) { return (a.fecha || '9999').localeCompare(b.fecha || '9999'); }); pintarFilas();
    });
    $('armVaciar').addEventListener('click', function () { A.filas = []; pintar(); });
    $('armMostrarNuevas').addEventListener('click', function () { $('armNuevasCaja').hidden = !$('armNuevasCaja').hidden; $('armPegarCaja').hidden = true; if (!$('armNuevasCaja').hidden) $('armNuevas').focus(); });
    $('armMostrarPegar').addEventListener('click', function () { $('armPegarCaja').hidden = !$('armPegarCaja').hidden; $('armNuevasCaja').hidden = true; if (!$('armPegarCaja').hidden) $('armPegado').focus(); });
    $('armNuevasOk').addEventListener('click', agregarNuevas);
    $('armPegarOk').addEventListener('click', pegar);
    $('armCancelar').addEventListener('click', function () { $('dlgEscuelas').close(); });
    $('armAplicar').addEventListener('click', aplicar);
  }
  // Repinta vista previa y total sin rehacer la tabla (para no perder el foco al escribir)
  function formatoElegido() { return $('armFormatoLista').checked ? 'lista' : ($('armFormatoRenglon').checked ? 'renglon' : 'lineas'); }
  function ponerFormato(f) {
    $('armFormatoLineas').checked = f !== 'lista' && f !== 'renglon';
    $('armFormatoLista').checked = f === 'lista';
    $('armFormatoRenglon').checked = f === 'renglon';
  }
  function pintarFilasSinTabla() {
    var juntas = $('armModoJuntas').checked, palabra = $('armPalabra').value.trim(), tot = total(A.filas);
    $('armVista').textContent = A.filas.length ? (juntas ? armarTexto(A.filas, palabra, formatoElegido(), $('armTitulo2').value.trim()) : A.filas.map(function (f) { return f.nombre; }).join(' · ')) : '';
    $('armTotal').textContent = tot ? 'Total: ' + tot + (palabra ? ' ' + plural(palabra, tot) : '') : '';
    $('armUsarTotalCaja').hidden = !juntas || !A.puedeCantidad || !tot;
    $('armFormatoCaja').hidden = !juntas;
    var arriba = A.filas.length ? '(' + A.filas.length + ')' : '';
    $('armCuenta').textContent = arriba;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
  window.Armador = { nombres: function (D) { return catalogo(D).map(function (e) { return e.nombre; }); },
    grupos: function (D) { DG = D || DG; return gruposCon(D); }, cambiarGrupo: function (op, nombre, lista, D) { DG = D || DG; return cambiarGrupo(op, nombre, lista, D); }, abrir: abrir, leerTexto: function (t, a) { A = A || { cat: catalogo(null) }; return leerTexto(t, a); }, clave: clave };
})();
