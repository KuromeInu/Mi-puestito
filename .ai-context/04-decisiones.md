# 04 · Decisiones de arquitectura (ADR)

> Solo decisiones formales, técnicas o de negocio. Nada de conversaciones de aprendizaje.
> Las decisiones 1–27 (anteriores a este registro) viven en `docs/02-arquitectura/Decisiones-Tecnicas.md`.
> Las **Aceptadas** también se copian allí. Las **Propuestas** esperan aprobación antes de tocar código.

| ADR | Fecha | Estado | Decisión |
|---|---|---|---|
| 028 | 2026-09-27 | Aceptada | `tzdata` y `httpx` son dependencias de runtime |
| 029 | 2026-09-27 | Aceptada | El ejecutable empaqueta los módulos con `collect_submodules` y el humo exige `modulos_degradados == []` |
| 030 | 2026-09-27 | Aceptada | Higiene del repo público: `.gitignore` por categorías + test que lo hace cumplir + `.ai-context/` solo técnico |
| 031 | 2026-09-28 | Aceptada | Inventario como libro mayor de movimientos con incremento atómico |
| 032 | 2026-09-28 | Aceptada | Idempotencia por `uuid` del dispositivo en cada entidad + cola FIFO en IndexedDB |
| 033 | 2026-09-28 | Aceptada | Dinero como string decimal en el cable y céntimos enteros en el frontend |
| 034 | 2026-09-28 | Aceptada | Seudonimizar todo lo que sale hacia un proveedor de IA |
| 035 | 2026-09-28 | Aceptada | Dinero en céntimos enteros en la base de datos (tipos `Dinero` y `Cantidad`) |
| 036 | 2026-10-08 | Aceptada | Proveedor de IA genérico compatible con OpenAI y orden de modelos verificado con la llave del operador |
| 037 | 2026-10-08 | Aceptada | El Asistente sugiere acciones con una línea de texto de lista blanca; nunca las ejecuta |
| 038 | 2026-10-08 | Aceptada | Registro opt-in y seudonimizado de intercambios para entrenar un modelo propio |
| 039 | 2026-10-08 | Propuesta | Fine-tuning LoRA de un Gemma 4 pequeño para correr en el dispositivo |
| 040 | 2026-09-28 | Aceptada | Estilos aislados con CSS Modules y piezas base compartidas en `src/ui` |
| 041 | 2026-09-28 | Aceptada | Migraciones con Alembic, una base por proyecto |
| 042 | 2026-11-01 | Aceptada | Verificador de cifras en el servidor: un monto fuera del contexto descarta la respuesta |
| 043 | 2026-11-01 | Aceptada | Llave de IA guardada desde la pantalla, cifrada con DPAPI y solo desde el mismo equipo |
| 044 | 2026-11-01 | Aceptada | Respaldo con la API de SQLite; cada copia sabe de qué negocio es |
| 045 | 2026-11-01 | Aceptada | Recepción de compras inmutable; el stock sube solo con cantidad explícita |
| 046 | 2026-11-07 | Aceptada | Asistente en dos formas, apartado y ventana flotante, con una sola conversación |
| 047 | 2026-11-08 | Aceptada | El Asistente abre pantallas y señala partes de ellas cuando el operador lo pide; nunca llena datos |
| 048 | 2026-11-08 | Aceptada | Núcleo de marca en `docs/design-system/` con el estándar de Design System del workspace |
| 049 | 2026-11-08 | Aceptada | El Asistente llena órdenes de venta que el operador revisa y guarda; voz por dictado del navegador |
| 050 | 2026-11-17 | Aceptada | `docs/06-diseno/` pasa a `docs/design-system/producto/`; los colores salen solo de `tokens.json` |
| 051 | 2026-11-17 | Aceptada | Caja con saldo inicial en efectivo y en Yape; Gastos como módulo propio que recibe los pagos a proveedores |
| 052 | — | Reservada | Memoria del Asistente (D-26, en curso) |
| 053 | 2026-12-09 | Propuesta | Tres topologías según el hardware del vendedor: PC con el `.exe`, servidor en la red del puesto, nube |
| 054 | 2026-12-09 | Propuesta | Staging en la nube con Render free y solo la demo; Vercel descartado (su plan gratis no admite uso comercial) |
| 055 | 2026-12-09 | Propuesta | Base de datos de una nube futura: Neon, un esquema por negocio |
| 056 | 2026-12-09 | Aceptada | Piloto: laptop Linux cerrada como servidor del puesto y celular como caja |
| 057 | 2026-12-09 | Propuesta | Balanza e impresoras se manejan desde el backend, no desde el navegador |
| 058 | 2026-12-09 | Propuesta | Modo LAN explícito y siempre con HTTPS (certificado según ADR-067) |
| 059 | 2026-12-10 | Aceptada | Roles dueño, gestor y vendedor (escalonados) en el token, validados en el servidor. Implementada |
| 060 | 2026-12-10 | Aceptada | Puestos intercambiables (vende / almacena), estantes con código QR y traslados. Implementada |
| 061 | 2026-12-09 | Propuesta | Avisos: SSE en la red local, voz en el celular, push solo con internet |
| 062 | 2026-12-10 | Aceptada | Impresoras por fases: una XP-365B para tickets y etiquetas, luego una impresora de tickets dedicada |
| 063 | 2026-12-10 | Aceptada | Internet del puesto por 4G con chip en un router propio; opcional gracias a offline-first |
| 064 | 2026-12-10 | Aceptada | Dos puestos cercanos, una sola red y un solo servidor |
| 065 | 2026-12-10 | Propuesta | Pedidos de PedidosYa con preparación en el puesto (futuro) |
| 066 | 2026-12-10 | Aceptada | Dos zonas en la app: **Vender** (uso diario) y **Gestionar** (inventario, ingresos, salidas sin venta, traslados), según el rol. Implementada |
| 067 | 2026-12-10 | Propuesta | Certificado HTTPS de la red local: dominio propio + Let's Encrypt por DNS-01 + DNS en la laptop; mkcert solo para desarrollo |

---

## ADR-028 · `tzdata` y `httpx` como dependencias de runtime — Aceptada

- **Contexto**: Windows no trae la base de zonas IANA. `ZoneInfo("America/Lima")` fallaba al importar `fechas.py`, y el aislamiento de módulos lo ocultaba: Dashboard y Asistente quedaban degradados en Windows y `/api/salud` seguía diciendo `ok`. `httpx` estaba listado solo como dependencia de tests, pero `ia/nvidia.py` lo usa en producción.
- **Decisión**: ambos pasan al bloque de runtime de `requirements.txt`. El job de backend del CI corre también en `windows-latest`.
- **Implicaciones**: técnica: el fallo ya no puede volver sin romper CI. Negocio: la caja del día funciona en la PC del puesto (Windows), que es el entorno de producción real.

## ADR-029 · Empaquetado robusto del ejecutable — Aceptada

