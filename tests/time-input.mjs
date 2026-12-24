export async function setTime(page, label, value) {
  await page.getByRole('button', { name: label, exact: true }).click()
  const picker = page.locator('.time-picker-sheet')
  await picker.getByText('键盘输入').click()
  const input = picker.getByLabel('输入时间')
  await input.fill(value)
  await input.press('Enter')
  await picker.getByText('完成', { exact: true }).click()
}
