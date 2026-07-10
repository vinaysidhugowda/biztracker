import React from 'react';
import UserForm from '../forms/UserForm';

const CreateUserPage = ({ onBack }) => {
  const handleBack = () => {
    if (onBack) {
      onBack();
    } else {
      window.history.back();
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-2 sm:px-3">
      <div className="flex items-center justify-between mb-6 md:mb-8">
        <div className="flex items-center gap-3 sm:gap-4">
          <button
            onClick={handleBack}
            className="w-10 h-10 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-600 hover:text-gray-800 transition-all duration-300 flex items-center justify-center btn-hover-scale"
            aria-label="Back to users"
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

      <div className="bg-white rounded-2xl sm:rounded-3xl shadow-xl border border-gray-100 p-6 sm:p-8">
        <UserForm onSuccess={handleBack} onCancel={handleBack} />
      </div>
    </div>
  );
};

export default CreateUserPage;
