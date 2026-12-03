// Flujo de cobro en la terminal Point, independiente de si es simulada o real.
import { CONFIG } from '../config.js';
import { SimuladorPoint, MOTIVOS_RECHAZO } from './simulador.js';
import { BackendPoint } from './backend.js';

export const point =
  CONFIG.modoPago === 'backend'
    ? new BackendPoint({ backendUrl: CONFIG.backendUrl, terminalId: CONFIG.terminalId })
    : new SimuladorPoint({ terminalId: CONFIG.terminalId });

export const esSimulado = CONFIG.modoPago !== 'backend';

const pesos = (centavos) => (centavos / 100).toFixed(2);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Cobra en la terminal y espera el resultado final.
 * @param {object} p
 * @param {number} p.total            total en centavos MXN
 * @param {string} p.descripcion
 * @param {string} p.folio            external_reference (único por cobro)
 * @param {(e:string, orden?:object)=>void} p.onEstado  'enviando' | 'esperando' | 'procesando' | 'cancelando'
 * @param {AbortSignal} p.signal      abortar = cancelar la orden
 * @returns {Promise<{resultado:'aprobado'|'rechazado'|'cancelado'|'expirado'|'error', motivo?:string, orden?:object}>}
 */
export async function cobrar({ total, descripcion, folio, onEstado, signal }) {
  onEstado?.('enviando');
  let orden;
  try {
    orden = await point.crearOrden(
      {
        type: 'point',
        external_reference: folio,
        description: descripcion.slice(0, 150),
        expiration_time: `PT${CONFIG.expiracionSegundos}S`,
        transactions: { payments: [{ amount: pesos(total) }] },
        config: { point: { terminal_id: CONFIG.terminalId, print_on_terminal: 'no_ticket' } },
      },
      { idempotencyKey: crypto.randomUUID() },
    );
  } catch (e) {
    return { resultado: 'error', motivo: e.code === 'terminal_busy' ? 'La terminal está ocupada.' : 'No pudimos conectar con la terminal.' };
  }

  let cancelando = false;
  const cancelar = async () => {
    if (cancelando) return;
    cancelando = true;
    onEstado?.('cancelando', orden);
    try {
      await point.cancelarOrden(orden.id, { permitirEnTerminal: true });
    } catch {
      // Ya pasó a un estado final (p. ej. el pago se aprobó justo antes): el sondeo lo verá.
    }
  };
  signal?.addEventListener('abort', cancelar, { once: true });

  try {
    for (;;) {
      orden = await point.consultarOrden(orden.id).catch(() => orden);
      const pago = orden.transactions?.payments?.[0] ?? {};

      switch (orden.status) {
        case 'processed':
          return { resultado: 'aprobado', orden };
        case 'failed':
          return { resultado: 'rechazado', motivo: MOTIVOS_RECHAZO[pago.status_detail] ?? 'El pago fue rechazado.', orden };
        case 'canceled':
          return { resultado: 'cancelado', orden };
        case 'expired':
          return { resultado: 'expirado', orden };
        case 'action_required':
          // Solo en modo PDV; requiere revisar en la terminal.
          return { resultado: 'error', motivo: 'Revisa la terminal o acude a recepción.', orden };
      }
      if (!cancelando) {
        onEstado?.(pago.status === 'action_required' ? 'procesando' : 'esperando', orden);
      }
      await espera(CONFIG.consultaCadaMs);
    }
  } finally {
    signal?.removeEventListener('abort', cancelar);
  }
}
