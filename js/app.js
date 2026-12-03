import { CATEGORIAS, SERVICIOS, servicioPorId, formatoMXN } from './catalogo.js';
import { buscarCita, asignarFicha, siguienteFolio } from './api.js';
import { CONFIG } from './config.js';
import { cobrar, point, esSimulado } from './mercadopago/cobro.js';

const CLINICA = CONFIG.clinica;
const SUCURSAL = CONFIG.sucursal;
const INACTIVIDAD_MS = 60_000; // sin toques → pregunta "¿Sigues ahí?"
const AVISO_MS = 15_000; // tiempo para responder antes de reiniciar
const REGRESO_FINAL_MS = 20_000; // pantalla de ficha → inicio

const $app = document.getElementById('app');
const $modal = document.getElementById('modal');

const estadoInicial = () => ({
  pantalla: 'inicio',
  categoria: CATEGORIAS[0].id,
  carrito: [], // [{ id, cantidad }]
  celular: '',
  cita: undefined, // undefined = sin buscar, null = no encontrada
  buscando: false,
  factura: null, // true | false | null (sin responder)
  pago: null, // 'enviando' | 'esperando' | 'procesando' | 'cancelando' | 'fallo'
  pagoMotivo: '',
  aviso: '', // mensaje informativo en el resumen (p. ej. pago cancelado)
  recibo: null, // datos del pago aprobado
  ficha: null,
  hoja: null, // id de servicio con hoja de cantidad abierta
});

let S = estadoInicial();

function set(cambios) {
  S = { ...S, ...cambios };
  render();
}

// ---------- Carrito ----------

const lineas = () =>
  S.carrito.map((l) => ({ ...l, servicio: servicioPorId(l.id) })).filter((l) => l.servicio);
const total = () => lineas().reduce((t, l) => t + l.servicio.precio * l.cantidad, 0);
const piezas = () => S.carrito.reduce((n, l) => n + l.cantidad, 0);
const enCarrito = (id) => S.carrito.find((l) => l.id === id);
const hayNoFacturables = () => lineas().some((l) => !l.servicio.facturable);
const todoNoFacturable = () => lineas().length > 0 && lineas().every((l) => !l.servicio.facturable);

function ponerCantidad(id, cantidad) {
  const resto = S.carrito.filter((l) => l.id !== id);
  const carrito = cantidad > 0 ? [...resto, { id, cantidad }] : resto;
  // mantener el orden del catálogo
  carrito.sort(
    (a, b) => SERVICIOS.findIndex((s) => s.id === a.id) - SERVICIOS.findIndex((s) => s.id === b.id),
  );
  return carrito;
}

// ---------- Plantillas ----------

const encabezado = (atras = true) => `
  <header class="hdr">
    ${atras ? `<button class="hdr-atras" data-a="atras" aria-label="Regresar">‹</button>` : '<span></span>'}
    <div class="hdr-marca"><span class="logo">+</span>${CLINICA} · ${SUCURSAL}</div>
    <button class="hdr-salir" data-a="reiniciar">Cancelar</button>
  </header>`;

const encabezadoFijo = `<header class="hdr"><span></span><div class="hdr-marca"><span class="logo">+</span>${CLINICA} · ${SUCURSAL}</div><span></span></header>`;

const ayuda = `<footer class="ayuda">¿Necesitas ayuda? Acércate a recepción</footer>`;

