import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { configurarHttp } from '../../../compartido/configurar-http';
import { EmisorTokens } from '../../acceso/aplicacion/emisor-tokens';
import { Rol } from '../../acceso/dominio/rol';
import { ConsultarEstadoCarril } from '../aplicacion/consultar-estado-carril';
import { EstadoCarril, estadoCarrilInicial } from '../dominio/estado-carril';
import { EstadoCarrilEnMemoriaStore } from '../infraestructura/estado-carril-en-memoria.store';
import { EstadoCarrilController } from './estado-carril.controller';
import { ConfiguracionSistema } from '../../../compartido/configuracion/configuracion-sistema';

describe('GET /carril/estado', () => {
  let app: INestApplication;
  const estado = new EstadoCarrilEnMemoriaStore();
  const configuracion = { obtener: jest.fn<string, [string]>().mockReturnValue('simulado') };

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      controllers: [EstadoCarrilController],
      providers: [
        { provide: ConfiguracionSistema, useValue: configuracion },
        {
          provide: ConsultarEstadoCarril,
          useValue: new ConsultarEstadoCarril(estado),
        },
        {
          provide: EmisorTokens,
          useValue: {
            verificar: (token: string) => {
              if (token === 'operador')
                return Promise.resolve({ nombre: token, rol: Rol.OPERADOR });
              if (token === 'admin')
                return Promise.resolve({
                  nombre: token,
                  rol: Rol.ADMINISTRADOR,
                });
              return Promise.reject(new Error('Token inválido'));
            },
          },
        },
      ],
    }).compile();
    app = modulo.createNestApplication();
    configurarHttp(app, 'http://localhost:3000');
    await app.init();
  });

  beforeEach(async () => {
    configuracion.obtener.mockReturnValue('simulado');
    await estado.guardar(estadoCarrilInicial());
  });

  afterEach(() => jest.restoreAllMocks());
  afterAll(async () => {
    await app.close();
  });

  it('devuelve el estado inicial con lectura y resultado nulos y sin caché', async () => {
    await request(app.getHttpServer())
      .get('/carril/estado')
      .set('Authorization', 'Bearer operador')
      .expect('Cache-Control', 'no-store')
      .expect(200, { ...estadoCarrilInicial(), simulacionHabilitada: true });
    const documento = await request(app.getHttpServer()).get('/docs-json');
    expect(documento.body.paths['/carril/estado'].get).toMatchObject({
      operationId: 'consultarEstadoCarril',
      security: [{ sesion: [] }],
    });
    expect(
      documento.body.components.schemas.EstadoCarrilRespuestaDto.properties
        .ultimoResultado,
    ).toMatchObject({ nullable: true });
    expect(
      documento.body.components.schemas.EstadoCarrilRespuestaDto.properties
        .idLlegadaSimulada,
    ).toMatchObject({ type: 'string', format: 'uuid' });
  });

  it('devuelve la lectura, resultado y motivos actuales sin modificar el estado', async () => {
    const actual: EstadoCarril = {
      vehiculoPresente: true,
      idLlegadaSimulada: 'e6eea95e-6d50-457c-988a-40f318dc7b24',
      sentido: 'SALIDA',
      ultimaLectura: { placa: 'ABC123', confianza: 0.95, origen: 'SIMULADO' },
      ultimoResultado: { resultado: 'RECHAZADO', motivo: 'Cobro pendiente' },
      barrera: { estado: 'CERRADA', motivo: 'Cobro pendiente' },
      requiereValidacionManual: false,
    };
    await estado.guardar(actual);
    await request(app.getHttpServer())
      .get('/carril/estado')
      .set('Authorization', 'Bearer operador')
      .expect(200, { ...actual, simulacionHabilitada: true });
    expect(await estado.obtener()).toEqual(actual);
  });

  it.each([undefined, 'invalido', 'admin'])(
    'rechaza acceso no autorizado: %s',
    async (token) => {
      const obtener = jest.spyOn(estado, 'obtener');
      const solicitud = request(app.getHttpServer()).get('/carril/estado');
      if (token) solicitud.set('Authorization', `Bearer ${token}`);
      const respuesta = await solicitud;
      expect(respuesta.status).toBe(token === 'admin' ? 403 : 401);
      expect(respuesta.body).toEqual({
        codigo: token === 'admin' ? 'FORBIDDEN' : 'UNAUTHORIZED',
        motivo: expect.any(String),
      });
      expect(obtener).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['simulado', 'http', true, true],
    ['simulado', 'manual', true, false],
    ['simulado', 'simulado', true, false],
    ['mqtt', 'http', false, false],
    ['mqtt', 'manual', false, false],
    ['mqtt', 'simulado', false, false],
  ] as const)(
    'publica las capacidades con sensor %s y lector %s',
    async (sensor, lector, simulacionHabilitada, lecturaContinuaHabilitada) => {
      configuracion.obtener.mockImplementation((clave) =>
        clave === 'LECTOR_PLACAS' ? lector : sensor,
      );
      await request(app.getHttpServer())
        .get('/carril/estado')
        .set('Authorization', 'Bearer operador')
        .expect(200, {
          ...estadoCarrilInicial(),
          simulacionHabilitada,
          ...(lecturaContinuaHabilitada
            ? { lecturaContinuaHabilitada: true }
            : {}),
        });
      expect(configuracion.obtener).toHaveBeenCalledWith('FUENTE_SENSOR');
    },
  );

  it('responde 500 si falla la lectura sin inventar un carril libre', async () => {
    jest
      .spyOn(estado, 'obtener')
      .mockRejectedValue(new Error('Fallo de estado'));
    await request(app.getHttpServer())
      .get('/carril/estado')
      .set('Authorization', 'Bearer operador')
      .expect(500, {
        codigo: 'ERROR_INTERNO',
        motivo: 'Error interno del servidor',
      });
  });
});
