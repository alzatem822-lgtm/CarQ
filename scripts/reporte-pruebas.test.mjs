import test from "node:test";
import assert from "node:assert/strict";
import { resumirPruebas, describirResultado } from "./reporte-pruebas.mjs";
import { presentarLinea } from "./reporte-pruebas.mjs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

test("Jest publica exactamente un resultado por prueba, no uno por archivo", () => {
  const reportero = fileURLToPath(
    new URL("./reporte-jest.cjs", import.meta.url),
  );
  const programa = `const Reporte = require(${JSON.stringify(reportero)});
    new Reporte().onTestResult(null, {testResults: [
      {status:'passed',fullName:'autoriza ingreso'},
      {status:'passed',fullName:'rechaza ingreso duplicado'},
      {status:'failed',fullName:'cierra estancia'},
      {status:'pending',fullName:'lectura opcional'}
    ]});`;
  const ejecucion = spawnSync(process.execPath, ["-e", programa], {
    encoding: "utf8",
  });
  assert.equal(ejecucion.status, 0);
  const lineas = ejecucion.stdout.trim().split(/\r?\n/).map(presentarLinea);
  assert.deepEqual(lineas, [
    { estado: "PASS", texto: "autoriza ingreso" },
    { estado: "PASS", texto: "rechaza ingreso duplicado" },
    { estado: "FAIL", texto: "cierra estancia" },
    { estado: "SKIP", texto: "lectura opcional" },
  ]);
});

test("presenta los PASS de Jest agrupados por módulo y sin rutas extensas", () => {
  assert.deepEqual(
    presentarLinea(
      "\u001b[32m PASS \u001b[0m src/modules/carril/infraestructura/sensor-mqtt.spec.ts (2 s)",
    ),
    {
      estado: "PASS",
      texto: "carril / sensor mqtt",
    },
  );
});
test("conserva el propósito de los casos de navegador y frontend", () => {
  assert.deepEqual(
    presentarLinea(
      "  ok 1 e2e/login.spec.ts:3:1 › muestra el formulario de inicio (1s)",
    ),
    {
      estado: "PASS",
      texto: "muestra el formulario de inicio (1s)",
    },
  );
  assert.deepEqual(presentarLinea("✔ no solapa consultas lentas (2ms)"), {
    estado: "PASS",
    texto: "no solapa consultas lentas (2ms)",
  });
});
test("distingue una prueba Python omitida de una aprobada", () => {
  assert.deepEqual(
    presentarLinea("test_app.py::test_rechaza_imagen_vacia PASSED [ 50%]"),
    {
      estado: "PASS",
      texto: "app / rechaza imagen vacia",
    },
  );
  assert.equal(
    presentarLinea("test_ocr_real.py::test_lectura SKIPPED [100%]").estado,
    "SKIP",
  );
});
test("filtra las trazas largas sin ocultar los resultados FAIL", () => {
  assert.equal(
    presentarLinea('{"msg":"request completed","statusCode":500}'),
    null,
  );
  assert.equal(
    presentarLinea(
      "    at processTicksAndRejections (node:internal/process/task_queues:104:5)",
    ),
    null,
  );
  assert.equal(presentarLinea("Error: Fallo provocado intencionalmente"), null);
  assert.equal(
    presentarLinea("FAIL src/compartido/documentacion/swagger.spec.ts").estado,
    "FAIL",
  );
});

test("presenta cantidades y omisiones sin confundirlas con fallos", () => {
  assert.equal(
    describirResultado({ aprobadas: 42, fallidas: 0, omitidas: 1 }),
    "42 aprobadas | 1 omitida",
  );
  assert.equal(
    describirResultado(null),
    "Sin recuento disponible; consulta el detalle.",
  );
});

test("usa el resumen de Jest aunque los casos aprobados registren errores", () => {
  assert.deepEqual(
    resumirPruebas(
      'Error: Fallo de estado\n{"msg":"failed with status code 500"}\nTests: 609 passed, 609 total\n',
    ),
    { aprobadas: 609, fallidas: 0, omitidas: 0 },
  );
});
test("conserva fallos y omisiones de Jest", () => {
  assert.deepEqual(
    resumirPruebas("Tests: 2 failed, 295 passed, 1 skipped, 298 total\n"),
    { aprobadas: 295, fallidas: 2, omitidas: 1 },
  );
});
test("cuenta las pruebas de Node con ambos reporteros", () => {
  for (const prefijo of ["ℹ", "#"]) {
    assert.deepEqual(
      resumirPruebas(
        `${prefijo} pass 14\n${prefijo} fail 0\n${prefijo} skipped 1\n${prefijo} todo 0\n`,
      ),
      { aprobadas: 14, fallidas: 0, omitidas: 1 },
    );
  }
});
test("distingue las omisiones de pytest de sus advertencias", () => {
  assert.deepEqual(
    resumirPruebas("42 passed, 1 skipped, 1 warning in 3.31s\n"),
    { aprobadas: 42, fallidas: 0, omitidas: 1 },
  );
});
test("cuenta fallos y tiempos agotados de Playwright sin contar nombres de casos", () => {
  assert.deepEqual(
    resumirPruebas(
      "  ok 1 › failed payment\n  1 failed\n  1 timed out\n  26 passed (39.2s)\n",
    ),
    { aprobadas: 26, fallidas: 2, omitidas: 0 },
  );
});
test("no inventa resultados ante errores de arranque o logs sin resumen", () => {
  assert.equal(resumirPruebas("Error: Cannot find module jest.js\n"), null);
  assert.equal(resumirPruebas('{"message":"12 passed"}\n'), null);
});
test("admite colores y finales de línea de Windows", () => {
  assert.deepEqual(
    resumirPruebas("\u001b[32mTests: 4 passed, 4 total\u001b[0m\r\n"),
    { aprobadas: 4, fallidas: 0, omitidas: 0 },
  );
});
