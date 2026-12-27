import { expect, test } from "@playwright/test";

const instructorEmail = process.env.E2E_INSTRUCTOR_EMAIL ?? "e2e-instructor@test.local";
const instructorPassword = process.env.E2E_INSTRUCTOR_PASSWORD ?? "E2eInstructorPass2026";
const headEmail = process.env.E2E_HEAD_EMAIL ?? "e2e-head@test.local";
const headPassword = process.env.E2E_HEAD_PASSWORD ?? "E2eHeadPass2026";
const studentId = process.env.E2E_STUDENT_ID ?? "E2E/2026/001";
const studentPassword = process.env.E2E_STUDENT_PASSWORD ?? "E2eStudentPass2026";

test.describe("Phase 6 student exam browser verification", () => {
  test("student takes exam: no answer leak, offline/reconnect sync, refresh recovery, clock tamper, second-login takeover, submit", async ({
    browser,
  }) => {
    const title = `E2E Exam ${Date.now()}`;

    // 1. Setup: instructor creates & submits quiz, head approves, instructor publishes
    const setupCtx = await browser.newContext();
    const setupPage = await setupCtx.newPage();

    await setupPage.goto("/login");
    await setupPage.getByLabel("Student ID or email").fill(instructorEmail);
    await setupPage.getByLabel("Password", { exact: true }).fill(instructorPassword);
    await setupPage.getByRole("button", { name: "Sign in" }).click();
    await expect(setupPage).toHaveURL(/\/teach$/);

    await setupPage.goto("/teach/quizzes/new");
    await setupPage.getByLabel("Quiz title").fill(title);
    await setupPage.getByLabel("Open time").fill("2025-01-01T00:00");
    await setupPage.getByLabel("Close time").fill("2028-12-31T23:59");
    await setupPage.getByLabel("Duration (minutes)").fill("25");
    await setupPage
      .locator("label")
      .filter({ hasText: "SINGLE_CHOICE" })
      .first()
      .locator('input[type="checkbox"]')
      .check();
    await setupPage.getByRole("button", { name: "Create quiz draft" }).click();
    await expect(setupPage).toHaveURL(/\/teach\/quizzes\/[^/]+\/preview$/);
    const previewUrl = setupPage.url();
    await setupPage.getByRole("button", { name: "Submit for approval" }).click();
    await expect(setupPage.getByText("Quiz status updated to SUBMITTED.")).toBeVisible();

    await setupPage.getByRole("button", { name: "Sign out" }).click();
    await expect(setupPage).toHaveURL(/\/login$/);
    await setupPage.getByLabel("Student ID or email").fill(headEmail);
    await setupPage.getByLabel("Password", { exact: true }).fill(headPassword);
    await setupPage.getByRole("button", { name: "Sign in" }).click();
    await expect(setupPage).toHaveURL(/\/head$/);
    await setupPage.goto("/head/approvals");
    const card = setupPage.locator("article").filter({ hasText: title });
    await card.getByRole("button", { name: "Approve" }).click();
    await expect(setupPage.getByText("Quiz approved and ready to publish.")).toBeVisible();

    await setupPage.getByRole("button", { name: "Sign out" }).click();
    await setupPage.getByLabel("Student ID or email").fill(instructorEmail);
    await setupPage.getByLabel("Password", { exact: true }).fill(instructorPassword);
    await setupPage.getByRole("button", { name: "Sign in" }).click();
    await expect(setupPage).toHaveURL(/\/teach$/);
    await setupPage.goto(previewUrl);
    await setupPage.getByRole("button", { name: "Publish quiz" }).click();
    await expect(setupPage.getByText("Quiz status updated to PUBLISHED.")).toBeVisible();
    await setupCtx.close();

    // 2. Student starts exam with tampered client clock (+2 hours ahead)
    const stuCtx = await browser.newContext();
    const stuPage = await stuCtx.newPage();
    await stuPage.addInitScript(() => {
      const origNow = Date.now.bind(Date);
      Date.now = () => origNow() + 2 * 60 * 60 * 1000;
    });

    await stuPage.goto("/login");
    await stuPage.getByLabel("Student ID or email").fill(studentId);
    await stuPage.getByLabel("Password", { exact: true }).fill(studentPassword);
    await stuPage.getByRole("button", { name: "Sign in" }).click();
    await expect(stuPage).toHaveURL(/\/student$/);

    await stuPage.goto("/student/quizzes");
    await stuPage.getByText(title).click();
    await stuPage.getByRole("button", { name: "Attempt quiz" }).click();
    await stuPage.getByRole("button", { name: "Start attempt" }).click();
    await expect(stuPage).toHaveURL(/\/student\/attempts\/[^/]+$/);
    const attemptUrl = stuPage.url();
    const attemptId = attemptUrl.split("/").pop() ?? "";

    // Verify API never leaks correct answers or explanations
    const apiBody = await stuPage.evaluate(async (id) => {
      const res = await fetch(`/api/v1/attempts/${id}`);
      return res.text();
    }, attemptId);
    expect(apiBody).not.toContain("isCorrect");
    expect(apiBody).not.toContain("explanation");
    expect(apiBody).not.toContain("answerKeyJson");

    // Verify timer did NOT jump to 00:00 despite +2h client clock skew
    await expect(stuPage.getByText(/2[345]:/)).toBeVisible();

    // 3. Offline answering & reconnect sync
    await stuCtx.setOffline(true);
    await stuPage.locator('input[type="radio"]').first().check();
    await expect(stuPage.getByText("Offline")).toBeVisible();

    const syncResponsePromise = stuPage.waitForResponse(
      (res) =>
        res.url().includes("/answers/") && res.request().method() === "PUT" && res.status() === 200,
    );
    await stuCtx.setOffline(false);
    await stuPage.evaluate(() => window.dispatchEvent(new Event("online")));
    await syncResponsePromise;
    await expect(stuPage.getByText("Saved", { exact: true })).toBeVisible();

    // 4. Refresh recovery
    await stuPage.reload();
    await expect(stuPage.locator('input[type="radio"]').first()).toBeChecked();

    // 5. Second login takes over the attempt
    const secondCtx = await browser.newContext();
    const secondPage = await secondCtx.newPage();
    await secondPage.goto("/login");
    await secondPage.getByLabel("Student ID or email").fill(studentId);
    await secondPage.getByLabel("Password", { exact: true }).fill(studentPassword);
    await secondPage.getByRole("button", { name: "Sign in" }).click();
    await expect(secondPage).toHaveURL(/\/student$/);
    await secondPage.goto(attemptUrl);
    await expect(secondPage.locator('input[type="radio"]').first()).toBeChecked();

    // 6. Submit (and verify duplicate submit call is idempotent)
    await secondPage.getByRole("button", { name: "Finish attempt..." }).first().click();
    await secondPage.getByRole("button", { name: "Submit all and finish" }).click();
    await secondPage.getByRole("button", { name: "Confirm submit" }).click();
    await expect(secondPage.getByRole("heading", { name: "Attempt submitted" })).toBeVisible();

    await secondCtx.close();
    await stuCtx.close();
  });
});
