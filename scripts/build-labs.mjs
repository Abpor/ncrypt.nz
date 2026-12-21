import { readFile, readdir, lstat, realpath, mkdir, rm, writeFile, copyFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { LABS_SCHEMA } from './labs-schema.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg']);
const SAFE_SCHEMES = new Set(['https:', 'http:', 'mailto:']);

function fail(file, field, message, line) {
  const where = `${file}${line ? `:${line}` : ''}${field ? ` [${field}]` : ''}`;
  throw new Error(`${where}: ${message}`);
}

export function escapeHtml(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

function escapeXml(value) {
  return escapeHtml(value);
}

function parseScalar(raw, file, field, line) {
  const value = raw.trim();
  if (!value) return '';
  if (/^[>|&*!{}]/.test(value) || /(^|\s)#[^\s]/.test(value)) fail(file, field, 'unsupported YAML syntax', line);
  if (value.startsWith('"')) {
    try {
      const parsed = JSON.parse(value);
      if (typeof parsed !== 'string') throw new Error();
      return parsed;
    } catch { fail(file, field, 'invalid double-quoted string', line); }
  }
  if (value.startsWith("'")) {
    if (!value.endsWith("'") || value.length < 2) fail(file, field, 'invalid single-quoted string', line);
    return value.slice(1, -1).replaceAll("''", "'");
  }
  if (/[[\]{}]/.test(value)) fail(file, field, 'unsupported YAML collection syntax', line);
  return value;
}

function parseInlineList(raw, file, field, line) {
  const value = raw.trim();
  if (!value.startsWith('[') || !value.endsWith(']')) fail(file, field, 'invalid inline list', line);
  const inner = value.slice(1, -1).trim();
  if (!inner) return [];
  const items = []; let start = 0; let quote = '';
  for (let i = 0; i <= inner.length; i += 1) {
    const character = inner[i];
    if (quote === '"' && character === '\\') { i += 1; continue; }
    if ((character === '"' || character === "'") && (!quote || quote === character)) quote = quote ? '' : character;
    if ((character === ',' && !quote) || i === inner.length) {
      const item = inner.slice(start, i).trim();
      if (!item) fail(file, field, 'inline list contains an empty item', line);
      items.push(parseScalar(item, file, field, line)); start = i + 1;
    }
  }
  if (quote) fail(file, field, 'unterminated quoted list item', line);
  return items;
}

export function parseFrontMatter(source, file = '<input>') {
  const lines = source.replaceAll('\r\n', '\n').split('\n');
  if (lines[0] !== '---') fail(file, 'front matter', 'document must begin with ---', 1);
  const end = lines.indexOf('---', 1);
  if (end < 0) fail(file, 'front matter', 'missing closing ---');
  const data = {};
  for (let i = 1; i < end; i += 1) {
    const raw = lines[i];
    if (!raw.trim() || raw.trimStart().startsWith('#')) continue;
    if (/^\s/.test(raw)) fail(file, 'front matter', 'unexpected indentation', i + 1);
    const match = raw.match(/^([a-z_]+):(?:\s*(.*))$/);
    if (!match) fail(file, 'front matter', 'expected key: value', i + 1);
    const [, key, rest] = match;
    if (!LABS_SCHEMA.fields.includes(key)) fail(file, key, 'unknown field', i + 1);
    if (Object.hasOwn(data, key)) fail(file, key, 'duplicate field', i + 1);
    if (key === 'tags') {
      if (rest.trim().startsWith('[')) {
        data[key] = parseInlineList(rest, file, key, i + 1);
      } else if (!rest.trim()) {
        const values = [];
        while (i + 1 < end && /^  -\s+/.test(lines[i + 1])) {
          i += 1;
          values.push(parseScalar(lines[i].replace(/^  -\s+/, ''), file, key, i + 1));
        }
        data[key] = values;
      } else {
        fail(file, key, 'tags must be an inline or block YAML list', i + 1);
      }
    } else if (rest.trim() === '|') {
      if (key !== 'description') fail(file, key, 'literal blocks are supported only for description', i + 1);
      const values = [];
      while (i + 1 < end && (/^  /.test(lines[i + 1]) || !lines[i + 1])) {
        i += 1;
        values.push(lines[i] ? lines[i].slice(2) : '');
      }
      if (!values.length) fail(file, key, 'literal block requires an indented value', i + 1);
      data[key] = `${values.join('\n')}\n`;
    } else {
      data[key] = parseScalar(rest, file, key, i + 1);
    }
  }
  return { data, body: lines.slice(end + 1).join('\n').replace(/^\n+/, '') };
}

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

export function validateFrontMatter(data, file, filename) {
  for (const field of LABS_SCHEMA.required) {
    if (!Object.hasOwn(data, field) || data[field] === '') fail(file, field, 'required field is missing');
  }
  data.author ||= LABS_SCHEMA.defaultAuthor;
  if (typeof data.title !== 'string' || !data.title.trim()) fail(file, 'title', 'must be a non-empty string');
  if (typeof data.description !== 'string' || !data.description.trim() || data.description.length > 180) fail(file, 'description', 'must be 1–180 characters');
  if (typeof data.slug !== 'string' || data.slug.length > 80 || !(new RegExp(LABS_SCHEMA.slugPattern)).test(data.slug)) fail(file, 'slug', 'must be lowercase kebab-case and at most 80 characters');
  if (LABS_SCHEMA.reservedSlugs.includes(data.slug)) fail(file, 'slug', 'is reserved');
  if (data.slug !== path.basename(filename, '.md')) fail(file, 'slug', 'must equal the filename stem');
  if (!validDate(data.date)) fail(file, 'date', 'must be a valid YYYY-MM-DD calendar date');
  if (data.updated && (!validDate(data.updated) || data.updated < data.date)) fail(file, 'updated', 'must be a valid date on or after date');
  if (!LABS_SCHEMA.categories.includes(data.category)) fail(file, 'category', `must be one of: ${LABS_SCHEMA.categories.join(', ')}`);
  if (!LABS_SCHEMA.statuses.includes(data.status)) fail(file, 'status', `must be one of: ${LABS_SCHEMA.statuses.join(', ')}`);
  if (!Array.isArray(data.tags) || data.tags.length > 8) fail(file, 'tags', 'must be a list with at most 8 items');
  const tagPattern = new RegExp(LABS_SCHEMA.tagPattern);
  for (const tag of data.tags) if (typeof tag !== 'string' || !tagPattern.test(tag)) fail(file, 'tags', `invalid tag: ${tag}`);
  if (new Set(data.tags).size !== data.tags.length) fail(file, 'tags', 'must not contain duplicates');
  if (data.cover_image && !data.cover_alt) fail(file, 'cover_alt', 'is required when cover_image is set');
  if (data.cover_alt && !data.cover_image) fail(file, 'cover_alt', 'requires cover_image');
  return data;
}

function safeUrl(raw, file, line, isImage = false) {
  const value = raw.trim();
  if (!value || /[\u0000-\u001f\u007f]/.test(value)) fail(file, isImage ? 'image URL' : 'link URL', 'empty or control-character URL', line);
  if (/&(?:#(?:x[0-9a-f]+|\d+)|[a-z][a-z0-9]+);/i.test(value)) fail(file, isImage ? 'image URL' : 'link URL', 'HTML entities are not allowed in URLs', line);
  if (value.startsWith('#')) return { href: value, external: false };
  if (value.startsWith('//')) fail(file, isImage ? 'image URL' : 'link URL', 'protocol-relative URLs are not allowed', line);
  const scheme = value.match(/^([A-Za-z][A-Za-z0-9+.-]*):/)?.[1]?.toLowerCase();
  if (scheme) {
    const protocol = `${scheme}:`;
    if (isImage || !SAFE_SCHEMES.has(protocol)) fail(file, isImage ? 'image URL' : 'link URL', `disallowed URL scheme: ${protocol}`, line);
    if (protocol === 'http:') process.stderr.write(`warning: ${file}:${line}: insecure http URL: ${value}\n`);
    return { href: value, external: protocol === 'http:' || protocol === 'https:' };
  }
  if (path.isAbsolute(value) && !value.startsWith('/')) fail(file, isImage ? 'image URL' : 'link URL', 'absolute filesystem paths are not allowed', line);
  return { href: value, external: false };
}

function splitDestination(value, file, line) {
  const match = value.trim().match(/^(\S+?)(?:\s+["']([^"']*)["'])?$/);
  if (!match) fail(file, 'Markdown', 'invalid link or image destination', line);
  return { url: match[1].replace(/^<|>$/g, ''), title: match[2] || '' };
}

function isInlineSpace(value) {
  return value !== undefined && /\s/u.test(value);
}

function isInlineBoundary(value) {
  return value === undefined || /[\s\p{P}\p{S}]/u.test(value);
}

function findUnderscoreEnd(text, start) {
  let depth = 1;
  for (let end = text.indexOf('_', start + 1); end >= 0; end = text.indexOf('_', end + 1)) {
    if (isInlineBoundary(text[end + 1])) {
      depth -= 1;
      if (depth === 0) return end;
    } else if (isInlineBoundary(text[end - 1])) {
      depth += 1;
    }
  }
  return -1;
}

function starRunTokens(length, closingLength) {
  if (length % 2 === 0) return Array(length / 2).fill(2);
  const pairs = Array((length - 1) / 2).fill(2);
  return closingLength === 1 ? [1, ...pairs] : [...pairs, 1];
}

function findStarEnd(text, start, openingLength) {
  const stack = [openingLength];
  let search = start + openingLength;
  while (search < text.length) {
    const runStart = text.indexOf('*', search);
    if (runStart < 0) return -1;
    let runEnd = runStart;
    while (text[runEnd] === '*') runEnd += 1;
    let tokenStart = runStart;
    for (const length of starRunTokens(runEnd - runStart, stack.at(-1))) {
      const canClose = !isInlineSpace(text[tokenStart - 1]);
      if (length === stack.at(-1) && canClose) {
        stack.pop();
        if (stack.length === 0) return tokenStart;
      } else if (!isInlineSpace(text[tokenStart + length])) {
        stack.push(length);
      }
      tokenStart += length;
    }
    search = runEnd;
  }
  return -1;
}

function renderInline(text, ctx, allowImages = true) {
  let out = '';
  let i = 0;
  const emitText = (end) => { out += escapeHtml(text.slice(i, end)); i = end; };
  const emitLiteral = (length) => { out += escapeHtml(text.slice(i, i + length)); i += length; };
  while (i < text.length) {
    if (text[i] === '\\' && text[i + 1] && /[!"#$%&'()*+,\-./:;<=>?@[\]^_`{|}~\\]/.test(text[i + 1])) {
      out += escapeHtml(text[i + 1]); i += 2; continue;
    }
    if (text[i] === '<') {
      const end = text.indexOf('>', i + 1);
      if (end > i) {
        const candidate = text.slice(i + 1, end);
        if (/^(?:https?:\/\/[^\s<>]+|mailto:[^\s<>]+)$/i.test(candidate)) {
          const checked = safeUrl(candidate, ctx.file, ctx.line); ctx.links.push(checked.href);
          out += `<a href="${escapeHtml(checked.href)}" rel="noopener noreferrer">${escapeHtml(candidate.replace(/^mailto:/i, ''))}</a>`;
          i = end + 1; continue;
        }
      }
    }
    if (!allowImages && text.startsWith('![', i)) fail(ctx.file, 'Markdown', 'images must be on a line by themselves', ctx.line);
    if (allowImages && text.startsWith('![', i)) {
      const close = text.indexOf('](', i + 2); const end = close >= 0 ? text.indexOf(')', close + 2) : -1;
      if (close < 0 || end < 0) fail(ctx.file, 'Markdown', 'malformed image', ctx.line);
      const alt = text.slice(i + 2, close).trim();
      if (!alt) fail(ctx.file, 'image alt', 'every image needs non-empty alt text', ctx.line);
      const dest = splitDestination(text.slice(close + 2, end), ctx.file, ctx.line);
      safeUrl(dest.url, ctx.file, ctx.line, true);
      const media = ctx.registerImage(dest.url, ctx.line);
      out += `<figure><img src="${escapeHtml(media.url)}" alt="${escapeHtml(alt)}" loading="lazy"${media.width ? ` width="${media.width}" height="${media.height}"` : ''}>${dest.title ? `<figcaption>${escapeHtml(dest.title)}</figcaption>` : ''}</figure>`;
      i = end + 1; continue;
    }
    if (text.startsWith('**', i)) {
      const end = !isInlineSpace(text[i + 2]) ? findStarEnd(text, i, 2) : -1;
      if (end >= 0) { out += `<strong>${renderInline(text.slice(i + 2, end), ctx, false)}</strong>`; i = end + 2; continue; }
      emitLiteral(2); continue;
    }
    if (text[i] === '*') {
      const end = !isInlineSpace(text[i + 1]) ? findStarEnd(text, i, 1) : -1;
      if (end >= 0) { out += `<em>${renderInline(text.slice(i + 1, end), ctx, false)}</em>`; i = end + 1; continue; }
      emitLiteral(1); continue;
    }
    if (text[i] === '_') {
      const canOpen = isInlineBoundary(text[i - 1]);
      const end = canOpen ? findUnderscoreEnd(text, i) : -1;
      if (end >= 0) { out += `<em>${renderInline(text.slice(i + 1, end), ctx, false)}</em>`; i = end + 1; continue; }
      emitLiteral(1); continue;
    }
    if (text[i] === '`') {
      const end = text.indexOf('`', i + 1); if (end < 0) fail(ctx.file, 'Markdown', 'unclosed inline code', ctx.line);
      out += `<code>${escapeHtml(text.slice(i + 1, end))}</code>`; i = end + 1; continue;
    }
    if (text[i] === '[') {
      const close = text.indexOf('](', i + 1); const end = close >= 0 ? text.indexOf(')', close + 2) : -1;
      if (close < 0 || end < 0) fail(ctx.file, 'Markdown', 'malformed link', ctx.line);
      const label = text.slice(i + 1, close); if (!label.trim()) fail(ctx.file, 'Markdown', 'link text must not be empty', ctx.line);
      const dest = splitDestination(text.slice(close + 2, end), ctx.file, ctx.line);
      const checked = safeUrl(dest.url, ctx.file, ctx.line);
      ctx.links.push(checked.href);
      out += `<a href="${escapeHtml(checked.href)}"${checked.external ? ' rel="noopener noreferrer"' : ''}${dest.title ? ` title="${escapeHtml(dest.title)}"` : ''}>${renderInline(label, ctx, false)}</a>`;
      i = end + 1; continue;
    }
    const next = ['\\', '<', '![', '**', '*', '_', '`', '['].map((token) => text.indexOf(token, i + 1)).filter((at) => at >= 0);
    emitText(next.length ? Math.min(...next) : text.length);
  }
  return out;
}

function slugifyHeading(text) {
  return text.toLowerCase().normalize('NFKC').replace(/\\([!"#$%&'()*+,\-./:;<=>?@[\]^_`{|}~\\])/g, '$1')
    .replace(/[`*_]/g, '').replace(/[^\p{L}\p{N}\s-]/gu, '').trim().replace(/[\s-]+/g, '-') || 'section';
}

function highlight(code, language) {
  const escaped = escapeHtml(code);
  if (language === 'json') return escaped.replace(/(&quot;(?:\\.|[^&])*?&quot;)(\s*:)?/g, (_, string, colon) => colon ? `<span class="tok-key">${string}</span>${colon}` : `<span class="tok-string">${string}</span>`).replace(/\b(true|false|null)\b/g, '<span class="tok-literal">$1</span>').replace(/\b(-?\d+(?:\.\d+)?)\b/g, '<span class="tok-number">$1</span>');
  if (language === 'bash' || language === 'sh') return escaped.split('\n').map((line) => line.replace(/(^|\s)(#[^\n]*)$/, '$1<span class="tok-comment">$2</span>').replace(/(&quot;.*?&quot;|&#39;.*?&#39;)/g, '<span class="tok-string">$1</span>').replace(/\b(if|then|else|fi|for|in|do|done|case|esac|function)\b/g, '<span class="tok-key">$1</span>').replace(/(\$\{?[A-Za-z_][A-Za-z0-9_]*\}?)/g, '<span class="tok-variable">$1</span>')).join('\n');
  if (language === 'yaml') return escaped.split('\n').map((line) => line.replace(/^(\s*)([A-Za-z0-9_-]+)(:)/, '$1<span class="tok-key">$2</span>$3').replace(/(\s)(#.*)$/, '$1<span class="tok-comment">$2</span>')).join('\n');
  if (language === 'ini') return escaped.split('\n').map((line) => line.replace(/^(\s*\[[^\]]+\])/, '<span class="tok-key">$1</span>').replace(/^([^=\n]+)(=)/, '<span class="tok-key">$1</span>$2').replace(/^([;#].*)/, '<span class="tok-comment">$1</span>')).join('\n');
  return escaped;
}

export function renderMarkdown(body, ctx) {
  const lines = body.replaceAll('\r\n', '\n').split('\n');
  const output = []; const headings = []; const headingCounts = new Map();
  const inline = (value, line, allowImages = false) => renderInline(value, { ...ctx, line }, allowImages);
  const indentation = (value) => { let count = 0; for (const character of value.match(/^[ \t]*/)?.[0] || '') count += character === '\t' ? 4 : 1; return count; };
  const listMatch = (value) => value.match(/^([ \t]*)([-+*]|(\d+)\.)\s+(.+)$/);
  const renderList = (start, baseIndent) => {
    const first = listMatch(lines[start]); const ordered = Boolean(first?.[3]); const tag = ordered ? 'ol' : 'ul';
    const attributes = ordered && Number(first[3]) !== 1 ? ` start="${Number(first[3])}"` : '';
    const items = []; let index = start;
    while (index < lines.length) {
      const match = listMatch(lines[index]);
      if (!match || indentation(match[1]) !== baseIndent || Boolean(match[3]) !== ordered) break;
      const itemLine = index + 1; let content = inline(match[4], itemLine); index += 1;
      while (index < lines.length) {
        const nested = listMatch(lines[index]);
        if (nested && indentation(nested[1]) > baseIndent) {
          const child = renderList(index, indentation(nested[1])); content += child.html; index = child.next; continue;
        }
        if (/^[ \t]+(?:```|~~~)/.test(lines[index])) fail(ctx.file, 'Markdown', 'indented fenced code blocks in list items are unsupported', index + 1);
        if (!lines[index].trim() && index + 1 < lines.length && indentation(lines[index + 1]) > baseIndent) fail(ctx.file, 'Markdown', 'multi-paragraph list items are unsupported', index + 2);
        break;
      }
      items.push(`<li>${content}</li>`);
    }
    return { html: `<${tag}${attributes}>${items.join('')}</${tag}>`, next: index };
  };
  const splitTable = (row, line) => {
    const value = row.trim().replace(/^\||\|$/g, ''); const cells = []; let current = ''; let code = false;
    for (let index = 0; index < value.length; index += 1) {
      const character = value[index];
      if (character === '\\' && value[index + 1] === '|') { current += '\\|'; index += 1; continue; }
      if (character === '`') code = !code;
      if (character === '|' && !code) { cells.push(current.trim()); current = ''; } else current += character;
    }
    if (code) fail(ctx.file, 'Markdown', 'unclosed inline code in table row', line);
    cells.push(current.trim()); return cells;
  };
  const paragraphHtml = (parts, startLine) => parts.map((part, offset) => {
    const hardSpaces = / {2,}$/.test(part); const hardSlash = /\\$/.test(part) && !/\\\\$/.test(part);
    const clean = hardSpaces ? part.replace(/ {2,}$/, '') : hardSlash ? part.slice(0, -1) : part;
    return `${inline(clean, startLine + offset)}${hardSpaces || hardSlash ? '<br>' : offset < parts.length - 1 ? ' ' : ''}`;
  }).join('');
  for (let i = 0; i < lines.length;) {
    const line = lines[i]; const number = i + 1;
    if (!line.trim()) { i += 1; continue; }
    const fence = line.match(/^ {0,3}(`{3,}|~{3,})\s*([A-Za-z0-9_-]+)?(?:\s+.*)?$/);
    if (/^ {0,3}(?:```|~~~)/.test(line) && (!fence || !fence[2])) fail(ctx.file, 'Markdown', 'fenced code blocks require a language label', number);
    if (fence) {
      const language = fence[2].toLowerCase(); const start = i; const code = []; const marker = fence[1][0]; const minimum = fence[1].length;
      i += 1; while (i < lines.length && !(new RegExp(`^ {0,3}\\${marker}{${minimum},}\\s*$`)).test(lines[i])) { code.push(lines[i]); i += 1; }
      if (i >= lines.length) fail(ctx.file, 'Markdown', 'unclosed fenced code block', start + 1);
      output.push(`<div class="code-block"><div class="code-label">${escapeHtml(language)}</div><pre><code class="language-${escapeHtml(language)}">${highlight(code.join('\n'), language)}</code></pre></div>`); i += 1; continue;
    }
    const htmlCheck = line.replace(/`[^`]*`/g, '').replace(/<(?:https?:\/\/|mailto:)[^\s<>]+>/gi, '');
    if (/<\/?[A-Za-z!][^>]*>/.test(htmlCheck)) fail(ctx.file, 'Markdown', 'raw HTML is not allowed', number);
    if (/^ {0,3}\[[^\]]+\]:\s*\S+/.test(line) || /!?\[[^\]]+\]\[[^\]]*\]/.test(line)) fail(ctx.file, 'Markdown', 'reference-style links and images are unsupported', number);
    const heading = line.match(/^(#{1,4})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length; if (level === 1) fail(ctx.file, 'Markdown', 'body h1 is not allowed; use the front-matter title', number);
      const base = slugifyHeading(heading[2]); const count = (headingCounts.get(base) || 0) + 1; headingCounts.set(base, count);
      const id = count === 1 ? base : `${base}-${count}`; headings.push({ level, id, text: heading[2].replace(/[*_`]/g, '') });
      output.push(`<h${level} id="${id}">${inline(heading[2], number)}</h${level}>`); i += 1; continue;
    }
    if (/^#{5,}\s/.test(line)) fail(ctx.file, 'Markdown', 'only h2–h4 headings are supported', number);
    if (/^ {0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line)) { output.push('<hr>'); i += 1; continue; }
    if (/^>\s?/.test(line)) {
      const parts = []; while (i < lines.length && /^>\s?/.test(lines[i])) { parts.push(lines[i].replace(/^>\s?/, '')); i += 1; }
      output.push(`<blockquote><p>${inline(parts.join(' '), number)}</p></blockquote>`); continue;
    }
    if (/^!\[[^\]]*\]\([^\n]+\)$/.test(line.trim())) { output.push(inline(line.trim(), number, true)); i += 1; continue; }
    const list = listMatch(line);
    if (list) {
      const rendered = renderList(i, indentation(list[1])); output.push(rendered.html); i = rendered.next; continue;
    }
    if (i + 1 < lines.length && line.includes('|') && /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(lines[i + 1])) {
      const headers = splitTable(line, number); const align = splitTable(lines[i + 1], number + 1);
      if (headers.length !== align.length) fail(ctx.file, 'Markdown', 'table header and delimiter column counts differ', i + 2);
      const alignments = align.map((value) => value.startsWith(':') && value.endsWith(':') ? 'center' : value.endsWith(':') ? 'right' : value.startsWith(':') ? 'left' : '');
      i += 2; const rows = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
        const cells = splitTable(lines[i], i + 1); if (cells.length !== headers.length) fail(ctx.file, 'Markdown', 'table row column count differs', i + 1);
        rows.push(`<tr>${cells.map((cell, index) => `<td${alignments[index] ? ` style="text-align:${alignments[index]}"` : ''}>${inline(cell, i + 1)}</td>`).join('')}</tr>`); i += 1;
      }
      output.push(`<div class="table-scroll" role="region" tabindex="0" aria-label="Scrollable data table"><table><thead><tr>${headers.map((cell, index) => `<th scope="col"${alignments[index] ? ` style="text-align:${alignments[index]}"` : ''}>${inline(cell, number)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`); continue;
    }
    const paragraph = [line]; i += 1;
    while (i < lines.length && lines[i].trim() && !/^(#{1,}| {0,3}(?:```|~~~)|>|[ \t]*([-+*]|\d+\.)\s+| {0,3}([-*_])(?:\s*\3){2,}\s*$)/.test(lines[i])) { paragraph.push(lines[i]); i += 1; }
    output.push(`<p>${paragraphHtml(paragraph, number)}</p>`);
  }
  const h2s = headings.filter((heading) => heading.level === 2);
  const toc = h2s.length >= 3 ? `<nav class="toc" aria-label="On this page"><h2>On this page</h2><ol>${h2s.map((heading) => `<li><a href="#${heading.id}">${escapeHtml(heading.text)}</a></li>`).join('')}</ol></nav>` : '';
  return { html: output.join('\n'), toc, headings };
}

