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
| 052 | 2026-12-05 | Aceptada | Memoria del Asistente y conversación guardada en el dispositivo |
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
| 068 | 2026-12-12 | Aceptada | Colores sin alias e íconos generados desde los tokens (reemplaza la parte de alias de ADR-050) |
| 071 | — | Reservado, no usado | Hueco intencional en la numeración; no asignar a ninguna decisión |
| 073 | 2026-12-12 | Aceptada (owner) | Dinero a prueba de errores (Orden 11): ajustes por proyecto, confirmación grande al cobrar, anulación de cobro sin borrado físico y Deshacer de 10 s global |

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

- **Contexto**: la regla de sincronización era *last-write-wins*. Con LWW, dos dispositivos (o la cola offline) que descuentan stock sobre la misma fila **pierden descuentos**. El patrón leer→restar→escribir en Python también pierde actualizaciones entre peticiones concurrentes.
- **Decisión**: `movimientos_inventario` de solo inserción (`delta` ±, `UNIQUE(origen_tipo, origen_ref)`). `productos.stock_actual` es una caché que solo cambia `registrar_movimiento`, con `stock_actual = stock_actual + :delta` en la misma transacción. Una venta **nunca se rechaza** por stock negativo: se avisa el descuadre. Ventas avisa a Inventario por `eventos.py`; el suscriptor corre en un SAVEPOINT, así un fallo de Inventario no tumba la venta.
- **Consecuencias**: sincronización segura en cualquier orden; historial de por qué cambió el stock; el conteo físico es un ajuste. Verificado con 40 ventas en paralelo y control negativo (`tests/test_inventario.py`). LWW queda solo para datos maestros.

## ADR-032 · Idempotencia por uuid del dispositivo — Aceptada

- **Contexto**: las operaciones hechas sin red se reintentan; sin clave, un reintento tras un timeout duplica la venta. La propuesta inicial era una tabla `operaciones_aplicadas(dispositivo_id, id_operacion)`.
- **Decisión**: más simple y sin tabla extra. Cada entidad que crea la tablet (cliente, venta, item, abono, producto, ajuste) lleva un `uuid` generado en el dispositivo, único en su tabla: crear con un uuid existente devuelve la fila existente (`200`); cobrar o fiar algo ya cerrado devuelve el estado actual. El pago de un cobro reutiliza el uuid de la venta. En el frontend, `sincronizacion/cola.ts` guarda cada operación en IndexedDB antes de enviarla y la procesa FIFO.
- **Consecuencias**: "Cerrar orden" responde al instante; el servidor es la fuente de verdad sin doble conteo. Verificado en navegador con el servidor apagado, recarga de página y sesión vencida.

## ADR-033 · Contrato de dinero en JSON — Aceptada

- **Contexto**: Pydantic v2 serializa `Decimal` como string; el frontend tipaba `number` y usaba camelCase.
- **Decisión**: en el cable, string decimal (`"485.50"`) y snake_case. `frontend/src/api/contrato.ts` es la única frontera: convierte a céntimos enteros y camelCase. Las listas de campos se comparan con `openapi.json` (tests en ambos lados).
- **Consecuencias**: sin errores de redondeo en caja; un cambio de esquema que no se refleja del otro lado rompe un test.

## ADR-034 · Datos personales en el contexto de IA — Aceptada

- **Contexto**: el Asistente envía el resumen de caja a un tercero (NVIDIA NIM), con nombres de clientes y deudas (Ley 29733).
- **Decisión**: `ia/privacidad.py` cambia nombres por alias ("Cliente 1", "Proveedor A") en el resumen, la pregunta y el historial, y los restituye solo en la respuesta local. En negocios reales la UI lo explica en palabras simples.
- **Consecuencias**: el Asistente sigue siendo útil (las cifras viajan) sin transferir datos identificables.

## ADR-035 · Dinero en céntimos enteros en la base — Aceptada

- **Contexto**: decisión aplazada en el Plan de Trabajo "hasta Ventas real": SQLite guarda `NUMERIC` como coma flotante.
- **Decisión**: tipos `Dinero` (céntimos) y `Cantidad` (milésimas) en `database.py`: `INTEGER` en SQL, `Decimal` en Python. La migración 0002 convierte los datos existentes antes de cambiar el tipo.
- **Consecuencias**: sumas exactas también en `SUM()`. `SUM()` hereda el tipo y ya devuelve soles (se cubrió con test tras detectar una doble conversión).

## ADR-036 · Proveedor de IA genérico y modelos verificados — Aceptada

- **Contexto**: el código estaba escrito para NVIDIA y su lista de modelos por defecto ya no existía en el catálogo (verificado el 2026-10-08 con `GET /v1/models`): con una llave real, el Asistente habría fallado. Además, la meta es correr un modelo muy pequeño (familia Gemma 4) en el dispositivo.
- **Decisión**: `ia/compatible_openai.py` habla con cualquier API compatible con OpenAI (NVIDIA NIM, Ollama, llama.cpp, vLLM) con `httpx`; `ia/configuracion.py` elige proveedor, URL, llave y orden de modelos por variables de entorno. `python -m ia.verificar` prueba los candidatos con la llave del operador **usando el prompt real del Asistente** y guarda en `ia_modelos.json` (solo nombres y latencias): primero los que responden **bien** y en ≤ 600 caracteres, del más rápido al más lento; los que responden mal o devuelven su razonamiento no se usan. Los modelos de razonamiento llevan un ajuste por familia (`AJUSTES_POR_FAMILIA`: Nemotron `enable_thinking: false`, gpt-oss `reasoning_effort: low`) y `compatible_openai.py` descarta cualquier respuesta que sea un borrador.
- **Medición del 2026-10-08/10 con la llave del owner**: `nemotron-3.5-lightning-30b-a3b` 1.7 s ✅, `gpt-oss-20b` 2.1 s ✅; `gemma-4-31b-it` no respondió en 30 s. Sin ajustes, Nemotron devolvía su borrador en inglés cortado por `max_tokens`, y gpt-oss sumó mal (S/ 75 en vez de S/ 165) con el prompt corto: por eso la verificación exige la respuesta correcta y no solo velocidad.
- **Consecuencias**: pasar a un modelo local es cambiar `MI_PUESTITO_IA_PROVEEDOR=local` y el nombre del modelo. El catálogo puede cambiar sin tocar código. La llave solo vive en variables de entorno. Gemma 4 queda de respaldo hasta que responda a tiempo (sigue siendo la familia objetivo para el modelo local).
- **Actualización 2026-11-01**: la llave también puede guardarse desde la pantalla (ADR-043). El orden pasa a ser `nemotron-3.5-bolt-e4b`, `nemotron-3.5-lightning-30b-a3b`, `gemma-4-31b-it`: `ordenar` conserva la preferencia entre los que aciertan a tiempo, y `python -m ia.evaluar` decide esa preferencia con casos reales. Medición: Bolt 18/18 y 19/19 en sus mejores corridas, 17/18 en otras, mediana ~1,4 s; Lightning 16/18. `gpt-oss-20b` y `gemma-4-31b-it` no responden a tiempo hoy. Bolt da 404 intermitentes: los códigos transitorios se reintentan antes de pasar al siguiente modelo.

## ADR-037 · Acciones sugeridas por el Asistente — Aceptada

- **Contexto**: la Fase 6 pide que el Asistente guíe y navegue la UI, pero sin ejecutar nada por el operador.
- **Decisión**: el modelo termina con `ACCION: ir_a <pantalla>`; `ia/acciones.py` acepta solo `caja`, `ventas`, `fiados` (máximo 2) y el frontend los muestra como botones con texto completo. Se prefirió una línea de texto a *tool calling*: los modelos muy pequeños la siguen mejor y es trivial de enseñar con fine-tuning. Red de seguridad (2026-10-10): si el modelo no escribe la línea pero dice "ve a la pantalla fiados", igual se ofrece el botón; Nemotron olvidaba el formato y los modelos pequeños lo harán más.
- **Consecuencias**: el modelo no puede inducir acciones fuera de la lista; ampliar el catálogo es agregar entradas a `PANTALLAS` y al prompt.
- **Ampliada por ADR-047** (2026-11-08): además de sugerir, la app navega y señala sola cuando el operador lo pide.

