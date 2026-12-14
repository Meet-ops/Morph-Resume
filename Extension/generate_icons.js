const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

// Helper to create a valid uncompressed PNG buffer
function createPng(width, height, r, g, b) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  // IHDR chunk
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.writeUInt8(8, 8); // bit depth 8
  ihdr.writeUInt8(2, 9); // color type 2 (Truecolor RGB)
  ihdr.writeUInt8(0, 10); // compression method 0
  ihdr.writeUInt8(0, 11); // filter method 0
  ihdr.writeUInt8(0, 12); // interlace method 0
  const ihdrChunk = makeChunk("IHDR", ihdr);

  // Raw image data with filter byte 0 at start of each scanline
  const scanline = Buffer.alloc(1 + width * 3);
  scanline[0] = 0; // Filter: None
  for (let i = 0; i < width; i++) {
    scanline[1 + i * 3] = r;
    scanline[1 + i * 3 + 1] = g;
    scanline[1 + i * 3 + 2] = b;
  }

  const rawData = Buffer.concat(Array(height).fill(scanline));
  const compressed = zlib.deflateSync(rawData);
  const idatChunk = makeChunk("IDAT", compressed);

  // IEND chunk
  const iendChunk = makeChunk("IEND", Buffer.alloc(0));

  return Buffer.concat([signature, ihdrChunk, idatChunk, iendChunk]);
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const body = Buffer.concat([typeBuf, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

// Standard CRC32 table
const crcTable = [];
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c;
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

const iconsDir = path.resolve(__dirname, "icons");
if (!fs.existsSync(iconsDir)) fs.mkdirSync(iconsDir, { recursive: true });

// Emerald green brand color: (16, 185, 129)
fs.writeFileSync(path.join(iconsDir, "icon16.png"), createPng(16, 16, 16, 185, 129));
fs.writeFileSync(path.join(iconsDir, "icon48.png"), createPng(48, 48, 16, 185, 129));
fs.writeFileSync(path.join(iconsDir, "icon128.png"), createPng(128, 128, 16, 185, 129));

console.log("Extension icons generated successfully!");
