import React, { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import { apiFetch } from '../api';
import PageHeader from '../components/ui/PageHeader';
import { LoadingSkeleton, ErrorState } from '../components/ui/StateBlocks';
import NotesTab from '../components/NotesTab';

export default function ChecklistNotesPage() {
  const { refreshTick, triggerRefresh } = useOutletContext();
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch('/api/notes');
      setNotes(data.notes || []);
    } catch (err) {
      setError(err.message || 'Không thể tải danh sách công việc và ghi chú');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, refreshTick]);

  return (
    <div className="space-y-5">
      <PageHeader
        groupLabel="Công việc"
        title="Checklist và ghi chú"
        description="Theo dõi công việc cần làm, mức ưu tiên, hạn hoàn thành và ghi chú tự do."
      />
      {loading && notes.length === 0 ? (
        <LoadingSkeleton rows={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : (
        <NotesTab
          notes={notes}
          onRefresh={() => {
            load();
            triggerRefresh();
          }}
        />
      )}
    </div>
  );
}
