import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { bookshopClasses, bookshopCategories, bookshopClassKey, bookshopManifest, bookshopPaths, collectionCount } from '@/data/bookshop';
import { homepageShelves } from '@/data/homepage-shelves';
import { createBookshopReader, filterSearchRows, formatPrice, type SearchRow } from '@/lib/bookshop/catalog-reader';
const root = resolve('public/bookshop/data');
const readJson = async <T,>(path: string): Promise<T | null> => { try { return JSON.parse(readFileSync(resolve('public', path.replace(/^\//, '')), 'utf8')) as T; } catch { return null; } };
const catalog = createBookshopReader(readJson);
describe('Bookshop imported catalog', () => {
  it('keeps all 30,392 owner listings from eleven sellers', () => {
    expect(bookshopManifest.total).toBe(30392);
    expect(bookshopManifest.sellers).toHaveLength(11);
    expect(bookshopManifest.sellers.reduce((sum, seller) => sum + seller.count, 0)).toBe(30392);
    const books = readdirSync(resolve(root, 'books')).flatMap(file => Object.values(JSON.parse(readFileSync(resolve(root, 'books', file), 'utf8')) as Record<string, { id: string }>));
    expect(new Set(books.map(book => book.id)).size).toBe(30392);
  });
  it('retains all classes and all nine supplied categories', () => {
    expect(homepageShelves.flat().map(([href]) => bookshopClassKey(href ?? ''))).toEqual(bookshopClasses.map(level => level.id));
    expect(bookshopCategories.map(category => category.id)).toEqual(['textbooks', 'atlases', 'dictionaries', 'bibles', 'storybooks', 'general', 'reference', 'faith', 'stationery']);
    expect(collectionCount('all')).toBe(30392);
    expect(collectionCount('class/p1/textbooks')).toBeGreaterThan(0);
    expect(collectionCount('unknown')).toBe(0);
  });
  it('loads a single 48-item browse page and clamps oversized page numbers', async () => {
    const page = await catalog.browse({ collection: 'all' });
    expect(page.items).toHaveLength(48);
    expect(page.total).toBe(30392);
    const last = await catalog.browse({ collection: 'all', page: 999999 });
    expect(last.page).toBe(last.totalPages);
    expect(last.items.length).toBe(8);
  });
  it('matches reordered title/author words and respects class/category filters', () => {
    const rows: SearchRow[] = [['a', 'Primary Mathematics', 'Jane Doe', ['p1', 'p2'], 'textbooks', 10000, 'UGX'], ['b', 'Primary Mathematics', 'Jane Doe', [], 'general', 20000, 'UGX']];
    expect(filterSearchRows(rows, 'class/p1/textbooks', 'doe primary').map(row => row[0])).toEqual(['a']);
    expect(filterSearchRows(rows, 'category/general', 'mathematics')).toHaveLength(1);
    expect(filterSearchRows(rows, 'class/s6', '')).toHaveLength(0);
  });
  it('restricts seller searches without collapsing different seller listings', async () => {
    const result = await catalog.browse({ collection: 'all', seller: 'pakwa' });
    expect(result.total).toBe(17);
    expect(result.items.every(book => book.seller === 'pakwa')).toBe(true);
    const searched = await catalog.browse({ collection: 'all', seller: 'pakwa', q: result.items[0]?.title ?? '' });
    expect(searched.items.some(book => book.id === result.items[0]?.id)).toBe(true);
    expect((await catalog.browse({ collection: 'all', seller: 'missing' })).total).toBe(0);
  });
  it('formats supplied UGX ranges and does not call missing/zero prices free', () => {
    expect(formatPrice({ price: 4000, priceMax: 8000, currency: 'UGX' })).toBe('UGX 4,000–8,000');
    expect(formatPrice({ price: 0, currency: 'UGX' })).toBe('Price not supplied');
    expect(formatPrice({ currency: 'UGX' })).toBe('Price not supplied');
  });
  it('returns a real listing or null for missing ids and bounds detail shards', async () => {
    const page = await catalog.browse({ collection: 'all' });
    const book = await catalog.readBook(page.items[0]?.id ?? 'missing');
    expect(book?.id).toBe(page.items[0]?.id);
    expect(book).not.toHaveProperty('demo');
    expect(await catalog.readBook('missing')).toBeNull();
    for (const file of readdirSync(resolve(root, 'books'))) expect(statSync(resolve(root, 'books', file)).size).toBeLessThan(150000);
  });
  it('exports bounded hubs and the free library rather than 30,392 detail pages', () => {
    const paths = bookshopPaths();
    expect(new Set(paths).size).toBe(paths.length);
    expect(paths).toContain('/library');
    expect(paths).toContain('/bookshop/category/general');
    expect(paths).toContain('/bookshop/baby/textbooks');
    expect(paths.length).toBeLessThan(200);
    expect(paths.some(path => path.includes('/item/'))).toBe(false);
  });
});

it('keeps Bookshop publishing hubs within the existing static page budget', async () => {
  const { githubPagesPaths, MAX_STATIC_PAGES } = await import('../../scripts/github-pages-config');
  expect(githubPagesPaths()).toEqual(expect.arrayContaining(bookshopPaths()));
  expect(githubPagesPaths().length).toBeLessThanOrEqual(MAX_STATIC_PAGES);
});

it('search loads small card shards, never full detail shards, and limits popup results to eight', async () => {
  const paths: string[] = [];
  const reader = createBookshopReader(async <T,>(path: string) => { paths.push(path); return readJson<T>(path); });
  const result = await reader.browse({ collection: 'all', seller: 'pakwa', limit: 8 });
  expect(result.items).toHaveLength(8);
  expect(paths.some(path => path.includes('/cards/'))).toBe(true);
  expect(paths.some(path => path.includes('/books/'))).toBe(false);
  for (const file of readdirSync(resolve(root, 'cards'))) expect(statSync(resolve(root, 'cards', file)).size).toBeLessThan(70000);
});
