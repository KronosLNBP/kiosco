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
js/api.js         integraciones (CRM, terminal, fichas) — hoy simuladas
js/app.js         pantallas y lógica del quiosco
```

## Pendiente

- Conectar `buscarCita` al CRM.
- Conectar `cobrarEnTerminal` a la terminal de pago (p. ej. Mercado Pago Point).
- Imprimir el ticket en la impresora térmica.
- Ficha con consecutivo del servidor (hoy se guarda en el navegador).
