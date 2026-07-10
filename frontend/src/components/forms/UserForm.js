import React, { useState, useEffect } from 'react';
import api from '../../utils/api';

const MODULES = [
  { key: 'daily_business', label: 'Daily Business' },
  { key: 'stock_check', label: 'Stock Check' },
  { key: 'liter_statement', label: 'Liter Statement' }
];

const PERMISSIONS = [
  { key: 'create', label: 'Create' },
  { key: 'edit', label: 'Update' },
  { key: 'view', label: 'View' },
  { key: 'delete', label: 'Delete' }
];

const emptyPermissions = () => ({
  daily_business: [],
  stock_check: [],
  liter_statement: []
});

const defaultManagerPermissions = () => ({
  daily_business: ['create', 'edit', 'view', 'delete'],
  stock_check: ['create', 'edit', 'view', 'delete'],
  liter_statement: ['create', 'edit', 'view', 'delete']
});

const defaultStaffPermissions = () => ({
  daily_business: ['create', 'view'],
  stock_check: ['create', 'view'],
  liter_statement: ['create', 'view']
});

// Shared by UserModal (edit, in a modal) and CreateUserPage (create, full page).
// Both screens used to reimplement this exact form/validation/submit logic
// independently; this is the single source of truth for it now.
const UserForm = ({ user, onSuccess, onCancel }) => {
  const isEdit = Boolean(user);

  const buildInitialState = () => {
    if (!user) {
      return {
        name: '',
        phone: '',
        shop_name: '',
        shop_code: '',
        roles: [],
        managerPassword: '',
        staffPassword: '',
        permissions: {
          manager: defaultManagerPermissions(),
          staff: defaultStaffPermissions()
        }
      };
    }

    const userRoles = Array.isArray(user.roles) ? user.roles.map(r => r.toLowerCase()) : [];
    const initialPermissions = { manager: emptyPermissions(), staff: emptyPermissions() };

    if (user.permissions) {
      ['manager', 'staff'].forEach(role => {
        if (user.permissions[role]) {
          Object.keys(user.permissions[role]).forEach(module => {
            if (initialPermissions[role][module] !== undefined) {
              initialPermissions[role][module] = user.permissions[role][module] || [];
            }
          });
        }
      });
    } else {
      if (userRoles.includes('manager')) initialPermissions.manager = defaultManagerPermissions();
      if (userRoles.includes('staff')) initialPermissions.staff = defaultStaffPermissions();
    }

    return {
      name: user.name || '',
      phone: user.phone || '',
      shop_name: user.shop_name || '',
      shop_code: user.shop_code || '',
      roles: userRoles,
      managerPassword: '',
      staffPassword: '',
      permissions: initialPermissions
    };
  };

  const [formData, setFormData] = useState(buildInitialState);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setFormData(buildInitialState());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors(prev => ({ ...prev, [name]: undefined }));
    }
  };

  const handlePhoneChange = (e) => {
    const value = e.target.value.replace(/\D/g, '').slice(0, 20);
    setFormData(prev => ({ ...prev, phone: value }));
    if (errors.phone) {
      setErrors(prev => ({ ...prev, phone: undefined }));
    }
  };

  const handleRoleChange = (role) => {
    const isAdding = !formData.roles.includes(role);

    setFormData(prev => {
      const newRoles = isAdding ? [...prev.roles, role] : prev.roles.filter(r => r !== role);
      const newPermissions = {
        manager: { ...prev.permissions.manager },
        staff: { ...prev.permissions.staff }
      };

      if (isAdding) {
        const defaults = role === 'manager' ? defaultManagerPermissions() : defaultStaffPermissions();
        MODULES.forEach(module => {
          if (!newPermissions[role][module.key] || newPermissions[role][module.key].length === 0) {
            newPermissions[role][module.key] = defaults[module.key];
          }
        });
      } else {
        MODULES.forEach(module => {
          newPermissions[role][module.key] = [];
        });
      }

      return { ...prev, roles: newRoles, permissions: newPermissions };
    });

    if (errors.roles) {
      setErrors(prev => ({ ...prev, roles: undefined }));
    }
  };

  const handlePermissionChange = (role, module, permission) => {
    setFormData(prev => {
      const modulePermissions = [...(prev.permissions[role][module] || [])];
      const updated = modulePermissions.includes(permission)
        ? modulePermissions.filter(p => p !== permission)
        : [...modulePermissions, permission];

      return {
        ...prev,
        permissions: {
          ...prev.permissions,
          [role]: { ...prev.permissions[role], [module]: updated }
        }
      };
    });
  };

  const validate = () => {
    if (!formData.roles || formData.roles.length === 0) {
      setErrors({ roles: 'At least one role is required' });
      return false;
    }
    if (!formData.phone || formData.phone.length < 10) {
      setErrors({ phone: 'Phone number must be at least 10 digits' });
      return false;
    }
    if (!isEdit && (!formData.name || formData.name.trim().length === 0)) {
      setErrors({ name: 'Name is required' });
      return false;
    }

    const passwordRequired = !isEdit;
    if (formData.roles.includes('manager')) {
      const pw = formData.managerPassword;
      if (passwordRequired && (!pw || pw.length < 6)) {
        setErrors({ managerPassword: 'Manager password is required (min 6 characters)' });
        return false;
      }
      if (!passwordRequired && pw && pw.length < 6) {
        setErrors({ managerPassword: 'Manager password must be at least 6 characters' });
        return false;
      }
    }
    if (formData.roles.includes('staff')) {
      const pw = formData.staffPassword;
      if (passwordRequired && (!pw || pw.length < 6)) {
        setErrors({ staffPassword: 'Staff password is required (min 6 characters)' });
        return false;
      }
      if (!passwordRequired && pw && pw.length < 6) {
        setErrors({ staffPassword: 'Staff password must be at least 6 characters' });
        return false;
      }
    }
    return true;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrors({});
    if (!validate()) return;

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

      const response = isEdit
        ? await api.put(`/users/${user.id}`, data)
        : await api.post('/users', data);

      if (onSuccess) onSuccess(response.data.user);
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
      } else if (error.response?.status === 401) {
        setErrors({ general: 'Your session has expired. Please log in again.' });
      } else {
        setErrors({ general: error.message || 'Failed to save user. Please try again.' });
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div>
        <h3 className="text-lg font-bold text-dark mb-4 flex items-center gap-2">
          <i className="fas fa-user text-primary"></i>
          Basic Information
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold text-dark mb-2">Name *</label>
            <input
              type="text"
              name="name"
              value={formData.name}
              onChange={handleChange}
              required
              className={`w-full px-4 py-2.5 rounded-xl border-2 ${errors.name ? 'border-red-400' : 'border-gray-200'} focus:outline-none focus:ring-4 focus:ring-primary/20 focus:border-primary transition-all`}
            />
            {errors.name && <p className="text-red-500 text-sm mt-1">{errors.name}</p>}
          </div>

          <div>
            <label className="block text-sm font-semibold text-dark mb-2">Phone Number *</label>
            <input
              type="text"
              name="phone"
              value={formData.phone}
              onChange={handlePhoneChange}
              required
              minLength={10}
              maxLength={20}
              pattern="[0-9]{10,20}"
              className={`w-full px-4 py-2.5 rounded-xl border-2 ${errors.phone ? 'border-red-400' : 'border-gray-200'} focus:outline-none focus:ring-4 focus:ring-primary/20 focus:border-primary transition-all`}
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
              className="w-full px-4 py-2.5 rounded-xl border-2 border-gray-200 focus:outline-none focus:ring-4 focus:ring-primary/20 focus:border-primary transition-all"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-dark mb-2">Shop Code</label>
            <input
              type="text"
              name="shop_code"
              value={formData.shop_code}
              onChange={handleChange}
              className="w-full px-4 py-2.5 rounded-xl border-2 border-gray-200 focus:outline-none focus:ring-4 focus:ring-primary/20 focus:border-primary transition-all"
            />
          </div>
        </div>
      </div>

      <div className="border-t border-gray-100 pt-6">
        <h3 className="text-lg font-bold text-dark mb-4 flex items-center gap-2">
          <i className="fas fa-user-tag text-primary"></i>
          Select Roles *
        </h3>
        <div className="flex flex-wrap gap-4">
          <label className="flex items-center gap-3 cursor-pointer px-4 py-3 rounded-xl border-2 border-gray-200 hover:border-primary/50 transition-all">
            <input
              type="checkbox"
              checked={formData.roles.includes('manager')}
              onChange={() => handleRoleChange('manager')}
              className="accent-primary w-5 h-5"
            />
            <span className="font-semibold">Manager</span>
          </label>
          <label className="flex items-center gap-3 cursor-pointer px-4 py-3 rounded-xl border-2 border-gray-200 hover:border-primary/50 transition-all">
            <input
              type="checkbox"
              checked={formData.roles.includes('staff')}
              onChange={() => handleRoleChange('staff')}
              className="accent-primary w-5 h-5"
            />
            <span className="font-semibold">Staff</span>
          </label>
        </div>
        {errors.roles && <p className="text-red-500 text-sm mt-2">{errors.roles}</p>}
      </div>

      {formData.roles.length > 0 && (
        <div className="border-t border-gray-100 pt-6">
          <h3 className="text-lg font-bold text-dark mb-4 flex items-center gap-2">
            <i className="fas fa-key text-primary"></i>
            Permissions
          </h3>

          {formData.roles.map(role => (
            <div key={role} className="mb-6 last:mb-0">
              <h4 className="text-sm font-bold text-primary mb-3 capitalize flex items-center gap-2">
                <i className={`fas ${role === 'manager' ? 'fa-user-tie' : 'fa-user'} text-xs`}></i>
                {role} Permissions
              </h4>
              <div className="space-y-3">
                {MODULES.map(module => (
                  <div key={module.key} className="bg-gray-50 p-4 rounded-xl border border-gray-100">
                    <h5 className="font-semibold text-sm text-gray-700 mb-3">{module.label}</h5>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                      {PERMISSIONS.map(permission => {
                        const isChecked = formData.permissions[role]?.[module.key]?.includes(permission.key) || false;
                        return (
                          <label
                            key={permission.key}
                            className="flex items-center gap-2 cursor-pointer p-2 rounded-lg hover:bg-white transition-colors"
                          >
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => handlePermissionChange(role, module.key, permission.key)}
                              className="accent-primary w-4 h-4 cursor-pointer"
                            />
                            <span className="text-sm text-gray-700">{permission.label}</span>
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

      {(formData.roles.includes('manager') || formData.roles.includes('staff')) && (
        <div className="border-t border-gray-100 pt-6">
          <h3 className="text-lg font-bold text-dark mb-4 flex items-center gap-2">
            <i className="fas fa-lock text-primary"></i>
            Passwords
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {formData.roles.includes('manager') && (
              <div>
                <label className="block text-sm font-semibold text-dark mb-2">
                  Manager Password {isEdit ? '(leave blank to keep current)' : '*'}
                </label>
                <input
                  type="password"
                  name="managerPassword"
                  value={formData.managerPassword}
                  onChange={handleChange}
                  required={!isEdit}
                  minLength={6}
                  className={`w-full px-4 py-2.5 rounded-xl border-2 ${errors.managerPassword ? 'border-red-400' : 'border-gray-200'} focus:outline-none focus:ring-4 focus:ring-primary/20 focus:border-primary transition-all`}
                />
                {errors.managerPassword && <p className="text-red-500 text-sm mt-1">{errors.managerPassword}</p>}
              </div>
            )}

            {formData.roles.includes('staff') && (
              <div>
                <label className="block text-sm font-semibold text-dark mb-2">
                  Staff Password {isEdit ? '(leave blank to keep current)' : '*'}
                </label>
                <input
                  type="password"
                  name="staffPassword"
                  value={formData.staffPassword}
                  onChange={handleChange}
                  required={!isEdit}
                  minLength={6}
                  className={`w-full px-4 py-2.5 rounded-xl border-2 ${errors.staffPassword ? 'border-red-400' : 'border-gray-200'} focus:outline-none focus:ring-4 focus:ring-primary/20 focus:border-primary transition-all`}
                />
                {errors.staffPassword && <p className="text-red-500 text-sm mt-1">{errors.staffPassword}</p>}
              </div>
            )}
          </div>
        </div>
      )}

      {errors.general && (
        <div className="p-4 bg-red-50 border-2 border-red-200 rounded-xl">
          <p className="text-red-600 text-sm font-medium"><i className="fas fa-exclamation-circle mr-2"></i>{errors.general}</p>
        </div>
      )}

      <div className="flex gap-4 pt-4 border-t border-gray-100">
        <button
          type="button"
          onClick={onCancel}
          disabled={loading}
          className="flex-1 px-6 py-3 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl font-bold transition-all duration-300 disabled:opacity-50"
        >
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
              <span>{isEdit ? 'Saving...' : 'Creating...'}</span>
            </>
          ) : (
            <>
              <i className={`fas ${isEdit ? 'fa-save' : 'fa-plus'}`}></i>
              <span>{isEdit ? 'Update User' : 'Create User'}</span>
            </>
          )}
        </button>
      </div>
    </form>
  );
};

export default UserForm;
