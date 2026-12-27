import { createFileRoute, redirect } from '@tanstack/react-router';
import { pageMeta } from '@/lib/site';
export const Route = createFileRoute('/')({
  staticData: { sitemap: false },
  beforeLoad: () => { throw redirect({ to: '/bookshop', replace: true }); },
  head: () => pageMeta({ path: '/', title: "Fresh Teacher's Bookshop", description: 'Explore books from Ugandan sellers, from Nursery to Tertiary and beyond.' }),
});
