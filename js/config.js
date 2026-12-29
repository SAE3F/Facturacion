// Configuración de la página. Lo único que hay que tocar al publicar.
window.CONFIG = {
  VERSION: '1.32.1',
  // Dirección de la aplicación web del Apps Script (termina en /exec).
  // Vacía = modo prueba con datos inventados (sirve para ver la página sin la planilla).
  SCRIPT_URL: 'https://script.google.com/macros/s/AKfycbwRBbmAW6MpJ2W_34efhs8Vhm2o_r5epXUedKiAxcbeeh7Mn-cXImLMImmYO1OQKdwX/exec',
  // Planilla de prueba retirada (vacía = si se activa modo prueba, usa datos inventados sin tocar ninguna planilla).
  SCRIPT_URL_PRUEBA: '',
  // Equipo dueño de esta planilla: se muestra delante del nombre de cada contrato (si no lo tiene ya)
  PREFIJO_EQUIPO: 'SAE',
  // Otras planillas con la misma estructura.
  // - En modo oficial: aparecen en el selector si tienen SCRIPT_URL cargada.
  // - En modo prueba: usan SCRIPT_URL_PRUEBA (vacía = datos inventados).
  // - usuariosPorDefecto: mails del Portal que abren directo en esa planilla (pueden cambiar igual desde el selector).
  PLANILLAS: {
    noe: {
      nombre: 'Noe · Suministros',
      titulo: 'Suministros',
      prefijo: '',
      usuariosPorDefecto: ['adm.educacion3f@gmail.com'],
      // Planilla oficial "2026 - SUMINISTROS":
      SCRIPT_URL: 'https://script.google.com/macros/s/AKfycbyfu2MGoddZAbht2kn3IHueck61WcyJwZiCMZnep_C_0noq81aUVBrj6WedZIJdrS5Yvw/exec',
      SCRIPT_URL_PRUEBA: ''
    }
  },
  // Versión mínima del script que espera esta página (si la planilla tiene uno más viejo, avisa).
  VERSION_SCRIPT_MINIMA: '1.6.0',
  // Última versión del script. Si la planilla tiene una anterior (pero >= mínima), todo sigue andando y Estado del sistema avisa.
  VERSION_SCRIPT_ACTUAL: '1.16.5'
};
