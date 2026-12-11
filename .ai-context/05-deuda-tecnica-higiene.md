# 05 · Deuda técnica e higiene del repositorio

> Última revisión: 2026-12-10 (roles, puestos y gestión de inventario implementados; pendientes D-31 a D-69 del piloto en el puesto) · antes: 2026-11-01.
> Prioridad: **P1** antes de usar el negocio real · **P2** antes de la nube · **P3** mejora continua.

## 1. Pendientes

| ID | P | Hallazgo | Riesgo | Propuesta | Relación |
|---|---|---|---|---|---|
| D-07 | P3 | El PIN generado se imprime una vez en consola | Si stdout se redirige a un log, el PIN queda en disco | Mostrarlo en la UI de primer arranque; `*.log` ya ignorado | ADR-030 |
| D-08 | P2 | El registro de proyectos (`backend/proyectos.py`) tiene el nombre de un negocio real en código público | Exposición de identidad del cliente; dar de alta un negocio exige una versión nueva | Pantalla de alta de negocio + `proyectos.json` en la carpeta de datos (ignorado). El owner pidió opciones (2026-11-17). Los datos del vendedor incluirán su número de Yape/Plin para el QR | ADR-030 |
| D-12 | P2 | Falta activar en GitHub *Secret scanning + Push protection* | gitleaks en CI lo detecta, pero después de publicado; push protection lo impide antes | Lo activa el owner en Settings → Code security | ADR-030 |
| D-15 | P2 | El Asistente necesita internet | Sin red no hay ayuda | **Decidido (owner, 2026-11-17):** modelo local ultraligero (una versión mínima de Gemma o un modelo tipo "colibrí") que corra en una computadora de pocos recursos, servido con Ollama/llama.cpp; luego fine-tuning | ADR-039 |
| D-21 | P3 | El RUC se escribe a mano | Un RUC válido en forma pero inexistente pasa | Búsqueda en SUNAT: requiere elegir un servicio externo. **Pospuesto por el owner (2026-11-17)** | `Modulo-Compras.md` |
| D-30 | P3 | El código de barras se lee con un lector o se escribe | Sin lector, hay que tipear el código | Escanear con la cámara (`BarcodeDetector`, Chrome en Android) en el buscador y al crear el producto | D-22 |
| D-23 | P2 | La copia de respaldo va sin cifrar | Quien tenga el archivo ve clientes, fiados y ventas | Cifrar con una contraseña que elija el vendedor. **Decidido (owner, 2026-11-17):** si la olvida, se le envía un enlace a su Gmail mediante una conexión con Google Cloud. Falta que el owner cree el proyecto de Google Cloud (credenciales OAuth / API de Gmail) | ADR-044 |
| D-26 | P3 | La conversación con el Asistente se borra al recargar o al actualizar la app | Se pierde el hilo si la app se recarga a mitad de una tarea | **Decidido (owner, 2026-11-17):** la conversación se guarda y, como en los asistentes grandes, hay una memoria que se alimenta de los datos del usuario, con un límite que obliga a repensar qué conservar para mejorar con el tiempo. En desarrollo: hecho el modelo `memorias_asistente` (migración 0008) y las reglas de `ia/memoria.py`; falta conectarlo al Asistente, la persistencia en el dispositivo, el panel "Lo que el Asistente recuerda" y el ADR-052 | ADR-046 |
| D-48 | P1 | La laptop cerrada se suspende y la app no arranca sola | El puesto se queda sin servidor | **Hecho en parte (2026-12-11, rama `feat/equipos-conectados`):** `mi-puestito.service` (arranca solo, se reinicia, encerrado en su carpeta), `logind-tapa-cerrada.conf` y `systemctl mask` de la suspensión en `scripts/puesto/`. Falta revisar la temperatura con la tapa cerrada en la laptop real | ADR-056 |
| D-51 | P1 | Los datos sensibles viven solo en la laptop del puesto | Un robo los expone y los pierde (Ley 29733) | Disco cifrado con TPM + respaldo automático cifrado (USB o nube), junto con D-23 | ADR-056 |
| D-40 | P1 | No hay modo LAN | El celular no puede ser la caja | **Hecho (2026-12-11, rama `feat/equipos-conectados`):** `servidor_puesto.py` + `red.py`: `MI_PUESTITO_RED=lan`, TLS obligatorio, nombre del puesto en vez de IP, solo atiende a ese nombre, cabeceras de seguridad | ADR-058, ADR-067 |
| D-65 | P1 | No hay certificado para la red local | Sin HTTPS no hay service worker, instalación ni cámara | **Hecho en parte (2026-12-11, rama `feat/equipos-conectados`):** `certificado.sh` con lego (DuckDNS o Cloudflare), timer de renovación, `dnsmasq` y aviso al dueño. Falta la prueba con equipos reales (D-71) y probar mkcert en Chrome Android como respaldo | ADR-067 |
| D-31 | P1 | La sesión vive en `sessionStorage`: cada vez que se abre, pide el PIN | La vendedora deja de usar la app | Sesión larga en el celular de confianza, desbloqueo con PIN, revalidación en la red local | ADR-053 |
| D-39 | P1 | La balanza no está probada con el equipo real | El formato de la CAS PR-II puede ser otro | **Hecho en parte (2026-12-10, rama `feat/equipos-conectados`):** módulo `perifericos` con balanza `serial` (pyserial, `patron`/`pedir`/`marca_inestable` en `perifericos.json`) y simulada. Falta ajustar con el manual de la CAS PR-II y la regla `udev` | ADR-057 |
| D-47 | P2 | El ticket no queda registrado | No se sabe qué se imprimió ni cuántas veces | **Hecho en parte (2026-12-10, rama `feat/equipos-conectados`):** ticket ESC/POS con «No es comprobante de pago», «Imprimir ticket» e «Imprimir otra vez». Falta tabla `impresiones` e historial | ADR-062 |
| D-55 | P2 | En la fase 1 una sola impresora hace tickets y etiquetas | Olvidar volver al rollo de tickets | Asistente "Imprimir etiquetas por tanda", solo para el dueño, con ticket de prueba al final | ADR-062 |
| D-53 | P1 | No se midió la señal 4G ni el alcance del Wi-Fi entre puestos | Comprar equipo que no sirve | Test de velocidad en cada puesto y prueba del Wi-Fi del router en el segundo puesto | ADR-063, ADR-064 |
| D-41 | P2 | La IA local no está medida en la laptop | No se sabe si sirve sin internet | `llama-bench` + `ia.evaluar` con Ollama en la i3 | D-15 |
| D-44 | P3 | Las etiquetas QR de estante se imprimen solo desde el navegador | En hoja A4, no en el rollo adhesivo | **Hecho en parte (2026-12-10):** pantalla Puestos y estantes → «Ver etiquetas QR» → «Imprimir etiquetas». Falta imprimirlas en la XP-365B (TSPL) en la rama de equipos conectados | ADR-060, ADR-062 |
| D-45 | P2 | No hay reposición por listas | El puesto que vende no sabe qué llega | Módulo `reposicion` que publica eventos; Inventario registra traslados | ADR-060 |
| D-46 | P2 | Los avisos llegan preguntando cada 30 s, sin sonido | Un aviso urgente tarda en notarse | **Hecho en parte (2026-12-10):** módulo `avisos` por rol con «N sin leer». Falta SSE en la red local, voz y vibración, y push con internet | ADR-061 |
| D-37 | P2 | En Linux no hay DPAPI | La llave de IA y el token del DNS quedarían en claro | **Hecho en parte (2026-12-11, rama `feat/equipos-conectados`):** el token del DNS vive en `/etc/mi-puestito/certificado.env` (root, `0600`); no llega al servicio ni a los registros. Falta la llave de IA (`libsecret` o archivo `0600`) | ADR-056, ADR-067 |
| D-67 | P3 | El código del QR se escribe a mano | Lento para elegir puesto o estante | Escanear con la cámara (`BarcodeDetector`) al elegir puesto, en Traslados y en Salidas; necesita HTTPS (D-65), junto con D-30 | ADR-060, D-30 |
| D-68 | P2 | Cambiar el PIN o quitar el rol no cierra las sesiones abiertas | Quien conocía el PIN anterior sigue entrando hasta 12 h (quitar a la persona sí corta al instante) | Versión por usuario en `usuarios.json` dentro del token, comparada al verificar | ADR-059 |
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
| D-32 | P3 | Multi-negocio en la nube | — | Neon, un esquema por negocio | ADR-055 |

