import assert from 'node:assert/strict'
import iconv from 'iconv-lite'
import { selectWeek } from './week-input.mjs'

// Keep the same inputs and assertions for both the accepted baseline and its replacement.
export async function checkFixes({
  p,
  report,
  pasteText,
  fileInput,
  click,
  close,
  shot,
  label,
  active,
  generate,
  noOverflow,
}) {
  const failures = new Set()
  function check(code, ok, actual) {
    if (!ok) failures.add(code)
    report(code, (ok ? '通过  ' : '失败  ') + actual)
  }
  async function preview() {
    await p.locator('.stats').waitFor()
    return (await p.locator('.review').allInnerTexts()).map((t) => t.replace(/\s+/g, ' '))
  }
  const html =
    '<table><tr><th>节次<th>周一<th>星期三<tr><td>1<td rowspan="2">数学<br>1-16周<br>李老师<br>教学楼101<td rowspan="2">数据结构<br>1-16周<br>周一帆<br>信息楼402<tr><td>2</table>'
  for (const ext of ['剪贴板', 'html', 'xls']) {
    if (ext === '剪贴板') await pasteText('无效的纯文本回退', html)
    else
      await fileInput({
        name: '周姓教师.' + ext,
        mimeType: 'application/octet-stream',
        buffer: Buffer.from(html),
      })
    const rows = await preview()
    const ok =
      rows.length === 2 &&
      rows[1].includes('数据结构 周三 · 1–2 节') &&
      rows[1].includes('信息楼402 · 周一帆') &&
      !rows.join('').includes('冲突')
    check('B01', ok, ext + ' ' + rows.join(' / '))
    if (ext === '剪贴板') await shot('B01-网格列与教师')
    await close()
  }

  await pasteText(
    '模拟电路实验 星期二 1,2,3节 2-12周(双) 实验楼B204 王老师\n线性代数 星期四 3-4节 1-8(单),9-16(双) 理教202 刘老师',
  )
  await preview()
  await shot('B02-节次与混合周')
  await generate('节次', 2)
  const [a, b] = (await active()).courses
  check(
    'B02',
    a.name === '模拟电路实验' &&
      a.startSection === 1 &&
      a.endSection === 3 &&
      b.name === '线性代数' &&
      b.weeks.join() === '1,3,5,7,10,12,14,16',
    a.name + ' ' + a.startSection + '–' + a.endSection + ' 节 / ' + b.name + ' ' + b.weeks.join() + ' 周',
  )

  await pasteText('单周A课 周一 1-2节 1-15周(单) 教101 甲老师\n双周B课 周一 1-2节 2-16周(双) 教102 乙老师')
  const parity = await preview()
  await generate('单双周', 2)
  const [odd, even] = (await active()).courses
  await selectWeek(p, 20)
  const week20 = await p.locator('.slot').count()
  check(
    'B03',
    odd.name === '单周A课' &&
      even.name === '双周B课' &&
      odd.location === '教101' &&
      even.location === '教102' &&
      odd.weeks.join() === '1,3,5,7,9,11,13,15' &&
      even.weeks.join() === '2,4,6,8,10,12,14,16' &&
      week20 === 0,
    parity.join(' / ') + ' 第20周 ' + week20 + ' 门',
  )
  await shot('B03-第20周')

  for (const encoding of ['gbk', 'utf8']) {
    const csv = '科目,上课周几,节数范围,起止周,上课地点,授课人\n操作系统,周二,3-4节,1-16周,计算机楼301,陈教授'
    await fileInput({ name: '上课周几.csv', mimeType: 'text/csv', buffer: iconv.encode(csv, encoding) })
    const rows = await preview()
    await p.getByText('调整列映射').click()
    const fields = await p.locator('details select').evaluateAll((selects) => selects.map((s) => s.value))
    check(
      'B04',
      fields[1] === '1' &&
        fields[5] === '3' &&
        rows[0].includes('周二 · 3–4 节 · 1-16周') &&
        (await p.getByRole('button', { name: '生成课程表' }).isEnabled()),
      encoding + ' 星期列/周次列（从0起） ' + fields[1] + '/' + fields[5] + ' ' + rows.join(' / '),
    )
    if (encoding === 'gbk') await shot('B04-自动映射')
    await close()
  }

  await pasteText('线性代数◇星期二◇第1-2节◇1-16周◇理教101◇王明')
  const fields = await preview()
  check(
    'B07',
    fields.length === 1 &&
      fields[0].includes('线性代数 周二 · 1–2 节 · 1-16周') &&
      fields[0].includes('理教101 · 王明'),
    fields.join(' / '),
  )
  await shot('B07-菱形分隔')
  await close()

  await pasteText(
    '重叠E课 周五 1-2节 第1周 教301 戊老师\n重叠F课 周五 2-3节 第1周 教302 己老师\n非本周G课 周五 3-4节 第2周 教303 庚老师',
  )
  await generate('冲突', 3)
  await label('显示非本周课程').check()
  await click('日视图')
  const day = p.locator('.date-strip button').filter({ hasText: '周五' })
  await day.click()
  await day.hover()
  await shot('B05-B06-日视图悬停')
  const tags = await p
    .locator('.day-card')
    .evaluateAll((cards) =>
      cards.map((c) => [c.querySelector('strong').innerText.trim(), c.querySelector('em')?.innerText || '']),
    )
  check(
    'B05',
    tags.length === 3 &&
      tags[0][1] === '冲突·2门' &&
      tags[1][1] === '冲突·2门' &&
      tags[2][0].includes('非本周G课') &&
      !tags[2][1],
    JSON.stringify(tags),
  )
  const style = await day.evaluate((d) => [
    getComputedStyle(d).backgroundColor,
    getComputedStyle(d).color,
    getComputedStyle(d.querySelector('small')).backgroundColor,
    getComputedStyle(d.querySelector('small')).color,
  ])
  const luminance = (color) =>
    color
      .match(/\d+/g)
      .map((n) => Number(n) / 255)
      .map((n) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4))
      .reduce((sum, n, i) => sum + n * [0.2126, 0.7152, 0.0722][i], 0)
  // The date number has its own circular background, separate from the weekday.
  const values = style.map(luminance)
  const ratios = [0, 2].map(
    (i) => (Math.max(values[i], values[i + 1]) + 0.05) / (Math.min(values[i], values[i + 1]) + 0.05),
  )
  check(
    'B06',
    (await day.getAttribute('aria-pressed')) === 'true' && Math.min(...ratios) >= 4.5,
    style.join(' / ') + ' 星期和日期对比度 ' + ratios.map((n) => n.toFixed(2)).join(' / '),
  )
  await p.setViewportSize({ width: 390, height: 844 })
  await noOverflow()
  await shot('B05-窄屏日视图')
  check(
    'B05',
    (await p.locator('.day-card em').count()) === 2 &&
      (await p.locator('.day-card').filter({ hasText: '非本周G课' }).locator('em').count()) === 0,
    '390×844 冲突标签 ' + (await p.locator('.day-card em').count()),
  )
  await selectWeek(p, 2)
  check(
    'B05',
    (await p.locator('.day-card em').count()) === 0,
    '第 2 周冲突标签 ' + (await p.locator('.day-card em').count()),
  )
  await noOverflow()
  assert.deepEqual([...failures], [], '回归失败 ' + [...failures].join('、'))
}
