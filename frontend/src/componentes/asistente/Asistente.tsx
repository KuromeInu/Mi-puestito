import { useCallback, useEffect, useRef, useState } from 'react'
import { ErrorApi, SinConexion, pedir } from '../../api/cliente'
import type {
  AccionSugeridaCable,
  EstadoAsistenteCable,
  FormularioLlenadoCable,
  ProductoCable,
  RespuestaAsistenteCable,
} from '../../api/contrato'
import { useInventario } from '../../modules/inventario/almacen'
import { trozosConProductos } from '../../modules/inventario/nombres'
import { useBorradorAsistente } from '../../stores/borradorAsistente'
import { useConversacion, type MensajeAsistente } from '../../stores/conversacion'
import { PANTALLAS, rolDePantalla, useNavegacion, type Pantalla } from '../../stores/navegacion'
import { rolAlcanza, useSesion } from '../../stores/sesion'
import { Aviso, Boton, Campo, Nota } from '../../ui/componentes'
import { Modal } from '../../ui/Modal'
import { Pantalla as PaginaDelModulo } from '../../ui/Pantalla'
import estilos from './Asistente.module.css'
import { useDictado } from './dictado'
import { Recuerdos, motivoDeFallo } from './Recuerdos'
import { estaALaVista, senalar } from './senalar'
import { frasesDe, useVozSalida } from './voz'

/**
 * El Asistente (AI Companion), en dos formas que comparten la MISMA conversación:
 *
 * - **Apartado** (`Asistente`): pantalla de chat completa, con su opción en el menú.
 * - **Ventana flotante** (`AsistenteFlotante`): sobre la pantalla actual. Sigue abierta
 *   al cambiar de pantalla, para que el operador vea la app mientras el Asistente lo guía
 *   o, más adelante, actúa en ella (Design-System §6 ter, ADR-046).
 *
 * Responde con el mismo resumen que ve el operador en la Caja de hoy, nunca con datos de
 * otro proyecto (lo garantiza el backend con el token). Puede sugerir ir a una pantalla
 * (ADR-037): un botón con texto completo. Si el operador pidió ir o hacer algo ("quiero
 * registrar una compra"), la app abre esa pantalla sola y el Asistente queda en ventana, para
 * seguir hablando mientras se llenan los datos (ADR-047). Si pide registrar una venta, el
 * Asistente la LLENA en Ventas y el operador la revisa y la guarda: el Asistente nunca guarda
 * (ADR-049). Se le puede hablar en vez de escribir (dictado del navegador), y los productos
 * del inventario que nombra son enlaces a su tarjeta. "Me sirvió" / "No me
 * sirvió" ayuda a mejorar un futuro modelo local (ADR-038). Privacidad (ADR-034): el backend
 * cambia los nombres de clientes y proveedores por códigos antes de enviar la pregunta.
 */

const TURNOS_DE_MEMORIA = 6

function esMensajeErrorConexion(mensaje: MensajeAsistente): boolean {
  if (mensaje.esError) return true
  return (
    mensaje.quienHabla === 'asistente' &&
    /^(No pude conectarme\.|El Asistente no pudo responder ahora mismo)/i.test(mensaje.texto.trim())
  )
}

function historialLimpio(mensajes: MensajeAsistente[]): { rol: 'operador' | 'asistente'; texto: string }[] {
  const limpio: { rol: 'operador' | 'asistente'; texto: string }[] = []
  for (const m of mensajes.slice(1)) {
    if (esMensajeErrorConexion(m)) {
      if (limpio.length > 0 && limpio[limpio.length - 1].rol === 'operador') {
        limpio.pop()
      }
      continue
    }
    limpio.push({ rol: m.quienHabla, texto: m.texto })
  }
  return limpio.slice(-TURNOS_DE_MEMORIA)
}

/**
 * Solo pantallas que existen Y que el rol de quien pregunta puede abrir (ADR-059): lo que
 * el modelo invente, o lo que es de otro rol, no se muestra ni se abre.
 */
const esPantalla = (pantalla: string): pantalla is Pantalla =>
  PANTALLAS.some((p) => p.clave === pantalla) &&
  rolAlcanza(useSesion.getState().rol ?? 'vendedor', rolDePantalla(pantalla as Pantalla))

const nombreDe = (pantalla: Pantalla) => PANTALLAS.find((p) => p.clave === pantalla)?.nombre ?? pantalla

/** En hoja móvil/tablet, achica la ventana para dejar ver cómo navega y qué señala la app */
function achicarSiEsHoja() {
  if (window.matchMedia?.(`(width < ${ANCHO_COLUMNA})`).matches ?? false) {
    useNavegacion.getState().achicarAsistente()
  }
}

/**
 * Sigue una acción del Asistente: lleva a su pantalla sin perder la conversación y, si es
 * "resaltar", señala esa parte. Solo navega y marca: nunca llena ni guarda nada (ADR-047).
 */
function seguir(accion: AccionSugeridaCable, achicarEnHoja = false) {
  if (!esPantalla(accion.pantalla)) return
  const { pantalla, asistenteFlotante, llevarConAsistente } = useNavegacion.getState()
  if (pantalla !== accion.pantalla || !asistenteFlotante) llevarConAsistente(accion.pantalla)
  if (achicarEnHoja) achicarSiEsHoja()
  if (accion.tipo === 'resaltar' && accion.apartado) void senalar(accion.apartado)
}

/**
 * Lo que la app hace sola con una respuesta (solo la acción que el backend marcó
 * `automatica`: el operador pidió ir o hacer algo, o preguntó dónde está algo), y cómo se le
 * cuenta. Se dice solo lo que seguro pasó.
 */
function hacerSolo(acciones: AccionSugeridaCable[], achicarEnHoja = false): string | undefined {
  const pedida = acciones.find((accion) => accion.automatica && esPantalla(accion.pantalla))
  if (!pedida || !esPantalla(pedida.pantalla)) return undefined
  if (pedida.pantalla !== useNavegacion.getState().pantalla) {
    seguir(pedida, achicarEnHoja)
    return `Abrí ${nombreDe(pedida.pantalla)}. Sigo aquí: llena los datos y pregúntame lo que necesites.`
  }
  // En la misma pantalla: se marca solo si esa parte está a la vista ahora (con un formulario
  // abierto, el botón de la pantalla no existe y no se busca)
  if (pedida.apartado && estaALaVista(pedida.apartado)) {
    seguir(pedida, achicarEnHoja)
    return 'Te lo marqué en la pantalla.'
  }
  return undefined
}

const APARTADO_BORRADOR = 'ventas.borrador-asistente'

