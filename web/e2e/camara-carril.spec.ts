import { expect, test, type Page } from "@playwright/test";

const imagenPng = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=",
  "base64",
);

async function controlarPresencia(page: Page, inicial = false, simulacionHabilitada = false) {
  const sensor: {
    presente: boolean | null;
    consultas: number;
    idLlegadaSimulada?: string;
  } = {
    presente: inicial,
    consultas: 0,
  };
  await page.route("**/carril/estado", async route => {
    sensor.consultas++;
    if (sensor.presente === null) {
      await route.abort("failed");
      return;
    }
    await route.fulfill({ json: {
      simulacionHabilitada,
      vehiculoPresente: sensor.presente,
      idLlegadaSimulada: sensor.idLlegadaSimulada,
      sentido: null,
      ultimaLectura: null,
      ultimoResultado: null,
      barrera: { estado: "CERRADA", motivo: null },
      requiereValidacionManual: false,
    } });
  });
  return sensor;
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem(
      "carq.sesion",
      JSON.stringify({ token: "prueba-camara", rol: "OPERADOR" }),
    );
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      configurable: true,
      value: async () => {
        const canvas = document.createElement("canvas");
        canvas.width = 320;
        canvas.height = 180;
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = "red";
        ctx.fillRect(0, 0, 320, 180);
        return canvas.captureStream(5);
      },
    });
  });
  await page.route("http://localhost:3001/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const body =
      path === "/auth/sesion"
        ? { rol: "OPERADOR" }
        : path === "/carril/estado"
          ? {
              simulacionHabilitada: false,
              vehiculoPresente: false,
              sentido: null,
              ultimaLectura: null,
              ultimoResultado: null,
              barrera: { estado: "CERRADA", motivo: null },
              requiereValidacionManual: false,
            }
          : path === "/carril/ocupacion"
            ? { cupos: [] }
            : {
                resultado: "REQUIERE_LECTURA_MANUAL",
                motivo: "Se requiere validación manual",
              };
    await route.fulfill({ json: body });
  });
});

for (const viewport of [
  { width: 1366, height: 640 },
  { width: 390, height: 760 },
]) {
  test("CARQ-379: lectura y cámara visibles sin desplazar (" + viewport.width + " px)", async ({ page }) => {
    await page.setViewportSize(viewport);
    let lecturaConfirmada = false;
    await page.route("**/carril/estado", (route) =>
      route.fulfill({
        json: {
          simulacionHabilitada: false,
          vehiculoPresente: false,
          sentido: lecturaConfirmada ? "ENTRADA" : null,
          ultimaLectura: lecturaConfirmada
            ? { placa: "CAR379", confianza: 0.96, origen: "OCR" }
            : null,
          ultimoResultado: null,
          barrera: { estado: "CERRADA", motivo: null },
          requiereValidacionManual: false,
        },
      }),
    );
    await page.route("**/carril/ingreso", async (route) => {
      lecturaConfirmada = true;
      await route.fulfill({
        json: { resultado: "AUTORIZADO", motivo: "Ingreso autorizado" },
      });
    });

    await page.goto("/carril");
    const captura = page.getByRole("region", { name: "Identifica el vehículo" });
    const boton = captura.getByRole("button", { name: "Capturar entrada" });
    await captura.getByRole("button", { name: "Activar cámara" }).click();
    await expect(boton).toBeEnabled();
    await expect(boton).toBeInViewport({ ratio: 1 });
    await boton.click();
    await expect(captura.getByText("Lectura completada")).toBeInViewport();
    await expect(captura.getByText("CAR379", { exact: true })).toBeInViewport();
    await expect(captura.getByText(/96\s*%/)).toBeInViewport();
    await expect(captura.locator("video")).toBeInViewport({ ratio: 1 });
    await expect(boton).toBeInViewport({ ratio: 1 });
    await expect(captura.getByLabel("Placa del vehículo")).toBeInViewport({
      ratio: 1,
    });
    await expect(
      captura.getByRole("button", { name: "Confirmar placa para entrada" }),
    ).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });
}