- **Contexto**: `main.py` carga módulos con `importlib`, y PyInstaller no los ve. La lista a mano en `MiPuestito.spec` se quedó sin `auth` ni `asistente`, así que el `.exe` arrancaba sin login. Además, `escritorio.py` llamaba `ruta_base_datos()` sin proyecto (TypeError antes de levantar el servidor). La prueba de humo del CI no detectaba nada de esto: buscaba el puerto por el PID del lanzador (en un ejecutable de un solo archivo lo abre un proceso hijo) y aceptaba `estado == "ok"` con módulos caídos.
- **Decisión**: `collect_submodules("modules")` y `collect_submodules("ia")` con `backend/` en `sys.path`. `escritorio.main()` informa la carpeta de datos. El humo lee `puerto.txt` y exige `modulos_degradados == []`. Hay un test de regresión: `test_el_arranque_informa_la_carpeta_de_datos_sin_romperse`.
- **Implicaciones**: un módulo nuevo entra al `.exe` sin editar el spec. Verificado en Staging: `.exe` construido localmente, `/api/salud` → `{"estado":"ok","modulos_degradados":[]}`, login demo/anita correcto, 401 sin token.

## ADR-030 · Higiene del repositorio público — Aceptada

- **Contexto**: el repo `JoseFM2808/Mi-puestito` es público. El `.gitignore` no cubría `.env`, llaves, `usuarios.json` (hash + sal de PIN, se crea en `backend/` en desarrollo), actas internas ni el estado personal de Obsidian (`.obsidian/workspace.json` estaba versionado).
- **Decisión**:
  1. `.gitignore` por categorías: secretos, llaves, credenciales de la app, BD, datos de negocio, actas/acuerdos, logs, herramientas locales.
  2. `backend/tests/test_higiene_repo.py` revisa `git ls-files` (rutas prohibidas + formas de llaves `nvapi-`, `sk-ant-`, `sk-`, `AKIA`, `ghp_`, `PRIVATE KEY`) y rompe CI.
  3. Plantilla `config/.env.example` sin valores (el código trata una variable vacía como ausente: `MI_PUESTITO_SECRETO=` vacío firmaba tokens con llave vacía); `config/.env.staging` y `config/.env.production` quedan ignorados.
  4. `.ai-context/` contiene **solo** arquitectura técnica. Lo privado va en `.ai-context/privado/` (ignorado).
- **Implicaciones**: negocio: cumple el deber de confidencialidad de la Ley 29733 sobre datos del vendedor. Técnica: ningún secreto nuevo puede llegar a `main` sin que falle un test.

## ADR-031 · Inventario como libro mayor de movimientos — Aceptada

- **Contexto**: la regla de sincronización era *last-write-wins*. Con LWW, dos dispositivos (o la cola offline) que
  descuentan stock sobre la misma fila **pierden descuentos**. El patrón leer→restar→escribir en Python también pierde
  actualizaciones entre peticiones concurrentes.
- **Decisión**: `movimientos_inventario` de solo inserción (`delta` ±, `UNIQUE(origen_tipo, origen_ref)`).
  `productos.stock_actual` es una caché que solo cambia `registrar_movimiento`, con `stock_actual = stock_actual + :delta`
  en la misma transacción. Una venta **nunca se rechaza** por stock negativo: se avisa el descuadre. Ventas avisa a
  Inventario por `eventos.py`; el suscriptor corre en un SAVEPOINT, así un fallo de Inventario no tumba la venta.
- **Consecuencias**: sincronización segura en cualquier orden; historial de por qué cambió el stock; el conteo físico es
  un ajuste. Verificado con 40 ventas en paralelo y control negativo (`tests/test_inventario.py`). LWW queda solo para
  datos maestros.

## ADR-032 · Idempotencia por uuid del dispositivo — Aceptada

- **Contexto**: las operaciones hechas sin red se reintentan; sin clave, un reintento tras un timeout duplica la venta.
  La propuesta inicial era una tabla `operaciones_aplicadas(dispositivo_id, id_operacion)`.
- **Decisión**: más simple y sin tabla extra. Cada entidad que crea la tablet (cliente, venta, item, abono, producto,
  ajuste) lleva un `uuid` generado en el dispositivo, único en su tabla: crear con un uuid existente devuelve la fila
  existente (`200`); cobrar o fiar algo ya cerrado devuelve el estado actual. El pago de un cobro reutiliza el uuid de la
  venta. En el frontend, `sincronizacion/cola.ts` guarda cada operación en IndexedDB antes de enviarla y la procesa FIFO.
- **Consecuencias**: "Cerrar orden" responde al instante; el servidor es la fuente de verdad sin doble conteo. Verificado
  en navegador con el servidor apagado, recarga de página y sesión vencida.

## ADR-033 · Contrato de dinero en JSON — Aceptada

- **Contexto**: Pydantic v2 serializa `Decimal` como string; el frontend tipaba `number` y usaba camelCase.
- **Decisión**: en el cable, string decimal (`"485.50"`) y snake_case. `frontend/src/api/contrato.ts` es la única
  frontera: convierte a céntimos enteros y camelCase. Las listas de campos se comparan con `openapi.json` (tests en ambos
  lados).
- **Consecuencias**: sin errores de redondeo en caja; un cambio de esquema que no se refleja del otro lado rompe un test.

## ADR-034 · Datos personales en el contexto de IA — Aceptada

- **Contexto**: el Asistente envía el resumen de caja a un tercero (NVIDIA NIM), con nombres de clientes y deudas
  (Ley 29733).
- **Decisión**: `ia/privacidad.py` cambia nombres por alias ("Cliente 1", "Proveedor A") en el resumen, la pregunta y el
  historial, y los restituye solo en la respuesta local. En negocios reales la UI lo explica en palabras simples.
- **Consecuencias**: el Asistente sigue siendo útil (las cifras viajan) sin transferir datos identificables.

## ADR-035 · Dinero en céntimos enteros en la base — Aceptada

- **Contexto**: decisión aplazada en el Plan de Trabajo "hasta Ventas real": SQLite guarda `NUMERIC` como coma flotante.
- **Decisión**: tipos `Dinero` (céntimos) y `Cantidad` (milésimas) en `database.py`: `INTEGER` en SQL, `Decimal` en
  Python. La migración 0002 convierte los datos existentes antes de cambiar el tipo.
- **Consecuencias**: sumas exactas también en `SUM()`. `SUM()` hereda el tipo y ya devuelve soles (se cubrió con test tras
  detectar una doble conversión).

## ADR-036 · Proveedor de IA genérico y modelos verificados — Aceptada

- **Contexto**: el código estaba escrito para NVIDIA y su lista de modelos por defecto ya no existía en el catálogo
  (verificado el 2026-10-08 con `GET /v1/models`): con una llave real, el Asistente habría fallado. Además, la meta es
  correr un modelo muy pequeño (familia Gemma 4) en el dispositivo.
- **Decisión**: `ia/compatible_openai.py` habla con cualquier API compatible con OpenAI (NVIDIA NIM, Ollama, llama.cpp,
  vLLM) con `httpx`; `ia/configuracion.py` elige proveedor, URL, llave y orden de modelos por variables de entorno.
  `python -m ia.verificar` prueba los candidatos con la llave del operador **usando el prompt real del Asistente** y
  guarda en `ia_modelos.json` (solo nombres y latencias): primero los que responden **bien** y en ≤ 600 caracteres, del
  más rápido al más lento; los que responden mal o devuelven su razonamiento no se usan. Los modelos de razonamiento
  llevan un ajuste por familia (`AJUSTES_POR_FAMILIA`: Nemotron `enable_thinking: false`, gpt-oss
  `reasoning_effort: low`) y `compatible_openai.py` descarta cualquier respuesta que sea un borrador.
