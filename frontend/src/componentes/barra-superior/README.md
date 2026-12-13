# Componente: Barra superior

## Qué es

Franja fija (`sticky top`) presente en **toda** la experiencia, definida en
`docs/design-system/producto/Design-System.md` (sección 6). No pertenece a ningún módulo:
es el punto de anclaje de la navegación, del AI Companion y del selector de
tamaño de letra.

## Qué datos maneja

- **Tamaño de letra** del operador, leído/escrito en el store Zustand
  `src/stores/preferencias.ts`. Cuatro niveles: «Mi letra» (la del teléfono o
  computadora, por defecto), Grande, Muy grande y Extra grande. Se guarda en el dispositivo por negocio y persona (ADR-072).
  El cambio escribe `data-letra` en `<html>` y toda la UI re-escala vía la escala
  rem. El control es `componentes/selector-letra/SelectorLetra.tsx`: con letra
  grande o ventana angosta es un solo botón «Aa Letra» (se anuncia «Letra: Grande») que abre los tres «Aa»
  (`barra.letra-elegir`, luego `barra.letra-normal|grande|muygrande`).

## Qué acciones permite

| Acción              | Resultado                                                                                                                                                                                    |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Menú**            | Solo en pantalla angosta: abre el menú lateral (`componentes/menu-lateral`). En la ancha el menú ya está a la vista y el botón no aparece                                                    |
| **Buscar**          | En pantalla ancha vive al centro (`barra.buscar`); en pantalla angosta un botón (`barra.buscar-abrir`) despliega la franja de búsqueda. Busca productos, clientes y pantallas del rol actual |
| **Asistente**       | Abre o cierra la ventana flotante del Asistente sobre la pantalla actual (`componentes/asistente`). Su apartado completo está en el menú                                                     |
| **Tamaño de letra** | Cambia entre los 3 niveles; persiste durante la sesión                                                                                                                                       |

Debajo de la barra aparece el estado de conexión cuando hay cambios por enviar o no hay red
(`componentes/sincronizacion/EstadoSincronizacion.tsx`).

**Toast de Deshacer (ADR-073).** Tras cobrar, quitar un producto o borrar un gasto, la barra muestra un aviso con el resumen («Cobrado S/ X · cliente») y el botón **Deshacer** durante 10 segundos (`stores/deshacer.ts`, un solo aviso a la vez). Es el canal único de deshacer global: si la operación sigue pendiente en la cola se retracta; si ya salió al servidor, el módulo hace la operación compensadora.

**Aviso del certificado del puesto** (`AvisoCertificado.tsx`, ADR-067): solo para el **dueño** y solo
cuando el servidor corre en la red del puesto (modo `lan`). Lee `GET /api/salud` al entrar y cada 6 horas;
si al certificado HTTPS de la laptop le quedan 10 días o menos (o no se puede leer), muestra en palabras
cuándo vence y que hay que conectar la laptop a internet para que se renueve. Sin ese certificado los
celulares no pueden entrar. En una sola PC (modo `local`) nunca aparece.

## Cómo interactúa la IA

`data-ai-id` disponibles para que el AI Companion identifique y accione:

- `barra` — el contenedor completo
- `barra.menu` — abre el menú lateral en pantalla angosta (la navegación vive en `menu.*`, ver `componentes/menu-lateral`)
- `barra.buscar` / `barra.buscar-abrir` — buscador global rápido (`BuscadorGlobal`) para ir directo a pantallas, productos o cuentas de clientes
- `barra.asistente` — botón Asistente (color `--color-info`, identidad del Companion)
- `barra.letra-normal`, `barra.letra-grande`, `barra.letra-muygrande` — selector
- `barra.certificado`, `barra.certificado-texto` — aviso del certificado del puesto (solo dueño). La IA puede
  explicarlo: no es un error de la app, la laptop necesita internet un momento para renovar
- `barra.deshacer`, `barra.deshacer-texto` — toast de Deshacer (ADR-073). La IA no lo toca por su cuenta; solo explica que el operador puede deshacer durante 10 segundos

Si el usuario pide "letra más grande", la IA puede sugerir el siguiente nivel del selector. El botón Asistente es el
hogar visual permanente del Companion: mismo color y lugar siempre.
