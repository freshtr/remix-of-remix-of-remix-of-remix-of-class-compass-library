import { createFileRoute, notFound, Link, type ErrorComponentProps } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { BookshopClass, BookshopDetails, BookshopListing, type ShopFilters } from '@/components/bookshop-pages';
import { bookshopClasses, bookshopCategories } from '@/data/bookshop';
import { booksQueryOptions, bookQueryOptions } from '@/lib/bookshop/catalog';
import { pageMeta } from '@/lib/site';
function descriptor(splat: string, search: ShopFilters) {
  const [first, second, extra] = splat.replace(/\/+$/, '').split('/');
  if (extra) throw notFound();
  if (first === 'item' && second && /^[a-zA-Z0-9-]+$/.test(second)) return { kind: 'item' as const, title: 'Book details', id: second };
  if (first === 'search' && !second) return { kind: 'listing' as const, title: 'Search the Bookshop', collection: bookshopCategories.some(item => item.id === search.category) ? `category/${search.category}` : 'all' };
  const category = bookshopCategories.find(item => item.id === second);
  if (first === 'category' && category) return { kind: 'listing' as const, title: category.name, collection: `category/${category.id}` };
  const level = bookshopClasses.find(item => item.id === first);
  if (!level) throw notFound();
  if (!second) return { kind: 'class' as const, title: level.name, level };
  if (!category) throw notFound();
  return { kind: 'listing' as const, title: `${level.name} ${category.name}`, collection: `class/${level.id}/${category.id}`, level };
}
export const Route = createFileRoute('/bookshop/$')({
  staticData: { sitemap: false },
  validateSearch: (raw: Record<string, unknown>): ShopFilters => ({
    ...(typeof raw['q'] === 'string' ? { q: raw['q'].slice(0, 200) } : {}),
    ...(typeof raw['sort'] === 'string' ? { sort: raw['sort'] === 'title-desc' ? 'title-desc' : 'title' } : {}),
    ...(typeof raw['layout'] === 'string' ? { layout: raw['layout'] } : {}),
    ...(typeof raw['seller'] === 'string' && /^[a-z0-9]*$/.test(raw['seller']) ? { seller: raw['seller'] } : {}),
    ...(typeof raw['category'] === 'string' ? { category: raw['category'] } : {}),
    ...(typeof raw['page'] === 'number' && Number.isFinite(raw['page']) ? { page: Math.max(1, Math.trunc(raw['page'])) } : {}),
  }),
  loaderDeps: ({ search }) => ({ q: search.q ?? '', sort: search.sort ?? 'title', seller: search.seller ?? '', category: search.category ?? '', page: search.page ?? 1 }),
  loader: async ({ params, deps, context }) => {
    const data = descriptor(params._splat ?? '', deps);
    if (data.kind === 'item') { const book = await context.queryClient.ensureQueryData(bookQueryOptions(data.id)); return { ...data, title: book.title, image: book.thumbnail }; }
    if (data.kind === 'listing') await context.queryClient.ensureQueryData(booksQueryOptions({ collection: data.collection, ...deps }));
    return data;
  },
  head: ({ loaderData, params }) => pageMeta({ path: `/bookshop/${params._splat}`, title: `${loaderData?.title ?? 'Bookshop'} | Fresh Teacher's Bookshop`, description: 'Browse seller catalog books, covers and prices. Confirm availability with the seller; checkout is not available on this site.', ...(loaderData && 'image' in loaderData && loaderData.image ? { image: loaderData.image } : {}) }),
  pendingComponent: () => <div className="bookshop-page" role="status">Loading books…</div>,
  notFoundComponent: () => <div className="bookshop-page"><h1>Bookshop page not found</h1><Link to="/bookshop">Return to Bookshop</Link></div>,
  errorComponent: ({ error }: ErrorComponentProps) => <div className="bookshop-page"><h1>The Bookshop could not load</h1><p>{error instanceof Error ? 'Please return and try again.' : 'Please try again.'}</p><Link to="/bookshop">Return to Bookshop</Link></div>,
  component: ShopPage,
});
function ShopPage() {
  const data = Route.useLoaderData();
  if (data.kind === 'class') return <BookshopClass level={data.level} />;
  if (data.kind === 'item') return <Details id={data.id} />;
  return <Listing title={data.title} collection={data.collection} {...('level' in data && data.level ? { classId: data.level.id } : {})} />;
}
function Details({ id }: { id: string }) { const { data } = useSuspenseQuery(bookQueryOptions(id)); return <BookshopDetails book={data} />; }
function Listing({ title, collection, classId }: { title: string; collection: string; classId?: string }) {
  const search = Route.useSearch();
  const deps = Route.useLoaderDeps();
  const navigate = Route.useNavigate();
  const { data } = useSuspenseQuery(booksQueryOptions({ collection, ...deps }));
  return <BookshopListing title={title} data={data} {...(classId ? { classId } : {})} filters={search} onChange={value => { void navigate({ to: '.', search: previous => ({ ...previous, ...value }), replace: !('page' in value) || value.page === 1 }); }} />;
}