- **Medición del 2026-10-08/10 con la llave del owner**: `nemotron-3.5-lightning-30b-a3b` 1.7 s ✅,
  `gpt-oss-20b` 2.1 s ✅; `gemma-4-31b-it` no respondió en 30 s. Sin ajustes, Nemotron devolvía su borrador en inglés
  cortado por `max_tokens`, y gpt-oss sumó mal (S/ 75 en vez de S/ 165) con el prompt corto: por eso la verificación
  exige la respuesta correcta y no solo velocidad.
- **Consecuencias**: pasar a un modelo local es cambiar `MI_PUESTITO_IA_PROVEEDOR=local` y el nombre del modelo. El
  catálogo puede cambiar sin tocar código. La llave solo vive en variables de entorno. Gemma 4 queda de respaldo hasta
  que responda a tiempo (sigue siendo la familia objetivo para el modelo local).
- **Actualización 2026-11-01**: la llave también puede guardarse desde la pantalla (ADR-043). El orden pasa a ser
  `nemotron-3.5-bolt-e4b`, `nemotron-3.5-lightning-30b-a3b`, `gemma-4-31b-it`: `ordenar` conserva la preferencia entre los
  que aciertan a tiempo, y `python -m ia.evaluar` decide esa preferencia con casos reales. Medición: Bolt 18/18 y 19/19 en
  sus mejores corridas, 17/18 en otras, mediana ~1,4 s; Lightning 16/18. `gpt-oss-20b` y `gemma-4-31b-it` no responden a
  tiempo hoy. Bolt da 404 intermitentes: los códigos transitorios se reintentan antes de pasar al siguiente modelo.

## ADR-037 · Acciones sugeridas por el Asistente — Aceptada

- **Contexto**: la Fase 6 pide que el Asistente guíe y navegue la UI, pero sin ejecutar nada por el operador.
- **Decisión**: el modelo termina con `ACCION: ir_a <pantalla>`; `ia/acciones.py` acepta solo `caja`, `ventas`, `fiados`
  (máximo 2) y el frontend los muestra como botones con texto completo. Se prefirió una línea de texto a *tool calling*:
  los modelos muy pequeños la siguen mejor y es trivial de enseñar con fine-tuning.
  Red de seguridad (2026-10-10): si el modelo no escribe la línea pero dice "ve a la pantalla fiados", igual se ofrece
  el botón; Nemotron olvidaba el formato y los modelos pequeños lo harán más.
- **Consecuencias**: el modelo no puede inducir acciones fuera de la lista; ampliar el catálogo es agregar entradas a
  `PANTALLAS` y al prompt.
- **Ampliada por ADR-047** (2026-11-08): además de sugerir, la app navega y señala sola cuando el operador lo pide.

## ADR-038 · Registro para entrenar un modelo propio — Aceptada

- **Contexto**: para que un Gemma pequeño en la tablet responda como el Asistente hacen falta ejemplos reales de uso.
- **Decisión**: `ia/registro.py` guarda, solo si `MI_PUESTITO_IA_REGISTRO` lo activa (`demo` = solo práctica; `todos`
  requiere consentimiento del vendedor), cada intercambio en formato chat (system/user/assistant) **ya seudonimizado**,
  más la valoración "Me sirvió" / "No me sirvió". Vive en la carpeta de datos (`*.jsonl`, ignorado y vigilado).
- **Consecuencias**: dataset listo para SFT sin datos personales. Staging lo activa en modo `demo`.

## ADR-039 · Fine-tuning de un Gemma 4 pequeño en el dispositivo — Propuesta

- **Contexto**: el puesto puede no tener red; el Asistente hoy la necesita.
- **Propuesta**: con el dataset de ADR-038 (filtrado por valoraciones positivas), entrenar un LoRA sobre la variante más
  pequeña de Gemma 4 disponible, cuantizarlo (GGUF de 4 bits) y servirlo con llama.cpp u Ollama mediante
  `MI_PUESTITO_IA_PROVEEDOR=local`. Evaluar contra un set fijo de preguntas (cifras exactas, uso correcto de `ACCION`,
  sin inventar) antes de reemplazar a la nube.
- **Pendiente de decidir**: tamaño mínimo aceptable en la tablet objetivo, licencia del modelo y dónde se entrena.

## ADR-040 · Estilos aislados con CSS Modules — Aceptada

- **Contexto**: la Fase 2 exigía decidir "CSS Modules o prefijo obligatorio": `Dashboard.css` declaraba `.card` y `.btn`
  globales y `Login.css` dependía de ellos.
- **Decisión**: CSS Modules en todos los módulos y piezas base compartidas (`Boton`, `Campo`, `Monto`, `Aviso`,
  `Tarjeta`) en `frontend/src/ui/`, con `aiId` obligatorio por tipo. Un test impide CSS global nuevo y colores escritos a
  mano.
- **Consecuencias**: un módulo ya no puede reestilar a otro; la regla "texto sobre íconos" y el tamaño táctil viven en un
  solo lugar.

## ADR-041 · Migraciones con Alembic, una base por proyecto — Aceptada

- **Contexto**: `create_all` no sirve cuando hay datos reales que preservar.
- **Decisión**: `backend/migraciones/` con un historial único para todos los módulos; `ejecutar.migrar()` corre al
  arrancar en cada base, marca en 0001 las bases creadas antes de Alembic y apaga las claves foráneas durante la
  migración (el modo batch de SQLite recrea tablas y, con FK activas, dispararía `ON DELETE CASCADE`).
- **Consecuencias**: verificado sobre la carpeta de datos del `.exe` anterior: migra sin perder items.

## ADR-042 · Verificador de cifras en el servidor — Aceptada

- **Fecha**: 2026-11-01.
- **Contexto**: en la evaluación con NVIDIA, Nemotron inventó montos ("S/ 130.00", "S/ 12.50") con las reglas del prompt ya
  puestas. En una caja, un monto falso hace más daño que no responder, y un modelo pequeño lo hará más.
- **Decisión**: `ia/cifras.py` compara cada monto de la respuesta con el contexto enviado y con lo dicho por el operador. Si
  no aparece, se prueba el siguiente modelo; si ninguno pasa, se responde un mensaje fijo con el botón a la Caja y el modelo
  queda como `verificador-de-cifras`. La aritmética solo se acepta con cifras que dijo el operador.
- **Consecuencias**: el modelo puede fallar sin que el operador vea una cifra falsa. Puede rechazar de más una suma correcta
  no prevista: ese es el lado seguro. Esas respuestas de respaldo no entran al dataset de fine-tuning.

## ADR-043 · Llave de IA guardada con DPAPI desde la pantalla — Aceptada

- **Fecha**: 2026-11-01.
- **Contexto**: un vendedor no sabe configurar variables de entorno, y sin llave no hay Asistente en el `.exe` (D-14). La llave
  es un secreto con costo asociado: no puede quedar en claro ni devolverse por la API.
- **Decisión**: el panel del Asistente la pide si falta, la prueba con un saludo al proveedor (solo 401/403 la rechaza; sin
  red se guarda igual) y `ia/llave_local.py` la cifra con DPAPI en `ia_llave.dpapi`, ligada a la cuenta de Windows. Solo en modo
  local, proveedor NVIDIA, Windows y **desde la misma computadora**: el PIN de demo es público y no debe permitir reemplazarla
  desde otro equipo. La variable de entorno sigue mandando. El esquema de entrada no valida con Pydantic para que un `422` no
  repita la llave en su respuesta; el frontend la envía directo, nunca por la cola offline.
