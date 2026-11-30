"use client";

import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Alerta } from "@/componentes/interfaz/Alerta";
import { CapturaContinua } from "@/lib/captura-continua";
import {
  leerImagenCarril,
  procesarImagenCarril,
  type EstadoCarril,
  type LecturaEnVivo,
} from "@/lib/carril";
import { mensajeDeErrorApi } from "@/lib/mensaje-error-api";
import type { ControlOperacionCarril } from "@/lib/usar-operacion-carril";
import { capturarFotograma } from "./capturar-fotograma";
import estilos from "./Carril.module.css";

const INTERVALO_LECTURA_MS = 1500;
const formatoConfianzaEnVivo = new Intl.NumberFormat("es-CO", {
  style: "percent",
  maximumFractionDigits: 1,
});

function detener(stream: MediaStream | null) {
  stream?.getTracks().forEach((pista) => pista.stop());
}

const etiquetasResultado = {
  AUTORIZADO: "Lectura completada",
  RECHAZADO: "Operación rechazada",
  REQUIERE_LECTURA_MANUAL: "Revisar lectura",
} satisfies Record<
  NonNullable<EstadoCarril["ultimoResultado"]>["resultado"],
  string
>;

/** La cámara solo se solicita por acción del operador y nunca envía audio. */
export function CapturaCamara({
  sentido,
  vehiculoPresente,
  idLlegadaSimulada,
  lecturaContinuaHabilitada,
  operacion: controlOperacion,
  resumen,
  validacionManual,
}: {
  sentido: "ENTRADA" | "SALIDA";
  vehiculoPresente: boolean | null;
  idLlegadaSimulada?: string;
  lecturaContinuaHabilitada: boolean;
  operacion: ControlOperacionCarril;
  resumen: ReactNode;
  validacionManual: (placaEnVivo: string | null | undefined) => ReactNode;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const generacion = useRef(0);
  const solicitud = useRef<AbortController | null>(null);
  const ocupado = useRef(false);
  const presenciaAtendida = useRef<string | true | null>(null);
  const capturaContinua = useRef(new CapturaContinua());
  const llegadaContinua = useRef<string | undefined>(undefined);
  const [automatica, setAutomatica] = useState(false);
  const [fase, setFase] = useState<"apagada" | "solicitando" | "activa">(
    "apagada",
  );
  const [listo, setListo] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultado, setResultado] = useState<{
    sentido: typeof sentido;
    detalle: NonNullable<EstadoCarril["ultimoResultado"]>;
  } | null>(null);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [lecturaEnVivo, setLecturaEnVivo] = useState<LecturaEnVivo | null>(null);
  const [errorEnVivo, setErrorEnVivo] = useState<string | null>(null);
  const operacion = sentido === "ENTRADA" ? "entrada" : "salida";

  // El sensor físico usa el paso de libre a ocupado. El simulador identifica
  // cada llegada, aunque el carril siga ocupado entre dos capturas.
  const presenciaActual =
    vehiculoPresente === true
      ? (idLlegadaSimulada ?? (lecturaContinuaHabilitada ? null : true))
      : null;
  const mostrarLecturaEnVivo = lecturaContinuaHabilitada && automatica && fase === "activa";
  const leerEnVivo = mostrarLecturaEnVivo && listo && controlOperacion.origen === null;

  const comprobarCapturaAutomatica = useEffectEvent(() => {
    if (lecturaContinuaHabilitada) {
      if (idLlegadaSimulada && idLlegadaSimulada !== llegadaContinua.current) {
        llegadaContinua.current = idLlegadaSimulada;
        capturaContinua.current.reiniciar();
      }
      if (controlOperacion.origen === "manual" && lecturaEnVivo?.placa)
        capturaContinua.current.atender(lecturaEnVivo.placa, sentido);
      return;
    }
    if (vehiculoPresente === false && presenciaAtendida.current === true)
      presenciaAtendida.current = null;
    if (controlOperacion.origen === "manual" && presenciaActual !== null)
      presenciaAtendida.current = presenciaActual;
    if (
      automatica &&
      presenciaActual !== null &&
      presenciaActual !== presenciaAtendida.current &&
      fase === "activa" &&
      listo &&
      controlOperacion.origen === null &&
      !ocupado.current
    ) {
      void capturar();
    }
  });

  useEffect(() => {
    comprobarCapturaAutomatica();
  }, [
    vehiculoPresente,
    presenciaActual,
    automatica,
    fase,
    listo,
    enviando,
    controlOperacion.origen,
    idLlegadaSimulada,
    lecturaContinuaHabilitada,
  ]);

  const procesarLecturaAutomatica = useEffectEvent(
    async (imagen: Blob, lectura: LecturaEnVivo, destino: typeof sentido) => {
      if (
        destino !== sentido ||
        !automatica ||
        !lecturaContinuaHabilitada ||
        fase !== "activa" ||
        controlOperacion.origen !== null ||
        ocupado.current
      ) return;
      capturaContinua.current.observar(lectura.placa);
      if (lectura.placa && capturaContinua.current.pendiente(lectura.placa, destino))
        await capturar(imagen, lectura);
    },
  );

  useEffect(
    () => () => {
      generacion.current++;
      detener(stream.current);
      solicitud.current?.abort();
    },
    [],
  );

  useEffect(() => {
    if (!leerEnVivo) return;
    const control = new AbortController();
    let temporizador: ReturnType<typeof setTimeout>;

    async function leerFotograma() {
      const visor = video.current;
      if (visor && stream.current?.active && document.visibilityState === "visible") {
        try {
          const imagen = await capturarFotograma(visor);
          if (control.signal.aborted) return;
          const lectura = await leerImagenCarril(
            imagen,
            AbortSignal.any([control.signal, AbortSignal.timeout(7000)]),
          );
          if (!control.signal.aborted) {
            setLecturaEnVivo(lectura);
            setErrorEnVivo(null);
            await procesarLecturaAutomatica(imagen, lectura, sentido);
          }
        } catch (fallo) {
          if (!control.signal.aborted) {
            setLecturaEnVivo(null);
            setErrorEnVivo(mensajeDeErrorApi(fallo, "No se pudo leer la placa en vivo."));
          }
        }
      }
      if (!control.signal.aborted)
        temporizador = setTimeout(() => void leerFotograma(), INTERVALO_LECTURA_MS);
    }

    void leerFotograma();
    return () => {
      control.abort();
      clearTimeout(temporizador);
    };
  }, [leerEnVivo, sentido]);

  function apagar() {
    generacion.current++;
    detener(stream.current);
    stream.current = null;
    if (video.current) video.current.srcObject = null;
    setListo(false);
    setLecturaEnVivo(null);
    setErrorEnVivo(null);
    setFase("apagada");
  }

  async function activar() {
    if (fase !== "apagada") return;
    setError(null);
    setResultado(null);
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setError(
        "La cámara requiere localhost o HTTPS y un navegador compatible.",
      );
      return;
    }
    const intento = ++generacion.current;
    setFase("solicitando");
    try {
      const nuevo = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } },
      });
      if (intento !== generacion.current) {
        detener(nuevo);
        return;
      }
      stream.current = nuevo;
      nuevo.getVideoTracks().forEach((pista) =>
        pista.addEventListener(
          "ended",
          () => {
            if (intento === generacion.current) {
              apagar();
              setError("La cámara se desconectó. Actívala de nuevo.");
            }
          },
          { once: true },
        ),
      );
      if (!video.current) {
        detener(nuevo);
        return;
      }
      video.current.srcObject = nuevo;
      await video.current.play();
      if (intento !== generacion.current) return;
      setFase("activa");
    } catch (fallo) {
      if (intento !== generacion.current) return;
      apagar();
      const nombre = fallo instanceof DOMException ? fallo.name : "";
      setError(
        nombre === "NotAllowedError" || nombre === "SecurityError"
          ? "No hay permiso para usar la cámara. Autorízala en tu navegador e intenta de nuevo."
          : nombre === "NotFoundError"
            ? "No encontramos una cámara disponible."
            : "No pudimos iniciar la cámara. Comprueba que no esté ocupada e intenta de nuevo.",
      );
    }
  }

  async function capturar(
    imagenSeleccionada?: Blob,
    lecturaPrevia?: LecturaEnVivo,
  ) {
    const visor = video.current;
    if (ocupado.current) return;
    if (!imagenSeleccionada && (!visor || !listo || !stream.current?.active))
      return;
    if (!controlOperacion.iniciar("captura")) return;
    ocupado.current = true;
    // También cubre los envíos manuales para no duplicarlos automáticamente.
    if (presenciaActual !== null) presenciaAtendida.current = presenciaActual;
    const control = new AbortController();
    solicitud.current = control;
    const destino = sentido;
    const nombre = destino === "ENTRADA" ? "Entrada" : "Salida";
    setEnviando(true);
    setError(null);
    setResultado(null);
    try {
      const origen = imagenSeleccionada ?? visor;
      if (!origen) throw new Error("Video no disponible");
      const imagen = origen instanceof Blob ? origen : await capturarFotograma(origen);
      if (control.signal.aborted) return;
      if (lecturaContinuaHabilitada) {
        const lectura = lecturaPrevia ?? await leerImagenCarril(
          imagen,
          AbortSignal.any([control.signal, AbortSignal.timeout(7000)]),
        );
        if (control.signal.aborted) return;
        if (lectura.placa)
          capturaContinua.current.atender(lectura.placa, destino);
      }
      const respuesta = await procesarImagenCarril(
        destino,
        imagen,
        AbortSignal.any([control.signal, AbortSignal.timeout(20000)]),
      );
      if (!control.signal.aborted)
        setResultado({ sentido: destino, detalle: respuesta });
    } catch (fallo) {
      if (!control.signal.aborted)
        setError(
          mensajeDeErrorApi(
            fallo,
            `${nombre}: no pudimos confirmar el resultado. La operación pudo registrarse; revisa el estado del carril antes de repetirla.`,
          ),
        );
    } finally {
      controlOperacion.finalizar();
      ocupado.current = false;
      solicitud.current = null;
      if (!control.signal.aborted) setEnviando(false);
    }
  }

  const lecturaActual =
    resultado?.sentido === sentido ? resultado.detalle : null;
  return (
    <div className={estilos.capturaCamara}>
      <div className={estilos.resumenCaptura}>
        {mostrarLecturaEnVivo ? (
          <dl className={estilos.datosLectura} role="status" aria-atomic="true">
            <div>
              <dt>Placa en cámara</dt>
              <dd className={lecturaEnVivo?.placa ? estilos.placaLeida : undefined}>
                {lecturaEnVivo?.placa ?? (errorEnVivo ? "No disponible" : "Buscando placa…")}
              </dd>
            </div>
            <div>
              <dt>Confianza</dt>
              <dd>
                {lecturaEnVivo?.placa
                  ? formatoConfianzaEnVivo.format(lecturaEnVivo.confianza)
                  : "—"}
              </dd>
            </div>
          </dl>
        ) : resumen}
        <div
          role="status"
          aria-atomic="true"
          className={estilos.resultadoCaptura}
        >
          {enviando && <p>Procesando captura…</p>}
          {lecturaActual && (
            <>
              <strong data-resultado={lecturaActual.resultado}>
                {etiquetasResultado[lecturaActual.resultado]}
              </strong>
              <p>
                {sentido === "ENTRADA" ? "Entrada" : "Salida"}:{" "}
                {lecturaActual.motivo}
              </p>
            </>
          )}
        </div>
        {error && <Alerta tono="peligro">{error}</Alerta>}
        {mostrarLecturaEnVivo && errorEnVivo && !error && (
          <Alerta tono="peligro">{errorEnVivo}</Alerta>
        )}
      </div>
      <div className={estilos.fuenteCaptura}>
        <div className={estilos.visor}>
          <video
            ref={video}
            className={estilos.videoCamara}
            aria-label="Vista en vivo del carril"
            autoPlay
            muted
            playsInline
            hidden={fase === "apagada"}
            onLoadedData={() => setListo(true)}
            onEnded={() => {
              apagar();
              setError("La cámara se desconectó. Actívala de nuevo.");
            }}
          />
          {fase === "apagada" && (
            <p>Cámara apagada. Actívala para preparar una captura.</p>
          )}
          {fase === "solicitando" && (
            <p role="status">Esperando acceso a la cámara…</p>
          )}
        </div>
        <div className={estilos.controlesCamara}>
          {fase === "apagada" ? (
            <button
              type="button"
              className="boton-secundario"
              onClick={() => void activar()}
            >
              Activar cámara
            </button>
          ) : (
            <button
              type="button"
              className="boton-secundario"
              disabled={enviando}
              onClick={apagar}
            >
              Apagar cámara
            </button>
          )}
          <button
            type="button"
            className="boton-primario"
            disabled={
              fase !== "activa" || !listo || controlOperacion.origen !== null
            }
            onClick={() => void capturar()}
          >
            {enviando ? "Procesando captura…" : `Capturar ${operacion}`}
          </button>
        </div>
      </div>
      {validacionManual(mostrarLecturaEnVivo ? (lecturaEnVivo?.placa ?? null) : undefined)}
      <div className={estilos.opcionesCaptura}>
        <label className={estilos.capturaAutomatica}>
          <input
            type="checkbox"
            checked={automatica}
            onChange={(evento) => {
              setAutomatica(evento.target.checked);
              setLecturaEnVivo(null);
              setErrorEnVivo(null);
            }}
            aria-describedby="ayuda-captura-automatica"
          />
          {lecturaContinuaHabilitada
            ? "Lectura automática de placas"
            : "Captura automática al detectar vehículo"}
        </label>
        <p id="ayuda-captura-automatica" className={estilos.nota}>
          {lecturaContinuaHabilitada
            ? 'La placa se actualiza continuamente. Dos lecturas consecutivas de la misma placa procesan la ' + operacion + ' una sola vez; la API valida cupos, lectura y cobros antes de ordenar la barrera. Las lecturas dudosas requieren confirmación manual.'
            : 'La cámara captura cuando recibe la señal de presencia. En el simulador, pulsa «Simular llegada de vehículo» por cada llegada.'}
        </p>
        <div className={estilos.cargaImagen}>
          <label htmlFor="imagen-alternativa">Imagen alternativa</label>
          <p id="ayuda-imagen" className={estilos.nota}>
            Si no puedes usar la cámara, selecciona una imagen JPEG, PNG o WebP de
            hasta 5 MiB y confirma su envío.
          </p>
          <input
            id="imagen-alternativa"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-describedby="ayuda-imagen"
            disabled={controlOperacion.origen !== null}
            onChange={(evento) => {
              const seleccionado = evento.target.files?.[0] ?? null;
              setArchivo(null);
              setError(null);
              setResultado(null);
              if (!seleccionado) return;
              if (
                !["image/jpeg", "image/png", "image/webp"].includes(
                  seleccionado.type,
                )
              ) {
                setError("Selecciona una imagen JPEG, PNG o WebP.");
                evento.target.value = "";
                return;
              }
              if (
                seleccionado.size === 0 ||
                seleccionado.size > 5 * 1024 * 1024
              ) {
                setError("La imagen debe contener datos y no superar 5 MiB.");
                evento.target.value = "";
                return;
              }
              setArchivo(seleccionado);
            }}
          />
          <button
            type="button"
            className="boton-secundario"
            disabled={!archivo || controlOperacion.origen !== null}
            onClick={() => archivo && void capturar(archivo)}
          >
            {enviando ? "Procesando imagen…" : `Enviar imagen para ${operacion}`}
          </button>
        </div>
      </div>
    </div>
  );
}
