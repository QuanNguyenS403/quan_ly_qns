import React, { useState, useEffect, useCallback } from 'react';
import { KeyRound, Plus, Copy, Check, Ban, AlertTriangle, BookOpen } from 'lucide-react';
import { apiFetch, formatDateTimeVN } from '../api';
import DetailDrawer from '../components/ui/DetailDrawer';
import { LoadingSkeleton, ErrorState, StatusBadge } from '../components/ui/StateBlocks';

export default function SystemApiKeysPage() {
  const [subTab, setSubTab] = useState('keys');
  const [keys, setKeys] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ name: '', system_name: 'apps_script' });
  const [newlyCreatedKey, setNewlyCreatedKey] = useState('');
  const [copied, setCopied] = useState(false);
  const [revokingKey, setRevokingKey] = useState(null);
  const [revokingBusy, setRevokingBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch('/api/api-keys');
      setKeys(res.keys || []);
    } catch (err) {
      setError(err.message || 'Không thể tải danh sách khoá API');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleCreate(e) {
    e.preventDefault();
    const res = await apiFetch('/api/api-keys', {
      method: 'POST',
      body: JSON.stringify(form),
    });
    setNewlyCreatedKey(res.rawKey || '');
    setForm({ name: '', system_name: 'apps_script' });
    load();
  }

  async function confirmRevoke() {
    if (!revokingKey) return;
    setRevokingBusy(true);
    try {
      await apiFetch(`/api/api-keys/${revokingKey.id}/revoke`, { method: 'POST' });
      setRevokingKey(null);
      load();
    } catch (err) {
      alert(err.message);
    } finally {
      setRevokingBusy(false);
    }
  }

  function copyNewKey() {
    if (!newlyCreatedKey) return;
    navigator.clipboard.writeText(newlyCreatedKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  if (loading && keys.length === 0) return <LoadingSkeleton rows={4} />;
  if (error && keys.length === 0) return <ErrorState message={error} onRetry={load} />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSubTab('keys')}
          className={`px-3.5 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 border cursor-pointer ${
            subTab === 'keys'
              ? 'bg-amber-400/15 border-amber-400/40 text-amber-300'
              : 'bg-[#12151c] border-white/10 text-slate-300'
          }`}
        >
          <KeyRound className="w-3.5 h-3.5" /> Kết nối ứng dụng ({keys.filter((k) => k.is_active === 1).length} đang bật)
        </button>
        <button
          type="button"
          onClick={() => setSubTab('docs')}
          className={`px-3.5 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 border cursor-pointer ${
            subTab === 'docs'
              ? 'bg-amber-400/15 border-amber-400/40 text-amber-300'
              : 'bg-[#12151c] border-white/10 text-slate-300'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" /> Hướng dẫn tích hợp Webhook
        </button>
      </div>

      {subTab === 'keys' ? (
        <div className="space-y-6">
          {newlyCreatedKey && (
            <div className="p-4 rounded-2xl bg-amber-500/15 border border-amber-400/40 space-y-2 text-xs">
              <div className="flex items-center gap-2 text-amber-300 font-semibold">
                <AlertTriangle className="w-4 h-4" />
                Khoá API mới đã được tạo — chỉ hiển thị một lần duy nhất! Hãy sao chép và lưu lại ngay:
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-[#0b0d12] border border-white/15">
                <code className="text-emerald-300 font-mono break-all">{newlyCreatedKey}</code>
                <button
                  type="button"
                  onClick={copyNewKey}
                  className="px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Đã chép' : 'Sao chép khoá'}
                </button>
              </div>
            </div>
          )}

          {/* Create Key */}
          <div className="qns-card p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <KeyRound className="w-4 h-4 text-amber-300" />
              Cấp khoá mới cho ứng dụng kết nối
            </div>
            <form onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <input
                required
                placeholder="Tên gợi nhớ (VD: Apps Script Đơn Hàng)"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="qns-input px-3 py-2"
              />
              <select
                value={form.system_name}
                onChange={(e) => setForm({ ...form, system_name: e.target.value })}
                className="qns-input px-3 py-2"
              >
                <option value="apps_script">Google Apps Script</option>
                <option value="website">Website quannguyens.com</option>
                <option value="chatbot">Chatbot AI</option>
                <option value="external">Hệ thống khác</option>
              </select>
              <button
                type="submit"
                className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Tạo khoá mới
              </button>
            </form>
          </div>

          {/* Keys List */}
          <div className="qns-card p-5 space-y-3">
            <h2 className="text-sm font-semibold text-white">Danh sách kết nối ({keys.length})</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-slate-300">
                    <th className="pb-2.5">Tên kết nối</th>
                    <th className="pb-2.5">Hệ thống</th>
                    <th className="pb-2.5">Tiền tố</th>
                    <th className="pb-2.5">Trạng thái</th>
                    <th className="pb-2.5">Dùng gần nhất</th>
                    <th className="pb-2.5 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {keys.map((k) => (
                    <tr key={k.id}>
                      <td className="py-3 font-semibold text-white">{k.name}</td>
                      <td className="py-3 font-mono text-sky-300">{k.system_name}</td>
                      <td className="py-3 font-mono text-slate-300">{k.key_prefix}••••••••</td>
                      <td className="py-3">
                        <StatusBadge code={k.is_active ? 'success' : 'error'} label={k.is_active ? 'Đang hoạt động' : 'Đã thu hồi'} />
                      </td>
                      <td className="py-3 text-slate-400">{k.last_used_at ? formatDateTimeVN(k.last_used_at) : 'Chưa sử dụng'}</td>
                      <td className="py-3 text-right">
                        {k.is_active === 1 && (
                          <button
                            type="button"
                            onClick={() => setRevokingKey(k)}
                            className="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Ban className="w-3.5 h-3.5" /> Thu hồi
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="qns-card p-5 space-y-3 text-xs">
          <h2 className="text-sm font-semibold text-white">Tài liệu Webhook Push API (12 loại dữ liệu & tín hiệu)</h2>
          <div className="p-3 rounded-xl bg-[#0b0d12] border border-white/10 space-y-1.5">
            <div><span className="text-slate-400">Endpoint:</span> <code className="text-amber-300">POST {window.location.origin}/api/sync/webhook</code></div>
            <div><span className="text-slate-400">Headers:</span> <code className="text-emerald-300">x-api-key: &lt;KHOA_API&gt;</code> · <code className="text-sky-300">Idempotency-Key: &lt;MA_CHONG_TRUNG&gt;</code></div>
            <div className="text-slate-300 pt-1 leading-relaxed">
              Loại hỗ trợ (<code>type</code>): <code>trigger_sync</code> (tín hiệu kéo ngay từ Sheet riêng tư), <code>order</code>, <code>order_items</code>, <code>product</code>, <code>customer</code>, <code>task</code>, <code>note</code>, <code>creator</code>, <code>cost_item</code>, <code>cskh_script</code>, <code>cskh_insight</code>, <code>content_item</code>.
            </div>
          </div>
          <div className="text-slate-400">Tài liệu chi tiết và mã mẫu Google Apps Script được lưu tại <code>docs/api.md</code>.</div>
        </div>
      )}

      <DetailDrawer
        open={Boolean(revokingKey)}
        onClose={() => setRevokingKey(null)}
        title="Xác nhận thu hồi khoá API"
        subtitle={revokingKey?.name}
      >
        {revokingKey && (
          <div className="space-y-4 text-xs">
            <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-200 space-y-1.5">
              <div className="font-semibold text-sm flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-300" />
                Tác động ngay lập tức
              </div>
              <p>
                Hệ thống <strong>{revokingKey.system_name}</strong> đang dùng khoá <code>{revokingKey.key_prefix}••••</code> ({revokingKey.name}) sẽ bị từ chối mọi yêu cầu đẩy dữ liệu vào Webhook ngay sau khi xác nhận.
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRevokingKey(null)}
                className="px-4 py-2 rounded-xl bg-white/5 text-slate-200 cursor-pointer"
              >
                Huỷ
              </button>
              <button
                type="button"
                disabled={revokingBusy}
                onClick={confirmRevoke}
                className="px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-semibold cursor-pointer"
              >
                {revokingBusy ? 'Đang thu hồi...' : 'Xác nhận thu hồi'}
              </button>
            </div>
          </div>
        )}
      </DetailDrawer>
    </div>
  );
}