- **Consecuencias**: copiar el archivo a otra PC o cuenta no sirve. Reinstalar Windows obliga a escribirla de nuevo. Otro
  programa corriendo con la misma cuenta de Windows podría descifrarla: es el límite conocido de DPAPI. Fuera de Windows se
  sigue usando la variable.

## ADR-044 · Respaldo con la API de SQLite y copias que saben de qué negocio son — Aceptada

- **Fecha**: 2026-11-01.
- **Contexto**: los datos del vendedor viven en un archivo de su computadora (Fase 5). Copiarlo a mano con WAL puede perder lo
  último, restaurar la copia equivocada borraría ventas reales, y un archivo recibido no es de confianza.
- **Decisión**: la copia sale de `Connection.backup` y lleva una tabla `respaldo_info` con el proyecto. Antes de tocar nada se
  revisa cabecera, `integrity_check`, tablas necesarias, ausencia de triggers y vistas, proyecto y revisión conocida. Lo actual
  se guarda en `respaldos/`; si falla la migración, se vuelve a ello. Las rutas viven en un módulo propio y solo con SQLite.
- **Consecuencias**: la práctica no puede pisar un negocio real. Una copia de una versión anterior se migra; una más nueva se
  rechaza. La copia va sin cifrar (D-23) y no incluye PIN, llave ni secreto: en otra PC hay PIN nuevos. `respaldos/` no se limpia
  sola, a propósito.

## ADR-045 · Recepción de compras inmutable y stock solo con cantidad explícita — Aceptada

- **Fecha**: 2026-11-01.
- **Contexto**: la recepción mueve stock y dinero, y la cola offline puede reenviarla. La cantidad del pedido es texto libre
  ("2 packs"), que no equivale a unidades de inventario.
- **Decisión**: un ítem confirmado no se reescribe: la misma confirmación es un no-op y otra distinta da `409`. El evento
  `compra.item_recibido` suma al stock solo si llega `cantidad_stock`, y la pantalla solo la pregunta si el producto existe en
  Inventario. Compras identifica el producto por nombre, único en el sistema, sin clave foránea entre módulos. Se agregan `uuid`
  a proveedores, órdenes e ítems (migración 0004) y la API deja de exponer sus ids enteros.
- **Consecuencias**: reenviar no duplica stock. Un error de recepción se corrige con un ajuste de Inventario, que aún no tiene
  pantalla (D-22). Compras sigue funcionando sin Inventario.
- **Actualización 2026-11-07**: un RUC repetido ya no da `409`. El uuid nuevo queda como alias del proveedor existente
  (`alias_proveedores`, migración 0005), así un pedido armado sin red en otra tablet se acepta al sincronizar (D-25).
  Inventario ya tiene pantalla: una recepción errónea se corrige con "Contar lo que hay".

## ADR-046 · Asistente como apartado y como ventana flotante — Aceptada

- **Fecha**: 2026-11-07.
- **Contexto**: el Asistente era un panel que empujaba el contenido hacia abajo y perdía la conversación al cerrarse. El
  owner pidió un apartado propio y, además, que pueda verse **mientras** el usuario trabaja: el Asistente guiará y, más
  adelante, hará cosas en la app, y el usuario debe poder observarlo.
- **Decisión**: dos formas que comparten `stores/conversacion.ts` (en memoria, por negocio). El **apartado** es una
  pantalla más (`#asistente`, opción del menú). La **ventana flotante** (`AsistenteFlotante`, botón de la barra) va sobre la
  pantalla actual y **no se cierra al navegar**: el estado vive en `stores/navegacion.ts` (`asistenteFlotante`, `anterior`).
  Las sugerencias de navegación (ADR-037) cambian la pantalla de atrás y la ventana sigue a la vista.
- **Consecuencias**: el futuro "llenado guiado" o las acciones del Asistente podrán ejecutarse con el usuario mirando, sin
  rediseñar la interfaz. La ventana tapa parte de la pantalla en el teléfono (hoja de 72 % del alto); se cierra o se amplía
  con un toque. Cualquier acción que el Asistente ejecute por su cuenta seguirá exigiendo una decisión formal nueva: hoy
  solo sugiere (ADR-037).

## ADR-047 · El Asistente abre pantallas y señala partes de ellas — Aceptada

- **Fecha**: 2026-11-08.
- **Contexto**: el owner pidió que, al decir "quiero registrar una compra", la app lleve a Compras y deje llenar los datos
  mientras se conversa con el Asistente, y que el Asistente pueda llevar a partes de la pantalla o resaltarlas. Hasta aquí
  solo sugería botones (ADR-037), la conversación desaparecía al navegar desde el apartado, y la ventana tapaba el
  formulario (en teléfono, el 72 % de la pantalla).
- **Decisión**:
  1. **Navegar y señalar, nunca escribir.** Nueva acción `ACCION: resaltar <apartado>`, con una lista blanca `APARTADOS` de
     `data-ai-id` reales (`ia/acciones.py`). La app trae esa parte a la vista y la marca 4 s (`senalar.ts`).
  2. **Quién decide hacerlo solo: una regla fija, no el modelo.** La primera acción es `automatica` si el mensaje del
     operador pide ir o hacer algo ("quiero", "llévame", "registrar", "anotar"…) o pregunta dónde está algo ("¿dónde…?",
     "¿qué botón toco?"). Una pregunta de cifras deja solo el botón, aunque el modelo agregue una acción.
  3. **La conversación siempre a la vista.** `llevarConAsistente` cambia de pantalla y deja el Asistente en ventana. En
     pantalla ancha la ventana es una columna junto a la pantalla; en teléfono y tablet, una hoja que se achica a su barra.
  4. El frontend envía `pantalla_actual` para que el Asistente hable de lo que el operador tiene delante.
- **Consecuencias**: se cumple la capacidad 3 de `docs/04-ia/AI-Companion.md` (navegar) y parte de la Fase 6 (leer la UI por
  `data-ai-id`). `ia.evaluar` pasa de 19 a 24 casos y vigila qué se abre solo. Quedan fuera, y exigirían otra decisión
  formal: llenar campos, tocar botones o guardar por el operador. Un `data-ai-id` renombrado rompe un test del backend
  (`test_todo_apartado_existe_en_el_frontend`) en vez de fallar en silencio.

## ADR-048 · Núcleo de marca en el estándar de Design System del workspace — Aceptada

- **Fecha**: 2026-11-08.
- **Contexto**: el owner adoptó un estándar de Design System para todos sus proyectos (alternativa C, ADR-008 de
  Estudio-Contenido): el núcleo de marca vive en cada proyecto, en `docs/design-system/`, y las aplicaciones por medio
  (social, video, web…) en el hub del Estudio. Mi Puestito tenía su sistema en `docs/06-diseno/` (bóveda Obsidian con
  `[[wikilinks]]`), que el estándar no admite, y el Estudio no tenía capa para el proyecto.
- **Decisión**:
  1. **Copia, no traslado.** `docs/design-system/` recibe el núcleo: `tokens/tokens.json` (W3C DTCG, roles comunes con
     alias a `--fondo`, `--primario`, `--deuda`…), `marca/01–07` con enlaces markdown normales, `README.md` y
     `CHANGELOG.md`. `docs/06-diseno/` queda como está: el frontend sigue importando su `tokens.css`.
  2. `ds-validar` comprueba en cada sync que los colores de `docs/06-diseno/tokens.css` sigan iguales a `tokens.json`.
  3. Mover `06-diseno/` a `docs/design-system/` espera la aprobación del owner (mover archivos la requiere).