/** Dónde se abre cada formulario que llena el Asistente, y con qué botón se guarda (D-28) */
const PANTALLA_DEL_FORMULARIO: Record<FormularioLlenadoCable['tipo'], Pantalla> = {
  abono: 'fiados',
  gasto: 'gastos',
  merma: 'inventario',
  producto: 'inventario',
}
const BOTON_DEL_FORMULARIO: Record<FormularioLlenadoCable['tipo'], string> = {
  abono: 'Guardar abono',
  gasto: 'Guardar gasto',
  merma: 'Guardar salida',
  producto: 'Guardar producto',
}

/**
 * Lleva a Ventas, donde espera la orden que llenó el Asistente, y la señala.
 * Si la persona toca «Revisar la orden por guardar» en la hoja móvil, achica la hoja para destaparla.
 */
function verBorrador(achicarEnHoja = false) {
  const { pantalla, asistenteFlotante, llevarConAsistente } = useNavegacion.getState()
  if (pantalla !== 'ventas' || !asistenteFlotante) llevarConAsistente('ventas')
  if (achicarEnHoja) achicarSiEsHoja()
  void senalar(APARTADO_BORRADOR)
}

/** Lleva a la tarjeta del producto en Inventario y la señala */
function verProducto(producto: ProductoCable) {
  const { pantalla, asistenteFlotante, llevarConAsistente } = useNavegacion.getState()
  if (pantalla !== 'inventario' || !asistenteFlotante) llevarConAsistente('inventario')
  void senalar(`inventario.producto-${producto.uuid}`)
}

/**
 * Un mensaje (del Asistente o del operador), con cada producto del inventario que nombra convertido
 * en un enlace a su tarjeta ("Fideos Anita" → Inventario, marcado). El resto queda igual.
 */
function TextoConProductos({
  texto,
  prefijo,
  indice,
  fraseLeida,
}: {
  texto: string
  prefijo: string
  indice: number
  /** La frase que la voz está leyendo ahora: se resalta (owner, 2026-12-12) */
  fraseLeida?: number
}) {
  const productos = useInventario((estado) => estado.productos)
  let numero = 0
  // Solo mientras la voz lee este mensaje se parte en frases; el resto del tiempo es un texto
  const frases = fraseLeida === undefined ? [{ texto, separador: '' }] : frasesDe(texto)
  return (
    <>
      {frases.map((frase, f) => (
        <span key={f}>
          <span
            className={f === fraseLeida ? estilos.fraseLeida : undefined}
            data-ai-id={f === fraseLeida ? `${prefijo}.frase-leida` : undefined}
            ref={f === fraseLeida ? (nodo) => nodo?.scrollIntoView?.({ block: 'nearest' }) : undefined}
          >
            {trozosConProductos(frase.texto, productos).map((trozo, i) => {
              if (!trozo.producto) return <span key={i}>{trozo.texto}</span>
              const producto = trozo.producto
              numero += 1
              return (
                <button
                  key={i}
                  type="button"
                  className={estilos.enlaceProducto}
                  data-ai-id={`${prefijo}.producto-${indice}-${numero}`}
                  title={`Ver ${producto.nombre} en Inventario`}
                  onClick={() => verProducto(producto)}
                >
                  {trozo.texto}
                </button>
              )
            })}
          </span>
          {frase.separador}
        </span>
      ))}
    </>
  )
}

/** Silencios seguidos (sin texto) antes de pausar la conversación por voz */
const SILENCIOS_PARA_PAUSAR = 3

/** Desde este ancho de ventana el Asistente es una columna a la derecha; debajo, una hoja abajo */
const ANCHO_COLUMNA = '62.5em'

/** Para empezar sin tener que pensar qué escribir: un toque y se pregunta */
const PREGUNTAS_SUGERIDAS = [
  '¿Cuánto vendí hoy?',
  '¿Quién me debe más?',
  '¿Qué pedidos llegan mañana?',
  '¿Cómo registro una venta?',
  '¿Qué tengo pendiente de regularizar?',
]

/** Si el Asistente puede responder, y si la llave se puede guardar desde aquí (D-14). */
function useEstadoAsistente() {
  const [estado, setEstado] = useState<EstadoAsistenteCable | null>(null)
  useEffect(() => {
    // Si esto falla (sin red), todo sigue igual: el error real aparece al preguntar
    pedir<EstadoAsistenteCable>('GET', '/api/asistente/estado')
      .then(setEstado)
      .catch(() => {})
  }, [])
  return [estado, setEstado] as const
}

/**
 * Pide la llave de IA dentro del programa (D-14). Va directo al servidor: nunca a la
 * cola offline ni al almacenamiento del navegador, y el campo se vacía al enviarla.
 */
function PedirLlave({ alGuardar }: { alGuardar: (estado: EstadoAsistenteCable) => void }) {
  const [llave, setLlave] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const guardar = async (evento: React.FormEvent) => {
    evento.preventDefault()
    if (!llave.trim() || guardando) return
    setGuardando(true)
    setError(null)
    try {
      alGuardar(await pedir<EstadoAsistenteCable>('POST', '/api/asistente/llave', { llave }))
    } catch (fallo) {
      setError(
        fallo instanceof ErrorApi
          ? fallo.detalle
          : 'No se pudo guardar. Revisa que el programa siga abierto.',
      )
    } finally {
      setLlave('')
      setGuardando(false)
    }
  }

  return (
    <form
      className={estilos.configurar}
      data-ai-id="asistente.configurar"
      onSubmit={(evento) => void guardar(evento)}
    >
      <Aviso tipo="info">
        Para usar el Asistente hace falta una llave de NVIDIA, que se crea en build.nvidia.com. Lo demás de la
        app funciona sin ella.
      </Aviso>
      {error && (
        <Aviso tipo="error" aiId="asistente.error-llave">
          {error}
        </Aviso>
      )}
      <Campo
        id="asistente-llave"
        aiId="asistente.llave"
        etiqueta="Pega aquí tu llave"
        ayuda="Se guarda cifrada en esta computadora y solo se usa para hablar con NVIDIA."
        type="password"
        autoComplete="off"
        valor={llave}
        alCambiar={setLlave}
      />
      <Boton tipo="submit" aiId="asistente.guardar-llave" variante="ia" deshabilitado={guardando}>
        {guardando ? 'Probando la llave…' : 'Guardar llave'}
      </Boton>
    </form>
  )
}

const CLAVE_VOZ = 'mi-puestito:asistente-voz'

function leerVozActiva(): boolean {
  try {
    return window.localStorage?.getItem(CLAVE_VOZ) !== 'no'
  } catch {
    return true
  }
}

function guardarVozActiva(activa: boolean) {
  try {
    window.localStorage?.setItem(CLAVE_VOZ, activa ? 'si' : 'no')
  } catch {
    // Sin almacenamiento, vale mientras la app siga abierta
  }
}