## ADR-038 · Registro para entrenar un modelo propio — Aceptada

- **Contexto**: para que un Gemma pequeño en la tablet responda como el Asistente hacen falta ejemplos reales de uso.
- **Decisión**: `ia/registro.py` guarda, solo si `MI_PUESTITO_IA_REGISTRO` lo activa (`demo` = solo práctica; `todos` requiere consentimiento del vendedor), cada intercambio en formato chat (system/user/assistant) **ya seudonimizado**, más la valoración "Me sirvió" / "No me sirvió". Vive en la carpeta de datos (`*.jsonl`, ignorado y vigilado).
- **Consecuencias**: dataset listo para SFT sin datos personales. Staging lo activa en modo `demo`.

## ADR-039 · Fine-tuning de un Gemma 4 pequeño en el dispositivo — Propuesta

- **Contexto**: el puesto puede no tener red; el Asistente hoy la necesita.
- **Propuesta**: con el dataset de ADR-038 (filtrado por valoraciones positivas), entrenar un LoRA sobre la variante más pequeña de Gemma 4 disponible, cuantizarlo (GGUF de 4 bits) y servirlo con llama.cpp u Ollama mediante `MI_PUESTITO_IA_PROVEEDOR=local`. Evaluar contra un set fijo de preguntas (cifras exactas, uso correcto de `ACCION`, sin inventar) antes de reemplazar a la nube.
- **Pendiente de decidir**: tamaño mínimo aceptable en la tablet objetivo, licencia del modelo y dónde se entrena.

## ADR-040 · Estilos aislados con CSS Modules — Aceptada

- **Contexto**: la Fase 2 exigía decidir "CSS Modules o prefijo obligatorio": `Dashboard.css` declaraba `.card` y `.btn` globales y `Login.css` dependía de ellos.
- **Decisión**: CSS Modules en todos los módulos y piezas base compartidas (`Boton`, `Campo`, `Monto`, `Aviso`, `Tarjeta`) en `frontend/src/ui/`, con `aiId` obligatorio por tipo. Un test impide CSS global nuevo y colores escritos a mano.
- **Consecuencias**: un módulo ya no puede reestilar a otro; la regla "texto sobre íconos" y el tamaño táctil viven en un solo lugar.

## ADR-041 · Migraciones con Alembic, una base por proyecto — Aceptada

- **Contexto**: `create_all` no sirve cuando hay datos reales que preservar.
- **Decisión**: `backend/migraciones/` con un historial único para todos los módulos; `ejecutar.migrar()` corre al arrancar en cada base, marca en 0001 las bases creadas antes de Alembic y apaga las claves foráneas durante la migración (el modo batch de SQLite recrea tablas y, con FK activas, dispararía `ON DELETE CASCADE`).
- **Consecuencias**: verificado sobre la carpeta de datos del `.exe` anterior: migra sin perder items.

## ADR-042 · Verificador de cifras en el servidor — Aceptada

- **Fecha**: 2026-11-01.
- **Contexto**: en la evaluación con NVIDIA, Nemotron inventó montos ("S/ 130.00", "S/ 12.50") con las reglas del prompt ya puestas. En una caja, un monto falso hace más daño que no responder, y un modelo pequeño lo hará más.
- **Decisión**: `ia/cifras.py` compara cada monto de la respuesta con el contexto enviado y con lo dicho por el operador. Si no aparece, se prueba el siguiente modelo; si ninguno pasa, se responde un mensaje fijo con el botón a la Caja y el modelo queda como `verificador-de-cifras`. La aritmética solo se acepta con cifras que dijo el operador.
- **Consecuencias**: el modelo puede fallar sin que el operador vea una cifra falsa. Puede rechazar de más una suma correcta no prevista: ese es el lado seguro. Esas respuestas de respaldo no entran al dataset de fine-tuning.

## ADR-043 · Llave de IA guardada con DPAPI desde la pantalla — Aceptada

- **Fecha**: 2026-11-01.
- **Contexto**: un vendedor no sabe configurar variables de entorno, y sin llave no hay Asistente en el `.exe` (D-14). La llave es un secreto con costo asociado: no puede quedar en claro ni devolverse por la API.
- **Decisión**: el panel del Asistente la pide si falta, la prueba con un saludo al proveedor (solo 401/403 la rechaza; sin red se guarda igual) y `ia/llave_local.py` la cifra con DPAPI en `ia_llave.dpapi`, ligada a la cuenta de Windows. Solo en modo local, proveedor NVIDIA, Windows y **desde la misma computadora**: el PIN de demo es público y no debe permitir reemplazarla desde otro equipo. La variable de entorno sigue mandando. El esquema de entrada no valida con Pydantic para que un `422` no repita la llave en su respuesta; el frontend la envía directo, nunca por la cola offline.
- **Consecuencias**: copiar el archivo a otra PC o cuenta no sirve. Reinstalar Windows obliga a escribirla de nuevo. Otro programa corriendo con la misma cuenta de Windows podría descifrarla: es el límite conocido de DPAPI. Fuera de Windows se sigue usando la variable.

## ADR-044 · Respaldo con la API de SQLite y copias que saben de qué negocio son — Aceptada

- **Fecha**: 2026-11-01.
- **Contexto**: los datos del vendedor viven en un archivo de su computadora (Fase 5). Copiarlo a mano con WAL puede perder lo último, restaurar la copia equivocada borraría ventas reales, y un archivo recibido no es de confianza.
- **Decisión**: la copia sale de `Connection.backup` y lleva una tabla `respaldo_info` con el proyecto. Antes de tocar nada se revisa cabecera, `integrity_check`, tablas necesarias, ausencia de triggers y vistas, proyecto y revisión conocida. Lo actual se guarda en `respaldos/`; si falla la migración, se vuelve a ello. Las rutas viven en un módulo propio y solo con SQLite.
- **Consecuencias**: la práctica no puede pisar un negocio real. Una copia de una versión anterior se migra; una más nueva se rechaza. La copia va sin cifrar (D-23) y no incluye PIN, llave ni secreto: en otra PC hay PIN nuevos. `respaldos/` no se limpia sola, a propósito.

## ADR-045 · Recepción de compras inmutable y stock solo con cantidad explícita — Aceptada

- **Fecha**: 2026-11-01.
- **Contexto**: la recepción mueve stock y dinero, y la cola offline puede reenviarla. La cantidad del pedido es texto libre ("2 packs"), que no equivale a unidades de inventario.
- **Decisión**: un ítem confirmado no se reescribe: la misma confirmación es un no-op y otra distinta da `409`. El evento `compra.item_recibido` suma al stock solo si llega `cantidad_stock`, y la pantalla solo la pregunta si el producto existe en Inventario. Compras identifica el producto por nombre, único en el sistema, sin clave foránea entre módulos. Se agregan `uuid` a proveedores, órdenes e ítems (migración 0004) y la API deja de exponer sus ids enteros.
- **Consecuencias**: reenviar no duplica stock. Un error de recepción se corrige con un ajuste de Inventario, que aún no tiene pantalla (D-22). Compras sigue funcionando sin Inventario.
- **Actualización 2026-11-07**: un RUC repetido ya no da `409`. El uuid nuevo queda como alias del proveedor existente (`alias_proveedores`, migración 0005), así un pedido armado sin red en otra tablet se acepta al sincronizar (D-25). Inventario ya tiene pantalla: una recepción errónea se corrige con "Contar lo que hay".

## ADR-046 · Asistente como apartado y como ventana flotante — Aceptada

