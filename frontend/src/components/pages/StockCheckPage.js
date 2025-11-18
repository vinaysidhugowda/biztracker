import React, { useState, useEffect } from 'react';
import axios from 'axios';
import AddBrandModal from '../AddBrandModal';

// Import html2pdf dynamically
let html2pdf;
if (typeof window !== 'undefined') {
  html2pdf = require('html2pdf.js');
}

const StockCheckPage = () => {
  const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000/api';

  // View state: 'list' or 'form'
  const [view, setView] = useState('list');
  const [isViewMode, setIsViewMode] = useState(false);
  const [currentRecordId, setCurrentRecordId] = useState(null);

  // Categories and records
  const [categories, setCategories] = useState([]);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);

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
    if (view === 'list') {
      loadRecords();
    }
  }, [view]);

  useEffect(() => {
    if (view === 'form' && categories.length > 0 && !activeCategory) {
      // Set first category as active
      const firstCategory = categories.find(c => categoryOrder.includes(c.name));
      if (firstCategory) {
        setActiveCategory(firstCategory.id);
      }
    }
  }, [view, categories]);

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
      const token = localStorage.getItem('token');
      const response = await axios.get(`${API_URL}/stock/check-records`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setRecords(response.data.records || []);
    } catch (error) {
      console.error('Error loading records:', error);
    }
  };

  const initializeStockState = () => {
    const state = {};
    categories.forEach(cat => {
      state[cat.name] = [];
    });
    setCurrentStockState(state);
  };

  const createNewStockCheck = () => {
    initializeStockState();
    setIsViewMode(false);
    setCurrentRecordId(null);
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
      setView('form');
      
      // Delete the record (will be recreated on save)
      await axios.delete(`${API_URL}/stock/check-records/${id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      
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
      await axios.delete(`${API_URL}/stock/check-records/${id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      loadRecords();
    } catch (error) {
      console.error('Error deleting record:', error);
      alert('Failed to delete record');
    }
  };

  const saveStockCheck = async () => {
    // Check if there's any data to save
    const hasData = Object.keys(currentStockState).some(categoryName => {
      const brands = currentStockState[categoryName] || [];
      return brands.length > 0;
    });

    if (!hasData) {
      alert('Please add at least one brand before saving the stock check.');
      return;
    }

    // Calculate totals
    let totalCategories = 0;
    let totalBottles = 0;
    
    Object.keys(currentStockState).forEach(categoryName => {
      const categoryBottles = (currentStockState[categoryName] || []).reduce(
        (sum, brand) => sum + (brand.count || 0), 
        0
      );
      if (categoryBottles > 0) {
        totalCategories++;
        totalBottles += categoryBottles;
      }
    });

    try {
      const token = localStorage.getItem('token');
      if (!token) {
        alert('You are not authenticated. Please log in again.');
        return;
      }

      const stockData = {};
      
      // Convert current stock state to format expected by backend
      Object.keys(currentStockState).forEach(categoryName => {
        const brands = (currentStockState[categoryName] || []).filter(brand => brand.name && brand.name.trim());
        if (brands.length > 0) {
          stockData[categoryName] = brands.map(brand => {
            // Ensure proper number conversion - handle empty strings, null, undefined
            const ob = brand.ob !== undefined && brand.ob !== null && brand.ob !== '' 
              ? parseInt(brand.ob) 
              : 0;
            const count = brand.count !== undefined && brand.count !== null && brand.count !== '' 
              ? parseInt(brand.count) 
              : 0;
            const invoicePrice = brand.invoicePrice !== undefined && brand.invoicePrice !== null && brand.invoicePrice !== '' 
              ? parseFloat(brand.invoicePrice) 
              : 0;
            const mrpPrice = brand.mrpPrice !== undefined && brand.mrpPrice !== null && brand.mrpPrice !== '' 
              ? parseFloat(brand.mrpPrice) 
              : 0;
            const sellingPrice = brand.sellingPrice !== undefined && brand.sellingPrice !== null && brand.sellingPrice !== '' 
              ? parseFloat(brand.sellingPrice) 
              : 0;
            
            return {
              name: brand.name.trim(),
              size: brand.size || '750ml',
              ob: isNaN(ob) ? 0 : ob,
              count: isNaN(count) ? 0 : count,
              invoicePrice: isNaN(invoicePrice) ? 0 : invoicePrice,
              mrpPrice: isNaN(mrpPrice) ? 0 : mrpPrice,
              sellingPrice: isNaN(sellingPrice) ? 0 : sellingPrice
            };
          });
        }
      });

      // Ensure stock_data is not empty
      if (Object.keys(stockData).length === 0) {
        alert('Please add at least one brand with a name before saving.');
        return;
      }

      const payload = {
        check_date: new Date().toISOString().split('T')[0],
        stock_data: stockData,
        total_categories: totalCategories,
        total_bottles: totalBottles,
        status: 'Completed'
      };

      console.log('Saving stock check with payload:', payload);

      await axios.post(
        `${API_URL}/stock/check-records`,
        payload,
        { headers: { Authorization: `Bearer ${token}` } }
      );

      alert('Stock check saved successfully!');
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

  const handleBrandsAdded = (selectedBrands) => {
    if (!activeCategory) return;
    
    const category = categories.find(c => c.id === activeCategory);
    if (!category) return;

    const currentBrands = currentStockState[category.name] || [];
    const newBrands = selectedBrands.map(brand => ({
      id: brand.id,
      name: brand.name,
      size: brand.size || '750ml',
      ob: brand.ob || 0,
      count: 0,
      invoicePrice: brand.invoice_price || 0,
      mrpPrice: brand.mrp_price || 0,
      sellingPrice: brand.selling_price || 0
    }));

    setCurrentStockState(prev => ({
      ...prev,
      [category.name]: [...currentBrands, ...newBrands]
    }));
  };

  const removeBrand = (categoryName, index) => {
    setCurrentStockState(prev => {
      const categoryBrands = [...(prev[categoryName] || [])];
      categoryBrands.splice(index, 1);
      return {
        ...prev,
        [categoryName]: categoryBrands
      };
    });
  };

  const updateBrandField = (categoryName, index, field, value) => {
    setCurrentStockState(prev => {
      const categoryBrands = [...(prev[categoryName] || [])];
      categoryBrands[index] = {
        ...categoryBrands[index],
        [field]: value
      };
      return {
        ...prev,
        [categoryName]: categoryBrands
      };
    });
  };

  // Normalize stock data to ensure consistent field names (camelCase) and proper number conversion
  const normalizeStockData = (stockData) => {
    if (!stockData || typeof stockData !== 'object') {
      return {};
    }

    const normalized = {};
    Object.keys(stockData).forEach(categoryName => {
      if (Array.isArray(stockData[categoryName])) {
        normalized[categoryName] = stockData[categoryName].map(brand => {
          // Helper function to safely convert to number
          const toNumber = (value, defaultValue = 0) => {
            if (value === undefined || value === null || value === '') {
              return defaultValue;
            }
            const num = typeof value === 'number' ? value : parseFloat(value);
            return isNaN(num) ? defaultValue : num;
          };

          // Helper function to safely convert to integer
          const toInt = (value, defaultValue = 0) => {
            if (value === undefined || value === null || value === '') {
              return defaultValue;
            }
            const num = typeof value === 'number' ? value : parseInt(value);
            return isNaN(num) ? defaultValue : num;
          };

          return {
            id: brand.id || null,
            name: brand.name || '',
            size: brand.size || '750ml',
            ob: toInt(brand.ob !== undefined ? brand.ob : brand.ob_value),
            count: toInt(brand.count),
            invoicePrice: toNumber(brand.invoicePrice !== undefined ? brand.invoicePrice : brand.invoice_price),
            mrpPrice: toNumber(brand.mrpPrice !== undefined ? brand.mrpPrice : brand.mrp_price),
            sellingPrice: toNumber(brand.sellingPrice !== undefined ? brand.sellingPrice : brand.selling_price)
          };
        });
      } else {
        normalized[categoryName] = stockData[categoryName];
      }
    });
    return normalized;
  };

  const getCategoryTotals = (categoryName) => {
    const brands = currentStockState[categoryName] || [];
    return brands.reduce((sum, brand) => sum + (brand.count || 0), 0);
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
      totals[cat] = brands.reduce((sum, brand) => {
        // Ensure count is a number
        let count = 0;
        if (brand && typeof brand === 'object') {
          count = brand.count !== undefined && brand.count !== null 
            ? (typeof brand.count === 'number' ? brand.count : parseInt(brand.count) || 0)
            : 0;
        }
        return sum + count;
      }, 0);
    });
    
    return totals;
  };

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
            const count = brand.count !== undefined && brand.count !== null ? brand.count : 0;
            return sum + count;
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
            const categoryBottles = brands.reduce((sum, brand) => sum + (brand.count || 0), 0);
            content += `<h2>${category} (Total Bottles: ${categoryBottles})</h2>`;
            content += `
              <table>
                <thead>
                  <tr>
                    <th>Brand Name</th>
                    <th>Size</th>
                    <th>OB</th>
                    <th>Total Bottles</th>
                    <th>Invoice Price</th>
                    <th>MRP Price</th>
                    <th>Selling Price</th>
                  </tr>
                </thead>
                <tbody>
            `;
            
            let catTotalOB = 0;
            let catTotalCount = 0;
            let catTotalInvoiceValue = 0;
            let catTotalMRPValue = 0;
            let catTotalSellingValue = 0;

            brands.forEach(brand => {
              // Show all brands with names, regardless of count value
              // Data is already normalized to camelCase
              const ob = brand.ob !== undefined && brand.ob !== null ? brand.ob : 0;
              const count = brand.count !== undefined && brand.count !== null ? brand.count : 0;
              const invoicePrice = brand.invoicePrice !== undefined && brand.invoicePrice !== null ? brand.invoicePrice : 0;
              const mrpPrice = brand.mrpPrice !== undefined && brand.mrpPrice !== null ? brand.mrpPrice : 0;
              const sellingPrice = brand.sellingPrice !== undefined && brand.sellingPrice !== null ? brand.sellingPrice : 0;

              content += `
                <tr>
                  <td>${brand.name || ''}</td>
                  <td>${brand.size || '750ml'}</td>
                  <td>${ob}</td>
                  <td>${count}</td>
                  <td>${invoicePrice.toFixed(2)}</td>
                  <td>${mrpPrice.toFixed(2)}</td>
                  <td>${sellingPrice.toFixed(2)}</td>
                </tr>
              `;

              catTotalOB += ob;
              catTotalCount += count;
              catTotalInvoiceValue += (invoicePrice * count);
              catTotalMRPValue += (mrpPrice * count);
              catTotalSellingValue += (sellingPrice * count);
            });
            
            content += `
                <tr class="total-row">
                  <td colspan="2" style="text-align: right;"><strong>Category Total:</strong></td>
                  <td><strong>${catTotalOB}</strong></td>
                  <td><strong>${catTotalCount}</strong></td>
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
                  {records.map((record, index) => {
                    const categoryTotals = getRecordCategoryTotals(record);
                    const recordTotal = Object.values(categoryTotals).reduce((sum, val) => sum + val, 0);
                    return (
                      <tr key={record.id}>
                        <td style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef', fontSize: '14px' }}>{index + 1}</td>
                        <td style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef', fontSize: '14px' }}>{record.check_date}</td>
                        {categoryOrder.map(cat => (
                          <td key={cat} style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef', fontSize: '14px' }}>{categoryTotals[cat]}</td>
                        ))}
                        <td style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef', fontSize: '14px', fontWeight: 'bold' }}>{recordTotal}</td>
                        <td style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef', fontSize: '14px' }}>
                          <div style={{ display: 'flex', gap: '8px' }}>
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
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Stock Check Form View
  const activeCategoryName = categories.find(c => c.id === activeCategory)?.name || '';
  const currentBrands = currentStockState[activeCategoryName] || [];
  const filteredBrands = currentBrands.filter(brand =>
    brand.name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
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
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
            {!isViewMode && (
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
              {!isViewMode && (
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
          <div style={{ maxHeight: '58vh', overflow: 'auto', paddingRight: '6px' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={{ position: 'sticky', top: 0, background: '#f8fafc', zIndex: 10, padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef' }}>S.No</th>
                  <th style={{ position: 'sticky', top: 0, background: '#f8fafc', zIndex: 10, padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef', width: '25%', minWidth: '200px' }}>Brand Name</th>
                  <th style={{ position: 'sticky', top: 0, background: '#f8fafc', zIndex: 10, padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef' }}>ML/LTR</th>
                  <th style={{ position: 'sticky', top: 0, background: '#f8fafc', zIndex: 10, padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef' }}>OB (Previous)</th>
                  <th style={{ position: 'sticky', top: 0, background: '#f8fafc', zIndex: 10, padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef' }}>Total Bottles</th>
                  <th style={{ position: 'sticky', top: 0, background: '#f8fafc', zIndex: 10, padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef' }}>Invoice Price</th>
                  <th style={{ position: 'sticky', top: 0, background: '#f8fafc', zIndex: 10, padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef' }}>MRP Price</th>
                  <th style={{ position: 'sticky', top: 0, background: '#f8fafc', zIndex: 10, padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef' }}>Selling Price</th>
                  {!isViewMode && (
                    <th style={{ position: 'sticky', top: 0, background: '#f8fafc', zIndex: 10, padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef' }}>Actions</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {filteredBrands.length === 0 ? (
                  <tr>
                    <td colSpan={isViewMode ? 8 : 9} style={{ textAlign: 'center', padding: '32px', color: '#777', fontSize: '12px' }}>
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
                          style={{
                            width: '100%',
                            padding: '8px',
                            border: isViewMode ? '1px solid #e5e7eb' : '1px solid #d0d7de',
                            borderRadius: '6px',
                            outline: 'none',
                            fontSize: '14px',
                            backgroundColor: isViewMode ? '#f9fafb' : 'white',
                            color: isViewMode ? '#6b7280' : '#222'
                          }}
                        />
                      </td>
                      <td style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef', fontSize: '14px' }}>
                        <input
                          type="text"
                          value={brand.size || ''}
                          onChange={(e) => updateBrandField(activeCategoryName, idx, 'size', e.target.value)}
                          readOnly={isViewMode}
                          style={{
                            width: '100%',
                            padding: '8px',
                            border: isViewMode ? '1px solid #e5e7eb' : '1px solid #d0d7de',
                            borderRadius: '6px',
                            outline: 'none',
                            fontSize: '14px',
                            backgroundColor: isViewMode ? '#f9fafb' : 'white',
                            color: isViewMode ? '#6b7280' : '#222'
                          }}
                        />
                      </td>
                      <td style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef', fontSize: '14px' }}>
                        <input
                          type="number"
                          min="0"
                          value={brand.ob !== undefined && brand.ob !== null ? brand.ob : ''}
                          onChange={(e) => updateBrandField(activeCategoryName, idx, 'ob', parseInt(e.target.value) || 0)}
                          readOnly={isViewMode}
                          placeholder="0"
                          style={{
                            width: '100%',
                            padding: '8px',
                            border: isViewMode ? '1px solid #e5e7eb' : '1px solid #d0d7de',
                            borderRadius: '6px',
                            outline: 'none',
                            fontSize: '14px',
                            backgroundColor: isViewMode ? '#f9fafb' : 'white',
                            color: isViewMode ? '#6b7280' : '#222'
                          }}
                        />
                      </td>
                      <td style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef', fontSize: '14px' }}>
                        <input
                          type="number"
                          min="0"
                          value={brand.count !== undefined && brand.count !== null ? brand.count : ''}
                          onChange={(e) => updateBrandField(activeCategoryName, idx, 'count', parseInt(e.target.value) || 0)}
                          readOnly={isViewMode}
                          placeholder="0"
                          style={{
                            width: '100%',
                            padding: '8px',
                            border: isViewMode ? '1px solid #e5e7eb' : '1px solid #d0d7de',
                            borderRadius: '6px',
                            outline: 'none',
                            fontSize: '14px',
                            backgroundColor: isViewMode ? '#f9fafb' : 'white',
                            color: isViewMode ? '#6b7280' : '#222'
                          }}
                        />
                      </td>
                      <td style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef', fontSize: '14px' }}>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={brand.invoicePrice !== undefined && brand.invoicePrice !== null ? brand.invoicePrice : ''}
                          onChange={(e) => updateBrandField(activeCategoryName, idx, 'invoicePrice', parseFloat(e.target.value) || 0)}
                          readOnly={isViewMode}
                          placeholder="0.00"
                          style={{
                            width: '100%',
                            padding: '8px',
                            border: isViewMode ? '1px solid #e5e7eb' : '1px solid #d0d7de',
                            borderRadius: '6px',
                            outline: 'none',
                            fontSize: '14px',
                            backgroundColor: isViewMode ? '#f9fafb' : 'white',
                            color: isViewMode ? '#6b7280' : '#222'
                          }}
                        />
                      </td>
                      <td style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef', fontSize: '14px' }}>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={brand.mrpPrice !== undefined && brand.mrpPrice !== null ? brand.mrpPrice : ''}
                          onChange={(e) => updateBrandField(activeCategoryName, idx, 'mrpPrice', parseFloat(e.target.value) || 0)}
                          readOnly={isViewMode}
                          placeholder="0.00"
                          style={{
                            width: '100%',
                            padding: '8px',
                            border: isViewMode ? '1px solid #e5e7eb' : '1px solid #d0d7de',
                            borderRadius: '6px',
                            outline: 'none',
                            fontSize: '14px',
                            backgroundColor: isViewMode ? '#f9fafb' : 'white',
                            color: isViewMode ? '#6b7280' : '#222'
                          }}
                        />
                      </td>
                      <td style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '1px solid #e6e9ef', fontSize: '14px' }}>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={brand.sellingPrice !== undefined && brand.sellingPrice !== null ? brand.sellingPrice : ''}
                          onChange={(e) => updateBrandField(activeCategoryName, idx, 'sellingPrice', parseFloat(e.target.value) || 0)}
                          readOnly={isViewMode}
                          placeholder="0.00"
                          style={{
                            width: '100%',
                            padding: '8px',
                            border: isViewMode ? '1px solid #e5e7eb' : '1px solid #d0d7de',
                            borderRadius: '6px',
                            outline: 'none',
                            fontSize: '14px',
                            backgroundColor: isViewMode ? '#f9fafb' : 'white',
                            color: isViewMode ? '#6b7280' : '#222'
                          }}
                        />
                      </td>
                      {!isViewMode && (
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
            excludeBrandIds={currentBrands.map(b => b.id).filter(Boolean)}
          />
        )}
      </div>
    </div>
  );
};

export default StockCheckPage;
