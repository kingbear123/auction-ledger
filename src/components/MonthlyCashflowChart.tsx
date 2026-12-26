import React, { useEffect, useMemo, useState } from 'react';
import { PiggyBank, TrendingUp } from 'lucide-react';
import type { LedgerEntry } from '../types/domain';
import { formatKRW } from '../lib/taxBookkeepingEngine';

interface MonthlyCashflowChartProps {
  entries: LedgerEntry[];
  isDoubleEntry: boolean;
}

interface MonthBucket {
  monthKey: string;
  label: string;
  income: number;
  outflow: number;
}

export const MonthlyCashflowChart: React.FC<MonthlyCashflowChartProps> = ({
  entries,
  isDoubleEntry,
}) => {
  const { buckets, maxVal, activeMonths } = useMemo(() => {
    const map = new Map<string, MonthBucket>();
    for (const e of entries) {
      if (!e.transactionDate || e.transactionDate.length < 7) continue;
      const key = e.transactionDate.slice(0, 7);
      const prev = map.get(key) || {
        monthKey: key,
        label: `${Number(key.slice(5, 7))}월`,
        income: 0,
        outflow: 0,
      };
      if (e.ledgerSection === 'income') prev.income += e.totalAmount;
      else prev.outflow += e.totalAmount;
      map.set(key, prev);
    }
    const sorted = Array.from(map.values())
      .sort((a, b) => a.monthKey.localeCompare(b.monthKey))
      .slice(-8);
    const max = sorted.reduce((m, b) => Math.max(m, b.income, b.outflow), 1);
    return { buckets: sorted, maxVal: max, activeMonths: Math.max(1, map.size) };
  }, [entries]);

  const [selectedKey, setSelectedKey] = useState<string>('');

  useEffect(() => {
    if (buckets.length === 0) {
      setSelectedKey('');
      return;
    }
    if (!buckets.some((b) => b.monthKey === selectedKey)) {
      setSelectedKey(buckets[buckets.length - 1].monthKey);
    }
  }, [buckets, selectedKey]);

  if (buckets.length === 0) return null;

  const selectedBucket = buckets.find((b) => b.monthKey === selectedKey) || buckets[buckets.length - 1];
  const netFlow = selectedBucket.income - selectedBucket.outflow;

  // Typical Korean monthly tax bookkeeping fee saved (~110,000 KRW simplified / ~165,000 KRW double-entry)
  const monthlyFeeSaved = isDoubleEntry ? 165_000 : 110_000;
  const annualFeeSaved = monthlyFeeSaved * 12;

  return (
    <div className="analytics-grid" style={{ marginBottom: 20 }}>
      <div className="card" style={{ padding: 18 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8,
            marginBottom: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <TrendingUp size={17} color="var(--secondary-text)" />
            <h3 style={{ margin: 0, fontSize: 15 }}>월별 현금흐름 (월을 눌러 상세 확인)</h3>
          </div>
          <div style={{ display: 'flex', gap: 12, fontSize: 12, color: 'var(--text-secondary)' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span style={{ width: 10, height: 10, borderRadius: 3, background: '#22C55E' }} />
              수입(유입)
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span style={{ width: 10, height: 10, borderRadius: 3, background: '#0E7490' }} />
              지출·취득
            </span>
          </div>
        </div>

        {/* Selected Month Exact Readout (Touch-Friendly on Mobile) */}
        <div className="chart-readout">
          <strong className="tabular">{selectedBucket.monthKey}</strong>
          <span>
            수입 <strong className="tabular" style={{ color: 'var(--success-text)' }}>{formatKRW(selectedBucket.income)}</strong>
          </span>
          <span>
            지출·취득 <strong className="tabular">{formatKRW(selectedBucket.outflow)}</strong>
          </span>
          <span>
            순흐름{' '}
            <strong
              className="tabular"
              style={{ color: netFlow >= 0 ? 'var(--success-text)' : 'var(--secondary-text)' }}
            >
              {netFlow >= 0 ? '+' : ''}
              {formatKRW(netFlow)}
            </strong>
          </span>
        </div>

        <div className="mini-bar-chart" role="group" aria-label="월별 수입 및 지출 막대 그래프">
          {buckets.map((b) => {
            const incPct = Math.max(b.income > 0 ? 8 : 0, Math.round((b.income / maxVal) * 100));
            const outPct = Math.max(b.outflow > 0 ? 8 : 0, Math.round((b.outflow / maxVal) * 100));
            const isSelected = b.monthKey === selectedBucket.monthKey;
            return (
              <button
                key={b.monthKey}
                type="button"
                className={`mini-bar-col ${isSelected ? 'selected' : ''}`}
                aria-pressed={isSelected}
                aria-label={`${b.monthKey} 수입 ${formatKRW(b.income)}, 지출 ${formatKRW(b.outflow)}`}
                onClick={() => setSelectedKey(b.monthKey)}
              >
                <div className="mini-bar-pair">
                  <div className="mini-bar-track">
                    <div className="mini-bar-fill income" style={{ height: `${incPct}%` }} />
                  </div>
                  <div className="mini-bar-track">
                    <div className="mini-bar-fill expense" style={{ height: `${outPct}%` }} />
                  </div>
                </div>
                <span className="mini-bar-label">{b.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div
        className="card savings-card"
        style={{
          padding: 18,
          background: 'linear-gradient(135deg, #FFFFFF 0%, #ECFEFF 100%)',
          borderColor: '#A5F3FC',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 'var(--radius-md)',
              background: '#FFFFFF',
              color: 'var(--secondary-text)',
              display: 'grid',
              placeItems: 'center',
              boxShadow: 'var(--shadow-subtle)',
              flexShrink: 0,
            }}
          >
            <PiggyBank size={19} />
          </div>
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--secondary-text)' }}>
              셀프 세무기장 절감 효과
            </div>
            <div style={{ fontSize: 14, fontWeight: 700 }}>
              {isDoubleEntry ? '복식부기 기준' : '간편장부 기준'} 연간 추정
            </div>
          </div>
        </div>

        <div>
          <div className="tabular" style={{ fontSize: 24, fontWeight: 800, color: 'var(--text-primary)' }}>
            연 {formatKRW(annualFeeSaved)}
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 3 }}>
            월 기장료 약 {formatKRW(monthlyFeeSaved)} 기준 · {activeMonths}개월 누적 기장 중
          </div>
        </div>

        <div style={{ fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 600 }}>
          * 외부 세무기장료 참고 추정치 (조정료·신고대행비 별도)
        </div>
      </div>
    </div>
  );
};
