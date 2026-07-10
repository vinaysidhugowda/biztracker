import React from 'react';
import UserForm from '../forms/UserForm';

const UserModal = ({ user, onClose }) => {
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
            aria-label="Close"
          >
            <i className="fas fa-times"></i>
          </button>
        </div>

        <UserForm user={user} onSuccess={onClose} onCancel={onClose} />
      </div>
    </div>
  );
};

export default UserModal;
