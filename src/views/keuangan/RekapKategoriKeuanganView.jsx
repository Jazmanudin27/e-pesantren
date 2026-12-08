import React, { useState, useEffect } from 'react';
import axios from 'axios';
import {
  PieChart,
  Layers,
  Users,
  CheckCircle2,
  Search,
  RotateCw,
  Settings,
  Plus,
  Trash2,
  Save,
  X,
  Eye,
  DollarSign,
  FileText,
  Download,
  Filter
} from 'lucide-react';
import { toastSuccess, showError } from '../../utils/alert.util';

const CATEGORY_COLORS = [
  '#059669',
  '#0284c7',
  '#7c3aed',
  '#d97706',
  '#db2777',
  '#0d9488',
  '#4f46e5',
  '#ea580c'
];

const BULAN_OPTIONS = [
  { value: 'Semua', label: 'Semua Bulan' },
  { value: '1', label: 'Januari' },
  { value: '2', label: 'Februari' },
  { value: '3', label: 'Maret' },
  { value: '4', label: 'April' },
  { value: '5', label: 'Mei' },
  { value: '6', label: 'Juni' },
  { value: '7', label: 'Juli' },
  { value: '8', label: 'Agustus' },
  { value: '9', label: 'September' },
  { value: '10', label: 'Oktober' },
  { value: '11', label: 'November' },
  { value: '12', label: 'Desember' }
];

const TAHUN_OPTIONS = ['Semua', '2025', '2026', '2027', '2028'];

const formatRp = (val) => `Rp ${Math.round(parseFloat(val || 0)).toLocaleString('id-ID')}`;

const formatTgl = (val) => {
  if (!val) return '-';
  try {
    return new Date(val).toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  } catch {
    return String(val);
  }
};

const calcPct = (val, total) => {
  const num = parseFloat(val || 0);
  const den = parseFloat(total || 0);
  if (!den || den <= 0 || num <= 0) return 0;
  return Math.min(100, Math.max(0, (num / den) * 100));
};

