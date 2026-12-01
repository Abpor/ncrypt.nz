#!/usr/bin/env node
// Zero-dependency gate for content/labs/media: rejects images that a CMS upload could carry in
// without going through scripts/labs-prepare-image.py (metadata, oversize, bad names, wrong format).
// It validates container structure, not pixel data; the Python helper does the real decode.
import { readdir, readFile, lstat } from 'node:fs/promises';
import { crc32, inflateSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const MAX_BYTES = 2 * 1024 * 1024;
export const MAX_DIMENSION = 2560;
export const NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*\.(?:jpg|png|webp)$/;
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
// Colour-only chunks are harmless; every text/EXIF/ICC/time/ancillary chunk is rejected.
const PNG_ALLOWED = new Set(['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND', 'sRGB', 'gAMA']);
const WEBP_ALLOWED = new Set(['VP8 ', 'VP8L', 'VP8X', 'ALPH']);
const PNG_CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
const PNG_DEPTHS = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };

function parseJpeg(buf, problems) {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) { problems.push('not a JPEG (missing SOI)'); return null; }
  let pos = 2; let size = null; let sawScan = false;
  while (pos < buf.length) {
    if (buf[pos] !== 0xff) { problems.push('corrupt JPEG marker stream'); return size; }
    while (buf[pos] === 0xff) pos++;
    const marker = buf[pos++];
    if (marker === 0xd9) { if (pos !== buf.length) problems.push('data after JPEG end-of-image'); if (!sawScan) problems.push('JPEG has no image scan'); return size; }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue;
    if (pos + 2 > buf.length) break;
    const length = buf.readUInt16BE(pos);
    if (length < 2 || pos + length > buf.length) { problems.push('truncated JPEG segment'); return size; }
    if ((marker >= 0xc0 && marker <= 0xcf) && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (length < 8) { problems.push('truncated JPEG frame header'); return size; }
      size = { height: buf.readUInt16BE(pos + 3), width: buf.readUInt16BE(pos + 5) };
    } else if (marker === 0xe0) {
      if (buf.toString('latin1', pos + 2, pos + 6) !== 'JFIF') problems.push('non-JFIF APP0 segment');
    } else if (marker !== 0xc4 && marker !== 0xdb && marker !== 0xdd && marker !== 0xda) {
      problems.push(`forbidden JPEG segment 0xFF${marker.toString(16).toUpperCase()} (metadata/comment)`);
    }
    pos += length;
    if (marker === 0xda) {
      sawScan = true;
      // Skip entropy-coded data up to the next real marker (FF 00 and RSTn are data).
      while (pos < buf.length - 1 && !(buf[pos] === 0xff && buf[pos + 1] !== 0x00 && !(buf[pos + 1] >= 0xd0 && buf[pos + 1] <= 0xd7))) pos++;
    }
  }
  problems.push('JPEG ends without end-of-image marker');
  return size;
}

