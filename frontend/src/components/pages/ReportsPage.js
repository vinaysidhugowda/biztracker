import React from 'react';

const ReportsPage = () => {
  return (
    <div className="max-w-4xl mx-auto text-center">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-dark mb-2">Reports</h1>
        <p className="text-gray-600">Generate and view business reports</p>
      </div>

      <div className="bg-white rounded-2xl p-16 shadow-card">
        <i className="fas fa-chart-line text-6xl text-primary mb-6"></i>
        <h2 className="text-3xl font-bold text-dark mb-4">Coming Soon</h2>
        <p className="text-lg text-gray-600 mb-2">
          We're working on bringing you comprehensive reporting features.
        </p>
        <p className="text-gray-600">Check back later for updates!</p>
      </div>
    </div>
  );
};

export default ReportsPage;

