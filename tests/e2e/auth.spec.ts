import { expect, test } from "@playwright/test";

test.describe("Phase 2 auth redirects and forbidden pages", () => {
  test("redirects unauthenticated visitors from / to /login", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  });

  test("redirects unauthenticated visitors away from protected role routes", async ({ page }) => {
    for (const path of ["/admin", "/super/settings", "/head", "/teach", "/student", "/profile"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login$/);
    }
  });

  test("shows closed message on /register when registration switch is off", async ({ page }) => {
    await page.goto("/register");
    await expect(page.getByRole("heading", { name: "Registration is closed" })).toBeVisible();
  });

  test("shows clear error alert on invalid login credentials", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Student ID or email").fill("nonexistent@wptc.edu.et");
    await page.getByLabel("Password", { exact: true }).fill("WrongPassword123");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: "Invalid student ID, email, or password." }),
    ).toBeVisible();
  });

  test("student login redirects to /student and blocks /admin & /super/settings", async ({
    page,
  }) => {
    const studentId = process.env.E2E_STUDENT_ID;
    const studentPassword = process.env.E2E_STUDENT_PASSWORD;
    test.skip(!studentId || !studentPassword, "E2E student credentials not provided");

    await page.goto("/login");
    await page.getByLabel("Student ID or email").fill(studentId ?? "");
    await page.getByLabel("Password", { exact: true }).fill(studentPassword ?? "");
    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(page).toHaveURL(/\/student$/);
    await expect(page.getByRole("heading", { name: "My courses" })).toBeVisible();

    await page.goto("/admin");
    await expect(page).toHaveURL(/\/forbidden$/);
    await expect(page.getByRole("heading", { name: "Access denied" })).toBeVisible();

    await page.goto("/super/settings");
    await expect(page).toHaveURL(/\/forbidden$/);
    await expect(page.getByRole("heading", { name: "Access denied" })).toBeVisible();

    await page.goto("/student");
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login$/);
  });
});
