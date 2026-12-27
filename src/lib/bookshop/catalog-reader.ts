import { bookshopManifest, type ShopBook } from '@/data/bookshop';
export type CatalogPage = { items: ShopBook[]; total: number; page: number; totalPages: number };
export type BrowseOptions = { collection: string; page?: number; q?: string; seller?: string; sort?: string; limit?: number };
export type SearchRow = [string, string, string, string[], string, number | null, string];
export type JsonReader = <T>(path: string) => Promise<T | null>;
export const DATA_ROOT = '/bookshop/data';
export function filterSearchRows(rows: SearchRow[], collection: string, query: string) {
  const words = query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  const [kind, id, category] = collection.split('/');
  return rows.filter(row => (kind !== 'class' || (row[3].includes(id ?? '') && (!category || row[4] === category))) && (kind !== 'category' || row[4] === id) && words.every(word => `${row[1]} ${row[2]}`.toLocaleLowerCase().includes(word)));
}
export function formatPrice(book: Pick<ShopBook, 'price' | 'priceMax' | 'currency'>) {
  if (typeof book.price !== 'number' || book.price <= 0) return 'Price not supplied';
  const number = (value: number) => value.toLocaleString('en-UG', { maximumFractionDigits: 2 });
  return `${book.currency} ${number(book.price)}${typeof book.priceMax === 'number' && book.priceMax > book.price ? `–${number(book.priceMax)}` : ''}`;
}
export function createBookshopReader(readJson: JsonReader) {
  async function readCards(ids: string[]) {
    const keys = [...new Set(ids.map(id => id.slice(0, 2)))];
    const shards = new Map<string, Record<string, ShopBook>>();
    for (let offset = 0; offset < keys.length; offset += 5) {
      await Promise.all(keys.slice(offset, offset + 5).map(async key => {
        const shard = await readJson<Record<string, ShopBook>>(`${DATA_ROOT}/cards/${key}.json`);
        if (!shard) throw new Error('Book details are unavailable');
        shards.set(key, shard);
      }));
    }
    return ids.map(id => { const book = shards.get(id.slice(0, 2))?.[id]; if (!book) throw new Error('Book details are unavailable'); return book; });
  }
  async function browse(options: BrowseOptions): Promise<CatalogPage> {
    const { collection, q = '', seller = '', sort = 'title' } = options;
    const total = (bookshopManifest.collections as Record<string, number>)[collection] ?? 0;
    const pageSize = Math.max(1, Math.min(bookshopManifest.pageSize, options.limit ?? bookshopManifest.pageSize));
    const requestedPage = Math.max(1, Math.trunc(options.page ?? 1));
    if (!q.trim() && !seller && sort === 'title' && pageSize === bookshopManifest.pageSize) {
      const page = Math.min(requestedPage, Math.max(1, Math.ceil(total / pageSize)));
      if (!total) return { items: [], total: 0, page, totalPages: 0 };
      const result = await readJson<CatalogPage>(`${DATA_ROOT}/browse/${collection}/${page}.json`);
      if (!result) throw new Error('Book catalog is unavailable');
      return result;
    }
    const sellers = seller ? bookshopManifest.sellers.filter(item => item.id === seller) : bookshopManifest.sellers;
    const rows: SearchRow[] = [];
    for (let offset = 0; offset < sellers.length; offset += 5) {
      const batches = await Promise.all(sellers.slice(offset, offset + 5).map(item => readJson<SearchRow[]>(`${DATA_ROOT}/search/${item.id}.json`)));
      for (const batch of batches) { if (!batch) throw new Error('Book search is unavailable'); rows.push(...filterSearchRows(batch, collection, q)); }
    }
    rows.sort((a, b) => sort === 'title-desc' ? b[1].localeCompare(a[1]) : a[1].localeCompare(b[1]));
    const totalPages = Math.ceil(rows.length / pageSize);
    const page = Math.min(requestedPage, Math.max(1, totalPages));
    const items = await readCards(rows.slice((page - 1) * pageSize, page * pageSize).map(row => row[0]));
    return { items, total: rows.length, page, totalPages };
  }
  return { browse, readBook: async (id: string) => (await readJson<Record<string, ShopBook>>(`${DATA_ROOT}/books/${id.slice(0, 2)}.json`))?.[id] ?? null };
}
