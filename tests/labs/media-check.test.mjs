import './_env.mjs';
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { crc32, deflateSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkImage, checkMediaDir, MAX_BYTES } from '../../scripts/labs-media-check.mjs';
import { runNodeCli } from './_child-process.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SCRATCH = path.join(ROOT, 'tests/.tmp-media-check');
await mkdir(SCRATCH, { recursive: true });
after(() => rm(SCRATCH, { recursive: true, force: true }));

// Synthetic 8x6 images generated for this test; they carry no metadata.
const JPEG = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAGAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDn6KKK+0PiD//Z', 'base64');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAGCAYAAAD+Bd/7AAAAFklEQVR4nGPkqjjxnwEPYMInOVgUAADCoQJVj1q2vgAAAABJRU5ErkJggg==', 'base64');
const WEBP = Buffer.from('UklGRiIAAABXRUJQVlA4TBYAAAAvB0ABAAdQvCoUuf8BgCD8b5uI6H8I', 'base64');

const jpegSegment = (marker, payload) => { const head = Buffer.from([0xff, marker, 0, 0]); head.writeUInt16BE(payload.length + 2, 2); return Buffer.concat([head, payload]); };
const withJpegSegment = (marker, payload) => Buffer.concat([JPEG.subarray(0, 2), jpegSegment(marker, Buffer.from(payload, 'latin1')), JPEG.subarray(2)]);
function pngChunk(type, data) { const body = Buffer.concat([Buffer.from(type, 'latin1'), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body)); const len = Buffer.alloc(4); len.writeUInt32BE(data.length); return Buffer.concat([len, body, crc]); }
const withPngChunk = (type, data) => Buffer.concat([PNG.subarray(0, PNG.length - 12), pngChunk(type, Buffer.from(data, 'latin1')), PNG.subarray(PNG.length - 12)]);
function webpWithChunk(type, data) {
  const body = Buffer.from(data, 'latin1'); const head = Buffer.alloc(8); head.write(type, 0, 'latin1'); head.writeUInt32LE(body.length, 4);
  const chunk = Buffer.concat([head, body, body.length & 1 ? Buffer.alloc(1) : Buffer.alloc(0)]);
  const out = Buffer.concat([WEBP, chunk]); out.writeUInt32LE(out.length - 8, 4); return out;
}
const has = (problems, pattern) => assert(problems.some((item) => pattern.test(item)), `${pattern} not in ${JSON.stringify(problems)}`);

test('clean synthetic JPEG, PNG and WebP pass', () => {
  assert.deepEqual(checkImage('a.jpg', JPEG), []);
  assert.deepEqual(checkImage('a.png', PNG), []);
  assert.deepEqual(checkImage('a.webp', WEBP), []);
});

test('JPEG: EXIF, XMP, IPTC, ICC, comment and trailing data are rejected', () => {
  has(checkImage('a.jpg', withJpegSegment(0xe1, 'Exif\0\0II*\0GPS')), /forbidden JPEG segment 0xFFE1/);
  has(checkImage('a.jpg', withJpegSegment(0xe1, 'http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>')), /0xFFE1/);
  has(checkImage('a.jpg', withJpegSegment(0xed, 'Photoshop 3.0\0')), /0xFFED/);
  has(checkImage('a.jpg', withJpegSegment(0xe2, 'ICC_PROFILE\0')), /0xFFE2/);
  has(checkImage('a.jpg', withJpegSegment(0xfe, 'a comment')), /0xFFFE/);
  has(checkImage('a.jpg', Buffer.concat([JPEG, Buffer.from('PK\x03\x04')])), /data after JPEG/);
  has(checkImage('a.jpg', JPEG.subarray(0, JPEG.length - 2)), /corrupt JPEG|without end-of-image|no image scan/);
});

