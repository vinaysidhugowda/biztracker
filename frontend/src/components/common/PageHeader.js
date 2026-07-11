import React from 'react';

const PageHeader = ({ icon, title, subtitle, actions, className = '' }) => (
  <div className={`bg-white/60 backdrop-blur-md rounded-2xl p-5 sm:p-6 mb-6 shadow-sm border border-slate-200/50 flex flex-col md:flex-row justify-between items-start md:items-center gap-5 transition-all ${className}`}>
    <div className="flex items-center gap-4">
      {icon && (
        <div className="w-12 h-12 rounded-xl bg-gradient-to-tr from-primary to-accent flex items-center justify-center text-white shadow-md shadow-primary/20 shrink-0">
          <i className={`fas ${icon} text-lg sm:text-xl`}></i>
        </div>
      )}
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-800 flex items-center gap-2">
          {title}
        </h1>
        {subtitle && (
          <p className="text-xs text-slate-500 mt-1">
            {subtitle}
          </p>
        )}
      </div>
    </div>
    {actions && (
      <div className="flex items-center gap-3 flex-wrap w-full md:w-auto mt-2 md:mt-0 shrink-0">
        {actions}
      </div>
    )}
  </div>
);

export default PageHeader;
