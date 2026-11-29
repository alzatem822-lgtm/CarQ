import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ApiErrores } from '../../../compartido/documentacion/api-errores';
import { RespuestaErrorDto } from '../../../compartido/documentacion/respuesta-error.dto';
import { RolesPermitidos } from '../../acceso/adaptadores-entrada/decorador-roles';
import {
  GuardAutenticacionJwt,
  type SolicitudAutenticada,
} from '../../acceso/adaptadores-entrada/guard-autenticacion-jwt';
import { GuardRoles } from '../../acceso/adaptadores-entrada/guard-roles';
import { Rol } from '../../acceso/dominio/rol';
import { PagoTarjetaSimulada } from '../aplicacion/pago-tarjeta-simulada';
import { SEDE_CAJA } from './caja.controller';
import {
  aResultadoTarjeta,
  PagoTarjetaDto,
  ReferenciaTarjetaDto,
  ResultadoTarjetaDto,
} from './pago-tarjeta.dto';

@ApiTags('Caja')
@ApiBearerAuth('sesion')
@Controller('pagos/tarjeta')
@UseGuards(GuardAutenticacionJwt, GuardRoles)
@RolesPermitidos(Rol.OPERADOR)
export class PagoTarjetaController {
  constructor(
    private readonly pagoTarjeta: PagoTarjetaSimulada,
    @Inject(SEDE_CAJA) private readonly sede: () => Promise<number>,
  ) {}

  @Post()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Procesar un pago simulado con tarjeta',
    description:
      'La tarjeta de prueba determina si se aprueba o rechaza. El servidor toma el importe del cobro. Reenvía el mismo UUID con el mismo cobro y tarjeta para recuperar el resultado original.',
  })
  @ApiOkResponse({ type: ResultadoTarjetaDto })
  @ApiErrores({ rol: 'OPERADOR', cuerpo: true, dominio: true })
  async pagar(
    @Body() dto: PagoTarjetaDto,
    @Req() solicitud: SolicitudAutenticada,
  ): Promise<ResultadoTarjetaDto> {
    if (!solicitud.usuario) throw new UnauthorizedException();
    const resultado = await this.pagoTarjeta.ejecutar({
      ...dto,
      sedeId: await this.sede(),
      operador: solicitud.usuario.nombre,
    });
    return aResultadoTarjeta(resultado);
  }

  @Get(':referencia')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Consultar un intento y su recibo por referencia' })
  @ApiOkResponse({ type: ResultadoTarjetaDto })
  @ApiErrores({ rol: 'OPERADOR', cuerpo: true })
  @ApiNotFoundResponse({
    type: RespuestaErrorDto,
    description: 'Referencia desconocida en esta sede.',
  })
  async consultar(
    @Param() dto: ReferenciaTarjetaDto,
  ): Promise<ResultadoTarjetaDto> {
    const resultado = await this.pagoTarjeta.consultar(
      dto.referencia.toLowerCase(),
      await this.sede(),
    );
    if (!resultado)
      throw new NotFoundException(
        'No existe un intento de tarjeta con esa referencia.',
      );
    return aResultadoTarjeta(resultado);
  }
}
