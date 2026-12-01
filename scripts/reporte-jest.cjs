const { relative } = require("node:path");

// Publica un resultado por cada caso individual, incluidas las parametrizaciones.
// El reportero de resumen conserva los diagnósticos y los totales originales.
module.exports = class ReporteJest {
  onTestResult(_test, resultado) {
    for (const caso of resultado.testResults) {
      const simbolo =
        caso.status === "passed" ? "✔" : caso.status === "failed" ? "✖" : "﹣";
      process.stdout.write(`${simbolo} ${caso.fullName}\n`);
    }
    if (resultado.testExecError) {
      const archivo = relative(
        process.cwd(),
        resultado.testFilePath,
      ).replaceAll("\\", "/");
      process.stdout.write(`FAIL ${archivo}\n`);
    }
  }
};
