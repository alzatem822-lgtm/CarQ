export const TARJETAS_PRUEBA = {
  'visa-aprobada': { marca: 'Visa', ultimosCuatro: '4242' },
  'mastercard-aprobada': { marca: 'Mastercard', ultimosCuatro: '4444' },
  'visa-rechazada': { marca: 'Visa', ultimosCuatro: '0002' },
} as const;

export type TarjetaPrueba = keyof typeof TARJETAS_PRUEBA;

interface DatosIntento {
  referencia: string;
  cobroId: number;
  tarjetaPrueba: TarjetaPrueba;
  fecha: Date;
}

export type IntentoTarjeta = DatosIntento &
  (
    | { estado: 'APROBADO'; autorizacion: string; motivo: null }
    | { estado: 'RECHAZADO'; autorizacion: null; motivo: string }
  );

export abstract class IntentoTarjetaRepository {
  abstract buscar(referencia: string): Promise<IntentoTarjeta | null>;
  abstract guardar(intento: IntentoTarjeta): Promise<void>;
}
