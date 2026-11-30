import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { RESULTADOS_EVENTO, type ResultadoEvento } from '../dominio/evento';
import type {
  EstadoBarrera,
  OrigenLectura,
  SentidoCarril,
} from '../dominio/estado-carril';

class LecturaCarrilDto {
  @ApiProperty({ example: 'ABC123' })
  placa!: string;

  @ApiProperty({ minimum: 0, maximum: 1, example: 0.95 })
  confianza!: number;

  @ApiProperty({ enum: ['SIMULADO', 'MANUAL', 'OCR'] })
  origen!: OrigenLectura;
}

class ResultadoCarrilDto {
  @ApiProperty({ enum: RESULTADOS_EVENTO })
  resultado!: ResultadoEvento;

  @ApiProperty({ example: 'Cobro pendiente' })
  motivo!: string;
}

class BarreraEstadoDto {
  @ApiProperty({ enum: ['ABIERTA', 'CERRADA'] })
  estado!: EstadoBarrera;

  @ApiProperty({ type: String, nullable: true, example: null })
  motivo!: string | null;
}

export class EstadoCarrilRespuestaDto {
  @ApiProperty({
    example: true,
    description: 'Indica si está habilitada la simulación de llegada.',
  })
  simulacionHabilitada!: boolean;

  @ApiPropertyOptional({
    example: true,
    description:
      'Habilita la lectura en vivo con OCR cuando se usa el sensor simulado.',
  })
  lecturaContinuaHabilitada?: true;

  @ApiProperty({ example: false })
  vehiculoPresente!: boolean;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    description:
      'Identificador de la última llegada registrada por el sensor simulado.',
  })
  idLlegadaSimulada?: string;

  @ApiProperty({ type: String, enum: ['ENTRADA', 'SALIDA'], nullable: true })
  sentido!: SentidoCarril | null;

  @ApiProperty({ type: LecturaCarrilDto, nullable: true })
  ultimaLectura!: LecturaCarrilDto | null;

  @ApiProperty({ type: ResultadoCarrilDto, nullable: true })
  ultimoResultado!: ResultadoCarrilDto | null;

  @ApiProperty({ type: BarreraEstadoDto })
  barrera!: BarreraEstadoDto;

  @ApiProperty({ example: false })
  requiereValidacionManual!: boolean;
}
