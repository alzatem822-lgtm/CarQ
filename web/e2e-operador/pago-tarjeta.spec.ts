import { expect, test } from "@playwright/test";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const requireApi = createRequire(resolve(__dirname, "../../api/package.json"));
const { Client } = requireApi("pg");

test("CARQ-376: Caja rechaza una tarjeta de prueba y recupera el recibo de otra", async ({
  page,
}) => {
  const direccion = new URL(process.env.CARQ_E2E_DB_URL!);
  if (direccion.pathname !== "/carq_e2e_pruebas") {
    throw new Error("La prueba necesita la base E2E");
  }

  const db = new Client({ connectionString: direccion.toString() });
  await db.connect();
  const placa = "SIM375";
  let cobroId: number | undefined;
  try {
    const cobro = await db.query(
      `INSERT INTO cobro
         (placa, tipo_vehiculo, sede_id, dia_operativo, franja, tarifa_aplicada)
       SELECT $1, 'CARRO', id, '2026-11-23', 'DIURNA', 5000
       FROM sede WHERE nombre = 'Sede principal'
       RETURNING id`,
      [placa],
    );
    cobroId = cobro.rows[0].id;

    await page.goto("/login");
    await page.getByLabel("Usuario", { exact: true }).fill("operador");
    await page.getByLabel("Contraseña", { exact: true }).fill("operador123");
    await page.getByRole("button", { name: "Ingresar a mi espacio" }).click();
    await expect(page).toHaveURL(/\/inicio$/);
    await page.goto("/caja");
    await page.getByLabel("Placa", { exact: true }).fill(placa);
    await page.getByRole("button", { name: "Buscar", exact: true }).click();
    await page
      .getByRole("list", { name: "Cobros de " + placa })
      .getByRole("button")
      .click();

    const revisar = page.getByRole("button", {
      name: "Revisar pago con tarjeta",
    });
    const confirmar = page.getByRole("button", {
      name: "Confirmar pago con tarjeta",
    });
    await page
      .getByRole("combobox", { name: "Tarjeta de prueba", exact: true })
      .selectOption("visa-rechazada");
    await revisar.click();
    await expect(page.getByText(/Confirma el pago de SIM375/)).toBeVisible();
    await confirmar.click();
    await expect(
      page.getByText("Fondos insuficientes en la tarjeta de prueba."),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Registrar pago en efectivo" }),
    ).toBeEnabled();

    await page
      .getByRole("combobox", { name: "Tarjeta de prueba", exact: true })
      .selectOption("mastercard-aprobada");
    await revisar.click();
    await confirmar.click();
    const recibo = page.getByRole("region", {
      name: "Recibo de pago simulado",
    });
    await expect(recibo.getByText("Mastercard •••• 4444")).toBeVisible();
    const referencia = await recibo.getByText(/^tarjeta-/).innerText();

    await page.reload();
    await page
      .getByRole("button", { name: "Usar última referencia de esta pestaña" })
      .click();
    await expect(page.getByLabel("Referencia del recibo")).toHaveValue(
      referencia,
    );
    await page
      .getByRole("button", { name: "Consultar recibo", exact: true })
      .click();
    await expect(recibo.getByText(referencia)).toBeVisible();

    await page.emulateMedia({ media: "print" });
    await expect(recibo.getByText("Mastercard •••• 4444")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Imprimir o guardar en PDF" }),
    ).toBeHidden();
  } finally {
    try {
      if (cobroId !== undefined) {
        await db.query("DELETE FROM intento_pago_tarjeta WHERE cobro_id = $1", [
          cobroId,
        ]);
        await db.query("DELETE FROM pago WHERE cobro_id = $1", [cobroId]);
        await db.query("DELETE FROM cobro WHERE id = $1", [cobroId]);
      }
    } finally {
      await db.end();
    }
  }
});
