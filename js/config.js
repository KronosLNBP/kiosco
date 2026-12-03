// Configuración del quiosco. Se puede sobrescribir con parámetros en la URL,
// p. ej. ?pago=backend&terminal=NEWLAND_N950__XXXX
const q = new URLSearchParams(location.search);

export const CONFIG = {
  clinica: 'Clínica de Rodilla',
  sucursal: q.get('sucursal') || 'Sucursal Centro',
  // Prefijo de la sucursal para external_reference (folio).
  prefijoFolio: 'CEN',

  // 'simulado': terminal Mercado Pago Point simulada en pantalla (sin credenciales).
  // 'backend':  órdenes reales a través de nuestro servidor (ver js/mercadopago/backend.js).
  modoPago: q.get('pago') || 'simulado',
  terminalId: q.get('terminal') || 'NEWLAND_N950__SIMULADA0001',
  backendUrl: q.get('backend') || '/api',

  // Vigencia de la orden en la terminal (expiration_time de Mercado Pago).
  expiracionSegundos: 120,
  // Cada cuánto se consulta el estado de la orden.
  consultaCadaMs: 1000,
};
