import { peticion } from "./cliente-http";

export interface CobroCaja {
  readonly id: number;
  readonly placa: string;
  readonly tipoVehiculo: string;
  readonly diaOperativo: string;
  readonly franja: "DIURNA" | "NOCTURNA";
  readonly tarifaAplicada: number;
  readonly estado: "PENDIENTE" | "PAGADO" | "ANULADO";
}

export interface ResultadoPagoCaja {
  readonly cobro: CobroCaja;
  readonly pago: {
    readonly id: number;
    readonly referencia: string;
    readonly monto: number;
    readonly operador: string;
    readonly fecha: string;
  };
}

export function registrarPagoEfectivo(cobroId: number, referencia: string) {
  return peticion<ResultadoPagoCaja>("/pagos/efectivo", {
    method: "POST",
    body: JSON.stringify({ cobroId, referencia }),
  });
}

export const monedaCaja = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  maximumFractionDigits: 0,
});

export function buscarPendientes(placa: string, signal: AbortSignal) {
  const parametros = new URLSearchParams({ placa });
  return peticion<{ cobros: CobroCaja[] }>(`/cobros/pendientes?${parametros}`, {
    signal,
  });
}

export type TarjetaPrueba =
  "visa-aprobada" | "mastercard-aprobada" | "visa-rechazada";

export interface ReciboTarjeta {
  readonly placa: string;
  readonly referencia: string;
  readonly fecha: string;
  readonly monto: number;
  readonly moneda: "COP";
  readonly autorizacion: string;
  readonly marca: string;
  readonly ultimosCuatro: string;
  readonly operador: string;
}

export interface ResultadoTarjetaCaja {
  readonly cobro: CobroCaja;
  readonly referencia: string;
  readonly estado: "APROBADO" | "RECHAZADO";
  readonly motivo: string | null;
  readonly recibo: ReciboTarjeta | null;
}

export function registrarPagoTarjeta(
  cobroId: number,
  referencia: string,
  tarjetaPrueba: TarjetaPrueba,
) {
  return peticion<ResultadoTarjetaCaja>("/pagos/tarjeta", {
    method: "POST",
    body: JSON.stringify({ cobroId, referencia, tarjetaPrueba }),
    signal: AbortSignal.timeout(20000),
  });
}

export function consultarPagoTarjeta(referencia: string) {
  return peticion<ResultadoTarjetaCaja>(
    `/pagos/tarjeta/${encodeURIComponent(referencia)}`,
    {
      signal: AbortSignal.timeout(20000),
    },
  );
}
