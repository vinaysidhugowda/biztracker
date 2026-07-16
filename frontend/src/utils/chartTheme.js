// Fixed categorical color assignment for report charts, reused by *entity*
// (Revenue is always primary blue, Expenses always danger red, etc.) across
// every report page so the same series reads the same way everywhere.
// Values are literal hex codes mirroring tailwind.config.js's theme tokens -
// Recharts renders to SVG and needs real colors, not Tailwind class names.
export const CHART_COLORS = {
  revenue: '#4361ee', // primary
  expenses: '#f87171', // danger
  profit: '#4cc9f0', // accent
  cash: '#4361ee', // primary
  gpay: '#4cc9f0', // accent
  debitCard: '#facc15', // warning
  creditCard: '#f72585', // secondary
  neutral: '#94a3b8',
  grid: '#e2e8f0',
  axis: '#64748b'
};

// Single-hue sequential ramp (light -> dark primary) for magnitude-only
// comparisons with many categories (e.g. units per stock category), where
// distinct categorical hues would be unreadable past ~8 series.
export const SEQUENTIAL_BLUE = ['#c7d2fe', '#a5b4fc', '#818cf8', '#6366f1', '#4361ee', '#3730a3'];

export const formatCompactNumber = (value) => {
  const num = Number(value) || 0;
  if (Math.abs(num) >= 1_00_00_000) return `${(num / 1_00_00_000).toFixed(1)}Cr`;
  if (Math.abs(num) >= 1_00_000) return `${(num / 1_00_000).toFixed(1)}L`;
  if (Math.abs(num) >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return num.toFixed(0);
};
