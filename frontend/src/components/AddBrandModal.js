import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { API_URL } from '../utils/constants';

const AddBrandModal = ({ isOpen, onClose, onSuccess, categoryId, excludeBrandIds = [] }) => {
  const [brands, setBrands] = useState([]);
  const [selectedBrands, setSelectedBrands] = useState([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [mlFilter, setMlFilter] = useState('');

  useEffect(() => {
    if (isOpen && categoryId) {
      fetchBrands();
      setSelectedBrands([]);
      setSearchTerm('');
    }
  }, [isOpen, categoryId]);

  const fetchBrands = async () => {
    if (!categoryId) return;
    
    setLoading(true);
    try {
      const token = localStorage.getItem('token');
      const excludeIdsParam = excludeBrandIds.length > 0 ? excludeBrandIds.join(',') : '';
      const url = `${API_URL}/stock/categories/${categoryId}/brands-for-selection${excludeIdsParam ? `?excludeIds=${excludeIdsParam}` : ''}`;
      
      const response = await axios.get(url, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setBrands(response.data.brands || []);
    } catch (error) {
      console.error('Error fetching brands:', error);
      alert('Failed to load brands');
    } finally {
      setLoading(false);
    }
  };

  const toggleBrandSelection = (brand) => {
    setSelectedBrands(prev => {
      const exists = prev.find(sb => sb.id === brand.id);
      if (exists) {
        return prev.filter(sb => sb.id !== brand.id);
      } else {
        return [...prev, brand];
      }
    });
  };

  const isBrandSelected = (brandId) => {
    return selectedBrands.some(sb => sb.id === brandId);
  };

  const handleSubmit = async () => {
    if (selectedBrands.length === 0) {
      alert('Please select at least one brand');
      return;
    }

    setSubmitting(true);
    try {
      if (onSuccess) {
        await onSuccess(selectedBrands);
      }
      onClose?.();
    } catch (error) {
      console.error('Error adding brands:', error);
      alert('Failed to add brands');
    } finally {
      setSubmitting(false);
    }
  };

  const filteredBrands = brands.filter(brand => {
    const matchesSearch = brand.name.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesMl = !mlFilter || (brand.size && brand.size.toLowerCase().includes(mlFilter.toLowerCase()));
    return matchesSearch && matchesMl;
  });
  
  // Get unique ML values from brands for filter dropdown
  const uniqueMlValues = [...new Set(brands.map(b => b.size).filter(Boolean))].sort();

  if (!isOpen) return null;

  return (
    <div 
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        background: 'rgba(0, 0, 0, 0.5)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 50,
        padding: '16px'
      }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-brand-modal-title"
    >
      <div 
        style={{
          background: '#ffffff',
          borderRadius: '12px',
          boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
          maxWidth: '800px',
          width: '100%',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{
          padding: '16px',
          borderBottom: '1px solid #e5e7eb'
        }}>
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '12px'
          }}>
            <h2 
              id="add-brand-modal-title"
              style={{
                margin: 0,
                fontSize: '18px',
                fontWeight: 700,
                color: '#222'
              }}
            >
              Add Brands to Stock Check
            </h2>
            <button
              onClick={onClose}
              style={{
                background: 'transparent',
                border: 'none',
                fontSize: '24px',
                fontWeight: 700,
                color: '#6b7280',
                cursor: 'pointer',
                width: '32px',
                height: '32px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: '50%',
                transition: 'all 0.2s'
              }}
              onMouseEnter={(e) => {
                e.target.style.background = '#f3f4f6';
                e.target.style.color = '#374151';
              }}
              onMouseLeave={(e) => {
                e.target.style.background = 'transparent';
                e.target.style.color = '#6b7280';
              }}
            >
              ×
            </button>
          </div>
          
          {/* Search and Filters */}
          <div style={{ display: 'flex', gap: '8px', marginBottom: '12px', flexWrap: 'wrap' }}>
            <input
              type="text"
              placeholder="Search brands..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{
                flex: 1,
                minWidth: '150px',
                padding: '10px 14px',
                borderRadius: '8px',
                border: '1px solid #d1d5db',
                outline: 'none',
                fontSize: '13px',
                boxSizing: 'border-box',
                minHeight: '40px'
              }}
              onFocus={(e) => {
                e.target.style.borderColor = '#3b82f6';
                e.target.style.boxShadow = '0 0 0 3px rgba(59, 130, 246, 0.1)';
              }}
              onBlur={(e) => {
                e.target.style.borderColor = '#d1d5db';
                e.target.style.boxShadow = 'none';
              }}
            />
            <select
              value={mlFilter}
              onChange={(e) => setMlFilter(e.target.value)}
              style={{
                padding: '10px 14px',
                borderRadius: '8px',
                border: '1px solid #d1d5db',
                outline: 'none',
                fontSize: '13px',
                minWidth: '120px',
                backgroundColor: '#ffffff',
                cursor: 'pointer',
                minHeight: '40px'
              }}
            >
              <option value="">All ML/LTR</option>
              {uniqueMlValues.map(ml => (
                <option key={ml} value={ml}>{ml}</option>
              ))}
            </select>
          </div>
          
          <p style={{
            margin: '0',
            fontSize: '13px',
            color: '#6b7280'
          }}>
            {selectedBrands.length} brand(s) selected
            {excludeBrandIds.length > 0 && (
              <span style={{ marginLeft: '8px', color: '#f59e0b', fontSize: '11px' }}>
                <i className="fas fa-info-circle"></i> {excludeBrandIds.length} brand(s) already added
              </span>
            )}
          </p>
        </div>

        {/* Content */}
        <div style={{
          flex: 1,
          overflowY: 'auto',
          padding: '16px',
          WebkitOverflowScrolling: 'touch'
        }}>
          {loading ? (
            <div style={{
              textAlign: 'center',
              padding: '48px',
              color: '#6b7280'
            }}>
              Loading brands...
            </div>
          ) : filteredBrands.length === 0 ? (
            <div style={{
              textAlign: 'center',
              padding: '48px',
              color: '#6b7280'
            }}>
              {searchTerm ? 'No brands match your search.' : 'No brands available for this category.'}
            </div>
          ) : (
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))',
              gap: '10px'
            }}>
              {filteredBrands.map((brand) => {
                const isHighlighted = searchTerm && brand.name.toLowerCase().includes(searchTerm.toLowerCase());
                const isExcluded = excludeBrandIds.includes(brand.id);
                
                return (
                <label
                  key={brand.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    padding: '12px',
                    borderRadius: '8px',
                    border: isBrandSelected(brand.id) ? '2px solid #3b82f6' : isExcluded ? '2px solid #f59e0b' : '2px solid #e5e7eb',
                    background: isBrandSelected(brand.id) ? '#eff6ff' : isExcluded ? '#fef3c7' : isHighlighted ? '#fef3c7' : '#ffffff',
                    cursor: isExcluded ? 'not-allowed' : 'pointer',
                    transition: 'all 0.2s',
                    opacity: isExcluded ? 0.6 : 1
                  }}
                  onMouseEnter={(e) => {
                    if (!isBrandSelected(brand.id) && !isExcluded) {
                      e.currentTarget.style.borderColor = '#9ca3af';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (!isBrandSelected(brand.id) && !isExcluded) {
                      e.currentTarget.style.borderColor = '#e5e7eb';
                    }
                  }}
                >
                  <input
                    type="checkbox"
                    checked={isBrandSelected(brand.id)}
                    onChange={() => !isExcluded && toggleBrandSelection(brand)}
                    disabled={isExcluded}
                    style={{
                      marginRight: '12px',
                      width: '16px',
                      height: '16px',
                      cursor: isExcluded ? 'not-allowed' : 'pointer'
                    }}
                  />
                  <div style={{ flex: 1 }}>
                    <span style={{
                      fontSize: '14px',
                      fontWeight: 500,
                      color: '#222',
                      display: 'block'
                    }}>
                      {brand.name}
                    </span>
                    {brand.size && (
                      <span style={{
                        fontSize: '12px',
                        color: '#6b7280',
                        display: 'block',
                        marginTop: '2px'
                      }}>
                        {brand.size}
                      </span>
                    )}
                    {isExcluded && (
                      <span style={{
                        fontSize: '11px',
                        color: '#f59e0b',
                        display: 'block',
                        marginTop: '4px',
                        fontWeight: 600
                      }}>
                        <i className="fas fa-exclamation-triangle"></i> Already added
                      </span>
                    )}
                  </div>
                </label>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div style={{
          padding: '16px',
          borderTop: '1px solid #e5e7eb',
          display: 'flex',
          justifyContent: 'flex-end',
          gap: '10px',
          flexWrap: 'wrap'
        }}>
          <button
            onClick={onClose}
            style={{
              padding: '12px 20px',
              border: '1px solid #d1d5db',
              borderRadius: '8px',
              background: '#ffffff',
              color: '#374151',
              fontSize: '13px',
              fontWeight: 500,
              cursor: 'pointer',
              transition: 'all 0.2s',
              minHeight: '44px',
              minWidth: '100px'
            }}
            onMouseEnter={(e) => {
              e.target.style.background = '#f9fafb';
            }}
            onMouseLeave={(e) => {
              e.target.style.background = '#ffffff';
            }}
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={submitting || selectedBrands.length === 0}
            style={{
              padding: '12px 20px',
              border: 'none',
              borderRadius: '8px',
              background: selectedBrands.length === 0 ? '#d1d5db' : 'linear-gradient(90deg, #3b82f6, #2563eb)',
              color: '#ffffff',
              fontSize: '13px',
              fontWeight: 600,
              cursor: selectedBrands.length === 0 ? 'not-allowed' : 'pointer',
              transition: 'all 0.2s',
              opacity: submitting ? 0.6 : 1,
              minHeight: '44px',
              minWidth: '100px'
            }}
            onMouseEnter={(e) => {
              if (selectedBrands.length > 0 && !submitting) {
                e.target.style.transform = 'translateY(-1px)';
                e.target.style.boxShadow = '0 4px 6px rgba(0, 0, 0, 0.1)';
              }
            }}
            onMouseLeave={(e) => {
              e.target.style.transform = 'translateY(0)';
              e.target.style.boxShadow = 'none';
            }}
          >
            {submitting ? 'Adding...' : `Add ${selectedBrands.length} Brand(s)`}
          </button>
        </div>
      </div>
    </div>
  );
};

export default AddBrandModal;
