// Capa de integración con servicios externos.
// Por ahora todo es simulado (modo demo) para poder probar la interfaz
// sin CRM ni terminal. Cada función devuelve una Promise con la misma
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

/**
 * Envía el cobro a la terminal de pago y espera el resultado.
 * Integración real pendiente (p. ej. Mercado Pago Point: crear la orden
 * en la terminal y consultar su estado).
 * @returns {Promise<{aprobado:boolean, autorizacion?:string, tarjeta?:string, motivo?:string}>}
 */
export async function cobrarEnTerminal({ total, onEstado }) {
  onEstado?.('esperando');
  await espera(2500);
  onEstado?.('procesando');
  await espera(2000);
  return {
    aprobado: true,
    autorizacion: String(Math.floor(100000 + Math.random() * 900000)),
    tarjeta: '**** 4821',
    total,
  };
}

let consecutivo = Number(localStorage.getItem('kiosco.ficha') || 0);

/** Asigna la siguiente ficha. Prefijo C = consulta, T = tratamiento. */
export async function asignarFicha(tipo) {
  consecutivo += 1;
  localStorage.setItem('kiosco.ficha', String(consecutivo));
  const prefijo = tipo === 'tratamientos' ? 'T' : 'C';
  return `${prefijo}-${String(consecutivo).padStart(3, '0')}`;
}