- **Consecuencias**: colores sin cambios. El Estudio gana la capa `mi-puestito` (social, video y web, con Lexend). Hasta
  el traslado, un cambio de color va en los dos archivos (D-27).

## ADR-049 · El Asistente llena órdenes y el operador las guarda; voz por el navegador — Aceptada

- **Fecha**: 2026-11-08.
- **Contexto**: el owner pidió que, al decir "quiero registrar una orden de 2 fideos Anita a 4.80", el Asistente haga el
  registro; que se le pueda hablar; y que los productos que nombra lleven a su inventario. Hasta ADR-047 el Asistente
  solo navegaba y señalaba. El owner eligió entre dos opciones: (a) **llena y el operador confirma**, o (b) guarda directo
  con "Deshacer". Eligió (a). Para la voz eligió el **dictado del navegador** antes que NVIDIA en el servidor o un modelo
  local. En la prueba real (2026-11-08) el Asistente fue "demasiado literal": "regístrala por mí" no contaba como pedido,
  decía "revisa la orden" sin haberla llenado, y no tomaba el nombre de la clienta.
- **Decisión**:
  1. **Llenar, nunca guardar.** El modelo escribe `VENTA: <cantidad> x <producto> a <precio>` y `PARA: <nombre>`;
     `ia/borrador.py` lo convierte en `RespuestaSalida.borrador`. La app lo muestra en Ventas, editable, y solo
     «Guardar orden» crea la venta con las mismas acciones offline de siempre.
  2. **Reglas fijas, no del modelo:** hay orden llenada solo si el operador pidió registrar (este mensaje o el anterior);
     un precio que el operador no dijo se descarta y se propone el del inventario; nada de "revisa la orden" sin orden;
     ninguna línea de control llega a la pantalla. El verificador de cifras acepta el producto de dos cifras del operador.
  3. **Voz:** Web Speech API en `es-PE`. Chrome y Edge envían el audio a Google o Microsoft. Esa voz **no se puede
     seudonimizar**, así que en un negocio real se avisa debajo del botón. Donde no existe (Firefox), el botón no aparece.
  4. **Productos como enlaces:** `inventario/nombres.ts` reconoce nombres con plurales y tildes; el modelo recibe solo
     los nombres del inventario (sin stock ni precios), para escribirlos exactos.
- **Consecuencias**: se cumple en parte la capacidad 4 de `docs/04-ia/AI-Companion.md` (rellenar formularios), con el
  operador como único que guarda. Todo error del modelo queda a la vista antes de contar en caja. Solo órdenes de venta: llenar
  compras o pagos exigirá ampliar este ADR. La voz depende de un tercero y de internet; el dictado local (Whisper) queda
  como opción futura. La demo trae 7 productos para practicar. `ia.evaluar` pasa a 29 casos, con la conversación real
  del owner incluida.
- **Ampliación (2026-11-17, D-28)**: el mismo patrón llena un **pago de fiado**, un **gasto** o una **merma**
  (`ia/formularios.py`, `RespuestaSalida.formulario`), con las mismas reglas: solo si el operador lo pidió, montos solo
  suyos, listas cerradas, y nada se guarda hasta su botón. La seudonimización (ADR-034) reconoce las formas del tratamiento
  ("señora Rosa" = "Sra. Rosa").

## ADR-050 · Una sola fuente de color: el sistema de diseño entero en `docs/design-system/` — Aceptada

- **Fecha**: 2026-11-17.
- **Contexto**: ADR-048 copió el núcleo de marca a `docs/design-system/` sin mover `docs/06-diseno/`, porque mover archivos
  necesita la aprobación del owner. Quedaron dos fuentes de color (D-27): `tokens.css` del producto, que importaba el
  frontend, y `tokens.json` del estándar. `ds-validar` avisaba si se separaban, pero solo después de pasar. El owner aprobó
  el traslado el 2026-11-17.
- **Decisión**:
  1. `docs/06-diseno/` pasa con `git mv` a `docs/design-system/producto/`: `Design-System.md` (bóveda Obsidian; el validador
     solo revisa los `.md` de la raíz del núcleo y de `marca/`, así que sus wikilinks siguen sirviendo), `assets/` y
     `tokens.css`, que pasa a llamarse `tokens-producto.css`.
  2. Los colores de marca, la fuente y los radios **solo** están en `tokens/tokens.json`. El frontend importa, en este
     orden, `tokens/tokens.css` (generado por `py run.py ds-generar`, con los alias del producto) y
     `producto/tokens-producto.css` (espaciado, escala tipográfica, tamaños táctiles, tintes, sombra), que no define
     colores de marca.
  3. `vite.config.ts` lee los colores de la PWA del archivo generado siguiendo los alias (`--primario` → `--color-accion`
     → hex). Se quita `css_producto` de `tokens.json`: comparaba dos copias que ya no existen.
  4. Nuevo test `todo token que usa un CSS existe en el sistema de diseño`: falla si un CSS usa una variable que no
     está en ninguno de los dos archivos.
- **Consecuencias**: un cambio de color ya no puede quedar a medias; se hace en `tokens.json` y se regenera. La PWA
  sigue con los mismos colores (`#1E6E42`, `#FAF7F2`). `AGENTS.md`, `CLAUDE.md`, el README, los README de `ui` y de la
  barra, el subagente revisor y estas pestañas apuntan a la ruta nueva. Las menciones a `06-diseno/` que quedan son
  historia (ADR-048, el changelog).

## ADR-051 · Caja con saldo inicial y Gastos como módulo propio — Aceptada

- **Fecha**: 2026-11-17.
- **Contexto**: "Ya le pagué" cerraba el pedido sin descontar de la caja (D-24), y la caja solo sabía cuánto se vendió,
  no cuánto había. El owner decidió que la caja empieza siempre con un saldo en efectivo y otro en Yape. La Fase 7 pedía
  además un módulo de Gastos que separe el puesto de la casa (`Modulo-Gastos.md`).
- **Decisión**:
  1. Módulo **caja**: una apertura por día peruano (`aperturas_caja`) con efectivo y Yape iniciales; repetirla corrige.
     `GET /api/caja` calcula `en_caja = inicial + ingresos − egresos` por medio, leyendo `pagos` de Ventas y los totales
     de Gastos dentro de un `try` (si uno falla, se dice en `no_disponibles`).
  2. Módulo **gastos**: monto, medio, ámbito (puesto o casa) y categoría; idempotente por `uuid`; borrar corrige.
  3. **Pagar un pedido** pide el medio ("Ya le pagué en efectivo / con Yape"); Compras publica `compra.pagada` y Gastos lo
     anota una vez por pedido (`orden_compra_uuid` único). Sin medio (versión anterior) el pedido se cierra sin gasto.
  4. Todo offline-first por la misma cola; el dispositivo guarda la caja y los gastos del día (IndexedDB v4).
  5. El Asistente recibe `caja_abierta` y `en_caja`, y conoce la pantalla Gastos.
- **Consecuencias**: la caja dice cuánto hay de verdad en la gaveta y en el Yape; un egreso a proveedor ya no queda
  fuera. Análisis (Fase 7) podrá separar la rentabilidad del negocio de los gastos de la casa con estos datos. Ventas,
  Compras y Gastos siguen sin claves foráneas entre sí. Migración 0006. `ia.evaluar` 30/30 con el caso de gastos.

