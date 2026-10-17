import { test, expect } from "@playwright/test";

test("flujo de caja: abrir, movimientos y cerrar", async ({ page }) => {
  // 1. Login
  await page.goto("/login");
  await page.context().clearCookies();
  await page.evaluate(() => localStorage.clear());
  await page.getByPlaceholder("admin").fill("admin");
  await page.getByPlaceholder("********").fill("ChangeMe123!");
  await page.getByRole("button", { name: "Ingresar" }).click();
  await page.waitForURL("/dashboard");

  // 2. Ir a caja
  await page.goto("/caja");
  await page.waitForTimeout(500);

  // Cerrar caja si ya esta abierta para empezar limpio
  const closeButton = page.locator('button:has-text("Cerrar caja")');
  if (await closeButton.isVisible().catch(() => false)) {
    await page.locator('input[type="number"]').nth(1).fill("0");
    await closeButton.click();
    await page.waitForTimeout(500);
  }

  // 3. Abrir caja con $100
  await page.locator('input[type="number"]').nth(0).fill("100");
  await page.locator('button:has-text("Abrir caja")').click();
  await expect(page.getByText("Caja abierta", { exact: false }).nth(0)).toBeVisible();

  // 4. Registrar ingreso de $25
  await page.getByRole("button", { name: "ingreso" }).click();
  await page.locator('input[placeholder="Monto"]').fill("25");
  await page.locator('input[placeholder="Concepto (ej. pago de flete)"]').fill("Pago de flete");
  await page.locator('button:has-text("Registrar movimiento")').click();
  await expect(page.getByText("Ingreso registrado")).toBeVisible();

  // 5. Registrar egreso de $10
  await page.getByRole("button", { name: "egreso" }).click();
  await page.locator('input[placeholder="Monto"]').fill("10");
  await page.locator('input[placeholder="Concepto (ej. pago de flete)"]').fill("Gastos varios");
  await page.locator('button:has-text("Registrar movimiento")').click();
  await expect(page.getByText("Egreso registrado")).toBeVisible();

  // 6. Cerrar caja con $115
  await page.locator('input[type="number"]').nth(1).fill("115");
  await page.locator('button:has-text("Cerrar caja")').click();
  await expect(page.getByText("Caja cerrada")).toBeVisible();
  // .first(): la tabla de historial de turnos tiene columnas con el mismo nombre
  await expect(page.getByText("Esperado").first()).toBeVisible();
  await expect(page.getByText("Contado").first()).toBeVisible();
  await expect(page.getByText("Diferencia").first()).toBeVisible();
});
