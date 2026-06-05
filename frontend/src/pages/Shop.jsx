import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams, useLocation, useNavigate } from 'react-router-dom';
import { SlidersHorizontal, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { api } from '@/lib/api';
import { Filters, AppliedPills, useBrands } from '@/components/product/Filters';
import { ProductGrid } from '@/components/product/ProductGrid';
import { SHOP } from '@/constants/testIds';

const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest' },
  { value: 'price_asc', label: 'Price: Low to High' },
  { value: 'price_desc', label: 'Price: High to Low' },
  { value: 'rating', label: 'Top Rated' },
  { value: 'popular', label: 'Most Popular' },
];

const parseList = (val) => (val ? val.split(',').filter(Boolean) : []);

const Shop = ({ fixedCategory = null, headerTitle = 'All Products', headerSub = 'Discover thousands of curated finds across every department.' }) => {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();

  const [categories, setCategories] = useState([]);
  const [data, setData] = useState({ items: [], total: 0, page: 1, pages: 1 });
  const [loading, setLoading] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchInput, setSearchInput] = useState(params.get('q') || '');

  const selected = useMemo(() => ({
    category: fixedCategory ? [fixedCategory] : parseList(params.get('category')),
    brand: parseList(params.get('brand')),
    fulfillment: parseList(params.get('fulfillment')),
    min_price: params.get('min_price') || '',
    max_price: params.get('max_price') || '',
    on_sale: params.get('on_sale') === '1',
  }), [params, fixedCategory]);

  const sort = params.get('sort') || 'newest';
  const page = parseInt(params.get('page') || '1', 10);
  const q = params.get('q') || '';

  const brands = useBrands(fixedCategory || selected.category[0]);

  useEffect(() => {
    setSearchInput(q);
  }, [q]);

  useEffect(() => {
    let cancelled = false;
    api.get('/categories').then((r) => { if (!cancelled) setCategories(r.data || []); }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const qs = {
      page,
      page_size: 24,
      sort,
    };
    if (q) qs.q = q;
    const cat = fixedCategory || selected.category[0];
    if (cat) qs.category = cat;
    if (selected.brand[0]) qs.brand = selected.brand[0];
    if (selected.fulfillment[0]) qs.fulfillment_type = selected.fulfillment[0]; // backend uses brand/category; fulfillment filter applied client-side as fallback
    if (selected.min_price) qs.min_price = selected.min_price;
    if (selected.max_price) qs.max_price = selected.max_price;
    if (selected.on_sale) qs.on_sale = true;

    api.get('/products', { params: qs })
      .then((r) => {
        if (cancelled) return;
        let items = r.data?.items || [];
        // Client-side filter for multi-brand and fulfillment if user selected more than one
        if (selected.brand.length > 1) items = items.filter((p) => selected.brand.includes(p.brand));
        if (selected.fulfillment.length > 0) items = items.filter((p) => selected.fulfillment.includes(p.fulfillment_type));
        setData({ items, total: r.data?.total || 0, page: r.data?.page || 1, pages: r.data?.pages || 1 });
      })
      .catch(() => { if (!cancelled) setData({ items: [], total: 0, page: 1, pages: 1 }); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [page, sort, q, fixedCategory, selected.category, selected.brand, selected.fulfillment, selected.min_price, selected.max_price, selected.on_sale]);

  const updateParams = (next) => {
    const nextParams = new URLSearchParams(location.search);
    const writeList = (key, list) => {
      if (list && list.length) nextParams.set(key, list.join(','));
      else nextParams.delete(key);
    };
    if (!fixedCategory) writeList('category', next.category);
    writeList('brand', next.brand);
    writeList('fulfillment', next.fulfillment);
    if (next.min_price) nextParams.set('min_price', next.min_price); else nextParams.delete('min_price');
    if (next.max_price) nextParams.set('max_price', next.max_price); else nextParams.delete('max_price');
    if (next.on_sale) nextParams.set('on_sale', '1'); else nextParams.delete('on_sale');
    nextParams.delete('page');
    setParams(nextParams);
  };

  const setSort = (val) => {
    const next = new URLSearchParams(location.search);
    next.set('sort', val);
    next.delete('page');
    setParams(next);
  };

  const setPage = (p) => {
    const next = new URLSearchParams(location.search);
    next.set('page', String(p));
    setParams(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const submitSearch = (e) => {
    e.preventDefault();
    const next = new URLSearchParams(location.search);
    if (searchInput.trim()) next.set('q', searchInput.trim()); else next.delete('q');
    next.delete('page');
    setParams(next);
  };

  return (
    <div data-testid={SHOP.page} className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 md:py-12">
      <div className="mb-8">
        <h1 className="font-heading text-3xl md:text-4xl font-bold text-ink-900">{headerTitle}</h1>
        <p className="text-ink-500 mt-2 text-sm md:text-base">{headerSub}</p>
      </div>

      <div className="flex flex-col md:flex-row gap-3 md:gap-4 items-stretch md:items-center justify-between mb-6">
        <form onSubmit={submitSearch} className="flex-1 max-w-lg">
          <div className="relative">
            <input
              data-testid={SHOP.searchInput}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search products…"
              className="w-full h-11 px-4 pr-24 text-sm bg-white border border-ink-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand/20 focus:border-brand"
            />
            <button data-testid={SHOP.searchSubmit} type="submit" className="absolute right-1 top-1 h-9 px-4 text-xs font-semibold text-white bg-brand hover:bg-brand-600 rounded">
              Search
            </button>
          </div>
        </form>
        <div className="flex items-center gap-2">
          <button
            data-testid={SHOP.filterToggle}
            onClick={() => setDrawerOpen(true)}
            className="md:hidden inline-flex items-center gap-2 h-10 px-4 text-sm font-semibold text-ink-900 bg-white border border-ink-300 rounded-md hover:border-brand"
          >
            <SlidersHorizontal className="w-4 h-4" strokeWidth={1.75} />Filters
          </button>
          <select
            data-testid={SHOP.sortSelect}
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className="h-10 px-3 text-sm bg-white border border-ink-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand/20 focus:border-brand"
          >
            {SORT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-[260px_1fr] gap-8">
        <div className="hidden md:block">
          <Filters
            categories={categories}
            brands={brands}
            selected={selected}
            onChange={updateParams}
            hideCategory={!!fixedCategory}
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-4">
            <p data-testid={SHOP.results} className="text-sm text-ink-500">
              <span className="font-semibold text-ink-900">{data.total}</span> products{q ? ` for "${q}"` : ''}
            </p>
          </div>
          <AppliedPills selected={selected} categories={categories} onChange={updateParams} />

          <ProductGrid products={data.items} loading={loading} />

          {data.pages > 1 && (
            <div className="mt-10 flex items-center justify-center gap-2">
              <button
                data-testid={SHOP.prevPage}
                onClick={() => setPage(Math.max(1, page - 1))}
                disabled={page <= 1}
                className="inline-flex items-center gap-1 h-10 px-4 text-sm font-medium border border-ink-300 rounded-md hover:border-brand hover:text-brand disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-4 h-4" strokeWidth={1.75} />Prev
              </button>
              <span className="text-sm text-ink-700 px-3">Page {data.page} of {data.pages}</span>
              <button
                data-testid={SHOP.nextPage}
                onClick={() => setPage(Math.min(data.pages, page + 1))}
                disabled={page >= data.pages}
                className="inline-flex items-center gap-1 h-10 px-4 text-sm font-medium border border-ink-300 rounded-md hover:border-brand hover:text-brand disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Next<ChevronRight className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Mobile filter drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-ink-900/60" onClick={() => setDrawerOpen(false)} />
          <div className="absolute right-0 top-0 bottom-0 w-[85%] max-w-sm bg-white shadow-xl overflow-y-auto">
            <div className="flex items-center justify-between p-4 border-b border-ink-200">
              <h3 className="font-bold text-ink-900">Filters</h3>
              <button onClick={() => setDrawerOpen(false)} className="p-2 -mr-2 text-ink-700"><X className="w-5 h-5" strokeWidth={1.5} /></button>
            </div>
            <div className="p-4">
              <Filters
                categories={categories}
                brands={brands}
                selected={selected}
                onChange={updateParams}
                hideCategory={!!fixedCategory}
              />
              <button onClick={() => setDrawerOpen(false)} className="mt-6 w-full h-11 bg-brand hover:bg-brand-600 text-white text-sm font-semibold rounded-md">View results</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Shop;
