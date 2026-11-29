import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsInt, IsUUID, Matches, Max, Min } from 'class-validator';
import {
  TARJETAS_PRUEBA,
  type TarjetaPrueba,
} from '../aplicacion/intento-tarjeta.repository';
import type { ResultadoTarjeta } from '../aplicacion/pago-tarjeta-simulada';
import { aCobroCaja, CobroCajaDto } from './caja.dto';

const tarjetas = Object.keys(TARJETAS_PRUEBA);
const formatoReferencia =
  /^tarjeta-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export class PagoTarjetaDto {
  @ApiProperty({ example: 1, minimum: 1, maximum: 2147483647 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  cobroId!: number;

  @ApiProperty({
    format: 'uuid',
    description:
      'UUID v4 de idempotencia. Reutilízalo solo para el mismo cobro y tarjeta.',
  })
  @IsUUID('4')
  referencia!: string;

  @ApiProperty({ enum: tarjetas, example: 'visa-aprobada' })
  @IsIn(tarjetas)
  tarjetaPrueba!: TarjetaPrueba;
}

export class ReferenciaTarjetaDto {
  @ApiProperty({ example: 'tarjeta-425e1bb0-b0e1-4d6a-a788-290b60b80100' })
  @Matches(formatoReferencia)
  referencia!: string;
}

export class ReciboTarjetaDto {
  @ApiProperty({ example: 'ABC123' }) placa!: string;
  @ApiProperty() referencia!: string;
  @ApiProperty({ format: 'date-time' }) fecha!: string;
  @ApiProperty({ example: 5000 }) monto!: number;
  @ApiProperty({ enum: ['COP'] }) moneda!: 'COP';
  @ApiProperty({ example: 'SIM-952B2B764DB9' }) autorizacion!: string;
  @ApiProperty({ enum: ['Visa', 'Mastercard'] }) marca!: string;
  @ApiProperty({ example: '4242' }) ultimosCuatro!: string;
  @ApiProperty() operador!: string;
}

export class ResultadoTarjetaDto {
  @ApiProperty({ type: CobroCajaDto }) cobro!: CobroCajaDto;
  @ApiProperty() referencia!: string;
  @ApiProperty({ enum: ['APROBADO', 'RECHAZADO'] })
  estado!: ResultadoTarjeta['intento']['estado'];
  @ApiProperty({ type: String, nullable: true }) motivo!: string | null;
  @ApiProperty({ type: ReciboTarjetaDto, nullable: true })
  recibo!: ReciboTarjetaDto | null;
}

export function aResultadoTarjeta({
  cobro,
  intento,
  pago,
}: ResultadoTarjeta): ResultadoTarjetaDto {
  const tarjeta = TARJETAS_PRUEBA[intento.tarjetaPrueba];
  return {
    cobro: aCobroCaja(cobro),
    referencia: intento.referencia,
    estado: intento.estado,
    motivo: intento.motivo,
    recibo:
      pago && intento.estado === 'APROBADO'
        ? {
            placa: cobro.placa.valor,
            referencia: pago.referencia,
            fecha: pago.fecha.toISOString(),
            monto: pago.monto,
            moneda: 'COP',
            autorizacion: intento.autorizacion,
            marca: tarjeta.marca,
            ultimosCuatro: tarjeta.ultimosCuatro,
            operador: pago.operador,
          }
        : null,
  };
}
