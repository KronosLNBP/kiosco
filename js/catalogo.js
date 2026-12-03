// Catálogo de servicios de la sucursal.
// Precios en centavos de peso mexicano (MXN) para evitar errores de redondeo.
// Fuente: lista de costos proporcionada por la clínica (03/12/2026).

export const MONEDA = 'MXN';

export const CATEGORIAS = [
  { id: 'consultas', nombre: 'Consultas', icono: '🩺' },
  { id: 'tratamientos', nombre: 'Tratamientos', icono: '💉' },
];

export const SERVICIOS = [
  {
    id: 'consulta-primera-vez',
    categoria: 'consultas',
    nombre: 'Consulta de primera vez',
    icono: '🩺',
    precio: 50000,
    facturable: true,
  },
  {
    id: 'consulta-subsecuente',
    categoria: 'consultas',
    nombre: 'Consulta subsecuente',
    icono: '🔁',
    precio: 30000,
    facturable: true,
  },
  {
    id: 'revision-estudios',
    categoria: 'consultas',
    nombre: 'Revisión de estudios',
    icono: '📄',
    precio: 20000,
    facturable: true,
  },
  {
    id: 'consulta-dr-diaz',
    categoria: 'consultas',
    nombre: 'Consulta con el Dr. Díaz',
    icono: '👨‍⚕️',
    precio: 100000,
    facturable: true,
  },
  {
    id: 'prp',
    categoria: 'tratamientos',
    nombre: 'Plasma rico en plaquetas (PRP)',
    icono: '🩸',
    precio: 95000,
    // El precio es por rodilla o zona: el paciente elige cuántas.
    unidad: 'rodilla o zona',
    cantidadMax: 4,
    facturable: true,
  },
  {
    id: 'prp-inapam',
    categoria: 'tratamientos',
    nombre: 'PRP con INAPAM',
    icono: '🩸',
    precio: 85000,
    nota: 'Presenta tu credencial INAPAM',
    facturable: false,
  },
  {
    id: 'radiofrecuencia',
    categoria: 'tratamientos',
    nombre: 'Radiofrecuencia',
    icono: '📡',
    precio: 45000,
    facturable: true,
  },
  {
    id: 'rehabilitacion',
    categoria: 'tratamientos',
    nombre: 'Rehabilitación',
    icono: '🦵',
    precio: 45000,
    facturable: true,
  },
];

export function servicioPorId(id) {
  return SERVICIOS.find((s) => s.id === id);
}

export function formatoMXN(centavos) {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: MONEDA,
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(centavos / 100);
}