- **Fecha**: 2026-11-07.
- **Contexto**: el Asistente era un panel que empujaba el contenido hacia abajo y perdía la conversación al cerrarse. El owner pidió un apartado propio y, además, que pueda verse **mientras** el usuario trabaja: el Asistente guiará y, más adelante, hará cosas en la app, y el usuario debe poder observarlo.
- **Decisión**: dos formas que comparten `stores/conversacion.ts` (en memoria, por negocio). El **apartado** es una pantalla más (`#asistente`, opción del menú). La **ventana flotante** (`AsistenteFlotante`, botón de la barra) va sobre la pantalla actual y **no se cierra al navegar**: el estado vive en `stores/navegacion.ts` (`asistenteFlotante`, `anterior`). Las sugerencias de navegación (ADR-037) cambian la pantalla de atrás y la ventana sigue a la vista.
- **Consecuencias**: el futuro "llenado guiado" o las acciones del Asistente podrán ejecutarse con el usuario mirando, sin rediseñar la interfaz. La ventana tapa parte de la pantalla en el teléfono (hoja de 72 % del alto); se cierra o se amplía con un toque. Cualquier acción que el Asistente ejecute por su cuenta seguirá exigiendo una decisión formal nueva: hoy solo sugiere (ADR-037).

## ADR-047 · El Asistente abre pantallas y señala partes de ellas — Aceptada

- **Fecha**: 2026-11-08.
- **Contexto**: el owner pidió que, al decir "quiero registrar una compra", la app lleve a Compras y deje llenar los datos mientras se conversa con el Asistente, y que el Asistente pueda llevar a partes de la pantalla o resaltarlas. Hasta aquí solo sugería botones (ADR-037), la conversación desaparecía al navegar desde el apartado, y la ventana tapaba el formulario (en teléfono, el 72 % de la pantalla).
- **Decisión**:
  1. **Navegar y señalar, nunca escribir.** Nueva acción `ACCION: resaltar <apartado>`, con una lista blanca `APARTADOS` de `data-ai-id` reales (`ia/acciones.py`). La app trae esa parte a la vista y la marca 4 s (`senalar.ts`).
  2. **Quién decide hacerlo solo: una regla fija, no el modelo.** La primera acción es `automatica` si el mensaje del operador pide ir o hacer algo ("quiero", "llévame", "registrar", "anotar"…) o pregunta dónde está algo ("¿dónde…?", "¿qué botón toco?"). Una pregunta de cifras deja solo el botón, aunque el modelo agregue una acción.
  3. **La conversación siempre a la vista.** `llevarConAsistente` cambia de pantalla y deja el Asistente en ventana. En pantalla ancha la ventana es una columna junto a la pantalla; en teléfono y tablet, una hoja que se achica a su barra.
  4. El frontend envía `pantalla_actual` para que el Asistente hable de lo que el operador tiene delante.
- **Consecuencias**: se cumple la capacidad 3 de `docs/04-ia/AI-Companion.md` (navegar) y parte de la Fase 6 (leer la UI por `data-ai-id`). `ia.evaluar` pasa de 19 a 24 casos y vigila qué se abre solo. Quedan fuera, y exigirían otra decisión formal: llenar campos, tocar botones o guardar por el operador. Un `data-ai-id` renombrado rompe un test del backend (`test_todo_apartado_existe_en_el_frontend`) en vez de fallar en silencio.

## ADR-048 · Núcleo de marca en el estándar de Design System del workspace — Aceptada

- **Fecha**: 2026-11-08.
- **Contexto**: el owner adoptó un estándar de Design System para todos sus proyectos (alternativa C, ADR-008 de Estudio-Contenido): el núcleo de marca vive en cada proyecto, en `docs/design-system/`, y las aplicaciones por medio (social, video, web…) en el hub del Estudio. Mi Puestito tenía su sistema en `docs/06-diseno/` (bóveda Obsidian con `[[wikilinks]]`), que el estándar no admite, y el Estudio no tenía capa para el proyecto.
- **Decisión**:
  1. **Copia, no traslado.** `docs/design-system/` recibe el núcleo: `tokens/tokens.json` (W3C DTCG, roles comunes con alias a `--fondo`, `--primario`, `--deuda`…), `marca/01–07` con enlaces markdown normales, `README.md` y `CHANGELOG.md`. `docs/06-diseno/` queda como está: el frontend sigue importando su `tokens.css`.
  2. `ds-validar` comprueba en cada sync que los colores de `docs/06-diseno/tokens.css` sigan iguales a `tokens.json`.
  3. Mover `06-diseno/` a `docs/design-system/` espera la aprobación del owner (mover archivos la requiere).
- **Consecuencias**: colores sin cambios. El Estudio gana la capa `mi-puestito` (social, video y web, con Lexend). Hasta el traslado, un cambio de color va en los dos archivos (D-27).

## ADR-049 · El Asistente llena órdenes y el operador las guarda; voz por el navegador — Aceptada

- **Fecha**: 2026-11-08.
- **Contexto**: el owner pidió que, al decir "quiero registrar una orden de 2 fideos Anita a 4.80", el Asistente haga el registro; que se le pueda hablar; y que los productos que nombra lleven a su inventario. Hasta ADR-047 el Asistente solo navegaba y señalaba. El owner eligió entre dos opciones: (a) **llena y el operador confirma**, o (b) guarda directo con "Deshacer". Eligió (a). Para la voz eligió el **dictado del navegador** antes que NVIDIA en el servidor o un modelo local. En la prueba real (2026-11-08) el Asistente fue "demasiado literal": "regístrala por mí" no contaba como pedido, decía "revisa la orden" sin haberla llenada, y no tomaba el nombre de la clienta.
- **Decisión**:
  1. **Llenar, nunca guardar.** El modelo escribe `VENTA: <cantidad> x <producto> a <precio>` y `PARA: <nombre>`; `ia/borrador.py` lo convierte en `RespuestaSalida.borrador`. La app lo muestra en Ventas, editable, y solo «Guardar orden» crea la venta con las mismas acciones offline de siempre.
  2. **Reglas fijas, no del modelo:** hay orden llenada solo si el operador pidió registrar (este mensaje o el anterior); un precio que el operador no dijo se descarta y se propone el del inventario; nada de "revisa la orden" sin orden; ninguna línea de control llega a la pantalla. El verificador de cifras acepta el producto de dos cifras del operador.
  3. **Voz:** Web Speech API en `es-PE`. Chrome y Edge envían el audio a Google o Microsoft. Esa voz **no se puede seudonimizar**, así que en un negocio real se avisa debajo del botón. Donde no existe (Firefox), el botón no aparece.
  4. **Productos como enlaces:** `inventario/nombres.ts` reconoce nombres con plurales y tildes; el modelo recibe solo los nombres del inventario (sin stock ni precios), para escribirlos exactos.
- **Consecuencias**: se cumple en parte la capacidad 4 de `docs/04-ia/AI-Companion.md` (rellenar formularios), con el operador como único que guarda. Todo error del modelo queda a la vista antes de contar en caja. Solo órdenes de venta: llenar compras o pagos exigirá ampliar este ADR. La voz depende de un tercero y de internet; el dictado local (Whisper) queda como opción futura. La demo trae 7 productos para practicar. `ia.evaluar` pasa a 29 casos, con la conversación real del owner incluida.
- **Ampliación (2026-11-17, D-28)**: el mismo patrón llena un **pago de fiado**, un **gasto** o una **merma** (`ia/formularios.py`, `RespuestaSalida.formulario`), con las mismas reglas: solo si el operador lo pidió, montos solo suyos, listas cerradas, y nada se guarda hasta su botón. La seudonimización (ADR-034) reconoce las formas del tratamiento ("señora Rosa" = "Sra. Rosa").

## ADR-050 · Una sola fuente de color: el sistema de diseño entero en `docs/design-system/` — Aceptada

- **Fecha**: 2026-11-17.
- **Contexto**: ADR-048 copió el núcleo de marca a `docs/design-system/` sin mover `docs/06-diseno/`, porque mover archivos necesita la aprobación del owner. Quedaron dos fuentes de color (D-27): `tokens.css` del producto, que importaba el frontend, y `tokens.json` del estándar. `ds-validar` avisaba si se separaban, pero solo después de pasar. El owner aprobó el traslado el 2026-11-17.
- **Decisión**:
  1. `docs/06-diseno/` pasa con `git mv` a `docs/design-system/producto/`: `Design-System.md` (bóveda Obsidian; el validador solo revisa los `.md` de la raíz del núcleo y de `marca/`, así que sus wikilinks siguen sirviendo), `assets/` y `tokens.css`, que pasa a llamarse `tokens-producto.css`.
  2. Los colores de marca, la fuente y los radios **solo** están en `tokens/tokens.json`. El frontend importa, en este orden, `tokens/tokens.css` (generado por `py run.py ds-generar`, con los alias del producto) y `producto/tokens-producto.css` (espaciado, escala tipográfica, tamaños táctiles, tintes, sombra), que no define colores de marca.
  3. `vite.config.ts` lee los colores de la PWA del archivo generado siguiendo los alias (`--primario` → `--color-accion` → hex). Se quita `css_producto` de `tokens.json`: comparaba dos copias que ya no existen.
  4. Nuevo test `todo token que usa un CSS existe en el sistema de diseño`: falla si un CSS usa una variable que no está en ninguno de los dos archivos.
