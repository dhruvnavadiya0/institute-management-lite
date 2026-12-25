import { expect, test } from "@playwright/test";

test("dashboard opens directly into Summit Learning Centre", async ({
  page,
}) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/dashboard/);
  await expect(
    page.getByRole("heading", { name: "Institute Overview" })
  ).toBeVisible();
});