---

> ADR-053 a 067 nacen de la revisión de hardware, red y despliegue del 2026-12-09/10 con el owner. Las **Aceptadas**
> las pidió o aprobó el owner; las **Propuestas** esperan aprobación antes de tocar código. Ninguna tiene código todavía.

## ADR-053 · Topologías según el hardware del vendedor — Propuesta

- **Fecha**: 2026-12-09.
- **Contexto**: el público usa lo que tiene: una PC con Windows, un celular Android de gama baja o una laptop vieja.
- **Decisión**: tres topologías. **A**: PC Windows con `MiPuestito.exe` en `127.0.0.1` (hoy). **D**: un equipo del puesto
  hace de servidor en la red local con HTTPS y el celular es la caja (ADR-056, ADR-058). **B**: servidor en la nube, hoy
  solo para Staging (ADR-054).
- **Implicaciones**: el mismo código sirve las tres; cambia la configuración (`MI_PUESTITO_RED`, dirección de escucha).
  En D el celular necesita una sesión larga (D-31).

## ADR-054 · Staging en la nube con Render free y solo la demo — Propuesta

- **Fecha**: 2026-12-09 (Vercel revisado el 2026-12-10).
- **Contexto**: hace falta un Staging público para probar la PWA en celulares reales sin datos del negocio.
- **Decisión**: un servicio web gratuito de Render con el backend y el build del frontend en el mismo origen, solo con el
  proyecto demo (`MI_PUESTITO_SOLO_DEMO=1`) y el Asistente apagado o con límite. Se descarta **Vercel**: su plan Hobby
  es solo para uso personal no comercial, y separar el frontend del backend tampoco resuelve el certificado del puesto
  (ADR-067).
- **Implicaciones**: Render free se duerme tras 15 minutos sin uso y borra el disco al dormirse: `sesion.key` debe ir en
  una variable secreta y la base de la demo se vuelve a sembrar. Dockerfile y humo en CI (D-33 a D-35).

## ADR-055 · Base de datos de una nube futura: Neon, un esquema por negocio — Propuesta

- **Fecha**: 2026-12-09.
- **Decisión**: cuando exista sincronización con la nube, PostgreSQL en Neon con un esquema por negocio, para que la
  separación de datos sea la misma que hoy da un SQLite por proyecto.
- **Implicaciones**: no se usa hasta la fase de sincronización (D-32).

## ADR-056 · Piloto: laptop Linux cerrada como servidor del puesto, celular como caja — Aceptada (owner)

- **Fecha**: 2026-12-09.
- **Contexto**: el owner dedica a Linux una laptop (i3 de 10.ª generación, 12 GB, SSD). La vendedora solo quiere usar el
  celular.
- **Decisión**: la laptop queda cerrada en el puesto con el backend como servicio `systemd` (`HandleLidSwitch=ignore`),
  disco cifrado y respaldo automático cifrado. Balanza e impresora van por USB a la laptop. El celular abre la PWA por
  la red local.
- **Implicaciones**: cambia la regla de escuchar solo en `127.0.0.1` de [Distribucion-Escritorio](../docs/02-arquitectura/Distribucion-Escritorio.md):
  el modo LAN es explícito (ADR-058). Los datos sensibles viven en la laptop: cifrado y respaldo son P1 (D-51, Ley 29733).

## ADR-057 · Los periféricos se manejan desde el backend — Propuesta

- **Fecha**: 2026-12-09.
- **Contexto**: Web Serial en Android recién llega con Chrome 150 y Android 17, y no en todos los equipos.
- **Decisión**: módulo opcional `perifericos` en el backend. La balanza se lee con `pyserial` (nombre fijo `/dev/balanza`
  por regla `udev`) y solo se acepta un peso estable de los últimos 2 s, que llega al celular por SSE. Las impresoras
  reciben ESC/POS (tickets) o TSPL (etiquetas) directo por USB.
- **Implicaciones**: si falta la balanza o la impresora, el peso se escribe a mano y el ticket queda en "Reimprimir".
  El peso se sugiere y el operador lo confirma (patrón de ADR-049); el monto sigue calculado en el servidor (D-11).
- **Implementado en la rama `feat/equipos-conectados`** (2026-12-10, todavía no en `main`), con dos cambios sobre el
  plan:
  - El peso se pide cuando la vendedora toca «Usar el peso de la balanza» (`GET /api/perifericos/balanza/peso`), no por
    SSE. Es más simple, funciona sin canal abierto y la sugerencia se ve antes de confirmarla. El servidor espera hasta
    `espera_segundos` un peso estable; si la balanza se sigue moviendo, lo dice.
  - `perifericos.json` en la carpeta de datos dice qué hay y en qué puerto (`ninguna`, `simulada`/`archivo` para Staging,
    `serial`/`dispositivo` en el puesto). El nombre fijo `/dev/balanza` por regla `udev` queda para la instalación (D-48).

## ADR-058 · Modo LAN con HTTPS — Propuesta

- **Fecha**: 2026-12-09.
- **Contexto**: el service worker, la instalación de la PWA y la cámara (para leer QR) exigen un contexto seguro;
  `http://192.168.x.x` no lo es.
- **Decisión**: `MI_PUESTITO_RED=lan` hace que el servidor escuche en la red local, siempre con TLS. Sin certificado, no
  arranca en modo LAN. El certificado se obtiene según ADR-067.
