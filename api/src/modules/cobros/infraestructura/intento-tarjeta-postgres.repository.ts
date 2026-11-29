import type { DataSource } from 'typeorm';
import { esUnicidad } from '../../../compartido/base-datos/restriccion-postgres';
import { ErrorDominio } from '../../../compartido/errores/error-dominio';
import {
  IntentoTarjetaRepository,
  type IntentoTarjeta,
} from '../aplicacion/intento-tarjeta.repository';

export class IntentoTarjetaPostgresRepository extends IntentoTarjetaRepository {
  constructor(private readonly origen: Pick<DataSource, 'query'>) {
    super();
  }

  async buscar(referencia: string): Promise<IntentoTarjeta | null> {
    const [intento] = await this.origen.query<IntentoTarjeta[]>(
      `SELECT referencia, cobro_id AS "cobroId", tarjeta_prueba AS "tarjetaPrueba",
              estado, fecha, autorizacion, motivo
       FROM intento_pago_tarjeta WHERE referencia = $1`,
      [referencia],
    );
    return intento ?? null;
  }

  async guardar(intento: IntentoTarjeta): Promise<void> {
    try {
      await this.origen.query(
        `INSERT INTO intento_pago_tarjeta
           (referencia, cobro_id, tarjeta_prueba, estado, fecha, autorizacion, motivo)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          intento.referencia,
          intento.cobroId,
          intento.tarjetaPrueba,
          intento.estado,
          intento.fecha,
          intento.autorizacion,
          intento.motivo,
        ],
      );
    } catch (error) {
      if (esUnicidad(error, 'pk_intento_pago_tarjeta')) {
        throw new ErrorDominio(
          'REFERENCIA_EN_USO',
          'La referencia corresponde a otro intento.',
        );
      }
      throw error;
    }
  }
}
