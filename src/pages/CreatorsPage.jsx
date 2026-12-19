import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import { Users, FileCheck2, Video, ExternalLink, Edit3, AlertCircle } from 'lucide-react';
import { apiFetch, formatDateTimeVN, formatDateVN } from '../api';
import PageHeader from '../components/ui/PageHeader';
import FilterBar from '../components/ui/FilterBar';
import DataTable from '../components/ui/DataTable';
import DetailDrawer from '../components/ui/DetailDrawer';
import { StatusBadge } from '../components/ui/StateBlocks';
import {
  APPROVAL_STATUS_LABELS,
  getApprovalStatusLabel,
  getStatusBadgeClass,
} from '../lib/labels';

const CREATOR_STATUS_LABELS = {
  not_contacted: 'Chưa liên hệ',
  sample_sent: 'Đã nhận mẫu',
  video_posted: 'Đã đăng video',
  paused: 'Tạm ngưng',
};

const TABS = [
  { key: 'KOL', label: 'KOL', icon: Users },
  { key: 'KOC', label: 'KOC', icon: Users },
  { key: 'AFFILIATE', label: 'Affiliate', icon: Users },
  { key: 'FORM', label: 'Form đăng ký mẫu', icon: FileCheck2 },
  { key: 'JOBS', label: 'Video trả job', icon: Video },
];

function normalizeUrl(raw) {
  const s = (raw || '').toString().trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  if (/^[\w.-]+\.[a-z]{2,}/i.test(s)) return `https://${s}`;
  return '';
}

