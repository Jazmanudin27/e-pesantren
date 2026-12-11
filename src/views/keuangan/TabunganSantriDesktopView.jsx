import React, { useState, useEffect, useMemo } from 'react';
import axios from 'axios';
import {
  HeartHandshake,
  Users,
  TrendingUp,
  TrendingDown,
  Wallet,
  Plus,
  Minus,
  Eye,
  Trash2,
  Search,
  RotateCw,
  X,
  Save,
  History
} from 'lucide-react';
import { toastSuccess, showError, showConfirm } from '../../utils/alert.util';
import SearchableSelect from '../../components/SearchableSelect';

const NOMINAL_PRESETS = [10000, 20000, 50000, 100000, 250000, 500000];

const formatRp = (val) => `Rp ${Math.round(parseFloat(val || 0)).toLocaleString('id-ID')}`;

const formatNumberInput = (val) => {
  if (val === undefined || val === null || val === '') return '';
  const clean = String(val).replace(/\D/g, '');
  if (!clean) return '';
  return parseInt(clean, 10).toLocaleString('id-ID');
};

const parseNumberInput = (str) => {
  if (!str) return 0;
  const clean = String(str).replace(/\D/g, '');
  return clean ? parseInt(clean, 10) : 0;
};

const formatTgl = (val) => {
  if (!val) return '-';
  try {
    return new Date(val).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch {
    return String(val);
  }
};

const getAdminName = () => {
  try {
    const sess = JSON.parse(localStorage.getItem('desktop_session') || sessionStorage.getItem('desktop_session') || '{}');
    return sess?.nama || sess?.username || 'Admin';
  } catch {
    return 'Admin';
  }
};

export default function TabunganSantriDesktopView() {
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('santri'); // 'santri' | 'riwayat'
  const [search, setSearch] = useState('');
  const [filterAsrama, setFilterAsrama] = useState('Semua');
  const [filterSaldo, setFilterSaldo] = useState('Semua'); // 'Semua' | 'ada' | 'nol'
  const [filterJenis, setFilterJenis] = useState('Semua'); // 'Semua' | 'masuk' | 'keluar'

  const [summary, setSummary] = useState({
    total_saldo: 0,
    total_masuk: 0,
    total_keluar: 0,
    total_transaksi: 0,
    total_santri_terdaftar: 0
  });
  const [santriList, setSantriList] = useState([]);
  const [riwayatGlobal, setRiwayatGlobal] = useState([]);

  // Modal Setor / Tarik
  const [trxModal, setTrxModal] = useState({
    isOpen: false,
    mode: 'setor', // 'setor' | 'tarik'
    santri_id: '',
    nominal: '',
    metode_pembayaran: 'Tunai',
    tanggal_transaksi: new Date().toISOString().slice(0, 10),
    keterangan: ''
  });
  const [submitting, setSubmitting] = useState(false);

  // Modal Detail Riwayat Santri
  const [detailModal, setDetailModal] = useState({
    isOpen: false,
    loading: false,
    data: null
  });

  const fetchTabungan = async () => {
    try {
      setLoading(true);
      const res = await axios.get('/api/tabungan?limit=2000');
      if (res.data?.success) {
        const payload = res.data || {};
        const listData = Array.isArray(payload.data)
          ? payload.data
          : Array.isArray(payload.data?.data)
            ? payload.data.data
            : [];
        const nextSummary = payload.summary || payload.data?.summary || null;
        const nextRiwayat = Array.isArray(payload.riwayat_terbaru)
          ? payload.riwayat_terbaru
          : Array.isArray(payload.data?.riwayat_terbaru)
            ? payload.data.riwayat_terbaru
            : [];
        if (nextSummary) setSummary(nextSummary);
        setSantriList(listData);
        setRiwayatGlobal(nextRiwayat);
      }
    } catch (err) {
      showError('Gagal Memuat Tabungan', err.response?.data?.message || err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTabungan();
  }, []);

  const asramaOptions = useMemo(() => {
    const set = new Set((santriList || []).map(s => s.nama_asrama).filter(Boolean));
    return Array.from(set).sort();
  }, [santriList]);

  const santriSelectOptions = useMemo(() => {
    return (santriList || []).map(s => ({
      value: String(s.id),
      label: `${s.nama_santri} (${s.nis || '-'}) — Saldo: ${formatRp(s.saldo)}`
    }));
  }, [santriList]);

  const filteredSantri = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (santriList || []).filter(s => {
      if (filterAsrama !== 'Semua' && s.nama_asrama !== filterAsrama) return false;
      const sal = parseFloat(s.saldo || 0);
      if (filterSaldo === 'ada' && sal <= 0) return false;
      if (filterSaldo === 'nol' && sal > 0) return false;
      if (q) {
        return (
          String(s.nama_santri || '').toLowerCase().includes(q) ||
          String(s.nis || '').toLowerCase().includes(q) ||
          String(s.nama_wali || '').toLowerCase().includes(q) ||
          String(s.nama_asrama || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [santriList, search, filterAsrama, filterSaldo]);

  const filteredRiwayat = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (riwayatGlobal || []).filter(r => {
      if (filterJenis !== 'Semua' && r.jenis_transaksi !== filterJenis) return false;
      if (q) {
        return (
          String(r.nama_santri || '').toLowerCase().includes(q) ||
          String(r.nis || '').toLowerCase().includes(q) ||
          String(r.kode_transaksi || '').toLowerCase().includes(q) ||
          String(r.keterangan || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [riwayatGlobal, search, filterJenis]);

  const openTrxModal = (mode = 'setor', preselectSantriId = '') => {
    setTrxModal({
      isOpen: true,
      mode,
      santri_id: preselectSantriId ? String(preselectSantriId) : '',
      nominal: '',
      metode_pembayaran: 'Tunai',
      tanggal_transaksi: new Date().toISOString().slice(0, 10),
      keterangan: mode === 'setor' ? 'Setoran Tabungan Santri' : 'Penarikan Uang Saku'
    });
  };

  const openDetailModal = async (santriId) => {
    setDetailModal({ isOpen: true, loading: true, data: null });
    try {
      const res = await axios.get(`/api/tabungan/santri/${santriId}`);
      if (res.data?.success) {
        setDetailModal({ isOpen: true, loading: false, data: res.data.data });
      }
    } catch (err) {
      showError('Gagal Memuat Detail Tabungan', err.response?.data?.message || err.message);
      setDetailModal({ isOpen: false, loading: false, data: null });
    }
  };

  const handleSubmitTrx = async (e) => {
    e.preventDefault();
    if (!trxModal.santri_id) {
      showError('Pilih Santri', 'Silakan pilih nama santri terlebih dahulu.');
      return;
    }
    const nom = parseNumberInput(trxModal.nominal);
    if (nom <= 0) {
      showError('Nominal Tidak Valid', 'Masukkan nominal lebih dari Rp 0.');
      return;
    }

    const endpoint = trxModal.mode === 'setor' ? '/api/tabungan/setor' : '/api/tabungan/tarik';
    try {
      setSubmitting(true);
      const res = await axios.post(endpoint, {
        santri_id: parseInt(trxModal.santri_id, 10),
        nominal: nom,
        metode_pembayaran: trxModal.metode_pembayaran,
        tanggal_transaksi: trxModal.tanggal_transaksi,
        keterangan: trxModal.keterangan.trim() || (trxModal.mode === 'setor' ? 'Setoran Tabungan Santri' : 'Penarikan Tabungan Santri'),
        admin_nama: getAdminName()
      });
      if (res.data?.success) {
        toastSuccess(trxModal.mode === 'setor' ? 'Setoran tabungan berhasil dicatat!' : 'Penarikan saldo berhasil dicatat!');
        const targetSantriId = trxModal.santri_id;
        setTrxModal(prev => ({ ...prev, isOpen: false }));
        fetchTabungan();
        if (detailModal.isOpen && String(detailModal.data?.santri?.id) === String(targetSantriId)) {
          openDetailModal(targetSantriId);
        }
      } else {
        showError('Gagal', res.data?.message || 'Gagal memproses transaksi');
      }
    } catch (err) {
      showError('Gagal Memproses Transaksi', err.response?.data?.message || err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleBatalTransaksi = async (trx, currentSantriId = null) => {
    const ok = await showConfirm(
      'Batalkan Transaksi Tabungan?',
      `Batalkan transaksi ${trx.kode_transaksi} (${trx.jenis_transaksi === 'masuk' ? 'Setoran' : 'Penarikan'} ${formatRp(trx.nominal)})? Saldo santri akan otomatis dikembalikan.`
    );
    if (!ok) return;
    try {
      const res = await axios.delete(`/api/tabungan/transaksi/${trx.id}`);
      if (res.data?.success) {
        toastSuccess('Transaksi tabungan berhasil dibatalkan!');
        fetchTabungan();
        if (currentSantriId) openDetailModal(currentSantriId);
      }
    } catch (err) {
      showError('Gagal Membatalkan', err.response?.data?.message || err.message);
    }
  };

  const selectedModalSantri = santriList.find(s => String(s.id) === String(trxModal.santri_id));

  return (
    <div>
      {/* 1. PAGE TITLE STRIP */}
      <div className="page-title-strip">
        <div className="page-title-left">
          <HeartHandshake size={22} className="page-title-icon" style={{ color: '#059669' }} />
          <div>
            <h2>Tabungan &amp; Uang Saku Santri</h2>
            <p>Kelola saldo titipan tabungan santri, setoran masuk, penarikan uang saku, dan riwayat mutasi</p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-outline" onClick={fetchTabungan} disabled={loading}>
            <RotateCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => openTrxModal('tarik')}
            style={{ background: '#fffbeb', color: '#b45309', borderColor: '#fde68a', fontWeight: 700 }}
          >
            <Minus size={14} /> Tarik Saldo
          </button>
          <button type="button" className="btn btn-primary" onClick={() => openTrxModal('setor')}>
            <Plus size={14} /> Setor Tabungan
          </button>
        </div>
      </div>

      {/* 2. TOP 4 COLORED STATS CARDS */}
      <div className="top-stats-grid">
        <div className="stat-card-colored stat-card-blue">
          <div>
            <div className="stat-colored-title">TOTAL SALDO TITIPAN</div>
            <div className="stat-colored-number" style={{ fontSize: '1.15rem' }}>{formatRp(summary.total_saldo)}</div>
          </div>
          <div className="stat-colored-icon-box">
            <Wallet size={22} />
          </div>
        </div>

        <div className="stat-card-colored stat-card-green">
          <div>
            <div className="stat-colored-title">TOTAL SETORAN MASUK</div>
            <div className="stat-colored-number" style={{ fontSize: '1.15rem' }}>{formatRp(summary.total_masuk)}</div>
          </div>
          <div className="stat-colored-icon-box">
            <TrendingUp size={22} />
          </div>
        </div>

        <div className="stat-card-colored stat-card-amber">
          <div>
            <div className="stat-colored-title">TOTAL PENARIKAN KELUAR</div>
            <div className="stat-colored-number" style={{ fontSize: '1.15rem' }}>{formatRp(summary.total_keluar)}</div>
          </div>
          <div className="stat-colored-icon-box">
            <TrendingDown size={22} />
          </div>
        </div>

        <div className="stat-card-colored stat-card-purple">
          <div>
            <div className="stat-colored-title">SANTRI &amp; TRANSAKSI</div>
            <div className="stat-colored-number">{summary.total_santri_terdaftar || santriList.length} Santri</div>
          </div>
          <div className="stat-colored-icon-box">
            <Users size={22} />
          </div>
        </div>
      </div>

      {/* 3. TAB FILTER BAR */}
      <div className="tab-filter-bar">
        <button type="button" className={`tab-btn ${activeTab === 'santri' ? 'active' : ''}`} onClick={() => setActiveTab('santri')}>
          <Users size={14} /> Daftar Saldo Santri ({filteredSantri.length})
        </button>
        <button type="button" className={`tab-btn ${activeTab === 'riwayat' ? 'active' : ''}`} onClick={() => setActiveTab('riwayat')}>
          <History size={14} /> Riwayat Transaksi Global ({filteredRiwayat.length})
        </button>
      </div>

      {/* 4. SEARCH & FILTER BAR */}
      <div className="filter-search-box" style={{ gap: '8px', flexWrap: 'wrap' }}>
        <div className="filter-search-input" style={{ minWidth: '220px' }}>
          <Search size={15} color="#94a3b8" />
          <input
            type="text"
            placeholder={activeTab === 'santri' ? 'Cari nama santri, NIS, wali, asrama...' : 'Cari nama santri, NIS, kode transaksi, keterangan...'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button type="button" onClick={() => setSearch('')} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#94a3b8', display: 'flex' }}>
              <X size={14} />
            </button>
          )}
        </div>

        {activeTab === 'santri' ? (
          <>
            <select className="filter-select" value={filterAsrama} onChange={(e) => setFilterAsrama(e.target.value)}>
              <option value="Semua">Semua Asrama</option>
              {asramaOptions.map(a => <option key={a} value={a}>{a}</option>)}
            </select>
            <select className="filter-select" value={filterSaldo} onChange={(e) => setFilterSaldo(e.target.value)}>
              <option value="Semua">Semua Saldo</option>
              <option value="ada">Memiliki Saldo (&gt; Rp 0)</option>
              <option value="nol">Saldo Rp 0</option>
            </select>
          </>
        ) : (
          <select className="filter-select" value={filterJenis} onChange={(e) => setFilterJenis(e.target.value)}>
            <option value="Semua">Semua Jenis Transaksi</option>
            <option value="masuk">Setor Masuk</option>
            <option value="keluar">Tarik Keluar</option>
          </select>
        )}
      </div>

      {/* 5. DATA TABLE */}
      <div className="table-container-card">
        {loading ? (
          <div style={{ padding: '40px', textAlign: 'center', color: '#64748b' }}>
            <RotateCw size={26} className="animate-spin" style={{ margin: '0 auto 8px' }} />
            <div>Memuat data tabungan santri...</div>
          </div>
        ) : activeTab === 'santri' ? (
          <table className="data-table">
            <thead>
              <tr>
                <th className="td-center" style={{ width: '45px' }}>NO</th>
                <th>SANTRI &amp; NIS</th>
                <th>KELAS &amp; ASRAMA</th>
                <th style={{ textAlign: 'right' }}>TOTAL MASUK</th>
                <th style={{ textAlign: 'right' }}>TOTAL KELUAR</th>
                <th style={{ textAlign: 'right' }}>SALDO SAAT INI</th>
                <th className="td-center">UPDATE TERAKHIR</th>
                <th className="td-center" style={{ width: '130px' }}>AKSI</th>
              </tr>
            </thead>
            <tbody>
              {filteredSantri.length === 0 ? (
                <tr>
                  <td colSpan="8" style={{ padding: '40px 20px', textAlign: 'center', color: '#64748b' }}>
                    Tidak ada data santri yang cocok dengan filter.
                  </td>
                </tr>
              ) : (
                filteredSantri.map((s, idx) => (
                  <tr key={s.id}>
                    <td className="td-center" style={{ color: '#64748b', fontWeight: 600 }}>{idx + 1}</td>
                    <td>
                      <div style={{ fontWeight: 800, color: '#0f172a' }}>{s.nama_santri}</div>
                      <div style={{ fontSize: '0.72rem', color: '#64748b' }}>NIS: {s.nis || '-'} • Wali: {s.nama_wali || '-'}</div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600, color: '#334155', fontSize: '0.78rem' }}>{s.nama_kelas || '-'}</div>
                      <div style={{ fontSize: '0.72rem', color: '#64748b' }}>{s.nama_asrama || '-'} {s.nama_kamar ? `• ${s.nama_kamar}` : ''}</div>
                    </td>
                    <td style={{ textAlign: 'right', color: '#059669', fontWeight: 700 }}>{formatRp(s.total_masuk)}</td>
                    <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 700 }}>{formatRp(s.total_keluar)}</td>
                    <td style={{ textAlign: 'right', color: '#0284c7', fontWeight: 900, fontSize: '0.88rem' }}>{formatRp(s.saldo)}</td>
                    <td className="td-center" style={{ fontSize: '0.74rem', color: '#64748b' }}>{formatTgl(s.terakhir_update)}</td>
                    <td className="td-center">
                      <div style={{ display: 'inline-flex', gap: '5px' }}>
                        <button
                          type="button"
                          className="btn-action"
                          style={{ backgroundColor: '#10b981' }}
                          onClick={() => openTrxModal('setor', s.id)}
                          title="Setor Tabungan"
                        >
                          <Plus size={13} />
                        </button>
                        <button
                          type="button"
                          className="btn-action btn-action-edit"
                          onClick={() => openTrxModal('tarik', s.id)}
                          title="Tarik Saldo"
                        >
                          <Minus size={13} />
                        </button>
                        <button
                          type="button"
                          className="btn-action btn-action-view"
                          style={{ backgroundColor: '#0284c7' }}
                          onClick={() => openDetailModal(s.id)}
                          title="Riwayat Tabungan Santri"
                        >
                          <Eye size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th className="td-center" style={{ width: '45px' }}>NO</th>
                <th style={{ width: '165px' }}>TANGGAL &amp; KODE</th>
                <th>SANTRI &amp; NIS</th>
                <th className="td-center">JENIS</th>
                <th style={{ textAlign: 'right' }}>NOMINAL</th>
                <th style={{ textAlign: 'right' }}>SALDO AKHIR</th>
                <th>KETERANGAN &amp; ADMIN</th>
                <th className="td-center" style={{ width: '75px' }}>AKSI</th>
              </tr>
            </thead>
            <tbody>
              {filteredRiwayat.length === 0 ? (
                <tr>
                  <td colSpan="8" style={{ padding: '40px 20px', textAlign: 'center', color: '#64748b' }}>
                    Belum ada transaksi tabungan tercatat.
                  </td>
                </tr>
              ) : (
                filteredRiwayat.map((r, idx) => {
                  const isMasuk = r.jenis_transaksi === 'masuk';
                  return (
                    <tr key={r.id}>
                      <td className="td-center" style={{ color: '#64748b', fontWeight: 600 }}>{idx + 1}</td>
                      <td>
                        <div style={{ fontWeight: 700, fontSize: '0.78rem' }}>{formatTgl(r.tanggal_transaksi || r.created_at)}</div>
                        <div style={{ fontSize: '0.7rem', fontFamily: 'monospace', color: '#0284c7' }}>{r.kode_transaksi}</div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 800, color: '#0f172a' }}>{r.nama_santri}</div>
                        <div style={{ fontSize: '0.72rem', color: '#64748b' }}>NIS: {r.nis || '-'} • {r.nama_kelas || '-'}</div>
                      </td>
                      <td className="td-center">
                        <span style={{ padding: '3px 8px', borderRadius: '99px', fontSize: '0.7rem', fontWeight: 800, background: isMasuk ? '#dcfce7' : '#fef3c7', color: isMasuk ? '#15803d' : '#b45309' }}>
                          {isMasuk ? 'Setor Masuk' : 'Tarik Keluar'}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 900, color: isMasuk ? '#059669' : '#dc2626' }}>
                        {isMasuk ? `+ ${formatRp(r.nominal)}` : `- ${formatRp(r.nominal)}`}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: '#334155' }}>
                        {formatRp(r.saldo_sesudah)}
                      </td>
                      <td>
                        <div style={{ fontSize: '0.78rem', color: '#0f172a', fontWeight: 600 }}>{r.keterangan || '-'}</div>
                        <div style={{ fontSize: '0.7rem', color: '#64748b' }}>Oleh: {r.admin_nama || 'Admin'}</div>
                      </td>
                      <td className="td-center">
                        <button
                          type="button"
                          className="btn-action btn-action-delete"
                          onClick={() => handleBatalTransaksi(r)}
                          title="Batalkan Transaksi & Kembalikan Saldo"
                        >
                          <Trash2 size={13} />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        )}
      </div>

      {/* MODAL SETOR / TARIK TABUNGAN */}
      {trxModal.isOpen && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 99999, background: 'rgba(15, 23, 42, 0.78)', backdropFilter: 'blur(6px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}
          onClick={() => setTrxModal(prev => ({ ...prev, isOpen: false }))}
        >
          <div
            style={{ background: '#ffffff', borderRadius: '20px', maxWidth: '540px', width: '100%', overflow: 'hidden', display: 'flex', flexDirection: 'column', boxShadow: '0 25px 50px -12px rgba(15, 23, 42, 0.45)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: '18px 22px', background: trxModal.mode === 'setor' ? 'linear-gradient(135deg, #064e3b 0%, #047857 100%)' : 'linear-gradient(135deg, #92400e 0%, #b45309 100%)', color: '#ffffff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#ffffff' }}>
                  {trxModal.mode === 'setor' ? 'Setor Tabungan Santri' : 'Tarik Saldo Tabungan Santri'}
                </h3>
                <p style={{ margin: '3px 0 0', fontSize: '0.72rem', color: 'rgba(255,255,255,0.85)' }}>
                  Saldo otomatis tercatat di Buku Kas sesuai metode pembayaran
                </p>
              </div>
              <button type="button" onClick={() => setTrxModal(prev => ({ ...prev, isOpen: false }))} style={{ background: 'rgba(255,255,255,0.2)', border: 'none', color: '#fff', width: '30px', height: '30px', borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSubmitTrx}>
              <div style={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: '14px', background: '#ffffff' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 800, color: '#1e293b', marginBottom: '6px' }}>
                    Pilih Santri <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <SearchableSelect
                    options={santriSelectOptions}
                    value={trxModal.santri_id}
                    onChange={(val) => setTrxModal(prev => ({ ...prev, santri_id: val }))}
                    placeholder="-- Cari & Pilih Nama Santri --"
                    usePortal={true}
                  />
                  {selectedModalSantri && (
                    <div style={{ marginTop: '6px', fontSize: '0.74rem', background: '#f0fdf4', border: '1px solid #bbf7d0', color: '#065f46', padding: '6px 10px', borderRadius: '8px', fontWeight: 700 }}>
                      Saldo Saat Ini: {formatRp(selectedModalSantri.saldo)}
                    </div>
                  )}
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 800, color: '#1e293b', marginBottom: '6px' }}>
                    Nominal (Rp) <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={trxModal.nominal}
                    onChange={(e) => setTrxModal(prev => ({ ...prev, nominal: formatNumberInput(e.target.value) }))}
                    placeholder="0"
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', border: '1.5px solid #cbd5e1', fontSize: '0.92rem', fontWeight: 800, boxSizing: 'border-box' }}
                  />
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '6px' }}>
                    {NOMINAL_PRESETS.map(p => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setTrxModal(prev => ({ ...prev, nominal: formatNumberInput(p) }))}
                        style={{ background: '#f8fafc', border: '1px solid #cbd5e1', padding: '3px 8px', borderRadius: '6px', fontSize: '0.7rem', fontWeight: 700, cursor: 'pointer', color: '#334155' }}
                      >
                        {formatRp(p)}
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>Metode / Kantong</label>
                    <select
                      value={trxModal.metode_pembayaran}
                      onChange={(e) => setTrxModal(prev => ({ ...prev, metode_pembayaran: e.target.value }))}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.8rem', background: '#fff' }}
                    >
                      <option value="Tunai">Cash / Kas Tunai</option>
                      <option value="Transfer Bank">Transfer Rekening Bank</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>Tanggal</label>
                    <input
                      type="date"
                      value={trxModal.tanggal_transaksi}
                      onChange={(e) => setTrxModal(prev => ({ ...prev, tanggal_transaksi: e.target.value }))}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.8rem', boxSizing: 'border-box' }}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>Keterangan</label>
                  <input
                    type="text"
                    value={trxModal.keterangan}
                    onChange={(e) => setTrxModal(prev => ({ ...prev, keterangan: e.target.value }))}
                    placeholder="Keterangan setoran atau penarikan..."
                    style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.8rem', boxSizing: 'border-box' }}
                  />
                </div>
              </div>

              <div style={{ padding: '14px 22px', background: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button type="button" className="btn btn-outline" onClick={() => setTrxModal(prev => ({ ...prev, isOpen: false }))} disabled={submitting}>Batal</button>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  <Save size={14} /> {submitting ? 'Memproses...' : (trxModal.mode === 'setor' ? 'Simpan Setoran' : 'Proses Penarikan')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL RIWAYAT DETAIL SANTRI */}
      {detailModal.isOpen && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 99999, background: 'rgba(15, 23, 42, 0.78)', backdropFilter: 'blur(6px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}
          onClick={() => setDetailModal({ isOpen: false, loading: false, data: null })}
        >
          <div
            style={{ background: '#ffffff', borderRadius: '20px', maxWidth: '680px', width: '100%', maxHeight: '90vh', overflow: 'hidden', display: 'flex', flexDirection: 'column', boxShadow: '0 25px 50px -12px rgba(15, 23, 42, 0.45)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: '18px 22px', background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)', color: '#ffffff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#ffffff' }}>
                  {detailModal.data?.santri?.nama_santri || 'Detail Tabungan Santri'}
                </h3>
                <p style={{ margin: '3px 0 0', fontSize: '0.73rem', color: '#94a3b8' }}>
                  NIS: {detailModal.data?.santri?.nis || '-'} • {detailModal.data?.santri?.nama_asrama || '-'}
                </p>
              </div>
              <button type="button" onClick={() => setDetailModal({ isOpen: false, loading: false, data: null })} style={{ background: 'rgba(255,255,255,0.15)', border: 'none', color: '#fff', width: '30px', height: '30px', borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <X size={16} />
              </button>
            </div>

            <div style={{ padding: '20px 22px', overflowY: 'auto', background: '#ffffff' }}>
              {detailModal.loading ? (
                <div style={{ padding: '32px', textAlign: 'center', color: '#64748b' }}>Memuat riwayat tabungan...</div>
              ) : detailModal.data && (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px', marginBottom: '16px' }}>
                    <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '12px', padding: '10px 12px' }}>
                      <div style={{ fontSize: '0.66rem', fontWeight: 800, color: '#1d4ed8' }}>SALDO SAAT INI</div>
                      <div style={{ fontSize: '1.05rem', fontWeight: 900, color: '#0f172a' }}>{formatRp(detailModal.data.saldo_saat_ini)}</div>
                    </div>
                    <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '12px', padding: '10px 12px' }}>
                      <div style={{ fontSize: '0.66rem', fontWeight: 800, color: '#047857' }}>TOTAL MASUK</div>
                      <div style={{ fontSize: '1.05rem', fontWeight: 900, color: '#059669' }}>{formatRp(detailModal.data.total_masuk)}</div>
                    </div>
                    <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '12px', padding: '10px 12px' }}>
                      <div style={{ fontSize: '0.66rem', fontWeight: 800, color: '#b45309' }}>TOTAL KELUAR</div>
                      <div style={{ fontSize: '1.05rem', fontWeight: 900, color: '#dc2626' }}>{formatRp(detailModal.data.total_keluar)}</div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '8px', marginBottom: '14px' }}>
                    <button type="button" className="btn btn-primary" onClick={() => openTrxModal('setor', detailModal.data.santri?.id)}>
                      <Plus size={14} /> Setor Tabungan
                    </button>
                    <button type="button" className="btn btn-outline" onClick={() => openTrxModal('tarik', detailModal.data.santri?.id)}>
                      <Minus size={14} /> Tarik Saldo
                    </button>
                  </div>

                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>TANGGAL &amp; KODE</th>
                        <th className="td-center">JENIS</th>
                        <th style={{ textAlign: 'right' }}>NOMINAL</th>
                        <th style={{ textAlign: 'right' }}>SALDO AKHIR</th>
                        <th>KETERANGAN</th>
                        <th className="td-center" style={{ width: '55px' }}>AKSI</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(detailModal.data.riwayat_transaksi || []).length === 0 ? (
                        <tr>
                          <td colSpan="6" style={{ padding: '24px', textAlign: 'center', color: '#64748b' }}>Belum ada riwayat transaksi.</td>
                        </tr>
                      ) : (
                        detailModal.data.riwayat_transaksi.map(r => {
                          const isMasuk = r.jenis_transaksi === 'masuk';
                          return (
                            <tr key={r.id}>
                              <td>
                                <div style={{ fontWeight: 700, fontSize: '0.76rem' }}>{formatTgl(r.tanggal_transaksi || r.created_at)}</div>
                                <div style={{ fontSize: '0.68rem', fontFamily: 'monospace', color: '#64748b' }}>{r.kode_transaksi}</div>
                              </td>
                              <td className="td-center">
                                <span style={{ fontSize: '0.68rem', fontWeight: 800, padding: '2px 7px', borderRadius: '99px', background: isMasuk ? '#dcfce7' : '#fef3c7', color: isMasuk ? '#15803d' : '#b45309' }}>
                                  {isMasuk ? 'Masuk' : 'Keluar'}
                                </span>
                              </td>
                              <td style={{ textAlign: 'right', fontWeight: 800, color: isMasuk ? '#059669' : '#dc2626' }}>
                                {isMasuk ? `+ ${formatRp(r.nominal)}` : `- ${formatRp(r.nominal)}`}
                              </td>
                              <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatRp(r.saldo_sesudah)}</td>
                              <td style={{ fontSize: '0.76rem' }}>{r.keterangan || '-'}</td>
                              <td className="td-center">
                                <button type="button" className="btn-action btn-action-delete" onClick={() => handleBatalTransaksi(r, detailModal.data.santri?.id)} title="Batalkan Transaksi">
                                  <Trash2 size={12} />
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
