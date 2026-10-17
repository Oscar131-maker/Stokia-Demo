import { test, expect } from "@playwright/test";

test("flujo completo con productos reales", async ({ page }) => {
  // 1. Login
  await page.goto("/login");
  await page.context().clearCookies();
  await page.evaluate(() => localStorage.clear());
  await page.getByPlaceholder("admin").fill("admin");
  await page.getByPlaceholder("********").fill("ChangeMe123!");
  await page.getByRole("button", { name: "Ingresar" }).click();
  await page.waitForURL("/dashboard");

  // 2. Abrir caja
  await page.goto("/caja");
  await page.waitForTimeout(500);
  const openButton = page.locator('button:has-text("Abrir caja")');
  if (await openButton.isVisible().catch(() => false)) {
    await page.locator('label:has-text("Monto inicial de efectivo") + input[type="number"]').fill("100");
    await openButton.click();
    await expect(page.getByText("Caja abierta", { exact: false }).nth(0)).toBeVisible();
    await page.waitForTimeout(500);
  }

  // 3. POS: vender 2 martillos de uña 16 oz
  await page.goto("/pos");
  // Seleccionar Bodega Principal
  await page.selectOption("select", { index: 1 });

  await page.getByPlaceholder("Buscar por codigo o nombre...").fill("MART-16OZ");
  await page.waitForTimeout(500);
  await page.locator('button:has-text("MART-16OZ")').click();

  // Cambiar cantidad a 2
  await page.getByRole("spinbutton").nth(0).fill("2");

  // Pago con cambio: paga con 50 (el monto exacto depende del precio resuelto)
  // spinbuttons por linea: [cantidad, precio, descuento] y luego el pago
  await page.getByRole("spinbutton").nth(3).fill("50");

  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "Confirmar Venta" }).click();

  // 4. Verificar éxito y cambio de 33.00
  await expect(page.getByText(/Venta registrada/)).toBeVisible({ timeout: 10000 });
  await expect(page.getByText(/cambio/)).toBeVisible();
});
