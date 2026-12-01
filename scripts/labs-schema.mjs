export const LABS_SCHEMA = Object.freeze({
  fields: Object.freeze([
    'title', 'slug', 'description', 'date', 'updated', 'author', 'category',
    'tags', 'status', 'cover_image', 'cover_alt',
  ]),
  required: Object.freeze(['title', 'slug', 'description', 'date', 'category', 'tags', 'status']),
  categories: Object.freeze(['Security', 'Gaming', 'Homelab', 'Automation', 'AI', 'Reliability']),
  statuses: Object.freeze(['draft', 'review', 'published', 'unpublished']),
  defaultAuthor: 'nCrypt Labs',
  reservedSlugs: Object.freeze(['admin', 'assets', 'feed.xml', 'media', 'index']),
  slugPattern: '^[a-z0-9]+(-[a-z0-9]+)*$',
  tagPattern: '^(?:[a-z0-9]+(?:-[a-z0-9]+)*|[A-Z][A-Za-z0-9]*(?: [A-Z][A-Za-z0-9]*)*)$',
});

export const CMS_FIELD_NAMES = Object.freeze([...LABS_SCHEMA.fields, 'body']);
