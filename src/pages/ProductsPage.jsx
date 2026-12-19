import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useSearchParams, useNavigate, useOutletContext } from 'react-router-dom';
import { Plus, ExternalLink, Package, Layers, AlertTriangle, Edit3 } from 'lucide-react';
import { apiFetch, formatVND, formatDateTimeVN } from '../api';
import PageHeader from '../components/ui/PageHeader';
import SummaryCards from '../components/ui/SummaryCards';
import FilterBar from '../components/ui/FilterBar';
import DataTable from '../components/ui/DataTable';
import DetailDrawer from '../components/ui/DetailDrawer';
import { StatusBadge } from '../components/ui/StateBlocks';
import { getSourceLabel, getStockStateLabel } from '../lib/labels';

export default function ProductsPage() {
  const { productId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, refreshTick, triggerRefresh, syncBrief } = useOutletContext();

  const view = searchParams.get('view') === 'inventory' ? 'inventory' : 'catalog';
  const q = searchParams.get('q') || '';
  const collection = searchParams.get('collection') || '';
  const source = searchParams.get('source') || '';
  const stockState = searchParams.get('stockState') || '';
  const sortBy = searchParams.get('sortBy') || 'price';
  const sortDir = searchParams.get('sortDir') || 'desc';
  const page = Number(searchParams.get('page')) || 1;
  const pageSize = Number(searchParams.get('pageSize')) || 25;

  const [products, setProducts] = useState([]);
  const [skus, setSkus] = useState([]);
  const [collections, setCollections] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 25, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [editing, setEditing] = useState(null);
  const [editingSku, setEditingSku] = useState(null);
  const [saving, setSaving] = useState(false);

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

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (view === 'inventory') {
        const qs = new URLSearchParams({
          ...(q ? { q } : {}),
          ...(stockState ? { stockState } : {}),
        });
        const res = await apiFetch(`/api/inventory/skus?${qs.toString()}`);
        setSkus(res.skus || []);
      } else {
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
      }
    } catch (err) {
      setError(err.message || 'Không thể tải dữ liệu sản phẩm / kho');
    } finally {
      setLoading(false);
    }
  }, [view, page, pageSize, sortBy, sortDir, q, collection, source, stockState]);

  useEffect(() => {
    loadData();
  }, [loadData, refreshTick]);

  useEffect(() => {
    if (!productId) {
      setEditing((prev) => (prev?._isNew ? prev : null));
      return;
    }
    const found = products.find((p) => p.id === productId);
    if (found) {
      setEditing({ ...found, _isNew: false });
    } else {
      apiFetch(`/api/products/${encodeURIComponent(productId)}`)
        .then((res) => {
          if (res.product) setEditing({ ...res.product, _isNew: false });
        })
        .catch(() => {});
    }
  }, [productId, products]);

  async function handleSaveProduct(e) {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      if (editing._isNew) {
        await apiFetch('/api/products', { method: 'POST', body: JSON.stringify(editing) });
      } else {
        await apiFetch(`/api/products/${encodeURIComponent(editing.id)}`, {
          method: 'PUT',
          body: JSON.stringify({ ...editing, expectedVersion: editing.version }),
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

  async function handleSaveSku(e) {
    e.preventDefault();
    if (!editingSku || editingSku.is_virtual) return;
    setSaving(true);
    try {
      await apiFetch(`/api/inventory/skus/${editingSku.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          stock: Number(editingSku.stock),
          reserved_stock: Number(editingSku.reserved_stock) || 0,
          stock_verified: 1,
          expectedVersion: editingSku.version,
        }),
      });
      setEditingSku(null);
      loadData();
      triggerRefresh();
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  }

  const canEdit = user?.role !== 'viewer';

  const stats = useMemo(() => {
    if (view === 'inventory') {
      const totalAvail = skus.filter((s) => s.stock_state !== 'unknown').reduce((sum, s) => sum + (Number(s.available_stock) || 0), 0);
      const unknownCount = skus.filter((s) => s.stock_state === 'unknown').length;
      const warnCount = skus.filter((s) => ['low', 'out', 'negative'].includes(s.stock_state)).length;
      return { total: skus.length, totalAvail, unknownCount, warnCount };
    }
    const verifiedStock = products.filter((p) => p.stock_state !== 'unknown').reduce((s, p) => s + (Number(p.total_stock) || 0), 0);
    const needDetails = products.filter((p) => p.stock_state === 'unknown' || !p.price || p.price <= 0).length;
    return { total: pagination.total, totalStock: verifiedStock, needDetails };
  }, [view, skus, products, pagination.total]);

  const catalogColumns = useMemo(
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
            {(p.stock_state === 'unknown' || !p.price || p.price <= 0) && (
              <span className="inline-block mt-1 px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[11px]">
                Thiếu dữ liệu / Cần xác minh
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
        key: 'total_stock',
        label: 'Tồn ghi nhận theo SKU',
        sortable: true,
        render: (p) => (
          <div className="space-y-1">
            {p.stock_state === 'unknown' ? (
              <StatusBadge code="unknown" label="Chưa xác minh tồn" />
            ) : (
              <>
                <StatusBadge code={p.stock_state} label={`${p.total_stock || 0} bộ · ${getStockStateLabel(p.stock_state)}`} />
                {(p.variants || []).length > 0 && (
                  <div className="text-xs text-slate-400">
                    {p.variants.map((v) => `${v.color} (${v.size}): ${v.available_stock}`).join(' · ')}
                  </div>
                )}
              </>
            )}
          </div>
        ),
        exportValue: (p) => (p.stock_state === 'unknown' ? 'Chưa xác minh' : p.total_stock),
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
        tdClass: 'text-right sticky right-0 bg-[#12151c]',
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

  const skuColumns = useMemo(
    () => [
      {
        key: 'product_name',
        label: 'Sản phẩm',
        alwaysVisible: true,
        render: (s) => (
          <div>
            <div className="font-semibold text-white">{s.product_name}</div>
            <div className="text-xs text-slate-400">{s.collection || 'QuanNguyen·S'}</div>
          </div>
        ),
      },
      { key: 'color', label: 'Màu sắc' },
      { key: 'size', label: 'Size', render: (s) => <span className="font-mono font-semibold text-amber-300">{s.size}</span> },
      {
        key: 'available_stock',
        label: 'Tồn có thể bán',
        render: (s) =>
          s.stock_state === 'unknown' ? (
            <span className="text-slate-400">Chưa xác minh</span>
          ) : (
            <div className="text-xs">
              <strong className="text-white text-sm">{s.available_stock} bộ</strong>
              <div className="text-slate-400">Thực: {s.stock} · Giữ: {s.reserved_stock || 0}</div>
            </div>
          ),
      },
      {
        key: 'stock_state',
        label: 'Trạng thái kho',
        render: (s) => <StatusBadge code={s.stock_state} label={getStockStateLabel(s.stock_state)} />,
        exportValue: (s) => getStockStateLabel(s.stock_state),
      },
      {
        key: 'updated_at',
        label: 'Cập nhật',
        render: (s) => <span className="text-slate-400">{s.updated_at ? formatDateTimeVN(s.updated_at) : '—'}</span>,
      },
      {
        key: 'actions',
        label: 'Kiểm tồn',
        alwaysVisible: true,
        noExport: true,
        tdClass: 'text-right',
        render: (s) =>
          s.is_virtual ? (
            <button
              type="button"
              onClick={() => navigate(`/san-pham/${encodeURIComponent(s.product_id)}`)}
              className="px-3 py-1.5 rounded-lg bg-amber-500/15 text-amber-300 text-xs font-medium cursor-pointer"
            >
              Bổ sung mẫu
            </button>
          ) : canEdit ? (
            <button
              type="button"
              onClick={() => setEditingSku({ ...s })}
              className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-100 text-xs inline-flex items-center gap-1 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" /> Cập nhật tồn
            </button>
          ) : null,
      },
    ],
    [canEdit, navigate]
  );

  return (
    <div className="space-y-5">
      <PageHeader
        groupLabel="Sản phẩm và kho"
        title={view === 'inventory' ? 'Tồn kho theo SKU' : 'Danh mục sản phẩm'}
        description="Phân biệt rõ thiếu dữ liệu, hết hàng (0), sắp hết (1–4) và đủ hàng (>= 5); tồn mẫu tự tổng hợp từ các SKU."
        lastUpdatedAt={syncBrief?.lastSyncedAt}
        dataSource="sheet"
        actions={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => updateParam({ view: '' })}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                view === 'catalog' ? 'bg-amber-400 text-slate-950' : 'bg-[#12151c] text-slate-200 border border-white/10'
              }`}
            >
              Danh mục mẫu
            </button>
            <button
              type="button"
              onClick={() => updateParam({ view: 'inventory' })}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                view === 'inventory' ? 'bg-amber-400 text-slate-950' : 'bg-[#12151c] text-slate-200 border border-white/10'
              }`}
            >
              Tồn theo SKU
            </button>
            {canEdit && view === 'catalog' && (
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
                    stock_detail: '',
                    total_stock: 0,
                    fabric: '',
                    gsm_standard: '',
                    feng_shui: '',
                    website_url: 'https://quannguyens.com/san-pham/',
                    status: 'active',
                  })
                }
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Thêm mẫu
              </button>
            )}
          </div>
        }
      />

      {view === 'inventory' ? (
        <SummaryCards
          columns={3}
          cards={[
            { label: 'Tổng dòng SKU / mẫu', value: stats.total, icon: Layers },
            { label: 'Tồn khả dụng đã xác minh', value: `${stats.totalAvail} bộ`, icon: Package },
            { label: 'Cần kiểm tra / Thiếu dữ liệu', value: `${stats.warnCount} cảnh báo · ${stats.unknownCount} chưa xác minh`, icon: AlertTriangle },
          ]}
        />
      ) : (
        <SummaryCards
          columns={3}
          cards={[
            { label: 'Tổng mẫu sản phẩm', value: stats.total, icon: Package },
            { label: 'Tổng tồn ghi nhận đã xác minh', value: `${stats.totalStock} bộ`, icon: Layers },
            { label: 'Mẫu thiếu dữ liệu / chưa xác minh', value: stats.needDetails, icon: AlertTriangle },
          ]}
        />
      )}

      <FilterBar
        searchValue={q}
        onSearchChange={(val) => updateParam({ q: val })}
        searchPlaceholder={view === 'inventory' ? 'Tìm nhanh SKU (vd: Feliz đỏ M)...' : 'Tìm theo tên bộ pyjama, mã, chất liệu...'}
        filters={[
          ...(view === 'catalog'
            ? [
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
                  label: 'Nguồn',
                  allLabel: 'Tất cả nguồn',
                  value: source,
                  onChange: (val) => updateParam({ source: val }),
                  options: [
                    { value: 'sheet', label: 'Google Sheet' },
                    { value: 'website', label: 'Website' },
                    { value: 'manual', label: 'Nhập tay' },
                  ],
                },
              ]
            : []),
          {
            key: 'stockState',
            label: 'Trạng thái tồn',
            allLabel: 'Tất cả trạng thái tồn',
            value: stockState,
            onChange: (val) => updateParam({ stockState: val }),
            options: [
              { value: 'unknown', label: 'Chưa xác minh (thiếu dữ liệu)' },
              { value: 'negative', label: 'Tồn âm' },
              { value: 'out', label: 'Hết hàng (0)' },
              { value: 'low', label: 'Sắp hết / Cảnh báo (< 5)' },
              { value: 'ok', label: 'Đủ hàng (>= 5)' },
            ],
          },
        ]}
        hasActiveFilters={Boolean(q || collection || source || stockState)}
        onReset={() => setSearchParams(view === 'inventory' ? new URLSearchParams({ view: 'inventory' }) : new URLSearchParams(), { replace: true })}
      />

      {view === 'inventory' ? (
        <DataTable
          tableId="inventory-skus"
          columns={skuColumns}
          rows={skus}
          rowKey={(s) => s.id}
          loading={loading}
          error={error}
          onRetry={loadData}
          canExport={canEdit}
          exportFileName="ton-kho-sku-qns"
          emptyTitle="Không có SKU phù hợp"
          emptyDescription="Thử bỏ bộ lọc hoặc chuyển sang Danh mục mẫu để bổ sung sản phẩm từ Website."
        />
      ) : (
        <DataTable
          tableId="products"
          columns={catalogColumns}
          rows={products}
          rowKey={(p) => p.id}
          loading={loading}
          error={error}
          onRetry={loadData}
          pagination={pagination}
          onPageChange={(nextPage) => updateParam({ page: nextPage })}
          onPageSizeChange={(nextSize) => updateParam({ pageSize: nextSize, page: 1 })}
          sortBy={sortBy}
          sortDir={sortDir}
          onSortChange={(sb, sd) => updateParam({ sortBy: sb, sortDir: sd })}
          onRowClick={(p) =>
            navigate({ pathname: `/san-pham/${encodeURIComponent(p.id)}`, search: searchParams.toString() })
          }
          canExport={canEdit}
          exportFileName="san-pham-qns"
          emptyTitle="Chưa có sản phẩm phù hợp"
          emptyDescription="Thử điều chỉnh bộ lọc hoặc đồng bộ lại từ Google Sheet và Website."
        />
      )}

      {/* Drawer Sửa SKU */}
      <DetailDrawer
        open={Boolean(editingSku)}
        onClose={() => setEditingSku(null)}
        subtitle={`SKU #${editingSku?.id || ''}`}
        title={editingSku ? `${editingSku.product_name} · ${editingSku.color} (Size ${editingSku.size})` : ''}
      >
        {editingSku && (
          <form onSubmit={handleSaveSku} className="space-y-4 text-xs">
            <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 text-slate-300">
              Cập nhật tồn tại đây sẽ tự động tính lại tổng tồn của mẫu <strong className="text-white">{editingSku.product_name}</strong> (một nguồn sự thật).
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="sku-stock">Tồn thực tế (bộ)</label>
              <input
                id="sku-stock"
                type="number"
                value={editingSku.stock}
                onChange={(e) => setEditingSku({ ...editingSku, stock: Number(e.target.value) })}
                className="qns-input w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="sku-res">Đang tạm giữ cho đơn chờ (bộ)</label>
              <input
                id="sku-res"
                type="number"
                min={0}
                value={editingSku.reserved_stock || 0}
                onChange={(e) => setEditingSku({ ...editingSku, reserved_stock: Number(e.target.value) || 0 })}
                className="qns-input w-full px-3 py-2"
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
              <button type="button" onClick={() => setEditingSku(null)} className="px-4 py-2 rounded-xl bg-white/5 text-slate-200 cursor-pointer">
                Đóng
              </button>
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold cursor-pointer">
                {saving ? 'Đang lưu...' : 'Lưu tồn SKU'}
              </button>
            </div>
          </form>
        )}
      </DetailDrawer>

      {/* Drawer Chi tiết / Sửa Sản phẩm */}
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
          <form onSubmit={handleSaveProduct} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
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

            {(editing.variants || []).length > 0 ? (
              <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10">
                <div className="text-slate-400">Tổng tồn tổng hợp từ {(editing.variants || []).length} SKU</div>
                <div className="text-sm font-bold text-amber-300 mt-0.5">{editing.total_stock || 0} bộ</div>
                <button
                  type="button"
                  onClick={() => {
                    setEditing(null);
                    navigate(`/san-pham?view=inventory&q=${encodeURIComponent(editing.name)}`);
                  }}
                  className="text-[11px] text-amber-300 hover:underline mt-1 cursor-pointer"
                >
                  Chỉnh tồn từng màu/size tại Tồn theo SKU →
                </button>
              </div>
            ) : (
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
            )}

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
