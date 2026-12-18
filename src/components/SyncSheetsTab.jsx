import React, { useState, useEffect } from 'react';
import {
  RefreshCw,
  Globe,
  Upload,
  Key,
  Copy,
  Check,
  ExternalLink,
  AlertTriangle,
  CheckCircle2,
  Table,
  Plus,
} from 'lucide-react';
import { apiFetch } from '../api';

export default function SyncSheetsTab({ onRefreshAll, currentUser }) {
  const [syncData, setSyncData] = useState(null);
  const [tabs, setTabs] = useState([]);
  const [selectedTabId, setSelectedTabId] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [syncingWeb, setSyncingWeb] = useState(false);
  const [copied, setCopied] = useState(false);
  const [newSheetUrl, setNewSheetUrl] = useState('');
  const [newSheetName, setNewSheetName] = useState('');
  const [uploadTargetId, setUploadTargetId] = useState('1TnpncVKRa66Rjb_IFq_-W5yAWS-Lyvb8sQYBjHQCJec');
  const [statusMsg, setStatusMsg] = useState('');

  async function load() {
    const [s, t] = await Promise.all([apiFetch('/api/sync/status'), apiFetch('/api/sheets/tabs')]);
    setSyncData(s);
    setTabs(t.tabs || []);
    if (t.tabs?.length > 0 && !selectedTabId) {
      setSelectedTabId(t.tabs[0].id);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleSyncSheets(spreadsheetId) {
    setSyncing(true);
    setStatusMsg('');
    try {
      const res = await apiFetch('/api/sync/sheets', {
        method: 'POST',
        body: JSON.stringify(spreadsheetId ? { spreadsheetId } : {}),
      });
      const summary = res.results.map((r) => `${r.spreadsheetId.slice(0, 8)}...: ${r.status}`).join(' | ');
      setStatusMsg(`Kết quả đồng bộ: ${summary}`);
      await load();
      onRefreshAll();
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
      onRefreshAll();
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
        onRefreshAll();
      } catch (err) {
        setStatusMsg(`Lỗi upload: ${err.message}`);
      } finally {
        e.target.value = '';
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleRegenerateKey() {
    if (!confirm('Tạo lại Webhook API Key mới? Key cũ sẽ ngừng hoạt động ngay lập tức.')) return;
    try {
      const res = await apiFetch('/api/sync/regenerate-key', { method: 'POST' });
      setSyncData((prev) => (prev ? { ...prev, webhookKey: res.webhookKey } : prev));
      setStatusMsg('Đã tạo mới Webhook API Key.');
    } catch (err) {
      setStatusMsg(`Lỗi: ${err.message}`);
    }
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
    await load();
  }

  function copyWebhook() {
    if (!syncData?.webhookKey) return;
    navigator.clipboard.writeText(syncData.webhookKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  const activeTab = tabs.find((t) => t.id === selectedTabId) || tabs[0];

  return (
    <div className="space-y-6">
      {statusMsg && (
        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-200 text-xs">
          {statusMsg}
        </div>
      )}

      {/* Actions Header */}
      <div className="flex flex-wrap items-center gap-3">
        <button
          onClick={() => handleSyncSheets()}
          disabled={syncing}
          className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold flex items-center gap-2 cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
          {syncing ? 'Đang đồng bộ Google Sheets...' : 'Đồng bộ tất cả Google Sheets'}
        </button>
        <button
          onClick={handleSyncWebsite}
          disabled={syncingWeb}
          className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-white text-xs font-semibold border border-white/10 flex items-center gap-2 cursor-pointer disabled:opacity-60"
        >
          <Globe className={`w-4 h-4 text-sky-300 ${syncingWeb ? 'animate-spin' : ''}`} />
          {syncingWeb ? 'Đang quét sitemap...' : 'Đồng bộ Sitemap quannguyens.com'}
        </button>
      </div>

      {/* Configured Google Sheets */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {(syncData?.sources || []).map((src) => {
          const ok = src.last_status === 'success';
          return (
            <div key={src.spreadsheet_id} className="bg-[#12151c] border border-white/10 rounded-2xl p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    {ok ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                    )}
                    <h3 className="text-sm font-semibold text-white">{src.name}</h3>
                  </div>
                  <div className="text-[11px] font-mono text-slate-400 mt-1 break-all">{src.spreadsheet_id}</div>
                </div>
                <a
                  href={src.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs text-amber-300 hover:text-amber-200 inline-flex items-center gap-1 shrink-0"
                >
                  Mở Sheet <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              <div className="text-xs text-slate-300 bg-[#0b0d12] rounded-xl p-3 border border-white/5">
                <div>Trạng thái: <strong className={ok ? 'text-emerald-300' : 'text-amber-300'}>{src.last_status}</strong></div>
                <div className="text-slate-400 mt-1">{src.last_message}</div>
                {src.last_synced_at && <div className="text-[11px] text-slate-500 mt-1">Lần cuối: {src.last_synced_at}</div>}
              </div>

              <div className="flex items-center justify-between pt-1">
                <button
                  onClick={() => handleSyncSheets(src.spreadsheet_id)}
                  className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-slate-200 cursor-pointer"
                >
                  Đồng bộ riêng sheet này
                </button>
                <span className="text-xs text-slate-400">{src.row_count} dòng</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Upload .xlsx fallback + Add Sheet + Webhook API */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[#12151c] border border-white/10 rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Upload className="w-4 h-4 text-amber-300" />
            Nạp file Excel (.xlsx) thủ công / Thêm Google Sheet mới
          </div>
          <p className="text-xs text-slate-400">
            Nếu Sheet 1 đang để chế độ riêng tư (HTTP 401), bạn có thể tải về dạng <code>.xlsx</code> từ Google Sheets rồi upload trực tiếp vào đây để đồng bộ toàn bộ các tab.
          </p>
          <div className="flex flex-col sm:flex-row gap-2 text-xs">
            <select
              value={uploadTargetId}
              onChange={(e) => setUploadTargetId(e.target.value)}
              className="flex-1 px-3 py-2 rounded-xl bg-[#0b0d12] border border-white/10 text-white"
            >
              {(syncData?.sources || []).map((s) => (
                <option key={s.spreadsheet_id} value={s.spreadsheet_id}>
                  {s.name}
                </option>
              ))}
            </select>
            <label className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold cursor-pointer text-center">
              Chọn file .xlsx
              <input type="file" accept=".xlsx,.xls" onChange={handleUploadXlsx} className="hidden" />
            </label>
          </div>

          <form onSubmit={handleAddSource} className="pt-3 border-t border-white/10 space-y-2 text-xs">
            <div className="font-medium text-slate-300">Thêm Google Sheet URL khác</div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                value={newSheetName}
                onChange={(e) => setNewSheetName(e.target.value)}
                placeholder="Tên gợi nhớ..."
                className="sm:w-40 px-3 py-2 rounded-xl bg-[#0b0d12] border border-white/10 text-white"
              />
              <input
                value={newSheetUrl}
                onChange={(e) => setNewSheetUrl(e.target.value)}
                placeholder="Dán link Google Sheet hoặc ID..."
                className="flex-1 px-3 py-2 rounded-xl bg-[#0b0d12] border border-white/10 text-white"
              />
              <button type="submit" className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white flex items-center gap-1 cursor-pointer">
                <Plus className="w-3.5 h-3.5" /> Thêm
              </button>
            </div>
          </form>
        </div>

        {/* Webhook Push API */}
        <div className="bg-[#12151c] border border-white/10 rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Key className="w-4 h-4 text-emerald-300" />
            API Push Dữ Liệu Tự Động (Webhook)
          </div>
          <p className="text-xs text-slate-400">
            Cắm endpoint này vào Google Apps Script (<code>onEdit</code>) hoặc backend <code>quannguyens.com</code> để tự động đẩy đơn hàng, sản phẩm, ghi chú mới nhất lên Dashboard.
          </p>
          <div className="bg-[#0b0d12] border border-white/10 rounded-xl p-3 text-xs space-y-2">
            <div>
              <span className="text-slate-400">Endpoint: </span>
              <code className="text-amber-300">POST {window.location.origin}/api/sync/webhook</code>
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="truncate">
                <span className="text-slate-400">Header x-api-key: </span>
                <code className="text-emerald-300">{syncData?.webhookKey || '...'}</code>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={copyWebhook}
                  className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Đã chép' : 'Copy Key'}
                </button>
                {currentUser?.role === 'admin' && (
                  <button
                    onClick={handleRegenerateKey}
                    className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-amber-300 inline-flex items-center gap-1 cursor-pointer"
                    title="Tạo lại key mới"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Đổi Key
                  </button>
                )}
              </div>
            </div>
          </div>
          <pre className="bg-[#0b0d12] border border-white/10 rounded-xl p-3 text-[11px] text-slate-300 overflow-x-auto">
{`{
  "type": "order", // hoặc "product" | "note"
  "data": {
    "order_code": "QNS-NEW-001",
    "customer_name": "Khách hàng A",
    "total_amount": 698000,
    "order_status": "CONFIRMED"
  }
}`}
          </pre>
        </div>
      </div>

      {/* Dynamic Sheet Explorer */}
      <div className="bg-[#12151c] border border-white/10 rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Table className="w-4 h-4 text-amber-300" />
            <h3 className="text-sm font-semibold text-white">Trình xem dữ liệu thô từ Google Sheets ({tabs.length} tabs)</h3>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {tabs.map((t) => (
              <button
                key={t.id}
                onClick={() => setSelectedTabId(t.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer ${
                  activeTab?.id === t.id
                    ? 'bg-amber-400 text-slate-950 font-semibold'
                    : 'bg-white/5 text-slate-300 hover:bg-white/10'
                }`}
              >
                {t.sheet_name} ({t.row_count})
              </button>
            ))}
          </div>
        </div>

        {activeTab ? (
          <div className="overflow-x-auto max-h-96 border border-white/10 rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-white/5 text-slate-300 sticky top-0">
                <tr>
                  {activeTab.headers.map((h, i) => (
                    <th key={i} className="p-2.5 font-medium whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {activeTab.rows.map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-white/[0.02]">
                    {activeTab.headers.map((h, cIdx) => (
                      <td key={cIdx} className="p-2.5 text-slate-300 max-w-xs truncate" title={String(row[h] ?? '')}>
                        {row[h] !== null && row[h] !== undefined ? String(row[h]) : '—'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-xs text-slate-500 py-6 text-center">Chưa có tab nào được đồng bộ.</div>
        )}
      </div>

      {/* Sync Logs */}
      <div className="bg-[#12151c] border border-white/10 rounded-2xl p-5">
        <h3 className="text-sm font-semibold text-white mb-3">Lịch sử đồng bộ gần đây</h3>
        <div className="space-y-2 text-xs">
          {(syncData?.logs || []).slice(0, 10).map((l) => (
            <div key={l.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 p-2.5 rounded-xl bg-white/[0.02] border border-white/5">
              <div className="flex items-center gap-2">
                <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${l.status === 'success' ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300'}`}>
                  {l.status}
                </span>
                <span className="font-mono text-slate-400">{l.source_type}</span>
                <span className="text-slate-200">{l.details}</span>
              </div>
              <span className="text-slate-500 shrink-0">{l.created_at}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
