import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../api';
import PageHeader from '../components/ui/PageHeader';
import { EmptyState, LoadingSkeleton } from '../components/ui/StateBlocks';

export default function SectionPlaceholderPage({ groupLabel, title, description, noteCategories = [] }) {
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch('/api/notes');
      const filtered = (data.notes || []).filter((n) => noteCategories.includes(n.category));
      setNotes(filtered);
    } catch {
      setNotes([]);
    } finally {
      setLoading(false);
    }
  }, [noteCategories]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-5">
      <PageHeader groupLabel={groupLabel} title={title} description={description} />
      {loading ? (
        <LoadingSkeleton rows={3} />
      ) : notes.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {notes.map((n) => (
            <div key={n.id} className="qns-card p-5 space-y-2">
              <h2 className="text-sm font-semibold text-white">{n.title}</h2>
              <p className="text-xs text-slate-300 whitespace-pre-wrap leading-relaxed">{n.content}</p>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          title={`Mục ${title} đang sẵn sàng`}
          description="Bảng dữ liệu chuẩn hoá và giao diện quản lý chi tiết cho mục này sẽ được hoàn thiện ở Giai đoạn 2 và Giai đoạn 4."
          action={
            <Link
              to="/tong-quan"
              className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-white"
            >
              Quay về Tổng quan
            </Link>
          }
        />
      )}
    </div>
  );
}