const pantallas = {
  inicio: () => `
    <main class="inicio" data-a="empezar">
      <div class="inicio-logo">+</div>
      <p class="inicio-sub">${CLINICA} · ${SUCURSAL}</p>
      <h1 class="inicio-tit">PAGA<br>AQUÍ</h1>
      <p class="inicio-lead">Paga tu consulta o tratamiento<br>y recibe tu ficha</p>
      <div class="inicio-cta"><span class="pulso"></span>Toca para comenzar</div>
      <p class="inicio-tarjetas">💳 Tarjeta de débito o crédito</p>
    </main>`,

  motivo: () => `
    ${encabezado(false)}
    <main class="cuerpo">
      <h1>¿A qué vienes hoy?</h1>
      <div class="opciones">
        <button class="opcion" data-a="tengo-cita"><span class="ic">📅</span><span><b>Tengo cita</b><small>Te buscamos con tu celular</small></span></button>
        <button class="opcion" data-a="sin-cita"><span class="ic">🦵</span><span><b>No tengo cita</b><small>Elige tu consulta o tratamiento</small></span></button>
      </div>
    </main>
    ${ayuda}`,

  celular: () => {
    const d = S.celular;
    const fmt = [d.slice(0, 2), d.slice(2, 6), d.slice(6, 10)].filter(Boolean).join(' ');
    const teclas = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'borrar', '0', 'ok'];
    return `
    ${encabezado()}
    <main class="cuerpo">
      <h1>Escribe tu celular</h1>
      <p class="lead">Lo usamos para buscar tu cita de hoy.</p>
      <div class="celular ${d ? '' : 'vacio'}">${fmt || '55 0000 0000'}</div>
      <div class="teclado">
        ${teclas
          .map((t) =>
            t === 'borrar'
              ? `<button class="tecla gris" data-a="borrar" aria-label="Borrar">⌫</button>`
              : t === 'ok'
                ? `<button class="tecla ok" data-a="buscar" ${d.length === 10 && !S.buscando ? '' : 'disabled'}>${S.buscando ? '…' : '✓'}</button>`
                : `<button class="tecla" data-a="digito" data-v="${t}">${t}</button>`,
          )
          .join('')}
      </div>
      <p class="muted centro">Demo: 55 1234 5678</p>
    </main>
    ${ayuda}`;
  },

  cita: () => {
    if (!S.cita) {
      return `
      ${encabezado()}
      <main class="cuerpo centro">
        <div class="emoji">🔍</div>
        <h1>No encontramos una cita para hoy</h1>
        <p class="lead">Revisa el número o elige tu servicio directamente.</p>
        <button class="btn pri" data-a="sin-cita">Elegir servicio</button>
        <button class="btn" data-a="atras">Corregir número</button>
      </main>
      ${ayuda}`;
    }
    const s = servicioPorId(S.cita.servicioId);
    return `
    ${encabezado()}
    <main class="cuerpo">
      <h1>Hola, ${S.cita.paciente}</h1>
      <p class="lead">Encontramos tu cita de hoy:</p>
      <div class="tarjeta">
        <div class="t-ic">${s.icono}</div>
        <div class="t-info"><b>${s.nombre}</b><span>${S.cita.hora} · ${S.cita.consultorio}</span></div>
        <div class="t-precio">${formatoMXN(s.precio)}</div>
      </div>
      <button class="btn pri" data-a="cita-ok">Sí, es mi cita</button>
      <button class="btn" data-a="cita-mas">Agregar otro servicio</button>
    </main>
    ${ayuda}`;
  },

  catalogo: () => {
    const lista = SERVICIOS.filter((s) => s.categoria === S.categoria);
    return `
    ${encabezado()}
    <div class="catalogo">
      <nav class="cats">
        ${CATEGORIAS.map(
          (c) => `
          <button class="cat ${c.id === S.categoria ? 'activa' : ''}" data-a="categoria" data-v="${c.id}">
            <span class="ic">${c.icono}</span>${c.nombre}
          </button>`,
        ).join('')}
      </nav>
      <main class="productos">
        <h1>${CATEGORIAS.find((c) => c.id === S.categoria).nombre}</h1>
        <div class="grid">
          ${lista.map(tarjetaServicio).join('')}
        </div>
      </main>
    </div>
    ${barraPedido()}
    ${S.hoja ? hojaCantidad(servicioPorId(S.hoja)) : ''}`;
  },

  resumen: () => {
    const ls = lineas();
    return `
    ${encabezado()}
    <main class="cuerpo">
      <h1>Revisa tu pedido</h1>
      ${S.aviso ? `<p class="aviso">${S.aviso}</p>` : ''}
      <div class="lista">
        ${ls
          .map(
            (l) => `
          <div class="linea">
            <div class="l-ic">${l.servicio.icono}</div>
            <div class="l-info">
              <b>${l.servicio.nombre}</b>
              <span>${formatoMXN(l.servicio.precio)}${l.servicio.unidad ? ` por ${l.servicio.unidad}` : ''}</span>
              ${l.servicio.facturable ? '' : '<span class="etiqueta">Sin factura</span>'}
            </div>
            ${
              l.servicio.unidad
                ? stepper(l.id, l.cantidad, l.servicio.cantidadMax)
                : `<button class="quitar" data-a="quitar" data-v="${l.id}" aria-label="Quitar">✕</button>`
            }
            <div class="l-sub">${formatoMXN(l.servicio.precio * l.cantidad)}</div>
          </div>`,
          )
          .join('')}
        <button class="agregar" data-a="sin-cita">＋ Agregar otro servicio</button>
      </div>

      <div class="total"><span>Total</span><b>${formatoMXN(total())} <small>MXN</small></b></div>

      ${
        todoNoFacturable()
          ? `<p class="aviso">Este servicio se cobra sin factura.</p>`
          : `
        <p class="lead">¿Necesitas factura?</p>
        <div class="dos">
          <button class="btn ${S.factura === true ? 'sel' : ''}" data-a="factura" data-v="si">Sí</button>
          <button class="btn ${S.factura === false ? 'sel' : ''}" data-a="factura" data-v="no">No</button>
        </div>
        ${
          S.factura && hayNoFacturables()
            ? `<p class="aviso">PRP con INAPAM se cobra sin factura. La factura incluirá solo los demás servicios.</p>`
            : ''
        }
        ${S.factura ? `<p class="muted">Tu ticket trae un código QR para pedir tu factura.</p>` : ''}`
      }

      <button class="btn pri grande" data-a="pagar" ${listoParaPagar() ? '' : 'disabled'}>
        💳 Pagar ${formatoMXN(total())}
      </button>
    </main>`;
  },

  pago: () => {
    if (S.pago === 'fallo') {
      return `
    ${encabezadoFijo}
    <main class="cuerpo centro">
      <div class="emoji">⚠️</div><h1>El pago no se completó</h1>
      <p class="lead">${S.pagoMotivo} No se hizo ningún cargo.</p>
      <p class="lead">Puedes intentar con otra tarjeta o pagar en recepción.</p>
      <button class="btn pri grande" data-a="pagar">Intentar de nuevo</button>
      <button class="btn" data-a="resumen">Volver a mi pedido</button>
    </main>`;
    }
    const textos = {
      enviando: ['Conectando con la terminal…', 'Un momento, por favor.'],
      esperando: ['Paga en la terminal', 'Acerca, inserta o desliza tu tarjeta en la terminal de abajo.'],
      procesando: ['Procesando tu pago…', 'No retires la tarjeta.'],
      cancelando: ['Cancelando…', 'Estamos cancelando el cobro en la terminal.'],
    };
    const [tit, sub] = textos[S.pago] ?? textos.enviando;
    const girando = S.pago !== 'esperando';
    return `
    ${encabezadoFijo}
    <main class="cuerpo centro">
      <h1>${tit}</h1>
      <p class="lead">${sub}</p>
      <div class="monto">${formatoMXN(total())} <small>MXN</small></div>
      ${girando ? '<div class="spinner"></div>' : '<div class="flecha">👇</div>'}
      ${S.pago === 'esperando' ? '<button class="btn" data-a="cancelar-pago">Cancelar pago</button>' : ''}
    </main>
    ${esSimulado ? '<div id="terminal-sim"></div>' : ''}`;
  },

  listo: () => `
    <main class="cuerpo centro listo">
      <div class="palomita">✓</div>
      <h1>¡Pago aprobado!</h1>
      <p class="lead">Tu ficha es</p>
      <div class="ficha">${S.ficha}</div>
      <p class="lead">Toma asiento, te llamaremos.<br>Recoge tu ticket abajo.</p>
      ${S.recibo ? `<p class="muted">Tarjeta •••• ${S.recibo.tarjeta} · Aut. ${S.recibo.autorizacion}</p>` : ''}
      <button class="btn" data-a="reiniciar">Terminar</button>
    </main>`,
};

