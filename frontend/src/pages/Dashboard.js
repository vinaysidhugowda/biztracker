import React, { useState } from 'react';
import Sidebar from '../components/layout/Sidebar';
import DashboardPage from '../components/pages/DashboardPage';
import DailyBusinessPage from '../components/pages/DailyBusinessPage';
import StockCheckPage from '../components/pages/StockCheckPage';
import LiterStatementPage from '../components/pages/LiterStatementPage';
import UsersPage from '../components/pages/UsersPage';
import RolesPage from '../components/pages/RolesPage';
import ReportsPage from '../components/pages/ReportsPage';

const Dashboard = () => {
  const [activePage, setActivePage] = useState('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const renderPage = () => {
    switch (activePage) {
      case 'dashboard':
        return <DashboardPage />;
      case 'daily-business':
        return <DailyBusinessPage />;
      case 'stock-check':
        return <StockCheckPage />;
      case 'liter-statement':
        return <LiterStatementPage />;
      case 'users':
        return <UsersPage />;
      case 'roles':
        return <RolesPage />;
      case 'reports':
        return <ReportsPage />;
      default:
        return <DashboardPage />;
    }
  };

  return (
    <div className="flex h-screen bg-gradient-to-br from-slate-100 to-slate-200">
      <Sidebar
        activePage={activePage}
        setActivePage={setActivePage}
        sidebarOpen={sidebarOpen}
        setSidebarOpen={setSidebarOpen}
      />
      
      <main className={`flex-1 overflow-y-auto transition-all duration-300 ${sidebarOpen ? 'md:ml-0' : 'md:ml-64'}`}>
        <div className="p-6 md:p-8">
          {/* Mobile Header */}
          <div className="md:hidden mb-6">
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="p-2 rounded-lg hover:bg-gray-200 transition-colors"
            >
              <i className="fas fa-bars text-2xl text-primary"></i>
            </button>
          </div>
          
          {renderPage()}
        </div>
      </main>

      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 z-40 md:hidden"
          onClick={() => setSidebarOpen(false)}
        ></div>
      )}
    </div>
  );
};

export default Dashboard;

