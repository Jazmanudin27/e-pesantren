import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Search, X, Check } from 'lucide-react';

export default function SearchableSelect({
  options = [],
  value,
  onChange,
  placeholder = '-- Pilih --',
  searchPlaceholder = 'Cari opsi...',
  required = false,
  disabled = false,
  allowClear = true,
  allowCreate = false,
  usePortal = false,
  style = {},
  triggerStyle = {},
  placement = 'bottom',
  dropdownStyle = {}
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [portalPos, setPortalPos] = useState({ top: 0, bottom: null, left: 0, width: 220 });
  const containerRef = useRef(null);
  const portalMenuRef = useRef(null);
  const searchInputRef = useRef(null);

  // Close on outside click, Escape, or resize (when portal)
  useEffect(() => {
    const handleClickOutside = (e) => {
      const inTrigger = containerRef.current && containerRef.current.contains(e.target);
      const inPortal = portalMenuRef.current && portalMenuRef.current.contains(e.target);
      if (!inTrigger && !inPortal) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    const handleResize = () => {
      if (usePortal) setIsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
    };
  }, [usePortal]);

  // Focus search input on open
  useEffect(() => {
    if (isOpen && searchInputRef.current) {
      searchInputRef.current.focus();
    } else if (!isOpen) {
      setSearch('');
    }
  }, [isOpen]);

  const toggleDropdown = () => {
    if (disabled) return;
    if (!isOpen && usePortal && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      const flipUp = spaceBelow < 250 && spaceAbove > spaceBelow;
      const menuWidth = Math.max(rect.width, 220);
      const left = Math.min(rect.left, Math.max(8, window.innerWidth - menuWidth - 8));
      setPortalPos({
        top: flipUp ? null : rect.bottom + 4,
        bottom: flipUp ? window.innerHeight - rect.top + 4 : null,
        left,
        width: menuWidth
      });
    }
    setIsOpen(!isOpen);
  };

  // Normalize options to { value, label, sublabel, searchText }
  const normalizedOptions = options.map((opt) => {
    if (typeof opt === 'object' && opt !== null) {
      const label = opt.label !== undefined ? opt.label : (opt.nama_santri || opt.nama_asatidz || opt.nama_halaqah || opt.nama_asrama || opt.nama_kamar || opt.nama || opt.name || opt.text || '');
      let sublabel = opt.sublabel;
      if (sublabel === undefined) {
        if (opt.nis) {
          sublabel = `NIS: ${opt.nis}`;
        } else if (opt.gender) {
          sublabel = opt.gender === 'L' ? 'Ikhwan' : 'Akhwat';
        } else {
          sublabel = null;
        }
      }
      if (typeof sublabel === 'string' && sublabel.includes('undefined')) {
        sublabel = sublabel.replace(/ • NIS: undefined|NIS: undefined • |NIS: undefined/g, '').trim() || null;
      }
      return {
        value: opt.value !== undefined ? opt.value : opt.id,
        label,
        sublabel,
        searchText: opt.searchText || null
      };
    }
    return { value: opt, label: String(opt), sublabel: null, searchText: null };
  });

  const selectedOption = normalizedOptions.find(
    (opt) => String(opt.value) === String(value)
  );

  const trimmedSearch = search.trim();
  const hasExactMatch = trimmedSearch
    ? normalizedOptions.some(
        (opt) => String(opt.label || '').trim().toLowerCase() === trimmedSearch.toLowerCase()
      )
    : false;
  const canCreateFromSearch = Boolean(allowCreate && trimmedSearch && !hasExactMatch);

  const filteredOptions = normalizedOptions.filter((opt) => {
    const q = search.toLowerCase();
    return (
      opt.label?.toLowerCase().includes(q) ||
      opt.sublabel?.toLowerCase().includes(q) ||
      opt.searchText?.toLowerCase().includes(q)
    );
  });

  const handleSelect = (val) => {
    onChange(val);
    setIsOpen(false);
  };

  const handleClear = (e) => {
    e.stopPropagation();
    onChange('');
    setIsOpen(false);
  };

  return (
    <div 
      ref={containerRef} 
      style={{ position: 'relative', width: '100%', boxSizing: 'border-box', userSelect: 'none', ...style }}
    >
      {/* Hidden input for HTML5 form validation if required */}
      {required && (
        <input
          type="text"
          value={value || ''}
          required={required}
          onChange={() => {}}
          style={{
            position: 'absolute',
            opacity: 0,
            width: '1px',
            height: '1px',
            bottom: 0,
            left: '50%',
            pointerEvents: 'none'
          }}
          tabIndex={-1}
        />
      )}

      {/* Trigger Box */}
      <div
        onClick={toggleDropdown}
        style={{
          width: '100%',
          boxSizing: 'border-box',
          padding: '6px 10px',
          border: isOpen ? '1px solid #0284c7' : '1px solid #cbd5e1',
          borderRadius: '6px',
          background: disabled ? '#f1f5f9' : '#ffffff',
          fontSize: '0.78rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          cursor: disabled ? 'not-allowed' : 'pointer',
          boxShadow: isOpen ? '0 0 0 2px rgba(2, 132, 199, 0.15)' : 'none',
          transition: 'all 0.15s ease',
          ...triggerStyle
        }}
      >
        <div style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginRight: '6px' }}>
          {selectedOption ? (
            <span style={{ color: triggerStyle?.color || '#0f172a', fontWeight: triggerStyle?.fontWeight || 600, display: 'block', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {selectedOption.label} {selectedOption.sublabel ? `(${selectedOption.sublabel})` : ''}
            </span>
          ) : allowCreate && value ? (
            <span style={{ color: triggerStyle?.color || '#0f172a', fontWeight: triggerStyle?.fontWeight || 600, display: 'block', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {String(value)}
            </span>
          ) : (
            <span style={{ color: triggerStyle?.color ? 'rgba(255,255,255,0.7)' : '#94a3b8', display: 'block', overflow: 'hidden', textOverflow: 'ellipsis' }}>{placeholder}</span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
          {allowClear && value && !disabled && (
            <button
              type="button"
              onClick={handleClear}
              style={{
                border: 'none',
                background: 'transparent',
                cursor: 'pointer',
                color: triggerStyle?.color ? 'rgba(255,255,255,0.75)' : '#94a3b8',
                padding: '1px',
                borderRadius: '50%',
                display: 'flex',
                alignItems: 'center'
              }}
              title="Hapus Pilihan"
            >
              <X size={12} />
            </button>
          )}
          <ChevronDown size={14} color={triggerStyle?.color || "#64748b"} style={{ transform: isOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s ease' }} />
        </div>
      </div>

      {/* Dropdown Menu */}
      {isOpen && (() => {
        const menuNode = (
          <div
            ref={usePortal ? portalMenuRef : undefined}
            style={{
              ...(usePortal
                ? {
                    position: 'fixed',
                    top: portalPos.top !== null ? `${portalPos.top}px` : 'auto',
                    bottom: portalPos.bottom !== null ? `${portalPos.bottom}px` : 'auto',
                    left: `${portalPos.left}px`,
                    width: `${portalPos.width}px`,
                    zIndex: 100005
                  }
                : {
                    position: 'absolute',
                    ...(placement === 'top'
                      ? { bottom: 'calc(100% + 6px)', top: 'auto' }
                      : { top: 'calc(100% + 4px)', bottom: 'auto' }),
                    left: 0,
                    width: '100%',
                    zIndex: 99999
                  }),
              boxSizing: 'border-box',
              background: '#ffffff',
              border: '1px solid #cbd5e1',
              borderRadius: '12px',
              boxShadow: '0 12px 32px -4px rgba(0, 0, 0, 0.22), 0 4px 12px rgba(0, 0, 0, 0.08)',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              maxHeight: '280px',
              ...dropdownStyle
            }}
          >
            {/* Search Box */}
            <div style={{ padding: '6px 8px', borderBottom: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Search size={13} color="#64748b" />
              <input
                ref={searchInputRef}
                type="text"
                placeholder={searchPlaceholder}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    if (filteredOptions.length > 0) {
                      e.preventDefault();
                      handleSelect(filteredOptions[0].value);
                    } else if (canCreateFromSearch) {
                      e.preventDefault();
                      handleSelect(trimmedSearch);
                    }
                  }
                }}
                style={{
                  width: '100%',
                  border: 'none',
                  background: 'transparent',
                  outline: 'none',
                  fontSize: '0.76rem',
                  color: '#0f172a'
                }}
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#94a3b8', padding: '1px' }}
                >
                  <X size={12} />
                </button>
              )}
            </div>

            {/* Options List */}
            <div style={{ overflowY: 'auto', flex: 1, padding: '4px' }}>
              {canCreateFromSearch && (
                <div
                  onClick={() => handleSelect(trimmedSearch)}
                  style={{
                    padding: '7px 10px',
                    borderRadius: '5px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    background: '#ecfdf5',
                    border: '1px dashed #34d399',
                    color: '#065f46',
                    fontSize: '0.76rem',
                    fontWeight: 700,
                    marginBottom: '4px'
                  }}
                >
                  <span>+ Tambah / Gunakan "{trimmedSearch}"</span>
                </div>
              )}
              {filteredOptions.length === 0 ? (
                !canCreateFromSearch && (
                  <div style={{ padding: '12px', textAlign: 'center', color: '#94a3b8', fontSize: '0.74rem' }}>
                    Tidak ada data ditemukan
                  </div>
                )
              ) : (
                filteredOptions.map((opt) => {
                  const isSelected = String(opt.value) === String(value);
                  return (
                    <div
                      key={opt.value}
                      onClick={() => handleSelect(opt.value)}
                      style={{
                        padding: '7px 10px',
                        borderRadius: '5px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        background: isSelected ? '#e0f2fe' : 'transparent',
                        color: isSelected ? '#0284c7' : '#1e293b',
                        fontSize: '0.76rem',
                        fontWeight: isSelected ? 700 : 500,
                        marginBottom: '2px',
                        transition: 'background 0.1s ease'
                      }}
                      onMouseEnter={(e) => {
                        if (!isSelected) e.currentTarget.style.background = '#f1f5f9';
                      }}
                      onMouseLeave={(e) => {
                        if (!isSelected) e.currentTarget.style.background = 'transparent';
                      }}
                    >
                      <div>
                        <div>{opt.label}</div>
                        {opt.sublabel && (
                          <div style={{ fontSize: '0.67rem', color: isSelected ? '#0369a1' : '#64748b' }}>
                            {opt.sublabel}
                          </div>
                        )}
                      </div>
                      {isSelected && <Check size={13} color="#0284c7" />}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        );

        return usePortal ? createPortal(menuNode, document.body) : menuNode;
      })()}
    </div>
  );
}