export default function CreatorsPage() {
  const { user, refreshTick, syncBrief } = useOutletContext();
  const { creatorId } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawTab = (searchParams.get('tab') || 'KOL').trim();
  const tab = rawTab.toLowerCase() === 'deliveries' ? 'JOBS' : rawTab.toUpperCase();
  const q = searchParams.get('q') || '';
  const status = searchParams.get('status') || '';
  const niche = searchParams.get('niche') || '';
  const platform = searchParams.get('platform') || '';
  const page = Number(searchParams.get('page') || 1);
  const pageSize = Number(searchParams.get('pageSize') || 50);

  const [rows, setRows] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 50, total: 0, totalPages: 1 });
  const [reconciliation, setReconciliation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [profile, setProfile] = useState(null);
  const [editingJob, setEditingJob] = useState(null);
  const [saving, setSaving] = useState(false);

  const canEdit = user?.role !== 'viewer';

  const loadReconciliation = useCallback(async () => {
    try {
      const rec = await apiFetch('/api/creators/reconciliation');
      setReconciliation(rec);
    } catch {
      // non-blocking
    }
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
        ...(q ? { q } : {}),
      });
      if (tab === 'FORM') {
        const res = await apiFetch(`/api/creators/sample-requests?${qs.toString()}`);
        setRows(res.requests || []);
        setPagination(res.pagination || { page: 1, pageSize, total: 0, totalPages: 1 });
      } else if (tab === 'JOBS') {
        if (status) qs.set('status', status);
        if (platform) qs.set('platform', platform);
        const res = await apiFetch(`/api/creators/jobs?${qs.toString()}`);
        setRows(res.jobs || []);
        setPagination(res.pagination || { page: 1, pageSize, total: 0, totalPages: 1 });
      } else {
        qs.set('type', tab);
        if (status) qs.set('status', status);
        if (niche) qs.set('niche', niche);
        const res = await apiFetch(`/api/creators?${qs.toString()}`);
        setRows(res.creators || []);
        setPagination(res.pagination || { page: 1, pageSize, total: 0, totalPages: 1 });
      }
    } catch (err) {
      setError(err.message || 'Không thể tải danh sách creator');
    } finally {
      setLoading(false);
    }
  }, [tab, q, status, niche, platform, page, pageSize]);

  useEffect(() => {
    loadReconciliation();
    loadData();
  }, [loadReconciliation, loadData, refreshTick]);

  useEffect(() => {
    if (!creatorId) {
      setProfile(null);
      return;
    }
    apiFetch(`/api/creators/${creatorId}`)
      .then((res) => setProfile(res))
      .catch(() => setProfile(null));
  }, [creatorId, refreshTick]);

  function updateParam(updates) {
    const next = new URLSearchParams(searchParams);
    Object.entries(updates).forEach(([k, v]) => {
      if (v === '' || v == null) next.delete(k);
      else next.set(k, String(v));
    });
    if (!('page' in updates)) next.set('page', '1');
    setSearchParams(next, { replace: true });
  }

  async function handleSaveCreator(e) {
    e.preventDefault();
    if (!profile?.creator) return;
    setSaving(true);
    try {
      await apiFetch(`/api/creators/${profile.creator.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: profile.creator.status,
          notes: profile.creator.notes,
        }),
      });
      loadData();
      navigate({ pathname: '/creator', search: searchParams.toString() });
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveJob(e) {
    e.preventDefault();
    if (!editingJob) return;
    setSaving(true);
    try {
      await apiFetch(`/api/creators/jobs/${editingJob.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          video_url: editingJob.video_url,
          due_date: editingJob.due_date || null,
          approval_status: editingJob.approval_status,
          ad_permission: editingJob.ad_permission,
          ad_permission_expiry: editingJob.ad_permission_expiry || null,
          assignee_name: editingJob.assignee_name || '',
        }),
      });
      setEditingJob(null);
      loadReconciliation();
      loadData();
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  }

  const creatorColumns = [
    {
      key: 'name',
      label: 'Creator',
      defaultVisible: true,
      render: (r) => (
        <div>
          <div className="font-semibold text-white">{r.name}</div>
          <div className="text-[11px] text-amber-300">{r.tiktok_id || r.phone || '—'}</div>
        </div>
      ),
    },
    { key: 'niche', label: 'Ngành hàng', defaultVisible: true, render: (r) => r.niche || '—' },
    { key: 'followers', label: 'Followers', defaultVisible: true, render: (r) => r.followers || '—' },
    { key: 'phone', label: 'SĐT / Zalo', defaultVisible: true, render: (r) => r.phone || '—' },
    {
      key: 'status',
      label: 'Trạng thái',
      defaultVisible: true,
      render: (r) => (
        <StatusBadge
          code={r.status}
          label={CREATOR_STATUS_LABELS[r.status] || r.status}
          className={getStatusBadgeClass(r.status)}
        />
      ),
    },
    {
      key: 'tiktok_url',
      label: 'Kênh',
      defaultVisible: true,
      render: (r) => {
        const u = normalizeUrl(r.tiktok_url || r.instagram_url);
        return u ? (
          <a
            href={u}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="text-amber-300 hover:underline inline-flex items-center gap-1"
          >
            Xem kênh <ExternalLink className="w-3 h-3" />
          </a>
        ) : (
          '—'
        );
      },
    },
    { key: 'notes', label: 'Ghi chú', defaultVisible: false, render: (r) => r.notes || '—' },
  ];

  const formColumns = [
    {
      key: 'creator_name',
      label: 'Creator',
      defaultVisible: true,
      render: (r) => (
        <div>
          <div className="font-semibold text-white">{r.creator_name || 'Chưa rõ tên'}</div>
          <div className="text-[11px] text-amber-300">{r.tiktok_id || r.phone || '—'}</div>
        </div>
      ),
    },
    {
      key: 'product_choice',
      label: 'Mẫu đăng ký',
      defaultVisible: true,
      render: (r) => r.product_choice || r.product_name || 'Mẫu QNS',
    },
    { key: 'gmv_30d', label: 'GMV 30 ngày', defaultVisible: true, render: (r) => r.gmv_30d || '—' },
    { key: 'can_reup_meta', label: 'Reup Meta', defaultVisible: true, render: (r) => r.can_reup_meta || '—' },
    {
      key: 'review_status',
      label: 'Trạng thái',
      defaultVisible: true,
      render: (r) => (
        <StatusBadge
          code={r.review_status || 'pending'}
          label={getApprovalStatusLabel(r.review_status || 'pending')}
          className={getStatusBadgeClass(r.review_status || 'pending')}
        />
      ),
    },
    {
      key: 'submitted_at',
      label: 'Ngày gửi',
      defaultVisible: true,
      render: (r) => (r.submitted_at ? formatDateTimeVN(r.submitted_at) : '—'),
    },
    { key: 'content_idea', label: 'Ý tưởng nội dung', defaultVisible: false, render: (r) => r.content_idea || '—' },
  ];

  const jobColumns = [
    {
      key: 'creator_name',
      label: 'Creator',
      defaultVisible: true,
      render: (r) => (
        <div>
          <div className="font-semibold text-white">
            {r.creator_name || <span className="text-rose-300">Chưa ghép creator</span>}
          </div>
          <div className="text-[11px] text-amber-300">{r.tiktok_id || '—'}</div>
        </div>
      ),
    },
    {
      key: 'product_name',
      label: 'Sản phẩm',
      defaultVisible: true,
      render: (r) => r.product_name || r.product_name_raw || 'Sản phẩm QNS',
    },
    {
      key: 'platform',
      label: 'Nền tảng',
      defaultVisible: true,
      render: (r) => <span className="uppercase text-xs text-slate-200">{r.platform || '—'}</span>,
    },
    {
      key: 'due_date',
      label: 'Hạn trả',
      defaultVisible: true,
      render: (r) => (r.due_date ? formatDateVN(r.due_date) : '—'),
    },
    {
      key: 'video_url',
      label: 'Video trả job',
      defaultVisible: true,
      render: (r) => {
        const u = normalizeUrl(r.video_url);
        return u ? (
          <a
            href={u}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="text-amber-300 hover:underline inline-flex items-center gap-1"
          >
            Xem video <ExternalLink className="w-3 h-3" />
          </a>
        ) : (
          <span className="text-amber-300">Thiếu liên kết</span>
        );
      },
    },
    {
      key: 'approval_status',
      label: 'Duyệt',
      defaultVisible: true,
      render: (r) => (
        <StatusBadge
          code={r.approval_status || 'pending'}
          label={getApprovalStatusLabel(r.approval_status || 'pending')}
          className={getStatusBadgeClass(r.approval_status || 'pending')}
        />
      ),
    },
    {
      key: 'ad_permission',
      label: 'Quyền QC',
      defaultVisible: true,
      render: (r) => (
        <div className="text-[11px]">
          <div className="text-slate-200">{r.ad_permission || '—'}</div>
          {r.ad_permission_expiry && <div className="text-slate-400">Hết hạn: {formatDateVN(r.ad_permission_expiry)}</div>}
        </div>
      ),
    },
    {
      key: 'assignee_name',
      label: 'Phụ trách',
      defaultVisible: true,
      render: (r) => r.assignee_name || '—',
    },
    ...(canEdit
      ? [
          {
            key: '_actions',
            label: 'Sửa',
            defaultVisible: true,
            render: (r) => (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setEditingJob({ ...r });
                }}
                className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-amber-300 cursor-pointer"
                title="Cập nhật job & quyền QC"
              >
                <Edit3 className="w-3.5 h-3.5" />
              </button>
            ),
          },
        ]
      : []),
  ];

  const columns = tab === 'FORM' ? formColumns : tab === 'JOBS' ? jobColumns : creatorColumns;

  return (
    <div className="space-y-4">
      <PageHeader
        groupLabel="Marketing"
        title="Creator, KOC & Affiliate"
        description="Theo dõi danh sách KOL/KOC/Affiliate, form đăng ký nhận mẫu và tiến độ video trả job kèm đối soát số liệu."
        lastUpdatedAt={syncBrief?.lastSyncedAt}
        dataSource="sheet"
      />

      {reconciliation && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <button
            type="button"
            onClick={() => updateParam({ tab: 'FORM', status: '' })}
            className="qns-card p-3.5 text-left hover:border-amber-400/40 cursor-pointer"
          >
            <div className="text-slate-400">Đăng ký mẫu (Form)</div>
            <div className="text-xl font-bold text-white mt-1 tabular-nums">{reconciliation.totalRegistrations}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">Số lượt gửi form nhận mẫu</div>
          </button>
          <div className="qns-card p-3.5">
            <div className="text-slate-400">Đăng ký đã có video</div>
            <div className="text-xl font-bold text-emerald-300 mt-1 tabular-nums">{reconciliation.registrationsWithVideo}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">Khớp được creator trả job</div>
          </div>
          <button
            type="button"
            onClick={() => updateParam({ tab: 'JOBS', status: '' })}
            className="qns-card p-3.5 text-left hover:border-amber-400/40 cursor-pointer"
          >
            <div className="text-slate-400">Video trả job duy nhất</div>
            <div className="text-xl font-bold text-amber-300 mt-1 tabular-nums">{reconciliation.uniqueVideos}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">Tổng dòng job: {reconciliation.totalJobRows}</div>
          </button>
          <button
            type="button"
            onClick={() => updateParam({ tab: 'JOBS', status: 'unmatched' })}
            className="qns-card p-3.5 text-left hover:border-rose-400/40 cursor-pointer"
          >
            <div className="text-slate-400 flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5 text-rose-300" /> Video chưa ghép creator
            </div>
            <div className="text-xl font-bold text-rose-300 mt-1 tabular-nums">{reconciliation.unmatchedVideos}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              Cần duyệt: {reconciliation.pendingReviewCount} · Thiếu link: {reconciliation.missingLinkCount}
            </div>
          </button>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => updateParam({ tab: t.key, status: '', page: 1 })}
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

      {tab === 'JOBS' && reconciliation && (
        <div className="flex flex-wrap gap-2 text-xs">
          {[
            { key: '', label: `Tất cả job (${reconciliation.totalJobRows})` },
            { key: 'overdue', label: `Quá hạn (${reconciliation.overdueCount})` },
            { key: 'pending_review', label: `Cần duyệt (${reconciliation.pendingReviewCount})` },
            { key: 'missing_link', label: `Thiếu liên kết (${reconciliation.missingLinkCount})` },
            { key: 'unmatched', label: `Chưa ghép (${reconciliation.unmatchedVideos})` },
          ].map((f) => (
            <button
              key={f.key || 'all'}
              type="button"
              onClick={() => updateParam({ status: f.key })}
              className={`px-3 py-1.5 rounded-xl border cursor-pointer ${
                status === f.key
                  ? 'bg-amber-400 text-slate-950 font-semibold border-amber-400'
                  : 'bg-[#12151c] border-white/10 text-slate-300 hover:border-white/25'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      )}

      <FilterBar
        searchValue={q}
        onSearchChange={(val) => updateParam({ q: val })}
        searchPlaceholder="Tìm tên creator, TikTok ID, SĐT, ngành hàng..."
        filters={
          tab === 'KOL' || tab === 'KOC' || tab === 'AFFILIATE'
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
            : tab === 'JOBS'
              ? [
                  {
                    key: 'platform',
                    label: 'Nền tảng',
                    allLabel: 'Tất cả nền tảng',
                    value: platform,
                    onChange: (val) => updateParam({ platform: val }),
                    options: [
                      { value: 'tiktok', label: 'TikTok' },
                      { value: 'instagram', label: 'Instagram' },
                      { value: 'facebook', label: 'Facebook' },
                      { value: 'threads', label: 'Threads' },
                    ],
                  },
                ]
              : []
        }
        hasActiveFilters={Boolean(q || status || niche || platform)}
        onReset={() => updateParam({ q: '', status: '', niche: '', platform: '' })}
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
          const idToOpen = tab === 'KOL' || tab === 'KOC' || tab === 'AFFILIATE' ? r.id : r.creator_id;
          if (idToOpen) {
            navigate({ pathname: `/creator/${idToOpen}`, search: searchParams.toString() });
          } else if (tab === 'JOBS' && canEdit) {
            setEditingJob({ ...r });
          }
        }}
        exportFileName={`creator-${tab.toLowerCase()}`}
        canExport={user?.role !== 'viewer'}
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
                      {normalizeUrl(j.video_url) ? (
                        <a href={normalizeUrl(j.video_url)} target="_blank" rel="noreferrer" className="text-amber-300 hover:underline inline-flex items-center gap-1">
                          Xem video <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <span className="text-slate-500">Chưa có link</span>
                      )}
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

      <DetailDrawer
        open={Boolean(editingJob)}
        onClose={() => setEditingJob(null)}
        title={editingJob?.creator_name || 'Video trả job'}
        subtitle={editingJob?.product_name || editingJob?.product_name_raw || ''}
      >
        {editingJob && (
          <form onSubmit={handleSaveJob} className="space-y-3 text-xs">
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="jb-url">Liên kết video trả job</label>
              <input
                id="jb-url"
                value={editingJob.video_url || ''}
                onChange={(e) => setEditingJob({ ...editingJob, video_url: e.target.value })}
                className="qns-input w-full px-3 py-2"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-slate-300 block mb-1.5" htmlFor="jb-due">Hạn trả bài</label>
                <input
                  id="jb-due"
                  type="date"
                  value={editingJob.due_date || ''}
                  onChange={(e) => setEditingJob({ ...editingJob, due_date: e.target.value })}
                  className="qns-input w-full px-3 py-2"
                />
              </div>
              <div>
                <label className="text-slate-300 block mb-1.5" htmlFor="jb-status">Trạng thái duyệt</label>
                <select
                  id="jb-status"
                  value={editingJob.approval_status || 'pending'}
                  onChange={(e) => setEditingJob({ ...editingJob, approval_status: e.target.value })}
                  className="qns-input w-full px-3 py-2"
                >
                  {Object.entries(APPROVAL_STATUS_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>{lbl}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-slate-300 block mb-1.5" htmlFor="jb-ad">Quyền chạy QC</label>
                <input
                  id="jb-ad"
                  value={editingJob.ad_permission || ''}
                  onChange={(e) => setEditingJob({ ...editingJob, ad_permission: e.target.value })}
                  placeholder="Spark Ads / Reup Meta..."
                  className="qns-input w-full px-3 py-2"
                />
              </div>
              <div>
                <label className="text-slate-300 block mb-1.5" htmlFor="jb-exp">Hạn quyền QC</label>
                <input
                  id="jb-exp"
                  type="date"
                  value={editingJob.ad_permission_expiry || ''}
                  onChange={(e) => setEditingJob({ ...editingJob, ad_permission_expiry: e.target.value })}
                  className="qns-input w-full px-3 py-2"
                />
              </div>
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="jb-owner">Người phụ trách</label>
              <input
                id="jb-owner"
                value={editingJob.assignee_name || ''}
                onChange={(e) => setEditingJob({ ...editingJob, assignee_name: e.target.value })}
                className="qns-input w-full px-3 py-2"
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
              <button type="button" onClick={() => setEditingJob(null)} className="px-4 py-2 rounded-xl bg-white/5 text-slate-200 cursor-pointer">
                Đóng
              </button>
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold cursor-pointer">
                {saving ? 'Đang lưu...' : 'Lưu job'}
              </button>
            </div>
          </form>
        )}
      </DetailDrawer>
    </div>
  );
}
