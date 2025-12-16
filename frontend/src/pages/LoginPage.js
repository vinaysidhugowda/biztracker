import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const LoginPage = () => {
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [selectedRole, setSelectedRole] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  // Super Admin phone number
  const SUPER_ADMIN_PHONE = '9845557639';

  // Default roles (Admin is hidden)
  const [availableRoles, setAvailableRoles] = useState(['Manager', 'Staff']);

  useEffect(() => {
    if (isAuthenticated) {
      navigate('/dashboard');
    }
  }, [isAuthenticated, navigate]);

  // Listen to phone number changes and dynamically show/hide Admin role
  useEffect(() => {
    if (phone === SUPER_ADMIN_PHONE) {
      // Add Admin role when super admin phone is entered
      setAvailableRoles(prevRoles => {
        if (!prevRoles.includes('Admin')) {
          return ['Manager', 'Staff', 'Admin'];
        }
        return prevRoles;
      });
      // Auto-select Admin role
      setSelectedRole(prevRole => {
        if (prevRole !== 'Admin') {
          return 'Admin';
        }
        return prevRole;
      });
    } else {
      // Remove Admin role when phone changes away from super admin
      setAvailableRoles(prevRoles => {
        if (prevRoles.includes('Admin')) {
          return ['Manager', 'Staff'];
        }
        return prevRoles;
      });
      // Reset selectedRole if it was Admin
      setSelectedRole(prevRole => {
        if (prevRole === 'Admin') {
          return '';
        }
        return prevRole;
      });
    }
  }, [phone]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    
    // Validate role selection
    if (!selectedRole) {
      setError('Please select a role');
      return;
    }
    
    setLoading(true);

    const result = await login(phone, password, selectedRole);
    
    if (result.success) {
      navigate('/dashboard');
    } else {
      setError(result.error || 'Invalid credentials');
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-gradient-to-br from-slate-50 via-blue-50 to-indigo-50">
      <div className="w-full max-w-5xl flex flex-col md:flex-row rounded-2xl sm:rounded-3xl overflow-hidden shadow-2xl bg-white float-animation border border-gray-100">
        {/* Branding Section */}
        <div className="hidden md:flex flex-1 bg-gradient-to-br from-primary via-primary-dark to-indigo-700 p-12 flex-col justify-center items-center text-center relative overflow-hidden">
          {/* Animated background elements */}
          <div className="absolute top-0 left-0 w-full h-full opacity-10">
            <div className="absolute top-20 left-20 w-72 h-72 bg-white rounded-full blur-3xl"></div>
            <div className="absolute bottom-20 right-20 w-96 h-96 bg-accent rounded-full blur-3xl"></div>
          </div>
          
          <div className="relative z-10">
            <div className="text-7xl font-extrabold mb-6 text-white relative">
              BizTracker
              <div className="absolute bottom-2 left-1/4 w-1/2 h-1 bg-white/30 rounded-full"></div>
            </div>
            <p className="text-xl text-white/90 mb-12 max-w-sm font-medium">Elevate your business with powerful insights and analytics</p>
            
            <div className="grid grid-cols-2 gap-4 max-w-md">
              {[
                { icon: 'fas fa-chart-line', label: 'Analytics', color: 'from-blue-400 to-cyan-400' },
                { icon: 'fas fa-lock', label: 'Security', color: 'from-purple-400 to-pink-400' },
                { icon: 'fas fa-sync', label: 'Real-time', color: 'from-green-400 to-emerald-400' },
                { icon: 'fas fa-mobile-alt', label: 'Mobile', color: 'from-orange-400 to-red-400' }
              ].map((feature, idx) => (
                <div key={idx} className="bg-white/10 backdrop-blur-md p-6 rounded-2xl hover:bg-white/20 transition-all duration-300 cursor-pointer border border-white/20 card-hover group">
                  <div className={`bg-gradient-to-br ${feature.color} w-16 h-16 rounded-xl flex items-center justify-center mb-3 mx-auto group-hover:scale-110 transition-transform duration-300`}>
                    <i className={`${feature.icon} text-2xl text-white`}></i>
                  </div>
                  <div className="font-semibold text-sm text-white">
                    {feature.label}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Login Form Section */}
        <div className="flex-1 p-6 sm:p-8 md:p-12 lg:p-16 flex flex-col justify-center bg-white">
          <div className="text-center mb-6 sm:mb-8 md:mb-10">
            <div className="inline-block mb-3 sm:mb-4">
              <div className="w-12 h-12 sm:w-16 sm:h-16 bg-gradient-to-br from-primary to-accent rounded-xl sm:rounded-2xl flex items-center justify-center mx-auto mb-3 sm:mb-4 shadow-lg">
                <i className="fas fa-user-shield text-xl sm:text-2xl text-white"></i>
              </div>
            </div>
            <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold mb-2 sm:mb-3 gradient-text">
              Welcome Back
            </h2>
            <p className="text-sm sm:text-base md:text-lg text-gray-600">Sign in to access your professional dashboard</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="relative group">
              <i className="fas fa-phone absolute left-4 sm:left-5 top-1/2 transform -translate-y-1/2 text-primary text-lg sm:text-xl z-10"></i>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Phone Number"
                required
                maxLength="10"
                inputMode="numeric"
                className="w-full pl-12 sm:pl-14 pr-4 sm:pr-5 py-3 sm:py-4 bg-gray-50 border-2 border-gray-200 rounded-xl focus:outline-none focus:ring-4 focus:ring-primary/20 focus:border-primary transition-all duration-300 hover:border-gray-300 text-sm sm:text-base"
                aria-label="Phone number"
              />
            </div>

            <div className="relative group">
              <i className="fas fa-user-tag absolute left-4 sm:left-5 top-1/2 transform -translate-y-1/2 text-primary text-lg sm:text-xl z-10"></i>
              <select
                value={selectedRole}
                onChange={(e) => setSelectedRole(e.target.value)}
                required
                className="w-full pl-12 sm:pl-14 pr-8 sm:pr-10 py-3 sm:py-4 bg-gray-50 border-2 border-gray-200 rounded-xl focus:outline-none focus:ring-4 focus:ring-primary/20 focus:border-primary transition-all duration-300 hover:border-gray-300 appearance-none cursor-pointer text-sm sm:text-base"
                aria-label="Select role"
              >
                <option value="">Select Role *</option>
                {availableRoles.map((role) => (
                  <option key={role} value={role}>{role}</option>
                ))}
              </select>
              <i className="fas fa-chevron-down absolute right-4 sm:right-5 top-1/2 transform -translate-y-1/2 text-gray-400 pointer-events-none"></i>
            </div>

            <div className="relative group">
              <i className="fas fa-lock absolute left-4 sm:left-5 top-1/2 transform -translate-y-1/2 text-primary text-lg sm:text-xl z-10"></i>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                required
                className="w-full pl-12 sm:pl-14 pr-4 sm:pr-5 py-3 sm:py-4 bg-gray-50 border-2 border-gray-200 rounded-xl focus:outline-none focus:ring-4 focus:ring-primary/20 focus:border-primary transition-all duration-300 hover:border-gray-300 text-sm sm:text-base"
                aria-label="Password"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 sm:py-4 bg-gradient-to-r from-primary via-primary-dark to-indigo-600 text-white rounded-xl font-bold text-base sm:text-lg shadow-lg hover:shadow-xl hover:-translate-y-1 transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0 btn-hover-lift relative overflow-hidden group"
              aria-label="Sign in"
            >
              <span className="relative z-10 flex items-center justify-center gap-2">
                {loading ? (
                  <>
                    <i className="fas fa-spinner fa-spin"></i>
                    <span>Signing In...</span>
                  </>
                ) : (
                  <>
                    <span>Sign In</span>
                    <i className="fas fa-arrow-right group-hover:translate-x-1 transition-transform"></i>
                  </>
                )}
              </span>
              <div className="absolute inset-0 bg-gradient-to-r from-indigo-600 to-primary opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
            </button>

            {error && (
              <div className="text-center bg-red-50 border-2 border-red-200 text-red-600 font-medium text-sm py-3 px-4 rounded-xl animate-shake">
                <i className="fas fa-exclamation-circle mr-2"></i>
                {error}
              </div>
            )}

            <div className="text-center mt-6">
              <button type="button" className="text-primary hover:text-primary-dark font-medium text-base hover:underline transition-colors inline-flex items-center gap-2 bg-transparent border-none cursor-pointer">
                <i className="fas fa-key"></i>
                Forgot your password?
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

export default LoginPage;

