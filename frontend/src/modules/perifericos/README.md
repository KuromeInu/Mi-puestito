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

## Escanear un producto y tomar foto (`EscanearProducto`, `EscanearCodigo`, `TomarFoto`)

Donde se elige o se escribe un producto hay un botón para escanear su código de barras con la cámara: Ventas (Producto),
Compras (Nuevo pedido, «Escanear lo que llegó» y «¿Qué llegó en su lugar?»), Inventario y Gestión. Busca el código en
`codigo_barras` y entrega ese producto; en Ventas queda elegido con su precio. Si ningún producto lo tiene dice «No tengo
ese código (…). ¿Lo creas en Productos?» y el botón **Crear en Productos** lleva a Inventario, donde el código se escanea
al crear el producto y queda guardado. El lector USB «escribe» el código en el campo Producto de Ventas: con Enter elige
ese producto.

`EscanearCodigo` funciona con `BarcodeDetector` nativo o, en laptops y navegadores sin `BarcodeDetector`, con `@zxing/browser` offline usando la webcam (`navigator.mediaDevices.getUserMedia`). Mediante `tipoEsperado` (`'producto' | 'stand' | 'cualquiera'`) y `validarCodigo.ts`, impide insertar el QR de un stand/puesto donde va un código de barras de producto y viceversa, mostrando un aviso claro sin cerrar la cámara. Tanto `EscanearCodigo` como `TomarFoto` (captura de foto comprimida en el navegador para productos) activan el flash (`linterna.ts`, `torch: true`) por defecto cuando la cámara del equipo lo soporta, ofrecen ajuste óptico cercano (zoom, reenfocar, enfoque cerca) y mantienen botones en texto o íconos SVG accesibles con `aria-label` y `title` descriptivos; si el navegador no expone cámara (`getUserMedia`), los botones se ocultan o usan selector de archivo.

`data-ai-id`: `<prefijo>.producto.escanear`, `compras.item-escanear`, `compras.recepcion-escanear`,
`compras.sustituto-escanear-<uuid>`; el aviso `<id>-no-existe` y su botón `<id>-crear`.

## Cómo debe interactuar la IA

Puede señalar estos botones y explicar qué hacer si un equipo no responde. Nunca pesa ni imprime por su cuenta.
