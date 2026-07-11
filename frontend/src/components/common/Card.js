import React from 'react';

const PADDING = {
  none: '',
  sm: 'p-4',
  md: 'p-4 sm:p-6',
  lg: 'p-6 sm:p-8'
};

const Card = ({ children, padding = 'md', hover = false, className = '', ...rest }) => (
  <div
    className={`bg-white rounded-2xl sm:rounded-3xl shadow-xl border border-gray-100 ${PADDING[padding] || PADDING.md} ${hover ? 'card-hover' : ''} ${className}`}
    {...rest}
  >
    {children}
  </div>
);

export default Card;
