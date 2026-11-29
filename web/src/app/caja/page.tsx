"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Cabecera } from "@/componentes/Cabecera";
import { Alerta } from "@/componentes/interfaz/Alerta";
import { CampoFormulario } from "@/componentes/interfaz/CampoFormulario";
import {
  buscarPendientes,
  monedaCaja,
  registrarPagoEfectivo,
  registrarPagoTarjeta,
  type ReciboTarjeta as DatosRecibo,
  type TarjetaPrueba,
  type CobroCaja,
  type ResultadoPagoCaja,
} from "@/lib/caja";
import { mensajeDeErrorApi } from "@/lib/mensaje-error-api";
import { PasarelaTarjeta } from "./PasarelaTarjeta";
import { ReciboTarjeta } from "./ReciboTarjeta";
import { ConsultarRecibo, guardarReferenciaTarjeta } from "./ConsultarRecibo";
import { DetalleCobro } from "./DetalleCobro";
import estilos from "./Caja.module.css";

type EstadoBusqueda = "inicial" | "buscando" | "resultado" | "error";

export default function CajaPage() {
  const [placa, setPlaca] = useState("");
  const [placaConsultada, setPlacaConsultada] = useState("");
  const [estado, setEstado] = useState<EstadoBusqueda>("inicial");
  const [error, setError] = useState<string | null>(null);
  const [cobros, setCobros] = useState<CobroCaja[]>([]);
  const [seleccion, seleccionar] = useState<CobroCaja | null>(null);
  const [procesando, setProcesando] = useState(false);
  const [errorPago, setErrorPago] = useState<string | null>(null);
  const [confirmacion, setConfirmacion] = useState<ResultadoPagoCaja | null>(
    null,
  );
  const [recibo, setRecibo] = useState<DatosRecibo | null>(null);
  const [referenciaTarjeta, setReferenciaTarjeta] = useState<string | null>(
    null,
  );
  const referenciasTarjeta = useRef(new Map<string, string>());
  const solicitud = useRef<AbortController | null>(null);
  const enviandoPago = useRef(false);
  const referencias = useRef(new Map<number, string>());

  useEffect(() => () => solicitud.current?.abort(), []);

  async function buscar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviandoPago.current) return;
    solicitud.current?.abort();
    setCobros([]);
    seleccionar(null);
    setErrorPago(null);
    setConfirmacion(null);
    setRecibo(null);
    setReferenciaTarjeta(null);
    setError(null);
    const valor = placa.trim().toUpperCase();
    if (!/^[A-Z]{3}[0-9]{2}[A-Z0-9]$/.test(valor)) {
      setEstado("error");
      setError("Ingresa una placa con formato ABC123 o ABC12A.");
      return;
    }

    const control = new AbortController();
    solicitud.current = control;
    setPlacaConsultada(valor);
    setEstado("buscando");
    try {
      const { cobros } = await buscarPendientes(
        valor,
        AbortSignal.any([control.signal, AbortSignal.timeout(20000)]),
      );
      if (control.signal.aborted) return;
      setCobros(cobros);
      setEstado("resultado");
    } catch (error) {
      if (control.signal.aborted) return;
      setEstado("error");
      setError(
        mensajeDeErrorApi(
          error,
          "No pudimos buscar los cobros. Intenta de nuevo.",
        ),
      );
    }
  }

  async function pagar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviandoPago.current || seleccion?.estado !== "PENDIENTE") return;
    const id = seleccion.id;
    const referencia = referencias.current.get(id) ?? generarReferencia();
    referencias.current.set(id, referencia);
    enviandoPago.current = true;
    setProcesando(true);
    setReferenciaTarjeta(null);
    setErrorPago(null);
    try {
      const confirmado = await registrarPagoEfectivo(id, referencia);
      seleccionar(confirmado.cobro);
      setConfirmacion(confirmado);
      setCobros((pendientes) => pendientes.filter((cobro) => cobro.id !== id));
    } catch (error) {
      setErrorPago(
        mensajeDeErrorApi(
          error,
          "No pudimos confirmar el pago. Reintenta para conservar la misma referencia.",
        ),
      );
    } finally {
      enviandoPago.current = false;
      setProcesando(false);
    }
  }

  async function pagarTarjeta(tarjeta: TarjetaPrueba) {
    if (enviandoPago.current || seleccion?.estado !== "PENDIENTE") return;
    const id = seleccion.id;
    const clave = id + ":" + tarjeta;
    const referencia =
      referenciasTarjeta.current.get(clave) ?? crypto.randomUUID();
    referenciasTarjeta.current.set(clave, referencia);
    enviandoPago.current = true;
    setProcesando(true);
    setErrorPago(null);
    const numero = "tarjeta-" + referencia;
    setReferenciaTarjeta(numero);
    guardarReferenciaTarjeta(numero);
    try {
      const resultado = await registrarPagoTarjeta(id, referencia, tarjeta);
      if (!resultado.recibo) {
        setErrorPago(
          resultado.motivo ?? "La tarjeta de prueba rechazó el pago.",
        );
        return;
      }
      seleccionar(resultado.cobro);
      setRecibo(resultado.recibo);
      setCobros((pendientes) => pendientes.filter((cobro) => cobro.id !== id));
    } catch (error) {
      setErrorPago(
        mensajeDeErrorApi(
          error,
          "No pudimos confirmar el resultado. Consulta la referencia o reintenta con la misma tarjeta.",
        ),
      );
    } finally {
      enviandoPago.current = false;
      setProcesando(false);
    }
  }

  return (
    <div className="pagina">
      <Cabecera
        titulo="Caja"
        descripcion="Consulta cobros pendientes y registra pagos en efectivo o con tarjeta de prueba."
      />
      <div className={estilos.paneles}>
        <section className={estilos.panel} aria-labelledby="titulo-busqueda">
          <h2 id="titulo-busqueda">Buscar cobros pendientes</h2>
          <form className={estilos.busqueda} onSubmit={buscar}>
            <CampoFormulario
              etiqueta="Placa"
              name="placa"
              value={placa}
              maxLength={6}
              autoComplete="off"
              onChange={(evento) => setPlaca(evento.target.value.toUpperCase())}
            />
            <button
              type="submit"
              className="boton-primario"
              disabled={estado === "buscando" || procesando}
            >
              Buscar
            </button>
          </form>
          {estado === "buscando" && (
            <p className={estilos.estado} role="status">
              Buscando cobros…
            </p>
          )}
          {error && <Alerta tono="peligro">{error}</Alerta>}
          {estado === "resultado" &&
            cobros.length === 0 &&
            !confirmacion &&
            !recibo && (
              <p className={estilos.estado} role="status">
                La placa {placaConsultada} no tiene cobros pendientes.
              </p>
            )}
          {cobros.length > 0 && (
            <ul
              className={estilos.lista}
              aria-label={`Cobros de ${placaConsultada}`}
            >
              {cobros.map((cobro) => (
                <li key={cobro.id}>
                  <button
                    type="button"
                    className={estilos.fila}
                    aria-pressed={seleccion?.id === cobro.id}
                    disabled={procesando}
                    onClick={() => {
                      seleccionar(cobro);
                      setErrorPago(null);
                      setConfirmacion(null);
                      setRecibo(null);
                      setReferenciaTarjeta(null);
                    }}
                  >
                    <span>
                      <strong>{cobro.placa}</strong> · {cobro.diaOperativo}
                    </span>
                    <span>{monedaCaja.format(cobro.tarifaAplicada)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
        {seleccion && (
          <DetalleCobro cobro={seleccion}>
            {seleccion.estado === "PENDIENTE" && (
              <form
                className={estilos.pago}
                onSubmit={pagar}
                aria-busy={procesando}
              >
                <button
                  className="boton-primario"
                  type="submit"
                  disabled={procesando}
                >
                  {procesando
                    ? "Registrando pago…"
                    : "Registrar pago en efectivo"}
                </button>
              </form>
            )}
            {seleccion.estado === "PENDIENTE" && (
              <PasarelaTarjeta
                key={seleccion.id}
                cobro={seleccion}
                pagar={pagarTarjeta}
                procesando={procesando}
              />
            )}
            {errorPago && (
              <Alerta tono="peligro">
                <strong>El pago no se pudo confirmar.</strong>
                <p>{errorPago}</p>
                {referenciaTarjeta && <p>Referencia {referenciaTarjeta}</p>}
              </Alerta>
            )}
            {confirmacion && (
              <Alerta tono="exito">
                <strong>Pago registrado.</strong>
                <p>
                  {monedaCaja.format(confirmacion.pago.monto)} en efectivo ·
                  Referencia {confirmacion.pago.referencia}
                </p>
              </Alerta>
            )}
          </DetalleCobro>
        )}
      </div>
      <ConsultarRecibo mostrarRecibo={setRecibo} />
      {recibo && <ReciboTarjeta recibo={recibo} />}
    </div>
  );
}

function generarReferencia(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return (
    "caja-" +
    Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")
  );
}
