import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normaliseMediaRef, parseFrontMatter, renderMarkdown } from '../../scripts/build-labs.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const COMMITTED_ARTICLE_SLUG = 'sandbox-windows-games-linux';

// Copy the committed article and only the media it references. Tests of this
// article must not inherit unrelated CMS articles from the working tree.
export async function copyCommittedArticle(contentDir, { status = 'published' } = {}) {
  const sourceFile = path.join(ROOT, 'content/labs', `${COMMITTED_ARTICLE_SLUG}.md`);
  const destinationFile = path.join(contentDir, `${COMMITTED_ARTICLE_SLUG}.md`);
  let source = await readFile(sourceFile, 'utf8');
  if (status !== 'published') source = source.replace(/^status: published$/m, `status: ${status}`);

  await mkdir(path.join(contentDir, 'media'), { recursive: true });
  await writeFile(destinationFile, source);

  const parsed = parseFrontMatter(source, destinationFile);
  const references = new Set();
  if (parsed.data.cover_image) references.add(parsed.data.cover_image);
  renderMarkdown(parsed.body, {
    file: destinationFile,
    links: [],
    registerImage: (raw) => {
      references.add(raw);
      return { url: `/labs/media/${encodeURIComponent(normaliseMediaRef(raw))}` };
    },
  });
  for (const raw of references) {
    const name = normaliseMediaRef(raw);
    await copyFile(path.join(ROOT, 'content/labs/media', name), path.join(contentDir, 'media', name));
  }

  return { source, file: destinationFile };
}
