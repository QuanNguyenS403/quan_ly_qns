import React, { useState } from 'react';
import {
  Calculator,
  Bot,
  Users,
  Home,
  Search,
  Copy,
  Check,
  ExternalLink,
  Sparkles,
  FileSpreadsheet,
  Camera,
  Video,
} from 'lucide-react';

function normalizeUrl(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
  if (trimmed.startsWith('www.')) return `https://${trimmed}`;
  return null;
}

function LinkCell({ value, label }) {
  const url = normalizeUrl(value);
  if (!url) return <span className="text-slate-500">{value || '—'}</span>;
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 text-amber-300 hover:text-amber-200 underline underline-offset-2"
    >
      <span className="truncate max-w-[180px]">{label || url}</span>
      <ExternalLink className="w-3 h-3 shrink-0" />
    </a>
  );
}

export default function MasterOpsTab({ masterData }) {
  const [section, setSection] = useState('bot2');
  const [botSub, setBotSub] = useState('scripts'); // 'scripts' | 'insights'
  const [kolSub, setKolSub] = useState('kol'); // 'kol' | 'koc' | 'form' | 'trajob'
  const [q, setQ] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [copiedId, setCopiedId] = useState(null);

  if (!masterData) {
    return (
      <div className="bg-[#12151c] border border-white/10 rounded-2xl p-8 text-center text-xs text-slate-400">
        Đang tải dữ liệu Master Setup (Sheet 1)...
      </div>
    );
  }

  const {
    accounting,
    bot2,
    kols,
    kocs,
    lookbookModels,
    marketingLinks,
    homestays,
    jobDeliverables,
    sampleRegistrations,
    sampleFormUrl,
  } = masterData;

  const SECTIONS = [
    { id: 'bot2', label: `CSKH & Insight (${bot2?.insights?.length || 0} / ${bot2?.scripts?.length || 0})`, icon: Bot },
    { id: 'accounting', label: `Kế Toán & Giá Vốn (${accounting?.materials?.length || 0})`, icon: Calculator },
    { id: 'creators', label: `KOL / KOC / Affiliate (${kols.length + kocs.length})`, icon: Users },
    { id: 'studio', label: `Homestay, Lookbook & Marketing (${homestays.length})`, icon: Home },
  ];

  function copyText(id, text) {
    navigator.clipboard.writeText(text || '');
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  }

  const searchLower = q.trim().toLowerCase();

  // Filtered Bot 2 items
  const botItems = botSub === 'insights' ? bot2?.insights || [] : bot2?.scripts || [];
  const botCatKey = botSub === 'insights' ? 'Phân Loại Insight' : 'Phân Loại Kịch Bản';
  const botCategories = [...new Set(botItems.map((i) => i[botCatKey]).filter(Boolean))];
  const filteredBotItems = botItems.filter((item) => {
    if (categoryFilter && item[botCatKey] !== categoryFilter) return false;
    if (!searchLower) return true;
    return Object.values(item).some((v) => String(v || '').toLowerCase().includes(searchLower));
  });

  // Filtered creators
  const filteredKols = kols.filter(
    (r) => !searchLower || Object.values(r).some((v) => String(v || '').toLowerCase().includes(searchLower))
  );
  const filteredKocs = kocs.filter(
    (r) => !searchLower || Object.values(r).some((v) => String(v || '').toLowerCase().includes(searchLower))
  );
  const filteredForms = sampleRegistrations.filter(
    (r) => !searchLower || Object.values(r).some((v) => String(v || '').toLowerCase().includes(searchLower))
  );
  const filteredJobs = jobDeliverables.filter(
    (r) => !searchLower || Object.values(r).some((v) => String(v || '').toLowerCase().includes(searchLower))
  );

  // Filtered homestays
  const filteredHomestays = homestays.filter(
    (r) => !searchLower || Object.values(r).some((v) => String(v || '').toLowerCase().includes(searchLower))
  );

  return (
    <div className="space-y-5">
      {/* Top Section Switcher + Search */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {SECTIONS.map((s) => {
            const Icon = s.icon;
            const active = section === s.id;
            return (
              <button
                key={s.id}
                onClick={() => {
                  setSection(s.id);
                  setCategoryFilter('');
                }}
                className={`px-3.5 py-2 rounded-xl text-xs font-medium flex items-center gap-2 transition cursor-pointer ${
                  active
                    ? 'bg-amber-400 text-slate-950 font-semibold'
                    : 'bg-[#12151c] text-slate-300 border border-white/10 hover:bg-white/5'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{s.label}</span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full xl:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Tìm nhanh trong mục đang xem..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#12151c] border border-white/10 text-xs text-white focus:outline-none"
          />
        </div>
      </div>

      {/* SECTION 1: TELEGRAM BOT 2 (KHỐI 7 & KHỐI 8) */}
      {section === 'bot2' && (
        <div className="space-y-4">
          {/* Metrics Banner */}
          <div className="bg-[#12151c] border border-white/10 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4" />
                  Hệ thống CSKH & Insight Pyjama Nữ (telegram_bot_2)
                </div>
                <p className="text-xs text-slate-400 mt-1">{bot2?.banner || 'Chưa đồng bộ tab telegram_bot_2'}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {bot2?.statusBanner && (
                  <span className="px-3 py-1 rounded-lg bg-sky-500/15 text-sky-300 text-xs font-medium">
                    {bot2.statusBanner}
                  </span>
                )}
                {bot2?.lastSync && (
                  <span className="px-3 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 text-xs font-medium">
                    {bot2.lastSync}
                  </span>
                )}
              </div>
            </div>

            {bot2?.metrics?.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {bot2.metrics.map((m, idx) => (
                  <div key={idx} className="bg-[#0b0d12] border border-white/10 rounded-xl p-3.5">
                    <div className="text-[11px] text-slate-400">{m.label}</div>
                    <div className="text-lg font-bold text-white mt-1">
                      {m.value} <span className="text-xs font-normal text-slate-400">{m.unit}</span>
                    </div>
                    <div className="text-[11px] text-amber-300 mt-1">{m.status}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Khối 7 / Khối 8 Toggle + Category Filter */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex gap-2">
              <button
                onClick={() => {
                  setBotSub('scripts');
                  setCategoryFilter('');
                }}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                  botSub === 'scripts' ? 'bg-emerald-400 text-slate-950' : 'bg-[#12151c] text-slate-300 border border-white/10'
                }`}
              >
                Khối 8: Kịch bản Chốt đơn ({bot2?.scripts?.length || 0})
              </button>
              <button
                onClick={() => {
                  setBotSub('insights');
                  setCategoryFilter('');
                }}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                  botSub === 'insights' ? 'bg-sky-400 text-slate-950' : 'bg-[#12151c] text-slate-300 border border-white/10'
                }`}
              >
                Khối 7: Insight Khách hàng ({bot2?.insights?.length || 0})
              </button>
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-2 rounded-xl bg-[#12151c] border border-white/10 text-xs text-white"
            >
              <option value="">Tất cả phân loại ({botItems.length})</option>
              {botCategories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          {/* Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredBotItems.map((item, idx) => {
              const id = item['Mã ID'] || `${botSub}-${idx}`;
              if (botSub === 'scripts') {
                const scriptText = item['Kịch Bản Tư Vấn & Chốt Đơn (Mẫu Copy Gửi Khách)'] || '';
                return (
                  <div key={id} className="bg-[#12151c] border border-white/10 rounded-2xl p-5 flex flex-col justify-between gap-3">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded bg-white/5 text-amber-300 font-mono text-[11px]">{id}</span>
                          <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[11px] font-medium">
                            {item['Phân Loại Kịch Bản']}
                          </span>
                        </div>
                        <button
                          onClick={() => copyText(id, scriptText)}
                          className="px-2.5 py-1 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 text-amber-300 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                        >
                          {copiedId === id ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                          {copiedId === id ? 'Đã chép' : 'Copy mẫu'}
                        </button>
                      </div>

                      <div className="text-xs font-semibold text-white">{item['Tình Huống / Bối Cảnh Áp Dụng']}</div>
                      {item['Câu Nói Kích Hoạt Của Khách'] && (
                        <div className="text-xs text-rose-300/90 bg-rose-500/10 border border-rose-500/20 rounded-xl p-2.5">
                          <strong>Khách nói:</strong> “{item['Câu Nói Kích Hoạt Của Khách']}”
                        </div>
                      )}
                      <div className="text-xs text-slate-200 bg-[#0b0d12] border border-white/10 rounded-xl p-3 whitespace-pre-wrap leading-relaxed">
                        {scriptText}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-white/10 text-[11px] text-slate-400 space-y-1">
                      {item['Đòn Bẩy Tâm Lý (Psychological Trigger)'] && (
                        <div><strong className="text-slate-300">Đòn bẩy:</strong> {item['Đòn Bẩy Tâm Lý (Psychological Trigger)']}</div>
                      )}
                      {item['Mẹo Chốt Đơn Thực Chiến Cho CSKH'] && (
                        <div><strong className="text-amber-300">Mẹo chốt:</strong> {item['Mẹo Chốt Đơn Thực Chiến Cho CSKH']}</div>
                      )}
                    </div>
                  </div>
                );
              }

              return (
                <div key={id} className="bg-[#12151c] border border-white/10 rounded-2xl p-5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-white/5 text-sky-300 font-mono text-[11px]">{id}</span>
                      <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 text-[11px] font-medium">
                        {item['Phân Loại Insight']}
                      </span>
                    </div>
                    <span className="text-[11px] text-amber-300">{item['Tần Suất Bắt Gặp']}</span>
                  </div>
                  <div className="text-xs font-semibold text-white">{item['Chủ Đề Cốt Lõi']}</div>
                  <div className="text-xs text-slate-200 bg-[#0b0d12] border border-white/10 rounded-xl p-3">
                    “{item['Nội Dung Câu Hỏi / Băn Khoăn / Nỗi Đau Thực Tế']}”
                  </div>
                  <div className="text-[11px] text-slate-400 space-y-1">
                    <div><strong className="text-slate-300">Tâm lý:</strong> {item['Tâm Lý & Cảm Xúc Khách Hàng']}</div>
                    <div><strong className="text-slate-300">Động cơ ẩn sâu:</strong> {item['Mổ Xẻ Động Cơ Ẩn Sâu']}</div>
                    <div className="text-emerald-300"><strong>Giải pháp tư vấn:</strong> {item['Giải Pháp & Hướng Tư Vấn Cho Shop']}</div>
                    <div className="text-slate-500">Nguồn: {item['Nền Tảng Thu Thập']}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SECTION 2: KẾ TOÁN & GIÁ VỐN */}
      {section === 'accounting' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="bg-[#12151c] border border-amber-500/25 rounded-2xl p-5 flex flex-col justify-center">
              <div className="text-xs uppercase tracking-wider text-slate-400">Tổng Tất Toán (Sheet Kế Toán)</div>
              <div className="text-3xl font-bold text-amber-300 mt-2">{accounting?.totalSettlement || '—'}</div>
              <div className="text-xs text-slate-400 mt-2">{accounting?.materials?.length || 0} hạng mục chi phí nguyên vật liệu, gia công, media, ads</div>
            </div>

            <div className="lg:col-span-2 bg-[#12151c] border border-white/10 rounded-2xl p-5">
              <h3 className="text-sm font-semibold text-white mb-3">Giá vốn sản xuất theo mẫu Pyjama</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-slate-400">
                      <th className="pb-2">Sản phẩm (Pyjama)</th>
                      <th className="pb-2">Số lượng</th>
                      <th className="pb-2">Đơn giá vốn</th>
                      <th className="pb-2">Tổng tiền</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {(accounting?.unitCosts || []).map((u, i) => (
                      <tr key={i}>
                        <td className="py-2.5 font-semibold text-white">{u.product}</td>
                        <td className="py-2.5 text-slate-300">{u.qty} bộ</td>
                        <td className="py-2.5 text-emerald-300">{u.unitPrice}</td>
                        <td className="py-2.5 text-amber-300 font-semibold">{u.total}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="bg-[#12151c] border border-white/10 rounded-2xl p-5">
            <h3 className="text-sm font-semibold text-white mb-3">Bảng kê Nguyên Vật Liệu & Chi phí vận hành</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-slate-400">
                    <th className="pb-2.5">Hạng mục / NVL</th>
                    <th className="pb-2.5">Xưởng / NCC</th>
                    <th className="pb-2.5">Đơn vị</th>
                    <th className="pb-2.5">Số lượng</th>
                    <th className="pb-2.5">Đơn giá</th>
                    <th className="pb-2.5">Thành tiền</th>
                    <th className="pb-2.5">Đã sử dụng</th>
                    <th className="pb-2.5">Tồn kho</th>
                    <th className="pb-2.5">Ghi chú</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {(accounting?.materials || [])
                    .filter((m) => !searchLower || `${m.item} ${m.supplier} ${m.note}`.toLowerCase().includes(searchLower))
                    .map((m, idx) => (
                      <tr key={idx} className="hover:bg-white/[0.02]">
                        <td className="py-2.5 font-medium text-white">{m.item}</td>
                        <td className="py-2.5 text-slate-300">{m.supplier}</td>
                        <td className="py-2.5 text-slate-400">{m.unit}</td>
                        <td className="py-2.5 text-slate-300">{m.qty !== '' ? m.qty : '—'}</td>
                        <td className="py-2.5 text-slate-300">{m.unitPrice || '—'}</td>
                        <td className="py-2.5 text-amber-300 font-semibold">{m.amount || '—'}</td>
                        <td className="py-2.5 text-slate-400">{m.used || '—'}</td>
                        <td className="py-2.5 text-slate-400">{m.stock !== '' ? m.stock : '—'}</td>
                        <td className="py-2.5 text-slate-400">{m.note || '—'}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 3: KOL / KOC / FORM / TRẢ JOB */}
      {section === 'creators' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'kol', label: `KOL (${kols.length})` },
              { id: 'koc', label: `KOC FastMoss (${kocs.length})` },
              { id: 'form', label: `Form Đăng Ký Mẫu (${sampleRegistrations.length})` },
              { id: 'trajob', label: `Trả Job (${jobDeliverables.length})` },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setKolSub(t.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                  kolSub === t.id ? 'bg-amber-400 text-slate-950' : 'bg-[#12151c] text-slate-300 border border-white/10'
                }`}
              >
                {t.label}
              </button>
            ))}
            {kolSub === 'form' && (
              <a
                href={sampleFormUrl}
                target="_blank"
                rel="noreferrer"
                className="ml-auto px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs text-amber-300 inline-flex items-center gap-1.5 border border-white/10"
              >
                Mở Google Form gốc <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>

          <div className="bg-[#12151c] border border-white/10 rounded-2xl p-5 overflow-x-auto max-h-[600px]">
            {kolSub === 'kol' && (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/10 text-slate-400">
                  <tr>
                    <th className="pb-2.5 pr-3">STT</th>
                    <th className="pb-2.5 pr-3">Tên KOL</th>
                    <th className="pb-2.5 pr-3">Instagram</th>
                    <th className="pb-2.5 pr-3">TikTok</th>
                    <th className="pb-2.5 pr-3">Lĩnh vực</th>
                    <th className="pb-2.5">Ghi chú</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {filteredKols.map((r, i) => (
                    <tr key={i} className="hover:bg-white/[0.02]">
                      <td className="py-2.5 pr-3 text-slate-400">{r['STT']}</td>
                      <td className="py-2.5 pr-3 font-semibold text-white">{r['Tên Trong Danh Sách']}</td>
                      <td className="py-2.5 pr-3"><LinkCell value={r['Instagram']} label="Instagram" /></td>
                      <td className="py-2.5 pr-3"><LinkCell value={r['Tiktok']} label="TikTok" /></td>
                      <td className="py-2.5 pr-3 text-slate-300">{r['Lĩnh Vực / Nội Dung']}</td>
                      <td className="py-2.5 text-slate-400">{r['Ghi Chú'] || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {kolSub === 'koc' && (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/10 text-slate-400">
                  <tr>
                    <th className="pb-2.5 pr-3">STT</th>
                    <th className="pb-2.5 pr-3">Tên kênh</th>
                    <th className="pb-2.5 pr-3">TikTok ID</th>
                    <th className="pb-2.5 pr-3">Followers</th>
                    <th className="pb-2.5 pr-3">GMV 28 ngày</th>
                    <th className="pb-2.5 pr-3">Ngành hàng</th>
                    <th className="pb-2.5 pr-3">Link</th>
                    <th className="pb-2.5">Ghi chú</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {filteredKocs.map((r, i) => (
                    <tr key={i} className="hover:bg-white/[0.02]">
                      <td className="py-2.5 pr-3 text-slate-400">{r['STT']}</td>
                      <td className="py-2.5 pr-3 font-semibold text-white">{r['Tên kênh']}</td>
                      <td className="py-2.5 pr-3 font-mono text-sky-300">{r['TikTok ID']}</td>
                      <td className="py-2.5 pr-3 text-slate-200">{r['Followers']}</td>
                      <td className="py-2.5 pr-3 text-emerald-300 font-semibold">{r['GMV 28 ngày (FastMoss)']}</td>
                      <td className="py-2.5 pr-3 text-slate-300 max-w-xs">{r['Ngành hàng / Sản phẩm chính']}</td>
                      <td className="py-2.5 pr-3"><LinkCell value={r['Link kênh TikTok']} label="Kênh TikTok" /></td>
                      <td className="py-2.5 text-slate-400">{r['Ghi chú'] || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {kolSub === 'form' && (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/10 text-slate-400">
                  <tr>
                    <th className="pb-2.5 pr-3">Thời gian</th>
                    <th className="pb-2.5 pr-3">ID TikTok</th>
                    <th className="pb-2.5 pr-3">Họ tên</th>
                    <th className="pb-2.5 pr-3">Zalo</th>
                    <th className="pb-2.5 pr-3">GMV 30d</th>
                    <th className="pb-2.5 pr-3">Sản phẩm chọn</th>
                    <th className="pb-2.5 pr-3">Content kênh</th>
                    <th className="pb-2.5 pr-3">Ý tưởng Content QNS</th>
                    <th className="pb-2.5 pr-3">Reup Meta</th>
                    <th className="pb-2.5">Minh chứng</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {filteredForms.map((r, i) => (
                    <tr key={i} className="hover:bg-white/[0.02]">
                      <td className="py-2.5 pr-3 text-slate-400 whitespace-nowrap">{r['Dấu thời gian']}</td>
                      <td className="py-2.5 pr-3 font-mono text-sky-300">
                        <LinkCell value={r['Link kênh TikTok của bạn']} label={r['ID Tikotk của bạn'] || 'TikTok'} />
                      </td>
                      <td className="py-2.5 pr-3 text-white">{r['Họ và tên'] || '—'}</td>
                      <td className="py-2.5 pr-3 text-slate-300">{r['Số điện thoại Zalo ( mở công khai )'] || '—'}</td>
                      <td className="py-2.5 pr-3 text-emerald-300 font-medium">
                        {r['GMV 30 ngày gần nhất ( ví dụ: 30.000.000) kèm ảnh minh chứng ở dưới'] || '—'}
                      </td>
                      <td className="py-2.5 pr-3 text-amber-300">
                        {r['Chọn sản phẩm trải nghiệm ( có thể chọn 1 trong 2 hoặc cả 2 )'] || '—'}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-300">
                        {r['Content của kênh bạn ?'] || '—'}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-300 max-w-xs">
                        {r['Bạn sẽ sử dụng content nào đối với sản phẩm pyjama của QuanNguyenS? ( brief qua ý tưởng content ở mục khác )'] ||
                          Object.entries(r).find(([k]) => k.includes('sử dụng content nào'))?.[1] ||
                          '—'}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-300">
                        {r['Bạn có thể Reup qua Meta ( Facebook or IG or Thread) không? \nSẼ ĐƯỢC ƯU TIÊN NHẬN MẪU'] ||
                          Object.entries(r).find(([k]) => k.includes('Reup qua Meta'))?.[1] ||
                          '—'}
                      </td>
                      <td className="py-2.5">
                        <LinkCell value={r['Ảnh minh chứng GMV']} label="Ảnh GMV" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {kolSub === 'trajob' && (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/10 text-slate-400">
                  <tr>
                    <th className="pb-2.5 pr-3">Họ và Tên</th>
                    <th className="pb-2.5 pr-3">Sản phẩm</th>
                    <th className="pb-2.5 pr-3">SĐT</th>
                    <th className="pb-2.5 pr-3">Địa chỉ</th>
                    <th className="pb-2.5 pr-3">TikTok ID</th>
                    <th className="pb-2.5 pr-3">Link Video / Kênh</th>
                    <th className="pb-2.5 pr-3">Facebook</th>
                    <th className="pb-2.5">Instagram</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {filteredJobs.map((r, i) => (
                    <tr key={i} className="hover:bg-white/[0.02]">
                      <td className="py-2.5 pr-3 font-semibold text-white">{r['Họ và Tên'] || '↳ (Bổ sung link)'}</td>
                      <td className="py-2.5 pr-3 text-amber-300">{r['Loại Sản Phẩm'] || '—'}</td>
                      <td className="py-2.5 pr-3 text-slate-300">{r['Số Điện Thoại'] || '—'}</td>
                      <td className="py-2.5 pr-3 text-slate-400 max-w-xs">{r['Địa Chỉ'] || '—'}</td>
                      <td className="py-2.5 pr-3 font-mono text-sky-300">{r['Tiktok'] || '—'}</td>
                      <td className="py-2.5 pr-3">
                        <LinkCell value={r['Link Tiktok']} label="Video TikTok" />
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="flex flex-col gap-1">
                          {r['Facebook'] && <LinkCell value={r['Facebook']} label="FB Profile" />}
                          {r['Link Fb'] && <LinkCell value={r['Link Fb']} label="Link FB" />}
                          {!r['Facebook'] && !r['Link Fb'] && <span className="text-slate-500">—</span>}
                        </div>
                      </td>
                      <td className="py-2.5">
                        <div className="flex flex-col gap-1">
                          {r['Instagram'] && <LinkCell value={r['Instagram']} label="IG Profile" />}
                          {r['Link ig'] && <LinkCell value={r['Link ig']} label="Link IG" />}
                          {!r['Instagram'] && !r['Link ig'] && <span className="text-slate-500">—</span>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* SECTION 4: HOMESTAY, LOOKBOOK & MARKETING */}
      {section === 'studio' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Mẫu Lookbook */}
            <div className="bg-[#12151c] border border-white/10 rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Camera className="w-4 h-4 text-amber-300" />
                Mẫu Lookbook ({lookbookModels.length})
              </div>
              <div className="space-y-2.5">
                {lookbookModels.map((m, i) => (
                  <div key={i} className="p-3.5 rounded-xl bg-[#0b0d12] border border-white/10 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="font-semibold text-white">{m['Quản Lý']}</div>
                      <div className="text-slate-400 mt-0.5">
                        Liên hệ: {m['Liên Hệ'] || '—'} · Chi phí: <strong className="text-amber-300">{m['Chi Phí']}</strong>
                      </div>
                    </div>
                    <LinkCell value={m['Sản Phẩm']} label="Thư mục Drive" />
                  </div>
                ))}
              </div>
            </div>

            {/* Marketing Links */}
            <div className="bg-[#12151c] border border-white/10 rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <FileSpreadsheet className="w-4 h-4 text-emerald-300" />
                Tài liệu Marketing Plans ({marketingLinks.length})
              </div>
              <div className="space-y-2.5">
                {marketingLinks.map((m, i) => (
                  <div key={i} className="p-3.5 rounded-xl bg-[#0b0d12] border border-white/10 flex items-center justify-between gap-3 text-xs">
                    <span className="font-semibold text-white">{m.label}</span>
                    <LinkCell value={m.url} label="Mở Google Sheet" />
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Homestay Studio List */}
          <div className="bg-[#12151c] border border-white/10 rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Video className="w-4 h-4 text-sky-300" />
              Danh sách Homestay / Studio chụp Lookbook & Feedback ({filteredHomestays.length})
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredHomestays.map((h, i) => (
                <div key={i} className="p-4 rounded-xl bg-[#0b0d12] border border-white/10 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-semibold text-white">{h['Tên Homestay']}</div>
                    {h['Đã Đi'] && (
                      <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px] shrink-0">
                        Đã đi: {h['Đã Đi']}
                      </span>
                    )}
                  </div>
                  <div className="text-slate-400">{h['Địa Chỉ']}</div>
                  <div className="flex flex-wrap gap-3 text-[11px]">
                    {h['Số Điện Thoại'] && <span className="text-sky-300">SĐT: {h['Số Điện Thoại']}</span>}
                    {h['Chi Phí'] && <span className="text-amber-300">{h['Chi Phí']}</span>}
                  </div>
                  {h['Mô Tả'] && <p className="text-slate-300 leading-relaxed">{h['Mô Tả']}</p>}
                  <div className="flex flex-wrap gap-3 pt-1">
                    {normalizeUrl(h['Link Threads']) && <LinkCell value={h['Link Threads']} label="Threads" />}
                    {normalizeUrl(h['Link Instagram']) && <LinkCell value={h['Link Instagram']} label="Instagram" />}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
