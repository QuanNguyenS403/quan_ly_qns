import React, { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import { apiFetch } from '../api';
import PageHeader from '../components/ui/PageHeader';
import { LoadingSkeleton, ErrorState } from '../components/ui/StateBlocks';
import MasterOpsTab from '../components/MasterOpsTab';

const SECTION_META = {
  accounting: {
    groupLabel: 'Sản phẩm và kho',
    title: 'Giá vốn và chi phí',
    description: 'Theo dõi nguyên vật liệu, chi phí xưởng, giá vốn từng bộ và lãi gộp sản phẩm.',
    initialSection: 'accounting',
  },
  creators: {
    groupLabel: 'Marketing và creator',
    title: 'Creator',
    description: 'Quản lý danh sách KOL, KOC, đơn đăng ký nhận mẫu và video trả job.',
    initialSection: 'creators',
  },
  lookbook: {
    groupLabel: 'Marketing và creator',
    title: 'Lookbook và studio',
    description: 'Quản lý mẫu lookbook, địa điểm homestay và studio chụp hình.',
    initialSection: 'studio',
  },
  marketing: {
    groupLabel: 'Marketing và creator',
    title: 'Kế hoạch marketing',
    description: 'Tập hợp tài liệu kế hoạch và liên kết triển khai marketing.',
    initialSection: 'studio',
  },
  scripts: {
    groupLabel: 'Chăm sóc khách hàng',
    title: 'Kịch bản chốt đơn',
    description: 'Kho kịch bản tư vấn mẫu, đòn bẩy tâm lý và mẹo chốt đơn thực chiến.',
    initialSection: 'bot2',
    initialBotSub: 'scripts',
  },
  insights: {
    groupLabel: 'Chăm sóc khách hàng',
    title: 'Insight khách hàng',
    description: 'Tổng hợp nỗi đau, tâm lý, động cơ ẩn sâu và hướng tư vấn cho shop.',
    initialSection: 'bot2',
    initialBotSub: 'insights',
  },
};

export default function MasterSectionPage({ mode }) {
  const { refreshTick, syncBrief } = useOutletContext();
  const [masterData, setMasterData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const meta = SECTION_META[mode] || SECTION_META.creators;

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch('/api/master-data');
      setMasterData(data);
    } catch (err) {
      setError(err.message || 'Không thể tải dữ liệu');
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
        groupLabel={meta.groupLabel}
        title={meta.title}
        description={meta.description}
        lastUpdatedAt={syncBrief?.lastSyncedAt}
        dataSource="sheet"
      />
      {loading && !masterData ? (
        <LoadingSkeleton rows={5} />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : (
        <MasterOpsTab
          key={mode}
          masterData={masterData}
          defaultSection={meta.initialSection}
          defaultBotSub={meta.initialBotSub}
          hideSectionSwitcher
        />
      )}
    </div>
  );
}
