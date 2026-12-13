import { useEffect, useRef, useState } from 'react'
import { Boton, Nota } from '../../ui/componentes'
import { Icono } from '../../ui/iconos'
import { activarFlashPorDefecto, type ControlFlash } from './linterna'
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
}: {
  aiId: string
  /** El código leído, sin espacios a los lados */
  alEncontrar: (codigo: string) => void
  etiqueta?: string
  /** True al inventariar unidad por unidad en un stand sin cerrar el visor */
  mantenerAbierto?: boolean
  /** Conteo o mensaje en vivo visible mientras `mantenerAbierto` está activo */
  resumenContinuo?: string
}) {
  const [abierto, setAbierto] = useState(false)
  if (!escanerSoportado()) return null
  return (
    <>
      <button
        type="button"
        className={estilos.botonIcono}
        data-ai-id={aiId}
        aria-label={etiqueta}
        title={etiqueta}
        onClick={() => setAbierto(true)}
      >
        <Icono nombre="codigoBarras" tamano="1.6rem" />
      </button>
      {abierto && (
        <VisorCamara
          aiId={`${aiId}-visor`}
          mantenerAbierto={mantenerAbierto}
          resumenContinuo={resumenContinuo}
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
  alEncontrar,
  alCerrar,
}: {
  aiId: string
  mantenerAbierto?: boolean
  resumenContinuo?: string
  alEncontrar: (codigo: string) => void
  alCerrar: () => void
}) {
  const video = useRef<HTMLVideoElement>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [controlFlash, setControlFlash] = useState<ControlFlash | null>(null)
  const [flashActivo, setFlashActivo] = useState(false)
  const llamadas = useRef({ alEncontrar })
  llamadas.current = { alEncontrar }
  const ultimoCodigo = useRef<{ codigo: string; instante: number }>({ codigo: '', instante: 0 })

  useEffect(() => {
    let flujo: MediaStream | null = null
    let reloj: ReturnType<typeof setTimeout> | null = null
    let detenerZxing: (() => void) | null = null
    let activo = true
    const Detector = detectorDelNavegador()
    const detector = Detector ? new Detector({ formats: FORMATOS }) : null

    const entregar = (codigo: string) => {
      const limpio = codigo.trim()
      if (!activo || !limpio) return
      if (mantenerAbierto) {
        const ahora = Date.now()
        if (
          ultimoCodigo.current.codigo === limpio &&
          ahora - ultimoCodigo.current.instante < PAUSA_MISMO_CODIGO_MS
        ) {
          return
        }
        ultimoCodigo.current = { codigo: limpio, instante: ahora }
        llamadas.current.alEncontrar(limpio)
        return
      }
      activo = false
      llamadas.current.alEncontrar(limpio)
    }

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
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
        if (activo) {
          setControlFlash(control)
          setFlashActivo(control.flashActivo)
        }

        if (detector) {
          const buscar = async () => {
            if (!activo || !video.current) return
            try {
              const [hallado] = await detector.detect(video.current)
              if (hallado?.rawValue.trim()) {
                entregar(hallado.rawValue)
                if (!mantenerAbierto) return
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
          Apunta la cámara al código
        </h2>
        {aviso ? (
          <p className={estilos.aviso} role="alert">
            {aviso}
          </p>
        ) : (
          <video ref={video} className={estilos.video} muted playsInline aria-label="Lo que ve la cámara" />
        )}
        {resumenContinuo && <Nota>{resumenContinuo}</Nota>}
        <div className={estilos.accionesVisor}>
          {controlFlash?.soportaFlash && !aviso && (
            <Boton aiId={`${aiId}-flash`} variante="secundario" onClick={() => void alternarFlash()}>
              {flashActivo ? 'Apagar flash' : 'Encender flash'}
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
