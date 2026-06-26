import { expect, test } from "@playwright/test";

test("sends a message and renders the mocked assistant reply", async ({
  page,
}) => {
  // Mock the server route so the test never needs a real token or network.
  await page.route("**/api/chat", async (route) => {
    const request = route.request();
    const body = JSON.parse(request.postData() || "{}");
    // Sanity-check the client sends the expected shape.
    expect(body.model).toBeTruthy();
    expect(Array.isArray(body.messages)).toBe(true);

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ content: "Hello from Sprout!", model: body.model }),
    });
  });

  await page.goto("/");

  await expect(page.getByRole("heading", { name: "Loop AI Console" })).toBeVisible();

  const composer = page.getByLabel("Message", { exact: true });
  await composer.fill("Hi there");
  await page.getByRole("button", { name: "Send message" }).click();

  // User turn and assistant reply both appear.
  await expect(page.getByText("Hi there")).toBeVisible();
  await expect(page.getByText("Hello from Sprout!")).toBeVisible();
});

test("connection test reports OK with a mocked 'ok' reply", async ({ page }) => {
  await page.route("**/api/chat", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ content: "ok", model: "openai/gpt-4o-mini" }),
    });
  });

  await page.goto("/");
  await page.getByRole("button", { name: /Test connection/i }).click();
  await expect(page.getByRole("button", { name: /Connection OK/i })).toBeVisible();
});
