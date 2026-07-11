import React from 'react';

const VARIANTS = {
  primary: 'bg-gradient-to-r from-primary via-primary-dark to-indigo-600 text-white shadow-lg shadow-primary/25 hover:shadow-xl hover:-translate-y-0.5',
  success: 'bg-gradient-to-r from-emerald-500 to-emerald-600 text-white shadow-lg shadow-emerald-500/25 hover:shadow-xl hover:-translate-y-0.5',
  danger: 'bg-gradient-to-r from-red-500 to-pink-500 text-white shadow-lg shadow-red-500/25 hover:shadow-xl hover:-translate-y-0.5',
  // Recognizable action colors reused across record tables (view/edit/export)
  info: 'bg-gradient-to-r from-blue-500 to-cyan-500 text-white shadow-md hover:shadow-lg',
  purple: 'bg-gradient-to-r from-purple-500 to-indigo-500 text-white shadow-md hover:shadow-lg',
  secondary: 'bg-gray-100 text-gray-700 hover:bg-gray-200',
  outline: 'bg-white border-2 border-gray-200 text-gray-700 hover:border-primary/40 hover:text-primary',
  ghost: 'bg-transparent text-gray-600 hover:bg-gray-100'
};

const SIZES = {
  sm: 'px-3 py-1.5 text-xs gap-1.5 rounded-lg',
  md: 'px-4 py-2.5 text-sm gap-2 rounded-xl',
  lg: 'px-6 py-3 text-sm sm:text-base gap-2 rounded-xl'
};

// Central button used across the app so every action (create/save/delete/
// cancel/etc.) shares one visual language instead of each page hand-rolling
// its own gradient + shadow combination.
const Button = React.forwardRef(({
  variant = 'primary',
  size = 'md',
  icon,
  loading = false,
  fullWidth = false,
  className = '',
  children,
  type = 'button',
  disabled,
  ...rest
}, ref) => {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center font-semibold transition-all duration-200 whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0 disabled:hover:shadow-none ${VARIANTS[variant] || VARIANTS.primary} ${SIZES[size] || SIZES.md} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...rest}
    >
      {loading ? (
        <i className="fas fa-spinner fa-spin" aria-hidden="true"></i>
      ) : icon ? (
        <i className={`fas ${icon}`} aria-hidden="true"></i>
      ) : null}
      {children}
    </button>
  );
});

export default Button;
