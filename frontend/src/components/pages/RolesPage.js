import React from 'react';

const RolesPage = () => {
  // This is a placeholder - full role management would require more complex implementation
  const roles = [
    {
      id: 1,
      name: 'Manager',
      permissions: {
        dailyBusiness: ['create', 'view', 'edit', 'delete'],
        stockCheck: ['create', 'view', 'edit', 'delete'],
        literStatement: ['create', 'view', 'edit', 'delete']
      }
    },
    {
      id: 2,
      name: 'Staff',
      permissions: {
        dailyBusiness: ['view'],
        stockCheck: ['view'],
        literStatement: ['view']
      }
    }
  ];

  return (
    <div className="max-w-7xl mx-auto">
      <div className="flex justify-between items-center mb-8">
        <div>
          <h1 className="text-3xl font-bold text-dark mb-2">Role Management</h1>
          <p className="text-gray-600">Configure access permissions for different roles</p>
        </div>
        <button className="px-6 py-3 bg-gradient-to-r from-primary to-primary-dark text-white rounded-full font-semibold hover:shadow-lg transition-all flex items-center gap-2">
          <i className="fas fa-plus"></i> Create Role
        </button>
      </div>

      <div className="bg-white rounded-2xl shadow-card overflow-hidden">
        <table className="w-full">
          <thead className="bg-gradient-to-r from-primary/10 to-accent/10">
            <tr>
              <th className="px-6 py-4 text-left font-semibold text-dark">Role</th>
              <th className="px-6 py-4 text-left font-semibold text-dark">Daily Business</th>
              <th className="px-6 py-4 text-left font-semibold text-dark">Stock Check</th>
              <th className="px-6 py-4 text-left font-semibold text-dark">Liter Statement</th>
              <th className="px-6 py-4 text-left font-semibold text-dark">Actions</th>
            </tr>
          </thead>
          <tbody>
            {roles.map((role) => (
              <tr key={role.id} className="border-b border-light-gray hover:bg-gray-50 transition-colors">
                <td className="px-6 py-4 font-semibold">{role.name}</td>
                <td className="px-6 py-4">
                  <div className="flex gap-2 flex-wrap">
                    {role.permissions.dailyBusiness.map((perm) => (
                      <span key={perm} className="px-2 py-1 bg-primary/10 text-primary rounded text-xs">
                        {perm}
                      </span>
                    ))}
                  </div>
                </td>
                <td className="px-6 py-4">
                  <div className="flex gap-2 flex-wrap">
                    {role.permissions.stockCheck.map((perm) => (
                      <span key={perm} className="px-2 py-1 bg-success/10 text-success rounded text-xs">
                        {perm}
                      </span>
                    ))}
                  </div>
                </td>
                <td className="px-6 py-4">
                  <div className="flex gap-2 flex-wrap">
                    {role.permissions.literStatement.map((perm) => (
                      <span key={perm} className="px-2 py-1 bg-warning/10 text-warning rounded text-xs">
                        {perm}
                      </span>
                    ))}
                  </div>
                </td>
                <td className="px-6 py-4">
                  <button className="px-4 py-2 bg-primary text-white rounded-lg hover:bg-primary-dark transition-colors text-sm">
                    Edit
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default RolesPage;

