# Módulo: Fiados (frontend)

## Qué es

Quién debe y cuánto, y registrar lo que cada cliente abona. La deuda la calcula el servidor (Σ fiado − Σ abonos); aquí
no se guarda ningún saldo.

## Qué datos maneja

- `GET /api/ventas/fiados`: clientes con deuda, del que más debe al que menos, con su límite de crédito si tiene.
- `GET /api/ventas/clientes/<uuid>/cuenta?limite&desde` («Ver qué llevó», `CuentaCliente.tsx`): sus ventas al fiado con
  lo que llevó y sus abonos, del más reciente al más antiguo, con el saldo después de cada uno; de 20 en 20 con **Ver más
  antiguos**. Sin red o si el servidor aún no lo trae, lo dice en palabras.
- Un abono se encola (`sincronizacion/cola.ts`) con su propio `uuid`, así que se guarda aunque no haya red; la deuda se
  descuenta en pantalla al instante y el servidor la confirma al sincronizar.

## Qué acciones permite

| Acción                           | Botón                                                   |
| -------------------------------- | ------------------------------------------------------- |
| Generar un fiado nuevo           | **Nuevo fiado** (`fiados.nuevo-fiado` → modal a Ventas) |
| Registrar lo que pagó un cliente | **Registrar un pago** → **Guardar abono**               |
| Ver el total que te deben        | Card "Te deben en total"                                |
| Buscar a un cliente              | Campo **Buscar cliente** (sin tildes)                   |
| Ver sus fiados y pagos           | **Ver qué llevó** / **Ocultar lo que llevó**            |

Si alguien paga de más, el servidor avisa que tiene saldo a favor. Desde ADR-073, si el abono supera la deuda, la propia pantalla ofrece **Pagó todo**, **Dejar a favor** y **Corregir** (sin `window.confirm`); nunca se envía un abono mayor que la deuda sin que el operador elija explícitamente.

## Cómo interactúa la IA

`data-ai-id`: `fiados`, `fiados.nuevo-fiado`, `fiados.total`, `fiados.sin-conexion`, `fiados.cliente-<uuid>` y sus `.abonar`,
`.monto-abono`, `.guardar-abono`, `.cancelar-abono`, `.ver-cuenta`, `.cuenta` (y `.cuenta.ver-mas`); el buscador
`fiados.buscar`. El Asistente responde "¿quién me debe más?" con el resumen de caja
(nombres seudonimizados hacia el modelo) y puede sugerir "Ir a Fiados".

## Medio de pago y pago llenado por el Asistente (D-24, D-28)

- Al registrar un pago se elige **Pagó en efectivo** o **Pagó por Yape o Plin** (`fiados.cliente-<uuid>.medio-…`): así la
  caja lo suma donde llegó.
- Si el Asistente llenó un pago ("la señora Rosa me pagó 10 soles por Yape"), la tarjeta de ese cliente se abre con el
  monto y el medio, marcada, con la nota "Lo llenó el Asistente… Aún no se guardó nada". Si el cliente no está entre los
  que deben, se avisa con palabras.
