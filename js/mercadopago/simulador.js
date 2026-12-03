// Simulador de la terminal Mercado Pago Point (API de Orders, type "point").
//
// Imita los endpoints que usará el servidor real:
//   POST /v1/orders              → crearOrden()
//   GET  /v1/orders/{id}         → consultarOrden()
//   POST /v1/orders/{id}/cancel  → cancelarOrden()
// y los estados documentados en
// https://www.mercadopago.com.mx/developers/es/docs/mp-point/resources/status-order-transaction
//
// En lugar de una terminal física, la "terminal" es un panel en pantalla
// (ver panelTerminal en app.js) que llama a terminal.aprobar(), .rechazar(), etc.

const id = (p) => `${p}${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
const ahora = () => new Date().toISOString();

export const MOTIVOS_RECHAZO = {
  rejected_by_issuer: 'El banco rechazó la tarjeta.',
  insufficient_amount: 'Fondos insuficientes.',
  card_disabled: 'La tarjeta está bloqueada.',
  bad_filled_card_data: 'Datos de la tarjeta incorrectos.',
  high_risk: 'El pago no pudo ser autorizado.',
  processing_error: 'Error de la terminal.',
};

export class SimuladorPoint {
  constructor({ terminalId }) {
    this.terminalId = terminalId;
    this.ordenes = new Map();
    this.idempotencia = new Map();
    this.oyentes = new Set();
  }

  /** Avisa a la terminal simulada cuando cambia una orden. */
  suscribir(fn) {
    this.oyentes.add(fn);
    return () => this.oyentes.delete(fn);
  }

  _emitir(orden) {
    orden.last_updated_date = ahora();
    for (const fn of this.oyentes) fn(structuredClone(orden));
  }

  _ponerEstado(orden, status, status_detail, pagoStatus = status, pagoDetail = status_detail) {
    orden.status = status;
    orden.status_detail = status_detail;
    const pago = orden.transactions.payments[0];
    pago.status = pagoStatus;
    pago.status_detail = pagoDetail;
    this._emitir(orden);
  }

  async crearOrden(body, { idempotencyKey } = {}) {
    await espera(300);
    if (!idempotencyKey) throw errorApi(400, 'missing_idempotency_key');
    if (this.idempotencia.has(idempotencyKey)) return structuredClone(this.ordenes.get(this.idempotencia.get(idempotencyKey)));
    if (body?.type !== 'point') throw errorApi(400, 'invalid_type');
    if (body?.config?.point?.terminal_id !== this.terminalId) throw errorApi(400, 'invalid_terminal_id');
    if ([...this.ordenes.values()].some((o) => o.status === 'created' || o.status === 'at_terminal' || o.status === 'action_required')) {
      throw errorApi(409, 'terminal_busy');
    }

    const segundos = parseDuracion(body.expiration_time ?? 'PT15M');
    const orden = {
      id: id('ORD'),
      type: 'point',
      external_reference: body.external_reference,
      description: body.description,
      status: 'created',
      status_detail: 'created',
      currency: 'MXN',
      country_code: 'MEX',
      created_date: ahora(),
      last_updated_date: ahora(),
      expiration_time: body.expiration_time ?? 'PT15M',
      config: { point: { terminal_id: this.terminalId } },
      transactions: {
        payments: [{ id: id('PAY'), amount: body.transactions.payments[0].amount, status: 'created', status_detail: 'created' }],
      },
    };
    this.ordenes.set(orden.id, orden);
    this.idempotencia.set(idempotencyKey, orden.id);

    // La terminal "jala" la orden poco después.
    setTimeout(() => {
      if (orden.status === 'created') this._ponerEstado(orden, 'at_terminal', 'at_terminal');
    }, 800);
    // Vencimiento.
    orden._vence = setTimeout(() => {
      if (['created', 'at_terminal'].includes(orden.status)) this._ponerEstado(orden, 'expired', 'expired');
    }, segundos * 1000);

    this._emitir(orden);
    return structuredClone(orden);
  }

  async consultarOrden(ordenId) {
    await espera(80);
    const o = this.ordenes.get(ordenId);
    if (!o) throw errorApi(404, 'order_not_found');
    return structuredClone(o);
  }

  async cancelarOrden(ordenId, { permitirEnTerminal = false } = {}) {
    await espera(200);
    const o = this.ordenes.get(ordenId);
    if (!o) throw errorApi(404, 'order_not_found');
    if (o.status === 'created') {
      this._ponerEstado(o, 'canceled', 'canceled', 'canceled', 'canceled_by_api');
      return { http: 200, orden: structuredClone(o) };
    }
    if (o.status === 'at_terminal') {
      if (!permitirEnTerminal) throw errorApi(409, 'cannot_cancel_order');
      // Asíncrono: 202 y luego se confirma.
      o.transactions.payments[0].status_detail = 'cancellation_requested';
      this._emitir(o);
      setTimeout(() => {
        if (o.status === 'at_terminal') this._ponerEstado(o, 'canceled', 'canceled', 'canceled', 'canceled_by_api');
      }, 700);
      return { http: 202, orden: structuredClone(o) };
    }
    throw errorApi(409, 'cannot_cancel_order');
  }

  // ---- Acciones de la "terminal física" simulada ----

  _activa() {
    return [...this.ordenes.values()].find((o) => o.status === 'at_terminal');
  }

  /** El paciente acerca la tarjeta y el banco aprueba. */
  aprobar() {
    const o = this._activa();
    if (!o) return;
    this._ponerEstado(o, 'at_terminal', 'at_terminal', 'action_required', 'waiting_payment');
    setTimeout(() => {
      const pago = o.transactions.payments[0];
      pago.authorization_code = String(Math.floor(100000 + Math.random() * 900000));
      pago.payment_method = { id: 'debvisa', type: 'debit_card' };
      pago.card = { last_four_digits: String(Math.floor(1000 + Math.random() * 9000)) };
      clearTimeout(o._vence);
      this._ponerEstado(o, 'processed', 'processed', 'processed', 'accredited');
    }, 1800);
  }

  /** El banco rechaza la tarjeta. */
  rechazar(motivo = 'rejected_by_issuer') {
    const o = this._activa();
    if (!o) return;
    this._ponerEstado(o, 'at_terminal', 'at_terminal', 'action_required', 'waiting_payment');
    setTimeout(() => {
      clearTimeout(o._vence);
      this._ponerEstado(o, 'failed', 'failed', 'failed', motivo);
    }, 1500);
  }

  /** El paciente presiona cancelar en la terminal. */
  cancelarEnTerminal() {
    const o = this._activa();
    if (!o) return;
    clearTimeout(o._vence);
    this._ponerEstado(o, 'canceled', 'canceled', 'canceled', 'canceled_on_terminal');
  }

  /** Fuerza el vencimiento (para probar la orden expirada). */
  vencer() {
    const o = this._activa();
    if (!o) return;
    clearTimeout(o._vence);
    this._ponerEstado(o, 'expired', 'expired');
  }
}

function espera(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function errorApi(http, code) {
  const e = new Error(code);
  e.http = http;
  e.code = code;
  return e;
}

function parseDuracion(iso) {
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso);
  if (!m) return 900;
  return (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0);
}
