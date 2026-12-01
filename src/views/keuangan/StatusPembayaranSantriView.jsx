import React, { useState, useEffect } from 'react';
import axios from 'axios';
import {
  Users,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  Search,
  RotateCw,
  X,
  Eye,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard
} from 'lucide-react';
import { showError } from '../../utils/alert.util';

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

export default function StatusPembayaranSantriView() {
  const [loading, setLoading] = useState(true);
  const [statusTab, setStatusTab] = useState('semua'); // 'semua' | 'sudah_bayar' | 'belum_bayar' | 'sebagian' | 'dikecualikan'
  const [kategori, setKategori] = useState('Bulanan');
  const [komponenId, setKomponenId] = useState('Semua');
  const [bulan, setBulan] = useState(String(new Date().getMonth() + 1));
  const [tahun, setTahun] = useState('2026');
  const [sekolah, setSekolah] = useState('Semua');
  const [asrama, setAsrama] = useState('Semua');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [limit] = useState(50);

  const [data, setData] = useState({
    summary: {
      totalSantri: 0,
      sudahBayar: 0,
      belumBayar: 0,
      sebagian: 0,
      dikecualikan: 0,
      totalTerbayar: 0,
      totalTunggakan: 0
    },
    pagination: { page: 1, limit: 50, totalRecords: 0, totalPages: 1 },
    rows: [],
    komponenList: [],
    asramaList: []
  });

  // Detail modal
  const [detailSantri, setDetailSantri] = useState(null);

  const fetchStatus = async (targetPage = page) => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      params.append('status', statusTab);
      params.append('kategori', kategori);
      if (komponenId && komponenId !== 'Semua') params.append('komponen_id', komponenId);
      if (bulan && bulan !== 'Semua') params.append('bulan', bulan);
      if (tahun && tahun !== 'Semua') params.append('tahun', tahun);
      if (sekolah && sekolah !== 'Semua') params.append('sekolah', sekolah);
      if (asrama && asrama !== 'Semua') params.append('asrama', asrama);
      if (search.trim()) params.append('search', search.trim());
      params.append('page', String(targetPage));
      params.append('limit', String(limit));

      const res = await axios.get(`/api/keuangan/admin/status-pembayaran?${params.toString()}`);
      if (res.data?.success && res.data.data) {
        setData(res.data.data);
      }
    } catch (err) {
      showError('Gagal Memuat Status Pembayaran', err.response?.data?.message || err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setPage(1);
    fetchStatus(1);
  }, [statusTab, kategori, komponenId, bulan, tahun, sekolah, asrama]);

  const getStatusBadge = (row) => {
    if (row.status_bayar === 'sudah_bayar') {
      return { bg: '#ecfdf5', color: '#047857', border: '#a7f3d0', dot: '#10b981', text: 'Sudah Membayar' };
    }
    if (row.status_bayar === 'sebagian') {
      return { bg: '#fffbeb', color: '#b45309', border: '#fde68a', dot: '#f59e0b', text: 'Bayar Sebagian' };
    }
    if (row.status_bayar === 'dikecualikan') {
      return { bg: '#f3e8ff', color: '#7e22ce', border: '#d8b4fe', dot: '#9333ea', text: 'Dikecualikan' };
    }
    return { bg: '#fef2f2', color: '#b91c1c', border: '#fecaca', dot: '#ef4444', text: 'Belum Membayar' };
  };

  return (
    <div>
      {/* 1. TOP 4 COLORED STATS CARDS */}
      <div className="top-stats-grid">
        <div className="stat-card-colored stat-card-blue">
          <div>
            <div className="stat-colored-title">TOTAL SANTRI AKTIF</div>
            <div className="stat-colored-number">{data.summary.totalSantri} Santri</div>
          </div>
          <div className="stat-colored-icon-box">
            <Users size={22} />
          </div>
        </div>

        <div className="stat-card-colored stat-card-green">
          <div>
            <div className="stat-colored-title">SUDAH MEMBAYAR (LUNAS)</div>
            <div className="stat-colored-number">{data.summary.sudahBayar} Santri</div>
          </div>
          <div className="stat-colored-icon-box">
            <CheckCircle2 size={22} />
          </div>
        </div>

        <div className="stat-card-colored stat-card-amber">
          <div>
            <div className="stat-colored-title">BELUM MEMBAYAR / SISA</div>
            <div className="stat-colored-number">{data.summary.belumBayar + data.summary.sebagian} Santri</div>
          </div>
          <div className="stat-colored-icon-box">
            <AlertTriangle size={22} />
          </div>
        </div>

        <div className="stat-card-colored stat-card-purple">
          <div>
            <div className="stat-colored-title">DIKECUALIKAN (BEBAS BIAYA)</div>
            <div className="stat-colored-number">{data.summary.dikecualikan} Santri</div>
          </div>
          <div className="stat-colored-icon-box">
            <ShieldCheck size={22} />
          </div>
        </div>
      </div>

      {/* 2. TITLE STRIP */}
      <div className="page-title-strip">
        <div className="page-title-left">
          <CreditCard size={22} className="page-title-icon" style={{ color: '#0284c7' }} />
          <div>
            <h2>Filter Status Pembayaran Santri</h2>
            <p>Pantau daftar santri yang sudah membayar, belum membayar, maupun penerima pengecualian berdasarkan jenis tagihan &amp; periode</p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-primary" onClick={() => fetchStatus(page)} disabled={loading}>
            <RotateCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>
      </div>

      {/* 3. TAB FILTER BAR */}
      <div className="tab-filter-bar">
        <button type="button" className={`tab-btn ${statusTab === 'semua' ? 'active' : ''}`} onClick={() => setStatusTab('semua')}>
          <Users size={14} /> Semua ({data.summary.totalSantri})
        </button>
        <button type="button" className={`tab-btn ${statusTab === 'sudah_bayar' ? 'active' : ''}`} onClick={() => setStatusTab('sudah_bayar')}>
          <CheckCircle2 size={14} /> Sudah Membayar ({data.summary.sudahBayar})
        </button>
        <button
          type="button"
          className={`tab-btn ${statusTab === 'belum_bayar' ? 'active' : ''}`}
          onClick={() => setStatusTab('belum_bayar')}
          style={{
            color: statusTab === 'belum_bayar' ? '#ffffff' : '#b91c1c',
            backgroundColor: statusTab === 'belum_bayar' ? '#dc2626' : '#fef2f2',
            borderColor: '#fecaca'
          }}
        >
          <AlertTriangle size={14} /> Belum Membayar ({data.summary.belumBayar + data.summary.sebagian})
        </button>
        <button type="button" className={`tab-btn ${statusTab === 'sebagian' ? 'active' : ''}`} onClick={() => setStatusTab('sebagian')}>
          <Clock size={14} /> Bayar Sebagian ({data.summary.sebagian})
        </button>
        <button type="button" className={`tab-btn ${statusTab === 'dikecualikan' ? 'active' : ''}`} onClick={() => setStatusTab('dikecualikan')}>
          <ShieldCheck size={14} /> Dikecualikan ({data.summary.dikecualikan})
        </button>
      </div>

      {/* 4. FILTER SEARCH BOX */}
      <div className="filter-search-box" style={{ gap: '8px', flexWrap: 'wrap' }}>
        <div className="filter-search-input" style={{ minWidth: '200px' }}>
          <Search size={15} color="#94a3b8" />
          <input
            type="text"
            placeholder="Cari nama santri atau NIS..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { setPage(1); fetchStatus(1); } }}
          />
          {search && (
            <button
              type="button"
              onClick={() => { setSearch(''); setTimeout(() => fetchStatus(1), 50); }}
              style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#94a3b8', display: 'flex' }}
            >
              <X size={14} />
            </button>
          )}
        </div>

        <select className="filter-select" value={kategori} onChange={(e) => { setKategori(e.target.value); setKomponenId('Semua'); }}>
          <option value="Semua">Semua Jenis Tagihan</option>
          <option value="Bulanan">Tagihan Bulanan</option>
          <option value="Biaya Masuk">Biaya Awal Masuk</option>
          <option value="Lainnya">Lainnya</option>
        </select>

        <select className="filter-select" value={komponenId} onChange={(e) => setKomponenId(e.target.value)}>
          <option value="Semua">Semua Komponen Pos</option>
          {(data.komponenList || []).map(k => (
            <option key={k.id} value={k.id}>{k.nama_komponen}</option>
          ))}
        </select>

        <select className="filter-select" value={bulan} onChange={(e) => setBulan(e.target.value)}>
          {BULAN_OPTIONS.map(b => <option key={b.value} value={b.value}>{b.label}</option>)}
        </select>

        <select className="filter-select" value={tahun} onChange={(e) => setTahun(e.target.value)}>
          {TAHUN_OPTIONS.map(t => <option key={t} value={t}>{t === 'Semua' ? 'Semua Tahun' : `Tahun ${t}`}</option>)}
        </select>

        <select className="filter-select" value={sekolah} onChange={(e) => setSekolah(e.target.value)}>
          <option value="Semua">Semua Jenjang</option>
          <option value="SMP">SMP</option>
          <option value="SMA">SMA</option>
          <option value="SMK">SMK</option>
        </select>

        <select className="filter-select" value={asrama} onChange={(e) => setAsrama(e.target.value)}>
          <option value="Semua">Semua Asrama</option>
          {(data.asramaList || []).map(a => <option key={a} value={a}>{a}</option>)}
        </select>
      </div>

      {/* 5. DATA TABLE */}
      <div className="table-container-card">
        {loading ? (
          <div style={{ padding: '40px', textAlign: 'center', color: '#64748b' }}>
            <RotateCw size={26} className="animate-spin" style={{ margin: '0 auto 8px' }} />
            <div>Memuat status pembayaran santri...</div>
          </div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th className="td-center" style={{ width: '45px' }}>NO</th>
                <th>SANTRI &amp; NIS</th>
                <th>SEKOLAH &amp; ASRAMA</th>
                <th className="td-center">PERIODE</th>
                <th className="td-center">STATUS PEMBAYARAN</th>
                <th style={{ textAlign: 'right' }}>SUDAH DIBAYAR</th>
                <th style={{ textAlign: 'right' }}>SISA KEWAJIBAN</th>
                <th className="td-center">TGL BAYAR</th>
                <th className="td-center" style={{ width: '80px' }}>DETAIL</th>
              </tr>
            </thead>
            <tbody>
              {(data.rows || []).length === 0 ? (
                <tr>
                  <td colSpan="9" style={{ padding: '40px 20px', textAlign: 'center', color: '#64748b' }}>
                    Tidak ada data santri yang cocok dengan filter status &amp; periode tersebut.
                  </td>
                </tr>
              ) : (
                (data.rows || []).map((row, idx) => {
                  const badge = getStatusBadge(row);
                  const noUrut = ((data.pagination.page - 1) * data.pagination.limit) + idx + 1;
                  return (
                    <tr key={row.santri_id}>
                      <td className="td-center" style={{ color: '#64748b', fontWeight: 600 }}>{noUrut}</td>
                      <td>
                        <div style={{ fontWeight: 800, color: '#0f172a' }}>{row.nama_santri}</div>
                        <div style={{ fontSize: '0.72rem', color: '#64748b' }}>NIS: {row.nis}</div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600, color: '#334155', fontSize: '0.78rem' }}>{row.nama_sekolah}</div>
                        <div style={{ fontSize: '0.72rem', color: '#64748b' }}>{row.nama_asrama} {row.nama_kamar !== '-' ? `• ${row.nama_kamar}` : ''}</div>
                      </td>
                      <td className="td-center" style={{ fontSize: '0.76rem', color: '#475569', fontWeight: 600 }}>
                        {row.periode_filter}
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
                            backgroundColor: badge.bg,
                            color: badge.color,
                            border: `1px solid ${badge.border}`
                          }}
                        >
                          <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: badge.dot }} />
                          {badge.text}
                        </span>
                        {row.alasan_pengecualian && (
                          <div style={{ fontSize: '0.68rem', color: '#7e22ce', marginTop: '2px' }}>
                            {row.alasan_pengecualian}
                          </div>
                        )}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: '#047857' }}>
                        {formatRp(row.sudah_dibayar)}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: row.sisa_tagihan > 0 ? '#dc2626' : '#64748b' }}>
                        {formatRp(row.sisa_tagihan)}
                      </td>
                      <td className="td-center" style={{ fontSize: '0.74rem', color: '#64748b' }}>
                        {formatTgl(row.tanggal_bayar_terakhir)}
                      </td>
                      <td className="td-center">
                        <button
                          type="button"
                          className="btn-action btn-action-view"
                          style={{ backgroundColor: '#0284c7' }}
                          onClick={() => setDetailSantri(row)}
                          title="Lihat Rincian Tagihan Santri"
                        >
                          <Eye size={13} />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        )}

        {/* Pagination */}
        {data.pagination.totalPages > 1 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', borderTop: '1px solid #f1f5f9', fontSize: '0.76rem', color: '#64748b' }}>
            <div>
              Menampilkan halaman <strong>{data.pagination.page}</strong> dari <strong>{data.pagination.totalPages}</strong> (Total {data.pagination.totalRecords} santri)
            </div>
            <div style={{ display: 'flex', gap: '6px' }}>
              <button
                type="button"
                className="btn btn-outline"
                disabled={page <= 1}
                onClick={() => { const p = page - 1; setPage(p); fetchStatus(p); }}
              >
                <ChevronLeft size={14} /> Prev
              </button>
              <button
                type="button"
                className="btn btn-outline"
                disabled={page >= data.pagination.totalPages}
                onClick={() => { const p = page + 1; setPage(p); fetchStatus(p); }}
              >
                Next <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* MODAL DETAIL TAGIHAN SANTRI */}
      {detailSantri && (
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
          onClick={() => setDetailSantri(null)}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '20px',
              maxWidth: '580px',
              width: '100%',
              maxHeight: '88vh',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 25px 50px -12px rgba(15, 23, 42, 0.45)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: '18px 22px', background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)', color: '#ffffff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#ffffff' }}>{detailSantri.nama_santri}</h3>
                <p style={{ margin: '3px 0 0', fontSize: '0.73rem', color: '#94a3b8' }}>
                  NIS: {detailSantri.nis} • {detailSantri.nama_sekolah} • Periode: {detailSantri.periode_filter}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailSantri(null)}
                style={{ background: 'rgba(255,255,255,0.15)', border: 'none', color: '#fff', width: '30px', height: '30px', borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ padding: '18px 22px', overflowY: 'auto', background: '#ffffff' }}>
              {detailSantri.is_dikecualikan && (
                <div style={{ background: '#f3e8ff', border: '1px solid #d8b4fe', color: '#6b21a8', padding: '12px 14px', borderRadius: '12px', marginBottom: '14px', fontSize: '0.8rem', fontWeight: 700 }}>
                  Santri ini masuk daftar pengecualian tagihan: {detailSantri.alasan_pengecualian}
                </div>
              )}

              {(detailSantri.rincian_tagihan || []).length === 0 ? (
                <div style={{ textAlign: 'center', padding: '24px', color: '#64748b', fontSize: '0.82rem' }}>
                  Belum ada tagihan yang diterbitkan pada filter jenis &amp; periode ini.
                </div>
              ) : (
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>TAGIHAN</th>
                      <th className="td-center">PERIODE</th>
                      <th style={{ textAlign: 'right' }}>TOTAL</th>
                      <th style={{ textAlign: 'right' }}>SISA</th>
                      <th className="td-center">STATUS</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detailSantri.rincian_tagihan.map((t) => (
                      <tr key={t.id}>
                        <td style={{ fontWeight: 700 }}>{t.judul_tagihan}</td>
                        <td className="td-center">{t.periode_bulan}</td>
                        <td style={{ textAlign: 'right' }}>{formatRp(t.total_tagihan)}</td>
                        <td style={{ textAlign: 'right', color: t.sisa_tagihan > 0 ? '#dc2626' : '#047857', fontWeight: 700 }}>{formatRp(t.sisa_tagihan)}</td>
                        <td className="td-center">
                          <span style={{ fontSize: '0.7rem', fontWeight: 700, padding: '2px 7px', borderRadius: '6px', background: t.status === 'Lunas' ? '#dcfce7' : '#fee2e2', color: t.status === 'Lunas' ? '#15803d' : '#b91c1c' }}>
                            {t.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
