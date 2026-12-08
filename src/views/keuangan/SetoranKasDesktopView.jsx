import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import {
  Banknote,
  Plus,
  RefreshCw,
  Search,
  X,
  CheckCircle2,
  XCircle,
  Clock,
  AlertTriangle,
  Eye,
  Trash2,
  Calculator,
  Camera,
  Scale,
  TrendingUp,
  TrendingDown,
  FileCheck2
} from 'lucide-react';
import { showAlert, showConfirm, toastSuccess, toastError } from '../../utils/alert.util';

const PECAHAN_LIST = [
  { nominal: 100000, label: 'Rp 100.000' },
  { nominal: 50000, label: 'Rp 50.000' },
  { nominal: 20000, label: 'Rp 20.000' },
  { nominal: 10000, label: 'Rp 10.000' },
  { nominal: 5000, label: 'Rp 5.000' },
  { nominal: 2000, label: 'Rp 2.000' },
  { nominal: 1000, label: 'Rp 1.000' },
  { nominal: 500, label: 'Rp 500' }
];

const formatRp = (n) => {
  const num = Number(n || 0);
  const abs = Math.abs(num).toLocaleString('id-ID');
  return num < 0 ? `-Rp ${abs}` : `Rp ${abs}`;
};

const formatDateId = (val) => {
  if (!val) return '-';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val).slice(0, 10);
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
};

