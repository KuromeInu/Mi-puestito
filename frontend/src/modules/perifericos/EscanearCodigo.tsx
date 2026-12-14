import { useEffect, useRef, useState } from 'react'
import { Boton, Nota } from '../../ui/componentes'
import { Icono } from '../../ui/iconos'
import {
  activarFlashPorDefecto,
  configurarOpticaEscaneo,
  type ControlFlash,
  type ControlOptica,
} from './linterna'
import { validarCodigoParaTipo, type TipoCodigoEsperado } from './validarCodigo'
import estilos from './EscanearCodigo.module.css'

/**
 * Escanear un código de barras o QR con la cámara del celular, tablet o webcam de laptop (D-30).
 *
 * Usa `BarcodeDetector` nativo si el navegador lo trae (Chrome Android); en computadora o Firefox
 * usa `@zxing/browser` local (offline, sin enviar imágenes fuera del dispositivo).
 */

interface Detector {
  detect: (fuente: HTMLVideoElement) => Promise<{ rawValue: string }[]>
}
type ConstructorDetector = new (opciones?: { formats?: string[] }) => Detector

/** Formatos de productos (EAN/UPC), etiquetas internas (Code 128) y QR de los estantes */
export const FORMATOS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code']
const CADA_MS = 250

function detectorDelNavegador(): ConstructorDetector | null {
  const ventana = window as unknown as { BarcodeDetector?: ConstructorDetector }
  return ventana.BarcodeDetector ?? null
}

export function escanerSoportado(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getUserMedia === 'function'
}

const AVISOS: Record<string, string> = {
  NotAllowedError:
    'El navegador no dejó usar la cámara. Puedes permitirlo en el candado de la barra de direcciones.',
  NotFoundError: 'No encontré una cámara en este equipo.',
  NotReadableError: 'Otra aplicación está usando la cámara. Ciérrala e inténtalo de nuevo.',
}

export function EscanearCodigo({
  aiId,
  alEncontrar,
  etiqueta = 'Escanear con la cámara',
  mantenerAbierto = false,
  resumenContinuo,
  mostrarTexto = false,
  tipoEsperado = 'cualquiera',
}: {
  aiId: string
  /** El código leído, sin espacios a los lados */
  alEncontrar: (codigo: string) => void
  etiqueta?: string
  /** True al inventariar unidad por unidad en un stand sin cerrar el visor */
  mantenerAbierto?: boolean
  /** Conteo o mensaje en vivo visible mientras `mantenerAbierto` está activo */
  resumenContinuo?: string
  /** True cuando el botón vive en una fila de acciones con texto visible junto al ícono */
  mostrarTexto?: boolean
  /** Restringe si se espera código de barras de producto o QR de stand/puesto */
  tipoEsperado?: TipoCodigoEsperado
}) {
  const [abierto, setAbierto] = useState(false)
  if (!escanerSoportado()) return null
  return (
    <>
      <button
        type="button"
        className={mostrarTexto ? `${estilos.botonIcono} ${estilos.botonTexto}` : estilos.botonIcono}
        data-ai-id={aiId}
        aria-label={etiqueta}
        title={etiqueta}
        onClick={() => setAbierto(true)}
      >
        <Icono nombre="codigoBarras" tamano="1.6rem" />
        {mostrarTexto && <span>{etiqueta}</span>}
      </button>
      {abierto && (
        <VisorCamara
          aiId={`${aiId}-visor`}
          mantenerAbierto={mantenerAbierto}
          resumenContinuo={resumenContinuo}
          tipoEsperado={tipoEsperado}
          alEncontrar={(codigo) => {
            if (!mantenerAbierto) setAbierto(false)
            alEncontrar(codigo)
          }}
          alCerrar={() => setAbierto(false)}
        />
      )}
    </>
  )
}

const PAUSA_MISMO_CODIGO_MS = 1200

