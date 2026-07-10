import React, { useState, useEffect } from 'react';
import api from '../../utils/api';
import UserModal from '../modals/UserModal';
import UserViewModal from '../modals/UserViewModal';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

const UsersPage = ({ onNavigate }) => {
  const { isAdmin, backendOnline } = useAuth();
  const toast = useToast();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [viewingUser, setViewingUser] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isAdmin) {
      fetchUsers();
    } else {
      setLoading(false);
      setError('You do not have permission to view users');
    }
  }, [isAdmin]);

  const fetchUsers = async () => {
    try {
      setError('');
      setLoading(true);
      const response = await api.get('/users');
      setUsers(response.data.users || []);
    } catch (error) {
      console.error('Error fetching users:', error);
      const errorMessage = error.response?.data?.error || error.message || 'Failed to load users';
      setError(errorMessage);
      
      // If unauthorized, user might have lost admin access
      if (error.response?.status === 401 || error.response?.status === 403) {
        setError('You do not have permission to view users');
      } else if (error.isNetworkError) {
        setError('ಸರ್ವರ್ ಸಂಪರ್ಕವಿಲ್ಲ. ದಯವಿಟ್ಟು ನಂತರ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = () => {
    // Navigate to create user page instead of opening modal
    if (onNavigate) {
      onNavigate('create-user');
    } else {
      // Fallback to modal if navigate function not available
      setEditingUser(null);
      setModalOpen(true);
    }
  };

  const handleEdit = async (user) => {
    try {
      // Fetch full user details including permissions
      const response = await api.get(`/users/${user.id}`);
      setEditingUser(response.data.user);
      setModalOpen(true);
    } catch (error) {
      console.error('Error fetching user details:', error);
      // Fallback to using user from list if fetch fails
      setEditingUser(user);
      setModalOpen(true);
    }
  };

  const handleView = async (user) => {
    try {
      const response = await api.get(`/users/${user.id}/view`);
      setViewingUser(response.data.user);
    } catch (error) {
      toast.error(error.response?.data?.error || 'Failed to load user details');
    }
  };

  const handleDelete = async (userId, userRoles) => {
    // Prevent deleting admin users - check on frontend as well
    const isAdminUser = Array.isArray(userRoles) && userRoles.some(role => role.toLowerCase() === 'admin');

    if (isAdminUser) {
      toast.error('Cannot delete admin users. Admin users are protected and cannot be deleted.');
      return;
    }

    if (window.confirm('Are you sure you want to delete this user?')) {
      try {
        await api.delete(`/users/${userId}`);
        toast.success('User deleted successfully');
        fetchUsers();
      } catch (error) {
        toast.error(error.response?.data?.error || error.message || 'Failed to delete user');
      }
    }
  };

  const handleModalClose = () => {
    setModalOpen(false);
    setEditingUser(null);
    fetchUsers();
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-2 sm:px-3">
        <div className="text-center py-12">
          <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-primary mx-auto"></div>
          <p className="mt-4 text-gray-600">Loading users...</p>
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="max-w-7xl mx-auto px-2 sm:px-3">
        <div className="bg-red-50 border border-red-200 rounded-xl p-6 text-center">
          <i className="fas fa-exclamation-triangle text-red-500 text-3xl mb-3"></i>
          <p className="text-red-700 font-semibold">You do not have permission to view users</p>
        </div>
      </div>
    );
  }

  if (error && !backendOnline) {
    return (
      <div className="max-w-7xl mx-auto px-2 sm:px-3">
        <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-6 text-center">
          <i className="fas fa-exclamation-triangle text-yellow-500 text-3xl mb-3"></i>
          <p className="text-yellow-700 font-semibold mb-4">{error}</p>
          <button
            onClick={fetchUsers}
            className="px-6 py-2 bg-primary text-white rounded-lg hover:bg-primary-dark transition-colors"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-2 sm:px-3">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6 md:mb-8">
        <div>
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold gradient-text mb-2 flex items-center gap-2 sm:gap-3">
            <div className="w-10 h-10 sm:w-12 sm:h-12 bg-gradient-to-br from-primary to-accent rounded-xl flex items-center justify-center shadow-lg">
              <i className="fas fa-users text-white text-lg sm:text-xl"></i>
            </div>
            User Management
          </h1>
          <p className="text-gray-600 ml-0 sm:ml-12 md:ml-16 text-sm sm:text-base">Manage system users and their access permissions</p>
        </div>
        <button
          onClick={handleCreate}
          className="px-6 py-3 bg-gradient-to-r from-primary via-primary-dark to-indigo-600 text-white rounded-xl font-bold shadow-lg hover:shadow-xl transition-all duration-300 flex items-center gap-2 btn-hover-lift"
        >
          <i className="fas fa-plus"></i> Create User
        </button>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 mb-4">
          <p className="text-red-700">{error}</p>
          <button
            onClick={fetchUsers}
            className="mt-2 px-4 py-2 bg-red-500 text-white rounded-lg hover:bg-red-600 transition-colors text-sm"
          >
            Retry
          </button>
        </div>
      )}

      <div className="bg-white rounded-2xl sm:rounded-3xl shadow-xl border border-gray-100 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gradient-to-r from-primary/10 via-accent/10 to-indigo-50">
              <tr>
                <th className="px-3 sm:px-4 md:px-6 py-3 sm:py-4 text-left font-bold text-gray-700 text-xs sm:text-sm">Name</th>
                <th className="px-3 sm:px-4 md:px-6 py-3 sm:py-4 text-left font-bold text-gray-700 text-xs sm:text-sm">Phone Number</th>
                <th className="px-3 sm:px-4 md:px-6 py-3 sm:py-4 text-left font-bold text-gray-700 text-xs sm:text-sm hidden sm:table-cell">Shop Name</th>
                <th className="px-3 sm:px-4 md:px-6 py-3 sm:py-4 text-left font-bold text-gray-700 text-xs sm:text-sm hidden md:table-cell">Shop Code</th>
                <th className="px-3 sm:px-4 md:px-6 py-3 sm:py-4 text-left font-bold text-gray-700 text-xs sm:text-sm">Roles</th>
                <th className="px-3 sm:px-4 md:px-6 py-3 sm:py-4 text-left font-bold text-gray-700 text-xs sm:text-sm">Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.length === 0 ? (
                <tr>
                  <td colSpan="6" className="px-6 py-12 text-center text-gray-500">
                    <i className="fas fa-users text-4xl mb-3 text-gray-300"></i>
                    <p className="text-lg font-semibold">No users found</p>
                    <p className="text-sm mt-1">Create your first user to get started</p>
                  </td>
                </tr>
              ) : (
                users.map((user, index) => (
                <tr key={user.id} className={`border-b border-gray-100 hover:bg-gradient-to-r hover:from-primary/5 hover:to-accent/5 transition-all duration-300 ${index % 2 === 0 ? 'bg-white' : 'bg-gray-50/50'}`}>
                  <td className="px-3 sm:px-4 md:px-6 py-3 sm:py-4 font-semibold text-gray-800 text-sm sm:text-base">{user.name}</td>
                  <td className="px-3 sm:px-4 md:px-6 py-3 sm:py-4 text-gray-600 flex items-center gap-2 text-sm sm:text-base">
                    <i className="fas fa-phone text-primary text-xs sm:text-sm"></i>
                    {user.phone}
                  </td>
                  <td className="px-3 sm:px-4 md:px-6 py-3 sm:py-4 text-gray-600 text-sm sm:text-base hidden sm:table-cell">{user.shop_name || <span className="text-gray-400 italic">-</span>}</td>
                  <td className="px-3 sm:px-4 md:px-6 py-3 sm:py-4 text-gray-600 text-sm sm:text-base hidden md:table-cell">{user.shop_code || <span className="text-gray-400 italic">-</span>}</td>
                  <td className="px-3 sm:px-4 md:px-6 py-3 sm:py-4">
                    <div className="flex gap-1 sm:gap-2 flex-wrap">
                      {Array.isArray(user.roles) ? (
                        user.roles.map((role, idx) => (
                          <span key={idx} className="px-2 sm:px-3 py-1 bg-gradient-to-r from-primary/20 to-accent/20 text-primary rounded-lg text-xs font-bold border border-primary/30">
                            {role}
                          </span>
                        ))
                      ) : (
                        <span className="text-gray-400 italic text-xs sm:text-sm">-</span>
                      )}
                    </div>
                  </td>
                  <td className="px-3 sm:px-4 md:px-6 py-3 sm:py-4">
                    <div className="flex gap-1 sm:gap-2 flex-wrap">
                      <button
                        onClick={() => handleView(user)}
                        className="px-2 sm:px-3 md:px-4 py-1.5 sm:py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg transition-all duration-300 text-xs sm:text-sm font-semibold flex items-center gap-1 sm:gap-2"
                        aria-label="View user"
                      >
                        <i className="fas fa-eye"></i> <span className="hidden sm:inline">View</span>
                      </button>
                      <button
                        onClick={() => handleEdit(user)}
                        className="px-2 sm:px-3 md:px-4 py-1.5 sm:py-2 bg-gradient-to-r from-primary to-primary-dark text-white rounded-lg hover:shadow-lg transition-all duration-300 text-xs sm:text-sm font-semibold btn-hover-lift flex items-center gap-1 sm:gap-2"
                        aria-label="Edit user"
                      >
                        <i className="fas fa-edit"></i> <span className="hidden sm:inline">Edit</span>
                      </button>
                      {!(Array.isArray(user.roles) && user.roles.some(role => role.toLowerCase() === 'admin')) && (
                        <button
                          onClick={() => handleDelete(user.id, user.roles)}
                          className="px-2 sm:px-3 md:px-4 py-1.5 sm:py-2 bg-gradient-to-r from-red-500 to-pink-500 text-white rounded-lg hover:shadow-lg transition-all duration-300 text-xs sm:text-sm font-semibold btn-hover-lift flex items-center gap-1 sm:gap-2"
                          aria-label="Delete user"
                        >
                          <i className="fas fa-trash"></i> <span className="hidden sm:inline">Delete</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <UserModal
          user={editingUser}
          onClose={handleModalClose}
        />
      )}

      {viewingUser && (
        <UserViewModal
          user={viewingUser}
          onClose={() => setViewingUser(null)}
        />
      )}
    </div>
  );
};

export default UsersPage;

