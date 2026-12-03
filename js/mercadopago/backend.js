// Cliente para el modo real. El navegador del quiosco NUNCA debe tener el
// access token de Mercado Pago: estas llamadas van a nuestro servidor, que
// las reenvía a https://api.mercadopago.com/v1/orders con
// "Authorization: Bearer <ACCESS_TOKEN>" y el X-Idempotency-Key recibido.
//
// Rutas que debe exponer el servidor (mismo cuerpo y respuesta que Mercado Pago):
//   POST {backendUrl}/point/orders
//   GET  {backendUrl}/point/orders/:id
//   POST {backendUrl}/point/orders/:id/cancel   (reenvía x-allow-cancelable-status)
//
// Tiene la misma interfaz que SimuladorPoint, así que cambiar de modo
// es solo ?pago=backend (o CONFIG.modoPago).

export class BackendPoint {
  constructor({ backendUrl, terminalId }) {
    this.base = backendUrl.replace(/\/$/, '');
    this.terminalId = terminalId;
  }

  async _pedir(ruta, { method = 'GET', body, headers = {} } = {}) {
    const r = await fetch(`${this.base}${ruta}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    const datos = await r.json().catch(() => ({}));
    if (!r.ok) {
      const e = new Error(datos.code || datos.message || `HTTP ${r.status}`);
      e.http = r.status;
      e.code = datos.code;
      throw e;
    }
    return { http: r.status, datos };
  }

  async crearOrden(body, { idempotencyKey }) {
    return (await this._pedir('/point/orders', { method: 'POST', body, headers: { 'X-Idempotency-Key': idempotencyKey } })).datos;
  }

  async consultarOrden(id) {
    return (await this._pedir(`/point/orders/${encodeURIComponent(id)}`)).datos;
  }

  async cancelarOrden(id, { permitirEnTerminal = false } = {}) {
    const { http, datos } = await this._pedir(`/point/orders/${encodeURIComponent(id)}/cancel`, {
      method: 'POST',
      headers: {
        'X-Idempotency-Key': crypto.randomUUID(),
        ...(permitirEnTerminal ? { 'x-allow-cancelable-status': 'at_terminal' } : {}),
      },
    });
    return { http, orden: datos };
  }

  // En modo real la terminal es física: no hay acciones simuladas.
  suscribir() {
    return () => {};
  }
}
