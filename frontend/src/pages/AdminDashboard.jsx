import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Route, Routes, useNavigate } from 'react-router-dom';
import {
  Package, Users, AlertTriangle, Tag, Plus, Pencil, Trash2, Search,
  X, ChevronLeft, ChevronRight, LayoutDashboard, ShoppingBag, Star, ArrowLeft,
} from 'lucide-react';
import { api, formatPrice } from '@/lib/api';
import { ADMIN } from '@/constants/testIds';
import { toast } from 'sonner';

const FULFILLMENT_OPTIONS = [
  { value: 'warehouse', label: 'Warehouse' },
  { value: 'dropship', label: 'Dropship' },
  { value: 'digital', label: 'Digital' },
];

const StatCard = ({ icon: Icon, label, value, accent = 'brand' }) => (
  <div
    data-testid={ADMIN.statsCard}
    className="p-5 bg-white border border-ink-200 rounded-xl flex items-start justify-between"
  >
    <div>
      <p className="text-xs font-bold uppercase tracking-widest text-ink-500">{label}</p>
      <p className="mt-2 font-heading text-2xl md:text-3xl font-bold text-ink-900">{value}</p>
    </div>
    <div className={`w-10 h-10 rounded-lg flex items-center justify-center bg-${accent}/10 text-${accent}`}>
      <Icon className="w-5 h-5" strokeWidth={1.75} />
    </div>
  </div>
);

const emptyProduct = {
  title: '',
  description: '',
  price: 0,
  sale_price: '',
  sku: '',
  brand: '',
  category: '',
  subcategory: '',
  tags: '',
  fulfillment_type: 'warehouse',
  stock_quantity: 0,
  images: '',
  specs: '',
  featured: false,
};

const toForm = (p) => ({
  title: p.title || '',
  description: p.description || '',
  price: p.price ?? 0,
  sale_price: p.sale_price == null ? '' : p.sale_price,
  sku: p.sku || '',
  brand: p.brand || '',
  category: p.category || '',
  subcategory: p.subcategory || '',
  tags: (p.tags || []).join(', '),
  fulfillment_type: p.fulfillment_type || 'warehouse',
  stock_quantity: p.stock_quantity ?? 0,
  images: (p.images || []).join('\n'),
  specs: p.specs ? Object.entries(p.specs).map(([k, v]) => `${k}: ${v}`).join('\n') : '',
  featured: !!p.featured,
});

const parseSpecs = (text) => {
  const out = {};
  (text || '').split('\n').forEach((line) => {
    const idx = line.indexOf(':');
    if (idx > 0) {
      const k = line.slice(0, idx).trim();
      const v = line.slice(idx + 1).trim();
      if (k) out[k] = v;
    }
  });
  return out;
};

const fromForm = (f) => ({
  title: f.title.trim(),
  description: f.description,
  price: parseFloat(f.price) || 0,
  sale_price: f.sale_price === '' || f.sale_price == null ? null : parseFloat(f.sale_price),
  sku: f.sku.trim(),
  brand: f.brand.trim(),
  category: f.category.trim().toLowerCase(),
  subcategory: f.subcategory.trim() || null,
  tags: f.tags.split(',').map((t) => t.trim()).filter(Boolean),
  fulfillment_type: f.fulfillment_type || 'warehouse',
  stock_quantity: parseInt(f.stock_quantity, 10) || 0,
  images: f.images.split('\n').map((s) => s.trim()).filter(Boolean),
  specs: parseSpecs(f.specs),
  featured: !!f.featured,
});