function ensureInside(root, target, label = 'output') {
  const relative = path.relative(path.resolve(root), path.resolve(target));
  if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error(`${label} path escapes its root: ${target}`);
  return target;
}

async function imageInfo(file) {
  const ext = path.extname(file).toLowerCase();
  const data = await readFile(file);
  if (ext === '.png' && data.length >= 24 && data.subarray(1, 4).toString() === 'PNG') return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
  if (ext === '.gif' && data.length >= 10) return { width: data.readUInt16LE(6), height: data.readUInt16LE(8) };
  if (ext === '.svg') {
    const text = data.toString('utf8', 0, Math.min(data.length, 4096));
    const root = text.match(/<svg\b[^>]*>/i)?.[0] || '';
    const width = root.match(/\bwidth=["'](\d+)(?:px)?["']/i)?.[1]; const height = root.match(/\bheight=["'](\d+)(?:px)?["']/i)?.[1];
    if (width && height) return { width: Number(width), height: Number(height) };
  }
  return {};
}

// Single canonical media-path normalisation, shared with scripts/labs-ci-check.mjs
// so the publication gate sees exactly the image names the renderer accepts.
export function normaliseMediaRef(raw) {
  return String(raw).split(/[?#]/, 1)[0].replace(/^\/labs\/media\//, '').replace(/^media\//, '').replace(/^\.\/media\//, '');
}

// Conservative comparison keys for the CI gate: the literal name, its
// percent-decoded form, each NFC-normalised and case-folded (Linux builds are
// case-sensitive, but editors on other platforms are not).
export function mediaRefKeys(raw) {
  const literal = normaliseMediaRef(raw); const keys = new Set([literal]);
  try { keys.add(decodeURIComponent(literal)); } catch { /* keep the literal form only */ }
  return new Set([...keys].map((name) => name.normalize('NFC').toLowerCase()));
}

async function resolveImage(raw, article, mediaRoot) {
  let relative = normaliseMediaRef(raw);
  if (!relative || relative !== path.basename(relative) || relative.includes('..') || path.isAbsolute(relative)) fail(article.file, 'image', `must be a file directly under content/labs/media: ${raw}`);
  const extension = path.extname(relative).toLowerCase(); if (!IMAGE_EXTENSIONS.has(extension)) fail(article.file, 'image', `unsupported image extension: ${extension}`);
  const candidate = ensureInside(mediaRoot, path.join(mediaRoot, relative), 'media');
  let stat; try { stat = await lstat(candidate); } catch { fail(article.file, 'image', `file does not exist: ${raw}`); }
  if (!stat.isFile()) fail(article.file, 'image', `must be a regular file: ${raw}`);
  const realRoot = await realpath(mediaRoot); const realFile = await realpath(candidate); ensureInside(realRoot, realFile, 'media symlink');
  return { source: candidate, name: relative, url: `/labs/media/${encodeURIComponent(relative)}`, ...(await imageInfo(candidate)) };
}

function nav() {
  return `<nav class="site-nav" aria-label="Primary"><a class="brand" href="/">n<span>Crypt</span></a><ul><li><a href="https://creatorops.nz/">CreatorOps (studio IT)</a></li><li><a href="/policyproof/">PolicyProof</a></li><li><a href="/crossborder/">CrossBorder</a></li><li><a href="/lithotraq/">Lithotraq</a></li><li><a href="/tools/">Tools</a></li><li><a href="/labs/" aria-current="page">Labs</a></li><li><a href="/#about">About</a></li><li><a class="nav-cta" href="/#audit" data-track="audit_cta_clicked">Free scoping call →</a></li></ul></nav>`;
}

function footer() {
  return `<footer><div><a class="brand" href="/">n<span>Crypt</span></a><ul><li><a href="https://creatorops.nz/">CreatorOps</a></li><li><a href="/policyproof/">PolicyProof</a></li><li><a href="/crossborder/">CrossBorder</a></li><li><a href="/lithotraq/">Lithotraq</a></li><li><a href="/tools/">Tools</a></li><li><a href="/labs/">Labs</a></li><li><a href="/privacy/">Privacy</a></li><li><a href="https://www.linkedin.com/in/robert-parkes-ncrypt/" rel="noopener noreferrer">LinkedIn</a></li><li><a href="https://github.com/Abpor/" rel="noopener noreferrer">GitHub</a></li><li><a href="https://www.youtube.com/@ncryptnz" rel="noopener noreferrer">YouTube</a></li></ul><p>© 2025 nCrypt. Fixed-scope technical implementation. New Zealand–based, globally delivered.</p></div></footer>`;
}

// Analytics for published pages only (preview and branch builds never carry it). Three parts, all non-blocking:
// VisitorTracking (existing site-wide traffic tool), Umami (cookieless, self-hosted) and a tiny reading-time report that
// sends Umami a "read" event with the visible seconds since the last report and the deepest scroll point. The numbers are
// read back by the analytics collector in ncrypt-media-worker. Both ids are public by design (they sit in page source).
export const ANALYTICS_HTML = '<script async defer src="https://app.visitortracking.com/assets/js/tracer.js"></script>'
  + '<script>function init_tracer(){try{if(typeof Tracer!=="function")return;new Tracer({websiteId:"d4232a2c-7f94-4ef8-9172-511d931576b1",async:true,debug:false});}catch(e){}}</script>'
  // Returning-visitor id: a random id kept in this browser's localStorage and handed to Umami before it starts.
  + '<script>(function(){try{var k="nc_vid",i=localStorage.getItem(k);if(!i){i=crypto.randomUUID();localStorage.setItem(k,i);}window.umamiConfig={distinctId:i};}catch(e){}})();</script>'
  + '<script defer src="https://stats.ncrypt.nz/script.js" data-website-id="b57fa803-44c8-41d0-add6-021f58e23f8b" data-domains="ncrypt.nz"></script>'
  // Events sent to Umami: read (visible seconds since the last report, every 15 s while visible and on leaving, plus the deepest
  // scroll point), scroll (25/50/75/100% milestones, once each), outbound (link to another site, no query string) and copy.
  + '<script>(function(){var v=0,s=document.hidden?0:Date.now(),m=0,hit={};'
  + 'function trk(n,d){if(window.umami)try{umami.track(n,d);}catch(e){}}'
  + 'function send(){if(s){v+=Date.now()-s;s=document.hidden?0:Date.now();}var t=Math.min(Math.round(v/1000),1800);if(t<3||!window.umami)return;v=0;'
  + 'trk("read",{seconds:t,depth:Math.round(Math.min(m,1)*100)});}'
  + 'addEventListener("scroll",function(){var h=document.documentElement,d=Math.min((scrollY+innerHeight)/h.scrollHeight,1);if(d>m)m=d;'
  + '[25,50,75,100].forEach(function(x){if(d*100>=x&&!hit[x]){hit[x]=1;trk("scroll",{depth:x});}});},{passive:true});'
  + 'document.addEventListener("visibilitychange",function(){if(document.hidden)send();else s=Date.now();});'
  + 'setInterval(function(){if(!document.hidden)send();},15000);addEventListener("pagehide",send);'
  + 'document.addEventListener("click",function(e){var a=e.target.closest&&e.target.closest("a[href]");'
  + 'if(a&&a.hostname&&a.hostname!==location.hostname)trk("outbound",{url:a.origin+a.pathname});},true);'
  + 'document.addEventListener("copy",function(){var n=getSelection().anchorNode,el=n&&(n.nodeType===1?n:n.parentElement);'
  + 'trk("copy",{in:el&&el.closest("pre,code")?"code":"text"});});})();</script>';

function pageShell({ title, description, canonical, body, meta = '', jsonLd = [], preview = false, feed = false, analytics = false }) {
  return `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title><meta name="description" content="${escapeHtml(description)}">${preview ? '<meta name="robots" content="noindex">' : ''}<link rel="canonical" href="${escapeHtml(canonical)}"><meta property="og:site_name" content="nCrypt"><meta property="og:title" content="${escapeHtml(title)}"><meta property="og:description" content="${escapeHtml(description)}"><meta property="og:url" content="${escapeHtml(canonical)}">${meta}<meta name="twitter:title" content="${escapeHtml(title)}"><meta name="twitter:description" content="${escapeHtml(description)}"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=Space+Grotesk:wght@400;500;600;700&display=swap"><link rel="stylesheet" href="/labs/assets/labs.css">${feed ? '<link rel="alternate" type="application/atom+xml" title="nCrypt Labs" href="/labs/feed.xml">' : ''}${jsonLd.map((value) => `<script type="application/ld+json">${JSON.stringify(value).replaceAll('<', '\\u003c')}</script>`).join('')}</head><body><a class="skip-link" href="#main">Skip to content</a>${preview ? '<div class="preview-banner" role="status">PREVIEW – not published</div>' : ''}${nav()}${body}${footer()}${analytics ? ANALYTICS_HTML : ''}</body></html>\n`;
}

function formatDate(value) {
  return new Intl.DateTimeFormat('en-NZ', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`));
}

function statusDateLabel(article, compact = false) {
  const date = formatDate(article.date);
  if (article.status === 'published') return `Published ${date}`;
  if (compact) {
    if (article.status === 'draft') return `Draft · ${date}`;
    if (article.status === 'review') return `In review · ${date}`;
    return `Unpublished · ${date}`;
  }
  if (article.status === 'draft') return `Draft – not yet published; working date ${date}`;
  if (article.status === 'review') return `In review · working date ${date}`;
  return `Unpublished · originally published ${date}`;
}

function articleDates(article) {
  const primary = `<time datetime="${article.date}">${statusDateLabel(article)}</time>`;
  if (!article.updated) return primary;
  const label = article.status === 'published' ? 'Updated' : 'Working revision';
  return `${primary}<time datetime="${article.updated}">${label} ${formatDate(article.updated)}</time>`;
}

export function authorSchema(name) {
  const author = String(name ?? '').trim();
  return { '@type': author === LABS_SCHEMA.defaultAuthor ? 'Organization' : 'Person', name: author };
}

function articlePage(article, related, preview, feed) {
  const url = `https://ncrypt.nz/labs/${article.slug}/`; const modified = article.updated || article.date;
  const image = article.cover ? `https://ncrypt.nz${article.cover.url}` : undefined;
  const isPublished = article.status === 'published';
  const breadcrumb = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://ncrypt.nz/' }, { '@type': 'ListItem', position: 2, name: 'Labs', item: 'https://ncrypt.nz/labs/' }, { '@type': 'ListItem', position: 3, name: article.title, item: url },
  ] };
  const schema = { '@context': 'https://schema.org', '@type': 'TechArticle', headline: article.title, description: article.description, ...(isPublished ? { datePublished: article.date, dateModified: modified } : {}), author: authorSchema(article.author), publisher: { '@type': 'Organization', name: 'nCrypt', url: 'https://ncrypt.nz/' }, mainEntityOfPage: url, ...(image ? { image } : {}) };
  const tags = article.tags.map((tag) => `<span>${escapeHtml(tag)}</span>`).join('');
  const relatedHtml = related.length ? `<aside class="related" aria-labelledby="related-title"><h2 id="related-title">Related field notes</h2><ul>${related.map((item) => `<li><a href="/labs/${item.slug}/">${escapeHtml(item.title)}</a><span>${escapeHtml(item.category)} · ${formatDate(item.date)}</span></li>`).join('')}</ul></aside>` : '';
  const cover = article.cover ? `<figure class="cover"><img src="${article.cover.url}" alt="${escapeHtml(article.cover_alt)}"${article.cover.width ? ` width="${article.cover.width}" height="${article.cover.height}"` : ''}></figure>` : '';
  const body = `<main id="main"><div class="article-wrap"><nav class="breadcrumbs" aria-label="Breadcrumb"><ol><li><a href="/">Home</a></li><li><a href="/labs/">Labs</a></li><li aria-current="page">${escapeHtml(article.title)}</li></ol></nav><article><header class="article-header"><p class="eyebrow">${escapeHtml(article.category)} · ${article.readingTime} min read</p><h1>${escapeHtml(article.title)}</h1><p class="dek">${escapeHtml(article.description)}</p><div class="byline"><span>By ${escapeHtml(article.author)}</span>${articleDates(article)}</div><div class="tags">${tags}</div></header>${cover}${article.rendered.toc}<div class="prose">${article.rendered.html}</div></article>${relatedHtml}<aside class="article-cta"><p><strong>Have a defined technical project?</strong> Bring the current state, constraints and desired outcome.</p><a href="https://ncrypt.nz/#audit">Book a free project scoping call →</a></aside></div></main>`;
  const publicationMeta = isPublished ? `<meta property="article:published_time" content="${article.date}"><meta property="article:modified_time" content="${modified}">` : '';
  const meta = `<meta property="og:type" content="article">${publicationMeta}${article.tags.map((tag) => `<meta property="article:tag" content="${escapeHtml(tag)}">`).join('')}<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}">${image ? `<meta property="og:image" content="${image}"><meta name="twitter:image" content="${image}">` : ''}`;
  return pageShell({ title: `${article.title} | nCrypt Labs`, description: article.description, canonical: url, body, meta, jsonLd: [breadcrumb, schema], preview, feed, analytics: feed });
}

function landingPage(articles, preview, feedAvailable) {
  const cards = articles.length ? articles.map((article) => `<li><article><p class="eyebrow">${escapeHtml(article.category)} · ${article.readingTime} min read</p><h2><a href="/labs/${article.slug}/">${escapeHtml(article.title)}</a></h2><p>${escapeHtml(article.description)}</p><time datetime="${article.date}">${preview ? statusDateLabel(article, true) : formatDate(article.date)}</time>${preview && article.status !== 'published' ? `<span class="status">${escapeHtml(article.status)}</span>` : ''}</article></li>`).join('') : '<li class="empty"><h2>Field notes are being prepared.</h2><p>No Labs articles have been published yet. Subscribe to the feed to check for new work.</p></li>';
  const body = `<main id="main"><header class="labs-hero"><p class="eyebrow">// nCrypt Labs</p><h1>Technical field notes,<br>tested in the work.</h1><p>Practical notes on security, automation, reliability and the systems around them.</p>${feedAvailable ? '<a href="/labs/feed.xml">Atom feed</a>' : ''}</header><section class="article-index" aria-labelledby="latest"><h2 id="latest">Latest notes</h2><ol>${cards}</ol></section></main>`;
  return pageShell({ title: 'nCrypt Labs | Technical field notes', description: 'Practical field notes from nCrypt on security, automation, reliability and technical implementation.', canonical: 'https://ncrypt.nz/labs/', body, meta: '<meta property="og:type" content="website"><meta name="twitter:card" content="summary">', preview, feed: feedAvailable, analytics: feedAvailable });
}

function relatedFor(article, published) {
  return published.filter((item) => item.slug !== article.slug).sort((a, b) => {
    const category = Number(b.category === article.category) - Number(a.category === article.category); if (category) return category;
    const shared = (item) => item.tags.filter((tag) => article.tags.includes(tag)).length;
    return shared(b) - shared(a) || b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug);
  }).slice(0, 3);
}

function atomFeed(articles) {
  const newest = [...articles].sort((a, b) => (b.updated || b.date).localeCompare(a.updated || a.date))[0];
  const updated = newest ? newest.updated || newest.date : '1970-01-01';
  const entries = articles.map((article) => `<entry><title>${escapeXml(article.title)}</title><id>https://ncrypt.nz/labs/${article.slug}/</id><link href="https://ncrypt.nz/labs/${article.slug}/"/><published>${article.date}T00:00:00Z</published><updated>${article.updated || article.date}T00:00:00Z</updated><summary>${escapeXml(article.description)}</summary></entry>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<feed xmlns="http://www.w3.org/2005/Atom"><title>nCrypt Labs</title><id>https://ncrypt.nz/labs/</id><link href="https://ncrypt.nz/labs/"/><link rel="self" href="https://ncrypt.nz/labs/feed.xml"/><updated>${updated}T00:00:00Z</updated>${entries}</feed>\n`;
}

async function writeSafe(labsRoot, relative, data) {
  const target = ensureInside(labsRoot, path.join(labsRoot, relative)); await mkdir(path.dirname(target), { recursive: true }); await writeFile(target, data);
}

export async function buildLabs(options = {}) {
  const contentDir = path.resolve(options.contentDir || path.join(ROOT, 'content/labs'));
  const outDir = path.resolve(options.outDir || path.join(ROOT, 'public'));
  const sourceSitemap = path.resolve(options.sitemap || path.join(ROOT, 'sitemap.xml'));
  const adminDir = path.resolve(options.adminDir || path.join(ROOT, 'labs/admin'));
  const cssFile = path.resolve(options.cssFile || path.join(ROOT, 'labs/labs.css'));
  const preview = options.preview ?? process.env.LABS_PREVIEW === '1';
  const { role, production, previewChrome, branchBuild } = resolveBuildRole(options.env || process.env, { preview });
  const labsRoot = ensureInside(outDir, path.join(outDir, 'labs'));
  await rm(labsRoot, { recursive: true, force: true }); await mkdir(labsRoot, { recursive: true });
  const mediaRoot = path.join(contentDir, 'media'); const entries = await readdir(contentDir, { withFileTypes: true });
  for (const entry of entries) if (entry.isSymbolicLink() && entry.name.endsWith('.md')) fail(path.join(contentDir, entry.name), 'source', 'article symlinks are not allowed');
  const markdown = entries.filter((entry) => entry.isFile() && entry.name.endsWith('.md')).sort((a, b) => a.name.localeCompare(b.name));
  const articles = []; const slugs = new Set();
  for (const entry of markdown) {
    const file = path.join(contentDir, entry.name); const parsed = parseFrontMatter(await readFile(file, 'utf8'), file); const data = validateFrontMatter(parsed.data, file, entry.name);
    const slugKey = data.slug.normalize('NFC').toLowerCase();
    if (slugs.has(slugKey)) fail(file, 'slug', 'duplicate slug or URL collision'); slugs.add(slugKey);
    const article = { ...data, file, body: parsed.body, links: [], images: new Map() };
    const imageRequests = [];
    renderMarkdown(article.body, { file, links: [], registerImage: (raw, line) => { const placeholder = { url: raw }; imageRequests.push({ raw, line, placeholder }); return placeholder; } });
    const resolvedImages = new Map();
    for (const request of imageRequests) resolvedImages.set(`${request.raw}\u0000${request.line}`, await resolveImage(request.raw, article, mediaRoot));
    article.rendered = renderMarkdown(article.body, { file, links: article.links, registerImage: (raw, line) => resolvedImages.get(`${raw}\u0000${line}`) });
    if (article.cover_image) article.cover = await resolveImage(article.cover_image, article, mediaRoot);
    article.readingTime = Math.max(1, Math.ceil(article.body.replace(/```[\s\S]*?```/g, '').split(/\s+/).filter(Boolean).length / 220));
    articles.push(article);
  }
  const published = articles.filter((article) => article.status === 'published').sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));
  const publishedSlugs = new Set(published.map((article) => article.slug));
  for (const article of published) for (const href of article.links) {
    const target = href.match(/^\/labs\/([a-z0-9-]+)\/?(?:[#?].*)?$/)?.[1];
    if (target && !publishedSlugs.has(target)) fail(article.file, 'link URL', `internal Labs link does not resolve to a published article: ${href}`);
  }
  const visible = preview ? [...articles].sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug)) : published;
  const expected = options.expectPublished || [];
  for (const slug of expected) if (!visible.some((article) => article.slug === slug && article.status === 'published')) throw new Error(`expected published article is not rendered: ${slug}`);
  if (production) {
    for (const article of articles) process.stderr.write(`labs: ${article.slug} status=${article.status} -> ${article.status === 'published' ? 'rendered' : 'skipped'}\n`);
    process.stderr.write(`labs: ${published.length} rendered, ${articles.length - published.length} skipped\n`);
  }
  await writeSafe(labsRoot, 'index.html', landingPage(visible, previewChrome, production));
  if (production) await writeSafe(labsRoot, 'feed.xml', atomFeed(published));
  await writeSafe(labsRoot, 'assets/labs.css', await readFile(cssFile));
  for (const article of visible) await writeSafe(labsRoot, `${article.slug}/index.html`, articlePage(article, relatedFor(article, published), previewChrome, production));
  const media = new Map(); for (const article of visible) { for (const request of article.rendered.html.matchAll(/src="\/labs\/media\/([^"?#]+)"/g)) { const name = decodeURIComponent(request[1]); media.set(name, path.join(mediaRoot, name)); } if (article.cover) media.set(article.cover.name, article.cover.source); }
  for (const [name, source] of [...media].sort(([a], [b]) => a.localeCompare(b))) { const target = ensureInside(labsRoot, path.join(labsRoot, 'media', name)); await mkdir(path.dirname(target), { recursive: true }); await copyFile(source, target); }
  for (const name of ['index.html', 'config.yml']) { if (!existsSync(path.join(adminDir, name))) throw new Error(`missing CMS admin source: ${path.join(adminDir, name)}`); const target = ensureInside(labsRoot, path.join(labsRoot, 'admin', name)); await mkdir(path.dirname(target), { recursive: true }); await copyFile(path.join(adminDir, name), target); }
  let sitemap = await readFile(sourceSitemap, 'utf8');
  if (!sitemap.includes('</urlset>')) throw new Error(`${sourceSitemap}: missing </urlset>`);
  if (production) {
    const labsUrls = [`  <url>\n    <loc>https://ncrypt.nz/labs/</loc>\n    <changefreq>weekly</changefreq>\n    <priority>0.7</priority>\n  </url>`, ...published.map((article) => `  <url>\n    <loc>https://ncrypt.nz/labs/${article.slug}/</loc>\n    <lastmod>${article.updated || article.date}</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>0.6</priority>\n  </url>`)].join('\n\n');
    sitemap = sitemap.replace(/\s*<\/urlset>\s*$/, `\n\n${labsUrls}\n\n</urlset>\n`);
  }
  await writeFile(path.join(outDir, 'sitemap.xml'), sitemap);
  return { articles, published, visible, production, branchBuild, role };
}

// Build role. Distinguishes three situations that must never be confused:
//   production     – a real deployable build of main (Cloudflare production, or a local build)
//   preview        – any other branch build, preview request, or explicit LABS_ENV=preview
//   ci-production  – a GitHub Actions *validation* build that must have a production-shaped
//                    artifact (feed, sitemap, no preview chrome) but is never deployed.
// The ci-production role is explicit (LABS_BUILD_ROLE) and is valid only inside GitHub Actions
// and never on a Cloudflare Pages build, so GITHUB_REF_NAME alone never decides it and a
// Cloudflare preview can never be turned into a production-shaped, indexable build.
export function resolveBuildRole(env = process.env, { preview = env.LABS_PREVIEW === '1' } = {}) {
  const requested = env.LABS_BUILD_ROLE || '';
  if (requested && requested !== 'ci-production') throw new Error(`unknown LABS_BUILD_ROLE: ${requested}`);
  const branchNames = ['CF_PAGES_BRANCH', 'GITHUB_REF_NAME', 'BRANCH', 'HEAD_BRANCH'].map((name) => env[name]).filter(Boolean);
  if (requested === 'ci-production') {
    const onCloudflare = env.CF_PAGES === '1' || Boolean(env.CF_PAGES_BRANCH);
    if (env.GITHUB_ACTIONS !== 'true' || onCloudflare) throw new Error('LABS_BUILD_ROLE=ci-production is valid only inside GitHub Actions and is refused on Cloudflare Pages builds');
    if (preview || env.LABS_ENV === 'preview') throw new Error('LABS_BUILD_ROLE=ci-production conflicts with a preview request');
    return { role: 'ci-production', production: true, previewChrome: false, branchBuild: false };
  }
  const branchBuild = branchNames.some((name) => name !== 'main');
  if (preview && (branchNames.includes('main') || env.LABS_ENV === 'production')) throw new Error('LABS_PREVIEW=1 is refused on main or in production');
  const production = !preview && !branchBuild && env.LABS_ENV !== 'preview';
  return { role: production ? 'production' : 'preview', production, previewChrome: !production, branchBuild };
}

function parseArgs(argv) {
  const options = { expectPublished: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    if (key === '--expect-published' && argv[i + 1]) { options.expectPublished.push(argv[++i]); continue; }
    if (!['--content-dir', '--out-dir', '--sitemap', '--admin-dir', '--css-file'].includes(key) || !argv[i + 1]) throw new Error(`unknown or incomplete argument: ${key}`);
    options[key.slice(2).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())] = argv[++i];
  }
  return options;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) buildLabs(parseArgs(process.argv.slice(2))).catch((error) => { process.stderr.write(`${error.message}\n`); process.exitCode = 1; });
