import { ErrorDominio } from '../../../compartido/errores/error-dominio';
import type { Cobro } from '../dominio/cobro';
import type { Pago } from '../dominio/pago';
import type { ContextoPago } from './transaccion-pago';

export async function confirmarPagoPendiente(
  { cobros, pagos }: Pick<ContextoPago, 'cobros' | 'pagos'>,
  pagado: Cobro,
  pago: Pago,
) {
  const confirmado = await cobros.actualizarEstado(pagado, 'PENDIENTE');
  if (!confirmado) {
    throw new ErrorDominio(
      'ESTADO_COBRO_INVALIDO',
      'El cobro ya no está pendiente.',
    );
  }
  return { cobro: confirmado, pago: await pagos.guardar(pago) };
}
