# 05 · Deuda técnica e higiene del repositorio

> Última revisión: 2026-12-12 (Orden 11 dinero a prueba de errores; antes: memoria del Asistente y conversación guardada integradas; roles, puestos y gestión de inventario implementados; pendientes D-31 a D-69 del piloto en el puesto) · antes: 2026-12-10 · 2026-11-01.
> Prioridad: **P1** antes de usar el negocio real · **P2** antes de la nube · **P3** mejora continua.

## 1. Pendientes

| ID | P | Hallazgo | Riesgo | Propuesta | Relación |
|---|---|---|---|---|---|
| D-07 | P3 | El PIN generado se imprime una vez en consola | Si stdout se redirige a un log, el PIN queda en disco | Mostrarlo en la UI de primer arranque; `*.log` ya ignorado | ADR-030 |
| D-08 | P2 | El registro de proyectos (`backend/proyectos.py`) tiene el nombre de un negocio real en código público | Exposición de identidad del cliente; dar de alta un negocio exige una versión nueva | Pantalla de alta de negocio + `proyectos.json` en la carpeta de datos (ignorado). El owner pidió opciones (2026-11-17). Los datos del vendedor incluirán su número de Yape/Plin para el QR | ADR-030 |
| D-12 | P2 | Falta activar en GitHub *Secret scanning + Push protection* | gitleaks en CI lo detecta, pero después de publicado; push protection lo impide antes | Lo activa el owner en Settings → Code security | ADR-030 |
| D-15 | P2 | El Asistente necesita internet | Sin red no hay ayuda | **Decidido (owner, 2026-11-17):** modelo local ultraligero (una versión mínima de Gemma o un modelo tipo "colibrí") que corra en una computadora de pocos recursos, servido con Ollama/llama.cpp; luego fine-tuning | ADR-039 |
| D-21 | P3 | El RUC se escribe a mano | Un RUC válido en forma pero inexistente pasa | Búsqueda en SUNAT: requiere elegir un servicio externo. **Pospuesto por el owner (2026-11-17)** | `Modulo-Compras.md` |
| D-23 | P2 | La copia de respaldo va sin cifrar | Quien tenga el archivo ve clientes, fiados y ventas | Cifrar con una contraseña que elija el vendedor. **Decidido (owner, 2026-11-17):** si la olvida, se le envía un enlace a su Gmail mediante una conexión con Google Cloud. Falta que el owner cree el proyecto de Google Cloud (credenciales OAuth / API de Gmail) | ADR-044 |
| D-26 | P3 | La conversación con el Asistente se borra al recargar o al actualizar la app | Se pierde el hilo si la app se recarga a mitad de una tarea | **Resuelto (2026-12-12, integrado en preparacion-demo-funcional):** la conversación se guarda en IndexedDB (tabla `conversacion` v7) y la memoria del Asistente (`memorias_asistente`, migración 0008) está conectada: `POST /api/asistente/preguntar` lee y guarda, `GET /api/asistente/memoria` y los dos `DELETE` listan y olvidan. Panel "Lo que el Asistente recuerda" en la UI. ADR-052 documentado. | ADR-046, ADR-052 |
| D-48 | P1 | La laptop cerrada se suspende y la app no arranca sola | El puesto se queda sin servidor | **Hecho en parte (2026-12-11):** `mi-puestito.service` (arranca solo, se reinicia, encerrado en su carpeta), `logind-tapa-cerrada.conf` y `systemctl mask` de la suspensión en `scripts/puesto/`. Falta revisar la temperatura con la tapa cerrada en la laptop real | ADR-056 |
| D-51 | P1 | Los datos sensibles viven solo en la laptop del puesto | Un robo los expone y los pierde (Ley 29733) | Disco cifrado con TPM + respaldo automático cifrado (USB o nube), junto con D-23 | ADR-056 |
| D-40 | P1 | No hay modo LAN | El celular no puede ser la caja | **Hecho (2026-12-11):** `servidor_puesto.py` + `red.py`: `MI_PUESTITO_RED=lan`, TLS obligatorio, nombre del puesto en vez de IP, solo atiende a ese nombre, cabeceras de seguridad | ADR-058, ADR-067 |
| D-65 | P1 | No hay certificado para la red local | Sin HTTPS no hay service worker, instalación ni cámara | **Hecho en parte (2026-12-11):** `certificado.sh` con lego (DuckDNS o Cloudflare), timer de renovación, `dnsmasq` y aviso al dueño. Falta la prueba con equipos reales (D-71) y probar mkcert en Chrome Android como respaldo | ADR-067 |
| D-31 | P1 | La sesión vive en `sessionStorage`: cada vez que se abre, pide el PIN | La vendedora deja de usar la app | Sesión larga en el celular de confianza, desbloqueo con PIN, revalidación en la red local | ADR-053 |
| D-39 | P1 | La balanza no está probada con el equipo real | El formato de la CAS PR-II puede ser otro | **Hecho en parte (2026-12-10):** módulo `perifericos` con balanza `serial` (pyserial, `patron`/`pedir`/`marca_inestable` en `perifericos.json`) y simulada. Falta ajustar con el manual de la CAS PR-II y la regla `udev` | ADR-057 |
| D-47 | P2 | El ticket no queda registrado | No se sabe qué se imprimió ni cuántas veces | **Hecho en parte (2026-12-10):** ticket ESC/POS con «No es comprobante de pago», «Imprimir ticket» e «Imprimir otra vez». Falta tabla `impresiones` e historial | ADR-062 |
| D-55 | P2 | En la fase 1 una sola impresora hace tickets y etiquetas | Olvidar volver al rollo de tickets | Asistente "Imprimir etiquetas por tanda", solo para el dueño, con ticket de prueba al final | ADR-062 |
| D-53 | P1 | No se midió la señal 4G ni el alcance del Wi-Fi entre puestos | Comprar equipo que no sirve | Test de velocidad en cada puesto y prueba del Wi-Fi del router en el segundo puesto | ADR-063, ADR-064 |
| D-41 | P2 | La IA local no está medida en la laptop | No se sabe si sirve sin internet | `llama-bench` + `ia.evaluar` con Ollama en la i3 | D-15 |
| D-44 | P3 | Las etiquetas QR de estante se imprimen solo desde el navegador | En hoja A4, no en el rollo adhesivo | **Hecho en parte (2026-12-10):** pantalla Puestos y estantes → «Ver etiquetas QR» → «Imprimir etiquetas». «Imprimir en la etiquetadora» ya las manda en TSPL (2026-12-10). Falta probarlo con la XP-365B real | ADR-060, ADR-062 |
| D-45 | P2 | No hay reposición por listas | El puesto que vende no sabe qué llega | Módulo `reposicion` que publica eventos; Inventario registra traslados | ADR-060 |
| D-46 | P2 | Los avisos llegan preguntando cada 30 s, sin sonido | Un aviso urgente tarda en notarse | **Hecho en parte (2026-12-10):** módulo `avisos` por rol con «N sin leer». Falta SSE en la red local, voz y vibración, y push con internet | ADR-061 |
| D-37 | P2 | En Linux no hay DPAPI | La llave de IA y el token del DNS quedarían en claro | **Hecho en parte (2026-12-11):** el token del DNS vive en `/etc/mi-puestito/certificado.env` (root, `0600`); no llega al servicio ni a los registros. Falta la llave de IA (`libsecret` o archivo `0600`) | ADR-056, ADR-067 |
| D-70 | P2 | El modo LAN no manda `Content-Security-Policy` | Sin CSP, un script inyectado tendría menos freno | Definir una CSP que acepte el build de Vite y el service worker (`script-src 'self'`) y probarla con el humo | ADR-058 |
| D-71 | P1 | El modo LAN no se probó con equipos reales | El router puede no dejar cambiar el DNS del DHCP; Android puede ignorar el DNS de la laptop | Prueba completa en el puesto: certificado de Let's Encrypt, `dig` desde el celular, venta sin internet, renovación forzada | ADR-067, D-53 |
| D-72 | P2 | Las cuentas de práctica (PIN público 0000) existen también en la red del puesto | Alguien en el Wi-Fi puede entrar a la demo (sin datos reales). **Hecho en parte (2026-12-11):** en modo LAN la práctica no imprime (`403`) | Decidir con D-69 si en LAN se ocultan o se apagan las cuentas de práctica | ADR-058, D-54 |
| D-69 | P2 | `GET /api/auth/cuentas` lista los nombres de usuario de todas las personas para la pantalla de ingreso | En la red del puesto es cómodo; en la nube publicaría nombres de empleados (Ley 29733) y ayuda a adivinar PIN | En modo nube o LAN abierta, mostrar solo los negocios y que cada persona escriba su usuario; en el puesto, botones como hoy | ADR-058, D-40 |
| D-50 | P2 | Situación tributaria del ticket | Entregar algo que parezca boleta | Confirmar con un contador (Nuevo RUS y boletas); hasta entonces "No es comprobante de pago" | ADR-062 |
| D-54 | P2 | Los celulares pueden gastar los datos del plan 4G | Plan agotado a mitad de mes | Red de invitados sin acceso a la laptop o clave solo del negocio | ADR-063 |
| D-52 | P3 | Las etiquetas térmicas directas se borran en ~5 meses con sol, grasa o calor | QR ilegibles | "Reimprimir etiquetas de estante" y aviso al dueño cada 4 meses | D-44 |
| D-33 | P2 | En la nube se crearía la cuenta del negocio real | Datos reales en Staging | `MI_PUESTITO_SOLO_DEMO=1` | ADR-054 |
| D-34 | P2 | No hay Dockerfile | No se puede desplegar Staging | Dockerfile + humo en CI | ADR-054 |
| D-35 | P2 | La demo pública usaría la llave de IA del owner | Consumo y costo por terceros | Asistente apagado o con límite en Staging | ADR-054 |
| D-38 | P3 | La búsqueda por código es exacta | Etiquetas de peso variable no se reconocen | Decodificar el prefijo 2 si se llegan a usar | ADR-057 |
| D-36 | P3 | Mac y Linux no están en el CI del ejecutable | Linux es ahora el servidor del piloto | Añadirlos | ADR-053 |
| D-49 | P3 | PedidosYa (paraguas) | — | Se divide en D-59 a D-61 | ADR-065 |
| D-59 | P3 | No hay catálogo en línea | — | Marca `publicar_online`, precio en línea opcional, stock publicado con colchón y reservas | ADR-065 |
| D-60 | P3 | No hay preparación de pedidos | — | Módulo `pedidos_externos`, rol `preparador`, lista por estante, pesaje, faltantes; investigar cómo PedidosYa vende por peso | ADR-065 |
| D-61 | P3 | El 4G puede no bastar con pedidos en línea | Pedidos perdidos | Fibra como principal y el router 4G como respaldo automático; probar desconectando el cable | ADR-063, ADR-065 |
| D-74 | P3 | `docs/design-system/DESIGN.md` (lo genera el estándar) dice "breakpoints en 768, 1024 y 1440 px" | Contradice ADR-069 | Ajustar la plantilla del estándar en Estudio-Contenido para que no fije cortes de producto | ADR-069 |
| D-75 | P3 | Falta `docs/03-modulos/Modulo-Ajustes.md` (el módulo existe desde la Orden 11 paso 3) | La bóveda no describe umbral/tope ni la pantalla de Ajustes | Crear el documento con el patrón de `Modulo-Ventas.md`: qué maneja, acciones, defaults y cómo interactúa la IA; enlazarlo desde el índice y la pestaña 01 | ADR-073 |
| D-32 | P3 | Multi-negocio en la nube | — | Neon, un esquema por negocio | ADR-055 |