**Orden sugerido para el piloto en el puesto (2026-12-10, Staging primero con el proyecto demo):**
0. Prueba de campo sin costo: D-53.
1. Preparar la laptop: D-48, D-51, D-41.
2. Conectar el celular: ~~D-40~~ y D-65 (hechos en la rama el 2026-12-11; falta D-71 con equipos reales), D-31. Prueba: una venta sin internet desde el celular.
3. ~~Roles y zonas: D-43 y D-62~~ (hecho el 2026-12-10).
4. ~~Puestos, ingresos, salidas y traslados: D-56, D-63, D-64, D-57, D-58~~ (hecho el 2026-12-10).
5. Balanza e impresora: D-39, D-47, D-55, cuando estén los equipos y su manual.
6. Etiquetas, reposición y avisos: D-44, D-45, D-46.
7. Después: Staging en la nube (D-33 a D-35) y PedidosYa (D-59 a D-61).

## 2. Hechos

| ID | Fecha | Qué se resolvió | Evidencia |
|---|---|---|---|
| D-43 | 2026-12-10 | Roles `dueno` > `gestor` > `vendedor` en el token; el servidor exige el rol en cada router (403) | `tests/test_puestos.py` (26 tests); humo en Staging con las tres cuentas de la demo |
| D-62 | 2026-12-10 | Menú en zonas Vender / Gestionar / Del dueño según el rol; el Asistente solo ofrece las pantallas del rol | `tests/test_puestos.py` (26 tests); humo en Staging con las tres cuentas de la demo |
| D-56 | 2026-12-10 | Tabla `ubicaciones` (puestos y estantes, `MP-UB-`, `P1-E01`); migración 0009 pone todo en el Puesto 1 | `tests/test_puestos.py` (26 tests); humo en Staging con las tres cuentas de la demo |
| D-57 | 2026-12-10 | Pantalla Traslados: varios productos de un lugar a otro, dos movimientos por ítem, sin red por la cola | `tests/test_puestos.py` (26 tests); humo en Staging con las tres cuentas de la demo |
| D-63 | 2026-12-10 | Compras recibe con `destino_uuid`; pantalla Ingresos con causa (bonificación, devolución, stock inicial) | `tests/test_puestos.py` (26 tests); humo en Staging con las tres cuentas de la demo |
| D-64 | 2026-12-10 | Salidas sin venta con `causa`; una pérdida crea un aviso solo para el dueño | `tests/test_puestos.py` (26 tests); humo en Staging con las tres cuentas de la demo |
| D-58 | 2026-12-10 | La venta lleva `puesto_uuid`; si el puesto queda sin stock, aviso al gestor con el traslado sugerido | `tests/test_puestos.py` (26 tests); humo en Staging con las tres cuentas de la demo |
| D-66 | 2026-12-10 | «Avisar al dueño» en la pantalla Avisos, para cualquier rol; no mueve stock | `tests/test_puestos.py` (26 tests); humo en Staging con las tres cuentas de la demo |
| D-01 | 2026-09-28 | El Dashboard muestra las cifras reales del proyecto (`GET /api/dashboard/resumen`) | Navegador: demo S/ 485.50 → 508.50 al cobrar |
| D-02 | 2026-09-28 | SQLite con WAL, `busy_timeout` y `BEGIN IMMEDIATE` en escrituras | Control negativo: sin IMMEDIATE, `database is locked` |
| D-03 | 2026-09-28 | Alembic: migraciones 0001–0003, una base por proyecto | `tests/test_migraciones.py`; `.exe` migró datos anteriores |
| D-04 | 2026-09-28 | Límite de intentos de PIN con espera exponencial (`429`) | `tests/test_auth.py` |
| D-05 | 2026-09-28 | Seudonimización de resumen, pregunta e historial hacia la IA | `tests/test_asistente.py` |
| D-06 | 2026-09-28 | El Asistente ya no depende del router del Dashboard | Test con Dashboard roto: responde sin cifras |
| D-09 | 2026-09-28 | `MI_PUESTITO_ENTORNO=production` exige secreto ≥ 32 caracteres | `tests/test_auth.py` |
| D-11 | 2026-09-28 | `monto_total` siempre calculado en el servidor; un total del cliente da `422` | `tests/test_ventas.py` |
| — | 2026-10-08 | Modelos de IA por defecto inexistentes en el catálogo de NVIDIA → proveedor genérico y verificación con la llave | ADR-036, `tests/test_asistente.py` |
| — | 2026-10-08 | El hash de la URL no cambiaba de pantalla (Atrás/Adelante) | `frontend/src/stores/navegacion.ts` escucha `hashchange` |
| — | 2026-10-10 | Nemotron devolvía su razonamiento en inglés como respuesta; gpt-oss sumaba mal con prompt corto | Ajustes por familia + descarte de borradores + verificación con el prompt real (ADR-036) |
| — | 2026-10-10 | Una respuesta larga en el historial daba `422` en la pregunta siguiente | El historial se recorta a 1000 caracteres por turno |
| — | 2026-10-10 | "El Sra. Flora" al restituir nombres; el Asistente no veía a todos los deudores | Artículos ajustados en `ia/privacidad.py`; `clientes_que_deben` (top 5, seudonimizado) en el contexto |
| D-13 | 2026-11-01 | En local el secreto de firma se conserva en `sesion.key`: reiniciar el programa no cierra la sesión | `tests/test_auth.py`; navegador: token válido tras reiniciar el servidor |
| D-14 | 2026-11-01 | El vendedor guarda la llave desde el panel del Asistente, cifrada con DPAPI | `tests/test_llave_local.py` con DPAPI real; navegador: NVIDIA rechazó una llave falsa y no se escribió archivo; `.exe`: `puede_guardar_llave` |
| D-16 | 2026-11-01 | Compras completo y offline-first: proveedores, pedidos, checklist, `monto_real`, evento a Inventario | `tests/test_compras.py`; navegador: S/ 320 → S/ 330 con un cambio, flujo sin red entregado en orden |
| D-18 | 2026-11-01 | La PWA avisa de una versión nueva y se aplica cuando el operador decide | Navegador: aviso, "Actualizar ahora" y recarga sin SW en espera |
| D-19 | 2026-11-01 | Botón para reiniciar los datos de práctica; `403` con un negocio real | `tests/test_api.py`; navegador: 4 → 3 órdenes, S/ 485.50, cola local vacía |
| D-20 | 2026-11-01 | `ia/dataset.py` exporta solo lo útil y descarta borradores, respaldos y cifras sin respaldo | `tests/test_asistente.py`; registro de Staging: 0 ejemplos, sin valoraciones |
| — | 2026-11-01 | Escaneo de secretos con gitleaks sobre todo el historial en CI (parte de D-12) | `.github/workflows/ci.yml` |
| — | 2026-11-01 | Respaldo y restauración del archivo de datos (Fase 5) | `tests/test_respaldo.py`; navegador y `.exe`: copia y restauración, lo posterior desaparece y queda copia en `respaldos/` |
| — | 2026-11-01 | Nemotron inventaba montos | Verificador de cifras (ADR-042); `ia.evaluar` 19/19 con Bolt en la última corrida |
| — | 2026-11-01 | Navegación en teléfono y tablet: controles recortados y desbordes | Sin desborde a 375 y 768 px en todas las pantallas; sin `data-ai-id` faltantes ni duplicados |
| D-25 | 2026-11-07 | El mismo RUC registrado sin red en dos tablets queda como alias: nada se rechaza | `tests/test_compras.py`, migración 0005 |
| — | 2026-11-07 | Vitest 4.1.12 y `npm audit fix`: sin vulnerabilidades críticas ni altas en desarrollo (producción: 0); actions en Node 24 | `npm audit`; 63 tests de frontend |
| — | 2026-11-07 | Pantalla de Inventario: alta, conteo, merma, precio y mínimo, historial; offline | `modules/inventario/almacen.test.ts`; navegador: 10 → 8.5 → 8 kg, compra recibida +50 kg, conteo sin red entregado; sin desborde a 375 px |
| — | 2026-11-07 | `ia.evaluar` abortaba en la consola de Windows al imprimir una falla | `sys.stdout.reconfigure` en `main` |
| — | 2026-11-07 | Ventas elige productos del inventario: cantidad en su unidad, monto sugerido y stock descontado | `almacen.test.ts`; navegador: 2.5 kg a S/ 4.00 → S/ 10.00, stock 58 → 55.5 kg y de vuelta a 58 al quitarlo |
| — | 2026-11-08 | El Asistente abre la pantalla que se le pide y señala botones y partes de ella; la conversación queda al lado del formulario (ADR-047) | `tests/test_asistente.py`, `senalar.test.ts`, `navegacion.test.ts`; `ia.evaluar` 23–24/24; navegador a 1280, 887×347, 768 y 375 px: "Quiero registrar una compra" abre Compras, "¿Dónde está el botón…?" marca Nuevo pedido, el buscador conserva lo escrito al preguntar |
| — | 2026-11-08 | "¿Dónde veo a todos los que me deben?" llevaba a la Caja en vez de Fiados | Guía del Asistente; caso nuevo en `ia.evaluar` |
| — | 2026-11-08 | En una pantalla baja la ventana del Asistente escondía su cabecera y la conversación | Columna a todo el alto y caja de escribir en una fila; navegador a 887×347 px |
| — | 2026-11-08 | El Asistente llena órdenes de venta que el operador revisa y guarda; se le puede hablar; los productos que se nombran llevan a su inventario (ADR-049) | `tests/test_asistente.py` (orden llenada, precios del operador, líneas de control), `nombres.test.ts`, `dictado.test.ts`; `ia.evaluar` 28/29; navegador: "2 fideos anita a 4.80" → Orden 4 por S/ 9.60 y stock 30 → 28 |
| — | 2026-11-08 | Prueba del owner: "regístrala por mí" no contaba, "revisa la orden" sin orden, nombre de la clienta perdido, "ACCION: ventas" visible | Regla por raíz del verbo y mensaje anterior; texto corregido sin orden; `PARA:`; red final de líneas de control; navegador: orden "Bertha" con Arroz Costeño 1 kg a S/ 4.20 |
| — | 2026-11-08 | La demo no traía inventario | 7 productos sembrados con movimiento `stock_inicial` |
| D-27 | 2026-11-17 | Una sola fuente de color: `docs/06-diseno/` pasa a `docs/design-system/producto/` y los colores salen solo de `tokens.json` (ADR-050) | `estilos-aislados.test.ts` (tokens que existen); `ds-validar` 0 errores; build con los mismos colores de la PWA |
| D-29 | 2026-11-17 | Decisión del owner: el dictado sigue siendo el del navegador (Google o Microsoft) o el del teléfono; no se instala uno local | ADR-049; aviso de privacidad en un negocio real |
| — | 2026-11-17 | PR #2 fusionado en `main`; etiqueta `v0.1.0` publicada para construir el `.exe` (D-17); `.venv/` en Drive borrada con permiso del owner | `931e977`; flujo `Ejecutable Windows` |
| D-17 | 2026-11-17 | El `.exe` nuevo está publicado: release `v0.1.0` con `MiPuestito.exe` adjunto | Flujo `Ejecutable Windows` en verde; https://github.com/JoseFM2808/Mi-puestito/releases/tag/v0.1.0 |
| D-24 | 2026-11-17 | La caja empieza con efectivo y Yape, suma lo cobrado y resta los gastos; "Ya le pagué" pide el medio y lo descuenta (ADR-051) | `tests/test_caja.py` (13 casos); navegador: abrir con S/ 50 y S/ 20 → S/ 451.50 y S/ 104.00; gasto de S/ 5 → S/ 446.50; el Asistente lo dice |
| D-22 | 2026-11-17 | Costo de la última compra y ganancia por unidad, vencimientos con aviso en Inventario y en la Caja, búsqueda por código de barras | `test_compras.py`, `test_inventario.py`, `almacen.test.ts`; navegador: Leche "Costó S/ 3.60 · ganas S/ 0.60", "Vence el 20 nov.", Caja "2 productos vencen esta semana" |
| D-28 | 2026-11-17 | El Asistente llena pagos de fiado, gastos y mermas en sus pantallas; el operador los guarda | `tests/test_asistente.py`; `ia.evaluar` 32/32; navegador: "la señora Rosa me pagó 10 soles por Yape" → Fiados con S/ 10.00 y Yape marcado; al guardar, Yape de la caja S/ 84 → S/ 94 |
| — | 2026-11-17 | ¿Cómo me va? (Análisis, Fase 7): vendido, proveedores, gastos del puesto y de la casa, libre, día por día y ganancia por producto; el Asistente ya responde por la semana y el mes | `tests/test_analisis.py`, `analisis.test.ts`; `ia.evaluar` 33/33 ("Vendiste S/ 485.50 esta semana"); navegador |
| — | 2026-11-17 | "señora Rosa" viajaba con el nombre real al proveedor y el pago se llenaba a otra clienta | La seudonimización reconoce las formas del tratamiento; test con 5 maneras de escribirlo |
| — | 2026-11-17 | Todo abono entraba a la caja como efectivo | El pago de fiado pregunta efectivo o Yape |
| — | 2026-11-17 | Módulo Gastos (Fase 7): del puesto o de la casa, por medio de pago, offline | `almacen.test.ts`; navegador |
| D-10 | 2026-11-17 | El TestClient usa `httpx2`; el aviso de Starlette ahora es error | Control negativo: sin `httpx2` los tests no arrancan |
| — | 2026-11-17 | Asistente: "Ir a la Caja" se corrige hacia la pantalla del tema y un pedido de hacer algo sin acción abre la suya | `tests/test_asistente.py`; `ia.evaluar` 30/30 |

