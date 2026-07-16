import React from 'react';
import Card from '../common/Card';

// Reusable KPI stat tile shared by every report page, so "Total Revenue",
// "Net Profit", etc. all share one visual treatment.
//
// `trend` is the actual signed % change vs the previous period - the arrow
// direction always matches its sign. `trendInverted` only flips which
// direction reads as "good" (green) vs "bad" (red): for a KPI like Expenses,
// a rise is bad news even though the arrow correctly points up.
const KpiCard = ({ icon, label, value, subtext, color = 'from-blue-500 to-cyan-500', trend, trendInverted = false }) => (
  <Card padding="md">
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wide truncate">{label}</p>
        <p className="text-xl sm:text-2xl font-bold text-slate-800 dark:text-slate-100 mt-1 truncate">{value}</p>
        {subtext && <p className="text-xs text-slate-400 dark:text-slate-500 mt-1 truncate">{subtext}</p>}
      </div>
      <div className={`w-11 h-11 shrink-0 rounded-xl bg-gradient-to-br ${color} flex items-center justify-center shadow-md`}>
        <i className={`fas ${icon} text-white text-base`} aria-hidden="true"></i>
      </div>
    </div>
    {trend !== undefined && trend !== null && (() => {
      const isRising = trend >= 0;
      const isGood = trendInverted ? !isRising : isRising;
      return (
        <div className={`mt-3 inline-flex items-center gap-1 text-xs font-bold ${isGood ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500 dark:text-red-400'}`}>
          <i className={`fas ${isRising ? 'fa-arrow-trend-up' : 'fa-arrow-trend-down'}`} aria-hidden="true"></i>
          {Math.abs(trend).toFixed(1)}% vs previous
        </div>
      );
    })()}
  </Card>
);

export default KpiCard;