function tarjetaServicio(s) {
  const l = enCarrito(s.id);
  return `
    <button class="prod ${l ? 'sel' : ''}" data-a="servicio" data-v="${s.id}">
      ${l ? `<span class="badge">${s.unidad ? `×${l.cantidad}` : '✓'}</span>` : ''}
      <span class="p-ic">${s.icono}</span>
      <span class="p-nom">${s.nombre}</span>
      <span class="p-precio">${formatoMXN(s.precio)}</span>
      ${s.unidad ? `<span class="p-nota">por ${s.unidad}</span>` : ''}
      ${s.nota ? `<span class="p-nota">${s.nota}</span>` : ''}
      ${s.facturable ? '' : `<span class="etiqueta">Sin factura</span>`}
    </button>`;
}

function barraPedido() {
  const n = piezas();
  if (!n) return `<div class="pedido vacio">Toca un servicio para agregarlo</div>`;
  return `
    <div class="pedido">
      <div class="p-cuenta"><span class="burbuja">${n}</span>Mi pedido<b>${formatoMXN(total())}</b></div>
      <button class="btn pri" data-a="resumen">Continuar ›</button>
    </div>`;
}

function stepper(id, cantidad, max) {
  return `
    <div class="stepper">
      <button data-a="menos" data-v="${id}" aria-label="Menos">−</button>
      <span>${cantidad}</span>
      <button data-a="mas" data-v="${id}" ${cantidad >= max ? 'disabled' : ''} aria-label="Más">＋</button>
    </div>`;
}

