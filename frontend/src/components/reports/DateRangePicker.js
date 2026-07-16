import React from 'react';
import { FormField, Input } from '../common/FormField';

const toISODate = (date) => date.toISOString().split('T')[0];

const PRESETS = [
  { label: '7D', days: 7 },
  { label: '30D', days: 30 },
  { label: '90D', days: 90 },
  { label: 'This Month', type: 'month' },
  { label: 'This Year', type: 'year' }
];

// Reusable date-range filter (two date inputs + quick presets) shared by
// every report page that filters a daily_business date range.
const DateRangePicker = ({ startDate, endDate, onChange }) => {
  const applyPreset = (preset) => {
    const end = new Date();
    let start;
    if (preset.type === 'month') {
      start = new Date(end.getFullYear(), end.getMonth(), 1);
    } else if (preset.type === 'year') {
      start = new Date(end.getFullYear(), 0, 1);
    } else {
      start = new Date();
      start.setDate(start.getDate() - (preset.days - 1));
    }
    onChange({ startDate: toISODate(start), endDate: toISODate(end) });
  };

  return (
    <div className="flex flex-col sm:flex-row sm:items-end gap-3 sm:gap-4 flex-wrap">
      <FormField label="From" className="w-full sm:w-auto">
        <Input
          type="date"
          value={startDate}
          max={endDate || undefined}
          onChange={(e) => onChange({ startDate: e.target.value, endDate })}
        />
      </FormField>
      <FormField label="To" className="w-full sm:w-auto">
        <Input
          type="date"
          value={endDate}
          min={startDate || undefined}
          onChange={(e) => onChange({ startDate, endDate: e.target.value })}
        />
      </FormField>
      <div className="flex flex-wrap gap-1.5 pb-0.5">
        {PRESETS.map((preset) => (
          <button
            key={preset.label}
            type="button"
            onClick={() => applyPreset(preset)}
            className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:border-primary/40 hover:text-primary dark:hover:text-accent transition-colors"
          >
            {preset.label}
          </button>
        ))}
      </div>
    </div>
  );
};

export default DateRangePicker;
