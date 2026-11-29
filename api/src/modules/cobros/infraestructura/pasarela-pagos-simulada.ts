import { createHash } from 'node:crypto';
import { ErrorDominio } from '../../../compartido/errores/error-dominio';
import {
  TARJETAS_PRUEBA,
  type IntentoTarjetaRepository,
} from '../aplicacion/intento-tarjeta.repository';
import type {
  NotificacionPasarelaPagos,
  PasarelaPagos,
  ResultadoPasarelaPagos,
  SolicitudPasarelaPagos,
} from '../aplicacion/pasarela-pagos';

export class PasarelaPagosSimulada implements PasarelaPagos {
  constructor(
    private readonly intentos: Pick<IntentoTarjetaRepository, 'buscar'>,
  ) {}

  async iniciar({
    referencia,
    tokenMedioPago,
  }: SolicitudPasarelaPagos): Promise<ResultadoPasarelaPagos> {
    if (!tokenMedioPago || !Object.hasOwn(TARJETAS_PRUEBA, tokenMedioPago)) {
      throw new ErrorDominio(
        'TARJETA_PRUEBA_INVALIDA',
        'Selecciona una tarjeta de prueba.',
      );
    }

    if (tokenMedioPago === 'visa-rechazada') {
      return {
        referencia,
        estado: 'RECHAZADO',
        motivo: 'Fondos insuficientes en la tarjeta de prueba.',
      };
    }

    const codigo = createHash('sha256').update(referencia).digest('hex');
    return {
      referencia,
      estado: 'APROBADO',
      autorizacion: `SIM-${codigo.slice(0, 12).toUpperCase()}`,
    };
  }

  async consultar(referencia: string): Promise<ResultadoPasarelaPagos | null> {
    const intento = await this.intentos.buscar(referencia);
    if (!intento) return null;
    return intento.estado === 'APROBADO'
      ? {
          referencia,
          estado: intento.estado,
          autorizacion: intento.autorizacion,
        }
      : { referencia, estado: intento.estado, motivo: intento.motivo };
  }

  async registrarNotificacion({
    referencia,
    estado,
  }: NotificacionPasarelaPagos): Promise<void> {
    // El simulador confirma de inmediato. Una notificación puede repetir el resultado, nunca cambiarlo.
    const registrado = await this.consultar(referencia);
    if (registrado?.estado !== estado) {
      throw new ErrorDominio(
        'NOTIFICACION_INVALIDA',
        'La notificación no coincide con el intento confirmado.',
      );
    }
  }
}