function hojaCantidad(s) {
  const actual = enCarrito(s.id)?.cantidad ?? 0;
  const n = S.hojaCantidad ?? Math.max(actual, 1);
  return `
    <div class="velo" data-a="cerrar-hoja"></div>
    <div class="hoja">
      <div class="h-ic">${s.icono}</div>
      <h2>${s.nombre}</h2>
      <p class="lead">${formatoMXN(s.precio)} por ${s.unidad}</p>
      <p class="h-preg">¿Cuántas ${s.unidad === 'rodilla o zona' ? 'rodillas o zonas' : s.unidad}?</p>
      <div class="stepper grande">
        <button data-a="hoja-menos" ${n <= 1 ? 'disabled' : ''} aria-label="Menos">−</button>
        <span>${n}</span>
        <button data-a="hoja-mas" ${n >= s.cantidadMax ? 'disabled' : ''} aria-label="Más">＋</button>
      </div>
      <button class="btn pri grande" data-a="hoja-ok">${actual ? 'Actualizar' : 'Agregar'} · ${formatoMXN(s.precio * n)}</button>
      ${actual ? `<button class="btn" data-a="hoja-quitar">Quitar del pedido</button>` : `<button class="btn" data-a="cerrar-hoja">Cancelar</button>`}
    </div>`;
}

const listoParaPagar = () => piezas() > 0 && (todoNoFacturable() || S.factura !== null);

// ---------- Navegación ----------

const ATRAS = {
  motivo: 'inicio',
  celular: 'motivo',
  cita: 'celular',
  catalogo: 'motivo',
  resumen: 'catalogo',
};

async function accion(a, v) {
  switch (a) {
    case 'empezar':
      return set({ pantalla: 'motivo' });
    case 'reiniciar':
      return reiniciar();
    case 'atras':
      return set({ pantalla: ATRAS[S.pantalla] ?? 'inicio', hoja: null });
    case 'tengo-cita':
      return set({ pantalla: 'celular', celular: '', cita: undefined });
    case 'sin-cita':
      return set({ pantalla: 'catalogo' });
    case 'digito':
      if (S.celular.length < 10) set({ celular: S.celular + v });
      return;
    case 'borrar':
      return set({ celular: S.celular.slice(0, -1) });
    case 'buscar': {
      set({ buscando: true });
      const cita = await buscarCita(S.celular);
      return set({ buscando: false, cita, pantalla: 'cita' });
    }
    case 'cita-ok':
      return set({ carrito: ponerCantidad(S.cita.servicioId, 1), pantalla: 'resumen' });
    case 'cita-mas':
      return set({ carrito: ponerCantidad(S.cita.servicioId, 1), pantalla: 'catalogo' });
    case 'categoria':
      return set({ categoria: v });
    case 'servicio': {
      const s = servicioPorId(v);
      if (s.unidad) return set({ hoja: v, hojaCantidad: undefined });
      return set({ carrito: ponerCantidad(v, enCarrito(v) ? 0 : 1) });
    }
    case 'hoja-mas':
    case 'hoja-menos': {
      const s = servicioPorId(S.hoja);
      const n = S.hojaCantidad ?? Math.max(enCarrito(S.hoja)?.cantidad ?? 0, 1);
      const nuevo = Math.min(s.cantidadMax, Math.max(1, n + (a === 'hoja-mas' ? 1 : -1)));
      return set({ hojaCantidad: nuevo });
    }
    case 'hoja-ok': {
      const n = S.hojaCantidad ?? Math.max(enCarrito(S.hoja)?.cantidad ?? 0, 1);
      return set({ carrito: ponerCantidad(S.hoja, n), hoja: null });
    }
    case 'hoja-quitar':
      return set({ carrito: ponerCantidad(S.hoja, 0), hoja: null });
    case 'cerrar-hoja':
      return set({ hoja: null });
    case 'mas':
    case 'menos': {
      const l = enCarrito(v);
      const max = servicioPorId(v).cantidadMax ?? 1;
      const n = Math.min(max, l.cantidad + (a === 'mas' ? 1 : -1));
      const carrito = ponerCantidad(v, n);
      return set({ carrito, pantalla: carrito.length ? 'resumen' : 'catalogo' });
    }
    case 'quitar': {
      const carrito = ponerCantidad(v, 0);
      return set({ carrito, pantalla: carrito.length ? 'resumen' : 'catalogo' });
    }
    case 'resumen':
      return set({ pantalla: 'resumen', pago: null });
    case 'cancelar-pago':
      return cobroEnCurso?.abort();
    case 'factura':
      return set({ factura: v === 'si' });
    case 'pagar':
      return pagar();
  }
}

