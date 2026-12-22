import React, { useState, useEffect, useRef } from "react";
import axios from "axios";
import {
  CreditCard,
  DollarSign,
  CheckCircle2,
  Clock,
  AlertTriangle,
  FileText,
  Plus,
  Search,
  RotateCw,
  Layers,
  Calendar,
  Building,
  Send,
  Edit3,
  Trash2,
  X,
  Save,
  Zap,
  History,
  CheckSquare,
  Square,
  Eye,
  EyeOff,
  Lock,
  KeyRound,
  ShieldAlert,
  Heart,
} from "lucide-react";
import { toastSuccess, showError, showConfirm } from "../../utils/alert.util";
import SearchableSelect from "../../components/SearchableSelect";
import { useMidtransEnabled } from "../../utils/paymentConfig.util";

export default function KeuanganAdminView({
  initialMode = "kasir",
  initialRekapTab = "semua",
}) {
  const midtransEnabled = useMidtransEnabled();
  // Mode Utama: 'kasir' (Tampilan Input Pembayaran per Santri seperti Artanita) | 'rekap' (Tabel Rekap Semua Santri & Master Pos Biaya)
  const [viewMode, setViewMode] = useState(initialMode);
  const [santriSubTab, setSantriSubTab] = useState("tagihan"); // 'tagihan' | 'riwayat'
  const [rekapTab, setRekapTab] = useState(initialRekapTab); // 'semua' | 'tunggakan' | 'transaksi' | 'komponen'

  useEffect(() => {
    if (initialMode) setViewMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (initialRekapTab) setRekapTab(initialRekapTab);
  }, [initialRekapTab]);

  const [santriList, setSantriList] = useState([]);
  const [selectedSantriId, setSelectedSantriId] = useState("");
  const [santriSearchText, setSantriSearchText] = useState("");
  const [isSantriDropdownOpen, setIsSantriDropdownOpen] = useState(false);
  const searchBoxRef = useRef(null);

  // Data Tagihan & Riwayat untuk Santri Terpilih (Mode Kasir)
  const [loadingSantriBill, setLoadingSantriBill] = useState(false);
  const [santriProfile, setSantriProfile] = useState(null);
  const [tagihanBulanan, setTagihanBulanan] = useState([]);
  const [tagihanBebas, setTagihanBebas] = useState([]);
  const [riwayatSantri, setRiwayatSantri] = useState([]);

  // State Checklist Pembayaran: { [tagihan_id]: nominal_bayar }
  const [selectedPayMap, setSelectedPayMap] = useState({});
  const [metodeBayarKasir, setMetodeBayarKasir] = useState("Tunai / Kasir");
  const [processingPay, setProcessingPay] = useState(false);
  const [generatingAuto, setGeneratingAuto] = useState(false);
  const [isGenerateModalOpen, setIsGenerateModalOpen] = useState(false);

  // State Form Auto-Generate Tagihan SPP Bulanan (Persis Artanita)
  const [autoGenForm, setAutoGenForm] = useState({
    komponen_id: "",
    mode_generasi: "looping", // 'looping' | 'single' | 'sekali_bayar'
    bulan_mulai: "7",
    tahun_mulai: "2026",
    bulan_selesai: "6",
    tahun_selesai: "2027",
    periode_label: "TA 2026/2027",
    jatuh_tempo_sekali: "",
    filter_kamar: "",
    filter_sekolah: "",
  });

  // Filter Sekolah & Modal Rincian Awal Masuk 2026/2027
  const [filterSekolahKasir, setFilterSekolahKasir] = useState("Semua");
  const [isRincianBiayaModalOpen, setIsRincianBiayaModalOpen] = useState(false);

  const NAMA_BULAN_MAP = {
    1: "Januari",
    2: "Februari",
    3: "Maret",
    4: "April",
    5: "Mei",
    6: "Juni",
    7: "Juli",
    8: "Agustus",
    9: "September",
    10: "Oktober",
    11: "November",
    12: "Desember",
  };

  // Data Rekap Global & Master Komponen
  const REKAP_PAGE_SIZE = 25;
  const [loadingRekap, setLoadingRekap] = useState(false);
  const [dataRekap, setDataRekap] = useState({
    summary: {},
    transaksiTerakhir: [],
    transaksiPending: [],
    tunggakanSantri: [],
    komponenBiaya: [],
    masterKomponenList: [],
    semuaTagihan: [],
    tabCounts: { semua: 0, tunggakan: 0, transaksi: 0, pending: 0 },
  });
  const [rekapSearch, setRekapSearch] = useState("");
  const [rekapPage, setRekapPage] = useState(1);
  const [rekapRows, setRekapRows] = useState([]);
  const [rekapPagination, setRekapPagination] = useState({
    page: 1,
    limit: REKAP_PAGE_SIZE,
    totalRecords: 0,
    totalPages: 1,
  });
  const [loadingRekapList, setLoadingRekapList] = useState(false);
  const [rekapJumpPage, setRekapJumpPage] = useState("");

  // Modal Tambah/Edit Tagihan Custom (Full Screen 2 Kolom)
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [formMode, setFormMode] = useState("add");
  const [submitting, setSubmitting] = useState(false);
  const [modalFilterTipe, setModalFilterTipe] = useState("Semua");
  const [skemaBayar, setSkemaBayar] = useState("belum");
  const [metodeBayarForm, setMetodeBayarForm] = useState("Tunai / Kasir");
  const initialFormTagihan = {
    id: null,
    santri_id: "",
    komponen_id: "",
    judul_tagihan: "",
    total_tagihan: "",
    sudah_dibayar: "0",
    periode_bulan: "November 2026",
    jatuh_tempo: new Date().toISOString().slice(0, 10),
    status: "Belum Dibayar",
  };
  const [formTagihan, setFormTagihan] = useState(initialFormTagihan);

  // State Form & Filter Rincian Awal Masuk 2026/2027 (Komponen Biaya Database)
  const [editingKompId, setEditingKompId] = useState(null);
  const [savingKomp, setSavingKomp] = useState(false);
  const [komponenSearch, setKomponenSearch] = useState("");
  const [komponenGroupFilter, setKomponenGroupFilter] = useState("Semua");
  const [formKomponen, setFormKomponen] = useState({
    master_komponen_id: "",
    kode_grup_komponen: "",
    kelompok_komponen: "Umum",
    jenjang: "Semua",
    nama_komponen: "",
    kategori: "Biaya Masuk",
    nominal_default: "",
    deskripsi: "",
  });
  const [isMasterKompModalOpen, setIsMasterKompModalOpen] = useState(false);
  const [editingMasterKompId, setEditingMasterKompId] = useState(null);
  const [savingMasterKomp, setSavingMasterKomp] = useState(false);
  const [formMasterKomp, setFormMasterKomp] = useState({
    kode_komponen: "",
    nama_komponen: "",
  });

  // Data konfigurasi Siklus & Jatuh Tempo SPP (dibaca untuk deteksi tunggakan kasir)
  const [siklusData, setSiklusData] = useState({
    tgl_terbit_spp: 5,
    tgl_jatuh_tempo_spp: 10,
    apply_to_existing: true,
  });

  // Modal Detail Rincian Pos Pembayaran (Riwayat Santri & Log Transaksi)
  const [detailTrxModal, setDetailTrxModal] = useState({
    isOpen: false,
    loading: false,
    trx: null,
    items: [],
  });

  // State Keamanan PIN Hapus Tagihan
  const [pinStatus, setPinStatus] = useState({ has_custom_pin: false });
  const [deletePinModal, setDeletePinModal] = useState({
    isOpen: false,
    mode: "single", // 'single' | 'all'
    targetItem: null,
    scope: "belum_dibayar", // 'belum_dibayar' | 'semua' | 'filter'
    pin: "",
    showPin: false,
    error: "",
    submitting: false,
  });
  const [pinSettingsModal, setPinSettingsModal] = useState({
    isOpen: false,
    pin_lama: "",
    pin_baru: "",
    konfirmasi_pin: "",
    showPin: false,
    error: "",
    saving: false,
  });

  // State Fitur Bebas Tagihan Anak Yatim
  const [anakYatimList, setAnakYatimList] = useState([]);
  const [loadingYatim, setLoadingYatim] = useState(false);
  const [isYatimModalOpen, setIsYatimModalOpen] = useState(false);
  const [yatimModalTab, setYatimModalTab] = useState("pilih"); // 'pilih' | 'daftar'
  const [yatimSearch, setYatimSearch] = useState("");
  const [selectedYatimIds, setSelectedYatimIds] = useState([]);
  const [yatimDeleteMode, setYatimDeleteMode] = useState("semua"); // 'semua' | 'belum_dibayar'
  const [yatimPin, setYatimPin] = useState("");
  const [yatimShowPin, setYatimShowPin] = useState(false);
  const [yatimError, setYatimError] = useState("");
  const [yatimSubmitting, setYatimSubmitting] = useState(false);

  // Daftar Rekening Bank Tujuan (Master Bank & Rekening Resmi) untuk Kasir Transfer
  const [rekeningTujuanList, setRekeningTujuanList] = useState([]);
  const [selectedRekeningKasirId, setSelectedRekeningKasirId] = useState("");

  const countItemDibayar = (str) => {
    if (!str) return 0;
    return String(str)
      .split(/\),\s+/)
      .map((s) => s.trim())
      .filter(Boolean).length;
  };

  const parseItemDibayarFallback = (str) => {
    if (!str) return [];
    return String(str)
      .split(/\),\s+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((part) => {
        const m = part.match(/^(.*)\s+\((Rp\s+[^)]+)\)?$/i);
        if (m) {
          return {
            judul_tagihan: m[1].trim(),
            nominal_text: m[2].trim(),
            kategori: "",
            periode_bulan: "",
            status_tagihan_sekarang: "",
          };
        }
        return {
          judul_tagihan: part,
          nominal_text: "-",
          kategori: "",
          periode_bulan: "",
          status_tagihan_sekarang: "",
        };
      });
  };

  const handleOpenDetailRiwayat = async (trx) => {
    if (!trx) return;
    setDetailTrxModal({
      isOpen: true,
      loading: true,
      trx,
      items: [],
    });
    try {
      const res = await axios.get("/api/keuangan/wali/kuitansi", {
        params: { transaksi_id: trx.id },
      });
      if (res.data?.success && res.data?.data) {
        const apiItems = res.data.data.items || [];
        setDetailTrxModal({
          isOpen: true,
          loading: false,
          trx: { ...trx, ...(res.data.data.transaksi || {}) },
          items:
            apiItems.length > 0
              ? apiItems
              : parseItemDibayarFallback(trx.item_dibayar),
        });
        return;
      }
    } catch (err) {
      // Fallback ke parsing ringkasan item_dibayar bila endpoint kuitansi gagal
    }
    setDetailTrxModal({
      isOpen: true,
      loading: false,
      trx,
      items: parseItemDibayarFallback(trx.item_dibayar),
    });
  };

  const formatRupiah = (val) =>
    `Rp ${Math.round(parseFloat(val || 0)).toLocaleString("id-ID")}`;

  // Helper formatting angka ribuan (titik) untuk input nominal
  const formatNumberWithSeparator = (val) => {
    if (val === undefined || val === null || val === "") return "";
    const clean = String(val).replace(/\D/g, "");
    if (!clean) return "";
    return parseInt(clean, 10).toLocaleString("id-ID");
  };

  const parseNumberFromFormatted = (formattedStr) => {
    if (!formattedStr) return 0;
    const clean = String(formattedStr).replace(/\D/g, "");
    return clean ? parseInt(clean, 10) : 0;
  };

  // Tutup dropdown pencarian santri saat klik di luar
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target)) {
        setIsSantriDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Load Daftar Santri, Rekap Awal & Konfigurasi Siklus SPP
  const fetchAnakYatimList = async () => {
    try {
      setLoadingYatim(true);
      const res = await axios.get("/api/keuangan/admin/anak-yatim");
      if (res.data?.success && Array.isArray(res.data?.data)) {
        setAnakYatimList(res.data.data);
      }
    } catch (err) {
      console.warn("Gagal memuat daftar Anak Yatim:", err.message);
    } finally {
      setLoadingYatim(false);
    }
  };

  const fetchInitialData = async () => {
    try {
      fetchAnakYatimList();
      const [resSantri, resRekap, resSiklus, resPin, resManualCfg] =
        await Promise.all([
          axios
            .get("/api/santri?all=true&limit=all")
            .catch(() => ({ data: { data: [] } })),
          axios
            .get("/api/keuangan/admin/rekap")
            .catch(() => ({ data: { data: {} } })),
          axios
            .get("/api/keuangan/admin/siklus-spp")
            .catch(() => ({ data: { success: false } })),
          axios
            .get("/api/keuangan/admin/pin-hapus/status")
            .catch(() => ({ data: { success: false } })),
          axios
            .get("/api/keuangan/transfer-manual/config?active_only=1")
            .catch(() => ({ data: { success: false } })),
        ]);

      const sList = resSantri.data?.data || [];
      setSantriList(sList);

      if (resRekap.data?.success && resRekap.data?.data) {
        const rd = resRekap.data.data;
        setDataRekap({
          summary: rd.summary || {},
          transaksiTerakhir: rd.transaksiTerakhir || [],
          transaksiPending: rd.transaksiPending || [],
          tunggakanSantri: rd.tunggakanSantri || [],
          komponenBiaya: rd.komponenBiaya || [],
          masterKomponenList: rd.masterKomponenList || [],
          semuaTagihan: rd.semuaTagihan || [],
          tabCounts: rd.tabCounts || {
            semua: (rd.semuaTagihan || []).length,
            tunggakan: (rd.tunggakanSantri || []).length,
            transaksi: (rd.transaksiTerakhir || []).length,
            pending: (rd.transaksiPending || []).length,
          },
        });
      }

      if (resSiklus.data?.success && resSiklus.data?.data) {
        setSiklusData({
          tgl_terbit_spp: resSiklus.data.data.tgl_terbit_spp || 5,
          tgl_jatuh_tempo_spp: resSiklus.data.data.tgl_jatuh_tempo_spp || 10,
          apply_to_existing: true,
        });
      }

      if (resPin.data?.success && resPin.data?.data) {
        setPinStatus({
          has_custom_pin: Boolean(resPin.data.data.has_custom_pin),
        });
      }

      if (resManualCfg.data?.success && resManualCfg.data?.data) {
        const rekList = resManualCfg.data.data.rekening_list || [];
        setRekeningTujuanList(rekList);
        if (rekList.length === 1) {
          setSelectedRekeningKasirId(String(rekList[0].id));
        }
      }
    } catch (err) {
      console.warn("Gagal memuat data awal keuangan:", err.message);
    }
  };

  const fetchRekapList = async (
    targetTab = rekapTab,
    targetPage = rekapPage,
    targetSearch = rekapSearch,
  ) => {
    try {
      setLoadingRekapList(true);
      const res = await axios.get("/api/keuangan/admin/rekap-list", {
        params: {
          tab: targetTab,
          page: targetPage,
          limit: REKAP_PAGE_SIZE,
          search: String(targetSearch || "").trim(),
        },
      });
      if (res.data?.success && res.data?.data) {
        const payload = res.data.data;
        const pag = payload.pagination || {
          page: targetPage,
          limit: REKAP_PAGE_SIZE,
          totalRecords: 0,
          totalPages: 1,
        };
        setRekapRows(Array.isArray(payload.rows) ? payload.rows : []);
        setRekapPagination(pag);
        if (!String(targetSearch || "").trim()) {
          setDataRekap((prev) => ({
            ...prev,
            tabCounts: {
              ...(prev.tabCounts || {}),
              [targetTab]: Number(pag.totalRecords || 0),
            },
          }));
        }
      }
    } catch (e) {
      setRekapRows([]);
    } finally {
      setLoadingRekapList(false);
    }
  };

  useEffect(() => {
    if (viewMode !== "rekap") return;
    const delay = rekapSearch.trim() ? 300 : 0;
    const timer = setTimeout(() => {
      fetchRekapList(rekapTab, rekapPage, rekapSearch);
    }, delay);
    return () => clearTimeout(timer);
  }, [viewMode, rekapTab, rekapPage, rekapSearch]);

  const fetchRekap = async () => {
    try {
      setLoadingRekap(true);
      const res = await axios.get("/api/keuangan/admin/rekap");
      if (res.data?.success) {
        const rd = res.data.data || {};
        setDataRekap({
          summary: rd.summary || {},
          transaksiTerakhir: rd.transaksiTerakhir || [],
          transaksiPending: rd.transaksiPending || [],
          tunggakanSantri: rd.tunggakanSantri || [],
          komponenBiaya: rd.komponenBiaya || [],
          masterKomponenList: rd.masterKomponenList || [],
          semuaTagihan: rd.semuaTagihan || [],
          tabCounts: rd.tabCounts || {
            semua: (rd.semuaTagihan || []).length,
            tunggakan: (rd.tunggakanSantri || []).length,
            transaksi: (rd.transaksiTerakhir || []).length,
            pending: (rd.transaksiPending || []).length,
          },
        });
      }
      if (viewMode === "rekap") {
        await fetchRekapList(rekapTab, rekapPage, rekapSearch);
      }
    } catch (e) {
    } finally {
      setLoadingRekap(false);
    }
  };

  useEffect(() => {
    if (!isMasterKompModalOpen && !isRincianBiayaModalOpen) return;
    let cancelled = false;
    axios
      .get("/api/keuangan/admin/master-komponen")
      .then((res) => {
        if (!cancelled && res.data?.success && Array.isArray(res.data?.data)) {
          setDataRekap((prev) => ({
            ...prev,
            masterKomponenList: res.data.data,
          }));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isMasterKompModalOpen, isRincianBiayaModalOpen]);

  // Fetch Tagihan & Riwayat untuk Santri Terpilih (Otomatis Generate Auto Tagihan bila santri belum punya tagihan)
  const fetchSantriTagihan = async (santriId) => {
    if (!santriId) return;
    try {
      setLoadingSantriBill(true);
      setSelectedPayMap({});
      const res = await axios.get(
        `/api/keuangan/wali/dashboard?santri_id=${santriId}`,
      );
      if (res.data?.success && res.data?.data) {
        const d = res.data.data;
        setSantriProfile(d.santri || null);

        // Hanya tampilkan yang belum lunas pada tab Tagihan Belum Lunas
        const bulananUnpaid = (d.tagihanBulanan || []).filter(
          (t) => t.status !== "Lunas" && parseFloat(t.sisa_tagihan || 0) > 0,
        );
        const bebasAll = [
          ...(d.biayaAwalMasuk || []),
          ...(d.tagihanLainnya || []),
        ].filter(
          (t) => t.status !== "Lunas" && parseFloat(t.sisa_tagihan || 0) > 0,
        );

        setTagihanBulanan(bulananUnpaid);
        setTagihanBebas(bebasAll);
        setRiwayatSantri(d.riwayatTransaksi || []);
      }
    } catch (err) {
      console.warn("Gagal memuat tagihan santri:", err.message);
    } finally {
      setLoadingSantriBill(false);
    }
  };

  useEffect(() => {
    fetchInitialData();
  }, []);

  useEffect(() => {
    if (selectedSantriId) {
      fetchSantriTagihan(selectedSantriId);
    }
  }, [selectedSantriId]);

  // Handler Pilih Santri dari Search Bar
  const handleSelectSantri = (s) => {
    setSelectedSantriId(String(s.id));
    setSantriSearchText(`${s.nama_santri} (${s.nis || "-"})`);
    setIsSantriDropdownOpen(false);
  };

  // Cek apakah tagihan telah melewati jatuh tempo (Tunggakan)
  const isTunggakanBulanLalu = (periodeStr = "", jatuhTempo = null) => {
    if (jatuhTempo) {
      const jt = new Date(jatuhTempo);
      if (!isNaN(jt.getTime())) {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        return today > jt;
      }
    }
    const p = String(periodeStr).toLowerCase();
    const curYear = new Date().getFullYear();
    const curMonth = new Date().getMonth() + 1;
    const curDay = new Date().getDate();
    const dueDay = siklusData?.tgl_jatuh_tempo_spp || 10;

    const bulanIndexMap = {
      januari: 1,
      februari: 2,
      maret: 3,
      april: 4,
      mei: 5,
      juni: 6,
      juli: 7,
      agustus: 8,
      september: 9,
      oktober: 10,
      november: 11,
      desember: 12,
    };

    for (const [namaBulan, idx] of Object.entries(bulanIndexMap)) {
      if (p.includes(namaBulan)) {
        if (idx < curMonth) return true; // Bulan lalu pasti tunggakan
        if (idx === curMonth && curDay > dueDay) return true; // Bulan ini jika lewat tanggal jatuh tempo
        return false;
      }
    }
    return (
      p.includes("juli 2026") ||
      p.includes("agustus 2026") ||
      p.includes("september 2026") ||
      p.includes("oktober 2026")
    );
  };

  // Toggle Checkbox 1 Tagihan
  const handleToggleBill = (bill) => {
    setSelectedPayMap((prev) => {
      const next = { ...prev };
      if (next[bill.id] !== undefined) {
        delete next[bill.id];
      } else {
        next[bill.id] = Math.round(parseFloat(bill.sisa_tagihan || 0));
      }
      return next;
    });
  };

  // Ubah Nominal Bayar (Cicilan / Sebagian) pada Input Baris
  const handleChangeNominalBayar = (billId, maxSisa, rawVal) => {
    const parsed =
      typeof rawVal === "string"
        ? parseNumberFromFormatted(rawVal)
        : parseFloat(rawVal) || 0;
    const num = Math.max(0, Math.min(maxSisa, parsed));
    setSelectedPayMap((prev) => ({
      ...prev,
      [billId]: num,
    }));
  };

  // Pilih Semua SPP Bulanan
  const allBulananSelected =
    tagihanBulanan.length > 0 &&
    tagihanBulanan.every((b) => selectedPayMap[b.id] !== undefined);

  const handleToggleAllBulanan = () => {
    setSelectedPayMap((prev) => {
      const next = { ...prev };
      if (allBulananSelected) {
        tagihanBulanan.forEach((b) => delete next[b.id]);
      } else {
        tagihanBulanan.forEach((b) => {
          next[b.id] = Math.round(parseFloat(b.sisa_tagihan || 0));
        });
      }
      return next;
    });
  };

  // Pilih N Bulan Pertama / Kedepan SPP Bulanan (misal 3 bulan atau semua)
  const handleSelectMonthsCount = (count) => {
    setSelectedPayMap((prev) => {
      const next = { ...prev };
      // Bersihkan seleksi SPP bulanan dulu
      tagihanBulanan.forEach((b) => delete next[b.id]);
      const targetBills =
        count === "all" ? tagihanBulanan : tagihanBulanan.slice(0, count);
      targetBills.forEach((b) => {
        next[b.id] = Math.round(parseFloat(b.sisa_tagihan || 0));
      });
      return next;
    });
  };

  // Pilih Semua Tagihan Bebas (Non-Bulanan)
  const allBebasSelected =
    tagihanBebas.length > 0 &&
    tagihanBebas.every((b) => selectedPayMap[b.id] !== undefined);

  const handleToggleAllBebas = () => {
    setSelectedPayMap((prev) => {
      const next = { ...prev };
      if (allBebasSelected) {
        tagihanBebas.forEach((b) => delete next[b.id]);
      } else {
        tagihanBebas.forEach((b) => {
          next[b.id] = Math.round(parseFloat(b.sisa_tagihan || 0));
        });
      }
      return next;
    });
  };

  // Hitung Total Pembayaran yang Dicentang
  const selectedIds = Object.keys(selectedPayMap);
  const totalSelectedBayar = selectedIds.reduce(
    (acc, id) => acc + (parseFloat(selectedPayMap[id]) || 0),
    0,
  );

  // Eksekusi Pembayaran Langsung (Kasir)
  const handleProsesPembayaranKasir = async () => {
    if (selectedIds.length === 0 || totalSelectedBayar <= 0) {
      showError(
        "Pilih Tagihan",
        "Centang minimal 1 tagihan dan pastikan nominal bayar lebih dari Rp 0.",
      );
      return;
    }

    const isTransfer = metodeBayarKasir.includes("Transfer");
    const selectedRek = isTransfer
      ? rekeningTujuanList.find(
          (r) => String(r.id) === String(selectedRekeningKasirId),
        )
      : null;

    if (isTransfer && !selectedRek) {
      showError(
        "Pilih Bank & Rekening",
        "Wajib memilih Bank & Rekening tujuan terlebih dahulu untuk pembayaran Transfer Bank.",
      );
      return;
    }

    const isPendingTransfer = metodeBayarKasir === "Transfer Bank (Pending)";
    const rekText = selectedRek
      ? ` ke ${selectedRek.nama_bank} - ${selectedRek.nomor_rekening} (a.n. ${selectedRek.atas_nama})`
      : "";
    const ok = await showConfirm(
      isPendingTransfer
        ? "Catat Menunggu Transfer?"
        : "Konfirmasi Pembayaran Santri",
      isPendingTransfer
        ? `Catat ${selectedIds.length} item tagihan sejumlah ${formatRupiah(totalSelectedBayar)} sebagai Pending Transfer${rekText}? Tagihan belum lunas & belum masuk kas sebelum dikonfirmasi.`
        : `Proses pembayaran ${selectedIds.length} item tagihan sejumlah ${formatRupiah(totalSelectedBayar)} via ${metodeBayarKasir}${rekText}?`,
      isPendingTransfer ? "Ya, Catat Pending" : "Ya, Proses Pembayaran",
      "Batal",
    );
    if (!ok) return;

    try {
      setProcessingPay(true);
      const itemsPayload = selectedIds.map((id) => ({
        tagihan_id: parseInt(id),
        nominal: parseFloat(selectedPayMap[id]) || 0,
      }));

      const metodePayload = metodeBayarKasir.includes("QRIS")
        ? "QRIS"
        : isTransfer
          ? "Transfer"
          : "Tunai";

      const res = await axios.post("/api/keuangan/admin/bayar-langsung", {
        santri_id: parseInt(selectedSantriId),
        metode_pembayaran: metodePayload,
        channel_pembayaran: metodeBayarKasir,
        rekening_tujuan_id: isTransfer && selectedRek ? selectedRek.id : null,
        status_pembayaran: isPendingTransfer ? "Pending" : "Berhasil",
        items: itemsPayload,
      });

      if (res.data?.success) {
        if (res.data?.data?.status_pembayaran === "Pending") {
          toastSuccess("Transfer Pending Tercatat");
        } else {
          toastSuccess(
            `Pembayaran Berhasil! (${res.data.data?.kuitansi_nomor || "Tersimpan"})`,
          );
        }
        setSelectedPayMap({});
        await fetchSantriTagihan(selectedSantriId);
        await fetchRekap();
      }
    } catch (err) {
      showError(
        "Gagal Memproses Pembayaran",
        err.response?.data?.message || err.message,
      );
    } finally {
      setProcessingPay(false);
    }
  };

  const handleKonfirmasiTransferPendingAdmin = async (trx) => {
    const ok = await showConfirm(
      "Konfirmasi Transfer Masuk?",
      `Verifikasi transfer ${trx.nomor_transaksi} sebesar ${formatRupiah(trx.total_bayar)} atas nama ${trx.nama_santri}? Tagihan akan dilunasi dan tercatat di Kas Masuk Sah.`,
      "Ya, Sudah Masuk",
      "Batal",
    );
    if (!ok) return;

    try {
      setProcessingPay(true);
      const res = await axios.post("/api/keuangan/wali/verifikasi", {
        transaksi_id: trx.id,
        nomor_transaksi: trx.nomor_transaksi,
      });
      if (res.data?.success) {
        toastSuccess(
          "Transfer Dikonfirmasi!",
          "Pembayaran sah masuk kas & kuitansi diterbitkan.",
        );
        if (selectedSantriId) await fetchSantriTagihan(selectedSantriId);
        await fetchRekap();
      }
    } catch (err) {
      showError("Gagal Konfirmasi", err.response?.data?.message || err.message);
    } finally {
      setProcessingPay(false);
    }
  };

  const handleBatalkanPendingAdmin = async (trx) => {
    const ok = await showConfirm(
      "Batalkan Transfer Pending?",
      `Batalkan ${trx.nomor_transaksi} atas nama ${trx.nama_santri}?`,
      "Ya, Batalkan",
      "Tidak",
    );
    if (!ok) return;

    try {
      setProcessingPay(true);
      const res = await axios.post("/api/keuangan/wali/batal", {
        transaksi_id: trx.id,
        nomor_transaksi: trx.nomor_transaksi,
      });
      if (res.data?.success) {
        toastSuccess(
          "Transaksi Dibatalkan",
          "Transaksi pending berhasil dibatalkan.",
        );
        if (selectedSantriId) await fetchSantriTagihan(selectedSantriId);
        await fetchRekap();
      }
    } catch (err) {
      showError("Gagal Batalkan", err.response?.data?.message || err.message);
    } finally {
      setProcessingPay(false);
    }
  };

  const isSantriMatchJenjang = (s, jenjang) => {
    if (!jenjang || jenjang === "Semua") return true;
    const jUpper = String(jenjang).toUpperCase();
    const namaSek = String(s.nama_sekolah || "").toUpperCase();
    const sekJenj = String(s.sekolah_jenjang || s.jenjang || "").toUpperCase();
    const tktSek = String(s.tingkat_sekolah || "").toUpperCase();
    if (jUpper === "KULIAH") {
      return (
        sekJenj === "KULIAH" ||
        namaSek.includes("KULIAH") ||
        namaSek.includes("PERGURUAN TINGGI") ||
        namaSek.includes("MAHASISWA") ||
        tktSek.includes("KULIAH")
      );
    }
    return namaSek.includes(jUpper) || sekJenj === jUpper;
  };

  const countSantriByJenjang = (jenjang) => {
    if (!jenjang) return santriList.length;
    return santriList.filter((s) => isSantriMatchJenjang(s, jenjang)).length;
  };

  // Handler Buka Modal Generate Tagihan SPP Bulanan
  const openGenerateModal = () => {
    const defaultKomp =
      (dataRekap.komponenBiaya || []).find((k) => k.kategori === "Bulanan") ||
      dataRekap.komponenBiaya?.[0];
    setAutoGenForm((prev) => ({
      ...prev,
      filter_kamar: "",
      komponen_id:
        prev.komponen_id || (defaultKomp ? String(defaultKomp.id) : ""),
    }));
    setIsGenerateModalOpen(true);
  };

  // Handler Submit Form Generate Tagihan SPP Bulanan
  const handleSubmitAutoGenerate = async (e) => {
    e.preventDefault();
    if (!autoGenForm.komponen_id) {
      showError(
        "Pilih Pos & Tarif",
        "Silakan pilih Pos & Tarif Pembayaran terlebih dahulu.",
      );
      return;
    }

    const selKomp = (dataRekap.komponenBiaya || []).find(
      (k) => String(k.id) === String(autoGenForm.komponen_id),
    );
    const rentangLabel =
      autoGenForm.mode_generasi === "sekali_bayar"
        ? `${(autoGenForm.periode_label || "TA 2026/2027").trim()} (Sekali Bayar)`
        : autoGenForm.mode_generasi === "single"
          ? `${NAMA_BULAN_MAP[autoGenForm.bulan_mulai]} ${autoGenForm.tahun_mulai}`
          : `${NAMA_BULAN_MAP[autoGenForm.bulan_mulai]} ${autoGenForm.tahun_mulai} s/d ${NAMA_BULAN_MAP[autoGenForm.bulan_selesai]} ${autoGenForm.tahun_selesai}`;

    const jenjangLabel = !autoGenForm.filter_sekolah
      ? "Semua Sekolah (SMP, SMA, SMK, Kuliah)"
      : autoGenForm.filter_sekolah === "Kuliah"
        ? "Kuliah"
        : `${autoGenForm.filter_sekolah} Nurul Wafa`;
    const targetCount = countSantriByJenjang(autoGenForm.filter_sekolah);
    const filterLabel = `Santri ${jenjangLabel} (${targetCount} Santri)`;

    const ok = await showConfirm(
      "Konfirmasi Generate Tagihan",
      `Buat tagihan "${selKomp?.nama_komponen || "SPP"}" (${formatRupiah(selKomp?.nominal_default || 0)}) periode ${rentangLabel} untuk ${filterLabel}? Tagihan yang sudah ada akan dilewati (tidak duplikat).`,
      "Ya, Generate Sekarang",
      "Batal",
    );
    if (!ok) return;

    try {
      setGeneratingAuto(true);
      const res = await axios.post("/api/keuangan/admin/generate-auto", {
        komponen_id: parseInt(autoGenForm.komponen_id),
        mode_generasi: autoGenForm.mode_generasi,
        bulan_mulai: parseInt(autoGenForm.bulan_mulai),
        tahun_mulai: parseInt(autoGenForm.tahun_mulai),
        bulan_selesai: parseInt(autoGenForm.bulan_selesai),
        tahun_selesai: parseInt(autoGenForm.tahun_selesai),
        periode_label: autoGenForm.periode_label || "TA 2026/2027",
        jatuh_tempo_custom: autoGenForm.jatuh_tempo_sekali || "",
        filter_kamar: "",
        filter_sekolah: autoGenForm.filter_sekolah,
      });

      if (res.data?.success) {
        toastSuccess("Generate Berhasil!", res.data.message);
        if (selectedSantriId) await fetchSantriTagihan(selectedSantriId);
        await fetchRekap();
        setIsGenerateModalOpen(false);
      }
    } catch (err) {
      showError(
        "Gagal Generate Tagihan",
        err.response?.data?.message || err.message,
      );
    } finally {
      setGeneratingAuto(false);
    }
  };

  // Handlers Modal Buat / Edit Tagihan Custom
  const openAddTagihan = () => {
    const firstKomp = dataRekap.komponenBiaya?.[0];
    const isBulanan = !firstKomp || firstKomp.kategori === "Bulanan";
    const defaultPeriode = isBulanan
      ? "November 2026"
      : "TA 2026/2027 (Satu Kali Bayar)";
    setFormMode("add");
    setModalFilterTipe("Semua");
    setSkemaBayar("belum");
    setMetodeBayarForm("Tunai / Kasir");
    setFormTagihan({
      ...initialFormTagihan,
      santri_id: selectedSantriId || santriList[0]?.id || "",
      komponen_id: firstKomp?.id ? String(firstKomp.id) : "",
      judul_tagihan: firstKomp
        ? `${firstKomp.nama_komponen} - ${defaultPeriode}`
        : "",
      periode_bulan: defaultPeriode,
      total_tagihan: firstKomp
        ? String(parseFloat(firstKomp.nominal_default || 0))
        : "",
      sudah_dibayar: "0",
    });
    setIsModalOpen(true);
  };

  const openEditTagihan = (item) => {
    const tot = parseFloat(item.total_tagihan || 0);
    const dib = parseFloat(item.sudah_dibayar || 0);
    setFormMode("edit");
    setModalFilterTipe("Semua");
    setSkemaBayar(
      dib >= tot && tot > 0 ? "lunas" : dib > 0 ? "cicil" : "belum",
    );
    setMetodeBayarForm("Tunai / Kasir");
    setFormTagihan({
      id: item.id,
      santri_id: item.santri_id || selectedSantriId,
      komponen_id: item.komponen_id ? String(item.komponen_id) : "",
      judul_tagihan: item.judul_tagihan || "",
      total_tagihan: String(tot),
      sudah_dibayar: String(dib),
      periode_bulan: item.periode_bulan || "November 2026",
      jatuh_tempo: item.jatuh_tempo
        ? String(item.jatuh_tempo).slice(0, 10)
        : new Date().toISOString().slice(0, 10),
      status: item.status || "Belum Dibayar",
    });
    setIsModalOpen(true);
  };

  const handleSimpanTagihan = async (e) => {
    e.preventDefault();
    if (
      !formTagihan.santri_id ||
      !formTagihan.komponen_id ||
      !formTagihan.total_tagihan
    ) {
      showError(
        "Validasi Gagal",
        "Santri, Komponen Biaya, dan Nominal wajib diisi",
      );
      return;
    }

    const selKomp = (dataRekap.komponenBiaya || []).find(
      (k) => String(k.id) === String(formTagihan.komponen_id),
    );
    const autoJudul = selKomp
      ? selKomp.nama_komponen
      : formTagihan.judul_tagihan;

    const totalNum = Math.max(0, parseFloat(formTagihan.total_tagihan) || 0);
    const dibayarNum =
      skemaBayar === "lunas"
        ? totalNum
        : skemaBayar === "belum"
          ? 0
          : Math.min(
              totalNum,
              Math.max(0, parseFloat(formTagihan.sudah_dibayar) || 0),
            );

    const payload = {
      ...formTagihan,
      judul_tagihan: autoJudul,
      total_tagihan: totalNum,
      sudah_dibayar: dibayarNum,
      metode_pembayaran: metodeBayarForm,
    };

    try {
      setSubmitting(true);
      if (formMode === "add") {
        await axios.post("/api/keuangan/admin/tagihan", payload);
        toastSuccess("Berhasil!", "Tagihan baru berhasil diterbitkan");
      } else {
        await axios.put(
          `/api/keuangan/admin/tagihan/${formTagihan.id}`,
          payload,
        );
        toastSuccess("Berhasil!", "Data tagihan berhasil diperbarui");
      }
      setIsModalOpen(false);
      await fetchSantriTagihan(formTagihan.santri_id);
      await fetchRekap();
    } catch (err) {
      showError("Gagal", err.response?.data?.message || err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteTagihan = (item) => {
    setDeletePinModal({
      isOpen: true,
      mode: "single",
      targetItem: item,
      scope: "belum_dibayar",
      pin: "",
      showPin: false,
      error: "",
      submitting: false,
    });
  };

  const handleOpenDeleteAllModal = () => {
    setDeletePinModal({
      isOpen: true,
      mode: "all",
      targetItem: null,
      scope: "belum_dibayar",
      pin: "",
      showPin: false,
      error: "",
      submitting: false,
    });
  };

  const handleOpenCancelTransaksiModal = (trx) => {
    setDeletePinModal({
      isOpen: true,
      mode: "transaksi",
      targetItem: trx,
      scope: "belum_dibayar",
      pin: "",
      showPin: false,
      error: "",
      submitting: false,
    });
  };

  const handleConfirmDeleteWithPin = async (e) => {
    e?.preventDefault();
    const cleanPin = String(deletePinModal.pin || "").trim();
    if (cleanPin.length < 4) {
      setDeletePinModal((prev) => ({
        ...prev,
        error: "Masukkan minimal 4 digit PIN keamanan terlebih dahulu.",
      }));
      return;
    }

    setDeletePinModal((prev) => ({ ...prev, submitting: true, error: "" }));
    try {
      let res;
      if (deletePinModal.mode === "transaksi") {
        res = await axios.delete(
          `/api/keuangan/admin/transaksi-tunai/${deletePinModal.targetItem.id}`,
          {
            data: { pin: cleanPin, require_pin: true },
            headers: { "X-Delete-Pin": cleanPin },
          },
        );
        if (detailTrxModal.trx?.id === deletePinModal.targetItem.id) {
          setDetailTrxModal({
            isOpen: false,
            loading: false,
            trx: null,
            items: [],
          });
        }
      } else if (deletePinModal.mode === "single") {
        res = await axios.delete(
          `/api/keuangan/admin/tagihan/${deletePinModal.targetItem.id}`,
          {
            data: { pin: cleanPin },
            headers: { "X-Delete-Pin": cleanPin },
          },
        );
      } else {
        const payload = {
          pin: cleanPin,
          scope: deletePinModal.scope,
        };
        if (deletePinModal.scope === "filter") {
          payload.ids = filteredSemuaTagihan.map((t) => t.id);
        }
        res = await axios.post(
          "/api/keuangan/admin/tagihan/hapus-semua",
          payload,
        );
      }

      setDeletePinModal({
        isOpen: false,
        mode: "single",
        targetItem: null,
        scope: "belum_dibayar",
        pin: "",
        showPin: false,
        error: "",
        submitting: false,
      });
      toastSuccess(
        res?.data?.message ||
          (deletePinModal.mode === "transaksi"
            ? "Transaksi berhasil dibatalkan"
            : "Tagihan berhasil dihapus"),
      );
      if (selectedSantriId) await fetchSantriTagihan(selectedSantriId);
      await fetchRekap();
    } catch (err) {
      setDeletePinModal((prev) => ({
        ...prev,
        pin: "",
        submitting: false,
        error:
          err.response?.data?.message ||
          err.message ||
          "Gagal memproses pembatalan/penghapusan",
      }));
    }
  };

  const handleSavePinSettings = async (e) => {
    e?.preventDefault();
    const pinLama = String(pinSettingsModal.pin_lama || "").trim();
    const pinBaru = String(pinSettingsModal.pin_baru || "").trim();
    const konfirmasi = String(pinSettingsModal.konfirmasi_pin || "").trim();

    if (!pinLama) {
      setPinSettingsModal((prev) => ({
        ...prev,
        error: "PIN saat ini wajib diisi.",
      }));
      return;
    }
    if (!/^\d{4,8}$/.test(pinBaru)) {
      setPinSettingsModal((prev) => ({
        ...prev,
        error: "PIN baru harus 4 sampai 8 digit angka.",
      }));
      return;
    }
    if (pinBaru !== konfirmasi) {
      setPinSettingsModal((prev) => ({
        ...prev,
        error: "Konfirmasi PIN baru tidak sama.",
      }));
      return;
    }

    setPinSettingsModal((prev) => ({ ...prev, saving: true, error: "" }));
    try {
      await axios.post("/api/keuangan/admin/pin-hapus", {
        pin_lama: pinLama,
        pin_baru: pinBaru,
      });
      setPinStatus({ has_custom_pin: true });
      setPinSettingsModal({
        isOpen: false,
        pin_lama: "",
        pin_baru: "",
        konfirmasi_pin: "",
        showPin: false,
        error: "",
        saving: false,
      });
      toastSuccess("PIN keamanan hapus tagihan berhasil disimpan");
    } catch (err) {
      setPinSettingsModal((prev) => ({
        ...prev,
        saving: false,
        error:
          err.response?.data?.message || err.message || "Gagal menyimpan PIN",
      }));
    }
  };

  // Rincian Awal Masuk & Komponen Biaya Handlers
  const resolveKelompokKomponen = (k = {}) => {
    if (k.kelompok_komponen && String(k.kelompok_komponen).trim())
      return String(k.kelompok_komponen).trim();
    if (k.kategori === "Bulanan") return "SPP Rutin (Bulanan)";
    const low = String(k.nama_komponen || "").toLowerCase();
    if (low.includes("adm sekolah")) return "Adm Sekolah";
    if (low.includes("adm pesantren")) return "Adm Pesantren";
    return "Biaya Masuk";
  };

  const resolveJenjangKomponen = (k = {}) => {
    const raw = String(k.jenjang || "").trim();
    if (raw) {
      const low = raw.toLowerCase();
      if (low === "smp") return "SMP";
      if (low === "sma") return "SMA";
      if (low === "smk") return "SMK";
      if (low === "kuliah") return "Kuliah";
      if (low === "semua") return "Semua";
    }
    const namaLow = String(k.nama_komponen || "").toLowerCase();
    if (namaLow.includes("smp")) return "SMP";
    if (namaLow.includes("sma")) return "SMA";
    if (namaLow.includes("smk")) return "SMK";
    if (namaLow.includes("kuliah") || namaLow.includes("mahasiswa"))
      return "Kuliah";
    return "Semua";
  };

  const resetFormKomponen = (keepMaster = false) => {
    setEditingKompId(null);
    setFormKomponen((prev) => ({
      master_komponen_id: keepMaster ? prev.master_komponen_id : "",
      kode_grup_komponen: keepMaster ? prev.kode_grup_komponen : "",
      kelompok_komponen: keepMaster ? prev.kelompok_komponen : "Umum",
      jenjang: "Semua",
      nama_komponen: "",
      kategori: "Biaya Masuk",
      nominal_default: "",
      deskripsi: "",
    }));
  };

  const resetFormMasterKomp = () => {
    setEditingMasterKompId(null);
    setFormMasterKomp({ kode_komponen: "", nama_komponen: "" });
  };

  const handleSimpanMasterKomp = async (e) => {
    e.preventDefault();
    const kodeClean = (formMasterKomp.kode_komponen || "").trim().toUpperCase();
    const namaClean = (formMasterKomp.nama_komponen || "").trim();
    if (!kodeClean || !namaClean) {
      showError("Perhatian", "Kode komponen dan nama komponen wajib diisi");
      return;
    }
    try {
      setSavingMasterKomp(true);
      if (editingMasterKompId) {
        await axios.put(
          `/api/keuangan/admin/master-komponen/${editingMasterKompId}`,
          { kode_komponen: kodeClean, nama_komponen: namaClean },
        );
        if (String(formKomponen.master_komponen_id) === String(editingMasterKompId)) {
          setFormKomponen((prev) => ({
            ...prev,
            kode_grup_komponen: kodeClean,
            kelompok_komponen: namaClean,
          }));
        }
        toastSuccess("Berhasil!", "Kode komponen berhasil diperbarui");
      } else {
        const res = await axios.post("/api/keuangan/admin/master-komponen", {
          kode_komponen: kodeClean,
          nama_komponen: namaClean,
        });
        const created = res?.data?.data;
        if (created?.id && !formKomponen.master_komponen_id) {
          setFormKomponen((prev) => ({
            ...prev,
            master_komponen_id: String(created.id),
            kode_grup_komponen: created.kode_komponen || kodeClean,
            kelompok_komponen: created.nama_komponen || namaClean,
          }));
        }
        toastSuccess("Berhasil!", "Kode komponen berhasil ditambahkan");
      }
      resetFormMasterKomp();
      await fetchRekap();
    } catch (err) {
      showError("Gagal", err.response?.data?.message || err.message);
    } finally {
      setSavingMasterKomp(false);
    }
  };

  const handleDeleteMasterKomp = async (mk) => {
    const ok = await showConfirm(
      "Hapus Kode Komponen?",
      `Hapus kode "${mk.kode_komponen} - ${mk.nama_komponen}" dari database?`,
      "Ya, Hapus",
    );
    if (!ok) return;
    try {
      await axios.delete(`/api/keuangan/admin/master-komponen/${mk.id}`);
      if (editingMasterKompId === mk.id) resetFormMasterKomp();
      if (String(formKomponen.master_komponen_id) === String(mk.id)) {
        setFormKomponen((prev) => ({
          ...prev,
          master_komponen_id: "",
          kode_grup_komponen: "",
          kelompok_komponen: "Umum",
        }));
      }
      toastSuccess("Dihapus", "Kode komponen berhasil dihapus");
      await fetchRekap();
    } catch (err) {
      showError("Gagal", err.response?.data?.message || err.message);
    }
  };

  const handleSimpanKomponen = async (e) => {
    e.preventDefault();
    if (
      !formKomponen.nama_komponen.trim() ||
      formKomponen.nominal_default === ""
    )
      return;
    const masterList = dataRekap.masterKomponenList || [];
    const selMk = masterList.find(
      (m) => String(m.id) === String(formKomponen.master_komponen_id),
    );
    if (!selMk && masterList.length > 0 && !editingKompId) {
      showError("Perhatian", "Pilih Kode Komponen terlebih dahulu");
      return;
    }
    try {
      setSavingKomp(true);
      const lowNama = formKomponen.nama_komponen.trim().toLowerCase();
      const inferredKategori =
        lowNama.includes("spp") || lowNama.includes("bulanan")
          ? "Bulanan"
          : "Biaya Masuk";
      const payload = {
        ...formKomponen,
        master_komponen_id: selMk
          ? selMk.id
          : formKomponen.master_komponen_id || null,
        kode_grup_komponen: selMk
          ? selMk.kode_komponen
          : formKomponen.kode_grup_komponen || "",
        kelompok_komponen: selMk
          ? selMk.nama_komponen
          : formKomponen.kelompok_komponen || "Umum",
        jenjang: "Semua",
        kategori: inferredKategori,
        nama_komponen: formKomponen.nama_komponen.trim(),
        nominal_default: parseFloat(formKomponen.nominal_default) || 0,
        deskripsi: (formKomponen.deskripsi || "").trim(),
      };
      if (editingKompId) {
        await axios.put(
          `/api/keuangan/admin/komponen/${editingKompId}`,
          payload,
        );
        toastSuccess("Berhasil!", "Komponen biaya diperbarui di database");
      } else {
        await axios.post("/api/keuangan/admin/komponen", payload);
        toastSuccess("Berhasil!", "Komponen biaya ditambahkan ke database");
      }
      resetFormKomponen(!editingKompId);
      await fetchRekap();
    } catch (err) {
      showError("Gagal", err.response?.data?.message || err.message);
    } finally {
      setSavingKomp(false);
    }
  };

  const handleDeleteKomponen = async (k) => {
    const ok = await showConfirm(
      "Hapus Pos Biaya?",
      `Hapus pos "${k.nama_komponen}" dari database?`,
      "Ya, Hapus",
    );
    if (!ok) return;
    try {
      await axios.delete(`/api/keuangan/admin/komponen/${k.id}`);
      if (editingKompId === k.id) resetFormKomponen();
      toastSuccess("Dihapus", "Pos biaya dihapus");
      await fetchRekap();
    } catch (err) {
      showError("Gagal", err.message);
    }
  };

  // Filter santri untuk autocomplete search bar
  const openYatimModal = (defaultTab = "pilih") => {
    setYatimModalTab(defaultTab);
    setYatimSearch("");
    setSelectedYatimIds([]);
    setYatimDeleteMode("semua");
    setYatimPin("");
    setYatimShowPin(false);
    setYatimError("");
    setIsYatimModalOpen(true);
    fetchAnakYatimList();
  };

  const toggleYatimSantri = (santriId) => {
    const idStr = String(santriId);
    setSelectedYatimIds((prev) =>
      prev.includes(idStr)
        ? prev.filter((id) => id !== idStr)
        : [...prev, idStr],
    );
  };

  const handleSubmitYatimDelete = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (selectedYatimIds.length === 0) {
      setYatimError("Pilih minimal 1 santri Anak Yatim terlebih dahulu.");
      return;
    }
    const cleanPin = String(yatimPin || "").trim();
    if (!cleanPin) {
      setYatimError("Masukkan PIN keamanan hapus tagihan.");
      return;
    }
    try {
      setYatimSubmitting(true);
      setYatimError("");
      const idsNum = selectedYatimIds.map((v) => Number(v));
      const res = await axios.post(
        "/api/keuangan/admin/anak-yatim/hapus-tagihan",
        {
          santri_ids: idsNum,
          mode: yatimDeleteMode,
          pin: cleanPin,
        },
      );
      toastSuccess(
        res?.data?.message ||
          "Santri berhasil ditandai Anak Yatim & tagihan dihapus.",
      );
      const affectedSelected =
        selectedSantriId && selectedYatimIds.includes(String(selectedSantriId));
      setSelectedYatimIds([]);
      setYatimPin("");
      setYatimShowPin(false);
      setYatimModalTab("daftar");
      await fetchAnakYatimList();
      await fetchRekap();
      if (affectedSelected) {
        await fetchSantriTagihan(selectedSantriId);
      }
    } catch (err) {
      setYatimPin("");
      setYatimError(
        err.response?.data?.message ||
          err.message ||
          "Gagal memproses bebas tagihan Anak Yatim.",
      );
    } finally {
      setYatimSubmitting(false);
    }
  };

  const handleUnsetYatim = async (item) => {
    if (!item?.id) return;
    const confirmed = await showConfirm(
      "Cabut Status Anak Yatim?",
      `Status Anak Yatim untuk ${item.nama_santri} (${item.nis || "-"}) akan dicabut. Santri akan kembali ikut pada Generate Tagihan massal berikutnya.`,
    );
    if (!confirmed) return;
    try {
      const res = await axios.delete(
        `/api/keuangan/admin/anak-yatim/${item.id}`,
      );
      toastSuccess(
        res?.data?.message || "Status Anak Yatim santri berhasil dicabut.",
      );
      await fetchAnakYatimList();
    } catch (err) {
      showError(
        "Gagal Mencabut Status",
        err.response?.data?.message ||
          err.message ||
          "Terjadi kesalahan saat mencabut status Anak Yatim.",
      );
    }
  };

  const handleQuickSelectYatimForClear = (santriId) => {
    setSelectedYatimIds([String(santriId)]);
    setYatimDeleteMode("semua");
    setYatimPin("");
    setYatimError("");
    setYatimModalTab("pilih");
  };

  const anakYatimIdSet = new Set(anakYatimList.map((y) => String(y.id)));

  const filteredYatimCandidates = santriList.filter((s) => {
    if (!yatimSearch.trim()) return true;
    const q = yatimSearch.toLowerCase();
    return (
      (s.nama_santri || "").toLowerCase().includes(q) ||
      (s.nis || "").toLowerCase().includes(q) ||
      (s.nama_sekolah || "").toLowerCase().includes(q) ||
      (s.nama_asrama || "").toLowerCase().includes(q)
    );
  });

  const filteredSantriDropdown = santriList.filter((s) => {
    if (filterSekolahKasir !== "Semua") {
      if (!isSantriMatchJenjang(s, filterSekolahKasir)) return false;
    }
    if (!santriSearchText.trim()) return true;
    const q = santriSearchText.toLowerCase();
    return (
      (s.nama_santri || "").toLowerCase().includes(q) ||
      (s.nis || "").toLowerCase().includes(q) ||
      (s.nama_asrama || "").toLowerCase().includes(q) ||
      (s.nama_sekolah || "").toLowerCase().includes(q) ||
      (s.tingkat_sekolah || "").toLowerCase().includes(q)
    );
  });

  const activeSantriObj =
    santriList.find((s) => String(s.id) === String(selectedSantriId)) ||
    santriProfile ||
    {};
  const totalUnpaidCount = tagihanBulanan.length + tagihanBebas.length;

  const filteredSemuaTagihan = (dataRekap.semuaTagihan || []).filter((t) => {
    if (!rekapSearch.trim()) return true;
    const q = rekapSearch.toLowerCase();
    return (
      (t.nama_santri || "").toLowerCase().includes(q) ||
      (t.nis || "").toLowerCase().includes(q) ||
      (t.judul_tagihan || "").toLowerCase().includes(q) ||
      (t.kode_tagihan || "").toLowerCase().includes(q)
    );
  });

  return (
    <div style={{ paddingBottom: selectedIds.length > 0 ? "96px" : "24px" }}>
      {/* 1. TITLE STRIP */}
      <div className="page-title-strip">
        <div className="page-title-left">
          <CreditCard
            size={22}
            className="page-title-icon"
            style={{ color: "#0284c7" }}
          />
          <div>
            <h2>Keuangan & Tagihan Santri</h2>
            <p>
              Kasir pembayaran SPP bulanan, tagihan bebas, auto-generate tagihan
              rutin, dan riwayat transaksi
            </p>
          </div>
        </div>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => {
              if (selectedSantriId) fetchSantriTagihan(selectedSantriId);
              fetchRekap();
            }}
          >
            <RotateCw
              size={13}
              className={
                loadingRekap || loadingSantriBill ? "animate-spin" : ""
              }
            />{" "}
            Refresh
          </button>
          <button
            type="button"
            className="btn"
            style={{
              display: "flex",
              alignItems: "center",
              gap: "6px",
              background: "#fff1f2",
              color: "#be123c",
              border: "1px solid #fecdd3",
              padding: "6px 14px",
              borderRadius: "6px",
              fontSize: "0.8rem",
              fontWeight: 700,
              cursor: "pointer",
            }}
            onClick={() => openYatimModal("pilih")}
          >
            <Heart size={14} /> Bebas Tagihan Anak Yatim
            {anakYatimList.length > 0 && (
              <span
                style={{
                  background: "#be123c",
                  color: "#ffffff",
                  borderRadius: "999px",
                  padding: "1px 7px",
                  fontSize: "0.7rem",
                  fontWeight: 800,
                }}
              >
                {anakYatimList.length}
              </span>
            )}
          </button>
          <button
            type="button"
            className="btn"
            style={{
              display: "flex",
              alignItems: "center",
              gap: "6px",
              background: "#059669",
              color: "#ffffff",
              border: "none",
              padding: "6px 14px",
              borderRadius: "6px",
              fontSize: "0.8rem",
              fontWeight: 700,
              cursor: "pointer",
            }}
            onClick={openGenerateModal}
          >
            <RotateCw size={14} /> Generate Tagihan
          </button>
        </div>
      </div>

      {/* 2. TAB FILTER BAR */}
      <div className="tab-filter-bar">
        <button
          className={`tab-btn ${viewMode === "kasir" ? "active" : ""}`}
          onClick={() => setViewMode("kasir")}
        >
          <CreditCard size={14} /> Pembayaran
        </button>
        <button
          className={`tab-btn ${viewMode === "rekap" ? "active" : ""}`}
          onClick={() => {
            setViewMode("rekap");
            fetchRekap();
          }}
        >
          <Layers size={14} /> Rekap Tagihan
        </button>
      </div>

      {/* =========================================================================
          MODAL: GENERATE TAGIHAN SPP BULANAN (FULL SCREEN WORKBENCH)
      ========================================================================= */}
      {isGenerateModalOpen &&
        (() => {
          const selectedKomp =
            (dataRekap.komponenBiaya || []).find(
              (k) => String(k.id) === String(autoGenForm.komponen_id),
            ) || null;
          const targetCount = countSantriByJenjang(autoGenForm.filter_sekolah);
          const targetLabel =
            autoGenForm.filter_sekolah === "Kuliah"
              ? "Kuliah"
              : autoGenForm.filter_sekolah
                ? `${autoGenForm.filter_sekolah} Nurul Wafa`
                : "Semua Sekolah";
          const rawLoopMonths =
            (Number(autoGenForm.tahun_selesai) -
              Number(autoGenForm.tahun_mulai)) *
              12 +
            (Number(autoGenForm.bulan_selesai) -
              Number(autoGenForm.bulan_mulai)) +
            1;
          const jumlahPeriode =
            autoGenForm.mode_generasi === "looping"
              ? Math.max(1, Number.isFinite(rawLoopMonths) ? rawLoopMonths : 1)
              : 1;
          const periodeSummary =
            autoGenForm.mode_generasi === "sekali_bayar"
              ? autoGenForm.periode_label || "Sekali Bayar"
              : autoGenForm.mode_generasi === "single"
                ? `${NAMA_BULAN_MAP[autoGenForm.bulan_mulai] || autoGenForm.bulan_mulai} ${autoGenForm.tahun_mulai}`
                : `${NAMA_BULAN_MAP[autoGenForm.bulan_mulai] || autoGenForm.bulan_mulai} ${autoGenForm.tahun_mulai} – ${NAMA_BULAN_MAP[autoGenForm.bulan_selesai] || autoGenForm.bulan_selesai} ${autoGenForm.tahun_selesai}`;
          const nominalSatuan = Number(selectedKomp?.nominal_default || 0);
          const estimasiJumlahTagihan = targetCount * jumlahPeriode;
          const estimasiTotalNominal = estimasiJumlahTagihan * nominalSatuan;

          const jenjangOptions = [
            {
              value: "",
              label: "Semua Sekolah (SMP, SMA, SMK, Kuliah)",
              shortLabel: "Semua",
              count: santriList.length,
              sublabel: `${santriList.length} Santri`,
            },
            {
              value: "SMP",
              label: "SMP Nurul Wafa",
              shortLabel: "SMP",
              count: countSantriByJenjang("SMP"),
              sublabel: `${countSantriByJenjang("SMP")} Santri`,
            },
            {
              value: "SMA",
              label: "SMA Nurul Wafa",
              shortLabel: "SMA",
              count: countSantriByJenjang("SMA"),
              sublabel: `${countSantriByJenjang("SMA")} Santri`,
            },
            {
              value: "SMK",
              label: "SMK Nurul Wafa",
              shortLabel: "SMK",
              count: countSantriByJenjang("SMK"),
              sublabel: `${countSantriByJenjang("SMK")} Santri`,
            },
            {
              value: "Kuliah",
              label: "Kuliah",
              shortLabel: "Kuliah",
              count: countSantriByJenjang("Kuliah"),
              sublabel: `${countSantriByJenjang("Kuliah")} Santri`,
            },
          ];

          return (
            <div
              style={{
                position: "fixed",
                inset: 0,
                width: "100vw",
                height: "100vh",
                zIndex: 2000,
                background: "#f1f5f9",
                display: "flex",
                flexDirection: "column",
                overflow: "hidden",
              }}
            >
              <form
                onSubmit={handleSubmitAutoGenerate}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  width: "100%",
                  height: "100%",
                  overflow: "hidden",
                }}
              >
                {/* Header Gradient Full-Screen */}
                <div
                  style={{
                    flexShrink: 0,
                    padding: "11px 22px",
                    background:
                      "linear-gradient(135deg, #0f172a 0%, #0369a1 55%, #0284c7 100%)",
                    color: "#ffffff",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "12px",
                    flexWrap: "wrap",
                    boxShadow: "0 2px 10px rgba(15, 23, 42, 0.14)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "10px",
                    }}
                  >
                    <div
                      style={{
                        background: "rgba(255, 255, 255, 0.16)",
                        borderRadius: "9px",
                        padding: "7px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <RotateCw size={18} color="#ffffff" />
                    </div>
                    <div>
                      <h3
                        style={{
                          margin: 0,
                          fontSize: "1.05rem",
                          fontWeight: 800,
                          letterSpacing: "-0.01em",
                        }}
                      >
                        Generate Tagihan
                      </h3>
                      <p
                        style={{
                          margin: "1px 0 0",
                          fontSize: "0.75rem",
                          color: "#bae6fd",
                        }}
                      >
                        Terbitkan tagihan SPP & biaya pesantren serentak tanpa
                        perlu input satu per satu
                      </p>
                    </div>
                  </div>

                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                    }}
                  >
                    <span
                      style={{
                        background: "rgba(255, 255, 255, 0.14)",
                        border: "1px solid rgba(255, 255, 255, 0.24)",
                        color: "#ffffff",
                        borderRadius: "999px",
                        padding: "5px 11px",
                        fontSize: "0.74rem",
                        fontWeight: 700,
                      }}
                    >
                      {targetCount} Santri Target
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsRincianBiayaModalOpen(true)}
                      style={{
                        background: "rgba(255, 255, 255, 0.14)",
                        border: "1px solid rgba(255, 255, 255, 0.28)",
                        color: "#ffffff",
                        borderRadius: "8px",
                        padding: "6px 11px",
                        fontSize: "0.75rem",
                        fontWeight: 700,
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        gap: "5px",
                      }}
                    >
                      <Plus size={14} /> Kelola Tarif
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsGenerateModalOpen(false)}
                      style={{
                        background: "rgba(255, 255, 255, 0.18)",
                        border: "1px solid rgba(255, 255, 255, 0.28)",
                        color: "#ffffff",
                        borderRadius: "8px",
                        padding: "6px 12px",
                        fontSize: "0.76rem",
                        fontWeight: 700,
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        gap: "5px",
                      }}
                      title="Tutup Modal"
                    >
                      <X size={15} /> Tutup
                    </button>
                  </div>
                </div>

                {/* Body 2-Kolom Scrollable */}
                <div
                  style={{
                    flex: 1,
                    overflowY: "auto",
                    padding: "16px 22px",
                  }}
                >
                  <div
                    style={{
                      width: "100%",
                      maxWidth: "1360px",
                      margin: "0 auto",
                      display: "grid",
                      gridTemplateColumns:
                        "minmax(0, 1.45fr) minmax(320px, 1fr)",
                      gap: "16px",
                      alignItems: "start",
                    }}
                  >
                    {/* Kolom Kiri: Pos Biaya + Periode Tagihan */}
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "14px",
                        minWidth: 0,
                      }}
                    >
                      {/* Card 1: Pos & Tarif Pembayaran */}
                      <div
                        style={{
                          background: "#ffffff",
                          border: "1px solid #e2e8f0",
                          borderRadius: "12px",
                          padding: "14px 16px",
                          boxShadow: "0 1px 3px rgba(15, 23, 42, 0.04)",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            marginBottom: "8px",
                          }}
                        >
                          <label
                            style={{
                              fontSize: "0.82rem",
                              fontWeight: 800,
                              color: "#1e293b",
                              display: "flex",
                              alignItems: "center",
                              gap: "6px",
                            }}
                          >
                            <Layers size={15} color="#0284c7" />
                            <span>
                              1. Pos & Tarif Pembayaran{" "}
                              <span style={{ color: "#ef4444" }}>*</span>
                            </span>
                          </label>
                          <button
                            type="button"
                            onClick={() => setIsRincianBiayaModalOpen(true)}
                            style={{
                              background: "#f0f9ff",
                              border: "1px solid #bae6fd",
                              color: "#0284c7",
                              fontSize: "0.72rem",
                              fontWeight: 700,
                              cursor: "pointer",
                              padding: "4px 9px",
                              borderRadius: "6px",
                            }}
                          >
                            + Kelola Tarif
                          </button>
                        </div>

                        <SearchableSelect
                          usePortal={true}
                          options={(dataRekap.komponenBiaya || []).map((k) => {
                            const kodePrefix = k.kode_grup_komponen
                              ? `[${k.kode_grup_komponen}] `
                              : "";
                            const grpText =
                              k.kelompok_komponen && k.kelompok_komponen !== "Umum"
                                ? `${kodePrefix}${k.kelompok_komponen} • `
                                : kodePrefix;
                            return {
                              value: String(k.id),
                              label: k.nama_komponen,
                              sublabel: `${grpText}${formatRupiah(k.nominal_default)} • ${k.kategori === "Bulanan" ? "Rutin Bulanan" : "Satu Kali Bayar"}`,
                            };
                          })}
                          value={autoGenForm.komponen_id}
                          onChange={(val) => {
                            const chosen = (
                              dataRekap.komponenBiaya || []
                            ).find((k) => String(k.id) === String(val));
                            const nextMode =
                              chosen && chosen.kategori !== "Bulanan"
                                ? "sekali_bayar"
                                : autoGenForm.mode_generasi === "sekali_bayar"
                                  ? "looping"
                                  : autoGenForm.mode_generasi;
                            setAutoGenForm({
                              ...autoGenForm,
                              komponen_id: val,
                              mode_generasi: nextMode,
                            });
                          }}
                          placeholder="-- Pilih Pos Biaya (misal: SPP Bulanan) --"
                        />

                        {selectedKomp && (
                          <div
                            style={{
                              marginTop: "10px",
                              background: "#f8fafc",
                              border: "1px solid #e2e8f0",
                              borderRadius: "9px",
                              padding: "9px 12px",
                              display: "grid",
                              gridTemplateColumns:
                                "repeat(auto-fit, minmax(120px, 1fr))",
                              gap: "8px",
                            }}
                          >
                            <div>
                              <div
                                style={{
                                  fontSize: "0.66rem",
                                  fontWeight: 700,
                                  color: "#64748b",
                                  textTransform: "uppercase",
                                }}
                              >
                                Uraian Biaya
                              </div>
                              <div
                                style={{
                                  fontSize: "0.78rem",
                                  fontWeight: 700,
                                  color: "#0f172a",
                                }}
                              >
                                {selectedKomp.nama_komponen}
                              </div>
                            </div>
                            <div>
                              <div
                                style={{
                                  fontSize: "0.66rem",
                                  fontWeight: 700,
                                  color: "#64748b",
                                  textTransform: "uppercase",
                                }}
                              >
                                Kategori
                              </div>
                              <div
                                style={{
                                  fontSize: "0.78rem",
                                  fontWeight: 700,
                                  color:
                                    selectedKomp.kategori === "Bulanan"
                                      ? "#0369a1"
                                      : "#b45309",
                                }}
                              >
                                {selectedKomp.kategori === "Bulanan"
                                  ? "Rutin Bulanan"
                                  : "Sekali Bayar"}
                              </div>
                            </div>
                            <div>
                              <div
                                style={{
                                  fontSize: "0.66rem",
                                  fontWeight: 700,
                                  color: "#64748b",
                                  textTransform: "uppercase",
                                }}
                              >
                                Nominal Satuan
                              </div>
                              <div
                                style={{
                                  fontSize: "0.82rem",
                                  fontWeight: 800,
                                  color: "#059669",
                                }}
                              >
                                {formatRupiah(nominalSatuan)}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Card 2: Periode Tagihan */}
                      <div
                        style={{
                          background: "#ffffff",
                          border: "1px solid #e2e8f0",
                          borderRadius: "12px",
                          padding: "14px 16px",
                          boxShadow: "0 1px 3px rgba(15, 23, 42, 0.04)",
                        }}
                      >
                        <label
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "6px",
                            fontSize: "0.82rem",
                            fontWeight: 800,
                            color: "#1e293b",
                            marginBottom: "10px",
                          }}
                        >
                          <Calendar size={15} color="#0284c7" />
                          <span>2. Periode Tagihan</span>
                        </label>

                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns: "repeat(4, 1fr)",
                            gap: "8px",
                            marginBottom: "12px",
                          }}
                        >
                          {[
                            {
                              id: "preset_tahun",
                              label: "1 Tahun Penuh",
                              sub: "Juli 2026 - Juni 2027",
                              fn: () =>
                                setAutoGenForm({
                                  ...autoGenForm,
                                  mode_generasi: "looping",
                                  bulan_mulai: "7",
                                  tahun_mulai: "2026",
                                  bulan_selesai: "6",
                                  tahun_selesai: "2027",
                                }),
                            },
                            {
                              id: "preset_smt1",
                              label: "Semester Ganjil",
                              sub: "Juli - Des 2026",
                              fn: () =>
                                setAutoGenForm({
                                  ...autoGenForm,
                                  mode_generasi: "looping",
                                  bulan_mulai: "7",
                                  tahun_mulai: "2026",
                                  bulan_selesai: "12",
                                  tahun_selesai: "2026",
                                }),
                            },
                            {
                              id: "preset_bln_ini",
                              label: "Bulan Ini Saja",
                              sub: "1 Bulan Spesifik",
                              fn: () =>
                                setAutoGenForm({
                                  ...autoGenForm,
                                  mode_generasi: "single",
                                  bulan_mulai: "11",
                                  tahun_mulai: "2026",
                                }),
                            },
                            {
                              id: "preset_sekali",
                              label: "Sekali Bayar",
                              sub: "1× Tagihan (Bebas)",
                              fn: () =>
                                setAutoGenForm({
                                  ...autoGenForm,
                                  mode_generasi: "sekali_bayar",
                                }),
                            },
                          ].map((p) => {
                            const isPresetActive =
                              p.id === "preset_sekali"
                                ? autoGenForm.mode_generasi === "sekali_bayar"
                                : p.id === "preset_bln_ini"
                                  ? autoGenForm.mode_generasi === "single"
                                  : autoGenForm.mode_generasi === "looping" &&
                                    (p.id === "preset_tahun"
                                      ? autoGenForm.bulan_selesai === "6" &&
                                        autoGenForm.tahun_selesai === "2027"
                                      : autoGenForm.bulan_selesai === "12");

                            return (
                              <button
                                key={p.id}
                                type="button"
                                onClick={p.fn}
                                style={{
                                  padding: "9px 8px",
                                  borderRadius: "10px",
                                  border: isPresetActive
                                    ? "2px solid #0284c7"
                                    : "1px solid #cbd5e1",
                                  background: isPresetActive
                                    ? "#f0f9ff"
                                    : "#ffffff",
                                  cursor: "pointer",
                                  textAlign: "center",
                                }}
                              >
                                <div
                                  style={{
                                    fontWeight: 800,
                                    fontSize: "0.78rem",
                                    color: isPresetActive
                                      ? "#0369a1"
                                      : "#1e293b",
                                  }}
                                >
                                  {p.label}
                                </div>
                                <div
                                  style={{
                                    fontSize: "0.68rem",
                                    color: "#64748b",
                                    marginTop: "2px",
                                  }}
                                >
                                  {p.sub}
                                </div>
                              </button>
                            );
                          })}
                        </div>

                        <div
                          style={{
                            background: "#f8fafc",
                            border: "1px solid #e2e8f0",
                            borderRadius: "10px",
                            padding: "12px 14px",
                          }}
                        >
                          {autoGenForm.mode_generasi === "sekali_bayar" ? (
                            <div
                              style={{
                                display: "grid",
                                gridTemplateColumns: "1.3fr 1fr",
                                gap: "10px",
                                alignItems: "end",
                              }}
                            >
                              <div>
                                <label
                                  style={{
                                    fontSize: "0.72rem",
                                    fontWeight: 700,
                                    color: "#64748b",
                                    display: "block",
                                    marginBottom: "4px",
                                  }}
                                >
                                  Label Periode / Tahun Ajaran
                                </label>
                                <input
                                  type="text"
                                  value={autoGenForm.periode_label}
                                  onChange={(e) =>
                                    setAutoGenForm({
                                      ...autoGenForm,
                                      periode_label: e.target.value,
                                    })
                                  }
                                  placeholder="Contoh: TA 2026/2027"
                                  style={{
                                    width: "100%",
                                    padding: "8px 10px",
                                    borderRadius: "6px",
                                    border: "1px solid #cbd5e1",
                                    fontSize: "0.8rem",
                                    fontWeight: 700,
                                    background: "#fff",
                                    boxSizing: "border-box",
                                  }}
                                />
                              </div>
                              <div>
                                <label
                                  style={{
                                    fontSize: "0.72rem",
                                    fontWeight: 700,
                                    color: "#64748b",
                                    display: "block",
                                    marginBottom: "4px",
                                  }}
                                >
                                  Jatuh Tempo (Opsional)
                                </label>
                                <input
                                  type="date"
                                  value={autoGenForm.jatuh_tempo_sekali}
                                  onChange={(e) =>
                                    setAutoGenForm({
                                      ...autoGenForm,
                                      jatuh_tempo_sekali: e.target.value,
                                    })
                                  }
                                  style={{
                                    width: "100%",
                                    padding: "8px 10px",
                                    borderRadius: "6px",
                                    border: "1px solid #cbd5e1",
                                    fontSize: "0.8rem",
                                    fontWeight: 600,
                                    background: "#fff",
                                    boxSizing: "border-box",
                                  }}
                                />
                              </div>
                            </div>
                          ) : autoGenForm.mode_generasi === "looping" ? (
                            <div
                              style={{
                                display: "grid",
                                gridTemplateColumns: "1fr auto 1fr",
                                gap: "8px",
                                alignItems: "center",
                              }}
                            >
                              <div>
                                <label
                                  style={{
                                    fontSize: "0.72rem",
                                    fontWeight: 700,
                                    color: "#64748b",
                                    display: "block",
                                    marginBottom: "4px",
                                  }}
                                >
                                  Mulai Dari
                                </label>
                                <div style={{ display: "flex", gap: "6px" }}>
                                  <select
                                    value={autoGenForm.bulan_mulai}
                                    onChange={(e) =>
                                      setAutoGenForm({
                                        ...autoGenForm,
                                        bulan_mulai: e.target.value,
                                      })
                                    }
                                    style={{
                                      flex: 1,
                                      padding: "8px 10px",
                                      borderRadius: "6px",
                                      border: "1px solid #cbd5e1",
                                      fontSize: "0.8rem",
                                      fontWeight: 600,
                                      background: "#fff",
                                    }}
                                  >
                                    {Object.entries(NAMA_BULAN_MAP).map(
                                      ([num, nama]) => (
                                        <option key={num} value={num}>
                                          {nama}
                                        </option>
                                      ),
                                    )}
                                  </select>
                                  <input
                                    type="number"
                                    value={autoGenForm.tahun_mulai}
                                    onChange={(e) =>
                                      setAutoGenForm({
                                        ...autoGenForm,
                                        tahun_mulai: e.target.value,
                                      })
                                    }
                                    style={{
                                      width: "70px",
                                      padding: "8px",
                                      borderRadius: "6px",
                                      border: "1px solid #cbd5e1",
                                      fontSize: "0.8rem",
                                      fontWeight: 600,
                                      background: "#fff",
                                    }}
                                  />
                                </div>
                              </div>

                              <span
                                style={{
                                  fontSize: "1rem",
                                  color: "#94a3b8",
                                  fontWeight: 800,
                                  paddingTop: "16px",
                                }}
                              >
                                ➔
                              </span>

                              <div>
                                <label
                                  style={{
                                    fontSize: "0.72rem",
                                    fontWeight: 700,
                                    color: "#64748b",
                                    display: "block",
                                    marginBottom: "4px",
                                  }}
                                >
                                  Sampai Dengan
                                </label>
                                <div style={{ display: "flex", gap: "6px" }}>
                                  <select
                                    value={autoGenForm.bulan_selesai}
                                    onChange={(e) =>
                                      setAutoGenForm({
                                        ...autoGenForm,
                                        bulan_selesai: e.target.value,
                                      })
                                    }
                                    style={{
                                      flex: 1,
                                      padding: "8px 10px",
                                      borderRadius: "6px",
                                      border: "1px solid #cbd5e1",
                                      fontSize: "0.8rem",
                                      fontWeight: 600,
                                      background: "#fff",
                                    }}
                                  >
                                    {Object.entries(NAMA_BULAN_MAP).map(
                                      ([num, nama]) => (
                                        <option key={num} value={num}>
                                          {nama}
                                        </option>
                                      ),
                                    )}
                                  </select>
                                  <input
                                    type="number"
                                    value={autoGenForm.tahun_selesai}
                                    onChange={(e) =>
                                      setAutoGenForm({
                                        ...autoGenForm,
                                        tahun_selesai: e.target.value,
                                      })
                                    }
                                    style={{
                                      width: "70px",
                                      padding: "8px",
                                      borderRadius: "6px",
                                      border: "1px solid #cbd5e1",
                                      fontSize: "0.8rem",
                                      fontWeight: 600,
                                      background: "#fff",
                                    }}
                                  />
                                </div>
                              </div>
                            </div>
                          ) : (
                            <div>
                              <label
                                style={{
                                  fontSize: "0.72rem",
                                  fontWeight: 700,
                                  color: "#64748b",
                                  display: "block",
                                  marginBottom: "4px",
                                }}
                              >
                                Bulan & Tahun Tagihan
                              </label>
                              <div
                                style={{
                                  display: "flex",
                                  gap: "8px",
                                  maxWidth: "340px",
                                }}
                              >
                                <select
                                  value={autoGenForm.bulan_mulai}
                                  onChange={(e) =>
                                    setAutoGenForm({
                                      ...autoGenForm,
                                      bulan_mulai: e.target.value,
                                    })
                                  }
                                  style={{
                                    flex: 1,
                                    padding: "8px 10px",
                                    borderRadius: "6px",
                                    border: "1px solid #cbd5e1",
                                    fontSize: "0.8rem",
                                    fontWeight: 600,
                                    background: "#fff",
                                  }}
                                >
                                  {Object.entries(NAMA_BULAN_MAP).map(
                                    ([num, nama]) => (
                                      <option key={num} value={num}>
                                        {nama}
                                      </option>
                                    ),
                                  )}
                                </select>
                                <input
                                  type="number"
                                  value={autoGenForm.tahun_mulai}
                                  onChange={(e) =>
                                    setAutoGenForm({
                                      ...autoGenForm,
                                      tahun_mulai: e.target.value,
                                    })
                                  }
                                  style={{
                                    width: "80px",
                                    padding: "8px",
                                    borderRadius: "6px",
                                    border: "1px solid #cbd5e1",
                                    fontSize: "0.8rem",
                                    fontWeight: 600,
                                    background: "#fff",
                                  }}
                                />
                              </div>
                            </div>
                          )}

                          <div
                            style={{
                              fontSize: "0.72rem",
                              color: "#0369a1",
                              marginTop: "10px",
                              display: "flex",
                              alignItems: "center",
                              gap: "6px",
                            }}
                          >
                            <ShieldAlert size={14} color="#0284c7" />
                            <span>
                              <strong>Aman anti-duplikat:</strong> Tagihan yang
                              sudah ada pada santri tidak akan dibuat ganda.
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Kolom Kanan: Filter Jenjang & Ringkasan Generate */}
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "14px",
                        minWidth: 0,
                      }}
                    >
                      {/* Card 3: Filter Jenjang Sekolah */}
                      <div
                        style={{
                          background: "#ffffff",
                          border: "1px solid #e2e8f0",
                          borderRadius: "12px",
                          padding: "14px 16px",
                          boxShadow: "0 1px 3px rgba(15, 23, 42, 0.04)",
                        }}
                      >
                        <label
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "6px",
                            fontSize: "0.82rem",
                            fontWeight: 800,
                            color: "#1e293b",
                            marginBottom: "8px",
                          }}
                        >
                          <Building size={15} color="#0284c7" />
                          <span>3. Filter Jenjang Sekolah</span>
                        </label>

                        <SearchableSelect
                          usePortal={true}
                          options={jenjangOptions.map((opt) => ({
                            value: opt.value,
                            label: opt.label,
                            sublabel: opt.sublabel,
                          }))}
                          value={autoGenForm.filter_sekolah}
                          onChange={(val) =>
                            setAutoGenForm({
                              ...autoGenForm,
                              filter_sekolah: val,
                            })
                          }
                          allowClear={false}
                          searchPlaceholder="Cari jenjang sekolah..."
                          placeholder="Pilih jenjang sekolah..."
                          triggerStyle={{
                            padding: "8px 10px",
                            borderRadius: "8px",
                            fontSize: "0.8rem",
                            fontWeight: 700,
                          }}
                        />

                        {/* Quick Filter Pills Jenjang */}
                        <div
                          style={{
                            display: "flex",
                            flexWrap: "wrap",
                            gap: "6px",
                            marginTop: "10px",
                          }}
                        >
                          {jenjangOptions.map((opt) => {
                            const isActive =
                              autoGenForm.filter_sekolah === opt.value;
                            return (
                              <button
                                key={opt.shortLabel}
                                type="button"
                                onClick={() =>
                                  setAutoGenForm({
                                    ...autoGenForm,
                                    filter_sekolah: opt.value,
                                  })
                                }
                                style={{
                                  padding: "5px 10px",
                                  borderRadius: "999px",
                                  border: isActive
                                    ? "1px solid #0284c7"
                                    : "1px solid #cbd5e1",
                                  background: isActive ? "#0284c7" : "#f8fafc",
                                  color: isActive ? "#ffffff" : "#334155",
                                  fontSize: "0.72rem",
                                  fontWeight: 700,
                                  cursor: "pointer",
                                  display: "flex",
                                  alignItems: "center",
                                  gap: "5px",
                                }}
                              >
                                <span>{opt.shortLabel}</span>
                                <span
                                  style={{
                                    background: isActive
                                      ? "rgba(255,255,255,0.22)"
                                      : "#e2e8f0",
                                    color: isActive ? "#ffffff" : "#475569",
                                    borderRadius: "999px",
                                    padding: "1px 6px",
                                    fontSize: "0.66rem",
                                    fontWeight: 800,
                                  }}
                                >
                                  {opt.count}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Card 4: Ringkasan Generate Live */}
                      <div
                        style={{
                          background:
                            "linear-gradient(135deg, #0f172a 0%, #1e293b 100%)",
                          color: "#ffffff",
                          borderRadius: "12px",
                          padding: "16px 18px",
                          border: "1px solid #334155",
                          boxShadow: "0 4px 14px rgba(15, 23, 42, 0.14)",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            marginBottom: "12px",
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "7px",
                              fontSize: "0.82rem",
                              fontWeight: 800,
                              color: "#f8fafc",
                            }}
                          >
                            <Zap size={15} color="#38bdf8" />
                            <span>Ringkasan Generate</span>
                          </div>
                          <span
                            style={{
                              background: "rgba(56, 189, 248, 0.16)",
                              border: "1px solid rgba(56, 189, 248, 0.35)",
                              color: "#7dd3fc",
                              borderRadius: "999px",
                              padding: "2px 9px",
                              fontSize: "0.68rem",
                              fontWeight: 700,
                            }}
                          >
                            Preview Live
                          </span>
                        </div>

                        <div
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            gap: "8px",
                            fontSize: "0.76rem",
                            borderBottom: "1px solid rgba(255,255,255,0.1)",
                            paddingBottom: "12px",
                            marginBottom: "12px",
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              gap: "10px",
                            }}
                          >
                            <span style={{ color: "#94a3b8" }}>Pos Biaya</span>
                            <span
                              style={{
                                fontWeight: 700,
                                color: "#f8fafc",
                                textAlign: "right",
                              }}
                            >
                              {selectedKomp
                                ? selectedKomp.nama_komponen
                                : "Belum dipilih"}
                            </span>
                          </div>
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              gap: "10px",
                            }}
                          >
                            <span style={{ color: "#94a3b8" }}>
                              Tarif per Tagihan
                            </span>
                            <span
                              style={{
                                fontWeight: 800,
                                color: "#34d399",
                              }}
                            >
                              {formatRupiah(nominalSatuan)}
                            </span>
                          </div>
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              gap: "10px",
                            }}
                          >
                            <span style={{ color: "#94a3b8" }}>Periode</span>
                            <span
                              style={{
                                fontWeight: 700,
                                color: "#f8fafc",
                                textAlign: "right",
                              }}
                            >
                              {periodeSummary} ({jumlahPeriode}× / santri)
                            </span>
                          </div>
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              gap: "10px",
                            }}
                          >
                            <span style={{ color: "#94a3b8" }}>
                              Target Jenjang
                            </span>
                            <span style={{ fontWeight: 700, color: "#7dd3fc" }}>
                              {targetLabel} ({targetCount} santri)
                            </span>
                          </div>
                        </div>

                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns: "1fr 1fr",
                            gap: "10px",
                          }}
                        >
                          <div
                            style={{
                              background: "rgba(255, 255, 255, 0.06)",
                              border: "1px solid rgba(255, 255, 255, 0.1)",
                              borderRadius: "9px",
                              padding: "10px 12px",
                            }}
                          >
                            <div
                              style={{
                                fontSize: "0.66rem",
                                color: "#94a3b8",
                                fontWeight: 700,
                                textTransform: "uppercase",
                              }}
                            >
                              Estimasi Tagihan
                            </div>
                            <div
                              style={{
                                fontSize: "1.02rem",
                                fontWeight: 800,
                                color: "#38bdf8",
                                marginTop: "3px",
                              }}
                            >
                              {estimasiJumlahTagihan.toLocaleString("id-ID")}{" "}
                              tagihan
                            </div>
                          </div>
                          <div
                            style={{
                              background: "rgba(16, 185, 129, 0.12)",
                              border: "1px solid rgba(16, 185, 129, 0.28)",
                              borderRadius: "9px",
                              padding: "10px 12px",
                            }}
                          >
                            <div
                              style={{
                                fontSize: "0.66rem",
                                color: "#a7f3d0",
                                fontWeight: 700,
                                textTransform: "uppercase",
                              }}
                            >
                              Estimasi Total Nilai
                            </div>
                            <div
                              style={{
                                fontSize: "1.02rem",
                                fontWeight: 800,
                                color: "#34d399",
                                marginTop: "3px",
                              }}
                            >
                              {formatRupiah(estimasiTotalNominal)}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Sticky Bottom Action Bar */}
                <div
                  style={{
                    flexShrink: 0,
                    background: "#ffffff",
                    borderTop: "1px solid #e2e8f0",
                    padding: "12px 22px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "12px",
                    flexWrap: "wrap",
                  }}
                >
                  <div
                    style={{
                      fontSize: "0.76rem",
                      color: "#475569",
                      fontWeight: 600,
                    }}
                  >
                    Target: <strong>{targetCount} santri</strong> ({targetLabel}
                    ) •{" "}
                    <strong>
                      {estimasiJumlahTagihan.toLocaleString("id-ID")} tagihan
                    </strong>{" "}
                    • Estimasi{" "}
                    <strong style={{ color: "#059669" }}>
                      {formatRupiah(estimasiTotalNominal)}
                    </strong>
                  </div>

                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "10px",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setIsGenerateModalOpen(false)}
                      style={{
                        padding: "10px 18px",
                        borderRadius: "9px",
                        border: "1px solid #cbd5e1",
                        background: "#f8fafc",
                        color: "#475569",
                        fontWeight: 700,
                        fontSize: "0.82rem",
                        cursor: "pointer",
                      }}
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={generatingAuto}
                      style={{
                        padding: "10px 22px",
                        borderRadius: "9px",
                        border: "none",
                        background:
                          "linear-gradient(135deg, #0284c7 0%, #0369a1 100%)",
                        color: "#ffffff",
                        fontWeight: 800,
                        fontSize: "0.85rem",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "8px",
                        boxShadow: "0 4px 12px rgba(2, 132, 199, 0.25)",
                      }}
                    >
                      <RotateCw
                        size={16}
                        className={generatingAuto ? "animate-spin" : ""}
                      />
                      {generatingAuto
                        ? "Memproses Tagihan..."
                        : "Terbitkan Tagihan Sekarang"}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          );
        })()}

      {/* =========================================================================
          VIEW 1: KASIR & INPUT PEMBAYARAN SANTRI (DATA TABLE CARD STANDAR MASTER SANTRI)
      ========================================================================= */}
      {viewMode === "kasir" && (
        <div>
          {/* 1. FILTER SEARCH BAR STRIP (STANDAR MASTER SANTRI) */}
          <div
            className="filter-search-box"
            style={{
              marginBottom: "12px",
              display: "flex",
              gap: "8px",
              flexWrap: "wrap",
              alignItems: "center",
            }}
          >
            <div style={{ minWidth: "150px" }}>
              <select
                value={filterSekolahKasir}
                onChange={(e) => setFilterSekolahKasir(e.target.value)}
                style={{
                  width: "100%",
                  padding: "6px 10px",
                  borderRadius: "6px",
                  border: "1px solid #cbd5e1",
                  fontSize: "0.78rem",
                  fontWeight: 700,
                  color: "#1e293b",
                  background: "#f8fafc",
                }}
              >
                <option value="Semua">🏫 Semua Sekolah</option>
                <option value="SMP">SMP Nurul Wafa</option>
                <option value="SMA">SMA Nurul Wafa</option>
                <option value="SMK">SMK Nurul Wafa</option>
                <option value="Kuliah">Kuliah</option>
              </select>
            </div>

            <div
              className="filter-search-input"
              ref={searchBoxRef}
              style={{ position: "relative", flex: 1, minWidth: "220px" }}
            >
              <Search size={15} color="#94a3b8" />
              <input
                type="text"
                value={santriSearchText}
                onFocus={() => setIsSantriDropdownOpen(true)}
                onChange={(e) => {
                  setSantriSearchText(e.target.value);
                  setIsSantriDropdownOpen(true);
                }}
                placeholder="Cari nama santri, NIS, asrama, atau sekolah..."
              />
              {santriSearchText && (
                <button
                  type="button"
                  onClick={() => {
                    setSantriSearchText("");
                    setSelectedSantriId("");
                    setTagihanBulanan([]);
                    setTagihanBebas([]);
                    setRiwayatSantri([]);
                    setSelectedPayMap({});
                    setIsSantriDropdownOpen(true);
                  }}
                  style={{
                    background: "transparent",
                    border: "none",
                    cursor: "pointer",
                    color: "#94a3b8",
                  }}
                >
                  <X size={14} />
                </button>
              )}

              {/* Dropdown Hasil Pencarian Santri */}
              {isSantriDropdownOpen && (
                <div
                  style={{
                    position: "absolute",
                    top: "calc(100% + 6px)",
                    left: 0,
                    right: 0,
                    maxHeight: "260px",
                    overflowY: "auto",
                    background: "#ffffff",
                    border: "1px solid #cbd5e1",
                    borderRadius: "8px",
                    boxShadow: "0 10px 25px rgba(15, 23, 42, 0.15)",
                    zIndex: 100,
                  }}
                >
                  {filteredSantriDropdown.map((s) => (
                    <div
                      key={s.id}
                      onClick={() => handleSelectSantri(s)}
                      style={{
                        padding: "8px 12px",
                        borderBottom: "1px solid #f1f5f9",
                        cursor: "pointer",
                        background:
                          String(s.id) === String(selectedSantriId)
                            ? "#f0f9ff"
                            : "#ffffff",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                      }}
                    >
                      <div>
                        <div
                          style={{
                            fontWeight: 700,
                            fontSize: "0.78rem",
                            color: "#0f172a",
                          }}
                        >
                          {s.nama_santri}
                        </div>
                        <div style={{ fontSize: "0.68rem", color: "#64748b" }}>
                          NIS: {s.nis} • {s.nama_asrama || "Asrama"} •{" "}
                          <b style={{ color: "#0369a1" }}>
                            {s.nama_sekolah || "SMP Nurul Wafa"} (
                            {s.tingkat_sekolah || "-"})
                          </b>
                        </div>
                      </div>
                      <span
                        style={{
                          fontSize: "0.68rem",
                          fontWeight: 700,
                          color: "#0284c7",
                        }}
                      >
                        Pilih
                      </span>
                    </div>
                  ))}
                  {filteredSantriDropdown.length === 0 && (
                    <div
                      style={{
                        padding: "12px",
                        textAlign: "center",
                        color: "#94a3b8",
                        fontSize: "0.74rem",
                      }}
                    >
                      Santri tidak ditemukan
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Profil Ringkas Santri Aktif (Hanya jika santri sudah dipilih) */}
            {selectedSantriId && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  padding: "0 4px",
                  flexWrap: "wrap",
                }}
              >
                <div
                  style={{
                    fontSize: "0.78rem",
                    fontWeight: 700,
                    color: "#0f172a",
                  }}
                >
                  {activeSantriObj.nama_santri}
                </div>
                <span
                  className="badge badge-info"
                  style={{ fontSize: "0.65rem" }}
                >
                  NIS: {activeSantriObj.nis || "-"}
                </span>
                <span
                  className="badge badge-success"
                  style={{ fontSize: "0.65rem" }}
                >
                  {activeSantriObj.nama_asrama || "Asrama Pondok"}
                </span>
                <span
                  className="badge"
                  style={{
                    fontSize: "0.65rem",
                    background: "#e0f2fe",
                    color: "#0369a1",
                    fontWeight: 800,
                  }}
                >
                  🏫 {activeSantriObj.nama_sekolah || "SMP Nurul Wafa"}{" "}
                  {activeSantriObj.tingkat_sekolah
                    ? `(${activeSantriObj.tingkat_sekolah})`
                    : ""}
                </span>
              </div>
            )}

            {/* Tab Sub: Tagihan vs Riwayat Bayar (Hanya jika santri sudah dipilih) */}
            {selectedSantriId && (
              <div style={{ marginLeft: "auto", display: "flex", gap: "4px" }}>
                <button
                  type="button"
                  className={`btn btn-sm ${santriSubTab === "tagihan" ? "btn-primary" : "btn-outline"}`}
                  onClick={() => setSantriSubTab("tagihan")}
                  style={{
                    padding: "4px 10px",
                    fontSize: "0.72rem",
                    fontWeight: 700,
                  }}
                >
                  Tagihan Belum Lunas ({totalUnpaidCount})
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${santriSubTab === "riwayat" ? "btn-primary" : "btn-outline"}`}
                  onClick={() => setSantriSubTab("riwayat")}
                  style={{
                    padding: "4px 10px",
                    fontSize: "0.72rem",
                    fontWeight: 700,
                  }}
                >
                  <History size={12} /> Riwayat ({riwayatSantri.length})
                </button>
              </div>
            )}
          </div>

          {!selectedSantriId ? (
            <div
              className="table-container-card"
              style={{
                padding: "48px 24px",
                textAlign: "center",
                background: "#ffffff",
                border: "1px dashed #cbd5e1",
                borderRadius: "12px",
              }}
            >
              <div
                style={{
                  width: "56px",
                  height: "56px",
                  borderRadius: "50%",
                  background: "#f0f9ff",
                  color: "#0284c7",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  margin: "0 auto 14px",
                }}
              >
                <Search size={26} />
              </div>
              <h4
                style={{
                  margin: "0 0 6px 0",
                  fontSize: "0.95rem",
                  fontWeight: 800,
                  color: "#0f172a",
                }}
              >
                Cari & Pilih Nama Santri Terlebih Dahulu
              </h4>
              <p
                style={{
                  margin: 0,
                  fontSize: "0.78rem",
                  color: "#64748b",
                  maxWidth: "420px",
                  marginInline: "auto",
                }}
              >
                Ketik nama atau NIS santri pada kolom pencarian di atas untuk
                memuat tagihan SPP bulanan, tunggakan, serta riwayat
                pembayarannya.
              </p>
            </div>
          ) : loadingSantriBill ? (
            <div
              className="table-container-card"
              style={{
                padding: "32px",
                textAlign: "center",
                color: "#64748b",
                fontSize: "0.8rem",
              }}
            >
              Memuat data tagihan santri...
            </div>
          ) : santriSubTab === "tagihan" ? (
            <>
              {/* =================================================================
                  SECTION 1: TAGIHAN SPP RUTIN (BULANAN) - STANDAR DATA-TABLE MASTER SANTRI
              ================================================================= */}
              <div
                className="table-container-card"
                style={{ marginBottom: "14px" }}
              >
                {/* Header Strip SPP Rutin Bulanan */}
                <div
                  style={{
                    padding: "8px 14px",
                    background: "#f8fafc",
                    borderBottom: "1px solid #e2e8f0",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "8px",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      flexWrap: "wrap",
                    }}
                  >
                    <span
                      style={{
                        fontWeight: 800,
                        fontSize: "0.78rem",
                        color: "#0f172a",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "5px",
                      }}
                    >
                      📅 Tagihan SPP Rutin (Bulanan)
                    </span>

                    {tagihanBulanan.length > 0 && (
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "6px",
                          flexWrap: "wrap",
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => handleSelectMonthsCount(3)}
                          style={{
                            padding: "2px 8px",
                            borderRadius: "4px",
                            border: "1px solid #93c5fd",
                            background: "#eff6ff",
                            color: "#1d4ed8",
                            fontSize: "0.68rem",
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                          title="Pilih 3 Bulan SPP Pertama / Kedepan"
                        >
                          ⚡ Bayar 3 Bulan
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSelectMonthsCount("all")}
                          style={{
                            padding: "2px 8px",
                            borderRadius: "4px",
                            border: "1px solid #86efac",
                            background: "#f0fdf4",
                            color: "#15803d",
                            fontSize: "0.68rem",
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                          title="Pilih Seluruh Bulan SPP yang Belum Lunas"
                        >
                          ⚡ Full Bulanan Kedepan
                        </button>

                        <label
                          onClick={handleToggleAllBulanan}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "4px",
                            background: "#ffffff",
                            border: "1px solid #cbd5e1",
                            padding: "2px 8px",
                            borderRadius: "4px",
                            fontSize: "0.68rem",
                            fontWeight: 700,
                            color: "#334155",
                            cursor: "pointer",
                            userSelect: "none",
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={allBulananSelected}
                            onChange={() => {}}
                            style={{
                              accentColor: "#0284c7",
                              cursor: "pointer",
                            }}
                          />
                          Pilih Semua
                        </label>
                      </div>
                    )}
                  </div>

                  <span
                    className="badge badge-info"
                    style={{ fontSize: "0.65rem", fontWeight: 800 }}
                  >
                    {tagihanBulanan.length} Tagihan
                  </span>
                </div>

                {/* Tabel SPP Rutin Bulanan */}
                <div style={{ overflowX: "auto" }}>
                  <table className="data-table" style={{ fontSize: "0.76rem" }}>
                    <thead>
                      <tr>
                        <th className="td-center" style={{ width: "36px" }}>
                          <input
                            type="checkbox"
                            checked={allBulananSelected}
                            onChange={handleToggleAllBulanan}
                            style={{
                              accentColor: "#0284c7",
                              cursor: "pointer",
                            }}
                          />
                        </th>
                        <th style={{ minWidth: "340px" }}>POS PEMBAYARAN</th>
                        <th style={{ width: "240px" }}>
                          TIPE & PERIODE TAGIHAN
                        </th>
                        <th style={{ width: "140px", textAlign: "right" }}>
                          NOMINAL TAGIHAN
                        </th>
                        <th style={{ width: "140px", textAlign: "right" }}>
                          SISA TAGIHAN
                        </th>
                        <th style={{ width: "190px", textAlign: "right" }}>
                          NOMINAL BAYAR (RP)
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {tagihanBulanan.map((b) => {
                        const isChecked = selectedPayMap[b.id] !== undefined;
                        const isMenunggak = isTunggakanBulanLalu(
                          b.periode_bulan,
                          b.jatuh_tempo,
                        );
                        const sisa = Math.round(
                          parseFloat(b.sisa_tagihan || 0),
                        );

                        return (
                          <tr
                            key={b.id}
                            style={{
                              background: isChecked ? "#f0f9ff" : undefined,
                              cursor: "pointer",
                            }}
                            onClick={() => handleToggleBill(b)}
                          >
                            <td
                              className="td-center"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => handleToggleBill(b)}
                                style={{
                                  accentColor: "#0284c7",
                                  cursor: "pointer",
                                  width: "14px",
                                  height: "14px",
                                }}
                              />
                            </td>

                            <td>
                              <div
                                style={{
                                  fontWeight: 700,
                                  color: "#0f172a",
                                  fontSize: "0.78rem",
                                }}
                              >
                                {b.nama_komponen ||
                                  b.judul_tagihan ||
                                  "SPP Bulanan"}
                              </div>
                              <div
                                style={{
                                  fontSize: "0.65rem",
                                  color: "#64748b",
                                }}
                              >
                                Kode: {b.kode_tagihan}
                              </div>
                            </td>

                            <td>
                              {isMenunggak ? (
                                <div>
                                  <span
                                    className="badge badge-danger"
                                    style={{
                                      fontSize: "0.65rem",
                                      fontWeight: 800,
                                    }}
                                  >
                                    ⚠️ Tunggakan {b.periode_bulan}
                                  </span>
                                  <div
                                    style={{
                                      fontSize: "0.65rem",
                                      color: "#ef4444",
                                      marginTop: "2px",
                                      fontWeight: 600,
                                    }}
                                  >
                                    Tagihan SPP Bulan Lalu (Menunggak)
                                  </div>
                                </div>
                              ) : (
                                <div>
                                  <span
                                    className="badge badge-info"
                                    style={{
                                      fontSize: "0.65rem",
                                      fontWeight: 800,
                                    }}
                                  >
                                    📅 {b.periode_bulan}
                                  </span>
                                  <div
                                    style={{
                                      fontSize: "0.65rem",
                                      color: "#64748b",
                                      marginTop: "2px",
                                    }}
                                  >
                                    Tagihan SPP Rutin (Berjalan)
                                  </div>
                                </div>
                              )}
                            </td>

                            <td
                              style={{
                                fontWeight: 600,
                                color: "#1e293b",
                                textAlign: "right",
                              }}
                            >
                              {formatRupiah(b.total_tagihan)}
                            </td>

                            <td
                              style={{
                                fontWeight: 800,
                                color: "#dc2626",
                                textAlign: "right",
                              }}
                            >
                              {formatRupiah(sisa)}
                            </td>

                            <td
                              onClick={(e) => e.stopPropagation()}
                              style={{ textAlign: "right" }}
                            >
                              {isChecked ? (
                                <div
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    width: "100%",
                                    maxWidth: "170px",
                                  }}
                                >
                                  <span
                                    style={{
                                      fontSize: "0.7rem",
                                      fontWeight: 700,
                                      color: "#64748b",
                                      marginRight: "4px",
                                    }}
                                  >
                                    Rp
                                  </span>
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    value={formatNumberWithSeparator(
                                      selectedPayMap[b.id],
                                    )}
                                    onChange={(e) =>
                                      handleChangeNominalBayar(
                                        b.id,
                                        sisa,
                                        e.target.value,
                                      )
                                    }
                                    style={{
                                      width: "100%",
                                      padding: "4px 8px",
                                      borderRadius: "4px",
                                      border: "1.5px solid #0284c7",
                                      fontWeight: 800,
                                      fontSize: "0.78rem",
                                      color: "#0f172a",
                                      background: "#ffffff",
                                      textAlign: "right",
                                    }}
                                  />
                                </div>
                              ) : (
                                <span style={{ color: "#94a3b8" }}>-</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                      {tagihanBulanan.length === 0 && (
                        <tr>
                          <td
                            colSpan={6}
                            style={{
                              padding: "20px",
                              textAlign: "center",
                              color: "#94a3b8",
                              fontSize: "0.76rem",
                            }}
                          >
                            Seluruh tagihan SPP Rutin Bulanan santri ini sudah
                            Lunas.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* =================================================================
                  SECTION 2: TAGIHAN TIPE BEBAS (NON-BULANAN) - STANDAR DATA-TABLE MASTER SANTRI
              ================================================================= */}
              <div className="table-container-card">
                {/* Header Strip Tagihan Tipe Bebas */}
                <div
                  style={{
                    padding: "8px 14px",
                    background: "#fffbeb",
                    borderBottom: "1px solid #fde68a",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "8px",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      flexWrap: "wrap",
                    }}
                  >
                    <span
                      style={{
                        fontWeight: 800,
                        fontSize: "0.78rem",
                        color: "#0f172a",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "5px",
                      }}
                    >
                      💰 Tagihan Tipe Bebas (Non-Bulanan)
                    </span>

                    {tagihanBebas.length > 0 && (
                      <label
                        onClick={handleToggleAllBebas}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "5px",
                          background: "#ffffff",
                          border: "1px solid #cbd5e1",
                          padding: "2px 8px",
                          borderRadius: "4px",
                          fontSize: "0.68rem",
                          fontWeight: 700,
                          color: "#334155",
                          cursor: "pointer",
                          userSelect: "none",
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={allBebasSelected}
                          onChange={() => {}}
                          style={{ accentColor: "#d97706", cursor: "pointer" }}
                        />
                        Pilih Semua (Pelunasan Sekaligus)
                      </label>
                    )}
                  </div>

                  <span
                    className="badge badge-warning"
                    style={{ fontSize: "0.65rem", fontWeight: 800 }}
                  >
                    {tagihanBebas.length} Tagihan
                  </span>
                </div>

                {/* Tabel Tagihan Tipe Bebas */}
                <div style={{ overflowX: "auto" }}>
                  <table className="data-table" style={{ fontSize: "0.76rem" }}>
                    <thead>
                      <tr>
                        <th className="td-center" style={{ width: "36px" }}>
                          <input
                            type="checkbox"
                            checked={allBebasSelected}
                            onChange={handleToggleAllBebas}
                            style={{
                              accentColor: "#d97706",
                              cursor: "pointer",
                            }}
                          />
                        </th>
                        <th style={{ minWidth: "340px" }}>POS PEMBAYARAN</th>
                        <th style={{ width: "240px" }}>
                          TIPE & PERIODE TAGIHAN
                        </th>
                        <th style={{ width: "140px", textAlign: "right" }}>
                          NOMINAL TAGIHAN
                        </th>
                        <th style={{ width: "140px", textAlign: "right" }}>
                          SISA TAGIHAN
                        </th>
                        <th style={{ width: "190px", textAlign: "right" }}>
                          NOMINAL BAYAR (RP)
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {tagihanBebas.map((b) => {
                        const isChecked = selectedPayMap[b.id] !== undefined;
                        const sisa = Math.round(
                          parseFloat(b.sisa_tagihan || 0),
                        );
                        const sudah = Math.round(
                          parseFloat(b.sudah_dibayar || 0),
                        );

                        return (
                          <tr
                            key={b.id}
                            style={{
                              background: isChecked ? "#fffbeb" : undefined,
                              cursor: "pointer",
                            }}
                            onClick={() => handleToggleBill(b)}
                          >
                            <td
                              className="td-center"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => handleToggleBill(b)}
                                style={{
                                  accentColor: "#d97706",
                                  cursor: "pointer",
                                  width: "14px",
                                  height: "14px",
                                }}
                              />
                            </td>

                            <td>
                              <div
                                style={{
                                  fontWeight: 700,
                                  color: "#0f172a",
                                  fontSize: "0.78rem",
                                }}
                              >
                                {b.nama_komponen || b.judul_tagihan}
                              </div>
                              <div
                                style={{
                                  fontSize: "0.65rem",
                                  color: "#64748b",
                                }}
                              >
                                Kode: {b.kode_tagihan}
                              </div>
                            </td>

                            <td>
                              <span
                                className="badge badge-warning"
                                style={{ fontSize: "0.65rem", fontWeight: 800 }}
                              >
                                💳{" "}
                                {b.periode_bulan ||
                                  "Satu Kali Bayar (Bebas / Bisa Dicicil)"}
                              </span>
                              <div
                                style={{
                                  fontSize: "0.65rem",
                                  color: "#64748b",
                                  marginTop: "2px",
                                }}
                              >
                                {sudah > 0
                                  ? `Sudah Dicicil: ${formatRupiah(sudah)}`
                                  : "Tagihan Tipe Bebas (Dapat Dicicil)"}
                              </div>
                            </td>

                            <td
                              style={{
                                fontWeight: 600,
                                color: "#1e293b",
                                textAlign: "right",
                              }}
                            >
                              {formatRupiah(b.total_tagihan)}
                            </td>

                            <td
                              style={{
                                fontWeight: 800,
                                color: "#dc2626",
                                textAlign: "right",
                              }}
                            >
                              {formatRupiah(sisa)}
                            </td>

                            <td
                              onClick={(e) => e.stopPropagation()}
                              style={{ textAlign: "right" }}
                            >
                              {isChecked ? (
                                <div
                                  style={{
                                    display: "inline-flex",
                                    flexDirection: "column",
                                    alignItems: "flex-end",
                                    width: "100%",
                                    maxWidth: "170px",
                                  }}
                                >
                                  <div
                                    style={{
                                      display: "inline-flex",
                                      alignItems: "center",
                                      width: "100%",
                                    }}
                                  >
                                    <span
                                      style={{
                                        fontSize: "0.7rem",
                                        fontWeight: 700,
                                        color: "#64748b",
                                        marginRight: "4px",
                                      }}
                                    >
                                      Rp
                                    </span>
                                    <input
                                      type="text"
                                      inputMode="numeric"
                                      value={formatNumberWithSeparator(
                                        selectedPayMap[b.id],
                                      )}
                                      onChange={(e) =>
                                        handleChangeNominalBayar(
                                          b.id,
                                          sisa,
                                          e.target.value,
                                        )
                                      }
                                      style={{
                                        width: "100%",
                                        padding: "4px 8px",
                                        borderRadius: "4px",
                                        border: "1.5px solid #d97706",
                                        fontWeight: 800,
                                        fontSize: "0.78rem",
                                        color: "#0f172a",
                                        background: "#ffffff",
                                        textAlign: "right",
                                      }}
                                    />
                                  </div>
                                  <div
                                    style={{
                                      display: "flex",
                                      gap: "3px",
                                      marginTop: "3px",
                                      width: "100%",
                                      justifyContent: "flex-end",
                                    }}
                                  >
                                    {[
                                      {
                                        label: "50%",
                                        val: Math.round(sisa * 0.5),
                                      },
                                      { label: "Lunas", val: sisa },
                                    ].map((qBtn) => (
                                      <button
                                        key={qBtn.label}
                                        type="button"
                                        onClick={() =>
                                          handleChangeNominalBayar(
                                            b.id,
                                            sisa,
                                            qBtn.val,
                                          )
                                        }
                                        style={{
                                          flex: 1,
                                          fontSize: "0.62rem",
                                          fontWeight: 700,
                                          padding: "1px 3px",
                                          borderRadius: "3px",
                                          border: "1px solid #cbd5e1",
                                          background: "#f8fafc",
                                          cursor: "pointer",
                                        }}
                                      >
                                        {qBtn.label}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              ) : (
                                <span style={{ color: "#94a3b8" }}>-</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                      {tagihanBebas.length === 0 && (
                        <tr>
                          <td
                            colSpan={6}
                            style={{
                              padding: "20px",
                              textAlign: "center",
                              color: "#94a3b8",
                              fontSize: "0.76rem",
                            }}
                          >
                            Tidak ada tagihan tipe bebas yang belum lunas.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : (
            /* =================================================================
               SUB-TAB RIWAYAT BAYAR SANTRI
            ================================================================= */
            <div className="table-container-card">
              <table className="data-table">
                <thead>
                  <tr>
                    <th className="td-center" style={{ width: "42px" }}>
                      NO
                    </th>
                    <th>NOMOR TRANSAKSI & KUITANSI</th>
                    <th className="td-center">METODE</th>
                    <th style={{ textAlign: "right" }}>TOTAL DIBAYAR</th>
                    <th className="td-center">STATUS</th>
                    <th>TANGGAL BAYAR</th>
                    <th className="td-center" style={{ width: "195px" }}>
                      RINCIAN &amp; AKSI
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {riwayatSantri.map((r, idx) => {
                    const itemCount = countItemDibayar(r.item_dibayar);
                    const statusBadgeClass =
                      r.status_pembayaran === "Berhasil"
                        ? "badge-success"
                        : r.status_pembayaran === "Pending"
                          ? "badge-warning"
                          : "badge-danger";
                    return (
                      <tr key={r.id || idx}>
                        <td
                          className="td-center"
                          style={{ fontWeight: 600, color: "#64748b" }}
                        >
                          {idx + 1}
                        </td>
                        <td>
                          <div style={{ fontWeight: 800, color: "#0f172a" }}>
                            {r.nomor_transaksi}
                          </div>
                          <div
                            style={{
                              fontSize: "0.7rem",
                              color: "#0284c7",
                              fontWeight: 700,
                            }}
                          >
                            Kuitansi: {r.kuitansi_nomor || "-"}
                          </div>
                        </td>
                        <td className="td-center">
                          <span className="badge badge-info">
                            {r.channel_pembayaran || r.metode_pembayaran}
                          </span>
                        </td>
                        <td
                          style={{
                            textAlign: "right",
                            fontWeight: 800,
                            color: "#059669",
                          }}
                        >
                          {formatRupiah(r.total_bayar)}
                        </td>
                        <td className="td-center">
                          <span className={`badge ${statusBadgeClass}`}>
                            {r.status_pembayaran}
                          </span>
                        </td>
                        <td style={{ fontSize: "0.75rem", color: "#64748b" }}>
                          {r.tanggal_bayar
                            ? new Date(r.tanggal_bayar).toLocaleString("id-ID")
                            : "-"}
                        </td>
                        <td className="td-center">
                          <div
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              gap: "6px",
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => handleOpenDetailRiwayat(r)}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "5px",
                                background: "#eff6ff",
                                color: "#1d4ed8",
                                border: "1px solid #bfdbfe",
                                borderRadius: "8px",
                                padding: "5px 10px",
                                fontSize: "0.72rem",
                                fontWeight: 700,
                                cursor: "pointer",
                              }}
                            >
                              <Eye size={13} /> Detail
                            </button>
                            {r.status_pembayaran !== "Batal" && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleOpenCancelTransaksiModal(r)
                                }
                                title="Batalkan transaksi & kembalikan tagihan"
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "4px",
                                  background: "#fef2f2",
                                  color: "#dc2626",
                                  border: "1px solid #fecaca",
                                  borderRadius: "8px",
                                  padding: "5px 9px",
                                  fontSize: "0.72rem",
                                  fontWeight: 700,
                                  cursor: "pointer",
                                }}
                              >
                                <Trash2 size={13} /> Batalkan
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {riwayatSantri.length === 0 && (
                    <tr>
                      <td
                        colSpan={7}
                        style={{
                          padding: "32px",
                          textAlign: "center",
                          color: "#94a3b8",
                        }}
                      >
                        Belum ada riwayat transaksi pembayaran untuk santri ini.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* =================================================================
              FLOATING STICKY CHECKOUT BAR SAAT ADA TAGIHAN YANG DICENTANG
          ================================================================= */}
          {selectedIds.length > 0 && (
            <div
              style={{
                position: "fixed",
                bottom: "16px",
                left: "260px",
                right: "24px",
                background: "linear-gradient(135deg, #0f172a 0%, #1e293b 100%)",
                color: "#ffffff",
                borderRadius: "14px",
                padding: "14px 22px",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "14px",
                boxShadow: "0 20px 40px rgba(15, 23, 42, 0.45)",
                border: "1px solid rgba(255,255,255,0.15)",
                zIndex: 900,
              }}
            >
              <div
                style={{ display: "flex", alignItems: "center", gap: "16px" }}
              >
                <div>
                  <div
                    style={{
                      fontSize: "0.7rem",
                      color: "#94a3b8",
                      fontWeight: 700,
                    }}
                  >
                    TOTAL PEMBAYARAN ({selectedIds.length} TAGIHAN TERPILIH)
                  </div>
                  <div
                    style={{
                      fontSize: "1.25rem",
                      fontWeight: 800,
                      color: "#34d399",
                    }}
                  >
                    {formatRupiah(totalSelectedBayar)}
                  </div>
                </div>
              </div>

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                  flexWrap: "wrap",
                }}
              >
                <select
                  value={metodeBayarKasir}
                  onChange={(e) => setMetodeBayarKasir(e.target.value)}
                  style={{
                    padding: "9px 12px",
                    borderRadius: "8px",
                    border: "1px solid rgba(255,255,255,0.25)",
                    background: "rgba(255,255,255,0.1)",
                    color: "#ffffff",
                    fontWeight: 700,
                    fontSize: "0.8rem",
                  }}
                >
                  <option value="Tunai / Kasir" style={{ color: "#0f172a" }}>
                    Cash / Tunai (Langsung Sah)
                  </option>
                  <option
                    value="Transfer Bank (Pending)"
                    style={{ color: "#0f172a" }}
                  >
                    Transfer Bank (Belum Masuk / Pending)
                  </option>
                  <option
                    value="Transfer Bank (Sah)"
                    style={{ color: "#0f172a" }}
                  >
                    Transfer Bank (Sudah Masuk Rekening)
                  </option>
                  {midtransEnabled && (
                    <option value="QRIS Pesantren" style={{ color: "#0f172a" }}>
                      QRIS Pesantren (Langsung Sah)
                    </option>
                  )}
                </select>

                {metodeBayarKasir.includes("Transfer") &&
                  (rekeningTujuanList.length > 0 ? (
                    <select
                      value={selectedRekeningKasirId}
                      onChange={(e) =>
                        setSelectedRekeningKasirId(e.target.value)
                      }
                      style={{
                        padding: "9px 12px",
                        borderRadius: "8px",
                        border: "1px solid rgba(52, 211, 153, 0.55)",
                        background: "rgba(6, 78, 59, 0.55)",
                        color: "#ffffff",
                        fontWeight: 700,
                        fontSize: "0.8rem",
                        maxWidth: "290px",
                      }}
                    >
                      <option value="" style={{ color: "#0f172a" }}>
                        -- Pilih Bank & Rekening Tujuan --
                      </option>
                      {rekeningTujuanList.map((r) => (
                        <option
                          key={r.id}
                          value={String(r.id)}
                          style={{ color: "#0f172a" }}
                        >
                          {r.nama_bank} • {r.nomor_rekening} (a.n. {r.atas_nama}
                          )
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span
                      style={{
                        padding: "7px 11px",
                        borderRadius: "8px",
                        background: "rgba(245, 158, 11, 0.2)",
                        border: "1px solid rgba(251, 191, 36, 0.5)",
                        color: "#fde68a",
                        fontSize: "0.74rem",
                        fontWeight: 700,
                      }}
                    >
                      Belum ada rekening aktif (Atur di Transfer Manual &amp;
                      Rekening)
                    </span>
                  ))}

                <button
                  type="button"
                  onClick={() => setSelectedPayMap({})}
                  style={{
                    padding: "9px 14px",
                    borderRadius: "8px",
                    border: "1px solid rgba(255,255,255,0.25)",
                    background: "transparent",
                    color: "#cbd5e1",
                    fontWeight: 700,
                    fontSize: "0.78rem",
                    cursor: "pointer",
                  }}
                >
                  Reset Pilihan
                </button>

                <button
                  type="button"
                  disabled={processingPay}
                  onClick={handleProsesPembayaranKasir}
                  style={{
                    padding: "10px 20px",
                    borderRadius: "8px",
                    border: "none",
                    background:
                      "linear-gradient(135deg, #10b981 0%, #059669 100%)",
                    color: "#ffffff",
                    fontWeight: 800,
                    fontSize: "0.84rem",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "8px",
                    boxShadow: "0 4px 14px rgba(16, 185, 129, 0.4)",
                  }}
                >
                  <CheckCircle2 size={16} />
                  {processingPay
                    ? "Memproses..."
                    : `Proses Pembayaran (${formatRupiah(totalSelectedBayar)})`}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =========================================================================
          VIEW 2: REKAP TUNGGAKAN SEMUA SANTRI & LOG TRANSAKSI
      ========================================================================= */}
      {viewMode === "rekap" && (
        <div>
          <div className="top-stats-grid">
            <div className="stat-card-colored stat-card-blue">
              <div>
                <div className="stat-colored-title">
                  TOTAL TAGIHAN DITERBITKAN
                </div>
                <div
                  className="stat-colored-number"
                  style={{ fontSize: "1.35rem" }}
                >
                  {formatRupiah(dataRekap.summary?.total_nominal_tagihan)}
                </div>
              </div>
              <div className="stat-colored-icon-box">
                <DollarSign size={22} />
              </div>
            </div>

            <div className="stat-card-colored stat-card-green">
              <div>
                <div className="stat-colored-title">
                  PEMBAYARAN TERVERIFIKASI
                </div>
                <div
                  className="stat-colored-number"
                  style={{ fontSize: "1.35rem" }}
                >
                  {formatRupiah(dataRekap.summary?.total_terbayar)}
                </div>
              </div>
              <div className="stat-colored-icon-box">
                <CheckCircle2 size={22} />
              </div>
            </div>

            <div className="stat-card-colored stat-card-amber">
              <div>
                <div className="stat-colored-title">TOTAL SISA TUNGGAKAN</div>
                <div
                  className="stat-colored-number"
                  style={{ fontSize: "1.35rem" }}
                >
                  {formatRupiah(dataRekap.summary?.total_tunggakan)}
                </div>
              </div>
              <div className="stat-colored-icon-box">
                <Clock size={22} />
              </div>
            </div>

            <div className="stat-card-colored stat-card-purple">
              <div>
                <div className="stat-colored-title">POS KOMPONEN BIAYA</div>
                <div className="stat-colored-number">
                  {dataRekap.komponenBiaya?.length || 0} Pos
                </div>
              </div>
              <div className="stat-colored-icon-box">
                <Layers size={22} />
              </div>
            </div>
          </div>

          <div className="tab-filter-bar">
            <button
              className={`tab-btn ${rekapTab === "semua" ? "active" : ""}`}
              onClick={() => {
                setRekapTab("semua");
                setRekapPage(1);
                setRekapJumpPage("");
              }}
            >
              Daftar Semua Tagihan (
              {Number(
                dataRekap.tabCounts?.semua ??
                  dataRekap.semuaTagihan?.length ??
                  0,
              ).toLocaleString("id-ID")}
              )
            </button>
            <button
              className={`tab-btn ${rekapTab === "tunggakan" ? "active" : ""}`}
              onClick={() => {
                setRekapTab("tunggakan");
                setRekapPage(1);
                setRekapJumpPage("");
              }}
            >
              Rekap Tunggakan per Santri (
              {Number(
                dataRekap.tabCounts?.tunggakan ??
                  dataRekap.tunggakanSantri?.length ??
                  0,
              ).toLocaleString("id-ID")}
              )
            </button>
            <button
              className={`tab-btn ${rekapTab === "transaksi" ? "active" : ""}`}
              onClick={() => {
                setRekapTab("transaksi");
                setRekapPage(1);
                setRekapJumpPage("");
              }}
            >
              Log Transaksi &amp; Kuitansi (
              {Number(
                dataRekap.tabCounts?.transaksi ??
                  dataRekap.transaksiTerakhir?.length ??
                  0,
              ).toLocaleString("id-ID")}
              )
            </button>
            <button
              className={`tab-btn ${rekapTab === "pending" ? "active" : ""}`}
              onClick={() => {
                setRekapTab("pending");
                setRekapPage(1);
                setRekapJumpPage("");
              }}
            >
              Pending Transfer (
              {Number(
                dataRekap.tabCounts?.pending ??
                  dataRekap.transaksiPending?.length ??
                  0,
              ).toLocaleString("id-ID")}
              )
            </button>
          </div>

          <div
            className="filter-search-box"
            style={{
              display: "flex",
              gap: "8px",
              alignItems: "center",
              flexWrap: "wrap",
            }}
          >
            <div
              className="filter-search-input"
              style={{ flex: 1, minWidth: "240px" }}
            >
              <Search size={15} color="#94a3b8" />
              <input
                type="text"
                placeholder="Cari santri, NIS, kode tagihan, atau nomor kuitansi..."
                value={rekapSearch}
                onChange={(e) => {
                  setRekapSearch(e.target.value);
                  setRekapPage(1);
                  setRekapJumpPage("");
                }}
              />
            </div>

            {rekapTab === "semua" && (
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={() =>
                    setPinSettingsModal({
                      isOpen: true,
                      pin_lama: "",
                      pin_baru: "",
                      konfirmasi_pin: "",
                      showPin: false,
                      error: "",
                      saving: false,
                    })
                  }
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    padding: "7px 12px",
                    borderRadius: "8px",
                    border: "1px solid #cbd5e1",
                    background: "#ffffff",
                    color: "#334155",
                    fontSize: "0.76rem",
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                  title="Atur atau Ubah PIN Keamanan Hapus Tagihan"
                >
                  <KeyRound size={13} /> Atur PIN Hapus
                </button>
                <button
                  type="button"
                  disabled={
                    Number(
                      dataRekap.tabCounts?.semua ??
                        dataRekap.semuaTagihan?.length ??
                        0,
                    ) === 0
                  }
                  onClick={handleOpenDeleteAllModal}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    padding: "7px 14px",
                    borderRadius: "8px",
                    border: "none",
                    background:
                      Number(
                        dataRekap.tabCounts?.semua ??
                          dataRekap.semuaTagihan?.length ??
                          0,
                      ) === 0
                        ? "#fca5a5"
                        : "#dc2626",
                    color: "#ffffff",
                    fontSize: "0.76rem",
                    fontWeight: 700,
                    cursor:
                      Number(
                        dataRekap.tabCounts?.semua ??
                          dataRekap.semuaTagihan?.length ??
                          0,
                      ) === 0
                        ? "not-allowed"
                        : "pointer",
                  }}
                >
                  <Trash2 size={13} /> Hapus Semua
                </button>
              </div>
            )}
          </div>

          <div className="table-container-card">
            {rekapTab === "semua" && (
              <table className="data-table">
                <thead>
                  <tr>
                    <th className="td-center" style={{ width: "54px" }}>
                      NO
                    </th>
                    <th>SANTRI & NIS</th>
                    <th>POS TAGIHAN & PERIODE</th>
                    <th className="td-center">KATEGORI</th>
                    <th style={{ textAlign: "right" }}>TOTAL</th>
                    <th style={{ textAlign: "right" }}>DIBAYAR</th>
                    <th style={{ textAlign: "right" }}>SISA</th>
                    <th className="td-center">STATUS</th>
                    <th className="td-center" style={{ width: "110px" }}>
                      AKSI
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {loadingRekapList ? (
                    <tr>
                      <td
                        colSpan={9}
                        style={{
                          padding: "28px",
                          textAlign: "center",
                          color: "#64748b",
                        }}
                      >
                        Memuat data tagihan...
                      </td>
                    </tr>
                  ) : rekapRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={9}
                        style={{
                          padding: "28px",
                          textAlign: "center",
                          color: "#94a3b8",
                        }}
                      >
                        {rekapSearch.trim()
                          ? `Tidak ditemukan tagihan untuk "${rekapSearch}".`
                          : "Belum ada data tagihan."}
                      </td>
                    </tr>
                  ) : (
                    rekapRows.map((item, idx) => (
                      <tr key={item.id || idx}>
                        <td className="td-center">
                          {(rekapPagination.page - 1) * rekapPagination.limit +
                            idx +
                            1}
                        </td>
                        <td>
                          <div style={{ fontWeight: 700, color: "#0f172a" }}>
                            {item.nama_santri}
                          </div>
                          <div style={{ fontSize: "0.68rem", color: "#0284c7" }}>
                            NIS: {item.nis}
                          </div>
                        </td>
                        <td>
                          <div style={{ fontWeight: 700 }}>
                            {item.judul_tagihan}
                          </div>
                          <div style={{ fontSize: "0.68rem", color: "#64748b" }}>
                            {item.kode_tagihan} • {item.periode_bulan || "-"}
                          </div>
                        </td>
                        <td className="td-center">
                          <span
                            className={`badge ${item.kategori === "Bulanan" ? "badge-info" : "badge-purple"}`}
                          >
                            {item.kategori}
                          </span>
                        </td>
                        <td style={{ textAlign: "right", fontWeight: 700 }}>
                          {formatRupiah(item.total_tagihan)}
                        </td>
                        <td
                          style={{
                            textAlign: "right",
                            fontWeight: 700,
                            color: "#059669",
                          }}
                        >
                          {formatRupiah(item.sudah_dibayar)}
                        </td>
                        <td
                          style={{
                            textAlign: "right",
                            fontWeight: 800,
                            color: "#dc2626",
                          }}
                        >
                          {formatRupiah(item.sisa_tagihan)}
                        </td>
                        <td className="td-center">
                          <span
                            className={`badge ${item.status === "Lunas" ? "badge-success" : item.status === "Cicilan" ? "badge-warning" : "badge-danger"}`}
                          >
                            {item.status}
                          </span>
                        </td>
                        <td className="td-center">
                          <div style={{ display: "inline-flex", gap: "6px" }}>
                            <button
                              className="btn-action btn-action-edit"
                              onClick={() => openEditTagihan(item)}
                              title="Edit / Cicil"
                            >
                              <Edit3 size={13} />
                            </button>
                            <button
                              className="btn-action btn-action-delete"
                              onClick={() => handleDeleteTagihan(item)}
                              title="Hapus"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {rekapTab === "tunggakan" && (
              <table className="data-table">
                <thead>
                  <tr>
                    <th className="td-center" style={{ width: "54px" }}>
                      NO
                    </th>
                    <th>NAMA SANTRI & NIS</th>
                    <th>ASRAMA</th>
                    <th style={{ textAlign: "right" }}>TUNGGAKAN BULANAN</th>
                    <th style={{ textAlign: "right" }}>TUNGGAKAN BEBAS</th>
                    <th style={{ textAlign: "right" }}>TOTAL TUNGGAKAN</th>
                    <th className="td-center">AKSI</th>
                  </tr>
                </thead>
                <tbody>
                  {loadingRekapList ? (
                    <tr>
                      <td
                        colSpan={7}
                        style={{
                          padding: "28px",
                          textAlign: "center",
                          color: "#64748b",
                        }}
                      >
                        Memuat data tunggakan...
                      </td>
                    </tr>
                  ) : rekapRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        style={{
                          padding: "28px",
                          textAlign: "center",
                          color: "#94a3b8",
                        }}
                      >
                        {rekapSearch.trim()
                          ? `Tidak ditemukan santri menunggak untuk "${rekapSearch}".`
                          : "Tidak ada tunggakan santri."}
                      </td>
                    </tr>
                  ) : (
                    rekapRows.map((item, idx) => (
                      <tr key={item.santri_id || idx}>
                        <td className="td-center">
                          {(rekapPagination.page - 1) * rekapPagination.limit +
                            idx +
                            1}
                        </td>
                        <td>
                          <div style={{ fontWeight: 700 }}>
                            {item.nama_santri}
                          </div>
                          <div style={{ fontSize: "0.68rem", color: "#0284c7" }}>
                            NIS: {item.nis}
                          </div>
                        </td>
                        <td>{item.nama_asrama || "-"}</td>
                        <td
                          style={{
                            textAlign: "right",
                            fontWeight: 700,
                            color: "#d97706",
                          }}
                        >
                          {formatRupiah(item.tunggakan_bulanan)}
                        </td>
                        <td
                          style={{
                            textAlign: "right",
                            fontWeight: 700,
                            color: "#0284c7",
                          }}
                        >
                          {formatRupiah(item.tunggakan_biaya_masuk)}
                        </td>
                        <td
                          style={{
                            textAlign: "right",
                            fontWeight: 800,
                            color: "#dc2626",
                          }}
                        >
                          {formatRupiah(item.total_tunggakan)}
                        </td>
                        <td className="td-center">
                          <button
                            type="button"
                            className="btn btn-primary"
                            onClick={() => {
                              setSelectedSantriId(String(item.santri_id));
                              setSantriSearchText(
                                `${item.nama_santri} (${item.nis})`,
                              );
                              setViewMode("kasir");
                            }}
                          >
                            Buka Kasir Santri
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {rekapTab === "transaksi" && (
              <table className="data-table">
                <thead>
                  <tr>
                    <th className="td-center" style={{ width: "54px" }}>
                      NO
                    </th>
                    <th>NOMOR TRANSAKSI</th>
                    <th>NAMA SANTRI</th>
                    <th className="td-center">METODE</th>
                    <th style={{ textAlign: "right" }}>TOTAL BAYAR</th>
                    <th>KUITANSI</th>
                    <th>TANGGAL BAYAR</th>
                    <th className="td-center" style={{ width: "195px" }}>
                      AKSI
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {loadingRekapList ? (
                    <tr>
                      <td
                        colSpan={8}
                        style={{
                          padding: "28px",
                          textAlign: "center",
                          color: "#64748b",
                        }}
                      >
                        Memuat log transaksi...
                      </td>
                    </tr>
                  ) : rekapRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={8}
                        style={{
                          padding: "28px",
                          textAlign: "center",
                          color: "#94a3b8",
                        }}
                      >
                        {rekapSearch.trim()
                          ? `Tidak ditemukan transaksi untuk "${rekapSearch}".`
                          : "Belum ada transaksi pembayaran berhasil."}
                      </td>
                    </tr>
                  ) : (
                    rekapRows.map((trx, idx) => (
                      <tr key={trx.id || idx}>
                        <td className="td-center">
                          {(rekapPagination.page - 1) * rekapPagination.limit +
                            idx +
                            1}
                        </td>
                        <td>
                          <code>{trx.nomor_transaksi}</code>
                        </td>
                        <td>
                          <div style={{ fontWeight: 700 }}>
                            {trx.nama_santri}
                          </div>
                          <div style={{ fontSize: "0.68rem", color: "#64748b" }}>
                            NIS: {trx.nis}
                          </div>
                        </td>
                        <td className="td-center">
                          <span className="badge badge-info">
                            {trx.channel_pembayaran || trx.metode_pembayaran}
                          </span>
                        </td>
                        <td
                          style={{
                            textAlign: "right",
                            fontWeight: 800,
                            color: "#059669",
                          }}
                        >
                          {formatRupiah(trx.total_bayar)}
                        </td>
                        <td>
                          <code>{trx.kuitansi_nomor || "-"}</code>
                        </td>
                        <td>
                          {trx.tanggal_bayar
                            ? new Date(trx.tanggal_bayar).toLocaleString(
                                "id-ID",
                              )
                            : "-"}
                        </td>
                        <td className="td-center">
                          <div
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              gap: "6px",
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => handleOpenDetailRiwayat(trx)}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "5px",
                                background: "#eff6ff",
                                color: "#1d4ed8",
                                border: "1px solid #bfdbfe",
                                borderRadius: "8px",
                                padding: "5px 10px",
                                fontSize: "0.72rem",
                                fontWeight: 700,
                                cursor: "pointer",
                              }}
                            >
                              <Eye size={13} /> Detail
                            </button>
                            {trx.status_pembayaran !== "Batal" && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleOpenCancelTransaksiModal(trx)
                                }
                                title="Batalkan transaksi & kembalikan tagihan"
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "4px",
                                  background: "#fef2f2",
                                  color: "#dc2626",
                                  border: "1px solid #fecaca",
                                  borderRadius: "8px",
                                  padding: "5px 9px",
                                  fontSize: "0.72rem",
                                  fontWeight: 700,
                                  cursor: "pointer",
                                }}
                              >
                                <Trash2 size={13} /> Batalkan
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {rekapTab === "pending" && (
              <table className="data-table">
                <thead>
                  <tr>
                    <th className="td-center" style={{ width: "54px" }}>
                      NO
                    </th>
                    <th>NOMOR TRANSAKSI</th>
                    <th>NAMA SANTRI</th>
                    <th className="td-center">METODE</th>
                    <th style={{ textAlign: "right" }}>NOMINAL</th>
                    <th className="td-center">STATUS</th>
                    <th className="td-center">AKSI VERIFIKASI</th>
                  </tr>
                </thead>
                <tbody>
                  {loadingRekapList ? (
                    <tr>
                      <td
                        colSpan={7}
                        style={{
                          padding: "28px",
                          textAlign: "center",
                          color: "#64748b",
                        }}
                      >
                        Memuat transaksi pending...
                      </td>
                    </tr>
                  ) : rekapRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        style={{
                          padding: "28px",
                          textAlign: "center",
                          color: "#94a3b8",
                        }}
                      >
                        Tidak ada transaksi transfer yang masih pending.
                      </td>
                    </tr>
                  ) : (
                    rekapRows.map((trx, idx) => (
                      <tr key={trx.id || idx}>
                        <td className="td-center">
                          {(rekapPagination.page - 1) * rekapPagination.limit +
                            idx +
                            1}
                        </td>
                        <td>
                          <code>{trx.nomor_transaksi}</code>
                        </td>
                        <td>
                          <div style={{ fontWeight: 700 }}>
                            {trx.nama_santri}
                          </div>
                          <div style={{ fontSize: "0.68rem", color: "#64748b" }}>
                            NIS: {trx.nis}{" "}
                            {trx.rincian_item ? `• ${trx.rincian_item}` : ""}
                          </div>
                        </td>
                        <td className="td-center">
                          <span className="badge badge-warning">
                            {trx.channel_pembayaran ||
                              trx.metode_pembayaran ||
                              "Transfer"}
                          </span>
                        </td>
                        <td
                          style={{
                            textAlign: "right",
                            fontWeight: 800,
                            color: "#d97706",
                          }}
                        >
                          {formatRupiah(trx.total_bayar)}
                        </td>
                        <td className="td-center">
                          <span className="badge badge-warning">
                            Pending (Belum Masuk Kas)
                          </span>
                        </td>
                        <td className="td-center">
                          <div style={{ display: "inline-flex", gap: "6px" }}>
                            <button
                              type="button"
                              className="btn btn-primary"
                              disabled={processingPay}
                              onClick={() =>
                                handleKonfirmasiTransferPendingAdmin(trx)
                              }
                              style={{
                                padding: "5px 10px",
                                fontSize: "0.72rem",
                              }}
                            >
                              Konfirmasi Masuk
                            </button>
                            <button
                              type="button"
                              className="btn btn-outline"
                              disabled={processingPay}
                              onClick={() => handleBatalkanPendingAdmin(trx)}
                              style={{
                                padding: "5px 10px",
                                fontSize: "0.72rem",
                                color: "#dc2626",
                                borderColor: "#fecaca",
                              }}
                            >
                              Batal
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {/* PAGINATION FOOTER (25 BARIS PER HALAMAN) */}
            {rekapPagination.totalRecords > 0 && (() => {
              const cur = rekapPagination.page || 1;
              const totP = rekapPagination.totalPages || 1;
              const totR = rekapPagination.totalRecords || 0;
              const lim = rekapPagination.limit || REKAP_PAGE_SIZE;
              const startIdx = (cur - 1) * lim + 1;
              const endIdx = Math.min(cur * lim, totR);

              const pages = [];
              if (totP <= 7) {
                for (let i = 1; i <= totP; i++) pages.push(i);
              } else {
                pages.push(1);
                if (cur > 3) pages.push("...");
                const from = Math.max(2, cur - 1);
                const to = Math.min(totP - 1, cur + 1);
                for (let i = from; i <= to; i++) pages.push(i);
                if (cur < totP - 2) pages.push("...");
                pages.push(totP);
              }

              const btnBase = {
                minWidth: "30px",
                height: "30px",
                padding: "0 8px",
                borderRadius: "6px",
                border: "1px solid #cbd5e1",
                background: "#ffffff",
                color: "#334155",
                fontSize: "0.74rem",
                fontWeight: 700,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
              };

              return (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: "10px",
                    padding: "10px 14px",
                    borderTop: "1px solid #e2e8f0",
                    background: "#f8fafc",
                  }}
                >
                  <div
                    style={{
                      fontSize: "0.75rem",
                      color: "#475569",
                      fontWeight: 600,
                    }}
                  >
                    Menampilkan{" "}
                    <strong style={{ color: "#0f172a" }}>
                      {startIdx.toLocaleString("id-ID")}–
                      {endIdx.toLocaleString("id-ID")}
                    </strong>{" "}
                    dari{" "}
                    <strong style={{ color: "#0f172a" }}>
                      {totR.toLocaleString("id-ID")}
                    </strong>{" "}
                    data (Hal.{" "}
                    <strong style={{ color: "#0f172a" }}>
                      {cur.toLocaleString("id-ID")}
                    </strong>{" "}
                    / {totP.toLocaleString("id-ID")})
                  </div>

                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: "4px",
                    }}
                  >
                    <button
                      type="button"
                      disabled={cur <= 1 || loadingRekapList}
                      onClick={() => setRekapPage(1)}
                      style={{
                        ...btnBase,
                        opacity: cur <= 1 ? 0.45 : 1,
                        cursor: cur <= 1 ? "not-allowed" : "pointer",
                      }}
                      title="Halaman Pertama"
                    >
                      «
                    </button>
                    <button
                      type="button"
                      disabled={cur <= 1 || loadingRekapList}
                      onClick={() => setRekapPage((p) => Math.max(1, p - 1))}
                      style={{
                        ...btnBase,
                        opacity: cur <= 1 ? 0.45 : 1,
                        cursor: cur <= 1 ? "not-allowed" : "pointer",
                      }}
                    >
                      ‹ Prev
                    </button>

                    {pages.map((p, i) =>
                      p === "..." ? (
                        <span
                          key={`el-${i}`}
                          style={{
                            padding: "0 4px",
                            fontSize: "0.75rem",
                            color: "#94a3b8",
                            fontWeight: 700,
                          }}
                        >
                          ...
                        </span>
                      ) : (
                        <button
                          key={p}
                          type="button"
                          disabled={loadingRekapList}
                          onClick={() => setRekapPage(p)}
                          style={{
                            ...btnBase,
                            background: p === cur ? "#0284c7" : "#ffffff",
                            color: p === cur ? "#ffffff" : "#334155",
                            borderColor: p === cur ? "#0284c7" : "#cbd5e1",
                          }}
                        >
                          {p.toLocaleString("id-ID")}
                        </button>
                      ),
                    )}

                    <button
                      type="button"
                      disabled={cur >= totP || loadingRekapList}
                      onClick={() =>
                        setRekapPage((p) => Math.min(totP, p + 1))
                      }
                      style={{
                        ...btnBase,
                        opacity: cur >= totP ? 0.45 : 1,
                        cursor: cur >= totP ? "not-allowed" : "pointer",
                      }}
                    >
                      Next ›
                    </button>
                    <button
                      type="button"
                      disabled={cur >= totP || loadingRekapList}
                      onClick={() => setRekapPage(totP)}
                      style={{
                        ...btnBase,
                        opacity: cur >= totP ? 0.45 : 1,
                        cursor: cur >= totP ? "not-allowed" : "pointer",
                      }}
                      title="Halaman Terakhir"
                    >
                      »
                    </button>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const num = parseInt(rekapJumpPage, 10);
                        if (!isNaN(num) && num >= 1 && num <= totP) {
                          setRekapPage(num);
                          setRekapJumpPage("");
                        }
                      }}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "4px",
                        marginLeft: "8px",
                      }}
                    >
                      <span
                        style={{
                          fontSize: "0.72rem",
                          color: "#64748b",
                          fontWeight: 600,
                        }}
                      >
                        Ke hal:
                      </span>
                      <input
                        type="number"
                        min={1}
                        max={totP}
                        value={rekapJumpPage}
                        onChange={(e) => setRekapJumpPage(e.target.value)}
                        placeholder={String(cur)}
                        style={{
                          width: "56px",
                          height: "30px",
                          padding: "0 6px",
                          borderRadius: "6px",
                          border: "1px solid #cbd5e1",
                          fontSize: "0.74rem",
                          fontWeight: 700,
                          textAlign: "center",
                          background: "#ffffff",
                        }}
                      />
                      <button
                        type="submit"
                        style={{
                          ...btnBase,
                          background: "#0f172a",
                          color: "#ffffff",
                          borderColor: "#0f172a",
                        }}
                      >
                        Go
                      </button>
                    </form>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL TAMBAH / EDIT TAGIHAN CUSTOM (FULL-SCREEN 2 KOLOM TANPA JUDUL MANUAL)
      ========================================================================= */}
      {isModalOpen &&
        (() => {
          const selectedSantriObj = santriList.find(
            (s) => String(s.id) === String(formTagihan.santri_id),
          );
          const selectedKompObj = (dataRekap.komponenBiaya || []).find(
            (k) => String(k.id) === String(formTagihan.komponen_id),
          );
          const isBulananKomp =
            !selectedKompObj || selectedKompObj.kategori === "Bulanan";

          const filteredModalKomponen = (dataRekap.komponenBiaya || []).filter(
            (k) => {
              if (modalFilterTipe === "Bulanan")
                return k.kategori === "Bulanan";
              if (modalFilterTipe === "Sekali Bayar")
                return k.kategori !== "Bulanan";
              return true;
            },
          );

          const totalNum = Math.max(
            0,
            parseFloat(formTagihan.total_tagihan) || 0,
          );
          const dibayarNum =
            skemaBayar === "lunas"
              ? totalNum
              : skemaBayar === "belum"
                ? 0
                : Math.min(
                    totalNum,
                    Math.max(0, parseFloat(formTagihan.sudah_dibayar) || 0),
                  );
          const sisaNum = Math.max(0, totalNum - dibayarNum);
          const persenLunas =
            totalNum > 0
              ? Math.min(100, Math.round((dibayarNum / totalNum) * 100))
              : 0;

          const autoJudulPreview = selectedKompObj
            ? `${selectedKompObj.nama_komponen}${formTagihan.periode_bulan ? ` - ${formTagihan.periode_bulan}` : ""}`
            : "Pilih Komponen Biaya";

          return (
            <div
              style={{
                position: "fixed",
                inset: 0,
                background: "rgba(15, 23, 42, 0.72)",
                backdropFilter: "blur(6px)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                zIndex: 9999,
                padding: "16px",
              }}
            >
              <div
                style={{
                  background: "#f8fafc",
                  borderRadius: "18px",
                  width: "96vw",
                  maxWidth: "1160px",
                  minHeight: "82vh",
                  maxHeight: "94vh",
                  display: "flex",
                  flexDirection: "column",
                  overflow: "hidden",
                  boxShadow: "0 25px 60px -15px rgba(0, 0, 0, 0.45)",
                  border: "1px solid #cbd5e1",
                }}
              >
                {/* Header */}
                <div
                  style={{
                    padding: "16px 24px",
                    background:
                      "linear-gradient(135deg, #064e3b 0%, #047857 55%, #059669 100%)",
                    color: "#ffffff",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "12px",
                    }}
                  >
                    <CreditCard size={22} />
                    <div>
                      <h3
                        style={{
                          margin: 0,
                          fontWeight: 800,
                          fontSize: "1.05rem",
                        }}
                      >
                        {formMode === "add"
                          ? "Tambah Tagihan Custom Santri"
                          : "Kelola Tagihan & Cicilan Santri"}
                      </h3>
                      <div style={{ fontSize: "0.74rem", color: "#d1fae5" }}>
                        Pilih Pos Biaya Bulanan atau Satu Kali Bayar (Bisa
                        Dicicil)
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    style={{
                      background: "rgba(255,255,255,0.18)",
                      border: "none",
                      color: "#fff",
                      cursor: "pointer",
                      padding: "6px 12px",
                      borderRadius: "8px",
                      fontWeight: 700,
                      display: "flex",
                      alignItems: "center",
                      gap: "6px",
                    }}
                  >
                    <X size={16} /> Tutup
                  </button>
                </div>

                <form
                  onSubmit={handleSimpanTagihan}
                  style={{
                    flex: 1,
                    overflowY: "auto",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                  }}
                >
                  <div
                    style={{
                      padding: "22px 24px",
                      display: "grid",
                      gridTemplateColumns:
                        "repeat(auto-fit, minmax(440px, 1fr))",
                      gap: "22px",
                      alignItems: "start",
                    }}
                  >
                    {/* Kolom Kiri */}
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "16px",
                      }}
                    >
                      <div
                        style={{
                          background: "#ffffff",
                          borderRadius: "14px",
                          padding: "18px",
                          border: "1px solid #e2e8f0",
                        }}
                      >
                        <label
                          style={{
                            fontSize: "0.82rem",
                            fontWeight: 800,
                            color: "#0f172a",
                            display: "block",
                            marginBottom: "8px",
                          }}
                        >
                          1. Pilih Santri *
                        </label>
                        <SearchableSelect
                          options={santriList.map((s) => ({
                            value: s.id,
                            label: s.nama_santri,
                            sublabel: `NIS: ${s.nis} • ${s.nama_asrama || "Asrama"}`,
                          }))}
                          value={formTagihan.santri_id}
                          onChange={(val) =>
                            setFormTagihan({ ...formTagihan, santri_id: val })
                          }
                          placeholder="-- Pilih atau cari santri --"
                        />
                        {selectedSantriObj && (
                          <div
                            style={{
                              marginTop: "10px",
                              fontSize: "0.75rem",
                              color: "#0369a1",
                              fontWeight: 700,
                            }}
                          >
                            NIS: {selectedSantriObj.nis} •{" "}
                            {selectedSantriObj.nama_asrama || "Asrama"}
                          </div>
                        )}
                      </div>

                      <div
                        style={{
                          background: "#ffffff",
                          borderRadius: "14px",
                          padding: "18px",
                          border: "1px solid #e2e8f0",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            marginBottom: "10px",
                          }}
                        >
                          <label
                            style={{
                              fontSize: "0.82rem",
                              fontWeight: 800,
                              color: "#0f172a",
                            }}
                          >
                            2. Pilih Komponen Pos Biaya *
                          </label>
                          <div
                            style={{
                              display: "flex",
                              gap: "4px",
                              background: "#f1f5f9",
                              padding: "3px",
                              borderRadius: "8px",
                            }}
                          >
                            {["Semua", "Bulanan", "Sekali Bayar"].map((t) => (
                              <button
                                key={t}
                                type="button"
                                onClick={() => setModalFilterTipe(t)}
                                style={{
                                  border: "none",
                                  padding: "4px 9px",
                                  borderRadius: "6px",
                                  fontSize: "0.7rem",
                                  fontWeight: 700,
                                  cursor: "pointer",
                                  background:
                                    modalFilterTipe === t
                                      ? "#0284c7"
                                      : "transparent",
                                  color:
                                    modalFilterTipe === t ? "#fff" : "#64748b",
                                }}
                              >
                                {t}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns:
                              "repeat(auto-fill, minmax(200px, 1fr))",
                            gap: "10px",
                          }}
                        >
                          {filteredModalKomponen.map((k) => {
                            const isSelected =
                              String(formTagihan.komponen_id) === String(k.id);
                            const isBulan = k.kategori === "Bulanan";
                            return (
                              <div
                                key={k.id}
                                onClick={() => {
                                  const nextPeriode = isBulan
                                    ? "November 2026"
                                    : "TA 2026/2027 (Satu Kali Bayar)";
                                  const nextTotal = String(
                                    parseFloat(k.nominal_default || 0),
                                  );
                                  setFormTagihan({
                                    ...formTagihan,
                                    komponen_id: String(k.id),
                                    total_tagihan: nextTotal,
                                    sudah_dibayar:
                                      skemaBayar === "lunas"
                                        ? nextTotal
                                        : formTagihan.sudah_dibayar,
                                    periode_bulan: nextPeriode,
                                  });
                                }}
                                style={{
                                  padding: "12px",
                                  borderRadius: "10px",
                                  border: isSelected
                                    ? "2px solid #059669"
                                    : "1px solid #cbd5e1",
                                  background: isSelected
                                    ? "#ecfdf5"
                                    : "#ffffff",
                                  cursor: "pointer",
                                }}
                              >
                                <div
                                  style={{
                                    fontSize: "0.65rem",
                                    fontWeight: 800,
                                    color: isBulan ? "#0284c7" : "#d97706",
                                  }}
                                >
                                  {isBulan
                                    ? "SPP RUTIN BULANAN"
                                    : "BEBAS / SATU KALI BAYAR"}
                                </div>
                                <div
                                  style={{
                                    fontWeight: 800,
                                    fontSize: "0.82rem",
                                    color: "#0f172a",
                                    margin: "4px 0",
                                  }}
                                >
                                  {k.nama_komponen}
                                </div>
                                <div
                                  style={{
                                    fontWeight: 800,
                                    fontSize: "0.85rem",
                                    color: "#059669",
                                  }}
                                >
                                  {formatRupiah(k.nominal_default)}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      <div
                        style={{
                          background: "#ffffff",
                          borderRadius: "14px",
                          padding: "18px",
                          border: "1px solid #e2e8f0",
                        }}
                      >
                        <label
                          style={{
                            fontSize: "0.82rem",
                            fontWeight: 800,
                            color: "#0f172a",
                            display: "block",
                            marginBottom: "10px",
                          }}
                        >
                          3. Periode & Jatuh Tempo
                        </label>
                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns: "1fr 1fr",
                            gap: "12px",
                          }}
                        >
                          <div>
                            <label
                              style={{
                                fontSize: "0.74rem",
                                fontWeight: 700,
                                color: "#475569",
                                display: "block",
                                marginBottom: "4px",
                              }}
                            >
                              Periode Tagihan
                            </label>
                            {isBulananKomp ? (
                              <select
                                value={formTagihan.periode_bulan}
                                onChange={(e) =>
                                  setFormTagihan({
                                    ...formTagihan,
                                    periode_bulan: e.target.value,
                                  })
                                }
                                style={{
                                  width: "100%",
                                  padding: "9px 12px",
                                  borderRadius: "8px",
                                  border: "1px solid #cbd5e1",
                                  fontWeight: 600,
                                }}
                              >
                                {[
                                  "Oktober 2026",
                                  "November 2026",
                                  "Desember 2026",
                                  "Januari 2027",
                                  "Februari 2027",
                                  "Maret 2027",
                                  "April 2027",
                                  "Mei 2027",
                                  "Juni 2027",
                                ].map((b) => (
                                  <option key={b} value={b}>
                                    {b}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                type="text"
                                value={formTagihan.periode_bulan}
                                onChange={(e) =>
                                  setFormTagihan({
                                    ...formTagihan,
                                    periode_bulan: e.target.value,
                                  })
                                }
                                style={{
                                  width: "100%",
                                  padding: "9px 12px",
                                  borderRadius: "8px",
                                  border: "1px solid #cbd5e1",
                                  boxSizing: "border-box",
                                }}
                              />
                            )}
                          </div>
                          <div>
                            <label
                              style={{
                                fontSize: "0.74rem",
                                fontWeight: 700,
                                color: "#475569",
                                display: "block",
                                marginBottom: "4px",
                              }}
                            >
                              Jatuh Tempo
                            </label>
                            <input
                              type="date"
                              value={formTagihan.jatuh_tempo}
                              onChange={(e) =>
                                setFormTagihan({
                                  ...formTagihan,
                                  jatuh_tempo: e.target.value,
                                })
                              }
                              style={{
                                width: "100%",
                                padding: "9px 12px",
                                borderRadius: "8px",
                                border: "1px solid #cbd5e1",
                                boxSizing: "border-box",
                              }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Kolom Kanan */}
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "16px",
                      }}
                    >
                      <div
                        style={{
                          background: "#ffffff",
                          borderRadius: "14px",
                          padding: "18px",
                          border: "1px solid #e2e8f0",
                        }}
                      >
                        <label
                          style={{
                            fontSize: "0.82rem",
                            fontWeight: 800,
                            color: "#0f172a",
                            display: "block",
                            marginBottom: "8px",
                          }}
                        >
                          4. Nominal Total Tagihan (Rp) *
                        </label>
                        <div
                          style={{
                            position: "relative",
                            display: "flex",
                            alignItems: "center",
                          }}
                        >
                          <span
                            style={{
                              position: "absolute",
                              left: "14px",
                              fontSize: "0.9rem",
                              fontWeight: 700,
                              color: "#64748b",
                            }}
                          >
                            Rp
                          </span>
                          <input
                            type="text"
                            inputMode="numeric"
                            required
                            value={formatNumberWithSeparator(
                              formTagihan.total_tagihan,
                            )}
                            onChange={(e) =>
                              setFormTagihan({
                                ...formTagihan,
                                total_tagihan: String(
                                  parseNumberFromFormatted(e.target.value),
                                ),
                              })
                            }
                            placeholder="0"
                            style={{
                              width: "100%",
                              padding: "11px 14px 11px 44px",
                              borderRadius: "10px",
                              border: "1.5px solid #cbd5e1",
                              fontSize: "1.05rem",
                              fontWeight: 800,
                              boxSizing: "border-box",
                              textAlign: "right",
                            }}
                          />
                        </div>
                      </div>

                      <div
                        style={{
                          background: "#ffffff",
                          borderRadius: "14px",
                          padding: "18px",
                          border: "1px solid #e2e8f0",
                        }}
                      >
                        <label
                          style={{
                            fontSize: "0.82rem",
                            fontWeight: 800,
                            color: "#0f172a",
                            display: "block",
                            marginBottom: "10px",
                          }}
                        >
                          5. Skema Pembayaran (Belum Bayar / Cicilan / Lunas)
                        </label>
                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns: "repeat(3, 1fr)",
                            gap: "8px",
                            marginBottom: skemaBayar === "cicil" ? "12px" : 0,
                          }}
                        >
                          {[
                            { id: "belum", label: "⏳ Belum Bayar" },
                            { id: "cicil", label: "💳 Bayar Cicilan" },
                            { id: "lunas", label: "✅ Langsung Lunas" },
                          ].map((s) => (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() => {
                                setSkemaBayar(s.id);
                                if (s.id === "belum")
                                  setFormTagihan({
                                    ...formTagihan,
                                    sudah_dibayar: "0",
                                  });
                                if (s.id === "lunas")
                                  setFormTagihan({
                                    ...formTagihan,
                                    sudah_dibayar: String(totalNum),
                                  });
                                if (s.id === "cicil")
                                  setFormTagihan({
                                    ...formTagihan,
                                    sudah_dibayar: String(
                                      Math.round(totalNum * 0.5),
                                    ),
                                  });
                              }}
                              style={{
                                padding: "10px",
                                borderRadius: "8px",
                                border:
                                  skemaBayar === s.id
                                    ? "2px solid #0284c7"
                                    : "1px solid #cbd5e1",
                                background:
                                  skemaBayar === s.id ? "#e0f2fe" : "#ffffff",
                                fontWeight: 800,
                                fontSize: "0.76rem",
                                cursor: "pointer",
                              }}
                            >
                              {s.label}
                            </button>
                          ))}
                        </div>

                        {skemaBayar === "cicil" && (
                          <div>
                            <label
                              style={{
                                fontSize: "0.75rem",
                                fontWeight: 700,
                                color: "#92400e",
                                display: "block",
                                marginBottom: "4px",
                              }}
                            >
                              Nominal Cicilan Dibayar (Rp)
                            </label>
                            <div
                              style={{
                                position: "relative",
                                display: "flex",
                                alignItems: "center",
                              }}
                            >
                              <span
                                style={{
                                  position: "absolute",
                                  left: "12px",
                                  fontSize: "0.85rem",
                                  fontWeight: 700,
                                  color: "#b45309",
                                }}
                              >
                                Rp
                              </span>
                              <input
                                type="text"
                                inputMode="numeric"
                                value={formatNumberWithSeparator(
                                  formTagihan.sudah_dibayar,
                                )}
                                onChange={(e) =>
                                  setFormTagihan({
                                    ...formTagihan,
                                    sudah_dibayar: String(
                                      parseNumberFromFormatted(e.target.value),
                                    ),
                                  })
                                }
                                style={{
                                  width: "100%",
                                  padding: "10px 12px 10px 42px",
                                  borderRadius: "8px",
                                  border: "1.5px solid #f59e0b",
                                  fontWeight: 800,
                                  boxSizing: "border-box",
                                  textAlign: "right",
                                }}
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      <div
                        style={{
                          background: "#0f172a",
                          color: "#ffffff",
                          borderRadius: "14px",
                          padding: "18px",
                        }}
                      >
                        <div
                          style={{
                            fontSize: "0.7rem",
                            color: "#94a3b8",
                            fontWeight: 700,
                          }}
                        >
                          RINGKASAN TAGIHAN
                        </div>
                        <div
                          style={{
                            fontSize: "0.96rem",
                            fontWeight: 800,
                            margin: "4px 0 12px",
                          }}
                        >
                          {autoJudulPreview}
                        </div>
                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns: "repeat(3, 1fr)",
                            gap: "10px",
                            borderTop: "1px solid rgba(255,255,255,0.15)",
                            paddingTop: "10px",
                          }}
                        >
                          <div>
                            <div
                              style={{ fontSize: "0.68rem", color: "#94a3b8" }}
                            >
                              Total
                            </div>
                            <div style={{ fontWeight: 800 }}>
                              {formatRupiah(totalNum)}
                            </div>
                          </div>
                          <div>
                            <div
                              style={{ fontSize: "0.68rem", color: "#94a3b8" }}
                            >
                              Dibayar
                            </div>
                            <div style={{ fontWeight: 800, color: "#34d399" }}>
                              {formatRupiah(dibayarNum)}
                            </div>
                          </div>
                          <div>
                            <div
                              style={{ fontSize: "0.68rem", color: "#94a3b8" }}
                            >
                              Sisa
                            </div>
                            <div style={{ fontWeight: 800, color: "#f87171" }}>
                              {formatRupiah(sisaNum)}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div
                    style={{
                      padding: "14px 24px",
                      background: "#ffffff",
                      borderTop: "1px solid #cbd5e1",
                      display: "flex",
                      justifyContent: "flex-end",
                      gap: "10px",
                    }}
                  >
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() => setIsModalOpen(false)}
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="btn btn-primary"
                    >
                      <Save size={14} />{" "}
                      {submitting ? "Menyimpan..." : "Simpan Tagihan"}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          );
        })()}

      {/* =========================================================================
          MODAL RINCIAN AWAL MASUK 2026/2027 & KELOLA KOMPONEN BIAYA (FULL SCREEN)
      ========================================================================= */}
      {isRincianBiayaModalOpen &&
        (() => {
          const allKomp = dataRekap.komponenBiaya || [];
          const masterKomponenList = dataRekap.masterKomponenList || [];
          const masterById = new Map(
            masterKomponenList.map((m) => [String(m.id), m]),
          );

          const groupThemes = [
            {
              bg: "#faf5ff",
              border: "#a855f7",
              color: "#7e22ce",
              chipBg: "#f3e8ff",
            },
            {
              bg: "#f0fdf4",
              border: "#22c55e",
              color: "#15803d",
              chipBg: "#dcfce7",
            },
            {
              bg: "#eff6ff",
              border: "#3b82f6",
              color: "#1d4ed8",
              chipBg: "#dbeafe",
            },
            {
              bg: "#fffbeb",
              border: "#f59e0b",
              color: "#b45309",
              chipBg: "#fef3c7",
            },
            {
              bg: "#f0fdfa",
              border: "#14b8a6",
              color: "#0f766e",
              chipBg: "#ccfbf1",
            },
          ];

          const getGroupInfo = (item = {}) => {
            const mk = item.master_komponen_id
              ? masterById.get(String(item.master_komponen_id))
              : null;
            if (mk) {
              return {
                key: `mk:${mk.id}`,
                kode: mk.kode_komponen || "",
                nama: mk.nama_komponen || "Umum",
              };
            }
            const kodeRaw = String(item.kode_grup_komponen || "").trim();
            const namaRaw =
              String(item.kelompok_komponen || "").trim() || "Umum";
            return {
              key: `txt:${kodeRaw.toLowerCase()}|${namaRaw.toLowerCase()}`,
              kode: kodeRaw,
              nama: namaRaw,
            };
          };

          const allGroupsSeen = new Map();
          for (const item of allKomp) {
            const gi = getGroupInfo(item);
            if (!allGroupsSeen.has(gi.key)) {
              allGroupsSeen.set(gi.key, { ...gi, count: 0 });
            }
            allGroupsSeen.get(gi.key).count += 1;
          }
          const activeGroupList = Array.from(allGroupsSeen.values());
          const groupColorMap = new Map(
            activeGroupList.map((g, idx) => [
              g.key,
              groupThemes[idx % groupThemes.length],
            ]),
          );

          const qKomp = komponenSearch.trim().toLowerCase();
          const filteredKomp = allKomp.filter((item) => {
            const gi = getGroupInfo(item);
            if (
              komponenGroupFilter !== "Semua" &&
              gi.key !== komponenGroupFilter
            )
              return false;
            if (!qKomp) return true;
            return (
              String(item.nama_komponen || "")
                .toLowerCase()
                .includes(qKomp) ||
              String(gi.kode || "")
                .toLowerCase()
                .includes(qKomp) ||
              String(gi.nama || "")
                .toLowerCase()
                .includes(qKomp) ||
              String(item.deskripsi || "")
                .toLowerCase()
                .includes(qKomp)
            );
          });

          const groupedMap = new Map();
          for (const item of filteredKomp) {
            const gi = getGroupInfo(item);
            if (!groupedMap.has(gi.key)) {
              groupedMap.set(gi.key, {
                key: gi.key,
                kode: gi.kode,
                nama: gi.nama,
                items: [],
                subtotal: 0,
              });
            }
            const gEntry = groupedMap.get(gi.key);
            gEntry.items.push(item);
            gEntry.subtotal += parseFloat(item.nominal_default) || 0;
          }
          const groupedKomponen = Array.from(groupedMap.values());

          const grandTotalKomponen = filteredKomp.reduce(
            (sum, it) => sum + (parseFloat(it.nominal_default) || 0),
            0,
          );
          const tabSummaryTotal = allKomp.reduce(
            (s, it) => s + (parseFloat(it.nominal_default) || 0),
            0,
          );

          const selectedMk = formKomponen.master_komponen_id
            ? masterById.get(String(formKomponen.master_komponen_id))
            : null;
          const existingSumForForm = allKomp
            .filter((it) => {
              if (editingKompId && String(it.id) === String(editingKompId))
                return false;
              if (!selectedMk) return true;
              return getGroupInfo(it).key === `mk:${selectedMk.id}`;
            })
            .reduce((sum, it) => sum + (parseFloat(it.nominal_default) || 0), 0);
          const liveSubtotalPreview =
            existingSumForForm + (parseFloat(formKomponen.nominal_default) || 0);

          const compactInputStyle = {
            width: "100%",
            height: "34px",
            padding: "0 10px",
            borderRadius: "7px",
            border: "1px solid #cbd5e1",
            fontSize: "0.78rem",
            fontWeight: 600,
            background: "#ffffff",
            color: "#0f172a",
            boxSizing: "border-box",
          };

          return (
            <div
              style={{
                position: "fixed",
                inset: 0,
                width: "100vw",
                height: "100vh",
                background: "#f1f5f9",
                display: "flex",
                flexDirection: "column",
                zIndex: 9999,
                overflow: "hidden",
              }}
            >
              {/* 1. Compact Full-Width Top Header */}
              <div
                style={{
                  padding: "10px 18px",
                  background:
                    "linear-gradient(135deg, #0f172a 0%, #0f766e 55%, #0284c7 100%)",
                  color: "#ffffff",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "12px",
                  flexShrink: 0,
                  boxShadow: "0 2px 10px rgba(15, 23, 42, 0.18)",
                }}
              >
                <div
                  style={{ display: "flex", alignItems: "center", gap: "10px" }}
                >
                  <div
                    style={{
                      width: "34px",
                      height: "34px",
                      borderRadius: "9px",
                      background: "rgba(255,255,255,0.16)",
                      border: "1px solid rgba(255,255,255,0.22)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <FileText size={17} color="#ffffff" />
                  </div>
                  <div>
                    <div
                      style={{
                        fontWeight: 800,
                        fontSize: "0.96rem",
                        lineHeight: 1.2,
                      }}
                    >
                      RINCIAN AWAL MASUK 2026/2027
                    </div>
                    <div
                      style={{
                        fontSize: "0.7rem",
                        color: "rgba(255,255,255,0.82)",
                      }}
                    >
                      Kelola kode komponen dan rincian biaya database (dapat
                      tambah, edit, dan hapus sendiri)
                    </div>
                  </div>
                </div>

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    flexWrap: "wrap",
                  }}
                >
                  <span
                    style={{
                      background: "rgba(255,255,255,0.14)",
                      border: "1px solid rgba(255,255,255,0.2)",
                      padding: "4px 10px",
                      borderRadius: "999px",
                      fontSize: "0.72rem",
                      fontWeight: 700,
                    }}
                  >
                    {masterKomponenList.length} Komponen
                  </span>
                  <span
                    style={{
                      background: "rgba(255,255,255,0.14)",
                      border: "1px solid rgba(255,255,255,0.2)",
                      padding: "4px 10px",
                      borderRadius: "999px",
                      fontSize: "0.72rem",
                      fontWeight: 700,
                    }}
                  >
                    {allKomp.length} Item Biaya
                  </span>
                  <span
                    style={{
                      background: "rgba(16,185,129,0.25)",
                      border: "1px solid rgba(110,231,183,0.45)",
                      color: "#a7f3d0",
                      padding: "4px 11px",
                      borderRadius: "999px",
                      fontSize: "0.72rem",
                      fontWeight: 800,
                    }}
                  >
                    Total: {formatRupiah(tabSummaryTotal)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsMasterKompModalOpen(true)}
                    style={{
                      background: "rgba(255,255,255,0.16)",
                      border: "1px solid rgba(255,255,255,0.3)",
                      color: "#ffffff",
                      padding: "6px 11px",
                      borderRadius: "8px",
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "5px",
                      fontSize: "0.75rem",
                      fontWeight: 700,
                    }}
                  >
                    <Plus size={14} /> Kelola Komponen
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      resetFormKomponen(false);
                      setKomponenSearch("");
                      setKomponenGroupFilter("Semua");
                      setIsRincianBiayaModalOpen(false);
                    }}
                    style={{
                      background: "rgba(255,255,255,0.18)",
                      border: "1px solid rgba(255,255,255,0.28)",
                      color: "#ffffff",
                      padding: "6px 12px",
                      borderRadius: "8px",
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "5px",
                      fontSize: "0.76rem",
                      fontWeight: 700,
                    }}
                  >
                    <X size={15} /> Tutup
                  </button>
                </div>
              </div>

              {/* 2. Compact 1-Row Input Form Strip */}
              <form
                onSubmit={handleSimpanKomponen}
                style={{
                  padding: "9px 18px",
                  background: editingKompId ? "#fffbeb" : "#ffffff",
                  borderBottom: editingKompId
                    ? "1.5px solid #f59e0b"
                    : "1px solid #e2e8f0",
                  flexShrink: 0,
                }}
              >
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1.55fr 1.5fr 1fr 1fr 1.35fr auto",
                    gap: "8px",
                    alignItems: "end",
                  }}
                >
                  <div>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "4px",
                        marginBottom: "3px",
                      }}
                    >
                      <label
                        style={{
                          fontSize: "0.66rem",
                          fontWeight: 800,
                          color: "#475569",
                          textTransform: "uppercase",
                        }}
                      >
                        Kode Komponen *
                      </label>
                      <button
                        type="button"
                        onClick={() => setIsMasterKompModalOpen(true)}
                        style={{
                          background: "#f0f9ff",
                          border: "1px solid #bae6fd",
                          color: "#0284c7",
                          fontSize: "0.62rem",
                          fontWeight: 700,
                          padding: "1px 6px",
                          borderRadius: "4px",
                          cursor: "pointer",
                        }}
                      >
                        + Kelola
                      </button>
                    </div>
                    <SearchableSelect
                      usePortal={true}
                      options={masterKomponenList.map((mk) => ({
                        value: String(mk.id),
                        label: `${mk.kode_komponen} - ${mk.nama_komponen}`,
                      }))}
                      value={
                        formKomponen.master_komponen_id
                          ? String(formKomponen.master_komponen_id)
                          : ""
                      }
                      onChange={(val) => {
                        const chosen = masterKomponenList.find(
                          (m) => String(m.id) === String(val),
                        );
                        setFormKomponen({
                          ...formKomponen,
                          master_komponen_id: chosen ? String(chosen.id) : "",
                          kode_grup_komponen: chosen ? chosen.kode_komponen : "",
                          kelompok_komponen: chosen
                            ? chosen.nama_komponen
                            : "Umum",
                        });
                      }}
                      allowClear={false}
                      searchPlaceholder="Cari kode atau nama komponen..."
                      placeholder={
                        masterKomponenList.length === 0
                          ? "-- Klik + Kelola untuk buat kode komponen --"
                          : "-- Pilih Kode Komponen --"
                      }
                      triggerStyle={{
                        height: "34px",
                        padding: "0 10px",
                        borderRadius: "7px",
                        fontSize: "0.78rem",
                        fontWeight: 600,
                      }}
                    />
                  </div>

                  <div>
                    <label
                      style={{
                        display: "block",
                        fontSize: "0.66rem",
                        fontWeight: 800,
                        color: "#475569",
                        textTransform: "uppercase",
                        marginBottom: "3px",
                      }}
                    >
                      Uraian Biaya *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Contoh: Biaya Ulangan Semester"
                      value={formKomponen.nama_komponen}
                      onChange={(e) =>
                        setFormKomponen({
                          ...formKomponen,
                          nama_komponen: e.target.value,
                        })
                      }
                      style={{ ...compactInputStyle, fontWeight: 500 }}
                    />
                  </div>

                  <div>
                    <label
                      style={{
                        display: "block",
                        fontSize: "0.66rem",
                        fontWeight: 800,
                        color: "#475569",
                        textTransform: "uppercase",
                        marginBottom: "3px",
                      }}
                    >
                      Jumlah Biaya *
                    </label>
                    <div
                      style={{
                        position: "relative",
                        display: "flex",
                        alignItems: "center",
                      }}
                    >
                      <span
                        style={{
                          position: "absolute",
                          left: "9px",
                          fontSize: "0.74rem",
                          fontWeight: 700,
                          color: "#64748b",
                        }}
                      >
                        Rp
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        required
                        placeholder="0"
                        value={formatNumberWithSeparator(
                          formKomponen.nominal_default,
                        )}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/\D/g, "");
                          setFormKomponen({
                            ...formKomponen,
                            nominal_default: raw,
                          });
                        }}
                        style={{
                          ...compactInputStyle,
                          paddingLeft: "28px",
                          textAlign: "right",
                          fontWeight: 800,
                        }}
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      style={{
                        display: "block",
                        fontSize: "0.66rem",
                        fontWeight: 800,
                        color: "#0f766e",
                        textTransform: "uppercase",
                        marginBottom: "3px",
                      }}
                    >
                      Subtotal (Otomatis)
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={formatRupiah(liveSubtotalPreview)}
                      style={{
                        ...compactInputStyle,
                        background: "#f0fdfa",
                        border: "1px solid #99f6e4",
                        color: "#0f766e",
                        fontWeight: 800,
                        textAlign: "right",
                        cursor: "default",
                      }}
                    />
                  </div>

                  <div>
                    <label
                      style={{
                        display: "block",
                        fontSize: "0.66rem",
                        fontWeight: 800,
                        color: "#475569",
                        textTransform: "uppercase",
                        marginBottom: "3px",
                      }}
                    >
                      Keterangan
                    </label>
                    <input
                      type="text"
                      placeholder="Keterangan biaya (opsional)..."
                      value={formKomponen.deskripsi}
                      onChange={(e) =>
                        setFormKomponen({
                          ...formKomponen,
                          deskripsi: e.target.value,
                        })
                      }
                      style={{ ...compactInputStyle, fontWeight: 500 }}
                    />
                  </div>

                  <div style={{ display: "flex", gap: "6px" }}>
                    {editingKompId && (
                      <button
                        type="button"
                        className="btn btn-outline"
                        onClick={() => resetFormKomponen(false)}
                        style={{
                          height: "34px",
                          padding: "0 10px",
                          fontSize: "0.76rem",
                        }}
                      >
                        Batal
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={savingKomp}
                      className="btn btn-primary"
                      style={{
                        height: "34px",
                        padding: "0 14px",
                        fontSize: "0.78rem",
                        fontWeight: 700,
                        background: editingKompId ? "#d97706" : "#0f766e",
                        borderColor: editingKompId ? "#d97706" : "#0f766e",
                        whiteSpace: "nowrap",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "5px",
                      }}
                    >
                      <Save size={14} />{" "}
                      {savingKomp
                        ? "Menyimpan..."
                        : editingKompId
                          ? "Simpan Edit"
                          : "Tambah"}
                    </button>
                  </div>
                </div>
              </form>

              {/* 3. Filter Pills & Compact Search Strip */}
              <div
                style={{
                  padding: "7px 18px",
                  background: "#f8fafc",
                  borderBottom: "1px solid #e2e8f0",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "10px",
                  flexWrap: "wrap",
                  flexShrink: 0,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                    flexWrap: "wrap",
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setKomponenGroupFilter("Semua")}
                    style={{
                      padding: "4px 10px",
                      borderRadius: "999px",
                      border:
                        komponenGroupFilter === "Semua"
                          ? "1px solid #0f766e"
                          : "1px solid #cbd5e1",
                      background:
                        komponenGroupFilter === "Semua" ? "#0f766e" : "#ffffff",
                      color:
                        komponenGroupFilter === "Semua" ? "#ffffff" : "#475569",
                      fontSize: "0.72rem",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    Semua ({allKomp.length})
                  </button>
                  {activeGroupList.map((grp) => {
                    const theme = groupColorMap.get(grp.key) || groupThemes[0];
                    const active = komponenGroupFilter === grp.key;
                    return (
                      <button
                        key={grp.key}
                        type="button"
                        onClick={() =>
                          setKomponenGroupFilter(active ? "Semua" : grp.key)
                        }
                        style={{
                          padding: "4px 10px",
                          borderRadius: "999px",
                          border: active
                            ? `1px solid ${theme.border}`
                            : "1px solid #e2e8f0",
                          background: active ? theme.chipBg : "#ffffff",
                          color: active ? theme.color : "#334155",
                          fontSize: "0.72rem",
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        {grp.kode ? `[${grp.kode}] ` : ""}
                        {grp.nama} ({grp.count})
                      </button>
                    );
                  })}
                </div>

                <div
                  style={{
                    position: "relative",
                    width: "260px",
                    maxWidth: "100%",
                  }}
                >
                  <Search
                    size={14}
                    color="#94a3b8"
                    style={{
                      position: "absolute",
                      left: "10px",
                      top: "50%",
                      transform: "translateY(-50%)",
                    }}
                  />
                  <input
                    type="text"
                    placeholder="Cari kode, komponen, uraian, keterangan..."
                    value={komponenSearch}
                    onChange={(e) => setKomponenSearch(e.target.value)}
                    style={{
                      width: "100%",
                      height: "30px",
                      padding: "0 26px 0 30px",
                      borderRadius: "999px",
                      border: "1px solid #cbd5e1",
                      fontSize: "0.74rem",
                      background: "#ffffff",
                      boxSizing: "border-box",
                    }}
                  />
                  {komponenSearch && (
                    <button
                      type="button"
                      onClick={() => setKomponenSearch("")}
                      style={{
                        position: "absolute",
                        right: "8px",
                        top: "50%",
                        transform: "translateY(-50%)",
                        background: "none",
                        border: "none",
                        color: "#94a3b8",
                        cursor: "pointer",
                        padding: 0,
                        display: "flex",
                      }}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              </div>

              {/* 4. Full-Width Dense Grouped Table */}
              <div
                style={{
                  padding: "10px 18px 14px",
                  flex: 1,
                  overflowY: "auto",
                }}
              >
                <div
                  style={{
                    background: "#ffffff",
                    border: "1px solid #cbd5e1",
                    borderRadius: "10px",
                    overflow: "hidden",
                    boxShadow: "0 1px 4px rgba(15, 23, 42, 0.05)",
                  }}
                >
                  <table
                    style={{
                      width: "100%",
                      borderCollapse: "collapse",
                      fontSize: "0.77rem",
                    }}
                  >
                    <thead>
                      <tr
                        style={{
                          background: "#1e293b",
                          color: "#f8fafc",
                          textAlign: "left",
                        }}
                      >
                        <th
                          style={{
                            padding: "8px 10px",
                            borderRight: "1px solid rgba(255,255,255,0.1)",
                            width: "210px",
                            fontSize: "0.7rem",
                            letterSpacing: "0.03em",
                          }}
                        >
                          KODE &amp; KOMPONEN
                        </th>
                        <th
                          style={{
                            padding: "8px 10px",
                            borderRight: "1px solid rgba(255,255,255,0.1)",
                            fontSize: "0.7rem",
                            letterSpacing: "0.03em",
                          }}
                        >
                          URAIAN BIAYA
                        </th>
                        <th
                          style={{
                            padding: "8px 10px",
                            textAlign: "right",
                            borderRight: "1px solid rgba(255,255,255,0.1)",
                            width: "130px",
                            fontSize: "0.7rem",
                            letterSpacing: "0.03em",
                          }}
                        >
                          JUMLAH BIAYA
                        </th>
                        <th
                          style={{
                            padding: "8px 10px",
                            textAlign: "right",
                            borderRight: "1px solid rgba(255,255,255,0.1)",
                            width: "140px",
                            fontSize: "0.7rem",
                            letterSpacing: "0.03em",
                          }}
                        >
                          SUBTOTAL
                        </th>
                        <th
                          style={{
                            padding: "8px 10px",
                            borderRight: "1px solid rgba(255,255,255,0.1)",
                            width: "30%",
                            fontSize: "0.7rem",
                            letterSpacing: "0.03em",
                          }}
                        >
                          KETERANGAN
                        </th>
                        <th
                          style={{
                            padding: "8px 8px",
                            textAlign: "center",
                            width: "76px",
                            fontSize: "0.7rem",
                            letterSpacing: "0.03em",
                          }}
                        >
                          AKSI
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {groupedKomponen.length === 0 ? (
                        <tr>
                          <td
                            colSpan={6}
                            style={{
                              padding: "24px",
                              textAlign: "center",
                              color: "#94a3b8",
                            }}
                          >
                            {komponenSearch || komponenGroupFilter !== "Semua"
                              ? "Tidak ada rincian biaya yang cocok dengan filter."
                              : "Belum ada data rincian biaya di database. Klik '+ Kelola Komponen' lalu tambahkan lewat form di atas."}
                          </td>
                        </tr>
                      ) : (
                        groupedKomponen.map((grp) => {
                          const theme =
                            groupColorMap.get(grp.key) || groupThemes[0];
                          return grp.items.map((k, iIdx) => {
                            const isFirst = iIdx === 0;
                            const isLast = iIdx === grp.items.length - 1;
                            const isEditingRow = editingKompId === k.id;
                            return (
                              <tr
                                key={k.id}
                                style={{
                                  background: isEditingRow
                                    ? "#fef3c7"
                                    : iIdx % 2 === 1
                                      ? "#f8fafc"
                                      : "#ffffff",
                                  borderBottom: isLast
                                    ? "1.5px solid #cbd5e1"
                                    : "1px solid #e2e8f0",
                                }}
                              >
                                {isFirst && (
                                  <td
                                    rowSpan={grp.items.length}
                                    style={{
                                      verticalAlign: "top",
                                      padding: "8px 10px",
                                      fontWeight: 800,
                                      color: theme.color,
                                      background: theme.bg,
                                      borderLeft: `4px solid ${theme.border}`,
                                      borderRight: "1px solid #cbd5e1",
                                      borderBottom: "1.5px solid #cbd5e1",
                                    }}
                                  >
                                    {grp.kode && (
                                      <span
                                        style={{
                                          display: "inline-block",
                                          fontFamily: "monospace",
                                          fontSize: "0.66rem",
                                          fontWeight: 800,
                                          background: "#ffffff",
                                          border: `1px solid ${theme.border}`,
                                          color: theme.color,
                                          padding: "1px 6px",
                                          borderRadius: "4px",
                                          marginBottom: "4px",
                                        }}
                                      >
                                        {grp.kode}
                                      </span>
                                    )}
                                    <div style={{ lineHeight: 1.25 }}>
                                      {grp.nama}
                                    </div>
                                    <div
                                      style={{
                                        fontSize: "0.66rem",
                                        fontWeight: 600,
                                        color: "#64748b",
                                        marginTop: "2px",
                                      }}
                                    >
                                      {grp.items.length} item
                                    </div>
                                  </td>
                                )}

                                <td
                                  style={{
                                    padding: "7px 10px",
                                    borderRight: "1px solid #e2e8f0",
                                    fontWeight: 700,
                                    color: "#0f172a",
                                  }}
                                >
                                  {k.nama_komponen}
                                </td>

                                <td
                                  style={{
                                    padding: "7px 10px",
                                    textAlign: "right",
                                    fontWeight: 700,
                                    color: "#0f172a",
                                    borderRight: "1px solid #e2e8f0",
                                    whiteSpace: "nowrap",
                                  }}
                                >
                                  {formatRupiah(k.nominal_default)}
                                </td>

                                {isFirst && (
                                  <td
                                    rowSpan={grp.items.length}
                                    style={{
                                      verticalAlign: "middle",
                                      textAlign: "right",
                                      padding: "8px 10px",
                                      fontWeight: 800,
                                      fontSize: "0.84rem",
                                      color: theme.color,
                                      background: theme.bg,
                                      borderRight: "1px solid #cbd5e1",
                                      borderBottom: "1.5px solid #cbd5e1",
                                      whiteSpace: "nowrap",
                                    }}
                                  >
                                    {formatRupiah(grp.subtotal)}
                                  </td>
                                )}

                                <td
                                  style={{
                                    padding: "7px 10px",
                                    borderRight: "1px solid #e2e8f0",
                                    color: k.deskripsi ? "#334155" : "#94a3b8",
                                    fontSize: "0.73rem",
                                    lineHeight: 1.3,
                                  }}
                                >
                                  {k.deskripsi || "-"}
                                </td>

                                <td
                                  style={{
                                    padding: "5px 8px",
                                    textAlign: "center",
                                  }}
                                >
                                  <div
                                    style={{
                                      display: "inline-flex",
                                      gap: "4px",
                                    }}
                                  >
                                    <button
                                      type="button"
                                      className="btn-action btn-action-edit"
                                      title="Edit Rincian Biaya"
                                      style={{
                                        width: "26px",
                                        height: "26px",
                                        padding: 0,
                                      }}
                                      onClick={() => {
                                        const gi = getGroupInfo(k);
                                        setEditingKompId(k.id);
                                        setFormKomponen({
                                          master_komponen_id:
                                            k.master_komponen_id
                                              ? String(k.master_komponen_id)
                                              : "",
                                          kode_grup_komponen: gi.kode,
                                          kelompok_komponen: gi.nama,
                                          jenjang: k.jenjang || "Semua",
                                          nama_komponen: k.nama_komponen,
                                          kategori: k.kategori || "Biaya Masuk",
                                          nominal_default: String(
                                            Math.round(
                                              parseFloat(
                                                k.nominal_default || 0,
                                              ),
                                            ),
                                          ),
                                          deskripsi: k.deskripsi || "",
                                        });
                                      }}
                                    >
                                      <Edit3 size={12} />
                                    </button>
                                    <button
                                      type="button"
                                      className="btn-action btn-action-delete"
                                      title="Hapus Rincian Biaya"
                                      style={{
                                        width: "26px",
                                        height: "26px",
                                        padding: 0,
                                      }}
                                      onClick={() => handleDeleteKomponen(k)}
                                    >
                                      <Trash2 size={12} />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          });
                        })
                      )}
                    </tbody>
                    {filteredKomp.length > 0 && (
                      <tfoot>
                        <tr
                          style={{
                            background: "#0f766e",
                            color: "#ffffff",
                            fontWeight: 800,
                            fontSize: "0.82rem",
                          }}
                        >
                          <td
                            colSpan={3}
                            style={{ padding: "8px 10px", textAlign: "right" }}
                          >
                            TOTAL KESELURUHAN ({filteredKomp.length} ITEM BIAYA):
                          </td>
                          <td
                            style={{
                              padding: "8px 10px",
                              textAlign: "right",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {formatRupiah(grandTotalKomponen)}
                          </td>
                          <td colSpan={2} />
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>
            </div>
          );
        })()}

      {/* =========================================================================
          SUB-MODAL: KELOLA KODE KOMPONEN (TAMBAH, EDIT & HAPUS DI DATABASE)
      ========================================================================= */}
      {isMasterKompModalOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 10050,
            background: "rgba(15, 23, 42, 0.72)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
          }}
          onClick={() =>
            !savingMasterKomp && setIsMasterKompModalOpen(false)
          }
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: "14px",
              maxWidth: "660px",
              width: "96%",
              maxHeight: "86vh",
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
              boxShadow: "0 25px 50px -12px rgba(15, 23, 42, 0.45)",
              border: "1px solid #cbd5e1",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header Gradient */}
            <div
              style={{
                padding: "14px 18px",
                background:
                  "linear-gradient(135deg, #0f172a 0%, #0369a1 60%, #0284c7 100%)",
                color: "#ffffff",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "12px",
                flexShrink: 0,
              }}
            >
              <div>
                <h3
                  style={{
                    margin: 0,
                    fontSize: "0.98rem",
                    fontWeight: 800,
                    color: "#ffffff",
                  }}
                >
                  Kelola Kode Komponen
                </h3>
                <div style={{ fontSize: "0.72rem", color: "#bae6fd" }}>
                  Tambah, edit, dan hapus kode komponen biaya sendiri
                </div>
              </div>
              <button
                type="button"
                disabled={savingMasterKomp}
                onClick={() => {
                  resetFormMasterKomp();
                  setIsMasterKompModalOpen(false);
                }}
                style={{
                  background: "rgba(255,255,255,0.18)",
                  border: "1px solid rgba(255,255,255,0.28)",
                  color: "#ffffff",
                  width: "30px",
                  height: "30px",
                  borderRadius: "8px",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <X size={16} />
              </button>
            </div>

            {/* Inline 1-Row Form */}
            <form
              onSubmit={handleSimpanMasterKomp}
              style={{
                padding: "12px 18px",
                background: editingMasterKompId ? "#fffbeb" : "#f8fafc",
                borderBottom: editingMasterKompId
                  ? "1.5px solid #f59e0b"
                  : "1px solid #e2e8f0",
                flexShrink: 0,
              }}
            >
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "150px 1fr auto",
                  gap: "8px",
                  alignItems: "end",
                }}
              >
                <div>
                  <label
                    style={{
                      display: "block",
                      fontSize: "0.66rem",
                      fontWeight: 800,
                      color: "#475569",
                      textTransform: "uppercase",
                      marginBottom: "3px",
                    }}
                  >
                    Kode Komponen *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="KMP-01"
                    value={formMasterKomp.kode_komponen}
                    onChange={(e) =>
                      setFormMasterKomp({
                        ...formMasterKomp,
                        kode_komponen: e.target.value.toUpperCase(),
                      })
                    }
                    style={{
                      width: "100%",
                      height: "34px",
                      padding: "0 10px",
                      borderRadius: "7px",
                      border: "1px solid #cbd5e1",
                      fontSize: "0.78rem",
                      fontWeight: 800,
                      fontFamily: "monospace",
                      background: "#ffffff",
                      boxSizing: "border-box",
                    }}
                  />
                </div>
                <div>
                  <label
                    style={{
                      display: "block",
                      fontSize: "0.66rem",
                      fontWeight: 800,
                      color: "#475569",
                      textTransform: "uppercase",
                      marginBottom: "3px",
                    }}
                  >
                    Nama Komponen *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: Adm Sekolah"
                    value={formMasterKomp.nama_komponen}
                    onChange={(e) =>
                      setFormMasterKomp({
                        ...formMasterKomp,
                        nama_komponen: e.target.value,
                      })
                    }
                    style={{
                      width: "100%",
                      height: "34px",
                      padding: "0 10px",
                      borderRadius: "7px",
                      border: "1px solid #cbd5e1",
                      fontSize: "0.78rem",
                      fontWeight: 600,
                      background: "#ffffff",
                      boxSizing: "border-box",
                    }}
                  />
                </div>
                <div style={{ display: "flex", gap: "6px" }}>
                  {editingMasterKompId && (
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={resetFormMasterKomp}
                      style={{
                        height: "34px",
                        padding: "0 10px",
                        fontSize: "0.74rem",
                      }}
                    >
                      Batal
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={savingMasterKomp}
                    className="btn btn-primary"
                    style={{
                      height: "34px",
                      padding: "0 14px",
                      fontSize: "0.76rem",
                      fontWeight: 700,
                      background: editingMasterKompId ? "#d97706" : "#0284c7",
                      borderColor: editingMasterKompId ? "#d97706" : "#0284c7",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "5px",
                      whiteSpace: "nowrap",
                    }}
                  >
                    <Save size={13} />
                    {savingMasterKomp
                      ? "Menyimpan..."
                      : editingMasterKompId
                        ? "Simpan Edit"
                        : "Tambah"}
                  </button>
                </div>
              </div>
            </form>

            {/* Scrollable Table of Master Komponen */}
            <div style={{ padding: "12px 18px 16px", overflowY: "auto", flex: 1 }}>
              <div
                style={{
                  border: "1px solid #e2e8f0",
                  borderRadius: "10px",
                  overflow: "hidden",
                }}
              >
                <table
                  style={{
                    width: "100%",
                    borderCollapse: "collapse",
                    fontSize: "0.76rem",
                  }}
                >
                  <thead>
                    <tr
                      style={{
                        background: "#1e293b",
                        color: "#f8fafc",
                        textAlign: "left",
                      }}
                    >
                      <th
                        style={{
                          padding: "8px 10px",
                          width: "130px",
                          fontSize: "0.68rem",
                        }}
                      >
                        KODE
                      </th>
                      <th style={{ padding: "8px 10px", fontSize: "0.68rem" }}>
                        NAMA KOMPONEN
                      </th>
                      <th
                        style={{
                          padding: "8px 10px",
                          width: "90px",
                          textAlign: "center",
                          fontSize: "0.68rem",
                        }}
                      >
                        ITEM BIAYA
                      </th>
                      <th
                        style={{
                          padding: "8px 8px",
                          width: "76px",
                          textAlign: "center",
                          fontSize: "0.68rem",
                        }}
                      >
                        AKSI
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {(dataRekap.masterKomponenList || []).length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          style={{
                            padding: "22px",
                            textAlign: "center",
                            color: "#94a3b8",
                          }}
                        >
                          Belum ada kode komponen di database. Tambahkan lewat
                          form di atas.
                        </td>
                      </tr>
                    ) : (
                      (dataRekap.masterKomponenList || []).map((mk, i) => {
                        const itemCount = (dataRekap.komponenBiaya || []).filter(
                          (it) => String(it.master_komponen_id) === String(mk.id),
                        ).length;
                        const isEditRow = editingMasterKompId === mk.id;
                        return (
                          <tr
                            key={mk.id}
                            style={{
                              background: isEditRow
                                ? "#fef3c7"
                                : i % 2 === 1
                                  ? "#f8fafc"
                                  : "#ffffff",
                              borderBottom: "1px solid #e2e8f0",
                            }}
                          >
                            <td style={{ padding: "7px 10px" }}>
                              <span
                                style={{
                                  fontFamily: "monospace",
                                  fontWeight: 800,
                                  fontSize: "0.72rem",
                                  background: "#f1f5f9",
                                  border: "1px solid #cbd5e1",
                                  color: "#0f172a",
                                  padding: "2px 7px",
                                  borderRadius: "5px",
                                }}
                              >
                                {mk.kode_komponen}
                              </span>
                            </td>
                            <td
                              style={{
                                padding: "7px 10px",
                                fontWeight: 700,
                                color: "#0f172a",
                              }}
                            >
                              {mk.nama_komponen}
                            </td>
                            <td
                              style={{
                                padding: "7px 10px",
                                textAlign: "center",
                                color: "#475569",
                                fontWeight: 700,
                              }}
                            >
                              {itemCount} item
                            </td>
                            <td style={{ padding: "5px 8px", textAlign: "center" }}>
                              <div
                                style={{ display: "inline-flex", gap: "4px" }}
                              >
                                <button
                                  type="button"
                                  className="btn-action btn-action-edit"
                                  title="Edit Kode Komponen"
                                  style={{
                                    width: "26px",
                                    height: "26px",
                                    padding: 0,
                                  }}
                                  onClick={() => {
                                    setEditingMasterKompId(mk.id);
                                    setFormMasterKomp({
                                      kode_komponen: mk.kode_komponen,
                                      nama_komponen: mk.nama_komponen,
                                    });
                                  }}
                                >
                                  <Edit3 size={12} />
                                </button>
                                <button
                                  type="button"
                                  className="btn-action btn-action-delete"
                                  title="Hapus Kode Komponen"
                                  style={{
                                    width: "26px",
                                    height: "26px",
                                    padding: 0,
                                  }}
                                  onClick={() => handleDeleteMasterKomp(mk)}
                                >
                                  <Trash2 size={12} />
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
          </div>
        </div>
      )}

      {/* Modal Detail Rincian Pos Pembayaran */}

      {/* =========================================================================
          MODAL DETAIL RINCIAN POS PEMBAYARAN (RIWAYAT SANTRI & LOG TRANSAKSI)
      ========================================================================= */}
      {detailTrxModal.isOpen &&
        detailTrxModal.trx &&
        (() => {
          const trx = detailTrxModal.trx;
          const statusBadgeClass =
            trx.status_pembayaran === "Berhasil"
              ? "badge-success"
              : trx.status_pembayaran === "Pending"
                ? "badge-warning"
                : "badge-danger";
          return (
            <div
              style={{
                position: "fixed",
                inset: 0,
                zIndex: 99999,
                background: "rgba(15, 23, 42, 0.72)",
                backdropFilter: "blur(4px)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "16px",
              }}
              onClick={() =>
                setDetailTrxModal({
                  isOpen: false,
                  loading: false,
                  trx: null,
                  items: [],
                })
              }
            >
              <div
                style={{
                  background: "#ffffff",
                  borderRadius: "16px",
                  maxWidth: "720px",
                  width: "100%",
                  maxHeight: "90vh",
                  display: "flex",
                  flexDirection: "column",
                  overflow: "hidden",
                  boxShadow: "0 25px 50px -12px rgba(15, 23, 42, 0.45)",
                }}
                onClick={(e) => e.stopPropagation()}
              >
                <div
                  style={{
                    padding: "16px 22px",
                    background:
                      "linear-gradient(135deg, #0f172a 0%, #1e293b 100%)",
                    color: "#ffffff",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                  }}
                >
                  <div>
                    <h3
                      style={{
                        margin: 0,
                        fontSize: "1rem",
                        fontWeight: 800,
                        color: "#ffffff",
                      }}
                    >
                      Detail Rincian Pembayaran
                    </h3>
                    <div
                      style={{
                        fontSize: "0.74rem",
                        color: "#94a3b8",
                        fontFamily: "monospace",
                        marginTop: "2px",
                      }}
                    >
                      {trx.nomor_transaksi}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setDetailTrxModal({
                        isOpen: false,
                        loading: false,
                        trx: null,
                        items: [],
                      })
                    }
                    style={{
                      background: "rgba(255,255,255,0.15)",
                      border: "none",
                      color: "#ffffff",
                      width: "32px",
                      height: "32px",
                      borderRadius: "50%",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <X size={16} />
                  </button>
                </div>

                <div
                  style={{
                    padding: "18px 22px",
                    overflowY: "auto",
                    display: "flex",
                    flexDirection: "column",
                    gap: "14px",
                  }}
                >
                  <div
                    style={{
                      background: "#f8fafc",
                      border: "1px solid #e2e8f0",
                      borderRadius: "12px",
                      padding: "12px 14px",
                      display: "grid",
                      gridTemplateColumns:
                        "repeat(auto-fit, minmax(220px, 1fr))",
                      gap: "10px",
                      fontSize: "0.78rem",
                    }}
                  >
                    <div>
                      <div
                        style={{
                          color: "#64748b",
                          fontSize: "0.68rem",
                          fontWeight: 700,
                        }}
                      >
                        SANTRI
                      </div>
                      <div style={{ fontWeight: 800, color: "#0f172a" }}>
                        {trx.nama_santri || activeSantriObj?.nama_santri || "-"}
                      </div>
                      <div style={{ fontSize: "0.7rem", color: "#64748b" }}>
                        NIS: {trx.nis || activeSantriObj?.nis || "-"}
                      </div>
                    </div>
                    <div>
                      <div
                        style={{
                          color: "#64748b",
                          fontSize: "0.68rem",
                          fontWeight: 700,
                        }}
                      >
                        NO. KUITANSI &amp; METODE
                      </div>
                      <div style={{ fontWeight: 700, color: "#0284c7" }}>
                        {trx.kuitansi_nomor || "-"}
                      </div>
                      <div
                        style={{
                          fontSize: "0.7rem",
                          color: "#334155",
                          fontWeight: 600,
                        }}
                      >
                        {trx.channel_pembayaran || trx.metode_pembayaran || "-"}
                      </div>
                    </div>
                    <div>
                      <div
                        style={{
                          color: "#64748b",
                          fontSize: "0.68rem",
                          fontWeight: 700,
                        }}
                      >
                        TANGGAL BAYAR
                      </div>
                      <div style={{ fontWeight: 700, color: "#0f172a" }}>
                        {trx.tanggal_bayar
                          ? new Date(trx.tanggal_bayar).toLocaleString("id-ID")
                          : "-"}
                      </div>
                    </div>
                    <div>
                      <div
                        style={{
                          color: "#64748b",
                          fontSize: "0.68rem",
                          fontWeight: 700,
                          marginBottom: "3px",
                        }}
                      >
                        STATUS
                      </div>
                      <span className={`badge ${statusBadgeClass}`}>
                        {trx.status_pembayaran}
                      </span>
                    </div>
                    {trx.rekening_tujuan_label && (
                      <div
                        style={{
                          gridColumn: "1 / -1",
                          borderTop: "1px solid #e2e8f0",
                          paddingTop: "8px",
                        }}
                      >
                        <div
                          style={{
                            color: "#64748b",
                            fontSize: "0.68rem",
                            fontWeight: 700,
                          }}
                        >
                          BANK &amp; REKENING TUJUAN
                        </div>
                        <div
                          style={{
                            fontWeight: 800,
                            color: "#0f172a",
                            marginTop: "2px",
                          }}
                        >
                          {trx.rekening_tujuan_label}
                        </div>
                      </div>
                    )}
                  </div>

                  {detailTrxModal.loading ? (
                    <div
                      style={{
                        padding: "28px",
                        textAlign: "center",
                        color: "#64748b",
                        fontSize: "0.82rem",
                      }}
                    >
                      <RotateCw
                        size={20}
                        className="animate-spin"
                        style={{ margin: "0 auto 8px" }}
                      />
                      <div>Memuat rincian pos pembayaran...</div>
                    </div>
                  ) : detailTrxModal.items.length === 0 ? (
                    <div
                      style={{
                        padding: "16px",
                        background: "#f8fafc",
                        border: "1px solid #e2e8f0",
                        borderRadius: "10px",
                        fontSize: "0.8rem",
                        color: "#475569",
                      }}
                    >
                      {trx.keterangan || "Tidak ada rincian pos tercatat."}
                    </div>
                  ) : (
                    <div
                      className="table-container-card"
                      style={{ border: "1px solid #e2e8f0" }}
                    >
                      <table
                        className="data-table"
                        style={{ fontSize: "0.76rem" }}
                      >
                        <thead>
                          <tr>
                            <th className="td-center" style={{ width: "40px" }}>
                              NO
                            </th>
                            <th>POS PEMBAYARAN</th>
                            <th className="td-center">KATEGORI</th>
                            <th className="td-center">STATUS</th>
                            <th style={{ textAlign: "right", width: "130px" }}>
                              NOMINAL
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {detailTrxModal.items.map((item, i) => (
                            <tr key={i}>
                              <td
                                className="td-center"
                                style={{ color: "#64748b", fontWeight: 600 }}
                              >
                                {i + 1}
                              </td>
                              <td>
                                <div
                                  style={{ fontWeight: 700, color: "#0f172a" }}
                                >
                                  {item.judul_tagihan || "-"}
                                </div>
                                {item.periode_bulan && (
                                  <div
                                    style={{
                                      fontSize: "0.68rem",
                                      color: "#64748b",
                                    }}
                                  >
                                    Periode: {item.periode_bulan}
                                  </div>
                                )}
                              </td>
                              <td className="td-center">
                                {item.kategori ? (
                                  <span className="badge badge-info">
                                    {item.kategori}
                                  </span>
                                ) : (
                                  <span style={{ color: "#94a3b8" }}>-</span>
                                )}
                              </td>
                              <td className="td-center">
                                {item.status_tagihan_sekarang ? (
                                  <span
                                    className={`badge ${
                                      item.status_tagihan_sekarang === "Lunas"
                                        ? "badge-success"
                                        : "badge-warning"
                                    }`}
                                  >
                                    {item.status_tagihan_sekarang}
                                  </span>
                                ) : (
                                  <span style={{ color: "#94a3b8" }}>-</span>
                                )}
                              </td>
                              <td
                                style={{
                                  textAlign: "right",
                                  fontWeight: 800,
                                  color: "#059669",
                                }}
                              >
                                {item.nominal_alokasi !== undefined
                                  ? formatRupiah(item.nominal_alokasi)
                                  : item.nominal_text || "-"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div
                  style={{
                    padding: "14px 22px",
                    background: "#f8fafc",
                    borderTop: "1px solid #e2e8f0",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "12px",
                  }}
                >
                  <div
                    style={{
                      fontSize: "0.8rem",
                      color: "#334155",
                      fontWeight: 700,
                    }}
                  >
                    {detailTrxModal.items.length} Pos Dibayar •{" "}
                    <span
                      style={{
                        color: "#059669",
                        fontWeight: 800,
                        fontSize: "0.92rem",
                      }}
                    >
                      Total: {formatRupiah(trx.total_bayar)}
                    </span>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      gap: "8px",
                      alignItems: "center",
                    }}
                  >
                    {trx.status_pembayaran !== "Batal" && (
                      <button
                        type="button"
                        onClick={() => handleOpenCancelTransaksiModal(trx)}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "6px",
                          padding: "8px 14px",
                          borderRadius: "8px",
                          border: "1px solid #fecaca",
                          background: "#fef2f2",
                          color: "#dc2626",
                          fontSize: "0.78rem",
                          fontWeight: 800,
                          cursor: "pointer",
                        }}
                      >
                        <Trash2 size={14} /> Batalkan Transaksi
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() =>
                        setDetailTrxModal({
                          isOpen: false,
                          loading: false,
                          trx: null,
                          items: [],
                        })
                      }
                    >
                      Tutup
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

      {/* =========================================================================
          MODAL VERIFIKASI PIN HAPUS TAGIHAN (SATUAN / HAPUS SEMUA)
      ========================================================================= */}
      {deletePinModal.isOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 99999,
            background: "rgba(15, 23, 42, 0.78)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
          }}
          onClick={() =>
            !deletePinModal.submitting &&
            setDeletePinModal((prev) => ({ ...prev, isOpen: false }))
          }
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: "16px",
              maxWidth: "480px",
              width: "100%",
              overflow: "hidden",
              boxShadow: "0 25px 50px -12px rgba(15, 23, 42, 0.45)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                padding: "16px 20px",
                background: "linear-gradient(135deg, #991b1b 0%, #dc2626 100%)",
                color: "#ffffff",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <div
                style={{ display: "flex", alignItems: "center", gap: "10px" }}
              >
                <ShieldAlert size={18} />
                <div>
                  <h3
                    style={{
                      margin: 0,
                      fontSize: "0.98rem",
                      fontWeight: 800,
                      color: "#ffffff",
                    }}
                  >
                    {deletePinModal.mode === "transaksi"
                      ? "Batalkan Transaksi Pembayaran"
                      : deletePinModal.mode === "all"
                        ? "Hapus Massal Tagihan Santri"
                        : "Konfirmasi Hapus Tagihan"}
                  </h3>
                  <div
                    style={{
                      fontSize: "0.7rem",
                      color: "rgba(255,255,255,0.85)",
                    }}
                  >
                    {deletePinModal.mode === "transaksi"
                      ? "Verifikasi PIN keamanan wajib sebelum membatalkan transaksi"
                      : "Verifikasi PIN keamanan wajib sebelum menghapus data"}
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={deletePinModal.submitting}
                onClick={() =>
                  setDeletePinModal((prev) => ({ ...prev, isOpen: false }))
                }
                style={{
                  background: "rgba(255,255,255,0.2)",
                  border: "none",
                  color: "#ffffff",
                  width: "30px",
                  height: "30px",
                  borderRadius: "50%",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <X size={15} />
              </button>
            </div>

            <form onSubmit={handleConfirmDeleteWithPin}>
              <div
                style={{
                  padding: "18px 20px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "12px",
                  background: "#ffffff",
                }}
              >
                {deletePinModal.mode === "transaksi" &&
                deletePinModal.targetItem ? (
                  <div
                    style={{
                      background: "#fef2f2",
                      border: "1px solid #fecaca",
                      borderRadius: "10px",
                      padding: "11px 13px",
                      fontSize: "0.78rem",
                      display: "flex",
                      flexDirection: "column",
                      gap: "4px",
                    }}
                  >
                    <div style={{ fontWeight: 800, color: "#991b1b" }}>
                      {deletePinModal.targetItem.nomor_transaksi}{" "}
                      {deletePinModal.targetItem.kuitansi_nomor
                        ? `• ${deletePinModal.targetItem.kuitansi_nomor}`
                        : ""}
                    </div>
                    <div style={{ fontWeight: 700, color: "#0f172a" }}>
                      {deletePinModal.targetItem.nama_santri ||
                        activeSantriObj?.nama_santri ||
                        "-"}
                      {deletePinModal.targetItem.nis || activeSantriObj?.nis
                        ? ` (${deletePinModal.targetItem.nis || activeSantriObj?.nis})`
                        : ""}
                    </div>
                    <div style={{ color: "#475569", fontSize: "0.72rem" }}>
                      Metode:{" "}
                      <strong>
                        {deletePinModal.targetItem.channel_pembayaran ||
                          deletePinModal.targetItem.metode_pembayaran ||
                          "-"}
                      </strong>{" "}
                      • Nominal:{" "}
                      <strong style={{ color: "#dc2626" }}>
                        {formatRupiah(deletePinModal.targetItem.total_bayar)}
                      </strong>
                    </div>
                    <div
                      style={{
                        fontSize: "0.7rem",
                        color: "#b91c1c",
                        marginTop: "3px",
                      }}
                    >
                      ⚠️ Saldo kas &amp; kuitansi akan dihapus, serta tagihan
                      santri otomatis dikembalikan menjadi Belum Dibayar /
                      Cicilan.
                    </div>
                  </div>
                ) : deletePinModal.mode === "single" &&
                  deletePinModal.targetItem ? (
                  <div
                    style={{
                      background: "#fef2f2",
                      border: "1px solid #fecaca",
                      borderRadius: "10px",
                      padding: "11px 13px",
                      fontSize: "0.78rem",
                      display: "flex",
                      flexDirection: "column",
                      gap: "4px",
                    }}
                  >
                    <div style={{ fontWeight: 800, color: "#991b1b" }}>
                      {deletePinModal.targetItem.nama_santri || "-"} (
                      {deletePinModal.targetItem.nis || "-"})
                    </div>
                    <div style={{ fontWeight: 700, color: "#0f172a" }}>
                      {deletePinModal.targetItem.judul_tagihan}
                    </div>
                    <div style={{ color: "#475569", fontSize: "0.72rem" }}>
                      Periode: {deletePinModal.targetItem.periode_bulan || "-"}{" "}
                      • Nominal:{" "}
                      <strong>
                        {formatRupiah(deletePinModal.targetItem.total_tagihan)}
                      </strong>{" "}
                      • Status:{" "}
                      <strong>{deletePinModal.targetItem.status}</strong>
                    </div>
                  </div>
                ) : (
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "8px",
                    }}
                  >
                    <div
                      style={{
                        fontSize: "0.76rem",
                        fontWeight: 800,
                        color: "#1e293b",
                      }}
                    >
                      Pilih Cakupan Penghapusan:
                    </div>
                    <label
                      style={{
                        display: "flex",
                        alignItems: "flex-start",
                        gap: "8px",
                        padding: "10px 12px",
                        borderRadius: "10px",
                        border: `1.5px solid ${deletePinModal.scope === "belum_dibayar" ? "#dc2626" : "#e2e8f0"}`,
                        background:
                          deletePinModal.scope === "belum_dibayar"
                            ? "#fef2f2"
                            : "#f8fafc",
                        cursor: "pointer",
                      }}
                    >
                      <input
                        type="radio"
                        name="deleteAllScope"
                        checked={deletePinModal.scope === "belum_dibayar"}
                        onChange={() =>
                          setDeletePinModal((prev) => ({
                            ...prev,
                            scope: "belum_dibayar",
                          }))
                        }
                        style={{ marginTop: "2px", accentColor: "#dc2626" }}
                      />
                      <div>
                        <div
                          style={{
                            fontSize: "0.78rem",
                            fontWeight: 800,
                            color: "#0f172a",
                          }}
                        >
                          Hanya Tagihan Belum Dibayar
                        </div>
                        <div style={{ fontSize: "0.7rem", color: "#64748b" }}>
                          Aman — tagihan Lunas/Cicilan tetap tersimpan di
                          database.
                        </div>
                      </div>
                    </label>

                    <label
                      style={{
                        display: "flex",
                        alignItems: "flex-start",
                        gap: "8px",
                        padding: "10px 12px",
                        borderRadius: "10px",
                        border: `1.5px solid ${deletePinModal.scope === "semua" ? "#dc2626" : "#e2e8f0"}`,
                        background:
                          deletePinModal.scope === "semua"
                            ? "#fef2f2"
                            : "#f8fafc",
                        cursor: "pointer",
                      }}
                    >
                      <input
                        type="radio"
                        name="deleteAllScope"
                        checked={deletePinModal.scope === "semua"}
                        onChange={() =>
                          setDeletePinModal((prev) => ({
                            ...prev,
                            scope: "semua",
                          }))
                        }
                        style={{ marginTop: "2px", accentColor: "#dc2626" }}
                      />
                      <div>
                        <div
                          style={{
                            fontSize: "0.78rem",
                            fontWeight: 800,
                            color: "#991b1b",
                          }}
                        >
                          Hapus SEMUA Tagihan di Database
                        </div>
                        <div style={{ fontSize: "0.7rem", color: "#64748b" }}>
                          Menghapus seluruh data tagihan termasuk yang sudah
                          dibayar.
                        </div>
                      </div>
                    </label>

                    {rekapSearch.trim() && filteredSemuaTagihan.length > 0 && (
                      <label
                        style={{
                          display: "flex",
                          alignItems: "flex-start",
                          gap: "8px",
                          padding: "10px 12px",
                          borderRadius: "10px",
                          border: `1.5px solid ${deletePinModal.scope === "filter" ? "#dc2626" : "#e2e8f0"}`,
                          background:
                            deletePinModal.scope === "filter"
                              ? "#fef2f2"
                              : "#f8fafc",
                          cursor: "pointer",
                        }}
                      >
                        <input
                          type="radio"
                          name="deleteAllScope"
                          checked={deletePinModal.scope === "filter"}
                          onChange={() =>
                            setDeletePinModal((prev) => ({
                              ...prev,
                              scope: "filter",
                            }))
                          }
                          style={{ marginTop: "2px", accentColor: "#dc2626" }}
                        />
                        <div>
                          <div
                            style={{
                              fontSize: "0.78rem",
                              fontWeight: 800,
                              color: "#0f172a",
                            }}
                          >
                            Hanya Hasil Pencarian "{rekapSearch}" (
                            {filteredSemuaTagihan.length} Tagihan)
                          </div>
                          <div style={{ fontSize: "0.7rem", color: "#64748b" }}>
                            Menghapus tagihan yang sedang tampil di tabel hasil
                            filter.
                          </div>
                        </div>
                      </label>
                    )}
                  </div>
                )}

                <div>
                  <label
                    style={{
                      display: "block",
                      fontSize: "0.76rem",
                      fontWeight: 800,
                      color: "#1e293b",
                      marginBottom: "6px",
                    }}
                  >
                    Masukkan PIN Keamanan{" "}
                    <span style={{ color: "#dc2626" }}>*</span>
                  </label>
                  <div
                    style={{
                      position: "relative",
                      display: "flex",
                      alignItems: "center",
                    }}
                  >
                    <input
                      type={deletePinModal.showPin ? "text" : "password"}
                      inputMode="numeric"
                      maxLength={8}
                      autoFocus
                      value={deletePinModal.pin}
                      onChange={(e) =>
                        setDeletePinModal((prev) => ({
                          ...prev,
                          pin: e.target.value.replace(/\D/g, ""),
                          error: "",
                        }))
                      }
                      placeholder="Masukkan 4-8 digit PIN..."
                      style={{
                        width: "100%",
                        padding: "10px 40px 10px 12px",
                        borderRadius: "10px",
                        border: "1.5px solid #cbd5e1",
                        fontSize: "0.92rem",
                        fontWeight: 800,
                        letterSpacing: "0.18em",
                        boxSizing: "border-box",
                      }}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setDeletePinModal((prev) => ({
                          ...prev,
                          showPin: !prev.showPin,
                        }))
                      }
                      style={{
                        position: "absolute",
                        right: "10px",
                        background: "transparent",
                        border: "none",
                        color: "#64748b",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                      }}
                    >
                      {deletePinModal.showPin ? (
                        <EyeOff size={16} />
                      ) : (
                        <Eye size={16} />
                      )}
                    </button>
                  </div>
                </div>

                {!pinStatus.has_custom_pin && (
                  <div
                    style={{
                      background: "#fffbeb",
                      border: "1px solid #fde68a",
                      borderRadius: "8px",
                      padding: "8px 10px",
                      fontSize: "0.72rem",
                      color: "#92400e",
                      fontWeight: 600,
                    }}
                  >
                    PIN default awal: <strong>123456</strong>. Klik "Ubah PIN"
                    untuk mengganti PIN keamanan.
                  </div>
                )}

                {deletePinModal.error && (
                  <div
                    style={{
                      background: "#fef2f2",
                      border: "1px solid #fecaca",
                      borderRadius: "8px",
                      padding: "8px 10px",
                      fontSize: "0.74rem",
                      color: "#dc2626",
                      fontWeight: 700,
                    }}
                  >
                    {deletePinModal.error}
                  </div>
                )}
              </div>

              <div
                style={{
                  padding: "12px 20px",
                  background: "#f8fafc",
                  borderTop: "1px solid #e2e8f0",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "8px",
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setDeletePinModal((prev) => ({ ...prev, isOpen: false }));
                    setPinSettingsModal({
                      isOpen: true,
                      pin_lama: "",
                      pin_baru: "",
                      konfirmasi_pin: "",
                      showPin: false,
                      error: "",
                      saving: false,
                    });
                  }}
                  style={{
                    background: "transparent",
                    border: "none",
                    color: "#0284c7",
                    fontSize: "0.74rem",
                    fontWeight: 700,
                    cursor: "pointer",
                    padding: "4px 2px",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "4px",
                  }}
                >
                  <KeyRound size={13} /> Ubah PIN
                </button>
                <div style={{ display: "flex", gap: "8px" }}>
                  <button
                    type="button"
                    className="btn btn-outline"
                    disabled={deletePinModal.submitting}
                    onClick={() =>
                      setDeletePinModal((prev) => ({ ...prev, isOpen: false }))
                    }
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={deletePinModal.submitting}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "6px",
                      padding: "8px 14px",
                      borderRadius: "8px",
                      border: "none",
                      background: "#dc2626",
                      color: "#ffffff",
                      fontSize: "0.78rem",
                      fontWeight: 800,
                      cursor: deletePinModal.submitting
                        ? "not-allowed"
                        : "pointer",
                    }}
                  >
                    <Trash2 size={13} />
                    {deletePinModal.mode === "transaksi"
                      ? deletePinModal.submitting
                        ? "Membatalkan..."
                        : "Verifikasi PIN & Batalkan"
                      : deletePinModal.submitting
                        ? "Menghapus..."
                        : "Verifikasi PIN & Hapus"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL ATUR / UBAH PIN KEAMANAN HAPUS TAGIHAN
      ========================================================================= */}
      {pinSettingsModal.isOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 99999,
            background: "rgba(15, 23, 42, 0.78)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
          }}
          onClick={() =>
            !pinSettingsModal.saving &&
            setPinSettingsModal((prev) => ({ ...prev, isOpen: false }))
          }
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: "16px",
              maxWidth: "440px",
              width: "100%",
              overflow: "hidden",
              boxShadow: "0 25px 50px -12px rgba(15, 23, 42, 0.45)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                padding: "16px 20px",
                background: "linear-gradient(135deg, #0f172a 0%, #1e293b 100%)",
                color: "#ffffff",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <div
                style={{ display: "flex", alignItems: "center", gap: "10px" }}
              >
                <Lock size={17} />
                <div>
                  <h3
                    style={{
                      margin: 0,
                      fontSize: "0.96rem",
                      fontWeight: 800,
                      color: "#ffffff",
                    }}
                  >
                    Atur PIN Keamanan Hapus Tagihan
                  </h3>
                  <div style={{ fontSize: "0.7rem", color: "#94a3b8" }}>
                    {pinStatus.has_custom_pin
                      ? "Gunakan PIN saat ini untuk mengubah PIN baru"
                      : "PIN awal default adalah 123456"}
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={pinSettingsModal.saving}
                onClick={() =>
                  setPinSettingsModal((prev) => ({ ...prev, isOpen: false }))
                }
                style={{
                  background: "rgba(255,255,255,0.15)",
                  border: "none",
                  color: "#ffffff",
                  width: "30px",
                  height: "30px",
                  borderRadius: "50%",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <X size={15} />
              </button>
            </div>

            <form onSubmit={handleSavePinSettings}>
              <div
                style={{
                  padding: "18px 20px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "12px",
                  background: "#ffffff",
                }}
              >
                <div>
                  <label
                    style={{
                      display: "block",
                      fontSize: "0.74rem",
                      fontWeight: 800,
                      color: "#1e293b",
                      marginBottom: "5px",
                    }}
                  >
                    PIN Saat Ini <span style={{ color: "#dc2626" }}>*</span>
                  </label>
                  <input
                    type={pinSettingsModal.showPin ? "text" : "password"}
                    inputMode="numeric"
                    maxLength={8}
                    autoFocus
                    value={pinSettingsModal.pin_lama}
                    onChange={(e) =>
                      setPinSettingsModal((prev) => ({
                        ...prev,
                        pin_lama: e.target.value.replace(/\D/g, ""),
                        error: "",
                      }))
                    }
                    placeholder={
                      pinStatus.has_custom_pin
                        ? "Masukkan PIN saat ini"
                        : "Default: 123456"
                    }
                    style={{
                      width: "100%",
                      padding: "9px 12px",
                      borderRadius: "8px",
                      border: "1px solid #cbd5e1",
                      fontSize: "0.86rem",
                      fontWeight: 700,
                      boxSizing: "border-box",
                    }}
                  />
                </div>

                <div>
                  <label
                    style={{
                      display: "block",
                      fontSize: "0.74rem",
                      fontWeight: 800,
                      color: "#1e293b",
                      marginBottom: "5px",
                    }}
                  >
                    PIN Baru (4–8 digit angka){" "}
                    <span style={{ color: "#dc2626" }}>*</span>
                  </label>
                  <input
                    type={pinSettingsModal.showPin ? "text" : "password"}
                    inputMode="numeric"
                    maxLength={8}
                    value={pinSettingsModal.pin_baru}
                    onChange={(e) =>
                      setPinSettingsModal((prev) => ({
                        ...prev,
                        pin_baru: e.target.value.replace(/\D/g, ""),
                        error: "",
                      }))
                    }
                    placeholder="Contoh: 258014"
                    style={{
                      width: "100%",
                      padding: "9px 12px",
                      borderRadius: "8px",
                      border: "1px solid #cbd5e1",
                      fontSize: "0.86rem",
                      fontWeight: 700,
                      boxSizing: "border-box",
                    }}
                  />
                </div>

                <div>
                  <label
                    style={{
                      display: "block",
                      fontSize: "0.74rem",
                      fontWeight: 800,
                      color: "#1e293b",
                      marginBottom: "5px",
                    }}
                  >
                    Konfirmasi PIN Baru{" "}
                    <span style={{ color: "#dc2626" }}>*</span>
                  </label>
                  <input
                    type={pinSettingsModal.showPin ? "text" : "password"}
                    inputMode="numeric"
                    maxLength={8}
                    value={pinSettingsModal.konfirmasi_pin}
                    onChange={(e) =>
                      setPinSettingsModal((prev) => ({
                        ...prev,
                        konfirmasi_pin: e.target.value.replace(/\D/g, ""),
                        error: "",
                      }))
                    }
                    placeholder="Ulangi PIN baru"
                    style={{
                      width: "100%",
                      padding: "9px 12px",
                      borderRadius: "8px",
                      border: "1px solid #cbd5e1",
                      fontSize: "0.86rem",
                      fontWeight: 700,
                      boxSizing: "border-box",
                    }}
                  />
                </div>

                <label
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    fontSize: "0.72rem",
                    color: "#475569",
                    cursor: "pointer",
                    userSelect: "none",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={pinSettingsModal.showPin}
                    onChange={(e) =>
                      setPinSettingsModal((prev) => ({
                        ...prev,
                        showPin: e.target.checked,
                      }))
                    }
                  />
                  Tampilkan angka PIN
                </label>

                {pinSettingsModal.error && (
                  <div
                    style={{
                      background: "#fef2f2",
                      border: "1px solid #fecaca",
                      borderRadius: "8px",
                      padding: "8px 10px",
                      fontSize: "0.74rem",
                      color: "#dc2626",
                      fontWeight: 700,
                    }}
                  >
                    {pinSettingsModal.error}
                  </div>
                )}
              </div>

              <div
                style={{
                  padding: "12px 20px",
                  background: "#f8fafc",
                  borderTop: "1px solid #e2e8f0",
                  display: "flex",
                  justifyContent: "flex-end",
                  gap: "8px",
                }}
              >
                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={pinSettingsModal.saving}
                  onClick={() =>
                    setPinSettingsModal((prev) => ({ ...prev, isOpen: false }))
                  }
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={pinSettingsModal.saving}
                >
                  <Save size={14} />{" "}
                  {pinSettingsModal.saving ? "Menyimpan..." : "Simpan PIN"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL: BEBAS TAGIHAN ANAK YATIM
      ========================================================================= */}
      {isYatimModalOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.58)",
            backdropFilter: "blur(3px)",
            zIndex: 10050,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
          }}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: "14px",
              width: "100%",
              maxWidth: "680px",
              maxHeight: "88vh",
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
              boxShadow: "0 25px 50px -12px rgba(15, 23, 42, 0.35)",
              border: "1px solid #fecdd3",
            }}
          >
            {/* Header Modal */}
            <div
              style={{
                padding: "16px 20px",
                background: "linear-gradient(135deg, #be123c 0%, #e11d48 100%)",
                color: "#ffffff",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "12px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <div
                  style={{
                    width: "36px",
                    height: "36px",
                    borderRadius: "10px",
                    background: "rgba(255,255,255,0.2)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <Heart size={18} />
                </div>
                <div>
                  <h3
                    style={{
                      margin: 0,
                      fontSize: "1rem",
                      fontWeight: 800,
                      color: "#ffffff",
                    }}
                  >
                    Bebas Tagihan Anak Yatim
                  </h3>
                  <p
                    style={{
                      margin: "2px 0 0 0",
                      fontSize: "0.74rem",
                      color: "rgba(255,255,255,0.9)",
                    }}
                  >
                    Kosongkan tagihan santri Anak Yatim & kecualikan otomatis saat
                    Generate Tagihan massal
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsYatimModalOpen(false)}
                disabled={yatimSubmitting}
                style={{
                  background: "rgba(255,255,255,0.18)",
                  border: "none",
                  color: "#ffffff",
                  borderRadius: "8px",
                  width: "32px",
                  height: "32px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                }}
              >
                <X size={16} />
              </button>
            </div>

            {/* Tabs */}
            <div
              style={{
                display: "flex",
                gap: "8px",
                padding: "12px 20px 0 20px",
                borderBottom: "1px solid #e2e8f0",
                background: "#f8fafc",
              }}
            >
              <button
                type="button"
                onClick={() => setYatimModalTab("pilih")}
                style={{
                  border: "none",
                  background: "transparent",
                  padding: "8px 14px",
                  fontSize: "0.8rem",
                  fontWeight: 700,
                  cursor: "pointer",
                  borderBottom:
                    yatimModalTab === "pilih"
                      ? "2px solid #be123c"
                      : "2px solid transparent",
                  color: yatimModalTab === "pilih" ? "#be123c" : "#64748b",
                }}
              >
                Pilih & Hapus Tagihan
              </button>
              <button
                type="button"
                onClick={() => {
                  setYatimModalTab("daftar");
                  fetchAnakYatimList();
                }}
                style={{
                  border: "none",
                  background: "transparent",
                  padding: "8px 14px",
                  fontSize: "0.8rem",
                  fontWeight: 700,
                  cursor: "pointer",
                  borderBottom:
                    yatimModalTab === "daftar"
                      ? "2px solid #be123c"
                      : "2px solid transparent",
                  color: yatimModalTab === "daftar" ? "#be123c" : "#64748b",
                }}
              >
                Daftar Anak Yatim ({anakYatimList.length})
              </button>
            </div>

            {yatimModalTab === "pilih" ? (
              <form
                onSubmit={handleSubmitYatimDelete}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  flex: 1,
                  minHeight: 0,
                }}
              >
                <div
                  style={{
                    padding: "16px 20px",
                    overflowY: "auto",
                    display: "flex",
                    flexDirection: "column",
                    gap: "12px",
                  }}
                >
                  {/* Pencarian Santri */}
                  <div>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        marginBottom: "6px",
                      }}
                    >
                      <label
                        style={{
                          fontSize: "0.78rem",
                          fontWeight: 700,
                          color: "#334155",
                        }}
                      >
                        1. Pilih Santri Anak Yatim ({selectedYatimIds.length}{" "}
                        dipilih)
                      </label>
                      {selectedYatimIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setSelectedYatimIds([])}
                          style={{
                            background: "none",
                            border: "none",
                            color: "#be123c",
                            fontSize: "0.74rem",
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          Hapus Pilihan
                        </button>
                      )}
                    </div>
                    <div style={{ position: "relative" }}>
                      <Search
                        size={14}
                        style={{
                          position: "absolute",
                          left: "10px",
                          top: "50%",
                          transform: "translateY(-50%)",
                          color: "#94a3b8",
                        }}
                      />
                      <input
                        type="text"
                        placeholder="Cari Nama / NIS / Sekolah / Asrama..."
                        value={yatimSearch}
                        onChange={(e) => setYatimSearch(e.target.value)}
                        style={{
                          width: "100%",
                          padding: "8px 12px 8px 32px",
                          borderRadius: "8px",
                          border: "1px solid #cbd5e1",
                          fontSize: "0.8rem",
                          boxSizing: "border-box",
                        }}
                      />
                    </div>

                    {/* Daftar Checklist Santri */}
                    <div
                      style={{
                        marginTop: "8px",
                        border: "1px solid #e2e8f0",
                        borderRadius: "10px",
                        maxHeight: "220px",
                        overflowY: "auto",
                        background: "#ffffff",
                      }}
                    >
                      {filteredYatimCandidates.length === 0 ? (
                        <div
                          style={{
                            padding: "18px",
                            textAlign: "center",
                            fontSize: "0.78rem",
                            color: "#94a3b8",
                          }}
                        >
                          Tidak ada santri yang sesuai dengan pencarian.
                        </div>
                      ) : (
                        filteredYatimCandidates.slice(0, 150).map((s) => {
                          const idStr = String(s.id);
                          const isChecked = selectedYatimIds.includes(idStr);
                          const isAlreadyYatim = anakYatimIdSet.has(idStr);
                          return (
                            <label
                              key={s.id}
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: "10px",
                                padding: "8px 12px",
                                borderBottom: "1px solid #f1f5f9",
                                cursor: "pointer",
                                background: isChecked ? "#fff1f2" : "#ffffff",
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => toggleYatimSantri(s.id)}
                                style={{
                                  width: "15px",
                                  height: "15px",
                                  accentColor: "#be123c",
                                  cursor: "pointer",
                                }}
                              />
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: "6px",
                                    flexWrap: "wrap",
                                  }}
                                >
                                  <span
                                    style={{
                                      fontSize: "0.8rem",
                                      fontWeight: 700,
                                      color: "#0f172a",
                                    }}
                                  >
                                    {s.nama_santri}
                                  </span>
                                  {isAlreadyYatim && (
                                    <span
                                      style={{
                                        fontSize: "0.66rem",
                                        fontWeight: 700,
                                        background: "#dcfce7",
                                        color: "#166534",
                                        padding: "1px 6px",
                                        borderRadius: "999px",
                                      }}
                                    >
                                      Sudah Yatim
                                    </span>
                                  )}
                                </div>
                                <div
                                  style={{
                                    fontSize: "0.7rem",
                                    color: "#64748b",
                                  }}
                                >
                                  NIS: {s.nis || "-"} •{" "}
                                  {s.nama_sekolah || "-"} •{" "}
                                  {s.nama_asrama || "-"}
                                </div>
                              </div>
                            </label>
                          );
                        })
                      )}
                      {filteredYatimCandidates.length > 150 && (
                        <div
                          style={{
                            padding: "8px 12px",
                            fontSize: "0.7rem",
                            color: "#64748b",
                            background: "#f8fafc",
                            textAlign: "center",
                          }}
                        >
                          Menampilkan 150 dari {filteredYatimCandidates.length}{" "}
                          santri. Ketik nama/NIS untuk mempersempit hasil.
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Pilihan Mode Hapus */}
                  <div>
                    <label
                      style={{
                        display: "block",
                        fontSize: "0.78rem",
                        fontWeight: 700,
                        color: "#334155",
                        marginBottom: "6px",
                      }}
                    >
                      2. Mode Penghapusan Tagihan
                    </label>
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "1fr 1fr",
                        gap: "8px",
                      }}
                    >
                      <label
                        style={{
                          border:
                            yatimDeleteMode === "semua"
                              ? "2px solid #be123c"
                              : "1px solid #cbd5e1",
                          background:
                            yatimDeleteMode === "semua" ? "#fff1f2" : "#ffffff",
                          borderRadius: "10px",
                          padding: "10px 12px",
                          cursor: "pointer",
                          display: "flex",
                          gap: "8px",
                          alignItems: "flex-start",
                        }}
                      >
                        <input
                          type="radio"
                          name="yatimDeleteMode"
                          checked={yatimDeleteMode === "semua"}
                          onChange={() => setYatimDeleteMode("semua")}
                          style={{ marginTop: "2px", accentColor: "#be123c" }}
                        />
                        <div>
                          <div
                            style={{
                              fontSize: "0.76rem",
                              fontWeight: 800,
                              color: "#0f172a",
                            }}
                          >
                            Kosongkan Semua Tagihan & Histori
                          </div>
                          <div
                            style={{
                              fontSize: "0.68rem",
                              color: "#64748b",
                              marginTop: "2px",
                            }}
                          >
                            Menghapus seluruh tagihan dan riwayat bayar agar
                            benar-benar kosong.
                          </div>
                        </div>
                      </label>

                      <label
                        style={{
                          border:
                            yatimDeleteMode === "belum_dibayar"
                              ? "2px solid #be123c"
                              : "1px solid #cbd5e1",
                          background:
                            yatimDeleteMode === "belum_dibayar"
                              ? "#fff1f2"
                              : "#ffffff",
                          borderRadius: "10px",
                          padding: "10px 12px",
                          cursor: "pointer",
                          display: "flex",
                          gap: "8px",
                          alignItems: "flex-start",
                        }}
                      >
                        <input
                          type="radio"
                          name="yatimDeleteMode"
                          checked={yatimDeleteMode === "belum_dibayar"}
                          onChange={() => setYatimDeleteMode("belum_dibayar")}
                          style={{ marginTop: "2px", accentColor: "#be123c" }}
                        />
                        <div>
                          <div
                            style={{
                              fontSize: "0.76rem",
                              fontWeight: 800,
                              color: "#0f172a",
                            }}
                          >
                            Hanya Tagihan Belum Dibayar
                          </div>
                          <div
                            style={{
                              fontSize: "0.68rem",
                              color: "#64748b",
                              marginTop: "2px",
                            }}
                          >
                            Tagihan belum dibayar dihapus; pembayaran yang sudah
                            lunas tetap disimpan.
                          </div>
                        </div>
                      </label>
                    </div>
                  </div>

                  {/* PIN Keamanan */}
                  <div>
                    <label
                      style={{
                        display: "block",
                        fontSize: "0.78rem",
                        fontWeight: 700,
                        color: "#334155",
                        marginBottom: "6px",
                      }}
                    >
                      3. PIN Keamanan Hapus Tagihan
                    </label>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "8px",
                      }}
                    >
                      <input
                        type={yatimShowPin ? "text" : "password"}
                        placeholder="Masukkan PIN hapus tagihan..."
                        value={yatimPin}
                        onChange={(e) => setYatimPin(e.target.value)}
                        style={{
                          flex: 1,
                          padding: "8px 12px",
                          borderRadius: "8px",
                          border: "1px solid #cbd5e1",
                          fontSize: "0.82rem",
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => setYatimShowPin((v) => !v)}
                        className="btn btn-outline"
                        style={{ padding: "8px 10px" }}
                        title={yatimShowPin ? "Sembunyikan PIN" : "Lihat PIN"}
                      >
                        {yatimShowPin ? (
                          <EyeOff size={15} />
                        ) : (
                          <Eye size={15} />
                        )}
                      </button>
                    </div>
                  </div>

                  {yatimError && (
                    <div
                      style={{
                        background: "#fef2f2",
                        border: "1px solid #fecaca",
                        borderRadius: "8px",
                        padding: "8px 12px",
                        fontSize: "0.75rem",
                        color: "#dc2626",
                        fontWeight: 700,
                      }}
                    >
                      {yatimError}
                    </div>
                  )}
                </div>

                {/* Footer Form */}
                <div
                  style={{
                    padding: "12px 20px",
                    background: "#f8fafc",
                    borderTop: "1px solid #e2e8f0",
                    display: "flex",
                    justifyContent: "flex-end",
                    gap: "8px",
                  }}
                >
                  <button
                    type="button"
                    className="btn btn-outline"
                    disabled={yatimSubmitting}
                    onClick={() => setIsYatimModalOpen(false)}
                  >
                    Tutup
                  </button>
                  <button
                    type="submit"
                    className="btn"
                    disabled={yatimSubmitting || selectedYatimIds.length === 0}
                    style={{
                      background:
                        yatimSubmitting || selectedYatimIds.length === 0
                          ? "#fda4af"
                          : "#be123c",
                      color: "#ffffff",
                      border: "none",
                      fontWeight: 700,
                      padding: "8px 16px",
                      borderRadius: "8px",
                      display: "flex",
                      alignItems: "center",
                      gap: "6px",
                      cursor:
                        yatimSubmitting || selectedYatimIds.length === 0
                          ? "not-allowed"
                          : "pointer",
                    }}
                  >
                    <Trash2 size={14} />{" "}
                    {yatimSubmitting
                      ? "Memproses..."
                      : `Tandai Yatim & Hapus Tagihan (${selectedYatimIds.length} Santri)`}
                  </button>
                </div>
              </form>
            ) : (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  flex: 1,
                  minHeight: 0,
                }}
              >
                <div
                  style={{
                    padding: "16px 20px",
                    overflowY: "auto",
                    display: "flex",
                    flexDirection: "column",
                    gap: "12px",
                  }}
                >
                  <div
                    style={{
                      background: "#fff1f2",
                      border: "1px solid #fecdd3",
                      borderRadius: "8px",
                      padding: "10px 12px",
                      fontSize: "0.75rem",
                      color: "#9f1239",
                      fontWeight: 600,
                    }}
                  >
                    Santri dalam daftar ini otomatis dilewati saat proses{" "}
                    <b>Generate Tagihan</b> massal agar tidak tertagih kembali.
                  </div>

                  {loadingYatim ? (
                    <div
                      style={{
                        padding: "24px",
                        textAlign: "center",
                        fontSize: "0.8rem",
                        color: "#64748b",
                      }}
                    >
                      Memuat daftar Anak Yatim...
                    </div>
                  ) : anakYatimList.length === 0 ? (
                    <div
                      style={{
                        padding: "28px",
                        textAlign: "center",
                        fontSize: "0.8rem",
                        color: "#94a3b8",
                        border: "1px dashed #cbd5e1",
                        borderRadius: "10px",
                      }}
                    >
                      Belum ada santri yang ditandai sebagai Anak Yatim.
                    </div>
                  ) : (
                    <div
                      style={{
                        border: "1px solid #e2e8f0",
                        borderRadius: "10px",
                        overflow: "hidden",
                      }}
                    >
                      {anakYatimList.map((item) => {
                        const jmlTagihan = Number(item.jumlah_tagihan || 0);
                        return (
                          <div
                            key={item.id}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: "12px",
                              padding: "10px 14px",
                              borderBottom: "1px solid #f1f5f9",
                              flexWrap: "wrap",
                            }}
                          >
                            <div style={{ minWidth: "200px", flex: 1 }}>
                              <div
                                style={{
                                  fontSize: "0.82rem",
                                  fontWeight: 700,
                                  color: "#0f172a",
                                }}
                              >
                                {item.nama_santri}
                              </div>
                              <div
                                style={{
                                  fontSize: "0.71rem",
                                  color: "#64748b",
                                }}
                              >
                                NIS: {item.nis || "-"} • {item.nama_sekolah} •{" "}
                                {item.nama_asrama}
                              </div>
                            </div>
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: "8px",
                                flexWrap: "wrap",
                              }}
                            >
                              {jmlTagihan === 0 ? (
                                <span
                                  style={{
                                    fontSize: "0.7rem",
                                    fontWeight: 700,
                                    background: "#dcfce7",
                                    color: "#166534",
                                    padding: "3px 8px",
                                    borderRadius: "999px",
                                  }}
                                >
                                  0 Tagihan (Kosong)
                                </span>
                              ) : (
                                <>
                                  <span
                                    style={{
                                      fontSize: "0.7rem",
                                      fontWeight: 700,
                                      background: "#fee2e2",
                                      color: "#991b1b",
                                      padding: "3px 8px",
                                      borderRadius: "999px",
                                    }}
                                  >
                                    {jmlTagihan} Tagihan
                                  </span>
                                  <button
                                    type="button"
                                    className="btn"
                                    onClick={() =>
                                      handleQuickSelectYatimForClear(item.id)
                                    }
                                    style={{
                                      fontSize: "0.71rem",
                                      fontWeight: 700,
                                      padding: "4px 10px",
                                      borderRadius: "6px",
                                      background: "#be123c",
                                      color: "#ffffff",
                                      border: "none",
                                      cursor: "pointer",
                                    }}
                                  >
                                    Kosongkan
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                className="btn btn-outline"
                                onClick={() => handleUnsetYatim(item)}
                                style={{
                                  fontSize: "0.71rem",
                                  fontWeight: 700,
                                  padding: "4px 10px",
                                  borderRadius: "6px",
                                }}
                              >
                                Cabut Status
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div
                  style={{
                    padding: "12px 20px",
                    background: "#f8fafc",
                    borderTop: "1px solid #e2e8f0",
                    display: "flex",
                    justifyContent: "flex-end",
                  }}
                >
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => setIsYatimModalOpen(false)}
                  >
                    Tutup
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
