import React, { useState, useEffect } from 'react';
import axios from 'axios';
import {
  PieChart,
  Layers,
  Users,
  CheckCircle2,
  Search,
  RotateCw,
  Calendar,
  Filter,
  Settings,
  Plus,
  Trash2,
  Save,
  X,
  Eye,
  ChevronDown,
  ChevronUp,
  DollarSign,
  FileText
} from 'lucide-react';
import { toastSuccess, showError } from '../../utils/alert.util';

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

  // Drill-down expanded category
  const [expandedCat, setExpandedCat] = useState(null);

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
        // Jika filter kategori spesifik dipilih, otomatis buka rincian santri
        if (kategoriAlokasi !== 'Semua' && res.data.data.rekapKategori?.length === 1) {
          setExpandedCat(res.data.data.rekapKategori[0].nama_kategori);
        }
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

  const handleOpenAlokasiModal = (kompId = '') => {
    const list = data.komponenList || [];
    const target = kompId
      ? list.find(k => String(k.id) === String(kompId))
      : list.find(k => k.kategori === 'Bulanan') || list[0];

    if (!target) {
      showError('Komponen Kosong', 'Belum ada master komponen biaya aktif.');
      return;
    }

    setSelectedKompId(String(target.id));
    setAlokasiItems(
      (target.alokasi && target.alokasi.length > 0)
        ? target.alokasi.map(a => ({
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
    const target = (data.komponenList || []).find(k => String(k.id) === String(newKompId));
    if (target && target.alokasi && target.alokasi.length > 0) {
      setAlokasiItems(target.alokasi.map(a => ({
        nama_kategori: a.nama_kategori,
        nominal_alokasi: String(parseFloat(a.nominal_alokasi || 0)),
        keterangan: a.keterangan || ''
      })));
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
        .filter(it => it.nama_kategori.trim() !== '' && parseFloat(it.nominal_alokasi) > 0)
        .map(it => ({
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

  const selectedKompObj = (data.komponenList || []).find(k => String(k.id) === String(selectedKompId));
  const totalAlokasiModal = alokasiItems.reduce((acc, it) => acc + (parseFloat(it.nominal_alokasi) || 0), 0);

  return (
    <div>
      {/* 1. TOP 4 COLORED STATS CARDS */}
      <div className="top-stats-grid">
        <div className="stat-card-colored stat-card-green">
          <div>
            <div className="stat-colored-title">TOTAL PEMASUKAN TERAKUMULASI</div>
            <div className="stat-colored-number" style={{ fontSize: '1.15rem' }}>
              {formatRp(data.summary.totalPemasukan)}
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
          </div>
          <div className="stat-colored-icon-box">
            <Layers size={22} />
          </div>
        </div>

        <div className="stat-card-colored stat-card-purple">
          <div>
            <div className="stat-colored-title">SANTRI PEMBAYAR UNIK</div>
            <div className="stat-colored-number">{data.summary.totalSantriUnik} Santri</div>
          </div>
          <div className="stat-colored-icon-box">
            <Users size={22} />
          </div>
        </div>

        <div className="stat-card-colored stat-card-amber">
          <div>
            <div className="stat-colored-title">TRANSAKSI SAH</div>
            <div className="stat-colored-number">{data.summary.totalTransaksi} Trx</div>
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

      {/* 3. FILTER BAR */}
      <div className="filter-search-box" style={{ gap: '8px', flexWrap: 'wrap' }}>
        <div className="filter-search-input" style={{ minWidth: '200px' }}>
          <Search size={15} color="#94a3b8" />
          <input
            type="text"
            placeholder="Cari nama santri, NIS, nomor transaksi..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') fetchRekap(); }}
          />
          {search && (
            <button
              type="button"
              onClick={() => { setSearch(''); setTimeout(fetchRekap, 50); }}
              style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#94a3b8', display: 'flex' }}
            >
              <X size={14} />
            </button>
          )}
        </div>

        <select className="filter-select" value={bulan} onChange={(e) => setBulan(e.target.value)}>
          {BULAN_OPTIONS.map(b => <option key={b.value} value={b.value}>{b.label}</option>)}
        </select>

        <select className="filter-select" value={tahun} onChange={(e) => setTahun(e.target.value)}>
          {TAHUN_OPTIONS.map(t => <option key={t} value={t}>{t === 'Semua' ? 'Semua Tahun' : `Tahun ${t}`}</option>)}
        </select>

        <input
          type="date"
          className="filter-select"
          value={tanggalDari}
          onChange={(e) => setTanggalDari(e.target.value)}
          title="Tanggal Bayar Dari"
        />
        <input
          type="date"
          className="filter-select"
          value={tanggalSampai}
          onChange={(e) => setTanggalSampai(e.target.value)}
          title="Tanggal Bayar Sampai"
        />

        <select className="filter-select" value={jenisPembayaran} onChange={(e) => setJenisPembayaran(e.target.value)}>
          <option value="Semua">Semua Jenis Pembayaran</option>
          <option value="Bulanan">Tagihan Bulanan</option>
          <option value="Biaya Masuk">Biaya Awal Masuk</option>
          <option value="Lainnya">Lainnya</option>
          {(data.komponenList || []).map(k => (
            <option key={k.id} value={`KOMP:${k.id}`}>Pos: {k.nama_komponen}</option>
          ))}
        </select>

        <select className="filter-select" value={kategoriAlokasi} onChange={(e) => setKategoriAlokasi(e.target.value)}>
          <option value="Semua">Semua Kategori / Alokasi</option>
          {(data.availableKategoriAlokasi || []).map(cat => (
            <option key={cat} value={cat}>{cat}</option>
          ))}
        </select>

        {(tanggalDari || tanggalSampai || bulan !== 'Semua' || jenisPembayaran !== 'Semua' || kategoriAlokasi !== 'Semua' || search) && (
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
            style={{ fontSize: '0.72rem' }}
          >
            Reset Filter
          </button>
        )}
      </div>

      {/* 4. DATA TABLE REKAP KATEGORI + DRILL-DOWN SANTRI */}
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
                <th className="td-center" style={{ width: '45px' }}>NO</th>
                <th>KATEGORI / KOMPONEN KEUANGAN</th>
                <th className="td-center" style={{ width: '130px' }}>TIPE ALOKASI</th>
                <th className="td-center" style={{ width: '130px' }}>SANTRI PEMBAYAR</th>
                <th className="td-center" style={{ width: '120px' }}>JUMLAH BAYAR</th>
                <th style={{ width: '180px', textAlign: 'right' }}>TOTAL PEMASUKAN</th>
                <th className="td-center" style={{ width: '150px' }}>SUMBER PEMASUKAN</th>
              </tr>
            </thead>
            <tbody>
              {(data.rekapKategori || []).length === 0 ? (
                <tr>
                  <td colSpan="7" style={{ padding: '40px 20px', textAlign: 'center', color: '#64748b' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
                      <PieChart size={32} color="#94a3b8" />
                      <span style={{ fontWeight: 600 }}>Belum ada data pemasukan sah pada filter periode/kategori ini.</span>
                      <span style={{ fontSize: '0.74rem', color: '#94a3b8' }}>
                        Tip: Atur pecahan sub-komponen (mis. ATK Rp5.000) di tombol "Atur Alokasi Sub-Komponen" agar otomatis terakumulasi.
                      </span>
                    </div>
                  </td>
                </tr>
              ) : (
                (data.rekapKategori || []).map((cat, idx) => {
                  const isExpanded = expandedCat === cat.nama_kategori;
                  return (
                    <React.Fragment key={cat.nama_kategori}>
                      <tr
                        style={{
                          backgroundColor: isExpanded ? '#f0fdf4' : '#ffffff',
                          borderBottom: '1px solid #f1f5f9',
                          cursor: 'pointer'
                        }}
                        onClick={() => setExpandedCat(isExpanded ? null : cat.nama_kategori)}
                      >
                        <td className="td-center" style={{ fontWeight: 600, color: '#64748b' }}>{idx + 1}</td>
                        <td>
                          <div style={{ fontWeight: 800, color: '#0f172a', fontSize: '0.86rem' }}>
                            {cat.nama_kategori}
                          </div>
                        </td>
                        <td className="td-center">
                          <span
                            style={{
                              display: 'inline-flex',
                              padding: '3px 8px',
                              borderRadius: '6px',
                              fontSize: '0.7rem',
                              fontWeight: 700,
                              backgroundColor: cat.is_sub_alokasi ? '#eff6ff' : '#f1f5f9',
                              color: cat.is_sub_alokasi ? '#1d4ed8' : '#475569',
                              border: cat.is_sub_alokasi ? '1px solid #bfdbfe' : '1px solid #e2e8f0'
                            }}
                          >
                            {cat.is_sub_alokasi ? 'Sub-Alokasi' : 'Komponen Utama'}
                          </span>
                        </td>
                        <td className="td-center" style={{ fontWeight: 700, color: '#334155' }}>
                          {cat.jumlah_santri} Santri
                        </td>
                        <td className="td-center" style={{ color: '#64748b', fontWeight: 600 }}>
                          {cat.jumlah_pembayaran}x
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 900, color: '#047857', fontSize: '0.9rem' }}>
                          {formatRp(cat.total_nominal)}
                        </td>
                        <td className="td-center">
                          <button
                            type="button"
                            className="btn btn-outline"
                            onClick={(e) => {
                              e.stopPropagation();
                              setExpandedCat(isExpanded ? null : cat.nama_kategori);
                            }}
                            style={{ fontSize: '0.72rem', padding: '4px 10px' }}
                          >
                            {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                            <span>{isExpanded ? 'Tutup Rincian' : 'Rincian Santri'}</span>
                          </button>
                        </td>
                      </tr>

                      {/* EXPANDED DRILL-DOWN: SUMBER PEMASUKAN PER SANTRI */}
                      {isExpanded && (
                        <tr>
                          <td colSpan="7" style={{ background: '#f8fafc', padding: '14px 20px', borderBottom: '2px solid #a7f3d0' }}>
                            <div style={{ marginBottom: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                              <div style={{ fontWeight: 800, fontSize: '0.82rem', color: '#065f46', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <FileText size={15} />
                                Rincian Sumber Pemasukan: {cat.nama_kategori} ({cat.rincian.length} Pembayaran • Total {formatRp(cat.total_nominal)})
                              </div>
                            </div>
                            <div style={{ overflowX: 'auto', background: '#ffffff', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                              <table className="data-table" style={{ margin: 0 }}>
                                <thead>
                                  <tr>
                                    <th className="td-center" style={{ width: '40px' }}>NO</th>
                                    <th>NAMA SANTRI &amp; NIS</th>
                                    <th>TAGIHAN &amp; PERIODE</th>
                                    <th className="td-center">METODE</th>
                                    <th className="td-center">TANGGAL BAYAR</th>
                                    <th style={{ textAlign: 'right' }}>NOMINAL ALOKASI</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {cat.rincian.map((r, rIdx) => (
                                    <tr key={`${r.detail_id}-${rIdx}`}>
                                      <td className="td-center" style={{ color: '#64748b' }}>{rIdx + 1}</td>
                                      <td>
                                        <div style={{ fontWeight: 700, color: '#0f172a' }}>{r.nama_santri}</div>
                                        <div style={{ fontSize: '0.7rem', color: '#64748b' }}>
                                          NIS: {r.nis} • {r.nama_sekolah} {r.nama_asrama !== '-' ? `• ${r.nama_asrama}` : ''}
                                        </div>
                                      </td>
                                      <td>
                                        <div style={{ fontWeight: 600, color: '#334155', fontSize: '0.78rem' }}>{r.judul_tagihan}</div>
                                        <div style={{ fontSize: '0.7rem', color: '#64748b' }}>
                                          Periode: {r.periode_bulan} • No: {r.nomor_transaksi}
                                        </div>
                                      </td>
                                      <td className="td-center">
                                        <span style={{ fontSize: '0.7rem', fontWeight: 700, padding: '2px 7px', borderRadius: '6px', background: '#f1f5f9', color: '#334155' }}>
                                          {r.metode_pembayaran}
                                        </span>
                                      </td>
                                      <td className="td-center" style={{ fontSize: '0.76rem', color: '#475569', fontWeight: 600 }}>
                                        {formatTgl(r.tanggal_bayar)}
                                      </td>
                                      <td style={{ textAlign: 'right', fontWeight: 800, color: '#059669' }}>
                                        {formatRp(r.nominal_alokasi)}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        )}
      </div>

      {/* MODAL PENGATURAN ALOKASI SUB-KOMPONEN (MIS. ATK Rp5.000 DI DALAM BIAYA BULANAN) */}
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
                    {(data.komponenList || []).map(k => (
                      <option key={k.id} value={k.id}>
                        {k.nama_komponen} ({k.kategori}) — Default {formatRp(k.nominal_default)}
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
