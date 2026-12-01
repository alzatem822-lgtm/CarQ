import type { INestApplication } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { configurarSwagger } from './documentacion/swagger';
import { FiltroExcepciones } from './errores/filtro-excepciones';
import { crearOpcionesCors } from './seguridad/opciones-cors';
import { crearPipeValidacion } from './validacion/crear-pipe-validacion';

/** Misma configuración HTTP en el arranque y en las pruebas integradas. */
export function configurarHttp(app: INestApplication, urlWeb: string) {
  app.use(helmet());
  app.enableCors(crearOpcionesCors(urlWeb));
  app.useGlobalFilters(new FiltroExcepciones());
  app.useGlobalPipes(crearPipeValidacion());
  const prefijoApi = '/api';
  const documento = configurarSwagger(app, prefijoApi);

  // Los controladores existentes también reciben las solicitudes con /api.
  app.use(
    (solicitud: Request, _respuesta: Response, siguiente: NextFunction) => {
      const [ruta] = solicitud.url.split('?', 1);
      if (ruta === prefijoApi || ruta.startsWith(prefijoApi + '/')) {
        const destino = solicitud.url.slice(prefijoApi.length);
        solicitud.url = destino.startsWith('/') ? destino : '/' + destino;
      }
      siguiente();
    },
  );

  return documento;
}
