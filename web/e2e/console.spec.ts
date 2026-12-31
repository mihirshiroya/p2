import { expect, test } from "@playwright/test"

test("enroll a device, follow its stream and see an overheating alert", async ({ page, request }) => {
  const { EF_ADMIN_PASSWORD, EF_DEVICE_TOKEN } = process.env
  if (!EF_ADMIN_PASSWORD || !EF_DEVICE_TOKEN)
    throw new Error("Set EF_ADMIN_PASSWORD and EF_DEVICE_TOKEN for the test API.")
  const id = "test-" + Date.now()
  await page.goto("/")
  await page.getByLabel("Username").fill("admin")
  await page.getByLabel("Password", { exact: true }).fill(EF_ADMIN_PASSWORD)
  await page.getByRole("button", { name: "Sign in" }).click()
  await expect(page.getByText("Live", { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "Enroll device" }).click()
  await page.getByLabel("Device ID").fill(id)
  await page.getByLabel("Display name").fill(id)
  await page.getByLabel("Board").fill("Test board")
  await page.getByRole("dialog").getByRole("button", { name: "Enroll device" }).click()
  const card = page.locator("a.card").filter({ hasText: id })
  await expect(card).toContainText("Offline")
  async function send(temperature: number) {
    const response = await request.post("/api/v1/metrics", {
      headers: { Authorization: "Bearer " + EF_DEVICE_TOKEN },
      data: {
        id,
        name: id,
        board: "Test board",
        processors: ["CPU"],
        temperature,
        power: 7,
        utilization: 50,
        queue: 2,
        p50: 5,
        p95: 6,
        p99: 7,
        misses: 0,
        crashes: 0,
        decision: "CPU within budget",
        ts: Date.now(),
      },
    })
    expect(response.ok()).toBe(true)
  }
  await send(42)
  await expect(card).toContainText("Online")
  await card.click()
  await expect(page.getByText("CPU within budget").first()).toBeVisible()
  await send(91)
  await expect(page.getByText("CPU within budget")).toHaveCount(2)
  await page.getByRole("navigation").getByText("Alerts").click()
  await expect(page.getByText(id + " · overheating")).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.keyboard.press("Control+k")
  const search = page.getByLabel("Search devices and pages")
  await search.fill(id)
  await search.press("Enter")
  await expect(page).toHaveURL(new RegExp("#/devices/" + id + "$"))
  await expect(page.getByText("CPU within budget").first()).toBeVisible()
  await page.getByLabel("Open menu").click()
  await expect(page.getByRole("navigation")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.getByRole("navigation")).toBeHidden()
  await page.getByLabel("Open menu").click()
  await page.getByLabel("Sign out").click()
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible()
})
