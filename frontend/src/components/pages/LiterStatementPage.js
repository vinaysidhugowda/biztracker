import React, { useState, useEffect, useRef } from 'react';
import api from '../../utils/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useConfirm } from '../../context/ConfirmContext';
import Pagination from '../common/Pagination';
import Card from '../common/Card';
import Button from '../common/Button';
import PageHeader from '../common/PageHeader';
import EmptyState from '../common/EmptyState';
import { LoadingState } from '../common/Spinner';
import { Table, THead, Th, Tr, Td } from '../common/Table';
// Import html2pdf dynamically to avoid SSR issues
let html2pdf;
if (typeof window !== 'undefined') {
  html2pdf = require('html2pdf.js');
}

const LiterStatementPage = ({ navigationParams, onNavigationComplete, onViewChange }) => {
  const { user, hasPermission } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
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
  const categoryLabels = { Brandy: 'Brandy', Whisky: 'Whisky', Rum: 'Rum', GinVodka: 'Gin/Vodka', LAB: 'LAB', Wine: 'Wine', Beer: 'Beer' };
  const sheetRef = useRef(null);
  const [openingBalanceAutoFilled, setOpeningBalanceAutoFilled] = useState(false);
  // Tracks which Opening/Purchase/Sales fields have been switched from the
  // Calc/Direct button pair to the raw input, keyed by `${row}-${category}`.
  // Shared by the desktop table and the mobile card view so an entry made in
  // one stays visible and in sync in the other (e.g. across a rotation).
  const [revealedInputs, setRevealedInputs] = useState({});
  const rowFieldMap = { Open: 'opening', Purchase: 'purchase', Sales: 'sales' };
  const isRevealed = (row, category) => !!revealedInputs[`${row}-${category}`];
  const revealInput = (row, category, focusId) => {
    setRevealedInputs(prev => ({ ...prev, [`${row}-${category}`]: true }));
    if (focusId) {
      requestAnimationFrame(() => document.getElementById(focusId)?.focus());
    }
  };

  // Renders either the Calc/Direct button pair or the revealed number input
  // for one (row, category) cell. Shared by the desktop table and the mobile
  // card view - `viewSuffix` keeps their DOM ids distinct (e.g. `-mobile`)
  // since both renderings can exist in the DOM at once (CSS just hides one).
  const renderEntryCell = (row, category, viewSuffix = '') => {
    const inputId = `input-${row}-${category}${viewSuffix}`;
    const isOpenAutoReadonly = row === 'Open' && openingBalanceAutoFilled && !currentStatementId;
    if (!isRevealed(row, category)) {
      return (
        <div className="flex gap-1 w-full justify-center">
          <button
            type="button"
            onClick={() => openCalculationModal(row, category, inputId)}
            className="calc-btn text-[10px] sm:text-xs px-2 sm:px-3 py-1.5"
          >
            Calc
          </button>
          <button
            type="button"
            onClick={() => revealInput(row, category, inputId)}
            className="direct-btn text-[10px] sm:text-xs px-2 sm:px-3 py-1.5"
          >
            Direct
          </button>
        </div>
      );
    }
    return (
      <input
        type="number"
        id={inputId}
        className={`data-input text-xs sm:text-sm w-full ${isOpenAutoReadonly ? '!bg-blue-50 dark:!bg-blue-500/10 !cursor-not-allowed' : ''}`}
        step="0.001"
        min="0"
        value={formData.categories[category]?.[rowFieldMap[row]] || ''}
        onChange={(e) => handleInputChange(category, rowFieldMap[row], e.target.value)}
        placeholder="0"
        readOnly={isOpenAutoReadonly}
        title={isOpenAutoReadonly ? 'Auto-filled from previous month (read-only)' : ''}
      />
    );
  };

  // Load statements list
  useEffect(() => {
    if (view === 'list') {
      loadStatements();
      setCurrentPage(1); // Reset to first page when switching to list view
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  // Handle navigation parameters from dashboard
  useEffect(() => {
    if (navigationParams && view === 'list') {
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, currentStatementId, user]);

  // Auto-fill opening balance from previous month when month is selected
  useEffect(() => {
    const fetchPreviousClosingBalance = async () => {
      // Only fetch if creating new statement (not editing) and month is selected
      if (view === 'register' && !currentStatementId && formData.month) {
        try {
          const [year, month] = formData.month.split('-');
          
          const response = await api.get(
            `/liter-statements/previous-closing/${month}/${year}`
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

            // Reveal the opening-balance input (instead of Calc/Direct) for
            // every category that got a prefilled value.
            setRevealedInputs(prev => {
              const next = { ...prev };
              Object.keys(closingBalances).forEach(category => {
                if (closingBalances[category] > 0) {
                  next[`Open-${category}`] = true;
                }
              });
              return next;
            });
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formData.month, view, currentStatementId]);

  const loadStatements = async () => {
    try {
      setLoading(true);
      const response = await api.get('/liter-statements');
      setStatements(response.data.statements || []);
    } catch (error) {
      console.error('Error loading statements:', error);
      setStatements([]);
      if (error.response) {
        if (error.response.status === 401) {
          toast.error('Your session has expired. Please log in again.');
        } else if (error.response.status === 403) {
          toast.error('You do not have permission to view liter statements.');
        } else if (error.response.data && error.response.data.error) {
          toast.error(`Error: ${error.response.data.error}`);
        } else {
          toast.error('Failed to load liter statements. Please try again.');
        }
      } else if (error.request) {
        toast.error('Network error: Could not connect to server. Please check your connection and try again.');
      } else {
        toast.error('Failed to load liter statements. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const loadStatement = async (id) => {
    try {
      setLoading(true);
      const response = await api.get(`/liter-statements/${id}`);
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

      // Reveal inputs (instead of Calc/Direct) for every field that has a value
      const revealMap = {};
      Object.keys(categories).forEach(category => {
        ['opening', 'purchase', 'sales'].forEach(field => {
          const value = categories[category][field];
          if (value && parseFloat(value) > 0) {
            const row = field === 'opening' ? 'Open' : field === 'purchase' ? 'Purchase' : 'Sales';
            revealMap[`${row}-${category}`] = true;
          }
        });
      });
      setRevealedInputs(revealMap);
    } catch (error) {
      console.error('Error loading statement:', error);
      toast.error('Failed to load statement');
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
    setRevealedInputs({});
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

  const getBeerTotalStock = () => {
    return getValue(beerBrand, 'opening') + getValue(beerBrand, 'purchase');
  };

  const getBeerClosing = () => {
    return getBeerTotalStock() - getValue(beerBrand, 'sales');
  };

  const saveStatement = async () => {
    try {
      if (!formData.month) {
        toast.error('Please select a month');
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
        await api.put(`/liter-statements/${currentStatementId}`, payload);
        toast.success('Statement updated successfully!');
      } else {
        await api.post('/liter-statements', payload);
        toast.success('Statement saved successfully!');
      }

      setView('list');
      loadStatements();
    } catch (error) {
      console.error('Error saving statement:', error);
      toast.error(error.response?.data?.error || 'Failed to save statement');
    } finally {
      setLoading(false);
    }
  };

  const deleteStatement = async (id) => {
    const confirmed = await confirm({
      title: 'Delete this statement?',
      message: 'This action cannot be undone.',
      confirmLabel: 'Delete',
      variant: 'danger'
    });
    if (!confirmed) return;

    try {
      await api.delete(`/liter-statements/${id}`);
      loadStatements();
      toast.success('Statement deleted successfully!');
    } catch (error) {
      console.error('Error deleting statement:', error);
      toast.error('Failed to delete statement');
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
        toast.error('Report element not found');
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
        toast.error('PDF generation is not available');
      }
    } catch (error) {
      console.error('Error generating PDF:', error);
      toast.error('Failed to generate PDF');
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

  const removeCalculationRow = (index) => {
    if (calculationRows.length > 1) {
      setCalculationRows(prev => prev.filter((_, i) => i !== index));
    } else {
      setCalculationRows([{ bottles: '', ml: '', liter: 0 }]);
    }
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
    const category = modalData.brand === 'Beer' ? 'Beer' : (mainBrands.find(b => b === modalData.brand) || 'Brandy');
    const field = rowFieldMap[modalData.row] || 'sales';
    handleInputChange(category, field, total.toFixed(3));
    revealInput(modalData.row, category, modalData.target);
    closeModal();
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
      <div className="max-w-7xl mx-auto px-2 sm:px-3">
        <PageHeader
          icon="fa-file-alt"
          title="My Liter Statement Reports"
          subtitle="Monthly stock register summaries by category"
          actions={hasPermission('liter_statement', 'create') && (
            <Button
              variant="success"
              icon="fa-plus-circle"
              onClick={() => {
                resetForm();
                setView('register');
              }}
            >
              Create New Report
            </Button>
          )}
        />

        <Card padding="none" className="overflow-hidden">
          {loading ? (
            <LoadingState label="Loading reports..." />
          ) : statements.length === 0 ? (
            <EmptyState
              icon="fa-folder-open"
              title="No Reports Found"
              description="You haven't created any stock reports yet."
              action={hasPermission('liter_statement', 'create') && (
                <Button
                  icon="fa-plus-circle"
                  onClick={() => {
                    resetForm();
                    setView('register');
                  }}
                >
                  Create Your First Report
                </Button>
              )}
            />
          ) : (
            <>
              {/* Desktop Table View */}
              <div className="hidden md:block p-4 sm:p-6">
                <Table>
                  <THead>
                    <tr>
                      <Th>Sl No</Th>
                      <Th>Month</Th>
                      <Th>Opening Balance</Th>
                      <Th>Purchase</Th>
                      <Th>Total</Th>
                      <Th>Sales</Th>
                      <Th>Closing Balance</Th>
                      <Th>Beer Total</Th>
                      <Th>Action</Th>
                    </tr>
                  </THead>
                  <tbody>
                    {paginatedStatements.map((stmt, index) => {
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
                        <Tr key={stmt.id} id={`statement-${stmt.id}`}>
                          <Td>{serialNumber}</Td>
                          <Td className="font-medium">{formatMonth(stmt.month, stmt.year)}</Td>
                          <Td>{totals.opening}</Td>
                          <Td>{totals.purchase}</Td>
                          <Td className="font-bold text-gray-800 dark:text-slate-100">{totals.total}</Td>
                          <Td>{totals.sales}</Td>
                          <Td className="font-bold text-gray-800 dark:text-slate-100">{totals.closing}</Td>
                          <Td className="font-bold text-gray-800 dark:text-slate-100">{totals.beer}</Td>
                          <Td>
                            <div className="flex flex-wrap gap-1.5">
                              {hasPermission('liter_statement', 'edit') && (
                                <Button size="sm" variant="info" icon="fa-edit" onClick={() => loadStatement(stmt.id)}>Edit</Button>
                              )}
                              {hasPermission('liter_statement', 'delete') && (
                                <Button size="sm" variant="danger" icon="fa-trash" onClick={() => deleteStatement(stmt.id)}>Delete</Button>
                              )}
                              {hasPermission('liter_statement', 'view') && (
                                <Button size="sm" variant="purple" icon="fa-download" onClick={() => downloadPDF(stmt.id)}>PDF</Button>
                              )}
                            </div>
                          </Td>
                        </Tr>
                      );
                    })}
                  </tbody>
                </Table>
              </div>

              {/* Mobile Card View */}
              <div className="md:hidden divide-y divide-gray-100">
                {paginatedStatements.map((stmt, index) => {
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
                    <div key={stmt.id} id={`statement-${stmt.id}`} className="p-4 space-y-3">
                      <div>
                        <span className="text-xs text-gray-400 dark:text-slate-500">#{serialNumber}</span>
                        <h3 className="text-base font-bold text-primary-dark">{formatMonth(stmt.month, stmt.year)}</h3>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-sm">
                        <div className="bg-gray-50 dark:bg-slate-700/50 p-2 rounded">
                          <div className="text-xs text-gray-500 dark:text-slate-400 mb-1">Opening Balance</div>
                          <div className="font-semibold">{totals.opening}</div>
                        </div>
                        <div className="bg-gray-50 dark:bg-slate-700/50 p-2 rounded">
                          <div className="text-xs text-gray-500 dark:text-slate-400 mb-1">Purchase</div>
                          <div className="font-semibold">{totals.purchase}</div>
                        </div>
                        <div className="bg-blue-50 p-2 rounded">
                          <div className="text-xs text-blue-600 mb-1">Total</div>
                          <div className="font-bold text-blue-700">{totals.total}</div>
                        </div>
                        <div className="bg-gray-50 dark:bg-slate-700/50 p-2 rounded">
                          <div className="text-xs text-gray-500 dark:text-slate-400 mb-1">Sales</div>
                          <div className="font-semibold">{totals.sales}</div>
                        </div>
                        <div className="bg-green-50 dark:bg-emerald-500/10 p-2 rounded">
                          <div className="text-xs text-green-600 dark:text-emerald-400 mb-1">Closing Balance</div>
                          <div className="font-bold text-green-700 dark:text-emerald-400">{totals.closing}</div>
                        </div>
                        <div className="bg-purple-50 dark:bg-purple-500/10 p-2 rounded">
                          <div className="text-xs text-purple-600 mb-1">Beer Total</div>
                          <div className="font-bold text-purple-700">{totals.beer}</div>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2 pt-2 border-t border-gray-100 dark:border-slate-700/60">
                        {hasPermission('liter_statement', 'edit') && (
                          <Button size="sm" variant="info" icon="fa-edit" onClick={() => loadStatement(stmt.id)} className="flex-1">Edit</Button>
                        )}
                        {hasPermission('liter_statement', 'delete') && (
                          <Button size="sm" variant="danger" icon="fa-trash" onClick={() => deleteStatement(stmt.id)} className="flex-1">Delete</Button>
                        )}
                        {hasPermission('liter_statement', 'view') && (
                          <Button size="sm" variant="purple" icon="fa-download" onClick={() => downloadPDF(stmt.id)} className="flex-1">PDF</Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Pagination Controls */}
              {totalPages > 1 && (
                <div className="mt-1 pt-4 pb-4 sm:pb-6 border-t border-gray-100 dark:border-slate-700/60 flex flex-col items-center gap-2">
                  <Pagination currentPage={currentPage} totalPages={totalPages} onPageChange={setCurrentPage} />
                  <span className="text-xs font-semibold text-gray-500 dark:text-slate-400">Page {currentPage} of {totalPages}</span>
                </div>
              )}
            </>
          )}
        </Card>
      </div>
    );
  }

  return (
    <div className="p-2 sm:p-4 md:p-8 min-h-dvh-screen bg-gradient-to-tr from-indigo-50/70 via-blue-50/50 to-purple-50/60">
      <div className="max-w-7xl mx-auto">
        {/* Control Panel */}
        <div className="bg-gradient-to-r from-primary via-primary-dark to-indigo-600 text-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 mb-4 sm:mb-6 shadow-xl shadow-primary/20 relative overflow-hidden">
          <div className="absolute top-0 right-0 w-64 h-64 bg-white dark:bg-slate-800/10 rounded-full blur-3xl -mr-32 -mt-32 pointer-events-none"></div>
          <div className="flex flex-col gap-4 relative z-10">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-4">
              <h1 className="text-lg sm:text-xl md:text-2xl font-bold flex items-center gap-3">
                <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                  <i className="fas fa-chart-bar"></i>
                </span>
                Liter Statement
              </h1>
              {hasPermission('liter_statement', 'view') && (
                <button
                  onClick={() => downloadPDF()}
                  className="w-full sm:w-auto bg-white/15 hover:bg-white/25 border border-white/20 px-4 py-2.5 rounded-xl transition-all duration-300 flex items-center justify-center gap-2 font-semibold shadow-sm hover:shadow-md hover:-translate-y-0.5 text-sm sm:text-base"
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
                className="w-full sm:w-auto bg-white/15 hover:bg-white/25 border border-white/20 px-4 py-2.5 rounded-xl transition-all duration-300 flex items-center justify-center gap-2 font-semibold shadow-sm hover:shadow-md hover:-translate-y-0.5 text-sm sm:text-base"
              >
                <i className="fas fa-arrow-left"></i> Back to List
              </button>
              {(currentStatementId ? hasPermission('liter_statement', 'edit') : hasPermission('liter_statement', 'create')) && (
                <Button variant="success" fullWidth className="sm:w-auto" loading={loading} icon="fa-save" onClick={saveStatement}>
                  Save Record
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* Report Sheet */}
        <div ref={sheetRef} className="bg-white dark:bg-slate-800 rounded-2xl sm:rounded-3xl shadow-xl border border-slate-100 p-3 sm:p-6 md:p-8 lg:p-10">
          {/* Header */}
          <div className="flex flex-col md:flex-row justify-between items-start gap-4 md:gap-4 border-b pb-4 border-gray-200 dark:border-slate-700 mb-4 sm:mb-6">
            <div className="w-full md:w-auto text-xs sm:text-sm text-gray-500 dark:text-slate-400 space-y-2">
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-1 sm:gap-0 font-semibold">
                <span className="flex items-center sm:w-40 shrink-0">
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
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-1 sm:gap-0 font-semibold">
                <span className="flex items-center sm:w-40 shrink-0">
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
              <div className="text-center font-extrabold text-lg sm:text-xl md:text-2xl tracking-tight text-primary-dark mb-1">
                MONTHLY LITER STATEMENT
              </div>
              <small className="block font-medium text-xs sm:text-sm text-gray-500 dark:text-slate-400 mt-1 flex flex-col sm:flex-row items-center justify-center gap-1">
                <span className="flex items-center">
                  <i className="fas fa-calendar-alt mr-1"></i>
                  MONTH:
                </span>
                <input
                  type="month"
                  value={formData.month}
                  onChange={(e) => setFormData({ ...formData, month: e.target.value })}
                  className="header-input text-xs sm:text-sm text-center ml-0 sm:ml-1 w-full sm:w-auto min-w-[110px] max-w-[160px] sm:min-w-[140px] sm:max-w-[200px]"
                />
              </small>
            </div>
            <div className="w-full md:w-auto text-right text-xs sm:text-sm text-gray-500 dark:text-slate-400 space-y-2">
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
                PAGE: <span className="text-gray-900 dark:text-slate-100">1 of 1</span>
              </div>
            </div>
          </div>

          {/* Table - desktop/tablet only, see the mobile card view below */}
          <div className="hidden md:block overflow-x-auto mb-4 sm:mb-6 -mx-3 sm:mx-0">
            <div className="inline-block min-w-full align-middle rounded-xl overflow-hidden border border-slate-200 shadow-sm">
              <table className="statement-table w-full border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="bg-gradient-to-r from-slate-50 to-primary/5 text-slate-700">
                    <th className="row-label border border-gray-300 dark:border-slate-600 p-2 sm:p-3 text-left font-bold bg-gray-100 dark:bg-slate-700 sticky left-0 z-10 min-w-[120px] sm:min-w-[150px]">Category</th>
                    <th className="border border-gray-300 dark:border-slate-600 p-2 sm:p-3 text-center min-w-[80px] sm:min-w-[100px]">
                      <i className="fas fa-wine-bottle mr-1"></i>BRANDY <span className="text-xs text-gray-500 dark:text-slate-400 block">ಬ್ರಾಂಡಿ</span>
                    </th>
                    <th className="border border-gray-300 dark:border-slate-600 p-2 sm:p-3 text-center min-w-[80px] sm:min-w-[100px]">
                      <i className="fas fa-glass-whiskey mr-1"></i>WHISKY <span className="text-xs text-gray-500 dark:text-slate-400 block">ವಿಸ್ಕಿ</span>
                    </th>
                    <th className="border border-gray-300 dark:border-slate-600 p-2 sm:p-3 text-center min-w-[80px] sm:min-w-[100px]">
                      <i className="fas fa-cocktail mr-1"></i>RUM <span className="text-xs text-gray-500 dark:text-slate-400 block">ರಾಮ್</span>
                    </th>
                    <th className="border border-gray-300 dark:border-slate-600 p-2 sm:p-3 text-center min-w-[90px] sm:min-w-[110px]">
                      <i className="fas fa-wine-glass-alt mr-1"></i>GIN/VODKA <span className="text-xs text-gray-500 dark:text-slate-400 block">ಜಿನ್/ವೋಡ್</span>
                    </th>
                    <th className="border border-gray-300 dark:border-slate-600 p-2 sm:p-3 text-center min-w-[70px] sm:min-w-[90px]">
                      <i className="fas fa-flask mr-1"></i>LAB <span className="text-xs text-gray-500 dark:text-slate-400 block">ಲ್ಯಾಬ್</span>
                    </th>
                    <th className="border border-gray-300 dark:border-slate-600 p-2 sm:p-3 text-center min-w-[80px] sm:min-w-[100px]">
                      <i className="fas fa-wine-glass mr-1"></i>WINE <span className="text-xs text-gray-500 dark:text-slate-400 block">ವೈನ್</span>
                    </th>
                    <th className="border border-gray-300 dark:border-slate-600 p-2 sm:p-3 text-center bg-gradient-to-br from-primary to-primary-dark text-white font-bold min-w-[90px] sm:min-w-[110px]">
                      <i className="fas fa-calculator mr-1"></i> TOTAL <span className="text-xs opacity-75 block">ಒಟ್ಟು (ಎಲ್ಲಾ)</span>
                    </th>
                    <th className="border border-gray-300 dark:border-slate-600 p-2 sm:p-3 text-center bg-gradient-to-br from-teal-500 to-teal-700 text-white font-bold min-w-[80px] sm:min-w-[100px]">
                      <i className="fas fa-beer mr-1"></i> BEER <span className="text-xs opacity-75 block">ಬಿಯರ್</span>
                    </th>
                  </tr>
                </thead>
              <tbody>
                {/* Opening Balance Row */}
                <tr className="bg-yellow-50 dark:bg-amber-500/10">
                  <th className="row-label border border-gray-300 dark:border-slate-600 p-2 sm:p-3 text-left font-bold bg-gray-100 dark:bg-slate-700 sticky left-0 z-10">
                    <span className="text-xs sm:text-sm">OPENING BALANCE</span> <span className="text-xs text-gray-500 dark:text-slate-400 block font-normal">ಪ್ರಾರಂಭ ಶೇಷ</span>
                  </th>
                  {mainBrands.map(brand => (
                    <td key={brand} className="border border-gray-300 dark:border-slate-600 p-1.5 sm:p-2">
                      {renderEntryCell('Open', brand)}
                    </td>
                  ))}
                  <td className="border border-gray-300 dark:border-slate-600 p-2 sm:p-3 text-center bg-primary/10 font-bold text-primary-dark text-xs sm:text-sm">
                    {getTotal('opening').toFixed(3)}
                  </td>
                  <td className="border border-gray-300 dark:border-slate-600 p-1.5 sm:p-2 bg-teal-50 dark:bg-teal-500/10">
                    {renderEntryCell('Open', 'Beer')}
                  </td>
                </tr>

                {/* Purchase Row */}
                <tr className="bg-yellow-50 dark:bg-amber-500/10">
                  <th className="row-label border border-gray-300 dark:border-slate-600 p-2 sm:p-3 text-left font-bold bg-gray-100 dark:bg-slate-700 sticky left-0 z-10">
                    <span className="text-xs sm:text-sm">PURCHASE</span> <span className="text-xs text-gray-500 dark:text-slate-400 block font-normal">ಖರೀದಿ</span>
                  </th>
                  {mainBrands.map(brand => (
                    <td key={brand} className="border border-gray-300 dark:border-slate-600 p-1.5 sm:p-2">
                      {renderEntryCell('Purchase', brand)}
                    </td>
                  ))}
                  <td className="border border-gray-300 dark:border-slate-600 p-2 sm:p-3 text-center bg-primary/10 font-bold text-primary-dark text-xs sm:text-sm">
                    {getTotal('purchase').toFixed(3)}
                  </td>
                  <td className="border border-gray-300 dark:border-slate-600 p-1.5 sm:p-2 bg-teal-50 dark:bg-teal-500/10">
                    {renderEntryCell('Purchase', 'Beer')}
                  </td>
                </tr>

                {/* Total Stock Row */}
                <tr className="bg-cyan-50 dark:bg-cyan-500/10">
                  <th className="row-label border border-gray-300 dark:border-slate-600 p-2 sm:p-3 text-left font-bold bg-gray-100 dark:bg-slate-700 sticky left-0 z-10">
                    <span className="text-xs sm:text-sm">TOTAL STOCK</span> <span className="text-xs text-gray-500 dark:text-slate-400 block font-normal">ಒಟ್ಟು ಲಭ್ಯತೆ</span>
                  </th>
                  {mainBrands.map(brand => (
                    <td key={brand} className="border border-gray-300 dark:border-slate-600 p-2 sm:p-3 text-center bg-gray-100 dark:bg-slate-700 font-bold text-xs sm:text-sm">
                      {getTotalStock(brand).toFixed(3)}
                    </td>
                  ))}
                  <td className="border border-gray-300 dark:border-slate-600 p-2 sm:p-3 text-center bg-primary/10 font-bold text-primary-dark text-xs sm:text-sm">
                    {(getTotal('opening') + getTotal('purchase')).toFixed(3)}
                  </td>
                  <td className="border border-gray-300 dark:border-slate-600 p-2 sm:p-3 text-center bg-teal-50 dark:bg-teal-500/10 font-bold text-teal-700 text-xs sm:text-sm">
                    {getBeerTotalStock().toFixed(3)}
                  </td>
                </tr>

                {/* Sales Row */}
                <tr className="bg-pink-50 dark:bg-pink-500/10">
                  <th className="row-label border border-gray-300 dark:border-slate-600 p-2 sm:p-3 text-left font-bold bg-gray-100 dark:bg-slate-700 sticky left-0 z-10">
                    <span className="text-xs sm:text-sm">SALES</span> <span className="text-xs text-gray-500 dark:text-slate-400 block font-normal">ಮಾರಾಟ</span>
                  </th>
                  {mainBrands.map(brand => (
                    <td key={brand} className="border border-gray-300 dark:border-slate-600 p-1.5 sm:p-2">
                      {renderEntryCell('Sales', brand)}
                    </td>
                  ))}
                  <td className="border border-gray-300 dark:border-slate-600 p-2 sm:p-3 text-center bg-primary/10 font-bold text-primary-dark text-xs sm:text-sm">
                    {getTotal('sales').toFixed(3)}
                  </td>
                  <td className="border border-gray-300 dark:border-slate-600 p-1.5 sm:p-2 bg-teal-50 dark:bg-teal-500/10">
                    {renderEntryCell('Sales', 'Beer')}
                  </td>
                </tr>

                {/* Closing Balance Row */}
                <tr className="bg-teal-50 dark:bg-teal-500/10">
                  <th className="row-label border border-gray-300 dark:border-slate-600 p-2 sm:p-3 text-left font-bold bg-gray-100 dark:bg-slate-700 sticky left-0 z-10">
                    <span className="text-xs sm:text-sm">CLOSING BALANCE</span> <span className="text-xs text-gray-500 dark:text-slate-400 block font-normal">ಅಂತಿಮ ಶೇಷ</span>
                  </th>
                  {mainBrands.map(brand => {
                    const closing = getClosingBalance(brand);
                    return (
                      <td
                        key={brand}
                        className={`border border-gray-300 dark:border-slate-600 p-2 sm:p-3 text-center font-bold text-xs sm:text-sm ${
                          closing < 0 ? 'bg-red-100 text-red-600 dark:text-red-400' : 'bg-gray-100 dark:bg-slate-700'
                        }`}
                      >
                        {closing.toFixed(3)}
                      </td>
                    );
                  })}
                  <td className={`border border-gray-300 dark:border-slate-600 p-2 sm:p-3 text-center bg-primary/10 font-bold text-primary-dark text-xs sm:text-sm ${
                    (getTotal('opening') + getTotal('purchase') - getTotal('sales')) < 0 ? 'text-red-600 dark:text-red-400' : ''
                  }`}>
                    {(getTotal('opening') + getTotal('purchase') - getTotal('sales')).toFixed(3)}
                  </td>
                  <td className={`border border-gray-300 dark:border-slate-600 p-2 sm:p-3 text-center bg-teal-50 dark:bg-teal-500/10 font-bold text-teal-700 text-xs sm:text-sm ${
                    getBeerClosing() < 0 ? 'bg-red-100 text-red-600 dark:text-red-400' : ''
                  }`}>
                    {getBeerClosing().toFixed(3)}
                  </td>
                </tr>
              </tbody>
            </table>
            </div>
          </div>

          {/* Mobile Card View - one card per category, phone/small-tablet only */}
          <div className="md:hidden grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4 sm:mb-6">
            {[...mainBrands, 'Beer'].map(category => {
              const isBeerCat = category === beerBrand;
              const totalStock = isBeerCat ? getBeerTotalStock() : getTotalStock(category);
              const closing = isBeerCat ? getBeerClosing() : getClosingBalance(category);
              return (
                <div key={category} className={`rounded-xl border p-4 space-y-3 ${isBeerCat ? 'border-teal-200 bg-teal-50/40 dark:bg-teal-500/10' : 'border-slate-200 bg-white dark:bg-slate-800'}`}>
                  <h3 className="font-bold text-sm text-slate-700 uppercase tracking-wide flex items-center gap-2">
                    <i className={`fas ${isBeerCat ? 'fa-beer text-teal-600' : 'fa-wine-bottle text-primary'}`} aria-hidden="true"></i>
                    {categoryLabels[category]}
                  </h3>
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 mb-1">Opening Balance</label>
                    {renderEntryCell('Open', category, '-mobile')}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 mb-1">Purchase</label>
                    {renderEntryCell('Purchase', category, '-mobile')}
                  </div>
                  <div className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-primary/10">
                    <span className="text-xs font-semibold text-primary-dark">Total Stock</span>
                    <span className="font-bold text-primary-dark text-sm">{totalStock.toFixed(3)}</span>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 mb-1">Sales</label>
                    {renderEntryCell('Sales', category, '-mobile')}
                  </div>
                  <div className={`flex items-center justify-between px-3 py-2.5 rounded-lg ${closing < 0 ? 'bg-red-100' : 'bg-slate-100'}`}>
                    <span className={`text-xs font-semibold ${closing < 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-600'}`}>Closing Balance</span>
                    <span className={`font-bold text-sm ${closing < 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-800'}`}>{closing.toFixed(3)}</span>
                  </div>
                </div>
              );
            })}

            {/* Grand Total across all main-brand categories, mirrors the desktop table's TOTAL column */}
            <div className="rounded-xl border border-primary/30 bg-gradient-to-br from-primary/10 to-accent/10 p-4 space-y-2 sm:col-span-2">
              <h3 className="font-bold text-sm text-primary-dark uppercase tracking-wide flex items-center gap-2">
                <i className="fas fa-calculator" aria-hidden="true"></i> Total (All Categories)
              </h3>
              <div className="grid grid-cols-2 gap-2 text-sm">
                <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-white dark:bg-slate-800/70">
                  <span className="text-xs font-semibold text-slate-500">Opening</span>
                  <span className="font-bold text-slate-800">{getTotal('opening').toFixed(3)}</span>
                </div>
                <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-white dark:bg-slate-800/70">
                  <span className="text-xs font-semibold text-slate-500">Purchase</span>
                  <span className="font-bold text-slate-800">{getTotal('purchase').toFixed(3)}</span>
                </div>
                <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-white dark:bg-slate-800/70">
                  <span className="text-xs font-semibold text-slate-500">Sales</span>
                  <span className="font-bold text-slate-800">{getTotal('sales').toFixed(3)}</span>
                </div>
                <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-white dark:bg-slate-800/70">
                  <span className="text-xs font-semibold text-slate-500">Closing</span>
                  <span className={`font-bold ${(getTotal('opening') + getTotal('purchase') - getTotal('sales')) < 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-800'}`}>
                    {(getTotal('opening') + getTotal('purchase') - getTotal('sales')).toFixed(3)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 sm:gap-0 pt-4 border-t border-gray-200 dark:border-slate-700 text-xs sm:text-sm text-gray-500 dark:text-slate-400">
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-0">
              <span className="flex items-center">
                <i className="fas fa-user-edit mr-1"></i>
                Prepared by:
              </span>
              <span className="border-b border-gray-400 dark:border-slate-500 font-semibold text-gray-800 dark:text-slate-100 px-2 sm:px-4 ml-0 sm:ml-2 w-full sm:w-auto text-center sm:text-left">____________________</span>
            </div>
            <div className="flex items-center text-gray-400 dark:text-slate-500 text-xs sm:text-sm">
              <i className="fas fa-copyright mr-1"></i>
              <span className="hidden sm:inline">Enhanced Stock Register Pro • Workafella Infantry Road, Bengaluru</span>
              <span className="sm:hidden">Stock Register Pro</span>
            </div>
          </div>
        </div>
      </div>

      {/* Calculation Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-2 sm:p-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))]"
          onClick={closeModal}
          role="dialog"
          aria-modal="true"
          aria-labelledby="calc-modal-title"
        >
          <div className="bg-white dark:bg-slate-800 rounded-xl shadow-2xl max-w-4xl w-full max-h-dvh-modal flex flex-col m-2 sm:m-0" onClick={(e) => e.stopPropagation()}>
            <div className="bg-gradient-to-r from-primary to-primary-dark text-white p-3 sm:p-4 rounded-t-xl">
              <h2 id="calc-modal-title" className="text-base sm:text-lg font-bold flex items-center">
                <i className="fas fa-calculator mr-2" aria-hidden="true"></i> Calculate {modalData.row} {modalData.brand}
              </h2>
            </div>
            <div className="flex-1 overflow-auto p-3 sm:p-4">
              <div className="overflow-x-auto">
                <table className="calc-modal-table w-full border-collapse border border-gray-300 dark:border-slate-600 text-xs sm:text-sm">
                  <thead className="bg-gray-100 dark:bg-slate-700 sticky top-0">
                    <tr>
                      <th className="border border-gray-300 dark:border-slate-600 p-2 text-left w-16">SL NO</th>
                      <th className="border border-gray-300 dark:border-slate-600 p-2 text-left">Total Bottles</th>
                      <th className="border border-gray-300 dark:border-slate-600 p-2 text-left w-32">ML</th>
                      <th className="border border-gray-300 dark:border-slate-600 p-2 text-right w-24">Liter</th>
                      <th className="border border-gray-300 dark:border-slate-600 p-2 text-center w-16">Action</th>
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
                        <td className="p-2 text-center">
                          <button
                            type="button"
                            onClick={() => removeCalculationRow(index)}
                            className="text-red-500 hover:text-red-700 p-1 transition-colors"
                            title="Remove Row"
                          >
                            <i className="fas fa-trash-alt"></i>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Button variant="secondary" size="sm" className="mt-3 sm:mt-2 w-full sm:w-auto" icon="fa-plus" onClick={addCalculationRow}>
                Add Row
              </Button>
              <div className="mt-4 p-3 sm:p-2 bg-blue-50 border rounded text-right font-bold flex flex-col sm:flex-row justify-between items-center gap-2 sm:gap-0">
                <span className="text-blue-700 flex items-center justify-center sm:justify-start">
                  <i className="fas fa-calculator mr-1"></i> Total Liter:
                </span>
                <span className="text-blue-700 text-base sm:text-lg">
                  {calculationRows.reduce((sum, row) => sum + (parseFloat(row.liter) || 0), 0).toFixed(3)}
                </span>
              </div>
            </div>
            <div className="p-3 sm:p-4 border-t bg-gray-50 dark:bg-slate-700/50 flex flex-col sm:flex-row justify-end gap-2 rounded-b-xl">
              <Button variant="success" fullWidth className="sm:w-auto" icon="fa-check" onClick={applyCalculation}>
                OK
              </Button>
              <Button variant="secondary" fullWidth className="sm:w-auto" icon="fa-times" onClick={closeModal}>
                Cancel
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default LiterStatementPage;
