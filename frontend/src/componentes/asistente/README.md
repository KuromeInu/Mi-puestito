# Componente: Asistente (AI Companion)

## Qué es

El Asistente en dos formas con la misma conversación: el **apartado** (pantalla de chat, opción del menú lateral) y la
**ventana** (botón **Asistente** de la barra), que va junto a la pantalla de trabajo y sigue abierta al cambiar de
pantalla (ADR-046). En pantalla ancha es una columna a la derecha; en teléfono y tablet, una hoja abajo que se achica.
Si el operador pide ir o hacer algo, abre la pantalla solo; si pregunta dónde está algo, además la señala (ADR-047). Habla con
`POST /api/asistente/preguntar`; el backend decide el modelo (NVIDIA hoy, local mañana) y protege los nombres.

## Qué datos maneja

- La conversación vive en `stores/conversacion.ts` y se guarda en la base local del negocio (IndexedDB, tabla
  `conversacion`, últimos 40 mensajes tanto en memoria como en disco para no crecer sin límite): no se pierde al cambiar de pantalla, al recargar ni al actualizar la app. Cada
  negocio tiene la suya (ADR-052).
- Lo que el Asistente recuerda del negocio vive en el servidor (`/api/asistente/memoria`); el panel `Recuerdos.tsx` lo
  pide al abrirse.
- Envía los últimos 6 turnos válidos como historial (excluyendo avisos locales de error `esError` tanto en el cliente como en `backend/ia/servicio.py` para que el modelo no imite falsos errores de conexión), para que el Asistente recuerde de qué se habla, y la pantalla abierta (`pantalla_actual`), para que diga "toca este botón" donde el operador está.
- En un negocio real muestra un aviso: los nombres de clientes y proveedores se cambian por códigos antes de salir.

## Qué acciones permite

| Acción                                              | Botón                                                                                                                                                                                                                                                                                                                                                                                       |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Preguntar                                           | Campo "Escribe tu pregunta" + **Enviar pregunta**, o tocar una pregunta sugerida (incluye «¿Qué tengo pendiente de regularizar?» para guía paso a paso por voz)                                                                                                                                                                                                                             |
| Empezar de cero (en la pantalla y en la ventana)    | **Limpiar conversación**                                                                                                                                                                                                                                                                                                                                                                    |
| Pasar a ventana o a pantalla completa               | **Usar en ventana mientras trabajo**; en ventana: **Opciones** → **Pantalla completa**, **Limpiar**, **Voz: sí/no**, **Lo que recuerda de tu negocio**, **¿Cómo funciona?**; **Cerrar**. En el apartado (`<Pantalla llena>`), la cabecera y su barra superior (`asistente.barra-opciones`) ocupan todo el ancho y alto disponibles sin encuadre mientras los mensajes hacen scroll interno. |
| Hablar y conversar por voz                          | **Hablar** / **Listo, enviar**: transcribe en tiempo real dentro del mismo cuadro «Escribe tu pregunta», envía solo al terminar, responde en voz alta y sigue escuchando (**Hablar ahora**, **Callar**, **Terminar conversación**, **Voz: sí / Voz: no**, **Escuchar** por respuesta); **Corregir** retira y devuelve a la caja                                                             |
| Ver un producto que se nombra                       | Tocar su nombre subrayado: lleva a su tarjeta en Inventario                                                                                                                                                                                                                                                                                                                                 |
| Ir a la orden que llenó                             | **Revisar la orden por guardar**                                                                                                                                                                                                                                                                                                                                                            |
| Valorar una respuesta                               | **Me sirvió** / **No me sirvió** (ayuda a entrenar un modelo local, ADR-038)                                                                                                                                                                                                                                                                                                                |
| Olvidar lo que acaba de anotar                      | **Olvidar esto**, junto a "Lo anoté para recordarlo: …"                                                                                                                                                                                                                                                                                                                                     |
| Ver lo que recuerda o cómo funciona (en barra fija) | **Lo que recuerda de tu negocio** y **¿Cómo funciona?** (ambos se abren en modal, sin mover el chat)                                                                                                                                                                                                                                                                                        |
| Olvidar un recuerdo o todos                         | **Olvidar** por recuerdo; **Olvidar todo** → **Sí, olvidar todo** / **No…**                                                                                                                                                                                                                                                                                                                 |

