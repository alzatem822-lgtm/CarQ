import { ErrorDominio } from '../../../compartido/errores/error-dominio';
import type { Reloj } from '../../../compartido/reloj/reloj';
import type { Cobro } from '../dominio/cobro';
import { Pago } from '../dominio/pago';
import type { CobroRepository } from './cobro.repository';
import { confirmarPagoPendiente } from './confirmar-pago-pendiente';
import type { GuardarPaseDePago } from './guardar-pase-de-pago';
import type {
  IntentoTarjeta,
  IntentoTarjetaRepository,
  TarjetaPrueba,
} from './intento-tarjeta.repository';
import type { PagoRepository } from './pago.repository';
import type { PasarelaPagos } from './pasarela-pagos';
import type { SolicitudPago } from './registrar-pago-efectivo';
import type { TransaccionPago } from './transaccion-pago';

interface SolicitudTarjeta extends SolicitudPago {
  tarjetaPrueba: TarjetaPrueba;
}

export interface ResultadoTarjeta {
  cobro: Cobro;
  intento: IntentoTarjeta;
  pago: Pago | null;
}

export class PagoTarjetaSimulada {
  constructor(
    private readonly transaccion: TransaccionPago,
    private readonly cobros: CobroRepository,
    private readonly pagos: PagoRepository,
    private readonly intentos: IntentoTarjetaRepository,
    private readonly pasarela: PasarelaPagos,
    private readonly reloj: Reloj,
    private readonly guardarPase: GuardarPaseDePago,
  ) {}

  async ejecutar(solicitud: SolicitudTarjeta): Promise<ResultadoTarjeta> {
    const referencia = `tarjeta-${solicitud.referencia.toLowerCase()}`;
    const resultado = await this.transaccion.ejecutar(
      solicitud.cobroId,
      solicitud.sedeId,
      async (contexto) => {
        const { cobro, pagos, intentosTarjeta } = contexto;
        if (!cobro) {
          throw new ErrorDominio(
            'COBRO_NO_ENCONTRADO',
            'El cobro no existe en esta sede.',
          );
        }

        const anterior = await intentosTarjeta.buscar(referencia);
        if (anterior) {
          if (
            anterior.cobroId !== cobro.id ||
            anterior.tarjetaPrueba !== solicitud.tarjetaPrueba
          ) {
            throw new ErrorDominio(
              'REFERENCIA_EN_USO',
              'La referencia corresponde a otro intento.',
            );
          }
          return this.recuperarResultado(cobro, anterior, pagos);
        }

        // Comprueba la transición bajo el mismo bloqueo que usa el pago en efectivo.
        const pagado = cobro.transicionar('PAGADO');
        const fecha = this.reloj.ahora();
        const respuesta = await this.pasarela.iniciar({
          cobroId: solicitud.cobroId,
          monto: cobro.tarifaAplicada,
          referencia,
          tokenMedioPago: solicitud.tarjetaPrueba,
        });
        const datos = {
          referencia,
          cobroId: solicitud.cobroId,
          tarjetaPrueba: solicitud.tarjetaPrueba,
          fecha,
        };

        if (respuesta.estado === 'RECHAZADO') {
          const intento: IntentoTarjeta = {
            ...datos,
            estado: 'RECHAZADO',
            autorizacion: null,
            motivo: respuesta.motivo ?? 'La tarjeta de prueba rechazó el pago.',
          };
          await intentosTarjeta.guardar(intento);
          return { cobro, intento, pago: null };
        }

        if (respuesta.estado !== 'APROBADO' || !respuesta.autorizacion) {
          throw new ErrorDominio(
            'PAGO_NO_CONFIRMADO',
            'La pasarela no confirmó el pago.',
          );
        }
        const confirmado = await confirmarPagoPendiente(
          contexto,
          pagado,
          Pago.crear({
            cobroId: solicitud.cobroId,
            referencia,
            monto: cobro.tarifaAplicada,
            operador: solicitud.operador,
            fecha,
            medio: 'TARJETA_SIMULADA',
          }),
        );
        const intento: IntentoTarjeta = {
          ...datos,
          estado: 'APROBADO',
          autorizacion: respuesta.autorizacion,
          motivo: null,
        };
        await intentosTarjeta.guardar(intento);
        return { ...confirmado, intento };
      },
    );

    if (resultado.pago) {
      await this.guardarPase.ejecutar(resultado.cobro, resultado.pago);
    }
    return resultado;
  }

  async consultar(
    referencia: string,
    sedeId: number,
  ): Promise<ResultadoTarjeta | null> {
    const intento = await this.intentos.buscar(referencia);
    if (!intento) return null;
    const cobro = await this.cobros.buscarPorId(intento.cobroId, sedeId);
    return cobro ? this.recuperarResultado(cobro, intento, this.pagos) : null;
  }

  private async recuperarResultado(
    cobro: Cobro,
    intento: IntentoTarjeta,
    pagos: PagoRepository,
  ): Promise<ResultadoTarjeta> {
    if (intento.estado === 'RECHAZADO') return { cobro, intento, pago: null };
    const pago = await pagos.buscarPorReferencia(intento.referencia);
    if (
      pago?.medio !== 'TARJETA_SIMULADA' ||
      pago.cobroId !== intento.cobroId
    ) {
      throw new Error('Falta el pago asociado al intento aprobado.');
    }
    return { cobro, intento, pago };
  }
}
