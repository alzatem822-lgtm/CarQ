import type { INestApplication } from '@nestjs/common';
import {
  DocumentBuilder,
  SwaggerModule,
  type SwaggerCustomOptions,
} from '@nestjs/swagger';

export function crearDocumentoOpenApi(app: INestApplication) {
  const configuracion = new DocumentBuilder()
    .setTitle('CarQ · API de parqueadero')
    .setVersion('0.0.1')
    .setDescription(
      'API de autenticación, configuración, Caja y Consulta para una sede.\n\n**Recorrido:** ejecuta POST /auth/login y pega el token en **Authorize**. La configuración requiere ADMINISTRADOR. El rol OPERADOR puede buscar cobros pendientes y registrar pagos en efectivo o con tarjetas de prueba en Caja.\n\nLos errores usan `{codigo,motivo}` y los importes se expresan en pesos colombianos enteros.',
    )
    .addTag('Autenticación', 'Inicio de sesión y emisión del token JWT.')
    .addTag('Caja', 'Consulta de cobros y registro de pagos para operadores.')
    .addTag('Cobros', 'Anulación de cobros pendientes por administradores.')
    .addTag(
      'Consulta',
      'Listados paginados de la sede para operadores y administradores.',
    )
    .addTag('Cupos', 'Capacidad máxima por tipo, no ocupación actual.')
    .addTag('Umbral', 'Confianza mínima configurada para las lecturas.')
    .addTag(
      'Tarifas y horario',
      'Tarifas por tipo y franja y delimitación del horario diurno.',
    )
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description:
          'Token obtenido al iniciar sesión. Introduce solo el token.',
      },
      'sesion',
    )
    .addServer('/', 'Mismo origen que sirve esta documentación')
    .build();
  const documento = SwaggerModule.createDocument(app, configuracion);
  // El pipe global rechaza propiedades extra: el contrato de entrada lo refleja.
  for (const nombre of [
    'InicioSesionDto',
    'ActualizarCuposDto',
    'CupoDto',
    'ActualizarUmbralDto',
    'ActualizarTarifasDto',
    'TarifaDto',
    'ActualizarFranjaDto',
    'BuscarPendientesDto',
    'PagoEfectivoDto',
    'PagoTarjetaDto',
    'AnularCobroDto',
  ]) {
    const esquema = documento.components?.schemas?.[nombre];
    if (esquema && !('$ref' in esquema)) esquema.additionalProperties = false;
  }
  return documento;
}

export function configurarSwagger(app: INestApplication, prefijoApi: string) {
  const documento = crearDocumentoOpenApi(app);
  const documentoApi = {
    ...documento,
    info: {
      ...documento.info,
      description: documento.info.description?.replace(
        'POST /auth/login',
        'POST ' + prefijoApi + '/auth/login',
      ),
    },
    paths: Object.fromEntries(
      Object.entries(documento.paths).map(([ruta, operaciones]) => [
        prefijoApi + ruta,
        operaciones,
      ]),
    ),
  };
  const opciones: SwaggerCustomOptions = {
    customSiteTitle: 'CarQ · Documentación API',
    swaggerOptions: {
      persistAuthorization: false,
      displayRequestDuration: true,
      docExpansion: 'list',
      tagsSorter: 'alpha',
      validatorUrl: null,
    },
  };
  SwaggerModule.setup(prefijoApi + '/docs', app, documentoApi, opciones);
  SwaggerModule.setup('docs', app, documentoApi, { ...opciones, raw: false });
  // Conserva el contrato original para clientes de los enlaces JSON y YAML anteriores.
  SwaggerModule.setup('docs', app, documento, { ui: false });
  return documento;
}
