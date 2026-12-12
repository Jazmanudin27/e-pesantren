import React, { useState, useEffect } from 'react';
import axios from 'axios';
import {
  Landmark,
  CheckCircle2,
  XCircle,
  Clock,
  Search,
  RotateCw,
  Plus,
  Edit3,
  Trash2,
  Eye,
  X,
  Save,
  Power,
  CreditCard,
  Settings,
  ZoomIn
} from 'lucide-react';
import { toastSuccess, showError, showConfirm } from '../../utils/alert.util';
import { notifyPaymentConfigChanged } from '../../utils/paymentConfig.util';

const formatRp = (val) => `Rp ${Math.round(parseFloat(val || 0)).toLocaleString('id-ID')}`;

const formatTgl = (val) => {
  if (!val) return '-';
  try {
    return new Date(val).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return String(val);
  }
};

const parseSimpleBank = (rawRek = '') => {
  const match = String(rawRek || 'Transfer Bank').match(/^(.*?)\s*\(a\.n\.\s*(.*?)\)\s*$/i);
  return {
    bankLine: match ? match[1].trim() : (rawRek || 'Transfer Bank'),
    anLine: match ? match[2].trim() : ''
  };
};

const REJECT_PRESETS = [
  'Nominal transfer tidak sesuai tagihan',
  'Bukti transfer buram / tidak terbaca',
  'Dana belum masuk mutasi rekening',
  'Rekening tujuan / tanggal tidak sesuai'
];