const ProductFormModal = ({ open, onClose, onSaved, editing }) => {
  const [form, setForm] = useState(emptyProduct);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setForm(editing ? toForm(editing) : emptyProduct);
      setError('');
    }
  }, [open, editing]);

  if (!open) return null;

  const set = (k) => (e) => {
    const v = e.target?.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm((prev) => ({ ...prev, [k]: v }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const payload = fromForm(form);
    if (!payload.title || !payload.sku || !payload.category) {
      setError('Title, SKU and Category are required.');
      return;
    }
    setSubmitting(true);
    try {
      if (editing) {
        const res = await api.put(`/admin/products/${editing.id}`, payload);
        toast.success(`Updated "${res.data.title}"`);
        onSaved(res.data, 'update');
      } else {
        const res = await api.post('/admin/products', payload);
        toast.success(`Created "${res.data.title}"`);
        onSaved(res.data, 'create');
      }
      onClose();
    } catch (err) {
      const detail = err?.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : 'Save failed. Check inputs.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4 py-8">
      <div className="absolute inset-0 bg-ink-900/70 backdrop-blur-sm" onClick={onClose} />
      <div
        data-testid={ADMIN.modal}
        className="relative w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-white rounded-xl shadow-2xl border border-ink-200"
      >
        <div className="sticky top-0 bg-white border-b border-ink-200 px-6 py-4 flex items-center justify-between z-10">
          <h2 className="font-heading text-xl font-bold text-ink-900">
            {editing ? 'Edit product' : 'Create new product'}
          </h2>
          <button
            data-testid={ADMIN.modalCancel}
            onClick={onClose}
            className="p-2 -mr-2 text-ink-500 hover:text-ink-900"
            aria-label="Close"
          >
            <X className="w-5 h-5" strokeWidth={1.75} />
          </button>
        </div>

        {error && (
          <div className="mx-6 mt-4 px-3 py-2 bg-red-50 border border-red-200 rounded text-sm text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Title" required>
            <input
              data-testid={ADMIN.modalTitle}
              value={form.title}
              onChange={set('title')}
              className="form-input"
              required
            />
          </Field>
          <Field label="SKU" required>
            <input
              data-testid={ADMIN.modalSku}
              value={form.sku}
              onChange={set('sku')}
              className="form-input"
              required
            />
          </Field>

          <Field label="Price (USD)" required>
            <input
              data-testid={ADMIN.modalPrice}
              type="number"
              min="0"
              step="0.01"
              value={form.price}
              onChange={set('price')}
              className="form-input"
              required
            />
          </Field>
          <Field label="Sale price (USD)" hint="Leave empty for no sale">
            <input
              data-testid={ADMIN.modalSalePrice}
              type="number"
              min="0"
              step="0.01"
              value={form.sale_price}
              onChange={set('sale_price')}
              className="form-input"
            />
          </Field>

          <Field label="Category" required hint="lowercase slug e.g. electronics">
            <input
              data-testid={ADMIN.modalCategory}
              value={form.category}
              onChange={set('category')}
              className="form-input"
              required
            />
          </Field>
          <Field label="Brand">
            <input
              data-testid={ADMIN.modalBrand}
              value={form.brand}
              onChange={set('brand')}
              className="form-input"
            />
          </Field>

          <Field label="Stock quantity">
            <input
              data-testid={ADMIN.modalStock}
              type="number"
              min="0"
              step="1"
              value={form.stock_quantity}
              onChange={set('stock_quantity')}
              className="form-input"
            />
          </Field>
          <Field label="Fulfillment">
            <select
              data-testid={ADMIN.modalFulfillment}
              value={form.fulfillment_type}
              onChange={set('fulfillment_type')}
              className="form-input"
            >
              {FULFILLMENT_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </Field>

          <Field label="Subcategory" className="md:col-span-1">
            <input value={form.subcategory} onChange={set('subcategory')} className="form-input" />
          </Field>
          <Field label="Tags" hint="Comma separated">
            <input value={form.tags} onChange={set('tags')} className="form-input" placeholder="wireless, gaming" />
          </Field>

          <Field label="Description" className="md:col-span-2">
            <textarea
              data-testid={ADMIN.modalDescription}
              value={form.description}
              onChange={set('description')}
              rows={4}
              className="form-input"
            />
          </Field>

          <Field label="Image URLs" hint="One per line" className="md:col-span-2">
            <textarea
              data-testid={ADMIN.modalImages}
              value={form.images}
              onChange={set('images')}
              rows={3}
              className="form-input font-mono text-xs"
              placeholder="https://…"
            />
          </Field>

          <Field label="Specifications" hint="One per line as key: value" className="md:col-span-2">
            <textarea
              value={form.specs}
              onChange={set('specs')}
              rows={3}
              className="form-input font-mono text-xs"
              placeholder="weight: 1.2kg"
            />
          </Field>

          <label className="md:col-span-2 inline-flex items-center gap-2 cursor-pointer select-none">
            <input
              data-testid={ADMIN.modalFeatured}
              type="checkbox"
              checked={form.featured}
              onChange={set('featured')}
              className="w-4 h-4 accent-brand"
            />
            <span className="text-sm text-ink-700">Feature this product on the homepage</span>
          </label>

          <div className="md:col-span-2 flex items-center justify-end gap-3 pt-2 border-t border-ink-100 mt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-5 text-sm font-semibold text-ink-700 border border-ink-300 rounded-md hover:border-ink-500"
            >
              Cancel
            </button>
            <button
              data-testid={ADMIN.modalSave}
              type="submit"
              disabled={submitting}
              className="h-10 px-5 text-sm font-semibold bg-brand hover:bg-brand-600 disabled:bg-ink-300 text-white rounded-md"
            >
              {submitting ? 'Saving…' : editing ? 'Save changes' : 'Create product'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

const Field = ({ label, hint, required, children, className = '' }) => (
  <label className={`block ${className}`}>
    <span className="text-xs font-semibold text-ink-700 uppercase tracking-wider">
      {label} {required && <span className="text-brand">*</span>}
    </span>
    <div className="mt-1.5">{children}</div>
    {hint && <span className="block mt-1 text-xs text-ink-400">{hint}</span>}
  </label>
);

const DeleteConfirm = ({ open, product, onClose, onConfirm, busy }) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
      <div className="absolute inset-0 bg-ink-900/70" onClick={busy ? undefined : onClose} />
      <div className="relative w-full max-w-md bg-white rounded-xl shadow-2xl p-6">
        <h3 className="font-heading text-lg font-bold text-ink-900">Delete product?</h3>
        <p className="mt-2 text-sm text-ink-500">
          “{product?.title}” will be permanently removed. This cannot be undone.
        </p>
        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            data-testid={ADMIN.confirmCancel}
            onClick={onClose}
            disabled={busy}
            className="h-10 px-4 text-sm font-semibold border border-ink-300 rounded-md hover:border-ink-500"
          >
            Cancel
          </button>
          <button
            data-testid={ADMIN.confirmDelete}
            onClick={onConfirm}
            disabled={busy}
            className="h-10 px-4 text-sm font-semibold bg-red-600 hover:bg-red-700 disabled:bg-ink-300 text-white rounded-md"
          >
            {busy ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      </div>
    </div>
  );
};

const ProductsList = () => {
  const [data, setData] = useState({ items: [], total: 0, page: 1, pages: 1 });
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page, page_size: 25 };
      if (q.trim()) params.q = q.trim();
      const res = await api.get('/admin/products', { params });
      setData(res.data);
    } catch (err) {
      toast.error(err?.response?.data?.detail || 'Failed to load products');
    } finally {
      setLoading(false);
    }
  }, [q, page]);

  useEffect(() => { load(); }, [load]);

  const onSaved = () => { load(); };

  const onDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await api.delete(`/admin/products/${deleting.id}`);
      toast.success(`Deleted "${deleting.title}"`);
      setDeleting(null);
      load();
    } catch (err) {
      toast.error(err?.response?.data?.detail || 'Delete failed');
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <>
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 mb-6">
        <div>
          <h2 className="font-heading text-2xl font-bold text-ink-900">Products</h2>
          <p className="text-sm text-ink-500 mt-0.5">{data.total} total · Page {data.page} of {data.pages}</p>
        </div>
        <div className="flex items-center gap-2">
          <form
            onSubmit={(e) => { e.preventDefault(); setPage(1); load(); }}
            className="relative"
          >
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-400" strokeWidth={1.75} />
            <input
              data-testid={ADMIN.searchInput}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search title, SKU, brand…"
              className="h-10 pl-9 pr-3 w-72 text-sm bg-white border border-ink-300 rounded-md focus:outline-none focus:ring-2 focus:ring-brand/20 focus:border-brand"
            />
          </form>
          <button
            data-testid={ADMIN.newProductButton}
            onClick={() => { setEditing(null); setModalOpen(true); }}
            className="inline-flex items-center gap-1.5 h-10 px-4 text-sm font-semibold bg-brand hover:bg-brand-600 text-white rounded-md"
          >
            <Plus className="w-4 h-4" strokeWidth={2} />
            New product
          </button>
        </div>
      </div>

      <div className="bg-white border border-ink-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table data-testid={ADMIN.productsTable} className="w-full text-sm">
            <thead className="bg-ink-50 border-b border-ink-200 text-ink-500 text-left">
              <tr>
                <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider">Product</th>
                <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider">SKU</th>
                <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider">Category</th>
                <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider">Price</th>
                <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider">Stock</th>
                <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider">Status</th>
                <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {loading && data.items.length === 0 && (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={7} className="px-4 py-3">
                      <div className="skeleton h-8 w-full rounded" />
                    </td>
                  </tr>
                ))
              )}
              {!loading && data.items.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-ink-500">
                    No products match your search.
                  </td>
                </tr>
              )}
              {data.items.map((p) => {
                const onSale = !!p.sale_price && p.sale_price < p.price;
                const stockColor = p.stock_quantity <= 0 ? 'text-red-600' : p.stock_quantity < 10 ? 'text-amber-600' : 'text-emerald-600';
                return (
                  <tr key={p.id} data-testid={ADMIN.productRow} className="hover:bg-ink-50/60">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-md bg-ink-100 overflow-hidden flex-shrink-0">
                          {p.images?.[0] && (
                            <img src={p.images[0]} alt="" className="w-full h-full object-cover" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-ink-900 truncate max-w-xs">{p.title}</p>
                          <p className="text-xs text-ink-500 truncate max-w-xs">{p.brand || '—'}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-ink-700">{p.sku}</td>
                    <td className="px-4 py-3 capitalize">{p.category}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-baseline gap-1.5">
                        <span className={onSale ? 'text-red-600 font-semibold' : 'text-ink-900 font-semibold'}>
                          {formatPrice(onSale ? p.sale_price : p.price)}
                        </span>
                        {onSale && <span className="text-xs line-through text-ink-400">{formatPrice(p.price)}</span>}
                      </div>
                    </td>
                    <td className={`px-4 py-3 font-semibold ${stockColor}`}>{p.stock_quantity}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {p.featured && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-semibold bg-brand/10 text-brand rounded">
                            <Star className="w-3 h-3" strokeWidth={2} /> Featured
                          </span>
                        )}
                        {onSale && (
                          <span className="px-2 py-0.5 text-xs font-semibold bg-red-50 text-red-600 rounded">
                            Sale
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          data-testid={ADMIN.editButton}
                          onClick={() => { setEditing(p); setModalOpen(true); }}
                          className="p-2 text-ink-500 hover:text-brand hover:bg-brand/10 rounded-md transition-colors"
                          aria-label={`Edit ${p.title}`}
                        >
                          <Pencil className="w-4 h-4" strokeWidth={1.75} />
                        </button>
                        <button
                          data-testid={ADMIN.deleteButton}
                          onClick={() => setDeleting(p)}
                          className="p-2 text-ink-500 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors"
                          aria-label={`Delete ${p.title}`}
                        >
                          <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {data.pages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-ink-200 bg-ink-50">
            <p className="text-xs text-ink-500">Page {data.page} of {data.pages}</p>
            <div className="inline-flex items-center gap-2">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={data.page <= 1}
                className="inline-flex items-center gap-1 h-9 px-3 text-sm font-medium border border-ink-300 rounded-md hover:border-brand hover:text-brand disabled:opacity-40 disabled:cursor-not-allowed bg-white"
              >
                <ChevronLeft className="w-4 h-4" strokeWidth={1.75} /> Prev
              </button>
              <button
                onClick={() => setPage((p) => Math.min(data.pages, p + 1))}
                disabled={data.page >= data.pages}
                className="inline-flex items-center gap-1 h-9 px-3 text-sm font-medium border border-ink-300 rounded-md hover:border-brand hover:text-brand disabled:opacity-40 disabled:cursor-not-allowed bg-white"
              >
                Next <ChevronRight className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
          </div>
        )}
      </div>

      <ProductFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSaved={onSaved}
        editing={editing}
      />
      <DeleteConfirm
        open={!!deleting}
        product={deleting}
        onClose={() => setDeleting(null)}
        onConfirm={onDelete}
        busy={deleteBusy}
      />
    </>
  );
};

const Overview = ({ stats }) => (
  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
    <StatCard icon={Package} label="Total products" value={stats.products ?? '—'} />
    <StatCard icon={Users} label="Registered users" value={stats.users ?? '—'} />
    <StatCard icon={AlertTriangle} label="Out of stock" value={stats.out_of_stock ?? '—'} />
    <StatCard icon={Tag} label="On sale" value={stats.on_sale ?? '—'} />
  </div>
);

const AdminDashboard = () => {
  const [stats, setStats] = useState({});

  useEffect(() => {
    api.get('/admin/stats').then((r) => setStats(r.data)).catch(() => {});
  }, []);

  const navItems = [
    { to: '/admin', icon: LayoutDashboard, label: 'Overview', end: true },
    { to: '/admin/products', icon: ShoppingBag, label: 'Products' },
  ];

  return (
    <div data-testid={ADMIN.dashboard} className="bg-ink-50 min-h-[calc(100vh-4rem)]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 md:py-12">
        <div className="flex items-center justify-between mb-8">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-brand">Admin</p>
            <h1 className="mt-1 font-heading text-3xl md:text-4xl font-bold text-ink-900">Control panel</h1>
          </div>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-700 hover:text-brand"
          >
            <ArrowLeft className="w-4 h-4" strokeWidth={1.75} />
            Back to store
          </Link>
        </div>

        <div className="mb-8">
          <Overview stats={stats} />
        </div>

        <div className="bg-white border border-ink-200 rounded-xl p-1.5 inline-flex items-center gap-1 mb-6">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `inline-flex items-center gap-1.5 h-9 px-4 text-sm font-semibold rounded-md transition-colors ${
                  isActive ? 'bg-brand text-white' : 'text-ink-700 hover:text-brand'
                }`
              }
            >
              <item.icon className="w-4 h-4" strokeWidth={1.75} />
              {item.label}
            </NavLink>
          ))}
        </div>

        <Routes>
          <Route index element={<AdminOverviewBody stats={stats} />} />
          <Route path="products" element={<ProductsList />} />
          <Route path="*" element={<ProductsList />} />
        </Routes>
      </div>
    </div>
  );
};

const AdminOverviewBody = ({ stats }) => (
  <div className="bg-white border border-ink-200 rounded-xl p-8">
    <h2 className="font-heading text-2xl font-bold text-ink-900">Welcome back, admin.</h2>
    <p className="mt-2 text-ink-500 max-w-2xl">
      Manage your catalog from one place. Create, edit, and delete products — feature them on the homepage,
      adjust pricing, and monitor inventory. Orders and customer management arrive in Phase 2.
    </p>
    <div className="mt-6 flex flex-wrap gap-3">
      <Link
        to="/admin/products"
        className="inline-flex items-center gap-1.5 h-10 px-5 text-sm font-semibold bg-brand hover:bg-brand-600 text-white rounded-md"
      >
        <ShoppingBag className="w-4 h-4" strokeWidth={1.75} />
        Manage products ({stats.products ?? 0})
      </Link>
      <Link
        to="/shop"
        className="inline-flex items-center gap-1.5 h-10 px-5 text-sm font-semibold text-ink-700 border border-ink-300 rounded-md hover:border-brand hover:text-brand"
      >
        View storefront
      </Link>
    </div>
  </div>
);

export default AdminDashboard;