- **Consecuencias**: un cambio de color ya no puede quedar a medias; se hace en `tokens.json` y se regenera. La PWA sigue con los mismos colores (`#1E6E42`, `#FAF7F2`). `AGENTS.md`, `CLAUDE.md`, el README, los README de `ui` y de la barra, el subagente revisor y estas pestañas apuntan a la ruta nueva. Las menciones a `06-diseno/` que quedan son historia (ADR-048, el changelog).

## ADR-051 · Caja con saldo inicial y Gastos como módulo propio — Aceptada

- **Fecha**: 2026-11-17.
- **Contexto**: "Ya le pagué" cerraba el pedido sin descontar de la caja (D-24), y la caja solo sabía cuánto se vendió, no cuánto había. El owner decidió que la caja empieza siempre con un saldo en efectivo y otro en Yape. La Fase 7 pedía además un módulo de Gastos que separe el puesto de la casa (`Modulo-Gastos.md`).
- **Decisión**:
  1. Módulo **caja**: una apertura por día peruano (`aperturas_caja`) con efectivo y Yape iniciales; repetirla corrige. `GET /api/caja` calcula `en_caja = inicial + ingresos − egresos` por medio, leyendo `pagos` de Ventas y los totales de Gastos dentro de un `try` (si uno falla, se dice en `no_disponibles`).
  2. Módulo **gastos**: monto, medio, ámbito (puesto o casa) y categoría; idempotente por `uuid`; borrar corrige.
  3. **Pagar un pedido** pide el medio ("Ya le pagué en efectivo / con Yape"); Compras publica `compra.pagada` y Gastos lo anota una vez por pedido (`orden_compra_uuid` único). Sin medio (versión anterior) el pedido se cierra sin gasto.
  4. Todo offline-first por la misma cola; el dispositivo guarda la caja y los gastos del día (IndexedDB v4).
  5. El Asistente recibe `caja_abierta` y `en_caja`, y conoce la pantalla Gastos.
- **Consecuencias**: la caja dice cuánto hay de verdad en la gaveta y en el Yape; un egreso a proveedor ya no queda fuera. Análisis (Fase 7) podrá separar la rentabilidad del negocio de los gastos de la casa con estos datos. Ventas, Compras y Gastos siguen sin claves foráneas entre sí. Migración 0006. `ia.evaluar` 30/30 con el caso de gastos.

## ADR-052 · Memoria del Asistente y conversación guardada en el dispositivo — Aceptada

- **Fecha**: 2026-12-05.
- **Contexto**: la conversación con el Asistente vivía solo en memoria (ADR-046): recargar o actualizar la PWA a mitad de una tarea perdía el hilo (D-26). El owner decidió el 2026-11-17 que la conversación se guarde y que, como en los asistentes grandes, haya una memoria que se alimente de lo que cuenta el vendedor, con un límite que obligue a repensar qué conservar. La base (tabla `memorias_asistente`, migración 0008, y las reglas de `ia/memoria.py`) ya estaba en `main`.
- **Decisión**:
  1. **Conversación en el dispositivo**: `stores/conversacion.ts` guarda los últimos 40 mensajes en la base local del negocio (IndexedDB v7, tabla `conversacion`, una fila). Cada negocio tiene la suya; "Limpiar conversación" y "Reiniciar datos de práctica" la borran. Al modelo siguen yendo solo los últimos 6 turnos.
  2. **Memoria del negocio en el servidor del negocio**: el modelo propone un hecho con una línea `RECORDAR: <hecho>`. Se guarda solo si el mensaje del operador pide recordar o cuenta algo que dura (`memoria.pide_recordar`, regla fija, no el modelo), sin repetidos, con el nombre real restituido. Los recuerdos viajan en cada pregunta como `lo_que_recuerdas` dentro del contexto (así el verificador de cifras los conoce).
  3. **Límite**: 20 recuerdos. Al pasarlo, el primer modelo de la lista reescribe la lista en 15 (une repetidos, deja lo más nuevo si se contradicen); si falla, quedan los 15 más nuevos. La llamada al modelo va antes de abrir la escritura: el candado de SQLite nunca espera a la red.
  4. **Privacidad (ADR-034)**: un recuerdo viaja en cada pregunta, así que antes de ocultar se da alias a **todos** los clientes y proveedores del negocio, no solo a los del resumen. La consolidación también ve solo alias.
  5. **Control del operador**: "Lo anoté para recordarlo: …" con «Olvidar esto» debajo de la respuesta, y en el apartado el panel "Lo que el Asistente recuerda" con «Olvidar» por recuerdo y «Olvidar todo» con confirmación en dos pasos. Rutas `GET/DELETE /api/asistente/memoria` y `DELETE /api/asistente/memoria/{uuid}` (idempotente).
- **Consecuencias**: el hilo sobrevive a una recarga y el Asistente atiende mejor con el tiempo sin crecer sin límite. La conversación queda en la tablet como el resto de datos del negocio (mismo nivel de protección que ventas y fiados). La memoria vive en la base del negocio, así que entra en el respaldo y se restaura con él; el reinicio de la demo la borra. El panel necesita red (como el Asistente, D-15). Cada pregunta hace una consulta más de nombres de clientes y proveedores: barata en SQLite para los volúmenes de un puesto.

---

> ADR-053 a 067 nacen de la revisión de hardware, red y despliegue del 2026-12-09/10 con el owner. Las **Aceptadas** las pidió o aprobó el owner; las **Propuestas** esperan aprobación antes de tocar código. Ninguna tiene código todavía.

## ADR-053 · Topologías según el hardware del vendedor — Propuesta

- **Fecha**: 2026-12-09.
- **Contexto**: el público usa lo que tiene: una PC con Windows, un celular Android de gama baja o una laptop vieja.
- **Decisión**: tres topologías. **A**: PC Windows con `MiPuestito.exe` en `127.0.0.1` (hoy). **D**: un equipo del puesto hace de servidor en la red local con HTTPS y el celular es la caja (ADR-056, ADR-058). **B**: servidor en la nube, hoy solo para Staging (ADR-054).
- **Implicaciones**: el mismo código sirve las tres; cambia la configuración (`MI_PUESTITO_RED`, dirección de escucha). En D el celular necesita una sesión larga (D-31).

## ADR-054 · Staging en la nube con Render free y solo la demo — Propuesta

- **Fecha**: 2026-12-09 (Vercel revisado el 2026-12-10).
- **Contexto**: hace falta un Staging público para probar la PWA en celulares reales sin datos del negocio.
- **Decisión**: un servicio web gratuito de Render con el backend y el build del frontend en el mismo origen, solo con el proyecto demo (`MI_PUESTITO_SOLO_DEMO=1`) y el Asistente apagado o con límite. Se descarta **Vercel**: su plan Hobby es solo para uso personal no comercial, y separar el frontend del backend tampoco resuelve el certificado del puesto (ADR-067).
- **Implicaciones**: Render free se duerme tras 15 minutos sin uso y borra el disco al dormirse: `sesion.key` debe ir en una variable secreta y la base de la demo se vuelve a sembrar. Dockerfile y humo en CI (D-33 a D-35).

## ADR-055 · Base de datos de una nube futura: Neon, un esquema por negocio — Propuesta

- **Fecha**: 2026-12-09.
- **Decisión**: cuando exista sincronización con la nube, PostgreSQL en Neon con un esquema por negocio, para que la

## ADR-056 · Piloto: laptop Linux cerrada como servidor del puesto y celular como caja — Aceptada

