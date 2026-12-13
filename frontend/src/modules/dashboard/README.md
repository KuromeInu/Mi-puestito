# Módulo: Dashboard / Caja Diaria (frontend)

## Qué es

Pantalla principal ("Caja de hoy", `docs/03-modulos/Modulo-Dashboard.md`): resumen del día y proyección de mañana, con
las cifras reales del proyecto que vienen de `GET /api/dashboard/resumen`.

## Qué datos maneja

- Lee el resumen con `api/cliente.ts` y lo convierte con `leerResumen` (céntimos enteros, ADR-033).
- Guarda la última caja conocida en IndexedDB (`instantaneas`): **sin conexión** la muestra y dice de qué hora es.
- Se vuelve a leer al abrir y cada vez que la cola offline termina de enviar cambios.
- Muestra `<OperacionesRetenidas />` (`sincronizacion.retenidas`) cuando otra persona dejó cambios en esta tablet sin
  conexión, además del indicador global de rechazadas en la barra superior.
- Si el backend no pudo leer una sección (`secciones_no_disponibles`), lo dice en palabras y muestra el resto.
- Fechas en `formato.ts` (`es-PE`, zona `America/Lima`); un pedido vencido dice "Debió llegar … (atrasado)", nunca "Llega
  hoy".

## Qué acciones permite

| Acción                                       | Resultado                                             |
| -------------------------------------------- | ----------------------------------------------------- |
| Tocar una orden abierta, **Registrar venta** | Va a Ventas                                           |
| **Venta rápida**                             | Va a Ventas con el formulario de venta rápida abierto |
| Tocar **Fiados por cobrar**                  | Va a Fiados                                           |
| **Llegó un pedido**                          | Abre Compras, donde se revisa lo que llegó            |
| **Volver a intentar**                        | Relee la caja tras un error                           |
| **Abrir caja** (efectivo y Yape iniciales)   | Empieza la caja del día (D-24); se encola sin red     |
| **Anotar un gasto**                          | Va a Gastos                                           |
| **Corregir con cuánto empecé**               | Vuelve a abrir la caja del día con otros saldos       |

## Cómo interactúa la IA

`data-ai-id` disponibles: `dashboard`, `dashboard.fecha`, `dashboard.ventas-hoy`, `dashboard.proyeccion-manana`,
`dashboard.ordenes-activas`, `dashboard.orden-activa-<uuid>`, `dashboard.fiados`, `dashboard.ventas-rapidas`,
`dashboard.pedidos-por-llegar`, `dashboard.pedido-<id>`, `dashboard.registrar-venta`, `dashboard.venta-rapida`,
`dashboard.llego-pedido`, `dashboard.gasto`, `dashboard.sin-conexion`, `dashboard.error`; **En caja ahora** (`EnCaja.tsx`,
D-24): `dashboard.en-caja`, `dashboard.apertura`, `dashboard.apertura-efectivo`, `dashboard.apertura-yape`,
`dashboard.abrir-caja`, `dashboard.anotar-gasto`, `dashboard.corregir-apertura`. El Asistente explica estas cifras con el mismo
resumen y puede sugerir "Ir a la Caja de hoy".