test("CARQ-379: corrige una placa de salida en móvil sin desplazar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 });
  let capturaProcesada = false;
  await page.route("**/carril/estado", (route) =>
    route.fulfill({
      json: {
        simulacionHabilitada: false,
        vehiculoPresente: false,
        sentido: capturaProcesada ? "SALIDA" : null,
        ultimaLectura: capturaProcesada
          ? { placa: "CAR379", confianza: 0.3, origen: "OCR" }
          : null,
        ultimoResultado: null,
        barrera: { estado: "CERRADA", motivo: null },
        requiereValidacionManual: capturaProcesada,
      },
    }),
  );
  await page.route("**/carril/salida", (route) => {
    capturaProcesada = true;
    return route.fulfill({
      json: {
        resultado: "REQUIERE_LECTURA_MANUAL",
        motivo: "La confianza de lectura es baja",
      },
    });
  });

  await page.goto("/carril");
  await page.getByRole("radio", { name: /salida/i }).check();
  const captura = page.getByRole("region", { name: "Identifica el vehículo" });
  await captura.getByRole("button", { name: "Activar cámara" }).click();
  await captura.getByRole("button", { name: "Capturar salida" }).click();

  const placa = captura.getByLabel("Placa del vehículo");
  await expect(placa).toHaveValue("CAR379");
  await expect(captura.getByText("Revisa la placa antes de continuar.")).toBeInViewport();
  await expect(captura.locator("video")).toBeInViewport({ ratio: 1 });
  await expect(placa).toBeInViewport({ ratio: 1 });
  const confirmar = captura.getByRole("button", { name: "Confirmar placa para salida" });
  await expect(confirmar).toBeInViewport({ ratio: 1 });
  await expect(confirmar).toBeEnabled();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test("CARQ-157: captura JPEG multipart con JWT y destino según selector", async ({
  page,
}) => {
  await page.goto("/carril");
  await expect(
    page.getByRole("button", { name: "Capturar entrada" }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Activar cámara" }).click();
  await expect(
    page.getByRole("button", { name: "Capturar entrada" }),
  ).toBeEnabled();
  for (const [sentido, ruta] of [
    ["entrada", "/carril/ingreso"],
    ["salida", "/carril/salida"],
  ]) {
    if (sentido === "salida")
      await page.getByRole("radio", { name: /salida/i }).check();
    const peticion = page.waitForRequest(
      (r) => new URL(r.url()).pathname === ruta && r.method() === "POST",
    );
    await page.getByRole("button", { name: `Capturar ${sentido}` }).click();
    const enviada = await peticion;
    expect(enviada.headers()["authorization"]).toBe("Bearer prueba-camara");
    expect(enviada.headers()["content-type"]).toContain(
      "multipart/form-data; boundary=",
    );
    expect(enviada.postDataBuffer()?.toString("latin1")).toContain(
      'name="imagen"; filename="captura.jpg"',
    );
    expect(enviada.postDataBuffer()?.toString("latin1")).toContain(
      "Content-Type: image/jpeg",
    );
    await expect(
      page.getByText(
        `${sentido === "entrada" ? "Entrada" : "Salida"}: Se requiere validación manual`,
        { exact: true },
      ),
    ).toBeVisible();
  }
  await page.getByRole("button", { name: "Apagar cámara" }).click();
  await expect(
    page.getByRole("button", { name: "Capturar salida" }),
  ).toBeDisabled();
  expect(
    await page
      .locator("video")
      .evaluate((v) => (v as HTMLVideoElement).srcObject),
  ).toBeNull();
});

test("CARQ-157: informa permiso denegado y permite intentar de nuevo", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      configurable: true,
      value: () =>
        Promise.reject(new DOMException("Denegado", "NotAllowedError")),
    });
  });
  await page.goto("/carril");
  await page.getByRole("button", { name: "Activar cámara" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /cámara|barrera/ })).toContainText(
    "No hay permiso para usar la cámara",
  );
  await expect(
    page.getByRole("button", { name: "Capturar entrada" }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Activar cámara" }),
  ).toBeEnabled();
});