function parsePng(buf, problems) {
  if (!buf.subarray(0, 8).equals(PNG_SIG)) { problems.push('not a PNG (bad signature)'); return null; }
  let pos = 8; let size = null; let header = null; const idat = []; let ended = false; let first = true; let lastType = '';
  const counts = { PLTE: 0, tRNS: 0, sRGB: 0, gAMA: 0, IDAT: 0 };
  while (pos + 12 <= buf.length) {
    const length = buf.readUInt32BE(pos); const type = buf.toString('latin1', pos + 4, pos + 8);
    if (pos + 12 + length > buf.length) { problems.push('truncated PNG chunk'); return size; }
    const data = buf.subarray(pos + 8, pos + 8 + length);
    if (crc32(buf.subarray(pos + 4, pos + 8 + length)) !== buf.readUInt32BE(pos + 8 + length)) { problems.push(`bad PNG CRC in ${type}`); return size; }
    if (first && type !== 'IHDR') problems.push('PNG does not start with IHDR');
    first = false;
    if (!PNG_ALLOWED.has(type)) problems.push(`forbidden PNG chunk ${JSON.stringify(type)} (metadata)`);
    if (type === 'IHDR') {
      if (header || length !== 13) problems.push('duplicate or malformed PNG IHDR');
      else {
        header = { width: data.readUInt32BE(0), height: data.readUInt32BE(4), depth: data[8], colour: data[9], compression: data[10], filter: data[11], interlace: data[12] };
        size = { width: header.width, height: header.height };
        if (!PNG_DEPTHS[header.colour]?.includes(header.depth)) problems.push('invalid PNG colour type/bit depth');
        if (header.compression !== 0 || header.filter !== 0 || header.interlace > 1) problems.push('unsupported PNG compression, filter or interlace method');
      }
    }
    if (type === 'IEND' && length !== 0) problems.push('malformed PNG IEND');
    if (counts[type] !== undefined) { counts[type] += 1; if (type !== 'IDAT' && counts[type] > 1) problems.push(`duplicate PNG chunk ${type}`); }
    if (type === 'IDAT') { if (lastType !== 'IDAT' && counts.IDAT > 1) problems.push('PNG IDAT chunks are not contiguous'); idat.push(data); }
    else if (['PLTE', 'tRNS', 'sRGB', 'gAMA'].includes(type) && counts.IDAT) problems.push(`PNG chunk ${type} after image data`);
    lastType = type;
    pos += 12 + length;
    if (type === 'IEND') { ended = true; break; }
  }
  if (!ended) problems.push('PNG has no IEND');
  else if (pos !== buf.length) problems.push('data after PNG IEND');
  if (header?.colour === 3 && !counts.PLTE) problems.push('indexed PNG has no PLTE');
  if (header && [0, 4].includes(header.colour) && counts.PLTE) problems.push('PLTE not allowed for this PNG colour type');
  if (header && counts.IDAT) {
    // Never inflate until the header is fully valid and within limits; cap output at expected+1 byte so
    // a decompression bomb costs at most the real image size in memory.
    const usable = problems.length === 0 && header.width >= 1 && header.height >= 1 && header.width <= MAX_DIMENSION && header.height <= MAX_DIMENSION;
    if (usable) {
      const expected = pngRawLength(header);
      try {
        const raw = inflateSync(Buffer.concat(idat), { maxOutputLength: expected + 1 });
        if (raw.length !== expected) problems.push('PNG pixel data length does not match header');
      } catch (error) { problems.push(error.code === 'ERR_BUFFER_TOO_LARGE' ? 'PNG pixel data is larger than the header allows (decompression bomb)' : 'PNG pixel data does not decompress'); }
    }
  } else if (ended) problems.push('PNG has no image data');
  return size;
}

// Exact decompressed size for the declared layout (Adam7 passes summed for interlaced images).
function pngRawLength({ width, height, depth, colour, interlace }) {
  const bits = PNG_CHANNELS[colour] * depth;
  const rows = (w, h) => (w && h ? (Math.ceil(w * bits / 8) + 1) * h : 0);
  if (!interlace) return rows(width, height);
  const passes = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]];
  return passes.reduce((sum, [x0, y0, dx, dy]) => sum + rows(Math.ceil((width - x0) / dx), Math.ceil((height - y0) / dy)), 0);
}

