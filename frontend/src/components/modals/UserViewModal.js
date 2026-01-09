import React from 'react';

const UserViewModal = ({ user, onClose }) => {
  if (!user) return null;

  const userRoles = Array.isArray(user.roles) ? user.roles.map(r => r.toLowerCase()) : [];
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

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl sm:rounded-3xl p-6 sm:p-8 max-w-4xl w-full shadow-2xl border border-gray-100 slide-in my-8 max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center mb-4 sm:mb-6">
          <h2 className="text-2xl sm:text-3xl font-bold gradient-text flex items-center gap-2 sm:gap-3">
            <div className="w-8 h-8 sm:w-10 sm:h-12 bg-gradient-to-br from-primary to-accent rounded-xl flex items-center justify-center">
              <i className="fas fa-user text-white text-sm sm:text-base"></i>
            </div>
            User Details
          </h2>
          <button
            onClick={onClose}
            className="w-10 h-10 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-600 hover:text-gray-800 transition-all duration-300 flex items-center justify-center btn-hover-scale"
          >
            <i className="fas fa-times"></i>
          </button>
        </div>

        <div className="space-y-4 sm:space-y-6">
          {/* Basic Information */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-gradient-to-r from-primary/10 to-accent/10 rounded-xl p-4 border-2 border-primary/20">
              <label className="block text-xs sm:text-sm font-semibold text-[#7b8aa3] mb-2 flex items-center gap-2">
                <i className="fas fa-user text-xs sm:text-sm"></i> Name
              </label>
              <div className="text-base sm:text-lg font-bold text-gray-800">
                {user.name || '-'}
              </div>
            </div>

            <div className="bg-gradient-to-r from-primary/10 to-accent/10 rounded-xl p-4 border-2 border-primary/20">
              <label className="block text-xs sm:text-sm font-semibold text-[#7b8aa3] mb-2 flex items-center gap-2">
                <i className="fas fa-phone text-xs sm:text-sm"></i> Phone Number
              </label>
              <div className="text-base sm:text-lg font-bold text-gray-800">
                {user.phone || '-'}
              </div>
            </div>

            <div className="bg-gradient-to-r from-primary/10 to-accent/10 rounded-xl p-4 border-2 border-primary/20">
              <label className="block text-xs sm:text-sm font-semibold text-[#7b8aa3] mb-2 flex items-center gap-2">
                <i className="fas fa-store text-xs sm:text-sm"></i> Shop Name
              </label>
              <div className="text-base sm:text-lg font-bold text-gray-800">
                {user.shop_name || <span className="text-gray-400 italic">Not set</span>}
              </div>
            </div>

            <div className="bg-gradient-to-r from-primary/10 to-accent/10 rounded-xl p-4 border-2 border-primary/20">
              <label className="block text-xs sm:text-sm font-semibold text-[#7b8aa3] mb-2 flex items-center gap-2">
                <i className="fas fa-barcode text-xs sm:text-sm"></i> Shop Code
              </label>
              <div className="text-base sm:text-lg font-bold text-gray-800">
                {user.shop_code || <span className="text-gray-400 italic">Not set</span>}
              </div>
            </div>
          </div>

          {/* Roles */}
          <div className="bg-gradient-to-r from-blue-50 to-indigo-50 rounded-xl p-4 border-2 border-blue-200">
            <label className="block text-sm font-semibold text-[#7b8aa3] mb-3 flex items-center gap-2">
              <i className="fas fa-user-tag"></i> Roles
            </label>
            <div className="flex gap-2 flex-wrap">
              {userRoles.length > 0 ? (
                userRoles.map((role, idx) => (
                  <span key={idx} className="px-3 py-1.5 bg-gradient-to-r from-primary/20 to-accent/20 text-primary rounded-lg text-sm font-bold border border-primary/30 capitalize">
                    {role}
                  </span>
                ))
              ) : (
                <span className="text-gray-400 italic">No roles assigned</span>
              )}
            </div>
          </div>

          {/* Password Status */}
          <div className="bg-gradient-to-r from-green-50 to-emerald-50 rounded-xl p-4 border-2 border-green-200">
            <label className="block text-sm font-semibold text-[#7b8aa3] mb-3 flex items-center gap-2">
              <i className="fas fa-key"></i> Password Status
            </label>
            <div className="space-y-2">
              {userRoles.includes('admin') && (
                <div className="flex items-center justify-between bg-white rounded-lg p-3 border border-gray-200">
                  <span className="text-sm font-semibold text-gray-700">Admin Password</span>
                  <span className={`px-3 py-1 rounded-lg text-xs font-bold ${user.passwordStatus?.admin ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                    {user.passwordStatus?.admin ? 'Set' : 'Not Set'}
                  </span>
                </div>
              )}
              {userRoles.includes('manager') && (
                <div className="flex items-center justify-between bg-white rounded-lg p-3 border border-gray-200">
                  <span className="text-sm font-semibold text-gray-700">Manager Password</span>
                  <span className={`px-3 py-1 rounded-lg text-xs font-bold ${user.passwordStatus?.manager ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                    {user.passwordStatus?.manager ? 'Set' : 'Not Set'}
                  </span>
                </div>
              )}
              {userRoles.includes('staff') && (
                <div className="flex items-center justify-between bg-white rounded-lg p-3 border border-gray-200">
                  <span className="text-sm font-semibold text-gray-700">Staff Password</span>
                  <span className={`px-3 py-1 rounded-lg text-xs font-bold ${user.passwordStatus?.staff ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                    {user.passwordStatus?.staff ? 'Set' : 'Not Set'}
                  </span>
                </div>
              )}
              {userRoles.length === 0 && (
                <div className="text-sm text-gray-500 italic">No roles assigned, so no passwords configured</div>
              )}
            </div>
            <div className="mt-3 p-2 bg-yellow-50 border border-yellow-200 rounded-lg">
              <p className="text-xs text-yellow-700">
                <i className="fas fa-info-circle mr-1"></i>
                Note: Passwords are securely hashed and cannot be displayed. Only password status (set/not set) is shown.
              </p>
            </div>
          </div>

          {/* Permissions */}
          {user.permissions && Object.keys(user.permissions).length > 0 && (
            <div className="bg-gradient-to-r from-purple-50 to-pink-50 rounded-xl p-4 border-2 border-purple-200">
              <label className="block text-sm font-semibold text-[#7b8aa3] mb-3 flex items-center gap-2">
                <i className="fas fa-shield-alt"></i> Permissions
              </label>
              <div className="space-y-4">
                {Object.keys(user.permissions).map(role => (
                  <div key={role} className="bg-white rounded-lg p-4 border border-gray-200">
                    <h4 className="text-md font-semibold text-primary mb-3 capitalize">{role} Permissions</h4>
                    <div className="space-y-3">
                      {modules.map(module => {
                        const modulePermissions = user.permissions[role]?.[module.key] || [];
                        return (
                          <div key={module.key} className="bg-gray-50 p-3 rounded-lg">
                            <h5 className="font-semibold text-sm text-gray-700 mb-2">{module.label}</h5>
                            <div className="flex gap-2 flex-wrap">
                              {permissions.map(permission => {
                                const hasPermission = modulePermissions.includes(permission.key);
                                return (
                                  <span
                                    key={permission.key}
                                    className={`px-2 py-1 rounded text-xs font-semibold ${
                                      hasPermission
                                        ? 'bg-green-100 text-green-700 border border-green-300'
                                        : 'bg-gray-100 text-gray-400 border border-gray-200'
                                    }`}
                                  >
                                    {permission.label}
                                  </span>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Account Status */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-gradient-to-r from-blue-50 to-indigo-50 rounded-xl p-4 border-2 border-blue-200">
              <label className="block text-xs sm:text-sm font-semibold text-[#7b8aa3] mb-2 flex items-center gap-2">
                <i className="fas fa-calendar-plus text-xs sm:text-sm"></i> Created At
              </label>
              <div className="text-sm font-bold text-gray-800">
                {user.created_at ? new Date(user.created_at).toLocaleString() : '-'}
              </div>
            </div>

            {user.updated_at && (
              <div className="bg-gradient-to-r from-blue-50 to-indigo-50 rounded-xl p-4 border-2 border-blue-200">
                <label className="block text-xs sm:text-sm font-semibold text-[#7b8aa3] mb-2 flex items-center gap-2">
                  <i className="fas fa-calendar-edit text-xs sm:text-sm"></i> Last Updated
                </label>
                <div className="text-sm font-bold text-gray-800">
                  {new Date(user.updated_at).toLocaleString()}
                </div>
              </div>
            )}

            <div className="bg-gradient-to-r from-blue-50 to-indigo-50 rounded-xl p-4 border-2 border-blue-200">
              <label className="block text-xs sm:text-sm font-semibold text-[#7b8aa3] mb-2 flex items-center gap-2">
                <i className="fas fa-toggle-on text-xs sm:text-sm"></i> Account Status
              </label>
              <div className="text-sm font-bold">
                <span className={`px-3 py-1 rounded-lg ${user.is_active ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                  {user.is_active ? 'Active' : 'Inactive'}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-3 sm:gap-4 mt-6 sm:mt-8">
          <button
            onClick={onClose}
            className="w-full sm:w-auto px-4 sm:px-6 py-2.5 sm:py-3 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl font-bold transition-all duration-300"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

export default UserViewModal;

