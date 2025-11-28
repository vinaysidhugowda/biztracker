import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { API_URL } from '../../utils/constants';
import { useAuth } from '../../context/AuthContext';

const initialState = {
  currentPassword: '',
  newPassword: '',
  confirmPassword: ''
};

const ChangePasswordModal = ({ isOpen, onClose }) => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [formValues, setFormValues] = useState(initialState);
  const [fieldErrors, setFieldErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const redirectTimeoutRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      setFormValues(initialState);
      setFieldErrors({});
      setServerError('');
      setSuccessMessage('');
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (redirectTimeoutRef.current) {
        clearTimeout(redirectTimeoutRef.current);
      }
    };
  }, []);

  if (!isOpen) {
    return null;
  }

  const validateFields = () => {
    const errors = {};
    if (!formValues.currentPassword.trim()) {
      errors.currentPassword = 'Current password is required';
    }
    if (!formValues.newPassword.trim()) {
      errors.newPassword = 'New password is required';
    } else if (formValues.newPassword.trim().length < 6) {
      errors.newPassword = 'Password must be at least 6 characters';
    }
    if (!formValues.confirmPassword.trim()) {
      errors.confirmPassword = 'Please confirm the new password';
    } else if (formValues.confirmPassword.trim() !== formValues.newPassword.trim()) {
      errors.confirmPassword = 'Passwords do not match';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleInputChange = (event) => {
    const { name, value } = event.target;
    setFormValues((prev) => ({
      ...prev,
      [name]: value
    }));
    setFieldErrors((prev) => ({
      ...prev,
      [name]: ''
    }));
    setServerError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!validateFields()) {
      return;
    }
    setIsSubmitting(true);
    setServerError('');

    try {
      await axios.post(`${API_URL}/auth/change-password`, {
        currentPassword: formValues.currentPassword.trim(),
        newPassword: formValues.newPassword.trim(),
        confirmPassword: formValues.confirmPassword.trim()
      });

      setSuccessMessage('Password updated successfully. Redirecting to login...');
      redirectTimeoutRef.current = setTimeout(async () => {
        await logout();
        navigate('/login', { replace: true });
      }, 1500);
    } catch (error) {
      const apiError =
        error.response?.data?.error ||
        error.response?.data?.errors?.[0]?.msg ||
        'Unable to change password. Please try again.';
      setServerError(apiError);
    } finally {
      setIsSubmitting(false);
    }
  };

  const roleLabel = user?.currentRole ? `${user.currentRole} role password` : 'selected role password';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm px-4 py-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="change-password-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h2 id="change-password-title" className="text-2xl font-bold text-gray-800">
              Change Password
            </h2>
            <p className="text-sm text-gray-500">
              Update your {roleLabel}. You will be logged out after saving.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-xl bg-gray-100 p-2 text-gray-500 hover:bg-gray-200"
            aria-label="Close change password modal"
          >
            <i className="fas fa-times"></i>
          </button>
        </div>

        <form className="space-y-4" onSubmit={handleSubmit}>
          <div>
            <label className="mb-1 block text-sm font-semibold text-gray-700" htmlFor="currentPassword">
              Current Password
            </label>
            <input
              id="currentPassword"
              name="currentPassword"
              type="password"
              autoComplete="current-password"
              className={`w-full rounded-xl border px-4 py-3 focus:outline-none focus:ring-2 ${
                fieldErrors.currentPassword ? 'border-red-400 focus:ring-red-200' : 'border-gray-200 focus:ring-primary/30'
              }`}
              placeholder="Enter current password"
              value={formValues.currentPassword}
              onChange={handleInputChange}
              disabled={isSubmitting}
            />
            {fieldErrors.currentPassword && (
              <p className="mt-1 text-sm text-red-500">{fieldErrors.currentPassword}</p>
            )}
          </div>

          <div>
            <label className="mb-1 block text-sm font-semibold text-gray-700" htmlFor="newPassword">
              New Password
            </label>
            <input
              id="newPassword"
              name="newPassword"
              type="password"
              autoComplete="new-password"
              className={`w-full rounded-xl border px-4 py-3 focus:outline-none focus:ring-2 ${
                fieldErrors.newPassword ? 'border-red-400 focus:ring-red-200' : 'border-gray-200 focus:ring-primary/30'
              }`}
              placeholder="Enter new password"
              value={formValues.newPassword}
              onChange={handleInputChange}
              disabled={isSubmitting}
            />
            {fieldErrors.newPassword && (
              <p className="mt-1 text-sm text-red-500">{fieldErrors.newPassword}</p>
            )}
          </div>

          <div>
            <label className="mb-1 block text-sm font-semibold text-gray-700" htmlFor="confirmPassword">
              Confirm Password
            </label>
            <input
              id="confirmPassword"
              name="confirmPassword"
              type="password"
              autoComplete="new-password"
              className={`w-full rounded-xl border px-4 py-3 focus:outline-none focus:ring-2 ${
                fieldErrors.confirmPassword ? 'border-red-400 focus:ring-red-200' : 'border-gray-200 focus:ring-primary/30'
              }`}
              placeholder="Confirm new password"
              value={formValues.confirmPassword}
              onChange={handleInputChange}
              disabled={isSubmitting}
            />
            {fieldErrors.confirmPassword && (
              <p className="mt-1 text-sm text-red-500">{fieldErrors.confirmPassword}</p>
            )}
          </div>

          {serverError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
              {serverError}
            </div>
          )}

          {successMessage && (
            <div className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-600">
              {successMessage}
            </div>
          )}

          <div className="mt-6 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-gray-200 px-5 py-2.5 font-semibold text-gray-600 hover:bg-gray-50"
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-gradient-to-r from-primary to-primary-dark px-5 py-2.5 font-semibold text-white shadow-md transition hover:shadow-lg disabled:cursor-not-allowed disabled:opacity-70"
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Saving...' : 'Save Password'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default ChangePasswordModal;


