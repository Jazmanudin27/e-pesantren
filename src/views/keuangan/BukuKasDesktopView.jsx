import React, { useState, useEffect, useCallback, useMemo } from 'react';
import axios from 'axios';
import {
  Wallet,
  Building2,
  ArrowRightLeft,
  TrendingDown,
  TrendingUp,
  Plus,
  Edit3,
  Trash2,
  Eye,
  X,
  Save,
  Search,
  RotateCw,
  FileText,
  Layers,
  DollarSign,
  CheckCircle2,
  Calendar
} from 'lucide-react';
import { toastSuccess, showError, showConfirm } from '../../utils/alert.util';
import { useMidtransEnabled } from '../../utils/paymentConfig.util';
import LaporanBukuKasTable, { getMutasiNominalForKantong } from './components/LaporanBukuKasTable';

const DEFAULT_KATEGORI_PENGELUARAN = [
  'Konsumsi & Dapur Pesantren',
  'Listrik, Air & Internet',
  'Honor / Bisyoroh Pengajar & Staf',
  'ATK & Perlengkapan Pendidikan',
  'Pemeliharaan & Kebersihan Asrama',
  'Kesehatan Santri (Poskestren)',
  'Kegiatan & Acara Santri',
  'Setor Tunai ke Bank',
  'Operasional Lainnya'
];

const DEFAULT_KATEGORI_PEMASUKAN = [
  'Donasi / Hibah Operasional',
  'Unit Usaha / Koperasi Pesantren',
  'Tarik Tunai dari Bank',
  'Pemasukan Administrasi Lainnya'
];

const STORAGE_KEY_KAT_KELUAR = 'epesantren_buku_kas_kat_keluar_v1';
const STORAGE_KEY_KAT_MASUK = 'epesantren_buku_kas_kat_masuk_v1';

const loadSavedCategories = (key, defaults) => {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch (_) {}
  return defaults;
};

const formatRp = (val) => {
  const n = Math.round(Number(val) || 0);
  const absStr = Math.abs(n).toLocaleString('id-ID');
  return `${n < 0 ? '- ' : ''}Rp ${absStr}`;
};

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

const toDateYmd = (val) => {
  if (!val) return '';
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}/.test(val)) return val.slice(0, 10);
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
};

const formatDateId = (val) => {
  if (!val) return '-';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
};

const getDefaultAdminName = () => {
  try {
    const sess = JSON.parse(localStorage.getItem('desktop_session') || sessionStorage.getItem('desktop_session') || '{}');
    return sess?.nama || sess?.username || 'Bendahara';
  } catch {
    return 'Bendahara';
  }
};

