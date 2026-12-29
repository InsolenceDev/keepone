// Draw the sample prints locally. Copies share bytes, including the texture.
function print(kind, width) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = Math.round(width * 1.25)
  const c = canvas.getContext('2d')
  c.scale(width / 400, width / 400)
  const fill = (color, d) => {
    c.fillStyle = color
    c.fill(new Path2D(d))
  }
  const rect = (color, x, y, w, h) => {
    c.fillStyle = color
    c.fillRect(x, y, w, h)
  }
  const disk = (color, x, y, r) => {
    c.beginPath()
    c.arc(x, y, r, 0, 7)
    c.fillStyle = color
    c.fill()
  }
  const line = (color, width, d) => {
    c.strokeStyle = color
    c.lineWidth = width
    c.stroke(new Path2D(d))
  }
  const night = '#122d46',
    pale = '#fff1cb',
    lake = '#136d83',
    red = '#eb4932'
  if (kind === 0) {
    rect('#ffba68', 0, 0, 400, 500)
    disk(pale, 270, 135, 86)
    fill('#ec6143', 'M0 214L65 142 92 161 192 45 280 193 310 156 400 239V500H0Z')
    fill('#cb3540', 'M192 45L163 147 179 154 87 266 215 261 210 202 259 185Z')
    fill(pale, 'M129 118L192 45 249 140 205 104 190 123 183 84 167 117 159 111Z')
    fill('#54528b', 'M0 145L40 209 90 221 161 275 224 245 263 209 316 215 400 87V500H0Z')
    fill('#243b6a', 'M0 263L70 277 123 323 207 320 313 250 345 237 400 205V500H0Z')
    fill('#77c3cd', 'M0 320H400V500H0Z')
    fill(lake, 'M0 321L306 321 108 330 270 343 119 357 0 355Z')
    fill('#fbaf6f', 'M340 328L270 334 324 342 190 348 305 348 214 357 340 366 152 380H357Z')
    fill(night, 'M0 298L182 398 288 376 400 280V500H0Z')
    for (const [x, y, h] of [
      [22, 352, 145],
      [76, 381, 122],
      [102, 382, 84],
      [330, 379, 90],
      [396, 353, 174],
      [363, 352, 144],
    ]) {
      for (let i = 0; i < 6; i++) {
        const a = y - h + i * h * 0.137,
          w = h * (0.065 + 0.019 * i)
        fill(night, 'M' + x + ' ' + a + 'l' + w + ' ' + h * 0.34 + 'h-' + 2 * w + 'Z')
      }
    }
    line(night, 2, 'M-8 139L408 10M-8 145L408 16M99 110V144')
    rect(night, 70, 142, 58, 46)
    rect(red, 73, 145, 52, 39)
    rect(night, 76, 149, 20, 15)
    rect(night, 102, 149, 20, 15)
    rect(pale, 76, 169, 46, 3)
  } else if (kind === 1) {
    rect('#65ccd4', 0, 0, 400, 500)
    disk(pale, 134, 139, 92)
    fill('#49a2af', 'M0 166L155 258 284 218 400 240V310H0Z')
    rect(lake, 0, 260, 400, 240)
    for (let i = 0; i < 12; i++) rect('#9fded0', (i * 47) % 185, 268 + 7 * i, 15 + i * 5, 3)
    fill(night, 'M0 379L189 310 235 258 400 209V500H0Z')
    fill(pale, 'M241 288L256 102H304L318 266Z')
    fill(red, 'M252 144H307L310 182H249ZM246 224H314L318 259H243Z')
    rect(night, 242, 97, 76, 10)
    rect(night, 256, 61, 48, 38)
    rect(pale, 263, 69, 34, 26)
    fill(red, 'M245 63L280 31 315 63Z')
    for (const [x, y] of [
      [75, 140],
      [130, 104],
      [154, 164],
    ])
      line(night, 5, 'M' + x + ' ' + y + 'q14 -1 23 10q5 -15 20 -17')
  } else {
    rect('#ffd850', 0, 0, 400, 500)
    for (const [x, y] of [
      [68, 40],
      [257, 126],
      [57, 256],
      [292, 362],
    ]) {
      disk(red, x, y, 104)
      disk('#ff9438', x, y, 91)
      disk(pale, x, y, 82)
      for (let i = 0; i < 9; i++) {
        c.save()
        c.translate(x, y)
        c.rotate((i * 2 * Math.PI) / 9)
        fill('#f6692d', 'M10 0L72 -23Q80 0 72 23Z')
        c.restore()
      }
      fill('#105849', 'M' + (x + 60) + ' ' + (y - 65) + 'q20 -117 133 -77q-26 76 -133 77')
    }
    rect(night, 0, 391, 400, 109)
  }
  c.fillStyle = pale
  c.textAlign = 'center'
  c.font = 'bold 47px Georgia, serif'
  c.fillText(['Alpine pass', 'North light', 'Citrus fair'][kind], 200, 458)
  const image = c.getImageData(0, 0, canvas.width, canvas.height)
  let seed = 567
  for (let i = 0; i < image.data.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const grain = (seed >>> 27) - 16
    for (let j = i; j < i + 3; j++) image.data[j] += grain
  }
  c.putImageData(image, 0, 0)
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
}

export async function sample() {
  const [mountain, coast, citrus] = await Promise.all([print(0, 896), print(1, 640), print(2, 480)])
  const note = 'Matte paper\n40 × 50 cm\nTrim to edge\n'
  const data = [
    ['Prints/Alpine pass.png', mountain, 5],
    ['Backup/Alpine pass copy.png', mountain, 12],
    ['Downloads/Poster 01.png', mountain, 16],
    ['Prints/North light.png', coast, 2],
    ['Backup/Lighthouse.png', coast, 11],
    ['Prints/Citrus fair.png', citrus, 9],
    ['Downloads/Citrus.png', citrus, 8],
    ['Prints/Paper notes.txt', note, 8],
    ['Backup/Stock.txt', note, 17],
    ['Prints/Run size.txt', '150 prints per design\n', 9],
    ['Prints/Delivery.txt', 'Collect from the workshop on Friday.\n', 3],
    ['Prints/Order.csv', 'title,qty\nAlpine pass,150\nNorth light,150\nCitrus fair,150\n', 6],
  ]
  return {
    paths: data.map(([path]) => path),
    files: data.map(
      ([path, content, day]) =>
        new File([content], path.split('/').pop(), {
          type: content.type || 'text/plain',
          lastModified: Date.UTC(2026, 3, day, 12),
        }),
    ),
  }
}