test("CARQ-157: evita envíos duplicados y muestra un fallo sin confirmar éxito", async ({
  page,
}) => {
  let solicitudes = 0;
  let resolver!: () => void;
  const liberar = new Promise<void>((r) => {
    resolver = r;
  });
  await page.route("**/carril/ingreso", async (route) => {
    solicitudes++;
    await liberar;
    await route.fulfill({
      status: 422,
      json: {
        codigo: "BARRERA_NO_DISPONIBLE",
        motivo:
          "La operación quedó registrada, pero no se pudo confirmar la orden de barrera",
      },
    });
  });
  await page.goto("/carril");
  await page.getByRole("button", { name: "Activar cámara" }).click();
  await page.getByRole("button", { name: "Capturar entrada" }).click();
  await expect(
    page.getByRole("button", { name: "Procesando captura…" }),
  ).toBeDisabled();
  resolver();
  await expect(page.getByRole("alert").filter({ hasText: /cámara|barrera/ })).toContainText(
    "no se pudo confirmar la orden de barrera",
  );
  expect(solicitudes).toBe(1);
});

test('CARQ-157: libera la cámara al salir del carril', async ({ page }) => {
  await page.goto('/carril');
  await page.getByRole('button', { name: 'Activar cámara' }).click();
  await expect(page.getByRole('button', { name: 'Capturar entrada' })).toBeEnabled();
  const pistas = await page.locator('video').evaluateHandle(v => (v as HTMLVideoElement).srcObject as MediaStream);
  await page.getByRole('link', { name: /caja/i }).first().click();
  await expect(page).toHaveURL(/\/caja/);
  expect(await pistas.evaluate(s => s.getTracks().every(t => t.readyState === 'ended'))).toBe(true);
});

test("CARQ-158: confirma imagen alternativa sin cámara en ambos sentidos", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      configurable: true,
      value: () => Promise.reject(new DOMException("Denegado", "NotAllowedError")),
    });
  });
  let solicitudes = 0;
  page.on("request", r => {
    if (r.method() === "POST" && /\/carril\/(ingreso|salida)$/.test(r.url())) solicitudes++;
  });
  await page.goto("/carril");
  await page.getByRole("button", { name: "Activar cámara" }).click();
  await expect(page.getByText(/No hay permiso para usar la cámara/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Enviar imagen para entrada" })).toBeDisabled();
  await page.getByLabel("Imagen alternativa", { exact: true }).setInputFiles({
    name: "vehiculo.png", mimeType: "image/png", buffer: imagenPng,
  });
  expect(solicitudes).toBe(0);
  for (const [sentido, ruta] of [["entrada", "/carril/ingreso"], ["salida", "/carril/salida"]]) {
    if (sentido === "salida") await page.getByRole("radio", { name: /salida/i }).check();
    const enviada = page.waitForRequest(r => new URL(r.url()).pathname === ruta && r.method() === "POST");
    await page.getByRole("button", { name: `Enviar imagen para ${sentido}` }).click();
    const peticion = await enviada;
    expect(peticion.headers().authorization).toBe("Bearer prueba-camara");
    expect(peticion.headers()["content-type"]).toContain("multipart/form-data; boundary=");
    const cuerpo = peticion.postDataBuffer()!;
    expect(cuerpo.toString("latin1")).toContain('name="imagen"; filename="vehiculo.png"');
    expect(cuerpo.toString("latin1")).toContain("Content-Type: image/png");
    expect(cuerpo.includes(imagenPng)).toBe(true);
    await expect(page.getByText(`${sentido === "entrada" ? "Entrada" : "Salida"}: Se requiere validación manual`, { exact: true })).toBeVisible();
  }
  expect(solicitudes).toBe(2);
  await expect(page.getByRole("button", { name: "Capturar salida" })).toBeDisabled();
});

