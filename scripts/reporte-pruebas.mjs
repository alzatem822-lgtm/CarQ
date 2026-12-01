export const sinColor = (texto) => texto.replace(/\u001b\[[0-9;]*m/g, "");

/** Solo muestra resultados de pruebas; nunca trazas ni cuerpos de peticiones. */
export function presentarLinea(linea) {
  const texto = sinColor(linea).trim();
  const jest = texto.match(/^(PASS|FAIL|SKIP)\s+(.+?\.spec\.ts)(?:\s+(.*))?$/);
  if (jest) {
    const ruta = jest[2].replaceAll("\\", "/").replace(/^src\//, "");
    const partes = ruta.split("/");
    const grupo =
      partes.length === 1
        ? "API"
        : partes[0] === "modules"
          ? partes[1]
          : partes[0];
    const nombre = partes
      .at(-1)
      .replace(/\.spec\.ts$/, "")
      .replace(/[-.]/g, " ");
    const recuento = jest[3]?.match(/\((\d+) pruebas?\)/)?.[0] ?? "";
    return {
      estado: jest[1],
      texto: `${grupo} / ${nombre}${recuento ? ` ${recuento}` : ""}`,
    };
  }
  const python = texto.match(
    /^(\S+\.py::.+?)\s+(PASSED|FAILED|SKIPPED)(?:\s|$)/,
  );
  if (python) {
    return {
      estado: { PASSED: "PASS", FAILED: "FAIL", SKIPPED: "SKIP" }[python[2]],
      texto: python[1]
        .replace(/\.py::/g, " / ")
        .replace(/\btest_/g, "")
        .replaceAll("_", " "),
    };
  }
  const playwright = texto.match(/^(?:ok|✓|✔|✘|×|x|-)\s+\d+\s+(.+?)$/);
  if (playwright) {
    return {
      estado: /^(?:ok|✓|✔)/.test(texto)
        ? "PASS"
        : texto.startsWith("-")
          ? "SKIP"
          : "FAIL",
      texto: playwright[1].replace(/^.*?\s+›\s+/, ""),
    };
  }
  const node = texto.match(/^([✔✖﹣])\s+(.+)$/);
  if (node)
    return {
      estado: { "✔": "PASS", "✖": "FAIL", "﹣": "SKIP" }[node[1]],
      texto: node[2],
    };
  return null;
}

/** Lee únicamente los resúmenes finales de cada herramienta, no sus logs HTTP. */
export function resumirPruebas(salida) {
  const texto = sinColor(salida);
  const resultado = { aprobadas: 0, fallidas: 0, omitidas: 0 };
  const jest = [...texto.matchAll(/^Tests:\s+(.+)$/gm)].at(-1);
  if (jest) {
    for (const [clave, palabra] of [
      ["aprobadas", "passed"],
      ["fallidas", "failed"],
      ["omitidas", "skipped|todo"],
    ]) {
      resultado[clave] = [
        ...jest[1].matchAll(new RegExp(`(\\d+) (?:${palabra})`, "g")),
      ].reduce((total, coincidencia) => total + Number(coincidencia[1]), 0);
    }
    return resultado;
  }
  const node = texto.match(/^[ℹ#]\s+pass\s+(\d+)/m);
  if (node) {
    resultado.aprobadas = Number(node[1]);
    resultado.fallidas = Number(texto.match(/^[ℹ#]\s+fail\s+(\d+)/m)?.[1] ?? 0);
    resultado.omitidas =
      Number(texto.match(/^[ℹ#]\s+skipped\s+(\d+)/m)?.[1] ?? 0) +
      Number(texto.match(/^[ℹ#]\s+todo\s+(\d+)/m)?.[1] ?? 0);
    return resultado;
  }
  // pytest y Playwright: resumen final, nunca nombres de casos ni JSON de la API.
  for (const [clave, palabra] of [
    ["aprobadas", "passed"],
    ["fallidas", "failed|timed out|interrupted"],
    ["omitidas", "skipped|deselected"],
  ]) {
    const lineas = texto
      .split(/\r?\n/)
      .filter((linea) =>
        /^\s*(?:=+\s*)?\d+ (?:passed|failed|skipped|deselected|timed out|interrupted)\b/.test(
          linea,
        ),
      );
    resultado[clave] = lineas
      .flatMap((linea) => [
        ...linea.matchAll(new RegExp(`(\\d+) (?:${palabra})\\b`, "g")),
      ])
      .reduce((total, coincidencia) => total + Number(coincidencia[1]), 0);
  }
  return Object.values(resultado).some(Boolean) ? resultado : null;
}

export function describirResultado(resultado) {
  if (!resultado) return "Sin recuento disponible; consulta el detalle.";
  const cantidad = (numero, estado) =>
    `${numero} ${estado}${numero === 1 ? "" : "s"}`;
  return [
    cantidad(resultado.aprobadas, "aprobada"),
    ...(resultado.fallidas ? [cantidad(resultado.fallidas, "fallida")] : []),
    ...(resultado.omitidas ? [cantidad(resultado.omitidas, "omitida")] : []),
  ].join(" | ");
}
