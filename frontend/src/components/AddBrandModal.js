import React, { useState, useEffect } from 'react';
import api from '../utils/api';
import { useToast } from '../context/ToastContext';
import Button from './common/Button';
import { LoadingState } from './common/Spinner';
import EmptyState from './common/EmptyState';

const AddBrandModal = ({ isOpen, onClose, onSuccess, categoryId, excludeBrandIds = [] }) => {
  const toast = useToast();
  const [brands, setBrands] = useState([]);
  const [selectedBrands, setSelectedBrands] = useState([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [mlFilter, setMlFilter] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    const handleEscape = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && categoryId) {
      fetchBrands();
      setSelectedBrands([]);
      setSearchTerm('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, categoryId]);

  const fetchBrands = async () => {
    if (!categoryId) return;

    setLoading(true);
    try {
      const excludeIdsParam = excludeBrandIds.length > 0 ? excludeBrandIds.join(',') : '';
      const url = `/stock/categories/${categoryId}/brands-for-selection${excludeIdsParam ? `?excludeIds=${excludeIdsParam}` : ''}`;

      const response = await api.get(url);
      setBrands(response.data.brands || []);
    } catch (error) {
      console.error('Error fetching brands:', error);
      toast.error('Failed to load brands');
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
      toast.error('Please select at least one brand');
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
      toast.error('Failed to add brands');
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
      className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-brand-modal-title"
    >
      <div
        className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full max-h-[90vh] flex flex-col slide-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-4 border-b border-gray-200">
          <div className="flex justify-between items-center mb-3">
            <h2 id="add-brand-modal-title" className="text-lg font-bold text-gray-800">
              Add Brands to Stock Check
            </h2>
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-full flex items-center justify-center text-gray-500 hover:bg-gray-100 hover:text-gray-700 transition-all text-xl font-bold"
              aria-label="Close"
            >
              &times;
            </button>
          </div>

          {/* Search and Filters */}
          <div className="flex gap-2 mb-3 flex-wrap">
            <label htmlFor="add-brand-search" className="sr-only">Search brands</label>
            <input
              id="add-brand-search"
              type="text"
              placeholder="Search brands..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="flex-1 min-w-[150px] px-3.5 py-2.5 rounded-lg border-2 border-gray-200 outline-none text-sm min-h-[40px] focus:border-primary focus:ring-4 focus:ring-primary/10 transition-all"
            />
            <label htmlFor="add-brand-ml-filter" className="sr-only">Filter by size</label>
            <select
              id="add-brand-ml-filter"
              value={mlFilter}
              onChange={(e) => setMlFilter(e.target.value)}
              className="px-3.5 py-2.5 rounded-lg border-2 border-gray-200 outline-none text-sm min-w-[120px] bg-white cursor-pointer min-h-[40px] focus:border-primary focus:ring-4 focus:ring-primary/10 transition-all"
            >
              <option value="">All ML/LTR</option>
              {uniqueMlValues.map(ml => (
                <option key={ml} value={ml}>{ml}</option>
              ))}
            </select>
          </div>

          <p className="text-xs text-gray-500">
            {selectedBrands.length} brand(s) selected
            {excludeBrandIds.length > 0 && (
              <span className="ml-2 text-amber-600">
                <i className="fas fa-info-circle" aria-hidden="true"></i> {excludeBrandIds.length} brand(s) already added
              </span>
            )}
          </p>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4">
          {loading ? (
            <LoadingState label="Loading brands..." />
          ) : filteredBrands.length === 0 ? (
            <EmptyState
              icon="fa-wine-bottle"
              title={searchTerm ? 'No brands match your search' : 'No brands available for this category'}
            />
          ) : (
            <div className="grid gap-2.5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))' }}>
              {filteredBrands.map((brand) => {
                const isHighlighted = searchTerm && brand.name.toLowerCase().includes(searchTerm.toLowerCase());
                const isExcluded = excludeBrandIds.includes(brand.id);
                const selected = isBrandSelected(brand.id);

                return (
                  <label
                    key={brand.id}
                    className={`flex items-center p-3 rounded-lg border-2 transition-all ${
                      isExcluded ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
                    } ${
                      selected
                        ? 'border-primary bg-primary/5'
                        : isExcluded || isHighlighted
                          ? 'border-amber-400 bg-amber-50'
                          : 'border-gray-200 bg-white hover:border-gray-400'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={selected}
                      onChange={() => !isExcluded && toggleBrandSelection(brand)}
                      disabled={isExcluded}
                      className="mr-3 w-4 h-4 accent-primary shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <span className="text-sm font-medium text-gray-800 block truncate">
                        {brand.name}
                      </span>
                      {brand.size && (
                        <span className="text-xs text-gray-500 block mt-0.5">
                          {brand.size}
                        </span>
                      )}
                      {isExcluded && (
                        <span className="text-[11px] text-amber-600 font-semibold block mt-1">
                          <i className="fas fa-exclamation-triangle" aria-hidden="true"></i> Already added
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
        <div className="p-4 border-t border-gray-200 flex justify-end gap-2.5 flex-wrap">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSubmit} loading={submitting} disabled={selectedBrands.length === 0}>
            {submitting ? 'Adding...' : `Add ${selectedBrands.length} Brand(s)`}
          </Button>
        </div>
      </div>
    </div>
  );
};

export default AddBrandModal;