const formatDateTimeId = (val) => {
  if (!val) return '-';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

const getTodayStr = () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const getCurrentUserName = () => {
  try {
    const s = JSON.parse(localStorage.getItem('desktop_session') || sessionStorage.getItem('desktop_session') || '{}');
    return s.nama || s.username || 'Bendahara / Kasir';
  } catch (_) {
    return 'Bendahara / Kasir';
  }
};

export default function SetoranKasDesktopView() {
  const [list, setList] = useState([]);
  const [summary, setSummary] = useState({
    total_pengajuan: 0,
    menunggu_approval: 0,
    disetujui: 0,
    ditolak: 0,
    total_sistem_disetujui: 0,
    total_fisik_disetujui: 0,
    total_selisih: 0,
    jumlah_ada_selisih: 0
  });
  const [loading, setLoading] = useState(true);
  const [statusTab, setStatusTab] = useState('semua');
  const [filterKecocokan, setFilterKecocokan] = useState('semua');
  const [search, setSearch] = useState('');

  // Modal Detail
  const [detailItem, setDetailItem] = useState(null);

  // Modal Form Ajukan Setoran
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [calcLoading, setCalcLoading] = useState(false);
  const [showPecahan, setShowPecahan] = useState(false);
  const [pecahanMap, setPecahanMap] = useState({});
  const [sistemData, setSistemData] = useState(null);
  const [form, setForm] = useState({
    tanggal_setoran: getTodayStr(),
    periode_dari: getTodayStr(),
    periode_sampai: getTodayStr(),
    nominal_fisik: '',
    penyetor: getCurrentUserName(),
    catatan_penyetor: '',
    foto_bukti: ''
  });

  const fetchList = useCallback(async () => {
    try {
      setLoading(true);
      const params = {};
      if (statusTab !== 'semua') params.status = statusTab;
      if (filterKecocokan !== 'semua') params.kecocokan = filterKecocokan;
      if (search.trim()) params.q = search.trim();
      const res = await axios.get('/api/keuangan/setoran-kas', { params });
      if (res.data?.success && res.data.data) {
        setList(res.data.data.list || []);
        if (res.data.data.summary) setSummary(res.data.data.summary);
      }
    } catch (err) {
      toastError(err.response?.data?.message || 'Gagal memuat data setoran kas');
    } finally {
      setLoading(false);
    }
  }, [statusTab, filterKecocokan, search]);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  const fetchHitungSistem = useCallback(async (dari, sampai) => {
    try {
      setCalcLoading(true);
      const res = await axios.get('/api/keuangan/setoran-kas/hitung-sistem', {
        params: { dari, sampai }
      });
      if (res.data?.success && res.data.data) {
        setSistemData(res.data.data);
      }
    } catch (err) {
      toastError('Gagal menghitung inputan sistem');
    } finally {
      setCalcLoading(false);
    }
  }, []);

  const openFormModal = () => {
    const today = getTodayStr();
    setForm({
      tanggal_setoran: today,
      periode_dari: today,
      periode_sampai: today,
      nominal_fisik: '',
      penyetor: getCurrentUserName(),
      catatan_penyetor: '',
      foto_bukti: ''
    });
    setPecahanMap({});
    setShowPecahan(false);
    setIsFormOpen(true);
    fetchHitungSistem(today, today);
  };

  const handlePecahanChange = (nominal, qtyStr) => {
    const qty = Math.max(0, parseInt(qtyStr || '0', 10) || 0);
    const nextMap = { ...pecahanMap, [nominal]: qty };
    setPecahanMap(nextMap);
    const total = PECAHAN_LIST.reduce((acc, p) => acc + p.nominal * (Number(nextMap[p.nominal]) || 0), 0);
    setForm((prev) => ({ ...prev, nominal_fisik: String(total) }));
  };

  const handleFotoUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 900;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w > h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        const compressed = canvas.toDataURL('image/jpeg', 0.72);
        setForm((prev) => ({ ...prev, foto_bukti: compressed }));
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  };

  const nominalSistemVal = Number(sistemData?.nominal_sistem_bersih || 0);
  const nominalFisikVal = form.nominal_fisik === '' ? null : Number(form.nominal_fisik || 0);
  const selisihLive = nominalFisikVal !== null ? nominalFisikVal - nominalSistemVal : null;

  const handleSubmitSetoran = async (e) => {
    e.preventDefault();
    if (form.nominal_fisik === '' || Number.isNaN(Number(form.nominal_fisik))) {
      showAlert('Nominal Fisik Wajib Diisi', 'Masukkan jumlah uang fisik riil yang dihitung.', 'warning');
      return;
    }

    const rincianPecahanArr = PECAHAN_LIST
      .filter((p) => Number(pecahanMap[p.nominal] || 0) > 0)
      .map((p) => ({
        pecahan: p.nominal,
        lembar: Number(pecahanMap[p.nominal]),
        subtotal: p.nominal * Number(pecahanMap[p.nominal])
      }));

    try {
      setSubmitting(true);
      const res = await axios.post('/api/keuangan/setoran-kas', {
        tanggal_setoran: form.tanggal_setoran,
        periode_dari: form.periode_dari,
        periode_sampai: form.periode_sampai,
        nominal_sistem: nominalSistemVal,
        rincian_sistem: sistemData?.rincian || null,
        nominal_fisik: Number(form.nominal_fisik),
        rincian_pecahan: rincianPecahanArr.length > 0 ? rincianPecahanArr : null,
        penyetor: form.penyetor,
        catatan_penyetor: form.catatan_penyetor,
        foto_bukti: form.foto_bukti || null
      });
      if (res.data?.success) {
        toastSuccess('Setoran kas diajukan! Menunggu approval Owner di Mobile.');
        setIsFormOpen(false);
        fetchList();
      } else {
        toastError(res.data?.message || 'Gagal mengajukan setoran');
      }
    } catch (err) {
      toastError(err.response?.data?.message || 'Gagal mengirim setoran kas');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (item) => {
    const ok = await showConfirm(
      'Hapus Pengajuan Setoran?',
      `Hapus pengajuan ${item.kode_setoran}? Data yang belum di-approve akan dihapus permanen.`,
      'Ya, Hapus',
      'Batal'
    );
    if (!ok) return;
    try {
      const res = await axios.delete(`/api/keuangan/setoran-kas/${item.id}`);
      if (res.data?.success) {
        toastSuccess('Pengajuan setoran dihapus');
        fetchList();
      }
    } catch (err) {
      toastError(err.response?.data?.message || 'Gagal menghapus setoran');
    }
  };

  const renderKecocokanBadge = (item) => {
    const sel = Number(item.selisih || 0);
    if (item.status_kecocokan === 'Sesuai' || sel === 0) {
      return (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '3px 9px', borderRadius: '99px', fontSize: '0.7rem', fontWeight: 800, background: '#dcfce7', color: '#166534', border: '1px solid #bbf7d0' }}>
          <CheckCircle2 size={12} /> Cocok (Rp 0)
        </span>
      );
    }
    if (sel < 0) {
      return (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '3px 9px', borderRadius: '99px', fontSize: '0.7rem', fontWeight: 800, background: '#fee2e2', color: '#b91c1c', border: '1px solid #fecaca' }}>
          <TrendingDown size={12} /> Kurang {formatRp(Math.abs(sel))}
        </span>
      );
    }
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '3px 9px', borderRadius: '99px', fontSize: '0.7rem', fontWeight: 800, background: '#fef3c7', color: '#b45309', border: '1px solid #fde68a' }}>
        <TrendingUp size={12} /> Lebih +{formatRp(sel)}
      </span>
    );
  };

  const renderApprovalBadge = (status) => {
    if (status === 'Disetujui') {
      return (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '3px 9px', borderRadius: '99px', fontSize: '0.7rem', fontWeight: 800, background: '#dcfce7', color: '#15803d', border: '1px solid #86efac' }}>
          <CheckCircle2 size={12} /> Disetujui Owner
        </span>
      );
    }
    if (status === 'Ditolak') {
      return (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '3px 9px', borderRadius: '99px', fontSize: '0.7rem', fontWeight: 800, background: '#fee2e2', color: '#dc2626', border: '1px solid #fca5a5' }}>
          <XCircle size={12} /> Ditolak Owner
        </span>
      );
    }
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '3px 9px', borderRadius: '99px', fontSize: '0.7rem', fontWeight: 800, background: '#fef3c7', color: '#b45309', border: '1px solid #fcd34d' }}>
        <Clock size={12} /> Menunggu Owner
      </span>
    );
  };

  return (
    <div style={{ padding: '4px 0 24px' }}>
      {/* HEADER */}
      <div className="page-header-row" style={{ marginBottom: '14px' }}>
        <div>
          <h2 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: 0 }}>
            <Scale size={21} color="#0d766e" />
            <span>Setoran Kas &amp; Rekonsiliasi Fisik</span>
          </h2>
          <p className="page-subtitle" style={{ margin: '3px 0 0' }}>
            Bandingkan total inputan tunai sistem vs uang fisik riil, lalu ajukan untuk di-approve Owner di Mobile
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn-secondary-outline"
            onClick={fetchList}
            disabled={loading}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
            Refresh
          </button>
          <button
            type="button"
            className="btn-primary-gradient"
            onClick={openFormModal}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'linear-gradient(135deg, #0d9488 0%, #0f766e 100%)', color: '#fff', border: 'none', padding: '8px 15px', borderRadius: '9px', fontWeight: 800, fontSize: '0.8rem', cursor: 'pointer' }}
          >
            <Plus size={15} />
            Ajukan Setoran Kas
          </button>
        </div>
      </div>

      {/* 4 KPI SUMMARY CARDS */}
      <div className="stat-cards-grid" style={{ marginBottom: '14px' }}>
        <div className="stat-card-colored stat-card-amber">
          <div>
            <div className="stat-colored-title">MENUNGGU APPROVAL OWNER</div>
            <div className="stat-colored-number" style={{ fontSize: '1.25rem' }}>
              {summary.menunggu_approval} Pengajuan
            </div>
          </div>
          <div className="stat-colored-icon-box">
            <Clock size={22} />
          </div>
        </div>

        <div className="stat-card-colored stat-card-green">
          <div>
            <div className="stat-colored-title">SETORAN DISETUJUI</div>
            <div className="stat-colored-number" style={{ fontSize: '1.25rem' }}>
              {summary.disetujui} Setoran
            </div>
          </div>
          <div className="stat-colored-icon-box">
            <FileCheck2 size={22} />
          </div>
        </div>

        <div className="stat-card-colored stat-card-blue">
          <div>
            <div className="stat-colored-title">TOTAL FISIK DISETUJUI</div>
            <div className="stat-colored-number" style={{ fontSize: '1.15rem' }}>
              {formatRp(summary.total_fisik_disetujui)}
            </div>
          </div>
          <div className="stat-colored-icon-box">
            <Banknote size={22} />
          </div>
        </div>

        <div className="stat-card-colored stat-card-purple">
          <div>
            <div className="stat-colored-title">AKUMULASI SELISIH</div>
            <div className="stat-colored-number" style={{ fontSize: '1.15rem' }}>
              {summary.total_selisih > 0 ? `+${formatRp(summary.total_selisih)}` : formatRp(summary.total_selisih)}
            </div>
          </div>
          <div className="stat-colored-icon-box">
            <AlertTriangle size={22} />
          </div>
        </div>
      </div>

      {/* TAB FILTER */}
      <div className="tab-filter-bar" style={{ marginBottom: '10px' }}>
        <button type="button" className={`tab-btn ${statusTab === 'semua' ? 'active' : ''}`} onClick={() => setStatusTab('semua')}>
          Semua ({summary.total_pengajuan})
        </button>
        <button type="button" className={`tab-btn ${statusTab === 'Menunggu Approval' ? 'active' : ''}`} onClick={() => setStatusTab('Menunggu Approval')}>
          Menunggu Approval ({summary.menunggu_approval})
        </button>
        <button type="button" className={`tab-btn ${statusTab === 'Disetujui' ? 'active' : ''}`} onClick={() => setStatusTab('Disetujui')}>
          Disetujui ({summary.disetujui})
        </button>
        <button type="button" className={`tab-btn ${statusTab === 'Ditolak' ? 'active' : ''}`} onClick={() => setStatusTab('Ditolak')}>
          Ditolak ({summary.ditolak})
        </button>
      </div>

      {/* SEARCH & FILTER BAR */}
      <div className="filter-search-box" style={{ gap: '8px', flexWrap: 'wrap', marginBottom: '12px' }}>
        <div className="filter-search-input" style={{ minWidth: '240px', flex: 1 }}>
          <Search size={15} color="#94a3b8" />
          <input
            type="text"
            placeholder="Cari kode setoran, penyetor, atau catatan..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button type="button" onClick={() => setSearch('')} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#94a3b8', display: 'flex' }}>
              <X size={14} />
            </button>
          )}
        </div>

        <select className="filter-select" value={filterKecocokan} onChange={(e) => setFilterKecocokan(e.target.value)}>
          <option value="semua">Semua Status Kecocokan</option>
          <option value="Sesuai">Cocok / Sesuai</option>
          <option value="Kurang">Kurang (Minus)</option>
          <option value="Lebih">Lebih (Plus)</option>
        </select>
      </div>

      {/* DATA TABLE */}
      <div className="table-container-card">
        <table className="data-table">
          <thead>
            <tr>
              <th style={{ width: '44px', textAlign: 'center' }}>NO</th>
              <th>TANGGAL &amp; KODE</th>
              <th>PERIODE INPUTAN</th>
              <th style={{ textAlign: 'right' }}>INPUTAN SISTEM</th>
              <th style={{ textAlign: 'right' }}>UANG FISIK</th>
              <th style={{ textAlign: 'center' }}>SELISIH &amp; STATUS</th>
              <th>PENYETOR</th>
              <th style={{ textAlign: 'center' }}>APPROVAL OWNER</th>
              <th style={{ textAlign: 'center', width: '90px' }}>AKSI</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={9} style={{ textAlign: 'center', padding: '32px', color: '#64748b' }}>
                  Memuat data setoran kas...
                </td>
              </tr>
            ) : list.length === 0 ? (
              <tr>
                <td colSpan={9} style={{ textAlign: 'center', padding: '36px', color: '#64748b' }}>
                  Belum ada data setoran kas. Klik <strong>+ Ajukan Setoran Kas</strong> untuk memulai rekonsiliasi.
                </td>
              </tr>
            ) : (
              list.map((item, idx) => (
                <tr key={item.id}>
                  <td className="td-center" style={{ color: '#64748b', fontWeight: 600 }}>{idx + 1}</td>
                  <td>
                    <div style={{ fontWeight: 700, color: '#0f172a', fontSize: '0.78rem' }}>{formatDateId(item.tanggal_setoran)}</div>
                    <div style={{ fontSize: '0.7rem', fontFamily: 'monospace', color: '#0284c7' }}>{item.kode_setoran}</div>
                  </td>
                  <td style={{ fontSize: '0.75rem', color: '#334155', fontWeight: 600 }}>
                    {item.periode_dari === item.periode_sampai
                      ? formatDateId(item.periode_dari)
                      : `${formatDateId(item.periode_dari)} – ${formatDateId(item.periode_sampai)}`}
                  </td>
                  <td style={{ textAlign: 'right', fontWeight: 700, color: '#1e293b', fontSize: '0.8rem' }}>
                    {formatRp(item.nominal_sistem)}
                  </td>
                  <td style={{ textAlign: 'right', fontWeight: 800, color: '#0f766e', fontSize: '0.82rem' }}>
                    {formatRp(item.nominal_fisik)}
                  </td>
                  <td className="td-center">
                    {renderKecocokanBadge(item)}
                  </td>
                  <td>
                    <div style={{ fontWeight: 700, fontSize: '0.76rem', color: '#0f172a' }}>{item.penyetor}</div>
                    {item.catatan_penyetor && (
                      <div style={{ fontSize: '0.68rem', color: '#64748b', maxWidth: '180px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={item.catatan_penyetor}>
                        {item.catatan_penyetor}
                      </div>
                    )}
                  </td>
                  <td className="td-center">
                    <div>{renderApprovalBadge(item.status_approval)}</div>
                    {item.approved_by && (
                      <div style={{ fontSize: '0.66rem', color: '#64748b', marginTop: '2px' }}>
                        {item.approved_by}
                      </div>
                    )}
                  </td>
                  <td className="td-center">
                    <div style={{ display: 'inline-flex', gap: '5px' }}>
                      <button
                        type="button"
                        className="btn-action btn-action-view"
                        style={{ backgroundColor: '#0284c7' }}
                        onClick={() => setDetailItem(item)}
                        title="Lihat Detail Rekonsiliasi"
                      >
                        <Eye size={13} />
                      </button>
                      {item.status_approval !== 'Disetujui' && (
                        <button
                          type="button"
                          className="btn-action btn-action-delete"
                          onClick={() => handleDelete(item)}
                          title="Hapus Pengajuan"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* MODAL AJUKAN SETORAN KAS */}
      {isFormOpen && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 99999, background: 'rgba(15, 23, 42, 0.78)', backdropFilter: 'blur(6px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}
          onClick={() => !submitting && setIsFormOpen(false)}
        >
          <div
            style={{ background: '#ffffff', borderRadius: '20px', maxWidth: '640px', width: '100%', maxHeight: '92vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 25px 50px -12px rgba(15, 23, 42, 0.45)' }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header Modal */}
            <div style={{ padding: '16px 22px', background: 'linear-gradient(135deg, #0f172a 0%, #0d766e 100%)', color: '#ffffff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 800, color: '#ffffff' }}>
                  Ajukan Setoran Kas &amp; Cek Uang Fisik
                </h3>
                <p style={{ margin: '2px 0 0', fontSize: '0.72rem', color: '#ccfbf1' }}>
                  Bandingkan total inputan tunai sistem vs uang fisik, lalu kirim ke Owner Mobile
                </p>
              </div>
              <button
                type="button"
                onClick={() => !submitting && setIsFormOpen(false)}
                style={{ background: 'rgba(255,255,255,0.16)', border: 'none', color: '#fff', width: '30px', height: '30px', borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSubmitSetoran} style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
              <div style={{ padding: '18px 22px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {/* Periode */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.73rem', fontWeight: 800, color: '#1e293b', marginBottom: '4px' }}>Tanggal Setor</label>
                    <input
                      type="date"
                      value={form.tanggal_setoran}
                      onChange={(e) => setForm((p) => ({ ...p, tanggal_setoran: e.target.value }))}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '9px', border: '1.5px solid #cbd5e1', fontSize: '0.8rem', boxSizing: 'border-box' }}
                      required
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.73rem', fontWeight: 800, color: '#1e293b', marginBottom: '4px' }}>Periode Dari</label>
                    <input
                      type="date"
                      value={form.periode_dari}
                      onChange={(e) => {
                        const val = e.target.value;
                        setForm((p) => ({ ...p, periode_dari: val }));
                        fetchHitungSistem(val, form.periode_sampai);
                      }}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '9px', border: '1.5px solid #cbd5e1', fontSize: '0.8rem', boxSizing: 'border-box' }}
                      required
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.73rem', fontWeight: 800, color: '#1e293b', marginBottom: '4px' }}>Periode Sampai</label>
                    <input
                      type="date"
                      value={form.periode_sampai}
                      onChange={(e) => {
                        const val = e.target.value;
                        setForm((p) => ({ ...p, periode_sampai: val }));
                        fetchHitungSistem(form.periode_dari, val);
                      }}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '9px', border: '1.5px solid #cbd5e1', fontSize: '0.8rem', boxSizing: 'border-box' }}
                      required
                    />
                  </div>
                </div>

                {/* BOX RINCIAN INPUTAN SISTEM */}
                <div style={{ background: '#f8fafc', border: '1.5px solid #cbd5e1', borderRadius: '12px', padding: '12px 14px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <span style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f172a' }}>
                      1. Inputan Sistem (Kas Tunai Periode Terpilih)
                    </span>
                    <button
                      type="button"
                      onClick={() => fetchHitungSistem(form.periode_dari, form.periode_sampai)}
                      disabled={calcLoading}
                      style={{ background: '#e0f2fe', color: '#0369a1', border: 'none', borderRadius: '7px', padding: '4px 9px', fontSize: '0.7rem', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                    >
                      <RefreshCw size={11} className={calcLoading ? 'spin' : ''} /> Hitung Ulang
                    </button>
                  </div>

                  {calcLoading ? (
                    <div style={{ fontSize: '0.78rem', color: '#64748b', padding: '8px 0' }}>Menghitung transaksi tunai dari database...</div>
                  ) : (
                    <>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px 14px', fontSize: '0.75rem', color: '#334155' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span>Tagihan / SPP Tunai ({sistemData?.rincian?.jumlah_trx_tagihan || 0} trx):</span>
                          <strong style={{ color: '#059669' }}>{formatRp(sistemData?.rincian?.tagihan_tunai || 0)}</strong>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span>Tabungan Masuk Tunai:</span>
                          <strong style={{ color: '#059669' }}>{formatRp(sistemData?.rincian?.tabungan_masuk_tunai || 0)}</strong>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span>Infak Tunai ({sistemData?.rincian?.jumlah_trx_infak || 0} trx):</span>
                          <strong style={{ color: '#059669' }}>{formatRp(sistemData?.rincian?.infak_tunai || 0)}</strong>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span>Pemasukan Lain Tunai:</span>
                          <strong style={{ color: '#059669' }}>{formatRp(sistemData?.rincian?.pemasukan_lain_tunai || 0)}</strong>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span>Tarik Tabungan Tunai:</span>
                          <strong style={{ color: '#dc2626' }}>-{formatRp(sistemData?.rincian?.tabungan_keluar_tunai || 0)}</strong>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span>Pengeluaran / Setor Bank:</span>
                          <strong style={{ color: '#dc2626' }}>-{formatRp((sistemData?.rincian?.pengeluaran_tunai || 0) + (sistemData?.rincian?.setor_tunai_ke_bank || 0))}</strong>
                        </div>
                      </div>
                      <div style={{ marginTop: '10px', paddingTop: '8px', borderTop: '1px dashed #cbd5e1', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f172a' }}>TOTAL INPUTAN SISTEM (BERSIH)</span>
                        <span style={{ fontSize: '1.05rem', fontWeight: 900, color: '#0284c7' }}>{formatRp(nominalSistemVal)}</span>
                      </div>
                    </>
                  )}
                </div>

                {/* INPUT UANG FISIK */}
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                    <label style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f172a' }}>
                      2. Nominal Uang Fisik Riil (Rp) *
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowPecahan((v) => !v)}
                      style={{ background: showPecahan ? '#0d9488' : '#f1f5f9', color: showPecahan ? '#fff' : '#334155', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '4px 10px', fontSize: '0.71rem', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                    >
                      <Calculator size={12} /> {showPecahan ? 'Tutup Kalkulator Pecahan' : 'Hitung per Pecahan Uang'}
                    </button>
                  </div>

                  <input
                    type="number"
                    min="0"
                    step="1"
                    placeholder="Masukkan total uang fisik yang dihitung..."
                    value={form.nominal_fisik}
                    onChange={(e) => setForm((p) => ({ ...p, nominal_fisik: e.target.value }))}
                    style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', border: '2px solid #0d9488', fontSize: '1rem', fontWeight: 800, color: '#0f172a', boxSizing: 'border-box' }}
                    required
                  />

                  {showPecahan && (
                    <div style={{ marginTop: '10px', background: '#f0fdfa', border: '1px solid #99f6e4', borderRadius: '10px', padding: '10px 12px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px 14px' }}>
                      {PECAHAN_LIST.map((p) => {
                        const qty = Number(pecahanMap[p.nominal] || 0);
                        return (
                          <div key={p.nominal} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.75rem' }}>
                            <span style={{ width: '78px', fontWeight: 700, color: '#0f766e' }}>{p.label}</span>
                            <span style={{ color: '#64748b' }}>×</span>
                            <input
                              type="number"
                              min="0"
                              value={pecahanMap[p.nominal] ?? ''}
                              onChange={(e) => handlePecahanChange(p.nominal, e.target.value)}
                              placeholder="0"
                              style={{ width: '64px', padding: '4px 7px', borderRadius: '6px', border: '1px solid #99f6e4', fontSize: '0.78rem', fontWeight: 700, textAlign: 'center' }}
                            />
                            <span style={{ fontSize: '0.7rem', color: '#475569', marginLeft: 'auto', fontWeight: 600 }}>
                              {qty > 0 ? formatRp(qty * p.nominal) : '-'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* LIVE COMPARISON BANNER */}
                {selisihLive !== null && (
                  <div
                    style={{
                      padding: '12px 14px',
                      borderRadius: '12px',
                      background: selisihLive === 0 ? '#dcfce7' : selisihLive < 0 ? '#fee2e2' : '#fef3c7',
                      border: `1.5px solid ${selisihLive === 0 ? '#86efac' : selisihLive < 0 ? '#fca5a5' : '#fcd34d'}`,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '10px'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {selisihLive === 0 ? (
                        <CheckCircle2 size={20} color="#15803d" />
                      ) : (
                        <AlertTriangle size={20} color={selisihLive < 0 ? '#dc2626' : '#d97706'} />
                      )}
                      <div>
                        <div style={{ fontSize: '0.8rem', fontWeight: 800, color: selisihLive === 0 ? '#166534' : selisihLive < 0 ? '#991b1b' : '#92400e' }}>
                          {selisihLive === 0
                            ? 'COCOK / SESUAI — Uang Fisik Sama dengan Inputan Sistem'
                            : selisihLive < 0
                            ? `SELISIH KURANG ${formatRp(Math.abs(selisihLive))}`
                            : `SELISIH LEBIH +${formatRp(selisihLive)}`}
                        </div>
                        <div style={{ fontSize: '0.7rem', color: '#475569' }}>
                          Sistem: {formatRp(nominalSistemVal)} vs Fisik: {formatRp(nominalFisikVal)}
                        </div>
                      </div>
                    </div>
                    <strong style={{ fontSize: '0.95rem', color: selisihLive === 0 ? '#15803d' : selisihLive < 0 ? '#dc2626' : '#b45309' }}>
                      {selisihLive > 0 ? `+${formatRp(selisihLive)}` : formatRp(selisihLive)}
                    </strong>
                  </div>
                )}

                {/* PENYETOR & CATATAN */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.73rem', fontWeight: 800, color: '#1e293b', marginBottom: '4px' }}>Nama Penyetor</label>
                    <input
                      type="text"
                      value={form.penyetor}
                      onChange={(e) => setForm((p) => ({ ...p, penyetor: e.target.value }))}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '9px', border: '1.5px solid #cbd5e1', fontSize: '0.8rem', boxSizing: 'border-box' }}
                      required
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.73rem', fontWeight: 800, color: '#1e293b', marginBottom: '4px' }}>Foto Bukti Uang Fisik (Opsional)</label>
                    <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', padding: '8px 10px', borderRadius: '9px', border: '1.5px dashed #94a3b8', background: '#f8fafc', fontSize: '0.76rem', fontWeight: 700, color: '#334155', cursor: 'pointer' }}>
                      <Camera size={14} /> {form.foto_bukti ? 'Ganti Foto Bukti ✓' : 'Upload Foto Bukti'}
                      <input type="file" accept="image/*" onChange={handleFotoUpload} style={{ display: 'none' }} />
                    </label>
                  </div>
                </div>

                {form.foto_bukti && (
                  <div style={{ position: 'relative', display: 'inline-block', maxWidth: '180px' }}>
                    <img src={form.foto_bukti} alt="Bukti Setoran" style={{ width: '100%', maxHeight: '110px', objectFit: 'cover', borderRadius: '10px', border: '1px solid #cbd5e1' }} />
                    <button
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, foto_bukti: '' }))}
                      style={{ position: 'absolute', top: '4px', right: '4px', background: '#ef4444', color: '#fff', border: 'none', borderRadius: '50%', width: '22px', height: '22px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    >
                      <X size={12} />
                    </button>
                  </div>
                )}

                <div>
                  <label style={{ display: 'block', fontSize: '0.73rem', fontWeight: 800, color: '#1e293b', marginBottom: '4px' }}>
                    Catatan Penyetor {selisihLive !== null && selisihLive !== 0 ? '(Jelaskan alasan selisih)' : '(Opsional)'}
                  </label>
                  <textarea
                    rows={2}
                    placeholder="Contoh: Setoran kas harian tanggal ini, uang sudah dihitung bersama..."
                    value={form.catatan_penyetor}
                    onChange={(e) => setForm((p) => ({ ...p, catatan_penyetor: e.target.value }))}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '9px', border: '1.5px solid #cbd5e1', fontSize: '0.8rem', boxSizing: 'border-box', resize: 'vertical' }}
                  />
                </div>
              </div>

              {/* Footer Modal */}
              <div style={{ padding: '12px 22px', background: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  disabled={submitting}
                  style={{ padding: '8px 16px', borderRadius: '9px', border: '1px solid #cbd5e1', background: '#fff', color: '#475569', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer' }}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting || calcLoading}
                  style={{ padding: '8px 18px', borderRadius: '9px', border: 'none', background: 'linear-gradient(135deg, #0d9488 0%, #0f766e 100%)', color: '#fff', fontWeight: 800, fontSize: '0.8rem', cursor: 'pointer' }}
                >
                  {submitting ? 'Mengirim...' : 'Kirim Setoran ke Owner'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DETAIL SETORAN */}
      {detailItem && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 99999, background: 'rgba(15, 23, 42, 0.78)', backdropFilter: 'blur(6px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}
          onClick={() => setDetailItem(null)}
        >
          <div
            style={{ background: '#ffffff', borderRadius: '20px', maxWidth: '540px', width: '100%', maxHeight: '90vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 25px 50px -12px rgba(15, 23, 42, 0.45)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: '16px 22px', background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)', color: '#ffffff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#ffffff' }}>Detail Rekonsiliasi Setoran</h3>
                <div style={{ fontSize: '0.72rem', color: '#94a3b8', fontFamily: 'monospace' }}>{detailItem.kode_setoran}</div>
              </div>
              <button type="button" onClick={() => setDetailItem(null)} style={{ background: 'rgba(255,255,255,0.15)', border: 'none', color: '#fff', width: '30px', height: '30px', borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <X size={16} />
              </button>
            </div>

            <div style={{ padding: '18px 22px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '0.8rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                {renderKecocokanBadge(detailItem)}
                {renderApprovalBadge(detailItem.status_approval)}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div style={{ background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: '10px', padding: '10px 12px' }}>
                  <div style={{ fontSize: '0.68rem', fontWeight: 800, color: '#0369a1' }}>INPUTAN SISTEM</div>
                  <div style={{ fontSize: '1.05rem', fontWeight: 900, color: '#0f172a', marginTop: '2px' }}>{formatRp(detailItem.nominal_sistem)}</div>
                </div>
                <div style={{ background: '#f0fdfa', border: '1px solid #99f6e4', borderRadius: '10px', padding: '10px 12px' }}>
                  <div style={{ fontSize: '0.68rem', fontWeight: 800, color: '#0f766e' }}>UANG FISIK RIIL</div>
                  <div style={{ fontSize: '1.05rem', fontWeight: 900, color: '#0f172a', marginTop: '2px' }}>{formatRp(detailItem.nominal_fisik)}</div>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '10px 12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#64748b' }}>Tanggal Setor:</span><strong>{formatDateId(detailItem.tanggal_setoran)}</strong></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#64748b' }}>Periode Inputan:</span><strong>{formatDateId(detailItem.periode_dari)} – {formatDateId(detailItem.periode_sampai)}</strong></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#64748b' }}>Penyetor:</span><strong>{detailItem.penyetor}</strong></div>
                {detailItem.approved_by && (
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#64748b' }}>Diproses Owner:</span><strong>{detailItem.approved_by} ({formatDateTimeId(detailItem.approved_at)})</strong></div>
                )}
              </div>

              {detailItem.rincian_sistem && (
                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '10px 12px', fontSize: '0.75rem' }}>
                  <div style={{ fontWeight: 800, color: '#0f172a', marginBottom: '6px' }}>Rincian Inputan Sistem:</div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Tagihan/SPP Tunai</span><strong>{formatRp(detailItem.rincian_sistem.tagihan_tunai)}</strong></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Tabungan Masuk Tunai</span><strong>{formatRp(detailItem.rincian_sistem.tabungan_masuk_tunai)}</strong></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Infak Tunai</span><strong>{formatRp(detailItem.rincian_sistem.infak_tunai)}</strong></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Pemasukan Lain Tunai</span><strong>{formatRp(detailItem.rincian_sistem.pemasukan_lain_tunai)}</strong></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: '#dc2626' }}><span>Tarik Tabungan &amp; Pengeluaran</span><strong>-{formatRp((detailItem.rincian_sistem.tabungan_keluar_tunai || 0) + (detailItem.rincian_sistem.pengeluaran_tunai || 0) + (detailItem.rincian_sistem.setor_tunai_ke_bank || 0))}</strong></div>
                </div>
              )}

              {Array.isArray(detailItem.rincian_pecahan) && detailItem.rincian_pecahan.length > 0 && (
                <div style={{ background: '#f0fdfa', border: '1px solid #99f6e4', borderRadius: '10px', padding: '10px 12px', fontSize: '0.75rem' }}>
                  <div style={{ fontWeight: 800, color: '#0f766e', marginBottom: '6px' }}>Rincian Pecahan Uang Fisik:</div>
                  {detailItem.rincian_pecahan.map((p) => (
                    <div key={p.pecahan} style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>{formatRp(p.pecahan)} × {p.lembar} lembar</span>
                      <strong>{formatRp(p.subtotal)}</strong>
                    </div>
                  ))}
                </div>
              )}

              {detailItem.catatan_penyetor && (
                <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '10px', padding: '10px 12px' }}>
                  <div style={{ fontSize: '0.7rem', fontWeight: 800, color: '#92400e', marginBottom: '2px' }}>Catatan Penyetor:</div>
                  <div style={{ color: '#0f172a' }}>{detailItem.catatan_penyetor}</div>
                </div>
              )}

              {detailItem.catatan_owner && (
                <div style={{ background: detailItem.status_approval === 'Ditolak' ? '#fef2f2' : '#ecfdf5', border: `1px solid ${detailItem.status_approval === 'Ditolak' ? '#fecaca' : '#a7f3d0'}`, borderRadius: '10px', padding: '10px 12px' }}>
                  <div style={{ fontSize: '0.7rem', fontWeight: 800, color: detailItem.status_approval === 'Ditolak' ? '#991b1b' : '#065f46', marginBottom: '2px' }}>Catatan Owner:</div>
                  <div style={{ color: '#0f172a' }}>{detailItem.catatan_owner}</div>
                </div>
              )}

              {detailItem.foto_bukti && (
                <div>
                  <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#475569', marginBottom: '4px' }}>Foto Bukti Uang Fisik:</div>
                  <img src={detailItem.foto_bukti} alt="Bukti Setoran" style={{ width: '100%', maxHeight: '260px', objectFit: 'contain', borderRadius: '10px', border: '1px solid #e2e8f0', background: '#f8fafc' }} />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
