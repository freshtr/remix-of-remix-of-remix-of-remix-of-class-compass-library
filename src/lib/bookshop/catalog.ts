import { queryOptions } from '@tanstack/react-query';
import { notFound } from '@tanstack/react-router';
import { createBookshopReader, type BrowseOptions } from './catalog-reader';
import { getBooksFn, getBookFn } from './catalog.functions';
const browserCatalog = createBookshopReader(async <T,>(path: string) => {
  const response = await fetch(path, { headers: { Accept: 'application/json' } });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('The book catalog could not be read');
  return await response.json() as T;
});
export const booksQueryOptions = (options: BrowseOptions) => queryOptions({
  queryKey: ['bookshop', 'browse', options],
  queryFn: () => import.meta.env.SSR ? getBooksFn({ data: options }) : browserCatalog.browse(options),
  staleTime: Infinity,
});
export const bookQueryOptions = (id: string) => queryOptions({
  queryKey: ['bookshop', 'book', id],
  queryFn: async () => {
    const book = await (import.meta.env.SSR ? getBookFn({ data: { id } }) : browserCatalog.readBook(id));
    if (!book) throw notFound();
    return book;
  },
  staleTime: Infinity,
});
export async function quickSearchBooks(q: string) { return browserCatalog.browse({ collection: 'all', q: q.slice(0, 200), limit: 8 }); }