## 3. Resueltos en la auditoría inicial (2026-09-27, verificados en Staging)

| Hallazgo | Evidencia | Arreglo |
|---|---|---|
| `.exe` moría al arrancar: `ruta_base_datos()` sin proyecto | Test nuevo falló con `TypeError` antes del arreglo | `escritorio.py` informa `directorio_datos()` |
| `.exe` con **todos** los módulos degradados (`/api/salud` → `ok`) | Build local: `modulos_degradados: [asistente, auth, compras, dashboard, ventas]` | `collect_submodules` + `sys.path` en el spec → `[]` |
| Dashboard/Asistente degradados en Windows (falta `tzdata`) | `ZoneInfoNotFoundError: America/Lima` al correr pytest en Windows | `tzdata` en runtime + CI backend en Windows |
| Humo de CI nunca podía ver el puerto (proceso hijo) ni detectar degradación | Mismo fallo reproducido al probar localmente | Lee `puerto.txt` y exige `modulos_degradados == []` |
| `MI_PUESTITO_SECRETO=` vacío firmaba tokens con llave HMAC vacía (falsificables) | `os.environ.get(k, default)` devuelve `""` si k existe vacía; token forjado con `hmac.new(b'')` → `401` en Staging tras el arreglo | `_secreto_de_firma()` usa `or`; test de regresión |
| `.obsidian/workspace.json` versionado | `test_higiene_repo.py` lo detectó | `git rm --cached` + ignorado |

