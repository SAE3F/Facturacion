// Configuración de la página. Lo único que hay que tocar al publicar.
window.CONFIG = {
  VERSION: '1.10.1',
  // Dirección de la aplicación web del Apps Script (termina en /exec).
  // Vacía = modo prueba con datos inventados (sirve para ver la página sin la planilla).
  SCRIPT_URL: 'https://script.google.com/macros/s/AKfycbwRBbmAW6MpJ2W_34efhs8Vhm2o_r5epXUedKiAxcbeeh7Mn-cXImLMImmYO1OQKdwX/exec',
  // Dirección del Apps Script de la planilla de PRUEBA (la copia). La usa el modo prueba, que se prende
  // desde Estado del sistema. Vacía = el modo prueba usa datos inventados.
  SCRIPT_URL_PRUEBA: 'https://script.google.com/macros/s/AKfycbw4YSdMjQYZSiGffmF_7lbHXMT5OyP3mO7hk7jd5nfYldUSMoxMaSsPJO85tzDkf_jJsA/exec',
  // Equipo dueño de esta planilla: se muestra delante del nombre de cada contrato (si no lo tiene ya)
  PREFIJO_EQUIPO: 'SAE',
  // Versión mínima del script que espera esta página (si la planilla tiene uno más viejo, avisa).
  VERSION_SCRIPT_MINIMA: '1.5.0'
};
