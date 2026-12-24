export async function selectWeek(page, week) {
  await page.getByRole('button', { name: '选择周次', exact: true }).click()
  const sheet = page.locator('.week-picker-sheet')
  await sheet.waitFor()
  await sheet.locator('.week-cell').nth(Number(week) - 1).click()
  await sheet.waitFor({ state: 'hidden' })
}