let cobroEnCurso = null;
let ordenSim = null;

async function pagar() {
  if (!listoParaPagar() || cobroEnCurso) return;
  cobroEnCurso = new AbortController();
  ordenSim = null;
  set({ pantalla: 'pago', pago: 'enviando', aviso: '' });
  try {
    const r = await cobrar({
      total: total(),
      descripcion: lineas().map((l) => `${l.cantidad}x ${l.servicio.nombre}`).join(', '),
      folio: siguienteFolio(CONFIG.prefijoFolio),
      signal: cobroEnCurso.signal,
      onEstado: (pago) => S.pantalla === 'pago' && S.pago !== pago && set({ pago }),
    });

    if (r.resultado === 'aprobado') {
      const pago = r.orden.transactions.payments[0];
      const tipo = lineas().some((l) => l.servicio.categoria === 'consultas') ? 'consultas' : 'tratamientos';
      const ficha = await asignarFicha(tipo);
      set({
        pantalla: 'listo',
        ficha,
        pago: null,
        recibo: {
          orden: r.orden.id,
          pago: pago.id,
          folio: r.orden.external_reference,
          autorizacion: pago.authorization_code ?? '—',
          tarjeta: pago.card?.last_four_digits ?? '••••',
        },
      });
      programarRegreso();
    } else if (r.resultado === 'cancelado') {
      set({ pantalla: 'resumen', pago: null, aviso: 'Se canceló el pago. No se hizo ningún cargo.' });
    } else if (r.resultado === 'expirado') {
      set({ pago: 'fallo', pagoMotivo: 'Se agotó el tiempo para pagar.' });
    } else {
      set({ pago: 'fallo', pagoMotivo: r.motivo ?? 'El pago fue rechazado.' });
    }
  } catch (e) {
    console.error(e);
    set({ pago: 'fallo', pagoMotivo: 'Ocurrió un error con la terminal.' });
  } finally {
    cobroEnCurso = null;
  }
}

// ---------- Terminal Point simulada ----------
// Solo en modo simulado: un panel que hace las veces de la terminal física.

