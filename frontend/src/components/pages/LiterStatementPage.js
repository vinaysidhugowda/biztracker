import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { useAuth } from '../../context/AuthContext';
import { API_URL } from '../../utils/constants';
// Import html2pdf dynamically to avoid SSR issues
let html2pdf;
if (typeof window !== 'undefined') {
  html2pdf = require('html2pdf.js');
}

const LiterStatementPage = ({ navigationParams, onNavigationComplete, onViewChange }) => {
  const { user, hasPermission } = useAuth();
  const [view, setView] = useState('list'); // 'list' or 'register'
  const [statements, setStatements] = useState([]);
  const [loading, setLoading] = useState(false);
  const [currentStatementId, setCurrentStatementId] = useState(null);
  
  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 5;
  const [modalOpen, setModalOpen] = useState(false);
  const [modalData, setModalData] = useState({ row: '', brand: '', target: '' });
  const [calculationRows, setCalculationRows] = useState([{ bottles: '', ml: '', liter: 0 }]);
  
  const [formData, setFormData] = useState({
    range: '',
    shop_name: '',
    month: '',
    code: '',
    categories: {
      Brandy: { opening: '', purchase: '', sales: '' },
      Whisky: { opening: '', purchase: '', sales: '' },
      Rum: { opening: '', purchase: '', sales: '' },
      GinVodka: { opening: '', purchase: '', sales: '' },
      LAB: { opening: '', purchase: '', sales: '' },
      Wine: { opening: '', purchase: '', sales: '' },
      Beer: { opening: '', purchase: '', sales: '' }
    }
  });

  const mainBrands = ['Brandy', 'Whisky', 'Rum', 'GinVodka', 'LAB', 'Wine'];
  const beerBrand = 'Beer';
  const sheetRef = useRef(null);
  const [openingBalanceAutoFilled, setOpeningBalanceAutoFilled] = useState(false);

  // Load statements list
  useEffect(() => {
    if (view === 'list') {
      loadStatements();
      setCurrentPage(1); // Reset to first page when switching to list view
    }
  }, [view]);

  // Handle navigation parameters from dashboard
  useEffect(() => {
    if (navigationParams && view === 'list') {
      if (navigationParams.filterMonth) {
        // Set month filter if needed
        const [year, month] = navigationParams.filterMonth.split('-');
        // You can add month filtering logic here if needed
      }
      if (navigationParams.statementId) {
        // Find and highlight the statement
        setTimeout(() => {
          const statementElement = document.getElementById(`statement-${navigationParams.statementId}`);
          if (statementElement) {
            statementElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
            statementElement.classList.add('ring-2', 'ring-primary', 'ring-offset-2');
            setTimeout(() => {
              statementElement.classList.remove('ring-2', 'ring-primary', 'ring-offset-2');
            }, 3000);
          }
          // Clear navigation params after processing
          if (onNavigationComplete) {
            setTimeout(() => onNavigationComplete(), 1000);
          }
        }, 500);
      } else if (onNavigationComplete) {
        // Clear params even if no statementId
        setTimeout(() => onNavigationComplete(), 500);
      }
    }
  }, [navigationParams, view, onNavigationComplete]);

  // Calculate totals whenever form data changes
  useEffect(() => {
    calculateReport();
  }, [formData]);

  // Notify parent when entering/exiting entry mode
  useEffect(() => {
    if (onViewChange) {
      onViewChange(view === 'register');
    }
  }, [view, onViewChange]);

  // Auto-fill shop name from user profile when creating new statement
  useEffect(() => {
    if (view === 'register' && !currentStatementId && user && user.shop_name && !formData.shop_name) {
      setFormData(prev => ({
        ...prev,
        shop_name: user.shop_name || ''
      }));
    }
  }, [view, currentStatementId, user]);

  // Auto-fill opening balance from previous month when month is selected
  useEffect(() => {
    const fetchPreviousClosingBalance = async () => {
      // Only fetch if creating new statement (not editing) and month is selected
      if (view === 'register' && !currentStatementId && formData.month) {
        try {
          const [year, month] = formData.month.split('-');
          const token = localStorage.getItem('token');
          
          const response = await axios.get(
            `${API_URL}/liter-statements/previous-closing/${month}/${year}`,
            { headers: { Authorization: `Bearer ${token}` } }
          );

          if (response.data.closingBalances) {
            const closingBalances = response.data.closingBalances;
            
            // Update opening balance for each category
            const updatedCategories = { ...formData.categories };
            Object.keys(closingBalances).forEach(category => {
              if (updatedCategories[category]) {
                updatedCategories[category] = {
                  ...updatedCategories[category],
                  opening: closingBalances[category] > 0 ? closingBalances[category].toFixed(3) : ''
                };
              }
            });

            setFormData(prev => ({
              ...prev,
              categories: updatedCategories
            }));

            setOpeningBalanceAutoFilled(true);

            // Hide calc/direct buttons and show input fields for opening balance
            setTimeout(() => {
              Object.keys(closingBalances).forEach(category => {
                if (closingBalances[category] > 0) {
                  const inputId = `input-Open-${category}`;
                  const input = document.getElementById(inputId);
                  const controls = input?.previousElementSibling;
                  if (input && controls) {
                    controls.style.display = 'none';
                    input.style.display = 'block';
                  }
                }
              });
            }, 100);
          } else {
            setOpeningBalanceAutoFilled(false);
          }
        } catch (error) {
          console.error('Error fetching previous closing balance:', error);
          setOpeningBalanceAutoFilled(false);
        }
      } else if (currentStatementId) {
        // When editing, opening balance is not auto-filled
        setOpeningBalanceAutoFilled(false);
      }
    };

    fetchPreviousClosingBalance();
  }, [formData.month, view, currentStatementId]);

  const loadStatements = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem('token');
      if (!token) {
        console.error('No authentication token found');
        alert('You are not authenticated. Please log in again.');
        setStatements([]);
        return;
      }
      const response = await axios.get(`${API_URL}/liter-statements`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setStatements(response.data.statements || []);
    } catch (error) {
      console.error('Error loading statements:', error);
      setStatements([]);
      if (error.response) {
        if (error.response.status === 401) {
          alert('Your session has expired. Please log in again.');
        } else if (error.response.status === 403) {
          alert('You do not have permission to view liter statements.');
        } else if (error.response.data && error.response.data.error) {
          alert(`Error: ${error.response.data.error}`);
        } else {
          alert('Failed to load liter statements. Please try again.');
        }
      } else if (error.request) {
        alert('Network error: Could not connect to server. Please check your connection and try again.');
      } else {
        alert('Failed to load liter statements. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const loadStatement = async (id) => {
    try {
      setLoading(true);
      const response = await axios.get(`${API_URL}/liter-statements/${id}`);
      const { statement, items } = response.data;
      
      // Parse month and year
      const monthYear = `${statement.year}-${String(statement.month).padStart(2, '0')}`;
      
      // Initialize categories
      const categories = {
        Brandy: { opening: '', purchase: '', sales: '' },
        Whisky: { opening: '', purchase: '', sales: '' },
        Rum: { opening: '', purchase: '', sales: '' },
        GinVodka: { opening: '', purchase: '', sales: '' },
        LAB: { opening: '', purchase: '', sales: '' },
        Wine: { opening: '', purchase: '', sales: '' },
        Beer: { opening: '', purchase: '', sales: '' }
      };

      // Map items to categories
      items.forEach(item => {
        const category = item.category;
        if (categories[category]) {
          categories[category] = {
            opening: item.opening || '',
            purchase: item.purchase || '',
            sales: item.sales || ''
          };
        }
      });

      setFormData({
        range: statement.range || '',
        shop_name: statement.shop_name || '',
        month: monthYear,
        code: statement.code || '',
        categories
      });

      setCurrentStatementId(statement.id);
      setView('register');
      
      // Show input fields that have values
      setTimeout(() => {
        Object.keys(categories).forEach(category => {
          ['opening', 'purchase', 'sales'].forEach(field => {
            const value = categories[category][field];
            if (value && parseFloat(value) > 0) {
              const inputId = `input-${field === 'opening' ? 'Open' : field === 'purchase' ? 'Purchase' : 'Sales'}-${category}`;
              const input = document.getElementById(inputId);
              const controls = input?.previousElementSibling;
              if (input && controls) {
                controls.style.display = 'none';
                input.style.display = 'block';
              }
            }
          });
        });
      }, 100);
    } catch (error) {
      console.error('Error loading statement:', error);
      alert('Failed to load statement');
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setFormData({
      range: '',
      shop_name: user?.shop_name || '',
      month: '',
      code: '',
      categories: {
        Brandy: { opening: '', purchase: '', sales: '' },
        Whisky: { opening: '', purchase: '', sales: '' },
        Rum: { opening: '', purchase: '', sales: '' },
        GinVodka: { opening: '', purchase: '', sales: '' },
        LAB: { opening: '', purchase: '', sales: '' },
        Wine: { opening: '', purchase: '', sales: '' },
        Beer: { opening: '', purchase: '', sales: '' }
      }
    });
    setCurrentStatementId(null);
    setOpeningBalanceAutoFilled(false);
  };

  const handleInputChange = (category, field, value) => {
    setFormData(prev => ({
      ...prev,
      categories: {
        ...prev.categories,
        [category]: {
          ...prev.categories[category],
          [field]: value
        }
      }
    }));
  };

  const getValue = (category, field) => {
    return parseFloat(formData.categories[category]?.[field] || 0);
  };

  const calculateReport = () => {
    // This is handled by the display calculations in render
  };

  const getTotal = (field) => {
    let total = 0;
    mainBrands.forEach(brand => {
      total += getValue(brand, field);
    });
    return total;
  };

  const getTotalStock = (category) => {
    return getValue(category, 'opening') + getValue(category, 'purchase');
  };

  const getClosingBalance = (category) => {
    return getTotalStock(category) - getValue(category, 'sales');
  };

  const getBeerTotal = (field) => {
    return getValue(beerBrand, field);
  };

  const getBeerTotalStock = () => {
    return getValue(beerBrand, 'opening') + getValue(beerBrand, 'purchase');
  };

  const getBeerClosing = () => {
    return getBeerTotalStock() - getValue(beerBrand, 'sales');
  };

  const saveStatement = async () => {
    try {
      if (!formData.month) {
        alert('Please select a month');
        return;
      }

      const [year, month] = formData.month.split('-');
      
      // Prepare items array
      const items = [
        ...mainBrands.map(cat => ({
          category: cat,
          opening: getValue(cat, 'opening'),
          purchase: getValue(cat, 'purchase'),
          sales: getValue(cat, 'sales')
        })),
        {
          category: beerBrand,
          opening: getValue(beerBrand, 'opening'),
          purchase: getValue(beerBrand, 'purchase'),
          sales: getValue(beerBrand, 'sales')
        }
      ];

      const payload = {
        month: parseInt(month),
        year: parseInt(year),
        range: formData.range,
        shop_name: formData.shop_name,
        code: formData.code,
        items
      };

      setLoading(true);
      
      if (currentStatementId) {
        await axios.put(`${API_URL}/liter-statements/${currentStatementId}`, payload);
        alert('Statement updated successfully!');
      } else {
        await axios.post(`${API_URL}/liter-statements`, payload);
        alert('Statement saved successfully!');
      }

      setView('list');
      loadStatements();
    } catch (error) {
      console.error('Error saving statement:', error);
      alert(error.response?.data?.error || 'Failed to save statement');
    } finally {
      setLoading(false);
    }
  };

  const deleteStatement = async (id) => {
    if (!window.confirm('Are you sure you want to delete this statement?')) {
      return;
    }

    try {
      await axios.delete(`${API_URL}/liter-statements/${id}`);
      loadStatements();
      alert('Statement deleted successfully!');
    } catch (error) {
      console.error('Error deleting statement:', error);
      alert('Failed to delete statement');
    }
  };

  const downloadPDF = async (statementId = null) => {
    try {
      // If statementId is provided, load that statement first
      if (statementId) {
        await loadStatement(statementId);
        // Wait a bit for state to update
        await new Promise(resolve => setTimeout(resolve, 500));
      }

      const element = sheetRef.current;
      if (!element) {
        alert('Report element not found');
        return;
      }

      // Clone the element
      const printElement = element.cloneNode(true);
      
      // Replace all inputs with their values
      const inputs = printElement.querySelectorAll('input');
      inputs.forEach(input => {
        const value = input.value || input.placeholder || '';
        const textNode = document.createTextNode(value);
        input.parentNode.replaceChild(textNode, input);
      });

      // Hide all buttons
      const buttons = printElement.querySelectorAll('button, .calc-btn, .direct-btn');
      buttons.forEach(btn => btn.style.display = 'none');

      // Show all input values - replace entire cell content
      const allDataInputs = printElement.querySelectorAll('.data-input');
      allDataInputs.forEach(input => {
        const value = parseFloat(input.value) || 0;
        const cell = input.closest('td');
        if (cell) {
          cell.innerHTML = value.toFixed(3);
          cell.style.textAlign = 'center';
          cell.style.verticalAlign = 'middle';
          cell.style.fontWeight = '600';
          cell.style.padding = '10px 8px';
        }
      });
      
      // Also handle cells that have controls but no visible input
      const controlDivs = printElement.querySelectorAll('[id^="controls-"]');
      controlDivs.forEach(controlDiv => {
        const cell = controlDiv.closest('td');
        const input = cell?.querySelector('.data-input');
        if (cell && input) {
          const value = parseFloat(input.value) || 0;
          cell.innerHTML = value.toFixed(3);
          cell.style.textAlign = 'center';
          cell.style.verticalAlign = 'middle';
          cell.style.fontWeight = '600';
          cell.style.padding = '10px 8px';
        }
      });

      // Format month for filename
      const monthInput = formData.month;
      let filename = 'Monthly_Stock_Register';
      if (monthInput) {
        try {
          const [year, monthNum] = monthInput.split('-');
          const date = new Date(year, monthNum - 1);
          filename = `${date.toLocaleString('default', { month: 'long', year: 'numeric' }).replace(/[^a-z0-9]/gi, '_')}_Stock_Register`;
        } catch (e) {
          filename = monthInput.replace(/[^a-z0-9]/gi, '_') + '_Stock_Register';
        }
      }

      const opt = {
        margin: 0.5,
        filename: `${filename}.pdf`,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, letterRendering: true, useCORS: true },
        jsPDF: { unit: 'in', format: 'a4', orientation: 'landscape' }
      };

      if (html2pdf) {
        await html2pdf().set(opt).from(printElement).save();
      } else {
        alert('PDF generation is not available');
      }
    } catch (error) {
      console.error('Error generating PDF:', error);
      alert('Failed to generate PDF');
    }
  };

  const openCalculationModal = (row, brand, targetId) => {
    setModalData({ row, brand, target: targetId });
    setCalculationRows([{ bottles: '', ml: '', liter: 0 }]);
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setCalculationRows([{ bottles: '', ml: '', liter: 0 }]);
  };

  const addCalculationRow = () => {
    setCalculationRows([...calculationRows, { bottles: '', ml: '', liter: 0 }]);
  };

  const updateCalculationRow = (index, field, value) => {
    const newRows = [...calculationRows];
    newRows[index] = { ...newRows[index], [field]: value };
    
    // Calculate liter
    const bottles = parseFloat(newRows[index].bottles) || 0;
    const ml = parseFloat(newRows[index].ml) || 0;
    newRows[index].liter = (bottles * ml) / 1000;
    
    setCalculationRows(newRows);
  };

  const applyCalculation = () => {
    const total = calculationRows.reduce((sum, row) => sum + (parseFloat(row.liter) || 0), 0);
    const targetInput = document.getElementById(modalData.target);
    if (targetInput) {
      targetInput.value = total.toFixed(3);
      handleInputChange(
        modalData.brand === 'Beer' ? 'Beer' : mainBrands.find(b => b === modalData.brand) || 'Brandy',
        modalData.row === 'Open' ? 'opening' : modalData.row === 'Purchase' ? 'purchase' : 'sales',
        total.toFixed(3)
      );
      
      // Show input and hide buttons
      const controls = targetInput.previousElementSibling;
      if (controls) {
        controls.style.display = 'none';
      }
      targetInput.style.display = 'block';
    }
    closeModal();
  };

  const showDirectInput = (targetId, category, row) => {
    const input = document.getElementById(targetId);
    const controls = input?.previousElementSibling;
    if (controls) {
      controls.style.display = 'none';
    }
    if (input) {
      input.style.display = 'block';
      input.focus();
    }
  };

  const formatMonth = (month, year) => {
    try {
      const date = new Date(year, month - 1);
      return date.toLocaleString('default', { month: 'short', year: 'numeric' });
    } catch (e) {
      return `${month}/${year}`;
    }
  };

  // Pagination calculations
  const totalPages = Math.ceil(statements.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const paginatedStatements = statements.slice(startIndex, endIndex);

  if (view === 'list') {
    return (
      <div className="p-2 sm:p-3 md:p-4 min-h-screen bg-gradient-to-br from-gray-50 to-gray-100">
        <div className="max-w-7xl mx-auto">
          <div className="bg-white rounded-xl shadow-lg overflow-hidden">
            <div className="bg-gradient-to-r from-indigo-600 to-indigo-800 text-white p-4 sm:p-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
              <h2 className="text-lg sm:text-xl font-bold flex items-center">
                <i className="fas fa-file-alt mr-2"></i> My Liter Statement Reports
              </h2>
              {hasPermission('liter_statement', 'create') && (
                <button
                  onClick={() => {
                    resetForm();
                    setView('register');
                  }}
                  className="w-full sm:w-auto bg-gradient-to-r from-green-500 to-emerald-600 hover:from-green-600 hover:to-emerald-700 px-4 sm:px-6 py-2.5 sm:py-3 rounded-xl font-bold shadow-lg hover:shadow-xl transition-all duration-300 flex items-center justify-center gap-2 btn-hover-lift text-sm sm:text-base"
                >
                  <i className="fas fa-plus-circle"></i> Create New Report
                </button>
              )}
            </div>

            {/* Desktop Table View */}
            <div className="hidden md:block p-0 overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gradient-to-r from-indigo-600 to-indigo-800 text-white">
                  <tr>
                    <th className="p-3 text-left text-xs font-medium uppercase">Sl No</th>
                    <th className="p-3 text-left text-xs font-medium uppercase">Month</th>
                    <th className="p-3 text-left text-xs font-medium uppercase">Opening Balance</th>
                    <th className="p-3 text-left text-xs font-medium uppercase">Purchase</th>
                    <th className="p-3 text-left text-xs font-medium uppercase">Total</th>
                    <th className="p-3 text-left text-xs font-medium uppercase">Sales</th>
                    <th className="p-3 text-left text-xs font-medium uppercase">Closing Balance</th>
                    <th className="p-3 text-left text-xs font-medium uppercase">Beer Total</th>
                    <th className="p-3 text-left text-xs font-medium uppercase">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {loading ? (
                    <tr>
                      <td colSpan="9" className="p-8 text-center">
                        <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
                      </td>
                    </tr>
                  ) : statements.length === 0 ? (
                    <tr>
                      <td colSpan="9" className="p-8 text-center">
                        <div className="text-gray-500">
                          <i className="fas fa-folder-open text-4xl mb-4 block"></i>
                          <h3 className="text-lg font-semibold mb-2">No Reports Found</h3>
                          <p className="mb-4">You haven't created any stock reports yet.</p>
                          {hasPermission('liter_statement', 'create') && (
                            <button
                              onClick={() => {
                                resetForm();
                                setView('register');
                              }}
                              className="bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-2 rounded-lg font-semibold transition-colors"
                            >
                              <i className="fas fa-plus-circle mr-2"></i> Create Your First Report
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ) : (
                    paginatedStatements.map((stmt, index) => {
                      const totals = stmt.totals || {
                        opening: '0.000',
                        purchase: '0.000',
                        total: '0.000',
                        sales: '0.000',
                        closing: '0.000',
                        beer: '0.000'
                      };
                      const serialNumber = startIndex + index + 1;

                      return (
                        <tr key={stmt.id} id={`statement-${stmt.id}`} className={index % 2 === 0 ? 'bg-white' : 'bg-gray-50 hover:bg-gray-100'}>
                          <td className="p-3 text-sm">{serialNumber}</td>
                          <td className="p-3 text-sm font-medium">{formatMonth(stmt.month, stmt.year)}</td>
                          <td className="p-3 text-sm">{totals.opening}</td>
                          <td className="p-3 text-sm">{totals.purchase}</td>
                          <td className="p-3 text-sm font-bold">{totals.total}</td>
                          <td className="p-3 text-sm">{totals.sales}</td>
                          <td className="p-3 text-sm font-bold">{totals.closing}</td>
                          <td className="p-3 text-sm font-bold">{totals.beer}</td>
                          <td className="p-3 text-sm space-x-2">
                            {hasPermission('liter_statement', 'edit') && (
                              <button
                                onClick={() => loadStatement(stmt.id)}
                                className="bg-gradient-to-r from-blue-500 to-cyan-500 hover:from-blue-600 hover:to-cyan-600 text-white px-3 py-1.5 rounded-lg text-xs font-semibold shadow-sm hover:shadow-md transition-all duration-300 flex items-center gap-1 btn-hover-lift"
                              >
                                <i className="fas fa-edit"></i> Edit
                              </button>
                            )}
                            {hasPermission('liter_statement', 'delete') && (
                              <button
                                onClick={() => deleteStatement(stmt.id)}
                                className="bg-gradient-to-r from-red-500 to-pink-500 hover:from-red-600 hover:to-pink-600 text-white px-3 py-1.5 rounded-lg text-xs font-semibold shadow-sm hover:shadow-md transition-all duration-300 flex items-center gap-1 btn-hover-lift"
                              >
                                <i className="fas fa-trash"></i> Delete
                              </button>
                            )}
                            {hasPermission('liter_statement', 'view') && (
                              <button
                                onClick={() => downloadPDF(stmt.id)}
                                className="bg-gradient-to-r from-purple-500 to-indigo-500 hover:from-purple-600 hover:to-indigo-600 text-white px-3 py-1.5 rounded-lg text-xs font-semibold shadow-sm hover:shadow-md transition-all duration-300 flex items-center gap-1 btn-hover-lift"
                              >
                                <i className="fas fa-download"></i> PDF
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile Card View */}
            <div className="md:hidden p-4 space-y-4">
              {loading ? (
                <div className="flex justify-center items-center py-12">
                  <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
                </div>
              ) : statements.length === 0 ? (
                <div className="text-center py-12">
                  <div className="text-gray-500">
                    <i className="fas fa-folder-open text-4xl mb-4 block"></i>
                    <h3 className="text-lg font-semibold mb-2">No Reports Found</h3>
                    <p className="mb-4 text-sm">You haven't created any stock reports yet.</p>
                    {hasPermission('liter_statement', 'create') && (
                      <button
                        onClick={() => {
                          resetForm();
                          setView('register');
                        }}
                        className="bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-2.5 rounded-lg font-semibold transition-colors text-sm"
                      >
                        <i className="fas fa-plus-circle mr-2"></i> Create Your First Report
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                paginatedStatements.map((stmt, index) => {
                  const totals = stmt.totals || {
                    opening: '0.000',
                    purchase: '0.000',
                    total: '0.000',
                    sales: '0.000',
                    closing: '0.000',
                    beer: '0.000'
                  };
                  const serialNumber = startIndex + index + 1;

                  return (
                    <div key={stmt.id} id={`statement-${stmt.id}`} className="bg-white rounded-lg shadow-md border border-gray-200 p-4 space-y-3">
                      <div className="flex justify-between items-start border-b pb-2">
                        <div>
                          <span className="text-xs text-gray-500">#{serialNumber}</span>
                          <h3 className="text-base font-bold text-indigo-700">{formatMonth(stmt.month, stmt.year)}</h3>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-sm">
                        <div className="bg-gray-50 p-2 rounded">
                          <div className="text-xs text-gray-500 mb-1">Opening Balance</div>
                          <div className="font-semibold">{totals.opening}</div>
                        </div>
                        <div className="bg-gray-50 p-2 rounded">
                          <div className="text-xs text-gray-500 mb-1">Purchase</div>
                          <div className="font-semibold">{totals.purchase}</div>
                        </div>
                        <div className="bg-blue-50 p-2 rounded">
                          <div className="text-xs text-blue-600 mb-1">Total</div>
                          <div className="font-bold text-blue-700">{totals.total}</div>
                        </div>
                        <div className="bg-gray-50 p-2 rounded">
                          <div className="text-xs text-gray-500 mb-1">Sales</div>
                          <div className="font-semibold">{totals.sales}</div>
                        </div>
                        <div className="bg-green-50 p-2 rounded">
                          <div className="text-xs text-green-600 mb-1">Closing Balance</div>
                          <div className="font-bold text-green-700">{totals.closing}</div>
                        </div>
                        <div className="bg-purple-50 p-2 rounded">
                          <div className="text-xs text-purple-600 mb-1">Beer Total</div>
                          <div className="font-bold text-purple-700">{totals.beer}</div>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2 pt-2 border-t">
                        {hasPermission('liter_statement', 'edit') && (
                          <button
                            onClick={() => loadStatement(stmt.id)}
                            className="flex-1 bg-gradient-to-r from-blue-500 to-cyan-500 hover:from-blue-600 hover:to-cyan-600 text-white px-3 py-2.5 rounded-lg text-xs font-semibold shadow-sm hover:shadow-md transition-all duration-300 flex items-center justify-center gap-1 btn-hover-lift"
                          >
                            <i className="fas fa-edit"></i> Edit
                          </button>
                        )}
                        {hasPermission('liter_statement', 'delete') && (
                          <button
                            onClick={() => deleteStatement(stmt.id)}
                            className="flex-1 bg-gradient-to-r from-red-500 to-pink-500 hover:from-red-600 hover:to-pink-600 text-white px-3 py-2.5 rounded-lg text-xs font-semibold shadow-sm hover:shadow-md transition-all duration-300 flex items-center justify-center gap-1 btn-hover-lift"
                          >
                            <i className="fas fa-trash"></i> Delete
                          </button>
                        )}
                        {hasPermission('liter_statement', 'view') && (
                          <button
                            onClick={() => downloadPDF(stmt.id)}
                            className="flex-1 bg-gradient-to-r from-purple-500 to-indigo-500 hover:from-purple-600 hover:to-indigo-600 text-white px-3 py-2.5 rounded-lg text-xs font-semibold shadow-sm hover:shadow-md transition-all duration-300 flex items-center justify-center gap-1 btn-hover-lift"
                          >
                            <i className="fas fa-download"></i> PDF
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
            
            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div className="flex flex-col sm:flex-row justify-center items-center gap-2 sm:gap-2 mt-4 sm:mt-6 p-3 sm:p-4 bg-gradient-to-r from-indigo-50 to-indigo-100 rounded-xl">
                <button
                  onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                  disabled={currentPage === 1}
                  className={`w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-lg border border-indigo-200 text-sm font-semibold flex items-center justify-center gap-2 transition-all min-h-[44px] sm:min-h-[auto] ${
                    currentPage === 1
                      ? 'bg-indigo-100 text-indigo-400 cursor-not-allowed'
                      : 'bg-white text-indigo-700 hover:bg-indigo-50 cursor-pointer'
                  }`}
                >
                  <i className="fas fa-chevron-left"></i> Previous
                </button>
                
                <div className="flex gap-1 items-center flex-wrap justify-center">
                  {Array.from({ length: totalPages }, (_, i) => i + 1).map(page => (
                    <button
                      key={page}
                      onClick={() => setCurrentPage(page)}
                      className={`px-3 py-2.5 sm:py-2 rounded-lg border border-indigo-200 text-sm min-w-[44px] sm:min-w-[40px] transition-all min-h-[44px] sm:min-h-[auto] ${
                        currentPage === page
                          ? 'bg-gradient-to-r from-indigo-600 to-indigo-800 text-white font-bold'
                          : 'bg-white text-indigo-700 hover:bg-indigo-50 font-semibold cursor-pointer'
                      }`}
                    >
                      {page}
                    </button>
                  ))}
                </div>
                
                <button
                  onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                  disabled={currentPage === totalPages}
                  className={`w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-lg border border-indigo-200 text-sm font-semibold flex items-center justify-center gap-2 transition-all min-h-[44px] sm:min-h-[auto] ${
                    currentPage === totalPages
                      ? 'bg-indigo-100 text-indigo-400 cursor-not-allowed'
                      : 'bg-white text-indigo-700 hover:bg-indigo-50 cursor-pointer'
                  }`}
                >
                  Next <i className="fas fa-chevron-right"></i>
                </button>
                
                <div className="w-full sm:w-auto text-center sm:text-left px-3 py-2 bg-white rounded-lg border border-indigo-200 text-sm text-indigo-700 font-semibold">
                  Page {currentPage} of {totalPages}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-2 sm:p-4 md:p-8 min-h-screen bg-gradient-to-br from-gray-50 to-gray-100">
      <div className="max-w-7xl mx-auto">
        {/* Control Panel */}
        <div className="bg-gradient-to-r from-indigo-600 to-indigo-800 text-white rounded-xl p-4 sm:p-6 mb-4 sm:mb-6 shadow-lg">
          <div className="flex flex-col gap-4">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-4">
              <h1 className="text-lg sm:text-xl font-bold flex items-center">
                <i className="fas fa-chart-bar mr-2"></i> Liter Statement
              </h1>
              {hasPermission('liter_statement', 'view') && (
                <button
                  onClick={() => downloadPDF()}
                  className="w-full sm:w-auto bg-white/20 hover:bg-white/30 px-4 py-2.5 rounded-xl transition-all duration-300 flex items-center justify-center gap-2 font-semibold shadow-sm hover:shadow-md text-sm sm:text-base"
                >
                  <i className="fas fa-file-pdf"></i> Download PDF
                </button>
              )}
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 sm:gap-2">
              <button
                onClick={() => {
                  setView('list');
                  resetForm();
                }}
                className="w-full sm:w-auto bg-white/20 hover:bg-white/30 px-4 py-2.5 rounded-xl transition-all duration-300 flex items-center justify-center gap-2 font-semibold shadow-sm hover:shadow-md text-sm sm:text-base"
              >
                <i className="fas fa-arrow-left"></i> Back to List
              </button>
              {(currentStatementId ? hasPermission('liter_statement', 'edit') : hasPermission('liter_statement', 'create')) && (
                <button
                  onClick={saveStatement}
                  disabled={loading}
                  className="w-full sm:w-auto bg-gradient-to-r from-green-500 to-emerald-600 hover:from-green-600 hover:to-emerald-700 px-6 py-2.5 rounded-xl transition-all duration-300 flex items-center justify-center gap-2 font-bold shadow-lg hover:shadow-xl disabled:opacity-50 btn-hover-lift text-sm sm:text-base"
                >
                  {loading ? (
                    <div className="inline-block animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                  ) : (
                    <i className="fas fa-save"></i>
                  )}
                  Save Record
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Report Sheet */}
        <div ref={sheetRef} className="bg-white rounded-xl shadow-xl p-3 sm:p-6 md:p-8 lg:p-10">
          {/* Header */}
          <div className="flex flex-col md:flex-row justify-between items-start gap-4 md:gap-4 border-b pb-4 border-gray-200 mb-4 sm:mb-6">
            <div className="w-full md:w-auto text-xs sm:text-sm text-gray-500 space-y-2">
              <div className="font-semibold flex flex-col sm:flex-row items-start sm:items-center gap-1 sm:gap-0">
                <span className="flex items-center">
                  <i className="fas fa-map-marker-alt mr-1"></i>
                  RANGE / ಶ್ರೇಣಿ:
                </span>
                <input
                  type="text"
                  value={formData.range}
                  onChange={(e) => setFormData({ ...formData, range: e.target.value })}
                  className="header-input ml-0 sm:ml-1 w-full sm:w-auto flex-1 sm:flex-none"
                  placeholder="Enter range"
                />
              </div>
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-1 sm:gap-0">
                <span className="flex items-center">
                  <i className="fas fa-store mr-1"></i>
                  SHOP NAME / ಅಂಗಡಿ:
                </span>
                <input
                  type="text"
                  value={formData.shop_name}
                  onChange={(e) => setFormData({ ...formData, shop_name: e.target.value })}
                  className="header-input ml-0 sm:ml-1 w-full sm:w-auto flex-1 sm:flex-none"
                  placeholder="Enter shop name"
                />
              </div>
            </div>
            <div className="text-center flex-1 w-full md:w-auto">
              <div className="text-center font-extrabold text-lg sm:text-xl md:text-2xl tracking-tight text-indigo-700 mb-1">
                MONTHLY LITER STATEMENT
              </div>
              <small className="block font-medium text-xs sm:text-sm text-gray-500 mt-1 flex flex-col sm:flex-row items-center justify-center gap-1">
                <span className="flex items-center">
                  <i className="fas fa-calendar-alt mr-1"></i>
                  MONTH:
                </span>
                <input
                  type="month"
                  value={formData.month}
                  onChange={(e) => setFormData({ ...formData, month: e.target.value })}
                  className="header-input text-xs sm:text-sm text-center ml-0 sm:ml-1 w-full sm:w-auto"
                  style={{ minWidth: '140px', maxWidth: '200px' }}
                />
              </small>
            </div>
            <div className="w-full md:w-auto text-right text-xs sm:text-sm text-gray-500 space-y-2">
              <div className="font-semibold flex flex-col sm:flex-row items-end sm:items-center justify-end gap-1 sm:gap-0">
                <span className="flex items-center justify-end">
                  <i className="fas fa-hashtag mr-1"></i>
                  SHOP CODE:
                </span>
                <input
                  type="text"
                  value={formData.code}
                  onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                  className="header-input text-right ml-0 sm:ml-1 w-full sm:w-auto flex-1 sm:flex-none"
                  placeholder="Enter shop code"
                />
              </div>
              <div className="flex items-center justify-end">
                <i className="fas fa-file mr-1"></i>
                PAGE: <span className="text-gray-900">1 of 1</span>
              </div>
            </div>
          </div>

          {/* Table */}
          <div className="overflow-x-auto mb-4 sm:mb-6 -mx-3 sm:mx-0">
            <div className="inline-block min-w-full align-middle">
              <table className="w-full border-collapse border border-gray-300 text-xs sm:text-sm">
                <thead>
                  <tr className="bg-gradient-to-r from-teal-50 to-indigo-50 text-gray-700">
                    <th className="row-label border border-gray-300 p-2 sm:p-3 text-left font-bold bg-gray-100 sticky left-0 z-10 min-w-[120px] sm:min-w-[150px]">Category</th>
                    <th className="border border-gray-300 p-2 sm:p-3 text-center min-w-[80px] sm:min-w-[100px]">
                      <i className="fas fa-wine-bottle mr-1"></i>BRANDY <span className="text-xs text-gray-500 block">ಬ್ರಾಂಡಿ</span>
                    </th>
                    <th className="border border-gray-300 p-2 sm:p-3 text-center min-w-[80px] sm:min-w-[100px]">
                      <i className="fas fa-glass-whiskey mr-1"></i>WHISKY <span className="text-xs text-gray-500 block">ವಿಸ್ಕಿ</span>
                    </th>
                    <th className="border border-gray-300 p-2 sm:p-3 text-center min-w-[80px] sm:min-w-[100px]">
                      <i className="fas fa-cocktail mr-1"></i>RUM <span className="text-xs text-gray-500 block">ರಾಮ್</span>
                    </th>
                    <th className="border border-gray-300 p-2 sm:p-3 text-center min-w-[90px] sm:min-w-[110px]">
                      <i className="fas fa-wine-glass-alt mr-1"></i>GIN/VODKA <span className="text-xs text-gray-500 block">ಜಿನ್/ವೋಡ್</span>
                    </th>
                    <th className="border border-gray-300 p-2 sm:p-3 text-center min-w-[70px] sm:min-w-[90px]">
                      <i className="fas fa-flask mr-1"></i>LAB <span className="text-xs text-gray-500 block">ಲ್ಯಾಬ್</span>
                    </th>
                    <th className="border border-gray-300 p-2 sm:p-3 text-center min-w-[80px] sm:min-w-[100px]">
                      <i className="fas fa-wine-glass mr-1"></i>WINE <span className="text-xs text-gray-500 block">ವೈನ್</span>
                    </th>
                    <th className="border border-gray-300 p-2 sm:p-3 text-center bg-purple-900 text-white font-bold min-w-[90px] sm:min-w-[110px]">
                      <i className="fas fa-calculator mr-1"></i> TOTAL <span className="text-xs opacity-75 block">ಒಟ್ಟು (ಎಲ್ಲಾ)</span>
                    </th>
                    <th className="border border-gray-300 p-2 sm:p-3 text-center bg-teal-800 text-white font-bold min-w-[80px] sm:min-w-[100px]">
                      <i className="fas fa-beer mr-1"></i> BEER <span className="text-xs opacity-75 block">ಬಿಯರ್</span>
                    </th>
                  </tr>
                </thead>
              <tbody>
                {/* Opening Balance Row */}
                <tr className="bg-yellow-50">
                  <th className="row-label border border-gray-300 p-2 sm:p-3 text-left font-bold bg-gray-100 sticky left-0 z-10">
                    <span className="text-xs sm:text-sm">OPENING BALANCE</span> <span className="text-xs text-gray-500 block font-normal">ಪ್ರಾರಂಭ ಶೇಷ</span>
                  </th>
                  {mainBrands.map(brand => (
                    <td key={brand} className="border border-gray-300 p-1.5 sm:p-2">
                      <div className="flex flex-col items-center justify-center gap-1.5 sm:gap-1">
                        <div className="flex gap-1 sm:gap-1 w-full justify-center">
                          <button
                            onClick={() => openCalculationModal('Open', brand, `input-Open-${brand}`)}
                            className="calc-btn text-[10px] sm:text-xs px-2 sm:px-3 py-1.5 sm:py-1.5 min-h-[36px] sm:min-h-[32px]"
                          >
                            Calc
                          </button>
                          <button
                            onClick={() => showDirectInput(`input-Open-${brand}`, brand, 'Open')}
                            className="direct-btn text-[10px] sm:text-xs px-2 sm:px-3 py-1.5 sm:py-1.5 min-h-[36px] sm:min-h-[32px]"
                          >
                            Direct
                          </button>
                        </div>
                        <input
                          type="number"
                          id={`input-Open-${brand}`}
                          className="data-input text-xs sm:text-sm"
                          step="0.001"
                          min="0"
                          style={{ 
                            display: 'none',
                            backgroundColor: (openingBalanceAutoFilled && !currentStatementId) ? '#f0f9ff' : 'white',
                            cursor: (openingBalanceAutoFilled && !currentStatementId) ? 'not-allowed' : 'text'
                          }}
                          value={formData.categories[brand]?.opening || ''}
                          onChange={(e) => handleInputChange(brand, 'opening', e.target.value)}
                          placeholder="0"
                          readOnly={openingBalanceAutoFilled && !currentStatementId}
                          title={openingBalanceAutoFilled && !currentStatementId ? 'Auto-filled from previous month (read-only)' : ''}
                        />
                      </div>
                    </td>
                  ))}
                  <td className="border border-gray-300 p-2 sm:p-3 text-center bg-purple-100 font-bold text-purple-900 text-xs sm:text-sm">
                    {getTotal('opening').toFixed(3)}
                  </td>
                  <td className="border border-gray-300 p-1.5 sm:p-2 bg-teal-50">
                    <div className="flex flex-col items-center justify-center gap-1.5 sm:gap-1">
                      <div className="flex gap-1 sm:gap-1 w-full justify-center">
                        <button
                          onClick={() => openCalculationModal('Open', 'Beer', 'input-Open-Beer')}
                          className="calc-btn text-[10px] sm:text-xs px-2 sm:px-3 py-1.5 sm:py-1.5 min-h-[36px] sm:min-h-[32px]"
                        >
                          Calc
                        </button>
                        <button
                          onClick={() => showDirectInput('input-Open-Beer', 'Beer', 'Open')}
                          className="direct-btn text-[10px] sm:text-xs px-2 sm:px-3 py-1.5 sm:py-1.5 min-h-[36px] sm:min-h-[32px]"
                        >
                          Direct
                        </button>
                      </div>
                      <input
                        type="number"
                        id="input-Open-Beer"
                        className="data-input text-xs sm:text-sm"
                        step="0.001"
                        min="0"
                        style={{ 
                          display: 'none',
                          backgroundColor: (openingBalanceAutoFilled && !currentStatementId) ? '#f0f9ff' : 'white',
                          cursor: (openingBalanceAutoFilled && !currentStatementId) ? 'not-allowed' : 'text'
                        }}
                        value={formData.categories.Beer?.opening || ''}
                        onChange={(e) => handleInputChange('Beer', 'opening', e.target.value)}
                        placeholder="0"
                        readOnly={openingBalanceAutoFilled && !currentStatementId}
                        title={openingBalanceAutoFilled && !currentStatementId ? 'Auto-filled from previous month (read-only)' : ''}
                      />
                    </div>
                  </td>
                </tr>

                {/* Purchase Row */}
                <tr className="bg-yellow-50">
                  <th className="row-label border border-gray-300 p-2 sm:p-3 text-left font-bold bg-gray-100 sticky left-0 z-10">
                    <span className="text-xs sm:text-sm">PURCHASE</span> <span className="text-xs text-gray-500 block font-normal">ಖರೀದಿ</span>
                  </th>
                  {mainBrands.map(brand => (
                    <td key={brand} className="border border-gray-300 p-1.5 sm:p-2">
                      <div className="flex flex-col items-center justify-center gap-1.5 sm:gap-1">
                        <div className="flex gap-1 sm:gap-1 w-full justify-center">
                          <button
                            onClick={() => openCalculationModal('Purchase', brand, `input-Purchase-${brand}`)}
                            className="calc-btn text-[10px] sm:text-xs px-2 sm:px-3 py-1.5 sm:py-1.5 min-h-[36px] sm:min-h-[32px]"
                          >
                            Calc
                          </button>
                          <button
                            onClick={() => showDirectInput(`input-Purchase-${brand}`, brand, 'Purchase')}
                            className="direct-btn text-[10px] sm:text-xs px-2 sm:px-3 py-1.5 sm:py-1.5 min-h-[36px] sm:min-h-[32px]"
                          >
                            Direct
                          </button>
                        </div>
                        <input
                          type="number"
                          id={`input-Purchase-${brand}`}
                          className="data-input text-xs sm:text-sm"
                          step="0.001"
                          min="0"
                          style={{ display: 'none' }}
                          value={formData.categories[brand]?.purchase || ''}
                          onChange={(e) => handleInputChange(brand, 'purchase', e.target.value)}
                          placeholder="0"
                        />
                      </div>
                    </td>
                  ))}
                  <td className="border border-gray-300 p-2 sm:p-3 text-center bg-purple-100 font-bold text-purple-900 text-xs sm:text-sm">
                    {getTotal('purchase').toFixed(3)}
                  </td>
                  <td className="border border-gray-300 p-1.5 sm:p-2 bg-teal-50">
                    <div className="flex flex-col items-center justify-center gap-1.5 sm:gap-1">
                      <div className="flex gap-1 sm:gap-1 w-full justify-center">
                        <button
                          onClick={() => openCalculationModal('Purchase', 'Beer', 'input-Purchase-Beer')}
                          className="calc-btn text-[10px] sm:text-xs px-2 sm:px-3 py-1.5 sm:py-1.5 min-h-[36px] sm:min-h-[32px]"
                        >
                          Calc
                        </button>
                        <button
                          onClick={() => showDirectInput('input-Purchase-Beer', 'Beer', 'Purchase')}
                          className="direct-btn text-[10px] sm:text-xs px-2 sm:px-3 py-1.5 sm:py-1.5 min-h-[36px] sm:min-h-[32px]"
                        >
                          Direct
                        </button>
                      </div>
                      <input
                        type="number"
                        id="input-Purchase-Beer"
                        className="data-input text-xs sm:text-sm"
                        step="0.001"
                        min="0"
                        style={{ display: 'none' }}
                        value={formData.categories.Beer?.purchase || ''}
                        onChange={(e) => handleInputChange('Beer', 'purchase', e.target.value)}
                        placeholder="0"
                      />
                    </div>
                  </td>
                </tr>

                {/* Total Stock Row */}
                <tr className="bg-cyan-50">
                  <th className="row-label border border-gray-300 p-2 sm:p-3 text-left font-bold bg-gray-100 sticky left-0 z-10">
                    <span className="text-xs sm:text-sm">TOTAL STOCK</span> <span className="text-xs text-gray-500 block font-normal">ಒಟ್ಟು ಲಭ್ಯತೆ</span>
                  </th>
                  {mainBrands.map(brand => (
                    <td key={brand} className="border border-gray-300 p-2 sm:p-3 text-center bg-gray-100 font-bold text-xs sm:text-sm">
                      {getTotalStock(brand).toFixed(3)}
                    </td>
                  ))}
                  <td className="border border-gray-300 p-2 sm:p-3 text-center bg-purple-100 font-bold text-purple-900 text-xs sm:text-sm">
                    {(getTotal('opening') + getTotal('purchase')).toFixed(3)}
                  </td>
                  <td className="border border-gray-300 p-2 sm:p-3 text-center bg-teal-100 font-bold text-teal-800 text-xs sm:text-sm">
                    {getBeerTotalStock().toFixed(3)}
                  </td>
                </tr>

                {/* Sales Row */}
                <tr className="bg-pink-50">
                  <th className="row-label border border-gray-300 p-2 sm:p-3 text-left font-bold bg-gray-100 sticky left-0 z-10">
                    <span className="text-xs sm:text-sm">SALES</span> <span className="text-xs text-gray-500 block font-normal">ಮಾರಾಟ</span>
                  </th>
                  {mainBrands.map(brand => (
                    <td key={brand} className="border border-gray-300 p-1.5 sm:p-2">
                      <div className="flex flex-col items-center justify-center gap-1.5 sm:gap-1">
                        <div className="flex gap-1 sm:gap-1 w-full justify-center">
                          <button
                            onClick={() => openCalculationModal('Sales', brand, `input-Sales-${brand}`)}
                            className="calc-btn text-[10px] sm:text-xs px-2 sm:px-3 py-1.5 sm:py-1.5 min-h-[36px] sm:min-h-[32px]"
                          >
                            Calc
                          </button>
                          <button
                            onClick={() => showDirectInput(`input-Sales-${brand}`, brand, 'Sales')}
                            className="direct-btn text-[10px] sm:text-xs px-2 sm:px-3 py-1.5 sm:py-1.5 min-h-[36px] sm:min-h-[32px]"
                          >
                            Direct
                          </button>
                        </div>
                        <input
                          type="number"
                          id={`input-Sales-${brand}`}
                          className="data-input text-xs sm:text-sm"
                          step="0.001"
                          min="0"
                          style={{ display: 'none' }}
                          value={formData.categories[brand]?.sales || ''}
                          onChange={(e) => handleInputChange(brand, 'sales', e.target.value)}
                          placeholder="0"
                        />
                      </div>
                    </td>
                  ))}
                  <td className="border border-gray-300 p-2 sm:p-3 text-center bg-purple-100 font-bold text-purple-900 text-xs sm:text-sm">
                    {getTotal('sales').toFixed(3)}
                  </td>
                  <td className="border border-gray-300 p-1.5 sm:p-2 bg-teal-50">
                    <div className="flex flex-col items-center justify-center gap-1.5 sm:gap-1">
                      <div className="flex gap-1 sm:gap-1 w-full justify-center">
                        <button
                          onClick={() => openCalculationModal('Sales', 'Beer', 'input-Sales-Beer')}
                          className="calc-btn text-[10px] sm:text-xs px-2 sm:px-3 py-1.5 sm:py-1.5 min-h-[36px] sm:min-h-[32px]"
                        >
                          Calc
                        </button>
                        <button
                          onClick={() => showDirectInput('input-Sales-Beer', 'Beer', 'Sales')}
                          className="direct-btn text-[10px] sm:text-xs px-2 sm:px-3 py-1.5 sm:py-1.5 min-h-[36px] sm:min-h-[32px]"
                        >
                          Direct
                        </button>
                      </div>
                      <input
                        type="number"
                        id="input-Sales-Beer"
                        className="data-input text-xs sm:text-sm"
                        step="0.001"
                        min="0"
                        style={{ display: 'none' }}
                        value={formData.categories.Beer?.sales || ''}
                        onChange={(e) => handleInputChange('Beer', 'sales', e.target.value)}
                        placeholder="0"
                      />
                    </div>
                  </td>
                </tr>

                {/* Closing Balance Row */}
                <tr className="bg-teal-50">
                  <th className="row-label border border-gray-300 p-2 sm:p-3 text-left font-bold bg-gray-100 sticky left-0 z-10">
                    <span className="text-xs sm:text-sm">CLOSING BALANCE</span> <span className="text-xs text-gray-500 block font-normal">ಅಂತಿಮ ಶೇಷ</span>
                  </th>
                  {mainBrands.map(brand => {
                    const closing = getClosingBalance(brand);
                    return (
                      <td
                        key={brand}
                        className={`border border-gray-300 p-2 sm:p-3 text-center font-bold text-xs sm:text-sm ${
                          closing < 0 ? 'bg-red-100 text-red-600' : 'bg-gray-100'
                        }`}
                      >
                        {closing.toFixed(3)}
                      </td>
                    );
                  })}
                  <td className={`border border-gray-300 p-2 sm:p-3 text-center bg-purple-100 font-bold text-purple-900 text-xs sm:text-sm ${
                    (getTotal('opening') + getTotal('purchase') - getTotal('sales')) < 0 ? 'text-red-600' : ''
                  }`}>
                    {(getTotal('opening') + getTotal('purchase') - getTotal('sales')).toFixed(3)}
                  </td>
                  <td className={`border border-gray-300 p-2 sm:p-3 text-center bg-teal-100 font-bold text-teal-800 text-xs sm:text-sm ${
                    getBeerClosing() < 0 ? 'bg-red-100 text-red-600' : ''
                  }`}>
                    {getBeerClosing().toFixed(3)}
                  </td>
                </tr>
              </tbody>
            </table>
            </div>
          </div>

          {/* Footer */}
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 sm:gap-0 pt-4 border-t border-gray-200 text-xs sm:text-sm text-gray-500">
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-0">
              <span className="flex items-center">
                <i className="fas fa-user-edit mr-1"></i>
                Prepared by:
              </span>
              <span className="border-b border-gray-400 font-semibold text-gray-800 px-2 sm:px-4 ml-0 sm:ml-2 w-full sm:w-auto text-center sm:text-left">____________________</span>
            </div>
            <div className="flex items-center text-gray-400 text-xs sm:text-sm">
              <i className="fas fa-copyright mr-1"></i>
              <span className="hidden sm:inline">Enhanced Stock Register Pro • Workafella Infantry Road, Bengaluru</span>
              <span className="sm:hidden">Stock Register Pro</span>
            </div>
          </div>
        </div>
      </div>

      {/* Calculation Modal */}
      {modalOpen && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-2 sm:p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-4xl w-full max-h-[95vh] sm:max-h-[90vh] flex flex-col m-2 sm:m-0">
            <div className="bg-gradient-to-r from-indigo-600 to-indigo-800 text-white p-3 sm:p-4 rounded-t-xl">
              <h2 className="text-base sm:text-lg font-bold flex items-center">
                <i className="fas fa-calculator mr-2"></i> Calculate {modalData.row} {modalData.brand}
              </h2>
            </div>
            <div className="flex-1 overflow-auto p-3 sm:p-4">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse border border-gray-300 text-xs sm:text-sm">
                  <thead className="bg-gray-100 sticky top-0">
                    <tr>
                      <th className="border border-gray-300 p-2 text-left">SL NO</th>
                      <th className="border border-gray-300 p-2 text-left">Total Bottles</th>
                      <th className="border border-gray-300 p-2 text-left">ML</th>
                      <th className="border border-gray-300 p-2 text-right">Liter</th>
                    </tr>
                  </thead>
                  <tbody>
                    {calculationRows.map((row, index) => (
                      <tr key={index} className="border-b">
                        <td className="p-2 text-center font-medium">{index + 1}</td>
                        <td className="p-2">
                          <input
                            type="number"
                            className="w-full p-2 sm:p-1 border rounded text-sm min-h-[44px] sm:min-h-[auto]"
                            min="0"
                            value={row.bottles}
                            onChange={(e) => updateCalculationRow(index, 'bottles', e.target.value)}
                            placeholder="0"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            className="w-full p-2 sm:p-1 border rounded text-sm min-h-[44px] sm:min-h-[auto]"
                            min="0"
                            value={row.ml}
                            onChange={(e) => updateCalculationRow(index, 'ml', e.target.value)}
                            placeholder="750"
                          />
                        </td>
                        <td className="p-2 text-right font-medium">{row.liter.toFixed(3)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <button
                onClick={addCalculationRow}
                className="mt-3 sm:mt-2 w-full sm:w-auto px-4 py-2.5 sm:py-2 bg-gray-200 hover:bg-gray-300 rounded text-sm flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[auto]"
              >
                <i className="fas fa-plus mr-1"></i> Add Row
              </button>
              <div className="mt-4 p-3 sm:p-2 bg-blue-50 border rounded text-right font-bold flex flex-col sm:flex-row justify-between items-center gap-2 sm:gap-0">
                <span className="text-blue-700 flex items-center justify-center sm:justify-start">
                  <i className="fas fa-calculator mr-1"></i> Total Liter:
                </span>
                <span className="text-blue-700 text-base sm:text-lg">
                  {calculationRows.reduce((sum, row) => sum + (parseFloat(row.liter) || 0), 0).toFixed(3)}
                </span>
              </div>
            </div>
            <div className="p-3 sm:p-4 border-t bg-gray-50 flex flex-col sm:flex-row justify-end gap-2 rounded-b-xl">
              <button
                onClick={applyCalculation}
                className="w-full sm:w-auto bg-gradient-to-r from-green-500 to-emerald-600 hover:from-green-600 hover:to-emerald-700 text-white px-6 py-2.5 rounded-xl font-bold shadow-lg hover:shadow-xl transition-all duration-300 flex items-center justify-center gap-2 btn-hover-lift text-sm sm:text-base min-h-[44px] sm:min-h-[auto]"
              >
                <i className="fas fa-check"></i> OK
              </button>
              <button
                onClick={closeModal}
                className="w-full sm:w-auto bg-gradient-to-r from-gray-300 to-gray-400 hover:from-gray-400 hover:to-gray-500 text-gray-800 px-6 py-2.5 rounded-xl font-bold shadow-sm hover:shadow-md transition-all duration-300 flex items-center justify-center gap-2 btn-hover-lift text-sm sm:text-base min-h-[44px] sm:min-h-[auto]"
              >
                <i className="fas fa-times"></i> Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default LiterStatementPage;
