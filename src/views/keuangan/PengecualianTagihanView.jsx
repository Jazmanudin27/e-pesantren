import React, { useState, useEffect } from 'react';
import axios from 'axios';
import {
  ShieldCheck,
  Users,
  CheckCircle2,
  Power,
  Plus,
  Search,
  RotateCw,
  Edit3,
  Trash2,
  X,
  Save,
  Calendar,
  AlertTriangle
} from 'lucide-react';
import { toastSuccess, showError, showConfirm } from '../../utils/alert.util';
import SearchableSelect from '../../components/SearchableSelect';

const ALASAN_PRESETS = [
  'Santri Yatim',
  'Santri Yatim Piatu',
  'Beasiswa Prestasi',
  'Keluarga Kurang Mampu',
  'Kebijakan Pengasuh'
];

export default function PengecualianTagihanView() {
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState({ total: 0, aktif: 0, nonaktif: 0, santriUnikAktif: 0 });
  const [komponenList, setKomponenList] = useState([]);
  const [santriOptions, setSantriOptions] = useState([]);

  // Filters
  const [statusFilter, setStatusFilter] = useState('semua'); // 'semua' | 'aktif' | 'nonaktif'
  const [kategoriFilter, setKategoriFilter] = useState('Semua');
  const [search, setSearch] = useState('');

  // Modal Form State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [formMode, setFormMode] = useState('add'); // 'add' | 'edit'
  const [submitting, setSubmitting] = useState(false);
  const [formData, setFormData] = useState({
    id: null,
    santri_id: '',
    jenis_target: 'CAT:Bulanan', // 'CAT:Semua' | 'CAT:Bulanan' | 'CAT:Biaya Masuk' | 'KOMP:<id>'
    alasan: 'Santri Yatim',
    mode_periode: 'selama_aktif', // 'selama_aktif' | 'rentang'
    periode_mulai: '',
    periode_selesai: '',
    catatan: '',
    is_active: true,
    batalkan_tagihan_belum_bayar: true
  });

  const fetchPengecualian = async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      params.append('status', statusFilter);
      params.append('kategori', kategoriFilter);
      if (search.trim()) params.append('search', search.trim());

      const res = await axios.get(`/api/keuangan/admin/pengecualian?${params.toString()}`);
      if (res.data?.success && res.data.data) {
        setRows(res.data.data.rows || []);
        setSummary(res.data.data.summary || { total: 0, aktif: 0, nonaktif: 0, santriUnikAktif: 0 });
        setKomponenList(res.data.data.komponenList || []);
      }
    } catch (err) {
      showError('Gagal Memuat Pengecualian', err.response?.data?.message || err.message);
    } finally {
      setLoading(false);
    }
  };

  const fetchSantriList = async () => {
    try {
      const res = await axios.get('/api/santri?limit=1000');
      const list = res.data?.data?.rows || res.data?.data || [];
      if (Array.isArray(list)) {
        setSantriOptions(list.map(s => ({
          value: String(s.id),
          label: `${s.nama_santri} (${s.nis || s.kode_santri || '-'}) ${s.nama_sekolah ? `- ${s.nama_sekolah}` : ''}`
        })));
      }
    } catch (_) {}
  };

  useEffect(() => {
    fetchSantriList();
  }, []);

  useEffect(() => {
    fetchPengecualian();
  }, [statusFilter, kategoriFilter]);

  const openAddModal = () => {
    setFormMode('add');
    setFormData({
      id: null,
      santri_id: '',
      jenis_target: 'CAT:Bulanan',
      alasan: 'Santri Yatim',
      mode_periode: 'selama_aktif',
      periode_mulai: '',
      periode_selesai: '',
      catatan: '',
      is_active: true,
      batalkan_tagihan_belum_bayar: true
    });
    setIsModalOpen(true);
  };

  const openEditModal = (row) => {
    setFormMode('edit');
    const targetVal = row.komponen_id ? `KOMP:${row.komponen_id}` : `CAT:${row.kategori || 'Bulanan'}`;
    const hasRange = Boolean(row.periode_mulai || row.periode_selesai);
    setFormData({
      id: row.id,
      santri_id: String(row.santri_id),
      jenis_target: targetVal,
      alasan: row.alasan || '',
      mode_periode: hasRange ? 'rentang' : 'selama_aktif',
      periode_mulai: row.periode_mulai || '',
      periode_selesai: row.periode_selesai || '',
      catatan: row.catatan || '',
      is_active: Number(row.is_active) === 1,
      batalkan_tagihan_belum_bayar: false
    });
    setIsModalOpen(true);
  };

  const handleSubmitForm = async (e) => {
    e.preventDefault();
    if (!formData.santri_id) {
      showError('Pilih Santri', 'Silakan pilih santri yang akan dikecualikan.');
      return;
    }

    let komponen_id = null;
    let kategori = 'Bulanan';
    if (formData.jenis_target.startsWith('KOMP:')) {
      komponen_id = parseInt(formData.jenis_target.replace('KOMP:', ''), 10);
      const found = komponenList.find(k => String(k.id) === String(komponen_id));
      kategori = found?.kategori || 'Bulanan';
    } else {
      kategori = formData.jenis_target.replace('CAT:', '');
    }

    const payload = {
      santri_id: parseInt(formData.santri_id, 10),
      komponen_id,
      kategori,
      alasan: formData.alasan.trim() || 'Kebijakan Pesantren',
      periode_mulai: formData.mode_periode === 'rentang' ? (formData.periode_mulai || null) : null,
      periode_selesai: formData.mode_periode === 'rentang' ? (formData.periode_selesai || null) : null,
      catatan: formData.catatan.trim(),
      is_active: formData.is_active ? 1 : 0,
      batalkan_tagihan_belum_bayar: formData.batalkan_tagihan_belum_bayar
    };

    try {
      setSubmitting(true);
      const res = formMode === 'add'
        ? await axios.post('/api/keuangan/admin/pengecualian', payload)
        : await axios.put(`/api/keuangan/admin/pengecualian/${formData.id}`, payload);

      if (res.data?.success) {
        toastSuccess('Tersimpan!', res.data.message);
        setIsModalOpen(false);
        fetchPengecualian();
      } else {
        showError('Gagal', res.data?.message || 'Gagal menyimpan data pengecualian');
      }
    } catch (err) {
      showError('Gagal Menyimpan', err.response?.data?.message || err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (row) => {
    const nextState = Number(row.is_active) === 1 ? 0 : 1;
    const ok = await showConfirm(
      nextState ? 'Aktifkan Pengecualian?' : 'Nonaktifkan Pengecualian?',
      nextState
        ? `Aktifkan kembali pembebasan tagihan untuk ${row.nama_santri}?`
        : `Nonaktifkan pengecualian untuk ${row.nama_santri}? Santri akan dikenakan tagihan kembali pada generate berikutnya.`
    );
    if (!ok) return;

    try {
      const res = await axios.put(`/api/keuangan/admin/pengecualian/${row.id}`, { is_active: nextState });
      if (res.data?.success) {
        toastSuccess('Status Diperbarui', `Pengecualian untuk ${row.nama_santri} kini ${nextState ? 'Aktif' : 'Nonaktif'}.`);
        fetchPengecualian();
      }
    } catch (err) {
      showError('Gagal', err.response?.data?.message || err.message);
    }
  };

  const handleDelete = async (row) => {
    const ok = await showConfirm(
      'Hapus dari Daftar Pengecualian?',
      `Hapus ${row.nama_santri} dari daftar pengecualian? Data santri dan riwayat pembayaran lama tidak akan terhapus.`
    );
    if (!ok) return;

    try {
      const res = await axios.delete(`/api/keuangan/admin/pengecualian/${row.id}`);
      if (res.data?.success) {
        toastSuccess('Dihapus', res.data.message);
        fetchPengecualian();
      }
    } catch (err) {
      showError('Gagal Menghapus', err.response?.data?.message || err.message);
    }
  };

  return (
    <div>
      {/* 1. TOP 4 COLORED STATS CARDS */}
      <div className="top-stats-grid">
        <div className="stat-card-colored stat-card-purple">
          <div>
            <div className="stat-colored-title">SANTRI BEBAS BIAYA AKTIF</div>
            <div className="stat-colored-number">{summary.santriUnikAktif} Santri</div>
          </div>
          <div className="stat-colored-icon-box">
            <ShieldCheck size={22} />
          </div>
        </div>

        <div className="stat-card-colored stat-card-green">
          <div>
            <div className="stat-colored-title">ATURAN PENGECUALIAN AKTIF</div>
            <div className="stat-colored-number">{summary.aktif} Aturan</div>
          </div>
          <div className="stat-colored-icon-box">
            <CheckCircle2 size={22} />
          </div>
        </div>

        <div className="stat-card-colored stat-card-amber">
          <div>
            <div className="stat-colored-title">ATURAN NONAKTIF</div>
            <div className="stat-colored-number">{summary.nonaktif} Aturan</div>
          </div>
          <div className="stat-colored-icon-box">
            <Power size={22} />
          </div>
        </div>

        <div className="stat-card-colored stat-card-blue">
          <div>
            <div className="stat-colored-title">TOTAL DATA TERCATAT</div>
            <div className="stat-colored-number">{summary.total} Data</div>
          </div>
          <div className="stat-colored-icon-box">
            <Users size={22} />
          </div>
        </div>
      </div>

      {/* 2. TITLE STRIP */}
      <div className="page-title-strip">
        <div className="page-title-left">
          <ShieldCheck size={22} className="page-title-icon" style={{ color: '#7c3aed' }} />
          <div>
            <h2>Pengecualian Tagihan Santri (Yatim / Beasiswa)</h2>
            <p>Tetapkan santri yang dibebaskan dari kewajiban tagihan tertentu. Tidak diterbitkan tagihan &amp; tidak muncul tunggakan di aplikasi orang tua.</p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-outline" onClick={fetchPengecualian} disabled={loading}>
            <RotateCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
          <button type="button" className="btn btn-primary" onClick={openAddModal}>
            <Plus size={14} /> Tambah Pengecualian Santri
          </button>
        </div>
      </div>

      {/* 3. TAB FILTER BAR */}
      <div className="tab-filter-bar">
        <button type="button" className={`tab-btn ${statusFilter === 'semua' ? 'active' : ''}`} onClick={() => setStatusFilter('semua')}>
          Semua ({summary.total})
        </button>
        <button type="button" className={`tab-btn ${statusFilter === 'aktif' ? 'active' : ''}`} onClick={() => setStatusFilter('aktif')}>
          <CheckCircle2 size={14} /> Aktif ({summary.aktif})
        </button>
        <button type="button" className={`tab-btn ${statusFilter === 'nonaktif' ? 'active' : ''}`} onClick={() => setStatusFilter('nonaktif')}>
          Nonaktif ({summary.nonaktif})
        </button>
      </div>

      {/* 4. FILTER SEARCH BOX */}
      <div className="filter-search-box">
        <div className="filter-search-input">
          <Search size={15} color="#94a3b8" />
          <input
            type="text"
            placeholder="Cari nama santri, NIS, alasan (yatim/beasiswa), atau jenis tagihan..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') fetchPengecualian(); }}
          />
          {search && (
            <button type="button" onClick={() => { setSearch(''); setTimeout(fetchPengecualian, 50); }} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#94a3b8', display: 'flex' }}>
              <X size={14} />
            </button>
          )}
        </div>
        <select className="filter-select" value={kategoriFilter} onChange={(e) => setKategoriFilter(e.target.value)}>
          <option value="Semua">Semua Kategori</option>
          <option value="Bulanan">Tagihan Bulanan</option>
          <option value="Biaya Masuk">Biaya Awal Masuk</option>
          <option value="Lainnya">Lainnya</option>
        </select>
      </div>

      {/* 5. DATA TABLE */}
      <div className="table-container-card">
        {loading ? (
          <div style={{ padding: '40px', textAlign: 'center', color: '#64748b' }}>
            <RotateCw size={26} className="animate-spin" style={{ margin: '0 auto 8px' }} />
            <div>Memuat daftar pengecualian tagihan...</div>
          </div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th className="td-center" style={{ width: '45px' }}>NO</th>
                <th>SANTRI &amp; NIS</th>
                <th>JENIS PEMBAYARAN DIKECUALIKAN</th>
                <th>ALASAN / KEBIJAKAN</th>
                <th className="td-center">MASA BERLAKU</th>
                <th className="td-center">STATUS</th>
                <th className="td-center" style={{ width: '130px' }}>AKSI</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan="7" style={{ padding: '40px 20px', textAlign: 'center', color: '#64748b' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
                      <ShieldCheck size={32} color="#94a3b8" />
                      <span style={{ fontWeight: 600 }}>Belum ada santri di daftar pengecualian tagihan.</span>
                      <span style={{ fontSize: '0.74rem', color: '#94a3b8' }}>Klik "Tambah Pengecualian Santri" untuk membebaskan santri yatim / penerima beasiswa.</span>
                    </div>
                  </td>
                </tr>
              ) : (
                rows.map((row, idx) => {
                  const isActive = Number(row.is_active) === 1;
                  const jenisLabel = row.nama_komponen
                    ? row.nama_komponen.replace(/SPP Bulanan/gi, 'Biaya Makan Bulanan')
                    : row.kategori === 'Semua'
                      ? 'Semua Jenis Tagihan'
                      : `Semua Tagihan ${row.kategori}`;
                  const periodeLabel = (!row.periode_mulai && !row.periode_selesai)
                    ? 'Selama Status Aktif'
                    : `${row.periode_mulai || 'Awal'} s/d ${row.periode_selesai || 'Seterusnya'}`;

                  return (
                    <tr key={row.id}>
                      <td className="td-center" style={{ color: '#64748b', fontWeight: 600 }}>{idx + 1}</td>
                      <td>
                        <div style={{ fontWeight: 800, color: '#0f172a' }}>{row.nama_santri}</div>
                        <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                          NIS: {row.nis || row.kode_santri || '-'} • {row.nama_sekolah || '-'} {row.nama_asrama ? `• ${row.nama_asrama}` : ''}
                        </div>
                      </td>
                      <td>
                        <span style={{ display: 'inline-flex', padding: '3px 8px', borderRadius: '6px', fontSize: '0.73rem', fontWeight: 700, background: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe' }}>
                          {jenisLabel}
                        </span>
                      </td>
                      <td>
                        <div style={{ fontWeight: 700, color: '#334155', fontSize: '0.8rem' }}>{row.alasan}</div>
                        {row.catatan && <div style={{ fontSize: '0.71rem', color: '#64748b' }}>{row.catatan}</div>}
                      </td>
                      <td className="td-center">
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.74rem', fontWeight: 600, color: '#475569', background: '#f8fafc', padding: '3px 8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                          <Calendar size={12} color="#64748b" /> {periodeLabel}
                        </span>
                      </td>
                      <td className="td-center">
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                            padding: '3px 9px',
                            borderRadius: '12px',
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            backgroundColor: isActive ? '#ecfdf5' : '#f1f5f9',
                            color: isActive ? '#047857' : '#64748b',
                            border: isActive ? '1px solid #a7f3d0' : '1px solid #cbd5e1'
                          }}
                        >
                          <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: isActive ? '#10b981' : '#94a3b8' }} />
                          {isActive ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </td>
                      <td className="td-center">
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                          <button
                            type="button"
                            className="btn-action"
                            onClick={() => handleToggleActive(row)}
                            style={{ backgroundColor: isActive ? '#f59e0b' : '#10b981' }}
                            title={isActive ? 'Nonaktifkan Pengecualian' : 'Aktifkan Pengecualian'}
                          >
                            <Power size={13} />
                          </button>
                          <button
                            type="button"
                            className="btn-action btn-action-edit"
                            onClick={() => openEditModal(row)}
                            title="Edit Pengecualian"
                          >
                            <Edit3 size={13} />
                          </button>
                          <button
                            type="button"
                            className="btn-action btn-action-delete"
                            onClick={() => handleDelete(row)}
                            title="Hapus dari Daftar Pengecualian"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        )}
      </div>

      {/* MODAL TAMBAH / EDIT PENGECUALIAN TAGIHAN (SOLID MODAL) */}
      {isModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 99999,
            background: 'rgba(15, 23, 42, 0.78)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px'
          }}
          onClick={() => setIsModalOpen(false)}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '20px',
              maxWidth: '580px',
              width: '100%',
              maxHeight: '92vh',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 25px 50px -12px rgba(15, 23, 42, 0.45)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: '18px 22px', background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)', color: '#ffffff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#ffffff' }}>
                  {formMode === 'add' ? 'Tambah Pengecualian Tagihan Santri' : 'Edit Pengecualian Tagihan Santri'}
                </h3>
                <p style={{ margin: '3px 0 0', fontSize: '0.73rem', color: '#94a3b8' }}>
                  Data santri &amp; riwayat pembayaran lama tidak akan terhapus.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                style={{ background: 'rgba(255,255,255,0.15)', border: 'none', color: '#fff', width: '30px', height: '30px', borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSubmitForm} style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
              <div style={{ padding: '20px 22px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '14px', background: '#ffffff' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#1e293b', marginBottom: '6px' }}>
                    Pilih Santri <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <SearchableSelect
                    options={santriOptions}
                    value={formData.santri_id}
                    onChange={(val) => setFormData({ ...formData, santri_id: val })}
                    placeholder="-- Cari & Pilih Nama Santri --"
                    disabled={formMode === 'edit'}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#1e293b', marginBottom: '6px' }}>
                    Jenis Pembayaran yang Dikecualikan <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <select
                    value={formData.jenis_target}
                    onChange={(e) => setFormData({ ...formData, jenis_target: e.target.value })}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', border: '1.5px solid #cbd5e1', fontSize: '0.82rem', background: '#fff' }}
                  >
                    <option value="CAT:Bulanan">Semua Tagihan Bulanan (Biaya Makan / Administrasi Bulanan)</option>
                    <option value="CAT:Biaya Masuk">Semua Biaya Awal Masuk</option>
                    <option value="CAT:Semua">Semua Jenis Pembayaran (Bebas Penuh)</option>
                    {komponenList.map(k => (
                      <option key={k.id} value={`KOMP:${k.id}`}>Khusus Pos: {k.nama_komponen} ({k.kategori})</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#1e293b', marginBottom: '6px' }}>
                    Alasan / Dasar Kebijakan <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.alasan}
                    onChange={(e) => setFormData({ ...formData, alasan: e.target.value })}
                    placeholder="Contoh: Santri Yatim / Beasiswa Pesantren"
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', border: '1.5px solid #cbd5e1', fontSize: '0.82rem', boxSizing: 'border-box' }}
                  />
                  <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap', marginTop: '6px' }}>
                    {ALASAN_PRESETS.map(p => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setFormData({ ...formData, alasan: p })}
                        style={{
                          background: formData.alasan === p ? '#eff6ff' : '#f8fafc',
                          border: formData.alasan === p ? '1px solid #93c5fd' : '1px solid #e2e8f0',
                          color: formData.alasan === p ? '#1d4ed8' : '#64748b',
                          padding: '3px 8px',
                          borderRadius: '6px',
                          fontSize: '0.7rem',
                          cursor: 'pointer',
                          fontWeight: 600
                        }}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#1e293b', marginBottom: '6px' }}>
                    Masa Berlaku Pengecualian
                  </label>
                  <div style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}>
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, mode_periode: 'selama_aktif' })}
                      style={{
                        flex: 1,
                        padding: '8px 10px',
                        borderRadius: '10px',
                        border: formData.mode_periode === 'selama_aktif' ? '2px solid #0284c7' : '1px solid #cbd5e1',
                        background: formData.mode_periode === 'selama_aktif' ? '#eff6ff' : '#ffffff',
                        color: formData.mode_periode === 'selama_aktif' ? '#0369a1' : '#475569',
                        fontSize: '0.76rem',
                        fontWeight: 700,
                        cursor: 'pointer'
                      }}
                    >
                      Selama Status Aktif
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, mode_periode: 'rentang' })}
                      style={{
                        flex: 1,
                        padding: '8px 10px',
                        borderRadius: '10px',
                        border: formData.mode_periode === 'rentang' ? '2px solid #0284c7' : '1px solid #cbd5e1',
                        background: formData.mode_periode === 'rentang' ? '#eff6ff' : '#ffffff',
                        color: formData.mode_periode === 'rentang' ? '#0369a1' : '#475569',
                        fontSize: '0.76rem',
                        fontWeight: 700,
                        cursor: 'pointer'
                      }}
                    >
                      Periode Tertentu (Bulan)
                    </button>
                  </div>

                  {formData.mode_periode === 'rentang' && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.72rem', color: '#64748b', marginBottom: '4px' }}>Bulan Mulai</label>
                        <input
                          type="month"
                          value={formData.periode_mulai}
                          onChange={(e) => setFormData({ ...formData, periode_mulai: e.target.value })}
                          style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.8rem', boxSizing: 'border-box' }}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.72rem', color: '#64748b', marginBottom: '4px' }}>Bulan Selesai (Kosong = Seterusnya)</label>
                        <input
                          type="month"
                          value={formData.periode_selesai}
                          onChange={(e) => setFormData({ ...formData, periode_selesai: e.target.value })}
                          style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.8rem', boxSizing: 'border-box' }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#1e293b', marginBottom: '6px' }}>
                    Catatan Tambahan (Opsional)
                  </label>
                  <textarea
                    rows={2}
                    value={formData.catatan}
                    onChange={(e) => setFormData({ ...formData, catatan: e.target.value })}
                    placeholder="Keterangan SK / persetujuan pengasuh..."
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.8rem', boxSizing: 'border-box', resize: 'none' }}
                  />
                </div>

                {formMode === 'add' && (
                  <label style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', background: '#fffbeb', border: '1px solid #fde68a', padding: '10px 12px', borderRadius: '10px', cursor: 'pointer', fontSize: '0.76rem', color: '#92400e' }}>
                    <input
                      type="checkbox"
                      checked={formData.batalkan_tagihan_belum_bayar}
                      onChange={(e) => setFormData({ ...formData, batalkan_tagihan_belum_bayar: e.target.checked })}
                      style={{ marginTop: '2px' }}
                    />
                    <span>
                      <strong>Otomatis batalkan tagihan yang belum dibayar</strong> pada jenis &amp; periode pengecualian ini agar langsung hilang dari tunggakan aplikasi orang tua (riwayat yang sudah dibayar tetap aman).
                    </span>
                  </label>
                )}
              </div>

              <div style={{ padding: '14px 22px', background: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button type="button" className="btn btn-outline" onClick={() => setIsModalOpen(false)} disabled={submitting}>
                  Batal
                </button>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  <Save size={14} /> {submitting ? 'Menyimpan...' : 'Simpan Pengecualian'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
