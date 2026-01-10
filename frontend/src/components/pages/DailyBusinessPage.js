import React, { useState, useEffect, useCallback, useRef } from 'react';
import api from '../../utils/api';
import { jsPDF } from 'jspdf';
import { useAuth } from '../../context/AuthContext';
import { getErrorMessage, formatRupee, formatDate, parseNum } from '../../utils/errorHandler';

const DailyBusinessPage = ({ navigationParams, onNavigationComplete }) => {
  const { hasPermission } = useAuth();

  // Form state
  const [showForm, setShowForm] = useState(false);
  const [editingRecord, setEditingRecord] = useState(null);
  const [viewingRecord, setViewingRecord] = useState(null);
  const [formData, setFormData] = useState({
    business_date: new Date().toISOString().split('T')[0],
    opening_balance: '',
    cash: '',
    gpay: '',
    debit_card: '',
    credit_card: '',
    excise_person: '',
    police_person: '',
    food: '',
    salary_payment: '',
    other_expenses: '',
    cash_received: ''
  });
  const initialExpenseRows = [
    { reason: 'Salary Payment', amount: '' },
    { reason: 'Food Expense', amount: '' }
  ];
  const [expenses, setExpenses] = useState(initialExpenseRows);

  // Records state
  const [records, setRecords] = useState([]);
  const [filteredRecords, setFilteredRecords] = useState([]);
  const [loading, setLoading] = useState(false);
  const [rateLimited, setRateLimited] = useState(false);
  const retryCountRef = useRef(0);
  const loadingRef = useRef(false); // Prevent concurrent calls
  
  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 5;

  // Filter state
  const [showFilters, setShowFilters] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [searchTerm, setSearchTerm] = useState('');

  // Summary state
  const [summary, setSummary] = useState({
    totalIncome: 0,
    totalExpenses: 0,
    netProfit: 0,
    closingBalance: 0
  });

  const [openingBalanceMeta, setOpeningBalanceMeta] = useState({
    autoApplied: false,
    sourceDate: null,
    loading: false,
    error: null
  });

  // Track latest date for consecutive date restriction
  const [latestDate, setLatestDate] = useState(null);

  // Load records on mount
  useEffect(() => {
    // Load all records on mount - client-side filtering will handle date filters
    // This avoids multiple API calls when navigating from dashboard
    if (!loadingRef.current) {
      loadRecords();
    }
  }, []); // Only run once on mount

  // Handle navigation parameters from dashboard
  useEffect(() => {
    if (navigationParams?.filterDate) {
      // Set date filters - client-side filtering will handle showing the right records
      const filterDate = navigationParams.filterDate;
      setStartDate(filterDate);
      setEndDate(filterDate);
      // If records are already loaded, filters will apply automatically
      // If not loaded yet, wait for loadRecords to complete then filters will apply
    }
  }, [navigationParams?.filterDate]); // Only update filters if filterDate changes

  // Handle record highlighting from navigation params
  useEffect(() => {
    if (navigationParams?.recordId) {
      // Wait for records to load, then highlight
      const timer = setTimeout(() => {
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
      }, 1000); // Wait 1 second for records to load
      
      return () => clearTimeout(timer);
    } else if (navigationParams && onNavigationComplete) {
      // Clear params if no recordId
      const timer = setTimeout(() => onNavigationComplete(), 500);
      return () => clearTimeout(timer);
    }
  }, [navigationParams?.recordId, filteredRecords.length]); // Wait for records to be filtered

  // Apply filters when they change
  useEffect(() => {
    applyFilters();
    setCurrentPage(1); // Reset to first page when filters change
  }, [records, startDate, endDate, searchTerm]);

  useEffect(() => {
    setSummary(calculateSummary(filteredRecords));
  }, [filteredRecords]);

  // Pagination calculations
  const totalPages = Math.ceil(filteredRecords.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const paginatedRecords = filteredRecords.slice(startIndex, endIndex);

  const fetchOpeningBalance = useCallback(async (date) => {
    if (!date || editingRecord) {
      setOpeningBalanceMeta(prev => ({
        autoApplied: false,
        sourceDate: null,
        loading: false,
        error: null
      }));
      return;
    }

    try {
      setOpeningBalanceMeta(prev => ({
        ...prev,
        loading: true,
        error: null
      }));

      const response = await api.get('/daily-business/opening-balance', {
        params: { business_date: date }
      });

      const { opening_balance, source_date } = response.data || {};

      if (opening_balance === null || opening_balance === undefined) {
        setFormData(prev => ({
          ...prev,
          opening_balance: ''
        }));
        setOpeningBalanceMeta({
          autoApplied: false,
          sourceDate: null,
          loading: false,
          error: null
        });
        return;
      }

      setFormData(prev => ({
        ...prev,
        opening_balance: Number(opening_balance).toFixed(2)
      }));
      setOpeningBalanceMeta({
        autoApplied: true,
        sourceDate: source_date,
        loading: false,
        error: null
      });
    } catch (error) {
      const errorMessage = getErrorMessage(error);
      setOpeningBalanceMeta({
        autoApplied: false,
        sourceDate: null,
        loading: false,
        error: errorMessage
      });
    }
  }, [editingRecord]);

  useEffect(() => {
    if (showForm && !editingRecord) {
      fetchOpeningBalance(formData.business_date);
    }
  }, [showForm, editingRecord, formData.business_date, fetchOpeningBalance]);

  const loadRecords = async (startDateParam = null, endDateParam = null) => {
    // Prevent concurrent calls
    if (loadingRef.current) {
      return;
    }

    try {
      loadingRef.current = true;
      setLoading(true);
      
      // Build query parameters
      const params = {};
      if (startDateParam) {
        params.startDate = startDateParam;
      }
      if (endDateParam) {
        params.endDate = endDateParam;
      }
      
      const response = await api.get('/daily-business', {
        params: params
      });
      
      if (response.data && response.data.records) {
        const sortedRecords = response.data.records.sort((a, b) => 
          new Date(b.business_date) - new Date(a.business_date)
        );
        setRecords(sortedRecords);
        setFilteredRecords(sortedRecords);
        
        // Find latest date for consecutive date restriction
        if (sortedRecords.length > 0) {
          const dates = sortedRecords.map(r => r.business_date).sort();
          setLatestDate(dates[dates.length - 1]); // Latest date (last in sorted array)
        } else {
          setLatestDate(null);
        }
        
        // Reset retry count and rate limit flag on successful load
        retryCountRef.current = 0;
        setRateLimited(false);
      } else {
        // No records found
        setRecords([]);
        setFilteredRecords([]);
        setLatestDate(null);
        // Reset retry count even if no records found
        retryCountRef.current = 0;
      }
    } catch (error) {
      console.error('Error loading records:', error);
      const errorMessage = getErrorMessage(error);
      
      // Handle 429 rate limit errors - DO NOT RETRY automatically
      // This prevents making the rate limit problem worse
      if (error.response?.status === 429) {
        console.error('Rate limit exceeded. Please wait a few minutes before trying again.');
        console.error('The server allows 100 requests per 15 minutes. Please reduce the number of requests.');
        setRateLimited(true);
        // Auto-clear rate limit message after 15 minutes
        setTimeout(() => {
          setRateLimited(false);
        }, 15 * 60 * 1000);
        retryCountRef.current = 0;
      } else {
        // Reset retry count and rate limit flag on other errors
        retryCountRef.current = 0;
        setRateLimited(false);
      }
      
      console.error('Load records error:', errorMessage);
      // Don't show alert for load errors, just log them
    } finally {
      setLoading(false);
      loadingRef.current = false;
    }
  };

  const calculateSummary = (data = []) => {
    return data.reduce((acc, record) => {
      // Business income without opening balance
      const businessIncome = (parseFloat(record.cash || 0) + parseFloat(record.gpay || 0) + 
                              parseFloat(record.debit_card || 0) + parseFloat(record.credit_card || 0));
      acc.totalIncome += businessIncome;
      acc.totalExpenses += parseFloat(record.total_expenses) || 0;
      // Net profit from database (already calculated correctly: businessIncome - expenses)
      acc.netProfit += parseFloat(record.net_profit) || 0;
      acc.closingBalance += parseFloat(record.closing_balance) || 0;
      return acc;
    }, { totalIncome: 0, totalExpenses: 0, netProfit: 0, closingBalance: 0 });
  };

  const applyFilters = () => {
    let filtered = [...records];

    // Date filter - compare date strings directly (YYYY-MM-DD format)
    if (startDate || endDate) {
      filtered = filtered.filter(record => {
        const recordDate = record.business_date?.split('T')[0] || record.business_date;
        if (!recordDate) return false;
        
        // If both start and end dates are the same, do exact match
        if (startDate && endDate && startDate === endDate) {
          return recordDate === startDate;
        }
        
        // Otherwise, do range filtering
        if (startDate && recordDate < startDate) return false;
        if (endDate && recordDate > endDate) return false;
        
        return true;
      });
    }

    // Search filter
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      filtered = filtered.filter(record => {
        const date = new Date(record.business_date).toLocaleDateString();
        return (
          date.toLowerCase().includes(term) ||
          formatRupee(record.opening_balance).toLowerCase().includes(term) ||
          formatRupee(record.total_income).toLowerCase().includes(term) ||
          formatRupee(record.total_expenses).toLowerCase().includes(term) ||
          formatRupee(record.net_profit).toLowerCase().includes(term) ||
          formatRupee(record.closing_balance).toLowerCase().includes(term)
        );
      });
    }

    setFilteredRecords(filtered);
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    
    // Validate consecutive date selection for new entries (not editing)
    if (name === 'business_date' && !editingRecord && latestDate) {
      const selectedDate = new Date(value);
      const latestDateObj = new Date(latestDate);
      // Set time to start of day for comparison
      selectedDate.setHours(0, 0, 0, 0);
      latestDateObj.setHours(0, 0, 0, 0);
      
      // Calculate the next consecutive date (latest date + 1 day)
      const nextConsecutiveDate = new Date(latestDateObj);
      nextConsecutiveDate.setDate(nextConsecutiveDate.getDate() + 1);
      nextConsecutiveDate.setHours(0, 0, 0, 0);
      
      // Check if selected date is not the next consecutive date
      if (selectedDate.getTime() !== nextConsecutiveDate.getTime()) {
        const nextDateStr = nextConsecutiveDate.toISOString().split('T')[0];
        alert(`You must enter dates consecutively. The last entry was on ${new Date(latestDate).toLocaleDateString()}. Please select the next day: ${new Date(nextDateStr).toLocaleDateString()}`);
        // Reset to the next consecutive date
        setFormData(prev => ({
          ...prev,
          business_date: nextDateStr
        }));
        return; // Don't update with the invalid date
      }
    }
    
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const parseExpenseDetails = (details) => {
    if (Array.isArray(details)) return details;
    if (typeof details === 'string') {
      try {
        const parsed = JSON.parse(details);
        if (Array.isArray(parsed)) return parsed;
      } catch (e) {
        return [];
      }
    }
    return [];
  };

  const sanitizeExpenseRows = (rows = []) => {
    if (!Array.isArray(rows)) return [];
    const limitReasonWords = (text = '', maxWords = 100) => {
      const words = text.toString().trim().split(/\s+/);
      return words.slice(0, maxWords).join(' ');
    };
    return rows
      .map(row => {
        const reason = limitReasonWords(row.reason || row.name || '');
        const amount = parseNum(row.amount);
        return {
          reason: reason.trim(),
          amount: Number.isFinite(amount) && amount >= 0 ? amount : 0
        };
      })
      .filter(row => row.reason || row.amount > 0);
  };

  const getExpenseTotal = (rows = []) => {
    return sanitizeExpenseRows(rows).reduce((sum, row) => sum + (parseNum(row.amount) || 0), 0);
  };

  const handleExpenseChange = (index, field, value) => {
    setExpenses(prev => {
      const next = [...prev];
      const updated = { ...(next[index] || { reason: '', amount: '' }) };
      if (field === 'reason') {
        // Allow spaces - just limit total length to prevent abuse
        updated[field] = value.toString().slice(0, 200);
      } else {
        updated[field] = value;
      }
      next[index] = updated;
      return next;
    });
  };

  const addExpenseRow = () => {
    setExpenses(prev => [...prev, { reason: '', amount: '' }]);
  };

  const removeExpenseRow = (index) => {
    if (index === 0 || index === 1) return; // keep Salary and Food rows
    setExpenses(prev => {
      const next = prev.filter((_, idx) => idx !== index);
      return next.length ? next : [{ reason: '', amount: '' }];
    });
  };


  const calculateTotals = () => {
    const opening = parseNum(formData.opening_balance);
    const cash = parseNum(formData.cash);
    const gpay = parseNum(formData.gpay);
    const debit = parseNum(formData.debit_card);
    const credit = parseNum(formData.credit_card);
    const expenseTotal = getExpenseTotal(expenses);
    const cashReceived = parseNum(formData.cash_received);

    const businessIncome = cash + gpay + debit + credit; // Without opening balance
    const totalIncome = opening + businessIncome;
    const totalExpenses = expenseTotal;
    // Net profit = Business Income - Expenses (excluding opening balance)
    const netProfit = businessIncome - totalExpenses;
    // Closing balance = Opening balance + Cash sales - Total Expenses
    const closing = opening + cash - totalExpenses;
    // Opening balance for next day = Closing balance - Cash received
    const nextDayOpening = closing - cashReceived;

    return {
      businessIncome,
      totalIncome,
      totalExpenses,
      netProfit,
      closing,
      nextDayOpening
    };
  };


  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const totals = calculateTotals();

      const cleanedExpenses = sanitizeExpenseRows(expenses);

      const payload = {
        business_date: formData.business_date,
        opening_balance: parseNum(formData.opening_balance),
        cash: parseNum(formData.cash),
        gpay: parseNum(formData.gpay),
        debit_card: parseNum(formData.debit_card),
        credit_card: parseNum(formData.credit_card),
        expenses: cleanedExpenses,
        other_expenses: totals.totalExpenses
      };

      if (editingRecord) {
        await api.put(`/daily-business/${editingRecord.id}`, payload);
        alert('Record updated successfully!');
      } else {
        await api.post('/daily-business', payload);
        alert('Record created successfully!');
      }

      resetForm();
      loadRecords();
    } catch (error) {
      console.error('Error submitting:', error);
      const errorMessage = getErrorMessage(error);
      alert(errorMessage);
    }
  };

  const resetForm = () => {
    // Set default date to next consecutive date if latestDate exists, otherwise today
    let defaultDate = new Date().toISOString().split('T')[0];
    if (latestDate) {
      const nextDate = new Date(latestDate);
      nextDate.setDate(nextDate.getDate() + 1);
      defaultDate = nextDate.toISOString().split('T')[0];
    }
    
    setFormData({
      business_date: defaultDate,
      opening_balance: '',
      cash: '',
      gpay: '',
      debit_card: '',
      credit_card: '',
      excise_person: '',
      police_person: '',
      food: '',
      salary_payment: '',
      other_expenses: '',
      cash_received: ''
    });
    setExpenses(initialExpenseRows);
    setEditingRecord(null);
    setShowForm(false);
    setOpeningBalanceMeta({
      autoApplied: false,
      sourceDate: null,
      loading: false,
      error: null
    });
  };

  const buildExpensesFromRecord = (record) => {
    if (!record) return initialExpenseRows;
    const existing = parseExpenseDetails(record.other_expenses_details);
    const mapped = existing.map(item => ({
      reason: item.reason || item.name || '',
      amount: item.amount ?? ''
    }));

    const ensureMandatory = (list) => {
      const hasSalary = list.some(item => (item.reason || '').toLowerCase() === 'salary payment');
      const hasFood = list.some(item => (item.reason || '').toLowerCase() === 'food expense');
      const next = [...list];
      if (!hasSalary) next.unshift({ reason: 'Salary Payment', amount: '' });
      if (!hasFood) next.unshift({ reason: 'Food Expense', amount: '' });
      return next;
    };

    if (mapped.length) {
      return ensureMandatory(mapped);
    }

    const legacy = [
      { reason: 'Excise Person', amount: record.excise_person },
      { reason: 'Police Person', amount: record.police_person },
      { reason: 'Food', amount: record.food },
      { reason: 'Salary Payment', amount: record.salary_payment },
      { reason: 'Other Expenses', amount: record.other_expenses }
    ].filter(item => parseNum(item.amount) > 0);

    return ensureMandatory(legacy.length ? legacy : []);
  };

  const handleEdit = (record) => {
    setFormData({
      business_date: record.business_date,
      opening_balance: record.opening_balance || '',
      cash: record.cash || '',
      gpay: record.gpay || '',
      debit_card: record.debit_card || '',
      credit_card: record.credit_card || '',
      excise_person: record.excise_person || '',
      police_person: record.police_person || '',
      food: record.food || '',
      salary_payment: record.salary_payment || '',
      other_expenses: record.other_expenses || '',
      cash_received: record.cash_received || ''
    });
    setExpenses(buildExpensesFromRecord(record));
    setEditingRecord(record);
    setShowForm(true);
    setOpeningBalanceMeta({
      autoApplied: false,
      sourceDate: null,
      loading: false,
      error: null
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this record?')) return;

    try {
      await api.delete(`/daily-business/${id}`);
      alert('Record deleted successfully!');
      loadRecords();
    } catch (error) {
      console.error('Error deleting:', error);
      const errorMessage = getErrorMessage(error);
      alert(errorMessage);
    }
  };

  const handleView = (record) => {
    setViewingRecord(record);
  };

  const closeViewModal = () => {
    setViewingRecord(null);
  };

  const formatAmountForPdf = (value) => {
    return `INR ${Number(value || 0).toFixed(2)}`;
  };

  // Prevent wheel and arrow key events on number inputs
  const handleNumberInputWheel = (e) => {
    e.target.blur();
  };

  const handleNumberInputKeyDown = (e) => {
    if (['ArrowUp', 'ArrowDown'].includes(e.key)) {
      e.preventDefault();
    }
  };

  const generatePDF = (data, filename) => {
    const doc = new jsPDF();
    
    doc.setProperties({
      title: 'Business Records',
      subject: 'Daily Business Records',
      author: 'BizTracker Pro',
      keywords: 'business, income, expenses, profit',
      creator: 'BizTracker Pro'
    });

    let yPos = 20;

    if (!Array.isArray(data)) {
      // Single record
      doc.setFontSize(20);
      doc.setTextColor(15, 43, 87);
      doc.text('Daily Business Record', 105, yPos, { align: 'center' });
      yPos += 15;

      doc.setFontSize(12);
      doc.setTextColor(100, 100, 100);
      doc.text(`Date: ${formatDate(data.business_date)}`, 105, yPos, { align: 'center' });
      yPos += 20;

      const tableX = 10;
      const colWidths = [120, 70];
      const rowHeight = 7;
      const totalWidth = colWidths.reduce((a, b) => a + b, 0);

      const expenseRows = (() => {
        const list = parseExpenseDetails(data.other_expenses_details);
        if (list.length) {
        const mapped = list.map(item => [
          item.reason || item.name || 'Expense',
          formatAmountForPdf(item.amount)
        ]);
          mapped.push(['Total Expenses', formatAmountForPdf(data.total_expenses || data.other_expenses)]);
          return mapped;
        }

        return [
          ['Total Expenses', formatAmountForPdf(data.total_expenses || data.other_expenses)]
        ];
      })();

      // Calculate values for PDF
      const openingBalance = parseFloat(data.opening_balance || 0);
      const cash = parseFloat(data.cash || 0);
      const gpay = parseFloat(data.gpay || 0);
      const debitCard = parseFloat(data.debit_card || 0);
      const creditCard = parseFloat(data.credit_card || 0);
      const businessIncome = cash + gpay + debitCard + creditCard;
      const totalBusinessIncome = openingBalance + businessIncome;
      const totalExpenses = parseFloat(data.total_expenses || data.other_expenses || 0);
      // Net profit = Business Income - Expenses (excluding opening balance)
      // Use stored net_profit if available, otherwise calculate it
      const netProfit = data.net_profit !== undefined ? parseFloat(data.net_profit || 0) : (businessIncome - totalExpenses);

      const sections = [
        {
          title: 'INCOME DETAILS',
          color: [220, 255, 220],
          textColor: [0, 100, 0],
          rows: [
            ['Opening Balance (cash available in store)', formatAmountForPdf(data.opening_balance)],
            ['Cash Sales', formatAmountForPdf(data.cash)],
            ['GPay Transactions', formatAmountForPdf(data.gpay)],
            ['Debit Card Payments', formatAmountForPdf(data.debit_card)],
            ['Credit Card Payments', formatAmountForPdf(data.credit_card)],
            ['Total Business Income', formatAmountForPdf(totalBusinessIncome)]
          ]
        },
        {
          title: 'EXPENSE DETAILS',
          color: [255, 220, 220],
          textColor: [150, 0, 0],
          rows: expenseRows
        },
        {
          title: 'SUMMARY',
          color: [220, 220, 255],
          textColor: [60, 60, 150],
          rows: [
            ['Net Profit', formatAmountForPdf(netProfit)],
            ['Closing Balance (Opening + Cash - Expenses)', formatAmountForPdf(data.closing_balance)],
            ...(data.cash_received !== undefined && data.cash_received !== null && data.cash_received !== '' && parseFloat(data.cash_received || 0) > 0 ? [
              ['Cash Received', formatAmountForPdf(data.cash_received)],
              ['Opening Balance for Next Day (Closing - Cash Received)', formatAmountForPdf((parseFloat(data.closing_balance || 0) - parseFloat(data.cash_received || 0)))]
            ] : [])
          ]
        }
      ];

      doc.setLineWidth(0.2);
      doc.setDrawColor(180, 180, 180);

      sections.forEach(section => {
        if (yPos > 270) {
          doc.addPage();
          yPos = 20;
        }

        doc.setFillColor(...section.color);
        doc.rect(tableX, yPos - 5, totalWidth, 10, 'F');
        doc.setTextColor(...section.textColor);
        doc.setFontSize(12);
        doc.setFont(undefined, 'bold');
        doc.text(section.title, 105, yPos, { align: 'center' });
        yPos += 15;

        doc.setTextColor(0, 0, 0);
        doc.setFont(undefined, 'normal');
        doc.setFontSize(10);

        let sectionY = yPos;
        doc.setFillColor(248, 250, 252);
        doc.rect(tableX, sectionY, totalWidth, rowHeight, 'F');
        doc.setFont(undefined, 'bold');
        doc.text('Description', tableX + colWidths[0] / 2, sectionY + rowHeight / 2 + 1, { align: 'center' });
        doc.text('Amount', tableX + colWidths[0] + colWidths[1] / 2, sectionY + rowHeight / 2 + 1, { align: 'center' });
        doc.line(tableX, sectionY, tableX + totalWidth, sectionY);
        doc.line(tableX + colWidths[0], sectionY, tableX + colWidths[0], sectionY + rowHeight);
        doc.line(tableX, sectionY + rowHeight, tableX + totalWidth, sectionY + rowHeight);

        sectionY += rowHeight;
        doc.setFont(undefined, 'normal');

        section.rows.forEach((row, idx) => {
          if (sectionY > 270) {
            doc.addPage();
            sectionY = 20;
          }

          if (idx % 2 === 0) {
            doc.setFillColor(255, 255, 255);
          } else {
            doc.setFillColor(250, 250, 250);
          }
          doc.rect(tableX, sectionY, totalWidth, rowHeight, 'F');

          doc.setFont(undefined, 'bold');
          doc.text(row[0], tableX + 5, sectionY + rowHeight / 2 + 1);
          doc.setFont(undefined, 'normal');
          doc.text(row[1], tableX + colWidths[0] + colWidths[1] / 2, sectionY + rowHeight / 2 + 1, { align: 'center' });

          doc.line(tableX, sectionY, tableX + totalWidth, sectionY);
          doc.line(tableX + colWidths[0], sectionY, tableX + colWidths[0], sectionY + rowHeight);
          doc.line(tableX, sectionY + rowHeight, tableX + totalWidth, sectionY + rowHeight);

          sectionY += rowHeight;
        });

        yPos = sectionY + 10;
      });
    } else {
      // Multiple records
      doc.setFontSize(20);
      doc.setTextColor(15, 43, 87);
      doc.text('Daily Business Records Report', 105, yPos, { align: 'center' });
      yPos += 15;

      doc.setFontSize(12);
      doc.setTextColor(100, 100, 100);
      doc.text(`Generated on: ${new Date().toLocaleDateString()}`, 105, yPos, { align: 'center' });
      yPos += 20;

      const tableX = 10;
      const colWidths = [25, 33, 33, 33, 33, 33];
      const rowHeight = 9;
      const totalWidth = colWidths.reduce((a, b) => a + b, 0);
      const headers = ['Date', 'Open Bal', 'Business Inc', 'Expenses', 'Net Profit', 'Closing Bal'];

      doc.setLineWidth(0.2);
      doc.setDrawColor(180, 180, 180);
      doc.setFillColor(248, 250, 252);

      let currentY = yPos;

      function drawHeader() {
        doc.rect(tableX, currentY, totalWidth, rowHeight, 'F');
        doc.setFont(undefined, 'bold');
        doc.setFontSize(9);
        doc.setTextColor(100, 100, 100);
        let xPos = tableX;
        headers.forEach((header, i) => {
          doc.text(header, xPos + colWidths[i] / 2, currentY + rowHeight / 2 + 1, { align: 'center' });
          xPos += colWidths[i];
        });
        doc.setDrawColor(200, 200, 200);
        doc.line(tableX, currentY + rowHeight, tableX + totalWidth, currentY + rowHeight);
        xPos = tableX;
        colWidths.forEach(w => {
          doc.line(xPos, currentY, xPos, currentY + rowHeight);
          xPos += w;
        });
        doc.line(xPos, currentY, xPos, currentY + rowHeight);
        currentY += rowHeight;
      }

      drawHeader();

      doc.setFont(undefined, 'normal');
      doc.setFontSize(9);
      doc.setTextColor(0, 0, 0);

      data.forEach((record, index) => {
        if (currentY > 270) {
          doc.line(tableX, currentY, tableX + totalWidth, currentY);
          doc.addPage();
          currentY = 20;
          drawHeader();
        }

        if (index % 2 === 0) {
          doc.setFillColor(255, 255, 255);
        } else {
          doc.setFillColor(250, 250, 250);
        }
        doc.rect(tableX, currentY, totalWidth, rowHeight, 'F');

        const businessIncome = (parseFloat(record.cash || 0) + parseFloat(record.gpay || 0) + parseFloat(record.debit_card || 0) + parseFloat(record.credit_card || 0));
        const rowData = [
          formatDate(record.business_date),
          formatAmountForPdf(record.opening_balance),
          formatAmountForPdf(businessIncome),
          formatAmountForPdf(record.total_expenses),
          formatAmountForPdf(record.net_profit),
          formatAmountForPdf(record.closing_balance)
        ];
        let xPos = tableX;
        rowData.forEach((text, i) => {
          doc.text(text, xPos + colWidths[i] / 2, currentY + rowHeight / 2 + 1, { align: 'center' });
          xPos += colWidths[i];
        });

        doc.line(tableX, currentY + rowHeight, tableX + totalWidth, currentY + rowHeight);
        xPos = tableX;
        colWidths.forEach(w => {
          doc.line(xPos, currentY, xPos, currentY + rowHeight);
          xPos += w;
        });
        doc.line(xPos, currentY, xPos, currentY + rowHeight);

        currentY += rowHeight;
      });

      doc.line(tableX, currentY, tableX + totalWidth, currentY);
    }

    doc.save(filename);
  };

  const handleDownloadPDF = (record) => {
    generatePDF(record, `Business_Record_${record.business_date.replace(/-/g, '_')}.pdf`);
  };

  const handleExportAll = () => {
    if (filteredRecords.length === 0) {
      alert('No records to export');
      return;
    }
    generatePDF(filteredRecords, 'All_Business_Records.pdf');
  };

  const totals = calculateTotals();
  const viewingExpenses = viewingRecord ? buildExpensesFromRecord(viewingRecord) : [];

  return (
    <div className="max-w-7xl mx-auto px-2 sm:px-3 md:px-4 py-2 sm:py-3">
      {/* Header */}
      <div className="mb-6 md:mb-8">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
          <div className="flex-1">
            <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold bg-gradient-to-r from-[#0f2b57] to-[#4361ee] bg-clip-text text-transparent mb-2">
              Daily Business Tracker
            </h1>
            <p className="text-[#7b8aa3] text-sm md:text-base">Track your daily income and expenses with advanced analytics</p>
          </div>
          {!showForm && hasPermission('daily_business', 'create') && (
            <button
              onClick={() => {
                // Set default date to next consecutive date when opening form
                if (latestDate) {
                  const nextDate = new Date(latestDate);
                  nextDate.setDate(nextDate.getDate() + 1);
                  setFormData(prev => ({
                    ...prev,
                    business_date: nextDate.toISOString().split('T')[0]
                  }));
                }
                setShowForm(true);
              }}
              className="w-full sm:w-auto px-3 sm:px-4 md:px-6 py-2 sm:py-2.5 md:py-3 bg-gradient-to-r from-primary via-primary-dark to-indigo-600 text-white text-xs sm:text-sm font-bold rounded-md sm:rounded-lg shadow-md hover:shadow-lg transition-all duration-300 hover:-translate-y-0.5 flex items-center justify-center gap-1.5 sm:gap-2 btn-hover-lift whitespace-nowrap"
            >
              <i className="fas fa-plus text-xs sm:text-sm"></i> <span>New Entry</span>
            </button>
          )}
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3 md:gap-5 lg:gap-6 mb-4 sm:mb-6 md:mb-8">
          <div className="bg-white rounded-lg sm:rounded-xl md:rounded-2xl p-3 sm:p-4 md:p-5 shadow-md sm:shadow-lg hover:shadow-xl transition-all hover:-translate-y-1">
            <h3 className="text-[10px] sm:text-xs md:text-sm font-semibold text-[#7b8aa3] mb-1 sm:mb-2 flex items-center gap-1 sm:gap-2">
              <i className="fas fa-arrow-up text-[10px] sm:text-xs md:text-base"></i> <span className="hidden sm:inline">Total </span>Income
            </h3>
            <div className="text-base sm:text-lg md:text-xl lg:text-2xl font-bold text-[#1b8a50]">{formatRupee(summary.totalIncome)}</div>
            <div className="text-[9px] sm:text-xs text-[#7b8aa3] mt-1 sm:mt-2 hidden sm:block">Business income (without opening balance)</div>
          </div>
          <div className="bg-white rounded-lg sm:rounded-xl md:rounded-2xl p-3 sm:p-4 md:p-5 shadow-md sm:shadow-lg hover:shadow-xl transition-all hover:-translate-y-1">
            <h3 className="text-[10px] sm:text-xs md:text-sm font-semibold text-[#7b8aa3] mb-1 sm:mb-2 flex items-center gap-1 sm:gap-2">
              <i className="fas fa-arrow-down text-[10px] sm:text-xs md:text-base"></i> <span className="hidden sm:inline">Total </span>Expenses
            </h3>
            <div className="text-base sm:text-lg md:text-xl lg:text-2xl font-bold text-[#d94343]">{formatRupee(summary.totalExpenses)}</div>
            <div className="text-[9px] sm:text-xs text-[#7b8aa3] mt-1 sm:mt-2 hidden sm:block">All business expenses</div>
          </div>
          <div className="bg-white rounded-lg sm:rounded-xl md:rounded-2xl p-3 sm:p-4 md:p-5 shadow-md sm:shadow-lg hover:shadow-xl transition-all hover:-translate-y-1">
            <h3 className="text-[10px] sm:text-xs md:text-sm font-semibold text-[#7b8aa3] mb-1 sm:mb-2 flex items-center gap-1 sm:gap-2">
              <i className="fas fa-chart-line text-[10px] sm:text-xs md:text-base"></i> Net Profit
            </h3>
            <div className="text-base sm:text-lg md:text-xl lg:text-2xl font-bold text-[#1f6df2]">{formatRupee(summary.netProfit)}</div>
            <div className="text-[9px] sm:text-xs text-[#7b8aa3] mt-1 sm:mt-2 hidden sm:block">Business income minus expenses</div>
          </div>
          <div className="bg-white rounded-lg sm:rounded-xl md:rounded-2xl p-3 sm:p-4 md:p-5 shadow-md sm:shadow-lg hover:shadow-xl transition-all hover:-translate-y-1">
            <h3 className="text-[10px] sm:text-xs md:text-sm font-semibold text-[#7b8aa3] mb-1 sm:mb-2 flex items-center gap-1 sm:gap-2">
              <i className="fas fa-wallet text-[10px] sm:text-xs md:text-base"></i> <span className="hidden sm:inline">Closing </span>Balance
            </h3>
            <div className="text-base sm:text-lg md:text-xl lg:text-2xl font-bold text-[#6b46c1]">{formatRupee(summary.closingBalance)}</div>
            <div className="text-[9px] sm:text-xs text-[#7b8aa3] mt-1 sm:mt-2 hidden sm:block">Final balance after transactions</div>
          </div>
        </div>
      </div>

      {/* Business Form */}
      {showForm && (hasPermission('daily_business', 'create') || hasPermission('daily_business', 'edit')) && (
        <div className="bg-white rounded-lg sm:rounded-xl md:rounded-2xl p-3 sm:p-4 md:p-6 lg:p-8 shadow-md sm:shadow-lg mb-4 sm:mb-6 md:mb-8">
          <div className="flex justify-between items-center mb-3 sm:mb-4 md:mb-6">
            <h4 className="text-base sm:text-lg md:text-xl font-semibold text-[#0f2b57] flex items-center gap-2">
              <i className="fas fa-edit text-sm sm:text-base"></i>
              <span>{editingRecord ? 'Edit Daily Business Entry' : 'Daily Business Entry'}</span>
            </h4>
            <button
              onClick={resetForm}
              className="text-gray-500 hover:text-gray-700 text-lg sm:text-xl w-8 h-8 sm:w-10 sm:h-10 flex items-center justify-center rounded-lg hover:bg-gray-100 transition-colors"
            >
              <i className="fas fa-times text-sm sm:text-base"></i>
            </button>
          </div>

          <form onSubmit={handleSubmit}>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4 md:gap-6">
              {/* Date Field */}
              <div className="lg:col-span-2">
                <label className="block text-[10px] sm:text-xs md:text-sm font-semibold text-[#7b8aa3] mb-1 sm:mb-1.5 flex items-center gap-1">
                  <i className="fas fa-calendar-alt text-[9px] sm:text-[10px]"></i> <span>Entry Date</span>
                </label>
                <input
                  type="date"
                  name="business_date"
                  value={formData.business_date}
                  onChange={handleInputChange}
                  readOnly={!!editingRecord}
                  min={!editingRecord && latestDate ? (() => {
                    const nextDate = new Date(latestDate);
                    nextDate.setDate(nextDate.getDate() + 1);
                    return nextDate.toISOString().split('T')[0];
                  })() : undefined}
                  max={!editingRecord && latestDate ? (() => {
                    const nextDate = new Date(latestDate);
                    nextDate.setDate(nextDate.getDate() + 1);
                    return nextDate.toISOString().split('T')[0];
                  })() : undefined}
                  required
                  className={`w-full px-2 sm:px-3 md:px-4 py-1.5 sm:py-2 md:py-2.5 text-[11px] sm:text-xs md:text-sm rounded-md sm:rounded-lg md:rounded-xl border border-[#e6e9ef] ${editingRecord ? 'bg-gray-100 cursor-not-allowed' : 'bg-[#fbfdff]'} focus:outline-none focus:ring-1 sm:focus:ring-2 focus:ring-[#4361ee]`}
                />
                {!editingRecord && latestDate && (() => {
                  const nextDate = new Date(latestDate);
                  nextDate.setDate(nextDate.getDate() + 1);
                  return (
                    <p className="text-[10px] sm:text-xs text-[#7b8aa3] mt-1">
                      <i className="fas fa-info-circle text-[9px] sm:text-[10px]"></i> Dates must be consecutive. Last entry: {new Date(latestDate).toLocaleDateString()}. Next date: {nextDate.toLocaleDateString()}
                    </p>
                  );
                })()}
              </div>

              {/* Income Section */}
              <div>
                <div className="border-l-4 border-[#10b981] bg-[#f0fdf4] rounded-lg sm:rounded-xl p-3 sm:p-4 md:p-5 mb-3 sm:mb-4">
                  <h5 className="text-sm sm:text-base font-semibold text-[#10b981] mb-3 sm:mb-4 flex items-center gap-1.5 sm:gap-2">
                    <i className="fas fa-money-bill-wave text-xs sm:text-sm"></i> Business Income
                  </h5>
                  <div className="space-y-3 sm:space-y-4">
                    <div>
                      <label className="block text-[10px] sm:text-xs md:text-sm font-semibold text-[#7b8aa3] mb-0.5 sm:mb-1 flex items-center gap-1">
                        <i className="fas fa-wallet text-[9px] sm:text-[10px]"></i> <span>Opening balance (cash available in store)</span>
                      </label>
                      <input
                        type="number"
                        name="opening_balance"
                        value={formData.opening_balance}
                        onChange={handleInputChange}
                        onWheel={handleNumberInputWheel}
                        onKeyDown={handleNumberInputKeyDown}
                        min="0"
                        step="0.01"
                        placeholder="0.00"
                        readOnly={!!editingRecord || openingBalanceMeta.autoApplied}
                        className={`w-full px-2 sm:px-3 md:px-4 py-1.5 sm:py-2 md:py-2.5 text-[11px] sm:text-xs md:text-sm rounded-md sm:rounded-lg md:rounded-xl border border-[#e6e9ef] ${(editingRecord || openingBalanceMeta.autoApplied) ? 'bg-gray-100 cursor-not-allowed' : 'bg-[#fbfdff]'} focus:outline-none focus:ring-1 sm:focus:ring-2 focus:ring-[#4361ee]`}
                      />
                      {openingBalanceMeta.loading && (
                        <p className="text-[10px] sm:text-xs text-[#7b8aa3] mt-1">Fetching opening balance...</p>
                      )}
                      {!openingBalanceMeta.loading && openingBalanceMeta.autoApplied && openingBalanceMeta.sourceDate && (
                        <p className="text-[10px] sm:text-xs text-[#10b981] mt-1">
                          Auto-filled using closing balance from {formatDate(openingBalanceMeta.sourceDate)}
                        </p>
                      )}
                      {!openingBalanceMeta.loading && !openingBalanceMeta.autoApplied && !openingBalanceMeta.error && (
                        <p className="text-[10px] sm:text-xs text-[#7b8aa3] mt-1">Enter opening balance for the first record.</p>
                      )}
                      {openingBalanceMeta.error && (
                        <p className="text-[10px] sm:text-xs text-red-500 mt-1">{openingBalanceMeta.error}</p>
                      )}
                    </div>
                    <div>
                      <label className="block text-[10px] sm:text-xs md:text-sm font-semibold text-[#7b8aa3] mb-0.5 sm:mb-1 flex items-center gap-1">
                        <i className="fas fa-money-bill text-[9px] sm:text-[10px]"></i> <span>Cash Sales</span>
                      </label>
                      <input
                        type="number"
                        name="cash"
                        value={formData.cash}
                        onChange={handleInputChange}
                        onWheel={handleNumberInputWheel}
                        onKeyDown={handleNumberInputKeyDown}
                        min="0"
                        step="0.01"
                        placeholder="0.00"
                        className="w-full px-2 sm:px-3 md:px-4 py-1.5 sm:py-2 md:py-2.5 text-[11px] sm:text-xs md:text-sm rounded-md sm:rounded-lg md:rounded-xl border border-[#e6e9ef] bg-[#fbfdff] focus:outline-none focus:ring-1 sm:focus:ring-2 focus:ring-[#4361ee]"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] sm:text-xs md:text-sm font-semibold text-[#7b8aa3] mb-0.5 sm:mb-1 flex items-center gap-1">
                        <i className="fas fa-mobile-alt text-[9px] sm:text-[10px]"></i> <span>GPay Transactions</span>
                      </label>
                      <input
                        type="number"
                        name="gpay"
                        value={formData.gpay}
                        onChange={handleInputChange}
                        onWheel={handleNumberInputWheel}
                        onKeyDown={handleNumberInputKeyDown}
                        min="0"
                        step="0.01"
                        placeholder="0.00"
                        className="w-full px-2 sm:px-3 md:px-4 py-1.5 sm:py-2 md:py-2.5 text-[11px] sm:text-xs md:text-sm rounded-md sm:rounded-lg md:rounded-xl border border-[#e6e9ef] bg-[#fbfdff] focus:outline-none focus:ring-1 sm:focus:ring-2 focus:ring-[#4361ee]"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] sm:text-xs md:text-sm font-semibold text-[#7b8aa3] mb-0.5 sm:mb-1 flex items-center gap-1">
                        <i className="fas fa-credit-card text-[9px] sm:text-[10px]"></i> <span>Debit Card Payments</span>
                      </label>
                      <input
                        type="number"
                        name="debit_card"
                        value={formData.debit_card}
                        onChange={handleInputChange}
                        onWheel={handleNumberInputWheel}
                        onKeyDown={handleNumberInputKeyDown}
                        min="0"
                        step="0.01"
                        placeholder="0.00"
                        className="w-full px-2 sm:px-3 md:px-4 py-1.5 sm:py-2 md:py-2.5 text-[11px] sm:text-xs md:text-sm rounded-md sm:rounded-lg md:rounded-xl border border-[#e6e9ef] bg-[#fbfdff] focus:outline-none focus:ring-1 sm:focus:ring-2 focus:ring-[#4361ee]"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] sm:text-xs md:text-sm font-semibold text-[#7b8aa3] mb-0.5 sm:mb-1 flex items-center gap-1">
                        <i className="fas fa-credit-card text-[9px] sm:text-[10px]"></i> <span>Credit Card Payments</span>
                      </label>
                      <input
                        type="number"
                        name="credit_card"
                        value={formData.credit_card}
                        onChange={handleInputChange}
                        onWheel={handleNumberInputWheel}
                        onKeyDown={handleNumberInputKeyDown}
                        min="0"
                        step="0.01"
                        placeholder="0.00"
                        className="w-full px-2 sm:px-3 md:px-4 py-1.5 sm:py-2 md:py-2.5 text-[11px] sm:text-xs md:text-sm rounded-md sm:rounded-lg md:rounded-xl border border-[#e6e9ef] bg-[#fbfdff] focus:outline-none focus:ring-1 sm:focus:ring-2 focus:ring-[#4361ee]"
                      />
                    </div>
                  </div>
                </div>
                <div className="bg-gradient-to-b from-[#e9fbf1] to-[#dff7ea] border border-[#1b8a50]/10 rounded-lg sm:rounded-xl p-3 sm:p-4">
                  <div className="flex flex-col gap-1">
                    <div className="flex justify-between items-center">
                      <span className="text-xs sm:text-sm font-semibold text-[#1b8a50]">Total Business Income</span>
                      <span className="text-base sm:text-lg font-bold text-[#1b8a50]">{formatRupee(totals.businessIncome)} <span className="text-xs font-normal text-gray-600">(without opening balance)</span></span>
                    </div>
                    <div className="flex justify-end items-center">
                      <span className="text-xs font-normal text-gray-600">{formatRupee(totals.totalIncome)} <span className="text-xs">(with opening balance without expenses)</span></span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Expenses Section */}
              <div>
                <div className="border-l-4 border-[#ef4444] bg-[#fef2f2] rounded-lg sm:rounded-xl p-3 sm:p-4 md:p-5 mb-3 sm:mb-4">
                  <h5 className="text-sm sm:text-base font-semibold text-[#ef4444] mb-3 sm:mb-4 flex items-center gap-1.5 sm:gap-2">
                    <i className="fas fa-receipt text-xs sm:text-sm"></i> Business Expenses
                  </h5>
                  <div className="space-y-3 sm:space-y-4">
                    {expenses.map((expense, idx) => (
                      <div key={idx} className="grid grid-cols-12 gap-2 sm:gap-3 items-center">
                        <div className="col-span-7 sm:col-span-7">
                          <label className="block text-[10px] sm:text-xs md:text-sm font-semibold text-[#7b8aa3] mb-0.5 sm:mb-1 flex items-center gap-1">
                            <i className="fas fa-clipboard-list text-[9px] sm:text-[10px]"></i> <span>Reason</span>
                          </label>
                      <input
                        type="text"
                        value={expense.reason}
                        onChange={(e) => handleExpenseChange(idx, 'reason', e.target.value)}
                        placeholder="Enter reason"
                        maxLength={200}
                        className="w-full px-2 sm:px-3 md:px-4 py-1.5 sm:py-2 md:py-2.5 text-[11px] sm:text-xs md:text-sm rounded-md sm:rounded-lg md:rounded-xl border border-[#e6e9ef] bg-[#fbfdff] focus:outline-none focus:ring-1 sm:focus:ring-2 focus:ring-[#4361ee]"
                      />
                        </div>
                        <div className="col-span-5 sm:col-span-4">
                          <label className="block text-[10px] sm:text-xs md:text-sm font-semibold text-[#7b8aa3] mb-0.5 sm:mb-1 flex items-center gap-1">
                            <i className="fas fa-rupee-sign text-[9px] sm:text-[10px]"></i> <span>Amount</span>
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={expense.amount}
                            onChange={(e) => handleExpenseChange(idx, 'amount', e.target.value)}
                            onWheel={handleNumberInputWheel}
                            onKeyDown={handleNumberInputKeyDown}
                            placeholder="0.00"
                            className="w-full px-2 sm:px-3 md:px-4 py-1.5 sm:py-2 md:py-2.5 text-[11px] sm:text-xs md:text-sm rounded-md sm:rounded-lg md:rounded-xl border border-[#e6e9ef] bg-[#fbfdff] focus:outline-none focus:ring-1 sm:focus:ring-2 focus:ring-[#4361ee] text-right"
                          />
                        </div>
                        <div className="col-span-12 sm:col-span-1 flex justify-end pt-4 sm:pt-6">
                          {idx > 1 && (
                            <button
                              type="button"
                              onClick={() => removeExpenseRow(idx)}
                              className="h-7 w-7 sm:h-8 sm:w-8 md:h-9 md:w-9 flex items-center justify-center rounded-md border border-[#e6e9ef] text-[#ef4444] hover:bg-[#ffecec] transition"
                              aria-label="Remove expense row"
                            >
                              <i className="fas fa-trash-alt text-[10px] sm:text-xs"></i>
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={addExpenseRow}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 md:px-4 py-1.5 sm:py-2 text-[10px] sm:text-xs md:text-sm font-semibold text-primary bg-white border border-primary/20 rounded-md sm:rounded-lg hover:bg-primary/5 transition"
                    >
                      <i className="fas fa-plus text-[10px] sm:text-xs"></i> <span>Add Expense</span>
                    </button>
                  </div>
                </div>
                <div className="space-y-2 sm:space-y-3">
                  <div className="bg-gradient-to-b from-[#fff2f2] to-[#ffefef] border border-[#d94343]/10 rounded-lg sm:rounded-xl p-3 sm:p-4">
                    <div className="flex justify-between items-center">
                      <span className="text-xs sm:text-sm font-semibold text-[#d94343]">Total Expenses</span>
                      <span className="text-base sm:text-lg font-bold text-[#d94343]">{formatRupee(totals.totalExpenses)}</span>
                    </div>
                  </div>
                  <div className="bg-gradient-to-b from-[#f0f5ff] to-[#eef4ff] border border-[#1f6df2]/10 rounded-lg sm:rounded-xl p-3 sm:p-4">
                    <div className="flex justify-between items-center">
                      <span className="text-xs sm:text-sm font-semibold text-[#1f6df2]">Net Profit</span>
                      <span className="text-base sm:text-lg font-bold text-[#1f6df2]">{formatRupee(totals.netProfit)}</span>
                    </div>
                  </div>
                  <div className="bg-gradient-to-b from-[#f3e8ff] to-[#e9d5ff] border border-[#6b46c1]/10 rounded-lg sm:rounded-xl p-3 sm:p-4">
                    <div className="flex flex-col gap-1">
                      <div className="flex justify-between items-center">
                        <span className="text-xs sm:text-sm font-semibold text-[#6b46c1]">Closing Balance</span>
                        <span className="text-base sm:text-lg font-bold text-[#6b46c1]">{formatRupee(totals.closing)}</span>
                      </div>
                      <div className="flex justify-end">
                        <span className="text-[9px] sm:text-[10px] text-gray-600">(Opening balance + Cash sales - Total Expenses)</span>
                      </div>
                    </div>
                  </div>
                  
                  {/* Cash Received Input */}
                  <div className="border-l-4 border-[#f59e0b] bg-[#fffbeb] rounded-lg sm:rounded-xl p-3 sm:p-4">
                    <label className="block text-[10px] sm:text-xs md:text-sm font-semibold text-[#7b8aa3] mb-1 sm:mb-2 flex items-center gap-1">
                      <i className="fas fa-hand-holding-usd text-[9px] sm:text-[10px]"></i> <span>Cash Received</span>
                    </label>
                    <input
                      type="number"
                      name="cash_received"
                      value={formData.cash_received}
                      onChange={handleInputChange}
                      onWheel={handleNumberInputWheel}
                      onKeyDown={handleNumberInputKeyDown}
                      min="0"
                      step="0.01"
                      placeholder="0.00"
                      className="w-full px-2 sm:px-3 md:px-4 py-1.5 sm:py-2 md:py-2.5 text-[11px] sm:text-xs md:text-sm rounded-md sm:rounded-lg md:rounded-xl border border-[#e6e9ef] bg-[#fbfdff] focus:outline-none focus:ring-1 sm:focus:ring-2 focus:ring-[#f59e0b]"
                    />
                  </div>
                  
                  {/* Opening Balance for Next Day */}
                  <div className="bg-gradient-to-b from-[#dcfce7] to-[#bbf7d0] border border-[#16a34a]/20 rounded-lg sm:rounded-xl p-3 sm:p-4">
                    <div className="flex flex-col gap-1">
                      <div className="flex justify-between items-center">
                        <span className="text-xs sm:text-sm font-semibold text-[#16a34a]">Opening balance (cash available in shop) for next day</span>
                        <span className="text-base sm:text-lg font-bold text-[#16a34a]">{formatRupee(totals.nextDayOpening)}</span>
                      </div>
                      <div className="flex justify-end">
                        <span className="text-[9px] sm:text-[10px] text-gray-600">(Closing balance - Cash received)</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Submit and Cancel Buttons */}
              <div className="lg:col-span-2 flex flex-col sm:flex-row gap-1.5 sm:gap-2 md:gap-4">
                <button
                  type="button"
                  onClick={resetForm}
                  className="w-full sm:flex-1 py-2 sm:py-2.5 md:py-3 bg-gradient-to-r from-gray-500 to-gray-600 text-gray-100 text-[11px] sm:text-xs md:text-sm font-bold rounded-md sm:rounded-lg md:rounded-xl shadow-sm sm:shadow-md hover:shadow-lg transition-all duration-300 btn-hover-lift flex items-center justify-center gap-1 sm:gap-1.5"
                >
                  <i className="fas fa-times text-[10px] sm:text-xs"></i> <span>Cancel</span>
                </button>
                {(editingRecord ? hasPermission('daily_business', 'edit') : hasPermission('daily_business', 'create')) && (
                  <button
                    type="submit"
                    className="w-full sm:flex-1 py-2 sm:py-2.5 md:py-3 bg-gradient-to-r from-primary via-primary-dark to-indigo-600 text-white text-[11px] sm:text-xs md:text-sm font-bold rounded-md sm:rounded-lg md:rounded-xl shadow-sm sm:shadow-md hover:shadow-lg transition-all duration-300 btn-hover-lift flex items-center justify-center gap-1 sm:gap-1.5"
                  >
                    <i className="fas fa-check text-[10px] sm:text-xs"></i> <span>{editingRecord ? 'Update' : 'Submit'}</span>
                  </button>
                )}
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Search with Filter Button */}
      {!showForm && (
        <div className="mb-3 sm:mb-4 md:mb-6">
          <button
            onClick={() => setShowFilters(!showFilters)}
            className="w-full sm:w-auto px-3 sm:px-4 md:px-6 py-2 sm:py-2.5 md:py-3 bg-gradient-to-r from-primary via-primary-dark to-indigo-600 text-white text-xs sm:text-sm font-bold rounded-md sm:rounded-lg shadow-md hover:shadow-lg transition-all duration-300 flex items-center justify-center gap-1.5 sm:gap-2 btn-hover-lift"
          >
            <i className={`fas ${showFilters ? 'fa-times' : 'fa-search'} text-xs sm:text-sm`}></i>
            <span>{showFilters ? 'Hide Filters' : 'Search with Filter'}</span>
          </button>
        </div>
      )}

      {/* Filters */}
      {showFilters && !showForm && (
        <div className="bg-white rounded-xl md:rounded-2xl p-5 md:p-6 shadow-lg mb-6 md:mb-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-5 mb-5">
          <div className="flex flex-col space-y-2">
            <label className="block text-sm font-semibold text-[#7b8aa3] flex items-center gap-2">
              <i className="fas fa-calendar-alt text-sm"></i> <span>Start Date</span>
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-4 py-3 text-sm rounded-lg border border-[#e6e9ef] bg-[#fbfdff] focus:outline-none focus:ring-2 focus:ring-[#4361ee] transition-all"
            />
          </div>
          <div className="flex flex-col space-y-2">
            <label className="block text-sm font-semibold text-[#7b8aa3] flex items-center gap-2">
              <i className="fas fa-calendar-alt text-sm"></i> <span>End Date</span>
            </label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full px-4 py-3 text-sm rounded-lg border border-[#e6e9ef] bg-[#fbfdff] focus:outline-none focus:ring-2 focus:ring-[#4361ee] transition-all"
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-1 flex flex-col space-y-2">
            <label className="block text-sm font-semibold text-[#7b8aa3] flex items-center gap-2">
              <i className="fas fa-search text-sm"></i> <span>Search Records</span>
            </label>
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by date, amount..."
              className="w-full px-4 py-3 text-sm rounded-lg border border-[#e6e9ef] bg-[#fbfdff] focus:outline-none focus:ring-2 focus:ring-[#4361ee] transition-all"
            />
          </div>
        </div>
        <div className="flex flex-col sm:flex-row gap-2 sm:gap-3 md:gap-4">
          <button
            onClick={() => { setStartDate(''); setEndDate(''); setSearchTerm(''); }}
            className="w-full sm:w-auto px-3 sm:px-4 md:px-6 py-2 sm:py-2.5 md:py-3 bg-gradient-to-r from-gray-500 to-gray-600 text-gray-100 text-xs sm:text-sm font-bold rounded-md sm:rounded-lg shadow-md hover:shadow-lg transition-all duration-300 flex items-center justify-center gap-1.5 sm:gap-2 btn-hover-lift"
          >
            <i className="fas fa-filter text-xs sm:text-sm"></i> <span>Clear Filters</span>
          </button>
          <button
            onClick={handleExportAll}
            className="w-full sm:w-auto px-3 sm:px-4 md:px-6 py-2 sm:py-2.5 md:py-3 bg-gradient-to-r from-primary via-primary-dark to-indigo-600 text-white text-xs sm:text-sm font-bold rounded-md sm:rounded-lg shadow-md hover:shadow-lg transition-all duration-300 flex items-center justify-center gap-1.5 sm:gap-2 btn-hover-lift"
          >
            <i className="fas fa-download text-xs sm:text-sm"></i> <span>Export All as PDF</span>
          </button>
        </div>
        </div>
      )}

      {/* Records Table */}
      <div className="bg-white rounded-xl md:rounded-2xl p-5 md:p-6 shadow-lg overflow-x-auto">
        <h4 className="text-lg md:text-xl font-semibold text-[#0f2b57] mb-5 md:mb-6 flex items-center gap-2">
          <i className="fas fa-list"></i> Daily Business Records
        </h4>
        {loading ? (
          <div className="text-center py-8 sm:py-12">
            <i className="fas fa-spinner fa-spin text-2xl sm:text-3xl md:text-4xl text-[#4361ee]"></i>
            <p className="mt-3 sm:mt-4 text-xs sm:text-sm text-[#7b8aa3]">Loading records...</p>
          </div>
        ) : filteredRecords.length === 0 ? (
          <div className="text-center py-8 sm:py-12">
            {rateLimited ? (
              <div className="bg-yellow-50 border-2 border-yellow-400 rounded-lg sm:rounded-xl p-4 sm:p-6 max-w-md mx-auto">
                <i className="fas fa-exclamation-triangle text-yellow-600 text-2xl sm:text-3xl md:text-4xl mb-3 sm:mb-4"></i>
                <h3 className="text-sm sm:text-base md:text-lg font-bold text-yellow-800 mb-2">Rate Limit Exceeded</h3>
                <p className="text-xs sm:text-sm text-yellow-700 mb-3 sm:mb-4">
                  Too many requests. Please wait a few minutes before refreshing the page.
                </p>
                <button
                  onClick={() => {
                    setRateLimited(false);
                    loadRecords();
                  }}
                  className="px-3 sm:px-4 py-2 text-xs sm:text-sm bg-yellow-600 text-white rounded-lg hover:bg-yellow-700 transition-colors flex items-center gap-1.5 mx-auto"
                  disabled={loadingRef.current}
                >
                  <i className="fas fa-redo text-xs"></i> Retry After Waiting
                </button>
              </div>
            ) : (
              <div className="text-xs sm:text-sm text-[#94a3b8] italic">
                No records found. Click "Create New Entry" to add your first record.
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Desktop Table View */}
            <div className="hidden md:block overflow-x-auto -mx-4 sm:mx-0">
              <table className="w-full min-w-[800px]">
                <thead>
                  <tr className="bg-[#f8fafc]">
                    <th className="px-2 sm:px-4 py-2 sm:py-3 text-left text-xs sm:text-sm font-semibold text-[#64748b]">S.No</th>
                    <th className="px-2 sm:px-4 py-2 sm:py-3 text-left text-xs sm:text-sm font-semibold text-[#64748b]">Date</th>
                    <th className="px-2 sm:px-4 py-2 sm:py-3 text-left text-xs sm:text-sm font-semibold text-[#64748b]">Opening Balance</th>
                    <th className="px-2 sm:px-4 py-2 sm:py-3 text-left text-xs sm:text-sm font-semibold text-[#64748b]">Business Income</th>
                    <th className="px-2 sm:px-4 py-2 sm:py-3 text-left text-xs sm:text-sm font-semibold text-[#64748b]">Expenses</th>
                    <th className="px-2 sm:px-4 py-2 sm:py-3 text-left text-xs sm:text-sm font-semibold text-[#64748b]">Net Profit</th>
                    <th className="px-2 sm:px-4 py-2 sm:py-3 text-left text-xs sm:text-sm font-semibold text-[#64748b]">Closing Balance</th>
                    <th className="px-2 sm:px-4 py-2 sm:py-3 text-left text-xs sm:text-sm font-semibold text-[#64748b]">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedRecords.map((record, index) => {
                    const businessIncome = (parseFloat(record.cash || 0) + parseFloat(record.gpay || 0) + parseFloat(record.debit_card || 0) + parseFloat(record.credit_card || 0));
                    const serialNumber = startIndex + index + 1;
                    return (
                      <tr key={record.id} id={`record-${record.id}`} className="border-b border-[#e6e9ef] hover:bg-gray-50">
                        <td className="px-2 sm:px-4 py-2 sm:py-3 text-xs sm:text-sm">{serialNumber}</td>
                        <td className="px-2 sm:px-4 py-2 sm:py-3 text-xs sm:text-sm">{formatDate(record.business_date)}</td>
                        <td className="px-2 sm:px-4 py-2 sm:py-3 text-xs sm:text-sm">{formatRupee(record.opening_balance)}</td>
                        <td className="px-2 sm:px-4 py-2 sm:py-3 text-xs sm:text-sm">{formatRupee(businessIncome)}</td>
                        <td className="px-2 sm:px-4 py-2 sm:py-3 text-xs sm:text-sm">{formatRupee(record.total_expenses)}</td>
                        <td className="px-2 sm:px-4 py-2 sm:py-3 text-xs sm:text-sm">{formatRupee(record.net_profit)}</td>
                        <td className="px-2 sm:px-4 py-2 sm:py-3 text-xs sm:text-sm">{formatRupee(record.closing_balance)}</td>
                        <td className="px-2 sm:px-4 py-2 sm:py-3">
                          <div className="flex flex-wrap gap-1 sm:gap-2">
                            {hasPermission('daily_business', 'view') && (
                              <button
                                onClick={() => handleView(record)}
                                className="px-2 sm:px-2.5 md:px-3 py-1 sm:py-1 md:py-1.5 bg-gradient-to-r from-blue-500 to-cyan-500 text-white text-[10px] sm:text-xs font-semibold rounded-md sm:rounded-lg hover:shadow-lg transition-all duration-300 flex items-center gap-0.5 sm:gap-1 btn-hover-lift"
                                aria-label="View record"
                              >
                                <i className="fas fa-eye text-[10px] sm:text-xs"></i> <span className="hidden lg:inline">View</span>
                              </button>
                            )}
                            {hasPermission('daily_business', 'edit') && (
                              <button
                                onClick={() => handleEdit(record)}
                                className="px-2 sm:px-2.5 md:px-3 py-1 sm:py-1 md:py-1.5 bg-gradient-to-r from-green-500 to-emerald-500 text-white text-[10px] sm:text-xs font-semibold rounded-md sm:rounded-lg hover:shadow-lg transition-all duration-300 flex items-center gap-0.5 sm:gap-1 btn-hover-lift"
                                aria-label="Edit record"
                              >
                                <i className="fas fa-edit text-[10px] sm:text-xs"></i> <span className="hidden lg:inline">Edit</span>
                              </button>
                            )}
                            {hasPermission('daily_business', 'delete') && (
                              <button
                                onClick={() => handleDelete(record.id)}
                                className="px-2 sm:px-2.5 md:px-3 py-1 sm:py-1 md:py-1.5 bg-gradient-to-r from-red-500 to-pink-500 text-white text-[10px] sm:text-xs font-semibold rounded-md sm:rounded-lg hover:shadow-lg transition-all duration-300 flex items-center gap-0.5 sm:gap-1 btn-hover-lift"
                                aria-label="Delete record"
                              >
                                <i className="fas fa-trash text-[10px] sm:text-xs"></i> <span className="hidden lg:inline">Delete</span>
                              </button>
                            )}
                            {hasPermission('daily_business', 'view') && (
                              <button
                                onClick={() => handleDownloadPDF(record)}
                                className="px-2 sm:px-2.5 md:px-3 py-1 sm:py-1 md:py-1.5 bg-gradient-to-r from-purple-500 to-indigo-500 text-white text-[10px] sm:text-xs font-semibold rounded-md sm:rounded-lg hover:shadow-lg transition-all duration-300 flex items-center gap-0.5 sm:gap-1 btn-hover-lift"
                                aria-label="Download PDF"
                              >
                                <i className="fas fa-download text-[10px] sm:text-xs"></i> <span className="hidden lg:inline">PDF</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card View */}
            <div className="md:hidden space-y-2 sm:space-y-3">
              {paginatedRecords.map((record, index) => {
                const businessIncome = (parseFloat(record.cash || 0) + parseFloat(record.gpay || 0) + parseFloat(record.debit_card || 0) + parseFloat(record.credit_card || 0));
                const serialNumber = startIndex + index + 1;
                return (
                  <div key={record.id} id={`record-${record.id}`} className="bg-white border border-gray-200 rounded-lg p-2.5 sm:p-3 shadow-sm hover:shadow-md transition-shadow">
                    <div className="flex justify-between items-start mb-2 pb-2 border-b">
                      <div>
                        <span className="text-[9px] sm:text-[10px] text-gray-500">#{serialNumber}</span>
                        <h5 className="text-xs sm:text-sm font-bold text-[#0f2b57]">{formatDate(record.business_date)}</h5>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 sm:gap-2 mb-2 sm:mb-3">
                      <div className="bg-green-50 p-1.5 sm:p-2 rounded">
                        <div className="text-[8px] sm:text-[9px] text-green-600 mb-0.5 flex items-center gap-0.5 sm:gap-1">
                          <i className="fas fa-arrow-up text-[7px] sm:text-[8px]"></i> <span>Income</span>
                        </div>
                        <div className="text-[10px] sm:text-xs font-bold text-green-700">{formatRupee(businessIncome)}</div>
                      </div>
                      <div className="bg-red-50 p-1.5 sm:p-2 rounded">
                        <div className="text-[8px] sm:text-[9px] text-red-600 mb-0.5 flex items-center gap-0.5 sm:gap-1">
                          <i className="fas fa-arrow-down text-[7px] sm:text-[8px]"></i> <span>Expenses</span>
                        </div>
                        <div className="text-[10px] sm:text-xs font-bold text-red-700">{formatRupee(record.total_expenses)}</div>
                      </div>
                      <div className="bg-blue-50 p-1.5 sm:p-2 rounded">
                        <div className="text-[8px] sm:text-[9px] text-blue-600 mb-0.5 flex items-center gap-0.5 sm:gap-1">
                          <i className="fas fa-chart-line text-[7px] sm:text-[8px]"></i> <span>Profit</span>
                        </div>
                        <div className="text-[10px] sm:text-xs font-bold text-blue-700">{formatRupee(record.net_profit)}</div>
                      </div>
                      <div className="bg-purple-50 p-1.5 sm:p-2 rounded">
                        <div className="text-[8px] sm:text-[9px] text-purple-600 mb-0.5 flex items-center gap-0.5 sm:gap-1">
                          <i className="fas fa-wallet text-[7px] sm:text-[8px]"></i> <span>Closing</span>
                        </div>
                        <div className="text-[10px] sm:text-xs font-bold text-purple-700">{formatRupee(record.closing_balance)}</div>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1 sm:gap-1.5 pt-2 border-t">
                      {hasPermission('daily_business', 'view') && (
                        <button
                          onClick={() => handleView(record)}
                          className="px-1.5 sm:px-2 py-1 sm:py-1.5 bg-gradient-to-r from-blue-500 to-cyan-500 text-white text-[9px] sm:text-[10px] font-semibold rounded flex items-center justify-center gap-0.5 sm:gap-1 btn-hover-lift min-w-[28px] sm:min-w-[32px]"
                          aria-label="View"
                        >
                          <i className="fas fa-eye text-[8px] sm:text-[9px]"></i>
                        </button>
                      )}
                      {hasPermission('daily_business', 'edit') && (
                        <button
                          onClick={() => handleEdit(record)}
                          className="px-1.5 sm:px-2 py-1 sm:py-1.5 bg-gradient-to-r from-green-500 to-emerald-500 text-white text-[9px] sm:text-[10px] font-semibold rounded flex items-center justify-center gap-0.5 sm:gap-1 btn-hover-lift min-w-[28px] sm:min-w-[32px]"
                          aria-label="Edit"
                        >
                          <i className="fas fa-edit text-[8px] sm:text-[9px]"></i>
                        </button>
                      )}
                      {hasPermission('daily_business', 'delete') && (
                        <button
                          onClick={() => handleDelete(record.id)}
                          className="px-1.5 sm:px-2 py-1 sm:py-1.5 bg-gradient-to-r from-red-500 to-pink-500 text-white text-[9px] sm:text-[10px] font-semibold rounded flex items-center justify-center gap-0.5 sm:gap-1 btn-hover-lift min-w-[28px] sm:min-w-[32px]"
                          aria-label="Delete"
                        >
                          <i className="fas fa-trash text-[8px] sm:text-[9px]"></i>
                        </button>
                      )}
                      {hasPermission('daily_business', 'view') && (
                        <button
                          onClick={() => handleDownloadPDF(record)}
                          className="px-1.5 sm:px-2 py-1 sm:py-1.5 bg-gradient-to-r from-purple-500 to-indigo-500 text-white text-[9px] sm:text-[10px] font-semibold rounded flex items-center justify-center gap-0.5 sm:gap-1 btn-hover-lift min-w-[28px] sm:min-w-[32px]"
                          aria-label="PDF"
                        >
                          <i className="fas fa-download text-[8px] sm:text-[9px]"></i>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            
            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div className="flex flex-col sm:flex-row justify-center items-center gap-2 sm:gap-2 mt-4 sm:mt-6 p-3 sm:p-4 bg-[#f8fafc] rounded-lg sm:rounded-xl">
                <button
                  onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                  disabled={currentPage === 1}
                  className={`w-full sm:w-auto px-3 sm:px-4 py-2 rounded-lg border border-[#e6e9ef] text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 sm:gap-2 transition-all min-h-[36px] sm:min-h-[auto] ${
                    currentPage === 1
                      ? 'bg-[#f1f5f9] text-[#94a3b8] cursor-not-allowed'
                      : 'bg-white text-[#334155] hover:bg-gray-50 cursor-pointer'
                  }`}
                >
                  <i className="fas fa-chevron-left text-[10px] sm:text-xs"></i> <span>Previous</span>
                </button>
                
                <div className="flex gap-1 items-center flex-wrap justify-center">
                  {Array.from({ length: totalPages }, (_, i) => i + 1).map(page => (
                    <button
                      key={page}
                      onClick={() => setCurrentPage(page)}
                      className={`px-2.5 sm:px-3 py-2 rounded-lg border border-[#e6e9ef] text-xs sm:text-sm min-w-[36px] sm:min-w-[40px] transition-all min-h-[36px] sm:min-h-[auto] ${
                        currentPage === page
                          ? 'bg-gradient-to-r from-primary via-primary-dark to-indigo-600 text-white font-bold'
                          : 'bg-white text-[#334155] hover:bg-gray-50 font-semibold cursor-pointer'
                      }`}
                    >
                      {page}
                    </button>
                  ))}
                </div>
                
                <button
                  onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                  disabled={currentPage === totalPages}
                  className={`w-full sm:w-auto px-3 sm:px-4 py-2 rounded-lg border border-[#e6e9ef] text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 sm:gap-2 transition-all min-h-[36px] sm:min-h-[auto] ${
                    currentPage === totalPages
                      ? 'bg-[#f1f5f9] text-[#94a3b8] cursor-not-allowed'
                      : 'bg-white text-[#334155] hover:bg-gray-50 cursor-pointer'
                  }`}
                >
                  <span>Next</span> <i className="fas fa-chevron-right text-[10px] sm:text-xs"></i>
                </button>
                
                <div className="w-full sm:w-auto text-center sm:text-left px-2 sm:px-3 py-2 bg-white rounded-lg border border-[#e6e9ef] text-xs sm:text-sm text-[#64748b] font-semibold">
                  Page {currentPage} of {totalPages}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Read-Only Record View Modal */}
      {viewingRecord && (
        <div 
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto" 
          onClick={closeViewModal}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              closeViewModal();
            }
          }}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-labelledby="view-record-title"
        >
          <div 
            className="bg-white rounded-2xl sm:rounded-3xl p-6 sm:p-8 max-w-4xl w-full shadow-2xl my-8 max-h-[90vh] overflow-y-auto" 
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center mb-4 sm:mb-6">
              <h2 id="view-record-title" className="text-xl sm:text-2xl md:text-3xl font-bold gradient-text flex items-center gap-2 sm:gap-3">
                <div className="w-8 h-8 sm:w-10 sm:h-10 bg-gradient-to-br from-primary to-primary-dark rounded-xl flex items-center justify-center">
                  <i className="fas fa-clipboard-check text-white text-sm sm:text-base"></i>
                </div>
                Daily Business Record - Read Only
              </h2>
              <button
                onClick={closeViewModal}
                className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-600 hover:text-gray-800 transition-all duration-300 flex items-center justify-center btn-hover-scale"
                aria-label="Close modal"
              >
                <i className="fas fa-times text-sm sm:text-base"></i>
              </button>
            </div>

            <div className="space-y-4 sm:space-y-6">
              {/* Date */}
              <div className="bg-gradient-to-r from-primary/10 to-accent/10 rounded-xl p-3 sm:p-4 border-2 border-primary/20">
                <label className="block text-xs sm:text-sm font-semibold text-[#7b8aa3] mb-2 flex items-center gap-2">
                  <i className="fas fa-calendar-alt text-xs sm:text-sm"></i> Business Date
                </label>
                <div className="text-base sm:text-lg font-bold text-gray-800">
                  {formatDate(viewingRecord.business_date)}
                </div>
              </div>

              {/* Opening Balance */}
              <div className="bg-gradient-to-r from-green-50 to-emerald-50 rounded-xl p-4 border-2 border-green-200">
                <label className="block text-sm font-semibold text-[#7b8aa3] mb-2 flex items-center gap-2">
                  <i className="fas fa-wallet"></i> Opening balance (cash available in store)
                </label>
                <div className="text-2xl font-bold text-green-700">
                  {formatRupee(viewingRecord.opening_balance || '0')}
                </div>
              </div>

              {/* Business Income Section */}
              <div className="border-l-4 border-[#1b8a50] bg-[#e9fbf1] rounded-xl p-5">
                <h5 className="text-base font-semibold text-[#1b8a50] mb-4 flex items-center gap-2">
                  <i className="fas fa-arrow-up"></i> Business Income
                </h5>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-semibold text-[#7b8aa3] mb-2 flex items-center gap-2">
                      <i className="fas fa-money-bill-wave"></i> Cash
                    </label>
                    <div className="text-lg font-bold text-gray-800 bg-white rounded-lg p-3 border border-gray-200">
                      {formatRupee(viewingRecord.cash || '0')}
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-[#7b8aa3] mb-2 flex items-center gap-2">
                      <i className="fas fa-mobile-alt"></i> GPay
                    </label>
                    <div className="text-lg font-bold text-gray-800 bg-white rounded-lg p-3 border border-gray-200">
                      {formatRupee(viewingRecord.gpay || '0')}
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-[#7b8aa3] mb-2 flex items-center gap-2">
                      <i className="fas fa-credit-card"></i> Debit Card
                    </label>
                    <div className="text-lg font-bold text-gray-800 bg-white rounded-lg p-3 border border-gray-200">
                      {formatRupee(viewingRecord.debit_card || '0')}
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-[#7b8aa3] mb-2 flex items-center gap-2">
                      <i className="fas fa-credit-card"></i> Credit Card
                    </label>
                    <div className="text-lg font-bold text-gray-800 bg-white rounded-lg p-3 border border-gray-200">
                      {formatRupee(viewingRecord.credit_card || '0')}
                    </div>
                  </div>
                </div>
                <div className="mt-4 bg-gradient-to-b from-[#e9fbf1] to-[#dff7ea] border border-[#1b8a50]/10 rounded-xl p-4">
                  <div className="flex flex-col gap-1">
                    <div className="flex justify-between items-center">
                      <span className="text-sm font-semibold text-[#1b8a50]">Total Business Income</span>
                      <span className="text-lg font-bold text-[#1b8a50]">
                        {formatRupee((parseFloat(viewingRecord.cash || 0) + parseFloat(viewingRecord.gpay || 0) + parseFloat(viewingRecord.debit_card || 0) + parseFloat(viewingRecord.credit_card || 0)))} <span className="text-xs font-normal text-gray-600">(without opening balance)</span>
                      </span>
                    </div>
                    <div className="flex justify-end items-center">
                      <span className="text-xs font-normal text-gray-600">
                        {formatRupee((parseFloat(viewingRecord.opening_balance || 0) + parseFloat(viewingRecord.cash || 0) + parseFloat(viewingRecord.gpay || 0) + parseFloat(viewingRecord.debit_card || 0) + parseFloat(viewingRecord.credit_card || 0)))} <span className="text-xs">(with opening balance without expenses)</span>
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Expenses Section */}
              <div className="border-l-4 border-[#ef4444] bg-[#fef2f2] rounded-xl p-5">
                <h5 className="text-base font-semibold text-[#ef4444] mb-4 flex items-center gap-2">
                  <i className="fas fa-arrow-down"></i> Business Expenses
                </h5>
                <div className="space-y-2">
                  {viewingExpenses.length ? (
                    viewingExpenses.map((exp, idx) => (
                      <div key={idx} className="flex items-center justify-between bg-white rounded-lg p-3 border border-gray-200">
                        <div className="text-sm font-semibold text-gray-700">{exp.reason || 'Expense'}</div>
                        <div className="text-lg font-bold text-gray-800">{formatRupee(exp.amount || 0)}</div>
                      </div>
                    ))
                  ) : (
                    <div className="text-sm text-gray-500">No expenses recorded</div>
                  )}
                </div>
                <div className="mt-4 bg-gradient-to-b from-[#fee2e2] to-[#fecaca] border border-[#ef4444]/10 rounded-xl p-4">
                  <div className="flex justify-between items-center">
                    <span className="text-sm font-semibold text-[#ef4444]">Total Expenses</span>
                    <span className="text-lg font-bold text-[#ef4444]">
                      {formatRupee(viewingRecord.total_expenses || viewingRecord.other_expenses || '0')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Summary Section */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-gradient-to-br from-blue-50 to-indigo-50 rounded-xl p-5 border-2 border-blue-200">
                  <label className="block text-sm font-semibold text-[#7b8aa3] mb-2 flex items-center gap-2">
                    <i className="fas fa-chart-line"></i> Net Profit
                  </label>
                  <div className="text-2xl font-bold text-blue-700">
                    {formatRupee(viewingRecord.net_profit || '0')}
                  </div>
                </div>
                <div className="bg-gradient-to-br from-purple-50 to-pink-50 rounded-xl p-5 border-2 border-purple-200">
                  <label className="block text-sm font-semibold text-[#7b8aa3] mb-2 flex items-center gap-2">
                    <i className="fas fa-wallet"></i> Closing Balance
                  </label>
                  <div className="text-2xl font-bold text-purple-700">
                    {formatRupee(viewingRecord.closing_balance || '0')}
                  </div>
                  <div className="text-xs text-gray-600 mt-1">(Opening balance + Cash sales - Total Expenses)</div>
                </div>
              </div>
              
              {/* Cash Received */}
              {viewingRecord.cash_received !== undefined && viewingRecord.cash_received !== null && viewingRecord.cash_received !== '' && (
                <>
                  <div className="bg-gradient-to-r from-amber-50 to-yellow-50 rounded-xl p-4 border-2 border-amber-200">
                    <label className="block text-sm font-semibold text-[#7b8aa3] mb-2 flex items-center gap-2">
                      <i className="fas fa-hand-holding-usd"></i> Cash Received
                    </label>
                    <div className="text-2xl font-bold text-amber-700">
                      {formatRupee(viewingRecord.cash_received || '0')}
                    </div>
                  </div>
                  
                  {/* Opening Balance for Next Day */}
                  <div className="bg-gradient-to-r from-green-100 to-emerald-100 rounded-xl p-4 border-2 border-green-300">
                    <label className="block text-sm font-semibold text-[#7b8aa3] mb-2 flex items-center gap-2">
                      <i className="fas fa-calendar-plus"></i> Opening balance (cash available in shop) for next day
                    </label>
                    <div className="text-2xl font-bold text-green-700">
                      {formatRupee((parseFloat(viewingRecord.closing_balance || 0) - parseFloat(viewingRecord.cash_received || 0)))}
                    </div>
                    <div className="text-xs text-gray-600 mt-1">(Closing balance - Cash received)</div>
                  </div>
                </>
              )}
            </div>

            <div className="flex flex-col sm:flex-row justify-end gap-3 sm:gap-4 mt-6 sm:mt-8">
              <button
                onClick={closeViewModal}
                className="w-full sm:w-auto px-4 sm:px-6 py-2.5 sm:py-3 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl font-bold transition-all duration-300"
                aria-label="Close modal"
              >
                Close
              </button>
              {hasPermission('daily_business', 'view') && (
                <button
                  onClick={() => {
                    handleDownloadPDF(viewingRecord);
                  }}
                  className="w-full sm:w-auto px-4 sm:px-6 py-2.5 sm:py-3 bg-gradient-to-r from-purple-500 to-indigo-500 text-white rounded-xl font-bold shadow-lg hover:shadow-xl transition-all duration-300 flex items-center justify-center gap-2 btn-hover-lift"
                  aria-label="Download PDF"
                >
                  <i className="fas fa-download"></i>
                  Download PDF
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DailyBusinessPage;
