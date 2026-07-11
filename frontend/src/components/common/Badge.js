import React from 'react';

const COLORS = {
  primary: 'bg-primary/10 text-primary-dark border-primary/20',
  success: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  warning: 'bg-amber-50 text-amber-700 border-amber-200',
  danger: 'bg-red-50 text-red-700 border-red-200',
  gray: 'bg-gray-100 text-gray-600 border-gray-200'
};

const Badge = ({ color = 'gray', children, className = '' }) => (
  <span className={`inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-bold border whitespace-nowrap ${COLORS[color] || COLORS.gray} ${className}`}>
    {children}
  </span>
);

export default Badge;
