import assert from "node:assert/strict";

export const adolfo = { id: "63731047-b5a9-4b05-a14b-8cf6507efc98", name: "Adolfo Marquardt" };
export const alden = { id: "39cc9d76-0952-4ded-9b39-b97d1e43b9cf", name: "Alden Considine" };

export async function choosePatient(page, { name, id }) {
  await page.getByRole("button", { name: "Sign in to your passport" }).click();
  const directory = page.frameLocator('iframe[title="SMART Health IT R4 patient directory"]');
  await directory.locator("a.patient").first().waitFor();
  const search = directory.getByPlaceholder("Search by name...");
  await search.fill(name.split(" ").at(-1));
  await search.press("Enter");
  await directory.locator("a.patient").filter({ hasText: id }).locator(".patient-select-zone").click();
  await directory.getByRole("button", { name: "OK", exact: true }).click();
  // The course renders Login before the selected patient's option finishes loading.
  await page.locator(`select option[value="${id}"]:checked`).waitFor({ state: "attached" });
  assert.equal(await page.locator("select").inputValue(), id, "course login must show the selected patient");
}