/**
 * La conversación: mensajes, preguntas sugeridas y la caja para escribir. La usan el
 * apartado y la ventana; `prefijo` separa sus `data-ai-id` y los ids de los campos.
 */
function Conversacion({
  prefijo,
  vozLocal = false,
  achicado = false,
  vozActivaControl,
  alCambiarVoz,
}: {
  prefijo: 'asistente' | 'asistente-ventana'
  vozLocal?: boolean
  achicado?: boolean
  vozActivaControl?: boolean
  alCambiarVoz?: (activa: boolean) => void
}) {
  const esVentana = prefijo === 'asistente-ventana'
  const proyecto = useSesion((estado) => estado.proyecto)
  const {
    mensajes,
    enviando,
    usarProyecto,
    agregar,
    marcarValorada,
    marcarOlvidado,
    setEnviando,
    retirarDesde,
    borrada,
    deshacerLimpiar,
  } = useConversacion()
  const [avisoMemoria, setAvisoMemoria] = useState<string | null>(null)
  const [avisoFluido, setAvisoFluido] = useState<string | null>(null)
  const [vozActivaInterna, setVozActivaInterna] = useState(leerVozActiva)
  const vozActiva = vozActivaControl ?? vozActivaInterna
  const [conversacionVoz, setConversacionVoz] = useState(false)
  const conversacionVozRef = useRef(false)
  const borradorPendiente = useBorradorAsistente((estado) => estado.borrador)
  const ultimaGuardada = useBorradorAsistente((estado) => estado.ultimaGuardada)
  const marcarAnunciadaEnChat = useBorradorAsistente((estado) => estado.marcarAnunciadaEnChat)
  const ultimoProductoGuardado = useBorradorAsistente((estado) => estado.ultimoProductoGuardado)
  const marcarProductoAnunciadoEnChat = useBorradorAsistente((estado) => estado.marcarProductoAnunciadoEnChat)
  const proyectoInventario = useInventario((estado) => estado.proyecto)
  const iniciarInventario = useInventario((estado) => estado.iniciar)
  const [pregunta, setPregunta] = useState('')
  const final = useRef<HTMLDivElement>(null)
  const reabrirEspera = useRef<ReturnType<typeof setTimeout> | null>(null)
  const silencios = useRef(0)
  const voz = useVozSalida({ vozLocal })
  // La frase que suena ahora, para el subtítulo bajo «Respondiendo en voz…»
  const mensajeLeido =
    voz.leyendo === null
      ? undefined
      : mensajes[voz.leyendo.clave === 'ultima' ? mensajes.length - 1 : Number(voz.leyendo.clave)]
  const fraseQueSuena =
    mensajeLeido && voz.leyendo ? frasesDe(mensajeLeido.texto)[voz.leyendo.frase]?.texto.trim() : undefined

  const ponerConversacionVoz = (activa: boolean) => {
    conversacionVozRef.current = activa
    setConversacionVoz(activa)
  }

  const limpiarReapertura = useCallback(() => {
    if (reabrirEspera.current) {
      clearTimeout(reabrirEspera.current)
      reabrirEspera.current = null
    }
  }, [])

  useEffect(() => limpiarReapertura, [limpiarReapertura])

  // «Deshacer» de «Limpiar» dura 10 segundos, como el del cobro
  useEffect(() => {
    if (!borrada) return
    const espera = setTimeout(() => useConversacion.setState({ borrada: null }), 10_000)
    return () => clearTimeout(espera)
  }, [borrada])

  useEffect(() => {
    if (proyecto) usarProyecto(proyecto)
  }, [proyecto, usarProyecto])

  // Los nombres del inventario, para enlazar los productos que nombra el Asistente. Sin red se
  // usan los guardados en el dispositivo; si no hay, el texto se muestra sin enlaces
  useEffect(() => {
    if (proyecto && proyectoInventario !== proyecto) void iniciarInventario(proyecto).catch(() => {})
  }, [proyecto, proyectoInventario, iniciarInventario])

  // Cuando la persona guarda la orden llenada en Ventas, el Asistente también lo confirma
  // aunque la hoja haya estado achicada en el teléfono mientras tocaba «Guardar orden»
  useEffect(() => {
    if (!ultimaGuardada || ultimaGuardada.anunciadaEnChat || ultimaGuardada.proyecto !== proyecto) return
    marcarAnunciadaEnChat()
    agregar({
      quienHabla: 'asistente',
      texto: `Listo: se guardó tu orden (${ultimaGuardada.resumen}). Ya está en tus órdenes abiertas de Ventas.`,
    })
  }, [ultimaGuardada, proyecto, marcarAnunciadaEnChat, agregar])

  useEffect(() => {
    if (
      !ultimoProductoGuardado ||
      ultimoProductoGuardado.anunciadaEnChat ||
      ultimoProductoGuardado.proyecto !== proyecto
    ) {
      return
    }
    marcarProductoAnunciadoEnChat()
    agregar({
      quienHabla: 'asistente',
      texto: `Listo: se guardó el producto «${ultimoProductoGuardado.resumen}» en Inventario.`,
    })
  }, [ultimoProductoGuardado, proyecto, marcarProductoAnunciadoEnChat, agregar])

  // Lo último dicho siempre a la vista, sin tener que bajar a buscarlo
  useEffect(() => {
    final.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
  }, [mensajes.length, enviando])

  const dictadoRef = useRef<{ empezar: () => void; cancelar: () => void }>({
    empezar: () => {},
    cancelar: () => {},
  })

  const reabrirMicrofono = () => {
    limpiarReapertura()
    reabrirEspera.current = setTimeout(() => {
      reabrirEspera.current = null
      if (!conversacionVozRef.current) return
      dictadoRef.current.empezar()
    }, 350)
  }

  /** `dicho`: llegó por voz; decide si la confirmación de guardar escucha sola (B10b) y si responde en voz */
  const preguntar = async (texto: string, dicho = false) => {
    if (!texto || enviando) return
    setAvisoFluido(null)
    limpiarReapertura()
    voz.callar()
    // La memoria son los turnos reales válidos (sin saludos ni avisos locales de error)
    const historial = historialLimpio(mensajes)
    agregar({ quienHabla: 'operador', texto })
    setPregunta('')
    setEnviando(true)
    try {
      const respuesta = await pedir<RespuestaAsistenteCable>('POST', '/api/asistente/preguntar', {
        mensaje: texto,
        historial,
        // Para que pueda decir "toca este botón" donde el operador está
        pantalla_actual: useNavegacion.getState().pantalla,
        // Hay una orden llenada esperando «Guardar orden»: "guárdala" no vuelve a pedir productos
        orden_llenada_pendiente:
          Boolean(proyecto) && useBorradorAsistente.getState().borrador?.proyecto === proyecto,
        producto_llenado_pendiente:
          Boolean(proyecto) && useBorradorAsistente.getState().productoPendiente?.proyecto === proyecto,
      })
      // Pidió registrar una venta: el Asistente la deja llenada en Ventas para que la confirme
      const items = respuesta.borrador?.items ?? []
      // O un pago de fiado, un gasto o una merma (D-28): se abre su pantalla con el formulario llenado
      const llenado = items.length === 0 ? respuesta.formulario : null
      // Si su pantalla es de otro rol (una salida sin venta, para quien vende), no se abre
      const formulario = llenado && esPantalla(PANTALLA_DEL_FORMULARIO[llenado.tipo]) ? llenado : null
      const deOtroRol = Boolean(llenado && !formulario)
      if (formulario && proyecto) {
        useBorradorAsistente.getState().ponerFormulario(proyecto, formulario)
        const destino = PANTALLA_DEL_FORMULARIO[formulario.tipo]
        const { pantalla, asistenteFlotante, llevarConAsistente } = useNavegacion.getState()
        if (pantalla !== destino || !asistenteFlotante) llevarConAsistente(destino)
        if (esVentana) achicarSiEsHoja()
      }
      if (items.length > 0 && proyecto) {
        useBorradorAsistente.getState().poner(proyecto, items, respuesta.borrador?.para)
        verBorrador(esVentana)
      }
      // "Guárdala" / "guárdalo" con la orden o ficha esperando: la app pregunta y decide la persona
      const confirmar = respuesta.pedir_confirmacion && items.length === 0 && !formulario
      if (confirmar) {
        ponerConversacionVoz(false)
        const estadoBorrador = useBorradorAsistente.getState()
        const pantallaActual = useNavegacion.getState().pantalla
        const { asistenteFlotante, llevarConAsistente } = useNavegacion.getState()
        const productoEsperando = estadoBorrador.productoPendiente?.proyecto === proyecto
        const ordenEsperando = estadoBorrador.borrador?.proyecto === proyecto
        if (productoEsperando && (pantallaActual === 'inventario' || !ordenEsperando)) {
          if (pantallaActual !== 'inventario' || !asistenteFlotante) llevarConAsistente('inventario')
          estadoBorrador.pedirConfirmacionProducto(dicho)
        } else {
          if (pantallaActual !== 'ventas' || !asistenteFlotante) llevarConAsistente('ventas')
          estadoBorrador.pedirConfirmacion(dicho)
        }
      }
      agregar({
        quienHabla: 'asistente',
        texto: respuesta.respuesta,
        acciones: items.length > 0 || formulario || confirmar ? [] : respuesta.acciones,
        idRespuesta: respuesta.id_respuesta,
        conBorrador: items.length > 0,
        // Lo que anotó para recordar (D-26): se dice al operador y lo puede olvidar ahí mismo
        ...(respuesta.recordado?.length ? { recordado: respuesta.recordado } : {}),
        hecho: deOtroRol
          ? 'Eso lo registra quien gestiona la mercadería. Puedes contárselo al dueño desde Avisos, con «Avisar al dueño».'
          : formulario
            ? `Lo dejé llenado en ${nombreDe(PANTALLA_DEL_FORMULARIO[formulario.tipo])}. Revísalo y toca «${BOTON_DEL_FORMULARIO[formulario.tipo]}»: hasta entonces no se guarda nada.`
            : items.length > 0
              ? 'La orden está en Ventas, arriba. Hasta que toques «Guardar orden» no se guarda nada.'
              : hacerSolo(respuesta.acciones, esVentana),
      })
      if (!confirmar) {
        if (voz.soportado && (vozActiva || dicho)) {
          voz.hablar(respuesta.respuesta, () => {
            if (conversacionVozRef.current) reabrirMicrofono()
          })
        } else if (conversacionVozRef.current) {
          reabrirMicrofono()
        }
      }
    } catch (error) {
      const aviso =
        error instanceof SinConexion
          ? 'No pude conectarme. El Asistente necesita internet; lo demás de la app sigue funcionando.'
          : error instanceof ErrorApi
            ? error.detalle
            : 'El Asistente no pudo responder ahora mismo.'
      agregar({ quienHabla: 'asistente', texto: aviso, esError: true })
      if (voz.soportado && (vozActiva || dicho)) {
        voz.hablar(aviso, () => {
          if (conversacionVozRef.current) reabrirMicrofono()
        })
      } else if (conversacionVozRef.current) {
        reabrirMicrofono()
      }
    } finally {
      setEnviando(false)
    }
  }

  // Decisión del owner (2026-12-12): lo dictado se envía solo al terminar de hablar. Si salió mal,
  // «Corregir» lo retira y lo devuelve a la caja (reemplaza a «revisar antes de enviar», B11)
  const dictado = useDictado({
    alEscuchar: setPregunta,
    alTerminar: (texto) => {
      silencios.current = 0
      setPregunta('')
      void preguntar(texto, true)
    },
    alSilencio: () => {
      if (!conversacionVozRef.current) return
      // Un silencio (o un cierre del micrófono sin texto) no corta la charla: se vuelve a escuchar.
      // Solo tras SILENCIOS_PARA_PAUSAR seguidos se pregunta si sigue ahí (owner: «se pausa aunque hable»)
      silencios.current += 1
      if (silencios.current < SILENCIOS_PARA_PAUSAR) {
        reabrirMicrofono()
        return
      }
      silencios.current = 0
      ponerConversacionVoz(false)
      setAvisoFluido('¿Sigues ahí? Toca «Hablar» cuando quieras seguir.')
    },
  })
  dictadoRef.current = { empezar: dictado.empezar, cancelar: dictado.cancelar }

  const empezarHablar = () => {
    setAvisoFluido(null)
    limpiarReapertura()
    voz.desbloquear()
    voz.callar()
    silencios.current = 0
    ponerConversacionVoz(true)
    dictado.empezar()
  }

  const corregir = (indice: number) => {
    limpiarReapertura()
    ponerConversacionVoz(false)
    dictado.cancelar()
    voz.callar()
    // Si esa respuesta llenó una orden, la orden se va con ella: se vuelve a pedir corregida
    if (mensajes.slice(indice).some((m) => m.conBorrador)) useBorradorAsistente.getState().descartar()
    setPregunta(retirarDesde(indice))
    document.getElementById(`${prefijo}-pregunta`)?.focus()
  }
  const terminarVoz = () => {
    limpiarReapertura()
    ponerConversacionVoz(false)
    dictado.cancelar()
    voz.callar()
  }

  const alternarVozSalida = () => {
    const siguiente = !vozActiva
    if (alCambiarVoz) alCambiarVoz(siguiente)
    else {
      setVozActivaInterna(siguiente)
      guardarVozActiva(siguiente)
    }
    if (!siguiente) voz.callar()
    else voz.desbloquear()
  }

  // Si desde la barra de Opciones apagan la voz mientras habla, calla al instante
  useEffect(() => {
    if (!vozActiva) voz.callar()
  }, [vozActiva, voz])

  const ultimoDelOperador = mensajes.map((m) => m.quienHabla).lastIndexOf('operador')
  const ultimoDelAsistente = mensajes.map((m) => m.quienHabla).lastIndexOf('asistente')

  const valorar = (indice: number, util: boolean) => {
    const mensaje = mensajes[indice]
    if (!mensaje.idRespuesta || mensaje.valorada) return
    marcarValorada(indice)
    // Si falla no pasa nada: la valoración es una ayuda, no una operación del negocio
    void pedir('POST', '/api/asistente/valoracion', { id_respuesta: mensaje.idRespuesta, util }).catch(
      () => {},
    )
  }

  const olvidarRecuerdo = (indice: number, uuid: string) => {
    setAvisoMemoria(null)
    pedir('DELETE', `/api/asistente/memoria/${uuid}`)
      .then(() => marcarOlvidado(indice, uuid))
      .catch((fallo: unknown) => setAvisoMemoria(motivoDeFallo(fallo, 'olvidarlo')))
  }

  const soloSaludo = mensajes.length === 1

  // Hoja achicada en teléfono/tablet: barra viva compacta para seguir hablando, oír la
  // respuesta y ver la pantalla de atrás mientras se mueve o señala algo (sin perder el hilo).
  if (esVentana && achicado) {
    const ultimoAsistente = [...mensajes].reverse().find((m) => m.quienHabla === 'asistente')
    const textoEstado = dictado.escuchando
      ? dictado.entendido
        ? `«${dictado.entendido}»`
        : dictado.oyendo
          ? 'Te oigo…'
          : 'Escuchando…'
      : voz.hablando
        ? fraseQueSuena || 'Respondiendo en voz…'
        : enviando
          ? 'Pensando…'
          : dictado.aviso
            ? dictado.aviso
            : avisoFluido
              ? avisoFluido
              : mensajes.length > 1 && ultimoAsistente
                ? ultimoAsistente.texto
                : 'Toca «Hablar» para seguir sin agrandar.'

    return (
      <div className={estilos.barraMinimizada} data-ai-id="asistente-ventana.barra-min">
        <div className={estilos.estadoMin} role="status" aria-live="polite">
          {dictado.escuchando && (
            <span
              className={`${estilos.ondas} ${dictado.oyendo ? estilos.oyendoOndas : ''}`}
              aria-hidden="true"
            >
              <span />
              <span />
              <span />
            </span>
          )}
          <span className={estilos.textoMin}>{textoEstado}</span>
        </div>
        <div className={estilos.accionesMin}>
          {dictado.escuchando ? (
            <>
              <Boton aiId={`${prefijo}.hablar`} variante="secundario" presionado onClick={dictado.detener}>
                Listo, enviar
              </Boton>
              {conversacionVoz && (
                <Boton aiId={`${prefijo}.terminar-voz`} variante="discreto" onClick={terminarVoz}>
                  Parar
                </Boton>
              )}
            </>
          ) : voz.hablando ? (
            <>
              {dictado.soportado && (
                <Boton aiId={`${prefijo}.interrumpir`} variante="secundario" onClick={empezarHablar}>
                  Hablar
                </Boton>
              )}
              <Boton
                aiId={`${prefijo}.callar`}
                variante="discreto"
                onClick={() => {
                  limpiarReapertura()
                  ponerConversacionVoz(false)
                  voz.callar()
                }}
              >
                Callar
              </Boton>
            </>
          ) : dictado.pidiendoPermiso ? (
            <Boton aiId={`${prefijo}.hablar`} variante="secundario" deshabilitado>
              Abriendo…
            </Boton>
          ) : (
            dictado.soportado && (
              <>
                <Boton
                  aiId={`${prefijo}.hablar`}
                  variante="ia"
                  deshabilitado={enviando}
                  onClick={empezarHablar}
                >
                  Hablar
                </Boton>
                {conversacionVoz && (
                  <Boton aiId={`${prefijo}.terminar-voz`} variante="discreto" onClick={terminarVoz}>
                    Terminar
                  </Boton>
                )}
              </>
            )
          )}
        </div>
      </div>
    )
  }

  return (
    <>
      <div className={estilos.mensajes} role="log" aria-live="polite" data-ai-id={`${prefijo}.conversacion`}>
        {mensajes.map((mensaje, indice) => (
          <div
            key={indice}
            className={`${estilos.turno} ${mensaje.quienHabla === 'asistente' ? estilos.turnoIa : estilos.turnoOperador}`}
          >
            <span className={estilos.quien}>{mensaje.quienHabla === 'asistente' ? 'Asistente' : 'Tú'}</span>
            <p
              className={`${estilos.burbuja} ${mensaje.quienHabla === 'asistente' ? estilos.burbujaIa : estilos.burbujaOperador}`}
            >
              <TextoConProductos
                texto={mensaje.texto}
                prefijo={prefijo}
                indice={indice}
                fraseLeida={
                  voz.leyendo &&
                  (voz.leyendo.clave === indice ||
                    (voz.leyendo.clave === 'ultima' && indice === mensajes.length - 1))
                    ? voz.leyendo.frase
                    : undefined
                }
              />
            </p>
            {mensaje.hecho && <Nota>{mensaje.hecho}</Nota>}
            {indice === ultimoDelOperador && !enviando && (
              <Boton aiId={`${prefijo}.corregir`} variante="discreto" onClick={() => corregir(indice)}>
                Corregir
              </Boton>
            )}
            {mensaje.recordado?.map((recuerdo, numero) => {
              const olvidado = recuerdo.uuid !== null && mensaje.olvidados?.includes(recuerdo.uuid)
              const uuid = recuerdo.uuid
              return (
                <div key={numero} className={estilos.recordado}>
                  <Nota>
                    {olvidado
                      ? `Ya no lo recuerdo: ${recuerdo.texto}`
                      : `Lo anoté para recordarlo: ${recuerdo.texto}`}
                  </Nota>
                  {uuid !== null && !olvidado && (
                    <Boton
                      aiId={`${prefijo}.olvidar-${indice}-${numero}`}
                      variante="discreto"
                      onClick={() => olvidarRecuerdo(indice, uuid)}
                    >
                      Olvidar esto
                    </Boton>
                  )}
                </div>
              )
            })}
            {mensaje.conBorrador && borradorPendiente?.proyecto === proyecto && (
              <Boton
                aiId={`${prefijo}.ver-borrador-${indice}`}
                variante="secundario"
                onClick={() => verBorrador(true)}
              >
                Revisar la orden por guardar
              </Boton>
            )}
            {mensaje.acciones?.map((accion) => {
              const destino = accion.pantalla
              if (!esPantalla(destino)) return null
              return (
                <Boton
                  key={destino}
                  aiId={`${prefijo}.accion-${indice}-${destino}`}
                  variante="secundario"
                  onClick={() => seguir(accion, esVentana)}
                >
                  {accion.etiqueta}
                </Boton>
              )
            })}
            {((!esVentana && Boolean(mensaje.idRespuesta)) ||
              (mensaje.quienHabla === 'asistente' &&
                voz.soportado &&
                (!esVentana || (indice > 0 && indice === ultimoDelAsistente && !voz.hablando)))) && (
              <div className={estilos.valoracion}>
                {mensaje.quienHabla === 'asistente' &&
                  voz.soportado &&
                  (!esVentana || (indice > 0 && indice === ultimoDelAsistente && !voz.hablando)) && (
                    <Boton
                      aiId={`${prefijo}.escuchar-${indice}`}
                      variante="discreto"
                      onClick={() => {
                        voz.desbloquear()
                        voz.hablar(mensaje.texto, undefined, indice)
                      }}
                    >
                      Escuchar
                    </Boton>
                  )}
                {!esVentana &&
                  mensaje.idRespuesta &&
                  (mensaje.valorada ? (
                    <span className={estilos.gracias}>Gracias por avisar.</span>
                  ) : (
                    <>
                      <Boton
                        aiId={`${prefijo}.sirvio-${indice}`}
                        variante="discreto"
                        onClick={() => valorar(indice, true)}
                      >
                        Me sirvió
                      </Boton>
                      <Boton
                        aiId={`${prefijo}.no-sirvio-${indice}`}
                        variante="discreto"
                        onClick={() => valorar(indice, false)}
                      >
                        No me sirvió
                      </Boton>
                    </>
                  ))}
              </div>
            )}
          </div>
        ))}
        {enviando && (
          <div className={`${estilos.turno} ${estilos.turnoIa}`}>
            <span className={estilos.quien}>Asistente</span>
            <p className={`${estilos.burbuja} ${estilos.burbujaIa}`}>Pensando…</p>
          </div>
        )}
        {borrada && (
          <div className={estilos.recordado} data-ai-id={`${prefijo}.limpiada`}>
            <Nota>Borré la conversación.</Nota>
            <Boton aiId={`${prefijo}.deshacer-limpiar`} variante="secundario" onClick={deshacerLimpiar}>
              Deshacer
            </Boton>
          </div>
        )}
        {soloSaludo && (
          <section
            className={estilos.sugerencias}
            aria-label="Preguntas para empezar"
            data-ai-id={`${prefijo}.sugerencias`}
          >
            <Nota>Prueba con:</Nota>
            <div className={estilos.listaSugerencias}>
              {PREGUNTAS_SUGERIDAS.map((texto, indice) => (
                <Boton
                  key={texto}
                  aiId={`${prefijo}.sugerencia-${indice}`}
                  variante="secundario"
                  className={estilos.sugerencia}
                  deshabilitado={enviando}
                  onClick={() => void preguntar(texto)}
                >
                  {texto}
                </Boton>
              ))}
            </div>
          </section>
        )}
        <div ref={final} />
      </div>

      {voz.hablando && (
        <div
          className={estilos.estadoVoz}
          data-ai-id={`${prefijo}.hablando`}
          role="status"
          aria-live="polite"
        >
          <strong>{esVentana ? 'Leyendo…' : 'Respondiendo en voz…'}</strong>
          {!esVentana && fraseQueSuena && (
            <p className={estilos.subtitulo} data-ai-id={`${prefijo}.subtitulo`}>
              {fraseQueSuena}
            </p>
          )}
          <div className={estilos.botonesVoz}>
            {dictado.soportado && (
              <Boton aiId={`${prefijo}.interrumpir`} variante="secundario" onClick={empezarHablar}>
                {esVentana ? 'Hablar' : 'Hablar ahora'}
              </Boton>
            )}
            <Boton
              aiId={`${prefijo}.callar`}
              variante="discreto"
              onClick={() => {
                limpiarReapertura()
                ponerConversacionVoz(false)
                voz.callar()
              }}
            >
              Callar
            </Boton>
          </div>
        </div>
      )}
      {conversacionVoz && !voz.hablando && !dictado.escuchando && (
        <div className={estilos.estadoVoz} data-ai-id={`${prefijo}.modo-voz`}>
          <span>{esVentana ? 'Voz activa' : 'Conversación por voz activa.'}</span>
          <Boton aiId={`${prefijo}.terminar-voz`} variante="discreto" onClick={terminarVoz}>
            {esVentana ? 'Terminar' : 'Terminar conversación'}
          </Boton>
        </div>
      )}
      {avisoMemoria && <Aviso tipo="error">{avisoMemoria}</Aviso>}

      <form
        className={estilos.formulario}
        onSubmit={(evento) => {
          evento.preventDefault()
          void preguntar(pregunta.trim())
        }}
      >
        {dictado.escuchando && (
          <div
            className={`${estilos.estadoEscuchaInline} ${dictado.oyendo ? estilos.oyendo : ''}`}
            data-ai-id={`${prefijo}.escuchando`}
            data-oyendo={dictado.oyendo}
            role="status"
            aria-live="polite"
          >
            <span className={estilos.ondasEtiqueta}>
              <span className={estilos.ondas} aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
              <strong>{dictado.oyendo ? 'Te oigo…' : 'Escuchando… habla ahora'}</strong>
            </span>
            {conversacionVoz && (
              <Boton aiId={`${prefijo}.terminar-voz`} variante="discreto" onClick={terminarVoz}>
                Terminar
              </Boton>
            )}
          </div>
        )}
        <div className={`${estilos.campoPregunta} ${dictado.escuchando ? estilos.campoEscuchando : ''}`}>
          <Campo
            id={`${prefijo}-pregunta`}
            aiId={`${prefijo}.pregunta`}
            etiqueta="Escribe tu pregunta"
            placeholder={
              dictado.escuchando
                ? dictado.oyendo
                  ? 'Te oigo… habla ahora'
                  : 'Escuchando… habla ahora'
                : 'Por ejemplo: ¿cuánto vendí hoy?'
            }
            valor={dictado.escuchando ? dictado.entendido || pregunta : pregunta}
            alCambiar={(valor) => {
              if (dictado.escuchando) dictado.cancelar()
              if (conversacionVozRef.current || voz.hablando) {
                limpiarReapertura()
                ponerConversacionVoz(false)
                voz.callar()
              }
              setPregunta(valor)
            }}
            maxLength={500}
            autoComplete="off"
          />
        </div>
        <div className={estilos.botonesPregunta}>
          {esVentana ? (
            dictado.escuchando ? (
              <Boton aiId={`${prefijo}.hablar`} variante="secundario" presionado onClick={dictado.detener}>
                Listo, enviar
              </Boton>
            ) : dictado.pidiendoPermiso ? (
              <Boton aiId={`${prefijo}.hablar`} variante="secundario" deshabilitado>
                Abriendo…
              </Boton>
            ) : !dictado.soportado || pregunta.trim().length > 0 ? (
              <Boton
                tipo="submit"
                aiId={`${prefijo}.enviar`}
                variante="ia"
                deshabilitado={enviando || !pregunta.trim()}
              >
                Enviar
              </Boton>
            ) : (
              <Boton
                aiId={`${prefijo}.hablar`}
                variante="ia"
                deshabilitado={enviando}
                onClick={empezarHablar}
              >
                Hablar
              </Boton>
            )
          ) : (
            <>
              {dictado.soportado && (
                <Boton
                  aiId={`${prefijo}.hablar`}
                  variante="secundario"
                  deshabilitado={(enviando && !dictado.escuchando) || dictado.pidiendoPermiso}
                  presionado={dictado.escuchando}
                  onClick={dictado.escuchando ? dictado.detener : empezarHablar}
                >
                  {dictado.escuchando
                    ? 'Listo, enviar'
                    : dictado.pidiendoPermiso
                      ? 'Abriendo micrófono…'
                      : 'Hablar'}
                </Boton>
              )}
              <Boton
                tipo="submit"
                aiId={`${prefijo}.enviar`}
                variante="ia"
                deshabilitado={enviando || dictado.escuchando || !pregunta.trim()}
                corto="Enviar"
              >
                Enviar pregunta
              </Boton>
              {voz.soportado && (
                <Boton
                  aiId={`${prefijo}.voz`}
                  variante="discreto"
                  presionado={vozActiva}
                  onClick={alternarVozSalida}
                >
                  {vozActiva ? 'Voz: sí' : 'Voz: no'}
                </Boton>
              )}
            </>
          )}
        </div>
        {/* Junto a «Hablar»: en la hoja del teléfono, más abajo no se ve */}
        {dictado.aviso && (
          <Aviso tipo="pendiente" aiId={`${prefijo}.aviso-voz`}>
            {dictado.aviso}
          </Aviso>
        )}
        {avisoFluido && (
          <Aviso tipo="info" aiId={`${prefijo}.aviso-fluido`}>
            {avisoFluido}
          </Aviso>
        )}
      </form>
    </>
  )
}