- **Implicaciones**: hay que actualizar `Distribucion-Escritorio.md` (decisiones 24–26) cuando se implemente (D-40).
- **Implementado en la rama `feat/equipos-conectados`** (2026-12-11, todavía no en `main`):
  - Otro punto de entrada, `backend/servidor_puesto.py`; el ejecutable (`escritorio.py`) sigue en `127.0.0.1`.
  - `backend/red.py` valida antes de abrir el puerto: nombre (no una IP), certificado y llave presentes, llave sin
    permisos para otros (`chmod 600`), certificado vigente y que cubra el nombre. Si algo falla, sale con 78 y el
    servicio no reintenta en bucle.
  - Solo atiende al nombre del puesto y a `localhost` (`TrustedHostMiddleware`, contra DNS rebinding). Agrega HSTS de un
    año sin `includeSubDomains`, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer` y
    `Permissions-Policy` (cámara solo propia). Falta una CSP (D-70).
  - `/api/salud` cuenta `red: {modo, nombre, certificado_vence_en_dias, certificado_por_vencer}`.
  - Cierra por defecto (revisión del 2026-12-11): `main.py` valida al importar en modo LAN y un middleware responde
    `421` a todo lo que no llegue por HTTPS, aunque alguien levante `uvicorn main:app` a mano con `puesto.env`.
    `validar` también prueba que la llave sea la del certificado y convierte errores de archivo en un mensaje (78).
  - Las cuentas de práctica no imprimen en la red del puesto (`403`, D-72).

## ADR-059 · Roles: dueño, gestor y vendedor — Aceptada (owner)

- **Fecha**: 2026-12-09, renombrado el 2026-12-10 ("almacén" pasa a **gestor**, como lo llama el owner).
- **Contexto**: el owner pidió que las pérdidas lleguen a un solo usuario y que la gestión del inventario no aparezca a
  quien solo vende.
- **Decisión**: el rol va en `usuarios.json` y dentro del token firmado. Cada router valida el permiso en el servidor;
  la pantalla solo esconde lo que el servidor ya niega. Permisos por zona en ADR-066. A futuro, rol `preparador`
  (ADR-065).
- **Implicaciones**: cambia el formato del token (`proyecto:vence:HMAC` pasa a llevar usuario y rol): las sesiones
  abiertas se cierran una vez. El Asistente respeta el rol: no lee cifras ni abre pantallas que el rol no ve.
- **Implementado** (2026-12-10, migración 0009):
  - Token `proyecto:usuario:rol:vence:firma`. El rol se vuelve a leer de `usuarios.json` al verificar, así que un
    cambio de rol vale desde la siguiente acción. Un token con el formato anterior recibe 401 «la sesión cambió de
    formato».
  - Los roles son **escalonados**: vendedor < gestor < dueño. El gestor también puede vender y el dueño puede todo.
    Dependencias `exigir_rol`, `solo_gestor`, `solo_dueno` en `seguridad.py`.
  - Las cuentas sin `rol` son dueño, así los negocios que ya existen no pierden nada.
  - En la demo hay cuentas de práctica `demo-gestor` y `demo-vende`. En la demo las cuentas **no se pueden cambiar**
    (403): el PIN 0000 es público y, si no, cualquiera podría crear cuentas que salen en la pantalla de ingreso de todos
    o cambiarle el PIN a `demo`. Un negocio tiene como máximo 20 personas. `usuarios.json` se escribe en un archivo
    aparte y después reemplaza al anterior.
  - La cola sin red guarda quién anotó cada operación y la envía con la sesión de esa persona. Si en la tablet entró
    otra, la operación espera ("retenida") hasta que su autor vuelva a entrar. Los avisos guardados en el aparato
    también son por usuario.
  - Quien solo vende no recibe `costo_ultimo`.

## ADR-060 · Puestos intercambiables, estantes con código y traslados — Aceptada (owner)

- **Fecha**: 2026-12-10.
- **Contexto**: el negocio tiene dos puestos a menos de 20 m. Hoy uno vende y el otro almacena, pero pueden cambiar o
  hacer las dos cosas. Inventario no sabe a qué puesto pertenece cada estante ni registra traslados.
- **Decisión**:
  1. Tabla `ubicaciones` con dos niveles: **puesto** (interruptores `vende` y `almacena`, pueden estar los dos) y
     **estante** (hijo de un puesto). Solo el dueño cambia los interruptores.
  2. El QR lleva un código fijo que no depende del puesto ni de la red (`MP-UB-0007`); la etiqueta imprime un texto para
     personas (`P2-E03 · Arroces`).
  3. Cada movimiento de inventario y cada venta guardan su ubicación. El celular sabe su puesto porque escanea el QR del
     puesto al empezar el día.
  4. Un traslado son dos movimientos (`traslado_salida` en el origen y `traslado_entrada` en el destino) con el mismo
     `origen_ref`; respeta `uq_movimiento_origen`.
  5. Una venta nunca se bloquea por el stock del puesto: se guarda, el puesto puede quedar en negativo y se avisa al
     gestor y al dueño con el traslado sugerido.
  6. Reposición por listas es un módulo propio que publica eventos; Inventario los registra como traslados.
- **Implicaciones**: migración que asigna el puesto principal a todo lo anterior; el stock total
  (`productos.stock_actual`) no cambia. Cambiar los roles de un puesto no toca la historia.
- **Implementado** (2026-12-10, migración 0009), con dos ajustes:
  - **Punto 3**: el celular elige su puesto al empezar el día, tocándolo o escribiendo el código que está bajo el QR.
    Si el negocio tiene un solo puesto que vende, lo elige solo. Escanear el QR con la cámara queda en D-67.
  - **Punto 5**: el aviso de que falta stock en el puesto va al **gestor**. Como los roles son escalonados, el dueño
    también lo ve.
  - El traslado se registra en un solo paso, cuando ya se hizo. Los pasos enviado / recibido van con Reposición (punto
    6).

## ADR-061 · Avisos: SSE en la red local, voz en el celular, push solo con internet — Propuesta

- **Fecha**: 2026-12-09.
- **Decisión**: módulo `avisos` suscrito a `eventos.py`. Con la PWA abierta, el aviso llega por SSE en la red local con
  vibración y voz (`speechSynthesis`, es-PE). Con la PWA cerrada, Web Push, que necesita internet. Los avisos se filtran
  por rol y usuario en el servidor; las pérdidas solo le llegan al dueño.
- **Implicaciones**: sin internet, un aviso con la app cerrada se ve al abrirla.

## ADR-062 · Impresoras por fases — Aceptada (owner)

- **Fecha**: 2026-12-10.
- **Contexto**: el owner quiere equipos que no fallen, con presupuesto ajustado. Una impresora 2 en 1 obliga a cambiar el
  rollo y recalibrar, un error esperable para una usuaria sin experiencia técnica.
- **Decisión**: **Fase 1**: una Xprinter XP-365B para tickets (ESC/POS, sin cortador). Las etiquetas (TSPL) se imprimen
  por tandas, solo el dueño, con un asistente en la app que pide el cambio de rollo y al final imprime un ticket de
  prueba (D-55). **Fase 2**: una impresora de tickets dedicada con cortador (hoy, Epson TM-T20IV-L) y la XP-365B queda
  solo para etiquetas. `perifericos.json` dice qué impresora hace cada cosa. La tabla `impresiones` evita duplicados.
  El ticket dice "No es comprobante de pago" hasta confirmar la situación tributaria (D-50).
- **Implicaciones**: pasar de fase cambia la configuración, no el código.

## ADR-063 · Internet del puesto: 4G con chip en un router propio — Aceptada (owner, sujeta a la prueba D-53)

- **Fecha**: 2026-12-10.
- **Contexto**: el mercado no tiene Wi-Fi. Lo esencial funciona sin internet; internet solo suma el Asistente en la
  nube, los respaldos fuera del puesto y PedidosYa.
- **Decisión**: un router 4G propio (TP-Link TL-MR6400) con un chip de datos de un operador móvil (hoy Entel). La laptop
  va por cable con IP reservada. La fibra (WIN) se evalúa cuando llegue PedidosYa: fibra como principal y el 4G como
  respaldo automático en el mismo router (D-61).
- **Implicaciones**: el router es del negocio, así que cambiar de proveedor no cambia la red del puesto. Hay que cuidar
  el consumo de datos (D-54).

## ADR-064 · Dos puestos, una sola red y un solo servidor — Aceptada (owner)

- **Fecha**: 2026-12-10.
- **Decisión**: los dos puestos (a 20 m o menos) comparten la red del router y la laptop. Si la prueba D-53 muestra que el
  Wi-Fi no llega, se suma un punto de acceso en malla (por ejemplo, TP-Link Deco) o un cable UTP.
- **Implicaciones**: si cae internet, los dos puestos siguen trabajando. Si cae la red entre puestos, el segundo puesto
  espera. Puestos en otros mercados son la fase de sincronización en la nube (ADR-055).

## ADR-065 · PedidosYa con preparación en el puesto — Propuesta (futura)

- **Fecha**: 2026-12-10.
- **Contexto**: el owner quiere publicar el inventario en PedidosYa; una persona prepara el pedido y un repartidor lo
  recoge.
- **Decisión**: módulo propio `pedidos_externos`, independiente de Ventas: al entregar publica un evento y Ventas
  registra la venta con `canal = pedidosya`. Se publica el stock de los puestos que venden menos un colchón y se reserva
  al recibir el pedido. Preparación con lista por estante, QR y balanza para lo que va a granel. Rol `preparador`. Los
  webhooks llegan a un buzón en la nube que la laptop revisa.
- **Implicaciones**: exige internet confiable (D-61), RUC y probablemente comprobantes electrónicos (D-50), acceso de
  socio a la API o un conector de pago. Falta saber cómo PedidosYa vende por peso (D-60).

## ADR-066 · Dos zonas: Vender y Gestionar — Aceptada (owner)

- **Fecha**: 2026-12-10.
- **Contexto**: el owner pidió que los traslados y todo lo de inventario estén en un apartado distinto del que la
  vendedora usa a diario, y que aparezca según el rol. También pidió la lógica de ingresos por proveedor y salidas sin
  venta.
- **Decisión**:
  1. **Zona Vender** (todos los roles; son escalonados, ver ADR-059): Ventas, Fiados, Caja del día y Gastos (salen de la gaveta). Ve el stock del
     producto al vender, sin poder cambiarlo.
  2. **Zona Gestionar** (gestor y dueño), agrupada en una sola entrada del menú:
     - **Productos**: alta, precio, mínimo, vencimiento (lo que hoy es Inventario).
     - **Ingresos**: recibir compras de un proveedor ([Modulo-Compras](../docs/03-modulos/Modulo-Compras.md)) eligiendo
       el puesto o estante que recibe, e ingresos sin compra con causa: `bonificacion`, `devolucion_cliente`,
       `stock_inicial`.
     - **Salidas sin venta**: la merma de hoy pasa a llevar causa: `vencido`, `danado`, `regalado`, `consumo_casa`,
       `perdida`. Una pérdida avisa solo al dueño.
     - **Traslados** y **Conteos** por puesto o estante (ADR-060).
     - **Puestos y estantes**: alta, interruptores y etiquetas QR.
     - **Reposición** y **Compras** (pedidos a proveedores y "Ya le pagué").
  3. **Solo el dueño**: ¿Cómo me va? (Análisis), usuarios y roles, interruptores de los puestos, datos del negocio.
  4. La agrupación es de **navegación y permisos**: los módulos del backend siguen independientes (Compras avisa a
     Inventario por evento, como hoy). En el frontend, una zona `gestionar` muestra las pantallas de esos módulos según
     el rol.
- **Implicaciones**: `motivo` de `movimientos_inventario` suma `ingreso` y `traslado`, y la tabla suma `ubicacion_id` y
  `causa` (migración). El menú cambia para quien hoy ve todo: el dueño ve las dos zonas; la vendedora solo Vender. El
  Asistente ofrece pantallas según el rol (lista blanca de ADR-047 por rol).
- **Implementado** (2026-12-10), con estos cambios sobre el plan:
  - El menú tiene tres grupos con título:
    - **Vender**: Caja de hoy, Ventas, Fiados, Gastos y Avisos.
    - **Gestionar**: Productos, Compras, Ingresos, Salidas sin venta, Traslados, y Puestos y estantes.
    - **Del dueño**: Análisis y Usuarios.
  - No hay una sola entrada "Gestionar" que se despliega: con dos niveles, a una persona con poca práctica le costaría
    más encontrar las cosas.
  - **Conteos** está dentro de Productos («Contar lo que hay»), por puesto.
  - Compras sigue en su propia pantalla y elige qué puesto recibe con `destino_uuid`. Si no se indica, la recibe el
    primer puesto que almacena.
  - Reposición queda pendiente.
  - El Asistente filtra las pantallas que ofrece con `ROL_DE_PANTALLA` (`ia/acciones.py`). Si quien pide no puede hacer
    algo, le sugiere «Avisar al dueño».

## ADR-067 · Certificado HTTPS de la red local — Propuesta

- **Fecha**: 2026-12-10.
- **Contexto**: el modo LAN necesita HTTPS (ADR-058). Se revisaron tres caminos:
  - **CA propia (mkcert)** instalada en cada celular: no necesita internet, pero hay que instalarla en cada equipo, Android
    muestra un aviso de "red supervisada", y si se roba la llave de esa CA se puede suplantar cualquier sitio en esos
    celulares. Falta probar que Chrome Android registre el service worker con una CA del usuario.
  - **Alojar la PWA en la nube (Vercel, Cloudflare Pages)**: no resuelve nada. Una página pública que llama a la laptop
    necesita igual un certificado válido en la laptop (contenido mixto), dispara el permiso de Acceso a la Red Local de
    Chrome 142+, y la app dependería de la nube para instalarse. Además, Vercel Hobby no admite uso comercial.
  - **Dominio propio + Let's Encrypt por DNS-01**: certificado de confianza pública sin instalar nada en los celulares.
- **Decisión**:
  1. Un subdominio del negocio (por ejemplo, `puesto.<dominio>`) con certificado de Let's Encrypt emitido en la laptop
     por DNS-01 (ACME con la API del DNS). La llave privada nunca sale de la laptop.
  2. La laptop corre un DNS local (`dnsmasq`) que resuelve ese nombre a su IP; el router entrega la laptop como DNS por
     DHCP. Así funciona sin internet. El registro público apunta a la misma IP privada como respaldo.
  3. Renovación automática a dos tercios de la vida del certificado (Let's Encrypt baja de 90 a 64 días el 2027-02-10 y a
     45 días el 2028-02-16). Aviso al dueño si faltan 10 días y no renovó.
  4. mkcert queda para desarrollo y Staging local, y como respaldo de emergencia documentado.
- **Implicaciones**: el puesto necesita internet al menos para renovar (ADR-063). El token de la API del DNS es un
  secreto fuera del repo, limitado a esa zona (D-37). El celular debe tener "DNS privado" en automático. Costo: el
  dominio (≈ USD 10 al año). Los QR no llevan el nombre ni la IP, así que no se reimprimen (ADR-060).
- **Implementado en la rama `feat/equipos-conectados`** (2026-12-11), en `scripts/puesto/` con guía paso a paso:
  - `certificado.sh pedir | renovar` con **lego v4.35.2** (opciones verificadas en su código y con el binario):
    `--dns duckdns` (`DUCKDNS_TOKEN`) o `--dns cloudflare` (`CF_DNS_API_TOKEN`), `--dns.resolvers` públicos para no
    preguntarle al `dnsmasq` de la laptop, `renew --dynamic` (renueva con 1/3 de vida, sirve para 64 y 45 días) y un
    hook que instala `tls/puesto.crt` (644) y `puesto.key` (600) y reinicia el servicio. `PUESTO_ACME=staging` para
    practicar sin gastar los límites de Let's Encrypt.
  - DuckDNS se suma como opción **gratis** al dominio propio: su registro público también apunta a la IP privada.
  - `dnsmasq` con `host-record` (solo el nombre exacto: `_acme-challenge` sigue yendo afuera) y `bind-dynamic` (espera
    a que aparezca la IP al arrancar).
  - Timer diario con `Persistent=true`. Aviso al dueño en la barra superior con 10 días o menos, o si no se puede leer
    el certificado.
  - Probado en Staging: HTTPS real, nombre ajeno → 400, y en un Chrome con perfil de Pixel 7 la página es contexto
    seguro y el service worker queda activo. Falta probarlo con Let's Encrypt, el router y un celular reales (D-71).