function pintarTerminal() {
  const el = document.getElementById('terminal-sim');
  if (!el) return;
  const o = ordenSim;
  const pago = o?.transactions?.payments?.[0];
  let pantalla;
  if (!o || o.status === 'created') pantalla = `<div class="ts-espera">Esperando orden…</div>`;
  else if (o.status === 'at_terminal' && pago.status === 'action_required') pantalla = `<div class="ts-monto">$${o.transactions.payments[0].amount}</div><div>Procesando…</div>`;
  else if (o.status === 'at_terminal') pantalla = `<div>Total a pagar</div><div class="ts-monto">$${pago.amount}</div><div>Acerque, inserte o deslice su tarjeta</div>`;
  else if (o.status === 'processed') pantalla = `<div class="ts-ok">✓</div><div>Aprobado</div>`;
  else pantalla = `<div class="ts-mal">✕</div><div>${o.status === 'canceled' ? 'Cancelado' : o.status === 'expired' ? 'Expirado' : 'Rechazado'}</div>`;

  const activa = o?.status === 'at_terminal' && pago.status !== 'action_required';
  el.innerHTML = `
    <div class="ts">
      <div class="ts-cab"><span>Terminal Point · SIMULADA</span><code>${o ? o.status + ' / ' + pago.status_detail : '—'}</code></div>
      <div class="ts-cuerpo">
        <div class="ts-pantalla">${pantalla}</div>
        <div class="ts-botones">
          <button data-sim="aprobar" ${activa ? '' : 'disabled'}>💳 Pagar (aprobado)</button>
          <button data-sim="rechazar" data-v="insufficient_amount" ${activa ? '' : 'disabled'}>Fondos insuficientes</button>
          <button data-sim="rechazar" data-v="rejected_by_issuer" ${activa ? '' : 'disabled'}>Rechazada por banco</button>
          <button data-sim="cancelar" ${activa ? '' : 'disabled'}>Cancelar en terminal</button>
          <button data-sim="vencer" ${activa ? '' : 'disabled'}>Dejar que expire</button>
        </div>
      </div>
    </div>`;
}

if (esSimulado) {
  point.suscribir((o) => {
    ordenSim = o;
    pintarTerminal();
  });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-sim]');
    if (!b || b.disabled) return;
    e.stopPropagation();
    const a = b.dataset.sim;
    if (a === 'aprobar') point.aprobar();
    if (a === 'rechazar') point.rechazar(b.dataset.v);
    if (a === 'cancelar') point.cancelarEnTerminal();
    if (a === 'vencer') point.vencer();
  }, true);
}

// ---------- Inactividad ----------

let tInactivo, tAviso, tRegreso;

function reiniciar() {
  clearTimeout(tInactivo);
  clearTimeout(tAviso);
  clearTimeout(tRegreso);
  cerrarModal();
  S = estadoInicial();
  render();
}

function programarRegreso() {
  clearTimeout(tRegreso);
  tRegreso = setTimeout(reiniciar, REGRESO_FINAL_MS);
}

function vigilarInactividad() {
  clearTimeout(tInactivo);
  // No interrumpir el inicio ni el cobro en curso.
  if (S.pantalla === 'inicio' || (S.pantalla === 'pago' && S.pago !== 'fallo') || S.pantalla === 'listo') return;
  tInactivo = setTimeout(mostrarAviso, INACTIVIDAD_MS);
}

function mostrarAviso() {
  let seg = AVISO_MS / 1000;
  const pintar = () => {
    $modal.innerHTML = `
      <div class="velo"></div>
      <div class="hoja aviso-modal">
        <div class="h-ic">⏳</div>
        <h2>¿Sigues ahí?</h2>
        <p class="lead">Volveremos al inicio en <b>${seg}</b> segundos.</p>
        <button class="btn pri grande" data-a="seguir">Sí, continuar</button>
      </div>`;
  };
  pintar();
  $modal.hidden = false;
  const tick = () => {
    seg -= 1;
    if (seg <= 0) return reiniciar();
    pintar();
    tAviso = setTimeout(tick, 1000);
  };
  tAviso = setTimeout(tick, 1000);
}

function cerrarModal() {
  clearTimeout(tAviso);
  $modal.hidden = true;
  $modal.innerHTML = '';
}

// ---------- Render y eventos ----------

function render() {
  // Conservar el scroll si seguimos en la misma pantalla (p. ej. al elegir factura).
  const misma = $app.dataset.pantalla === S.pantalla;
  const scrolls = misma ? [...$app.querySelectorAll('.cuerpo, .productos')].map((el) => el.scrollTop) : [];
  $app.dataset.pantalla = S.pantalla;
  $app.innerHTML = pantallas[S.pantalla]();
  $app.querySelectorAll('.cuerpo, .productos').forEach((el, i) => (el.scrollTop = scrolls[i] ?? 0));
  pintarTerminal();
  vigilarInactividad();
}

document.addEventListener('pointerdown', () => {
  if ($modal.hidden) vigilarInactividad();
});

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]');
  if (!el || el.disabled) return;
  if (el.dataset.a === 'seguir') {
    cerrarModal();
    return vigilarInactividad();
  }
  accion(el.dataset.a, el.dataset.v);
});

// Quiosco: sin menú contextual ni zoom por gesto.
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('gesturestart', (e) => e.preventDefault());

render();