const formatPct = (val, total) => {
  const pct = calcPct(val, total);
  if (pct <= 0) return '0%';
  return `${pct.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
};

const exportCsv = (filename, headers, rows) => {
  const escapeCell = (cell) => {
    const str = cell === null || cell === undefined ? '' : String(cell);
    return `"${str.replace(/"/g, '""')}"`;
  };
  const csvContent = [
    headers.map(escapeCell).join(','),
    ...rows.map((row) => row.map(escapeCell).join(','))
  ].join('\r\n');

  const blob = new Blob([`\uFEFF${csvContent}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

export default function RekapKategoriKeuanganView() {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState({
    summary: {
      totalPemasukan: 0,
      jumlahKategori: 0,
      totalSantriUnik: 0,
      totalTransaksi: 0,
      totalItemPembayaran: 0
    },
    rekapKategori: [],
    availableKategoriAlokasi: [],
    komponenList: []
  });

  // Filters
  const [tanggalDari, setTanggalDari] = useState('');
  const [tanggalSampai, setTanggalSampai] = useState('');
  const [bulan, setBulan] = useState('Semua');
  const [tahun, setTahun] = useState('2026');
  const [jenisPembayaran, setJenisPembayaran] = useState('Semua');
  const [kategoriAlokasi, setKategoriAlokasi] = useState('Semua');
  const [search, setSearch] = useState('');

  // Dedicated Detail Modal
  const [detailCategory, setDetailCategory] = useState(null);
  const [detailSearch, setDetailSearch] = useState('');

  // Modal Pengaturan Alokasi Sub-Komponen
  const [isAlokasiModalOpen, setIsAlokasiModalOpen] = useState(false);
  const [selectedKompId, setSelectedKompId] = useState('');
  const [alokasiItems, setAlokasiItems] = useState([]);
  const [savingAlokasi, setSavingAlokasi] = useState(false);

  const fetchRekap = async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (tanggalDari) params.append('tanggal_dari', tanggalDari);
      if (tanggalSampai) params.append('tanggal_sampai', tanggalSampai);
      if (bulan && bulan !== 'Semua') params.append('bulan', bulan);
      if (tahun && tahun !== 'Semua') params.append('tahun', tahun);
      if (jenisPembayaran && jenisPembayaran !== 'Semua') params.append('jenis_pembayaran', jenisPembayaran);
      if (kategoriAlokasi && kategoriAlokasi !== 'Semua') params.append('kategori_alokasi', kategoriAlokasi);
      if (search.trim()) params.append('search', search.trim());

      const res = await axios.get(`/api/keuangan/admin/rekap-kategori?${params.toString()}`);
      if (res.data?.success && res.data.data) {
        setData(res.data.data);
      }
    } catch (err) {
      showError('Gagal Memuat Rekap Kategori', err.response?.data?.message || err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRekap();
  }, [tanggalDari, tanggalSampai, bulan, tahun, jenisPembayaran, kategoriAlokasi]);

  const handleOpenDetailModal = (cat) => {
    setDetailSearch('');
    setDetailCategory(cat);
  };

  const handleExportRekapCsv = () => {
    const categories = data.rekapKategori || [];
    if (categories.length === 0) return;
    const totalAll = data.summary?.totalPemasukan || 0;
    const headers = [
      'No',
      'Kategori / Komponen',
      'Tipe Alokasi',
      'Proporsi (%)',
      'Santri Pembayar',
      'Jumlah Pembayaran',
      'Total Pemasukan (Rp)'
    ];
    const rows = categories.map((cat, idx) => [
      idx + 1,
      cat.nama_kategori,
      cat.is_sub_alokasi ? 'Sub-Alokasi' : 'Komponen Utama',
      formatPct(cat.total_nominal, totalAll),
      cat.jumlah_santri,
      cat.jumlah_pembayaran,
      Math.round(parseFloat(cat.total_nominal || 0))
    ]);
    rows.push([
      '',
      'TOTAL KESELURUHAN',
      '',
      '100%',
      data.summary?.totalSantriUnik || 0,
      data.summary?.totalItemPembayaran || 0,
      Math.round(parseFloat(totalAll))
    ]);
    exportCsv('rekap-kategori-keuangan.csv', headers, rows);
    toastSuccess('Export Berhasil', 'File rekap-kategori-keuangan.csv berhasil diunduh.');
  };

  const handleExportDetailCsv = (cat, filteredRows) => {
    if (!cat || !filteredRows || filteredRows.length === 0) return;
    const headers = [
      'No',
      'Nama Santri',
      'NIS',
      'Sekolah',
      'Asrama',
      'Judul Tagihan',
      'Periode',
      'Nomor Transaksi',
      'Metode Pembayaran',
      'Tanggal Bayar',
      'Nominal Alokasi (Rp)'
    ];
    const rows = filteredRows.map((r, idx) => [
      idx + 1,
      r.nama_santri,
      r.nis || '-',
      r.nama_sekolah || '-',
      r.nama_asrama || '-',
      r.judul_tagihan || '-',
      r.periode_bulan || '-',
      r.nomor_transaksi || '-',
      r.metode_pembayaran || '-',
      formatTgl(r.tanggal_bayar),
      Math.round(parseFloat(r.nominal_alokasi || 0))
    ]);
    const safeName = String(cat.nama_kategori || 'rincian')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    exportCsv(`rincian-${safeName || 'kategori'}.csv`, headers, rows);
    toastSuccess('Export Berhasil', `Rincian ${cat.nama_kategori} berhasil diunduh.`);
  };

  const handleOpenAlokasiModal = (kompId = '') => {
    const list = data.komponenList || [];
    const target = kompId
      ? list.find((k) => String(k.id) === String(kompId))
      : list.find((k) => k.kategori === 'Bulanan') || list[0];

    if (!target) {
      showError('Komponen Kosong', 'Belum ada master komponen biaya aktif.');
      return;
    }

    setSelectedKompId(String(target.id));
    setAlokasiItems(
      target.alokasi && target.alokasi.length > 0
        ? target.alokasi.map((a) => ({
            nama_kategori: a.nama_kategori,
            nominal_alokasi: String(parseFloat(a.nominal_alokasi || 0)),
            keterangan: a.keterangan || ''
          }))
        : [{ nama_kategori: 'ATK', nominal_alokasi: '5000', keterangan: 'Alokasi ATK santri' }]
    );
    setIsAlokasiModalOpen(true);
  };

  const handleSelectKomponenInModal = (newKompId) => {
    setSelectedKompId(newKompId);
    const target = (data.komponenList || []).find((k) => String(k.id) === String(newKompId));
    if (target && target.alokasi && target.alokasi.length > 0) {
      setAlokasiItems(
        target.alokasi.map((a) => ({
          nama_kategori: a.nama_kategori,
          nominal_alokasi: String(parseFloat(a.nominal_alokasi || 0)),
          keterangan: a.keterangan || ''
        }))
      );
    } else {
      setAlokasiItems([{ nama_kategori: '', nominal_alokasi: '', keterangan: '' }]);
    }
  };

  const handleSaveAlokasi = async (e) => {
    e.preventDefault();
    if (!selectedKompId) return;
    try {
      setSavingAlokasi(true);
      const validItems = alokasiItems
        .filter((it) => it.nama_kategori.trim() !== '' && parseFloat(it.nominal_alokasi) > 0)
        .map((it) => ({
          nama_kategori: it.nama_kategori.trim(),
          nominal_alokasi: parseFloat(it.nominal_alokasi),
          keterangan: it.keterangan.trim()
        }));

      const res = await axios.post('/api/keuangan/admin/komponen-alokasi', {
        komponen_id: parseInt(selectedKompId, 10),
        items: validItems
      });

      if (res.data?.success) {
        toastSuccess('Alokasi Tersimpan', 'Rincian alokasi sub-kategori komponen berhasil diperbarui.');
        setIsAlokasiModalOpen(false);
        fetchRekap();
      } else {
        showError('Gagal', res.data?.message || 'Gagal menyimpan alokasi');
      }
    } catch (err) {
      showError('Gagal Menyimpan Alokasi', err.response?.data?.message || err.message);
    } finally {
      setSavingAlokasi(false);
    }
  };

  const selectedKompObj = (data.komponenList || []).find((k) => String(k.id) === String(selectedKompId));
  const totalAlokasiModal = alokasiItems.reduce((acc, it) => acc + (parseFloat(it.nominal_alokasi) || 0), 0);

  const rekapKategori = data.rekapKategori || [];
  const totalPemasukan = parseFloat(data.summary?.totalPemasukan || 0);
  const hasActiveFilters = Boolean(
    tanggalDari ||
      tanggalSampai ||
      bulan !== 'Semua' ||
      tahun !== '2026' ||
      jenisPembayaran !== 'Semua' ||
      kategoriAlokasi !== 'Semua' ||
      search
  );

  // Filtered rows inside Detail Modal
  const rawDetailRincian = detailCategory?.rincian || [];
  const queryDetail = detailSearch.trim().toLowerCase();
  const filteredDetailRincian = queryDetail
    ? rawDetailRincian.filter((r) =>
        [
          r.nama_santri,
          r.nis,
          r.nama_sekolah,
          r.nama_asrama,
          r.judul_tagihan,
          r.periode_bulan,
          r.nomor_transaksi,
          r.metode_pembayaran
        ]
          .filter(Boolean)
          .some((field) => String(field).toLowerCase().includes(queryDetail))
      )
    : rawDetailRincian;

  const filteredDetailSubtotal = filteredDetailRincian.reduce(
    (sum, r) => sum + (parseFloat(r.nominal_alokasi) || 0),
    0
  );

  return (
    <div>
      {/* 1. TOP 4 COLORED STATS CARDS */}
      <div className="top-stats-grid">
        <div className="stat-card-colored stat-card-green">
          <div>
            <div className="stat-colored-title">TOTAL PEMASUKAN TERAKUMULASI</div>
            <div className="stat-colored-number" style={{ fontSize: '1.15rem' }}>
              {formatRp(totalPemasukan)}
            </div>
            <div style={{ fontSize: '0.68rem', opacity: 0.88, marginTop: '3px' }}>
              {data.summary.totalItemPembayaran || 0} item alokasi
            </div>
          </div>
          <div className="stat-colored-icon-box">
            <DollarSign size={22} />
          </div>
        </div>

        <div className="stat-card-colored stat-card-blue">
          <div>
            <div className="stat-colored-title">KATEGORI / KOMPONEN</div>
            <div className="stat-colored-number">{data.summary.jumlahKategori} Kategori</div>
            <div style={{ fontSize: '0.68rem', opacity: 0.88, marginTop: '3px' }}>
              Komponen &amp; sub-alokasi
            </div>
          </div>
          <div className="stat-colored-icon-box">
            <Layers size={22} />
          </div>
        </div>

        <div className="stat-card-colored stat-card-purple">
          <div>
            <div className="stat-colored-title">SANTRI PEMBAYAR UNIK</div>
            <div className="stat-colored-number">{data.summary.totalSantriUnik} Santri</div>
            <div style={{ fontSize: '0.68rem', opacity: 0.88, marginTop: '3px' }}>
              Pembayar pada filter aktif
            </div>
          </div>
          <div className="stat-colored-icon-box">
            <Users size={22} />
          </div>
        </div>

        <div className="stat-card-colored stat-card-amber">
          <div>
            <div className="stat-colored-title">TRANSAKSI SAH</div>
            <div className="stat-colored-number">{data.summary.totalTransaksi} Trx</div>
            <div style={{ fontSize: '0.68rem', opacity: 0.88, marginTop: '3px' }}>
              Pembayaran berstatus sah
            </div>
          </div>
          <div className="stat-colored-icon-box">
            <CheckCircle2 size={22} />
          </div>
        </div>
      </div>

      {/* 2. TITLE STRIP */}
      <div className="page-title-strip">
        <div className="page-title-left">
          <PieChart size={22} className="page-title-icon" style={{ color: '#059669' }} />
          <div>
            <h2>Rekapitulasi Pemasukan Berdasarkan Kategori</h2>
            <p>Akumulasi otomatis pemasukan per kategori/sub-komponen (mis. ATK, Makan, Adm) lengkap rincian santri pembayar</p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-outline"
            onClick={handleExportRekapCsv}
            disabled={rekapKategori.length === 0}
            style={{
              background: '#ecfdf5',
              color: '#047857',
              borderColor: '#a7f3d0',
              fontWeight: 700,
              opacity: rekapKategori.length === 0 ? 0.5 : 1
            }}
          >
            <Download size={14} /> Export Excel
          </button>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => handleOpenAlokasiModal()}
            style={{ background: '#eff6ff', color: '#1d4ed8', borderColor: '#bfdbfe', fontWeight: 700 }}
          >
            <Settings size={14} /> Atur Alokasi Sub-Komponen
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={fetchRekap}
            disabled={loading}
          >
            <RotateCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>
      </div>

      {/* 3. CLEAN 2-ROW FILTER CARD */}
      <div
        style={{
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: '14px',
          padding: '12px 14px',
          marginBottom: '14px',
          boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px'
        }}
      >
        {/* Row 1: Search + Period Filters */}
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <div
            style={{
              flex: '1 1 240px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              background: '#f8fafc',
              border: '1px solid #cbd5e1',
              borderRadius: '9px',
              padding: '6px 10px'
            }}
          >
            <Search size={15} color="#94a3b8" />
            <input
              type="text"
              placeholder="Cari nama santri, NIS, nomor transaksi..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') fetchRekap();
              }}
              style={{
                border: 'none',
                outline: 'none',
                background: 'transparent',
                fontSize: '0.8rem',
                color: '#0f172a',
                width: '100%'
              }}
            />
            {search && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setTimeout(fetchRekap, 50);
                }}
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#94a3b8', display: 'flex' }}
              >
                <X size={14} />
              </button>
            )}
          </div>

          <select className="filter-select" value={bulan} onChange={(e) => setBulan(e.target.value)}>
            {BULAN_OPTIONS.map((b) => (
              <option key={b.value} value={b.value}>
                {b.label}
              </option>
            ))}
          </select>

          <select className="filter-select" value={tahun} onChange={(e) => setTahun(e.target.value)}>
            {TAHUN_OPTIONS.map((t) => (
              <option key={t} value={t}>
                {t === 'Semua' ? 'Semua Tahun' : `Tahun ${t}`}
              </option>
            ))}
          </select>

          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              background: '#f8fafc',
              border: '1px solid #cbd5e1',
              borderRadius: '9px',
              padding: '3px 8px'
            }}
          >
            <span style={{ fontSize: '0.73rem', fontWeight: 700, color: '#64748b' }}>Tgl:</span>
            <input
              type="date"
              value={tanggalDari}
              onChange={(e) => setTanggalDari(e.target.value)}
              title="Tanggal Bayar Dari"
              style={{ border: 'none', background: 'transparent', fontSize: '0.76rem', color: '#334155', outline: 'none' }}
            />
            <span style={{ fontSize: '0.72rem', color: '#94a3b8' }}>s/d</span>
            <input
              type="date"
              value={tanggalSampai}
              onChange={(e) => setTanggalSampai(e.target.value)}
              title="Tanggal Bayar Sampai"
              style={{ border: 'none', background: 'transparent', fontSize: '0.76rem', color: '#334155', outline: 'none' }}
            />
          </div>
        </div>

        {/* Row 2: Component/Allocation Filters + Reset */}
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '0.74rem', fontWeight: 700, color: '#64748b' }}>
              <Filter size={13} />
              <span>Filter:</span>
            </div>

            <select className="filter-select" value={jenisPembayaran} onChange={(e) => setJenisPembayaran(e.target.value)}>
              <option value="Semua">Semua Jenis Pembayaran</option>
              <option value="Bulanan">Tagihan Bulanan</option>
              <option value="Biaya Masuk">Biaya Awal Masuk</option>
              <option value="Lainnya">Lainnya</option>
              {(data.komponenList || []).map((k) => (
                <option key={k.id} value={`KOMP:${k.id}`}>
                  Pos: {k.nama_komponen}
                </option>
              ))}
            </select>

            <select className="filter-select" value={kategoriAlokasi} onChange={(e) => setKategoriAlokasi(e.target.value)}>
              <option value="Semua">Semua Kategori / Alokasi</option>
              {(data.availableKategoriAlokasi || []).map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                setTanggalDari('');
                setTanggalSampai('');
                setBulan('Semua');
                setTahun('2026');
                setJenisPembayaran('Semua');
                setKategoriAlokasi('Semua');
                setSearch('');
              }}
              style={{
                fontSize: '0.72rem',
                padding: '5px 10px',
                background: '#fef2f2',
                color: '#dc2626',
                borderColor: '#fecaca',
                fontWeight: 700
              }}
            >
              <X size={13} /> Reset Filter
            </button>
          )}
        </div>
      </div>

      {/* 4. VISUAL PROPORSI PEMASUKAN CARD */}
      {!loading && rekapKategori.length > 0 && (
        <div
          style={{
            background: '#ffffff',
            borderRadius: '14px',
            border: '1px solid #e2e8f0',
            padding: '16px 18px',
            marginBottom: '14px',
            boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <div>
              <div style={{ fontSize: '0.86rem', fontWeight: 800, color: '#0f172a' }}>
                Distribusi &amp; Proporsi Pemasukan
              </div>
              <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                Klik kategori untuk lihat rincian santri pembayar
              </div>
            </div>
            <div style={{ fontSize: '0.8rem', fontWeight: 800, color: '#047857', background: '#ecfdf5', border: '1px solid #a7f3d0', padding: '4px 10px', borderRadius: '8px' }}>
              Total: {formatRp(totalPemasukan)}
            </div>
          </div>

          {/* Stacked Horizontal Progress Bar */}
          <div
            style={{
              height: '16px',
              borderRadius: '999px',
              background: '#f1f5f9',
              overflow: 'hidden',
              display: 'flex',
              gap: '2px',
              margin: '12px 0 14px'
            }}
          >
            {rekapKategori.map((cat, idx) => {
              const pct = calcPct(cat.total_nominal, totalPemasukan);
              const color = CATEGORY_COLORS[idx % CATEGORY_COLORS.length];
              return (
                <div
                  key={cat.nama_kategori}
                  onClick={() => handleOpenDetailModal(cat)}
                  title={`${cat.nama_kategori}: ${formatRp(cat.total_nominal)} (${formatPct(cat.total_nominal, totalPemasukan)})`}
                  style={{
                    width: `${pct}%`,
                    minWidth: pct > 0 ? '4px' : '0',
                    background: color,
                    cursor: 'pointer',
                    transition: 'opacity 0.15s'
                  }}
                />
              );
            })}
          </div>

          {/* Interactive Legend Chips */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
              gap: '8px'
            }}
          >
            {rekapKategori.map((cat, idx) => {
              const color = CATEGORY_COLORS[idx % CATEGORY_COLORS.length];
              const pctLabel = formatPct(cat.total_nominal, totalPemasukan);
              return (
                <button
                  key={cat.nama_kategori}
                  type="button"
                  onClick={() => handleOpenDetailModal(cat)}
                  style={{
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderRadius: '10px',
                    padding: '8px 12px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    cursor: 'pointer',
                    textAlign: 'left'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                    <span
                      style={{
                        width: '10px',
                        height: '10px',
                        borderRadius: '50%',
                        background: color,
                        flexShrink: 0
                      }}
                    />
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: '0.76rem',
                          fontWeight: 700,
                          color: '#0f172a',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis'
                        }}
                      >
                        {cat.nama_kategori}
                      </div>
                      <div style={{ fontSize: '0.71rem', color: '#475569', fontWeight: 600 }}>
                        {formatRp(cat.total_nominal)}
                      </div>
                    </div>
                  </div>
                  <span
                    style={{
                      fontSize: '0.71rem',
                      fontWeight: 800,
                      color: '#ffffff',
                      background: color,
                      padding: '2px 7px',
                      borderRadius: '999px',
                      flexShrink: 0
                    }}
                  >
                    {pctLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 5. UPGRADED MAIN DATA TABLE */}
      <div className="table-container-card">
        {loading ? (
          <div style={{ padding: '40px', textAlign: 'center', color: '#64748b' }}>
            <RotateCw size={26} className="animate-spin" style={{ margin: '0 auto 8px' }} />
            <div>Menghitung akumulasi pemasukan per kategori...</div>
          </div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th className="td-center" style={{ width: '48px' }}>NO</th>
                <th>KATEGORI / KOMPONEN KEUANGAN</th>
                <th className="td-center" style={{ width: '150px' }}>TIPE ALOKASI</th>
                <th style={{ width: '175px' }}>PROPORSI</th>
                <th className="td-center" style={{ width: '115px' }}>SANTRI</th>
                <th style={{ width: '175px', textAlign: 'right' }}>TOTAL PEMASUKAN</th>
                <th className="td-center" style={{ width: '140px' }}>AKSI</th>
              </tr>
            </thead>
            <tbody>
              {rekapKategori.length === 0 ? (
                <tr>
                  <td colSpan="7" style={{ padding: '40px 20px', textAlign: 'center', color: '#64748b' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
                      <PieChart size={32} color="#94a3b8" />
                      <span style={{ fontWeight: 600 }}>Belum ada data pemasukan sah pada filter periode/kategori ini.</span>
                      <span style={{ fontSize: '0.74rem', color: '#94a3b8' }}>
                        Tip: Atur pecahan sub-komponen (mis. ATK Rp5.000) di tombol &quot;Atur Alokasi Sub-Komponen&quot; agar otomatis terakumulasi.
                      </span>
                    </div>
                  </td>
                </tr>
              ) : (
                rekapKategori.map((cat, idx) => {
                  const color = CATEGORY_COLORS[idx % CATEGORY_COLORS.length];
                  const pct = calcPct(cat.total_nominal, totalPemasukan);
                  const pctLabel = formatPct(cat.total_nominal, totalPemasukan);
                  return (
                    <tr
                      key={cat.nama_kategori}
                      onClick={() => handleOpenDetailModal(cat)}
                      style={{
                        backgroundColor: '#ffffff',
                        borderBottom: '1px solid #f1f5f9',
                        cursor: 'pointer'
                      }}
                    >
                      <td className="td-center" style={{ fontWeight: 600, color: '#64748b' }}>
                        {idx + 1}
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <span
                            style={{
                              width: '10px',
                              height: '10px',
                              borderRadius: '50%',
                              background: color,
                              flexShrink: 0
                            }}
                          />
                          <div>
                            <div style={{ fontWeight: 800, color: '#0f172a', fontSize: '0.86rem' }}>
                              {cat.nama_kategori}
                            </div>
                            <div style={{ fontSize: '0.71rem', color: '#64748b', marginTop: '1px' }}>
                              {cat.jumlah_pembayaran}x pembayaran
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="td-center">
                        <span
                          style={{
                            display: 'inline-flex',
                            padding: '3px 9px',
                            borderRadius: '999px',
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            whiteSpace: 'nowrap',
                            backgroundColor: cat.is_sub_alokasi ? '#eff6ff' : '#ecfdf5',
                            color: cat.is_sub_alokasi ? '#1d4ed8' : '#047857',
                            border: cat.is_sub_alokasi ? '1px solid #bfdbfe' : '1px solid #a7f3d0'
                          }}
                        >
                          {cat.is_sub_alokasi ? 'Sub-Alokasi' : 'Komponen Utama'}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <div
                            style={{
                              flex: 1,
                              height: '7px',
                              borderRadius: '999px',
                              background: '#f1f5f9',
                              overflow: 'hidden'
                            }}
                          >
                            <div
                              style={{
                                width: `${pct}%`,
                                height: '100%',
                                background: color,
                                borderRadius: '999px'
                              }}
                            />
                          </div>
                          <span
                            style={{
                              minWidth: '46px',
                              textAlign: 'right',
                              fontSize: '0.74rem',
                              fontWeight: 800,
                              color: '#334155'
                            }}
                          >
                            {pctLabel}
                          </span>
                        </div>
                      </td>
                      <td className="td-center">
                        <span
                          style={{
                            display: 'inline-block',
                            padding: '3px 9px',
                            borderRadius: '8px',
                            background: '#f8fafc',
                            border: '1px solid #e2e8f0',
                            fontSize: '0.74rem',
                            fontWeight: 700,
                            color: '#334155',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          {cat.jumlah_santri} Santri
                        </span>
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 900, color: '#047857', fontSize: '0.92rem', whiteSpace: 'nowrap' }}>
                        {formatRp(cat.total_nominal)}
                      </td>
                      <td className="td-center">
                        <button
                          type="button"
                          className="btn btn-outline"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenDetailModal(cat);
                          }}
                          style={{
                            fontSize: '0.72rem',
                            padding: '5px 10px',
                            whiteSpace: 'nowrap',
                            background: '#f0fdf4',
                            color: '#047857',
                            borderColor: '#a7f3d0',
                            fontWeight: 700
                          }}
                        >
                          <Eye size={13} />
                          <span>Lihat Rincian</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {rekapKategori.length > 0 && (
              <tfoot>
                <tr style={{ background: '#f8fafc', borderTop: '2px solid #cbd5e1' }}>
                  <td colSpan="3" style={{ padding: '12px 14px', fontWeight: 900, color: '#0f172a', fontSize: '0.84rem' }}>
                    TOTAL KESELURUHAN
                  </td>
                  <td style={{ padding: '12px 14px', textAlign: 'right', fontWeight: 800, color: '#334155', fontSize: '0.78rem' }}>
                    100%
                  </td>
                  <td className="td-center" style={{ padding: '12px 14px', fontWeight: 800, color: '#334155', fontSize: '0.78rem', whiteSpace: 'nowrap' }}>
                    {data.summary.totalSantriUnik} Santri
                  </td>
                  <td style={{ padding: '12px 14px', textAlign: 'right', fontWeight: 900, color: '#047857', fontSize: '0.98rem', whiteSpace: 'nowrap' }}>
                    {formatRp(totalPemasukan)}
                  </td>
                  <td className="td-center" style={{ padding: '12px 14px', fontWeight: 700, color: '#64748b', fontSize: '0.74rem', whiteSpace: 'nowrap' }}>
                    {data.summary.totalItemPembayaran || 0} Item
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        )}
      </div>

      {/* 6. DEDICATED MODERN MODAL: RINCIAN SUMBER PEMASUKAN */}
      {detailCategory && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 99999,
            background: 'rgba(15, 23, 42, 0.72)',
            backdropFilter: 'blur(5px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px'
          }}
          onClick={() => setDetailCategory(null)}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '18px',
              maxWidth: '900px',
              width: '100%',
              maxHeight: '88vh',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 25px 50px -12px rgba(15, 23, 42, 0.45)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Dark Slate Gradient Header */}
            <div
              style={{
                padding: '16px 20px',
                background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
                color: '#ffffff',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '12px'
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <FileText size={17} color="#34d399" />
                  <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#ffffff' }}>
                    Rincian Sumber Pemasukan: {detailCategory.nama_kategori}
                  </h3>
                  <span
                    style={{
                      fontSize: '0.68rem',
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: '999px',
                      background: detailCategory.is_sub_alokasi ? 'rgba(59,130,246,0.22)' : 'rgba(16,185,129,0.22)',
                      color: detailCategory.is_sub_alokasi ? '#93c5fd' : '#6ee7b7',
                      border: detailCategory.is_sub_alokasi ? '1px solid rgba(147,197,253,0.4)' : '1px solid rgba(110,231,183,0.4)'
                    }}
                  >
                    {detailCategory.is_sub_alokasi ? 'Sub-Alokasi' : 'Komponen Utama'}
                  </span>
                </div>
                <p style={{ margin: '3px 0 0', fontSize: '0.73rem', color: '#94a3b8' }}>
                  Daftar pembayaran sah dari santri yang terakumulasi ke kategori ini
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailCategory(null)}
                style={{
                  background: 'rgba(255,255,255,0.14)',
                  border: 'none',
                  color: '#ffffff',
                  width: '32px',
                  height: '32px',
                  borderRadius: '50%',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}
              >
                <X size={16} />
              </button>
            </div>

            {/* Summary & Toolbar Strip */}
            <div
              style={{
                padding: '12px 20px',
                background: '#f8fafc',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '10px'
              }}
            >
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '9px', padding: '5px 10px' }}>
                  <div style={{ fontSize: '0.64rem', fontWeight: 700, color: '#047857' }}>TOTAL PEMASUKAN</div>
                  <div style={{ fontSize: '0.84rem', fontWeight: 900, color: '#065f46' }}>{formatRp(detailCategory.total_nominal)}</div>
                </div>
                <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '9px', padding: '5px 10px' }}>
                  <div style={{ fontSize: '0.64rem', fontWeight: 700, color: '#1d4ed8' }}>SANTRI PEMBAYAR</div>
                  <div style={{ fontSize: '0.84rem', fontWeight: 900, color: '#1e3a8a' }}>{detailCategory.jumlah_santri} Santri</div>
                </div>
                <div style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '9px', padding: '5px 10px' }}>
                  <div style={{ fontSize: '0.64rem', fontWeight: 700, color: '#475569' }}>PEMBAYARAN</div>
                  <div style={{ fontSize: '0.84rem', fontWeight: 900, color: '#0f172a' }}>{detailCategory.jumlah_pembayaran}x</div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flex: '1 1 260px', justifyContent: 'flex-end' }}>
                <div
                  style={{
                    flex: '1 1 180px',
                    maxWidth: '280px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    background: '#ffffff',
                    border: '1px solid #cbd5e1',
                    borderRadius: '8px',
                    padding: '5px 9px'
                  }}
                >
                  <Search size={14} color="#94a3b8" />
                  <input
                    type="text"
                    placeholder="Cari santri, NIS, no. transaksi..."
                    value={detailSearch}
                    onChange={(e) => setDetailSearch(e.target.value)}
                    style={{
                      border: 'none',
                      outline: 'none',
                      background: 'transparent',
                      fontSize: '0.76rem',
                      color: '#0f172a',
                      width: '100%'
                    }}
                  />
                  {detailSearch && (
                    <button
                      type="button"
                      onClick={() => setDetailSearch('')}
                      style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#94a3b8', display: 'flex' }}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => handleExportDetailCsv(detailCategory, filteredDetailRincian)}
                  disabled={filteredDetailRincian.length === 0}
                  style={{
                    fontSize: '0.73rem',
                    padding: '6px 10px',
                    background: '#ecfdf5',
                    color: '#047857',
                    borderColor: '#a7f3d0',
                    fontWeight: 700,
                    whiteSpace: 'nowrap'
                  }}
                >
                  <Download size={13} /> Export CSV
                </button>
              </div>
            </div>

            {/* Scrollable Table Body */}
            <div style={{ padding: '14px 20px', overflowY: 'auto', flex: 1 }}>
              <div style={{ overflowX: 'auto', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                <table className="data-table" style={{ margin: 0 }}>
                  <thead>
                    <tr>
                      <th className="td-center" style={{ width: '44px' }}>NO</th>
                      <th>SANTRI</th>
                      <th>TAGIHAN &amp; TRANSAKSI</th>
                      <th className="td-center" style={{ width: '115px' }}>METODE</th>
                      <th className="td-center" style={{ width: '115px' }}>TANGGAL</th>
                      <th style={{ width: '150px', textAlign: 'right' }}>NOMINAL ALOKASI</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredDetailRincian.length === 0 ? (
                      <tr>
                        <td colSpan="6" style={{ padding: '28px', textAlign: 'center', color: '#64748b', fontSize: '0.8rem' }}>
                          Tidak ada rincian santri yang cocok dengan pencarian &quot;{detailSearch}&quot;.
                        </td>
                      </tr>
                    ) : (
                      filteredDetailRincian.map((r, rIdx) => {
                        const metodeText = String(r.metode_pembayaran || '-');
                        const isTransfer = /transfer|online|midtrans|bank|qris|va/i.test(metodeText);
                        return (
                          <tr key={`${r.detail_id}-${rIdx}`}>
                            <td className="td-center" style={{ color: '#64748b', fontWeight: 600 }}>
                              {rIdx + 1}
                            </td>
                            <td>
                              <div style={{ fontWeight: 800, color: '#0f172a', fontSize: '0.82rem' }}>
                                {r.nama_santri}
                              </div>
                              <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '2px' }}>
                                NIS: {r.nis || '-'}
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', marginTop: '3px' }}>
                                <span style={{ fontSize: '0.71rem', color: '#475569', fontWeight: 600 }}>
                                  {r.nama_sekolah || '-'}
                                </span>
                                {r.nama_asrama && r.nama_asrama !== '-' && (
                                  <span
                                    style={{
                                      fontSize: '0.67rem',
                                      fontWeight: 700,
                                      padding: '1px 6px',
                                      borderRadius: '5px',
                                      background: '#f1f5f9',
                                      color: '#475569',
                                      border: '1px solid #e2e8f0'
                                    }}
                                  >
                                    {r.nama_asrama}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td>
                              <div style={{ fontWeight: 700, color: '#1e293b', fontSize: '0.79rem' }}>
                                {r.judul_tagihan}
                              </div>
                              <div style={{ fontSize: '0.71rem', color: '#475569', marginTop: '2px' }}>
                                Periode: {r.periode_bulan}
                              </div>
                              <div style={{ fontFamily: 'monospace', fontSize: '0.7rem', color: '#64748b', marginTop: '2px' }}>
                                {r.nomor_transaksi}
                              </div>
                            </td>
                            <td className="td-center">
                              <span
                                style={{
                                  display: 'inline-block',
                                  fontSize: '0.7rem',
                                  fontWeight: 700,
                                  padding: '3px 9px',
                                  borderRadius: '999px',
                                  whiteSpace: 'nowrap',
                                  background: isTransfer ? '#ecfdf5' : '#eff6ff',
                                  color: isTransfer ? '#047857' : '#1d4ed8',
                                  border: isTransfer ? '1px solid #a7f3d0' : '1px solid #bfdbfe'
                                }}
                              >
                                {metodeText}
                              </span>
                            </td>
                            <td className="td-center" style={{ fontSize: '0.75rem', color: '#475569', fontWeight: 600, whiteSpace: 'nowrap' }}>
                              {formatTgl(r.tanggal_bayar)}
                            </td>
                            <td style={{ textAlign: 'right', fontWeight: 800, color: '#059669', whiteSpace: 'nowrap', fontSize: '0.84rem' }}>
                              {formatRp(r.nominal_alokasi)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Modal Footer */}
            <div
              style={{
                padding: '12px 20px',
                background: '#f8fafc',
                borderTop: '1px solid #e2e8f0',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '10px'
              }}
            >
              <div style={{ fontSize: '0.76rem', color: '#475569', fontWeight: 600 }}>
                Menampilkan <strong>{filteredDetailRincian.length}</strong> dari <strong>{rawDetailRincian.length}</strong> item &mdash; Subtotal:{' '}
                <strong style={{ color: '#047857' }}>{formatRp(filteredDetailSubtotal)}</strong>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setDetailCategory(null)}
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 7. MODAL PENGATURAN ALOKASI SUB-KOMPONEN (MIS. ATK Rp5.000 DI DALAM BIAYA BULANAN) */}
      {isAlokasiModalOpen && (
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
          onClick={() => setIsAlokasiModalOpen(false)}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '20px',
              maxWidth: '600px',
              width: '100%',
              maxHeight: '90vh',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 25px 50px -12px rgba(15, 23, 42, 0.45)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div style={{ padding: '18px 22px', background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)', color: '#ffffff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#ffffff' }}>
                  Atur Alokasi Sub-Komponen Keuangan
                </h3>
                <p style={{ margin: '3px 0 0', fontSize: '0.73rem', color: '#94a3b8' }}>
                  Pecah 1 komponen pembayaran menjadi beberapa pos alokasi (contoh: ATK Rp5.000, Makan Rp300.000)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAlokasiModalOpen(false)}
                style={{ background: 'rgba(255,255,255,0.15)', border: 'none', color: '#fff', width: '30px', height: '30px', borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveAlokasi} style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
              <div style={{ padding: '20px 22px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '14px', background: '#ffffff' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#1e293b', marginBottom: '6px' }}>
                    Pilih Jenis / Komponen Pembayaran Induk
                  </label>
                  <select
                    value={selectedKompId}
                    onChange={(e) => handleSelectKomponenInModal(e.target.value)}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', border: '1.5px solid #cbd5e1', fontSize: '0.82rem', background: '#fff' }}
                  >
                    {(data.komponenList || []).map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.nama_komponen} ({k.kategori}) &mdash; Default {formatRp(k.nominal_default)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <label style={{ fontSize: '0.78rem', fontWeight: 800, color: '#1e293b' }}>
                      Daftar Rincian Alokasi Kategori
                    </label>
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() => setAlokasiItems([...alokasiItems, { nama_kategori: '', nominal_alokasi: '', keterangan: '' }])}
                      style={{ fontSize: '0.72rem', padding: '4px 10px' }}
                    >
                      <Plus size={13} /> Tambah Baris
                    </button>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {alokasiItems.map((it, idx) => (
                      <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr auto', gap: '8px', alignItems: 'center' }}>
                        <input
                          type="text"
                          placeholder="Nama Kategori (mis. ATK)"
                          value={it.nama_kategori}
                          onChange={(e) => {
                            const next = [...alokasiItems];
                            next[idx].nama_kategori = e.target.value;
                            setAlokasiItems(next);
                          }}
                          style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
                        />
                        <input
                          type="number"
                          min="0"
                          placeholder="Nominal (Rp)"
                          value={it.nominal_alokasi}
                          onChange={(e) => {
                            const next = [...alokasiItems];
                            next[idx].nominal_alokasi = e.target.value;
                            setAlokasiItems(next);
                          }}
                          style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
                        />
                        <button
                          type="button"
                          onClick={() => setAlokasiItems(alokasiItems.filter((_, i) => i !== idx))}
                          style={{ background: '#fee2e2', color: '#dc2626', border: 'none', borderRadius: '8px', width: '32px', height: '32px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                          title="Hapus baris"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Ringkasan Alokasi */}
                {selectedKompObj && (
                  <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '12px 14px', fontSize: '0.76rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                      <span style={{ color: '#64748b' }}>Nominal Default Komponen:</span>
                      <strong>{formatRp(selectedKompObj.nominal_default)}</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                      <span style={{ color: '#64748b' }}>Total Sub-Alokasi Diatur:</span>
                      <strong style={{ color: '#0284c7' }}>{formatRp(totalAlokasiModal)}</strong>
                    </div>
                    <div style={{ fontSize: '0.7rem', color: '#64748b', marginTop: '4px' }}>
                      * Jika total sub-alokasi lebih kecil dari nominal tagihan, selisihnya otomatis masuk ke pos pokok komponen.
                    </div>
                  </div>
                )}
              </div>

              <div style={{ padding: '14px 22px', background: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button type="button" className="btn btn-outline" onClick={() => setIsAlokasiModalOpen(false)} disabled={savingAlokasi}>
                  Batal
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingAlokasi}>
                  <Save size={14} /> {savingAlokasi ? 'Menyimpan...' : 'Simpan Alokasi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