- **Fecha**: 2026-12-09.
- **Contexto**: la vendedora solo quiere el celular; los datos quedan en el puesto y funcionan sin internet.
- **Decisión**: laptop Linux con tapa cerrada como servidor del puesto (`MI_PUESTITO_RED=lan`), el celular se conecta a su HTTPS. Reglas de arranque, temperatura y red en `scripts/puesto/`.
- **Implicaciones**: el puesto se vuelve autónomo sin PC de escritorio. El servidor es Linux, pero el `.exe` de Windows sigue siendo la topología A.

## ADR-057 · Los periféricos se manejan desde el backend — Propuesta

- **Fecha**: 2026-12-09.
- **Contexto**: la balanza y la impresora están junto a la laptop del puesto, no en el celular.
- **Propuesta**: módulo `perifericos` en el backend; el celular pide "pesar" o "imprimir" y el servidor habla con el puerto serie/USB. El formato vive en `perifericos.json` (modo simulado para desarrollo).
- **Pendiente**: `udev` para la balanza CAS PR-II; probar `pyserial` en la laptop real.

## ADR-058 · Modo LAN con HTTPS — Propuesta

- **Fecha**: 2026-12-09.
- **Contexto**: el celular no puede instalar un certificado de una CA propia, y HTTP no permite service worker, cámara ni instalación.
- **Propuesta**: `MI_PUESTITO_RED=lan` activa TLS obligatorio; el nombre del puesto (no la IP) es la dirección; solo atiende a ese nombre. Cabeceras de seguridad y CSP (D-70).

## ADR-059 · Roles: dueño, gestor y vendedor — Aceptada (owner)

- **Fecha**: 2026-12-10.
- **Contexto**: las pérdidas y la gestión no deben llegarle a quien solo vende; esconder un botón no es seguridad.
- **Decisión**: tres roles escalonados (`dueno` > `gestor` > `vendedor`) en el token; el servidor exige el rol en cada router (`exigir_rol`, `solo_gestor`, `solo_dueno`). Implementado: `backend/seguridad.py` y los routers. `usuarios.json` suma `rol` (sin `rol` = dueño). `tests/test_puestos.py` (26 tests). Humo en Staging con las tres cuentas de la demo.
- **Consecuencias**: el menú (ADR-066) y el Asistente (ADR-037, ADR-047) filtran por rol. Cambiar el rol vale desde la siguiente petición y cambiar el PIN cierra las sesiones abiertas (D-68, resuelto 2026-12-12). `GET /api/auth/cuentas` lista usuarios (D-69).

## ADR-060 · Puestos intercambiables, estantes con código y traslados — Aceptada (owner)

- **Fecha**: 2026-12-10.
- **Contexto**: los puestos cambian de función; la etiqueta debe sobrevivir a cambios de red y de puesto.
- **Decisión**: tabla `ubicaciones` con `nivel` (puesto/estante), `padre_id`, `vende`, `almacena`, `activa`; `codigo` `MP-UB-%04d` fijo (va en el QR, nunca cambia). Traslado = dos movimientos con mismo `origen_ref`. Migración 0009 crea Puesto 1 y asigna todo el inventario anterior. `tests/test_puestos.py` (26 tests). Humo en Staging con las tres cuentas de la demo.
- **Consecuencias**: el stock por puesto se lee sumando deltas (un estante suma a su padre). `productos.stock_actual` sigue siendo el total. `movimientos_inventario` suma `ubicacion_id`, `motivo` (+ ingreso/traslado), `causa`, `registrado_por`. `ventas` suma `puesto_uuid` (vacío = principal). La venta nunca se bloquea por stock del puesto.

## ADR-061 · Avisos: SSE en la red local, voz en el celular, push solo con internet — Propuesta

- **Fecha**: 2026-12-09.
- **Contexto**: los avisos llegan preguntando cada 30 s, sin sonido; un aviso urgente tarda en notarse.
- **Propuesta**: módulo `avisos` por rol con «N sin leer». SSE en la red local, voz (Web Speech) y vibración en el celular, push (Firebase) solo con internet. `tests/test_puestos.py` (26 tests) incluye 2 de avisos.

## ADR-062 · Impresoras por fases — Aceptada (owner)

- **Fecha**: 2026-12-10.
- **Contexto**: presupuesto ajustado sin perder nada al crecer; el cambio de rollo lo hace solo el dueño.
- **Decisión**: fase 1: una XP-365B para tickets y etiquetas (etiquetas por tandas, ticket de prueba al final). Fase 2: una impresora de tickets dedicada, la XP-365B solo para etiquetas. `tests/test_puestos.py` incluye 2 de impresión.

## ADR-063 · Internet del puesto: 4G con chip en un router propio — Aceptada (owner, sujeta a la prueba D-53)

- **Fecha**: 2026-12-10.
- **Contexto**: offline-first: internet es opcional hoy; el router propio deja cambiar de proveedor sin cambiar la red.
- **Decisión**: router 4G con chip propio; fibra se evalúa con PedidosYa (ADR-065). `MI_PUESTITO_RED=lan` funciona sin internet.
- **Pendiente**: test de velocidad y alcance Wi-Fi en cada puesto (D-53).

## ADR-064 · Dos puestos, una sola red y un solo servidor — Aceptada (owner)

- **Fecha**: 2026-12-10.
- **Contexto**: a 20 m no justifica sincronizar; si cae internet, los dos siguen.
- **Decisión**: el servidor (laptop Linux, ADR-056) atiende a los dos celulares. `puesto_del_dispositivo` en `localStorage` dice cuál es cuál. La venta lleva `puesto_uuid`.

## ADR-065 · PedidosYa con preparación en el puesto — Propuesta (futura)

- **Fecha**: 2026-12-10.
- **Contexto**: PedidosYa vende por peso (pollo, papa); la preparación tiene pesaje y faltantes.
- **Propuesta**: módulo `pedidos_externos`, rol `preparador`, lista por estante, pesaje, faltantes; investigar cómo PedidosYa vende por peso.

## ADR-066 · Dos zonas: Vender y Gestionar — Aceptada (owner)

- **Fecha**: 2026-12-10.
- **Contexto**: la vendedora no se confunde ni cambia stock por error; los módulos del backend siguen independientes.
- **Decisión**: zona **Vender** (caja, ventas, fiados, asistente) para todos; zona **Gestionar** (inventario, ingresos, salidas sin venta, traslados, conteos, puestos y estantes, avisos, gastos, análisis) para gestor y dueño. `tests/test_puestos.py` (26 tests). Humo en Staging con las tres cuentas de la demo.

## ADR-067 · Certificado HTTPS de la red local — Propuesta

- **Fecha**: 2026-12-10.
- **Contexto**: sin instalar nada en los celulares y sin depender de la nube para operar.
- **Propuesta**: dominio propio + Let's Encrypt por DNS-01 + `dnsmasq` en la laptop; timer de renovación y aviso al dueño. `mkcert` solo para desarrollo.
- **Pendiente**: probar con equipos reales (D-71) y `mkcert` en Chrome Android como respaldo.

## ADR-068 · Colores sin alias e íconos generados desde los tokens — Aceptada

