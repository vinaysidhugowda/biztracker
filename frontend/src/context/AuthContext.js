import React, { createContext, useState, useEffect } from 'react';
import axios from 'axios';
import { API_URL } from '../utils/constants';

const AuthContext = createContext();

export const useAuth = () => {
  const context = React.useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Check for existing token
    const token = localStorage.getItem('token');
    if (token) {
      axios.defaults.headers.common['Authorization'] = `Bearer ${token}`;
      fetchCurrentUser();
    } else {
      setLoading(false);
    }
  }, []);

  const fetchCurrentUser = async () => {
    try {
      const response = await axios.get(`${API_URL}/auth/me`);
      setUser(response.data.user);
    } catch (error) {
      localStorage.removeItem('token');
      delete axios.defaults.headers.common['Authorization'];
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  const login = async (phone, password, selectedRole) => {
    try {
      const response = await axios.post(`${API_URL}/auth/login`, { 
        phone, 
        password, 
        selected_role: selectedRole 
      });
      const { token, user } = response.data;
      localStorage.setItem('token', token);
      axios.defaults.headers.common['Authorization'] = `Bearer ${token}`;
      setUser(user);
      return { success: true };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.error || 'Login failed'
      };
    }
  };

  const logout = async () => {
    try {
      await axios.post(`${API_URL}/auth/logout`);
    } catch (error) {
      console.error('Logout error:', error);
    } finally {
      localStorage.removeItem('token');
      delete axios.defaults.headers.common['Authorization'];
      setUser(null);
    }
  };

  // Helper function to check if user has permission for a module
  const hasPermission = (module, permission) => {
    if (!user) return false;
    // Admin always has all permissions
    if (user.isAdmin || user.currentRole === 'Admin') return true;
    
    // Check permissionsByModule from user object
    if (user.permissionsByModule && user.permissionsByModule[module]) {
      return user.permissionsByModule[module].includes(permission);
    }
    
    return false;
  };

  const value = {
    user,
    loading,
    login,
    logout,
    isAuthenticated: !!user,
    isAdmin: user?.currentRole === 'Admin' || user?.roles?.some(r => r.toLowerCase() === 'admin') || user?.isAdmin || false,
    isManager: user?.currentRole === 'Manager' || user?.roles?.some(r => r.toLowerCase() === 'manager') || user?.isManager || false,
    isStaff: user?.currentRole === 'Staff' || user?.roles?.some(r => r.toLowerCase() === 'staff') || false,
    currentRole: user?.currentRole || null,
    hasPermission: hasPermission,
    permissionsByModule: user?.permissionsByModule || {}
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