Sin internet dice que necesita conexión y que lo demás de la app sigue funcionando.

## Cómo interactúa la IA

Es la cara de la IA. `data-ai-id`: `asistente`, `asistente.privacidad`, `asistente.conversacion`, `asistente.pregunta`,
`asistente.enviar`, `asistente.corregir`, `asistente.deshacer-limpiar`, `asistente.sugerencia-<n>`, `asistente.limpiar, asistente-ventana.limpiar`, `asistente.accion-<n>-<pantalla>`,
`asistente.sirvio-<n>`, `asistente.no-sirvio-<n>`, `asistente.a-ventana`, `asistente.ver-recuerdos`,
`asistente.recuerdos`, `asistente.olvidar-<n>`, `asistente.olvidar-todo`, `asistente.confirmar-olvidar-todo`,
`asistente.olvidar-todo-si`, `asistente.olvidar-todo-no`, `asistente.cerrar-recuerdos` y `<prefijo>.olvidar-<n>-<m>`
(«Olvidar esto» en el mensaje `n`).

Lo que hace solo (ADR-047): con una acción `automatica` abre la pantalla (`llevarConAsistente`) y, si es `resaltar`,
marca el `data-ai-id` indicado con `senalar.ts` (atributo `data-resaltado`, estilo en `estilos-base.css`). Debajo de la
respuesta dice qué hizo: "Abrí Compras. Sigo aquí…" o "Te lo marqué en la pantalla."

En la ventana los `data-ai-id` llevan el prefijo `asistente-ventana` (`asistente-ventana.pregunta`,
`asistente-ventana.accion-<n>-<pantalla>`, `asistente-ventana.opciones`, `asistente-ventana.barra-opciones`,
`asistente-ventana.barra-min`, `asistente-ventana.achicar`, `asistente-ventana.ampliar`,
`asistente-ventana.cerrar`…). Además `<prefijo>.hablar`, `<prefijo>.enviar` (en la ventana alterna en un solo botón contextual), `<prefijo>.voz`, `<prefijo>.hablando`,
`<prefijo>.interrumpir`, `<prefijo>.callar`, `<prefijo>.modo-voz`, `<prefijo>.terminar-voz`,
`<prefijo>.aviso-fluido`, `<prefijo>.escuchar-<n>`, `<prefijo>.producto-<n>-<m>` (enlace a un producto) y
`<prefijo>.ver-borrador-<n>`.

Si pide registrar una venta, la respuesta trae `borrador`: la app lo deja en `stores/borradorAsistente.ts`, abre Ventas y
lo señala (ADR-049). El Asistente nunca guarda. La entrada por voz usa `dictado.ts` (Web Speech API, `es-PE`; en un
negocio real se avisa que va a Google o Microsoft) y la salida usa `voz.ts` (Piper local vía `/api/asistente/hablar` si
`voz_local` está activo, o `speechSynthesis` del navegador como respaldo, ADR-073).

Si pide anotar un pago de fiado, un gasto, una merma o crear un producto nuevo, la respuesta trae `formulario`: se deja en
`stores/borradorAsistente.ts` (`ponerFormulario`), se abre Fiados, Gastos o Inventario y esa pantalla lo toma una vez
(`tomarFormulario`) para abrir su formulario de siempre ya llenado (D-28). En el caso de un producto nuevo pendiente, decir o escribir «guárdalo» abre la confirmación inline en Inventario (`pedirConfirmacionProducto`), igual que en Ventas, y al guardar se anuncia en el chat.