- **Fecha**: 2026-12-12.
- **Contexto**: ADR-050 dejó una sola fuente de color (`tokens/tokens.json`), pero el sistema definía dos nombres por cada cosa: el rol estándar (`--color-accion`, `--color-fondo`, `--color-aviso`, `--color-peligro`, `--color-info`, `--color-linea`, `--color-tinta`, `--color-texto-suave`, `--color-superficie`, `--tipo-cuerpo`, `--radio-m`, `--radio-s`, `--radio-l`) y un alias del producto (`--primario`, `--fondo`, `--pendiente`, `--deuda`, `--ia`, `--borde`, `--texto`, `--texto-suave`, `--superficie`, `--fuente`, `--radio`, `--radio-chico`). Además, `tokens-producto.css` tenía literales derivados (la sombra de la barra era `rgba(43, 38, 32, 0.06)`, que es la tinta) y dos `color-mix` a mano en los módulos (25% en el Asistente, 45% en el menú). Los íconos de `frontend/public/` eran archivos estáticos: un cambio de color en tokens no los actualizaba.
- **Decisión**:
  1. **Sin alias.** Se quitan las extensiones `pe.proyectos-ia.alias` de `tokens/tokens.json` (14 alias) y todos sus usos en `frontend/src`, `producto/tokens-producto.css`, `estilos-base.css`, `vite.config.ts`, `index.html` y la documentación quedan en el nombre del estándar. Los 14 roles `color.*` del estándar común se conservan; donde un rol comparte valor con otro (`color.texto`→`color.tinta`, `color.acento`/`color.exito`→`color.accion`, `color.sobre-acento`→`color.sobre-accion`), el valor es una referencia DTCG en `tokens.json`. `color.sobre-accion` también pasa a referencia `{color.superficie}` para que `#FFFFFF` viva una sola vez.
  2. **Tintes con el vocabulario del estándar**: `--tinte-primario→--tinte-accion`, `--tinte-pendiente→--tinte-aviso`, `--tinte-deuda→--tinte-peligro`, `--tinte-ia→--tinte-info` en `tokens-producto.css` y en todos sus usos.
  3. **Sin literales derivados**: `--sombra-barra` pasa a `0 2px 10px color-mix(in srgb, var(--color-tinta) 6%, transparent)`; el 25% del Asistente y el 45% del menú pasan a `--sombra-ventana` (`0 -6px 24px` al 25%) y `--velo-menu` (solo color al 45%, porque es fondo) en `tokens-producto.css`; los módulos consumen esos tokens. Un token de sombra trae su geometría y su color: un `box-shadow: var(--sombra-*)` sin medidas no dibuja nada.
  4. **Íconos desde los tokens con una biblioteca de SVG**: plantilla `docs/design-system/producto/assets/icono.plantilla.svg` con marcadores (`%COLOR_FONDO%`, `%COLOR_ACCION%`, `%COLOR_AVISO%`, `%COLOR_PELIGRO%`, `%COLOR_SUPERFICIE%`). Script `frontend/src/scripts/iconos.ts` (`npm run iconos`) lee `tokens/tokens.css`, sustituye los marcadores y renderiza con `@resvg/resvg-js` (licencia BSD-3-Clause, devDependency, funciona en Windows sin navegador). El `.ico` se arma con entradas PNG (Vista+). Los archivos generados sobrescriben `frontend/public/icono.svg`, `pwa-192.png`, `pwa-512.png`, `apple-touch-icon.png` e `icono.ico` en las mismas rutas.
  5. **Tests que lo controlan** (`frontend/src/pruebas/estilos-aislados.test.ts`): fallan si un color literal (`#hex`, `rgb()/rgba()`, `hsl()/hsla()`, nombres de color CSS) aparece en cualquier CSS, HTML, `index.html`, `vite.config.ts` o `style={{}}` en TSX (fuera de los íconos generados); si dos variables de color en `tokens-producto.css` comparten valor; si reaparece un alias en `tokens.json`; si un token `--sombra-*` viene sin geometría (solo color) o si un CSS escribe la geometría de una sombra a mano en vez de usar el token; o si un ícono de `public/` no coincide con la regeneración en memoria desde los tokens.
- **Consecuencias**: cambiar un color ya no puede quedar a medias entre nombres: se edita `tokens.json`, se regenera `tokens.css` con `py run.py ds-generar` y se regeneran los íconos con `npm run iconos`. La PWA conserva los mismos valores (`#1E6E42`, `#FAF7F2`); solo cambian los nombres de las variables. Esta decisión **reemplaza la parte de alias de ADR-050** (sigue vigente la fuente única: los colores viven solo en `tokens.json`).

## ADR-069 · Ancho de pantalla y medidas desde el código; container queries — Aceptada (owner)

- **Fecha**: 2026-12-12.
- **Contexto**: cada módulo repetía su regla `.pantalla` (920px o 1080px, margen y padding), las medidas mezclaban px y rem, y los cortes eran `@media` de la ventana (600, 640, 760, 1000px). Con letra Muy grande o con el menú fijo, la columna de cobro de Ventas quedaba en 274–366px, «Cobrar en efectivo» se partía en 3 líneas y el cobro quedaba ~1960px abajo (Auditora, capturas o2-01 y o2-08).
- **Decisión**:
  0. **Enmienda (2026-12-12, owner): ancho en porcentaje.** "Preferiría %, dado que yo al tener una pantalla más grande siento aún diferencias de dimensión." `--ancho-pantalla: 92%` y `--ancho-pantalla-amplia: 96%` del área de contenido (antes 46rem y 54rem): en monitores grandes la página ya no queda angosta ni cambia de ancho con la letra. El tope de lectura queda en el texto corrido (`max-width: 60ch` en la ayuda de página), no en la página. Lo de abajo sigue vigente salvo esos valores.
  1. **Un componente de página**: `frontend/src/ui/Pantalla.tsx` (`ancho: 'normal' | 'amplio'`, `aiId`, `etiqueta`) es el único `<main>` (regla ESLint `no-restricted-syntax`) y `Pantalla.module.css` el único lugar con el ancho de página: tokens `--ancho-pantalla: 46rem` y `--ancho-pantalla-amplia: 54rem` (amplio: Ventas, Gastos, Gestión, Avisos, Usuarios). Login usa `normal` y limita su tarjeta con `--ancho-formulario-corto: 28rem`; el aviso de `LimiteErrores` va dentro de una `Pantalla`.
  2. **Medidas en rem/%/fr/vh**: px solo en bordes, contornos y sombras. Medidas repetidas o de layout como tokens en `tokens-producto.css` (`--min-columna`, `--min-boton-fila`, `--ancho-menu`, `--ancho-menu-movil`, `--lado-estante`, y los del Asistente: `--alto-hoja*` en dvh, `--ancho-ventana-asistente*`, `--ancho-burbuja`).
  3. **Container queries**: `Pantalla` declara `container: pantalla / inline-size`. Las pantallas se acomodan con `@container pantalla (max-width: …)` a los cortes de `frontend/src/ui/cortes.ts` (única definición; CSS no acepta `var()` en la condición): `angosta 28rem` (≈ 600px antiguos), `mediana 36rem` (≈ 760px) y `ancha 46rem` (rejilla 3:2 de Ventas). En rem del contenedor: con letra más grande el corte llega antes.
  4. **`@media` solo para el armazón** (lo que depende de la ventana entera, no del espacio de la pantalla): `App.module.css` (espacio para la hoja del Asistente), `MenuLateral` (menú fijo desde 62.5em), `BarraSuperior` (botón «Menú» y segunda fila hasta 47.5em) y `componentes/asistente` (hoja abajo o ventana al lado). Van en **em** de la ventana (16px = 1em del navegador, no la letra de la app): 37.5em = 600px, 40em = 640px, 47.5em = 760px, 62.5em = 1000px. Además `@media print` y `prefers-reduced-motion` en cualquier archivo.
  5. **Cobro siempre a la vista en Ventas**: la zona de cobro es hija directa de la `Pantalla` (no de la orden), `position: sticky; bottom: var(--hueco-inferior)`: queda fija abajo desde que se entra, aunque la orden empiece debajo del borde. El armazón sube `--hueco-inferior` al alto de la hoja del Asistente para que el cobro se apoye encima. Trae el total, y el total con «Cobrar en efectivo» van al final: si falta alto (letra Muy grande con la hoja abierta), lo que queda tapado es lo de arriba. Las pestañas de órdenes van en una fila con desplazamiento lateral y, bajo el corte `ancha`, los tres botones de la cabecera comparten fila. El buscador de cliente no se fija (si es más alto que la ventana taparía su campo). Re-auditoría (A1–A3). Mientras haya una orden del Asistente sin guardar arriba, la zona de cobro de la orden seleccionada no ofrece cobrar (se cobraría otra orden creyendo que es la del Asistente): dice que primero se guarde o descarte (Auditora o6-01).
  6. **Lo hace cumplir el código**: `frontend/src/pruebas/medidas.test.ts` (px en tamaños, `.pantalla` o ancho de página fuera de `Pantalla`, `@media` con anchos fuera del armazón o en px, `@container` con un corte que no está en `cortes.ts`) y la regla ESLint del `<main>`. Mientras el arquitecto migra el Asistente (Orden 6), su CSS y su `<main>` están en una lista de pendientes del test y una excepción de ESLint; un test avisa cuando ya cumple para quitarlo.
