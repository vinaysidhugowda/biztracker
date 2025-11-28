import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import ChangePasswordModal from '../modals/ChangePasswordModal';

const Sidebar = ({ activePage, setActivePage, sidebarOpen, setSidebarOpen }) => {
  const { logout, user, isAdmin } = useAuth();
  const navigate = useNavigate();
  const [submenuOpen, setSubmenuOpen] = useState(false);
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  const menuItems = [
    { id: 'dashboard', icon: 'fas fa-chart-line', label: 'Dashboard', page: 'dashboard' },
    { id: 'daily-business', icon: 'fas fa-business-time', label: 'Daily Business', page: 'daily-business' },
    { id: 'stock-check', icon: 'fas fa-boxes', label: 'Stock Check', page: 'stock-check' },
    { id: 'liter-statement', icon: 'fas fa-file-alt', label: 'Monthly Liter Statement', page: 'liter-statement' },
    // User Management - Admin only
    ...(isAdmin ? [{
      id: 'user-management',
      icon: 'fas fa-users',
      label: 'User Management',
      page: null,
      submenu: [
        { id: 'users', icon: 'fas fa-user', label: 'Users', page: 'users' },
        { id: 'roles', icon: 'fas fa-user-tag', label: 'Roles', page: 'roles' }
      ]
    }] : []),
    { id: 'reports', icon: 'fas fa-chart-bar', label: 'Reports', page: 'reports' }
  ];

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const handleMenuClick = (item) => {
    if (item.submenu) {
      setSubmenuOpen(!submenuOpen);
    } else if (item.page) {
      setActivePage(item.page);
      setSidebarOpen(false);
    }
  };

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className={`hidden md:flex fixed left-0 top-0 h-full w-64 bg-white shadow-xl flex-col gap-6 p-6 border-r border-gray-200 z-50`}>
        <div className="text-2xl font-extrabold text-center py-4 gradient-text relative">
          <div className="flex items-center justify-center gap-2">
            <div className="w-10 h-10 bg-gradient-to-br from-primary to-accent rounded-xl flex items-center justify-center shadow-lg">
              <i className="fas fa-chart-line text-white text-lg"></i>
            </div>
            <span>BizTracker</span>
          </div>
          <div className="absolute bottom-2 left-1/4 w-1/2 h-0.5 bg-gradient-to-r from-transparent via-primary to-transparent rounded-full"></div>
        </div>

        <nav className="flex-1 overflow-y-auto">
          <ul className="space-y-2">
            {menuItems.map((item) => (
              <li key={item.id}>
                <button
                  onClick={() => handleMenuClick(item)}
                  className={`w-full flex items-center px-4 py-3.5 rounded-xl transition-all duration-300 group relative ${
                    (item.page && activePage === item.page) || 
                    (item.submenu && submenuOpen && activePage.startsWith('user'))
                      ? 'bg-gradient-to-r from-primary to-primary-dark text-white shadow-lg shadow-primary/30'
                      : 'bg-gray-50 text-gray-700 hover:bg-gradient-to-r hover:from-primary/10 hover:to-accent/10 hover:text-primary hover:shadow-md'
                  }`}
                >
                  <i className={`${item.icon} mr-3 text-lg ${(item.page && activePage === item.page) ? 'text-white' : 'text-primary group-hover:scale-110'} transition-transform duration-300`}></i>
                  <span className="font-semibold text-sm">{item.label}</span>
                  {item.submenu && (
                    <i className={`fas fa-chevron-down ml-auto text-xs transition-transform duration-300 ${submenuOpen ? 'rotate-180' : ''}`}></i>
                  )}
                  {(item.page && activePage === item.page) && (
                    <div className="absolute right-0 top-1/2 -translate-y-1/2 w-1 h-8 bg-white rounded-l-full"></div>
                  )}
                </button>
                
                {item.submenu && submenuOpen && (
                  <ul className="ml-4 mt-2 space-y-1.5 border-l-2 border-primary/20 pl-4">
                    {item.submenu.map((subItem) => (
                      <li key={subItem.id}>
                        <button
                          onClick={() => {
                            setActivePage(subItem.page);
                            setSidebarOpen(false);
                          }}
                          className={`w-full flex items-center px-4 py-2.5 rounded-lg text-sm transition-all duration-300 ${
                            activePage === subItem.page
                              ? 'bg-gradient-to-r from-primary/20 to-accent/20 text-primary font-bold shadow-sm border-l-2 border-primary'
                              : 'text-gray-600 hover:bg-gray-100 hover:text-primary'
                          }`}
                        >
                          <i className={`${subItem.icon} mr-2.5 text-sm`}></i>
                          {subItem.label}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </nav>

        <div className="border-t border-gray-200 pt-4">
          <button
            onClick={() => setUserMenuOpen((prev) => !prev)}
            className="w-full flex items-center justify-between px-4 py-3.5 rounded-xl bg-gray-50 hover:bg-primary/10 hover:text-primary transition-all duration-300"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-gradient-to-br from-primary to-accent text-white flex items-center justify-center shadow-md">
                <i className="fas fa-user text-lg"></i>
              </div>
              <div className="text-left">
                <p className="text-sm font-semibold truncate">{user?.name || 'User'}</p>
                <p className="text-xs text-gray-500">{isAdmin ? 'Administrator' : (user?.role || 'Member')}</p>
              </div>
            </div>
            <i className={`fas fa-chevron-down text-sm transition-transform duration-300 ${userMenuOpen ? 'rotate-180' : ''}`}></i>
          </button>

          {userMenuOpen && (
            <div className="mt-4 space-y-3 animate-fade-in">
              <button
                onClick={() => setChangePasswordOpen(true)}
                className="w-full flex items-center px-4 py-3.5 rounded-xl border border-primary/30 text-primary hover:bg-primary/5 transition-all duration-300 font-semibold text-sm shadow-sm btn-hover-lift"
              >
                <i className="fas fa-key mr-3"></i>
                Change Password
              </button>
              <button
                onClick={handleLogout}
                className="w-full flex items-center px-4 py-3.5 rounded-xl bg-gradient-to-r from-red-50 to-pink-50 text-red-600 hover:from-red-500 hover:to-pink-500 hover:text-white transition-all duration-300 font-semibold text-sm shadow-sm hover:shadow-lg btn-hover-lift"
              >
                <i className="fas fa-sign-out-alt mr-3"></i>
                Logout
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Sidebar */}
      <aside
        className={`fixed left-0 top-0 h-full w-72 bg-white shadow-2xl flex-col gap-6 p-6 border-r border-gray-200 z-50 transform transition-transform duration-300 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        } md:hidden flex`}
      >
        <div className="text-xl font-extrabold text-center py-4 gradient-text">
          <div className="flex items-center justify-center gap-2">
            <div className="w-8 h-8 bg-gradient-to-br from-primary to-accent rounded-lg flex items-center justify-center">
              <i className="fas fa-chart-line text-white text-sm"></i>
            </div>
            <span>BizTracker</span>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto">
          <ul className="space-y-2">
            {menuItems.map((item) => (
              <li key={item.id}>
                <button
                  onClick={() => handleMenuClick(item)}
                  className={`w-full flex items-center px-4 py-3.5 rounded-xl transition-all duration-300 ${
                    (item.page && activePage === item.page) || 
                    (item.submenu && submenuOpen && activePage.startsWith('user'))
                      ? 'bg-gradient-to-r from-primary to-primary-dark text-white shadow-lg'
                      : 'bg-gray-50 text-gray-700 hover:bg-primary/10 hover:text-primary'
                  }`}
                >
                  <i className={`${item.icon} mr-3 text-lg`}></i>
                  <span className="font-semibold text-sm">{item.label}</span>
                  {item.submenu && (
                    <i className={`fas fa-chevron-down ml-auto text-xs transition-transform ${submenuOpen ? 'rotate-180' : ''}`}></i>
                  )}
                </button>
                
                {item.submenu && submenuOpen && (
                  <ul className="ml-4 mt-2 space-y-1.5 border-l-2 border-primary/20 pl-4">
                    {item.submenu.map((subItem) => (
                      <li key={subItem.id}>
                        <button
                          onClick={() => {
                            setActivePage(subItem.page);
                            setSidebarOpen(false);
                          }}
                          className={`w-full flex items-center px-4 py-2.5 rounded-lg text-sm transition-all ${
                            activePage === subItem.page
                              ? 'bg-primary/20 text-primary font-bold'
                              : 'text-gray-600 hover:bg-gray-100'
                          }`}
                        >
                          <i className={`${subItem.icon} mr-2.5 text-sm`}></i>
                          {subItem.label}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </nav>

        <div className="border-t border-gray-200 pt-4">
          <button
            onClick={() => setUserMenuOpen((prev) => !prev)}
            className="w-full flex items-center justify-between px-4 py-3.5 rounded-xl bg-gray-50 hover:bg-primary/10 hover:text-primary transition-all duration-300"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-gradient-to-br from-primary to-accent text-white flex items-center justify-center shadow-md">
                <i className="fas fa-user text-base"></i>
              </div>
              <div className="text-left">
                <p className="text-sm font-semibold truncate">{user?.name || 'User'}</p>
                <p className="text-xs text-gray-500">{isAdmin ? 'Administrator' : (user?.role || 'Member')}</p>
              </div>
            </div>
            <i className={`fas fa-chevron-down text-xs transition-transform duration-300 ${userMenuOpen ? 'rotate-180' : ''}`}></i>
          </button>

          {userMenuOpen && (
            <div className="mt-4 space-y-3 animate-fade-in">
              <button
                onClick={() => {
                  setChangePasswordOpen(true);
                  setSidebarOpen(false);
                }}
                className="w-full flex items-center px-4 py-3.5 rounded-xl border border-primary/30 text-primary hover:bg-primary/5 transition-all duration-300 font-semibold text-sm"
              >
                <i className="fas fa-key mr-3"></i>
                Change Password
              </button>
              <button
                onClick={handleLogout}
                className="w-full flex items-center px-4 py-3.5 rounded-xl bg-gradient-to-r from-red-50 to-pink-50 text-red-600 hover:from-red-500 hover:to-pink-500 hover:text-white transition-all duration-300 font-semibold text-sm"
              >
                <i className="fas fa-sign-out-alt mr-3"></i>
                Logout
              </button>
            </div>
          )}
        </div>
      </aside>
      <ChangePasswordModal
        isOpen={changePasswordOpen}
        onClose={() => setChangePasswordOpen(false)}
      />
    </>
  );
};

export default Sidebar;

