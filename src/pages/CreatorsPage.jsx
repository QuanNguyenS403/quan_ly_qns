import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useSearchParams, useNavigate, useOutletContext, Link } from 'react-router-dom';
import { Sparkles, ExternalLink, Video, Gift, Users } from 'lucide-react';
import { apiFetch, formatDateTimeVN } from '../api';
import PageHeader from '../components/ui/PageHeader';
import SummaryCards from '../components/ui/SummaryCards';
import FilterBar from '../components/ui/FilterBar';
import DataTable from '../components/ui/DataTable';
import DetailDrawer from '../components/ui/DetailDrawer';
import { StatusBadge } from '../components/ui/StateBlocks';

const CREATOR_STATUS_LABELS = {
  not_contacted: 'Chưa liên hệ',
  sample_sent: 'Đã nhận mẫu',
  video_posted: 'Đã đăng video',
  paused: 'Tạm ngưng',
};

function normalizeUrl(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
  if (trimmed.startsWith('www.')) return `https://${trimmed}`;
  return null;
}

export default function CreatorsPage() {
  const { creatorId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, refreshTick, triggerRefresh, syncBrief } = useOutletContext();

  const tab = searchParams.get('tab') || 'KOL'; // 'KOL' | 'KOC' | 'FORM' | 'JOBS'
  const q = searchParams.get('q') || '';
  const status = searchParams.get('status') || '';
  const niche = searchParams.get('niche') || '';
  const page = Number(searchParams.get('page')) || 1;
  const pageSize = Number(searchParams.get('pageSize')) || 25;

  const [rows, setRows] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 25, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [profile, setProfile] = useState(null);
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
      const qs = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
        ...(q ? { q } : {}),
        ...(status ? { status } : {}),
        ...(niche ? { niche } : {}),
      });
      if (tab === 'FORM') {
        const res = await apiFetch(`/api/creators/sample-requests?${qs.toString()}`);
        setRows(res.requests || []);
        setPagination(res.pagination || { page: 1, pageSize, total: 0, totalPages: 1 });
      } else if (tab === 'JOBS') {
        const res = await apiFetch(`/api/creators/jobs?${qs.toString()}`);
        setRows(res.jobs || []);
        setPagination(res.pagination || { page: 1, pageSize, total: 0, totalPages: 1 });
      } else {
        qs.set('type', tab);
        const res = await apiFetch(`/api/creators?${qs.toString()}`);
        setRows(res.creators || []);
        setPagination(res.pagination || { page: 1, pageSize, total: 0, totalPages: 1 });
      }
    } catch (err) {
      setError(err.message || 'Không thể tải dữ liệu creator');
    } finally {
      setLoading(false);
    }
  }, [tab, page, pageSize, q, status, niche]);

  useEffect(() => {
    loadData();
  }, [loadData, refreshTick]);

  useEffect(() => {
    if (!creatorId) {
      setProfile(null);
      return;
    }
    let active = true;
    apiFetch(`/api/creators/${creatorId}`)
      .then((res) => {
        if (active) setProfile(res);
      })
      .catch(() => {
        if (active) setProfile(null);
      });
    return () => {
      active = false;
    };
  }, [creatorId, refreshTick]);

  async function handleSaveCreator(e) {
    e.preventDefault();
    if (!profile?.creator) return;
    setSaving(true);
    try {
      await apiFetch(`/api/creators/${profile.creator.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: profile.creator.status, notes: profile.creator.notes }),
      });
      loadData();
      triggerRefresh();
      navigate({ pathname: '/creator', search: searchParams.toString() });
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  }

  const canEdit = user?.role !== 'viewer';

  const columns = useMemo(() => {
    if (tab === 'FORM') {
      return [
        { key: 'submitted_at', label: 'Thời gian', render: (r) => <span className="whitespace-nowrap text-slate-300">{r.submitted_at || '—'}</span> },
        {
          key: 'tiktok_id',
          label: 'Creator / TikTok',
          alwaysVisible: true,
          render: (r) => (
            <div>
              {r.creator_id ? (
                <Link to={`/creator/${r.creator_id}`} className="text-amber-300 font-semibold hover:underline">
                  {r.full_name || r.tiktok_id}
                </Link>
              ) : (
                <span className="text-white font-semibold">{r.full_name || r.tiktok_id}</span>
              )}
              <div className="text-xs font-mono text-sky-300">{r.tiktok_id}</div>
            </div>
          ),
        },
        { key: 'zalo_phone', label: 'Zalo', render: (r) => <span>{r.zalo_phone || '—'}</span> },
        { key: 'gmv_30d', label: 'GMV 30 ngày', render: (r) => <span className="text-emerald-300 font-semibold">{r.gmv_30d || '—'}</span> },
        { key: 'product_choice', label: 'Mẫu đăng ký', render: (r) => <span className="text-amber-200">{r.product_choice || '—'}</span> },
        { key: 'channel_content', label: 'Nội dung kênh', render: (r) => <span className="max-w-xs truncate block">{r.channel_content || '—'}</span> },
        {
          key: 'gmv_proof_url',
          label: 'Minh chứng',
          render: (r) =>
            normalizeUrl(r.gmv_proof_url) ? (
              <a href={normalizeUrl(r.gmv_proof_url)} target="_blank" rel="noreferrer" className="text-amber-300 hover:underline inline-flex items-center gap-1">
                Xem ảnh <ExternalLink className="w-3 h-3" />
              </a>
            ) : (
              '—'
            ),
        },
      ];
    }
    if (tab === 'JOBS') {
      return [
        {
          key: 'creator_name',
          label: 'Creator',
          alwaysVisible: true,
          render: (r) =>
            r.creator_id ? (
              <Link to={`/creator/${r.creator_id}`} className="text-amber-300 font-semibold hover:underline">
                {r.creator_name || r.tiktok_id || 'Creator'}
              </Link>
            ) : (
              <span className="text-white font-semibold">{r.creator_name || '—'}</span>
            ),
        },
        {
          key: 'product_name_raw',
          label: 'Sản phẩm',
          render: (r) =>
            r.product_id ? (
              <Link to={`/san-pham/${encodeURIComponent(r.product_id)}`} className="text-emerald-300 hover:underline">
                {r.product_name || r.product_name_raw}
              </Link>
            ) : (
              <span>{r.product_name_raw || '—'}</span>
            ),
        },
        { key: 'platform', label: 'Nền tảng', render: (r) => <span className="uppercase font-medium text-sky-300">{r.platform}</span> },
        {
          key: 'video_url',
          label: 'Video trả job',
          render: (r) =>
            normalizeUrl(r.video_url) ? (
              <a href={normalizeUrl(r.video_url)} target="_blank" rel="noreferrer" className="text-amber-300 hover:underline inline-flex items-center gap-1 max-w-xs truncate">
                Mở video <ExternalLink className="w-3 h-3 shrink-0" />
              </a>
            ) : (
              '—'
            ),
        },
      ];
    }

    return [
      {
        key: 'name',
        label: 'Tên / Kênh',
        alwaysVisible: true,
        render: (r) => (
          <div>
            <div className="font-semibold text-white">{r.name}</div>
            {r.tiktok_id && <div className="text-xs font-mono text-sky-300">{r.tiktok_id}</div>}
          </div>
        ),
      },
      { key: 'niche', label: 'Ngành hàng / Nội dung', render: (r) => <span className="max-w-xs block truncate">{r.niche || '—'}</span> },
      ...(tab === 'KOC'
        ? [
            { key: 'followers_text', label: 'Người theo dõi' },
            { key: 'gmv_28d_text', label: 'GMV 28 ngày', render: (r) => <span className="text-emerald-300 font-semibold">{r.gmv_28d_text || '—'}</span> },
          ]
        : []),
      {
        key: 'status',
        label: 'Trạng thái',
        render: (r) => <StatusBadge code={r.status} label={CREATOR_STATUS_LABELS[r.status] || r.status} />,
        exportValue: (r) => CREATOR_STATUS_LABELS[r.status] || r.status,
      },
      {
        key: 'links',
        label: 'Kênh & Liên kết',
        noExport: true,
        render: (r) => (
          <div className="flex flex-wrap gap-2 text-xs">
            {normalizeUrl(r.tiktok_url) && (
              <a href={normalizeUrl(r.tiktok_url)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="text-amber-300 hover:underline inline-flex items-center gap-1">
                TikTok <ExternalLink className="w-3 h-3" />
              </a>
            )}
            {normalizeUrl(r.instagram_url) && (
              <a href={normalizeUrl(r.instagram_url)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="text-rose-300 hover:underline inline-flex items-center gap-1">
                Instagram <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        ),
      },
      {
        key: 'counts',
        label: 'Mẫu / Trả job',
        render: (r) => (
          <span className="text-xs text-slate-300">
            {r.sample_count || 0} mẫu · {r.job_count || 0} video
          </span>
        ),
      },
    ];
  }, [tab]);

  return (
    <div className="space-y-5">
      <PageHeader
        groupLabel="Marketing và creator"
        title="Creator"
        description="Quản lý danh sách KOL, KOC, đơn đăng ký nhận mẫu và video trả job liên kết theo từng creator."
        lastUpdatedAt={syncBrief?.lastSyncedAt}
        dataSource="sheet"
      />

      <div className="flex flex-wrap gap-2">
        {[
          { id: 'KOL', label: 'Danh sách KOL', icon: Users },
          { id: 'KOC', label: 'Danh sách KOC', icon: Sparkles },
          { id: 'FORM', label: 'Đăng ký nhận mẫu', icon: Gift },
          { id: 'JOBS', label: 'Trả job video', icon: Video },
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => updateParam({ tab: t.id, page: 1 })}
              className={`px-4 py-2.5 min-h-[44px] sm:min-h-0 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition ${
                active
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-[#12151c] text-slate-200 border border-white/10 hover:bg-white/5'
              }`}
            >
              <Icon className="w-4 h-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      <SummaryCards
        columns={3}
        cards={[
          { label: 'Tổng bản ghi trong mục', value: pagination.total, icon: Users },
          { label: 'Đang hiển thị', value: rows.length, icon: Sparkles },
          { label: 'Trang hiện tại', value: `${pagination.page} / ${pagination.totalPages}`, icon: Video },
        ]}
      />

      <FilterBar
        searchValue={q}
        onSearchChange={(val) => updateParam({ q: val })}
        searchPlaceholder="Tìm tên creator, TikTok ID, SĐT, ngành hàng..."
        filters={
          tab === 'KOL' || tab === 'KOC'
            ? [
                {
                  key: 'status',
                  label: 'Trạng thái',
                  allLabel: 'Tất cả trạng thái',
                  value: status,
                  onChange: (val) => updateParam({ status: val }),
                  options: Object.entries(CREATOR_STATUS_LABELS).map(([value, label]) => ({ value, label })),
                },
              ]
            : []
        }
        hasActiveFilters={Boolean(q || status || niche)}
        onReset={() => updateParam({ q: '', status: '', niche: '' })}
      />

      <DataTable
        tableId={`creators-${tab}`}
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        loading={loading}
        error={error}
        onRetry={loadData}
        pagination={pagination}
        onPageChange={(nextPage) => updateParam({ page: nextPage })}
        onPageSizeChange={(nextSize) => updateParam({ pageSize: nextSize, page: 1 })}
        onRowClick={(r) => {
          const idToOpen = tab === 'KOL' || tab === 'KOC' ? r.id : r.creator_id;
          if (idToOpen) {
            navigate({ pathname: `/creator/${idToOpen}`, search: searchParams.toString() });
          }
        }}
        exportFileName={`creator-${tab.toLowerCase()}`}
      />

      <DetailDrawer
        open={Boolean(profile?.creator)}
        onClose={() => navigate({ pathname: '/creator', search: searchParams.toString() })}
        subtitle={profile?.creator?.tiktok_id || profile?.creator?.creator_type}
        title={profile?.creator?.name || ''}
      >
        {profile?.creator && (
          <div className="space-y-5 text-xs">
            <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10 space-y-1.5">
              <div className="text-slate-300">Phân loại: <strong className="text-white">{profile.creator.creator_type}</strong></div>
              <div className="text-slate-300">Ngành hàng: <span className="text-white">{profile.creator.niche || '—'}</span></div>
              <div className="text-slate-300">SĐT / Zalo: <span className="text-white">{profile.creator.phone || '—'}</span></div>
              <div className="flex flex-wrap gap-3 pt-1">
                {normalizeUrl(profile.creator.tiktok_url) && (
                  <a href={normalizeUrl(profile.creator.tiktok_url)} target="_blank" rel="noreferrer" className="text-amber-300 hover:underline inline-flex items-center gap-1">
                    Kênh TikTok <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                {normalizeUrl(profile.creator.instagram_url) && (
                  <a href={normalizeUrl(profile.creator.instagram_url)} target="_blank" rel="noreferrer" className="text-rose-300 hover:underline inline-flex items-center gap-1">
                    Instagram <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                {normalizeUrl(profile.creator.facebook_url) && (
                  <a href={normalizeUrl(profile.creator.facebook_url)} target="_blank" rel="noreferrer" className="text-sky-300 hover:underline inline-flex items-center gap-1">
                    Facebook <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>

            <div>
              <h3 className="font-semibold text-slate-200 mb-2">Đơn đăng ký nhận mẫu ({profile.sampleRequests?.length || 0})</h3>
              {profile.sampleRequests?.length === 0 ? (
                <p className="text-slate-400">Chưa ghi nhận đơn đăng ký nhận mẫu.</p>
              ) : (
                <div className="space-y-2">
                  {profile.sampleRequests.map((sr) => (
                    <div key={sr.id} className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-1">
                      <div className="flex justify-between">
                        <span className="text-amber-300 font-semibold">{sr.product_choice || sr.product_name || 'Mẫu QNS'}</span>
                        <span className="text-slate-400">{formatDateTimeVN(sr.submitted_at)}</span>
                      </div>
                      <div className="text-slate-300">GMV 30 ngày: {sr.gmv_30d || '—'} · Reup Meta: {sr.can_reup_meta || '—'}</div>
                      {sr.content_idea && <div className="text-slate-400">Ý tưởng: {sr.content_idea}</div>}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h3 className="font-semibold text-slate-200 mb-2">Video trả job ({profile.jobs?.length || 0})</h3>
              {profile.jobs?.length === 0 ? (
                <p className="text-slate-400">Chưa có video trả job.</p>
              ) : (
                <div className="space-y-2">
                  {profile.jobs.map((j) => (
                    <div key={j.id} className="p-3 rounded-xl bg-white/[0.03] border border-white/10 flex items-center justify-between gap-2">
                      <div>
                        <div className="text-white font-medium">{j.product_name || j.product_name_raw || 'Sản phẩm QNS'}</div>
                        <div className="text-slate-400 uppercase">{j.platform}</div>
                      </div>
                      <a href={normalizeUrl(j.video_url)} target="_blank" rel="noreferrer" className="text-amber-300 hover:underline inline-flex items-center gap-1">
                        Xem video <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <form onSubmit={handleSaveCreator} className="space-y-3 pt-3 border-t border-white/10">
              <div>
                <label className="text-slate-300 block mb-1.5" htmlFor="cr-status">Trạng thái hợp tác</label>
                <select
                  id="cr-status"
                  disabled={!canEdit}
                  value={profile.creator.status || 'not_contacted'}
                  onChange={(e) => setProfile({ ...profile, creator: { ...profile.creator, status: e.target.value } })}
                  className="qns-input w-full px-3 py-2"
                >
                  {Object.entries(CREATOR_STATUS_LABELS).map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-slate-300 block mb-1.5" htmlFor="cr-notes">Ghi chú liên hệ</label>
                <textarea
                  id="cr-notes"
                  disabled={!canEdit}
                  rows={3}
                  value={profile.creator.notes || ''}
                  onChange={(e) => setProfile({ ...profile, creator: { ...profile.creator, notes: e.target.value } })}
                  className="qns-input w-full px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => navigate({ pathname: '/creator', search: searchParams.toString() })} className="px-4 py-2 rounded-xl bg-white/5 text-slate-200 cursor-pointer">
                  Đóng
                </button>
                {canEdit && (
                  <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold cursor-pointer">
                    {saving ? 'Đang lưu...' : 'Lưu cập nhật'}
                  </button>
                )}
              </div>
            </form>
          </div>
        )}
      </DetailDrawer>
    </div>
  );
}
