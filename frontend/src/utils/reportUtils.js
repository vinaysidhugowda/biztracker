const toISODate = (date) => date.toISOString().split('T')[0];

// Default range used when a report page first mounts, before the user picks
// their own dates via DateRangePicker.
export const getDefaultDateRange = (days = 30) => {
  const end = new Date();
  const start = new Date();
  start.setDate(start.getDate() - (days - 1));
  return { startDate: toISODate(start), endDate: toISODate(end) };
};

// 'YYYY-MM' -> 'Jul 2026'. Parsed manually (not `new Date('YYYY-MM')`) since
// that constructor treats the string as UTC and can roll the month back by
// one when the local timezone is behind UTC.
export const formatMonthLabel = (monthStr) => {
  if (!monthStr || typeof monthStr !== 'string') return monthStr;
  const [year, month] = monthStr.split('-').map(Number);
  if (!year || !month) return monthStr;
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${MONTHS[month - 1]} ${year}`;
};

export const formatDayLabel = (dateStr) => {
  if (!dateStr || typeof dateStr !== 'string') return dateStr;
  const [, month, day] = dateStr.split('-').map(Number);
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${day} ${MONTHS[month - 1]}`;
};