function VisorCamara({
  aiId,
  mantenerAbierto = false,
  resumenContinuo,
  tipoEsperado = 'cualquiera',
  alEncontrar,
  alCerrar,
}: {
  aiId: string
  mantenerAbierto?: boolean
  resumenContinuo?: string
  tipoEsperado?: TipoCodigoEsperado
  alEncontrar: (codigo: string) => void
  alCerrar: () => void
}) {
  const video = useRef<HTMLVideoElement>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [avisoLectura, setAvisoLectura] = useState<string | null>(null)
  const [controlFlash, setControlFlash] = useState<ControlFlash | null>(null)
  const [flashActivo, setFlashActivo] = useState(false)
  const [controlOptica, setControlOptica] = useState<ControlOptica | null>(null)
  const [zoomActivo, setZoomActivo] = useState(false)
  const [enfoqueCerca, setEnfoqueCerca] = useState(false)
  const llamadas = useRef({ alEncontrar, tipoEsperado })
  llamadas.current = { alEncontrar, tipoEsperado }
  const ultimoCodigo = useRef<{ codigo: string; instante: number }>({ codigo: '', instante: 0 })
  const ultimoRechazo = useRef<{ codigo: string; instante: number }>({ codigo: '', instante: 0 })

  useEffect(() => {
    let flujo: MediaStream | null = null
    let reloj: ReturnType<typeof setTimeout> | null = null
    let detenerZxing: (() => void) | null = null
    let activo = true
    let cuadro = 0
    const canvasRoi = document.createElement('canvas')
    const Detector = detectorDelNavegador()
    const detector = Detector ? new Detector({ formats: FORMATOS }) : null

    const entregar = (codigo: string): boolean => {
      const limpio = codigo.trim()
      if (!activo || !limpio) return false
      const errorTipo = validarCodigoParaTipo(limpio, llamadas.current.tipoEsperado)
      if (errorTipo) {
        const ahora = Date.now()
        if (ultimoRechazo.current.codigo !== limpio || ahora - ultimoRechazo.current.instante >= 1000) {
          ultimoRechazo.current = { codigo: limpio, instante: ahora }
          setAvisoLectura(errorTipo)
        }
        return false
      }
      setAvisoLectura(null)
      if (mantenerAbierto) {
        const ahora = Date.now()
        if (
          ultimoCodigo.current.codigo === limpio &&
          ahora - ultimoCodigo.current.instante < PAUSA_MISMO_CODIGO_MS
        ) {
          return false
        }
        ultimoCodigo.current = { codigo: limpio, instante: ahora }
        llamadas.current.alEncontrar(limpio)
        return true
      }
      activo = false
      llamadas.current.alEncontrar(limpio)
      return true
    }

    const abrirCamara = async (): Promise<MediaStream> => {
      try {
        return await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        })
      } catch {
        return navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        })
      }
    }

    abrirCamara()
      .then(async (abierto) => {
        flujo = abierto
        if (!activo || !video.current) {
          abierto.getTracks().forEach((pista) => pista.stop())
          return
        }
        const elementoVideo = video.current
        elementoVideo.srcObject = abierto
        await elementoVideo.play().catch(() => {})
        const control = await activarFlashPorDefecto(abierto)
        const optica = await configurarOpticaEscaneo(abierto)
        if (activo) {
          setControlFlash(control)
          setFlashActivo(control.flashActivo)
          setControlOptica(optica)
          setZoomActivo(optica.zoomActivo)
        }

        if (detector) {
          const buscar = async () => {
            if (!activo || !video.current) return
            try {
              const v = video.current
              let fuente: HTMLVideoElement | HTMLCanvasElement = v
              // En 2 de cada 3 cuadros recorta al centro (ignora textos distractores alrededor del barcode)
              if (cuadro % 3 !== 2 && v.videoWidth > 0 && v.videoHeight > 0) {
                const rw = Math.round(v.videoWidth * 0.78)
                const rh = Math.round(v.videoHeight * 0.48)
                const rx = Math.round((v.videoWidth - rw) / 2)
                const ry = Math.round((v.videoHeight - rh) / 2)
                if (canvasRoi.width !== rw || canvasRoi.height !== rh) {
                  canvasRoi.width = rw
                  canvasRoi.height = rh
                }
                const ctx = canvasRoi.getContext('2d')
                if (ctx) {
                  ctx.drawImage(v, rx, ry, rw, rh, 0, 0, rw, rh)
                  fuente = canvasRoi
                }
              }
              cuadro += 1
              const [hallado] = await detector.detect(fuente as HTMLVideoElement)
              if (hallado?.rawValue.trim()) {
                const aceptado = entregar(hallado.rawValue)
                if (aceptado && !mantenerAbierto) return
              }
            } catch {
              // Un cuadro sin imagen todavía: se intenta con el siguiente
            }
            if (activo) reloj = setTimeout(() => void buscar(), CADA_MS)
          }
          void buscar()
          return
        }

        // Respaldo offline para navegadores sin BarcodeDetector nativo (desktop / Firefox)
        const { BrowserMultiFormatReader } = await import('@zxing/browser')
        if (!activo) return
        const lector = new BrowserMultiFormatReader()
        const controles = await lector.decodeFromStream(abierto, elementoVideo, (resultado) => {
          const texto = resultado?.getText()
          if (texto?.trim()) entregar(texto)
        })
        detenerZxing = () => controles.stop()
      })
      .catch((error: unknown) => {
        const nombre = error instanceof Error ? error.name : ''
        setAviso(AVISOS[nombre] ?? 'No pude abrir la cámara. Escribe el código a mano.')
      })

    return () => {
      activo = false
      if (reloj) clearTimeout(reloj)
      detenerZxing?.()
      flujo?.getTracks().forEach((pista) => pista.stop())
    }
  }, [mantenerAbierto])

  const alternarFlash = async () => {
    if (!controlFlash) return
    const siguiente = !flashActivo
    const aplicado = await controlFlash.cambiarFlash(siguiente)
    setFlashActivo(siguiente ? aplicado : false)
  }

  const alternarZoom = async () => {
    if (!controlOptica) return
    setZoomActivo(await controlOptica.alternarZoom())
  }

  const alternarMacro = async () => {
    if (!controlOptica) return
    if (enfoqueCerca) {
      await controlOptica.reenfocar()
      setEnfoqueCerca(false)
    } else {
      const aplicado = await controlOptica.alternarEnfoqueCerca()
      setEnfoqueCerca(aplicado)
    }
  }

  const titulo =
    tipoEsperado === 'producto'
      ? 'Apunta al código de barras del producto'
      : tipoEsperado === 'stand'
        ? 'Apunta al QR del stand o puesto'
        : 'Apunta la cámara al código'

  return (
    <div className={estilos.fondo}>
      <div
        className={estilos.visor}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${aiId}-titulo`}
        data-ai-id={aiId}
      >
        <h2 id={`${aiId}-titulo`} className={estilos.titulo}>
          {titulo}
        </h2>
        {aviso ? (
          <p className={estilos.aviso} role="alert">
            {aviso}
          </p>
        ) : (
          <div className={estilos.marcoVideo} onClick={() => void controlOptica?.reenfocar()}>
            <video ref={video} className={estilos.video} muted playsInline aria-label="Lo que ve la cámara" />
            <div className={estilos.guiaEscaneo} aria-hidden="true" />
          </div>
        )}
        {avisoLectura && !aviso && (
          <p className={estilos.aviso} role="alert" data-ai-id={`${aiId}-rechazado`}>
            {avisoLectura}
          </p>
        )}
        {!aviso && (
          <Nota>
            Centra el código dentro del recuadro (a unos 15–20 cm). Toca la imagen si se ve borroso.
          </Nota>
        )}
        {resumenContinuo && <Nota>{resumenContinuo}</Nota>}
        <div className={estilos.accionesVisor}>
          {controlFlash?.soportaFlash && !aviso && (
            <Boton aiId={`${aiId}-flash`} variante="secundario" onClick={() => void alternarFlash()}>
              {flashActivo ? 'Apagar flash' : 'Encender flash'}
            </Boton>
          )}
          {controlOptica?.soportaZoom && !aviso && (
            <Boton aiId={`${aiId}-zoom`} variante="secundario" onClick={() => void alternarZoom()}>
              {zoomActivo ? 'Zoom 1×' : 'Zoom 2×'}
            </Boton>
          )}
          {controlOptica?.soportaEnfoque && !aviso && (
            <Boton
              aiId={`${aiId}-reenfocar`}
              variante="secundario"
              onClick={() => void controlOptica.reenfocar()}
            >
              Reenfocar
            </Boton>
          )}
          {controlOptica?.soportaMacro && !aviso && (
            <Boton aiId={`${aiId}-macro`} variante="secundario" onClick={() => void alternarMacro()}>
              {enfoqueCerca ? 'Autoenfoque' : 'Enfoque cerca'}
            </Boton>
          )}
          <button
            type="button"
            className={estilos.botonCerrar}
            data-ai-id={`${aiId}-cancelar`}
            onClick={alCerrar}
          >
            {aviso ? 'Cerrar' : mantenerAbierto ? 'Listo' : 'Cancelar'}
          </button>
        </div>
      </div>
    </div>
  )
}
