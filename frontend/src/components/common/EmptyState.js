import React from 'react';

const EmptyState = ({ icon = 'fa-inbox', title, description, action, className = '' }) => (
  <div className={`text-center py-12 sm:py-16 px-4 ${className}`}>
    <div className="w-16 h-16 rounded-2xl bg-gray-100 flex items-center justify-center mx-auto mb-4">
      <i className={`fas ${icon} text-3xl text-gray-300`}></i>
    </div>
    {title && <p className="text-gray-700 font-semibold text-lg">{title}</p>}
    {description && <p className="text-sm text-gray-400 mt-1 max-w-sm mx-auto">{description}</p>}
    {action && <div className="mt-5 flex justify-center">{action}</div>}
  </div>
);

export default EmptyState;
