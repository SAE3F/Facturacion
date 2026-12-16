// Configuración de la página. Lo único que hay que tocar al publicar.
window.CONFIG = {
  VERSION: '1.22.0',
  // Dirección de la aplicación web del Apps Script (termina en /exec).
  // Vacía = modo prueba con datos inventados (sirve para ver la página sin la planilla).
  SCRIPT_URL: 'https://script.google.com/macros/s/AKfycbwRBbmAW6MpJ2W_34efhs8Vhm2o_r5epXUedKiAxcbeeh7Mn-cXImLMImmYO1OQKdwX/exec',
  // Dirección del Apps Script de la planilla de PRUEBA (la copia). La usa el modo prueba, que se prende
  // desde Estado del sistema. Vacía = el modo prueba usa datos inventados.
  SCRIPT_URL_PRUEBA: 'https://script.google.com/macros/s/AKfycbw4YSdMjQYZSiGffmF_7lbHXMT5OyP3mO7hk7jd5nfYldUSMoxMaSsPJO85tzDkf_jJsA/exec',
  // Equipo dueño de esta planilla: se muestra delante del nombre de cada contrato (si no lo tiene ya)
  PREFIJO_EQUIPO: 'SAE',
  // NUEVO 1.12.0: otras planillas con la misma estructura. Por ahora solo se ven en modo prueba,
  // con el selector de planilla del encabezado. SCRIPT_URL_PRUEBA vacía = datos inventados.
  PLANILLAS: {
    noe: { nombre: 'Noe · Suministros', titulo: 'Suministros', prefijo: '',
      SCRIPT_URL_PRUEBA: 'https://script.google.com/macros/s/AKfycbzKMsF0f8HzsaGHtCQ2x8dw__1n_adwfT9kHHxyTaMCRAegAFyXMobYZN5vAg2XSH5Q_Q/exec' }
  },
  // Versión mínima del script que espera esta página (si la planilla tiene uno más viejo, avisa).
  VERSION_SCRIPT_MINIMA: '1.6.0',
  // NUEVO 1.17.0: última versión del script. Si la planilla tiene una anterior (pero no tan vieja como la
  // mínima), todo sigue andando y Estado del sistema avisa que conviene actualizarlo.
  VERSION_SCRIPT_ACTUAL: '1.12.0'
};
