import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { jsPDF } from 'jspdf';
import { useAuth } from '../../context/AuthContext';

const DailyBusinessPage = () => {
  const { user } = useAuth();
  const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000/api';

  // Form state
  const [showForm, setShowForm] = useState(false);
  const [editingRecord, setEditingRecord] = useState(null);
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
    other_expenses: ''
  });

  // Records state
  const [records, setRecords] = useState([]);
  const [filteredRecords, setFilteredRecords] = useState([]);
  const [loading, setLoading] = useState(false);

  // Filter state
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

  // Load records on mount
  useEffect(() => {
    loadRecords();
  }, []);

  // Update summary when records change
  useEffect(() => {
    calculateSummary();
  }, [records]);

  // Apply filters when they change
  useEffect(() => {
    applyFilters();
  }, [records, startDate, endDate, searchTerm]);

  const loadRecords = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem('token');
      if (!token) {
        console.error('No authentication token found');
        return;
      }
      const response = await axios.get(`${API_URL}/daily-business`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (response.data && response.data.records) {
        const sortedRecords = response.data.records.sort((a, b) => 
          new Date(b.business_date) - new Date(a.business_date)
        );
        setRecords(sortedRecords);
        setFilteredRecords(sortedRecords);
      }
    } catch (error) {
      console.error('Error loading records:', error);
      let errorMessage = 'Failed to load records';
      
      if (error.response) {
        if (error.response.data?.error) {
          errorMessage = typeof error.response.data.error === 'string' 
            ? error.response.data.error 
            : JSON.stringify(error.response.data.error);
        } else if (error.response.data?.message) {
          errorMessage = error.response.data.message;
        } else if (error.response.status === 401) {
          errorMessage = 'Authentication failed. Please login again.';
        }
      } else if (error.message) {
        errorMessage = error.message;
      }
      
      console.error('Load records error:', errorMessage);
      // Don't show alert for load errors, just log them
    } finally {
      setLoading(false);
    }
  };

  const calculateSummary = () => {
    const totals = records.reduce((acc, record) => {
      acc.totalIncome += parseFloat(record.total_income) || 0;
      acc.totalExpenses += parseFloat(record.total_expenses) || 0;
      acc.netProfit += parseFloat(record.net_profit) || 0;
      acc.closingBalance += parseFloat(record.closing_balance) || 0;
      return acc;
    }, { totalIncome: 0, totalExpenses: 0, netProfit: 0, closingBalance: 0 });
    setSummary(totals);
  };

  const applyFilters = () => {
    let filtered = [...records];

    // Date filter
    if (startDate) {
      filtered = filtered.filter(record => 
        new Date(record.business_date) >= new Date(startDate)
      );
    }
    if (endDate) {
      filtered = filtered.filter(record => 
        new Date(record.business_date) <= new Date(endDate)
      );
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
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const parseNum = (value) => {
    const v = parseFloat(value);
    return isFinite(v) ? v : 0;
  };

  const calculateTotals = () => {
    const opening = parseNum(formData.opening_balance);
    const cash = parseNum(formData.cash);
    const gpay = parseNum(formData.gpay);
    const debit = parseNum(formData.debit_card);
    const credit = parseNum(formData.credit_card);
    const excise = parseNum(formData.excise_person);
    const police = parseNum(formData.police_person);
    const food = parseNum(formData.food);
    const salary = parseNum(formData.salary_payment);
    const otherExpenses = parseNum(formData.other_expenses);

    const businessIncome = cash + gpay + debit + credit;
    const totalIncome = opening + businessIncome;
    const coreExpenses = excise + police + food + salary;
    const totalExpenses = coreExpenses + otherExpenses;
    const netProfit = (opening + businessIncome) - coreExpenses;
    const closing = totalIncome - totalExpenses;

    return {
      businessIncome,
      totalIncome,
      totalExpenses,
      netProfit,
      closing
    };
  };

  const formatRupee = (value) => {
    return '₹' + Number(value || 0).toFixed(2);
  };

  const formatDate = (dateString) => {
    return new Date(dateString).toLocaleDateString('en-IN', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const token = localStorage.getItem('token');
      const totals = calculateTotals();

      const payload = {
        business_date: formData.business_date,
        opening_balance: parseNum(formData.opening_balance),
        cash: parseNum(formData.cash),
        gpay: parseNum(formData.gpay),
        debit_card: parseNum(formData.debit_card),
        credit_card: parseNum(formData.credit_card),
        excise_person: parseNum(formData.excise_person),
        police_person: parseNum(formData.police_person),
        food: parseNum(formData.food),
        salary_payment: parseNum(formData.salary_payment),
        other_expenses: parseNum(formData.other_expenses)
      };

      if (editingRecord) {
        await axios.put(`${API_URL}/daily-business/${editingRecord.id}`, payload, {
          headers: { Authorization: `Bearer ${token}` }
        });
        alert('Record updated successfully!');
      } else {
        await axios.post(`${API_URL}/daily-business`, payload, {
          headers: { Authorization: `Bearer ${token}` }
        });
        alert('Record created successfully!');
      }

      resetForm();
      loadRecords();
    } catch (error) {
      console.error('Error submitting:', error);
      let errorMessage = 'Failed to save record';
      
      if (error.response) {
        if (error.response.data?.error) {
          errorMessage = typeof error.response.data.error === 'string' 
            ? error.response.data.error 
            : JSON.stringify(error.response.data.error);
        } else if (error.response.data?.errors) {
          // Handle validation errors array
          const errors = Array.isArray(error.response.data.errors)
            ? error.response.data.errors.map(err => err.msg || err.message || JSON.stringify(err)).join(', ')
            : JSON.stringify(error.response.data.errors);
          errorMessage = errors;
        } else if (error.response.data?.message) {
          errorMessage = error.response.data.message;
        }
      } else if (error.message) {
        errorMessage = error.message;
      }
      
      alert(errorMessage);
    }
  };

  const resetForm = () => {
    setFormData({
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
      other_expenses: ''
    });
    setEditingRecord(null);
    setShowForm(false);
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
      other_expenses: record.other_expenses || ''
    });
    setEditingRecord(record);
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this record?')) return;

    try {
      const token = localStorage.getItem('token');
      await axios.delete(`${API_URL}/daily-business/${id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      alert('Record deleted successfully!');
      loadRecords();
    } catch (error) {
      console.error('Error deleting:', error);
      let errorMessage = 'Failed to delete record';
      
      if (error.response) {
        if (error.response.data?.error) {
          errorMessage = typeof error.response.data.error === 'string' 
            ? error.response.data.error 
            : JSON.stringify(error.response.data.error);
        } else if (error.response.data?.message) {
          errorMessage = error.response.data.message;
        }
      } else if (error.message) {
        errorMessage = error.message;
      }
      
      alert(errorMessage);
    }
  };

  const handleView = (record) => {
    const details = `
Daily Business Record

Date: ${formatDate(record.business_date)}
Opening Balance: ${formatRupee(record.opening_balance)}

Business Income:
  - Cash: ${formatRupee(record.cash)}
  - GPay: ${formatRupee(record.gpay)}
  - Debit Card: ${formatRupee(record.debit_card)}
  - Credit Card: ${formatRupee(record.credit_card)}
Total Business Income: ${formatRupee((parseFloat(record.cash || 0) + parseFloat(record.gpay || 0) + parseFloat(record.debit_card || 0) + parseFloat(record.credit_card || 0)))}

Expenses:
  - Excise Person: ${formatRupee(record.excise_person)}
  - Police Person: ${formatRupee(record.police_person)}
  - Food: ${formatRupee(record.food)}
  - Salary: ${formatRupee(record.salary_payment)}
  - Other Expenses: ${formatRupee(record.other_expenses)}
Total Expenses: ${formatRupee(record.total_expenses)}

Net Profit: ${formatRupee(record.net_profit)}
Closing Balance: ${formatRupee(record.closing_balance)}
    `;
    alert(details);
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

      const sections = [
        {
          title: 'INCOME DETAILS',
          color: [220, 255, 220],
          textColor: [0, 100, 0],
          rows: [
            ['Opening Balance', formatRupee(data.opening_balance)],
            ['Cash Sales', formatRupee(data.cash)],
            ['GPay Transactions', formatRupee(data.gpay)],
            ['Debit Card Payments', formatRupee(data.debit_card)],
            ['Credit Card Payments', formatRupee(data.credit_card)],
            ['Total Business Income', formatRupee((parseFloat(data.cash || 0) + parseFloat(data.gpay || 0) + parseFloat(data.debit_card || 0) + parseFloat(data.credit_card || 0)))]
          ]
        },
        {
          title: 'EXPENSE DETAILS',
          color: [255, 220, 220],
          textColor: [150, 0, 0],
          rows: [
            ['Excise Person Expense', formatRupee(data.excise_person)],
            ['Police Person Expense', formatRupee(data.police_person)],
            ['Food Expense', formatRupee(data.food)],
            ['Salary Payment', formatRupee(data.salary_payment)],
            ['Other Expenses', formatRupee(data.other_expenses)],
            ['Total Expenses', formatRupee(data.total_expenses)]
          ]
        },
        {
          title: 'SUMMARY',
          color: [220, 220, 255],
          textColor: [60, 60, 150],
          rows: [
            ['Net Profit', formatRupee(data.net_profit)],
            ['Closing Balance', formatRupee(data.closing_balance)]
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
          formatRupee(record.opening_balance),
          formatRupee(businessIncome),
          formatRupee(record.total_expenses),
          formatRupee(record.net_profit),
          formatRupee(record.closing_balance)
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

  return (
    <div className="max-w-7xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6">
          <div>
            <h1 className="text-3xl md:text-4xl font-bold bg-gradient-to-r from-[#0f2b57] to-[#4361ee] bg-clip-text text-transparent mb-2">
              Daily Business Tracker
            </h1>
            <p className="text-[#7b8aa3] text-sm md:text-base">Track your daily income and expenses with advanced analytics</p>
          </div>
          {!showForm && (
            <button
              onClick={() => setShowForm(true)}
              className="px-6 py-3 bg-gradient-to-r from-[#6a11cb] to-[#2575fc] text-white font-semibold rounded-xl shadow-lg hover:shadow-xl transition-all hover:-translate-y-0.5 flex items-center gap-2"
            >
              <i className="fas fa-plus"></i> Create New Entry
            </button>
          )}
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6 mb-8">
          <div className="bg-white rounded-2xl p-5 shadow-lg hover:shadow-xl transition-all hover:-translate-y-1">
            <h3 className="text-sm font-semibold text-[#7b8aa3] mb-2">Total Income</h3>
            <div className="text-2xl font-bold text-[#1b8a50]">{formatRupee(summary.totalIncome)}</div>
            <div className="text-xs text-[#7b8aa3] mt-2">All income sources combined</div>
          </div>
          <div className="bg-white rounded-2xl p-5 shadow-lg hover:shadow-xl transition-all hover:-translate-y-1">
            <h3 className="text-sm font-semibold text-[#7b8aa3] mb-2">Total Expenses</h3>
            <div className="text-2xl font-bold text-[#d94343]">{formatRupee(summary.totalExpenses)}</div>
            <div className="text-xs text-[#7b8aa3] mt-2">All business expenses</div>
          </div>
          <div className="bg-white rounded-2xl p-5 shadow-lg hover:shadow-xl transition-all hover:-translate-y-1">
            <h3 className="text-sm font-semibold text-[#7b8aa3] mb-2">Net Profit</h3>
            <div className="text-2xl font-bold text-[#1f6df2]">{formatRupee(summary.netProfit)}</div>
            <div className="text-xs text-[#7b8aa3] mt-2">Income minus expenses</div>
          </div>
          <div className="bg-white rounded-2xl p-5 shadow-lg hover:shadow-xl transition-all hover:-translate-y-1">
            <h3 className="text-sm font-semibold text-[#7b8aa3] mb-2">Closing Balance</h3>
            <div className="text-2xl font-bold text-[#6b46c1]">{formatRupee(summary.closingBalance)}</div>
            <div className="text-xs text-[#7b8aa3] mt-2">Final balance after transactions</div>
          </div>
        </div>
      </div>

      {/* Business Form */}
      {showForm && (
        <div className="bg-white rounded-2xl p-6 md:p-8 shadow-lg mb-8">
          <div className="flex justify-between items-center mb-6">
            <h4 className="text-xl font-semibold text-[#0f2b57]">
              {editingRecord ? 'Edit Daily Business Entry' : 'Daily Business Entry'}
            </h4>
            <button
              onClick={resetForm}
              className="text-gray-500 hover:text-gray-700 text-xl"
            >
              <i className="fas fa-times"></i>
            </button>
          </div>

          <form onSubmit={handleSubmit}>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Date Field */}
              <div className="lg:col-span-2">
                <label className="block text-sm font-semibold text-[#7b8aa3] mb-2">Entry Date</label>
                <input
                  type="date"
                  name="business_date"
                  value={formData.business_date}
                  onChange={handleInputChange}
                  required
                  className="w-full px-4 py-3 rounded-xl border border-[#e6e9ef] bg-[#fbfdff] focus:outline-none focus:ring-2 focus:ring-[#4361ee]"
                />
              </div>

              {/* Income Section */}
              <div>
                <div className="border-l-4 border-[#10b981] bg-[#f0fdf4] rounded-xl p-5 mb-4">
                  <h5 className="text-base font-semibold text-[#10b981] mb-4 flex items-center gap-2">
                    <i className="fas fa-money-bill-wave"></i> Business Income
                  </h5>
                  <div className="space-y-4">
                    <div>
                      <label className="block text-sm font-semibold text-[#7b8aa3] mb-2">Opening Balance</label>
                      <input
                        type="number"
                        name="opening_balance"
                        value={formData.opening_balance}
                        onChange={handleInputChange}
                        min="0"
                        step="0.01"
                        placeholder="0.00"
                        className="w-full px-4 py-3 rounded-xl border border-[#e6e9ef] bg-[#fbfdff] focus:outline-none focus:ring-2 focus:ring-[#4361ee]"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-[#7b8aa3] mb-2 flex items-center gap-2">
                        <i className="fas fa-money-bill"></i> Cash Sales
                      </label>
                      <input
                        type="number"
                        name="cash"
                        value={formData.cash}
                        onChange={handleInputChange}
                        min="0"
                        step="0.01"
                        placeholder="0.00"
                        className="w-full px-4 py-3 rounded-xl border border-[#e6e9ef] bg-[#fbfdff] focus:outline-none focus:ring-2 focus:ring-[#4361ee]"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-[#7b8aa3] mb-2 flex items-center gap-2">
                        <i className="fas fa-mobile-alt"></i> GPay Transactions
                      </label>
                      <input
                        type="number"
                        name="gpay"
                        value={formData.gpay}
                        onChange={handleInputChange}
                        min="0"
                        step="0.01"
                        placeholder="0.00"
                        className="w-full px-4 py-3 rounded-xl border border-[#e6e9ef] bg-[#fbfdff] focus:outline-none focus:ring-2 focus:ring-[#4361ee]"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-[#7b8aa3] mb-2 flex items-center gap-2">
                        <i className="fas fa-credit-card"></i> Debit Card Payments
                      </label>
                      <input
                        type="number"
                        name="debit_card"
                        value={formData.debit_card}
                        onChange={handleInputChange}
                        min="0"
                        step="0.01"
                        placeholder="0.00"
                        className="w-full px-4 py-3 rounded-xl border border-[#e6e9ef] bg-[#fbfdff] focus:outline-none focus:ring-2 focus:ring-[#4361ee]"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-[#7b8aa3] mb-2 flex items-center gap-2">
                        <i className="fas fa-credit-card"></i> Credit Card Payments
                      </label>
                      <input
                        type="number"
                        name="credit_card"
                        value={formData.credit_card}
                        onChange={handleInputChange}
                        min="0"
                        step="0.01"
                        placeholder="0.00"
                        className="w-full px-4 py-3 rounded-xl border border-[#e6e9ef] bg-[#fbfdff] focus:outline-none focus:ring-2 focus:ring-[#4361ee]"
                      />
                    </div>
                  </div>
                </div>
                <div className="bg-gradient-to-b from-[#e9fbf1] to-[#dff7ea] border border-[#1b8a50]/10 rounded-xl p-4">
                  <div className="flex justify-between items-center">
                    <span className="text-sm font-semibold text-[#1b8a50]">Total Business Income</span>
                    <span className="text-lg font-bold text-[#1b8a50]">{formatRupee(totals.totalIncome)}</span>
                  </div>
                </div>
              </div>

              {/* Expenses Section */}
              <div>
                <div className="border-l-4 border-[#ef4444] bg-[#fef2f2] rounded-xl p-5 mb-4">
                  <h5 className="text-base font-semibold text-[#ef4444] mb-4 flex items-center gap-2">
                    <i className="fas fa-receipt"></i> Business Expenses
                  </h5>
                  <div className="space-y-4">
                    <div>
                      <label className="block text-sm font-semibold text-[#7b8aa3] mb-2 flex items-center gap-2">
                        <i className="fas fa-user-shield"></i> Excise Person Expense
                      </label>
                      <input
                        type="number"
                        name="excise_person"
                        value={formData.excise_person}
                        onChange={handleInputChange}
                        min="0"
                        step="0.01"
                        placeholder="0.00"
                        className="w-full px-4 py-3 rounded-xl border border-[#e6e9ef] bg-[#fbfdff] focus:outline-none focus:ring-2 focus:ring-[#4361ee]"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-[#7b8aa3] mb-2 flex items-center gap-2">
                        <i className="fas fa-shield-alt"></i> Police Person Expense
                      </label>
                      <input
                        type="number"
                        name="police_person"
                        value={formData.police_person}
                        onChange={handleInputChange}
                        min="0"
                        step="0.01"
                        placeholder="0.00"
                        className="w-full px-4 py-3 rounded-xl border border-[#e6e9ef] bg-[#fbfdff] focus:outline-none focus:ring-2 focus:ring-[#4361ee]"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-[#7b8aa3] mb-2 flex items-center gap-2">
                        <i className="fas fa-utensils"></i> Food Expense
                      </label>
                      <input
                        type="number"
                        name="food"
                        value={formData.food}
                        onChange={handleInputChange}
                        min="0"
                        step="0.01"
                        placeholder="0.00"
                        className="w-full px-4 py-3 rounded-xl border border-[#e6e9ef] bg-[#fbfdff] focus:outline-none focus:ring-2 focus:ring-[#4361ee]"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-[#7b8aa3] mb-2 flex items-center gap-2">
                        <i className="fas fa-money-check"></i> Salary Payment
                      </label>
                      <input
                        type="number"
                        name="salary_payment"
                        value={formData.salary_payment}
                        onChange={handleInputChange}
                        min="0"
                        step="0.01"
                        placeholder="0.00"
                        className="w-full px-4 py-3 rounded-xl border border-[#e6e9ef] bg-[#fbfdff] focus:outline-none focus:ring-2 focus:ring-[#4361ee]"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-[#7b8aa3] mb-2 flex items-center gap-2">
                        <i className="fas fa-paper-plane"></i> Other Expenses
                      </label>
                      <input
                        type="number"
                        name="other_expenses"
                        value={formData.other_expenses}
                        onChange={handleInputChange}
                        min="0"
                        step="0.01"
                        placeholder="0.00"
                        className="w-full px-4 py-3 rounded-xl border border-[#e6e9ef] bg-[#fbfdff] focus:outline-none focus:ring-2 focus:ring-[#4361ee]"
                      />
                    </div>
                  </div>
                </div>
                <div className="space-y-3">
                  <div className="bg-gradient-to-b from-[#fff2f2] to-[#ffefef] border border-[#d94343]/10 rounded-xl p-4">
                    <div className="flex justify-between items-center">
                      <span className="text-sm font-semibold text-[#d94343]">Total Expenses</span>
                      <span className="text-lg font-bold text-[#d94343]">{formatRupee(totals.totalExpenses)}</span>
                    </div>
                  </div>
                  <div className="bg-gradient-to-b from-[#f0f5ff] to-[#eef4ff] border border-[#1f6df2]/10 rounded-xl p-4">
                    <div className="flex justify-between items-center">
                      <span className="text-sm font-semibold text-[#1f6df2]">Net Profit</span>
                      <span className="text-lg font-bold text-[#1f6df2]">{formatRupee(totals.netProfit)}</span>
                    </div>
                  </div>
                  <div className="bg-gradient-to-b from-[#f3e8ff] to-[#e9d5ff] border border-[#6b46c1]/10 rounded-xl p-4">
                    <div className="flex justify-between items-center">
                      <span className="text-sm font-semibold text-[#6b46c1]">Closing Balance</span>
                      <span className="text-lg font-bold text-[#6b46c1]">{formatRupee(totals.closing)}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Submit and Cancel Buttons */}
              <div className="lg:col-span-2 flex gap-4">
                <button
                  type="button"
                  onClick={resetForm}
                  className="flex-1 py-4 bg-gradient-to-r from-[#64748b] to-[#94a3b8] text-white font-bold rounded-xl shadow-lg hover:shadow-xl transition-all"
                >
                  <i className="fas fa-times mr-2"></i> Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-4 bg-gradient-to-r from-[#6a11cb] to-[#2575fc] text-white font-bold rounded-xl shadow-lg hover:shadow-xl transition-all"
                >
                  <i className="fas fa-check mr-2"></i> {editingRecord ? 'Update Daily Business' : 'Submit Daily Business'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Filters */}
      <div className="bg-white rounded-2xl p-6 shadow-lg mb-8">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
          <div>
            <label className="block text-sm font-semibold text-[#7b8aa3] mb-2">Start Date</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-4 py-3 rounded-xl border border-[#e6e9ef] bg-[#fbfdff] focus:outline-none focus:ring-2 focus:ring-[#4361ee]"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-[#7b8aa3] mb-2">End Date</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full px-4 py-3 rounded-xl border border-[#e6e9ef] bg-[#fbfdff] focus:outline-none focus:ring-2 focus:ring-[#4361ee]"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-[#7b8aa3] mb-2">Search Records</label>
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by date, amount..."
              className="w-full px-4 py-3 rounded-xl border border-[#e6e9ef] bg-[#fbfdff] focus:outline-none focus:ring-2 focus:ring-[#4361ee]"
            />
          </div>
        </div>
        <div className="flex gap-4">
          <button
            onClick={() => { setStartDate(''); setEndDate(''); setSearchTerm(''); }}
            className="px-6 py-3 bg-gradient-to-r from-[#64748b] to-[#94a3b8] text-white font-semibold rounded-xl shadow-lg hover:shadow-xl transition-all flex items-center gap-2"
          >
            <i className="fas fa-filter"></i> Clear Filters
          </button>
          <button
            onClick={handleExportAll}
            className="px-6 py-3 bg-gradient-to-r from-[#6a11cb] to-[#2575fc] text-white font-semibold rounded-xl shadow-lg hover:shadow-xl transition-all flex items-center gap-2"
          >
            <i className="fas fa-download"></i> Export All as PDF
          </button>
        </div>
      </div>

      {/* Records Table */}
      <div className="bg-white rounded-2xl p-6 shadow-lg">
        <h4 className="text-xl font-semibold text-[#0f2b57] mb-6">Daily Business Records</h4>
        {loading ? (
          <div className="text-center py-12">
            <i className="fas fa-spinner fa-spin text-4xl text-[#4361ee]"></i>
            <p className="mt-4 text-[#7b8aa3]">Loading records...</p>
          </div>
        ) : filteredRecords.length === 0 ? (
          <div className="text-center py-12 text-[#94a3b8] italic">
            No records found. Click "Create New Entry" to add your first record.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="bg-[#f8fafc]">
                  <th className="px-4 py-3 text-left text-sm font-semibold text-[#64748b]">S.No</th>
                  <th className="px-4 py-3 text-left text-sm font-semibold text-[#64748b]">Date</th>
                  <th className="px-4 py-3 text-left text-sm font-semibold text-[#64748b]">Opening Balance</th>
                  <th className="px-4 py-3 text-left text-sm font-semibold text-[#64748b]">Business Income</th>
                  <th className="px-4 py-3 text-left text-sm font-semibold text-[#64748b]">Expenses</th>
                  <th className="px-4 py-3 text-left text-sm font-semibold text-[#64748b]">Net Profit</th>
                  <th className="px-4 py-3 text-left text-sm font-semibold text-[#64748b]">Closing Balance</th>
                  <th className="px-4 py-3 text-left text-sm font-semibold text-[#64748b]">Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredRecords.map((record, index) => {
                  const businessIncome = (parseFloat(record.cash || 0) + parseFloat(record.gpay || 0) + parseFloat(record.debit_card || 0) + parseFloat(record.credit_card || 0));
                  return (
                    <tr key={record.id} className="border-b border-[#e6e9ef] hover:bg-gray-50">
                      <td className="px-4 py-3 text-sm">{index + 1}</td>
                      <td className="px-4 py-3 text-sm">{formatDate(record.business_date)}</td>
                      <td className="px-4 py-3 text-sm">{formatRupee(record.opening_balance)}</td>
                      <td className="px-4 py-3 text-sm">{formatRupee(businessIncome)}</td>
                      <td className="px-4 py-3 text-sm">{formatRupee(record.total_expenses)}</td>
                      <td className="px-4 py-3 text-sm">{formatRupee(record.net_profit)}</td>
                      <td className="px-4 py-3 text-sm">{formatRupee(record.closing_balance)}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-2">
                          <button
                            onClick={() => handleView(record)}
                            className="px-3 py-1.5 bg-blue-500 text-white text-xs rounded-lg hover:bg-blue-600 transition-colors flex items-center gap-1"
                          >
                            <i className="fas fa-eye"></i> View
                          </button>
                          <button
                            onClick={() => handleEdit(record)}
                            className="px-3 py-1.5 bg-green-500 text-white text-xs rounded-lg hover:bg-green-600 transition-colors flex items-center gap-1"
                          >
                            <i className="fas fa-edit"></i> Edit
                          </button>
                          <button
                            onClick={() => handleDelete(record.id)}
                            className="px-3 py-1.5 bg-red-500 text-white text-xs rounded-lg hover:bg-red-600 transition-colors flex items-center gap-1"
                          >
                            <i className="fas fa-trash"></i> Delete
                          </button>
                          <button
                            onClick={() => handleDownloadPDF(record)}
                            className="px-3 py-1.5 bg-purple-500 text-white text-xs rounded-lg hover:bg-purple-600 transition-colors flex items-center gap-1"
                          >
                            <i className="fas fa-download"></i> PDF
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default DailyBusinessPage;
