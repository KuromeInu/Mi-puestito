# Módulo: Equipos del puesto (backend)

## Qué es

La balanza y las impresoras conectadas al servidor del puesto, la laptop (ADR-056, ADR-057, ADR-062). El celular no les
habla directo: le pide al servidor por la red del puesto, sin internet. Es **opcional**: sin equipos, o si uno no
responde, la venta sigue (el peso se escribe a mano y el ticket no sale).

## Qué datos maneja

- `perifericos.json` en la carpeta de datos (nunca en el repo; la plantilla es `config/perifericos.example.json`): qué
  hay conectado y en qué puerto, y el nombre que va en el ticket. Sin el archivo, no hay equipos.
- No tiene tablas. Lee Ventas (para el ticket) e Inventario (para las etiquetas) sin depender de ellos: si faltan, esa
  parte responde `503`.
- `impresiones/` en la carpeta de datos: lo que se habría impreso con `tipo: "archivo"` (Staging). Ignorada por git.

| Archivo | Qué hace |
|---|---|
| `config.py` | Lee y valida `perifericos.json` |
| `balanza.py` | Lee el peso por RS-232 (pyserial) o simulado. Cómo leerlo (`patron`, `pedir`, `marca_inestable`) sale del manual |
| `escpos.py` | Arma el ticket en ESC/POS: tabla PC850 (ñ y tildes), 48 columnas en 80 mm y 32 en 58 mm |
| `tspl.py` | Arma las etiquetas QR en TSPL (XP-365B en modo etiqueta): QR con el código fijo, texto sin tildes |
| `transporte.py` | Envía los bytes (`dispositivo` `/dev/usb/lp0` o `archivo`) o delega al controlador GDI (`windows`); un candado para que dos tickets no se mezclen |
| `impresion_windows.py` | Genera matriz QR ISO/IEC 18004, patrón EAN-13 e imprime tickets (`58`/`80 mm`) y etiquetas QR en Windows (`PrintDocument`, p. ej. Canon G4010 series) |

## Qué acciones permite

| Endpoint | Quién | Qué hace |
|---|---|---|
| `GET /api/perifericos/estado` | cualquier rol | Qué equipos hay: decide qué botones muestra la app |
| `GET /api/perifericos/balanza/peso` | cualquier rol | `{kilos, estable}`: una **sugerencia**, la vendedora la confirma |
| `POST /api/perifericos/tickets/{venta_uuid}` | cualquier rol | Ticket de una venta cobrada o fiada; repetir reimprime. Abierta → `409`; aún en la cola → `404`. En la red del puesto, la práctica → `403` |
| `GET /api/perifericos/ticket` | dueño | Lo que dice el ticket y su vista previa (una venta de ejemplo, mismo armado que la impresión) |
| `PATCH /api/perifericos/ticket` | dueño | Nombre, mensaje al pie (≤ 2 líneas: el contacto) y ancho 58/80 mm. Se guarda en `perifericos.json`. En la red del puesto, la práctica → `403` |
| `POST /api/perifericos/ticket/prueba` | dueño | Imprime el ticket de ejemplo, para probar la impresora cuando llega |
| `POST /api/perifericos/etiquetas` | gestor | Etiquetas de puestos y estantes (`ubicaciones`, `copias` 1–5). En la red del puesto, la práctica → `403` |

El ticket dice siempre **"No es comprobante de pago"** (D-50): no puede parecer una boleta mientras un contador no lo
confirme. Al pie va el mensaje del dueño (el contacto), que escribe en la pantalla «Equipos y ticket»
(`frontend/src/modules/equipos`). `escpos.renglones_ticket` arma las líneas una sola vez: la impresión y la vista previa
salen de ahí, así que lo que se ve en la pantalla es lo que sale en el rollo.

## Cómo debe interactuar la IA

- Puede explicar los botones «Usar el peso de la balanza», «Imprimir ticket» e «Imprimir en la etiquetadora», y qué
  hacer si un equipo no responde (prenderlo, revisar el cable o el papel, o escribir el peso a mano).
- Nunca imprime ni pesa por su cuenta, ni cambia `perifericos.json`.

## Límites conocidos

- La balanza CAS PR-II aún no se compró: `patron` y `pedir` se ajustan con su manual (D-39). Lo probado es el formato
  común `ST,GS,+  0.755kg` / `US,…` (inestable).
- Fase 1 (ADR-062): tickets y etiquetas salen por la misma XP-365B. Para etiquetas hay que poner el rollo y su modo; el
  asistente por tandas que lo recuerda queda en D-55.
- Sin tabla `impresiones` ni historial de reimpresiones (D-47 en parte).
