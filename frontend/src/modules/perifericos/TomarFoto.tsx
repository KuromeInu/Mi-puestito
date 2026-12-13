import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Boton } from '../../ui/componentes'
import { Icono } from '../../ui/iconos'
import { activarFlashPorDefecto, type ControlFlash } from './linterna'
import estilos from './EscanearCodigo.module.css'

/**
 * Captura o carga una foto compacta del producto (máx 480 px, JPEG 0.75) usando la cámara
 * del teléfono o webcam de laptop, o eligiendo una imagen del equipo.
 */

const LADO_MAXIMO = 480
const CALIDAD_JPEG = 0.75

function comprimirImagen(
  fuente: HTMLVideoElement | HTMLImageElement,
  anchoOrig: number,
  altoOrig: number,
): string {
  const escala = Math.min(1, LADO_MAXIMO / Math.max(anchoOrig, altoOrig, 1))
  const ancho = Math.max(1, Math.round(anchoOrig * escala))
  const alto = Math.max(1, Math.round(altoOrig * escala))
  const lienzo = document.createElement('canvas')
  lienzo.width = ancho
  lienzo.height = alto
  const ctx = lienzo.getContext('2d')
  if (!ctx) return ''
  ctx.drawImage(fuente, 0, 0, ancho, alto)
  return lienzo.toDataURL('image/jpeg', CALIDAD_JPEG)
}

export function camaraFotoDisponible(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getUserMedia === 'function'
}

export function TomarFoto({
  aiId,
  foto,
  alCambiar,
  etiqueta = 'Tomar foto del producto',
  mostrarVistaPrevia = true,
}: {
  aiId: string
  foto: string | null
  alCambiar: (foto: string | null) => void
  etiqueta?: string
  /** False cuando el botón va al lado del campo Nombre y la miniatura se muestra aparte debajo */
  mostrarVistaPrevia?: boolean
}) {
  const [abierto, setAbierto] = useState(false)
  const entradaArchivo = useRef<HTMLInputElement>(null)
  const hayCamara = camaraFotoDisponible()

  const alElegirArchivo = (evento: ChangeEvent<HTMLInputElement>) => {
    const archivo = evento.target.files?.[0]
    evento.target.value = ''
    if (!archivo) return
    const lector = new FileReader()
    lector.onload = () => {
      const url = typeof lector.result === 'string' ? lector.result : ''
      if (!url) return
      const img = new Image()
      img.onload = () => {
        const reducida = comprimirImagen(
          img,
          img.naturalWidth || LADO_MAXIMO,
          img.naturalHeight || LADO_MAXIMO,
        )
        if (reducida) alCambiar(reducida)
      }
      img.src = url
    }
    lector.readAsDataURL(archivo)
  }

  return (
    <div className={estilos.fotoControl}>
      {mostrarVistaPrevia && foto && (
        <img src={foto} alt="Foto del producto" className={estilos.miniatura} data-ai-id={`${aiId}-vista`} />
      )}
      <button
        type="button"
        className={estilos.botonIcono}
        data-ai-id={aiId}
        aria-label={etiqueta}
        title={etiqueta}
        onClick={() => (hayCamara ? setAbierto(true) : entradaArchivo.current?.click())}
      >
        <Icono nombre="camara" tamano="1.6rem" />
      </button>
      <input
        ref={entradaArchivo}
        type="file"
        accept="image/*"
        capture="environment"
        className={estilos.archivoOculto}
        aria-hidden="true"
        tabIndex={-1}
        onChange={alElegirArchivo}
      />
      {mostrarVistaPrevia && foto && (
        <Boton aiId={`${aiId}-quitar`} variante="discreto" onClick={() => alCambiar(null)}>
          Quitar foto
        </Boton>
      )}
      {abierto && (
        <VisorFoto
          aiId={`${aiId}-visor`}
          onCapturar={(dataUrl) => {
            setAbierto(false)
            alCambiar(dataUrl)
          }}
          alElegirArchivo={() => {
            setAbierto(false)
            entradaArchivo.current?.click()
          }}
          onCerrar={() => setAbierto(false)}
        />
      )}
    </div>
  )
}

function VisorFoto({
  aiId,
  onCapturar,
  alElegirArchivo,
  onCerrar,
}: {
  aiId: string
  onCapturar: (foto: string) => void
  alElegirArchivo: () => void
  onCerrar: () => void
}) {
  const video = useRef<HTMLVideoElement>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [controlFlash, setControlFlash] = useState<ControlFlash | null>(null)
  const [flashActivo, setFlashActivo] = useState(false)

  useEffect(() => {
    let flujo: MediaStream | null = null
    let activo = true
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      .then(async (abierto) => {
        flujo = abierto
        if (!activo || !video.current) {
          abierto.getTracks().forEach((pista) => pista.stop())
          return
        }
        video.current.srcObject = abierto
        await video.current.play().catch(() => {})
        const control = await activarFlashPorDefecto(abierto)
        if (activo) {
          setControlFlash(control)
          setFlashActivo(control.flashActivo)
        }
      })
      .catch(() => {
        if (activo) setAviso('No pude abrir la cámara. Puedes elegir una foto guardada.')
      })
    return () => {
      activo = false
      flujo?.getTracks().forEach((pista) => pista.stop())
    }
  }, [])

  const alternarFlash = async () => {
    if (!controlFlash) return
    const siguiente = !flashActivo
    const aplicado = await controlFlash.cambiarFlash(siguiente)
    setFlashActivo(siguiente ? aplicado : false)
  }

  const capturar = () => {
    const nodo = video.current
    if (!nodo) return
    const dataUrl = comprimirImagen(nodo, nodo.videoWidth || LADO_MAXIMO, nodo.videoHeight || LADO_MAXIMO)
    if (dataUrl) onCapturar(dataUrl)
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
          Toma una foto del producto
        </h2>
        {aviso ? (
          <p className={estilos.aviso} role="alert">
            {aviso}
          </p>
        ) : (
          <video
            ref={video}
            className={estilos.video}
            muted
            playsInline
            aria-label="Vista previa de cámara"
          />
        )}
        <div className={estilos.accionesVisor}>
          {!aviso && (
            <Boton aiId={`${aiId}-capturar`} onClick={capturar}>
              Tomar foto
            </Boton>
          )}
          {controlFlash?.soportaFlash && !aviso && (
            <Boton aiId={`${aiId}-flash`} variante="secundario" onClick={() => void alternarFlash()}>
              {flashActivo ? 'Apagar flash' : 'Encender flash'}
            </Boton>
          )}
          <Boton aiId={`${aiId}-archivo`} variante="secundario" onClick={alElegirArchivo}>
            Elegir archivo
          </Boton>
          <Boton aiId={`${aiId}-cancelar`} variante="discreto" onClick={onCerrar}>
            Cancelar
          </Boton>
        </div>
      </div>
    </div>
  )
}
