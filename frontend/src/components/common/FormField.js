import React from 'react';

// Consistent label + control + error/hint wrapper used by every form in the
// app, so validation messaging and spacing don't have to be reinvented per page.
export const FormField = ({ label, htmlFor, required, error, hint, children, className = '' }) => (
  <div className={className}>
    {label && (
      <label htmlFor={htmlFor} className="block text-sm font-semibold text-slate-700 mb-1.5">
        {label}
        {required && <span className="text-rose-500 ml-0.5">*</span>}
      </label>
    )}
    {children}
    {error && (
      <p className="text-rose-500 text-xs mt-1.5 flex items-center gap-1.5 font-medium">
        <i className="fas fa-exclamation-circle"></i>{error}
      </p>
    )}
    {!error && hint && <p className="text-slate-400 text-xs mt-1.5">{hint}</p>}
  </div>
);

const baseControlClass = 'w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary/15 focus:border-primary transition-all disabled:bg-slate-50 disabled:text-slate-400 disabled:cursor-not-allowed shadow-sm hover:border-slate-300';

export const Input = React.forwardRef(({ error, className = '', ...rest }, ref) => (
  <input
    ref={ref}
    className={`${baseControlClass} ${error ? 'border-rose-300 focus:border-rose-500 focus:ring-rose-500/15' : 'border-slate-200'} ${className}`}
    {...rest}
  />
));

export const Select = React.forwardRef(({ error, className = '', children, ...rest }, ref) => (
  <select
    ref={ref}
    className={`${baseControlClass} appearance-none cursor-pointer ${error ? 'border-rose-300 focus:border-rose-500 focus:ring-rose-500/15' : 'border-slate-200'} ${className}`}
    {...rest}
  >
    {children}
  </select>
));

export const Textarea = React.forwardRef(({ error, className = '', ...rest }, ref) => (
  <textarea
    ref={ref}
    className={`${baseControlClass} resize-y ${error ? 'border-rose-300 focus:border-rose-500 focus:ring-rose-500/15' : 'border-slate-200'} ${className}`}
    {...rest}
  />
));

export default FormField;
