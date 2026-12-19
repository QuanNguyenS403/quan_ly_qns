import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import { Camera, ExternalLink, MapPin, UserCheck, CalendarCheck2 } from 'lucide-react';
import { apiFetch, formatDateVN, formatVND } from '../api';
import PageHeader from '../components/ui/PageHeader';
import FilterBar from '../components/ui/FilterBar';
import DataTable from '../components/ui/DataTable';
import DetailDrawer from '../components/ui/DetailDrawer';
import { StatusBadge } from '../components/ui/StateBlocks';

const TABS = [
  { key: 'studios', label: 'Địa điểm / Studio', icon: MapPin },
  { key: 'models', label: 'Người mẫu', icon: UserCheck },
  { key: 'shoots', label: 'Buổi chụp', icon: CalendarCheck2 },
];

export default function LookbookStudioPage() {
  const { user, refreshTick, syncBrief } = useOutletContext();
  const [searchParams, setSearchParams] = useSearchParams();

  const tab = searchParams.get('tab') || 'studios';
  const q = searchParams.get('q') || '';
  const area = searchParams.get('area') || '';
  const visited = searchParams.get('visited') || '';
  const maxPrice = searchParams.get('maxPrice') || '';
  const sortPrice = searchParams.get('sortPrice') || '';

  const [models, setModels] = useState([]);
  const [studios, setStudios] = useState([]);
  const [areas, setAreas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [editingStudio, setEditingStudio] = useState(null);
  const [editingModel, setEditingModel] = useState(null);
  const [saving, setSaving] = useState(false);

  const canEdit = user?.role !== 'viewer';

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({
        ...(q ? { q } : {}),
        ...(area ? { area } : {}),
        ...(visited ? { visited } : {}),
        ...(maxPrice ? { maxPrice } : {}),
      });
      const [mRes, sRes] = await Promise.all([
        apiFetch('/api/lookbook/models'),
        apiFetch(`/api/studios?${qs.toString()}`),
      ]);
      setModels(mRes.models || []);
      setStudios(sRes.studios || []);
      setAreas(sRes.areas || []);
    } catch (err) {
      setError(err.message || 'Không thể tải dữ liệu lookbook');
    } finally {
      setLoading(false);
    }
  }, [q, area, visited, maxPrice]);

  useEffect(() => {
    load();
  }, [load, refreshTick]);

  function updateParam(updates) {
    const next = new URLSearchParams(searchParams);
    Object.entries(updates).forEach(([k, v]) => {
      if (v === '' || v == null) next.delete(k);
      else next.set(k, String(v));
    });
    setSearchParams(next, { replace: true });
  }

  async function handleSaveStudio(e) {
    e.preventDefault();
    if (!editingStudio) return;
    setSaving(true);
    try {
      await apiFetch(`/api/studios/${editingStudio.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          visited: editingStudio.visited ? 1 : 0,
          visited_date: editingStudio.visited_date,
          feedback: editingStudio.feedback,
        }),
      });
      setEditingStudio(null);
      load();
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveModel(e) {
    e.preventDefault();
    if (!editingModel) return;
    setSaving(true);
    try {
      await apiFetch(`/api/lookbook/models/${editingModel.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          manager_name: editingModel.manager_name,
          contact: editingModel.contact,
          cost_text: editingModel.cost_text,
          drive_url: editingModel.drive_url,
          notes: editingModel.notes,
        }),
      });
      setEditingModel(null);
      load();
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  }

  const sortedStudios = useMemo(() => {
    const list = [...studios];
    if (sortPrice === 'hourly_asc') {
      list.sort((a, b) => (a.price_hourly || Number.MAX_SAFE_INTEGER) - (b.price_hourly || Number.MAX_SAFE_INTEGER));
    } else if (sortPrice === 'overnight_asc') {
      list.sort((a, b) => (a.price_overnight || Number.MAX_SAFE_INTEGER) - (b.price_overnight || Number.MAX_SAFE_INTEGER));
    }
    return list;
  }, [studios, sortPrice]);

  const shootRows = useMemo(() => {
    return studios.filter((s) => s.visited === 1 || s.visited_date || s.feedback);
  }, [studios]);

  const studioColumns = [
    {
      key: 'name',
      label: 'Địa điểm / Studio',
      defaultVisible: true,
      render: (s) => (
        <div>
          <div className="font-semibold text-white">{s.name}</div>
          <div className="text-[11px] text-slate-400 truncate max-w-[260px]">{s.address || 'Chưa cập nhật địa chỉ'}</div>
        </div>
      ),
    },
    { key: 'area', label: 'Khu vực', defaultVisible: true, render: (s) => s.area || '—' },
    {
      key: 'price_hourly',
      label: 'Giá theo giờ',
      defaultVisible: true,
      render: (s) => (
        <span className="tabular-nums text-amber-300 font-medium">
          {s.price_hourly > 0 ? formatVND(s.price_hourly) : '—'}
        </span>
      ),
    },
    {
      key: 'price_overnight',
      label: 'Giá theo đêm',
      defaultVisible: true,
      render: (s) => (
        <span className="tabular-nums text-sky-300 font-medium">
          {s.price_overnight > 0 ? formatVND(s.price_overnight) : '—'}
        </span>
      ),
    },
    {
      key: 'visited',
      label: 'Trạng thái',
      defaultVisible: true,
      render: (s) => <StatusBadge code={s.visited ? 'success' : 'pending'} label={s.visited ? 'Đã chụp' : 'Chưa đi'} />,
    },
    { key: 'phone', label: 'SĐT', defaultVisible: false, render: (s) => s.phone || '—' },
    { key: 'price_text', label: 'Ghi chú giá gốc', defaultVisible: false, render: (s) => s.price_text || '—' },
  ];

  const modelColumns = [
    {
      key: 'manager_name',
      label: 'Người mẫu / Booking',
      defaultVisible: true,
      render: (m) => <span className="font-semibold text-white">{m.manager_name}</span>,
    },
    { key: 'contact', label: 'Liên hệ', defaultVisible: true, render: (m) => m.contact || '—' },
    {
      key: 'cost_text',
      label: 'Chi phí dự kiến',
      defaultVisible: true,
      render: (m) => <span className="text-amber-300 font-medium">{m.cost_text || '—'}</span>,
    },
    {
      key: 'drive_url',
      label: 'Portfolio',
      defaultVisible: true,
      render: (m) =>
        m.drive_url ? (
          <a
            href={m.drive_url}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="text-sky-300 hover:underline inline-flex items-center gap-1"
          >
            Xem ảnh <ExternalLink className="w-3 h-3" />
          </a>
        ) : (
          '—'
        ),
    },
    { key: 'notes', label: 'Ghi chú', defaultVisible: true, render: (m) => m.notes || '—' },
  ];

  const shootColumns = [
    { key: 'name', label: 'Địa điểm chụp', defaultVisible: true, render: (s) => <span className="font-semibold text-white">{s.name}</span> },
    { key: 'visited_date', label: 'Ngày chụp', defaultVisible: true, render: (s) => (s.visited_date ? formatDateVN(s.visited_date) : '—') },
    { key: 'feedback', label: 'Đánh giá buổi chụp', defaultVisible: true, render: (s) => s.feedback || '—' },
    {
      key: 'visited',
      label: 'Trạng thái',
      defaultVisible: true,
      render: (s) => <StatusBadge code={s.visited ? 'success' : 'pending'} label={s.visited ? 'Đã chụp' : 'Dự kiến'} />,
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        groupLabel="Marketing"
        title="Lookbook & Studio"
        description="Chia gọn 3 mục: Địa điểm / Studio (tách giá giờ và giá đêm), Người mẫu và Nhật ký buổi chụp."
        lastUpdatedAt={syncBrief?.lastSyncedAt}
        dataSource="sheet"
        actions={
          <div className="flex items-center gap-2 text-xs">
            <span className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-slate-300">
              {studios.length} studio · {models.length} mẫu · {shootRows.length} buổi chụp
            </span>
          </div>
        }
      />

      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => updateParam({ tab: t.key })}
              className={`px-3.5 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 border cursor-pointer ${
                active
                  ? 'bg-amber-400/15 border-amber-400/40 text-amber-300'
                  : 'bg-[#12151c] border-white/10 text-slate-300 hover:border-white/25'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {tab === 'studios' && (
        <FilterBar
          searchValue={q}
          onSearchChange={(val) => updateParam({ q: val })}
          searchPlaceholder="Tìm tên studio, địa chỉ, phong cách ánh sáng..."
          filters={[
            {
              key: 'area',
              label: 'Khu vực',
              allLabel: 'Tất cả khu vực',
              value: area,
              onChange: (val) => updateParam({ area: val }),
              options: areas.map((a) => ({ value: a, label: a })),
            },
            {
              key: 'visited',
              label: 'Tình trạng',
              allLabel: 'Tất cả',
              value: visited,
              onChange: (val) => updateParam({ visited: val }),
              options: [
                { value: '1', label: 'Đã đi chụp' },
                { value: '0', label: 'Chưa đi chụp' },
              ],
            },
            {
              key: 'sortPrice',
              label: 'Sắp xếp giá',
              allLabel: 'Mặc định',
              value: sortPrice,
              onChange: (val) => updateParam({ sortPrice: val }),
              options: [
                { value: 'hourly_asc', label: 'Giá giờ thấp → cao' },
                { value: 'overnight_asc', label: 'Giá đêm thấp → cao' },
              ],
            },
          ]}
          hasActiveFilters={Boolean(q || area || visited || maxPrice || sortPrice)}
          onReset={() => updateParam({ q: '', area: '', visited: '', maxPrice: '', sortPrice: '' })}
        />
      )}

      {tab === 'studios' && (
        <DataTable
          tableId="lookbook-studios"
          columns={studioColumns}
          rows={sortedStudios}
          rowKey={(s) => s.id}
          loading={loading}
          error={error}
          onRetry={load}
          onRowClick={(s) => setEditingStudio({ ...s })}
          exportFileName="studio-lookbook"
          canExport={canEdit}
        />
      )}

      {tab === 'models' && (
        <DataTable
          tableId="lookbook-models"
          columns={modelColumns}
          rows={models}
          rowKey={(m) => m.id}
          loading={loading}
          error={error}
          onRetry={load}
          onRowClick={(m) => canEdit && setEditingModel({ ...m })}
          exportFileName="mau-lookbook"
          canExport={canEdit}
        />
      )}

      {tab === 'shoots' && (
        <DataTable
          tableId="lookbook-shoots"
          columns={shootColumns}
          rows={shootRows}
          rowKey={(s) => s.id}
          loading={loading}
          error={error}
          onRetry={load}
          onRowClick={(s) => setEditingStudio({ ...s })}
          exportFileName="buoi-chup-lookbook"
          canExport={canEdit}
        />
      )}

      <DetailDrawer
        open={Boolean(editingStudio)}
        onClose={() => setEditingStudio(null)}
        title={editingStudio?.name || ''}
        subtitle={editingStudio?.area || 'Chi tiết studio & buổi chụp'}
      >
        {editingStudio && (
          <form onSubmit={handleSaveStudio} className="space-y-4 text-xs">
            <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
              <div className="text-slate-300"><strong>Địa chỉ:</strong> {editingStudio.address || '—'}</div>
              <div className="text-slate-300"><strong>SĐT:</strong> {editingStudio.phone || '—'}</div>
              <div className="flex flex-wrap gap-4">
                <span className="text-amber-300">Giá giờ: {editingStudio.price_hourly > 0 ? formatVND(editingStudio.price_hourly) : '—'}</span>
                <span className="text-sky-300">Giá đêm: {editingStudio.price_overnight > 0 ? formatVND(editingStudio.price_overnight) : '—'}</span>
              </div>
              {editingStudio.price_text && <div className="text-slate-400">Ghi chú giá: {editingStudio.price_text}</div>}
              {editingStudio.description && <p className="text-slate-300 leading-relaxed pt-1">{editingStudio.description}</p>}
              <div className="flex gap-3 pt-1">
                {editingStudio.threads_url && (
                  <a href={editingStudio.threads_url} target="_blank" rel="noreferrer" className="text-amber-300 hover:underline inline-flex items-center gap-1">
                    Threads <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                {editingStudio.instagram_url && (
                  <a href={editingStudio.instagram_url} target="_blank" rel="noreferrer" className="text-rose-300 hover:underline inline-flex items-center gap-1">
                    Instagram <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={Boolean(editingStudio.visited)}
                onChange={(e) => setEditingStudio({ ...editingStudio, visited: e.target.checked ? 1 : 0 })}
                className="accent-amber-400 w-4 h-4"
              />
              Đã đi chụp tại địa điểm này
            </label>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="st-date">Ngày chụp</label>
              <input
                id="st-date"
                type="date"
                disabled={!canEdit}
                value={editingStudio.visited_date || ''}
                onChange={(e) => setEditingStudio({ ...editingStudio, visited_date: e.target.value })}
                className="qns-input w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="st-fb">Phản hồi sau buổi chụp</label>
              <textarea
                id="st-fb"
                rows={4}
                disabled={!canEdit}
                value={editingStudio.feedback || ''}
                onChange={(e) => setEditingStudio({ ...editingStudio, feedback: e.target.value })}
                placeholder="Ánh sáng, góc chụp, thái độ chủ nhà..."
                className="qns-input w-full px-3 py-2"
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
              <button type="button" onClick={() => setEditingStudio(null)} className="px-4 py-2 rounded-xl bg-white/5 text-slate-200 cursor-pointer">
                Đóng
              </button>
              {canEdit && (
                <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold cursor-pointer">
                  {saving ? 'Đang lưu...' : 'Lưu thông tin'}
                </button>
              )}
            </div>
          </form>
        )}
      </DetailDrawer>

      <DetailDrawer
        open={Boolean(editingModel)}
        onClose={() => setEditingModel(null)}
        title={editingModel?.manager_name || 'Người mẫu lookbook'}
        subtitle="Cập nhật booking"
      >
        {editingModel && (
          <form onSubmit={handleSaveModel} className="space-y-3 text-xs">
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="md-name">Tên quản lý / mẫu</label>
              <input id="md-name" required value={editingModel.manager_name || ''} onChange={(e) => setEditingModel({ ...editingModel, manager_name: e.target.value })} className="qns-input w-full px-3 py-2" />
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="md-contact">Liên hệ</label>
              <input id="md-contact" value={editingModel.contact || ''} onChange={(e) => setEditingModel({ ...editingModel, contact: e.target.value })} className="qns-input w-full px-3 py-2" />
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="md-cost">Chi phí</label>
              <input id="md-cost" value={editingModel.cost_text || ''} onChange={(e) => setEditingModel({ ...editingModel, cost_text: e.target.value })} className="qns-input w-full px-3 py-2" />
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="md-drive">Link Portfolio Drive</label>
              <input id="md-drive" value={editingModel.drive_url || ''} onChange={(e) => setEditingModel({ ...editingModel, drive_url: e.target.value })} className="qns-input w-full px-3 py-2" />
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="md-notes">Ghi chú</label>
              <textarea id="md-notes" rows={3} value={editingModel.notes || ''} onChange={(e) => setEditingModel({ ...editingModel, notes: e.target.value })} className="qns-input w-full px-3 py-2" />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
              <button type="button" onClick={() => setEditingModel(null)} className="px-4 py-2 rounded-xl bg-white/5 text-slate-200 cursor-pointer">Đóng</button>
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold cursor-pointer">
                {saving ? 'Đang lưu...' : 'Lưu cập nhật'}
              </button>
            </div>
          </form>
        )}
      </DetailDrawer>
    </div>
  );
}
