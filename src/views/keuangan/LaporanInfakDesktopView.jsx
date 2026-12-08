import React, { useState, useEffect, useMemo } from 'react';
import axios from 'axios';
import {
  Heart,
  CheckCircle2,
  Clock,
  Layers,
  Plus,
  Search,
  RotateCw,
  Eye,
  Trash2,
  X,
  Save,
  Sparkles,
  FileText
} from 'lucide-react';
import { toastSuccess, showError, showConfirm } from '../../utils/alert.util';
import SearchableSelect from '../../components/SearchableSelect';

const NOMINAL_PRESETS = [50000, 100000, 250000, 500000, 1000000];
const KATEGORI_PROGRAM_LIST = [
  'Wakaf & Pembangunan',
  'Beasiswa Pendidikan',
  "Wakaf Qur'an & Kitab",
  'Sedekah Konsumsi',
  'Infak Umum Pesantren'
];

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

export default function LaporanInfakDesktopView() {
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('transaksi'); // 'transaksi' | 'program'

  // Filters
  const [programId, setProgramId] = useState('Semua');
  const [statusFilter, setStatusFilter] = useState('Semua'); // 'Semua' | 'Berhasil' | 'Pending'
  const [tglDari, setTglDari] = useState('');
  const [tglSampai, setTglSampai] = useState('');
  const [search, setSearch] = useState('');

  const [summary, setSummary] = useState({
    total_terkumpul: 0,
    total_transaksi_berhasil: 0,
    total_transaksi_pending: 0
  });
  const [programs, setPrograms] = useState([]);
  const [transaksi, setTransaksi] = useState([]);
  const [santriOptions, setSantriOptions] = useState([]);

  // Modal Catat Infak Manual
  const [isInputOpen, setIsInputOpen] = useState(false);
  const [submittingInput, setSubmittingInput] = useState(false);
  const [inputForm, setInputForm] = useState({
    program_id: '',
    santri_id: '',
    nama_donatur: '',
    is_anonim: false,
    nominal: '',
    metode_pembayaran: 'Tunai',
    tanggal_transaksi: new Date().toISOString().slice(0, 10),
    doa_pesan: ''
  });

  // Modal Tambah Program Infak
  const [isProgramModalOpen, setIsProgramModalOpen] = useState(false);
  const [submittingProgram, setSubmittingProgram] = useState(false);
  const [programForm, setProgramForm] = useState({
    nama_program: '',
    kategori: KATEGORI_PROGRAM_LIST[0],
    target_dana: '',
    deskripsi: ''
  });

  // Modal Detail Transaksi
  const [detailTrx, setDetailTrx] = useState(null);

  const fetchLaporan = async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (programId && programId !== 'Semua') params.append('program_id', programId);
      if (statusFilter && statusFilter !== 'Semua') params.append('status', statusFilter);
      if (tglDari) params.append('tgl_dari', tglDari);
      if (tglSampai) params.append('tgl_sampai', tglSampai);
      if (search.trim()) params.append('search', search.trim());

      const res = await axios.get(`/api/infak/laporan?${params.toString()}`);
      if (res.data?.success && res.data.data) {
        setSummary(res.data.data.summary || summary);
        setPrograms(res.data.data.programs || []);
        setTransaksi(res.data.data.transaksi || []);
      }
    } catch (err) {
      showError('Gagal Memuat Laporan Infak', err.response?.data?.message || err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    axios.get('/api/santri?limit=1000').then(res => {
      const list = res.data?.data?.rows || res.data?.data || [];
      if (Array.isArray(list)) {
        setSantriOptions(list.map(s => ({
          value: String(s.id),
          label: `${s.nama_santri} (${s.nis || '-'})`,
          nama_santri: s.nama_santri,
          nama_wali: s.nama_wali
        })));
      }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    fetchLaporan();
  }, [programId, statusFilter, tglDari, tglSampai]);

  const openCatatInfakModal = (preselectProgramId = '') => {
    const defProg = preselectProgramId || (programs[0]?.id ? String(programs[0].id) : '');
    setInputForm({
      program_id: defProg,
      santri_id: '',
      nama_donatur: '',
      is_anonim: false,
      nominal: '',
      metode_pembayaran: 'Tunai',
      tanggal_transaksi: new Date().toISOString().slice(0, 10),
      doa_pesan: ''
    });
    setIsInputOpen(true);
  };

  const handleSaveInputInfak = async (e) => {
    e.preventDefault();
    const nom = parseNumberInput(inputForm.nominal);
    if (nom <= 0) {
      showError('Nominal Tidak Valid', 'Masukkan nominal infak lebih dari Rp 0.');
      return;
    }
    const donaturName = inputForm.is_anonim ? 'Hamba Allah' : inputForm.nama_donatur.trim();
    if (!donaturName) {
      showError('Nama Donatur Wajib', 'Isi nama donatur atau centang Hamba Allah.');
      return;
    }
    const prog = programs.find(p => String(p.id) === String(inputForm.program_id));
    const santriObj = santriOptions.find(s => String(s.value) === String(inputForm.santri_id));

    try {
      setSubmittingInput(true);
      const res = await axios.post('/api/infak/input-admin', {
        santri_id: inputForm.santri_id ? parseInt(inputForm.santri_id, 10) : null,
        nama_santri: santriObj?.nama_santri || null,
        nama_donatur: donaturName,
        is_anonim: inputForm.is_anonim,
        program_id: prog ? prog.id : null,
        nama_program: prog ? prog.nama_program : 'Infak Umum Pesantren',
        nominal: nom,
        metode_pembayaran: inputForm.metode_pembayaran,
        tanggal_transaksi: inputForm.tanggal_transaksi,
        doa_pesan: inputForm.doa_pesan.trim()
      });
      if (res.data?.success) {
        toastSuccess('Infak berhasil dicatat ke laporan & Buku Kas!');
        setIsInputOpen(false);
        fetchLaporan();
      }
    } catch (err) {
      showError('Gagal Mencatat Infak', err.response?.data?.message || err.message);
    } finally {
      setSubmittingInput(false);
    }
  };

  const handleSaveProgram = async (e) => {
    e.preventDefault();
    if (!programForm.nama_program.trim()) {
      showError('Nama Program Wajib', 'Isi nama program infak terlebih dahulu.');
      return;
    }
    try {
      setSubmittingProgram(true);
      const res = await axios.post('/api/infak/program', {
        nama_program: programForm.nama_program.trim(),
        kategori: programForm.kategori,
        target_dana: parseNumberInput(programForm.target_dana),
        deskripsi: programForm.deskripsi.trim()
      });
      if (res.data?.success) {
        toastSuccess('Program infak berhasil ditambahkan!');
        setIsProgramModalOpen(false);
        setProgramForm({ nama_program: '', kategori: KATEGORI_PROGRAM_LIST[0], target_dana: '', deskripsi: '' });
        fetchLaporan();
      }
    } catch (err) {
      showError('Gagal Menambah Program', err.response?.data?.message || err.message);
    } finally {
      setSubmittingProgram(false);
    }
  };

  const handleDeleteProgram = async (prog) => {
    const ok = await showConfirm(
      'Nonaktifkan Program Infak?',
      `Program "${prog.nama_program}" akan dinonaktifkan dari pilihan donasi baru. Riwayat donasi sebelumnya tetap tersimpan.`
    );
    if (!ok) return;
    try {
      const res = await axios.delete(`/api/infak/program/${prog.id}`);
      if (res.data?.success) {
        toastSuccess('Program infak dinonaktifkan!');
        fetchLaporan();
      }
    } catch (err) {
      showError('Gagal Menonaktifkan Program', err.response?.data?.message || err.message);
    }
  };

  const handleDeleteTransaksi = async (trx) => {
    const ok = await showConfirm(
      'Hapus Transaksi Infak?',
      `Yakin hapus transaksi infak #${trx.kode_transaksi} dari ${trx.nama_donatur} (${formatRp(trx.nominal)})?`
    );
    if (!ok) return;
    try {
      const res = await axios.delete(`/api/infak/transaksi/${trx.id}`);
      if (res.data?.success) {
        toastSuccess('Transaksi infak dihapus!');
        fetchLaporan();
      }
    } catch (err) {
      showError('Gagal Menghapus Transaksi', err.response?.data?.message || err.message);
    }
  };

  const filteredTransaksi = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return transaksi;
    return transaksi.filter(t =>
      String(t.nama_donatur || '').toLowerCase().includes(q) ||
      String(t.nama_santri || '').toLowerCase().includes(q) ||
      String(t.nama_program || '').toLowerCase().includes(q) ||
      String(t.kode_transaksi || '').toLowerCase().includes(q)
    );
  }, [transaksi, search]);

  return (
    <div>
      {/* 1. PAGE TITLE STRIP */}
      <div className="page-title-strip">
        <div className="page-title-left">
          <Heart size={22} className="page-title-icon" style={{ color: '#ec4899' }} />
          <div>
            <h2>Laporan Infak, Wakaf &amp; Sedekah</h2>
            <p>Kelola program infak pesantren, pencatatan donasi manual bendahara, dan rekap penyaluran dana</p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-outline" onClick={fetchLaporan} disabled={loading}>
            <RotateCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
          <button type="button" className="btn btn-outline" onClick={() => setIsProgramModalOpen(true)}>
            <Sparkles size={14} /> Tambah Program
          </button>
          <button type="button" className="btn btn-primary" onClick={() => openCatatInfakModal()}>
            <Plus size={14} /> Catat Infak Manual
          </button>
        </div>
      </div>

      {/* 2. TOP 4 COLORED STATS CARDS */}
      <div className="top-stats-grid">
        <div className="stat-card-colored stat-card-green">
          <div>
            <div className="stat-colored-title">TOTAL INFAK TERKUMPUL</div>
            <div className="stat-colored-number" style={{ fontSize: '1.15rem' }}>{formatRp(summary.total_terkumpul)}</div>
          </div>
          <div className="stat-colored-icon-box">
            <Heart size={22} />
          </div>
        </div>

        <div className="stat-card-colored stat-card-blue">
          <div>
            <div className="stat-colored-title">TRANSAKSI BERHASIL</div>
            <div className="stat-colored-number">{summary.total_transaksi_berhasil || 0} Trx</div>
          </div>
          <div className="stat-colored-icon-box">
            <CheckCircle2 size={22} />
          </div>
        </div>

        <div className="stat-card-colored stat-card-amber">
          <div>
            <div className="stat-colored-title">MENUNGGU VERIFIKASI</div>
            <div className="stat-colored-number">{summary.total_transaksi_pending || 0} Trx</div>
          </div>
          <div className="stat-colored-icon-box">
            <Clock size={22} />
          </div>
        </div>

        <div className="stat-card-colored stat-card-purple">
          <div>
            <div className="stat-colored-title">PROGRAM INFAK AKTIF</div>
            <div className="stat-colored-number">{programs.length} Program</div>
          </div>
          <div className="stat-colored-icon-box">
            <Layers size={22} />
          </div>
        </div>
      </div>

      {/* 3. TAB FILTER BAR */}
      <div className="tab-filter-bar">
        <button type="button" className={`tab-btn ${activeTab === 'transaksi' ? 'active' : ''}`} onClick={() => setActiveTab('transaksi')}>
          <FileText size={14} /> Daftar Transaksi Infak ({filteredTransaksi.length})
        </button>
        <button type="button" className={`tab-btn ${activeTab === 'program' ? 'active' : ''}`} onClick={() => setActiveTab('program')}>
          <Layers size={14} /> Master Program Infak ({programs.length})
        </button>
      </div>

      {/* 4. FILTER BAR */}
      {activeTab === 'transaksi' && (
        <div className="filter-search-box" style={{ gap: '8px', flexWrap: 'wrap' }}>
          <div className="filter-search-input" style={{ minWidth: '200px' }}>
            <Search size={15} color="#94a3b8" />
            <input
              type="text"
              placeholder="Cari nama donatur, santri, program, atau kode..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') fetchLaporan(); }}
            />
            {search && (
              <button type="button" onClick={() => setSearch('')} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#94a3b8', display: 'flex' }}>
                <X size={14} />
              </button>
            )}
          </div>

          <select className="filter-select" value={programId} onChange={(e) => setProgramId(e.target.value)}>
            <option value="Semua">Semua Program Infak</option>
            {programs.map(p => <option key={p.id} value={p.id}>{p.nama_program}</option>)}
          </select>

          <select className="filter-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="Semua">Semua Status</option>
            <option value="Berhasil">Berhasil</option>
            <option value="Pending">Pending</option>
          </select>

          <input type="date" className="filter-select" value={tglDari} onChange={(e) => setTglDari(e.target.value)} title="Dari Tanggal" />
          <input type="date" className="filter-select" value={tglSampai} onChange={(e) => setTglSampai(e.target.value)} title="Sampai Tanggal" />

          {(programId !== 'Semua' || statusFilter !== 'Semua' || tglDari || tglSampai || search) && (
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => { setProgramId('Semua'); setStatusFilter('Semua'); setTglDari(''); setTglSampai(''); setSearch(''); }}
              style={{ fontSize: '0.72rem' }}
            >
              Reset
            </button>
          )}
        </div>
      )}

      {/* 5. DATA TABLE */}
      <div className="table-container-card">
        {loading ? (
          <div style={{ padding: '40px', textAlign: 'center', color: '#64748b' }}>
            <RotateCw size={26} className="animate-spin" style={{ margin: '0 auto 8px' }} />
            <div>Memuat data laporan infak...</div>
          </div>
        ) : activeTab === 'transaksi' ? (
          <table className="data-table">
            <thead>
              <tr>
                <th className="td-center" style={{ width: '45px' }}>NO</th>
                <th style={{ width: '160px' }}>TANGGAL &amp; KODE</th>
                <th>DONATUR &amp; SANTRI</th>
                <th>PROGRAM INFAK</th>
                <th className="td-center">METODE &amp; KANTONG</th>
                <th style={{ textAlign: 'right' }}>NOMINAL</th>
                <th className="td-center">STATUS</th>
                <th className="td-center" style={{ width: '95px' }}>AKSI</th>
              </tr>
            </thead>
            <tbody>
              {filteredTransaksi.length === 0 ? (
                <tr>
                  <td colSpan="8" style={{ padding: '40px 20px', textAlign: 'center', color: '#64748b' }}>
                    Belum ada transaksi infak yang sesuai dengan filter ini.
                  </td>
                </tr>
              ) : (
                filteredTransaksi.map((t, idx) => {
                  const isOk = t.status === 'Berhasil';
                  return (
                    <tr key={t.id}>
                      <td className="td-center" style={{ color: '#64748b', fontWeight: 600 }}>{idx + 1}</td>
                      <td>
                        <div style={{ fontWeight: 700, fontSize: '0.78rem' }}>{formatTgl(t.tanggal_transaksi)}</div>
                        <div style={{ fontSize: '0.7rem', fontFamily: 'monospace', color: '#0284c7' }}>{t.kode_transaksi}</div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 800, color: '#0f172a' }}>
                          {Number(t.is_anonim) === 1 ? 'Hamba Allah' : (t.nama_donatur || '-')}
                        </div>
                        {t.nama_santri && (
                          <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Santri: {t.nama_santri}</div>
                        )}
                      </td>
                      <td style={{ fontWeight: 700, color: '#334155', fontSize: '0.78rem' }}>{t.nama_program}</td>
                      <td className="td-center">
                        <div style={{ fontWeight: 700, fontSize: '0.74rem', color: '#0f172a' }}>{t.metode_pembayaran || 'Tunai'}</div>
                        <div style={{ fontSize: '0.68rem', color: '#64748b' }}>{t.status_dana || '-'}</div>
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 900, color: '#059669' }}>{formatRp(t.nominal)}</td>
                      <td className="td-center">
                        <span style={{ padding: '3px 9px', borderRadius: '99px', fontSize: '0.7rem', fontWeight: 800, background: isOk ? '#dcfce7' : '#fef3c7', color: isOk ? '#15803d' : '#b45309' }}>
                          {t.status}
                        </span>
                      </td>
                      <td className="td-center">
                        <div style={{ display: 'inline-flex', gap: '5px' }}>
                          <button type="button" className="btn-action btn-action-view" style={{ backgroundColor: '#0284c7' }} onClick={() => setDetailTrx(t)} title="Detail & Doa">
                            <Eye size={13} />
                          </button>
                          <button type="button" className="btn-action btn-action-delete" onClick={() => handleDeleteTransaksi(t)} title="Hapus Transaksi">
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
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th className="td-center" style={{ width: '45px' }}>NO</th>
                <th>KODE &amp; NAMA PROGRAM</th>
                <th>KATEGORI</th>
                <th className="td-center">DONATUR</th>
                <th style={{ width: '250px' }}>TERKUMPUL / TARGET DANA</th>
                <th className="td-center" style={{ width: '105px' }}>AKSI</th>
              </tr>
            </thead>
            <tbody>
              {programs.length === 0 ? (
                <tr>
                  <td colSpan="6" style={{ padding: '40px 20px', textAlign: 'center', color: '#64748b' }}>
                    Belum ada program infak aktif.
                  </td>
                </tr>
              ) : (
                programs.map((p, idx) => {
                  const target = parseFloat(p.target_dana || 0);
                  const terkumpul = parseFloat(p.terkumpul || 0);
                  const pct = target > 0 ? Math.min(100, Math.round((terkumpul / target) * 100)) : 0;
                  return (
                    <tr key={p.id}>
                      <td className="td-center" style={{ color: '#64748b', fontWeight: 600 }}>{idx + 1}</td>
                      <td>
                        <div style={{ fontWeight: 800, color: '#0f172a' }}>{p.nama_program}</div>
                        <div style={{ fontSize: '0.7rem', color: '#64748b' }}>{p.kode_program} {p.deskripsi ? `• ${p.deskripsi}` : ''}</div>
                      </td>
                      <td>
                        <span style={{ padding: '3px 8px', borderRadius: '6px', background: '#fdf2f8', color: '#be185d', border: '1px solid #fbcfe8', fontSize: '0.72rem', fontWeight: 700 }}>
                          {p.kategori}
                        </span>
                      </td>
                      <td className="td-center" style={{ fontWeight: 700, color: '#334155' }}>{p.jumlah_donatur || 0} Donatur</td>
                      <td>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem', fontWeight: 800 }}>
                          <span style={{ color: '#059669' }}>{formatRp(terkumpul)}</span>
                          <span style={{ color: '#64748b' }}>{target > 0 ? formatRp(target) : 'Tanpa Target'}</span>
                        </div>
                        {target > 0 && (
                          <div style={{ height: '6px', background: '#f1f5f9', borderRadius: '99px', overflow: 'hidden', marginTop: '4px' }}>
                            <div style={{ width: `${pct}%`, height: '100%', background: '#10b981' }} />
                          </div>
                        )}
                      </td>
                      <td className="td-center">
                        <div style={{ display: 'inline-flex', gap: '5px' }}>
                          <button type="button" className="btn-action" style={{ backgroundColor: '#10b981' }} onClick={() => openCatatInfakModal(String(p.id))} title="Catat Infak Program Ini">
                            <Plus size={13} />
                          </button>
                          <button type="button" className="btn-action btn-action-delete" onClick={() => handleDeleteProgram(p)} title="Nonaktifkan Program">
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

      {/* MODAL CATAT INFAK MANUAL */}
      {isInputOpen && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 99999, background: 'rgba(15, 23, 42, 0.78)', backdropFilter: 'blur(6px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}
          onClick={() => setIsInputOpen(false)}
        >
          <div
            style={{ background: '#ffffff', borderRadius: '20px', maxWidth: '560px', width: '100%', maxHeight: '92vh', overflow: 'hidden', display: 'flex', flexDirection: 'column', boxShadow: '0 25px 50px -12px rgba(15, 23, 42, 0.45)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: '18px 22px', background: 'linear-gradient(135deg, #064e3b 0%, #047857 100%)', color: '#ffffff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#ffffff' }}>Catat Penerimaan Infak Manual</h3>
                <p style={{ margin: '3px 0 0', fontSize: '0.72rem', color: '#d1fae5' }}>Otomatis tercatat lunas ke Laporan Infak &amp; Buku Kas</p>
              </div>
              <button type="button" onClick={() => setIsInputOpen(false)} style={{ background: 'rgba(255,255,255,0.2)', border: 'none', color: '#fff', width: '30px', height: '30px', borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveInputInfak} style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
              <div style={{ padding: '20px 22px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '14px', background: '#ffffff' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 800, color: '#1e293b', marginBottom: '5px' }}>Program Infak</label>
                  <select
                    value={inputForm.program_id}
                    onChange={(e) => setInputForm(prev => ({ ...prev, program_id: e.target.value }))}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', border: '1.5px solid #cbd5e1', fontSize: '0.82rem', background: '#fff' }}
                  >
                    {programs.map(p => <option key={p.id} value={p.id}>{p.nama_program} ({p.kategori})</option>)}
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 800, color: '#1e293b', marginBottom: '5px' }}>
                    Terkait Santri (Opsional)
                  </label>
                  <SearchableSelect
                    options={santriOptions}
                    value={inputForm.santri_id}
                    onChange={(val) => {
                      const s = santriOptions.find(x => x.value === val);
                      setInputForm(prev => ({
                        ...prev,
                        santri_id: val,
                        nama_donatur: prev.nama_donatur || s?.nama_wali || ''
                      }));
                    }}
                    placeholder="-- Opsional: Pilih Santri / Wali --"
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 800, color: '#1e293b', marginBottom: '5px' }}>
                    Nama Donatur <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <input
                    type="text"
                    disabled={inputForm.is_anonim}
                    value={inputForm.is_anonim ? 'Hamba Allah' : inputForm.nama_donatur}
                    onChange={(e) => setInputForm(prev => ({ ...prev, nama_donatur: e.target.value }))}
                    placeholder="Contoh: Bpk. H. Abdullah / Wali Santri"
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', border: '1.5px solid #cbd5e1', fontSize: '0.82rem', boxSizing: 'border-box' }}
                  />
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', marginTop: '6px', fontSize: '0.74rem', color: '#475569', cursor: 'pointer' }}>
                    <input type="checkbox" checked={inputForm.is_anonim} onChange={(e) => setInputForm(prev => ({ ...prev, is_anonim: e.target.checked }))} />
                    <span>Catat sebagai <strong>Hamba Allah</strong> (Anonim)</span>
                  </label>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 800, color: '#1e293b', marginBottom: '5px' }}>
                    Nominal Infak (Rp) <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={inputForm.nominal}
                    onChange={(e) => setInputForm(prev => ({ ...prev, nominal: formatNumberInput(e.target.value) }))}
                    placeholder="0"
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', border: '1.5px solid #cbd5e1', fontSize: '0.9rem', fontWeight: 800, boxSizing: 'border-box' }}
                  />
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '6px' }}>
                    {NOMINAL_PRESETS.map(p => (
                      <button key={p} type="button" onClick={() => setInputForm(prev => ({ ...prev, nominal: formatNumberInput(p) }))} style={{ background: '#f8fafc', border: '1px solid #cbd5e1', padding: '3px 8px', borderRadius: '6px', fontSize: '0.7rem', fontWeight: 700, cursor: 'pointer', color: '#334155' }}>
                        {formatRp(p)}
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>Metode / Kantong</label>
                    <select
                      value={inputForm.metode_pembayaran}
                      onChange={(e) => setInputForm(prev => ({ ...prev, metode_pembayaran: e.target.value }))}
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
                      value={inputForm.tanggal_transaksi}
                      onChange={(e) => setInputForm(prev => ({ ...prev, tanggal_transaksi: e.target.value }))}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.8rem', boxSizing: 'border-box' }}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>Doa / Hajat Donatur (Opsional)</label>
                  <textarea
                    rows={2}
                    value={inputForm.doa_pesan}
                    onChange={(e) => setInputForm(prev => ({ ...prev, doa_pesan: e.target.value }))}
                    placeholder="Semoga menjadi amal jariyah..."
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.8rem', boxSizing: 'border-box', resize: 'none' }}
                  />
                </div>
              </div>

              <div style={{ padding: '14px 22px', background: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button type="button" className="btn btn-outline" onClick={() => setIsInputOpen(false)} disabled={submittingInput}>Batal</button>
                <button type="submit" className="btn btn-primary" disabled={submittingInput}>
                  <Save size={14} /> {submittingInput ? 'Menyimpan...' : 'Simpan Penerimaan Infak'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL TAMBAH PROGRAM INFAK */}
      {isProgramModalOpen && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 99999, background: 'rgba(15, 23, 42, 0.78)', backdropFilter: 'blur(6px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}
          onClick={() => setIsProgramModalOpen(false)}
        >
          <div
            style={{ background: '#ffffff', borderRadius: '20px', maxWidth: '500px', width: '100%', overflow: 'hidden', boxShadow: '0 25px 50px -12px rgba(15, 23, 42, 0.45)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: '18px 22px', background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)', color: '#ffffff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#ffffff' }}>Tambah Program Infak Baru</h3>
              <button type="button" onClick={() => setIsProgramModalOpen(false)} style={{ background: 'rgba(255,255,255,0.15)', border: 'none', color: '#fff', width: '30px', height: '30px', borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleSaveProgram}>
              <div style={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: '14px', background: '#ffffff' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 800, color: '#1e293b', marginBottom: '5px' }}>
                    Nama Program <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={programForm.nama_program}
                    onChange={(e) => setProgramForm(prev => ({ ...prev, nama_program: e.target.value }))}
                    placeholder="Contoh: Pembangunan Asrama Santri Baru"
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', border: '1.5px solid #cbd5e1', fontSize: '0.82rem', boxSizing: 'border-box' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 800, color: '#1e293b', marginBottom: '5px' }}>Kategori</label>
                  <select
                    value={programForm.kategori}
                    onChange={(e) => setProgramForm(prev => ({ ...prev, kategori: e.target.value }))}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', border: '1.5px solid #cbd5e1', fontSize: '0.82rem', background: '#fff' }}
                  >
                    {KATEGORI_PROGRAM_LIST.map(k => <option key={k} value={k}>{k}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 800, color: '#1e293b', marginBottom: '5px' }}>Target Dana (Opsional)</label>
                  <input
                    type="text"
                    value={programForm.target_dana}
                    onChange={(e) => setProgramForm(prev => ({ ...prev, target_dana: formatNumberInput(e.target.value) }))}
                    placeholder="Contoh: 50.000.000"
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', border: '1.5px solid #cbd5e1', fontSize: '0.84rem', fontWeight: 700, boxSizing: 'border-box' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 800, color: '#1e293b', marginBottom: '5px' }}>Deskripsi Singkat</label>
                  <textarea
                    rows={2}
                    value={programForm.deskripsi}
                    onChange={(e) => setProgramForm(prev => ({ ...prev, deskripsi: e.target.value }))}
                    placeholder="Tujuan penyaluran dana program..."
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.8rem', boxSizing: 'border-box', resize: 'none' }}
                  />
                </div>
              </div>
              <div style={{ padding: '14px 22px', background: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button type="button" className="btn btn-outline" onClick={() => setIsProgramModalOpen(false)} disabled={submittingProgram}>Batal</button>
                <button type="submit" className="btn btn-primary" disabled={submittingProgram}>
                  <Save size={14} /> {submittingProgram ? 'Menyimpan...' : 'Simpan Program'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DETAIL TRANSAKSI INFAK */}
      {detailTrx && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 99999, background: 'rgba(15, 23, 42, 0.78)', backdropFilter: 'blur(6px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}
          onClick={() => setDetailTrx(null)}
        >
          <div
            style={{ background: '#ffffff', borderRadius: '20px', maxWidth: '480px', width: '100%', overflow: 'hidden', boxShadow: '0 25px 50px -12px rgba(15, 23, 42, 0.45)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: '18px 22px', background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)', color: '#ffffff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#ffffff' }}>Detail Transaksi Infak</h3>
                <div style={{ fontSize: '0.72rem', color: '#94a3b8', fontFamily: 'monospace' }}>{detailTrx.kode_transaksi}</div>
              </div>
              <button type="button" onClick={() => setDetailTrx(null)} style={{ background: 'rgba(255,255,255,0.15)', border: 'none', color: '#fff', width: '30px', height: '30px', borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <X size={16} />
              </button>
            </div>
            <div style={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '0.82rem', background: '#ffffff' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#64748b' }}>Tanggal:</span><strong>{formatTgl(detailTrx.tanggal_transaksi)}</strong></div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#64748b' }}>Donatur:</span><strong>{Number(detailTrx.is_anonim) === 1 ? 'Hamba Allah' : detailTrx.nama_donatur}</strong></div>
              {detailTrx.nama_santri && (
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#64748b' }}>Santri Terkait:</span><strong>{detailTrx.nama_santri}</strong></div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#64748b' }}>Program:</span><strong>{detailTrx.nama_program}</strong></div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#64748b' }}>Metode &amp; Kantong:</span><strong>{detailTrx.metode_pembayaran} ({detailTrx.status_dana || '-'})</strong></div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#64748b' }}>Nominal:</span><strong style={{ color: '#059669', fontSize: '0.96rem' }}>{formatRp(detailTrx.nominal)}</strong></div>
              <div style={{ background: '#fdf2f8', border: '1px solid #fbcfe8', borderRadius: '10px', padding: '10px', marginTop: '4px' }}>
                <div style={{ fontSize: '0.7rem', color: '#be185d', fontWeight: 700, marginBottom: '3px' }}>Doa / Pesan Donatur:</div>
                <div style={{ color: '#0f172a', fontStyle: 'italic' }}>{detailTrx.doa_pesan || 'Tidak ada doa tertulis.'}</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
