import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { useAuth } from '../../context/AuthContext';
import PermissionModal from '../modals/PermissionModal';
import { API_URL } from '../../utils/constants';

const RolesPage = () => {
  const { isAdmin } = useAuth();
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedRole, setSelectedRole] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isAdmin) {
      fetchRoles();
    }
  }, [isAdmin]);

  const fetchRoles = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await axios.get(`${API_URL}/roles`);
      
      // Filter out Admin role - only show Manager and Staff
      const filteredRoles = response.data.roles.filter(
        role => role.name.toLowerCase() !== 'admin'
      );
      
      setRoles(filteredRoles);
    } catch (error) {
      setError(error.response?.data?.error || 'Failed to load roles');
      console.error('[ROLES PAGE] Error fetching roles:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleEditClick = (role) => {
    setSelectedRole(role);
    setShowModal(true);
  };

  const handleModalClose = () => {
    setShowModal(false);
    setSelectedRole(null);
  };

  const handlePermissionsUpdated = async () => {
    // Refresh roles after permissions are updated
    await fetchRoles();
  };

  // Map module names from API to display format
  const getModulePermissions = (permissions, moduleKey) => {
    const moduleMap = {
      dailyBusiness: 'daily_business',
      stockCheck: 'stock_check',
      literStatement: 'liter_statement'
    };
    
    const apiKey = moduleMap[moduleKey] || moduleKey;
    return permissions[apiKey] || [];
  };

  // Map permission names to display names
  const getPermissionDisplayName = (perm) => {
    const map = {
      create: 'Create',
      view: 'Read',
      edit: 'Update',
      delete: 'Delete'
    };
    return map[perm] || perm;
  };

  // Map module keys to display names
  const moduleDisplayMap = {
    dailyBusiness: 'Daily Business',
    stockCheck: 'Stock Check',
    literStatement: 'Liter Statement'
  };

  const moduleKeys = ['dailyBusiness', 'stockCheck', 'literStatement'];

  if (!isAdmin) {
    return (
      <div className="max-w-7xl mx-auto">
        <div className="bg-red-50 border-2 border-red-200 text-red-600 font-medium text-sm py-4 px-6 rounded-xl">
          <i className="fas fa-exclamation-circle mr-2"></i>
          Access denied. Admin privileges required.
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6 md:mb-8">
        <div>
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold gradient-text mb-2 flex items-center gap-2 sm:gap-3">
            <div className="w-10 h-10 sm:w-12 sm:h-12 bg-gradient-to-br from-primary to-accent rounded-xl flex items-center justify-center shadow-lg">
              <i className="fas fa-user-tag text-white text-lg sm:text-xl"></i>
            </div>
            Role Management
          </h1>
          <p className="text-gray-600 ml-0 sm:ml-12 md:ml-16 text-sm sm:text-base">Configure access permissions for different roles</p>
        </div>
      </div>

      {error && (
        <div className="mb-6 bg-red-50 border-2 border-red-200 text-red-600 font-medium text-sm py-3 px-4 rounded-xl">
          <i className="fas fa-exclamation-circle mr-2"></i>
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <div className="text-center">
            <i className="fas fa-spinner fa-spin text-4xl text-primary mb-4"></i>
            <p className="text-gray-600">Loading roles...</p>
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
            {roles.map((role) => {
              // Convert API permissions format to display format
              const displayPermissions = {
                dailyBusiness: getModulePermissions(role.permissions, 'dailyBusiness'),
                stockCheck: getModulePermissions(role.permissions, 'stockCheck'),
                literStatement: getModulePermissions(role.permissions, 'literStatement')
              };

              return (
                <div key={role.id} className="bg-white rounded-2xl sm:rounded-3xl shadow-xl border border-gray-100 p-4 sm:p-6 card-hover">
                  <div className="flex items-center justify-between mb-6">
                    <div className="flex items-center gap-3">
                      <div className={`w-12 h-12 rounded-xl flex items-center justify-center shadow-lg ${
                        role.name === 'Manager' 
                          ? 'bg-gradient-to-br from-primary to-primary-dark' 
                          : 'bg-gradient-to-br from-gray-500 to-gray-600'
                      }`}>
                        <i className="fas fa-user-shield text-white text-xl"></i>
                      </div>
                      <h3 className="text-2xl font-bold text-gray-800">{role.name}</h3>
                    </div>
                    <button
                      onClick={() => handleEditClick(role)}
                      className="px-4 py-2 bg-gradient-to-r from-primary to-primary-dark text-white rounded-lg hover:shadow-lg transition-all duration-300 text-sm font-semibold btn-hover-lift"
                    >
                      <i className="fas fa-edit mr-2"></i>Edit
                    </button>
                  </div>

                  <div className="space-y-4">
                    {moduleKeys.map((moduleKey) => {
                      const permissions = displayPermissions[moduleKey] || [];
                      const moduleName = moduleDisplayMap[moduleKey];
                      const iconMap = {
                        dailyBusiness: 'fas fa-clipboard-check text-primary',
                        stockCheck: 'fas fa-boxes text-green-500',
                        literStatement: 'fas fa-file-alt text-yellow-500'
                      };
                      const colorMap = {
                        dailyBusiness: 'from-primary/20 to-accent/20 text-primary border-primary/30',
                        stockCheck: 'from-green-500/20 to-emerald-500/20 text-green-700 border-green-500/30',
                        literStatement: 'from-yellow-500/20 to-orange-500/20 text-yellow-700 border-yellow-500/30'
                      };

                      return (
                        <div key={moduleKey}>
                          <h4 className="text-sm font-bold text-gray-600 mb-2 flex items-center gap-2">
                            <i className={iconMap[moduleKey]}></i>
                            {moduleName}
                          </h4>
                          <div className="flex gap-2 flex-wrap">
                            {permissions.length > 0 ? (
                              permissions.map((perm) => (
                                <span
                                  key={perm}
                                  className={`px-3 py-1.5 bg-gradient-to-r ${colorMap[moduleKey]} rounded-lg text-xs font-bold border`}
                                >
                                  {getPermissionDisplayName(perm)}
                                </span>
                              ))
                            ) : (
                              <span className="px-3 py-1.5 bg-gray-100 text-gray-500 rounded-lg text-xs font-bold">
                                No permissions
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {showModal && selectedRole && (
            <PermissionModal
              role={selectedRole}
              onClose={handleModalClose}
              onUpdate={handlePermissionsUpdated}
            />
          )}
        </>
      )}
    </div>
  );
};

export default RolesPage;
