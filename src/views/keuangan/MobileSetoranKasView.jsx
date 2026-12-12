import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import {
  Scale,
  Plus,
  RotateCw,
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
  TrendingUp,
  TrendingDown,
  Banknote,
  Calendar
} from 'lucide-react';
import { showWarning, showConfirm, toastSuccess, toastError } from '../../utils/alert.util';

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

const formatRibuan = (val) => {
  const digits = String(val ?? '').replace(/\D/g, '');
  if (!digits) return '';
  return Number(digits).toLocaleString('id-ID');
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
    const s = JSON.parse(
      localStorage.getItem('mobile_session') ||
        localStorage.getItem('desktop_session') ||
        sessionStorage.getItem('desktop_session') ||
        '{}'
    );
    return s.nama || s.username || 'Bendahara / Kasir';
  } catch (_) {
    return 'Bendahara / Kasir';
  }
};

export default function MobileSetoranKasView() {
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
  const [search, setSearch] = useState('');
  const [detailItem, setDetailItem] = useState(null);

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
  }, [statusTab, search]);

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
    } catch (_) {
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
        setForm((prev) => ({ ...prev, foto_bukti: canvas.toDataURL('image/jpeg', 0.72) }));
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
      showWarning('Nominal Fisik Wajib Diisi', 'Masukkan jumlah uang fisik riil yang dihitung.');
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
        toastSuccess('Setoran kas diajukan! Menunggu approval Owner.');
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
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '3px 8px', borderRadius: '99px', fontSize: '0.67rem', fontWeight: 800, background: '#dcfce7', color: '#166534', border: '1px solid #bbf7d0' }}>
          <CheckCircle2 size={11} /> Cocok (Rp 0)
        </span>
      );
    }
    if (sel < 0) {
      return (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '3px 8px', borderRadius: '99px', fontSize: '0.67rem', fontWeight: 800, background: '#fee2e2', color: '#b91c1c', border: '1px solid #fecaca' }}>
          <TrendingDown size={11} /> Kurang {formatRp(Math.abs(sel))}
        </span>
      );
    }
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '3px 8px', borderRadius: '99px', fontSize: '0.67rem', fontWeight: 800, background: '#fef3c7', color: '#b45309', border: '1px solid #fde68a' }}>
        <TrendingUp size={11} /> Lebih +{formatRp(sel)}
      </span>
    );
  };

  const renderApprovalBadge = (status) => {
    if (status === 'Disetujui') {
      return (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '3px 8px', borderRadius: '99px', fontSize: '0.67rem', fontWeight: 800, background: '#dcfce7', color: '#15803d' }}>
          <CheckCircle2 size={11} /> Disetujui
        </span>
      );
    }
    if (status === 'Ditolak') {
      return (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '3px 8px', borderRadius: '99px', fontSize: '0.67rem', fontWeight: 800, background: '#fee2e2', color: '#dc2626' }}>
          <XCircle size={11} /> Ditolak
        </span>
      );
    }
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '3px 8px', borderRadius: '99px', fontSize: '0.67rem', fontWeight: 800, background: '#fef3c7', color: '#b45309' }}>
        <Clock size={11} /> Menunggu Owner
      </span>
    );
  };

  return (
    <div style={{ paddingBottom: '90px', background: '#f8fafc', minHeight: '100vh' }}>
      {/* HERO SUMMARY CARD */}
      <div style={{ padding: '0 14px' }}>
        <div
          style={{
            background: 'linear-gradient(135deg, #065f46 0%, #047857 55%, #0d9488 100%)',
            borderRadius: '22px',
            padding: '16px',
            color: '#ffffff',
            boxShadow: '0 12px 26px -8px rgba(4, 120, 87, 0.38)',
            position: 'relative',
            overflow: 'hidden'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
            <div style={{ fontSize: '0.7rem', color: '#a7f3d0', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '5px' }}>
              <Scale size={13} /> Total Setoran Fisik Disetujui
            </div>
            <button
              type="button"
              onClick={fetchList}
              style={{
                background: 'rgba(255, 255, 255, 0.16)',
                border: 'none',
                color: '#ffffff',
                width: '30px',
                height: '30px',
                borderRadius: '8px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer'
              }}
              title="Refresh"
            >
              <RotateCw size={14} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>

          <div style={{ fontSize: '1.45rem', fontWeight: 900, marginTop: '4px', letterSpacing: '-0.3px' }}>
            {formatRp(summary.total_fisik_disetujui)}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px', marginTop: '12px' }}>
            <div style={{ background: 'rgba(255,255,255,0.14)', borderRadius: '10px', padding: '6px 8px' }}>
              <div style={{ fontSize: '0.6rem', color: '#a7f3d0', fontWeight: 700 }}>Menunggu</div>
              <div style={{ fontSize: '0.82rem', fontWeight: 900 }}>{summary.menunggu_approval}</div>
            </div>
            <div style={{ background: 'rgba(255,255,255,0.14)', borderRadius: '10px', padding: '6px 8px' }}>
              <div style={{ fontSize: '0.6rem', color: '#a7f3d0', fontWeight: 700 }}>Disetujui</div>
              <div style={{ fontSize: '0.82rem', fontWeight: 900 }}>{summary.disetujui}</div>
            </div>
            <div style={{ background: 'rgba(255,255,255,0.14)', borderRadius: '10px', padding: '6px 8px' }}>
              <div style={{ fontSize: '0.6rem', color: '#a7f3d0', fontWeight: 700 }}>Selisih</div>
              <div style={{ fontSize: '0.78rem', fontWeight: 900, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {summary.total_selisih > 0 ? `+${formatRp(summary.total_selisih)}` : formatRp(summary.total_selisih)}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={openFormModal}
            style={{
              marginTop: '12px',
              width: '100%',
              padding: '10px 14px',
              borderRadius: '12px',
              border: 'none',
              background: '#ffffff',
              color: '#065f46',
              fontSize: '0.8rem',
              fontWeight: 900,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              cursor: 'pointer',
              boxShadow: '0 4px 12px rgba(0,0,0,0.14)'
            }}
          >
            <Plus size={16} strokeWidth={2.8} /> Ajukan Setoran Kas
          </button>
        </div>
      </div>

      {/* STATUS PILLS & SEARCH */}
      <div style={{ padding: '12px 14px 6px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div style={{ display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '2px' }}>
          {[
            { id: 'semua', label: `Semua (${summary.total_pengajuan})` },
            { id: 'Menunggu Approval', label: `Menunggu (${summary.menunggu_approval})` },
            { id: 'Disetujui', label: `Disetujui (${summary.disetujui})` },
            { id: 'Ditolak', label: `Ditolak (${summary.ditolak})` }
          ].map((t) => {
            const active = statusTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setStatusTab(t.id)}
                style={{
                  padding: '6px 12px',
                  borderRadius: '99px',
                  border: active ? '1.5px solid #0d9488' : '1px solid #cbd5e1',
                  background: active ? '#0d9488' : '#ffffff',
                  color: active ? '#ffffff' : '#475569',
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  whiteSpace: 'nowrap',
                  cursor: 'pointer'
                }}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
          <Search size={15} color="#94a3b8" style={{ position: 'absolute', left: '12px' }} />
          <input
            type="text"
            placeholder="Cari kode setoran, penyetor, atau catatan..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{
              width: '100%',
              padding: '9px 34px 9px 36px',
              borderRadius: '12px',
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              fontSize: '0.78rem',
              outline: 'none',
              boxSizing: 'border-box'
            }}
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              style={{ position: 'absolute', right: '10px', background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer', display: 'flex' }}
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {/* LIST CARDS */}
      <div style={{ padding: '6px 14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {loading ? (
          <div style={{ textAlign: 'center', padding: '36px 16px', color: '#64748b', fontSize: '0.8rem' }}>
            <RotateCw size={22} className="animate-spin" style={{ margin: '0 auto 8px', color: '#0d9488' }} />
            Memuat data setoran kas...
          </div>
        ) : list.length === 0 ? (
          <div style={{ background: '#ffffff', borderRadius: '16px', padding: '32px 16px', textAlign: 'center', border: '1px solid #e2e8f0', color: '#64748b', fontSize: '0.8rem' }}>
            Belum ada data setoran kas. Ketuk <strong>Ajukan Setoran Kas</strong> untuk memulai rekonsiliasi.
          </div>
        ) : (
          list.map((item) => (
            <div
              key={item.id}
              style={{
                background: '#ffffff',
                borderRadius: '16px',
                padding: '13px 14px',
                border: '1px solid #e2e8f0',
                boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                <div>
                  <div style={{ fontSize: '0.72rem', fontFamily: 'monospace', fontWeight: 800, color: '#0284c7' }}>
                    {item.kode_setoran}
                  </div>
                  <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#0f172a', marginTop: '1px' }}>
                    {formatDateId(item.tanggal_setoran)}
                  </div>
                </div>
                {renderApprovalBadge(item.status_approval)}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', background: '#f8fafc', borderRadius: '11px', padding: '8px 10px' }}>
                <div>
                  <div style={{ fontSize: '0.62rem', fontWeight: 700, color: '#64748b' }}>INPUTAN SISTEM</div>
                  <div style={{ fontSize: '0.86rem', fontWeight: 800, color: '#1e293b' }}>{formatRp(item.nominal_sistem)}</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: '0.62rem', fontWeight: 700, color: '#0f766e' }}>UANG FISIK</div>
                  <div style={{ fontSize: '0.86rem', fontWeight: 900, color: '#0f766e' }}>{formatRp(item.nominal_fisik)}</div>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                {renderKecocokanBadge(item)}
                <div style={{ fontSize: '0.7rem', color: '#475569', fontWeight: 600 }}>
                  Oleh: <strong>{item.penyetor}</strong>
                </div>
              </div>

              <div style={{ fontSize: '0.68rem', color: '#64748b', display: 'flex', alignItems: 'center', gap: '5px' }}>
                <Calendar size={11} />
                <span>
                  Periode:{' '}
                  {item.periode_dari === item.periode_sampai
                    ? formatDateId(item.periode_dari)
                    : `${formatDateId(item.periode_dari)} - ${formatDateId(item.periode_sampai)}`}
                </span>
              </div>

              <div style={{ display: 'flex', gap: '8px', paddingTop: '6px', borderTop: '1px solid #f1f5f9' }}>
                <button
                  type="button"
                  onClick={() => setDetailItem(item)}
                  style={{
                    flex: 1,
                    padding: '7px 10px',
                    borderRadius: '9px',
                    border: '1px solid #bae6fd',
                    background: '#f0f9ff',
                    color: '#0369a1',
                    fontSize: '0.74rem',
                    fontWeight: 800,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '5px',
                    cursor: 'pointer'
                  }}
                >
                  <Eye size={13} /> Detail Rekonsiliasi
                </button>
                {item.status_approval !== 'Disetujui' && (
                  <button
                    type="button"
                    onClick={() => handleDelete(item)}
                    style={{
                      padding: '7px 12px',
                      borderRadius: '9px',
                      border: '1px solid #fecaca',
                      background: '#fef2f2',
                      color: '#dc2626',
                      fontSize: '0.74rem',
                      fontWeight: 800,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '4px',
                      cursor: 'pointer'
                    }}
                  >
                    <Trash2 size={13} /> Hapus
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* BOTTOM-SHEET FORM AJUKAN SETORAN KAS */}
      {isFormOpen && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 99999, background: 'rgba(15, 23, 42, 0.72)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
          onClick={() => !submitting && setIsFormOpen(false)}
        >
          <div
            style={{ background: '#ffffff', borderTopLeftRadius: '22px', borderTopRightRadius: '22px', maxWidth: '460px', width: '100%', maxHeight: '92vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: '14px 16px', background: 'linear-gradient(135deg, #065f46 0%, #0d9488 100%)', color: '#ffffff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 800, color: '#ffffff' }}>Ajukan Setoran Kas</h3>
                <p style={{ margin: '1px 0 0', fontSize: '0.68rem', color: '#ccfbf1' }}>Bandingkan kas tunai sistem vs uang fisik</p>
              </div>
              <button
                type="button"
                onClick={() => !submitting && setIsFormOpen(false)}
                style={{ background: 'rgba(255,255,255,0.18)', border: 'none', color: '#fff', width: '28px', height: '28px', borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <X size={15} />
              </button>
            </div>

            <form onSubmit={handleSubmitSetoran} style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
              <div style={{ padding: '14px 16px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: '#1e293b', marginBottom: '4px' }}>Tanggal Setor</label>
                  <input
                    type="date"
                    value={form.tanggal_setoran}
                    onChange={(e) => setForm((p) => ({ ...p, tanggal_setoran: e.target.value }))}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '9px', border: '1.5px solid #cbd5e1', fontSize: '0.8rem', boxSizing: 'border-box' }}
                    required
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: '#1e293b', marginBottom: '4px' }}>Periode Dari</label>
                    <input
                      type="date"
                      value={form.periode_dari}
                      onChange={(e) => {
                        const val = e.target.value;
                        setForm((p) => ({ ...p, periode_dari: val }));
                        fetchHitungSistem(val, form.periode_sampai);
                      }}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '9px', border: '1.5px solid #cbd5e1', fontSize: '0.78rem', boxSizing: 'border-box' }}
                      required
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: '#1e293b', marginBottom: '4px' }}>Periode Sampai</label>
                    <input
                      type="date"
                      value={form.periode_sampai}
                      onChange={(e) => {
                        const val = e.target.value;
                        setForm((p) => ({ ...p, periode_sampai: val }));
                        fetchHitungSistem(form.periode_dari, val);
                      }}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '9px', border: '1.5px solid #cbd5e1', fontSize: '0.78rem', boxSizing: 'border-box' }}
                      required
                    />
                  </div>
                </div>

                {/* INPUTAN SISTEM */}
                <div style={{ background: '#f8fafc', border: '1.5px solid #cbd5e1', borderRadius: '12px', padding: '10px 12px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                    <span style={{ fontSize: '0.74rem', fontWeight: 800, color: '#0f172a' }}>1. Inputan Sistem (Tunai)</span>
                    <button
                      type="button"
                      onClick={() => fetchHitungSistem(form.periode_dari, form.periode_sampai)}
                      disabled={calcLoading}
                      style={{ background: '#e0f2fe', color: '#0369a1', border: 'none', borderRadius: '7px', padding: '3px 8px', fontSize: '0.68rem', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                    >
                      <RotateCw size={10} className={calcLoading ? 'animate-spin' : ''} /> Hitung Ulang
                    </button>
                  </div>

                  {calcLoading ? (
                    <div style={{ fontSize: '0.74rem', color: '#64748b', padding: '6px 0' }}>Menghitung dari database...</div>
                  ) : (
                    <>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.72rem', color: '#334155' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span>Tagihan/SPP Tunai ({sistemData?.rincian?.jumlah_trx_tagihan || 0} trx)</span>
                          <strong style={{ color: '#059669' }}>{formatRp(sistemData?.rincian?.tagihan_tunai || 0)}</strong>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span>Tabungan Masuk Tunai</span>
                          <strong style={{ color: '#059669' }}>{formatRp(sistemData?.rincian?.tabungan_masuk_tunai || 0)}</strong>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span>Infak &amp; Lain Tunai</span>
                          <strong style={{ color: '#059669' }}>{formatRp((sistemData?.rincian?.infak_tunai || 0) + (sistemData?.rincian?.pemasukan_lain_tunai || 0))}</strong>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span>Tarik &amp; Pengeluaran</span>
                          <strong style={{ color: '#dc2626' }}>
                            -{formatRp((sistemData?.rincian?.tabungan_keluar_tunai || 0) + (sistemData?.rincian?.pengeluaran_tunai || 0) + (sistemData?.rincian?.setor_tunai_ke_bank || 0))}
                          </strong>
                        </div>
                      </div>
                      <div style={{ marginTop: '8px', paddingTop: '6px', borderTop: '1px dashed #cbd5e1', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: '0.74rem', fontWeight: 800, color: '#0f172a' }}>TOTAL SISTEM (BERSIH)</span>
                        <span style={{ fontSize: '0.96rem', fontWeight: 900, color: '#0284c7' }}>{formatRp(nominalSistemVal)}</span>
                      </div>
                    </>
                  )}
                </div>

                {/* NOMINAL FISIK */}
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '5px', gap: '6px' }}>
                    <label style={{ fontSize: '0.74rem', fontWeight: 800, color: '#0f172a' }}>2. Nominal Fisik Riil (Rp) *</label>
                    <button
                      type="button"
                      onClick={() => setShowPecahan((v) => !v)}
                      style={{ background: showPecahan ? '#0d9488' : '#f1f5f9', color: showPecahan ? '#fff' : '#334155', border: '1px solid #cbd5e1', borderRadius: '7px', padding: '3px 8px', fontSize: '0.68rem', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                    >
                      <Calculator size={11} /> {showPecahan ? 'Tutup Pecahan' : 'Hitung Pecahan'}
                    </button>
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="0"
                    value={formatRibuan(form.nominal_fisik)}
                    onChange={(e) => setForm((p) => ({ ...p, nominal_fisik: e.target.value.replace(/\D/g, '') }))}
                    style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', border: '2px solid #0d9488', fontSize: '1.05rem', fontWeight: 900, color: '#0f172a', textAlign: 'right', boxSizing: 'border-box' }}
                    required
                  />

                  {showPecahan && (
                    <div style={{ marginTop: '8px', background: '#f0fdfa', border: '1px solid #99f6e4', borderRadius: '10px', padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      {PECAHAN_LIST.map((p) => {
                        const qty = Number(pecahanMap[p.nominal] || 0);
                        return (
                          <div key={p.nominal} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.74rem' }}>
                            <span style={{ width: '76px', fontWeight: 700, color: '#0f766e' }}>{p.label}</span>
                            <span style={{ color: '#64748b' }}>×</span>
                            <input
                              type="number"
                              min="0"
                              value={pecahanMap[p.nominal] ?? ''}
                              onChange={(e) => handlePecahanChange(p.nominal, e.target.value)}
                              placeholder="0"
                              style={{ width: '58px', padding: '4px 6px', borderRadius: '6px', border: '1px solid #99f6e4', fontSize: '0.76rem', fontWeight: 700, textAlign: 'center' }}
                            />
                            <span style={{ fontSize: '0.7rem', color: '#475569', marginLeft: 'auto', fontWeight: 700 }}>
                              {qty > 0 ? formatRp(qty * p.nominal) : '-'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* LIVE BANNER */}
                {selisihLive !== null && (
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: '10px',
                      background: selisihLive === 0 ? '#dcfce7' : selisihLive < 0 ? '#fee2e2' : '#fef3c7',
                      border: `1px solid ${selisihLive === 0 ? '#86efac' : selisihLive < 0 ? '#fca5a5' : '#fcd34d'}`,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '8px'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      {selisihLive === 0 ? <CheckCircle2 size={17} color="#15803d" /> : <AlertTriangle size={17} color={selisihLive < 0 ? '#dc2626' : '#d97706'} />}
                      <div style={{ fontSize: '0.74rem', fontWeight: 800, color: selisihLive === 0 ? '#166534' : selisihLive < 0 ? '#991b1b' : '#92400e' }}>
                        {selisihLive === 0 ? 'Cocok / Sesuai' : selisihLive < 0 ? 'Selisih Kurang' : 'Selisih Lebih'}
                      </div>
                    </div>
                    <strong style={{ fontSize: '0.88rem', color: selisihLive === 0 ? '#15803d' : selisihLive < 0 ? '#dc2626' : '#b45309' }}>
                      {selisihLive > 0 ? `+${formatRp(selisihLive)}` : formatRp(selisihLive)}
                    </strong>
                  </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: '#1e293b', marginBottom: '4px' }}>Nama Penyetor</label>
                    <input
                      type="text"
                      value={form.penyetor}
                      onChange={(e) => setForm((p) => ({ ...p, penyetor: e.target.value }))}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '9px', border: '1.5px solid #cbd5e1', fontSize: '0.78rem', boxSizing: 'border-box' }}
                      required
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: '#1e293b', marginBottom: '4px' }}>Foto Bukti (Opsional)</label>
                    <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px', padding: '8px', borderRadius: '9px', border: '1.5px dashed #94a3b8', background: '#f8fafc', fontSize: '0.72rem', fontWeight: 700, color: '#334155', cursor: 'pointer' }}>
                      <Camera size={14} /> {form.foto_bukti ? 'Ganti Foto' : 'Upload Foto'}
                      <input type="file" accept="image/*" onChange={handleFotoUpload} style={{ display: 'none' }} />
                    </label>
                  </div>
                </div>

                {form.foto_bukti && (
                  <div style={{ position: 'relative', display: 'inline-block', maxWidth: '140px' }}>
                    <img src={form.foto_bukti} alt="Bukti" style={{ width: '100%', maxHeight: '90px', objectFit: 'cover', borderRadius: '8px', border: '1px solid #cbd5e1' }} />
                    <button
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, foto_bukti: '' }))}
                      style={{ position: 'absolute', top: '4px', right: '4px', background: '#ef4444', color: '#fff', border: 'none', borderRadius: '50%', width: '20px', height: '20px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    >
                      <X size={11} />
                    </button>
                  </div>
                )}

                <div>
                  <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: '#1e293b', marginBottom: '4px' }}>
                    Catatan {selisihLive !== null && selisihLive !== 0 ? '(Jelaskan alasan selisih)' : '(Opsional)'}
                  </label>
                  <textarea
                    rows={2}
                    placeholder="Contoh: Setoran kas harian..."
                    value={form.catatan_penyetor}
                    onChange={(e) => setForm((p) => ({ ...p, catatan_penyetor: e.target.value }))}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '9px', border: '1.5px solid #cbd5e1', fontSize: '0.78rem', boxSizing: 'border-box', resize: 'none' }}
                  />
                </div>
              </div>

              <div style={{ padding: '10px 16px 14px', background: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  disabled={submitting}
                  style={{ flex: 1, padding: '10px', borderRadius: '10px', border: '1px solid #cbd5e1', background: '#fff', color: '#475569', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer' }}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting || calcLoading}
                  style={{ flex: 2, padding: '10px', borderRadius: '10px', border: 'none', background: 'linear-gradient(135deg, #0d9488 0%, #0f766e 100%)', color: '#fff', fontWeight: 800, fontSize: '0.8rem', cursor: 'pointer' }}
                >
                  {submitting ? 'Mengirim...' : 'Kirim ke Owner'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* BOTTOM-SHEET DETAIL SETORAN */}
      {detailItem && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 99999, background: 'rgba(15, 23, 42, 0.72)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
          onClick={() => setDetailItem(null)}
        >
          <div
            style={{ background: '#ffffff', borderTopLeftRadius: '22px', borderTopRightRadius: '22px', maxWidth: '460px', width: '100%', maxHeight: '88vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: '14px 16px', background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)', color: '#ffffff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '0.94rem', fontWeight: 800, color: '#ffffff' }}>Detail Setoran Kas</h3>
                <div style={{ fontSize: '0.7rem', color: '#94a3b8', fontFamily: 'monospace' }}>{detailItem.kode_setoran}</div>
              </div>
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                style={{ background: 'rgba(255,255,255,0.16)', border: 'none', color: '#fff', width: '28px', height: '28px', borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <X size={15} />
              </button>
            </div>

            <div style={{ padding: '14px 16px 20px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '0.78rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                {renderKecocokanBadge(detailItem)}
                {renderApprovalBadge(detailItem.status_approval)}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                <div style={{ background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: '10px', padding: '9px 10px' }}>
                  <div style={{ fontSize: '0.64rem', fontWeight: 800, color: '#0369a1' }}>INPUTAN SISTEM</div>
                  <div style={{ fontSize: '0.96rem', fontWeight: 900, color: '#0f172a', marginTop: '2px' }}>{formatRp(detailItem.nominal_sistem)}</div>
                </div>
                <div style={{ background: '#f0fdfa', border: '1px solid #99f6e4', borderRadius: '10px', padding: '9px 10px' }}>
                  <div style={{ fontSize: '0.64rem', fontWeight: 800, color: '#0f766e' }}>UANG FISIK RIIL</div>
                  <div style={{ fontSize: '0.96rem', fontWeight: 900, color: '#0f172a', marginTop: '2px' }}>{formatRp(detailItem.nominal_fisik)}</div>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '9px 11px', fontSize: '0.74rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#64748b' }}>Tanggal Setor</span><strong>{formatDateId(detailItem.tanggal_setoran)}</strong></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#64748b' }}>Periode</span><strong>{formatDateId(detailItem.periode_dari)} – {formatDateId(detailItem.periode_sampai)}</strong></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#64748b' }}>Penyetor</span><strong>{detailItem.penyetor}</strong></div>
                {detailItem.approved_by && (
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#64748b' }}>Owner</span><strong>{detailItem.approved_by} ({formatDateTimeId(detailItem.approved_at)})</strong></div>
                )}
              </div>

              {detailItem.rincian_sistem && (
                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '9px 11px', fontSize: '0.73rem' }}>
                  <div style={{ fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>Rincian Sistem:</div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Tagihan/SPP Tunai</span><strong>{formatRp(detailItem.rincian_sistem.tagihan_tunai)}</strong></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Tabungan Masuk</span><strong>{formatRp(detailItem.rincian_sistem.tabungan_masuk_tunai)}</strong></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Infak &amp; Lain Tunai</span><strong>{formatRp((detailItem.rincian_sistem.infak_tunai || 0) + (detailItem.rincian_sistem.pemasukan_lain_tunai || 0))}</strong></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: '#dc2626' }}><span>Tarik &amp; Pengeluaran</span><strong>-{formatRp((detailItem.rincian_sistem.tabungan_keluar_tunai || 0) + (detailItem.rincian_sistem.pengeluaran_tunai || 0) + (detailItem.rincian_sistem.setor_tunai_ke_bank || 0))}</strong></div>
                </div>
              )}

              {Array.isArray(detailItem.rincian_pecahan) && detailItem.rincian_pecahan.length > 0 && (
                <div style={{ background: '#f0fdfa', border: '1px solid #99f6e4', borderRadius: '10px', padding: '9px 11px', fontSize: '0.73rem' }}>
                  <div style={{ fontWeight: 800, color: '#0f766e', marginBottom: '4px' }}>Rincian Pecahan:</div>
                  {detailItem.rincian_pecahan.map((p) => (
                    <div key={p.pecahan} style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>{formatRp(p.pecahan)} × {p.lembar}</span>
                      <strong>{formatRp(p.subtotal)}</strong>
                    </div>
                  ))}
                </div>
              )}

              {detailItem.catatan_penyetor && (
                <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '10px', padding: '8px 10px', fontSize: '0.74rem', color: '#92400e' }}>
                  <strong>Catatan:</strong> {detailItem.catatan_penyetor}
                </div>
              )}

              {detailItem.catatan_owner && (
                <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '10px', padding: '8px 10px', fontSize: '0.74rem', color: '#166534' }}>
                  <strong>Catatan Owner:</strong> {detailItem.catatan_owner}
                </div>
              )}

              {detailItem.foto_bukti && (
                <div>
                  <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#475569', marginBottom: '4px' }}>Foto Bukti:</div>
                  <img src={detailItem.foto_bukti} alt="Bukti Setoran" style={{ width: '100%', maxHeight: '240px', objectFit: 'contain', borderRadius: '10px', border: '1px solid #e2e8f0', background: '#f8fafc' }} />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
