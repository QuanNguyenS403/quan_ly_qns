import React, { useState, useEffect, useCallback } from 'react';
import {
  RefreshCw,
  Globe,
  Upload,
  Plus,
  CheckCircle2,
  AlertTriangle,
  Table,
  ExternalLink,
  Sliders,
  ShieldCheck,
  Copy,
  Check,
  Trash2,
  KeyRound,
} from 'lucide-react';
import { apiFetch, formatDateTimeVN } from '../api';
import { getSyncStatusLabel } from '../lib/labels';
import { LoadingSkeleton, ErrorState, StatusBadge } from '../components/ui/StateBlocks';

export default function SystemSyncPage({ onRefreshAll }) {
  const [syncData, setSyncData] = useState(null);
  const [tabs, setTabs] = useState([]);
  const [selectedTabId, setSelectedTabId] = useState(null);
  const [settings, setSettings] = useState({ low_stock_threshold: '5', auto_sync_interval_minutes: '15' });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [syncingWeb, setSyncingWeb] = useState(false);
  const [newSheetUrl, setNewSheetUrl] = useState('');
  const [newSheetName, setNewSheetName] = useState('');
  const [uploadTargetId, setUploadTargetId] = useState('1TnpncVKRa66Rjb_IFq_-W5yAWS-Lyvb8sQYBjHQCJec');
  const [statusMsg, setStatusMsg] = useState('');
  const [saJsonText, setSaJsonText] = useState('');
  const [savingSa, setSavingSa] = useState(false);
  const [testingSa, setTestingSa] = useState(false);
  const [saTestResult, setSaTestResult] = useState(null);
  const [copiedEmail, setCopiedEmail] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [s, t, st] = await Promise.all([
        apiFetch('/api/sync/status'),
        apiFetch('/api/sheets/tabs'),
        apiFetch('/api/settings'),
      ]);
      setSyncData(s);
      setTabs(t.tabs || []);
      if (t.tabs?.length > 0 && !selectedTabId) {
        setSelectedTabId(t.tabs[0].id);
      }
      if (st.settings) {
        setSettings((prev) => ({ ...prev, ...st.settings }));
      }
    } catch (err) {
      setError(err.message || 'Không thể tải trạng thái đồng bộ');
    } finally {
      setLoading(false);
    }
  }, [selectedTabId]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleSyncSheets(spreadsheetId) {
    setSyncing(true);
    setStatusMsg('');
    try {
      const res = await apiFetch('/api/sync/sheets', {
        method: 'POST',
        body: JSON.stringify(spreadsheetId ? { spreadsheetId } : {}),
      });
      setStatusMsg(res.results.map((r) => `${r.spreadsheetId.slice(0, 8)}...: ${getSyncStatusLabel(r.status)}`).join(' | '));
      await load();
      onRefreshAll?.();
    } catch (err) {
      setStatusMsg(`Lỗi: ${err.message}`);
    } finally {
      setSyncing(false);
    }
  }

  async function handleSyncWebsite() {
    setSyncingWeb(true);
    setStatusMsg('');
    try {
      const res = await apiFetch('/api/sync/website', { method: 'POST' });
      setStatusMsg(res.details || res.message);
      await load();
      onRefreshAll?.();
    } catch (err) {
      setStatusMsg(`Lỗi: ${err.message}`);
    } finally {
      setSyncingWeb(false);
    }
  }

  async function handleUploadXlsx(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const base64 = String(reader.result).split(',')[1];
      try {
        const res = await apiFetch('/api/sync/upload-xlsx', {
          method: 'POST',
          body: JSON.stringify({ spreadsheetId: uploadTargetId, fileName: file.name, base64 }),
        });
        setStatusMsg(`Đã nạp ${res.totalRowsAffected} dòng từ ${file.name}`);
        await load();
        onRefreshAll?.();
      } catch (err) {
        setStatusMsg(`Lỗi upload: ${err.message}`);
      } finally {
        e.target.value = '';
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleAddSource(e) {
    e.preventDefault();
    if (!newSheetUrl.trim()) return;
    await apiFetch('/api/sheets/sources', {
      method: 'POST',
      body: JSON.stringify({ urlOrId: newSheetUrl, name: newSheetName }),
    });
    setNewSheetUrl('');
    setNewSheetName('');
    load();
  }

  async function handleSaveSettings(e) {
    e.preventDefault();
    await apiFetch('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify({
        low_stock_threshold: settings.low_stock_threshold,
        auto_sync_interval_minutes: settings.auto_sync_interval_minutes,
      }),
    });
    setStatusMsg('Đã lưu cấu hình ngưỡng tồn kho và chu kỳ đồng bộ.');
  }

  async function saveServiceAccountRaw(rawJson) {
    setSavingSa(true);
    setStatusMsg('');
    try {
      const res = await apiFetch('/api/sync/google-service-account', {
        method: 'POST',
        body: JSON.stringify({ jsonContent: rawJson }),
      });
      setSaJsonText('');
      setSaTestResult(null);
      setStatusMsg(`Đã lưu Google Service Account (${res.status?.clientEmail}). Hãy chia sẻ quyền Xem 2 Google Sheet cho email này rồi bấm Kiểm tra.`);
      await load();
    } catch (err) {
      setStatusMsg(`Lỗi cấu hình Service Account: ${err.message}`);
    } finally {
      setSavingSa(false);
    }
  }

  async function handleUploadSaFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await saveServiceAccountRaw(text);
    } finally {
      e.target.value = '';
    }
  }

  async function handleSaveSaPaste(e) {
    e.preventDefault();
    if (!saJsonText.trim()) return;
    await saveServiceAccountRaw(saJsonText);
  }

  async function handleTestSa() {
    setTestingSa(true);
    setStatusMsg('');
    try {
      const res = await apiFetch('/api/sync/google-service-account/test', { method: 'POST' });
      setSaTestResult(res);
      setStatusMsg(
        res.ok
          ? 'Kết nối Google Sheets API v4 (Service Account) thành công với tất cả Sheet!'
          : 'Một số Sheet chưa được chia sẻ quyền Xem cho Service Account.'
      );
      await load();
    } catch (err) {
      setStatusMsg(`Lỗi kiểm tra: ${err.message}`);
    } finally {
      setTestingSa(false);
    }
  }

  async function handleDeleteSa() {
    if (!confirm('Xóa file cấu hình Google Service Account hiện tại?')) return;
    await apiFetch('/api/sync/google-service-account', { method: 'DELETE' });
    setSaTestResult(null);
    setStatusMsg('Đã xóa cấu hình Google Service Account.');
    await load();
  }

  function copySaEmail(email) {
    if (!email) return;
    navigator.clipboard.writeText(email);
    setCopiedEmail(true);
    setTimeout(() => setCopiedEmail(false), 1800);
  }

  if (loading && !syncData) return <LoadingSkeleton rows={5} />;
  if (error && !syncData) return <ErrorState message={error} onRetry={load} />;

  const activeTab = tabs.find((t) => t.id === selectedTabId) || tabs[0];

  return (
    <div className="space-y-6">
      {statusMsg && (
        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs font-medium">
          {statusMsg}
        </div>
      )}

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => handleSyncSheets()}
          disabled={syncing}
          className="px-4 py-2.5 min-h-[44px] sm:min-h-0 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
          {syncing ? 'Đang đồng bộ Google Sheets...' : 'Đồng bộ tất cả Google Sheets'}
        </button>
        <button
          type="button"
          onClick={handleSyncWebsite}
          disabled={syncingWeb}
          className="px-4 py-2.5 min-h-[44px] sm:min-h-0 rounded-xl bg-white/5 hover:bg-white/10 text-white text-xs font-semibold border border-white/10 inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
        >
          <Globe className={`w-4 h-4 text-sky-300 ${syncingWeb ? 'animate-spin' : ''}`} />
          {syncingWeb ? 'Đang quét sitemap...' : 'Đồng bộ Sitemap quannguyens.com'}
        </button>
      </div>

      {/* Sources */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {(syncData?.sources || []).map((src) => {
          const ok = src.last_status === 'success';
          return (
            <div key={src.spreadsheet_id} className="qns-card p-5 space-y-3 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    {ok ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <AlertTriangle className="w-4 h-4 text-amber-400" />}
                    <h2 className="text-sm font-semibold text-white">{src.name}</h2>
                  </div>
                  <div className="font-mono text-slate-400 mt-1 break-all">{src.spreadsheet_id}</div>
                </div>
                <a href={src.url} target="_blank" rel="noreferrer" className="text-amber-300 hover:underline inline-flex items-center gap-1 shrink-0">
                  Mở Sheet <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              <div className="bg-[#0b0d12] rounded-xl p-3 border border-white/10 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-slate-400">Trạng thái:</span>
                  <StatusBadge code={src.last_status} label={getSyncStatusLabel(src.last_status)} />
                  <StatusBadge
                    code={src.auth_mode === 'service_account' ? 'success' : 'pending'}
                    label={src.auth_mode === 'service_account' ? 'Service Account API v4' : 'Public Export'}
                  />
                </div>
                <div className="text-slate-300">{src.last_message}</div>
                {src.last_synced_at && <div className="text-slate-400">Lần cuối: {formatDateTimeVN(src.last_synced_at)}</div>}
              </div>

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => handleSyncSheets(src.spreadsheet_id)}
                  className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-200 cursor-pointer"
                >
                  Đồng bộ riêng sheet này
                </button>
                <span className="text-slate-300">{src.row_count} dòng</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Google Service Account (Private Sheets API v4) */}
      <div className="qns-card p-5 space-y-4 text-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className={`w-4 h-4 ${syncData?.serviceAccount?.configured ? 'text-emerald-400' : 'text-amber-300'}`} />
            <div>
              <h2 className="text-sm font-semibold text-white">
                Kết nối API v4 cho Google Sheet riêng tư (Service Account JSON)
              </h2>
              <p className="text-slate-400">
                Cho phép website đọc dữ liệu 1 chiều từ 2 Google Sheet ở chế độ Giới hạn người truy cập (Restricted).
              </p>
            </div>
          </div>
          <StatusBadge
            code={syncData?.serviceAccount?.configured ? 'success' : 'pending'}
            label={syncData?.serviceAccount?.configured ? 'Đã cấu hình Service Account' : 'Chưa cấu hình'}
          />
        </div>

        {syncData?.serviceAccount?.configured ? (
          <div className="p-3.5 rounded-xl bg-[#0b0d12] border border-white/10 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-1">
                <div className="text-slate-400">
                  Email Service Account (dán vào mục <strong className="text-slate-200">Chia sẻ / Share</strong> của 2 Sheet với quyền <strong className="text-emerald-300">Người xem</strong>):
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <code className="text-emerald-300 font-mono break-all">{syncData.serviceAccount.clientEmail}</code>
                  <button
                    type="button"
                    onClick={() => copySaEmail(syncData.serviceAccount.clientEmail)}
                    className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-white inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedEmail ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedEmail ? 'Đã chép' : 'Sao chép email'}
                  </button>
                </div>
                {syncData.serviceAccount.projectId && (
                  <div className="text-slate-400">
                    Project ID: <span className="font-mono text-slate-300">{syncData.serviceAccount.projectId}</span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleTestSa}
                  disabled={testingSa}
                  className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${testingSa ? 'animate-spin' : ''}`} />
                  {testingSa ? 'Đang kiểm tra...' : 'Kiểm tra quyền truy cập 2 Sheet'}
                </button>
                {syncData.serviceAccount.source === 'file' && (
                  <button
                    type="button"
                    onClick={handleDeleteSa}
                    className="px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Xóa key
                  </button>
                )}
              </div>
            </div>

            {saTestResult?.checks && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-2 border-t border-white/10">
                {saTestResult.checks.map((c) => (
                  <div
                    key={c.spreadsheetId}
                    className={`p-3 rounded-xl border ${
                      c.ok ? 'bg-emerald-500/10 border-emerald-500/30' : 'bg-rose-500/10 border-rose-500/30'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-semibold text-white">
                      <span>{c.name}</span>
                      <StatusBadge code={c.ok ? 'success' : 'error'} label={c.ok ? 'Đã kết nối' : 'Chưa có quyền'} />
                    </div>
                    {c.ok ? (
                      <div className="text-slate-300 mt-1">
                        {c.title} · {c.tabCount} tabs ({c.tabNames?.slice(0, 4).join(', ')}
                        {c.tabNames?.length > 4 ? '...' : ''})
                      </div>
                    ) : (
                      <div className="text-rose-200 mt-1">{c.error}</div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="p-3.5 rounded-xl bg-amber-500/5 border border-amber-500/20 text-slate-300 space-y-1">
            <div className="font-semibold text-amber-300">Hướng dẫn 3 bước bảo mật 2 Google Sheet:</div>
            <div>1. Trên Google Cloud Console: bật <strong>Google Sheets API</strong>, tạo <strong>Service Account</strong> và tải file <strong>JSON Key</strong>.</div>
            <div>2. Tải file <code>.json</code> lên bên dưới (hoặc lưu vào <code>secrets/google-service-account.json</code>).</div>
            <div>3. Mở 2 Google Sheet → <strong>Chia sẻ (Share)</strong> → thêm email Service Account (quyền <strong>Người xem</strong>) → đổi quyền chung sang <strong>Bị hạn chế (Restricted)</strong>.</div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 items-start">
          <label className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold cursor-pointer inline-flex items-center justify-center gap-2">
            <KeyRound className="w-4 h-4 text-amber-300" />
            {savingSa ? 'Đang lưu...' : 'Tải lên file Service Account (.json)'}
            <input type="file" accept=".json,application/json" onChange={handleUploadSaFile} className="hidden" />
          </label>
          <form onSubmit={handleSaveSaPaste} className="lg:col-span-2 flex flex-col sm:flex-row gap-2">
            <textarea
              rows={2}
              value={saJsonText}
              onChange={(e) => setSaJsonText(e.target.value)}
              placeholder='Hoặc dán toàn bộ nội dung file JSON Service Account {"type":"service_account",...} vào đây...'
              className="qns-input flex-1 px-3 py-2 font-mono"
            />
            <button
              type="submit"
              disabled={savingSa || !saJsonText.trim()}
              className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold cursor-pointer disabled:opacity-50 shrink-0"
            >
              Lưu JSON
            </button>
          </form>
        </div>
      </div>

      {/* Upload + Settings */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="qns-card p-5 space-y-4 text-xs">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Upload className="w-4 h-4 text-amber-300" />
            Nạp file Excel (.xlsx) & Thêm nguồn Google Sheet
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <select value={uploadTargetId} onChange={(e) => setUploadTargetId(e.target.value)} className="qns-input flex-1 px-3 py-2">
              {(syncData?.sources || []).map((s) => (
                <option key={s.spreadsheet_id} value={s.spreadsheet_id}>{s.name}</option>
              ))}
            </select>
            <label className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold cursor-pointer text-center">
              Chọn file .xlsx
              <input type="file" accept=".xlsx,.xls" onChange={handleUploadXlsx} className="hidden" />
            </label>
          </div>

          <form onSubmit={handleAddSource} className="pt-3 border-t border-white/10 space-y-2">
            <div className="font-medium text-slate-300">Thêm Google Sheet URL mới</div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input value={newSheetName} onChange={(e) => setNewSheetName(e.target.value)} placeholder="Tên gợi nhớ..." className="qns-input sm:w-40 px-3 py-2" />
              <input value={newSheetUrl} onChange={(e) => setNewSheetUrl(e.target.value)} placeholder="Dán link Google Sheet hoặc ID..." className="qns-input flex-1 px-3 py-2" />
              <button type="submit" className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white inline-flex items-center gap-1 cursor-pointer">
                <Plus className="w-3.5 h-3.5" /> Thêm
              </button>
            </div>
          </form>
        </div>

        <form onSubmit={handleSaveSettings} className="qns-card p-5 space-y-3 text-xs">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Sliders className="w-4 h-4 text-amber-300" />
            Cấu hình cảnh báo tồn & lịch đồng bộ
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="cfg-thresh">Ngưỡng cảnh báo tồn thấp (bộ / size)</label>
              <input
                id="cfg-thresh"
                type="number"
                min="1"
                value={settings.low_stock_threshold || '5'}
                onChange={(e) => setSettings({ ...settings, low_stock_threshold: e.target.value })}
                className="qns-input w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="text-slate-300 block mb-1.5" htmlFor="cfg-int">Chu kỳ tự động đồng bộ (phút)</label>
              <input
                id="cfg-int"
                type="number"
                min="1"
                value={settings.auto_sync_interval_minutes || '15'}
                onChange={(e) => setSettings({ ...settings, auto_sync_interval_minutes: e.target.value })}
                className="qns-input w-full px-3 py-2"
              />
            </div>
          </div>
          <div className="flex justify-end pt-2">
            <button type="submit" className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold cursor-pointer">
              Lưu cấu hình
            </button>
          </div>
        </form>
      </div>

      {/* Coverage Report (R10) */}
      <div className="qns-card p-5 space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-white">Báo cáo độ phủ dữ liệu (Tab & Cột Google Sheet)</h2>
          <p className="text-xs text-slate-400">Hiển thị các tab đã ánh xạ và cảnh báo cột lạ / cột bắt buộc bị thiếu.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 text-slate-300">
                <th className="pb-2.5">Tên Tab Sheet</th>
                <th className="pb-2.5">Bảng đích</th>
                <th className="pb-2.5">Độ phủ</th>
                <th className="pb-2.5">Cột thiếu / Cột chưa ánh xạ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {(syncData?.mappings || []).map((m) => (
                <tr key={m.tab_name}>
                  <td className="py-2.5 font-medium text-white">{m.tab_name}</td>
                  <td className="py-2.5 font-mono text-sky-300">{m.target_table}</td>
                  <td className="py-2.5">
                    <StatusBadge code={m.last_coverage_pct >= 100 ? 'success' : 'partial'} label={`${m.last_coverage_pct}%`} />
                  </td>
                  <td className="py-2.5 text-slate-300">
                    {m.required_columns?.length > 0 && (
                      <span className="text-rose-300 mr-2">Thiếu cột bắt buộc: {m.required_columns.join(', ')}</span>
                    )}
                    {m.unmapped_columns?.length > 0 ? (
                      <span className="text-amber-300">Cột lạ: {m.unmapped_columns.join(', ')}</span>
                    ) : (
                      m.required_columns?.length === 0 && <span className="text-emerald-300">Đầy đủ 100%</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Sync Runs */}
      <div className="qns-card p-5 space-y-3">
        <h2 className="text-sm font-semibold text-white">Nhật ký các lần đồng bộ</h2>
        <div className="space-y-2 text-xs">
          {(syncData?.runs || []).map((r) => (
            <div key={r.id} className="p-3 rounded-xl bg-white/[0.02] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge code={r.status} label={getSyncStatusLabel(r.status)} />
                <span className="text-slate-200">{r.details || r.source_key}</span>
                <span className="text-slate-400">
                  (+{r.added_count} thêm · {r.updated_count} cập nhật · {r.conflict_count} ghi đè theo Sheet · {r.error_count} lỗi)
                </span>
              </div>
              <span className="text-slate-400 shrink-0">{formatDateTimeVN(r.finished_at)}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Raw Sheet Explorer (Admin-only) */}
      <div className="qns-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Table className="w-4 h-4 text-amber-300" />
            <h2 className="text-sm font-semibold text-white">Dữ liệu thô Google Sheets đối chiếu ({tabs.length} tabs)</h2>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelectedTabId(t.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer ${
                  activeTab?.id === t.id ? 'bg-amber-400 text-slate-950 font-semibold' : 'bg-white/5 text-slate-200 hover:bg-white/10'
                }`}
              >
                {t.sheet_name} ({t.row_count})
              </button>
            ))}
          </div>
        </div>

        {activeTab && (
          <div className="overflow-x-auto max-h-80 border border-white/10 rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-white/5 text-slate-200 sticky top-0">
                <tr>
                  {activeTab.headers.map((h, i) => (
                    <th key={i} className="p-2.5 font-medium whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {activeTab.rows.slice(0, 50).map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-white/[0.02]">
                    {activeTab.headers.map((h, cIdx) => (
                      <td key={cIdx} className="p-2.5 text-slate-300 max-w-xs truncate">
                        {row[h] !== null && row[h] !== undefined ? String(row[h]) : '—'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
