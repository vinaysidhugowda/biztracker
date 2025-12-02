import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { API_URL } from '../../utils/constants';

const UserModal = ({ user, onClose }) => {
  const modules = [
    { key: 'daily_business', label: 'Daily Business' },
    { key: 'stock_check', label: 'Stock Check' },
    { key: 'liter_statement', label: 'Liter Statement' }
  ];
  
  const permissions = [
    { key: 'create', label: 'Create' },
    { key: 'edit', label: 'Update' },
    { key: 'view', label: 'View' },
    { key: 'delete', label: 'Delete' }
  ];

  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    shop_name: '',
    shop_code: '',
    roles: [],
    managerPassword: '',
    staffPassword: '',
    permissions: {
      manager: {
        daily_business: [],
        stock_check: [],
        liter_statement: []
      },
      staff: {
        daily_business: [],
        stock_check: [],
        liter_statement: []
      }
    }
  });
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (user) {
      // Load existing user data
      const userRoles = Array.isArray(user.roles) ? user.roles.map(r => r.toLowerCase()) : [];
      
      // Initialize permissions from user data or defaults
      const initialPermissions = {
        manager: {
          daily_business: [],
          stock_check: [],
          liter_statement: []
        },
        staff: {
          daily_business: [],
          stock_check: [],
          liter_statement: []
        }
      };

      // Load permissions from user object if available
      if (user.permissions) {
        if (user.permissions.manager) {
          Object.keys(user.permissions.manager).forEach(module => {
            if (initialPermissions.manager[module] !== undefined) {
              initialPermissions.manager[module] = user.permissions.manager[module] || [];
            }
          });
        }
        if (user.permissions.staff) {
          Object.keys(user.permissions.staff).forEach(module => {
            if (initialPermissions.staff[module] !== undefined) {
              initialPermissions.staff[module] = user.permissions.staff[module] || [];
            }
          });
        }
      } else {
        // Set defaults if no permissions exist
        if (userRoles.includes('manager')) {
          modules.forEach(module => {
            initialPermissions.manager[module.key] = ['create', 'edit', 'view', 'delete'];
          });
        }
        if (userRoles.includes('staff')) {
          modules.forEach(module => {
            initialPermissions.staff[module.key] = ['create', 'view'];
          });
        }
      }

      setFormData({
        name: user.name || '',
        phone: user.phone || '',
        shop_name: user.shop_name || '',
        shop_code: user.shop_code || '',
        roles: userRoles,
        managerPassword: '',
        staffPassword: '',
        permissions: initialPermissions
      });
    } else {
      // New user - set default permissions
      setFormData({
        name: '',
        phone: '',
        shop_name: '',
        shop_code: '',
        roles: [],
        managerPassword: '',
        staffPassword: '',
        permissions: {
          manager: {
            daily_business: ['create', 'edit', 'view', 'delete'],
            stock_check: ['create', 'edit', 'view', 'delete'],
            liter_statement: ['create', 'edit', 'view', 'delete']
          },
          staff: {
            daily_business: ['create', 'view'],
            stock_check: ['create', 'view'],
            liter_statement: ['create', 'view']
          }
        }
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
    const isAdding = !formData.roles.includes(role);
    
    setFormData(prev => {
      const newRoles = prev.roles.includes(role)
        ? prev.roles.filter(r => r !== role)
        : [...prev.roles, role];
      
      const newPermissions = { ...prev.permissions };
      
      if (isAdding) {
        // Set default permissions when role is added
        if (role === 'manager') {
          modules.forEach(module => {
            newPermissions.manager[module.key] = ['create', 'edit', 'view', 'delete'];
          });
        } else if (role === 'staff') {
          modules.forEach(module => {
            newPermissions.staff[module.key] = ['create', 'view'];
          });
        }
      } else {
        // Clear permissions when role is removed
        if (role === 'manager') {
          modules.forEach(module => {
            newPermissions.manager[module.key] = [];
          });
        } else if (role === 'staff') {
          modules.forEach(module => {
            newPermissions.staff[module.key] = [];
          });
        }
      }
      
      return {
        ...prev,
        roles: newRoles,
        permissions: newPermissions
      };
    });
  };

  const handlePermissionChange = (role, module, permission) => {
    setFormData(prev => {
      // Create deep copy of permissions to avoid mutation
      const newPermissions = {
        manager: {
          daily_business: [...(prev.permissions.manager?.daily_business || [])],
          stock_check: [...(prev.permissions.manager?.stock_check || [])],
          liter_statement: [...(prev.permissions.manager?.liter_statement || [])]
        },
        staff: {
          daily_business: [...(prev.permissions.staff?.daily_business || [])],
          stock_check: [...(prev.permissions.staff?.stock_check || [])],
          liter_statement: [...(prev.permissions.staff?.liter_statement || [])]
        }
      };
      
      const modulePermissions = [...(newPermissions[role][module] || [])];
      
      if (modulePermissions.includes(permission)) {
        // Remove permission
        newPermissions[role][module] = modulePermissions.filter(p => p !== permission);
      } else {
        // Add permission
        newPermissions[role][module] = [...modulePermissions, permission];
      }
      
      return {
        ...prev,
        permissions: newPermissions
      };
    });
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
        shop_code: formData.shop_code ? formData.shop_code.trim() : '',
        roles: formData.roles,
        permissions: formData.permissions,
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
      <div className="bg-white rounded-2xl sm:rounded-3xl p-6 sm:p-8 max-w-4xl w-full shadow-2xl border border-gray-100 slide-in my-8 max-h-[90vh] overflow-y-auto">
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
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-dark mb-2">Name *</label>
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
              <label className="block text-sm font-semibold text-dark mb-2">Phone Number *</label>
              <input
                type="text"
                name="phone"
                value={formData.phone}
                onChange={(e) => {
                  const value = e.target.value.replace(/\D/g, '');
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
              <label className="block text-sm font-semibold text-dark mb-2">Shop Code</label>
              <input
                type="text"
                name="shop_code"
                value={formData.shop_code}
                onChange={handleChange}
                className="w-full px-4 py-2 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-dark mb-2">Select Roles *</label>
            <div className="flex gap-4 mt-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.roles.includes('manager')}
                  onChange={() => handleRoleChange('manager')}
                  className="accent-primary w-5 h-5"
                />
                <span className="font-medium">Manager</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.roles.includes('staff')}
                  onChange={() => handleRoleChange('staff')}
                  className="accent-primary w-5 h-5"
                />
                <span className="font-medium">Staff</span>
              </label>
            </div>
            {errors.roles && <p className="text-red-500 text-sm mt-1">{errors.roles}</p>}
          </div>

          {/* Permissions Section */}
          {formData.roles.length > 0 && (
            <div className="border-t pt-4 mt-4">
              <h3 className="text-lg font-bold text-dark mb-4">Permissions</h3>
              
              {formData.roles.map(role => (
                <div key={role} className="mb-6 last:mb-0">
                  <h4 className="text-md font-semibold text-primary mb-3 capitalize">{role} Permissions</h4>
                  
                  <div className="space-y-4">
                    {modules.map(module => (
                      <div key={module.key} className="bg-gray-50 p-4 rounded-lg">
                        <h5 className="font-semibold text-sm text-gray-700 mb-2">{module.label}</h5>
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                          {permissions.map(permission => {
                            const isChecked = formData.permissions[role]?.[module.key]?.includes(permission.key) || false;
                            return (
                              <label
                                key={permission.key}
                                className="flex items-center gap-2 cursor-pointer p-2 rounded hover:bg-gray-100 transition-colors"
                                onClick={(e) => {
                                  // Prevent double triggering
                                  e.stopPropagation();
                                }}
                              >
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={(e) => {
                                    e.stopPropagation();
                                    handlePermissionChange(role, module.key, permission.key);
                                  }}
                                  className="accent-primary w-4 h-4 cursor-pointer"
                                />
                                <span className="text-sm text-gray-700 cursor-pointer">{permission.label}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Password Fields */}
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
