# Componente: Elegir puesto

## Qué es

«¿En qué puesto está este celular?» (ADR-060, D-58). Aparece arriba de la Caja de hoy cuando el negocio tiene **más de
un puesto que vende**; con uno solo lo elige sin preguntar. La elección queda en el aparato (`stores/puesto.ts`,
`localStorage`), una por negocio: el celular del Puesto 1 sigue siéndolo al día siguiente, y practicar en la demo no la
cambia. Si el dueño desactiva ese puesto o lo deja de usar para vender, el celular lo olvida y vuelve a preguntar.

## Qué datos maneja

Los puestos de `modules/gestion/almacen.ts` (guardados en el dispositivo) y, para el código del QR,
`GET /api/inventario/ubicaciones/codigo/{codigo}` (con red). Un estante lleva a su puesto.

## Qué acciones permite

- Tocar el puesto (`puesto.elegir-P1`), o escribir el código que está bajo el QR y **Usar este código**.
- **Cambiar de puesto** (`puesto.cambiar`).

Cada venta lleva ese puesto (`puesto_uuid`) y el stock se descuenta de ahí. Sin elegir, el servidor usa el principal:
nunca se bloquea una venta.

## Cómo debe interactuar la IA

Puede explicar para qué sirve y señalar `puesto.elegir`. Nunca cambia el puesto por su cuenta.