test('PNG: text, EXIF, ICC, time chunks, bad CRC and trailing data are rejected', () => {
  has(checkImage('a.png', withPngChunk('tEXt', 'Author\0Someone')), /forbidden PNG chunk "tEXt"/);
  has(checkImage('a.png', withPngChunk('eXIf', 'MM\0*')), /"eXIf"/);
  has(checkImage('a.png', withPngChunk('iCCP', 'x\0\0')), /"iCCP"/);
  has(checkImage('a.png', withPngChunk('tIME', '1234567')), /"tIME"/);
  const bad = Buffer.from(PNG); bad[PNG.length - 20] ^= 0xff;
  has(checkImage('a.png', bad), /bad PNG CRC|does not decompress|does not match/);
  has(checkImage('a.png', Buffer.concat([PNG, Buffer.from('tail')])), /data after PNG IEND/);
});

test('WebP: EXIF, XMP, ICC, animation chunks and flags are rejected', () => {
  for (const type of ['EXIF', 'XMP ', 'ICCP', 'ANIM', 'ANMF']) has(checkImage('a.webp', webpWithChunk(type, 'abcd')), new RegExp(`forbidden WebP chunk "${type}"`));
  const flagged = Buffer.concat([Buffer.from('RIFF\0\0\0\0WEBPVP8X', 'latin1'), Buffer.from([10, 0, 0, 0, 0x08, 0, 0, 0, 7, 0, 0, 5, 0, 0])]);
  flagged.writeUInt32LE(flagged.length - 8, 4);
  has(checkImage('a.webp', flagged), /flags declare ICC, EXIF, XMP or animation/);
  has(checkImage('a.webp', Buffer.concat([WEBP, Buffer.from('xx')])), /RIFF size|trailing/);
});

test('names, extensions, size, dimensions and format mismatches are rejected', () => {
  for (const name of ['Bad.jpg', 'has space.png', 'a_b.png', '-a.png', 'a--b.png', 'a.jpeg', 'a.gif', 'a.svg', 'a.PNG', 'é.png']) assert(checkImage(name, PNG).length, name);
  has(checkImage('a.jpg', PNG), /not a JPEG/);
  has(checkImage('a.png', WEBP), /not a PNG/);
  has(checkImage('a.webp', JPEG), /not a WebP/);
  has(checkImage('a.png', Buffer.alloc(0)), /empty/);
  has(checkImage('a.png', Buffer.concat([PNG, Buffer.alloc(MAX_BYTES)])), /maximum is/);
  const wide = Buffer.from(PNG); wide.writeUInt32BE(2561, 16); wide.writeUInt32BE(crc32(wide.subarray(12, 29)), 29);
  has(checkImage('a.png', wide), /longest side maximum is 2560/);
  const ok = Buffer.from(PNG); ok.writeUInt32BE(2560, 16); ok.writeUInt32BE(crc32(ok.subarray(12, 29)), 29);
  assert(!checkImage('a.png', ok).some((item) => /longest side/.test(item)));
});

// ---- PNG decompression-bomb and structure regressions (all synthetic) ----
function synthPng({ width, height, depth = 8, colour = 6, interlace = 0, compression = 0, idat, extra = [], ihdrTwice = false }) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = depth; ihdr[9] = colour; ihdr[10] = compression; ihdr[12] = interlace;
  const parts = [PNG.subarray(0, 8), pngChunk('IHDR', ihdr)];
  if (ihdrTwice) parts.push(pngChunk('IHDR', ihdr));
  for (const [type, data] of extra) parts.push(pngChunk(type, data));
  for (const piece of Array.isArray(idat) ? idat : [idat]) parts.push(pngChunk('IDAT', piece));
  parts.push(pngChunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(parts);
}
const zeros = (n) => deflateSync(Buffer.alloc(n), { level: 9 });
const bombProblems = (png) => checkImage('a.png', png);

test('PNG bomb: tiny file that inflates far beyond the header is rejected without inflating it', () => {
  const png = synthPng({ width: 64, height: 64, idat: zeros(32 * 1024 * 1024) });
  assert(png.length < 100 * 1024);
  has(bombProblems(png), /decompression bomb/);
});

