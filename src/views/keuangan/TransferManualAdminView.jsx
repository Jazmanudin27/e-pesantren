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
  Image as ImageIcon,
  Settings,
  FileCheck2,
  AlertTriangle,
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

const REJECT_PRESETS = [
  'Nominal transfer tidak sesuai dengan tagihan',
  'Bukti transfer buram / tidak terbaca jelas',
  'Dana belum masuk di mutasi rekening bank',
  'Rekening tujuan atau tanggal transfer tidak sesuai'
];

export default function TransferManualAdminView({ initialTab = 'approval' }) {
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

  // Modal Tambah/Edit Master Bank
  const [isBankModalOpen, setIsBankModalOpen] = useState(false);
  const [bankFormMode, setBankFormMode] = useState('add');
  const [savingBank, setSavingBank] = useState(false);
  const [bankForm, setBankForm] = useState({
    id: null,
    nama_bank: '',
    singkatan: '',
    kode_bank: '',
    urutan: 1,
    is_active: true
  });

  // Modal Verifikasi Bukti Transfer
  const [selectedTrx, setSelectedTrx] = useState(null);
  const [processingId, setProcessingId] = useState(null);
  const [isRejectBoxOpen, setIsRejectBoxOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('Nominal transfer tidak sesuai dengan tagihan');
  const [zoomImageUrl, setZoomImageUrl] = useState('');

  // Modal Tambah/Edit Rekening Bank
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

  const fetchList = async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      params.append('status', statusFilter);
      if (search.trim()) params.append('search', search.trim());
      const res = await axios.get(`/api/keuangan/admin/transfer-manual/list?${params.toString()}`);
      if (res.data?.success && res.data.data) {
        setSummary(res.data.data.summary || summary);
        setRows(res.data.data.rows || []);
      }
    } catch (err) {
      showError('Gagal Memuat Transfer Manual', err.response?.data?.message || err.message);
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
        toastSuccess(
          nextVal ? 'Fitur Midtrans Diaktifkan!' : 'Fitur Midtrans Disembunyikan!',
          nextVal
            ? 'Semua menu dan opsi Midtrans kini ditampilkan kembali.'
            : 'Semua menu dan opsi Midtrans kini disembunyikan dari tampilan pengguna.'
        );
        fetchConfig();
      } else {
        showError('Gagal', res.data?.message || 'Gagal mengubah status fitur Midtrans');
      }
    } catch (err) {
      showError('Gagal Mengubah Status Midtrans', err.response?.data?.message || err.message);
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
        toastSuccess('Tersimpan!', 'Pengaturan metode pembayaran portal orang tua berhasil diperbarui.');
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

  const openAddRekModal = () => {
    const activeBanks = bankList.filter((b) => Number(b.is_active) === 1);
    const firstBank = activeBanks[0] || bankList[0] || null;
    setRekFormMode('add');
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
      showError('Gagal Menyimpan Rekening', err.response?.data?.message || err.message);
    } finally {
      setSavingRek(false);
    }
  };

  const handleToggleRekening = async (rek) => {
    const nextActive = Number(rek.is_active) === 1 ? 0 : 1;
    try {
      const res = await axios.put(`/api/keuangan/admin/rekening/${rek.id}`, { is_active: nextActive });
      if (res.data?.success) {
        toastSuccess('Status Rekening Diubah', `${rek.nama_bank} ${rek.nomor_rekening} sekarang ${nextActive ? 'Aktif' : 'Nonaktif'}.`);
        fetchConfig();
      }
    } catch (err) {
      showError('Gagal', err.response?.data?.message || err.message);
    }
  };

  const handleDeleteRekening = async (rek) => {
    const ok = await showConfirm(
      'Hapus Rekening Bank?',
      `Hapus rekening ${rek.nama_bank} - ${rek.nomor_rekening} (a.n. ${rek.atas_nama}) dari daftar tujuan transfer?`
    );
    if (!ok) return;
    try {
      const res = await axios.delete(`/api/keuangan/admin/rekening/${rek.id}`);
      if (res.data?.success) {
        toastSuccess('Dihapus', res.data.message);
        fetchConfig();
      }
    } catch (err) {
      showError('Gagal Menghapus', err.response?.data?.message || err.message);
    }
  };

  const handleApprove = async (trx) => {
    const ok = await showConfirm(
      'Approve & Lunaskan Tagihan?',
      `Pastikan dana sebesar ${formatRp(trx.total_bayar)} dari ${trx.nama_santri} sudah sesuai dengan bukti transfer dan mutasi rekening. Tagihan akan dilunasi otomatis.`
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
        showError('Gagal Menyetujui', res.data?.message || 'Gagal menyetujui pembayaran');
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
        showError('Gagal Menolak', res.data?.message || 'Gagal menolak pembayaran');
      }
    } catch (err) {
      showError('Gagal Menolak', err.response?.data?.message || err.message);
    } finally {
      setProcessingId(null);
    }
  };

  const openAddBankModal = () => {
    setBankFormMode('add');
    setBankForm({
      id: null,
      nama_bank: '',
      singkatan: '',
      kode_bank: '',
      urutan: (bankList.length || 0) + 1,
      is_active: true
    });
    setIsBankModalOpen(true);
  };

  const openEditBankModal = (b) => {
    setBankFormMode('edit');
    setBankForm({
      id: b.id,
      nama_bank: b.nama_bank || '',
      singkatan: b.singkatan || '',
      kode_bank: b.kode_bank || '',
      urutan: b.urutan || 1,
      is_active: Number(b.is_active) === 1
    });
    setIsBankModalOpen(true);
  };

  const handleSaveBank = async (e) => {
    e.preventDefault();
    if (!bankForm.nama_bank.trim()) {
      showError('Validasi', 'Nama bank wajib diisi');
      return;
    }
    try {
      setSavingBank(true);
      const payload = {
        nama_bank: bankForm.nama_bank.trim(),
        singkatan: bankForm.singkatan.trim(),
        kode_bank: bankForm.kode_bank.trim(),
        urutan: parseInt(bankForm.urutan, 10) || 1,
        is_active: bankForm.is_active ? 1 : 0
      };
      const res = bankFormMode === 'add'
        ? await axios.post('/api/keuangan/admin/master-bank', payload)
        : await axios.put(`/api/keuangan/admin/master-bank/${bankForm.id}`, payload);

      if (res.data?.success) {
        toastSuccess(res.data.message || 'Master Bank berhasil disimpan');
        setIsBankModalOpen(false);
        if (bankFormMode === 'add' && isRekModalOpen && res.data?.data?.id) {
          setRekForm((prev) => ({
            ...prev,
            bank_id: String(res.data.data.id),
            nama_bank: payload.nama_bank
          }));
        }
        await fetchConfig();
      } else {
        showError('Gagal', res.data?.message || 'Gagal menyimpan data bank');
      }
    } catch (err) {
      showError('Gagal Menyimpan Bank', err.response?.data?.message || err.message);
    } finally {
      setSavingBank(false);
    }
  };

  const handleToggleBank = async (b) => {
    const nextActive = Number(b.is_active) === 1 ? 0 : 1;
    try {
      const res = await axios.put(`/api/keuangan/admin/master-bank/${b.id}`, { is_active: nextActive });
      if (res.data?.success) {
        toastSuccess(`Bank ${b.nama_bank} sekarang ${nextActive ? 'Aktif' : 'Nonaktif'}`);
        fetchConfig();
      }
    } catch (err) {
      showError('Gagal', err.response?.data?.message || err.message);
    }
  };

  const handleDeleteBank = async (b) => {
    const ok = await showConfirm(
      'Hapus Master Bank?',
      `Hapus bank "${b.nama_bank}" dari Master Bank?`
    );
    if (!ok) return;
    try {
      const res = await axios.delete(`/api/keuangan/admin/master-bank/${b.id}`);
      if (res.data?.success) {
        toastSuccess(res.data.message || 'Bank dihapus dari Master Bank');
        fetchConfig();
      }
    } catch (err) {
      showError('Tidak Dapat Menghapus Bank', err.response?.data?.message || err.message);
    }
  };

  const activeRekCount = rekeningList.filter(r => Number(r.is_active) === 1).length;
  const modeLabel = !midtransEnabled
    ? 'Transfer Manual'
    : modePembayaran === 'manual'
      ? 'Transfer Manual'
      : modePembayaran === 'midtrans'
        ? 'Midtrans'
        : 'Manual & Midtrans';

  return (
    <div>
      {/* 1. TOP 4 COLORED STATS CARDS */}
      <div className="top-stats-grid">
        <div className="stat-card-colored stat-card-amber">
          <div>
            <div className="stat-colored-title">MENUNGGU VERIFIKASI ADMIN</div>
            <div className="stat-colored-number">{summary.pendingCount} Trx</div>
          </div>
          <div className="stat-colored-icon-box">
            <Clock size={22} />
          </div>
        </div>

        <div className="stat-card-colored stat-card-blue">
          <div>
            <div className="stat-colored-title">NOMINAL MENUNGGU APPROVAL</div>
            <div className="stat-colored-number" style={{ fontSize: '1.1rem' }}>
              {formatRp(summary.pendingTotalNominal)}
            </div>
          </div>
          <div className="stat-colored-icon-box">
            <CreditCard size={22} />
          </div>
        </div>

        <div className="stat-card-colored stat-card-green">
          <div>
            <div className="stat-colored-title">TRANSFER DISETUJUI (SAH)</div>
            <div className="stat-colored-number">{summary.berhasilCount} Trx</div>
          </div>
          <div className="stat-colored-icon-box">
            <CheckCircle2 size={22} />
          </div>
        </div>

        <div className="stat-card-colored stat-card-purple">
          <div>
            <div className="stat-colored-title">REKENING AKTIF • MODE WALI</div>
            <div className="stat-colored-number" style={{ fontSize: '1rem', marginTop: '3px' }}>
              {activeRekCount} Bank • {modeLabel}
            </div>
          </div>
          <div className="stat-colored-icon-box">
            <Landmark size={22} />
          </div>
        </div>
      </div>

      {/* 2. TITLE STRIP */}
      <div className="page-title-strip">
        <div className="page-title-left">
          <FileCheck2 size={22} className="page-title-icon" style={{ color: '#059669' }} />
          <div>
            <h2>Approval Transfer Manual &amp; Rekening Bank</h2>
            <p>Cek kesesuaian foto bukti transfer wali santri dengan nominal tagihan, setujui pembayaran, dan atur multi-rekening tujuan</p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => setMainTab(mainTab === 'approval' ? 'setting' : 'approval')}
          >
            {mainTab === 'approval' ? <Settings size={14} /> : <FileCheck2 size={14} />}
            <span>{mainTab === 'approval' ? 'Setting Rekening & Mode' : 'Antrean Approval'}</span>
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => { fetchList(); fetchConfig(); }}
            disabled={loading || loadingConfig}
          >
            <RotateCw size={13} className={(loading || loadingConfig) ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>
      </div>

      {/* 3. PRIMARY NAVIGATION TABS */}
      <div className="tab-filter-bar">
        <button
          type="button"
          className={`tab-btn ${mainTab === 'approval' ? 'active' : ''}`}
          onClick={() => setMainTab('approval')}
        >
          <FileCheck2 size={14} /> Antrean Approval Transfer ({summary.pendingCount})
        </button>
        <button
          type="button"
          className={`tab-btn ${mainTab === 'setting' ? 'active' : ''}`}
          onClick={() => setMainTab('setting')}
        >
          <Landmark size={14} /> Setting Metode &amp; Rekening Tujuan ({rekeningList.length})
        </button>
      </div>

      {/* =====================================================================
          TAB 1: ANTREAN APPROVAL TRANSFER MANUAL
         ===================================================================== */}
      {mainTab === 'approval' && (
        <div>
          {/* Sub-Filter Status + Search */}
          <div className="filter-search-box" style={{ gap: '8px', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {[
                { key: 'Pending', label: `Menunggu Approval (${summary.pendingCount})` },
                { key: 'Berhasil', label: `Disetujui (${summary.berhasilCount})` },
                { key: 'Ditolak', label: `Ditolak (${summary.ditolakCount})` },
                { key: 'Semua', label: `Semua (${summary.totalAll})` }
              ].map(tab => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStatusFilter(tab.key)}
                  style={{
                    padding: '6px 11px',
                    borderRadius: '8px',
                    border: statusFilter === tab.key ? 'none' : '1px solid #cbd5e1',
                    background: statusFilter === tab.key ? (tab.key === 'Pending' ? '#d97706' : tab.key === 'Ditolak' ? '#dc2626' : '#059669') : '#f8fafc',
                    color: statusFilter === tab.key ? '#ffffff' : '#475569',
                    fontSize: '0.74rem',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="filter-search-input" style={{ minWidth: '210px' }}>
              <Search size={15} color="#94a3b8" />
              <input
                type="text"
                placeholder="Cari santri, NIS, no transaksi, pengirim, bank..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') fetchList(); }}
              />
              {search && (
                <button
                  type="button"
                  onClick={() => { setSearch(''); setTimeout(fetchList, 50); }}
                  style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#94a3b8', display: 'flex' }}
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>

          <div className="table-container-card">
            {loading ? (
              <div style={{ padding: '40px', textAlign: 'center', color: '#64748b' }}>
                <RotateCw size={26} className="animate-spin" style={{ margin: '0 auto 8px' }} />
                <div>Memuat data transfer manual...</div>
              </div>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th className="td-center" style={{ width: '42px' }}>NO</th>
                    <th>TANGGAL &amp; NO. TRX</th>
                    <th>SANTRI &amp; PENGIRIM</th>
                    <th>TAGIHAN YANG DIPILIH</th>
                    <th>REKENING TUJUAN</th>
                    <th style={{ textAlign: 'right' }}>TOTAL TRANSFER</th>
                    <th className="td-center">BUKTI</th>
                    <th className="td-center">STATUS</th>
                    <th className="td-center" style={{ width: '130px' }}>AKSI</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 ? (
                    <tr>
                      <td colSpan="9" style={{ padding: '40px 20px', textAlign: 'center', color: '#64748b' }}>
                        Tidak ada transaksi transfer manual pada filter status "{statusFilter}".
                      </td>
                    </tr>
                  ) : (
                    rows.map((trx, idx) => {
                      const isPending = trx.status_pembayaran === 'Pending';
                      const isApproved = trx.status_pembayaran === 'Berhasil';
                      const isRejected = trx.status_pembayaran === 'Ditolak';

                      return (
                        <tr key={trx.id} style={{ backgroundColor: isPending ? '#fffbeb' : '#ffffff' }}>
                          <td className="td-center" style={{ color: '#64748b', fontWeight: 600 }}>{idx + 1}</td>
                          <td>
                            <div style={{ fontWeight: 700, fontFamily: 'monospace', color: '#0f172a', fontSize: '0.78rem' }}>
                              #{trx.nomor_transaksi}
                            </div>
                            <div style={{ fontSize: '0.7rem', color: '#64748b' }}>{formatTgl(trx.created_at)}</div>
                          </td>
                          <td>
                            <div style={{ fontWeight: 800, color: '#0f172a' }}>{trx.nama_santri}</div>
                            <div style={{ fontSize: '0.7rem', color: '#64748b' }}>
                              NIS: {trx.nis || '-'} • {trx.nama_sekolah || '-'}
                            </div>
                            {trx.nama_pengirim && (
                              <div style={{ fontSize: '0.7rem', color: '#0284c7', fontWeight: 700, marginTop: '2px' }}>
                                Pengirim: {trx.nama_pengirim}
                              </div>
                            )}
                          </td>
                          <td>
                            {(trx.items || []).length === 0 ? (
                              <span style={{ fontSize: '0.74rem', color: '#64748b' }}>{trx.keterangan || '-'}</span>
                            ) : (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                                {trx.items.map((it, i) => (
                                  <div key={i} style={{ fontSize: '0.73rem', color: '#334155' }}>
                                    • <strong>{it.judul_tagihan}</strong> ({it.periode_bulan}) — {formatRp(it.nominal_alokasi)}
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                          <td>
                            <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#0f172a' }}>
                              {trx.rekening_tujuan_label || trx.channel_pembayaran || 'Transfer Bank'}
                            </div>
                            {trx.catatan_wali && (
                              <div style={{ fontSize: '0.69rem', color: '#64748b', fontStyle: 'italic' }}>
                                "{trx.catatan_wali}"
                              </div>
                            )}
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 900, fontSize: '0.88rem', color: '#047857' }}>
                            {formatRp(trx.total_bayar)}
                          </td>
                          <td className="td-center">
                            {trx.bukti_transfer ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedTrx(trx);
                                  setIsRejectBoxOpen(false);
                                }}
                                style={{ background: 'transparent', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '2px', cursor: 'pointer', display: 'inline-flex' }}
                                title="Klik untuk cek foto bukti transfer"
                              >
                                <img
                                  src={trx.bukti_transfer}
                                  alt="Bukti"
                                  style={{ width: '42px', height: '42px', objectFit: 'cover', borderRadius: '6px' }}
                                />
                              </button>
                            ) : (
                              <span style={{ fontSize: '0.7rem', color: '#94a3b8' }}>-</span>
                            )}
                          </td>
                          <td className="td-center">
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                padding: '3px 9px',
                                borderRadius: '12px',
                                fontSize: '0.71rem',
                                fontWeight: 800,
                                backgroundColor: isApproved ? '#dcfce7' : isRejected ? '#fee2e2' : '#fef3c7',
                                color: isApproved ? '#15803d' : isRejected ? '#b91c1c' : '#b45309'
                              }}
                            >
                              {isApproved ? 'Disetujui' : isRejected ? 'Ditolak' : 'Pending'}
                            </span>
                            {isRejected && trx.alasan_penolakan && (
                              <div style={{ fontSize: '0.66rem', color: '#b91c1c', marginTop: '2px' }}>{trx.alasan_penolakan}</div>
                            )}
                          </td>
                          <td className="td-center">
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                              <button
                                type="button"
                                className="btn-action btn-action-view"
                                style={{ backgroundColor: '#0284c7' }}
                                onClick={() => {
                                  setSelectedTrx(trx);
                                  setIsRejectBoxOpen(false);
                                }}
                                title="Cek Bukti & Rincian"
                              >
                                <Eye size={13} />
                              </button>
                              {isPending && (
                                <>
                                  <button
                                    type="button"
                                    className="btn-action"
                                    style={{ backgroundColor: '#10b981' }}
                                    disabled={processingId === trx.id}
                                    onClick={() => handleApprove(trx)}
                                    title="Approve / Setujui Pembayaran"
                                  >
                                    <CheckCircle2 size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    className="btn-action btn-action-delete"
                                    disabled={processingId === trx.id}
                                    onClick={() => {
                                      setSelectedTrx(trx);
                                      setIsRejectBoxOpen(true);
                                    }}
                                    title="Tolak Pembayaran"
                                  >
                                    <XCircle size={13} />
                                  </button>
                                </>
                              )}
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
        </div>
      )}

      {/* =====================================================================
          TAB 2: SETTING METODE & MULTI-REKENING TUJUAN
         ===================================================================== */}
      {mainTab === 'setting' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          {/* Saklar Tampilkan / Sembunyikan Fitur Midtrans */}
          <div
            onClick={() => !togglingMidtrans && handleToggleMidtrans()}
            style={{
              cursor: togglingMidtrans ? 'not-allowed' : 'pointer',
              background: midtransEnabled
                ? 'linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%)'
                : 'linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%)',
              borderRadius: '16px',
              border: midtransEnabled ? '2px solid #34d399' : '1.5px solid #cbd5e1',
              padding: '16px 20px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '14px',
              boxShadow: '0 2px 6px rgba(15, 23, 42, 0.05)'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
              <div
                style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: '12px',
                  background: midtransEnabled ? '#059669' : '#64748b',
                  color: '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}
              >
                <Power size={20} />
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 900, fontSize: '0.94rem', color: '#0f172a' }}>
                    Status Fitur Midtrans (QRIS / Virtual Account)
                  </span>
                  <span
                    style={{
                      fontSize: '0.68rem',
                      fontWeight: 800,
                      padding: '2px 8px',
                      borderRadius: '99px',
                      background: midtransEnabled ? '#059669' : '#e2e8f0',
                      color: midtransEnabled ? '#ffffff' : '#475569'
                    }}
                  >
                    {midtransEnabled ? 'AKTIF / DITAMPILKAN' : 'DISEMBUNYIKAN (HIDDEN)'}
                  </span>
                </div>
                <div style={{ fontSize: '0.75rem', color: '#475569', marginTop: '3px', lineHeight: 1.4 }}>
                  {midtransEnabled
                    ? 'Opsi pembayaran & menu laporan Midtrans saat ini ditampilkan di Admin, Mobile, dan Portal Orang Tua.'
                    : 'Semua menu, tab, dan tombol Midtrans disembunyikan agar pengguna fokus memakai Transfer Bank Manual.'}
                </div>
              </div>
            </div>

            <div
              style={{
                width: '54px',
                height: '30px',
                borderRadius: '99px',
                background: midtransEnabled ? '#059669' : '#94a3b8',
                padding: '3px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: midtransEnabled ? 'flex-end' : 'flex-start',
                transition: 'all 0.2s ease',
                flexShrink: 0
              }}
            >
              <div
                style={{
                  width: '24px',
                  height: '24px',
                  borderRadius: '50%',
                  background: '#ffffff',
                  boxShadow: '0 2px 6px rgba(0,0,0,0.2)'
                }}
              />
            </div>
          </div>

          {/* Card Setting Mode Pembayaran Portal Orang Tua */}
          <div style={{ background: '#ffffff', borderRadius: '14px', border: '1px solid #cbd5e1', padding: '18px 20px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
            <h3 style={{ margin: '0 0 4px', fontSize: '0.96rem', fontWeight: 800, color: '#0f172a' }}>
              Pengaturan Metode Pembayaran Portal Orang Tua
            </h3>
            <p style={{ margin: '0 0 14px', fontSize: '0.76rem', color: '#64748b' }}>
              {midtransEnabled
                ? 'Tentukan cara pembayaran yang tampil di aplikasi Orang Tua / Wali Santri.'
                : 'Mode otomatis memakai Transfer Bank Manual selama fitur Midtrans disembunyikan.'}
            </p>

            <form onSubmit={handleSaveConfig} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px' }}>
                {[
                  {
                    key: 'manual',
                    title: 'Transfer Bank Manual',
                    desc: 'Orang tua pilih tagihan, transfer ke rekening pesantren, lalu upload bukti untuk disetujui admin.'
                  },
                  ...(midtransEnabled ? [
                    {
                      key: 'midtrans',
                      title: 'Midtrans Otomatis (QRIS / VA)',
                      desc: 'Pembayaran otomatis via popup Midtrans Snap dan langsung lunas terverifikasi gateway.'
                    },
                    {
                      key: 'keduanya',
                      title: 'Keduanya (Bebas Pilih)',
                      desc: 'Orang tua dapat memilih sendiri antara Transfer Bank Manual atau QRIS/VA Midtrans.'
                    }
                  ] : [])
                ].map((opt) => {
                  const active = (midtransEnabled ? modePembayaran : 'manual') === opt.key;
                  return (
                    <div
                      key={opt.key}
                      onClick={() => setModePembayaran(opt.key)}
                      style={{
                        padding: '13px 15px',
                        borderRadius: '12px',
                        border: active ? '2px solid #059669' : '1px solid #cbd5e1',
                        background: active ? '#ecfdf5' : '#f8fafc',
                        cursor: 'pointer'
                      }}
                    >
                      <div style={{ fontWeight: 800, fontSize: '0.84rem', color: active ? '#065f46' : '#0f172a', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span>{opt.title}</span>
                        {active && <CheckCircle2 size={16} color="#059669" />}
                      </div>
                      <div style={{ fontSize: '0.73rem', color: '#475569', marginTop: '4px', lineHeight: 1.4 }}>
                        {opt.desc}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#1e293b', marginBottom: '6px' }}>
                  Instruksi Transfer Manual untuk Orang Tua
                </label>
                <textarea
                  rows={2}
                  value={instruksiTransfer}
                  onChange={(e) => setInstruksiTransfer(e.target.value)}
                  placeholder="Contoh: Silakan transfer sesuai nominal tagihan ke salah satu rekening pesantren di bawah, lalu unggah bukti transfer."
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '0.8rem', boxSizing: 'border-box', resize: 'vertical' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button type="submit" className="btn btn-primary" disabled={savingConfig}>
                  <Save size={14} /> {savingConfig ? 'Menyimpan...' : 'Simpan Pengaturan Mode'}
                </button>
              </div>
            </form>
          </div>

          {/* Card Master Bank Resmi */}
          <div className="table-container-card" style={{ padding: '16px 20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 800, color: '#0f172a' }}>
                  Master Bank (Daftar Bank Resmi)
                </h3>
                <p style={{ margin: '2px 0 0', fontSize: '0.75rem', color: '#64748b' }}>
                  Kelola daftar bank yang muncul sebagai pilihan saat menambahkan Rekening Tujuan maupun transaksi Transfer.
                </p>
              </div>
              <button type="button" className="btn btn-outline" onClick={openAddBankModal}>
                <Plus size={14} /> Tambah Bank
              </button>
            </div>

            <table className="data-table">
              <thead>
                <tr>
                  <th className="td-center" style={{ width: '45px' }}>NO</th>
                  <th>NAMA BANK</th>
                  <th>KETERANGAN / NAMA LENGKAP</th>
                  <th className="td-center" style={{ width: '110px' }}>KODE BANK</th>
                  <th className="td-center" style={{ width: '100px' }}>STATUS</th>
                  <th className="td-center" style={{ width: '130px' }}>AKSI</th>
                </tr>
              </thead>
              <tbody>
                {bankList.length === 0 ? (
                  <tr>
                    <td colSpan="6" style={{ padding: '24px', textAlign: 'center', color: '#64748b' }}>
                      Belum ada data Master Bank. Klik "Tambah Bank" untuk menambahkan bank.
                    </td>
                  </tr>
                ) : (
                  bankList.map((b, idx) => {
                    const isAct = Number(b.is_active) === 1;
                    return (
                      <tr key={b.id}>
                        <td className="td-center" style={{ fontWeight: 600, color: '#64748b' }}>{idx + 1}</td>
                        <td>
                          <span style={{ display: 'inline-flex', padding: '3px 9px', borderRadius: '6px', background: '#1e293b', color: '#fff', fontWeight: 800, fontSize: '0.75rem' }}>
                            {b.nama_bank}
                          </span>
                        </td>
                        <td style={{ fontWeight: 600, color: '#334155', fontSize: '0.78rem' }}>{b.singkatan || '-'}</td>
                        <td className="td-center" style={{ fontFamily: 'monospace', fontWeight: 700, color: '#0284c7' }}>
                          {b.kode_bank || '-'}
                        </td>
                        <td className="td-center">
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              padding: '3px 9px',
                              borderRadius: '12px',
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              backgroundColor: isAct ? '#ecfdf5' : '#f1f5f9',
                              color: isAct ? '#047857' : '#64748b',
                              border: isAct ? '1px solid #a7f3d0' : '1px solid #cbd5e1'
                            }}
                          >
                            {isAct ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </td>
                        <td className="td-center">
                          <div style={{ display: 'inline-flex', gap: '5px' }}>
                            <button
                              type="button"
                              className="btn-action"
                              style={{ backgroundColor: isAct ? '#f59e0b' : '#10b981' }}
                              onClick={() => handleToggleBank(b)}
                              title={isAct ? 'Nonaktifkan Bank' : 'Aktifkan Bank'}
                            >
                              <Power size={13} />
                            </button>
                            <button
                              type="button"
                              className="btn-action btn-action-edit"
                              onClick={() => openEditBankModal(b)}
                              title="Edit Bank"
                            >
                              <Edit3 size={13} />
                            </button>
                            <button
                              type="button"
                              className="btn-action btn-action-delete"
                              onClick={() => handleDeleteBank(b)}
                              title="Hapus Bank"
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
          </div>

          {/* Card Multi-Rekening Bank Tujuan */}
          <div className="table-container-card" style={{ padding: '16px 20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 800, color: '#0f172a' }}>
                  Daftar Rekening Bank Tujuan Transfer (Multi-Rekening)
                </h3>
                <p style={{ margin: '2px 0 0', fontSize: '0.75rem', color: '#64748b' }}>
                  Semua rekening berstatus Aktif akan ditampilkan kepada orang tua sebagai pilihan transfer tujuan.
                </p>
              </div>
              <button type="button" className="btn btn-primary" onClick={openAddRekModal}>
                <Plus size={14} /> Tambah Rekening Bank
              </button>
            </div>

            <table className="data-table">
              <thead>
                <tr>
                  <th className="td-center" style={{ width: '45px' }}>NO</th>
                  <th>BANK</th>
                  <th>NOMOR REKENING</th>
                  <th>ATAS NAMA</th>
                  <th>CABANG &amp; KETERANGAN</th>
                  <th className="td-center">STATUS</th>
                  <th className="td-center" style={{ width: '130px' }}>AKSI</th>
                </tr>
              </thead>
              <tbody>
                {rekeningList.length === 0 ? (
                  <tr>
                    <td colSpan="7" style={{ padding: '32px', textAlign: 'center', color: '#64748b' }}>
                      Belum ada rekening bank tujuan. Klik "Tambah Rekening Bank" untuk menambahkan rekening resmi pesantren.
                    </td>
                  </tr>
                ) : (
                  rekeningList.map((rek, idx) => {
                    const isAct = Number(rek.is_active) === 1;
                    return (
                      <tr key={rek.id}>
                        <td className="td-center" style={{ fontWeight: 600, color: '#64748b' }}>{idx + 1}</td>
                        <td>
                          <span style={{ display: 'inline-flex', padding: '3px 9px', borderRadius: '6px', background: '#0f172a', color: '#fff', fontWeight: 800, fontSize: '0.75rem' }}>
                            {rek.nama_bank}
                          </span>
                        </td>
                        <td style={{ fontWeight: 800, fontFamily: 'monospace', fontSize: '0.88rem', color: '#0284c7' }}>
                          {rek.nomor_rekening}
                        </td>
                        <td style={{ fontWeight: 700, color: '#0f172a' }}>{rek.atas_nama}</td>
                        <td style={{ fontSize: '0.76rem', color: '#475569' }}>
                          {rek.cabang || '-'} {rek.keterangan ? `• ${rek.keterangan}` : ''}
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
                              backgroundColor: isAct ? '#ecfdf5' : '#f1f5f9',
                              color: isAct ? '#047857' : '#64748b',
                              border: isAct ? '1px solid #a7f3d0' : '1px solid #cbd5e1'
                            }}
                          >
                            {isAct ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </td>
                        <td className="td-center">
                          <div style={{ display: 'inline-flex', gap: '5px' }}>
                            <button
                              type="button"
                              className="btn-action"
                              style={{ backgroundColor: isAct ? '#f59e0b' : '#10b981' }}
                              onClick={() => handleToggleRekening(rek)}
                              title={isAct ? 'Nonaktifkan Rekening' : 'Aktifkan Rekening'}
                            >
                              <Power size={13} />
                            </button>
                            <button
                              type="button"
                              className="btn-action btn-action-edit"
                              onClick={() => openEditRekModal(rek)}
                              title="Edit Rekening"
                            >
                              <Edit3 size={13} />
                            </button>
                            <button
                              type="button"
                              className="btn-action btn-action-delete"
                              onClick={() => handleDeleteRekening(rek)}
                              title="Hapus Rekening"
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
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL VERIFIKASI & DETAIL BUKTI TRANSFER
         ===================================================================== */}
      {selectedTrx && (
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
          onClick={() => setSelectedTrx(null)}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '22px',
              maxWidth: '680px',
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
                  Verifikasi Bukti Transfer #{selectedTrx.nomor_transaksi}
                </h3>
                <p style={{ margin: '3px 0 0', fontSize: '0.74rem', color: '#94a3b8' }}>
                  {selectedTrx.nama_santri} (NIS: {selectedTrx.nis || '-'}) • {formatTgl(selectedTrx.created_at)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTrx(null)}
                style={{ background: 'rgba(255,255,255,0.15)', border: 'none', color: '#fff', width: '30px', height: '30px', borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ padding: '20px 22px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '16px', background: '#ffffff' }}>
              {/* Ringkasan Nominal vs Tujuan */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
                <div style={{ background: '#ecfdf5', border: '1.5px solid #86efac', borderRadius: '14px', padding: '12px 14px' }}>
                  <div style={{ fontSize: '0.7rem', fontWeight: 800, color: '#047857', textTransform: 'uppercase' }}>
                    Total Nominal Tagihan Dipilih
                  </div>
                  <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#065f46', marginTop: '2px' }}>
                    {formatRp(selectedTrx.total_bayar)}
                  </div>
                </div>

                <div style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '14px', padding: '12px 14px' }}>
                  <div style={{ fontSize: '0.7rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                    Rekening Tujuan &amp; Pengirim
                  </div>
                  <div style={{ fontSize: '0.8rem', fontWeight: 800, color: '#0f172a', marginTop: '3px' }}>
                    {selectedTrx.rekening_tujuan_label || selectedTrx.channel_pembayaran}
                  </div>
                  <div style={{ fontSize: '0.74rem', color: '#0284c7', fontWeight: 700, marginTop: '2px' }}>
                    Pengirim: {selectedTrx.nama_pengirim || '-'}
                  </div>
                  {selectedTrx.catatan_wali && (
                    <div style={{ fontSize: '0.72rem', color: '#475569', marginTop: '2px', fontStyle: 'italic' }}>
                      Catatan: {selectedTrx.catatan_wali}
                    </div>
                  )}
                </div>
              </div>

              {/* Rincian Tagihan Dipilih */}
              <div>
                <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#1e293b', marginBottom: '6px' }}>
                  Rincian Tagihan yang Dibayarkan ({(selectedTrx.items || []).length} item):
                </div>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>TAGIHAN</th>
                      <th className="td-center">PERIODE</th>
                      <th style={{ textAlign: 'right' }}>NOMINAL</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(selectedTrx.items || []).map((it, i) => (
                      <tr key={i}>
                        <td style={{ fontWeight: 700 }}>{it.judul_tagihan}</td>
                        <td className="td-center">{it.periode_bulan}</td>
                        <td style={{ textAlign: 'right', fontWeight: 800, color: '#059669' }}>{formatRp(it.nominal_alokasi)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Foto Bukti Transfer */}
              <div>
                <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#1e293b', marginBottom: '6px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>Foto Bukti Transfer Wali Santri:</span>
                  {selectedTrx.bukti_transfer && (
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() => setZoomImageUrl(selectedTrx.bukti_transfer)}
                      style={{ fontSize: '0.7rem', padding: '3px 8px' }}
                    >
                      <ZoomIn size={13} /> Perbesar Penuh
                    </button>
                  )}
                </div>
                {selectedTrx.bukti_transfer ? (
                  <div style={{ textAlign: 'center', background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '14px', padding: '12px' }}>
                    <img
                      src={selectedTrx.bukti_transfer}
                      alt="Bukti Transfer"
                      onClick={() => setZoomImageUrl(selectedTrx.bukti_transfer)}
                      style={{ maxHeight: '320px', maxWidth: '100%', borderRadius: '10px', cursor: 'pointer', objectFit: 'contain' }}
                    />
                  </div>
                ) : (
                  <div style={{ padding: '20px', textAlign: 'center', background: '#fef2f2', borderRadius: '12px', color: '#b91c1c', fontSize: '0.78rem' }}>
                    Tidak ada foto bukti transfer terlampir.
                  </div>
                )}
              </div>

              {/* Form Alasan Penolakan (Jika Admin Klik Tolak) */}
              {selectedTrx.status_pembayaran === 'Pending' && isRejectBoxOpen && (
                <div style={{ background: '#fef2f2', border: '1.5px solid #fecaca', borderRadius: '14px', padding: '14px' }}>
                  <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 800, color: '#991b1b', marginBottom: '6px' }}>
                    Alasan Penolakan (akan dikirim ke notifikasi Orang Tua):
                  </label>
                  <input
                    type="text"
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #fca5a5', fontSize: '0.8rem', boxSizing: 'border-box', background: '#fff' }}
                  />
                  <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap', marginTop: '8px' }}>
                    {REJECT_PRESETS.map(p => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setRejectReason(p)}
                        style={{
                          background: rejectReason === p ? '#fee2e2' : '#fff',
                          border: '1px solid #fca5a5',
                          color: '#991b1b',
                          padding: '3px 8px',
                          borderRadius: '6px',
                          fontSize: '0.68rem',
                          fontWeight: 600,
                          cursor: 'pointer'
                        }}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '12px' }}>
                    <button type="button" className="btn btn-outline" onClick={() => setIsRejectBoxOpen(false)}>
                      Batal
                    </button>
                    <button
                      type="button"
                      disabled={processingId === selectedTrx.id}
                      onClick={() => handleReject(selectedTrx)}
                      style={{ background: '#dc2626', color: '#fff', border: 'none', padding: '8px 14px', borderRadius: '8px', fontWeight: 800, fontSize: '0.78rem', cursor: 'pointer' }}
                    >
                      {processingId === selectedTrx.id ? 'Memproses...' : 'Konfirmasi Tolak Pembayaran'}
                    </button>
                  </div>
                </div>
              )}

              {selectedTrx.status_pembayaran !== 'Pending' && (
                <div style={{ background: selectedTrx.status_pembayaran === 'Berhasil' ? '#ecfdf5' : '#fef2f2', padding: '12px 14px', borderRadius: '12px', fontSize: '0.78rem', fontWeight: 700, color: selectedTrx.status_pembayaran === 'Berhasil' ? '#065f46' : '#991b1b' }}>
                  Status: {selectedTrx.status_pembayaran}
                  {selectedTrx.kuitansi_nomor ? ` • Kuitansi: ${selectedTrx.kuitansi_nomor}` : ''}
                  {selectedTrx.verified_by ? ` • Diverifikasi oleh: ${selectedTrx.verified_by}` : ''}
                  {selectedTrx.alasan_penolakan ? ` • Alasan: ${selectedTrx.alasan_penolakan}` : ''}
                </div>
              )}
            </div>

            {selectedTrx.status_pembayaran === 'Pending' && !isRejectBoxOpen && (
              <div style={{ padding: '14px 22px', background: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setIsRejectBoxOpen(true)}
                  disabled={processingId === selectedTrx.id}
                  style={{ background: '#fef2f2', color: '#dc2626', border: '1px solid #fecaca', padding: '10px 16px', borderRadius: '10px', fontWeight: 800, fontSize: '0.8rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  <XCircle size={15} /> Tolak Bukti
                </button>
                <button
                  type="button"
                  onClick={() => handleApprove(selectedTrx)}
                  disabled={processingId === selectedTrx.id}
                  style={{ background: 'linear-gradient(135deg, #059669 0%, #047857 100%)', color: '#ffffff', border: 'none', padding: '10px 20px', borderRadius: '10px', fontWeight: 800, fontSize: '0.82rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px', boxShadow: '0 4px 12px rgba(5, 150, 105, 0.35)' }}
                >
                  <CheckCircle2 size={15} /> {processingId === selectedTrx.id ? 'Memproses...' : 'Approve & Lunaskan Tagihan'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL TAMBAH / EDIT REKENING BANK TUJUAN
         ===================================================================== */}
      {isRekModalOpen && (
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
          onClick={() => setIsRekModalOpen(false)}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '20px',
              maxWidth: '520px',
              width: '100%',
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
                  {rekFormMode === 'add' ? 'Tambah Rekening Bank Tujuan' : 'Edit Rekening Bank Tujuan'}
                </h3>
                <p style={{ margin: '3px 0 0', fontSize: '0.72rem', color: '#94a3b8' }}>
                  Tambahkan rekening resmi pesantren untuk pilihan transfer wali santri
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsRekModalOpen(false)}
                style={{ background: 'rgba(255,255,255,0.15)', border: 'none', color: '#fff', width: '30px', height: '30px', borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveRekening} style={{ display: 'flex', flexDirection: 'column' }}>
              <div style={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: '14px', background: '#ffffff' }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                    <label style={{ fontSize: '0.78rem', fontWeight: 800, color: '#1e293b' }}>
                      Pilih Bank (Master Bank) <span style={{ color: '#ef4444' }}>*</span>
                    </label>
                    <button
                      type="button"
                      onClick={openAddBankModal}
                      style={{
                        background: '#eff6ff',
                        border: '1px solid #bfdbfe',
                        color: '#1d4ed8',
                        padding: '3px 8px',
                        borderRadius: '6px',
                        fontSize: '0.68rem',
                        fontWeight: 700,
                        cursor: 'pointer'
                      }}
                    >
                      + Tambah Bank Baru
                    </button>
                  </div>
                  <select
                    required
                    value={rekForm.bank_id || rekForm.nama_bank}
                    onChange={(e) => {
                      const val = e.target.value;
                      const found = bankList.find((b) => String(b.id) === String(val));
                      if (found) {
                        setRekForm({ ...rekForm, bank_id: String(found.id), nama_bank: found.nama_bank });
                      } else {
                        setRekForm({ ...rekForm, bank_id: '', nama_bank: val });
                      }
                    }}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', border: '1.5px solid #cbd5e1', fontSize: '0.82rem', fontWeight: 700, background: '#ffffff', boxSizing: 'border-box' }}
                  >
                    <option value="">-- Pilih Nama Bank --</option>
                    {bankList
                      .filter((b) => Number(b.is_active) === 1 || String(b.id) === String(rekForm.bank_id))
                      .map((b) => (
                        <option key={b.id} value={String(b.id)}>
                          {b.nama_bank}{b.singkatan ? ` — ${b.singkatan}` : ''}{b.kode_bank ? ` (Kode: ${b.kode_bank})` : ''}
                        </option>
                      ))}
                    {!rekForm.bank_id && rekForm.nama_bank && !bankList.some((b) => String(b.nama_bank).toLowerCase() === String(rekForm.nama_bank).toLowerCase()) && (
                      <option value={rekForm.nama_bank}>{rekForm.nama_bank}</option>
                    )}
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#1e293b', marginBottom: '6px' }}>
                    Nomor Rekening <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={rekForm.nomor_rekening}
                    onChange={(e) => setRekForm({ ...rekForm, nomor_rekening: e.target.value })}
                    placeholder="Masukkan nomor rekening resmi"
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', border: '1.5px solid #cbd5e1', fontSize: '0.84rem', fontFamily: 'monospace', fontWeight: 700, boxSizing: 'border-box' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#1e293b', marginBottom: '6px' }}>
                    Atas Nama Pemilik Rekening <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={rekForm.atas_nama}
                    onChange={(e) => setRekForm({ ...rekForm, atas_nama: e.target.value })}
                    placeholder="Contoh: Yayasan Pondok Pesantren Nurul Wafa"
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', border: '1.5px solid #cbd5e1', fontSize: '0.82rem', boxSizing: 'border-box' }}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                      Cabang (Opsional)
                    </label>
                    <input
                      type="text"
                      value={rekForm.cabang}
                      onChange={(e) => setRekForm({ ...rekForm, cabang: e.target.value })}
                      placeholder="Misal: KCP Tasikmalaya"
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.8rem', boxSizing: 'border-box' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                      Keterangan (Opsional)
                    </label>
                    <input
                      type="text"
                      value={rekForm.keterangan}
                      onChange={(e) => setRekForm({ ...rekForm, keterangan: e.target.value })}
                      placeholder="Misal: Khusus Biaya Makan"
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.8rem', boxSizing: 'border-box' }}
                    />
                  </div>
                </div>

                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.78rem', fontWeight: 700, color: '#334155', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={rekForm.is_active}
                    onChange={(e) => setRekForm({ ...rekForm, is_active: e.target.checked })}
                  />
                  <span>Tampilkan rekening ini ke Orang Tua / Wali Santri (Aktif)</span>
                </label>
              </div>

              <div style={{ padding: '14px 22px', background: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button type="button" className="btn btn-outline" onClick={() => setIsRekModalOpen(false)} disabled={savingRek}>
                  Batal
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingRek}>
                  <Save size={14} /> {savingRek ? 'Menyimpan...' : 'Simpan Rekening'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL TAMBAH / EDIT MASTER BANK
         ===================================================================== */}
      {isBankModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 999999,
            background: 'rgba(15, 23, 42, 0.78)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px'
          }}
          onClick={() => setIsBankModalOpen(false)}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '20px',
              maxWidth: '460px',
              width: '100%',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 25px 50px -12px rgba(15, 23, 42, 0.45)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: '16px 20px', background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)', color: '#ffffff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 800, color: '#ffffff' }}>
                  {bankFormMode === 'add' ? 'Tambah Bank Baru' : 'Edit Data Bank'}
                </h3>
                <p style={{ margin: '2px 0 0', fontSize: '0.7rem', color: '#94a3b8' }}>
                  Master daftar bank resmi pesantren
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsBankModalOpen(false)}
                style={{ background: 'rgba(255,255,255,0.15)', border: 'none', color: '#fff', width: '30px', height: '30px', borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveBank} style={{ display: 'flex', flexDirection: 'column' }}>
              <div style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: '12px', background: '#ffffff' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 800, color: '#1e293b', marginBottom: '5px' }}>
                    Nama Singkat Bank <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={bankForm.nama_bank}
                    onChange={(e) => setBankForm({ ...bankForm, nama_bank: e.target.value })}
                    placeholder="Contoh: BSI / Bank Muamalat / SeaBank"
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', border: '1.5px solid #cbd5e1', fontSize: '0.82rem', fontWeight: 700, boxSizing: 'border-box' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 800, color: '#1e293b', marginBottom: '5px' }}>
                    Nama Lengkap / Keterangan Bank
                  </label>
                  <input
                    type="text"
                    value={bankForm.singkatan}
                    onChange={(e) => setBankForm({ ...bankForm, singkatan: e.target.value })}
                    placeholder="Contoh: Bank Syariah Indonesia"
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '0.8rem', boxSizing: 'border-box' }}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                      Kode Transfer Bank
                    </label>
                    <input
                      type="text"
                      value={bankForm.kode_bank}
                      onChange={(e) => setBankForm({ ...bankForm, kode_bank: e.target.value })}
                      placeholder="Contoh: 451"
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.8rem', fontFamily: 'monospace', boxSizing: 'border-box' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                      Urutan Tampil
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={bankForm.urutan}
                      onChange={(e) => setBankForm({ ...bankForm, urutan: e.target.value })}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.8rem', boxSizing: 'border-box' }}
                    />
                  </div>
                </div>

                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.76rem', fontWeight: 700, color: '#334155', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={bankForm.is_active}
                    onChange={(e) => setBankForm({ ...bankForm, is_active: e.target.checked })}
                  />
                  <span>Status Bank Aktif</span>
                </label>
              </div>

              <div style={{ padding: '12px 20px', background: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button type="button" className="btn btn-outline" onClick={() => setIsBankModalOpen(false)} disabled={savingBank}>
                  Batal
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingBank}>
                  <Save size={14} /> {savingBank ? 'Menyimpan...' : 'Simpan Bank'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* LIGHTBOX ZOOM BUKTI TRANSFER */}
      {zoomImageUrl && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 999999,
            background: 'rgba(15, 23, 42, 0.9)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px'
          }}
          onClick={() => setZoomImageUrl('')}
        >
          <div style={{ position: 'relative', maxWidth: '92vw', maxHeight: '90vh' }} onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setZoomImageUrl('')}
              style={{ position: 'absolute', top: '-12px', right: '-12px', width: '34px', height: '34px', borderRadius: '50%', background: '#ef4444', color: '#fff', border: '2px solid #fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              <X size={18} />
            </button>
            <img
              src={zoomImageUrl}
              alt="Bukti Transfer Penuh"
              style={{ maxWidth: '100%', maxHeight: '86vh', borderRadius: '14px', boxShadow: '0 20px 50px rgba(0,0,0,0.5)' }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