**Orden sugerido para el piloto en el puesto (2026-12-10, Staging primero con el proyecto demo):**
0. Prueba de campo sin costo: D-53.
1. Preparar la laptop: D-48, D-51, D-41.
2. Conectar el celular: ~~D-40~~ y D-65 (hechos el 2026-12-11, en `main` desde el 2026-12-12; falta D-71 con equipos reales), D-31. Prueba: una venta sin internet desde el celular.
3. ~~Roles y zonas: D-43 y D-62~~ (hecho el 2026-12-10).
4. ~~Puestos, ingresos, salidas y traslados: D-56, D-63, D-64, D-57, D-58~~ (hecho el 2026-12-10).
5. Balanza e impresora: D-39, D-47, D-55, cuando estén los equipos y su manual.
6. Etiquetas, reposición y avisos: D-44, D-45, D-46.
7. Después: Staging en la nube (D-33 a D-35) y PedidosYa (D-59 a D-61).

## 2. Hechos

| ID | Fecha | Qué se resolvió | Evidencia |
|---|---|---|---|
| O11 | 2026-12-12 | Dinero a prueba de errores (ADR-073): ajustes por proyecto solo dueño (umbral S/ 100, tope S/ 500), confirmación grande al cobrar con foco seguro, anulación de cobro sin borrado físico con auditoría, Deshacer global de 10 s (retractar pendiente o compensar en servidor) y sin auto-salto al cobrar; Fiados bloquea abono > deuda | Migraciones 0010/0011, `tests/test_ajustes.py`, `test_migraciones.py`, `test_rutas_protegidas.py`; frontend: ventas, gastos, barra, fiados, contrato |
| D-30 | 2026-12-12 | Escanear códigos con la cámara (`BarcodeDetector`) en el buscador de Inventario y al crear un producto (`modules/perifericos/EscanearCodigo.tsx`); sin soporte, el botón no aparece | `EscanearCodigo.test.tsx` (3); falta probar en Android real con HTTPS (D-71) |
| D-67 | 2026-12-12 | Escanear el QR del puesto/estante y el código del producto en Gestión (salidas y traslados) | `gestion/piezas.test.tsx`; falta prueba en equipo real (D-71) |
| D-73 | 2026-12-12 | El Asistente usa `<Pantalla>`, los tokens de hoja/ventana/burbuja y `@media` en em (Orden 6) | `src/pruebas/medidas.test.ts` sin pendientes; ESLint sin excepción |
| O5-R | 2026-12-12 | Re-auditoría de la Orden 5: cobro fijo desde que se entra a Ventas, con el total y «Cobrar en efectivo» al final (A1–A3); pestañas en una fila; Caja mantiene el resumen en dos columnas hasta 28rem (A5); el aviso de módulo caído tranquiliza sobre las ventas y lleva a Caja de hoy (A8) | `DetalleOrden.test.tsx`, `LimiteErrores.test.tsx` (2 nuevos) |
| O13 | 2026-12-12 | Letra y menú guardados por persona en el dispositivo; selector de letra en un botón con letra grande y en el ingreso (A6, A7); menú compacto con «Salir» siempre a la vista y plegable (`plegarMenu()`); montos que no se parten; ancho de página en % (owner); Ventas: cobro compacto y aviso de más órdenes (ADR-072) | `stores/preferencias.test.ts` (7), `SelectorLetra.test.tsx` (4), `MenuLateral.test.tsx` (4), `navegacion.test.ts` (+1), `ui/monto.test.ts` (2) |
| O15 | 2026-12-12 | Escáner en toda referencia a productos (pedido del owner): `EscanearProducto` en Ventas (Producto; el lector USB con Enter elige el producto), Compras (Nuevo pedido, «Escanear lo que llegó», sustituto); código desconocido → «¿Lo creas en Productos?». Teclado (N6): foco en «Producto» al abrir y tras agregar solo con mouse/teclado; marco de foco 3px también en campos (`--contorno-foco`) | `pruebas/escaner-productos.test.ts` (3), `EscanearProducto.test.tsx` (3), `formularios.test.tsx` (+4), `medidas.test.ts` (+1) |
| O15.4 | 2026-12-12 | Fiados: buscador de cliente sin tildes (`texto/normalizar.ts`) y «Ver qué llevó» (`CuentaCliente.tsx`) contra el contrato `GET /api/ventas/clientes/{uuid}/cuenta` acordado con el arquitecto; mientras el backend no lo traiga (404) lo dice en palabras | `texto/normalizar.test.ts` (6), `fiados/Fiados.test.tsx` (3) |
| O9-R | 2026-12-12 | Rechazos de la cola en palabras (`componentes/sincronizacion/rechazos.ts`): qué no llegó, con monto y hora, y qué hacer (R3); «Entendido» quita solo ese; más de 2 se agrupan tras «Ver los otros N» y el botón va bajo el texto (R6); en la barra, aviso en franja propia que no se sale en el teléfono | `rechazos.test.ts` (3), `EstadoSincronizacion.test.tsx` (2) |
| O5 | 2026-12-12 | Ancho de página en `<Pantalla>` (normal 46rem / amplio 54rem, luego 92% / 96%), medidas en rem, cortes con container queries y cobro de Ventas fijo abajo (ADR-069) | `src/pruebas/medidas.test.ts` (6), `src/ui/Pantalla.test.tsx` (2), `src/modules/ventas/DetalleOrden.test.tsx` (2), regla ESLint del `<main>` |
| D-68 | 2026-12-12 | Cambiar el PIN de una persona cierra sus sesiones abiertas: la firma del token incluye la sal del PIN vigente (los tokens anteriores al cambio piden ingresar una vez) | `tests/test_puestos.py::test_usuarios_del_negocio` |
| O8-1 | 2026-12-12 | Toda ruta `/api` exige sesión y toda ruta que escribe exige un rol, salvo listas explícitas con motivo | `tests/test_rutas_protegidas.py` (recorre todas las rutas montadas) |
| D-43 | 2026-12-10 | Roles `dueno` > `gestor` > `vendedor` en el token; el servidor exige el rol en cada router (403) | `tests/test_puestos.py` (26 tests); humo en Staging con las tres cuentas de la demo |
| D-62 | 2026-12-10 | Menú en zonas Vender / Gestionar / Del dueño según el rol; el Asistente solo ofrece las pantallas del rol | `tests/test_puestos.py` (26 tests); humo en Staging con las tres cuentas de la demo |
| D-56 | 2026-12-10 | Tabla `ubicaciones` (puestos y estantes, `MP-UB-`, `P1-E01`); migración 0009 pone todo en el Puesto 1 | `tests/test_puestos.py` (26 tests); humo en Staging con las tres cuentas de la demo |
| D-57 | 2026-12-10 | Pantalla Traslados: varios productos de un lugar a otro, dos movimientos por ítem, sin red por la cola | `tests/test_puestos.py` (26 tests); humo en Staging con las tres cuentas de la demo |
| D-63 | 2026-12-10 | Compras recibe con `destino_uuid`; pantalla Ingresos con causa (bonificación, devolución, stock inicial) | `tests/test_puestos.py` (26 tests); humo en Staging con las tres cuentas de la demo |
| D-64 | 2026-12-10 | Salidas sin venta con `causa`; una pérdida crea un aviso solo para el dueño | `tests/test_puestos.py` (26 tests); humo en Staging con las tres cuentas de la demo |
| D-58 | 2026-12-10 | La venta lleva `puesto_uuid`; si el puesto queda sin stock, aviso al gestor con el traslado sugerido | `tests/test_puestos.py` (26 tests); humo en Staging con las tres cuentas de la demo |
| D-66 | 2026-12-10 | «Avisar al dueño» en la pantalla Avisos, para cualquier rol; no mueve stock | `tests/test_puestos.py` (26 tests); humo en Staging con las tres cuentas de la demo |
| D-26 | 2026-12-12 | La conversación con el Asistente se guarda en el dispositivo y el Asistente recuerda lo que el operador le pide recordar (máx. 20, se repiensa en 15), seudonimizado y olvidable; todos los clientes y proveedores reciben alias (ADR-052) | `tests/test_memoria_asistente.py` (14 casos), `stores/conversacion.test.ts` (6); navegador a 1280, 768 y 375 px: conversación tras recargar, panel, «Olvidar», «Olvidar todo» con confirmación, «Empezar una conversación nueva» la borra. `ia.evaluar` 35/35 con `nemotron-3.5-bolt-e4b` (mediana 0,8 s), incluidos los 2 casos de recordar; sin nombres reales hacia el proveedor en 37 llamadas |
| D-01 | 2026-09-28 | El Dashboard muestra las cifras reales del proyecto (`GET /api/dashboard/resumen`) | Navegador: demo S/ 485.50 → 508.50 al cobrar |
| D-02 | 2026-09-28 | SQLite con WAL, `busy_timeout` y `BEGIN IMMEDIATE` en escrituras | Control negativo: sin IMMEDIATE, `database is locked` |
| D-03 | 2026-09-28 | Alembic: migraciones 0001–0003, una base por proyecto | `tests/test_migraciones.py`; `.exe` migró datos anteriores |
| D-04 | 2026-09-28 | Límite de intentos de PIN con espera exponencial (`429`) | `tests/test_auth.py` |
| D-05 | 2026-09-28 | Seudonimización de resumen, pregunta e historial hacia la IA | `tests/test_asistente.py` |
| D-06 | 2026-09-28 | El Asistente ya no depende del router del Dashboard | Test con Dashboard roto: responde sin cifras |
| D-09 | 2026-09-28 | `MI_PUESTITO_ENTORNO=production` exige secreto ≥ 32 caracteres | `tests/test_auth.py` |