test('PNG bomb: memory stays bounded in a real child process (256 MiB of zeros declared as a 2560x2560 image)', async () => {
  const dir = await mkdtemp(path.join(SCRATCH, 'bomb-'));
  const file = path.join(dir, 'bomb.png');
  await writeFile(file, synthPng({ width: 2560, height: 2560, idat: zeros(256 * 1024 * 1024) }));
  const script = path.join(dir, 'probe.mjs');
  await writeFile(script, `import { readFileSync } from 'node:fs';\nimport { checkImage } from ${JSON.stringify(path.join(ROOT, 'scripts/labs-media-check.mjs'))};\nconst problems = checkImage('a.png', readFileSync(process.argv[2]));\nconsole.log(JSON.stringify({ problems, rssMiB: Math.round(process.resourceUsage().maxRSS / 1024) }));\n`);
  const run = runNodeCli(script, [file], { env: { PATH: process.env.PATH } });
  assert.equal(run.status, 0, run.stderr);
  const result = JSON.parse(run.stdout);
  has(result.problems, /decompression bomb/);
  // Unbounded inflation of this file needs >256 MiB on top of a ~45 MiB baseline.
  assert(result.rssMiB < 150, `peak RSS ${result.rssMiB} MiB`);
});

test('PNG bomb: absurd declared dimensions are rejected before any inflation', async () => {
  const dir = await mkdtemp(path.join(SCRATCH, 'dims-'));
  const file = path.join(dir, 'huge.png');
  await writeFile(file, synthPng({ width: 60000, height: 60000, idat: zeros(64 * 1024 * 1024) }));
  const script = path.join(dir, 'probe.mjs');
  await writeFile(script, `import { readFileSync } from 'node:fs';\nimport { checkImage } from ${JSON.stringify(path.join(ROOT, 'scripts/labs-media-check.mjs'))};\nconst problems = checkImage('a.png', readFileSync(process.argv[2]));\nconsole.log(JSON.stringify({ problems, rssMiB: Math.round(process.resourceUsage().maxRSS / 1024) }));\n`);
  const run = runNodeCli(script, [file], { env: { PATH: process.env.PATH } });
  assert.equal(run.status, 0, run.stderr);
  const result = JSON.parse(run.stdout);
  has(result.problems, /longest side maximum is 2560/);
  assert(!result.problems.some((item) => /decompress|bomb|length does not match/.test(item)), JSON.stringify(result.problems));
  assert(result.rssMiB < 100, `peak RSS ${result.rssMiB} MiB`);
});

test('PNG layout: exact decompressed length is required (interlaced and not)', () => {
  assert.deepEqual(bombProblems(synthPng({ width: 4, height: 3, colour: 2, idat: zeros((4 * 3 + 1) * 3) })), []);
  has(bombProblems(synthPng({ width: 4, height: 3, colour: 2, idat: zeros((4 * 3 + 1) * 3 - 1) })), /does not match header/);
  has(bombProblems(synthPng({ width: 4, height: 3, colour: 2, idat: zeros((4 * 3 + 1) * 3 + 1) })), /does not match header/);
  has(bombProblems(synthPng({ width: 4, height: 3, colour: 2, idat: zeros((4 * 3 + 1) * 3 + 100) })), /larger than the header allows/);
  // 1x1 RGB Adam7: only pass 1 has a pixel -> 1 filter byte + 3 bytes.
  assert.deepEqual(bombProblems(synthPng({ width: 1, height: 1, colour: 2, interlace: 1, idat: zeros(4) })), []);
  has(bombProblems(synthPng({ width: 1, height: 1, colour: 2, interlace: 1, idat: zeros(8) })), /larger than the header allows/);
  // 8-bit gray 8x8 Adam7: passes are 1x1,1x1,2x1,2x2,4x2,4x4,8x4 pixels -> bytes per row+1 summed.
  const adam = [[1, 1], [1, 1], [2, 1], [2, 2], [4, 2], [4, 4], [8, 4]].reduce((sum, [w, h]) => sum + (w + 1) * h, 0);
  assert.deepEqual(bombProblems(synthPng({ width: 8, height: 8, colour: 0, interlace: 1, idat: zeros(adam) })), []);
  has(bombProblems(synthPng({ width: 8, height: 8, colour: 0, interlace: 1, idat: zeros(adam + 1) })), /does not match header/);
});

