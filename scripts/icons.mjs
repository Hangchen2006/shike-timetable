import sharp from 'sharp'
import { readFileSync, existsSync } from 'node:fs'
for (const size of [180, 192, 512]) {
  await sharp('public/icons/mark.svg', { density: 600 })
    .resize(size, size)
    .png()
    .toFile('public/icons/' + (size === 180 ? 'apple-touch-icon' : size) + '.png')
}
const mark = readFileSync('public/icons/mark.svg', 'utf8')
const glyph = mark.slice(mark.indexOf('<path'), mark.indexOf('</svg>'))
function canvas(size, scale, paths) {
  const margin = 32 * (1 - scale)
  return sharp(
    Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="' +
        size +
        '" height="' +
        size +
        '" viewBox="0 0 64 64"><g transform="translate(' +
        margin +
        ' ' +
        margin +
        ') scale(' +
        scale +
        ')">' +
        paths +
        '</g></svg>',
    ),
  )
}
const maskable = mark
  .replace('rx="17"', 'rx="0"')
  .replace(glyph, '<g transform="translate(4 4) scale(.875)">' + glyph + '</g>')
await sharp(Buffer.from(maskable), { density: 600 }).resize(512).png().toFile('public/icons/maskable-512.png')

const res = 'android/app/src/main/res/'
if (existsSync(res)) {
  const logo = mark.slice(mark.indexOf('<defs>'), mark.indexOf('</svg>'))
  await canvas(288, 0.56, logo)
    .png()
    .toFile(res + 'drawable/splash.png')
  for (const [density, factor] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
    const prefix = res + 'mipmap-' + density + '/ic_launcher'
    await canvas(48 * factor, 1, logo)
      .png()
      .toFile(prefix + '.png')
    await canvas(48 * factor, 1, logo.replace('rx="17"', 'rx="32"'))
      .png()
      .toFile(prefix + '_round.png')
    await canvas(108 * factor, 0.72, glyph)
      .png()
      .toFile(prefix + '_foreground.png')
    for (const orientation of ['port', 'land']) {
      await canvas(288 * factor, 0.56, logo)
        .png()
        .toFile(res + 'drawable-' + orientation + '-' + density + '/splash.png')
    }
  }
}