test("CARQ-158: rechaza archivos vacíos, formatos ajenos y exceso de tamaño sin enviarlos", async ({ page }) => {
  let solicitudes = 0;
  page.on("request", r => { if (r.method() === "POST") solicitudes++; });
  await page.goto("/carril");
  const campo = page.getByLabel("Imagen alternativa", { exact: true });
  for (const [nombre, tipo, datos, mensaje] of [
    ["texto.txt", "text/plain", Buffer.from("texto"), "Selecciona una imagen JPEG, PNG o WebP."],
    ["vacia.png", "image/png", Buffer.alloc(0), "La imagen debe contener datos y no superar 5 MiB."],
    ["grande.png", "image/png", Buffer.alloc(5 * 1024 * 1024 + 1), "La imagen debe contener datos y no superar 5 MiB."],
  ] as const) {
    await campo.setInputFiles({ name: nombre, mimeType: tipo, buffer: datos });
    await expect(page.getByText(mensaje, { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Enviar imagen para entrada" })).toBeDisabled();
  }
  expect(solicitudes).toBe(0);
});

test("CARQ-158: bloquea ambas fuentes durante el envío y conserva el error de la API", async ({ page }) => {
  let solicitudes = 0;
  let liberar!: () => void;
  const pendiente = new Promise<void>(r => { liberar = r; });
  await page.route("**/carril/ingreso", async route => {
    solicitudes++;
    await pendiente;
    await route.fulfill({ status: 422, json: { codigo: "LECTURA_NO_DISPONIBLE", motivo: "El lector no está disponible" } });
  });
  await page.goto("/carril");
  await page.getByRole("button", { name: "Activar cámara" }).click();
  await expect(page.getByRole("button", { name: "Capturar entrada" })).toBeEnabled();
  await page.getByLabel("Imagen alternativa", { exact: true }).setInputFiles({ name: "vehiculo.png", mimeType: "image/png", buffer: imagenPng });
  await page.getByRole("button", { name: "Enviar imagen para entrada" }).click();
  await expect(page.getByRole("button", { name: "Procesando captura…" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Procesando imagen…" })).toBeDisabled();
  await expect(page.getByLabel("Imagen alternativa", { exact: true })).toBeDisabled();
  liberar();
  await expect(page.getByText("El lector no está disponible", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Enviar imagen para entrada" })).toBeEnabled();
  expect(solicitudes).toBe(1);
});

test("CARQ-160: captura una vez por presencia, conserva destino y rearma al quedar libre", async ({ page }) => {
  const sensor = await controlarPresencia(page);
  const destinos: string[] = [];
  page.on("request", r => {
    if (r.method() === "POST") destinos.push(new URL(r.url()).pathname);
  });
  await page.goto("/carril");
  await page.getByRole("button", { name: "Activar cámara" }).click();
  await expect(page.getByRole("button", { name: "Capturar entrada" })).toBeEnabled();
  await page.getByRole("checkbox", { name: "Captura automática al detectar vehículo" }).check();
  expect(destinos).toEqual([]);
  sensor.presente = true;
  await expect(page.getByText("Entrada: Se requiere validación manual", { exact: true })).toBeVisible();
  await expect.poll(() => destinos).toEqual(["/carril/ingreso"]);
  const consultas = sensor.consultas;
  await expect.poll(() => sensor.consultas).toBeGreaterThan(consultas + 1);
  await page.getByRole("radio", { name: /salida/i }).check();
  await page.getByRole("checkbox", { name: "Captura automática al detectar vehículo" }).uncheck();
  await page.getByRole("checkbox", { name: "Captura automática al detectar vehículo" }).check();
  sensor.presente = null;
  await expect(page.locator(".estado-pendiente").filter({ hasText: "Estado no disponible" })).toBeVisible();
  sensor.presente = true;
  await expect(page.getByText("Vehículo presente en el carril", { exact: true })).toBeVisible();
  expect(destinos).toEqual(["/carril/ingreso"]);
  sensor.presente = false;
  await expect(page.getByText("Carril libre", { exact: true })).toBeVisible();
  sensor.presente = true;
  await expect(page.getByText("Salida: Se requiere validación manual", { exact: true })).toBeVisible();
  expect(destinos).toEqual(["/carril/ingreso", "/carril/salida"]);
});

test("CARQ-379: la lectura continua registra entrada y salida automáticamente y sigue leyendo", async ({ page }) => {
  let placaVisible: string | null = "ABC123";
  let estadoPresente = false;
  let lecturas = 0;
  const operaciones: string[] = [];
  await page.route("**/carril/estado", (route) =>
    route.fulfill({ json: {
      simulacionHabilitada: true,
      lecturaContinuaHabilitada: true,
      vehiculoPresente: estadoPresente,
      sentido: estadoPresente ? "ENTRADA" : null,
      ultimaLectura: estadoPresente ? { placa: "ABC123", confianza: 0.95, origen: "OCR" } : null,
      ultimoResultado: null,
      barrera: { estado: "CERRADA", motivo: null },
      requiereValidacionManual: false,
    } }),
  );
  await page.route("**/carril/lectura-camara", (route) => {
    lecturas++;
    return route.fulfill({ json: { placa: placaVisible, confianza: placaVisible ? 0.96 : 0 } });
  });
  await page.route(/\/carril\/(ingreso|salida)$/, (route) => {
    operaciones.push(new URL(route.request().url()).pathname);
    estadoPresente = true;
    return route.fulfill({ json: { resultado: "AUTORIZADO", motivo: "Registro completo" } });
  });

  await page.goto("/carril");
  const lectura = page.getByRole("region", { name: "Identifica el vehículo" });
  const campo = lectura.getByLabel("Placa del vehículo");
  const visor = lectura.getByLabel("Vista en vivo del carril");
  await lectura.getByRole("button", { name: "Activar cámara" }).click();
  await lectura.getByRole("checkbox", { name: "Lectura automática de placas" }).check();
  await expect(lectura.getByText("ABC123", { exact: true })).toBeVisible();
  await expect(campo).toHaveValue("ABC123");
  await expect(lectura.getByText("Entrada: Registro completo")).toBeVisible();
  expect(operaciones).toEqual(["/carril/ingreso"]);
  const anteriores = lecturas;
  await expect.poll(() => lecturas, { timeout: 10000 }).toBeGreaterThan(anteriores + 2);
  expect(operaciones).toEqual(["/carril/ingreso"]);
  placaVisible = null;
  await expect(lectura.getByText("Buscando placa…")).toBeVisible();
  await expect(campo).toHaveValue("");
  expect(operaciones).toEqual(["/carril/ingreso"]);

  await page.getByRole("radio", { name: /salida/i }).check();
  placaVisible = "XYZ987";
  await expect(visor).toBeVisible();
  await expect(lectura.getByText("XYZ987", { exact: true })).toBeVisible();
  await expect(campo).toHaveValue("XYZ987");
  await expect(lectura.getByText("Salida: Registro completo")).toBeVisible();
  expect(operaciones).toEqual(["/carril/ingreso", "/carril/salida"]);
});

async function prepararLecturaAutomatica(page: Page) {
  const circuito = {
    placa: "ABC123" as string | null,
    confianza: 0.96,
    lecturas: 0,
    operaciones: [] as string[],
    resultado: "AUTORIZADO" as "AUTORIZADO" | "RECHAZADO" | "REQUIERE_LECTURA_MANUAL",
    motivo: "Ingreso autorizado",
    abierta: false,
    procesada: false,
    confirmaciones: 0,
  };
  await page.route("**/carril/estado", (route) => route.fulfill({ json: {
    simulacionHabilitada: true,
    lecturaContinuaHabilitada: true,
    vehiculoPresente: circuito.procesada,
    sentido: circuito.procesada ? "ENTRADA" : null,
    ultimaLectura: circuito.procesada
      ? { placa: "ABC123", confianza: circuito.confianza, origen: "OCR" }
      : null,
    ultimoResultado: circuito.procesada
      ? { resultado: circuito.resultado, motivo: circuito.motivo }
      : null,
    barrera: { estado: circuito.abierta ? "ABIERTA" : "CERRADA", motivo: circuito.motivo },
    requiereValidacionManual: circuito.procesada && circuito.resultado === "REQUIERE_LECTURA_MANUAL",
  } }));
  await page.route("**/carril/lectura-camara", (route) => {
    circuito.lecturas++;
    return route.fulfill({ json: { placa: circuito.placa, confianza: circuito.placa ? circuito.confianza : 0 } });
  });
  await page.route(/\/carril\/(ingreso|salida)$/, async (route) => {
    expect(route.request().headers()["authorization"]).toBe("Bearer prueba-camara");
    expect(route.request().headers()["content-type"]).toContain("multipart/form-data; boundary=");
    expect(route.request().postDataBuffer()?.length).toBeGreaterThan(100);
    circuito.operaciones.push(new URL(route.request().url()).pathname);
    circuito.procesada = true;
    circuito.abierta = circuito.resultado === "AUTORIZADO";
    await route.fulfill({ json: { resultado: circuito.resultado, motivo: circuito.motivo } });
  });
  await page.route("**/carril/lectura-manual", (route) => {
    circuito.confirmaciones++;
    circuito.abierta = true;
    circuito.resultado = "AUTORIZADO";
    return route.fulfill({ json: { resultado: "AUTORIZADO", motivo: "Ingreso autorizado" } });
  });
  await page.goto("/carril");
  const lectura = page.getByRole("region", { name: "Identifica el vehículo" });
  await lectura.getByRole("button", { name: "Activar cámara" }).click();
  await lectura.getByRole("checkbox", { name: "Lectura automática de placas" }).check();
  return { circuito, lectura };
}

test("CARQ-379: abre con lectura automática autorizada sin confirmación y detecta el siguiente vehículo", async ({ page }) => {
  const { circuito, lectura } = await prepararLecturaAutomatica(page);
  await expect(lectura.getByText("Entrada: Ingreso autorizado")).toBeVisible();
  await expect(page.getByRole("region", { name: "Barrera del carril" }).getByText("Abierta", { exact: true })).toBeVisible();
  expect(circuito.operaciones).toEqual(["/carril/ingreso"]);
  expect(circuito.confirmaciones).toBe(0);
  const antes = circuito.lecturas;
  await expect.poll(() => circuito.lecturas, { timeout: 10000 }).toBeGreaterThan(antes + 2);
  expect(circuito.operaciones).toHaveLength(1);
  circuito.placa = "XYZ987";
  await expect(lectura.getByText("XYZ987", { exact: true })).toBeVisible();
  await expect.poll(() => circuito.operaciones.length).toBe(2);
  expect(circuito.confirmaciones).toBe(0);
});

test("CARQ-379: una lectura dudosa conserva la confirmación manual sin repetir operaciones", async ({ page }) => {
  const { circuito, lectura } = await prepararLecturaAutomatica(page);
  circuito.confianza = 0.3;
  circuito.resultado = "REQUIERE_LECTURA_MANUAL";
  circuito.motivo = "Se requiere validación manual";
  await expect(lectura.getByText("Entrada: Se requiere validación manual")).toBeVisible();
  expect(circuito.abierta).toBe(false);
  const antes = circuito.lecturas;
  await expect.poll(() => circuito.lecturas, { timeout: 10000 }).toBeGreaterThan(antes + 2);
  expect(circuito.operaciones).toHaveLength(1);
  await lectura.getByRole("button", { name: "Confirmar placa para entrada" }).click();
  await expect(lectura.getByText("Entrada autorizada: Ingreso autorizado")).toBeVisible();
  const despues = circuito.lecturas;
  await expect.poll(() => circuito.lecturas, { timeout: 10000 }).toBeGreaterThan(despues + 1);
  expect(circuito.confirmaciones).toBe(1);
  expect(circuito.operaciones).toHaveLength(1);
});

test("CARQ-379: continúa leyendo sin reintentar una operación cuyo resultado es incierto", async ({ page }) => {
  const { circuito, lectura } = await prepararLecturaAutomatica(page);
  let liberar!: () => void;
  const pendiente = new Promise<void>(resolve => { liberar = resolve; });
  await page.route("**/carril/ingreso", async route => {
    circuito.operaciones.push("/carril/ingreso");
    await pendiente;
    await route.fulfill({ status: 422, json: { codigo: "BARRERA_NO_DISPONIBLE", motivo: "La operación quedó registrada; no se confirmó la barrera" } });
  });
  await expect.poll(() => circuito.operaciones.length).toBe(1);
  await expect(lectura.getByRole("button", { name: "Procesando captura…" })).toBeDisabled();
  await expect(lectura.getByRole("button", { name: "Confirmar placa para entrada" })).toBeDisabled();
  liberar();
  await expect(lectura.getByText("La operación quedó registrada; no se confirmó la barrera", { exact: true })).toBeVisible();
  const antes = circuito.lecturas;
  await expect.poll(() => circuito.lecturas, { timeout: 10000 }).toBeGreaterThan(antes + 2);
  await lectura.getByRole("checkbox", { name: "Lectura automática de placas" }).uncheck();
  await lectura.getByRole("checkbox", { name: "Lectura automática de placas" }).check();
  const despues = circuito.lecturas;
  await expect.poll(() => circuito.lecturas, { timeout: 10000 }).toBeGreaterThan(despues + 1);
  expect(circuito.operaciones).toHaveLength(1);
});

test("CARQ-379: una captura manual del fotograma no se duplica en la lectura continua", async ({ page }) => {
  const { circuito, lectura } = await prepararLecturaAutomatica(page);
  await expect(lectura.getByText("ABC123", { exact: true })).toBeVisible();
  await lectura.getByRole("button", { name: "Capturar entrada" }).click();
  await expect(lectura.getByText("Entrada: Ingreso autorizado")).toBeVisible();
  const antes = circuito.lecturas;
  await expect.poll(() => circuito.lecturas, { timeout: 10000 }).toBeGreaterThan(antes + 2);
  expect(circuito.operaciones).toHaveLength(1);
});

test("CARQ-379: la lectura automática conserva un rechazo de negocio y no confirma por sí sola", async ({ page }) => {
  const { circuito, lectura } = await prepararLecturaAutomatica(page);
  circuito.resultado = "RECHAZADO";
  circuito.motivo = "Cupo lleno";
  await expect(lectura.getByText("Entrada: Cupo lleno")).toBeVisible();
  const antes = circuito.lecturas;
  await expect.poll(() => circuito.lecturas, { timeout: 10000 }).toBeGreaterThan(antes + 2);
  expect(circuito.abierta).toBe(false);
  expect(circuito.operaciones).toHaveLength(1);
  expect(circuito.confirmaciones).toBe(0);
});

test("CARQ-379: descarta una lectura pendiente al cambiar el sentido sin registrar una entrada vieja", async ({ page }) => {
  let lecturas = 0;
  let liberar!: () => void;
  const pendiente = new Promise<void>(resolve => { liberar = resolve; });
  const operaciones: string[] = [];
  await page.route("**/carril/estado", route => route.fulfill({ json: {
    simulacionHabilitada: true,
    lecturaContinuaHabilitada: true,
    vehiculoPresente: false,
    sentido: null,
    ultimaLectura: null,
    ultimoResultado: null,
    barrera: { estado: "CERRADA", motivo: null },
    requiereValidacionManual: false,
  } }));
  await page.route("**/carril/lectura-camara", async route => {
    if (++lecturas === 1) await pendiente;
    await route.fulfill({ json: { placa: "ABC123", confianza: 0.96 } }).catch(() => {});
  });
  await page.route(/\/carril\/(ingreso|salida)$/, route => {
    operaciones.push(new URL(route.request().url()).pathname);
    return route.fulfill({ json: { resultado: "AUTORIZADO", motivo: "Salida autorizada" } });
  });
  await page.goto("/carril");
  await page.getByRole("button", { name: "Activar cámara" }).click();
  await page.getByRole("checkbox", { name: "Lectura automática de placas" }).check();
  await expect.poll(() => lecturas).toBe(1);
  await page.getByRole("radio", { name: /salida/i }).check();
  await expect.poll(() => lecturas).toBeGreaterThan(1);
  liberar();
  await expect(page.getByText("Salida: Salida autorizada", { exact: true })).toBeVisible();
  expect(operaciones).toEqual(["/carril/salida"]);
});

test("CARQ-379: captura cada nueva llegada simulada sin reiniciar la cámara", async ({ page }) => {
  const sensor = await controlarPresencia(page, false, true);
  let llegadas = 0;
  let capturas = 0;
  await page.route("**/carril/simulacion/llegada", (route) => {
    sensor.presente = true;
    sensor.idLlegadaSimulada = String(++llegadas);
    return route.fulfill({ json: { vehiculoPresente: true } });
  });
  page.on("request", (peticion) => {
    if (peticion.method() === "POST" && peticion.url().endsWith("/carril/salida"))
      capturas++;
  });

  await page.goto("/carril");
  await page.getByRole("radio", { name: /salida/i }).check();
  await page.getByRole("button", { name: "Activar cámara" }).click();
  await page.getByRole("checkbox", { name: "Captura automática al detectar vehículo" }).check();
  const simular = page.getByRole("button", { name: "Simular llegada de vehículo" });

  for (const esperadas of [1, 2, 3]) {
    await simular.click();
    await expect.poll(() => capturas).toBe(esperadas);
    await expect(page.getByRole("button", { name: "Capturar salida" })).toBeEnabled();
  }

  const consultas = sensor.consultas;
  await expect.poll(() => sensor.consultas).toBeGreaterThan(consultas + 1);
  await expect(page.getByText("Vehículo presente en el carril", { exact: true })).toBeVisible();
  expect(capturas).toBe(3);
});

test("CARQ-160: espera cámara y activación explícita aunque ya exista presencia", async ({ page }) => {
  const sensor = await controlarPresencia(page, true);
  let solicitudes = 0;
  page.on("request", r => { if (r.method() === "POST") solicitudes++; });
  await page.goto("/carril");
  await expect(page.getByText("Vehículo presente en el carril", { exact: true })).toBeVisible();
  await page.getByRole("checkbox", { name: "Captura automática al detectar vehículo" }).check();
  const consultas = sensor.consultas;
  await expect.poll(() => sensor.consultas).toBeGreaterThan(consultas);
  expect(solicitudes).toBe(0);
  await page.getByRole("checkbox", { name: "Captura automática al detectar vehículo" }).uncheck();
  await page.getByRole("button", { name: "Activar cámara" }).click();
  await expect(page.getByRole("button", { name: "Capturar entrada" })).toBeEnabled();
  expect(solicitudes).toBe(0);
  await page.getByRole("checkbox", { name: "Captura automática al detectar vehículo" }).check();
  await expect.poll(() => solicitudes).toBe(1);
  await page.getByRole("button", { name: "Apagar cámara" }).click();
  sensor.presente = false;
  await expect(page.getByText("Carril libre", { exact: true })).toBeVisible();
  sensor.presente = true;
  await expect(page.getByText("Vehículo presente en el carril", { exact: true })).toBeVisible();
  expect(solicitudes).toBe(1);
});

test("CARQ-160: no repite un envío automático fallido ni solapa capturas", async ({ page }) => {
  const sensor = await controlarPresencia(page);
  let solicitudes = 0;
  let liberar!: () => void;
  const pendiente = new Promise<void>(r => { liberar = r; });
  await page.route("**/carril/ingreso", async route => {
    solicitudes++;
    await pendiente;
    await route.fulfill({ status: 422, json: {
      codigo: "BARRERA_NO_DISPONIBLE", motivo: "La operación quedó registrada; no se confirmó la barrera",
    } });
  });
  await page.goto("/carril");
  await page.getByRole("button", { name: "Activar cámara" }).click();
  await page.getByRole("checkbox", { name: "Captura automática al detectar vehículo" }).check();
  sensor.presente = true;
  await expect.poll(() => solicitudes).toBe(1);
  await expect(page.getByRole("button", { name: "Procesando captura…" })).toBeDisabled();
  const consultas = sensor.consultas;
  await expect.poll(() => sensor.consultas).toBeGreaterThan(consultas);
  expect(solicitudes).toBe(1);
  liberar();
  await expect(page.getByText("La operación quedó registrada; no se confirmó la barrera", { exact: true })).toBeVisible();
  const posteriores = sensor.consultas;
  await expect.poll(() => sensor.consultas).toBeGreaterThan(posteriores + 1);
  expect(solicitudes).toBe(1);
});

test("CARQ-160: una imagen manual ya enviada no se duplica al activar el automático", async ({ page }) => {
  await controlarPresencia(page, true);
  let solicitudes = 0;
  page.on("request", r => { if (r.method() === "POST") solicitudes++; });
  await page.goto("/carril");
  await expect(page.getByText("Vehículo presente en el carril", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Activar cámara" }).click();
  await page.getByRole("button", { name: "Capturar entrada" }).click();
  await expect(page.getByText("Entrada: Se requiere validación manual", { exact: true })).toBeVisible();
  await page.getByRole("checkbox", { name: "Captura automática al detectar vehículo" }).check();
  await page.getByRole("button", { name: "Apagar cámara" }).click();
  await page.getByRole("button", { name: "Activar cámara" }).click();
  await expect(page.getByRole("button", { name: "Capturar entrada" })).toBeEnabled();
  expect(solicitudes).toBe(1);
});