- **Consecuencias**: un ancho de página se cambia en un token; una pantalla nueva no puede nacer con su propio ancho, px o `@media`. Las pantallas se apilan según su propio espacio (con o sin menú fijo o ventana del Asistente), no según la ventana. El navegador mínimo pasa a soportar container queries y la sintaxis de rangos en `@media` (Chrome 105+, Safari 16+), que el build traduce.

## ADR-070 · Guardar por voz con confirmación del operador (enmienda ADR-049) — Aceptada (owner)

- **Fecha**: 2026-12-12.
- **Contexto**: con una orden llenada por el Asistente esperando «Guardar orden», el owner le pidió "guarda la orden" y
  el Asistente respondía "Dime qué productos lleva…" (Orden 6). Para la usuaria clave (una señora mayor, con la voz como
  forma natural de usar la app) tocar el botón exacto es una traba. ADR-049 decía que el Asistente nunca guarda.
- **Decisión**:
  1. El Asistente sigue sin guardar nada. Cuando hay orden pendiente (`orden_llenada_pendiente`) y el operador pide
     guardarla (regla fija `borrador.PIDE_GUARDAR`), el servidor responde `pedir_confirmacion: true`. Solo esa regla
     sobre lo que dijo el operador lo enciende; ninguna salida del modelo puede.
  2. La app muestra en la tarjeta de la orden "¿Guardo la venta de <nombre>: <productos>, total S/ X?". El resumen y el
     total salen de lo que la tarjeta muestra (lo que la persona ve y pudo corregir, con precios del inventario), nunca
     del texto del modelo. Si falta algo (un precio), no se ofrece guardar: pide revisar.
  3. «Sí, guardar» es el mismo camino que «Guardar orden» (validación, cola sin conexión), con un candado inmediato:
     dos toques o un «sí» y un toque guardan una sola vez. «No, revisar» cierra y deja la orden para editarla.
  4. Mientras la confirmación está a la vista, la app escucha la respuesta y la clasifica con una regla fija en el
     frontend (`modules/ventas/respuestaConfirmacion.ts`): «sí» guarda, «no» cierra, lo ambiguo o incomprensible no
     hace nada y lo dice. Fuera de la confirmación un "sí" dicho no guarda nada. Sin dictado quedan los botones.
     *Enmienda 2026-12-12 (re-auditoría B10b)*: escucha sola solo si la persona pidió guardar hablando; si lo
     escribió, el micrófono se abre con «Responder hablando». Así un "sí" de otra persona en el puesto no guarda.
     Con una orden esperando, "guárdala" se resuelve antes de llamar al modelo (funciona con el proveedor caído) y
     las negaciones ("no la guardes", "todavía no") no la abren.
- **Consecuencias**: la decisión de guardar sigue siendo de la persona, ahora también de viva voz. Si la regla no
  reconoce el pedido ("dale nomás" mal transcrito), el operador toca el botón como antes. Lo vigilan
  `tests/test_asistente.py` (el modelo no puede pedir la confirmación) y `BorradorAsistente.test.tsx`.


## ADR-072 · Preferencias por persona en el dispositivo; menú compacto y plegable — Aceptada

- **Fecha**: 2026-12-12.
- **Contexto**: el tamaño de letra vivía en `sessionStorage` y volvía a Normal en cada sesión: la usuaria clave tenía que elegir Muy grande cada vez, y en la pantalla de ingreso no había selector. El menú del dueño medía 2763/3137/3678 px de alto (Normal/Grande/Muy grande) y «Salir» nunca se veía sin desplazarse; con la letra en tres botones la barra superior ocupaba 3 filas (147–220 px) en ventanas angostas. Con Muy grande y la ventana del Asistente a 1366, el contenido quedaba en 288–391 px y la barra se metía debajo de la ventana.
- **Decisión**:
  1. **Preferencias en `localStorage` por negocio y persona** (`mi-puestito:preferencias:<proyecto>:<usuario>`): letra y forma del menú. La clave del dispositivo guarda la última letra elegida, que usa la pantalla de ingreso; quien entra por primera vez conserva la letra que eligió al entrar, y si en el ingreso cambió la letra, esa gana sobre la de su cuenta y queda guardada (Auditora 13g). Si el almacenamiento falla, valen mientras la app esté abierta. Sin datos personales: solo la preferencia.
  2. **`SelectorLetra`** (`frontend/src/componentes/selector-letra/`), en la barra y en el ingreso: con letra Normal en ventana ancha, los tres «Aa» a la vista; con letra grande o ventana de hasta 47.5em, un botón «Aa Letra» (se anuncia «Letra: Grande») que abre los tres debajo; en ventana angosta el texto de la barra no pasa de 4.8vw para caber en una fila (Auditora 13e) (encima de la pantalla, no agranda la barra). La barra queda en una fila.
  3. **Menú**: un solo desplazamiento para todo el menú (no listas con scroll propio, Auditora 13f) con «Salir» en un pie pegado abajo (`position: sticky`). En compacto la cabecera se achica (sin la marca, negocio y cuenta en letra chica). Compacto (ícono + nombre; la ayuda solo en la actual y en «N sin leer») automático con letra grande, ventana de menos de 80em de ancho o de menos de 50em de alto (Auditora U2: a 1366x768 y 1024x768 se ven 5–7 destinos con cualquier letra, medido en staging); «Ver menú completo» / «Achicar menú» guarda la elección (`menuCompleto`). Ancho compacto `--ancho-menu-compacto: 15rem`.
  4. **Menú plegable**: `useNavegacion.plegarMenu()` / `desplegarMenu()`; plegado, el menú fijo deja su lugar y se abre encima con «Menú». Lo llama el Asistente al abrirse con poco espacio; al cerrarlo vuelve solo. `.contenido` lleva `overflow-x: clip`: nada del armazón se sale hacia la ventana del Asistente.
  5. Decisiones del armazón sobre la ventana entera con `useConsultaVentana` (`frontend/src/ui/useConsultaVentana.ts`, `matchMedia` en em).
- **Consecuencias**: la preferencia sobrevive a cerrar la app y es de cada persona en la tablet compartida. Lo vigilan `stores/preferencias.test.ts`, `selector-letra/SelectorLetra.test.tsx`, `menu-lateral/MenuLateral.test.tsx` y `stores/navegacion.test.ts`. Medir alturas reales («Salir» visible, barra en una fila) queda para la Auditora con navegador.

## ADR-073 · Dinero a prueba de errores: ajustes, confirmación, anulación sin borrado y Deshacer de 10 s — Aceptada (owner)

