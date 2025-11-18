import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const LoginPage = () => {
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (isAuthenticated) {
      navigate('/');
    }
  }, [isAuthenticated, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    const result = await login(phone, password);
    
    if (result.success) {
      navigate('/');
    } else {
      setError(result.error || 'Invalid credentials');
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="w-full max-w-4xl flex rounded-2xl overflow-hidden shadow-2xl bg-white float-animation">
        {/* Branding Section */}
        <div className="hidden md:flex flex-1 bg-gradient-to-br from-primary/5 to-accent/5 p-12 flex-col justify-center items-center text-center">
          <div className="text-6xl font-extrabold mb-5 bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent relative">
            BizTracker
            <div className="absolute bottom-0 left-1/4 w-1/2 h-0.5 bg-gradient-to-r from-transparent via-primary to-transparent"></div>
          </div>
          <p className="text-lg text-gray-600 mb-10 max-w-sm">Elevate your business with powerful insights</p>
          
          <div className="grid grid-cols-2 gap-6">
            {[
              { icon: 'fas fa-chart-line', color: 'text-primary' },
              { icon: 'fas fa-lock', color: 'text-secondary' },
              { icon: 'fas fa-sync', color: 'text-success' },
              { icon: 'fas fa-mobile-alt', color: 'text-warning' }
            ].map((feature, idx) => (
              <div key={idx} className="bg-white p-5 rounded-2xl shadow-lg hover:shadow-xl hover:-translate-y-2 transition-all duration-300 cursor-pointer border border-light-gray">
                <i className={`${feature.icon} text-4xl mb-4 ${feature.color}`}></i>
                <div className="font-semibold text-sm text-dark">
                  {['Analytics', 'Security', 'Real-time', 'Mobile'][idx]}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Login Form Section */}
        <div className="flex-1 p-12 md:p-16 flex flex-col justify-center bg-white border-l border-light-gray">
          <div className="text-center mb-12">
            <h2 className="text-4xl font-semibold mb-4 bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">
              Welcome Back
            </h2>
            <p className="text-lg text-gray-600">Sign in to access your professional dashboard</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="relative">
              <i className="fas fa-phone absolute left-5 top-1/2 transform -translate-y-1/2 text-primary text-xl"></i>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Phone Number"
                required
                className="w-full pl-14 pr-5 py-4 bg-light border border-light-gray rounded-full focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-all"
              />
            </div>

            <div className="relative">
              <i className="fas fa-lock absolute left-5 top-1/2 transform -translate-y-1/2 text-primary text-xl"></i>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                required
                className="w-full pl-14 pr-5 py-4 bg-light border border-light-gray rounded-full focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-all"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-4 bg-gradient-to-r from-primary to-primary-dark text-white rounded-full font-semibold text-lg hover:shadow-xl hover:-translate-y-1 transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? 'Signing In...' : 'Sign In'}
            </button>

            {error && (
              <div className="text-center text-danger font-medium text-sm min-h-[20px]">
                {error}
              </div>
            )}

            <div className="text-center mt-6">
              <a href="#" className="text-primary hover:text-primary-dark font-medium text-base hover:underline">
                Forgot your password?
              </a>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

export default LoginPage;

