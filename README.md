# Quiosco de cobro

Quiosco de autocobro para la clínica: el paciente elige o confirma su servicio, paga con tarjeta en la terminal y recibe su ficha.

![Capturas](docs/capturas.png)

## Cómo probarlo

Es una página web estática, sin dependencias ni compilación.

```bash
python3 -m http.server 8080
# abre http://localhost:8080
```

Está pensada para una pantalla táctil **vertical (1080×1920)**. En una pantalla de otro tamaño se escala sola. En el quiosco real se abre Chrome en modo quiosco:

```bash
google-chrome --kiosk --noerrdialogs --disable-pinch --overscroll-history-navigation=0 http://localhost:8080
```

## Cobro con Mercado Pago Point

El cobro usa la [API de Orders de Mercado Pago Point](https://www.mercadopago.com.mx/developers/es/docs/mp-point/payment-processing) (`POST /v1/orders` con `type: "point"`). Hay dos modos:

| Modo | Cómo se activa | Qué hace |
|---|---|---|
| **Simulado** (por defecto) | `?pago=simulado` | Una terminal Point de mentira aparece en la pantalla de pago con botones para aprobar, rechazar (fondos insuficientes, banco), cancelar o dejar expirar. No necesita credenciales. |
| **Backend** | `?pago=backend&terminal=<terminal_id>` | Manda las órdenes a nuestro servidor (`/api/point/orders`), que las reenvía a Mercado Pago con el access token. **El token nunca va en el navegador.** |

Los dos modos tienen la misma interfaz (`crearOrden`, `consultarOrden`, `cancelarOrden`) y usan los estados reales de Mercado Pago: `created → at_terminal → processed / failed / canceled / expired`. El quiosco consulta la orden cada segundo hasta un estado final.

```
js/config.js                 modo de pago, terminal, vigencia de la orden
js/mercadopago/cobro.js      flujo de cobro (independiente del modo)
js/mercadopago/simulador.js  terminal Point simulada
js/mercadopago/backend.js    cliente hacia nuestro servidor (modo real)
```

## Flujo

1. **Inicio**: "Toca para comenzar".
2. **¿A qué vienes?**: *Tengo cita* o *No tengo cita*.
3. **Tengo cita**: escribe su celular y el sistema busca la cita de hoy (demo: `55 1234 5678`).
4. **Catálogo**: Consultas y Tratamientos; se pueden juntar varios servicios en un pedido.
5. **Resumen**: ajustar cantidades, elegir si necesita factura y pagar.
6. **Pago en terminal** y **ficha** (C = consulta, T = tratamiento).

Si nadie toca la pantalla por 60 s aparece "¿Sigues ahí?" y a los 15 s vuelve al inicio.

## Catálogo

Se edita en [`js/catalogo.js`](js/catalogo.js). Precios en centavos de MXN.

| Servicio | Precio | Notas |
|---|---:|---|
| Consulta de primera vez | $500 | |
| Consulta subsecuente | $300 | |
| Revisión de estudios | $200 | |
| Consulta con el Dr. Díaz | $1,000 | |
| Plasma rico en plaquetas (PRP) | $950 | Por rodilla o zona: se pide la cantidad (1 a 4) |
| PRP con INAPAM | $850 | Con credencial INAPAM; sin factura (`facturable: false`) |
| Radiofrecuencia | $450 | |
| Rehabilitación | $450 | |

## Estructura

```
index.html        punto de entrada
css/kiosco.css    estilos (todo en rem, escala con la pantalla)
js/catalogo.js    servicios y precios
js/config.js      configuración (sucursal, modo de pago, terminal)
js/api.js         CRM y fichas, hoy simulados
js/mercadopago/   cobro con la terminal Point (simulado o real)
js/app.js         pantallas y lógica del quiosco
```

## Pendiente

- Conectar `buscarCita` al CRM.
- Servidor para el modo real: reenviar `/api/point/orders` a Mercado Pago y recibir los webhooks de la orden (Mercado Pago recomienda webhooks en lugar de consultar seguido).
- Imprimir el ticket en la impresora térmica.
- Ficha con consecutivo del servidor (hoy se guarda en el navegador).