export default function MobileTransferManualView({ initialTab = 'approval' }) {
  const [mainTab, setMainTab] = useState(initialTab); // 'approval' | 'setting'
  const [statusFilter, setStatusFilter] = useState('Pending'); // 'Pending' | 'Berhasil' | 'Ditolak' | 'Semua'
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [summary, setSummary] = useState({
    totalAll: 0,
    pendingCount: 0,
    pendingTotalNominal: 0,
    berhasilCount: 0,
    ditolakCount: 0
  });
  const [rows, setRows] = useState([]);

  // Settings & Multi-Rekening State
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);
  const [midtransEnabled, setMidtransEnabled] = useState(false);
  const [togglingMidtrans, setTogglingMidtrans] = useState(false);
  const [modePembayaran, setModePembayaran] = useState('manual');
  const [instruksiTransfer, setInstruksiTransfer] = useState('');
  const [bankList, setBankList] = useState([]);
  const [rekeningList, setRekeningList] = useState([]);

  // Modal Detail & Verifikasi
  const [selectedTrx, setSelectedTrx] = useState(null);
  const [processingId, setProcessingId] = useState(null);
  const [isRejectBoxOpen, setIsRejectBoxOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState(REJECT_PRESETS[0]);
  const [zoomImageUrl, setZoomImageUrl] = useState('');

  // Modal Tambah/Edit Rekening
  const [isRekModalOpen, setIsRekModalOpen] = useState(false);
  const [rekFormMode, setRekFormMode] = useState('add');
  const [savingRek, setSavingRek] = useState(false);
  const [rekForm, setRekForm] = useState({
    id: null,
    bank_id: '',
    nama_bank: 'BSI',
    nomor_rekening: '',
    atas_nama: '',
    cabang: '',
    keterangan: '',
    urutan: 1,
    is_active: true
  });

  // Inline tambah bank baru
  const [showNewBankForm, setShowNewBankForm] = useState(false);
  const [newBankName, setNewBankName] = useState('');
  const [savingBank, setSavingBank] = useState(false);

  const fetchList = async (searchOverride = search) => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      params.append('status', statusFilter);
      if (String(searchOverride || '').trim()) params.append('search', String(searchOverride).trim());
      const res = await axios.get(`/api/keuangan/admin/transfer-manual/list?${params.toString()}`);
      if (res.data?.success && res.data.data) {
        setSummary(res.data.data.summary || summary);
        setRows(res.data.data.rows || []);
      }
    } catch (err) {
      showError('Gagal Memuat', err.response?.data?.message || err.message);
    } finally {
      setLoading(false);
    }
  };

  const fetchConfig = async () => {
    try {
      setLoadingConfig(true);
      const res = await axios.get('/api/keuangan/admin/transfer-manual/config');
      if (res.data?.success && res.data.data) {
        const mEnabled = Boolean(res.data.data.midtrans_enabled);
        setMidtransEnabled(mEnabled);
        notifyPaymentConfigChanged(mEnabled);
        setModePembayaran(res.data.data.mode_pembayaran_wali || 'manual');
        setInstruksiTransfer(res.data.data.instruksi_transfer_manual || '');
        setBankList(res.data.data.bank_list || []);
        setRekeningList(res.data.data.rekening_list || []);
      }
    } catch (err) {
      showError('Gagal Memuat Pengaturan', err.response?.data?.message || err.message);
    } finally {
      setLoadingConfig(false);
    }
  };

  useEffect(() => {
    fetchConfig();
  }, []);

  useEffect(() => {
    fetchList();
  }, [statusFilter]);

  const handleToggleMidtrans = async () => {
    const nextVal = !midtransEnabled;
    try {
      setTogglingMidtrans(true);
      const res = await axios.post('/api/keuangan/admin/transfer-manual/config', {
        midtrans_enabled: nextVal ? 1 : 0,
        mode_pembayaran_wali: nextVal ? modePembayaran : 'manual',
        instruksi_transfer_manual: instruksiTransfer
      });
      if (res.data?.success) {
        setMidtransEnabled(nextVal);
        if (!nextVal) setModePembayaran('manual');
        notifyPaymentConfigChanged(nextVal);
        toastSuccess(nextVal ? 'Midtrans Diaktifkan!' : 'Midtrans Disembunyikan!');
        fetchConfig();
      } else {
        showError('Gagal', res.data?.message || 'Gagal mengubah status Midtrans');
      }
    } catch (err) {
      showError('Gagal', err.response?.data?.message || err.message);
    } finally {
      setTogglingMidtrans(false);
    }
  };

  const handleSaveConfig = async (e) => {
    if (e) e.preventDefault();
    try {
      setSavingConfig(true);
      const res = await axios.post('/api/keuangan/admin/transfer-manual/config', {
        midtrans_enabled: midtransEnabled ? 1 : 0,
        mode_pembayaran_wali: midtransEnabled ? modePembayaran : 'manual',
        instruksi_transfer_manual: instruksiTransfer
      });
      if (res.data?.success) {
        notifyPaymentConfigChanged(midtransEnabled);
        toastSuccess('Tersimpan!', 'Pengaturan metode pembayaran wali diperbarui.');
        fetchConfig();
      } else {
        showError('Gagal', res.data?.message || 'Gagal menyimpan pengaturan');
      }
    } catch (err) {
      showError('Gagal Menyimpan', err.response?.data?.message || err.message);
    } finally {
      setSavingConfig(false);
    }
  };

  const handleApprove = async (trx) => {
    const ok = await showConfirm(
      'Setujui & Lunaskan Tagihan?',
      `Pastikan dana ${formatRp(trx.total_bayar)} dari ${trx.nama_santri} sudah masuk mutasi rekening. Tagihan akan dilunasi otomatis.`
    );
    if (!ok) return;
    try {
      setProcessingId(trx.id);
      const res = await axios.post(`/api/keuangan/admin/transfer-manual/${trx.id}/approve`, {});
      if (res.data?.success) {
        toastSuccess('Disetujui!', res.data.message);
        setSelectedTrx(null);
        fetchList();
      } else {
        showError('Gagal', res.data?.message || 'Gagal menyetujui');
      }
    } catch (err) {
      showError('Gagal Menyetujui', err.response?.data?.message || err.message);
    } finally {
      setProcessingId(null);
    }
  };

  const handleReject = async (trx) => {
    const cleanReason = rejectReason.trim() || 'Nominal atau bukti transfer tidak sesuai';
    try {
      setProcessingId(trx.id);
      const res = await axios.post(`/api/keuangan/admin/transfer-manual/${trx.id}/reject`, {
        alasan_penolakan: cleanReason
      });
      if (res.data?.success) {
        toastSuccess('Pembayaran Ditolak', res.data.message);
        setIsRejectBoxOpen(false);
        setSelectedTrx(null);
        fetchList();
      } else {
        showError('Gagal', res.data?.message || 'Gagal menolak pembayaran');
      }
    } catch (err) {
      showError('Gagal Menolak', err.response?.data?.message || err.message);
    } finally {
      setProcessingId(null);
    }
  };

  const openAddRekModal = () => {
    const activeBanks = bankList.filter((b) => Number(b.is_active) === 1);
    const firstBank = activeBanks[0] || bankList[0] || null;
    setRekFormMode('add');
    setShowNewBankForm(false);
    setNewBankName('');
    setRekForm({
      id: null,
      bank_id: firstBank ? String(firstBank.id) : '',
      nama_bank: firstBank ? firstBank.nama_bank : 'BSI',
      nomor_rekening: '',
      atas_nama: 'Pondok Pesantren Nurul Wafa',
      cabang: '',
      keterangan: '',
      urutan: (rekeningList.length || 0) + 1,
      is_active: true
    });
    setIsRekModalOpen(true);
  };

  const openEditRekModal = (rek) => {
    const matchedBank = bankList.find(
      (b) =>
        (rek.bank_id && String(b.id) === String(rek.bank_id)) ||
        String(b.nama_bank || '').toLowerCase() === String(rek.nama_bank || '').toLowerCase()
    );
    setRekFormMode('edit');
    setShowNewBankForm(false);
    setNewBankName('');
    setRekForm({
      id: rek.id,
      bank_id: matchedBank ? String(matchedBank.id) : '',
      nama_bank: matchedBank ? matchedBank.nama_bank : (rek.nama_bank || ''),
      nomor_rekening: rek.nomor_rekening || '',
      atas_nama: rek.atas_nama || '',
      cabang: rek.cabang || '',
      keterangan: rek.keterangan || '',
      urutan: rek.urutan || 1,
      is_active: Number(rek.is_active) === 1
    });
    setIsRekModalOpen(true);
  };

  const handleSaveNewBank = async () => {
    if (!newBankName.trim()) {
      showError('Validasi', 'Nama bank baru wajib diisi');
      return;
    }
    try {
      setSavingBank(true);
      const res = await axios.post('/api/keuangan/admin/master-bank', {
        nama_bank: newBankName.trim(),
        singkatan: '',
        kode_bank: '',
        urutan: (bankList.length || 0) + 1,
        is_active: 1
      });
      if (res.data?.success) {
        toastSuccess('Bank Ditambahkan');
        setShowNewBankForm(false);
        const createdName = newBankName.trim();
        setNewBankName('');
        if (res.data?.data?.id) {
          setRekForm((p) => ({ ...p, bank_id: String(res.data.data.id), nama_bank: createdName }));
        }
        await fetchConfig();
      }
    } catch (err) {
      showError('Gagal Tambah Bank', err.response?.data?.message || err.message);
    } finally {
      setSavingBank(false);
    }
  };

  const handleSaveRekening = async (e) => {
    e.preventDefault();
    try {
      setSavingRek(true);
      const selectedBankObj = bankList.find((b) => String(b.id) === String(rekForm.bank_id));
      const payload = {
        bank_id: selectedBankObj ? selectedBankObj.id : (rekForm.bank_id ? parseInt(rekForm.bank_id, 10) : null),
        nama_bank: (selectedBankObj ? selectedBankObj.nama_bank : rekForm.nama_bank).trim(),
        nomor_rekening: rekForm.nomor_rekening.trim(),
        atas_nama: rekForm.atas_nama.trim(),
        cabang: rekForm.cabang.trim(),
        keterangan: rekForm.keterangan.trim(),
        urutan: parseInt(rekForm.urutan, 10) || 1,
        is_active: rekForm.is_active ? 1 : 0
      };
      const res = rekFormMode === 'add'
        ? await axios.post('/api/keuangan/admin/rekening', payload)
        : await axios.put(`/api/keuangan/admin/rekening/${rekForm.id}`, payload);
      if (res.data?.success) {
        toastSuccess(res.data.message || 'Rekening berhasil disimpan');
        setIsRekModalOpen(false);
        fetchConfig();
      } else {
        showError('Gagal', res.data?.message || 'Gagal menyimpan rekening');
      }
    } catch (err) {
      showError('Gagal Menyimpan', err.response?.data?.message || err.message);
    } finally {
      setSavingRek(false);
    }
  };

  const handleToggleRekening = async (rek) => {
    const nextActive = Number(rek.is_active) === 1 ? 0 : 1;
    try {
      const res = await axios.put(`/api/keuangan/admin/rekening/${rek.id}`, { is_active: nextActive });
      if (res.data?.success) {
        toastSuccess(`${rek.nama_bank} ${nextActive ? 'Aktif' : 'Nonaktif'}`);
        fetchConfig();
      }
    } catch (err) {
      showError('Gagal', err.response?.data?.message || err.message);
    }
  };

  const handleDeleteRekening = async (rek) => {
    const ok = await showConfirm('Hapus Rekening Bank?', `Hapus rekening ${rek.nama_bank} - ${rek.nomor_rekening}?`);
    if (!ok) return;
    try {
      const res = await axios.delete(`/api/keuangan/admin/rekening/${rek.id}`);
      if (res.data?.success) {
        toastSuccess('Rekening Dihapus');
        fetchConfig();
      }
    } catch (err) {
      showError('Gagal Menghapus', err.response?.data?.message || err.message);
    }
  };

  const activeRekCount = rekeningList.filter((r) => Number(r.is_active) === 1).length;
  const modeLabel = !midtransEnabled
    ? 'Manual'
    : modePembayaran === 'manual'
      ? 'Manual'
      : modePembayaran === 'midtrans'
        ? 'Midtrans'
        : 'Manual & Midtrans';

  return (
    <div style={{ paddingBottom: '90px', background: '#f8fafc', minHeight: '100vh' }}>
      {/* HERO CARD */}
      <div style={{ padding: '0 14px' }}>
        <div
          style={{
            background: 'linear-gradient(135deg, #065f46 0%, #047857 55%, #0d9488 100%)',
            borderRadius: '22px',
            padding: '16px',
            color: '#ffffff',
            boxShadow: '0 12px 26px -8px rgba(4, 120, 87, 0.38)'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ fontSize: '0.7rem', color: '#a7f3d0', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '5px' }}>
              <Clock size={13} /> Nominal Menunggu Verifikasi ({summary.pendingCount} Trx)
            </div>
            <button
              type="button"
              onClick={() => { fetchList(); fetchConfig(); }}
              style={{ background: 'rgba(255,255,255,0.16)', border: 'none', color: '#fff', width: '30px', height: '30px', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
            >
              <RotateCw size={14} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>

          <div style={{ fontSize: '1.45rem', fontWeight: 900, marginTop: '4px' }}>
            {formatRp(summary.pendingTotalNominal)}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px', marginTop: '12px' }}>
            <div style={{ background: 'rgba(255,255,255,0.14)', borderRadius: '10px', padding: '6px 8px' }}>
              <div style={{ fontSize: '0.6rem', color: '#a7f3d0', fontWeight: 700 }}>Disetujui</div>
              <div style={{ fontSize: '0.82rem', fontWeight: 900 }}>{summary.berhasilCount} Trx</div>
            </div>
            <div style={{ background: 'rgba(255,255,255,0.14)', borderRadius: '10px', padding: '6px 8px' }}>
              <div style={{ fontSize: '0.6rem', color: '#a7f3d0', fontWeight: 700 }}>Rek. Aktif</div>
              <div style={{ fontSize: '0.82rem', fontWeight: 900 }}>{activeRekCount} Bank</div>
            </div>
            <div style={{ background: 'rgba(255,255,255,0.14)', borderRadius: '10px', padding: '6px 8px' }}>
              <div style={{ fontSize: '0.6rem', color: '#a7f3d0', fontWeight: 700 }}>Mode Wali</div>
              <div style={{ fontSize: '0.76rem', fontWeight: 900, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{modeLabel}</div>
            </div>
          </div>
        </div>
      </div>

      {/* SEGMENT TABS */}
      <div style={{ padding: '12px 14px 6px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px', background: '#e2e8f0', padding: '4px', borderRadius: '12px' }}>
          <button
            type="button"
            onClick={() => setMainTab('approval')}
            style={{
              padding: '8px 10px',
              borderRadius: '9px',
              border: 'none',
              background: mainTab === 'approval' ? '#ffffff' : 'transparent',
              color: mainTab === 'approval' ? '#0f172a' : '#475569',
              fontSize: '0.76rem',
              fontWeight: 800,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '5px',
              boxShadow: mainTab === 'approval' ? '0 1px 4px rgba(0,0,0,0.08)' : 'none'
            }}
          >
            <span>Antrean Transfer</span>
            {summary.pendingCount > 0 && (
              <span style={{ background: '#ef4444', color: '#fff', fontSize: '0.62rem', fontWeight: 900, padding: '1px 6px', borderRadius: '99px' }}>
                {summary.pendingCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setMainTab('setting')}
            style={{
              padding: '8px 10px',
              borderRadius: '9px',
              border: 'none',
              background: mainTab === 'setting' ? '#ffffff' : 'transparent',
              color: mainTab === 'setting' ? '#0f172a' : '#475569',
              fontSize: '0.76rem',
              fontWeight: 800,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '5px',
              boxShadow: mainTab === 'setting' ? '0 1px 4px rgba(0,0,0,0.08)' : 'none'
            }}
          >
            <Settings size={13} />
            <span>Rekening &amp; Mode</span>
          </button>
        </div>
      </div>

      {mainTab === 'approval' ? (
        <div style={{ padding: '4px 14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {/* STATUS FILTER PILLS */}
          <div style={{ display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '2px' }}>
            {[
              { id: 'Pending', label: `Pending (${summary.pendingCount})` },
              { id: 'Berhasil', label: `Disetujui (${summary.berhasilCount})` },
              { id: 'Ditolak', label: `Ditolak (${summary.ditolakCount})` },
              { id: 'Semua', label: `Semua (${summary.totalAll})` }
            ].map((s) => {
              const active = statusFilter === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStatusFilter(s.id)}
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
                  {s.label}
                </button>
              );
            })}
          </div>

          {/* SEARCH BAR */}
          <form
            onSubmit={(e) => { e.preventDefault(); fetchList(); }}
            style={{ display: 'flex', gap: '6px' }}
          >
            <div style={{ position: 'relative', flex: 1, display: 'flex', alignItems: 'center' }}>
              <Search size={15} color="#94a3b8" style={{ position: 'absolute', left: '11px' }} />
              <input
                type="text"
                placeholder="Cari santri, NIS, atau no. trx..."
                value={search}
                onChange={(e) => {
                  const val = e.target.value;
                  setSearch(val);
                  if (val === '') fetchList('');
                }}
                style={{ width: '100%', padding: '8px 30px 8px 34px', borderRadius: '11px', border: '1px solid #cbd5e1', background: '#fff', fontSize: '0.78rem', outline: 'none', boxSizing: 'border-box' }}
              />
              {search && (
                <button
                  type="button"
                  onClick={() => { setSearch(''); fetchList(''); }}
                  style={{ position: 'absolute', right: '8px', background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer', display: 'flex' }}
                >
                  <X size={14} />
                </button>
              )}
            </div>
            <button
              type="submit"
              style={{ padding: '0 14px', borderRadius: '11px', border: 'none', background: '#0f766e', color: '#fff', fontSize: '0.76rem', fontWeight: 800, cursor: 'pointer' }}
            >
              Cari
            </button>
          </form>

          {/* TRANSFER CARDS */}
          {loading ? (
            <div style={{ textAlign: 'center', padding: '36px 16px', color: '#64748b', fontSize: '0.8rem' }}>
              <RotateCw size={22} className="animate-spin" style={{ margin: '0 auto 8px', color: '#0d9488' }} />
              Memuat antrean transfer...
            </div>
          ) : rows.length === 0 ? (
            <div style={{ background: '#ffffff', borderRadius: '16px', padding: '32px 16px', textAlign: 'center', border: '1px solid #e2e8f0', color: '#64748b', fontSize: '0.8rem' }}>
              Tidak ada transfer pada filter <strong>{statusFilter}</strong>.
            </div>
          ) : (
            rows.map((trx) => {
              const isPending = trx.status_pembayaran === 'Pending';
              const isApproved = trx.status_pembayaran === 'Berhasil';
              const isRejected = trx.status_pembayaran === 'Ditolak';
              const { bankLine, anLine } = parseSimpleBank(trx.rekening_tujuan_label || trx.channel_pembayaran);

              return (
                <div
                  key={trx.id}
                  style={{
                    background: isPending ? '#fffdf5' : '#ffffff',
                    borderRadius: '16px',
                    padding: '13px 14px',
                    border: isPending ? '1.5px solid #fde68a' : '1px solid #e2e8f0',
                    boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '9px'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '0.86rem', fontWeight: 800, color: '#0f172a' }}>{trx.nama_santri}</div>
                      <div style={{ fontSize: '0.7rem', color: '#64748b', marginTop: '1px' }}>NIS: {trx.nis || '-'}</div>
                      {trx.nama_sekolah && (
                        <div style={{ fontSize: '0.7rem', color: '#64748b' }}>{trx.nama_sekolah}</div>
                      )}
                    </div>
                    <span
                      style={{
                        padding: '3px 9px',
                        borderRadius: '99px',
                        fontSize: '0.67rem',
                        fontWeight: 800,
                        flexShrink: 0,
                        backgroundColor: isApproved ? '#dcfce7' : isRejected ? '#fee2e2' : '#fef3c7',
                        color: isApproved ? '#15803d' : isRejected ? '#b91c1c' : '#b45309'
                      }}
                    >
                      {isApproved ? 'Disetujui' : isRejected ? 'Ditolak' : 'Pending'}
                    </span>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', background: '#f8fafc', borderRadius: '11px', padding: '9px 11px' }}>
                    <div>
                      <div style={{ fontSize: '0.68rem', fontFamily: 'monospace', color: '#0284c7', fontWeight: 700 }}>
                        #{trx.nomor_transaksi}
                      </div>
                      <div style={{ fontSize: '0.68rem', color: '#64748b', marginTop: '1px' }}>{formatTgl(trx.created_at)}</div>
                      <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#0f172a', marginTop: '4px' }}>{bankLine}</div>
                      {anLine && <div style={{ fontSize: '0.69rem', color: '#475569' }}>AN {anLine}</div>}
                    </div>
                    <div style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '5px' }}>
                      <div style={{ fontSize: '0.96rem', fontWeight: 900, color: '#047857' }}>{formatRp(trx.total_bayar)}</div>
                      {trx.bukti_transfer && (
                        <img
                          src={trx.bukti_transfer}
                          alt="Bukti"
                          onClick={() => setZoomImageUrl(trx.bukti_transfer)}
                          style={{ width: '44px', height: '44px', objectFit: 'cover', borderRadius: '8px', border: '1px solid #cbd5e1', cursor: 'pointer' }}
                        />
                      )}
                    </div>
                  </div>

                  {trx.catatan_wali && (
                    <div style={{ fontSize: '0.7rem', color: '#475569', fontStyle: 'italic' }}>
                      "{trx.catatan_wali}"
                    </div>
                  )}

                  {isRejected && trx.alasan_penolakan && (
                    <div style={{ fontSize: '0.7rem', color: '#b91c1c', background: '#fef2f2', padding: '6px 9px', borderRadius: '8px' }}>
                      Alasan ditolak: {trx.alasan_penolakan}
                    </div>
                  )}

                  <div style={{ display: 'flex', gap: '7px', paddingTop: '6px', borderTop: '1px solid #f1f5f9' }}>
                    <button
                      type="button"
                      onClick={() => { setSelectedTrx(trx); setIsRejectBoxOpen(false); }}
                      style={{
                        flex: 1,
                        padding: '8px 10px',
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
                      <Eye size={13} /> Cek Bukti
                    </button>
                    {isPending && (
                      <>
                        <button
                          type="button"
                          disabled={processingId === trx.id}
                          onClick={() => handleApprove(trx)}
                          style={{
                            flex: 1,
                            padding: '8px 10px',
                            borderRadius: '9px',
                            border: 'none',
                            background: '#10b981',
                            color: '#ffffff',
                            fontSize: '0.74rem',
                            fontWeight: 800,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '4px',
                            cursor: 'pointer'
                          }}
                        >
                          <CheckCircle2 size={13} /> Setujui
                        </button>
                        <button
                          type="button"
                          disabled={processingId === trx.id}
                          onClick={() => { setSelectedTrx(trx); setIsRejectBoxOpen(true); }}
                          style={{
                            padding: '8px 11px',
                            borderRadius: '9px',
                            border: '1px solid #fecaca',
                            background: '#fef2f2',
                            color: '#dc2626',
                            fontSize: '0.74rem',
                            fontWeight: 800,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer'
                          }}
                        >
                          <XCircle size={14} />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
        /* TAB REKENING & MODE PEMBAYARAN */
        <div style={{ padding: '4px 14px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {/* TOGGLE MIDTRANS & MODE WALI */}
          <form
            onSubmit={handleSaveConfig}
            style={{ background: '#ffffff', borderRadius: '16px', padding: '14px', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '12px' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', padding: '10px 12px', borderRadius: '12px', background: midtransEnabled ? '#ecfdf5' : '#f8fafc', border: `1.5px solid ${midtransEnabled ? '#6ee7b7' : '#e2e8f0'}` }}>
              <div>
                <div style={{ fontSize: '0.8rem', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <CreditCard size={14} color={midtransEnabled ? '#059669' : '#64748b'} />
                  Midtrans (QRIS &amp; VA)
                </div>
                <div style={{ fontSize: '0.68rem', color: '#64748b', marginTop: '1px' }}>
                  {midtransEnabled ? 'Aktif di portal wali & mobile' : 'Disembunyikan (khusus Transfer Manual)'}
                </div>
              </div>
              <button
                type="button"
                disabled={togglingMidtrans}
                onClick={handleToggleMidtrans}
                style={{
                  padding: '6px 12px',
                  borderRadius: '99px',
                  border: 'none',
                  background: midtransEnabled ? '#10b981' : '#94a3b8',
                  color: '#ffffff',
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px'
                }}
              >
                <Power size={12} /> {midtransEnabled ? 'Aktif' : 'Nonaktif'}
              </button>
            </div>

            {midtransEnabled && (
              <div>
                <label style={{ display: 'block', fontSize: '0.73rem', fontWeight: 800, color: '#1e293b', marginBottom: '4px' }}>Mode Pembayaran Wali Santri</label>
                <select
                  value={modePembayaran}
                  onChange={(e) => setModePembayaran(e.target.value)}
                  style={{ width: '100%', padding: '9px 10px', borderRadius: '10px', border: '1.5px solid #cbd5e1', fontSize: '0.78rem', background: '#fff' }}
                >
                  <option value="manual">Transfer Manual Saja</option>
                  <option value="both">Transfer &amp; Virtual Account/QRIS</option>
                  <option value="midtrans">Virtual Account/QRIS Saja</option>
                </select>
              </div>
            )}

            <div>
              <label style={{ display: 'block', fontSize: '0.73rem', fontWeight: 800, color: '#1e293b', marginBottom: '4px' }}>Instruksi Transfer untuk Orang Tua</label>
              <textarea
                rows={3}
                value={instruksiTransfer}
                onChange={(e) => setInstruksiTransfer(e.target.value)}
                placeholder="Instruksi transfer manual..."
                style={{ width: '100%', padding: '8px 10px', borderRadius: '10px', border: '1.5px solid #cbd5e1', fontSize: '0.76rem', boxSizing: 'border-box', resize: 'none' }}
              />
            </div>

            <button
              type="submit"
              disabled={savingConfig || loadingConfig}
              style={{ padding: '10px', borderRadius: '10px', border: 'none', background: '#0d9488', color: '#fff', fontSize: '0.78rem', fontWeight: 800, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
            >
              <Save size={14} /> {savingConfig ? 'Menyimpan...' : 'Simpan Pengaturan'}
            </button>
          </form>

          {/* DAFTAR REKENING TUJUAN */}
          <div style={{ background: '#ffffff', borderRadius: '16px', padding: '14px', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Landmark size={15} color="#0284c7" /> Rekening Tujuan ({rekeningList.length})
              </div>
              <button
                type="button"
                onClick={openAddRekModal}
                style={{ padding: '6px 11px', borderRadius: '9px', border: 'none', background: '#0284c7', color: '#fff', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
              >
                <Plus size={13} /> Tambah
              </button>
            </div>

            {rekeningList.length === 0 ? (
              <div style={{ padding: '18px', textAlign: 'center', color: '#64748b', fontSize: '0.76rem' }}>
                Belum ada rekening bank terdaftar.
              </div>
            ) : (
              rekeningList.map((rek) => {
                const isActive = Number(rek.is_active) === 1;
                return (
                  <div
                    key={rek.id}
                    style={{
                      padding: '11px 12px',
                      borderRadius: '12px',
                      border: `1px solid ${isActive ? '#bae6fd' : '#e2e8f0'}`,
                      background: isActive ? '#f8fafc' : '#f1f5f9',
                      opacity: isActive ? 1 : 0.72,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '6px'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong style={{ fontSize: '0.82rem', color: '#0f172a' }}>{rek.nama_bank} - {rek.nomor_rekening}</strong>
                      <button
                        type="button"
                        onClick={() => handleToggleRekening(rek)}
                        style={{ padding: '2px 8px', borderRadius: '99px', border: 'none', background: isActive ? '#dcfce7' : '#e2e8f0', color: isActive ? '#15803d' : '#475569', fontSize: '0.66rem', fontWeight: 800, cursor: 'pointer' }}
                      >
                        {isActive ? 'Aktif' : 'Nonaktif'}
                      </button>
                    </div>
                    <div style={{ fontSize: '0.74rem', color: '#334155', fontWeight: 600 }}>AN {rek.atas_nama}</div>
                    {rek.cabang && <div style={{ fontSize: '0.68rem', color: '#64748b' }}>Cabang: {rek.cabang}</div>}
                    <div style={{ display: 'flex', gap: '6px', marginTop: '2px' }}>
                      <button
                        type="button"
                        onClick={() => openEditRekModal(rek)}
                        style={{ flex: 1, padding: '6px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', color: '#334155', fontSize: '0.71rem', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}
                      >
                        <Edit3 size={12} /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteRekening(rek)}
                        style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626', fontSize: '0.71rem', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}
                      >
                        <Trash2 size={12} /> Hapus
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* BOTTOM-SHEET VERIFIKASI BUKTI TRANSFER */}
      {selectedTrx && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 99999, background: 'rgba(15, 23, 42, 0.72)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
          onClick={() => setSelectedTrx(null)}
        >
          <div
            style={{ background: '#ffffff', borderTopLeftRadius: '22px', borderTopRightRadius: '22px', maxWidth: '460px', width: '100%', maxHeight: '92vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: '14px 16px', background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '0.94rem', fontWeight: 800, color: '#fff' }}>{selectedTrx.nama_santri}</h3>
                <div style={{ fontSize: '0.7rem', color: '#94a3b8', fontFamily: 'monospace' }}>#{selectedTrx.nomor_transaksi}</div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTrx(null)}
                style={{ background: 'rgba(255,255,255,0.16)', border: 'none', color: '#fff', width: '28px', height: '28px', borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <X size={15} />
              </button>
            </div>

            <div style={{ padding: '14px 16px 20px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '0.78rem' }}>
              <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '12px', padding: '10px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#065f46' }}>TOTAL TRANSFER</span>
                <strong style={{ fontSize: '1.1rem', fontWeight: 900, color: '#047857' }}>{formatRp(selectedTrx.total_bayar)}</strong>
              </div>

              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '9px 11px', display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.73rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#64748b' }}>NIS</span><strong>{selectedTrx.nis || '-'}</strong></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#64748b' }}>Waktu Upload</span><strong>{formatTgl(selectedTrx.created_at)}</strong></div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}><span style={{ color: '#64748b' }}>Rekening</span><strong style={{ textAlign: 'right' }}>{parseSimpleBank(selectedTrx.rekening_tujuan_label || selectedTrx.channel_pembayaran).bankLine}</strong></div>
                {selectedTrx.nama_pengirim && (
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#64748b' }}>Pengirim</span><strong>{selectedTrx.nama_pengirim}</strong></div>
                )}
              </div>

              {selectedTrx.bukti_transfer ? (
                <div style={{ position: 'relative' }}>
                  <img
                    src={selectedTrx.bukti_transfer}
                    alt="Bukti Transfer"
                    onClick={() => setZoomImageUrl(selectedTrx.bukti_transfer)}
                    style={{ width: '100%', maxHeight: '260px', objectFit: 'contain', borderRadius: '10px', border: '1px solid #cbd5e1', background: '#f8fafc', cursor: 'pointer' }}
                  />
                  <button
                    type="button"
                    onClick={() => setZoomImageUrl(selectedTrx.bukti_transfer)}
                    style={{ position: 'absolute', bottom: '8px', right: '8px', background: 'rgba(15,23,42,0.78)', color: '#fff', border: 'none', borderRadius: '8px', padding: '4px 8px', fontSize: '0.68rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer' }}
                  >
                    <ZoomIn size={12} /> Perbesar
                  </button>
                </div>
              ) : (
                <div style={{ padding: '16px', textAlign: 'center', background: '#f8fafc', borderRadius: '10px', color: '#94a3b8' }}>
                  Tidak ada foto bukti transfer.
                </div>
              )}

              {selectedTrx.status_pembayaran === 'Pending' && (
                <>
                  {isRejectBoxOpen ? (
                    <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '12px', padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#991b1b' }}>Pilih / Tulis Alasan Penolakan:</div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                        {REJECT_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setRejectReason(preset)}
                            style={{
                              padding: '4px 8px',
                              borderRadius: '7px',
                              border: rejectReason === preset ? '1px solid #dc2626' : '1px solid #fecaca',
                              background: rejectReason === preset ? '#fee2e2' : '#ffffff',
                              color: '#991b1b',
                              fontSize: '0.67rem',
                              fontWeight: 700,
                              cursor: 'pointer'
                            }}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                      <textarea
                        rows={2}
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        style={{ width: '100%', padding: '7px 9px', borderRadius: '8px', border: '1px solid #fca5a5', fontSize: '0.75rem', boxSizing: 'border-box', resize: 'none' }}
                      />
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button
                          type="button"
                          onClick={() => setIsRejectBoxOpen(false)}
                          style={{ flex: 1, padding: '8px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', color: '#475569', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer' }}
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          disabled={processingId === selectedTrx.id}
                          onClick={() => handleReject(selectedTrx)}
                          style={{ flex: 2, padding: '8px', borderRadius: '8px', border: 'none', background: '#dc2626', color: '#fff', fontSize: '0.75rem', fontWeight: 800, cursor: 'pointer' }}
                        >
                          {processingId === selectedTrx.id ? 'Memproses...' : 'Konfirmasi Tolak'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                      <button
                        type="button"
                        onClick={() => setIsRejectBoxOpen(true)}
                        style={{ flex: 1, padding: '10px', borderRadius: '10px', border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626', fontSize: '0.78rem', fontWeight: 800, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px' }}
                      >
                        <XCircle size={15} /> Tolak
                      </button>
                      <button
                        type="button"
                        disabled={processingId === selectedTrx.id}
                        onClick={() => handleApprove(selectedTrx)}
                        style={{ flex: 2, padding: '10px', borderRadius: '10px', border: 'none', background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)', color: '#fff', fontSize: '0.78rem', fontWeight: 800, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px' }}
                      >
                        <CheckCircle2 size={15} /> Setujui &amp; Lunaskan
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL TAMBAH / EDIT REKENING */}
      {isRekModalOpen && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 99999, background: 'rgba(15, 23, 42, 0.72)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
          onClick={() => !savingRek && setIsRekModalOpen(false)}
        >
          <div
            style={{ background: '#ffffff', borderTopLeftRadius: '22px', borderTopRightRadius: '22px', maxWidth: '460px', width: '100%', maxHeight: '90vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: '14px 16px', background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: '0.94rem', fontWeight: 800, color: '#fff' }}>
                {rekFormMode === 'add' ? 'Tambah Rekening Bank' : 'Edit Rekening Bank'}
              </h3>
              <button
                type="button"
                onClick={() => !savingRek && setIsRekModalOpen(false)}
                style={{ background: 'rgba(255,255,255,0.16)', border: 'none', color: '#fff', width: '28px', height: '28px', borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <X size={15} />
              </button>
            </div>

            <form onSubmit={handleSaveRekening} style={{ padding: '14px 16px 18px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                  <label style={{ fontSize: '0.73rem', fontWeight: 800, color: '#1e293b' }}>Pilih Bank *</label>
                  <button
                    type="button"
                    onClick={() => setShowNewBankForm((v) => !v)}
                    style={{ background: 'transparent', border: 'none', color: '#0284c7', fontSize: '0.7rem', fontWeight: 800, cursor: 'pointer', padding: 0 }}
                  >
                    {showNewBankForm ? 'Tutup' : '+ Bank Baru'}
                  </button>
                </div>

                {showNewBankForm ? (
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <input
                      type="text"
                      placeholder="Nama bank baru (mis: Bank Mandiri)..."
                      value={newBankName}
                      onChange={(e) => setNewBankName(e.target.value)}
                      style={{ flex: 1, padding: '8px 10px', borderRadius: '9px', border: '1.5px solid #0284c7', fontSize: '0.78rem' }}
                    />
                    <button
                      type="button"
                      disabled={savingBank}
                      onClick={handleSaveNewBank}
                      style={{ padding: '0 12px', borderRadius: '9px', border: 'none', background: '#0284c7', color: '#fff', fontSize: '0.74rem', fontWeight: 800, cursor: 'pointer' }}
                    >
                      {savingBank ? '...' : 'Simpan'}
                    </button>
                  </div>
                ) : (
                  <select
                    value={rekForm.bank_id}
                    onChange={(e) => {
                      const b = bankList.find((x) => String(x.id) === String(e.target.value));
                      setRekForm((p) => ({ ...p, bank_id: e.target.value, nama_bank: b ? b.nama_bank : p.nama_bank }));
                    }}
                    style={{ width: '100%', padding: '9px 10px', borderRadius: '9px', border: '1.5px solid #cbd5e1', fontSize: '0.78rem', background: '#fff' }}
                    required
                  >
                    {bankList.map((b) => (
                      <option key={b.id} value={String(b.id)}>{b.nama_bank}</option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.73rem', fontWeight: 800, color: '#1e293b', marginBottom: '4px' }}>Nomor Rekening *</label>
                <input
                  type="text"
                  value={rekForm.nomor_rekening}
                  onChange={(e) => setRekForm((p) => ({ ...p, nomor_rekening: e.target.value }))}
                  placeholder="Contoh: 829892323"
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '9px', border: '1.5px solid #cbd5e1', fontSize: '0.8rem', boxSizing: 'border-box' }}
                  required
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.73rem', fontWeight: 800, color: '#1e293b', marginBottom: '4px' }}>Atas Nama *</label>
                <input
                  type="text"
                  value={rekForm.atas_nama}
                  onChange={(e) => setRekForm((p) => ({ ...p, atas_nama: e.target.value }))}
                  placeholder="Contoh: Nurul Wafa"
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '9px', border: '1.5px solid #cbd5e1', fontSize: '0.8rem', boxSizing: 'border-box' }}
                  required
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.73rem', fontWeight: 800, color: '#1e293b', marginBottom: '4px' }}>Cabang (Opsional)</label>
                <input
                  type="text"
                  value={rekForm.cabang}
                  onChange={(e) => setRekForm((p) => ({ ...p, cabang: e.target.value }))}
                  placeholder="KCP ..."
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '9px', border: '1.5px solid #cbd5e1', fontSize: '0.78rem', boxSizing: 'border-box' }}
                />
              </div>

              <div style={{ display: 'flex', gap: '8px', marginTop: '6px' }}>
                <button
                  type="button"
                  onClick={() => setIsRekModalOpen(false)}
                  style={{ flex: 1, padding: '10px', borderRadius: '10px', border: '1px solid #cbd5e1', background: '#fff', color: '#475569', fontWeight: 700, fontSize: '0.78rem', cursor: 'pointer' }}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingRek}
                  style={{ flex: 2, padding: '10px', borderRadius: '10px', border: 'none', background: '#0d9488', color: '#fff', fontWeight: 800, fontSize: '0.78rem', cursor: 'pointer' }}
                >
                  {savingRek ? 'Menyimpan...' : 'Simpan Rekening'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* FULLSCREEN IMAGE ZOOM OVERLAY */}
      {zoomImageUrl && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 100005, background: 'rgba(0,0,0,0.92)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}
          onClick={() => setZoomImageUrl('')}
        >
          <button
            type="button"
            onClick={() => setZoomImageUrl('')}
            style={{ position: 'absolute', top: '16px', right: '16px', background: 'rgba(255,255,255,0.2)', border: 'none', color: '#fff', width: '36px', height: '36px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
          >
            <X size={20} />
          </button>
          <img
            src={zoomImageUrl}
            alt="Bukti Zoom"
            style={{ maxWidth: '100%', maxHeight: '90vh', objectFit: 'contain', borderRadius: '8px' }}
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}
