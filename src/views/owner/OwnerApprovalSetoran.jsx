import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import {
  CheckCircle2,
  XCircle,
  Clock,
  AlertTriangle,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  TrendingDown,
  TrendingUp,
  Banknote,
  Image as ImageIcon,
  X,
  User
} from 'lucide-react';
import { showConfirm, toastSuccess, toastError } from '../../utils/alert.util';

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

const getOwnerName = () => {
  try {
    const s = JSON.parse(localStorage.getItem('desktop_session') || localStorage.getItem('mobile_session') || '{}');
    return s.nama || s.nama_lengkap || 'Owner / Yayasan';
  } catch (_) {
    return 'Owner / Yayasan';
  }
};

export default function OwnerApprovalSetoran({ onActionComplete }) {
  const [list, setList] = useState([]);
  const [summary, setSummary] = useState({
    total_pengajuan: 0,
    menunggu_approval: 0,
    disetujui: 0,
    ditolak: 0,
    total_fisik_disetujui: 0,
    total_selisih: 0
  });
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('Menunggu Approval');
  const [expandedIds, setExpandedIds] = useState({});
  const [notesMap, setNotesMap] = useState({});
  const [processingId, setProcessingId] = useState(null);
  const [zoomPhoto, setZoomPhoto] = useState(null);

  const fetchList = useCallback(async () => {
    try {
      setLoading(true);
      const params = {};
      if (statusFilter !== 'semua') params.status = statusFilter;
      const res = await axios.get('/api/keuangan/owner/setoran-kas', { params });
      if (res.data?.success && res.data.data) {
        setList(res.data.data.list || []);
        if (res.data.data.summary) setSummary(res.data.data.summary);
      }
    } catch (err) {
      toastError(err.response?.data?.message || 'Gagal memuat data setoran');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  const toggleExpand = (id) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleApprove = async (item) => {
    const sel = Number(item.selisih || 0);
    const infoSelisih = sel === 0
      ? 'Uang fisik COCOK dengan inputan sistem.'
      : sel < 0
      ? `PERHATIAN: Uang fisik KURANG ${formatRp(Math.abs(sel))} dari inputan sistem.`
      : `INFO: Uang fisik LEBIH +${formatRp(sel)} dari inputan sistem.`;

    const ok = await showConfirm(
      'Approve Setoran Kas?',
      `Kode: ${item.kode_setoran}\nUang Fisik: ${formatRp(item.nominal_fisik)}\n${infoSelisih}\n\nSetujui setoran ini?`,
      'Ya, Approve',
      'Batal'
    );
    if (!ok) return;

    try {
      setProcessingId(item.id);
      const res = await axios.post(`/api/keuangan/owner/setoran-kas/${item.id}/approve`, {
        approved_by: getOwnerName(),
        catatan_owner: notesMap[item.id] || ''
      });
      if (res.data?.success) {
        toastSuccess(`Setoran ${item.kode_setoran} disetujui!`);
        fetchList();
        if (onActionComplete) onActionComplete();
      }
    } catch (err) {
      toastError(err.response?.data?.message || 'Gagal menyetujui setoran');
    } finally {
      setProcessingId(null);
    }
  };

  const handleReject = async (item) => {
    const ok = await showConfirm(
      'Tolak Setoran Kas?',
      `Tolak pengajuan ${item.kode_setoran} (${formatRp(item.nominal_fisik)})? Kasir/Bendahara perlu cek ulang uang fisik.`,
      'Ya, Tolak',
      'Batal'
    );
    if (!ok) return;

    try {
      setProcessingId(item.id);
      const res = await axios.post(`/api/keuangan/owner/setoran-kas/${item.id}/reject`, {
        approved_by: getOwnerName(),
        catatan_owner: notesMap[item.id] || 'Ditolak oleh Owner — harap cek ulang fisik & inputan.'
      });
      if (res.data?.success) {
        toastSuccess(`Setoran ${item.kode_setoran} ditolak`);
        fetchList();
        if (onActionComplete) onActionComplete();
      }
    } catch (err) {
      toastError(err.response?.data?.message || 'Gagal menolak setoran');
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', paddingBottom: '24px' }}>
      {/* SUMMARY HERO CARD */}
      <div
        style={{
          background: 'linear-gradient(135deg, #0d766e 0%, #065f46 60%, #042f2e 100%)',
          borderRadius: '18px',
          padding: '14px 16px',
          color: '#ffffff',
          boxShadow: '0 10px 24px -4px rgba(13, 118, 110, 0.35)'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
          <div>
            <div style={{ fontSize: '0.66rem', fontWeight: 800, color: '#a7f3d0', letterSpacing: '0.05em' }}>
              TOTAL UANG FISIK DISETUJUI
            </div>
            <div style={{ fontSize: '1.3rem', fontWeight: 900, marginTop: '2px' }}>
              {formatRp(summary.total_fisik_disetujui)}
            </div>
          </div>
          <button
            type="button"
            onClick={fetchList}
            disabled={loading}
            style={{
              background: 'rgba(255,255,255,0.18)',
              border: '1px solid rgba(255,255,255,0.28)',
              color: '#fff',
              borderRadius: '10px',
              width: '36px',
              height: '36px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer'
            }}
          >
            <RefreshCw size={16} className={loading ? 'spin' : ''} />
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '6px' }}>
          <div style={{ background: 'rgba(255,255,255,0.14)', borderRadius: '10px', padding: '7px 8px', textAlign: 'center' }}>
            <div style={{ fontSize: '0.6rem', color: '#fde68a', fontWeight: 800 }}>MENUNGGU</div>
            <div style={{ fontSize: '1rem', fontWeight: 900, color: '#ffffff' }}>{summary.menunggu_approval}</div>
          </div>
          <div style={{ background: 'rgba(255,255,255,0.14)', borderRadius: '10px', padding: '7px 8px', textAlign: 'center' }}>
            <div style={{ fontSize: '0.6rem', color: '#a7f3d0', fontWeight: 800 }}>DISETUJUI</div>
            <div style={{ fontSize: '1rem', fontWeight: 900, color: '#ffffff' }}>{summary.disetujui}</div>
          </div>
          <div style={{ background: 'rgba(255,255,255,0.14)', borderRadius: '10px', padding: '7px 8px', textAlign: 'center' }}>
            <div style={{ fontSize: '0.6rem', color: '#fecaca', fontWeight: 800 }}>DITOLAK</div>
            <div style={{ fontSize: '1rem', fontWeight: 900, color: '#ffffff' }}>{summary.ditolak}</div>
          </div>
        </div>
      </div>

      {/* FILTER PILLS */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px' }}>
        {[
          { key: 'Menunggu Approval', label: `Menunggu (${summary.menunggu_approval})` },
          { key: 'Disetujui', label: `Approved (${summary.disetujui})` },
          { key: 'Ditolak', label: `Ditolak (${summary.ditolak})` },
          { key: 'semua', label: 'Semua' }
        ].map((tab) => {
          const active = statusFilter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              style={{
                padding: '7px 4px',
                borderRadius: '10px',
                border: active ? '1.5px solid #0d766e' : '1px solid #cbd5e1',
                background: active ? '#0d766e' : '#ffffff',
                color: active ? '#ffffff' : '#475569',
                fontSize: '0.66rem',
                fontWeight: 800,
                cursor: 'pointer'
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* LIST SETORAN CARDS */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: '32px 16px', background: '#fff', borderRadius: '16px', border: '1px solid #e2e8f0', color: '#64748b', fontSize: '0.8rem' }}>
          Memuat daftar setoran kas...
        </div>
      ) : list.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '32px 16px', background: '#fff', borderRadius: '16px', border: '1px solid #e2e8f0', color: '#64748b' }}>
          <Banknote size={32} color="#94a3b8" style={{ marginBottom: '8px' }} />
          <div style={{ fontSize: '0.84rem', fontWeight: 800, color: '#334155' }}>
            {statusFilter === 'Menunggu Approval'
              ? 'Tidak ada setoran yang menunggu approval'
              : 'Belum ada data setoran pada filter ini'}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: '3px' }}>
            Pengajuan setoran kas dari Bendahara Desktop akan muncul di sini.
          </div>
        </div>
      ) : (
        list.map((item) => {
          const sel = Number(item.selisih || 0);
          const isCocok = sel === 0 || item.status_kecocokan === 'Sesuai';
          const isKurang = sel < 0;
          const isPending = item.status_approval === 'Menunggu Approval';
          const isExpanded = !!expandedIds[item.id];
          const isBusy = processingId === item.id;

          return (
            <div
              key={item.id}
              style={{
                background: '#ffffff',
                borderRadius: '16px',
                border: isPending ? '1.5px solid #f59e0b' : '1px solid #e2e8f0',
                padding: '13px 14px',
                boxShadow: '0 4px 12px rgba(15, 23, 42, 0.05)',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px'
              }}
            >
              {/* Header Card */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                <div>
                  <div style={{ fontSize: '0.74rem', fontFamily: 'monospace', fontWeight: 800, color: '#0284c7' }}>
                    {item.kode_setoran}
                  </div>
                  <div style={{ fontSize: '0.7rem', color: '#64748b', marginTop: '2px' }}>
                    Setor: <strong>{formatDateId(item.tanggal_setoran)}</strong> • Periode:{' '}
                    <strong>
                      {item.periode_dari === item.periode_sampai
                        ? formatDateId(item.periode_dari)
                        : `${formatDateId(item.periode_dari)} – ${formatDateId(item.periode_sampai)}`}
                    </strong>
                  </div>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.7rem', color: '#334155', marginTop: '3px', fontWeight: 700 }}>
                    <User size={11} color="#0d766e" /> Penyetor: {item.penyetor}
                  </div>
                </div>

                {/* Approval Status Pill */}
                <span
                  style={{
                    padding: '3px 8px',
                    borderRadius: '99px',
                    fontSize: '0.64rem',
                    fontWeight: 800,
                    whiteSpace: 'nowrap',
                    background:
                      item.status_approval === 'Disetujui'
                        ? '#dcfce7'
                        : item.status_approval === 'Ditolak'
                        ? '#fee2e2'
                        : '#fef3c7',
                    color:
                      item.status_approval === 'Disetujui'
                        ? '#15803d'
                        : item.status_approval === 'Ditolak'
                        ? '#dc2626'
                        : '#b45309'
                  }}
                >
                  {item.status_approval}
                </span>
              </div>

              {/* Perbandingan Inputan Sistem vs Uang Fisik */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                <div style={{ background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: '11px', padding: '9px 10px' }}>
                  <div style={{ fontSize: '0.6rem', fontWeight: 800, color: '#0369a1' }}>INPUTAN SISTEM</div>
                  <div style={{ fontSize: '0.94rem', fontWeight: 900, color: '#0f172a', marginTop: '2px' }}>
                    {formatRp(item.nominal_sistem)}
                  </div>
                </div>
                <div style={{ background: '#f0fdfa', border: '1px solid #99f6e4', borderRadius: '11px', padding: '9px 10px' }}>
                  <div style={{ fontSize: '0.6rem', fontWeight: 800, color: '#0f766e' }}>UANG FISIK RIIL</div>
                  <div style={{ fontSize: '0.94rem', fontWeight: 900, color: '#0f172a', marginTop: '2px' }}>
                    {formatRp(item.nominal_fisik)}
                  </div>
                </div>
              </div>

              {/* Status Kecocokan Banner */}
              <div
                style={{
                  padding: '8px 11px',
                  borderRadius: '10px',
                  background: isCocok ? '#dcfce7' : isKurang ? '#fee2e2' : '#fef3c7',
                  border: `1px solid ${isCocok ? '#86efac' : isKurang ? '#fca5a5' : '#fcd34d'}`,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.73rem', fontWeight: 800, color: isCocok ? '#166534' : isKurang ? '#991b1b' : '#92400e' }}>
                  {isCocok ? (
                    <>
                      <CheckCircle2 size={15} /> COCOK / SESUAI
                    </>
                  ) : isKurang ? (
                    <>
                      <TrendingDown size={15} /> SELISIH KURANG
                    </>
                  ) : (
                    <>
                      <TrendingUp size={15} /> SELISIH LEBIH
                    </>
                  )}
                </div>
                <strong style={{ fontSize: '0.8rem', color: isCocok ? '#15803d' : isKurang ? '#dc2626' : '#b45309' }}>
                  {sel === 0 ? 'Rp 0' : sel > 0 ? `+${formatRp(sel)}` : formatRp(sel)}
                </strong>
              </div>

              {/* Catatan Penyetor */}
              {item.catatan_penyetor && (
                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '9px', padding: '7px 10px', fontSize: '0.72rem', color: '#334155' }}>
                  <span style={{ fontWeight: 800, color: '#64748b' }}>Catatan Penyetor: </span>
                  {item.catatan_penyetor}
                </div>
              )}

              {/* Toggle Rincian & Foto */}
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <button
                  type="button"
                  onClick={() => toggleExpand(item.id)}
                  style={{
                    flex: 1,
                    background: '#f1f5f9',
                    border: '1px solid #e2e8f0',
                    borderRadius: '9px',
                    padding: '6px 10px',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    color: '#334155',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '4px'
                  }}
                >
                  {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                  {isExpanded ? 'Tutup Rincian' : 'Lihat Rincian Sistem & Pecahan'}
                </button>
                {item.foto_bukti && (
                  <button
                    type="button"
                    onClick={() => setZoomPhoto(item.foto_bukti)}
                    style={{
                      background: '#e0f2fe',
                      border: '1px solid #bae6fd',
                      borderRadius: '9px',
                      padding: '6px 10px',
                      fontSize: '0.7rem',
                      fontWeight: 800,
                      color: '#0369a1',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}
                  >
                    <ImageIcon size={13} /> Foto Bukti
                  </button>
                )}
              </div>

              {/* Expanded Breakdown */}
              {isExpanded && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {item.rincian_sistem && (
                    <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '9px 11px', fontSize: '0.71rem', color: '#334155', display: 'flex', flexDirection: 'column', gap: '3px' }}>
                      <div style={{ fontWeight: 800, color: '#0f172a', marginBottom: '2px' }}>Rincian Inputan Sistem Tunai:</div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Tagihan/SPP Tunai</span><strong>{formatRp(item.rincian_sistem.tagihan_tunai)}</strong></div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Tabungan Masuk Tunai</span><strong>{formatRp(item.rincian_sistem.tabungan_masuk_tunai)}</strong></div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Infak Tunai</span><strong>{formatRp(item.rincian_sistem.infak_tunai)}</strong></div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Pemasukan Lain Tunai</span><strong>{formatRp(item.rincian_sistem.pemasukan_lain_tunai)}</strong></div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', color: '#dc2626' }}>
                        <span>Tarik Tabungan &amp; Pengeluaran</span>
                        <strong>-{formatRp((item.rincian_sistem.tabungan_keluar_tunai || 0) + (item.rincian_sistem.pengeluaran_tunai || 0) + (item.rincian_sistem.setor_tunai_ke_bank || 0))}</strong>
                      </div>
                    </div>
                  )}

                  {Array.isArray(item.rincian_pecahan) && item.rincian_pecahan.length > 0 && (
                    <div style={{ background: '#f0fdfa', border: '1px solid #99f6e4', borderRadius: '10px', padding: '9px 11px', fontSize: '0.71rem', color: '#0f766e', display: 'flex', flexDirection: 'column', gap: '3px' }}>
                      <div style={{ fontWeight: 800, marginBottom: '2px' }}>Rincian Pecahan Uang Fisik:</div>
                      {item.rincian_pecahan.map((p) => (
                        <div key={p.pecahan} style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span>{formatRp(p.pecahan)} × {p.lembar} lbr</span>
                          <strong>{formatRp(p.subtotal)}</strong>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Action Approval Owner */}
              {isPending ? (
                <div style={{ borderTop: '1px dashed #e2e8f0', paddingTop: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <input
                    type="text"
                    placeholder="Catatan Owner (opsional / alasan jika tolak)..."
                    value={notesMap[item.id] || ''}
                    onChange={(e) => setNotesMap((prev) => ({ ...prev, [item.id]: e.target.value }))}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '9px', border: '1px solid #cbd5e1', fontSize: '0.74rem', boxSizing: 'border-box' }}
                  />
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr', gap: '8px' }}>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleReject(item)}
                      style={{
                        padding: '10px',
                        borderRadius: '11px',
                        border: '1.5px solid #fca5a5',
                        background: '#fef2f2',
                        color: '#dc2626',
                        fontSize: '0.78rem',
                        fontWeight: 800,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '5px'
                      }}
                    >
                      <XCircle size={15} /> Tolak
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleApprove(item)}
                      style={{
                        padding: '10px',
                        borderRadius: '11px',
                        border: 'none',
                        background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                        color: '#ffffff',
                        fontSize: '0.78rem',
                        fontWeight: 800,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '5px',
                        boxShadow: '0 4px 12px rgba(5, 150, 105, 0.3)'
                      }}
                    >
                      <CheckCircle2 size={15} /> {isBusy ? 'Memproses...' : 'Approve Setoran'}
                    </button>
                  </div>
                </div>
              ) : (
                <div style={{ borderTop: '1px dashed #e2e8f0', paddingTop: '8px', fontSize: '0.7rem', color: '#475569' }}>
                  <div>
                    Diproses oleh <strong>{item.approved_by || 'Owner'}</strong> • {formatDateTimeId(item.approved_at)}
                  </div>
                  {item.catatan_owner && (
                    <div style={{ marginTop: '3px', color: item.status_approval === 'Ditolak' ? '#b91c1c' : '#065f46', fontWeight: 600 }}>
                      Catatan: "{item.catatan_owner}"
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })
      )}

      {/* MODAL ZOOM FOTO BUKTI */}
      {zoomPhoto && (
        <div
          onClick={() => setZoomPhoto(null)}
          style={{ position: 'fixed', inset: 0, zIndex: 99999, background: 'rgba(15, 23, 42, 0.88)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}
        >
          <div onClick={(e) => e.stopPropagation()} style={{ position: 'relative', maxWidth: '420px', width: '100%' }}>
            <button
              type="button"
              onClick={() => setZoomPhoto(null)}
              style={{ position: 'absolute', top: '-12px', right: '-12px', width: '32px', height: '32px', borderRadius: '50%', border: 'none', background: '#ef4444', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              <X size={16} />
            </button>
            <img src={zoomPhoto} alt="Bukti Uang Fisik" style={{ width: '100%', maxHeight: '78vh', objectFit: 'contain', borderRadius: '14px', background: '#0f172a' }} />
          </div>
        </div>
      )}
    </div>
  );
}