const AYUDA_APARTADO =
  'Escríbele como le hablarías a una persona. Te responde con las cifras de tu caja y te dice dónde hacer cada cosa; nunca registra nada por ti.'

const AVISO_PRIVACIDAD =
  'Tus preguntas se responden con un servicio de inteligencia artificial por internet. Antes de enviarlas, los nombres de tus clientes y proveedores se cambian por códigos: ese servicio nunca los ve.'

const AVISO_VOZ_NAVEGADOR =
  'Si hablas por el micrófono, tu navegador envía tu voz a Google o Microsoft para pasarla a texto dentro del cuadro de pregunta.'

/** El apartado: pantalla de chat completa con barra de opciones fija y scroll acotado. */
export function Asistente() {
  const esReal = useSesion((estado) => estado.esReal)
  const asistenteAVentana = useNavegacion((estado) => estado.asistenteAVentana)
  const { mensajes, enviando, empezarDeNuevo } = useConversacion()
  const [estado, setEstado] = useEstadoAsistente()
  const [comoFuncionaAbierto, setComoFuncionaAbierto] = useState(false)

  const quitarLlave = () => {
    void pedir<EstadoAsistenteCable>('DELETE', '/api/asistente/llave')
      .then(setEstado)
      .catch(() => {})
  }

  return (
    <PaginaDelModulo ancho="amplio" llena aiId="asistente" etiqueta="Asistente">
      <Modal
        abierto={comoFuncionaAbierto}
        alCerrar={() => setComoFuncionaAbierto(false)}
        titulo="¿Cómo funciona el Asistente?"
        aiId="asistente.como-funciona"
      >
        <p>{AYUDA_APARTADO}</p>
        {esReal && <p>{AVISO_PRIVACIDAD}</p>}
        {esReal && <p>{AVISO_VOZ_NAVEGADOR}</p>}
      </Modal>

      {estado && !estado.listo && estado.puede_guardar_llave ? (
        <div className={estilos.contenedorSimple}>
          <header className={estilos.cabeceraSimple}>
            <h1 className={estilos.tituloApartado}>Asistente</h1>
          </header>
          <PedirLlave alGuardar={setEstado} />
        </div>
      ) : (
        <div className={estilos.panelApartado} data-ai-id="asistente.panel">
          {/* Cabecera y opciones fijas arriba del chat: ocupan todo el ancho sin encuadre */}
          <header className={estilos.cabeceraApartado}>
            <h1 className={estilos.tituloApartado}>Asistente</h1>
            <div className={estilos.accionesApartado} data-ai-id="asistente.barra-opciones">
              <Boton
                aiId="asistente.a-ventana"
                variante="secundario"
                corto="En ventana"
                onClick={asistenteAVentana}
              >
                Usar en ventana mientras trabajo
              </Boton>
              {mensajes.length > 1 && (
                <Boton
                  aiId="asistente.limpiar"
                  variante="discreto"
                  deshabilitado={enviando}
                  corto="Limpiar"
                  onClick={empezarDeNuevo}
                >
                  Limpiar conversación
                </Boton>
              )}
              <Recuerdos />
              <Boton
                aiId="asistente.como-funciona-abrir"
                variante="discreto"
                onClick={() => setComoFuncionaAbierto(true)}
              >
                ¿Cómo funciona?
              </Boton>
            </div>
          </header>
          <div className={estilos.cuerpoApartado}>
            <Conversacion prefijo="asistente" vozLocal={estado?.voz_local ?? false} />
          </div>
          {estado?.llave_guardada && estado.puede_guardar_llave && (
            <div className={estilos.pie}>
              <Nota>Usa la llave guardada en esta computadora.</Nota>
              <Boton aiId="asistente.quitar-llave" variante="discreto" onClick={quitarLlave}>
                Quitar la llave
              </Boton>
            </div>
          )}
        </div>
      )}
    </PaginaDelModulo>
  )
}

