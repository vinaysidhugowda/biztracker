import React from 'react';

const ReportsPage = () => {
  const reportTypes = [
    {
      icon: 'fas fa-chart-bar',
      title: 'Business Analytics',
      description: 'Comprehensive business performance reports',
      color: 'from-blue-500 to-cyan-500',
      comingSoon: true
    },
    {
      icon: 'fas fa-file-invoice-dollar',
      title: 'Financial Reports',
      description: 'Income, expenses, and profit analysis',
      color: 'from-green-500 to-emerald-500',
      comingSoon: true
    },
    {
      icon: 'fas fa-boxes',
      title: 'Stock Reports',
      description: 'Inventory and stock analysis',
      color: 'from-purple-500 to-pink-500',
      comingSoon: true
    },
    {
      icon: 'fas fa-calendar-alt',
      title: 'Monthly Reports',
      description: 'Monthly summaries and trends',
      color: 'from-orange-500 to-red-500',
      comingSoon: true
    }
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6">
      <div className="mb-6 md:mb-8">
        <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold gradient-text mb-2 flex items-center gap-2 sm:gap-3">
          <div className="w-10 h-10 sm:w-12 sm:h-12 bg-gradient-to-br from-primary to-accent rounded-xl flex items-center justify-center shadow-lg">
            <i className="fas fa-chart-line text-white text-lg sm:text-xl"></i>
          </div>
          Reports & Analytics
        </h1>
        <p className="text-gray-600 ml-0 sm:ml-12 md:ml-16 text-sm sm:text-base">Generate and view comprehensive business reports</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 mb-6 md:mb-8">
        {reportTypes.map((report, index) => (
          <div key={index} className="bg-white rounded-3xl p-8 shadow-xl border border-gray-100 card-hover relative overflow-hidden">
            <div className="absolute top-0 right-0 w-32 h-32 bg-gradient-to-br opacity-10 rounded-full blur-2xl -mr-16 -mt-16"></div>
            <div className="relative z-10">
              <div className={`w-16 h-16 bg-gradient-to-br ${report.color} rounded-2xl flex items-center justify-center mb-6 shadow-lg`}>
                <i className={`${report.icon} text-white text-2xl`}></i>
              </div>
              <h3 className="text-2xl font-bold text-gray-800 mb-2">{report.title}</h3>
              <p className="text-gray-600 mb-4">{report.description}</p>
              {report.comingSoon && (
                <span className="inline-block px-4 py-2 bg-gradient-to-r from-yellow-100 to-orange-100 text-yellow-700 rounded-lg text-sm font-bold border border-yellow-300">
                  <i className="fas fa-clock mr-2"></i>Coming Soon
                </span>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="bg-gradient-to-r from-primary via-primary-dark to-indigo-600 rounded-2xl sm:rounded-3xl p-6 sm:p-8 md:p-12 text-center text-white shadow-2xl relative overflow-hidden">
        <div className="absolute top-0 left-0 w-full h-full opacity-10">
          <div className="absolute top-20 left-20 w-72 h-72 bg-white rounded-full blur-3xl"></div>
          <div className="absolute bottom-20 right-20 w-96 h-96 bg-accent rounded-full blur-3xl"></div>
        </div>
        <div className="relative z-10">
          <i className="fas fa-chart-line text-4xl sm:text-5xl md:text-6xl mb-4 sm:mb-6 opacity-90"></i>
          <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold mb-3 sm:mb-4">Advanced Reporting</h2>
          <p className="text-base sm:text-lg md:text-xl text-white/90 mb-2">
            We're working on bringing you comprehensive reporting features.
          </p>
          <p className="text-sm sm:text-base md:text-lg text-white/80">Check back later for updates!</p>
        </div>
      </div>
    </div>
  );
};

export default ReportsPage;