Resultado Staging: `pytest` 42/42 · `vitest` 14/14 · `npm run build` ok · `.exe` construido y probado (login demo/anita, 401 sin token, SPA en `/ventas`).

## 4. Estado de `.gitignore`

| Categoría | Patrones | Control automático |
|---|---|---|
| Secretos / entorno | `.env`, `.env.*`, `*.env`, `config/*`, `secrets/` (excepto `*.env.example`) | ✅ test |
| Llaves y certificados | `*.pem`, `*.key`, `*.dpapi`, `*.p12`, `*.pfx`, `*.crt`, `id_rsa*`, `id_ed25519*` | ✅ test + regex de contenido |
| Credenciales de la app | `usuarios.json` | ✅ test |
| Base de datos del vendedor | `*.db`, `*.db-wal`, `*.db-shm`, `*.db-journal`, `*.sqlite*`, `*.dump`, `backups/`, `respaldos/` | ✅ test |
| Datos de negocio | `data/raw/`, `data/processed/`, `data/vector_store/`, `*.csv`, `*.xlsx` | ✅ test (carpetas) |
| Actas y acuerdos internos | `docs/meetings/`, `docs/privado/`, `docs/acuerdos/`, `.ai-context/privado/`, `*.private.md`, `*-privado.md` | ✅ test |
| Logs | `*.log`, `logs/` | ✅ test |
| Registro de la IA (ADR-038) | `*.jsonl` | ✅ test |
| Herramientas locales | `.claude/settings.local.json`, `.obsidian/workspace*.json`, `.vscode/`, `.idea/` | ✅ test (las 2 primeras) |
| Build / dependencias | `node_modules/`, `frontend/dist/`, `backend/build/`, `backend/dist/`, cachés Python | — |
| SO / Google Drive | `.DS_Store`, `Thumbs.db`, `desktop.ini`, `*.gdoc`, `*.gsheet` | — |

Escaneo del historial completo (`git log --all -p`) el 2026-09-27: **sin** archivos sensibles ni patrones de llaves.

## 5. Reglas para `.ai-context/`

- ✅ Arquitectura, flujos, esquema, ADRs, deuda técnica.
- ❌ Actas de reunión, acuerdos comerciales, precios pactados con clientes, datos reales de ventas o clientes, PINs, llaves, URLs con credenciales.
- Lo privado del equipo va en `.ai-context/privado/` (ignorado por git).