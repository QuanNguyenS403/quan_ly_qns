import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useSearchParams, useNavigate, useOutletContext } from 'react-router-dom';
import { Plus, ExternalLink, Package, Layers, AlertTriangle, Edit3 } from 'lucide-react';
import { apiFetch, formatVND } from '../api';
import PageHeader from '../components/ui/PageHeader';
import SummaryCards from '../components/ui/SummaryCards';
import FilterBar from '../components/ui/FilterBar';
import DataTable from '../components/ui/DataTable';
import DetailDrawer from '../components/ui/DetailDrawer';
import { StatusBadge } from '../components/ui/StateBlocks';
import { getSourceLabel } from '../lib/labels';

export default function ProductsPage() {
  const { productId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, refreshTick, triggerRefresh, syncBrief } = useOutletContext();

  const [products, setProducts] = useState([]);
  const [collections, setCollections] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 25, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);

  const q = searchParams.get('q') || '';
  const collection = searchParams.get('collection') || '';
  const source = searchParams.get('source') || '';
  const stockState = searchParams.get('stockState') || '';
  const sortBy = searchParams.get('sortBy') || 'price';
  const sortDir = searchParams.get('sortDir') || 'desc';
  const page = Number(searchParams.get('page')) || 1;
  const pageSize = Number(searchParams.get('pageSize')) || 25;

  const updateParam = useCallback(
    (patch) => {
      const next = new URLSearchParams(searchParams);
      for (const [k, v] of Object.entries(patch)) {
        if (v === '' || v === null || v === undefined) next.delete(k);
        else next.set(k, String(v));
      }
      if (!('page' in patch)) next.set('page', '1');
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
        sortBy,
        sortDir,
        ...(q ? { q } : {}),
        ...(collection ? { collection } : {}),
        ...(source ? { source } : {}),
        ...(stockState ? { stockState } : {}),
      });
      const data = await apiFetch(`/api/products?${qs.toString()}`);
      setProducts(data.products || []);
      setCollections(data.collections || []);
      setPagination(data.pagination || { page: 1, pageSize, total: (data.products || []).length, totalPages: 1 });
    } catch (err) {
      setError(err.message || 'Không thể tải danh sách sản phẩm');
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, sortBy, sortDir, q, collection, source, stockState]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts, refreshTick]);

  useEffect(() => {
    if (!productId) {
      setEditing((prev) => (prev?._isNew ? prev : null));
      return;
    }
    const found = products.find((p) => p.id === productId);
    if (found) {
      setEditing({ ...found, _isNew: false });
    }
  }, [productId, products]);

  async function handleSave(e) {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      if (editing._isNew) {
        await apiFetch('/api/products', { method: 'POST', body: JSON.stringify(editing) });
      } else {
        await apiFetch(`/api/products/${encodeURIComponent(editing.id)}`, {
          method: 'PUT',
          body: JSON.stringify(editing),
        });
      }
      setEditing(null);
      triggerRefresh();
      navigate({ pathname: '/san-pham', search: searchParams.toString() });
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  }

  const stats = useMemo(() => {
    const totalStock = products.reduce((s, p) => s + (Number(p.total_stock) || 0), 0);
    const needDetails = products.filter((p) => p.source === 'website' && (!p.price || p.price <= 0)).length;
    return { total: pagination.total, totalStock, needDetails };
  }, [products, pagination.total]);

  const canEdit = user?.role !== 'viewer';

  const columns = useMemo(
    () => [
      {
        key: 'name',
        label: 'Sản phẩm',
        sortable: true,
        alwaysVisible: true,
        render: (p) => (
          <div>
            <div className="font-semibold text-white">{p.name}</div>
            <div className="text-xs text-slate-400">{p.collection || 'QuanNguyen·S'}</div>
            {p.source === 'website' && (!p.price || p.price <= 0) && (
              <span className="inline-block mt-1 px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 text-xs">
                Cần bổ sung chi tiết
              </span>
            )}
          </div>
        ),
      },
      {
        key: 'price',
        label: 'Giá bán',
        sortable: true,
        render: (p) => (
          <span className="font-semibold text-amber-300">
            {p.price > 0 ? formatVND(p.price) : 'Chưa cập nhật'}
          </span>
        ),
      },
      {
        key: 'color_pattern',
        label: 'Màu & Size',
        render: (p) => (
          <div className="text-slate-200">
            <div>{p.color_pattern || '—'}</div>
            <div className="text-xs text-slate-400">Size: {p.sizes || 'S, M'}</div>
          </div>
        ),
      },
      {
        key: 'total_stock',
        label: 'Tồn kho',
        sortable: true,
        render: (p) => (
          <div>
            <span className={`font-semibold ${p.total_stock > 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
              {p.total_stock || 0} bộ
            </span>
            {(p.variants || []).length > 0 ? (
              <div className="text-xs text-slate-400">
                {p.variants.map((v) => `${v.color} (${v.size}): ${v.stock}`).join(' · ')}
              </div>
            ) : (
              p.stock_detail && <div className="text-xs text-slate-400 max-w-xs truncate">{p.stock_detail}</div>
            )}
          </div>
        ),
      },
      {
        key: 'gross_profit',
        label: 'Đã bán & Lãi gộp',
        render: (p) => (
          <div className="text-xs">
            <div className="text-white">Đã bán: <strong>{p.sold_qty || 0}</strong> bộ</div>
            <div className="text-slate-400">
              Giá vốn: {p.unit_cost > 0 ? formatVND(p.unit_cost) : '—'}
            </div>
            {p.gross_profit != null && (
              <div className="text-emerald-300 font-semibold">Lãi gộp: {formatVND(p.gross_profit)}/bộ</div>
            )}
          </div>
        ),
        exportValue: (p) => p.gross_profit ?? '',
      },
      {
        key: 'fabric',
        label: 'Chất liệu & Ngũ hành',
        render: (p) => (
          <div className="max-w-xs">
            <div className="text-slate-200 truncate">{p.fabric || '—'}</div>
            {p.feng_shui && <div className="text-xs text-amber-200 truncate">{p.feng_shui}</div>}
          </div>
        ),
      },
      {
        key: 'source',
        label: 'Nguồn',
        render: (p) => <StatusBadge code={p.source} label={getSourceLabel(p.source)} />,
        exportValue: (p) => getSourceLabel(p.source),
      },
      {
        key: 'actions',
        label: 'Thao tác',
        alwaysVisible: true,
        noExport: true,
        tdClass: 'text-right',
        render: (p) => (
          <div className="inline-flex items-center gap-2">
            {p.website_url && (
              <a
                href={p.website_url}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-amber-300"
                title="Mở trên website"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                navigate({ pathname: `/san-pham/${encodeURIComponent(p.id)}`, search: searchParams.toString() });
              }}
              className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-100 inline-flex items-center gap-1 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" /> Chi tiết
            </button>
          </div>
        ),
      },
    ],
    [navigate, searchParams]
  );

  return (
    <div className="space-y-5">
      <PageHeader
        groupLabel="Sản phẩm và kho"
        title="Sản phẩm"
        description="Danh mục bộ pyjama, giá bán, màu, size (chuẩn 50 bộ/size · 100 bộ/mẫu), chất liệu và ngũ hành."
        lastUpdatedAt={syncBrief?.lastSyncedAt}
        dataSource="sheet"
        actions={
          canEdit && (
            <button
              type="button"
              onClick={() =>
                setEditing({
                  _isNew: true,
                  id: '',
                  name: '',
                  subtitle: '',
                  collection: 'Thu Đông 2026',
                  price: 0,
                  color_pattern: '',
                  sizes: 'S, M',
                  stock_detail: 'Size S: 50 | Size M: 50',
                  total_stock: 100,
                  fabric: '',
                  gsm_standard: '',
                  feng_shui: '',
                  website_url: 'https://quannguyens.com/san-pham/',
                  status: 'active',
                })
              }
              className="px-4 py-2.5 min-h-[44px] sm:min-h-0 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Thêm sản phẩm
            </button>
          )
        }
      />

      <SummaryCards
        columns={3}
        cards={[
          { label: 'Tổng mẫu sản phẩm', value: stats.total, icon: Package },
          { label: 'Tổng tồn kho trên trang', value: `${stats.totalStock} bộ`, icon: Layers },
          { label: 'Mẫu cần bổ sung chi tiết', value: stats.needDetails, icon: AlertTriangle },
        ]}
      />

      <FilterBar
        searchValue={q}
        onSearchChange={(val) => updateParam({ q: val })}
        searchPlaceholder="Tìm theo tên bộ pyjama, mã sản phẩm, chất liệu..."
        filters={[
          {
            key: 'collection',
            label: 'Bộ sưu tập',
            allLabel: 'Tất cả bộ sưu tập',
            value: collection,
            onChange: (val) => updateParam({ collection: val }),
            options: collections.map((c) => ({ value: c, label: c })),
          },
          {
            key: 'source',
            label: 'Nguồn dữ liệu',
            allLabel: 'Tất cả nguồn',
            value: source,
            onChange: (val) => updateParam({ source: val }),
            options: [
              { value: 'sheet', label: 'Google Sheet' },
              { value: 'website', label: 'Website' },
              { value: 'manual', label: 'Nhập tay' },
            ],
          },
          {
            key: 'stockState',
            label: 'Tồn kho',
            allLabel: 'Tất cả tồn kho',
            value: stockState,
            onChange: (val) => updateParam({ stockState: val }),
            options: [
              { value: 'low', label: 'Tồn thấp' },
              { value: 'out', label: 'Hết hàng' },
            ],
          },
        ]}
        sortOptions={[
          { value: 'price:desc', label: 'Giá cao → thấp' },
          { value: 'price:asc', label: 'Giá thấp → cao' },
          { value: 'total_stock:desc', label: 'Tồn kho nhiều → ít' },
          { value: 'name:asc', label: 'Tên A → Z' },
        ]}
        sortValue={`${sortBy}:${sortDir}`}
        onSortChange={(val) => {
          const [sb, sd] = val.split(':');
          updateParam({ sortBy: sb, sortDir: sd });
        }}
        hasActiveFilters={Boolean(q || collection || source || stockState)}
        onReset={() => setSearchParams(new URLSearchParams(), { replace: true })}
      />

      <DataTable
        tableId="products"
        columns={columns}
        rows={products}
        rowKey={(p) => p.id}
        loading={loading}
        error={error}
        onRetry={loadProducts}
        pagination={pagination}
        onPageChange={(nextPage) => updateParam({ page: nextPage })}
        onPageSizeChange={(nextSize) => updateParam({ pageSize: nextSize, page: 1 })}
        sortBy={sortBy}
        sortDir={sortDir}
        onSortChange={(sb, sd) => updateParam({ sortBy: sb, sortDir: sd })}
        onRowClick={(p) =>
          navigate({ pathname: `/san-pham/${encodeURIComponent(p.id)}`, search: searchParams.toString() })
        }
        exportFileName="san-pham-qns"
        emptyTitle="Chưa có sản phẩm phù hợp"
        emptyDescription="Thử điều chỉnh bộ lọc hoặc đồng bộ lại từ Google Sheet và Website."
      />

      <DetailDrawer
        open={Boolean(editing)}
        onClose={() => {
          setEditing(null);
          if (productId) navigate({ pathname: '/san-pham', search: searchParams.toString() });
        }}
        subtitle={editing?._isNew ? 'Tạo mới' : editing?.id}
        title={editing?._isNew ? 'Thêm sản phẩm mới' : editing?.name || ''}
      >
        {editing && (
          <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="prod-id">Mã sản phẩm</label>
              <input
                id="prod-id"
                required
                disabled={!editing._isNew || !canEdit}
                value={editing.id}
                onChange={(e) => setEditing({ ...editing, id: e.target.value, slug: e.target.value })}
                className="qns-input w-full px-3 py-2 disabled:opacity-50"
              />
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="prod-name">Tên bộ Pyjama</label>
              <input
                id="prod-name"
                required
                disabled={!canEdit}
                value={editing.name}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                className="qns-input w-full px-3 py-2"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="text-slate-300 block mb-1.5" htmlFor="prod-sub">Phụ đề / Phong cách</label>
              <input
                id="prod-sub"
                disabled={!canEdit}
                value={editing.subtitle || ''}
                onChange={(e) => setEditing({ ...editing, subtitle: e.target.value })}
                className="qns-input w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="prod-price">Giá bán (VNĐ)</label>
              <input
                id="prod-price"
                type="number"
                disabled={!canEdit}
                value={editing.price || 0}
                onChange={(e) => setEditing({ ...editing, price: Number(e.target.value) })}
                className="qns-input w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="prod-stock">Tổng tồn kho (bộ)</label>
              <input
                id="prod-stock"
                type="number"
                disabled={!canEdit}
                value={editing.total_stock || 0}
                onChange={(e) => setEditing({ ...editing, total_stock: Number(e.target.value) })}
                className="qns-input w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="prod-color">Màu sắc & Hoạ tiết</label>
              <input
                id="prod-color"
                disabled={!canEdit}
                value={editing.color_pattern || ''}
                onChange={(e) => setEditing({ ...editing, color_pattern: e.target.value })}
                className="qns-input w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="prod-sizes">Kích cỡ khả dụng</label>
              <input
                id="prod-sizes"
                disabled={!canEdit}
                value={editing.sizes || ''}
                onChange={(e) => setEditing({ ...editing, sizes: e.target.value })}
                className="qns-input w-full px-3 py-2"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="text-slate-300 block mb-1.5" htmlFor="prod-stock-detail">Tồn kho chi tiết theo màu & size</label>
              <input
                id="prod-stock-detail"
                disabled={!canEdit}
                value={editing.stock_detail || ''}
                onChange={(e) => setEditing({ ...editing, stock_detail: e.target.value })}
                className="qns-input w-full px-3 py-2"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="text-slate-300 block mb-1.5" htmlFor="prod-fabric">Chất liệu vải</label>
              <input
                id="prod-fabric"
                disabled={!canEdit}
                value={editing.fabric || ''}
                onChange={(e) => setEditing({ ...editing, fabric: e.target.value })}
                className="qns-input w-full px-3 py-2"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="text-slate-300 block mb-1.5" htmlFor="prod-fs">Bản mệnh Ngũ Hành</label>
              <input
                id="prod-fs"
                disabled={!canEdit}
                value={editing.feng_shui || ''}
                onChange={(e) => setEditing({ ...editing, feng_shui: e.target.value })}
                className="qns-input w-full px-3 py-2"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="text-slate-300 block mb-1.5" htmlFor="prod-url">Liên kết Website</label>
              <input
                id="prod-url"
                disabled={!canEdit}
                value={editing.website_url || ''}
                onChange={(e) => setEditing({ ...editing, website_url: e.target.value })}
                className="qns-input w-full px-3 py-2"
              />
            </div>

            <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-white/10">
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  if (productId) navigate({ pathname: '/san-pham', search: searchParams.toString() });
                }}
                className="px-4 py-2.5 min-h-[44px] sm:min-h-0 rounded-xl bg-white/5 text-slate-200 cursor-pointer"
              >
                Đóng
              </button>
              {canEdit && (
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2.5 min-h-[44px] sm:min-h-0 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold cursor-pointer"
                >
                  {saving ? 'Đang lưu...' : 'Lưu sản phẩm'}
                </button>
              )}
            </div>
          </form>
        )}
      </DetailDrawer>
    </div>
  );
}
