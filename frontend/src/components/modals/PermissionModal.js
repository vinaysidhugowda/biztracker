import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { API_URL } from '../../utils/constants';

const PermissionModal = ({ role, onClose, onUpdate }) => {
  const [permissions, setPermissions] = useState({
    daily_business: [],
    stock_check: [],
    liter_statement: []
  });
  const [availablePermissions, setAvailablePermissions] = useState({
    daily_business: [],
    stock_check: [],
    liter_statement: []
  });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Map module names to display names
  const moduleDisplayNames = {
    daily_business: 'Daily Business',
    stock_check: 'Stock Check',
    liter_statement: 'Liter Statement'
  };

  // Map permission names to display names
  const permissionDisplayNames = {
    create: 'Create',
    view: 'Read',
    edit: 'Update',
    delete: 'Delete'
  };

  // Permission order for consistent display
  const permissionOrder = ['create', 'view', 'edit', 'delete'];

  useEffect(() => {
    if (role) {
      fetchPermissions();
    }
  }, [role]);

  const fetchPermissions = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await axios.get(`${API_URL}/roles/${role.id}/permissions`);
      const { permissions: rolePermissions } = response.data;
      
      // Store available permissions (all permissions for each module)
      const formattedAvailablePermissions = {
        daily_business: [],
        stock_check: [],
        liter_statement: []
      };

      // Convert permissions array to object structure
      const formattedPermissions = {
        daily_business: [],
        stock_check: [],
        liter_statement: []
      };

      Object.keys(rolePermissions).forEach(module => {
        // Store all available permissions for this module
        formattedAvailablePermissions[module] = rolePermissions[module]
          .map(p => p.name);
        
        // Store only checked permissions
        formattedPermissions[module] = rolePermissions[module]
          .filter(p => p.checked)
          .map(p => p.name);
      });

      setAvailablePermissions(formattedAvailablePermissions);
      setPermissions(formattedPermissions);
    } catch (error) {
      console.error('Error fetching permissions:', error);
      let errorMessage = 'Failed to load permissions';
      if (error.response) {
        if (error.response.status === 401) {
          errorMessage = 'Your session has expired. Please log in again.';
        } else if (error.response.status === 403) {
          errorMessage = 'You do not have permission to view role permissions.';
        } else if (error.response.data?.error) {
          errorMessage = error.response.data.error;
        }
      } else if (error.message) {
        errorMessage = `Network error: ${error.message}`;
      }
      setError(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  const handlePermissionChange = (module, permissionName, checked) => {
    setPermissions(prev => {
      const updated = { ...prev };
      if (checked) {
        // Add permission if not already present
        if (!updated[module].includes(permissionName)) {
          updated[module] = [...updated[module], permissionName];
        }
      } else {
        // Remove permission
        updated[module] = updated[module].filter(p => p !== permissionName);
      }
      return updated;
    });
  };

  const handleModuleSelectAll = (module, allPermissions, checked) => {
    setPermissions(prev => ({
      ...prev,
      [module]: checked ? [...allPermissions] : []
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');

    // Validate permissions object
    if (!permissions || typeof permissions !== 'object') {
      setError('Invalid permissions data');
      setSaving(false);
      return;
    }

    // Validate that permissions is an object with arrays
    const isValid = Object.keys(permissions).every(module => 
      Array.isArray(permissions[module])
    );

    if (!isValid) {
      setError('Permissions must be arrays for each module');
      setSaving(false);
      return;
    }

    try {
      const token = localStorage.getItem('token');
      if (!token) {
        setError('You are not authenticated. Please log in again.');
        setSaving(false);
        return;
      }

      const response = await axios.put(
        `${API_URL}/roles/${role.id}/permissions`,
        { permissions },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      
      // Wait for the update callback to complete before closing
      if (onUpdate) {
        await onUpdate();
      }
      
      // Small delay to ensure UI updates
      await new Promise(resolve => setTimeout(resolve, 100));
      
      onClose();
    } catch (error) {
      console.error('[PERMISSION MODAL] Error saving permissions:', {
        error,
        response: error.response?.data,
        status: error.response?.status,
        statusText: error.response?.statusText
      });

      let errorMessage = 'Failed to save permissions';
      if (error.response) {
        if (error.response.status === 401) {
          errorMessage = 'Your session has expired. Please log in again.';
        } else if (error.response.status === 403) {
          errorMessage = 'You do not have permission to modify role permissions.';
        } else if (error.response.status === 404) {
          errorMessage = 'Role not found.';
        } else if (error.response.data?.error) {
          errorMessage = error.response.data.error;
        } else if (error.response.data?.message) {
          errorMessage = error.response.data.message;
        } else if (error.response.data?.errors) {
          errorMessage = Array.isArray(error.response.data.errors)
            ? error.response.data.errors.map(e => e.msg || e.message || JSON.stringify(e)).join(', ')
            : JSON.stringify(error.response.data.errors);
        }
      } else if (error.message) {
        errorMessage = `Network error: ${error.message}`;
      }
      
      setError(errorMessage);
    } finally {
      setSaving(false);
    }
  };

  // Get all available permissions for a module
  const getAllPermissions = (module) => {
    // Return available permissions from API, or fallback to standard order
    if (availablePermissions[module] && availablePermissions[module].length > 0) {
      // Sort permissions according to permissionOrder
      return permissionOrder.filter(p => availablePermissions[module].includes(p));
    }
    return permissionOrder;
  };

  if (!role) return null;

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl sm:rounded-3xl p-6 sm:p-8 max-w-4xl w-full shadow-2xl border border-gray-100 slide-in my-8 max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center mb-4 sm:mb-6">
          <h2 className="text-xl sm:text-2xl md:text-3xl font-bold gradient-text flex items-center gap-2 sm:gap-3">
            <div className="w-8 h-8 sm:w-10 sm:h-10 bg-gradient-to-br from-primary to-accent rounded-xl flex items-center justify-center">
              <i className="fas fa-user-shield text-white text-sm sm:text-base"></i>
            </div>
            <span className="break-words">Edit Permissions - {role.name}</span>
          </h2>
          <button
            onClick={onClose}
            className="w-10 h-10 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-600 hover:text-gray-800 transition-all duration-300 flex items-center justify-center btn-hover-scale"
          >
            <i className="fas fa-times"></i>
          </button>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-12">
            <div className="text-center">
              <i className="fas fa-spinner fa-spin text-4xl text-primary mb-4"></i>
              <p className="text-gray-600">Loading permissions...</p>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="space-y-6">
              {/* Daily Business Module */}
              <div className="border-2 border-gray-200 rounded-xl sm:rounded-2xl p-4 sm:p-6 hover:border-primary/50 transition-all duration-300">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-3 sm:mb-4 gap-2 sm:gap-0">
                  <h3 className="text-lg sm:text-xl font-bold text-gray-800 flex items-center gap-2 sm:gap-3">
                    <div className="w-8 h-8 sm:w-10 sm:h-10 bg-gradient-to-br from-primary to-primary-dark rounded-xl flex items-center justify-center">
                      <i className="fas fa-clipboard-check text-white text-sm sm:text-base"></i>
                    </div>
                    {moduleDisplayNames.daily_business}
                  </h3>
                  <label className="flex items-center gap-2 cursor-pointer text-sm font-semibold text-gray-600 hover:text-primary transition-colors">
                    <input
                      type="checkbox"
                      checked={getAllPermissions('daily_business').length > 0 && 
                               permissions.daily_business.length === getAllPermissions('daily_business').length}
                      onChange={(e) => handleModuleSelectAll('daily_business', getAllPermissions('daily_business'), e.target.checked)}
                      className="w-4 h-4 text-primary rounded focus:ring-2 focus:ring-primary"
                    />
                    Select All
                  </label>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-4">
                  {getAllPermissions('daily_business').map((permName) => (
                    <label
                      key={permName}
                      className="flex items-center gap-2 p-2 sm:p-3 bg-gray-50 rounded-lg sm:rounded-xl hover:bg-gray-100 cursor-pointer transition-all duration-200 border-2 border-transparent hover:border-primary/30"
                    >
                      <input
                        type="checkbox"
                        checked={permissions.daily_business.includes(permName)}
                        onChange={(e) => handlePermissionChange('daily_business', permName, e.target.checked)}
                        className="w-4 h-4 sm:w-5 sm:h-5 text-primary rounded focus:ring-2 focus:ring-primary"
                        aria-label={`${permissionDisplayNames[permName]} permission for ${moduleDisplayNames.daily_business}`}
                      />
                      <span className="font-semibold text-gray-700 text-sm sm:text-base">
                        {permissionDisplayNames[permName]}
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Stock Check Module */}
              <div className="border-2 border-gray-200 rounded-xl sm:rounded-2xl p-4 sm:p-6 hover:border-green-500/50 transition-all duration-300">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-3 sm:mb-4 gap-2 sm:gap-0">
                  <h3 className="text-lg sm:text-xl font-bold text-gray-800 flex items-center gap-2 sm:gap-3">
                    <div className="w-8 h-8 sm:w-10 sm:h-10 bg-gradient-to-br from-green-500 to-emerald-600 rounded-xl flex items-center justify-center">
                      <i className="fas fa-boxes text-white text-sm sm:text-base"></i>
                    </div>
                    {moduleDisplayNames.stock_check}
                  </h3>
                  <label className="flex items-center gap-2 cursor-pointer text-sm font-semibold text-gray-600 hover:text-green-600 transition-colors">
                    <input
                      type="checkbox"
                      checked={getAllPermissions('stock_check').length > 0 && 
                               permissions.stock_check.length === getAllPermissions('stock_check').length}
                      onChange={(e) => handleModuleSelectAll('stock_check', getAllPermissions('stock_check'), e.target.checked)}
                      className="w-4 h-4 text-green-600 rounded focus:ring-2 focus:ring-green-600"
                    />
                    Select All
                  </label>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-4">
                  {getAllPermissions('stock_check').map((permName) => (
                    <label
                      key={permName}
                      className="flex items-center gap-2 p-2 sm:p-3 bg-gray-50 rounded-lg sm:rounded-xl hover:bg-gray-100 cursor-pointer transition-all duration-200 border-2 border-transparent hover:border-green-500/30"
                    >
                      <input
                        type="checkbox"
                        checked={permissions.stock_check.includes(permName)}
                        onChange={(e) => handlePermissionChange('stock_check', permName, e.target.checked)}
                        className="w-4 h-4 sm:w-5 sm:h-5 text-green-600 rounded focus:ring-2 focus:ring-green-600"
                        aria-label={`${permissionDisplayNames[permName]} permission for ${moduleDisplayNames.stock_check}`}
                      />
                      <span className="font-semibold text-gray-700 text-sm sm:text-base">
                        {permissionDisplayNames[permName]}
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Liter Statement Module */}
              <div className="border-2 border-gray-200 rounded-xl sm:rounded-2xl p-4 sm:p-6 hover:border-yellow-500/50 transition-all duration-300">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-3 sm:mb-4 gap-2 sm:gap-0">
                  <h3 className="text-lg sm:text-xl font-bold text-gray-800 flex items-center gap-2 sm:gap-3">
                    <div className="w-8 h-8 sm:w-10 sm:h-10 bg-gradient-to-br from-yellow-500 to-orange-600 rounded-xl flex items-center justify-center">
                      <i className="fas fa-file-alt text-white text-sm sm:text-base"></i>
                    </div>
                    {moduleDisplayNames.liter_statement}
                  </h3>
                  <label className="flex items-center gap-2 cursor-pointer text-sm font-semibold text-gray-600 hover:text-yellow-600 transition-colors">
                    <input
                      type="checkbox"
                      checked={getAllPermissions('liter_statement').length > 0 && 
                               permissions.liter_statement.length === getAllPermissions('liter_statement').length}
                      onChange={(e) => handleModuleSelectAll('liter_statement', getAllPermissions('liter_statement'), e.target.checked)}
                      className="w-4 h-4 text-yellow-600 rounded focus:ring-2 focus:ring-yellow-600"
                    />
                    Select All
                  </label>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-4">
                  {getAllPermissions('liter_statement').map((permName) => (
                    <label
                      key={permName}
                      className="flex items-center gap-2 p-2 sm:p-3 bg-gray-50 rounded-lg sm:rounded-xl hover:bg-gray-100 cursor-pointer transition-all duration-200 border-2 border-transparent hover:border-yellow-500/30"
                    >
                      <input
                        type="checkbox"
                        checked={permissions.liter_statement.includes(permName)}
                        onChange={(e) => handlePermissionChange('liter_statement', permName, e.target.checked)}
                        className="w-4 h-4 sm:w-5 sm:h-5 text-yellow-600 rounded focus:ring-2 focus:ring-yellow-600"
                        aria-label={`${permissionDisplayNames[permName]} permission for ${moduleDisplayNames.liter_statement}`}
                      />
                      <span className="font-semibold text-gray-700 text-sm sm:text-base">
                        {permissionDisplayNames[permName]}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            </div>

            {error && (
              <div className="mt-6 p-4 bg-red-50 border-2 border-red-200 text-red-600 font-medium text-sm rounded-xl">
                <i className="fas fa-exclamation-circle mr-2"></i>
                {error}
              </div>
            )}

            <div className="flex justify-end gap-4 mt-8">
              <button
                type="button"
                onClick={onClose}
                disabled={saving}
                className="px-6 py-3 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl font-bold transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-6 py-3 bg-gradient-to-r from-primary via-primary-dark to-indigo-600 text-white rounded-xl font-bold shadow-lg hover:shadow-xl transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed btn-hover-lift flex items-center gap-2"
              >
                {saving ? (
                  <>
                    <i className="fas fa-spinner fa-spin"></i>
                    Saving...
                  </>
                ) : (
                  <>
                    <i className="fas fa-save"></i>
                    Save Permissions
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

export default PermissionModal;

