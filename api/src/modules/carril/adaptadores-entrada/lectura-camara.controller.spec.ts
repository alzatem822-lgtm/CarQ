import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { configurarHttp } from '../../../compartido/configurar-http';
import { EmisorTokens } from '../../acceso/aplicacion/emisor-tokens';
import { Rol } from '../../acceso/dominio/rol';
import { LectorPlaca } from '../../vehiculos/aplicacion/lector-placa';
import { Placa } from '../../vehiculos/dominio/placa';
import { LecturaCamaraController } from './lectura-camara.controller';

describe('POST /carril/lectura-camara', () => {
  let app: INestApplication;
  const lector: jest.Mocked<LectorPlaca> = { leer: jest.fn() };
  const fotograma = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  const ruta = '/carril/lectura-camara';

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      controllers: [LecturaCamaraController],
      providers: [
        { provide: LectorPlaca, useValue: lector },
        {
          provide: EmisorTokens,
          useValue: {
            verificar: (token: string) =>
              Promise.resolve({
                nombre: token,
                rol: token === 'operador' ? Rol.OPERADOR : Rol.ADMINISTRADOR,
              }),
          },
        },
      ],
    }).compile();
    app = modulo.createNestApplication();
    configurarHttp(app, 'http://localhost:3000');
    await app.init();
  });

  beforeEach(() => lector.leer.mockReset());
  afterAll(async () => app.close());

  it('devuelve una lectura nueva por imagen, incluso si desaparece la placa', async () => {
    lector.leer
      .mockResolvedValueOnce({
        placa: Placa.crear('ABC123'),
        confianza: 0.95,
        origen: 'OCR',
      })
      .mockResolvedValueOnce({ placa: null, confianza: 0, origen: 'OCR' })
      .mockResolvedValueOnce({
        placa: Placa.crear('XYZ987'),
        confianza: 0.92,
        origen: 'OCR',
      });

    for (const expected of [
      { placa: 'ABC123', confianza: 0.95 },
      { placa: null, confianza: 0 },
      { placa: 'XYZ987', confianza: 0.92 },
    ]) {
      await request(app.getHttpServer())
        .post(ruta)
        .set('Authorization', 'Bearer operador')
        .attach('imagen', fotograma, 'captura.jpg')
        .expect('Cache-Control', 'no-store')
        .expect(200, expected);
    }
    expect(lector.leer.mock.calls).toEqual(
      Array(3).fill([{ imagen: fotograma }]),
    );
    const documento = await request(app.getHttpServer()).get('/docs-json');
    expect(documento.body.paths[ruta].post).toMatchObject({
      operationId: 'leerPlacaEnCamara',
      security: [{ sesion: [] }],
    });
  });

  it('exige una imagen y restringe el envío al operador', async () => {
    await request(app.getHttpServer())
      .post(ruta)
      .set('Authorization', 'Bearer operador')
      .expect(400);
    await request(app.getHttpServer())
      .post(ruta)
      .attach('imagen', fotograma, 'captura.jpg')
      .expect(401);
    await request(app.getHttpServer())
      .post(ruta)
      .set('Authorization', 'Bearer admin')
      .attach('imagen', fotograma, 'captura.jpg')
      .expect(403);
    expect(lector.leer).not.toHaveBeenCalled();
  });
});
