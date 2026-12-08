import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

function chunk(name, data) {
  const bytes = Buffer.concat([Buffer.from(name), data]);
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  const header = Buffer.alloc(4);
  const footer = Buffer.alloc(4);
  header.writeUInt32BE(data.length);
  footer.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
  return Buffer.concat([header, bytes, footer]);
}

function png(width, height, pixel) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const stride = width * 4 + 1;
  const data = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) data.set(pixel(x, y), y * stride + 1 + x * 4);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header),
    chunk('IDAT', deflateSync(data)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

function blend(a, b, amount) {
  return a.map((channel, index) => Math.round(channel + (b[index] - channel) * amount));
}

const width = 1440;
const height = 410;
const layers = [
  { peaks: [[0, 198], [380, 195], [520, 139], [620, 178], [765, 107], [855, 156], [1022, 64], [1195, 165], [1310, 96], [1440, 170]], top: [153, 182, 219], bottom: [221, 234, 249] },
  { peaks: [[0, 229], [439, 219], [655, 221], [785, 167], [906, 225], [1090, 166], [1195, 203], [1360, 150], [1440, 195]], top: [127, 161, 206], bottom: [195, 218, 243] },
  { peaks: [[0, 292], [480, 250], [706, 286], [908, 239], [1040, 274], [1235, 225], [1440, 249]], top: [100, 138, 185], bottom: [167, 196, 223] },
  { peaks: [[0, 360], [475, 320], [864, 348], [1050, 322], [1250, 288], [1440, 306]], top: [68, 111, 158], bottom: [95, 148, 179] },
];

const profiles = layers.map(({ peaks }, index) => Array.from({ length: width }, (_, x) => {
  const upper = peaks.findIndex(([point]) => point > x);
  const [leftX, leftY] = peaks[upper - 1];
  const [rightX, rightY] = peaks[upper];
  const base = leftY + (rightY - leftY) * (x - leftX) / (rightX - leftX);
  return base + 9 * Math.sin(x * .016 + index) + 4 * Math.sin(x * .071 + index * 4) + 2 * Math.sin(x * .16);
}));

let seed = 28819;
function random() {
  seed = (1664525 * seed + 1013904223) >>> 0;
  return seed / 4294967296;
}

const forest = new Uint8Array(width * height);
for (let layer = 2; layer < 4; layer++) {
  for (let x = 370; x < width; x += 4 + Math.floor(random() * 10)) {
    const base = Math.floor(profiles[layer][x] + 9 + random() * 74);
    const treeHeight = Math.floor((8 + random() * 26) * (layer === 3 ? 1.5 : 1));
    for (let offset = 0; offset < treeHeight; offset++) {
      const y = base - treeHeight + offset;
      const spread = Math.ceil(offset * .24 * (.55 + .45 * Math.abs(Math.sin(offset * .65))));
      if (y < 0 || y >= height) continue;
      for (let col = Math.max(0, x - spread); col <= Math.min(width - 1, x + spread); col++) {
        forest[y * width + col] = layer + 1;
      }
    }
  }
}

const landscape = png(width, height, (x, y) => {
  const glow = Math.max(0, 1 - Math.hypot((x - 1104) / 550, (y - 85) / 280));
  let tone = blend([137, 178, 228], [235, 241, 255], Math.min(1, y / 385 + glow * .6));
  for (let layer = 0; layer < layers.length; layer++) {
    const ridge = profiles[layer][x];
    if (y < ridge) continue;
    const elevation = y - ridge;
    const snow = layer === 0 && ridge < 165 && elevation < 16 + 7 * Math.sin(x * .11);
    tone = snow
      ? blend([197, 216, 242], [241, 247, 255], (1 + Math.sin(x * .114)) * .36)
      : blend(layers[layer].top, layers[layer].bottom, Math.min(1, elevation / 150));
  }
  const tree = forest[y * width + x];
  if (tree) tone = blend(tone, tree === 4 ? [25, 66, 106] : [71, 110, 157], .73);
  const grain = .98 + random() * .04;
  return [...tone.map(channel => Math.min(255, Math.round(channel * grain))), 255];
});

const iconPng = png(64, 64, (x, y) => {
  const distance = Math.hypot(Math.max(13 - x, x - 50, 0), Math.max(13 - y, y - 50, 0));
  if (distance > 13) return [0, 0, 0, 0];
  const clasp = y < 34 && y >= 16 && Math.abs(Math.hypot(x - 31.5, y - 28) - 10) < 2.4;
  const body = x >= 18 && x <= 45 && y >= 29 && y <= 47;
  const keyhole = (x - 31.5) ** 2 + (y - 36) ** 2 < 9 || (Math.abs(x - 31.5) < 1.5 && y >= 36 && y <= 42);
  return clasp || (body && !keyhole) ? [251, 253, 255, 255] : [...blend([83, 125, 243], [79, 64, 182], (x + y) / 126), 255];
});
const ico = Buffer.alloc(22);
ico.writeUInt16LE(1, 2);
ico.writeUInt16LE(1, 4);
ico[6] = 64;
ico[7] = 64;
ico.writeUInt16LE(1, 10);
ico.writeUInt16LE(32, 12);
ico.writeUInt32LE(iconPng.length, 14);
ico.writeUInt32LE(22, 18);

const to = name => new URL('../' + name, import.meta.url);
mkdirSync(to('src/assets/'), { recursive: true });
mkdirSync(to('src-tauri/icons/'), { recursive: true });
writeFileSync(to('src/assets/landscape.png'), landscape);
writeFileSync(to('src-tauri/icons/icon.ico'), Buffer.concat([ico, iconPng]));
