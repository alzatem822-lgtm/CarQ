import { spawn } from "node:child_process";
import {
  constants,
  copyFileSync,
  readFileSync,
  mkdirSync,
  createWriteStream,
} from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { join } from "node:path";
import {
  resumirPruebas,
  describirResultado,
  presentarLinea,
  sinColor,
} from "./reporte-pruebas.mjs";

const raiz = fileURLToPath(new URL("../", import.meta.url));
const carpetaLpr = fileURLToPath(new URL("../lpr/", import.meta.url));
const ejemplo = new URL("../.env.example", import.meta.url);
const entornoLocal = new URL("../.env", import.meta.url);
const npm = process.env.npm_execpath;

const detallado = process.argv.includes("--detallado");
const conColor =
  process.env.FORCE_COLOR !== "0" &&
  (Boolean(process.env.FORCE_COLOR) ||
    (!process.env.NO_COLOR && process.stdout.isTTY));
const pintar = (texto, codigo) =>
  conColor ? `\u001b[${codigo}m${texto}\u001b[0m` : texto;
const estadoVisual = (estado) =>
  pintar(
    estado.padEnd(4),
    estado === "PASS" ? "1;32" : estado === "FAIL" ? "1;31" : "1;33",
  );
const inicioSuite = performance.now();
const carpetaLogs = join(
  raiz,
  ".carq-pruebas",
  new Date().toISOString().replace(/[:.]/g, "-"),
);
const resultados = [];
const segundos = (inicio) =>
  `${((performance.now() - inicio) / 1000).toFixed(1)} s`;