function parseWebp(buf, problems) {
  if (buf.length < 20 || buf.toString('latin1', 0, 4) !== 'RIFF' || buf.toString('latin1', 8, 12) !== 'WEBP') { problems.push('not a WebP (bad RIFF header)'); return null; }
  if (buf.readUInt32LE(4) + 8 !== buf.length) problems.push('WebP RIFF size does not match file size');
  let pos = 12; let size = null; let bitstream = false;
  while (pos + 8 <= buf.length) {
    const type = buf.toString('latin1', pos, pos + 4); const length = buf.readUInt32LE(pos + 4);
    if (pos + 8 + length > buf.length) { problems.push('truncated WebP chunk'); return size; }
    const data = buf.subarray(pos + 8, pos + 8 + length);
    if (!WEBP_ALLOWED.has(type)) problems.push(`forbidden WebP chunk ${JSON.stringify(type)} (metadata/animation)`);
    if (type === 'VP8X' && length >= 10) {
      if (data[0] & 0x2e) problems.push('WebP VP8X flags declare ICC, EXIF, XMP or animation');
      size = { width: 1 + (data[4] | (data[5] << 8) | (data[6] << 16)), height: 1 + (data[7] | (data[8] << 8) | (data[9] << 16)) };
    } else if (type === 'VP8 ' && length >= 10) {
      bitstream = true;
      if (data[3] !== 0x9d || data[4] !== 0x01 || data[5] !== 0x2a) problems.push('invalid VP8 start code');
      else size ??= { width: data.readUInt16LE(6) & 0x3fff, height: data.readUInt16LE(8) & 0x3fff };
    } else if (type === 'VP8L' && length >= 5) {
      bitstream = true;
      if (data[0] !== 0x2f) problems.push('invalid VP8L signature');
      else { const bits = data.readUInt32LE(1); size ??= { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 }; }
    }
    pos += 8 + length + (length & 1);
  }
  if (pos !== buf.length) problems.push('trailing data after last WebP chunk');
  if (!bitstream) problems.push('WebP has no image bitstream');
  return size;
}

export function checkImage(name, buf) {
  const problems = [];
  const ext = path.extname(name);
  if (!NAME_PATTERN.test(name)) problems.push('filename must be lowercase kebab-case ending .jpg, .png or .webp');
  if (buf.length > MAX_BYTES) problems.push(`file is ${buf.length} bytes; maximum is ${MAX_BYTES}`);
  if (buf.length === 0) { problems.push('file is empty'); return problems; }
  const kind = ext === '.jpg' ? parseJpeg : ext === '.png' ? parsePng : ext === '.webp' ? parseWebp : null;
  if (!kind) { problems.push(`unsupported extension ${JSON.stringify(ext)}`); return problems; }
  const size = kind(buf, problems);
  if (!size) problems.push('could not determine image dimensions');
  else if (!size.width || !size.height) problems.push('image has a zero dimension');
  else if (Math.max(size.width, size.height) > MAX_DIMENSION) problems.push(`image is ${size.width}x${size.height}; longest side maximum is ${MAX_DIMENSION}`);
  return problems;
}

export async function checkMediaDir(dir) {
  const findings = [];
  let entries;
  try { entries = await readdir(dir); } catch (error) {
    if (error.code === 'ENOENT') return findings;
    return [{ file: dir, problems: [`cannot read media directory: ${error.code}`] }];
  }
  for (const name of entries.sort()) {
    const file = path.join(dir, name); const info = await lstat(file);
    if (name === '.gitkeep' && info.isFile()) continue;
    if (!info.isFile()) { findings.push({ file: name, problems: ['not a regular file (directory or symlink)'] }); continue; }
    const problems = info.size > MAX_BYTES ? [`file is ${info.size} bytes; maximum is ${MAX_BYTES}`, ...(NAME_PATTERN.test(name) ? [] : ['bad filename'])] : checkImage(name, await readFile(file));
    if (problems.length) findings.push({ file: name, problems });
  }
  return findings;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2] ?? 'content/labs/media';
  const findings = await checkMediaDir(dir);
  for (const { file, problems } of findings) for (const problem of problems) console.error(`::error file=${path.join(dir, file)}::${problem.replace(/[\r\n%]/g, ' ')}`);
  if (findings.length) { console.error(`labs-media-check: FAIL (${findings.length} file(s))`); process.exit(1); }
  console.log('labs-media-check: PASS');
}