- **Fecha**: 2026-12-12.
- **Contexto**: la Orden 11 («DINERO A PRUEBA DE ERRORES», P0) pide que un error de cobro no se vuelva irreversible: hoy cobrar destruye la orden (`pagada_cerrada`, sin vuelta atrás) y quitar un producto o borrar un gasto tampoco se deshace. Además, un cobro de monto alto por error (un cero de más) entra directo a caja. Se necesitan tres redadas: confirmar lo grande antes de enviar, poder revertir lo ya enviado sin borrar historia, y deshacer lo accidental en segundos desde cualquier pantalla.
- **Decisión**:
  1. **Ajustes por proyecto solo del dueño** (`ajustes_proyecto`, migración 0010; `GET/PATCH /api/ajustes` con `solo_dueno`): `umbral_confirmacion_cobro` (default S/ 100; 0 = confirmar siempre) y `tope_venta_rapida` (default S/ 500; 0 lo rechaza la UI). Sin fila, el servicio responde los defaults sin crearla; la primera edición la crea.
  2. **Confirmación grande al cobrar**: si el monto ≥ umbral, un diálogo modal «¿Cobraste S/ X?» con el foco en «No, corregir» (la opción segura) y devolución del foco al botón origen al cerrar. Aplica a la orden normal y a la venta rápida (antes de enviar). La venta rápida por encima del tope se rechaza en la UI y obliga a abrir una orden normal.
  3. **Anulación de cobro sin borrado físico** (migración 0011): `POST /api/ventas/{uuid}/anular_cobro` marca el `Pago` como `ANULADO` con motivo obligatorio, hora y autor (`anulado_por`); la venta vuelve a `abierta` con `estado_anulacion = cobro_anulado`; el stock regresa por eventos `venta.item_anulado`. Caja y deuda derivada excluyen los Pagos `ANULADO` (solo cuentan los `VALIDO`). Idempotente por uuid del Pago: mismo uuid ya anulado → devuelve el Pago; uuid distinto sobre cobro ya anulado → `409`; sin cobro vigente → `404`.
  4. **Rol de la anulación: cualquier rol autenticado** (`cuenta_autenticada`), porque la usa quien cobra al instante para Deshacer; la auditoría queda en `anulado_por`. Restringirla al dueño rompería el Deshacer del vendedor, que es el caso de uso.
  5. **Deshacer global de 10 s** (`stores/deshacer.ts`, una sola ranura, toast en la barra superior): tras cobrar, quitar un producto o borrar un gasto. Si la operación sigue **pendiente** en la cola offline → `retractarPendientes()` la retira y el efecto local se revierte. Si ya salió → operación compensadora en servidor (anular_cobro; re-POST con el mismo uuid para ítems y gastos).
  6. **Idempotencia fina en `cobrar`**: un Pago `ANULADO` con el mismo uuid ya no cuenta como re-cobro silencioso; re-cobrar tras anular exige uuid nuevo.
  7. **Al cobrar no se salta a la siguiente orden** (Adición B): termina la lista desplegable; si la orden cobrada era la seleccionada, `seleccionada` queda `null`. El toast «Cobrado S/ X · cliente» con Deshacer es la confirmación.
  8. **Fiados (paso 2)**: un abono mayor que la deuda no se envía; el formulario pregunta «Pagó todo» (exacto, sin a_favor) / «Dejar a favor» (`a_favor: true`, deuda negativa) / «Corregir el monto». El servidor también rechaza `422` si el abono llega sin `a_favor` superando la deuda.
- **Consecuencias**: un cobro erróneo se revierte con auditoría (motivo, hora, autor) en vez de borrarse; la deuda y la caja nunca cuentan un cobro anulado; un re-cobro tras anular con uuid viejo no duplica en silencio. **Riesgo aceptado**: cualquier rol puede anular un cobro ajeno fuera de la ventana de 10 s — queda registrado en `anulado_por`, y restringirlo rompería el Deshacer del vendedor (decisión del owner, revisable si el piloto lo pide). **Limitación honesta**: sin conexión no se compensa lo que ya salió de la cola; anular una venta rápida `pendiente_formalizar` devuelve el monto a una venta aún sin detalle. Lo vigilan `backend/tests/test_ajustes.py`, `test_migraciones.py` (0010/0011), `test_rutas_protegidas.py` y los tests de frontend de ventas/gastos/barra.

## ADR-074 · El Asistente responde en voz (Piper aparte + respaldo del navegador) y conversación fluida — Aceptada (owner)

- **Fecha**: 2026-12-12.
- **Contexto**: la usuaria clave opera principalmente por voz. Al tocar «Hablar», dictar un turno y recibir la respuesta, tenía que volver a tocar «Hablar» en cada frase y leer el texto en pantalla. El proyecto ya acordó usar Piper como motor de voz local sin mezclar su licencia GPL-3.0 en el código MIT.
- **Decisión**:
  1. **Piper aislado como proceso aparte (`backend/ia/voz.py`)**: si el ejecutable de Piper (`MI_PUESTITO_PIPER_BIN` o `piper` en `PATH`) y su modelo ONNX (`MI_PUESTITO_PIPER_MODELO`) existen en la laptop del puesto, `GET /api/asistente/estado` reporta `voz_local: true` y `POST /api/asistente/hablar` devuelve audio `audio/wav` generado por subproceso (sin importar ni empaquetar código GPL-3.0). Si Piper no está configurado o falla, devuelve `503` con mensaje claro; la app sigue funcionando igual.
  2. **Respaldo inmediato en el navegador (`frontend/src/componentes/asistente/voz.ts`)**: si `voz_local` es `false` o la petición a Piper falla, lee exactamente el mismo texto visible en pantalla usando `speechSynthesis` en `es-PE` (privacidad: con Piper el audio no sale del puesto; con `speechSynthesis` lo sintetiza el dispositivo).
  3. **Conversación fluida por voz (`Asistente.tsx` + `dictado.ts`)**: tras tocar «Hablar», al terminar de leer la respuesta en voz vuelve a abrir el micrófono automáticamente hasta que el operador toque «Terminar conversación», «Callar», escriba o corrija, achique/cierre la hoja, entre a la confirmación de guardar («¿Guardo la venta…?»), o haya silencio prolongado (`no-speech`). Botón por usuario **«Voz: sí» / «Voz: no»** (`localStorage`), botón **«Escuchar»** en cada respuesta, y **«Hablar ahora» / «Callar»** para interrumpir.
- **Enmienda (2026-12-12, owner)**: la voz es la que eligió el owner al escuchar las muestras: **`es_MX-claude-high`,
  opción C** (más pausada y expresiva: `--length-scale 1.12 --noise-scale 0.8 --noise-w-scale 0.9`), fijada en
  `backend/ia/voz.py` (`AJUSTES_VOZ`) para piper-tts 1.x. La voz del navegador es solo el último respaldo: si suena
  otra voz, falta configurar `MI_PUESTITO_PIPER_BIN` y `MI_PUESTITO_PIPER_MODELO` en el puesto. Lo vigila
  `test_la_voz_usa_la_que_eligio_el_owner`.
- **Enmienda 2 (2026-12-12, owner: «la voz se pausa aunque hable»)**: el audio de Piper suena en UN solo reproductor
  que se destraba al tocar «Hablar» (el teléfono bloqueaba un reproductor nuevo por respuesta y caía a la voz del
  navegador). En la conversación, un silencio o un cierre del micrófono sin texto vuelve a escuchar; recién tras 3
  seguidos pregunta «¿Sigues ahí?». El permiso del micrófono se pide una sola vez. Lo vigilan `voz.test.ts` y
  `dictado.test.ts`.
- **Enmienda 3 (2026-12-12, owner: «lee en voz alta los símbolos "" o ¿?»)**: la voz recibe una versión del texto para
  el oído (`frontend/src/componentes/asistente/textoParaLeer.ts`): sin comillas ni ¿ ¡, sin asteriscos ni viñetas, montos
  en palabras («S/ 2.10» → «2 soles con 10 céntimos») y decimales con coma. La pantalla no cambia. Lo vigila
  `textoParaLeer.test.ts`.
- **Enmienda 4 (2026-12-12, owner: «dice símbolos», «hay latencia y no me muestra qué parte lee»)**: la voz lee
  **frase por frase**. Con Piper pide el audio de cada frase y la primera suena apenas llega mientras se prepara la
  siguiente; ya no espera el WAV de la respuesta entera. La frase que suena se resalta en la burbuja y aparece como
  subtítulo bajo «Respondiendo en voz…». El reproductor se destraba con el primer toque o tecla en cualquier parte de
  la app (un WAV de silencio real), no solo con «Hablar»: escribir la pregunta ya no cae a la voz del navegador, que
  era la que leía los signos. La voz del navegador, si se usa, recibe el texto sin «?» ni «!». Lo vigila `voz.test.ts`.
- **Consecuencias**: conversación continua manos libres manteniendo la regla de que el Asistente nunca guarda solo (ADR-049/ADR-070). Lo vigilan `test_asistente.py` (`/hablar` 503 y 200 WAV) y `voz.test.ts` / `dictado.test.ts`.
- **Excepción acotada de íconos (2026-12-13)**: por solicitud expresa del dueño en tablet/celular y desktop, los controles de cámara (`TomarFoto`) y lector de código de barras (`EscanearCodigo`) pueden mostrarse como botones de ícono SVG reconocible con `aria-label` y `title` descriptivos (en lugar de texto largo que desacomoda filas compactas). Los botones generales de acción siguen la regla de texto visible.
