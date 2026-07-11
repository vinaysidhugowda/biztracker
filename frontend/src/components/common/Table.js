import React from 'react';

// Lightweight styled primitives (not a full data-grid abstraction) so every
// table in the app shares the same header/row/cell treatment. Pages still
// own their own column layout and row logic - this only standardizes look.
export const Table = ({ children, className = '' }) => (
  <div className={`overflow-x-auto ${className}`}>
    <table className="w-full text-sm border-collapse">{children}</table>
  </div>
);

export const THead = ({ children, className = '' }) => (
  <thead className={`bg-slate-50 border-b border-slate-200/60 ${className}`}>{children}</thead>
);

export const Th = ({ children, className = '' }) => (
  <th className={`px-4 py-3.5 text-left font-bold text-slate-500 text-[10px] sm:text-xs uppercase tracking-wider whitespace-nowrap ${className}`}>
    {children}
  </th>
);

export const Tr = ({ children, className = '', ...rest }) => (
  <tr className={`border-b border-slate-100 last:border-0 hover:bg-slate-50/50 transition-colors duration-150 ${className}`} {...rest}>
    {children}
  </tr>
);

export const Td = ({ children, className = '' }) => (
  <td className={`px-4 py-3 text-slate-600 text-xs sm:text-sm ${className}`}>{children}</td>
);

export default Table;
