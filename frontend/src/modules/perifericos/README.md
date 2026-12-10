# Módulo: Equipos del puesto (frontend)

## Qué es

`almacen.ts` (`usePerifericos`): pregunta al servidor qué equipos hay (`/api/perifericos/estado`, al entrar) y ofrece
`leerPeso`, `imprimirTicket` e `imprimirEtiquetas`. No tiene pantalla propia: sus botones aparecen en otras, **solo si
el equipo está conectado**. No va por la cola: un ticket que sale una hora después no sirve. Si falla, el error vuelve en
palabras ("La balanza no respondió…") y la venta sigue.

## Dónde aparece

| Botón                                                        | Pantalla                                                   | `data-ai-id`                                                             |
| ------------------------------------------------------------ | ---------------------------------------------------------- | ------------------------------------------------------------------------ |
| **Usar el peso de la balanza**                               | Ventas, al agregar un producto por kilo (o escrito a mano) | `<prefijo>.usar-balanza`                                                 |
| **Imprimir ticket** / **Imprimir otra vez** / **Sin ticket** | Ventas, después de cobrar o fiar                           | `ventas.imprimir-ticket`, `ventas.ticket-cerrar`, `ventas.ticket-estado` |
| **Imprimir en la etiquetadora**                              | Puestos y estantes → Ver etiquetas QR                      | `puestos.imprimir-etiquetadora`                                          |

El peso llena la cantidad como sugerencia: se puede corregir. Si la balanza todavía se movía, se pide volver a pesar.

## Cómo debe interactuar la IA

Puede señalar estos botones y explicar qué hacer si un equipo no responde. Nunca pesa ni imprime por su cuenta.