async function ejecutar(etapa, indice, total) {
  const { nombre, descripcion, programa, argumentos, cwd = raiz } = etapa;
  console.log(`\n${pintar("─".repeat(64), "36")}`);
  console.log(pintar(`[${indice}/${total}] ${nombre.toUpperCase()}`, "1;36"));
  console.log(`  ${descripcion}`);
  console.log("");
  const archivo = join(carpetaLogs, `${String(indice).padStart(2, "0")}.log`);
  const log = createWriteStream(archivo);
  let salida = "";
  let errorArchivo;
  log.on("error", (error) => {
    errorArchivo = error;
  });
  const inicio = performance.now();
  const proceso = spawn(programa, argumentos, {
    cwd,
    env: entornoPruebas,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const pendientes = { stdout: "", stderr: "" };
  const mostrar = (linea) => {
    const resultado = presentarLinea(linea);
    if (resultado)
      console.log(`  ${estadoVisual(resultado.estado)}  ${resultado.texto}`);
  };
  const recibir = (canal) => (datos) => {
    salida += datos;
    log.write(datos);
    if (detallado) process.stdout.write(datos);
    else {
      const lineas = (pendientes[canal] + datos).split(/\r?\n/);
      pendientes[canal] = lineas.pop();
      lineas.forEach(mostrar);
    }
  };
  proceso.stdout.setEncoding("utf8");
  proceso.stderr.setEncoding("utf8");
  proceso.stdout.on("data", recibir("stdout"));
  proceso.stderr.on("data", recibir("stderr"));
  const progreso = setInterval(() => {
    if (!detallado) console.log(`  En curso (${segundos(inicio)})...`);
  }, 20000);
  const resultado = await new Promise((resolver) => {
    proceso.once("error", (error) =>
      resolver({ codigo: 1, error: error.message }),
    );
    proceso.once("close", (codigo, señal) =>
      resolver({ codigo: codigo ?? 1, señal }),
    );
  });
  clearInterval(progreso);
  if (!detallado) Object.values(pendientes).filter(Boolean).forEach(mostrar);
  await new Promise((resolver) => log.end(resolver));
  const recuento = resumirPruebas(salida);
  const correcto =
    resultado.codigo === 0 && !errorArchivo && !recuento?.fallidas;
  resultados.push({ nombre, correcto, recuento, duracion: segundos(inicio) });
  console.log(
    `\n  ${estadoVisual(correcto ? "PASS" : "FAIL")}  ${etapa.infraestructura && correcto ? "Servicios disponibles" : describirResultado(recuento)} | ${segundos(inicio)}`,
  );
  if (!correcto) {
    console.error(
      `\nNo se completó: ${nombre}. Las etapas siguientes no se ejecutaron.`,
    );
    if (resultado.error)
      console.error(`No se pudo iniciar el comando: ${resultado.error}`);
    if (resultado.señal)
      console.error(`Proceso interrumpido: ${resultado.señal}`);
    if (errorArchivo)
      console.error(`No se pudo guardar el detalle: ${errorArchivo.message}`);
    if (!detallado) {
      const causas = sinColor(salida)
        .split(/\r?\n/)
        .filter((linea) =>
          /^\s*(?:●|Error:|Expected:|Received:|E\s+)/.test(linea),
        );
      if (causas.length)
        console.error(
          causas
            .slice(-8)
            .map((linea) => linea.slice(0, 220))
            .join("\n"),
        );
    }
    console.error(`Diagnóstico completo: ${archivo}`);
  }
  return correcto;
}

const npmEtapa = (nombre, descripcion, argumentos) => ({
  nombre,
  descripcion,
  programa: process.execPath,
  argumentos: [
    npm,
    ...argumentos,
    ...(argumentos[1] === "api"
      ? [
          ...(!argumentos.includes("--") ? ["--"] : []),
          "--reporters=summary",
          `--reporters=${join(raiz, "scripts", "reporte-jest.cjs")}`,
        ]
      : []),
  ],
});

if (!npm) {
  console.error("Ejecuta npm test desde la raíz de CarQ.");
  process.exit(1);
}

try {
  copyFileSync(ejemplo, entornoLocal, constants.COPYFILE_EXCL);
} catch (error) {
  if (error.code !== "EEXIST") throw error;
}

const valoresPruebas = parseEnv(readFileSync(ejemplo, "utf8"));
const entornoPruebas = {
  ...process.env,
  URL_BASE_DATOS_PRUEBAS: valoresPruebas.URL_BASE_DATOS_PRUEBAS,
  URL_REDIS_PRUEBAS: valoresPruebas.URL_REDIS_PRUEBAS,
  URL_LPR_PRUEBAS: valoresPruebas.URL_LPR_PRUEBAS,
  URL_MQTT_PRUEBAS: valoresPruebas.URL_MQTT_PRUEBAS,
};

const etapas = [
  {
    nombre: "Preparación del entorno",
    descripcion:
      "Inicia PostgreSQL, Redis, MQTT y reconocimiento de placas para las pruebas.",
    infraestructura: true,
    programa: "docker",
    argumentos: [
      "compose",
      "--env-file",
      ".env.example",
      "--profile",
      "pruebas",
      "--profile",
      "ocr",
      "up",
      "-d",
      "--build",
      "--wait",
      "--wait-timeout",
      "120",
      "db_pruebas",
      "redis_pruebas",
      "mqtt_pruebas",
      "lpr",
    ],
  },
];
etapas.push(
  npmEtapa(
    "Reglas y componentes de la API",
    "Comprueba validaciones, permisos, tarifas y componentes del servidor.",
    ["--prefix", "api", "test", "--", "--runInBand"],
  ),
);
etapas.push(
  npmEtapa(
    "Lógica de la interfaz",
    "Comprueba sondeo del carril, captura y coordinación de lecturas.",
    ["--prefix", "web", "test"],
  ),
);
etapas.push({
  nombre: "Servicio de reconocimiento de placas",
  descripcion:
    "Valida imágenes, respuestas y cálculo de confianza del servicio Python.",
  programa: "python",
  argumentos: ["-m", "pytest", "-v"],
  cwd: carpetaLpr,
});
etapas.push(
  npmEtapa(
    "Integración de ingresos, salidas y cobros",
    "Verifica la API con base de datos y caché reales, incluidas persistencia y autorización.",
    ["--prefix", "api", "run", "test:integracion"],
  ),
);
etapas.push(
  npmEtapa(
    "Lectura de placas con OCR real",
    "Reconoce una placa de prueba y verifica la derivación manual si no hay lectura o conexión.",
    ["--prefix", "api", "run", "test:lpr"],
  ),
);
etapas.push(
  npmEtapa(
    "Sensor y barrera por MQTT",
    "Comprueba mensajes, estados y reconexión con un broker real; no requiere hardware físico.",
    ["--prefix", "api", "run", "test:mqtt"],
  ),
);
etapas.push(
  npmEtapa(
    "Cámara y lectura manual en navegador",
    "Prueba captura, lectura continua, permisos y errores con respuestas de API simuladas.",
    [
      "--prefix",
      "web",
      "run",
      "test:e2e",
      "--",
      "--config=playwright.navegacion.config.ts",
    ],
  ),
);
etapas.push(
  npmEtapa(
    "Recorrido del operador y pagos",
    "Recorre login, ingreso, deuda, pago y salida en navegador con la API real.",
    ["--prefix", "web", "run", "test:e2e:operador"],
  ),
);
etapas.push(
  npmEtapa(
    "Administración y Consulta",
    "Verifica tarifas, filtros y paginación en navegador con la API real.",
    ["--prefix", "web", "run", "test:e2e:administracion"],
  ),
);

mkdirSync(carpetaLogs, { recursive: true });
console.log("\nCARQ | VERIFICACIÓN DEL SISTEMA");
console.log(
  "Se comprueban reglas de negocio, servicios y recorridos de usuario.",
);
console.log(
  "Los errores provocados por las pruebas se conservan en el detalle; el resultado lo determina cada herramienta.",
);
console.log(`Registros completos: ${carpetaLogs}`);
console.log("Modo detallado: npm test -- --detallado");
for (const [indice, etapa] of etapas.entries()) {
  if (!(await ejecutar(etapa, indice + 1, etapas.length))) break;
}
const completas =
  resultados.length === etapas.length && resultados.every((r) => r.correcto);
console.log(
  `\nRESUMEN | ${completas ? "VERIFICACIÓN COMPLETADA" : "VERIFICACIÓN INCOMPLETA"}`,
);
for (const r of resultados)
  console.log(
    `  ${estadoVisual(r.correcto ? "PASS" : "FAIL")}  ${r.nombre} | ${r.duracion}`,
  );
const totales = resultados.reduce(
  (total, r) => {
    for (const clave of Object.keys(total))
      total[clave] += r.recuento?.[clave] ?? 0;
    return total;
  },
  { aprobadas: 0, fallidas: 0, omitidas: 0 },
);
console.log(`\nPruebas contabilizadas: ${describirResultado(totales)}`);
console.log(
  `Etapas completadas: ${resultados.filter((r) => r.correcto).length}/${etapas.length} | Tiempo total: ${segundos(inicioSuite)}`,
);
console.log(`Detalle de esta ejecución: ${carpetaLogs}`);
process.exitCode = completas ? 0 : 1;
