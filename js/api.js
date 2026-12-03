// Capa de integración con servicios externos.
// CRM y fichas simulados por ahora. El cobro con la terminal Mercado Pago
// Point está en js/mercadopago/. Cada función devuelve una Promise con la misma
// forma que tendrá la integración real, para cambiarla sin tocar la UI.

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// Citas de prueba. Celular de demo: 55 1234 5678
const CITAS_DEMO = {
  '5512345678': {
    paciente: 'María G.', // solo nombre e inicial, por privacidad
    servicioId: 'consulta-subsecuente',
    hora: '10:30',
    consultorio: 'Consultorio 2',
  },
};

/** Busca la cita de hoy por número de celular (10 dígitos). */
export async function buscarCita(celular) {
  await espera(700);
  return CITAS_DEMO[celular] ?? null;
}

let folio = Number(localStorage.getItem('kiosco.folio') || 0);

/** Folio único del cobro; se usa como external_reference en Mercado Pago. */
export function siguienteFolio(prefijo) {
  folio += 1;
  localStorage.setItem('kiosco.folio', String(folio));
  return `${prefijo}-${String(folio).padStart(6, '0')}-${Date.now().toString(36)}`;
}

let consecutivo = Number(localStorage.getItem('kiosco.ficha') || 0);

/** Asigna la siguiente ficha. Prefijo C = consulta, T = tratamiento. */
export async function asignarFicha(tipo) {
  consecutivo += 1;
  localStorage.setItem('kiosco.ficha', String(consecutivo));
  const prefijo = tipo === 'tratamientos' ? 'T' : 'C';
  return `${prefijo}-${String(consecutivo).padStart(3, '0')}`;
}
