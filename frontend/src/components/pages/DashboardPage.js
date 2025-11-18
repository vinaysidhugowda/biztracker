import React, { useState, useEffect } from 'react';
import axios from 'axios';

const DashboardPage = () => {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [activities, setActivities] = useState([]);

  const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000/api';

  useEffect(() => {
    fetchActivities();
  }, []);

  const fetchActivities = async () => {
    try {
      const response = await axios.get(`${API_URL}/activity?limit=10`);
      // Filter out GET requests and only show meaningful business activities
      const meaningfulActivities = (response.data.activities || []).filter(activity => {
        // Only show activities from business modules
        const businessModules = ['daily_business', 'stock_check', 'liter_statement'];
        return businessModules.includes(activity.module) && 
               !activity.action.startsWith('GET');
      });
      setActivities(meaningfulActivities);
    } catch (error) {
      console.error('Error fetching activities:', error);
    }
  };

  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const getDaysInMonth = (date) => {
    return new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  };

  const getFirstDayOfMonth = (date) => {
    return new Date(date.getFullYear(), date.getMonth(), 1).getDay();
  };

  const prevMonth = () => {
    setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1));
  };

  const nextMonth = () => {
    setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1));
  };

  const renderCalendar = () => {
    const daysInMonth = getDaysInMonth(currentDate);
    const firstDay = getFirstDayOfMonth(currentDate);
    const days = [];
    const today = new Date();

    // Add empty cells for days before the first day
    for (let i = 0; i < firstDay; i++) {
      days.push(<div key={`empty-${i}`}></div>);
    }

    // Add days of the month
    for (let day = 1; day <= daysInMonth; day++) {
      const date = new Date(currentDate.getFullYear(), currentDate.getMonth(), day);
      const isToday = date.toDateString() === today.toDateString();
      
      days.push(
        <div
          key={day}
          className={`p-4 m-1 rounded-2xl cursor-pointer transition-all ${
            isToday
              ? 'bg-gradient-to-br from-primary to-primary-dark text-white font-bold shadow-lg'
              : 'bg-white hover:bg-primary/10 border border-light-gray'
          }`}
        >
          {day}
        </div>
      );
    }

    return days;
  };

  return (
    <div className="max-w-6xl mx-auto space-y-8">
      {/* Calendar Section */}
      <div className="bg-white rounded-2xl p-8 shadow-card">
        <div className="flex justify-between items-center mb-6 flex-wrap gap-4">
          <h2 className="text-3xl font-bold bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">
            {months[currentDate.getMonth()]} {currentDate.getFullYear()}
          </h2>
          <div className="flex gap-4">
            <button
              onClick={prevMonth}
              className="w-12 h-12 rounded-full bg-light border border-light-gray hover:bg-primary hover:text-white transition-all flex items-center justify-center"
            >
              <i className="fas fa-chevron-left"></i>
            </button>
            <button
              onClick={nextMonth}
              className="w-12 h-12 rounded-full bg-light border border-light-gray hover:bg-primary hover:text-white transition-all flex items-center justify-center"
            >
              <i className="fas fa-chevron-right"></i>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-2 mb-2">
          {weekdays.map(day => (
            <div key={day} className="text-center font-semibold py-3 text-sm uppercase text-gray-700">
              {day}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-2">
          {renderCalendar()}
        </div>
      </div>

      {/* Recent Activities */}
      <div className="bg-white rounded-2xl p-8 shadow-card">
        <h3 className="text-2xl font-bold mb-6 pb-3 border-b-2 border-primary inline-block bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">
          Recent Activities
        </h3>

        <div className="space-y-4">
          {activities.length > 0 ? (
            activities.map((activity, index) => (
              <div
                key={activity.id || index}
                className="flex justify-between items-center p-5 bg-light rounded-2xl hover:bg-primary/10 transition-all border border-light-gray"
              >
                <div className="flex items-center gap-4">
                  <i className={`fas ${
                    activity.module === 'daily_business' ? 'fa-clipboard-check text-primary' :
                    activity.module === 'stock_check' ? 'fa-boxes text-success' :
                    activity.module === 'liter_statement' ? 'fa-file-alt text-warning' :
                    'fa-circle text-gray-400'
                  } text-2xl`}></i>
                  <div>
                    <div className="font-semibold text-lg">{activity.action || 'Activity'}</div>
                    <div className="text-sm text-gray-600">
                      {activity.module === 'daily_business' ? 'Daily Business' :
                       activity.module === 'stock_check' ? 'Stock Check' :
                       activity.module === 'liter_statement' ? 'Liter Statement' :
                       activity.module}
                    </div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-sm text-gray-600">
                    {new Date(activity.created_at).toLocaleDateString()}
                  </div>
                </div>
              </div>
            ))
          ) : (
            <div className="text-center py-8 text-gray-500">
              No recent activities
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default DashboardPage;