export default function BukuKasDesktopView() {
  const midtransEnabled = useMidtransEnabled();
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('semua'); // 'semua' | 'tunai' | 'bank' | 'midtrans' | 'laporan'
  const [selectedBankFilter, setSelectedBankFilter] = useState('semua');
  const [rekeningBankList, setRekeningBankList] = useState([]);
  const [search, setSearch] = useState('');
  const [tanggalDari, setTanggalDari] = useState('');
  const [tanggalSampai, setTanggalSampai] = useState('');
  const [filterArah, setFilterArah] = useState('semua'); // 'semua' | 'masuk' | 'keluar'

  const [kantong, setKantong] = useState({
    saldo_kas_tunai: 0,
    saldo_rekening_bank: 0,
    saldo_rekening_bank_umum: 0,
    rekening_bank_list: [],
    saldo_mengendap_midtrans: 0,
    jumlah_trx_mengendap_midtrans: 0,
    saldo_siap_pakai: 0,
    dana_operasional_pesantren: 0,
    dana_titipan_tabungan: 0,
    dana_infak_donasi: 0,
    total_pengeluaran: 0
  });
  const [bukuKas, setBukuKas] = useState([]);

  const [kategoriPengeluaranList, setKategoriPengeluaranList] = useState(() =>
    loadSavedCategories(STORAGE_KEY_KAT_KELUAR, DEFAULT_KATEGORI_PENGELUARAN)
  );
  const [kategoriPemasukanList, setKategoriPemasukanList] = useState(() =>
    loadSavedCategories(STORAGE_KEY_KAT_MASUK, DEFAULT_KATEGORI_PEMASUKAN)
  );
  const [customKatInput, setCustomKatInput] = useState('');

  // Modal Form Buku Kas (Add & Edit)
  const [formModal, setFormModal] = useState({
    isOpen: false,
    mode: 'add',
    editId: null,
    jenis_transaksi: 'Pengeluaran',
    kategori: DEFAULT_KATEGORI_PENGELUARAN[0],
    kantong_sumber: 'Kas Tunai',
    kantong_tujuan: 'Rekening Bank',
    rekening_bank_id: '',
    nominal: '',
    biaya_admin: '',
    keterangan: '',
    tanggal: new Date().toISOString().slice(0, 10),
    penanggung_jawab: getDefaultAdminName()
  });
  const [submitting, setSubmitting] = useState(false);

  // Modal Edit Transaksi Tunai Santri
  const [trxTunaiModal, setTrxTunaiModal] = useState({
    isOpen: false,
    transaksiId: null,
    kodeMutasi: '',
    namaSantri: '',
    tanggal: new Date().toISOString().slice(0, 10),
    items: []
  });
  const [savingTrxTunai, setSavingTrxTunai] = useState(false);

  // Modal Detail Mutasi
  const [detailItem, setDetailItem] = useState(null);

  useEffect(() => {
    if (!midtransEnabled && activeTab === 'midtrans') {
      setActiveTab('semua');
    }
  }, [midtransEnabled, activeTab]);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      const [res, resKasMasuk] = await Promise.all([
        axios.get('/api/keuangan/admin/buku-kas?limit=5000'),
        axios.get('/api/keuangan/admin/kas-masuk-sah?limit=5000').catch(() => null)
      ]);

      if (res.data?.success && res.data.data) {
        const d = res.data.data;
        if (d.kantong) setKantong(d.kantong);
        setRekeningBankList(
          Array.isArray(d.rekeningBankList)
            ? d.rekeningBankList
            : Array.isArray(d.kantong?.rekening_bank_list)
              ? d.kantong.rekening_bank_list
              : []
        );

        const baseBukuKas = Array.isArray(d.bukuKas) ? d.bukuKas : [];
        const existingIds = new Set(baseBukuKas.map((b) => String(b.id)));
        const rawTrx = resKasMasuk?.data?.data?.transaksi || resKasMasuk?.data?.data?.transaksiTerakhir || [];

        const extraTrx = [];
        for (const r of rawTrx) {
          const idKey = `trx-${r.id}`;
          if (!existingIds.has(idKey)) {
            existingIds.add(idKey);
            const metode = String(r.metode_pembayaran || '').toLowerCase();
            const channel = String(r.channel_pembayaran || '').toLowerCase();
            const isMid = Boolean(r.snap_token) || metode.includes('qris') || metode.includes('virtual') || channel.includes('midtrans');
            const isTf = !isMid && (metode.includes('transfer') || channel.includes('transfer'));
            const stDana = r.status_dana || (isMid ? 'Mengendap di Midtrans' : isTf ? 'Di Rekening Bank' : 'Di Kas Tunai');
            const isMidCair = isMid && stDana === 'Di Rekening Bank';
            const kantongTuj = isMid && !isMidCair ? 'Midtrans' : isTf || isMidCair ? 'Rekening Bank' : 'Kas Tunai';

            extraTrx.push({
              id: idKey,
              transaksi_pembayaran_id: r.id,
              santri_id: r.santri_id,
              nama_santri: r.nama_santri || 'Santri',
              kode_mutasi: r.kuitansi_nomor || r.nomor_transaksi || `TRX-${r.id}`,
              tanggal: r.tanggal_bayar || r.created_at,
              jenis_transaksi: isMid
                ? isMidCair ? 'Pembayaran Midtrans (Sudah Cair)' : 'Pembayaran Midtrans (Mengendap)'
                : isTf ? 'Kas Masuk Tagihan (Transfer)' : 'Kas Masuk Tagihan (Tunai)',
              kategori: 'Pembayaran Santri',
              kantong_sumber: isMid ? 'Midtrans' : null,
              kantong_tujuan: kantongTuj,
              rekening_bank_id: isTf && r.rekening_tujuan_id ? Number(r.rekening_tujuan_id) : null,
              rekening_bank_label:
                isTf && r.rekening_tujuan_label ? String(r.rekening_tujuan_label).split(' (')[0] : null,
              nominal: Number(r.nominal_pokok || r.total_bayar || 0),
              biaya_admin: 0,
              keterangan: `${r.nama_santri || 'Santri'} — ${r.rincian_item || 'Pembayaran Tagihan'}`,
              penanggung_jawab: 'Kasir',
              is_pembayaran_santri: true,
              status_dana: stDana,
              metode_pembayaran: r.metode_pembayaran,
              detail_items: Array.isArray(r.detail_items) ? r.detail_items : []
            });
          }
        }

        const merged = [...baseBukuKas, ...extraTrx].sort(
          (a, b) => new Date(b.tanggal || 0) - new Date(a.tanggal || 0)
        );
        setBukuKas(merged);
      }
    } catch (err) {
      showError('Gagal Memuat Buku Kas', err.response?.data?.message || err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const getDefaultBankId = () => {
    if (activeTab === 'bank' && selectedBankFilter !== 'semua' && selectedBankFilter !== 'umum') {
      return String(selectedBankFilter);
    }
    const firstActive = (rekeningBankList || []).find((b) => b.is_active) || (rekeningBankList || [])[0];
    return firstActive ? String(firstActive.id) : '';
  };

  const formatKantongDisplay = (item) => {
    const bankLabel = item?.rekening_bank_label || 'Rekening Bank';
    const s = item?.kantong_sumber === 'Rekening Bank' ? bankLabel : item?.kantong_sumber;
    const t = item?.kantong_tujuan === 'Rekening Bank' ? bankLabel : item?.kantong_tujuan;
    if (s && t) return `${s} → ${t}`;
    return t || s || '-';
  };

  const openAddModal = (jenis = 'Pengeluaran') => {
    const defBankId = getDefaultBankId();
    let defaultKat = DEFAULT_KATEGORI_PENGELUARAN[0];
    let sumber = 'Kas Tunai';
    let tujuan = 'Rekening Bank';
    let rekId = '';

    if (jenis === 'Pemasukan Lain') {
      defaultKat = kategoriPemasukanList[0] || 'Donasi / Hibah Operasional';
      sumber = 'Kas Tunai';
      tujuan = activeTab === 'bank' ? 'Rekening Bank' : 'Kas Tunai';
      rekId = activeTab === 'bank' ? defBankId : '';
    } else if (jenis === 'Setor Tunai ke Bank') {
      defaultKat = 'Setoran Bank';
      sumber = 'Kas Tunai';
      tujuan = 'Rekening Bank';
      rekId = defBankId;
    } else if (jenis === 'Tarik Tunai dari Bank') {
      defaultKat = 'Tarik Tunai Bank';
      sumber = 'Rekening Bank';
      tujuan = 'Kas Tunai';
      rekId = defBankId;
    } else {
      defaultKat = kategoriPengeluaranList[0] || DEFAULT_KATEGORI_PENGELUARAN[0];
      sumber = activeTab === 'bank' ? 'Rekening Bank' : 'Kas Tunai';
      rekId = activeTab === 'bank' ? defBankId : '';
    }

    setCustomKatInput('');
    setFormModal({
      isOpen: true,
      mode: 'add',
      editId: null,
      jenis_transaksi: jenis,
      kategori: defaultKat,
      kantong_sumber: sumber,
      kantong_tujuan: tujuan,
      rekening_bank_id: rekId,
      nominal: '',
      biaya_admin: '',
      keterangan: '',
      tanggal: new Date().toISOString().slice(0, 10),
      penanggung_jawab: getDefaultAdminName()
    });
  };

  const openEditModal = (item) => {
    setCustomKatInput('');
    setFormModal({
      isOpen: true,
      mode: 'edit',
      editId: item.id,
      jenis_transaksi: item.jenis_transaksi || 'Pengeluaran',
      kategori: item.kategori || 'Operasional',
      kantong_sumber: item.kantong_sumber || 'Kas Tunai',
      kantong_tujuan: item.kantong_tujuan || 'Rekening Bank',
      rekening_bank_id: item.rekening_bank_id ? String(item.rekening_bank_id) : '',
      nominal: formatNumberInput(Math.round(Number(item.nominal || 0))),
      biaya_admin: Number(item.biaya_admin || 0) > 0 ? formatNumberInput(Math.round(Number(item.biaya_admin))) : '',
      keterangan: item.keterangan || '',
      tanggal: toDateYmd(item.tanggal) || new Date().toISOString().slice(0, 10),
      penanggung_jawab: item.penanggung_jawab || getDefaultAdminName()
    });
  };

  const handleAddCustomCategory = () => {
    const clean = customKatInput.trim();
    if (!clean) return;
    if (formModal.jenis_transaksi === 'Pengeluaran') {
      if (!kategoriPengeluaranList.includes(clean)) {
        const next = [...kategoriPengeluaranList, clean];
        setKategoriPengeluaranList(next);
        try { localStorage.setItem(STORAGE_KEY_KAT_KELUAR, JSON.stringify(next)); } catch (_) {}
      }
      setFormModal(prev => ({ ...prev, kategori: clean }));
    } else if (formModal.jenis_transaksi === 'Pemasukan Lain') {
      if (!kategoriPemasukanList.includes(clean)) {
        const next = [...kategoriPemasukanList, clean];
        setKategoriPemasukanList(next);
        try { localStorage.setItem(STORAGE_KEY_KAT_MASUK, JSON.stringify(next)); } catch (_) {}
      }
      setFormModal(prev => ({ ...prev, kategori: clean }));
    }
    setCustomKatInput('');
  };

  const handleSubmitForm = async (e) => {
    e.preventDefault();
    const nom = parseNumberInput(formModal.nominal);
    const adm = parseNumberInput(formModal.biaya_admin);
    if (nom <= 0) {
      showError('Nominal Tidak Valid', 'Masukkan nominal transaksi lebih dari Rp 0.');
      return;
    }
    if (!formModal.keterangan.trim()) {
      showError('Keterangan Wajib', 'Isi keterangan transaksi terlebih dahulu.');
      return;
    }

    let finalJenis = formModal.jenis_transaksi;
    let finalKat = formModal.kategori;
    if (finalJenis === 'Pengeluaran' && (finalKat === 'Setor Tunai ke Bank' || finalKat === 'Setoran Bank')) {
      finalJenis = 'Setor Tunai ke Bank';
    } else if (finalJenis === 'Pemasukan Lain' && (finalKat === 'Tarik Tunai dari Bank' || finalKat === 'Tarik Tunai Bank')) {
      finalJenis = 'Tarik Tunai dari Bank';
    }

    const finalSumber =
      finalJenis === 'Setor Tunai ke Bank'
        ? 'Kas Tunai'
        : finalJenis === 'Tarik Tunai dari Bank'
          ? 'Rekening Bank'
          : formModal.kantong_sumber;
    const finalTujuan =
      finalJenis === 'Setor Tunai ke Bank'
        ? 'Rekening Bank'
        : finalJenis === 'Tarik Tunai dari Bank'
          ? 'Kas Tunai'
          : formModal.kantong_tujuan;
    const usesBank = finalSumber === 'Rekening Bank' || finalTujuan === 'Rekening Bank';
    const selectedBankObj = usesBank && formModal.rekening_bank_id
      ? (rekeningBankList || []).find((b) => String(b.id) === String(formModal.rekening_bank_id))
      : null;

    // Cek saldo mencukupi (hanya pada mode add)
    if (formModal.mode === 'add') {
      const bankSaldoAvail = selectedBankObj ? Number(selectedBankObj.saldo || 0) : Number(kantong.saldo_rekening_bank || 0);
      const bankLabelAvail = selectedBankObj ? selectedBankObj.label : 'Rekening Bank';
      if (finalJenis === 'Pengeluaran') {
        const isTunai = finalSumber === 'Kas Tunai';
        const saldoAvail = isTunai ? Number(kantong.saldo_kas_tunai || 0) : bankSaldoAvail;
        if (nom + adm > saldoAvail) {
          showError('Saldo Tidak Mencukupi', `Saldo ${isTunai ? 'Kas Tunai' : bankLabelAvail} tersedia: ${formatRp(saldoAvail)}.`);
          return;
        }
      } else if (finalJenis === 'Setor Tunai ke Bank' && nom + adm > Number(kantong.saldo_kas_tunai || 0)) {
        showError('Saldo Kas Tunai Kurang', `Saldo Kas Tunai saat ini: ${formatRp(kantong.saldo_kas_tunai)}.`);
        return;
      } else if (finalJenis === 'Tarik Tunai dari Bank' && nom + adm > bankSaldoAvail) {
        showError('Saldo Rekening Bank Kurang', `Saldo ${bankLabelAvail} saat ini: ${formatRp(bankSaldoAvail)}.`);
        return;
      }
    }

    const payload = {
      jenis_transaksi: finalJenis,
      kategori: finalKat,
      kantong_sumber: finalSumber,
      kantong_tujuan: finalTujuan,
      rekening_bank_id: usesBank && formModal.rekening_bank_id ? Number(formModal.rekening_bank_id) : null,
      nominal: nom,
      biaya_admin: adm,
      keterangan: formModal.keterangan.trim(),
      tanggal: formModal.tanggal,
      penanggung_jawab: formModal.penanggung_jawab.trim() || 'Bendahara'
    };

    try {
      setSubmitting(true);
      const res = formModal.mode === 'add'
        ? await axios.post('/api/keuangan/admin/buku-kas', payload)
        : await axios.put(`/api/keuangan/admin/buku-kas/${formModal.editId}`, payload);

      if (res.data?.success) {
        toastSuccess(formModal.mode === 'add' ? 'Catatan Buku Kas ditambahkan!' : 'Catatan Buku Kas diperbarui!');
        setFormModal(prev => ({ ...prev, isOpen: false }));
        fetchData();
      } else {
        showError('Gagal', res.data?.message || 'Gagal menyimpan catatan buku kas');
      }
    } catch (err) {
      showError('Gagal Menyimpan', err.response?.data?.message || err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteBukuKas = async (item) => {
    const ok = await showConfirm(
      'Hapus Catatan Buku Kas?',
      `Yakin hapus catatan "${item.keterangan}" sebesar ${formatRp(item.nominal)}? Saldo kantong akan otomatis dikembalikan.`
    );
    if (!ok) return;
    try {
      const res = await axios.delete(`/api/keuangan/admin/buku-kas/${item.id}`);
      if (res.data?.success) {
        toastSuccess('Catatan Buku Kas dihapus!');
        fetchData();
      }
    } catch (err) {
      showError('Gagal Menghapus', err.response?.data?.message || err.message);
    }
  };

  const openEditTrxTunaiModal = (item) => {
    const items = (item.detail_items || []).map(d => ({
      tagihan_id: d.tagihan_id,
      label: d.label || 'Tagihan Santri',
      nominal: formatNumberInput(Math.round(Number(d.nominal || 0)))
    }));
    if (items.length === 0) {
      showError('Tidak Dapat Diedit', 'Rincian item tagihan tidak ditemukan untuk transaksi ini.');
      return;
    }
    setTrxTunaiModal({
      isOpen: true,
      transaksiId: item.transaksi_pembayaran_id,
      kodeMutasi: item.kode_mutasi || '',
      namaSantri: item.nama_santri || 'Santri',
      tanggal: toDateYmd(item.tanggal) || new Date().toISOString().slice(0, 10),
      items
    });
  };

  const handleSaveTrxTunai = async (e) => {
    e.preventDefault();
    const mappedItems = trxTunaiModal.items.map(it => ({
      tagihan_id: it.tagihan_id,
      nominal: parseNumberInput(it.nominal)
    })).filter(it => it.nominal > 0);

    if (mappedItems.length === 0) {
      showError('Nominal Kosong', 'Minimal satu item tagihan harus memiliki nominal > Rp 0.');
      return;
    }

    try {
      setSavingTrxTunai(true);
      const res = await axios.put(`/api/keuangan/admin/transaksi-tunai/${trxTunaiModal.transaksiId}`, {
        tanggal: trxTunaiModal.tanggal,
        items: mappedItems
      });
      if (res.data?.success) {
        toastSuccess('Transaksi tunai diperbarui!');
        setTrxTunaiModal(prev => ({ ...prev, isOpen: false }));
        fetchData();
      }
    } catch (err) {
      showError('Gagal Memperbarui Transaksi', err.response?.data?.message || err.message);
    } finally {
      setSavingTrxTunai(false);
    }
  };

  const handleBatalTrxTunai = async (item) => {
    const ok = await showConfirm(
      'Batalkan Transaksi Pembayaran Tunai?',
      `Transaksi ${item.kode_mutasi} (${item.nama_santri}) sebesar ${formatRp(item.nominal)} akan dibatalkan & tagihan santri dikembalikan menjadi belum lunas.`
    );
    if (!ok) return;
    try {
      const res = await axios.delete(`/api/keuangan/admin/transaksi-tunai/${item.transaksi_pembayaran_id}`);
      if (res.data?.success) {
        toastSuccess('Transaksi tunai dibatalkan!');
        fetchData();
      }
    } catch (err) {
      showError('Gagal Membatalkan', err.response?.data?.message || err.message);
    }
  };

  // Filtered table rows for Mutasi tabs
  const filteredRows = useMemo(() => {
    const mode = activeTab === 'laporan' ? 'semua' : activeTab;
    const q = search.trim().toLowerCase();

    return (bukuKas || []).filter((item) => {
      const ymd = toDateYmd(item.tanggal);
      if (tanggalDari && ymd && ymd < tanggalDari) return false;
      if (tanggalSampai && ymd && ymd > tanggalSampai) return false;

      if (!midtransEnabled && (item.kantong_sumber === 'Midtrans' || item.kantong_tujuan === 'Midtrans')) {
        return false;
      }

      if (mode === 'tunai') {
        if (item.kantong_sumber !== 'Kas Tunai' && item.kantong_tujuan !== 'Kas Tunai') return false;
      } else if (mode === 'bank') {
        if (item.kantong_sumber !== 'Rekening Bank' && item.kantong_tujuan !== 'Rekening Bank') return false;
        if (selectedBankFilter === 'umum') {
          if (item.rekening_bank_id) return false;
        } else if (selectedBankFilter !== 'semua') {
          if (String(item.rekening_bank_id || '') !== String(selectedBankFilter)) return false;
        }
      } else if (mode === 'midtrans') {
        if (item.kantong_sumber !== 'Midtrans' && item.kantong_tujuan !== 'Midtrans') return false;
      }

      const delta = getMutasiNominalForKantong(item, mode);
      if (filterArah === 'masuk' && !(delta && delta.penerimaan > 0)) return false;
      if (filterArah === 'keluar' && !(delta && delta.pengeluaran > 0)) return false;

      if (q) {
        const match =
          String(item.kode_mutasi || '').toLowerCase().includes(q) ||
          String(item.keterangan || '').toLowerCase().includes(q) ||
          String(item.kategori || '').toLowerCase().includes(q) ||
          String(item.nama_santri || '').toLowerCase().includes(q) ||
          String(item.penanggung_jawab || '').toLowerCase().includes(q) ||
          String(item.rekening_bank_label || '').toLowerCase().includes(q);
        if (!match) return false;
      }

      return true;
    });
  }, [bukuKas, activeTab, selectedBankFilter, search, tanggalDari, tanggalSampai, filterArah, midtransEnabled]);

  const canEditOrDeleteRow = (item) => {
    const isOtomatisMidtrans =
      item.jenis_transaksi === 'Pencairan Midtrans ke Bank' ||
      item.kantong_sumber === 'Midtrans' ||
      item.kantong_tujuan === 'Midtrans';
    if (isOtomatisMidtrans) return false;
    if (item.is_tabungan_santri || item.is_infak_donasi) return false;
    if (item.is_pembayaran_santri) {
      return item.kantong_tujuan === 'Kas Tunai' && item.transaksi_pembayaran_id && Array.isArray(item.detail_items) && item.detail_items.length > 0;
    }
    return typeof item.id === 'number' || /^\d+$/.test(String(item.id));
  };

  return (
    <div>
      {/* 1. PAGE HEADER STRIP + ACTION BUTTONS (SEPERTI DATA MASTER KEUANGAN) */}
      <div className="page-title-strip">
        <div className="page-title-left">
          <Wallet size={22} className="page-title-icon" style={{ color: '#059669' }} />
          <div>
            <h2>Buku Kas &amp; Kantong Saldo</h2>
            <p>
              {midtransEnabled ? 'Kas Tunai • Rekening Bank • Midtrans' : 'Kas Tunai • Rekening Bank'} — Pantau saldo per kantong, catat pengeluaran, pemasukan lain, dan mutasi kas
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-outline" onClick={fetchData} disabled={loading}>
            <RotateCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => openAddModal('Setor Tunai ke Bank')}
            style={{ background: '#eff6ff', color: '#1d4ed8', borderColor: '#bfdbfe', fontWeight: 700 }}
          >
            <ArrowRightLeft size={14} /> Setor / Tarik Bank
          </button>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => openAddModal('Pengeluaran')}
            style={{ background: '#fef2f2', color: '#dc2626', borderColor: '#fecaca', fontWeight: 700 }}
          >
            <TrendingDown size={14} /> Catat Pengeluaran
          </button>
          <button type="button" className="btn btn-primary" onClick={() => openAddModal('Pemasukan Lain')}>
            <Plus size={14} /> Catat Pemasukan Lain
          </button>
        </div>
      </div>

      {/* 2. TOP 4 COLORED STATS CARDS */}
      <div className="top-stats-grid">
        <div className="stat-card-colored stat-card-blue">
          <div>
            <div className="stat-colored-title">SALDO KAS TUNAI (CASH)</div>
            <div className="stat-colored-number" style={{ fontSize: '1.15rem' }}>{formatRp(kantong.saldo_kas_tunai)}</div>
          </div>
          <div className="stat-colored-icon-box">
            <Wallet size={22} />
          </div>
        </div>

        <div className="stat-card-colored stat-card-green">
          <div>
            <div className="stat-colored-title">SALDO REKENING BANK</div>
            <div className="stat-colored-number" style={{ fontSize: '1.15rem' }}>{formatRp(kantong.saldo_rekening_bank)}</div>
          </div>
          <div className="stat-colored-icon-box">
            <Building2 size={22} />
          </div>
        </div>

        <div className="stat-card-colored stat-card-amber">
          <div>
            <div className="stat-colored-title">TOTAL SALDO SIAP PAKAI</div>
            <div className="stat-colored-number" style={{ fontSize: '1.15rem' }}>{formatRp(kantong.saldo_siap_pakai)}</div>
          </div>
          <div className="stat-colored-icon-box">
            <DollarSign size={22} />
          </div>
        </div>

        <div className="stat-card-colored stat-card-purple">
          <div>
            <div className="stat-colored-title">DANA OPERASIONAL PESANTREN</div>
            <div className="stat-colored-number" style={{ fontSize: '1.15rem' }}>{formatRp(kantong.dana_operasional_pesantren)}</div>
          </div>
          <div className="stat-colored-icon-box">
            <Layers size={22} />
          </div>
        </div>
      </div>

      {/* Compact Fund Breakdown Pill Strip */}
      <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginBottom: '10px', fontSize: '0.75rem', background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '7px 12px', color: '#334155' }}>
        <span>Titipan Tabungan Santri: <strong style={{ color: '#0d9488' }}>{formatRp(kantong.dana_titipan_tabungan)}</strong></span>
        <span>•</span>
        <span>Dana Infak &amp; Donasi: <strong style={{ color: '#db2777' }}>{formatRp(kantong.dana_infak_donasi)}</strong></span>
        <span>•</span>
        <span>Total Pengeluaran Tercatat: <strong style={{ color: '#dc2626' }}>{formatRp(kantong.total_pengeluaran)}</strong></span>
        {midtransEnabled && Number(kantong.saldo_mengendap_midtrans || 0) > 0 && (
          <>
            <span>•</span>
            <span>Mengendap di Midtrans: <strong style={{ color: '#d97706' }}>{formatRp(kantong.saldo_mengendap_midtrans)}</strong></span>
          </>
        )}
      </div>

      {/* Kantong Rekening per Bank */}
      {(rekeningBankList.length > 0 || Math.abs(Number(kantong.saldo_rekening_bank_umum || 0)) > 0) && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            flexWrap: 'wrap',
            marginBottom: '10px',
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: '10px',
            padding: '7px 10px'
          }}
        >
          <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#475569', display: 'inline-flex', alignItems: 'center', gap: '5px', marginRight: '2px' }}>
            <Building2 size={13} color="#059669" /> Kantong Bank:
          </span>
          {rekeningBankList.map((b) => {
            const isSelected = activeTab === 'bank' && String(selectedBankFilter) === String(b.id);
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => {
                  setActiveTab('bank');
                  setSelectedBankFilter(String(b.id));
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '4px 10px',
                  borderRadius: '999px',
                  border: isSelected ? '1px solid #059669' : '1px solid #cbd5e1',
                  background: isSelected ? '#ecfdf5' : '#ffffff',
                  color: '#0f172a',
                  fontSize: '0.73rem',
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
                title={`${b.nama_bank} • ${b.nomor_rekening} (a.n. ${b.atas_nama})`}
              >
                <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: b.saldo >= 0 ? '#10b981' : '#ef4444' }} />
                <span>{b.nama_bank} ({b.nomor_rekening})</span>
                <span style={{ color: b.saldo >= 0 ? '#047857' : '#dc2626', fontWeight: 900 }}>
                  {formatRp(b.saldo)}
                </span>
              </button>
            );
          })}
          {Math.abs(Number(kantong.saldo_rekening_bank_umum || 0)) > 0 && (
            <button
              type="button"
              onClick={() => {
                setActiveTab('bank');
                setSelectedBankFilter('umum');
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '4px 10px',
                borderRadius: '999px',
                border: activeTab === 'bank' && selectedBankFilter === 'umum' ? '1px solid #475569' : '1px solid #e2e8f0',
                background: activeTab === 'bank' && selectedBankFilter === 'umum' ? '#f1f5f9' : '#ffffff',
                color: '#475569',
                fontSize: '0.72rem',
                fontWeight: 700,
                cursor: 'pointer'
              }}
              title="Mutasi bank lama / tabungan / infak sebelum dipetakan ke rekening bank spesifik"
            >
              <span>Rekening Umum</span>
              <span style={{ fontWeight: 900 }}>{formatRp(kantong.saldo_rekening_bank_umum)}</span>
            </button>
          )}
        </div>
      )}

      {/* 3. TAB FILTER BAR */}
      <div className="tab-filter-bar">
        <button type="button" className={`tab-btn ${activeTab === 'semua' ? 'active' : ''}`} onClick={() => setActiveTab('semua')}>
          <Layers size={14} /> Semua Mutasi ({bukuKas.length})
        </button>
        <button type="button" className={`tab-btn ${activeTab === 'tunai' ? 'active' : ''}`} onClick={() => setActiveTab('tunai')}>
          <Wallet size={14} /> Kantong Kas Tunai
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'bank' ? 'active' : ''}`}
          onClick={() => {
            setActiveTab('bank');
            setSelectedBankFilter('semua');
          }}
        >
          <Building2 size={14} /> Kantong Rekening Bank
        </button>
        {midtransEnabled && (
          <button type="button" className={`tab-btn ${activeTab === 'midtrans' ? 'active' : ''}`} onClick={() => setActiveTab('midtrans')}>
            <CheckCircle2 size={14} /> Kantong Midtrans
          </button>
        )}
        <button type="button" className={`tab-btn ${activeTab === 'laporan' ? 'active' : ''}`} onClick={() => setActiveTab('laporan')}>
          <FileText size={14} /> Laporan Ledger (Cetak / Excel)
        </button>
      </div>

      {/* 4. KONTEN: LAPORAN LEDGER ATAU TABEL MUTASI DATA MASTER */}
      {activeTab === 'laporan' ? (
        <div className="table-container-card" style={{ padding: '14px' }}>
          <LaporanBukuKasTable externalBukuKas={bukuKas} defaultKantong="semua" />
        </div>
      ) : (
        <>
          {activeTab === 'bank' && (rekeningBankList.length > 0 || Math.abs(Number(kantong.saldo_rekening_bank_umum || 0)) > 0) && (
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '8px', alignItems: 'center' }}>
              <button
                type="button"
                onClick={() => setSelectedBankFilter('semua')}
                style={{
                  padding: '4px 10px',
                  borderRadius: '8px',
                  fontSize: '0.73rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: selectedBankFilter === 'semua' ? '1px solid #0284c7' : '1px solid #cbd5e1',
                  background: selectedBankFilter === 'semua' ? '#0284c7' : '#ffffff',
                  color: selectedBankFilter === 'semua' ? '#ffffff' : '#334155'
                }}
              >
                Semua Rekening
              </button>
              {rekeningBankList.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setSelectedBankFilter(String(b.id))}
                  style={{
                    padding: '4px 10px',
                    borderRadius: '8px',
                    fontSize: '0.73rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    border: String(selectedBankFilter) === String(b.id) ? '1px solid #059669' : '1px solid #cbd5e1',
                    background: String(selectedBankFilter) === String(b.id) ? '#059669' : '#ffffff',
                    color: String(selectedBankFilter) === String(b.id) ? '#ffffff' : '#334155'
                  }}
                >
                  {b.nama_bank} - {b.nomor_rekening}
                </button>
              ))}
              {Math.abs(Number(kantong.saldo_rekening_bank_umum || 0)) > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedBankFilter('umum')}
                  style={{
                    padding: '4px 10px',
                    borderRadius: '8px',
                    fontSize: '0.73rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    border: selectedBankFilter === 'umum' ? '1px solid #475569' : '1px solid #cbd5e1',
                    background: selectedBankFilter === 'umum' ? '#475569' : '#ffffff',
                    color: selectedBankFilter === 'umum' ? '#ffffff' : '#475569'
                  }}
                >
                  Rekening Umum
                </button>
              )}
            </div>
          )}
          <div className="filter-search-box" style={{ gap: '8px', flexWrap: 'wrap' }}>
            <div className="filter-search-input" style={{ minWidth: '220px' }}>
              <Search size={15} color="#94a3b8" />
              <input
                type="text"
                placeholder="Cari kode bukti, keterangan, kategori, santri, atau PJ..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search && (
                <button type="button" onClick={() => setSearch('')} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#94a3b8', display: 'flex' }}>
                  <X size={14} />
                </button>
              )}
            </div>

            <input type="date" className="filter-select" value={tanggalDari} onChange={(e) => setTanggalDari(e.target.value)} title="Dari Tanggal" />
            <input type="date" className="filter-select" value={tanggalSampai} onChange={(e) => setTanggalSampai(e.target.value)} title="Sampai Tanggal" />

            <select className="filter-select" value={filterArah} onChange={(e) => setFilterArah(e.target.value)}>
              <option value="semua">Semua Arus Kas</option>
              <option value="masuk">Penerimaan Saja</option>
              <option value="keluar">Pengeluaran Saja</option>
            </select>

            {(search || tanggalDari || tanggalSampai || filterArah !== 'semua') && (
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => { setSearch(''); setTanggalDari(''); setTanggalSampai(''); setFilterArah('semua'); }}
                style={{ fontSize: '0.72rem' }}
              >
                Reset
              </button>
            )}
          </div>

          <div className="table-container-card">
            {loading ? (
              <div style={{ padding: '40px', textAlign: 'center', color: '#64748b' }}>
                <RotateCw size={26} className="animate-spin" style={{ margin: '0 auto 8px' }} />
                <div>Memuat data mutasi buku kas...</div>
              </div>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th className="td-center" style={{ width: '45px' }}>NO</th>
                    <th style={{ width: '165px' }}>TANGGAL &amp; KODE</th>
                    <th>KATEGORI &amp; KETERANGAN</th>
                    <th className="td-center" style={{ width: '165px' }}>KANTONG KAS</th>
                    <th style={{ width: '135px', textAlign: 'right' }}>PENERIMAAN</th>
                    <th style={{ width: '135px', textAlign: 'right' }}>PENGELUARAN</th>
                    <th className="td-center" style={{ width: '110px' }}>PJ</th>
                    <th className="td-center" style={{ width: '105px' }}>AKSI</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.length === 0 ? (
                    <tr>
                      <td colSpan="8" style={{ padding: '40px 20px', textAlign: 'center', color: '#64748b' }}>
                        Belum ada data mutasi kas yang cocok dengan filter ini.
                      </td>
                    </tr>
                  ) : (
                    filteredRows.slice(0, 200).map((item, idx) => {
                      const delta = getMutasiNominalForKantong(item, activeTab === 'midtrans' ? 'midtrans' : activeTab);
                      const isMasuk = delta ? delta.penerimaan > 0 : item.jenis_transaksi?.includes('Pemasukan') || item.is_pembayaran_santri;
                      const inVal = delta ? delta.penerimaan : (isMasuk ? Number(item.nominal || 0) : 0);
                      const outVal = delta ? delta.pengeluaran : (!isMasuk ? Number(item.nominal || 0) + Number(item.biaya_admin || 0) : 0);
                      const editable = canEditOrDeleteRow(item);

                      return (
                        <tr key={item.id}>
                          <td className="td-center" style={{ color: '#64748b', fontWeight: 600 }}>{idx + 1}</td>
                          <td>
                            <div style={{ fontWeight: 700, color: '#0f172a', fontSize: '0.78rem' }}>{formatDateId(item.tanggal)}</div>
                            <div style={{ fontSize: '0.7rem', fontFamily: 'monospace', color: '#0284c7' }}>{item.kode_mutasi || '-'}</div>
                          </td>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                              <span style={{ fontSize: '0.68rem', fontWeight: 800, padding: '2px 7px', borderRadius: '6px', background: '#f1f5f9', color: '#334155', border: '1px solid #e2e8f0' }}>
                                {item.kategori || item.jenis_transaksi}
                              </span>
                              <span style={{ fontSize: '0.68rem', color: '#64748b' }}>{item.jenis_transaksi}</span>
                            </div>
                            {(() => {
                              const ketText = item.keterangan || '-';
                              const isLongKet = ketText.length > 100;
                              return (
                                <>
                                  <div
                                    title={isLongKet ? ketText : undefined}
                                    style={{
                                      fontSize: '0.78rem',
                                      fontWeight: 600,
                                      color: '#0f172a',
                                      marginTop: '3px',
                                      display: '-webkit-box',
                                      WebkitLineClamp: 2,
                                      WebkitBoxOrient: 'vertical',
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                      lineHeight: 1.4,
                                      maxWidth: '460px'
                                    }}
                                  >
                                    {ketText}
                                  </div>
                                  {isLongKet && (
                                    <button
                                      type="button"
                                      onClick={() => setDetailItem(item)}
                                      style={{
                                        marginTop: '3px',
                                        padding: 0,
                                        border: 'none',
                                        background: 'transparent',
                                        color: '#0284c7',
                                        fontSize: '0.7rem',
                                        fontWeight: 700,
                                        cursor: 'pointer'
                                      }}
                                    >
                                      Lihat selengkapnya →
                                    </button>
                                  )}
                                </>
                              );
                            })()}
                          </td>
                          <td className="td-center" style={{ fontSize: '0.73rem', fontWeight: 700, color: '#334155' }}>
                            {formatKantongDisplay(item)}
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 800, color: inVal > 0 ? '#059669' : '#94a3b8' }}>
                            {inVal > 0 ? `+ ${formatRp(inVal)}` : '-'}
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 800, color: outVal > 0 ? '#dc2626' : '#94a3b8' }}>
                            {outVal > 0 ? `- ${formatRp(outVal)}` : '-'}
                          </td>
                          <td className="td-center" style={{ fontSize: '0.74rem', color: '#475569' }}>
                            {item.penanggung_jawab || '-'}
                          </td>
                          <td className="td-center">
                            <div style={{ display: 'inline-flex', gap: '5px' }}>
                              <button
                                type="button"
                                className="btn-action btn-action-view"
                                style={{ backgroundColor: '#0284c7' }}
                                onClick={() => setDetailItem(item)}
                                title="Lihat Detail"
                              >
                                <Eye size={13} />
                              </button>
                              {editable && (
                                <>
                                  <button
                                    type="button"
                                    className="btn-action btn-action-edit"
                                    onClick={() => item.is_pembayaran_santri ? openEditTrxTunaiModal(item) : openEditModal(item)}
                                    title={item.is_pembayaran_santri ? 'Edit Transaksi Tunai' : 'Edit Catatan Buku Kas'}
                                  >
                                    <Edit3 size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    className="btn-action btn-action-delete"
                                    onClick={() => item.is_pembayaran_santri ? handleBatalTrxTunai(item) : handleDeleteBukuKas(item)}
                                    title={item.is_pembayaran_santri ? 'Batalkan Transaksi Tunai' : 'Hapus Catatan Buku Kas'}
                                  >
                                    <Trash2 size={13} />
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
        </>
      )}

      {/* MODAL FORM TAMBAH / EDIT MUTASI BUKU KAS (COMPACT 2/3-KOLOM + KANTONG PER BANK) */}
      {formModal.isOpen && (() => {
        const jenis = formModal.jenis_transaksi;
        const isOutOrIn = jenis === 'Pengeluaran' || jenis === 'Pemasukan Lain';
        const showBiayaAdmin = jenis === 'Setor Tunai ke Bank' || jenis === 'Tarik Tunai dari Bank' || jenis === 'Pengeluaran';
        const activePocketType = jenis === 'Pengeluaran' ? formModal.kantong_sumber : formModal.kantong_tujuan;
        const unifiedPocketVal =
          activePocketType === 'Kas Tunai'
            ? 'TUNAI'
            : `BANK:${formModal.rekening_bank_id || '0'}`;
        const nomVal = parseNumberInput(formModal.nominal);
        const admVal = showBiayaAdmin ? parseNumberInput(formModal.biaya_admin) : 0;
        const totalPreview = jenis === 'Pemasukan Lain' ? nomVal : nomVal + admVal;

        const jenisTabs = [
          { id: 'Pengeluaran', label: 'Pengeluaran', icon: TrendingDown, bg: '#fef2f2', color: '#dc2626', border: '#fca5a5' },
          { id: 'Pemasukan Lain', label: 'Pemasukan Lain', icon: TrendingUp, bg: '#ecfdf5', color: '#047857', border: '#6ee7b7' },
          { id: 'Setor Tunai ke Bank', label: 'Setor ke Bank', icon: ArrowRightLeft, bg: '#eff6ff', color: '#1d4ed8', border: '#93c5fd' },
          { id: 'Tarik Tunai dari Bank', label: 'Tarik dari Bank', icon: Building2, bg: '#fffbeb', color: '#b45309', border: '#fcd34d' }
        ];

        const labelStyle = {
          display: 'block',
          fontSize: '0.71rem',
          fontWeight: 800,
          color: '#334155',
          marginBottom: '4px'
        };

        const controlStyle = {
          width: '100%',
          padding: '7px 10px',
          borderRadius: '8px',
          border: '1px solid #cbd5e1',
          fontSize: '0.79rem',
          color: '#0f172a',
          background: '#ffffff',
          boxSizing: 'border-box',
          outline: 'none'
        };

        return (
          <div
            style={{ position: 'fixed', inset: 0, zIndex: 99999, background: 'rgba(15, 23, 42, 0.72)', backdropFilter: 'blur(5px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '12px' }}
            onClick={() => setFormModal(prev => ({ ...prev, isOpen: false }))}
          >
            <div
              style={{ background: '#ffffff', borderRadius: '14px', maxWidth: '640px', width: '100%', maxHeight: '94vh', overflow: 'hidden', display: 'flex', flexDirection: 'column', boxShadow: '0 22px 44px -12px rgba(15, 23, 42, 0.45)' }}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Compact Dark Header */}
              <div style={{ padding: '11px 16px', background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)', color: '#ffffff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 800, color: '#ffffff' }}>
                    {formModal.mode === 'add' ? 'Catat Mutasi Buku Kas' : 'Edit Catatan Buku Kas'}
                  </h3>
                  <p style={{ margin: '2px 0 0', fontSize: '0.7rem', color: '#94a3b8' }}>
                    Pilih jenis mutasi, kantong kas/bank, nominal, dan keterangan
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setFormModal(prev => ({ ...prev, isOpen: false }))}
                  style={{ background: 'rgba(255,255,255,0.14)', border: 'none', color: '#fff', width: '28px', height: '28px', borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  <X size={15} />
                </button>
              </div>

              <form onSubmit={handleSubmitForm} style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
                <div style={{ padding: '12px 16px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '9px', background: '#ffffff' }}>
                  {/* 4-Pill Segmented Type Switcher */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px' }}>
                    {jenisTabs.map((tab) => {
                      const IconComp = tab.icon;
                      const isActive = jenis === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => {
                            const j = tab.id;
                            let kat = formModal.kategori;
                            if (j === 'Pengeluaran') kat = kategoriPengeluaranList[0];
                            else if (j === 'Pemasukan Lain') kat = kategoriPemasukanList[0];
                            else if (j === 'Setor Tunai ke Bank') kat = 'Setoran Bank';
                            else if (j === 'Tarik Tunai dari Bank') kat = 'Tarik Tunai Bank';

                            const defBank = formModal.rekening_bank_id || getDefaultBankId();
                            const nextSumber = j === 'Tarik Tunai dari Bank' ? 'Rekening Bank' : 'Kas Tunai';
                            const nextTujuan = j === 'Setor Tunai ke Bank' ? 'Rekening Bank' : 'Kas Tunai';
                            const usesBankNext = nextSumber === 'Rekening Bank' || nextTujuan === 'Rekening Bank';

                            setFormModal(prev => ({
                              ...prev,
                              jenis_transaksi: j,
                              kategori: kat,
                              kantong_sumber: nextSumber,
                              kantong_tujuan: nextTujuan,
                              rekening_bank_id: usesBankNext ? defBank : ''
                            }));
                          }}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '5px',
                            padding: '7px 6px',
                            borderRadius: '9px',
                            border: `1.5px solid ${isActive ? tab.border : '#e2e8f0'}`,
                            background: isActive ? tab.bg : '#f8fafc',
                            color: isActive ? tab.color : '#475569',
                            fontSize: '0.73rem',
                            fontWeight: 800,
                            cursor: 'pointer',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          <IconComp size={13} />
                          <span>{tab.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Row 1: Kantong Kas / Rekening Bank (Left) + Tanggal (Right) */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1.45fr 1fr', gap: '8px', alignItems: 'end' }}>
                    <div>
                      <label style={labelStyle}>
                        {jenis === 'Pengeluaran'
                          ? 'Ambil dari Kantong / Bank'
                          : jenis === 'Pemasukan Lain'
                            ? 'Masuk ke Kantong / Bank'
                            : jenis === 'Setor Tunai ke Bank'
                              ? 'Rekening Bank Tujuan'
                              : 'Ambil dari Rekening Bank'}
                      </label>
                      {isOutOrIn ? (
                        <select
                          value={unifiedPocketVal}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === 'TUNAI') {
                              setFormModal(prev =>
                                jenis === 'Pengeluaran'
                                  ? { ...prev, kantong_sumber: 'Kas Tunai', rekening_bank_id: '' }
                                  : { ...prev, kantong_tujuan: 'Kas Tunai', rekening_bank_id: '' }
                              );
                            } else {
                              const bankIdStr = val.replace('BANK:', '');
                              const cleanBankId = bankIdStr === '0' ? '' : bankIdStr;
                              setFormModal(prev =>
                                jenis === 'Pengeluaran'
                                  ? { ...prev, kantong_sumber: 'Rekening Bank', rekening_bank_id: cleanBankId }
                                  : { ...prev, kantong_tujuan: 'Rekening Bank', rekening_bank_id: cleanBankId }
                              );
                            }
                          }}
                          style={controlStyle}
                        >
                          <option value="TUNAI">Kas Tunai — Saldo {formatRp(kantong.saldo_kas_tunai)}</option>
                          {rekeningBankList.map((b) => (
                            <option key={b.id} value={`BANK:${b.id}`}>
                              {b.nama_bank} ({b.nomor_rekening}) — Saldo {formatRp(b.saldo)}
                            </option>
                          ))}
                          {(rekeningBankList.length === 0 || (formModal.mode === 'edit' && activePocketType === 'Rekening Bank' && !formModal.rekening_bank_id)) && (
                            <option value="BANK:0">
                              Rekening Bank (Umum) — Saldo {formatRp(kantong.saldo_rekening_bank)}
                            </option>
                          )}
                        </select>
                      ) : (
                        <select
                          value={formModal.rekening_bank_id || ''}
                          onChange={(e) => setFormModal(prev => ({ ...prev, rekening_bank_id: e.target.value }))}
                          style={controlStyle}
                        >
                          {rekeningBankList.map((b) => (
                            <option key={b.id} value={String(b.id)}>
                              {b.nama_bank} ({b.nomor_rekening}) — Saldo {formatRp(b.saldo)}
                            </option>
                          ))}
                          {(rekeningBankList.length === 0 || (formModal.mode === 'edit' && !formModal.rekening_bank_id)) && (
                            <option value="">
                              Rekening Bank (Umum) — Saldo {formatRp(kantong.saldo_rekening_bank)}
                            </option>
                          )}
                        </select>
                      )}
                    </div>

                    <div>
                      <label style={labelStyle}>Tanggal</label>
                      <input
                        type="date"
                        value={formModal.tanggal}
                        onChange={(e) => setFormModal(prev => ({ ...prev, tanggal: e.target.value }))}
                        style={controlStyle}
                      />
                    </div>
                  </div>

                  {/* Row 2 (Only Pengeluaran / Pemasukan Lain): Kategori + Tambah Kategori Sebaris */}
                  {isOutOrIn && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1.25fr 1fr', gap: '8px', alignItems: 'end' }}>
                      <div>
                        <label style={labelStyle}>Kategori</label>
                        <select
                          value={formModal.kategori}
                          onChange={(e) => setFormModal(prev => ({ ...prev, kategori: e.target.value }))}
                          style={controlStyle}
                        >
                          {(jenis === 'Pengeluaran' ? kategoriPengeluaranList : kategoriPemasukanList).map(k => (
                            <option key={k} value={k}>{k}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label style={labelStyle}>Tambah Kategori Baru</label>
                        <div style={{ display: 'flex', gap: '5px' }}>
                          <input
                            type="text"
                            value={customKatInput}
                            onChange={(e) => setCustomKatInput(e.target.value)}
                            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddCustomCategory(); } }}
                            placeholder="Kategori baru..."
                            style={{ ...controlStyle, padding: '6px 9px', fontSize: '0.76rem' }}
                          />
                          <button
                            type="button"
                            className="btn btn-outline"
                            onClick={handleAddCustomCategory}
                            style={{ padding: '6px 9px', fontSize: '0.73rem', whiteSpace: 'nowrap', flexShrink: 0 }}
                            title="Tambahkan ke daftar kategori"
                          >
                            <Plus size={13} />
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Row 3: 3-Col (Nominal | Biaya Admin | Penanggung Jawab) */}
                  <div style={{ display: 'grid', gridTemplateColumns: showBiayaAdmin ? '1.25fr 1fr 1fr' : '1.3fr 1fr', gap: '8px', alignItems: 'end' }}>
                    <div>
                      <label style={labelStyle}>
                        Nominal (Rp) <span style={{ color: '#ef4444' }}>*</span>
                      </label>
                      <div style={{ display: 'flex', alignItems: 'center', border: '1.5px solid #94a3b8', borderRadius: '8px', padding: '5px 9px', background: '#f8fafc', gap: '6px' }}>
                        <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b' }}>Rp</span>
                        <input
                          type="text"
                          required
                          value={formModal.nominal}
                          onChange={(e) => setFormModal(prev => ({ ...prev, nominal: formatNumberInput(e.target.value) }))}
                          placeholder="0"
                          style={{ border: 'none', outline: 'none', background: 'transparent', width: '100%', fontSize: '0.88rem', fontWeight: 900, color: '#0f172a' }}
                        />
                      </div>
                    </div>

                    {showBiayaAdmin && (
                      <div>
                        <label style={labelStyle}>Biaya Admin Bank</label>
                        <input
                          type="text"
                          value={formModal.biaya_admin}
                          onChange={(e) => setFormModal(prev => ({ ...prev, biaya_admin: formatNumberInput(e.target.value) }))}
                          placeholder="0"
                          style={controlStyle}
                        />
                      </div>
                    )}

                    <div>
                      <label style={labelStyle}>Penanggung Jawab</label>
                      <input
                        type="text"
                        value={formModal.penanggung_jawab}
                        onChange={(e) => setFormModal(prev => ({ ...prev, penanggung_jawab: e.target.value }))}
                        style={controlStyle}
                      />
                    </div>
                  </div>

                  {/* Row 4: Keterangan Transaksi Compact */}
                  <div>
                    <label style={labelStyle}>
                      Keterangan Transaksi <span style={{ color: '#ef4444' }}>*</span>
                    </label>
                    <textarea
                      rows={2}
                      required
                      value={formModal.keterangan}
                      onChange={(e) => setFormModal(prev => ({ ...prev, keterangan: e.target.value }))}
                      placeholder="Uraikan keperluan / sumber mutasi..."
                      style={{ ...controlStyle, resize: 'none', lineHeight: 1.4 }}
                    />
                  </div>
                </div>

                {/* Compact Footer */}
                <div style={{ padding: '10px 16px', background: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <div style={{ fontSize: '0.74rem', fontWeight: 700, color: jenis === 'Pemasukan Lain' ? '#047857' : '#dc2626' }}>
                    {totalPreview > 0 ? (
                      <>
                        {jenis === 'Pemasukan Lain' ? 'Total Masuk:' : 'Total Dipotong:'}{' '}
                        <strong style={{ fontSize: '0.82rem' }}>{formatRp(totalPreview)}</strong>
                      </>
                    ) : (
                      <span style={{ color: '#64748b', fontWeight: 600 }}>Isi nominal &amp; keterangan</span>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button type="button" className="btn btn-outline" onClick={() => setFormModal(prev => ({ ...prev, isOpen: false }))} disabled={submitting}>
                      Batal
                    </button>
                    <button type="submit" className="btn btn-primary" disabled={submitting}>
                      <Save size={14} /> {submitting ? 'Menyimpan...' : 'Simpan Catatan'}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* MODAL EDIT TRANSAKSI PEMBAYARAN TUNAI */}
      {trxTunaiModal.isOpen && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 99999, background: 'rgba(15, 23, 42, 0.78)', backdropFilter: 'blur(6px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}
          onClick={() => setTrxTunaiModal(prev => ({ ...prev, isOpen: false }))}
        >
          <div
            style={{ background: '#ffffff', borderRadius: '20px', maxWidth: '520px', width: '100%', overflow: 'hidden', display: 'flex', flexDirection: 'column', boxShadow: '0 25px 50px -12px rgba(15, 23, 42, 0.45)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: '12px 16px', background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)', color: '#ffffff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 800, color: '#ffffff' }}>Edit Transaksi Tunai #{trxTunaiModal.kodeMutasi}</h3>
                <p style={{ margin: '2px 0 0', fontSize: '0.71rem', color: '#94a3b8' }}>Santri: {trxTunaiModal.namaSantri}</p>
              </div>
              <button type="button" onClick={() => setTrxTunaiModal(prev => ({ ...prev, isOpen: false }))} style={{ background: 'rgba(255,255,255,0.15)', border: 'none', color: '#fff', width: '28px', height: '28px', borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <X size={15} />
              </button>
            </div>
            <form onSubmit={handleSaveTrxTunai}>
              <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: '10px', background: '#ffffff' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 800, color: '#1e293b', marginBottom: '5px' }}>Tanggal Bayar</label>
                  <input type="date" value={trxTunaiModal.tanggal} onChange={(e) => setTrxTunaiModal(prev => ({ ...prev, tanggal: e.target.value }))} style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.82rem', boxSizing: 'border-box' }} />
                </div>
                {trxTunaiModal.items.map((it, idx) => (
                  <div key={idx}>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>{it.label}</label>
                    <input
                      type="text"
                      value={it.nominal}
                      onChange={(e) => {
                        const next = [...trxTunaiModal.items];
                        next[idx].nominal = formatNumberInput(e.target.value);
                        setTrxTunaiModal(prev => ({ ...prev, items: next }));
                      }}
                      style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.82rem', fontWeight: 700, boxSizing: 'border-box' }}
                    />
                  </div>
                ))}
              </div>
              <div style={{ padding: '14px 22px', background: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button type="button" className="btn btn-outline" onClick={() => setTrxTunaiModal(prev => ({ ...prev, isOpen: false }))}>Batal</button>
                <button type="submit" className="btn btn-primary" disabled={savingTrxTunai}>
                  <Save size={14} /> {savingTrxTunai ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DETAIL MUTASI */}
      {detailItem && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 99999, background: 'rgba(15, 23, 42, 0.78)', backdropFilter: 'blur(6px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}
          onClick={() => setDetailItem(null)}
        >
          <div
            style={{ background: '#ffffff', borderRadius: '20px', maxWidth: '540px', width: '100%', maxHeight: '90vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 25px 50px -12px rgba(15, 23, 42, 0.45)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: '12px 16px', background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)', color: '#ffffff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 800, color: '#ffffff' }}>Detail Mutasi Kas</h3>
                <div style={{ fontSize: '0.71rem', color: '#94a3b8', fontFamily: 'monospace' }}>{detailItem.kode_mutasi}</div>
              </div>
              <button type="button" onClick={() => setDetailItem(null)} style={{ background: 'rgba(255,255,255,0.15)', border: 'none', color: '#fff', width: '28px', height: '28px', borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <X size={15} />
              </button>
            </div>
            <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.8rem', background: '#ffffff', overflowY: 'auto' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#64748b' }}>Tanggal:</span><strong>{formatDateId(detailItem.tanggal)}</strong></div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#64748b' }}>Jenis:</span><strong>{detailItem.jenis_transaksi}</strong></div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#64748b' }}>Kategori:</span><strong>{detailItem.kategori}</strong></div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#64748b' }}>Kantong:</span><strong>{formatKantongDisplay(detailItem)}</strong></div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#64748b' }}>Nominal:</span><strong style={{ color: '#059669' }}>{formatRp(detailItem.nominal)}</strong></div>
              {Number(detailItem.biaya_admin || 0) > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#64748b' }}>Biaya Admin:</span><strong style={{ color: '#dc2626' }}>{formatRp(detailItem.biaya_admin)}</strong></div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#64748b' }}>Penanggung Jawab:</span><strong>{detailItem.penanggung_jawab || '-'}</strong></div>
              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '10px', marginTop: '4px' }}>
                <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 700, marginBottom: '4px' }}>Keterangan:</div>
                <div style={{ color: '#0f172a', maxHeight: '220px', overflowY: 'auto', lineHeight: 1.55, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{detailItem.keterangan || '-'}</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
