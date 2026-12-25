import { expect, test } from "@playwright/test";

test.describe("ClassDesk E2E QA Suite", () => {
  test("unauthenticated redirect and Demo Sign-In copy", async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByText("Demo Sign-In")).toBeVisible();
    await expect(
      page.getByText(/fictional demonstration data/i).first()
    ).toBeVisible();
    expect(consoleErrors).toEqual([]);
  });

  test("staff RBAC hides admin-only controls", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Fill Staff Demo" }).click();
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 15000 });

    await page.goto("/courses");
    await expect(page.getByRole("heading", { name: "Courses" })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Add Course" })
    ).toHaveCount(0);

    await page.goto("/batches");
    await expect(page.getByRole("heading", { name: "Batches" })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Add Batch" })
    ).toHaveCount(0);

    await page.goto("/fees");
    await expect(
      page.getByRole("heading", { name: "Fees & Payments" })
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Void" })).toHaveCount(0);

    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login/);
  });

  test("admin workflows, viewports (1440, 768, 390), and AI error handling", async ({
    page,
  }) => {
    test.setTimeout(60000);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto("/login");
    await page.getByRole("button", { name: "Fill Admin Demo" }).click();
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 15000 });
    await expect(
      page.getByRole("heading", { name: "Institute Overview" })
    ).toBeVisible();

    // Check responsive viewports across key pages with no horizontal overflow
    const viewports = [
      { width: 1440, height: 900 },
      { width: 768, height: 1024 },
      { width: 390, height: 844 },
    ];

    for (const vp of viewports) {
      await page.setViewportSize(vp);
      for (const path of [
        "/dashboard",
        "/enquiries",
        "/students",
        "/attendance",
        "/fees",
        "/reports",
        "/assistant",
      ]) {
        await page.goto(path, { waitUntil: "domcontentloaded" });
        await page.waitForTimeout(300);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth + 1
        );
        expect(overflow, `Horizontal overflow on ${path} at ${vp.width}px`).toBe(
          false
        );
      }
    }

    // Verify AI Assistant handles 429 and 503 cleanly without crashing
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/assistant");

    await page.route("**/api/ai/ask", async (route) => {
      await route.fulfill({
        status: 429,
        contentType: "application/json",
        body: JSON.stringify({
          error:
            "AI request limit reached. Please wait a few seconds and try again.",
        }),
      });
    });

    await page
      .getByPlaceholder(/Ask about overdue fees/i)
      .fill("Which students have overdue fees?");
    await page.getByRole("button", { name: "Ask" }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: /rate|limit|wait/i })
    ).toBeVisible();

    await page.unroute("**/api/ai/ask");
    await page.route("**/api/ai/ask", async (route) => {
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          error:
            "AI assistant is temporarily unavailable. Core institute operations remain available.",
        }),
      });
    });

    await page.getByRole("button", { name: "Ask" }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: /temporarily unavailable/i })
    ).toBeVisible();

    expect(pageErrors).toEqual([]);
    // Ignore expected 429/503 fetch console errors from mocked AI error test
    const unexpectedErrors = consoleErrors.filter(
      (e) => !e.includes("429") && !e.includes("503")
    );
    expect(unexpectedErrors).toEqual([]);
  });
});
