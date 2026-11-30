import {
  BadRequestException,
  Controller,
  Header,
  HttpCode,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
import { ApiErrores } from '../../../compartido/documentacion/api-errores';
import { RolesPermitidos } from '../../acceso/adaptadores-entrada/decorador-roles';
import { GuardAutenticacionJwt } from '../../acceso/adaptadores-entrada/guard-autenticacion-jwt';
import { GuardRoles } from '../../acceso/adaptadores-entrada/guard-roles';
import { Rol } from '../../acceso/dominio/rol';
import { LectorPlaca } from '../../vehiculos/aplicacion/lector-placa';

class LecturaCamaraDto {
  @ApiProperty({ type: String, nullable: true, example: 'ABC123' })
  placa!: string | null;

  @ApiProperty({ minimum: 0, maximum: 1, example: 0.95 })
  confianza!: number;
}

@Controller('carril/lectura-camara')
@UseGuards(GuardAutenticacionJwt, GuardRoles)
@RolesPermitidos(Rol.OPERADOR)
@ApiBearerAuth('sesion')
@ApiTags('Carril')
export class LecturaCamaraController {
  constructor(private readonly lector: LectorPlaca) {}

  @Post()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @UseInterceptors(
    FileInterceptor('imagen', {
      limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['imagen'],
      properties: { imagen: { type: 'string', format: 'binary' } },
    },
  })
  @ApiOperation({
    operationId: 'leerPlacaEnCamara',
    summary: 'Leer la placa en un fotograma del carril',
    description:
      'Solo OPERADOR. Ejecuta el lector configurado y devuelve placa y confianza. No registra operaciones ni modifica el estado del carril.',
  })
  @ApiOkResponse({ type: LecturaCamaraDto })
  @ApiErrores({ cuerpo: true, rol: 'OPERADOR' })
  async leer(
    @UploadedFile() imagen?: { buffer: Buffer },
  ): Promise<LecturaCamaraDto> {
    if (!imagen?.buffer.length)
      throw new BadRequestException('Envía una imagen del vehículo');
    const lectura = await this.lector.leer({ imagen: imagen.buffer });
    return {
      placa: lectura.placa?.valor ?? null,
      confianza: lectura.confianza,
    };
  }
}
