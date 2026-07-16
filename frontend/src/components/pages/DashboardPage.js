import React, { useState, useEffect } from 'react';
import api from '../../utils/api';
import Card from '../common/Card';
import EmptyState from '../common/EmptyState';
import { Skeleton } from '../common/Skeleton';

const DashboardPage = ({ onNavigate }) => {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [activities, setActivities] = useState([]);
  const [dateEntries, setDateEntries] = useState({}); // { 'YYYY-MM-DD': { dailyBusiness: [], stockCheck: [], literStatement: [] } }
  const [selectedDate, setSelectedDate] = useState(null);
  const [showDateModal, setShowDateModal] = useState(false);
  const [loadingEntries, setLoadingEntries] = useState(false);

  useEffect(() => {
    fetchActivities();
    fetchMonthEntries();
  }, [currentDate]);

  // Handle ESC key for modal
  useEffect(() => {
    const handleEscape = (e) => {
      if (e.key === 'Escape' && showDateModal) {
        setShowDateModal(false);
      }
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [showDateModal]);

  // Fetch entries for the current month
  const fetchMonthEntries = async () => {
    try {
      setLoadingEntries(true);
      if (!localStorage.getItem('token')) {
        setLoadingEntries(false);
        return;
      }

      const year = currentDate.getFullYear();
      const month = currentDate.getMonth() + 1;
      const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
      const lastDay = new Date(year, month, 0).getDate();
      const endDate = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;

      // Fetch all entries in parallel with error handling
      const [dailyBusinessResponse, stockCheckResponse, literStatementResponse] = await Promise.allSettled([
        api.get('/daily-business', { params: { startDate, endDate } }),
        api.get('/stock/check-records'),
        api.get('/liter-statements', { params: { month, year } })
      ]);

      // Organize entries by date
      const entriesByDate = {};

      // Helper function to parse date string as local date (avoiding timezone issues)
      const parseLocalDate = (dateString) => {
        if (!dateString) return null;
        // If it's already a date string in YYYY-MM-DD format, parse it as local
        const dateStr = dateString.split('T')[0] || dateString;
        if (dateStr.length === 10) {
          const [year, month, day] = dateStr.split('-').map(Number);
          // Create date in local timezone (month is 0-indexed in Date constructor)
          return new Date(year, month - 1, day);
        }
        return new Date(dateString);
      };

      // Helper function to format date as YYYY-MM-DD in local timezone
      const formatDateAsKey = (date) => {
        if (!date) return null;
        const d = date instanceof Date ? date : parseLocalDate(date);
        if (!d || isNaN(d.getTime())) return null;
        const year = d.getFullYear();
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
      };

      // Process Daily Business entries
      if (dailyBusinessResponse.status === 'fulfilled' && dailyBusinessResponse.value?.data?.records) {
        dailyBusinessResponse.value.data.records.forEach(record => {
          try {
            // Parse the date from database as local date to avoid timezone issues
            const dateObj = parseLocalDate(record.business_date);
            if (dateObj && !isNaN(dateObj.getTime())) {
              const date = formatDateAsKey(dateObj);
              if (date && date.length === 10 && date >= startDate && date <= endDate) {
                if (!entriesByDate[date]) entriesByDate[date] = { dailyBusiness: [], stockCheck: [], literStatement: [] };
                entriesByDate[date].dailyBusiness.push(record);
              }
            }
          } catch (error) {
            console.error('Error processing daily business entry:', error, record);
          }
        });
      }

      // Process Stock Check records
      if (stockCheckResponse.status === 'fulfilled' && stockCheckResponse.value?.data?.records) {
        stockCheckResponse.value.data.records.forEach(record => {
          try {
            // Parse the date from database as local date to avoid timezone issues
            const dateObj = parseLocalDate(record.check_date);
            if (dateObj && !isNaN(dateObj.getTime())) {
              const date = formatDateAsKey(dateObj);
              if (date && date.length === 10 && date >= startDate && date <= endDate) {
                if (!entriesByDate[date]) entriesByDate[date] = { dailyBusiness: [], stockCheck: [], literStatement: [] };
                entriesByDate[date].stockCheck.push(record);
              }
            }
          } catch (error) {
            console.error('Error processing stock check record:', error, record);
          }
        });
      }

      // Process Liter Statement entries (they are monthly, so we'll show them on the first day of the month)
      if (literStatementResponse.status === 'fulfilled' && literStatementResponse.value?.data?.statements) {
        literStatementResponse.value.data.statements.forEach(statement => {
          // Only show if it matches the current month
          if (statement.month === month && statement.year === year) {
            const date = `${statement.year}-${String(statement.month).padStart(2, '0')}-01`;
            if (!entriesByDate[date]) entriesByDate[date] = { dailyBusiness: [], stockCheck: [], literStatement: [] };
            entriesByDate[date].literStatement.push(statement);
          }
        });
      }

      setDateEntries(entriesByDate);
    } catch (error) {
      console.error('Error fetching month entries:', error);
      setDateEntries({});
    } finally {
      setLoadingEntries(false);
    }
  };

  const fetchActivities = async () => {
    try {
      if (!localStorage.getItem('token')) return;

      // Fetch recent entries from all three modules
      const [dailyBusinessRes, stockCheckRes, literStatementRes] = await Promise.all([
        api.get('/daily-business').catch(() => ({ data: { records: [] } })),
        api.get('/stock/check-records').catch(() => ({ data: { records: [] } })),
        api.get('/liter-statements').catch(() => ({ data: { statements: [] } }))
      ]);

      const allActivities = [];

      // Add Daily Business entries
      (dailyBusinessRes.data?.records || []).slice(0, 5).forEach(record => {
        allActivities.push({
          id: `db-${record.id}`,
          type: 'daily_business',
          title: 'Daily Business Entry',
          date: record.business_date,
          record: record
        });
      });

      // Add Stock Check records
      (stockCheckRes.data?.records || []).slice(0, 5).forEach(record => {
        allActivities.push({
          id: `sc-${record.id}`,
          type: 'stock_check',
          title: 'Stock Check Entry',
          date: record.check_date,
          record: record
        });
      });

      // Add Liter Statement entries
      (literStatementRes.data?.statements || []).slice(0, 5).forEach(statement => {
        allActivities.push({
          id: `ls-${statement.id}`,
          type: 'liter_statement',
          title: `Liter Statement - ${statement.month}/${statement.year}`,
          date: `${statement.year}-${String(statement.month).padStart(2, '0')}-01`,
          record: statement
        });
      });

      // Sort by date (most recent first) and take top 10
      allActivities.sort((a, b) => new Date(b.date) - new Date(a.date));
      setActivities(allActivities.slice(0, 10));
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

  const formatDateKey = (date) => {
    if (!date || !(date instanceof Date) || isNaN(date.getTime())) {
      console.error('Invalid date provided to formatDateKey');
      return '';
    }
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const getDateEntries = (date) => {
    const dateKey = formatDateKey(date);
    return dateEntries[dateKey] || { dailyBusiness: [], stockCheck: [], literStatement: [] };
  };

  const handleDateClick = (date) => {
    if (!date || !(date instanceof Date) || isNaN(date.getTime())) {
      console.error('Invalid date provided to handleDateClick');
      return;
    }
    
    const entries = getDateEntries(date);
    const hasEntries = entries.dailyBusiness.length > 0 || 
                      entries.stockCheck.length > 0 || 
                      entries.literStatement.length > 0;
    
    if (hasEntries) {
      setSelectedDate(date);
      setShowDateModal(true);
    }
  };

  const handleModuleIconClick = (module, date) => {
    if (!onNavigate) {
      console.error('onNavigate callback is not available');
      return;
    }

    const dateKey = formatDateKey(date);
    const entries = getDateEntries(date);
    
    let params = null;
    
    if (module === 'daily_business' && entries.dailyBusiness.length > 0) {
      params = { filterDate: dateKey, recordId: entries.dailyBusiness[0].id };
    } else if (module === 'stock_check' && entries.stockCheck.length > 0) {
      params = { filterDate: dateKey, recordId: entries.stockCheck[0].id };
    } else if (module === 'liter_statement' && entries.literStatement.length > 0) {
      // For liter statements, use the month/year from the statement
      const statement = entries.literStatement[0];
      params = { 
        filterMonth: `${statement.year}-${String(statement.month).padStart(2, '0')}`, 
        statementId: statement.id 
      };
    }

    setShowDateModal(false);
    
    try {
      if (module === 'daily_business') {
        onNavigate('daily-business', params);
      } else if (module === 'stock_check') {
        onNavigate('stock-check', params);
      } else if (module === 'liter_statement') {
        onNavigate('liter-statement', params);
      }
    } catch (error) {
      console.error('Error navigating:', error);
    }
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
      const dateKey = formatDateKey(date);
      const entries = dateEntries[dateKey] || { dailyBusiness: [], stockCheck: [], literStatement: [] };
      const hasEntries = entries.dailyBusiness.length > 0 || 
                        entries.stockCheck.length > 0 || 
                        entries.literStatement.length > 0;
      
      days.push(
        <button
          key={day}
          type="button"
          onClick={() => handleDateClick(date)}
          aria-label={`${date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}${hasEntries ? ', has entries' : ''}`}
          className={`p-2 sm:p-3 md:p-4 m-0.5 sm:m-1 rounded-lg sm:rounded-xl transition-all duration-200 relative text-left ${
            hasEntries ? 'cursor-pointer' : 'cursor-default'
          } ${
            isToday
              ? 'bg-gradient-to-br from-primary to-primary-dark text-white font-bold shadow-md scale-105 ring-2 ring-primary/40'
              : 'bg-white dark:bg-slate-800 hover:bg-gradient-to-br hover:from-primary/10 hover:to-accent/10 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700 hover:border-primary/30 hover:shadow-md'
          }`}
        >
          <div className="text-sm sm:text-base md:text-lg font-semibold mb-0.5 sm:mb-1">{day}</div>
          {hasEntries && (
            <div className="flex gap-1 justify-center items-center mt-1">
              {entries.dailyBusiness.length > 0 && (
                <div className="w-5 h-5 rounded-full bg-primary flex items-center justify-center" title="Daily Business">
                  <i className="fas fa-clipboard-check text-white text-xs" aria-hidden="true"></i>
                </div>
              )}
              {entries.stockCheck.length > 0 && (
                <div className="w-5 h-5 rounded-full bg-green-500 flex items-center justify-center" title="Stock Check">
                  <i className="fas fa-boxes text-white text-xs" aria-hidden="true"></i>
                </div>
              )}
              {entries.literStatement.length > 0 && (
                <div className="w-5 h-5 rounded-full bg-yellow-500 flex items-center justify-center" title="Liter Statement">
                  <i className="fas fa-file-alt text-white text-xs" aria-hidden="true"></i>
                </div>
              )}
            </div>
          )}
        </button>
      );
    }

    return days;
  };

  return (
    <div className="max-w-7xl mx-auto space-y-4 sm:space-y-6 px-2 sm:px-3">
      {/* Welcome Header */}
      <div className="bg-gradient-to-r from-primary via-primary-dark to-indigo-600 rounded-2xl sm:rounded-3xl p-6 sm:p-8 md:p-10 landscape-compact text-white shadow-2xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-64 h-64 bg-white/10 rounded-full blur-3xl -mr-32 -mt-32"></div>
        <div className="relative z-10">
          <h1 className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-bold mb-2 sm:mb-3">Welcome to Dashboard</h1>
          <p className="text-sm sm:text-base md:text-lg text-white/90">Track your business activities and insights</p>
        </div>
      </div>

      {/* Calendar Section */}
      <Card hover>
        <div className="flex justify-between items-center mb-4 sm:mb-6 flex-wrap gap-3 sm:gap-4">
          <h2 className="text-xl sm:text-2xl md:text-3xl font-bold gradient-text">
            {months[currentDate.getMonth()]} {currentDate.getFullYear()}
          </h2>
          <div className="flex gap-3">
            <button
              onClick={prevMonth}
              aria-label="Previous month"
              className="w-12 h-12 rounded-xl bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-700 dark:to-slate-600 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:from-primary hover:to-primary-dark hover:text-white hover:border-primary transition-all duration-300 flex items-center justify-center shadow-sm hover:shadow-lg btn-hover-lift"
            >
              <i className="fas fa-chevron-left" aria-hidden="true"></i>
            </button>
            <button
              onClick={nextMonth}
              aria-label="Next month"
              className="w-12 h-12 rounded-xl bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-700 dark:to-slate-600 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:from-primary hover:to-primary-dark hover:text-white hover:border-primary transition-all duration-300 flex items-center justify-center shadow-sm hover:shadow-lg btn-hover-lift"
            >
              <i className="fas fa-chevron-right" aria-hidden="true"></i>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1 sm:gap-2 mb-2 sm:mb-3">
          {weekdays.map(day => (
            <div key={day} className="text-center font-bold py-2 sm:py-3 text-xs sm:text-sm uppercase text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-700/50 rounded-lg border border-slate-100 dark:border-slate-700">
              {day}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1 sm:gap-2">
          {loadingEntries ? (
            Array.from({ length: 35 }).map((_, i) => (
              <Skeleton key={i} className="h-14 sm:h-20 md:h-24 rounded-lg sm:rounded-xl" />
            ))
          ) : (
            renderCalendar()
          )}
        </div>
      </Card>

      {/* Date Modal */}
      {showDateModal && selectedDate && (
        <div 
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]"
          onClick={() => setShowDateModal(false)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setShowDateModal(false);
            }
          }}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-labelledby="date-modal-title"
        >
          <div className="bg-white dark:bg-slate-800 rounded-2xl sm:rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl max-h-dvh-90 overflow-y-auto border border-transparent dark:border-slate-700" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-4 sm:mb-6">
              <h3 id="date-modal-title" className="text-xl sm:text-2xl font-bold gradient-text">
                {selectedDate.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
              </h3>
              <button
                onClick={() => setShowDateModal(false)}
                className="w-10 h-10 shrink-0 rounded-xl bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 flex items-center justify-center transition-colors"
                aria-label="Close modal"
              >
                <i className="fas fa-times text-slate-600 dark:text-slate-300"></i>
              </button>
            </div>
            
            <div className="space-y-4">
              {(() => {
                const entries = getDateEntries(selectedDate);
                const modules = [];
                
                if (entries.dailyBusiness.length > 0) {
                  modules.push({
                    name: 'Daily Business',
                    icon: 'fa-clipboard-check',
                    color: 'from-primary to-primary-dark',
                    count: entries.dailyBusiness.length,
                    module: 'daily_business'
                  });
                }
                
                if (entries.stockCheck.length > 0) {
                  modules.push({
                    name: 'Stock Check',
                    icon: 'fa-boxes',
                    color: 'from-green-500 to-emerald-600',
                    count: entries.stockCheck.length,
                    module: 'stock_check'
                  });
                }
                
                if (entries.literStatement.length > 0) {
                  modules.push({
                    name: 'Liter Statement',
                    icon: 'fa-file-alt',
                    color: 'from-yellow-500 to-orange-500',
                    count: entries.literStatement.length,
                    module: 'liter_statement'
                  });
                }
                
                if (modules.length === 0) {
                  return (
                    <div className="text-center py-8 text-slate-500 dark:text-slate-400">
                      <i className="fas fa-inbox text-4xl mb-2"></i>
                      <p>No entries for this date</p>
                    </div>
                  );
                }
                
                return modules.map((module, index) => {
                  let gradientClass = '';
                  if (module.module === 'daily_business') {
                    gradientClass = 'bg-gradient-to-r from-primary to-primary-dark';
                  } else if (module.module === 'stock_check') {
                    gradientClass = 'bg-gradient-to-r from-green-500 to-emerald-600';
                  } else if (module.module === 'liter_statement') {
                    gradientClass = 'bg-gradient-to-r from-yellow-500 to-orange-500';
                  }
                  
                  return (
                    <button
                      key={index}
                      onClick={() => handleModuleIconClick(module.module, selectedDate)}
                      className={`w-full p-4 rounded-2xl ${gradientClass} hover:shadow-lg transition-all duration-300 flex items-center justify-between group`}
                    >
                      <div className="flex items-center gap-4">
                        <div className="w-12 h-12 rounded-xl bg-white/20 flex items-center justify-center shadow-lg">
                          <i className={`fas ${module.icon} text-white text-lg`}></i>
                        </div>
                        <div className="text-left">
                          <div className="font-bold text-lg text-white">{module.name}</div>
                          <div className="text-sm text-white/80">{module.count} {module.count === 1 ? 'entry' : 'entries'}</div>
                        </div>
                      </div>
                      <i className="fas fa-chevron-right text-white/80 group-hover:translate-x-1 transition-transform"></i>
                    </button>
                  );
                });
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Recent Activities */}
      <Card>
        <div className="flex items-center justify-between mb-4 sm:mb-6">
          <h3 className="text-xl sm:text-2xl font-bold gradient-text flex items-center gap-2 sm:gap-3">
            <div className="w-8 h-8 sm:w-10 sm:h-10 bg-gradient-to-br from-primary/20 to-accent/20 rounded-xl flex items-center justify-center">
              <i className="fas fa-history text-primary text-sm sm:text-base" aria-hidden="true"></i>
            </div>
            Recent Activities
          </h3>
        </div>

        <div 
          className={`space-y-3 ${activities.length > 5 ? 'max-h-96 overflow-y-auto pr-2 custom-scrollbar' : ''}`}
        >
          {activities.length > 0 ? (
            activities.map((activity, index) => (
              <div
                key={activity.id || index}
                className="flex justify-between items-center p-5 bg-gradient-to-r from-slate-50 to-white dark:from-slate-800 dark:to-slate-800/60 rounded-2xl hover:from-primary/5 hover:to-accent/5 transition-all duration-300 border border-slate-200 dark:border-slate-700 hover:border-primary/30 card-hover group"
              >
                <div className="flex items-center gap-4">
                  <div className={`w-12 h-12 rounded-xl flex items-center justify-center shadow-lg ${
                    activity.type === 'daily_business' ? 'bg-gradient-to-br from-primary to-primary-dark' :
                    activity.type === 'stock_check' ? 'bg-gradient-to-br from-green-500 to-emerald-600' :
                    activity.type === 'liter_statement' ? 'bg-gradient-to-br from-yellow-500 to-orange-500' :
                    'bg-gradient-to-br from-gray-400 to-gray-500'
                  }`}>
                    <i className={`fas ${
                      activity.type === 'daily_business' ? 'fa-clipboard-check' :
                      activity.type === 'stock_check' ? 'fa-boxes' :
                      activity.type === 'liter_statement' ? 'fa-file-alt' :
                      'fa-circle'
                    } text-white text-lg`}></i>
                  </div>
                  <div>
                    <div className="font-bold text-lg text-slate-800 dark:text-slate-100 group-hover:text-primary dark:group-hover:text-accent transition-colors">{activity.title}</div>
                    <div className="text-sm text-slate-600 dark:text-slate-400 flex items-center gap-2 mt-1">
                      <i className="fas fa-tag text-xs"></i>
                      {activity.type === 'daily_business' ? 'Daily Business' :
                       activity.type === 'stock_check' ? 'Stock Check' :
                       activity.type === 'liter_statement' ? 'Liter Statement' :
                       activity.type}
                    </div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-semibold text-slate-600 dark:text-slate-400 flex items-center gap-2">
                    <i className="fas fa-clock text-xs"></i>
                    {new Date(activity.date).toLocaleDateString()}
                  </div>
                </div>
              </div>
            ))
          ) : (
            <EmptyState
              icon="fa-inbox"
              title="No recent activities"
              description="Your activities will appear here"
            />
          )}
        </div>
      </Card>
    </div>
  );
};

export default DashboardPage;
