import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useNavigate } from 'react-router-dom';

const Sidebar = ({ activePage, setActivePage, sidebarOpen, setSidebarOpen }) => {
  const { logout, user, isAdmin } = useAuth();
  const navigate = useNavigate();
  const [submenuOpen, setSubmenuOpen] = useState(false);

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
      <aside className={`hidden md:flex fixed left-0 top-0 h-full w-64 bg-white shadow-lg flex-col gap-8 p-6 border-r border-light-gray z-50`}>
        <div className="text-3xl font-extrabold text-center py-4 bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent relative">
          BizTracker
          <div className="absolute bottom-2 left-1/4 w-1/2 h-0.5 bg-gradient-to-r from-transparent via-primary to-transparent"></div>
        </div>

        <nav className="flex-1">
          <ul className="space-y-3">
            {menuItems.map((item) => (
              <li key={item.id}>
                <button
                  onClick={() => handleMenuClick(item)}
                  className={`w-full flex items-center px-5 py-4 rounded-2xl transition-all duration-300 ${
                    (item.page && activePage === item.page) || 
                    (item.submenu && submenuOpen && activePage.startsWith('user'))
                      ? 'bg-primary text-white shadow-lg'
                      : 'bg-light text-dark hover:bg-primary/10 hover:shadow-md'
                  }`}
                >
                  <i className={`${item.icon} mr-4 text-xl`}></i>
                  <span className="font-medium">{item.label}</span>
                  {item.submenu && (
                    <i className={`fas fa-chevron-down ml-auto transition-transform ${submenuOpen ? 'rotate-180' : ''}`}></i>
                  )}
                </button>
                
                {item.submenu && submenuOpen && (
                  <ul className="ml-6 mt-2 space-y-2">
                    {item.submenu.map((subItem) => (
                      <li key={subItem.id}>
                        <button
                          onClick={() => {
                            setActivePage(subItem.page);
                            setSidebarOpen(false);
                          }}
                          className={`w-full flex items-center px-4 py-3 rounded-xl text-sm transition-all ${
                            activePage === subItem.page
                              ? 'bg-primary/20 text-primary font-semibold'
                              : 'text-dark hover:bg-gray-100'
                          }`}
                        >
                          <i className={`${subItem.icon} mr-3`}></i>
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

        <button
          onClick={handleLogout}
          className="flex items-center px-5 py-4 rounded-2xl bg-danger/10 text-danger hover:bg-danger hover:text-white transition-all duration-300 font-medium"
        >
          <i className="fas fa-sign-out-alt mr-4"></i>
          Logout
        </button>
      </aside>

      {/* Mobile Sidebar */}
      <aside
        className={`fixed left-0 top-0 h-full w-64 bg-white shadow-2xl flex-col gap-8 p-6 border-r border-light-gray z-50 transform transition-transform duration-300 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        } md:hidden flex`}
      >
        <div className="text-2xl font-extrabold text-center py-4 bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">
          BizTracker
        </div>

        <nav className="flex-1">
          <ul className="space-y-3">
            {menuItems.map((item) => (
              <li key={item.id}>
                <button
                  onClick={() => handleMenuClick(item)}
                  className={`w-full flex items-center px-5 py-4 rounded-2xl transition-all ${
                    (item.page && activePage === item.page) || 
                    (item.submenu && submenuOpen && activePage.startsWith('user'))
                      ? 'bg-primary text-white'
                      : 'bg-light text-dark hover:bg-primary/10'
                  }`}
                >
                  <i className={`${item.icon} mr-4`}></i>
                  <span className="font-medium">{item.label}</span>
                  {item.submenu && (
                    <i className={`fas fa-chevron-down ml-auto transition-transform ${submenuOpen ? 'rotate-180' : ''}`}></i>
                  )}
                </button>
                
                {item.submenu && submenuOpen && (
                  <ul className="ml-6 mt-2 space-y-2">
                    {item.submenu.map((subItem) => (
                      <li key={subItem.id}>
                        <button
                          onClick={() => {
                            setActivePage(subItem.page);
                            setSidebarOpen(false);
                          }}
                          className={`w-full flex items-center px-4 py-3 rounded-xl text-sm ${
                            activePage === subItem.page
                              ? 'bg-primary/20 text-primary font-semibold'
                              : 'text-dark'
                          }`}
                        >
                          <i className={`${subItem.icon} mr-3`}></i>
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

        <button
          onClick={handleLogout}
          className="flex items-center px-5 py-4 rounded-2xl bg-danger/10 text-danger hover:bg-danger hover:text-white transition-all font-medium"
        >
          <i className="fas fa-sign-out-alt mr-4"></i>
          Logout
        </button>
      </aside>
    </>
  );
};

export default Sidebar;