test('PNG structure: malformed, unsupported and ambiguous layouts fail closed', () => {
  const ok = zeros((2 + 1) * 2);
  has(bombProblems(synthPng({ width: 2, height: 2, colour: 0, idat: ok, ihdrTwice: true })), /duplicate or malformed PNG IHDR/);
  has(bombProblems(synthPng({ width: 2, height: 2, colour: 0, interlace: 2, idat: ok })), /unsupported PNG compression, filter or interlace/);
  has(bombProblems(synthPng({ width: 2, height: 2, colour: 0, compression: 1, idat: ok })), /unsupported PNG compression/);
  has(bombProblems(synthPng({ width: 2, height: 2, colour: 0, depth: 3, idat: ok })), /invalid PNG colour type/);
  has(bombProblems(synthPng({ width: 2, height: 2, colour: 1, idat: ok })), /invalid PNG colour type/);
  has(bombProblems(synthPng({ width: 0, height: 2, colour: 0, idat: ok })), /zero dimension/);
  has(bombProblems(synthPng({ width: 2, height: 2, colour: 3, idat: ok })), /indexed PNG has no PLTE/);
  has(bombProblems(synthPng({ width: 2, height: 2, colour: 0, extra: [['PLTE', Buffer.alloc(3)]], idat: ok })), /PLTE not allowed/);
  has(bombProblems(synthPng({ width: 2, height: 2, colour: 0, extra: [['gAMA', Buffer.alloc(4)], ['gAMA', Buffer.alloc(4)]], idat: ok })), /duplicate PNG chunk gAMA/);
  const split = zeros(6); assert.deepEqual(bombProblems(synthPng({ width: 2, height: 2, colour: 0, idat: [split.subarray(0, 4), split.subarray(4, 9), split.subarray(9)] })), []);  const garbage = Buffer.from('not a zlib stream'); has(bombProblems(synthPng({ width: 2, height: 2, colour: 0, idat: garbage })), /does not decompress/);
  const noIdat = Buffer.concat([PNG.subarray(0, 33), pngChunk('IEND', Buffer.alloc(0))]); has(bombProblems(noIdat), /no image data/);
});

test('directory gate and CLI: absent dir passes; violations exit 1; symlinks and svg rejected', async () => {
  const missing = path.join(SCRATCH, 'missing');
  assert.deepEqual(await checkMediaDir(missing), []);
  assert.equal(runNodeCli(path.join(ROOT, 'scripts/labs-media-check.mjs'), [missing], { env: { PATH: process.env.PATH } }).status, 0);

  const good = await mkdtemp(path.join(SCRATCH, 'good-'));
  await writeFile(path.join(good, 'cover-one.jpg'), JPEG); await writeFile(path.join(good, 'icon.png'), PNG); await writeFile(path.join(good, 'shot.webp'), WEBP);
  const ok = runNodeCli(path.join(ROOT, 'scripts/labs-media-check.mjs'), [good], { env: { PATH: process.env.PATH } });
  assert.equal(ok.status, 0, ok.stderr); assert.match(ok.stdout, /labs-media-check: PASS/);

  const bad = await mkdtemp(path.join(SCRATCH, 'bad-'));
  await writeFile(path.join(bad, 'gps.jpg'), withJpegSegment(0xe1, 'Exif\0\0GPS'));
  await writeFile(path.join(bad, 'Vector.svg'), '<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>');
  await symlink(path.join(good, 'icon.png'), path.join(bad, 'link.png'));
  const run = runNodeCli(path.join(ROOT, 'scripts/labs-media-check.mjs'), [bad], { env: { PATH: process.env.PATH } });
  assert.equal(run.status, 1); assert.match(run.stderr, /gps\.jpg/); assert.match(run.stderr, /Vector\.svg/); assert.match(run.stderr, /link\.png/); assert.match(run.stderr, /FAIL \(3 file/);
});
