import React, { useState } from 'react';
import axios from 'axios';
import { API_URL } from '../../utils/constants';

const CreateUserPage = ({ onBack }) => {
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

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
    // Clear error when user types
    if (errors[name]) {
      setErrors(prev => ({ ...prev, [name]: undefined }));
    }
  };

  const handleRoleChange = (role) => {
    const isAdding = !formData.roles.includes(role);
    
    setFormData(prev => {
      const newRoles = prev.roles.includes(role)
        ? prev.roles.filter(r => r !== role)
        : [...prev.roles, role];
      
      // Create deep copy of permissions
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
      
      if (isAdding) {
        // Set default permissions when role is added (only if not already set)
        if (role === 'manager') {
          modules.forEach(module => {
            // Only set defaults if permissions are empty
            if (!newPermissions.manager[module.key] || newPermissions.manager[module.key].length === 0) {
              newPermissions.manager[module.key] = ['create', 'edit', 'view', 'delete'];
            }
          });
        } else if (role === 'staff') {
          modules.forEach(module => {
            // Only set defaults if permissions are empty
            if (!newPermissions.staff[module.key] || newPermissions.staff[module.key].length === 0) {
              newPermissions.staff[module.key] = ['create', 'view'];
            }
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
    
    // Clear role error
    if (errors.roles) {
      setErrors(prev => ({ ...prev, roles: undefined }));
    }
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

    // Validate name
    if (!formData.name || formData.name.trim().length === 0) {
      setErrors({ name: 'Name is required' });
      return;
    }

    // Validate passwords for new users
    if (formData.roles.includes('manager') && (!formData.managerPassword || formData.managerPassword.length < 6)) {
      setErrors({ managerPassword: 'Manager password is required (min 6 characters)' });
      return;
    }
    if (formData.roles.includes('staff') && (!formData.staffPassword || formData.staffPassword.length < 6)) {
      setErrors({ staffPassword: 'Staff password is required (min 6 characters)' });
      return;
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

      await axios.post(`${API_URL}/users`, data, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });

      // Navigate back to users page on success
      if (onBack) {
        onBack();
      } else {
        // Fallback navigation
        window.location.href = '/#users';
        window.location.reload();
      }
    } catch (error) {
      console.error('Error creating user:', error);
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
        alert(error.message || 'Failed to create user. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else {
      window.history.back();
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-2 sm:px-3">
      {/* Header */}
      <div className="flex items-center justify-between mb-6 md:mb-8">
        <div className="flex items-center gap-3 sm:gap-4">
          <button
            onClick={handleBack}
            className="w-10 h-10 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-600 hover:text-gray-800 transition-all duration-300 flex items-center justify-center btn-hover-scale"
          >
            <i className="fas fa-arrow-left"></i>
          </button>
          <div>
            <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold gradient-text flex items-center gap-2 sm:gap-3">
              <div className="w-10 h-10 sm:w-12 sm:h-12 bg-gradient-to-br from-primary to-accent rounded-xl flex items-center justify-center shadow-lg">
                <i className="fas fa-user-plus text-white text-lg sm:text-xl"></i>
              </div>
              Create New User
            </h1>
            <p className="text-gray-600 ml-0 sm:ml-14 md:ml-16 text-sm sm:text-base mt-1">Add a new user with role-based permissions</p>
          </div>
        </div>
      </div>

      {/* Form */}
      <div className="bg-white rounded-2xl sm:rounded-3xl shadow-xl border border-gray-100 p-6 sm:p-8">
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Basic Information */}
          <div>
            <h2 className="text-xl font-bold text-dark mb-4 flex items-center gap-2">
              <i className="fas fa-user text-primary"></i>
              Basic Information
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-dark mb-2">Name *</label>
                <input
                  type="text"
                  name="name"
                  value={formData.name}
                  onChange={handleChange}
                  required
                  className={`w-full px-4 py-2 rounded-lg border ${errors.name ? 'border-red-500' : 'border-gray-300'} focus:outline-none focus:ring-2 focus:ring-primary`}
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
                    if (errors.phone) {
                      setErrors(prev => ({ ...prev, phone: undefined }));
                    }
                  }}
                  required
                  minLength={10}
                  maxLength={20}
                  pattern="[0-9]{10,20}"
                  className={`w-full px-4 py-2 rounded-lg border ${errors.phone ? 'border-red-500' : 'border-gray-300'} focus:outline-none focus:ring-2 focus:ring-primary`}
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
          </div>

          {/* Roles Section */}
          <div className="border-t pt-6">
            <h2 className="text-xl font-bold text-dark mb-4 flex items-center gap-2">
              <i className="fas fa-user-tag text-primary"></i>
              Select Roles *
            </h2>
            <div className="flex gap-6 mt-2">
              <label className="flex items-center gap-3 cursor-pointer p-3 rounded-lg border-2 border-gray-200 hover:border-primary transition-all duration-300">
                <input
                  type="checkbox"
                  checked={formData.roles.includes('manager')}
                  onChange={() => handleRoleChange('manager')}
                  className="accent-primary w-5 h-5"
                />
                <span className="font-medium text-lg">Manager</span>
              </label>
              <label className="flex items-center gap-3 cursor-pointer p-3 rounded-lg border-2 border-gray-200 hover:border-primary transition-all duration-300">
                <input
                  type="checkbox"
                  checked={formData.roles.includes('staff')}
                  onChange={() => handleRoleChange('staff')}
                  className="accent-primary w-5 h-5"
                />
                <span className="font-medium text-lg">Staff</span>
              </label>
            </div>
            {errors.roles && <p className="text-red-500 text-sm mt-2">{errors.roles}</p>}
          </div>

          {/* Permissions Section */}
          {formData.roles.length > 0 && (
            <div className="border-t pt-6">
              <h2 className="text-xl font-bold text-dark mb-4 flex items-center gap-2">
                <i className="fas fa-key text-primary"></i>
                Permissions
              </h2>
              
              {formData.roles.map(role => (
                <div key={role} className="mb-6 last:mb-0">
                  <h3 className="text-lg font-semibold text-primary mb-4 capitalize flex items-center gap-2">
                    <i className={`fas ${role === 'manager' ? 'fa-user-tie' : 'fa-user'} text-sm`}></i>
                    {role} Permissions
                  </h3>
                  
                  <div className="space-y-4">
                    {modules.map(module => (
                      <div key={module.key} className="bg-gray-50 p-4 rounded-lg border border-gray-200">
                        <h4 className="font-semibold text-base text-gray-800 mb-3 flex items-center gap-2">
                          <i className="fas fa-folder text-primary text-sm"></i>
                          {module.label}
                        </h4>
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
          <div className="border-t pt-6">
            <h2 className="text-xl font-bold text-dark mb-4 flex items-center gap-2">
              <i className="fas fa-lock text-primary"></i>
              Passwords
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {formData.roles.includes('manager') && (
                <div>
                  <label className="block text-sm font-semibold text-dark mb-2">
                    Manager Password *
                  </label>
                  <input
                    type="password"
                    name="managerPassword"
                    value={formData.managerPassword}
                    onChange={handleChange}
                    required
                    minLength={6}
                    className={`w-full px-4 py-2 rounded-lg border ${errors.managerPassword ? 'border-red-500' : 'border-gray-300'} focus:outline-none focus:ring-2 focus:ring-primary`}
                  />
                  {errors.managerPassword && <p className="text-red-500 text-sm mt-1">{errors.managerPassword}</p>}
                </div>
              )}

              {formData.roles.includes('staff') && (
                <div>
                  <label className="block text-sm font-semibold text-dark mb-2">
                    Staff Password *
                  </label>
                  <input
                    type="password"
                    name="staffPassword"
                    value={formData.staffPassword}
                    onChange={handleChange}
                    required
                    minLength={6}
                    className={`w-full px-4 py-2 rounded-lg border ${errors.staffPassword ? 'border-red-500' : 'border-gray-300'} focus:outline-none focus:ring-2 focus:ring-primary`}
                  />
                  {errors.staffPassword && <p className="text-red-500 text-sm mt-1">{errors.staffPassword}</p>}
                </div>
              )}
            </div>
          </div>

          {errors.general && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-lg">
              <p className="text-red-600 text-sm">{errors.general}</p>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex gap-4 pt-4 border-t">
            <button
              type="button"
              onClick={handleBack}
              className="flex-1 px-6 py-3 bg-gradient-to-r from-gray-200 to-gray-300 text-gray-700 rounded-xl hover:from-gray-300 hover:to-gray-400 transition-all duration-300 font-semibold btn-hover-lift"
            >
              <i className="fas fa-times mr-2"></i>
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex-1 px-6 py-3 bg-gradient-to-r from-primary via-primary-dark to-indigo-600 text-white rounded-xl hover:shadow-lg transition-all duration-300 disabled:opacity-50 font-bold btn-hover-lift flex items-center justify-center gap-2"
            >
              {loading ? (
                <>
                  <i className="fas fa-spinner fa-spin"></i>
                  <span>Creating...</span>
                </>
              ) : (
                <>
                  <i className="fas fa-user-plus"></i>
                  <span>Create User</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default CreateUserPage;