/**
 * La ventana: el mismo Asistente junto a la pantalla de trabajo, y sigue abierta al cambiar
 * de pantalla. En pantalla ancha es una columna a la derecha que no tapa nada; en teléfono y
 * tablet es una hoja abajo que se achica a su barra para llenar los datos de atrás.
 */
export function AsistenteFlotante() {
  const irA = useNavegacion((estado) => estado.irA)
  const esReal = useSesion((estado) => estado.esReal)
  const cerrar = useNavegacion((estado) => estado.cerrarAsistenteFlotante)
  const achicado = useNavegacion((estado) => estado.asistenteAchicado)
  const alternarAchicado = useNavegacion((estado) => estado.alternarAchicado)
  const { mensajes, enviando, empezarDeNuevo } = useConversacion()
  const [estado] = useEstadoAsistente()
  const [opcionesAbiertas, setOpcionesAbiertas] = useState(false)
  const [comoFuncionaAbierto, setComoFuncionaAbierto] = useState(false)
  const [vozActiva, setVozActiva] = useState(leerVozActiva)
  const panel = useRef<HTMLElement>(null)
  const vozSoportada =
    typeof window !== 'undefined' && ('speechSynthesis' in window || Boolean(estado?.voz_local))

  const cambiarVoz = (activa: boolean) => {
    setVozActiva(activa)
    guardarVozActiva(activa)
  }

  useEffect(() => {
    panel.current?.focus()
    // Con letra grande o poca pantalla, la columna del Asistente deja la página muy angosta: el
    // menú se pliega mientras está abierta y vuelve solo al cerrarla (ADR-072). En la hoja de
    // abajo (teléfono, tablet) el menú ya no ocupa el costado y no se toca
    const letraGrande =
      document.documentElement.dataset.letra !== undefined &&
      document.documentElement.dataset.letra !== 'normal'
    const enColumna = window.matchMedia?.(`(width >= ${ANCHO_COLUMNA})`).matches ?? false
    const angosta = window.matchMedia?.('(width < 85em)').matches ?? false
    if (enColumna && (letraGrande || angosta)) useNavegacion.getState().plegarMenu()
  }, [])

  // En la hoja de abajo (teléfono, tablet), tocar la pantalla de atrás la achica, como cualquier
  // hoja: no hace falta buscar «Achicar». Ese toque SOLO achica: no llega al botón de atrás (la
  // Auditora tocó «Cobrar con Yape» detrás de la hoja y se cobró). Se escucha el clic y no el
  // pointerdown, así deslizar la pantalla de atrás no la achica. En la columna de la derecha no tapa nada
  useEffect(() => {
    if (achicado) return
    const alTocar = (evento: MouseEvent) => {
      const destino = evento.target
      if (!(destino instanceof Element) || panel.current?.contains(destino)) return
      // El botón «Asistente» de la barra ya abre y cierra la ventana; tampoco interceptar modales
      if (
        destino.closest(
          '[data-ai-id="barra.asistente"], [data-modal-capa="true"], [role="dialog"][aria-modal="true"]',
        )
      )
        return
      if (!(window.matchMedia?.(`(width < ${ANCHO_COLUMNA})`).matches ?? false)) return
      evento.preventDefault()
      evento.stopPropagation()
      useNavegacion.getState().alternarAchicado()
    }
    document.addEventListener('click', alTocar, true)
    return () => document.removeEventListener('click', alTocar, true)
  }, [achicado])

  const sinLlave = estado && !estado.listo && estado.puede_guardar_llave

  return (
    <section
      ref={panel}
      className={`${estilos.ventana} ${achicado ? estilos.achicada : ''}`}
      data-ai-id="asistente-ventana"
      role="dialog"
      aria-modal="false"
      aria-labelledby="titulo-asistente-ventana"
      tabIndex={-1}
    >
      <header className={estilos.cabeceraVentana}>
        <h2 id="titulo-asistente-ventana" className={estilos.tituloVentana}>
          Asistente
        </h2>
        <div className={estilos.accionesVentana}>
          {!achicado && (
            <Boton
              aiId="asistente-ventana.opciones"
              variante="discreto"
              presionado={opcionesAbiertas}
              aria-expanded={opcionesAbiertas}
              onClick={() => setOpcionesAbiertas((antes) => !antes)}
            >
              Opciones
            </Boton>
          )}
          {/* Solo en la hoja de abajo: en la columna de la derecha no tapa nada */}
          <span className={estilos.soloHoja}>
            <Boton aiId="asistente-ventana.achicar" variante="discreto" onClick={alternarAchicado}>
              {achicado ? 'Agrandar' : 'Achicar'}
            </Boton>
          </span>
          <Boton aiId="asistente-ventana.cerrar" variante="discreto" onClick={cerrar}>
            Cerrar
          </Boton>
        </div>
      </header>
      {opcionesAbiertas && !achicado && (
        <div className={estilos.barraOpciones} data-ai-id="asistente-ventana.barra-opciones">
          {vozSoportada && (
            <Boton
              aiId="asistente-ventana.voz"
              variante="discreto"
              presionado={vozActiva}
              onClick={() => cambiarVoz(!vozActiva)}
            >
              {vozActiva ? 'Voz: sí' : 'Voz: no'}
            </Boton>
          )}
          {mensajes.length > 1 && (
            <Boton
              aiId="asistente-ventana.limpiar"
              variante="discreto"
              deshabilitado={enviando}
              onClick={() => {
                empezarDeNuevo()
                setOpcionesAbiertas(false)
              }}
            >
              Limpiar
            </Boton>
          )}
          <Recuerdos />
          <Boton
            aiId="asistente-ventana.como-funciona-abrir"
            variante="discreto"
            onClick={() => setComoFuncionaAbierto(true)}
          >
            ¿Cómo funciona?
          </Boton>
          <Boton aiId="asistente-ventana.ampliar" variante="discreto" onClick={() => irA('asistente')}>
            Pantalla completa
          </Boton>
        </div>
      )}
      <Modal
        abierto={comoFuncionaAbierto}
        alCerrar={() => setComoFuncionaAbierto(false)}
        titulo="¿Cómo funciona el Asistente?"
        aiId="asistente-ventana.como-funciona"
      >
        <p>{AYUDA_APARTADO}</p>
        {esReal && <p>{AVISO_PRIVACIDAD}</p>}
        {esReal && <p>{AVISO_VOZ_NAVEGADOR}</p>}
      </Modal>
      {sinLlave ? (
        achicado ? null : (
          <div className={estilos.cuerpoVentana}>
            <Nota>Falta configurar la llave del Asistente.</Nota>
            <Boton aiId="asistente-ventana.configurar" variante="ia" onClick={() => irA('asistente')}>
              Configurar el Asistente
            </Boton>
          </div>
        )
      ) : (
        <div className={achicado ? estilos.cuerpoAchicado : estilos.cuerpoVentana}>
          <Conversacion
            prefijo="asistente-ventana"
            vozLocal={estado?.voz_local ?? false}
            achicado={achicado}
            vozActivaControl={vozActiva}
            alCambiarVoz={cambiarVoz}
          />
        </div>
      )}
    </section>
  )
}
