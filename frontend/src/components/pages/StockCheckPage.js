import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { useAuth } from '../../context/AuthContext';
import AddBrandModal from '../AddBrandModal';
import { API_URL } from '../../utils/constants';

// Import html2pdf dynamically
let html2pdf;
if (typeof window !== 'undefined') {
  html2pdf = require('html2pdf.js');
}

const StockCheckPage = ({ navigationParams, onNavigationComplete, onViewChange }) => {
  const { hasPermission } = useAuth();

  // View state: 'list' or 'form'
  const [view, setView] = useState('list');
  const [isViewMode, setIsViewMode] = useState(false);
  const [currentRecordId, setCurrentRecordId] = useState(null);
  const [checkDate, setCheckDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [templateLoading, setTemplateLoading] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [missingCategoryIds, setMissingCategoryIds] = useState([]);
  const [previousRecordDate, setPreviousRecordDate] = useState(null);

  // Categories and records
  const [categories, setCategories] = useState([]);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  
  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 5;

  // Stock check form state
  const [activeCategory, setActiveCategory] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [showAddBrandModal, setShowAddBrandModal] = useState(false);
  
  // Current stock state: { CATEGORY_NAME: [{ id, name, size, ob, count, invoicePrice, mrpPrice, sellingPrice }] }
  const [currentStockState, setCurrentStockState] = useState({});

  // Category order for display
  const categoryOrder = ['BRANDY', 'WHISKY', 'RUM', 'GIN', 'VODKA', 'LIQUEUR', 'RTD', 'TEQUILA', 'WINE', 'BEER'];

  useEffect(() => {
    fetchCategories();
  }, []);

  useEffect(() => {
    if (view === 'list') {
      loadRecords();
      setCurrentPage(1); // Reset to first page when switching to list view
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  // Handle navigation parameters from dashboard
  useEffect(() => {
    if (navigationParams && view === 'list') {
      if (navigationParams.filterDate) {
        setCheckDate(navigationParams.filterDate);
      }
      if (navigationParams.recordId) {
        // Find and highlight the record
        setTimeout(() => {
          const recordElement = document.getElementById(`record-${navigationParams.recordId}`);
          if (recordElement) {
            recordElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
            recordElement.classList.add('ring-2', 'ring-primary', 'ring-offset-2');
            setTimeout(() => {
              recordElement.classList.remove('ring-2', 'ring-primary', 'ring-offset-2');
            }, 3000);
          }
          // Clear navigation params after processing
          if (onNavigationComplete) {
            setTimeout(() => onNavigationComplete(), 1000);
          }
        }, 500);
      } else if (onNavigationComplete) {
        // Clear params even if no recordId
        setTimeout(() => onNavigationComplete(), 500);
      }
    }
  }, [navigationParams, view, onNavigationComplete]);

  useEffect(() => {
    if (view === 'form' && categories.length > 0 && !activeCategory) {
      // Set first category as active
      const firstCategory = categories.find(c => categoryOrder.includes(c.name));
      if (firstCategory) {
        setActiveCategory(firstCategory.id);
      }
    }
  }, [view, categories]);

  useEffect(() => {
    if (view === 'form' && !isViewMode && !currentRecordId && categories.length > 0) {
      loadStockTemplate(checkDate);
    }
  }, [view, isViewMode, currentRecordId, checkDate, categories]);

  // Notify parent when entering/exiting entry mode
  useEffect(() => {
    if (onViewChange) {
      onViewChange(view === 'form');
    }
  }, [view, onViewChange]);

  const fetchCategories = async () => {
    try {
      const token = localStorage.getItem('token');
      const response = await axios.get(`${API_URL}/stock/categories`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      // Filter to only the 10 categories we need, in the correct order
      const allCategories = response.data.categories || [];
      const orderedCategories = categoryOrder.map(name => 
        allCategories.find(c => c.name === name)
      ).filter(Boolean);
      setCategories(orderedCategories);
    } catch (error) {
      console.error('Error fetching categories:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadRecords = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem('token');
      if (!token) {
        console.error('No authentication token found');
        alert('You are not authenticated. Please log in again.');
        setRecords([]);
        return;
      }
      const response = await axios.get(`${API_URL}/stock/check-records`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setRecords(response.data.records || []);
    } catch (error) {
      console.error('Error loading records:', error);
      setRecords([]);
      if (error.response) {
        if (error.response.status === 401) {
          alert('Your session has expired. Please log in again.');
        } else if (error.response.status === 403) {
          alert('You do not have permission to view stock check records.');
        } else if (error.response.data && error.response.data.error) {
          alert(`Error: ${error.response.data.error}`);
        } else {
          alert('Failed to load stock check records. Please try again.');
        }
      } else if (error.request) {
        alert('Network error: Could not connect to server. Please check your connection and try again.');
      } else {
        alert('Failed to load stock check records. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  // Normalize stock data to ensure consistent field names and calculations
  const normalizeStockData = (stockData) => {
    if (!stockData || typeof stockData !== 'object') {
      return {};
    }

    const normalized = {};

    const toInt = (value) => {
      if (value === null || value === undefined || value === '') return 0;
      const intVal = typeof value === 'number' ? value : parseInt(value, 10);
      return Number.isNaN(intVal) ? 0 : intVal;
    };

    const toNumber = (value) => {
      if (value === null || value === undefined || value === '') return 0;
      const numVal = typeof value === 'number' ? value : parseFloat(value);
      return Number.isNaN(numVal) ? 0 : parseFloat(numVal.toFixed(2));
    };

    Object.keys(stockData).forEach(categoryName => {
      const brands = Array.isArray(stockData[categoryName]) ? stockData[categoryName] : [];
      normalized[categoryName] = brands.map(brand => {
        // Only use 0 if the value is explicitly 0, otherwise use empty string for display
        const openingBalanceVal = brand.openingBalance ?? brand.opening_balance ?? brand.ob;
        const openingBalance = openingBalanceVal === 0 ? 0 : (openingBalanceVal || '');
        
        const purchaseVal = brand.purchase ?? brand.receipt;
        const purchase = purchaseVal === 0 ? 0 : (purchaseVal || '');
        
        const salesVal = brand.sales;
        const sales = salesVal === 0 ? 0 : (salesVal || '');
        
        // Calculate totals using numeric values (treat empty as 0 for calculation)
        const openingNum = openingBalance === '' ? 0 : (typeof openingBalance === 'number' ? openingBalance : parseInt(openingBalance, 10) || 0);
        const purchaseNum = purchase === '' ? 0 : (typeof purchase === 'number' ? purchase : parseInt(purchase, 10) || 0);
        const salesNum = sales === '' ? 0 : (typeof sales === 'number' ? sales : parseInt(sales, 10) || 0);
        const total = openingNum + purchaseNum;
        const closingBalance = Math.max(0, total - salesNum);

        const invoicePriceVal = brand.invoicePrice ?? brand.invoice_price;
        const invoicePrice = invoicePriceVal === 0 ? 0 : (invoicePriceVal || '');
        
        const mrpPriceVal = brand.mrpPrice ?? brand.mrp_price;
        const mrpPrice = mrpPriceVal === 0 ? 0 : (mrpPriceVal || '');
        
        const sellingPriceVal = brand.sellingPrice ?? brand.selling_price;
        const sellingPrice = sellingPriceVal === 0 ? 0 : (sellingPriceVal || '');

        return {
          id: brand.brandId ?? brand.brand_id ?? brand.id ?? null,
          brandId: brand.brandId ?? brand.brand_id ?? brand.id ?? null,
          categoryId: brand.categoryId ?? brand.category_id ?? null,
          name: brand.name || '',
          size: brand.size || '750ml',
          openingBalance,
          purchase,
          total,
          sales,
          closingBalance,
          invoicePrice,
          mrpPrice,
          sellingPrice
        };
      });
    });

    return normalized;
  };

  const loadStockTemplate = async (targetDate) => {
    if (!targetDate) return;

    try {
      setTemplateLoading(true);
      const token = localStorage.getItem('token');
      if (!token) {
        alert('You are not authenticated. Please log in again.');
        return;
      }

      const response = await axios.get(`${API_URL}/stock/check-template`, {
        headers: { Authorization: `Bearer ${token}` },
        params: { checkDate: targetDate }
      });

      const data = response.data || {};
      const normalizedStockData = normalizeStockData(data.stockData || {});
      const nextState = {};
      const categoryNames = categories.length > 0
        ? categories.map(cat => cat.name)
        : Object.keys(normalizedStockData);

      categoryNames.forEach(name => {
        nextState[name] = normalizedStockData[name] || [];
      });

      setCurrentStockState(nextState);
      setNeedsSetup(Boolean(data.needsSetup));
      setMissingCategoryIds(data.missingCategoryIds || []);
      setPreviousRecordDate(data.previousRecordDate || null);
    } catch (error) {
      console.error('Error loading stock template:', error);
      initializeStockState();
      setMissingCategoryIds([]);
      setNeedsSetup(false);
      setPreviousRecordDate(null);
      
      let errorMessage = 'Failed to load stock template. Please add brands manually.';
      if (error.response) {
        if (error.response.status === 401) {
          errorMessage = 'Your session has expired. Please log in again.';
        } else if (error.response.data && error.response.data.error) {
          errorMessage = error.response.data.error;
        }
      } else if (error.message) {
        errorMessage = `Network error: ${error.message}`;
      }
      alert(errorMessage);
    } finally {
      setTemplateLoading(false);
    }
  };

  const initializeStockState = () => {
    const state = {};
    categories.forEach(cat => {
      state[cat.name] = [];
    });
    setCurrentStockState(state);
  };

  const persistCategoryPreferences = async (categoryId, brandIds) => {
    const token = localStorage.getItem('token');
    await axios.put(
      `${API_URL}/stock/brand-preferences/${categoryId}`,
      { brandIds },
      { headers: { Authorization: `Bearer ${token}` } }
    );
  };

  const createNewStockCheck = () => {
    const today = new Date().toISOString().split('T')[0];
    setCheckDate(today);
    initializeStockState();
    setIsViewMode(false);
    setCurrentRecordId(null);
    setNeedsSetup(false);
    setMissingCategoryIds([]);
    setPreviousRecordDate(null);
    setView('form');
    if (categories.length > 0) {
      const firstCategory = categories.find(c => categoryOrder.includes(c.name));
      if (firstCategory) {
        setActiveCategory(firstCategory.id);
      }
    }
  };

  const showRecordsList = () => {
    setView('list');
    setIsViewMode(false);
    setCurrentRecordId(null);
    loadRecords();
  };

  const viewRecord = async (id) => {
    try {
      const token = localStorage.getItem('token');
      const response = await axios.get(`${API_URL}/stock/check-records/${id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      
      const record = response.data.record;
      if (!record) {
        alert('Record not found');
        return;
      }

      // Parse stock_data JSONB
      let stockData = {};
      if (record.stock_data) {
        try {
          stockData = typeof record.stock_data === 'string' 
            ? JSON.parse(record.stock_data) 
            : record.stock_data;
        } catch (error) {
          console.error('Error parsing stock_data:', error);
          stockData = {};
        }
      }
      
      // Ensure stockData is an object
      if (!stockData || typeof stockData !== 'object') {
        stockData = {};
      }

      // Normalize stock data to ensure consistent field names
      const normalizedStockData = normalizeStockData(stockData);
      setCurrentStockState(normalizedStockData);
      setIsViewMode(true);
      setCurrentRecordId(id);
      const recordDate = record.check_date || new Date().toISOString().split('T')[0];
      setCheckDate(recordDate);
      setNeedsSetup(false);
      setMissingCategoryIds([]);
      setPreviousRecordDate(recordDate);
      setView('form');
      
      // Set first category with data as active
      const firstCategoryWithData = categories.find(cat => 
        normalizedStockData[cat.name] && normalizedStockData[cat.name].length > 0
      );
      if (firstCategoryWithData) {
        setActiveCategory(firstCategoryWithData.id);
      } else if (categories.length > 0) {
        setActiveCategory(categories[0].id);
      }
    } catch (error) {
      console.error('Error loading record:', error);
      alert('Failed to load record');
    }
  };

  const editRecord = async (id) => {
    try {
      const token = localStorage.getItem('token');
      const response = await axios.get(`${API_URL}/stock/check-records/${id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      
      const record = response.data.record;
      if (!record) {
        alert('Record not found');
        return;
      }

      // Parse stock_data JSONB
      let stockData = {};
      if (record.stock_data) {
        try {
          stockData = typeof record.stock_data === 'string' 
            ? JSON.parse(record.stock_data) 
            : record.stock_data;
        } catch (error) {
          console.error('Error parsing stock_data:', error);
          stockData = {};
        }
      }

      // Ensure stockData is an object
      if (!stockData || typeof stockData !== 'object') {
        stockData = {};
      }
      
      // Normalize stock data to ensure consistent field names
      const normalizedStockData = normalizeStockData(stockData);
      setCurrentStockState(normalizedStockData);
      setIsViewMode(false);
      setCurrentRecordId(id);
      const recordDate = record.check_date || new Date().toISOString().split('T')[0];
      setCheckDate(recordDate);
      setNeedsSetup(false);
      setMissingCategoryIds([]);
      setPreviousRecordDate(recordDate);
      setView('form');
      
      // Set first category with data as active
      const firstCategoryWithData = categories.find(cat => 
        normalizedStockData[cat.name] && normalizedStockData[cat.name].length > 0
      );
      if (firstCategoryWithData) {
        setActiveCategory(firstCategoryWithData.id);
      } else if (categories.length > 0) {
        setActiveCategory(categories[0].id);
      }
    } catch (error) {
      console.error('Error loading record for edit:', error);
      alert('Failed to load record');
    }
  };

  const deleteRecord = async (id) => {
    if (!window.confirm('Are you sure you want to delete this stock check record?')) {
      return;
    }
    
    try {
      const token = localStorage.getItem('token');
      if (!token) {
        alert('You are not authenticated. Please log in again.');
        return;
      }
      await axios.delete(`${API_URL}/stock/check-records/${id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      loadRecords();
    } catch (error) {
      console.error('Error deleting record:', error);
      let errorMessage = 'Failed to delete record';
      if (error.response) {
        if (error.response.status === 401) {
          errorMessage = 'Your session has expired. Please log in again.';
        } else if (error.response.status === 403) {
          errorMessage = 'You do not have permission to delete this record.';
        } else if (error.response.status === 404) {
          errorMessage = 'Record not found.';
        } else if (error.response.data && error.response.data.error) {
          errorMessage = error.response.data.error;
        }
      }
      alert(errorMessage);
    }
  };

  const saveStockCheck = async () => {
    if (!checkDate) {
      alert('Please select a stock check date.');
      return;
    }

    // Validate date format
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    if (!dateRegex.test(checkDate)) {
      alert('Please select a valid stock check date.');
      return;
    }

    // Validate date is not in the future
    const selectedDate = new Date(checkDate);
    const today = new Date();
    today.setHours(23, 59, 59, 999);
    if (selectedDate > today) {
      alert('Stock check date cannot be in the future.');
      return;
    }

    const incompleteCategories = categories.filter(cat => {
      const brands = currentStockState[cat.name] || [];
      return brands.length === 0;
    });

    if (incompleteCategories.length > 0) {
      alert(`Please add at least one brand to every category. Missing: ${incompleteCategories.map(cat => cat.name).join(', ')}`);
      return;
    }

    // Check if there's any data to save
    const hasData = Object.keys(currentStockState).some(categoryName => {
      const brands = currentStockState[categoryName] || [];
      return brands.length > 0;
    });

    if (!hasData) {
      alert('Please add at least one brand before saving the stock check.');
      return;
    }

    try {
      const token = localStorage.getItem('token');
      if (!token) {
        alert('You are not authenticated. Please log in again.');
        return;
      }

      const stockData = {};
      Object.keys(currentStockState).forEach(categoryName => {
        const category = categories.find(cat => cat.name === categoryName);
        const brands = (currentStockState[categoryName] || []).filter(
          brand => brand.name && brand.name.trim()
        );
        if (brands.length > 0) {
          stockData[categoryName] = brands.map(brand => {
            // Handle empty values - convert to 0 for storage but preserve empty for display
            const opening = brand.openingBalance === '' || brand.openingBalance === null || brand.openingBalance === undefined
              ? 0
              : (typeof brand.openingBalance === 'number' ? brand.openingBalance : parseInt(brand.openingBalance, 10) || 0);
            const purchase = brand.purchase === '' || brand.purchase === null || brand.purchase === undefined
              ? 0
              : (typeof brand.purchase === 'number' ? brand.purchase : parseInt(brand.purchase, 10) || 0);
            const sales = brand.sales === '' || brand.sales === null || brand.sales === undefined
              ? 0
              : (typeof brand.sales === 'number' ? brand.sales : parseInt(brand.sales, 10) || 0);
            const total = opening + purchase;
            const closing = Math.max(0, total - sales);

            const invoicePrice = brand.invoicePrice === '' || brand.invoicePrice === null || brand.invoicePrice === undefined
              ? 0
              : (typeof brand.invoicePrice === 'number'
                ? brand.invoicePrice
                : parseFloat(brand.invoicePrice) || 0);
            const mrpPrice = brand.mrpPrice === '' || brand.mrpPrice === null || brand.mrpPrice === undefined
              ? 0
              : (typeof brand.mrpPrice === 'number'
                ? brand.mrpPrice
                : parseFloat(brand.mrpPrice) || 0);
            const sellingPrice = brand.sellingPrice === '' || brand.sellingPrice === null || brand.sellingPrice === undefined
              ? 0
              : (typeof brand.sellingPrice === 'number'
                ? brand.sellingPrice
                : parseFloat(brand.sellingPrice) || 0);

            return {
              brandId: brand.brandId || brand.id || null,
              categoryId: brand.categoryId || category?.id || null,
              name: brand.name.trim(),
              size: brand.size || '750ml',
              openingBalance: opening,
              purchase,
              total,
              sales,
              closingBalance: closing,
              invoicePrice: parseFloat(invoicePrice.toFixed(2)),
              mrpPrice: parseFloat(mrpPrice.toFixed(2)),
              sellingPrice: parseFloat(sellingPrice.toFixed(2))
            };
          });
        }
      });

      if (Object.keys(stockData).length === 0) {
        alert('Please add at least one brand with a name before saving.');
        return;
      }

      const payload = {
        check_date: checkDate,
        stock_data: stockData,
        status: 'Completed'
      };

      const endpoint = currentRecordId
        ? `${API_URL}/stock/check-records/${currentRecordId}`
        : `${API_URL}/stock/check-records`;

      const method = currentRecordId ? 'put' : 'post';

      await axios[method](
        endpoint,
        payload,
        { headers: { Authorization: `Bearer ${token}` } }
      );

      alert(currentRecordId ? 'Stock check updated successfully!' : 'Stock check saved successfully!');
      showRecordsList();
    } catch (error) {
      console.error('Error saving stock check:', error);
      
      // Handle different error response formats
      let errorMessage = 'Failed to save stock check';
      
      if (error.response) {
        const data = error.response.data;
        
        // Handle validation errors array
        if (data.errors && Array.isArray(data.errors)) {
          errorMessage = data.errors.map(err => err.msg || err.message || JSON.stringify(err)).join(', ');
        }
        // Handle single error message
        else if (data.error) {
          errorMessage = typeof data.error === 'string' ? data.error : JSON.stringify(data.error);
        }
        // Handle error message directly
        else if (data.message) {
          errorMessage = typeof data.message === 'string' ? data.message : JSON.stringify(data.message);
        }
        // Handle if data itself is a string
        else if (typeof data === 'string') {
          errorMessage = data;
        }
      } else if (error.message) {
        errorMessage = error.message;
      }
      
      alert(errorMessage);
    }
  };

  const handleBrandsAdded = async (selectedBrands) => {
    if (!activeCategory || selectedBrands.length === 0) return;

    const category = categories.find(c => c.id === activeCategory);
    if (!category) return;

    const currentBrands = currentStockState[category.name] || [];
    const updatedBrandEntries = [
      ...currentBrands,
      ...selectedBrands.map(brand => {
        const openingBalance = brand.ob || 0;
        return {
          id: brand.id,
          brandId: brand.id,
          categoryId: category.id,
          name: brand.name,
          size: brand.size || '750ml',
          openingBalance: openingBalance || '',
          purchase: '',
          total: openingBalance,
          sales: '',
          closingBalance: openingBalance,
          invoicePrice: brand.invoice_price || '',
          mrpPrice: brand.mrp_price || '',
          sellingPrice: brand.selling_price || ''
        };
      })
    ];

    const brandIds = updatedBrandEntries
      .map(brand => brand.brandId || brand.id)
      .filter(Boolean);

    try {
      await persistCategoryPreferences(category.id, brandIds);
      setCurrentStockState(prev => ({
        ...prev,
        [category.name]: updatedBrandEntries
      }));
      setMissingCategoryIds(prev => {
        const updated = prev.filter(id => id !== category.id);
        setNeedsSetup(updated.length > 0);
        return updated;
      });
    } catch (error) {
      console.error('Error updating brand preferences:', error);
      alert('Failed to save brand preferences. Please try again.');
    }
  };

  const removeBrand = async (categoryName, index) => {
    const category = categories.find(c => c.name === categoryName);
    if (!category) return;

    const categoryBrands = [...(currentStockState[categoryName] || [])];
    categoryBrands.splice(index, 1);

    const brandIds = categoryBrands
      .map(brand => brand.brandId || brand.id)
      .filter(Boolean);

    try {
      await persistCategoryPreferences(category.id, brandIds);
      setCurrentStockState(prev => ({
        ...prev,
        [categoryName]: categoryBrands
      }));
      setMissingCategoryIds(prev => {
        let updated = prev;
        if (categoryBrands.length === 0) {
          updated = prev.includes(category.id) ? prev : [...prev, category.id];
        } else {
          updated = prev.filter(id => id !== category.id);
        }
        setNeedsSetup(updated.length > 0);
        return updated;
      });
    } catch (error) {
      console.error('Error removing brand preference:', error);
      alert('Failed to update brand preferences. Please try again.');
    }
  };

  const updateBrandField = (categoryName, index, field, value) => {
    setCurrentStockState(prev => {
      const categoryBrands = [...(prev[categoryName] || [])];
      const brand = { ...(categoryBrands[index] || {}) };

      // Handle empty values - store as empty string for display, but use 0 for calculations
      if (value === '' || value === null || value === undefined) {
        if (['openingBalance', 'purchase', 'sales'].includes(field)) {
          brand[field] = '';
        } else if (['invoicePrice', 'mrpPrice', 'sellingPrice'].includes(field)) {
          brand[field] = '';
        } else {
          brand[field] = value;
        }
      } else if (['openingBalance', 'purchase', 'sales'].includes(field)) {
        const parsed = parseInt(value, 10);
        // Ensure non-negative integers
        if (Number.isNaN(parsed) || parsed < 0) {
          brand[field] = '';
        } else {
          brand[field] = parsed;
        }
      } else if (['invoicePrice', 'mrpPrice', 'sellingPrice'].includes(field)) {
        const parsed = typeof value === 'number' ? value : parseFloat(value);
        // Ensure non-negative numbers
        if (Number.isNaN(parsed) || parsed < 0) {
          brand[field] = '';
        } else {
          brand[field] = parseFloat(parsed.toFixed(2));
        }
      } else {
        brand[field] = value;
      }

      // Calculate totals using 0 for empty values
      const opening = brand.openingBalance === '' || brand.openingBalance === null || brand.openingBalance === undefined 
        ? 0 
        : (typeof brand.openingBalance === 'number' ? brand.openingBalance : parseInt(brand.openingBalance, 10) || 0);
      const purchase = brand.purchase === '' || brand.purchase === null || brand.purchase === undefined 
        ? 0 
        : (typeof brand.purchase === 'number' ? brand.purchase : parseInt(brand.purchase, 10) || 0);
      const sales = brand.sales === '' || brand.sales === null || brand.sales === undefined 
        ? 0 
        : (typeof brand.sales === 'number' ? brand.sales : parseInt(brand.sales, 10) || 0);
      
      brand.total = opening + purchase;
      brand.closingBalance = Math.max(0, brand.total - sales);

      categoryBrands[index] = brand;

      return {
        ...prev,
        [categoryName]: categoryBrands
      };
    });
  };

  const getCategoryTotals = (categoryName) => {
    const brands = currentStockState[categoryName] || [];
    return brands.reduce((sum, brand) => sum + (brand.closingBalance || 0), 0);
  };

  // Excel-like input handlers
  const handleInputFocus = (e) => {
    if (!isViewMode) {
      e.target.select(); // Select all text on focus for easy replacement
      e.target.style.borderColor = '#2563eb';
      e.target.style.boxShadow = '0 0 0 2px rgba(37, 99, 235, 0.1)';
    }
  };

  const handleInputBlur = (e) => {
    e.target.style.borderColor = '#d1d5db';
    e.target.style.boxShadow = 'none';
  };

  const handleInputKeyDown = (e, categoryName, idx, field, nextField = null) => {
    // Prevent mouse wheel from changing values
    if (e.type === 'wheel') {
      e.preventDefault();
      return;
    }

    // Enter key moves to next field
    if (e.key === 'Enter') {
      e.preventDefault();
      if (nextField) {
        // Find the next input in the same row
        const inputs = e.target.closest('tr').querySelectorAll('input');
        const currentIndex = Array.from(inputs).indexOf(e.target);
        if (currentIndex < inputs.length - 1) {
          inputs[currentIndex + 1].focus();
          inputs[currentIndex + 1].select();
        }
      }
    }
    // Arrow keys for navigation
    else if (e.key === 'ArrowDown') {
      e.preventDefault();
      const currentRow = e.target.closest('tr');
      const nextRow = currentRow.nextElementSibling;
      if (nextRow) {
        const inputs = nextRow.querySelectorAll('input');
        const currentIndex = Array.from(currentRow.querySelectorAll('input')).indexOf(e.target);
        if (inputs[currentIndex]) {
          inputs[currentIndex].focus();
          inputs[currentIndex].select();
        }
      }
    }
    else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const currentRow = e.target.closest('tr');
      const prevRow = currentRow.previousElementSibling;
      if (prevRow) {
        const inputs = prevRow.querySelectorAll('input');
        const currentIndex = Array.from(currentRow.querySelectorAll('input')).indexOf(e.target);
        if (inputs[currentIndex]) {
          inputs[currentIndex].focus();
          inputs[currentIndex].select();
        }
      }
    }
  };

  const handleWheel = (e) => {
    // Prevent mouse wheel from changing number input values
    if (e.target.type === 'number' && document.activeElement === e.target) {
      e.preventDefault();
      e.target.blur();
    }
  };

  const formatDate = (dateString) => {
    if (!dateString) return '';
    // Handle both date strings and Date objects
    const date = typeof dateString === 'string' ? new Date(dateString) : dateString;
    if (isNaN(date.getTime())) return dateString; // Return original if invalid date
    
    // Format as YYYY-MM-DD
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const getRecordCategoryTotals = (record) => {
    if (!record || !record.stock_data) {
      // Return zeros for all categories if no stock data
      const totals = {};
      categoryOrder.forEach(cat => {
        totals[cat] = 0;
      });
      return totals;
    }

    let stockData;
    try {
      stockData = typeof record.stock_data === 'string' 
        ? JSON.parse(record.stock_data) 
        : record.stock_data;
    } catch (error) {
      console.error('Error parsing stock_data:', error);
      // Return zeros if parsing fails
      const totals = {};
      categoryOrder.forEach(cat => {
        totals[cat] = 0;
      });
      return totals;
    }

    // Ensure stockData is an object
    if (!stockData || typeof stockData !== 'object') {
      const totals = {};
      categoryOrder.forEach(cat => {
        totals[cat] = 0;
      });
      return totals;
    }
    
    // Normalize stock data to ensure consistent field names
    const normalizedStockData = normalizeStockData(stockData);
    
    const totals = {};
    categoryOrder.forEach(cat => {
      const brands = normalizedStockData[cat] || [];
      // Sum the closing balance of all brands in this category
      totals[cat] = brands.reduce((sum, brand) => {
        if (!brand || typeof brand !== 'object') return sum;
        const value = brand.closingBalance ?? brand.closing_balance ?? 0;
        const num = typeof value === 'number' ? value : parseInt(value, 10);
        return sum + (Number.isNaN(num) ? 0 : num);
      }, 0);
    });
    
    return totals;
  };

  // Pagination calculations
  const totalPages = Math.ceil(records.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const paginatedRecords = records.slice(startIndex, endIndex);

  const printRecord = async (id) => {
    try {
      const token = localStorage.getItem('token');
      const response = await axios.get(`${API_URL}/stock/check-records/${id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      
      const record = response.data.record;
      if (!record) {
        alert('Record not found');
        return;
      }

      // Parse stock_data JSONB
      let stockData = {};
      if (record.stock_data) {
        try {
          stockData = typeof record.stock_data === 'string' 
            ? JSON.parse(record.stock_data) 
            : record.stock_data;
        } catch (error) {
          console.error('Error parsing stock_data:', error);
          alert('Failed to parse stock data');
          return;
        }
      }

      // Ensure stockData is an object
      if (!stockData || typeof stockData !== 'object') {
        stockData = {};
      }

      // Normalize stock data to ensure consistent field names
      const normalizedStockData = normalizeStockData(stockData);

      // Build HTML content
      let content = `
        <html>
          <head>
            <title>Stock Check - ${record.check_date}</title>
            <style>
              body { font-family: Arial, sans-serif; padding: 20px; font-size: 10px; color: #333; }
              h1 { color: #0052D4; font-size: 24px; text-align: center; }
              h2 { color: #0052D4; font-size: 16px; border-bottom: 2px solid #0052D4; padding-bottom: 5px; margin-top: 20px; }
              .record-details { margin: 20px 0; font-size: 12px; background: #f4f7f6; border-radius: 8px; padding: 15px; border: 1px solid #e6e9ef; }
              .record-details div { margin: 5px 0; }
              table { width: 100%; border-collapse: collapse; margin-top: 10px; margin-bottom: 15px; }
              th, td { border: 1px solid #ddd; padding: 6px; text-align: left; }
              th { background-color: #f2f2f2; font-weight: bold; }
              .total-row td { font-weight: bold; background-color: #e9ecef; border-top: 2px solid #ccc; }
            </style>
          </head>
          <body>
            <h1>Stock Check Record</h1>
            <div class="record-details">
              <div><strong>Date:</strong> ${record.check_date}</div>
              <div><strong>Total Categories:</strong> ${record.total_categories}</div>
              <div><strong>Total Bottles:</strong> ${record.total_bottles}</div>
              <div><strong>Status:</strong> ${record.status}</div>
            </div>
            
            <h2>Summary by Category</h2>
            <table>
              <thead>
                <tr>
                  <th>Category</th>
                  <th>Total Bottles</th>
                </tr>
              </thead>
              <tbody>
      `;

      // Calculate category totals for summary
      const categoryTotals = {};
      let grandTotal = 0;
      for (const category of categoryOrder) {
        if (normalizedStockData[category] && Array.isArray(normalizedStockData[category])) {
          const brands = normalizedStockData[category].filter(brand => brand && brand.name && brand.name.trim());
          const total = brands.reduce((sum, brand) => {
            const closing = brand.closingBalance !== undefined && brand.closingBalance !== null
              ? brand.closingBalance
              : brand.count || 0;
            return sum + closing;
          }, 0);
          categoryTotals[category] = total;
          grandTotal += total;
        } else {
          categoryTotals[category] = 0;
        }
      }

      // Add summary rows
      categoryOrder.forEach(cat => {
        content += `
          <tr>
            <td>${cat}</td>
            <td>${categoryTotals[cat]}</td>
          </tr>
        `;
      });
      
      content += `
                <tr class="total-row">
                  <td><strong>Total</strong></td>
                  <td><strong>${grandTotal}</strong></td>
                </tr>
              </tbody>
            </table>
      `;

      // Loop through categories for detailed view
      for (const category of categoryOrder) {
        if (normalizedStockData[category] && Array.isArray(normalizedStockData[category]) && normalizedStockData[category].length > 0) {
          const brands = normalizedStockData[category].filter(brand => brand && brand.name && brand.name.trim());
          
          if (brands.length > 0) {
            const categoryBottles = brands.reduce((sum, brand) => sum + (brand.closingBalance || 0), 0);
            content += `<h2>${category} (Closing Balance: ${categoryBottles})</h2>`;
            content += `
              <table>
                <thead>
                  <tr>
                    <th>Brand Name</th>
                    <th>Size</th>
                    <th>Opening</th>
                    <th>Purchase</th>
                    <th>Total</th>
                    <th>Sales</th>
                    <th>Closing</th>
                    <th>Invoice Price</th>
                    <th>MRP Price</th>
                    <th>Selling Price</th>
                  </tr>
                </thead>
                <tbody>
            `;
            
            let catTotalOpening = 0;
            let catTotalPurchase = 0;
            let catTotalAll = 0;
            let catTotalSales = 0;
            let catTotalClosing = 0;
            let catTotalInvoiceValue = 0;
            let catTotalMRPValue = 0;
            let catTotalSellingValue = 0;

            brands.forEach(brand => {
              const opening = brand.openingBalance ?? 0;
              const purchase = brand.purchase ?? 0;
              const totalValue = brand.total ?? (opening + purchase);
              const sales = brand.sales ?? 0;
              const closing = brand.closingBalance ?? Math.max(0, totalValue - sales);
              const invoicePrice = brand.invoicePrice !== undefined && brand.invoicePrice !== null ? brand.invoicePrice : 0;
              const mrpPrice = brand.mrpPrice !== undefined && brand.mrpPrice !== null ? brand.mrpPrice : 0;
              const sellingPrice = brand.sellingPrice !== undefined && brand.sellingPrice !== null ? brand.sellingPrice : 0;

              content += `
                <tr>
                  <td>${brand.name || ''}</td>
                  <td>${brand.size || '750ml'}</td>
                  <td>${opening}</td>
                  <td>${purchase}</td>
                  <td>${totalValue}</td>
                  <td>${sales}</td>
                  <td>${closing}</td>
                  <td>${invoicePrice.toFixed(2)}</td>
                  <td>${mrpPrice.toFixed(2)}</td>
                  <td>${sellingPrice.toFixed(2)}</td>
                </tr>
              `;

              catTotalOpening += opening;
              catTotalPurchase += purchase;
              catTotalAll += totalValue;
              catTotalSales += sales;
              catTotalClosing += closing;
              catTotalInvoiceValue += (invoicePrice * closing);
              catTotalMRPValue += (mrpPrice * closing);
              catTotalSellingValue += (sellingPrice * closing);
            });
            
            content += `
                <tr class="total-row">
                  <td colspan="2" style="text-align: right;"><strong>Category Total:</strong></td>
                  <td><strong>${catTotalOpening}</strong></td>
                  <td><strong>${catTotalPurchase}</strong></td>
                  <td><strong>${catTotalAll}</strong></td>
                  <td><strong>${catTotalSales}</strong></td>
                  <td><strong>${catTotalClosing}</strong></td>
                  <td><strong>${catTotalInvoiceValue.toFixed(2)}</strong></td>
                  <td><strong>${catTotalMRPValue.toFixed(2)}</strong></td>
                  <td><strong>${catTotalSellingValue.toFixed(2)}</strong></td>
                </tr>
            `;
            
            content += `</tbody></table>`;
          }
        }
      }
      
      content += `</body></html>`;
      
      // Generate PDF
      const filename = `StockCheck_${record.check_date.replace(/\//g, '-')}.pdf`;
      const opt = {
        margin: 0.5,
        filename: filename,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, letterRendering: true },
        jsPDF: { unit: 'in', format: 'a4', orientation: 'landscape' }
      };
      
      if (html2pdf) {
        html2pdf().set(opt).from(content).save();
      } else {
        alert('PDF generation library not loaded');
      }
    } catch (error) {
      console.error('Error generating PDF:', error);
      alert('Failed to generate PDF');
    }
  };

  if (loading) {
    return (
      <div style={{
        minHeight: '100vh',
        background: 'linear-gradient(120deg, #fceabb, #f8b500)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center'
      }}>
        <div style={{ textAlign: 'center', color: '#222', fontSize: '18px' }}>Loading...</div>
      </div>
    );
  }

  // Records List View
  if (view === 'list') {
    return (
      <>
        <style>{`
          /* Hide number input spinners */
          input[type="number"]::-webkit-outer-spin-button,
          input[type="number"]::-webkit-inner-spin-button {
            -webkit-appearance: none;
            margin: 0;
          }
          input[type="number"] {
            -moz-appearance: textfield;
          }
          /* Excel-like input styling */
          .excel-input {
            border: 1px solid #d1d5db !important;
            border-radius: 2px !important;
            padding: 6px 8px !important;
            font-size: 13px !important;
            background: #ffffff !important;
            transition: all 0.15s ease !important;
          }
          .excel-input:focus {
            border-color: #2563eb !important;
            box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.1) !important;
            outline: none !important;
          }
          .excel-input:hover:not(:focus) {
            border-color: #9ca3af !important;
          }
        `}</style>
        <div style={{
          minHeight: '100vh',
          background: 'linear-gradient(120deg, #fceabb, #f8b500)',
          padding: '24px',
          fontFamily: '"Poppins", system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial'
        }}>
        <div style={{ maxWidth: '1400px', margin: '0 auto' }}>
          {/* Header Card */}
          <div style={{
            background: '#ffffff',
            borderRadius: '12px',
            padding: '18px',
            boxShadow: '0 10px 30px rgba(0,0,0,0.08)',
            marginBottom: '20px'
          }}>
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '12px',
              flexWrap: 'wrap'
            }}>
              <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: '#222' }}>
                Stock Check Records
              </h2>
              {hasPermission('stock_check', 'create') && (
                <button
                  onClick={createNewStockCheck}
                  style={{
                    background: 'linear-gradient(90deg, #6a11cb, #2575fc)',
                    color: '#fff',
                    border: 'none',
                    padding: '10px 16px',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    fontWeight: 600,
                    fontSize: '14px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    boxShadow: '0 8px 20px rgba(37,117,252,0.12)',
                    transition: 'all 0.3s ease'
                  }}
                  onMouseEnter={(e) => {
                    e.target.style.transform = 'translateY(-2px)';
                    e.target.style.boxShadow = '0 12px 25px rgba(37,117,252,0.2)';
                  }}
                  onMouseLeave={(e) => {
                    e.target.style.transform = 'translateY(0)';
                    e.target.style.boxShadow = '0 8px 20px rgba(37,117,252,0.12)';
                  }}
                >
                  <i className="fas fa-plus"></i> Create Stock Check
                </button>
              )}
            </div>
          </div>

          {/* Records Table */}
          <div style={{
            background: '#ffffff',
            borderRadius: '12px',
            padding: '22px',
            boxShadow: '0 10px 30px rgba(0,0,0,0.08)',
            overflowX: 'auto'
          }}>
            <h4 style={{ margin: '0 0 14px 0', color: '#0f2b57', fontSize: '16px' }}>
              Stock Check History
            </h4>
            {records.length === 0 ? (
              <div style={{
                textAlign: 'center',
                padding: '30px',
                color: '#94a3b8',
                fontStyle: 'italic'
              }}>
                No stock check records found. Click "Create Stock Check" to add your first record.
              </div>
            ) : (
              <>
                <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: '10px' }}>
                  <thead>
                    <tr>
                      <th style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef', background: '#f8fafc', color: '#64748b', fontWeight: 600, fontSize: '13px' }}>S.No</th>
                      <th style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef', background: '#f8fafc', color: '#64748b', fontWeight: 600, fontSize: '13px' }}>Date</th>
                      {categoryOrder.map(cat => (
                        <th key={cat} style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef', background: '#f8fafc', color: '#64748b', fontWeight: 600, fontSize: '13px' }}>{cat}</th>
                      ))}
                      <th style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef', background: '#f8fafc', color: '#64748b', fontWeight: 600, fontSize: '13px' }}>Total</th>
                      <th style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef', background: '#f8fafc', color: '#64748b', fontWeight: 600, fontSize: '13px' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedRecords.map((record, index) => {
                      const categoryTotals = getRecordCategoryTotals(record);
                      const recordTotal = Object.values(categoryTotals).reduce((sum, val) => sum + val, 0);
                      const serialNumber = startIndex + index + 1;
                      return (
                        <tr key={record.id} id={`record-${record.id}`}>
                          <td style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef', fontSize: '14px' }}>{serialNumber}</td>
                          <td style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef', fontSize: '14px' }}>{formatDate(record.check_date)}</td>
                          {categoryOrder.map(cat => (
                            <td key={cat} style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef', fontSize: '14px' }}>{categoryTotals[cat]}</td>
                          ))}
                          <td style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef', fontSize: '14px', fontWeight: 'bold' }}>{recordTotal}</td>
                          <td style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef', fontSize: '14px' }}>
                            <div style={{ display: 'flex', gap: '8px' }}>
                              {hasPermission('stock_check', 'view') && (
                                <button
                                  onClick={() => viewRecord(record.id)}
                                  style={{
                                    padding: '6px 10px',
                                    borderRadius: '6px',
                                    border: 'none',
                                    color: 'white',
                                    fontSize: '12px',
                                    cursor: 'pointer',
                                    background: '#3b82f6',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '4px'
                                  }}
                                >
                                  <i className="fas fa-eye"></i> View
                                </button>
                              )}
                              {hasPermission('stock_check', 'edit') && (
                                <button
                                  onClick={() => editRecord(record.id)}
                                  style={{
                                    padding: '6px 10px',
                                    borderRadius: '6px',
                                    border: 'none',
                                    color: 'white',
                                    fontSize: '12px',
                                    cursor: 'pointer',
                                    background: '#10b981',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '4px'
                                  }}
                                >
                                  <i className="fas fa-edit"></i> Edit
                                </button>
                              )}
                              {hasPermission('stock_check', 'delete') && (
                                <button
                                  onClick={() => deleteRecord(record.id)}
                                  style={{
                                    padding: '6px 10px',
                                    borderRadius: '6px',
                                    border: 'none',
                                    color: 'white',
                                    fontSize: '12px',
                                    cursor: 'pointer',
                                    background: '#ef4444',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '4px'
                                  }}
                                >
                                  <i className="fas fa-trash"></i> Delete
                                </button>
                              )}
                              {hasPermission('stock_check', 'view') && (
                                <button
                                  onClick={() => printRecord(record.id)}
                                  style={{
                                    padding: '6px 10px',
                                    borderRadius: '6px',
                                    border: 'none',
                                    color: 'white',
                                    fontSize: '12px',
                                    cursor: 'pointer',
                                    background: '#8b5cf6',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '4px'
                                  }}
                                >
                                  <i className="fas fa-file-pdf"></i> PDF
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                
                {/* Pagination Controls */}
                {totalPages > 1 && (
                  <div style={{
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'center',
                    gap: '8px',
                    marginTop: '20px',
                    padding: '15px',
                    background: '#f8fafc',
                    borderRadius: '8px'
                  }}>
                    <button
                      onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                      disabled={currentPage === 1}
                      style={{
                        padding: '8px 16px',
                        borderRadius: '6px',
                        border: '1px solid #e6e9ef',
                        background: currentPage === 1 ? '#f1f5f9' : '#ffffff',
                        color: currentPage === 1 ? '#94a3b8' : '#334155',
                        cursor: currentPage === 1 ? 'not-allowed' : 'pointer',
                        fontSize: '14px',
                        fontWeight: 600,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        transition: 'all 0.2s'
                      }}
                    >
                      <i className="fas fa-chevron-left"></i> Previous
                    </button>
                    
                    <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                      {Array.from({ length: totalPages }, (_, i) => i + 1).map(page => (
                        <button
                          key={page}
                          onClick={() => setCurrentPage(page)}
                          style={{
                            padding: '8px 12px',
                            borderRadius: '6px',
                            border: '1px solid #e6e9ef',
                            background: currentPage === page ? 'linear-gradient(90deg, #6a11cb, #2575fc)' : '#ffffff',
                            color: currentPage === page ? '#ffffff' : '#334155',
                            cursor: 'pointer',
                            fontSize: '14px',
                            fontWeight: currentPage === page ? 700 : 600,
                            minWidth: '40px',
                            transition: 'all 0.2s'
                          }}
                        >
                          {page}
                        </button>
                      ))}
                    </div>
                    
                    <button
                      onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                      disabled={currentPage === totalPages}
                      style={{
                        padding: '8px 16px',
                        borderRadius: '6px',
                        border: '1px solid #e6e9ef',
                        background: currentPage === totalPages ? '#f1f5f9' : '#ffffff',
                        color: currentPage === totalPages ? '#94a3b8' : '#334155',
                        cursor: currentPage === totalPages ? 'not-allowed' : 'pointer',
                        fontSize: '14px',
                        fontWeight: 600,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        transition: 'all 0.2s'
                      }}
                    >
                      Next <i className="fas fa-chevron-right"></i>
                    </button>
                    
                    <div style={{
                      marginLeft: '16px',
                      padding: '6px 12px',
                      background: '#ffffff',
                      borderRadius: '6px',
                      border: '1px solid #e6e9ef',
                      fontSize: '13px',
                      color: '#64748b',
                      fontWeight: 600
                    }}>
                      Page {currentPage} of {totalPages}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
      </>
    );
  }

  // Stock Check Form View
  const activeCategoryName = categories.find(c => c.id === activeCategory)?.name || '';
  const currentBrands = currentStockState[activeCategoryName] || [];
  const filteredBrands = currentBrands.filter(brand =>
    brand.name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <>
      <style>{`
        /* Hide number input spinners */
        input[type="number"]::-webkit-outer-spin-button,
        input[type="number"]::-webkit-inner-spin-button {
          -webkit-appearance: none;
          margin: 0;
        }
        input[type="number"] {
          -moz-appearance: textfield;
        }
        /* Excel-like input styling */
        .excel-input {
          border: 1px solid #d1d5db !important;
          border-radius: 2px !important;
          padding: 6px 8px !important;
          font-size: 13px !important;
          background: #ffffff !important;
          transition: all 0.15s ease !important;
        }
        .excel-input:focus {
          border-color: #2563eb !important;
          box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.1) !important;
          outline: none !important;
        }
        .excel-input:hover:not(:focus) {
          border-color: #9ca3af !important;
        }
      `}</style>
      <div style={{
        minHeight: '100vh',
        background: 'linear-gradient(120deg, #fceabb, #f8b500)',
        padding: '24px',
        fontFamily: '"Poppins", system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial'
      }}>
      <div style={{ maxWidth: '1400px', margin: '0 auto' }}>
        {/* Header */}
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '30px',
          flexWrap: 'wrap',
          gap: '15px'
        }}>
          <div>
            <h1 style={{ margin: 0, fontSize: '28px', color: '#0f2b57' }}>
              {isViewMode ? 'View Stock Check' : 'Stock Check'}
            </h1>
            <p style={{ margin: '6px 0 0 0', color: '#7b8aa3', fontSize: '13px' }}>
              {isViewMode ? 'Viewing saved stock check data' : 'Count bottles for each category and brand'}
            </p>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <label style={{ fontSize: '12px', fontWeight: 600, color: '#0f2b57' }}>
              Stock Date
            </label>
            <input
              type="date"
              value={checkDate}
              onChange={(e) => setCheckDate(e.target.value)}
              disabled={isViewMode}
              style={{
                padding: '8px 10px',
                borderRadius: '8px',
                border: '1px solid #e5e7eb',
                outline: 'none',
                fontSize: '14px',
                minWidth: '180px'
              }}
            />
            {previousRecordDate && (
              <span style={{ fontSize: '11px', color: '#64748b' }}>
                Carry-forward source: {previousRecordDate}
              </span>
            )}
          </div>
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
            {!isViewMode && (currentRecordId ? hasPermission('stock_check', 'edit') : hasPermission('stock_check', 'create')) && (
              <button
                onClick={saveStockCheck}
                style={{
                  background: 'linear-gradient(90deg, #6a11cb, #2575fc)',
                  color: '#fff',
                  border: 'none',
                  padding: '10px 16px',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  fontWeight: 600,
                  fontSize: '14px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  boxShadow: '0 8px 20px rgba(37,117,252,0.12)',
                  transition: 'all 0.3s ease'
                }}
              >
                <i className="fas fa-save"></i> Save Stock Check
              </button>
            )}
            <button
              onClick={showRecordsList}
              style={{
                background: 'linear-gradient(90deg, #6a11cb, #2575fc)',
                color: '#fff',
                border: 'none',
                padding: '10px 16px',
                borderRadius: '8px',
                cursor: 'pointer',
                fontWeight: 600,
                fontSize: '14px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                boxShadow: '0 8px 20px rgba(37,117,252,0.12)',
                transition: 'all 0.3s ease'
              }}
            >
              <i className="fas fa-arrow-left"></i> Back to List
            </button>
          </div>
        </div>

        {needsSetup && (
          <div style={{
            background: '#fff8e1',
            border: '1px solid #facc15',
            borderRadius: '10px',
            padding: '12px 16px',
            marginBottom: '12px',
            color: '#92400e',
            fontSize: '13px'
          }}>
            <strong>Setup required:</strong> Please add brands for{' '}
            {missingCategoryIds
              .map(id => categories.find(cat => cat.id === id)?.name || id)
              .join(', ')}{' '}
            before saving. Use the <em>+ Add Brand</em> button under each category.
          </div>
        )}

        {/* Category Tabs */}
        <div style={{
          display: 'flex',
          gap: '10px',
          padding: '8px',
          overflow: 'auto',
          width: '100%',
          margin: '12px 0 20px 0'
        }}>
          {categories.map((category) => (
            <button
              key={category.id}
              onClick={() => setActiveCategory(category.id)}
              style={{
                whiteSpace: 'nowrap',
                background: activeCategory === category.id 
                  ? 'linear-gradient(90deg, #6ea8ff, #3366ff)' 
                  : '#ffffff',
                padding: '8px 12px',
                borderRadius: '999px',
                cursor: 'pointer',
                boxShadow: activeCategory === category.id
                  ? '0 8px 22px rgba(51,102,255,0.16)'
                  : '0 2px 6px rgba(0,0,0,0.08)',
                fontWeight: 600,
                color: activeCategory === category.id ? '#fff' : '#333',
                border: '2px solid transparent',
                transition: 'all 0.16s ease',
                flex: '0 0 auto'
              }}
            >
              {category.name}
            </button>
          ))}
        </div>

        {/* Main Card */}
        <div style={{
          background: '#ffffff',
          borderRadius: '12px',
          padding: '18px',
          boxShadow: '0 10px 30px rgba(0,0,0,0.08)'
        }}>
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
            marginBottom: '12px',
            flexWrap: 'wrap'
          }}>
            <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: '#222' }}>
              {activeCategoryName || 'Module'}
            </h2>
            <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
              <input
                type="text"
                placeholder="Search brand name..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                style={{
                  padding: '8px 10px',
                  borderRadius: '8px',
                  border: '1px solid #e5e7eb',
                  outline: 'none',
                  minWidth: '220px',
                  boxShadow: 'inset 0 1px 0 rgba(0,0,0,0.02)',
                  fontSize: '14px'
                }}
              />
              {!isViewMode && (currentRecordId ? hasPermission('stock_check', 'edit') : hasPermission('stock_check', 'create')) && (
                <button
                  onClick={() => setShowAddBrandModal(true)}
                  style={{
                    background: 'linear-gradient(90deg, #42a5f5, #1e88e5)',
                    color: '#fff',
                    border: 'none',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    fontWeight: 700,
                    boxShadow: '0 8px 20px rgba(66,165,245,0.18)',
                    transition: 'all 0.2s ease'
                  }}
                >
                  <i className="fas fa-plus"></i> Add Brand
                </button>
              )}
            </div>
          </div>

          {/* Brand Table */}
          <div 
            style={{ maxHeight: '58vh', overflow: 'auto', paddingRight: '6px' }}
            onWheel={handleWheel}
          >
            {templateLoading ? (
              <div style={{ textAlign: 'center', padding: '40px', color: '#64748b' }}>
                Loading template...
              </div>
            ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={{ position: 'sticky', top: 0, background: '#f8fafc', zIndex: 10, padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef', width: '60px' }}>S.No</th>
                  <th style={{ position: 'sticky', top: 0, background: '#f8fafc', zIndex: 10, padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef', minWidth: '280px', width: '30%' }}>Brand Name</th>
                  <th style={{ position: 'sticky', top: 0, background: '#f8fafc', zIndex: 10, padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef' }}>ML/LTR</th>
                  <th style={{ position: 'sticky', top: 0, background: '#f8fafc', zIndex: 10, padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef' }}>Opening Balance</th>
                  <th style={{ position: 'sticky', top: 0, background: '#f8fafc', zIndex: 10, padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef' }}>Purchase (Receipt)</th>
                  <th style={{ position: 'sticky', top: 0, background: '#f8fafc', zIndex: 10, padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef' }}>Total</th>
                  <th style={{ position: 'sticky', top: 0, background: '#f8fafc', zIndex: 10, padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef' }}>Sales</th>
                  <th style={{ position: 'sticky', top: 0, background: '#f8fafc', zIndex: 10, padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef' }}>Closing Balance</th>
                  <th style={{ position: 'sticky', top: 0, background: '#f8fafc', zIndex: 10, padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef' }}>Invoice Price</th>
                  <th style={{ position: 'sticky', top: 0, background: '#f8fafc', zIndex: 10, padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef' }}>MRP Price</th>
                  <th style={{ position: 'sticky', top: 0, background: '#f8fafc', zIndex: 10, padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef' }}>Selling Price</th>
                  {!isViewMode && (currentRecordId ? hasPermission('stock_check', 'edit') : hasPermission('stock_check', 'create')) && (
                    <th style={{ position: 'sticky', top: 0, background: '#f8fafc', zIndex: 10, padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef' }}>Actions</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {filteredBrands.length === 0 ? (
                  <tr>
                    <td
                      colSpan={isViewMode ? 11 : (currentRecordId ? (hasPermission('stock_check', 'edit') ? 12 : 11) : (hasPermission('stock_check', 'create') ? 12 : 11))}
                      style={{ textAlign: 'center', padding: '32px', color: '#777', fontSize: '12px' }}
                    >
                      {searchTerm ? 'No brands match your search.' : 'No brands found. Use + Add Brand to add.'}
                    </td>
                  </tr>
                ) : (
                  filteredBrands.map((brand, idx) => (
                    <tr key={idx}>
                      <td style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef', fontSize: '14px' }}>{idx + 1}</td>
                      <td style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef', fontSize: '14px' }}>
                        <input
                          type="text"
                          value={brand.name || ''}
                          onChange={(e) => updateBrandField(activeCategoryName, idx, 'name', e.target.value)}
                          readOnly={isViewMode}
                          className={!isViewMode ? 'excel-input' : ''}
                          style={{
                            width: '100%',
                            padding: isViewMode ? '10px 12px' : '6px 8px',
                            border: isViewMode ? '1px solid #e5e7eb' : '1px solid #d1d5db',
                            borderRadius: isViewMode ? '8px' : '2px',
                            outline: 'none',
                            fontSize: '13px',
                            backgroundColor: isViewMode ? '#f9fafb' : 'white',
                            color: isViewMode ? '#6b7280' : '#111827',
                            transition: 'all 0.15s ease',
                            boxSizing: 'border-box'
                          }}
                          onFocus={handleInputFocus}
                          onBlur={handleInputBlur}
                          onKeyDown={(e) => handleInputKeyDown(e, activeCategoryName, idx, 'name', 'size')}
                          onWheel={(e) => e.preventDefault()}
                        />
                      </td>
                      <td style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef', fontSize: '14px' }}>
                        <input
                          type="text"
                          value={brand.size || ''}
                          onChange={(e) => updateBrandField(activeCategoryName, idx, 'size', e.target.value)}
                          readOnly={isViewMode}
                          className={!isViewMode ? 'excel-input' : ''}
                          style={{
                            width: '100%',
                            padding: isViewMode ? '10px 12px' : '6px 8px',
                            border: isViewMode ? '1px solid #e5e7eb' : '1px solid #d1d5db',
                            borderRadius: isViewMode ? '8px' : '2px',
                            outline: 'none',
                            fontSize: '13px',
                            backgroundColor: isViewMode ? '#f9fafb' : 'white',
                            color: isViewMode ? '#6b7280' : '#111827',
                            transition: 'all 0.15s ease',
                            boxSizing: 'border-box'
                          }}
                          onFocus={handleInputFocus}
                          onBlur={handleInputBlur}
                          onKeyDown={(e) => handleInputKeyDown(e, activeCategoryName, idx, 'size', 'openingBalance')}
                          onWheel={(e) => e.preventDefault()}
                        />
                      </td>
                      <td style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef', fontSize: '14px' }}>
                        <input
                          type="number"
                          min="0"
                          value={brand.openingBalance === 0 || brand.openingBalance === null || brand.openingBalance === undefined ? '' : brand.openingBalance}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === '' || val === '-') {
                              updateBrandField(activeCategoryName, idx, 'openingBalance', val === '-' ? '' : val);
                            } else {
                              const parsed = parseInt(val, 10);
                              if (!Number.isNaN(parsed) && parsed >= 0) {
                                updateBrandField(activeCategoryName, idx, 'openingBalance', parsed);
                              }
                            }
                          }}
                          readOnly={isViewMode}
                          placeholder=""
                          className={!isViewMode ? 'excel-input' : ''}
                          style={{
                            width: '100%',
                            padding: isViewMode ? '10px 12px' : '6px 8px',
                            border: isViewMode ? '1px solid #e5e7eb' : '1px solid #d1d5db',
                            borderRadius: isViewMode ? '8px' : '2px',
                            outline: 'none',
                            fontSize: '13px',
                            backgroundColor: isViewMode ? '#f9fafb' : 'white',
                            color: isViewMode ? '#6b7280' : '#111827',
                            transition: 'all 0.15s ease',
                            boxSizing: 'border-box',
                            WebkitAppearance: 'none',
                            MozAppearance: 'textfield',
                            textAlign: 'right'
                          }}
                          onFocus={handleInputFocus}
                          onBlur={handleInputBlur}
                          onKeyDown={(e) => handleInputKeyDown(e, activeCategoryName, idx, 'openingBalance', 'purchase')}
                          onWheel={(e) => e.preventDefault()}
                        />
                      </td>
                      <td style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef', fontSize: '14px' }}>
                        <input
                          type="number"
                          min="0"
                          value={brand.purchase === 0 || brand.purchase === null || brand.purchase === undefined ? '' : brand.purchase}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === '' || val === '-') {
                              updateBrandField(activeCategoryName, idx, 'purchase', val === '-' ? '' : val);
                            } else {
                              const parsed = parseInt(val, 10);
                              if (!Number.isNaN(parsed) && parsed >= 0) {
                                updateBrandField(activeCategoryName, idx, 'purchase', parsed);
                              }
                            }
                          }}
                          readOnly={isViewMode}
                          placeholder=""
                          className={!isViewMode ? 'excel-input' : ''}
                          style={{
                            width: '100%',
                            padding: isViewMode ? '10px 12px' : '6px 8px',
                            border: isViewMode ? '1px solid #e5e7eb' : '1px solid #d1d5db',
                            borderRadius: isViewMode ? '8px' : '2px',
                            outline: 'none',
                            fontSize: '13px',
                            backgroundColor: isViewMode ? '#f9fafb' : 'white',
                            color: isViewMode ? '#6b7280' : '#111827',
                            transition: 'all 0.15s ease',
                            boxSizing: 'border-box',
                            WebkitAppearance: 'none',
                            MozAppearance: 'textfield',
                            textAlign: 'right'
                          }}
                          onFocus={handleInputFocus}
                          onBlur={handleInputBlur}
                          onKeyDown={(e) => handleInputKeyDown(e, activeCategoryName, idx, 'purchase', 'sales')}
                          onWheel={(e) => e.preventDefault()}
                        />
                      </td>
                      <td style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef', fontSize: '14px', color: '#0f172a', fontWeight: 600 }}>
                        {brand.total ?? 0}
                      </td>
                      <td style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef', fontSize: '14px' }}>
                        <input
                          type="number"
                          min="0"
                          value={brand.sales === 0 || brand.sales === null || brand.sales === undefined ? '' : brand.sales}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === '' || val === '-') {
                              updateBrandField(activeCategoryName, idx, 'sales', val === '-' ? '' : val);
                            } else {
                              const parsed = parseInt(val, 10);
                              if (!Number.isNaN(parsed) && parsed >= 0) {
                                updateBrandField(activeCategoryName, idx, 'sales', parsed);
                              }
                            }
                          }}
                          readOnly={isViewMode}
                          placeholder=""
                          className={!isViewMode ? 'excel-input' : ''}
                          style={{
                            width: '100%',
                            padding: isViewMode ? '10px 12px' : '6px 8px',
                            border: isViewMode ? '1px solid #e5e7eb' : '1px solid #d1d5db',
                            borderRadius: isViewMode ? '8px' : '2px',
                            outline: 'none',
                            fontSize: '13px',
                            backgroundColor: isViewMode ? '#f9fafb' : 'white',
                            color: isViewMode ? '#6b7280' : '#111827',
                            transition: 'all 0.15s ease',
                            boxSizing: 'border-box',
                            WebkitAppearance: 'none',
                            MozAppearance: 'textfield',
                            textAlign: 'right'
                          }}
                          onFocus={handleInputFocus}
                          onBlur={handleInputBlur}
                          onKeyDown={(e) => handleInputKeyDown(e, activeCategoryName, idx, 'sales', 'invoicePrice')}
                          onWheel={(e) => e.preventDefault()}
                        />
                      </td>
                      <td style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef', fontSize: '14px', color: '#0f172a', fontWeight: 600 }}>
                        {brand.closingBalance ?? 0}
                      </td>
                      <td style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef', fontSize: '14px' }}>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={brand.invoicePrice === 0 || brand.invoicePrice === null || brand.invoicePrice === undefined ? '' : brand.invoicePrice}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === '') {
                              updateBrandField(activeCategoryName, idx, 'invoicePrice', '');
                            } else {
                              const parsed = parseFloat(val);
                              if (!Number.isNaN(parsed) && parsed >= 0) {
                                updateBrandField(activeCategoryName, idx, 'invoicePrice', parsed);
                              }
                            }
                          }}
                          readOnly={isViewMode}
                          placeholder=""
                          className={!isViewMode ? 'excel-input' : ''}
                          style={{
                            width: '100%',
                            padding: isViewMode ? '10px 12px' : '6px 8px',
                            border: isViewMode ? '1px solid #e5e7eb' : '1px solid #d1d5db',
                            borderRadius: isViewMode ? '8px' : '2px',
                            outline: 'none',
                            fontSize: '13px',
                            backgroundColor: isViewMode ? '#f9fafb' : 'white',
                            color: isViewMode ? '#6b7280' : '#111827',
                            transition: 'all 0.15s ease',
                            boxSizing: 'border-box',
                            WebkitAppearance: 'none',
                            MozAppearance: 'textfield',
                            textAlign: 'right'
                          }}
                          onFocus={handleInputFocus}
                          onBlur={handleInputBlur}
                          onKeyDown={(e) => handleInputKeyDown(e, activeCategoryName, idx, 'invoicePrice', 'mrpPrice')}
                          onWheel={(e) => e.preventDefault()}
                        />
                      </td>
                      <td style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef', fontSize: '14px' }}>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={brand.mrpPrice === 0 || brand.mrpPrice === null || brand.mrpPrice === undefined ? '' : brand.mrpPrice}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === '') {
                              updateBrandField(activeCategoryName, idx, 'mrpPrice', '');
                            } else {
                              const parsed = parseFloat(val);
                              if (!Number.isNaN(parsed) && parsed >= 0) {
                                updateBrandField(activeCategoryName, idx, 'mrpPrice', parsed);
                              }
                            }
                          }}
                          readOnly={isViewMode}
                          placeholder=""
                          className={!isViewMode ? 'excel-input' : ''}
                          style={{
                            width: '100%',
                            padding: isViewMode ? '10px 12px' : '6px 8px',
                            border: isViewMode ? '1px solid #e5e7eb' : '1px solid #d1d5db',
                            borderRadius: isViewMode ? '8px' : '2px',
                            outline: 'none',
                            fontSize: '13px',
                            backgroundColor: isViewMode ? '#f9fafb' : 'white',
                            color: isViewMode ? '#6b7280' : '#111827',
                            transition: 'all 0.15s ease',
                            boxSizing: 'border-box',
                            WebkitAppearance: 'none',
                            MozAppearance: 'textfield',
                            textAlign: 'right'
                          }}
                          onFocus={handleInputFocus}
                          onBlur={handleInputBlur}
                          onKeyDown={(e) => handleInputKeyDown(e, activeCategoryName, idx, 'mrpPrice', 'sellingPrice')}
                          onWheel={(e) => e.preventDefault()}
                        />
                      </td>
                      <td style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef', fontSize: '14px' }}>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={brand.sellingPrice === 0 || brand.sellingPrice === null || brand.sellingPrice === undefined ? '' : brand.sellingPrice}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === '') {
                              updateBrandField(activeCategoryName, idx, 'sellingPrice', '');
                            } else {
                              const parsed = parseFloat(val);
                              if (!Number.isNaN(parsed) && parsed >= 0) {
                                updateBrandField(activeCategoryName, idx, 'sellingPrice', parsed);
                              }
                            }
                          }}
                          readOnly={isViewMode}
                          placeholder=""
                          className={!isViewMode ? 'excel-input' : ''}
                          style={{
                            width: '100%',
                            padding: isViewMode ? '10px 12px' : '6px 8px',
                            border: isViewMode ? '1px solid #e5e7eb' : '1px solid #d1d5db',
                            borderRadius: isViewMode ? '8px' : '2px',
                            outline: 'none',
                            fontSize: '13px',
                            backgroundColor: isViewMode ? '#f9fafb' : 'white',
                            color: isViewMode ? '#6b7280' : '#111827',
                            transition: 'all 0.15s ease',
                            boxSizing: 'border-box',
                            WebkitAppearance: 'none',
                            MozAppearance: 'textfield',
                            textAlign: 'right'
                          }}
                          onFocus={handleInputFocus}
                          onBlur={handleInputBlur}
                          onKeyDown={(e) => handleInputKeyDown(e, activeCategoryName, idx, 'sellingPrice')}
                          onWheel={(e) => e.preventDefault()}
                        />
                      </td>
                      {!isViewMode && (currentRecordId ? hasPermission('stock_check', 'edit') : hasPermission('stock_check', 'create')) && (
                        <td style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef', fontSize: '14px' }}>
                          <button
                            onClick={() => removeBrand(activeCategoryName, idx)}
                            style={{
                              padding: '6px 10px',
                              borderRadius: '6px',
                              border: 'none',
                              color: 'white',
                              fontSize: '12px',
                              cursor: 'pointer',
                              background: '#ef4444',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '4px'
                            }}
                          >
                            <i className="fas fa-trash"></i>
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
            )}
          </div>

          {/* Footer */}
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginTop: '12px',
            gap: '12px',
            flexWrap: 'wrap',
            paddingTop: '12px',
            borderTop: '1px solid #e5e7eb'
          }}>
            <div style={{ fontSize: '12px', color: '#777' }}>
              {isViewMode 
                ? 'Viewing stock check data. Click a tab to view details for each category.'
                : 'Click a tab to switch module. Use + Add Brand to add editable brand & stock fields for the current module.'}
            </div>
          </div>
        </div>

        {/* Add Brand Modal */}
        {showAddBrandModal && (
          <AddBrandModal
            isOpen={showAddBrandModal}
            onClose={() => setShowAddBrandModal(false)}
            onSuccess={handleBrandsAdded}
            categoryId={activeCategory}
            excludeBrandIds={currentBrands.map(b => b.brandId || b.id).filter(Boolean)}
          />
        )}
      </div>
    </div>
    </>
  );
};

export default StockCheckPage;
