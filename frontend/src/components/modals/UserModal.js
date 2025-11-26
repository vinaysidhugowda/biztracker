import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { API_URL } from '../../utils/constants';

const UserModal = ({ user, onClose }) => {
  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    shop_name: '',
    roles: [],
    managerPassword: '',
    staffPassword: ''
  });
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (user) {
      setFormData({
        name: user.name || '',
        phone: user.phone || '',
        shop_name: user.shop_name || '',
        roles: Array.isArray(user.roles) ? user.roles : [],
        managerPassword: '',
        staffPassword: ''
      });
    }
  }, [user]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const handleRoleChange = (role) => {
    setFormData(prev => ({
      ...prev,
      roles: prev.roles.includes(role)
        ? prev.roles.filter(r => r !== role)
        : [...prev.roles, role]
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrors({});
    
    // Validate roles
    if (!formData.roles || formData.roles.length === 0) {
      setErrors({ roles: 'At least one role is required' });
      return;
    }

    // Validate phone number
    if (!formData.phone || formData.phone.length < 10) {
      setErrors({ phone: 'Phone number must be at least 10 digits' });
      return;
    }

    // Validate passwords for new users
    if (!user) {
      if (formData.roles.includes('manager') && (!formData.managerPassword || formData.managerPassword.length < 6)) {
        setErrors({ managerPassword: 'Manager password is required (min 6 characters)' });
        return;
      }
      if (formData.roles.includes('staff') && (!formData.staffPassword || formData.staffPassword.length < 6)) {
        setErrors({ staffPassword: 'Staff password is required (min 6 characters)' });
        return;
      }
    } else {
      // For updates, validate passwords only if provided
      if (formData.roles.includes('manager') && formData.managerPassword && formData.managerPassword.length < 6) {
        setErrors({ managerPassword: 'Manager password must be at least 6 characters' });
        return;
      }
      if (formData.roles.includes('staff') && formData.staffPassword && formData.staffPassword.length < 6) {
        setErrors({ staffPassword: 'Staff password must be at least 6 characters' });
        return;
      }
    }

    setLoading(true);

    try {
      const data = {
        name: formData.name.trim(),
        phone: formData.phone.trim(),
        shop_name: formData.shop_name ? formData.shop_name.trim() : '',
        roles: formData.roles,
        ...(formData.roles.includes('manager') && formData.managerPassword && { managerPassword: formData.managerPassword }),
        ...(formData.roles.includes('staff') && formData.staffPassword && { staffPassword: formData.staffPassword })
      };

      if (user) {
        await axios.put(`${API_URL}/users/${user.id}`, data, {
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
        });
      } else {
        await axios.post(`${API_URL}/users`, data, {
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
        });
      }

      onClose();
    } catch (error) {
      console.error('Error saving user:', error);
      if (error.response?.data?.errors) {
        const formErrors = {};
        error.response.data.errors.forEach(err => {
          formErrors[err.param] = err.msg;
        });
        setErrors(formErrors);
      } else if (error.response?.data?.error) {
        setErrors({ general: error.response.data.error });
        alert(error.response.data.error);
      } else if (error.response?.status === 401) {
        alert('Your session has expired. Please log in again.');
      } else {
        alert(error.message || 'Failed to save user. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl sm:rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl border border-gray-100 slide-in my-8 max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center mb-4 sm:mb-6">
          <h2 className="text-2xl sm:text-3xl font-bold gradient-text flex items-center gap-2 sm:gap-3">
            <div className="w-8 h-8 sm:w-10 sm:h-10 bg-gradient-to-br from-primary to-accent rounded-xl flex items-center justify-center">
              <i className={`fas ${user ? 'fa-user-edit' : 'fa-user-plus'} text-white text-sm sm:text-base`}></i>
            </div>
            {user ? 'Edit User' : 'Create New User'}
          </h2>
          <button
            onClick={onClose}
            className="w-10 h-10 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-600 hover:text-gray-800 transition-all duration-300 flex items-center justify-center btn-hover-scale"
          >
            <i className="fas fa-times"></i>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-semibold text-dark mb-2">Name</label>
            <input
              type="text"
              name="name"
              value={formData.name}
              onChange={handleChange}
              required
              className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-primary"
            />
            {errors.name && <p className="text-red-500 text-sm mt-1">{errors.name}</p>}
          </div>

          <div>
            <label className="block text-sm font-semibold text-dark mb-2">Phone Number</label>
            <input
              type="text"
              name="phone"
              value={formData.phone}
              onChange={(e) => {
                // Only allow numeric input
                const value = e.target.value.replace(/\D/g, '');
                // Limit to 20 characters (backend max)
                const limitedValue = value.slice(0, 20);
                setFormData(prev => ({
                  ...prev,
                  phone: limitedValue
                }));
              }}
              required
              minLength={10}
              maxLength={20}
              pattern="[0-9]{10,20}"
              className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-primary"
            />
            {errors.phone && <p className="text-red-500 text-sm mt-1">{errors.phone}</p>}
            {formData.phone && formData.phone.length < 10 && (
              <p className="text-yellow-600 text-sm mt-1">Phone number must be at least 10 digits</p>
            )}
          </div>

          <div>
            <label className="block text-sm font-semibold text-dark mb-2">Shop Name</label>
            <input
              type="text"
              name="shop_name"
              value={formData.shop_name}
              onChange={handleChange}
              className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-dark mb-2">Select Roles *</label>
            <div className="flex gap-4 mt-2">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={formData.roles.includes('manager')}
                  onChange={() => handleRoleChange('manager')}
                  className="accent-primary"
                />
                <span>Manager</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={formData.roles.includes('staff')}
                  onChange={() => handleRoleChange('staff')}
                  className="accent-primary"
                />
                <span>Staff</span>
              </label>
            </div>
            {errors.roles && <p className="text-red-500 text-sm mt-1">{errors.roles}</p>}
          </div>

          {formData.roles.includes('manager') && (
            <div>
              <label className="block text-sm font-semibold text-dark mb-2">
                Manager Password {user ? '(leave blank to keep current)' : '*'}
              </label>
              <input
                type="password"
                name="managerPassword"
                value={formData.managerPassword}
                onChange={handleChange}
                required={!user}
                minLength={6}
                className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-primary"
              />
              {errors.managerPassword && <p className="text-red-500 text-sm mt-1">{errors.managerPassword}</p>}
            </div>
          )}

          {formData.roles.includes('staff') && (
            <div>
              <label className="block text-sm font-semibold text-dark mb-2">
                Staff Password {user ? '(leave blank to keep current)' : '*'}
              </label>
              <input
                type="password"
                name="staffPassword"
                value={formData.staffPassword}
                onChange={handleChange}
                required={!user}
                minLength={6}
                className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-primary"
              />
              {errors.staffPassword && <p className="text-red-500 text-sm mt-1">{errors.staffPassword}</p>}
            </div>
          )}

          {errors.roles && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg">
              <p className="text-red-600 text-sm">{errors.roles}</p>
            </div>
          )}

          {errors.general && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg">
              <p className="text-red-600 text-sm">{errors.general}</p>
            </div>
          )}

          <div className="flex gap-4 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-3 bg-gradient-to-r from-gray-200 to-gray-300 text-gray-700 rounded-xl hover:from-gray-300 hover:to-gray-400 transition-all duration-300 font-semibold btn-hover-lift"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex-1 px-4 py-3 bg-gradient-to-r from-primary via-primary-dark to-indigo-600 text-white rounded-xl hover:shadow-lg transition-all duration-300 disabled:opacity-50 font-bold btn-hover-lift flex items-center justify-center gap-2"
            >
              {loading ? (
                <>
                  <i className="fas fa-spinner fa-spin"></i>
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <i className={`fas ${user ? 'fa-save' : 'fa-plus'}`}></i>
                  <span>{user ? 'Update' : 'Create'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default UserModal;

