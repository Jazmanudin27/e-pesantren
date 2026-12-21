import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import {
  Wallet,
  Banknote,
  Landmark,
  Clock,
  CheckCircle2,
  CreditCard,
  FileCheck2,
  Scale,
  HeartHandshake,
  Heart,
  BarChart3,
  RotateCw,
  ArrowRight,
  Layers,
  AlertCircle,
  Loader2,
  Calendar
} from 'lucide-react';

const formatRupiah = (val) => {
  const num = Math.round(Number(val) || 0);
  return `Rp ${num.toLocaleString('id-ID')}`;
};

const formatDateTimeShort = (val) => {
  if (!val) return '-';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val).slice(0, 16);
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

export default function DashboardKeuanganDesktopView({ onNavigate }) {
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [summary, setSummary] = useState({});
  const [kantong, setKantong] = useState({});
  const [siklusSpp, setSiklusSpp] = useState({ tgl_terbit_spp: 5, tgl_jatuh_tempo_spp: 10 });
  const [transaksiTerakhir, setTransaksiTerakhir] = useState([]);
  const [notifCounts, setNotifCounts] = useState({ transfer_pending: 0, setoran_pending: 0 });

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setErrorMsg('');
      const [resHome, resNotif] = await Promise.all([
        axios.get('/api/keuangan/admin/home-summary'),
        axios.get('/api/dashboard/notif-counts').catch(() => ({ data: { success: false } }))
      ]);

      if (resHome.data?.success && resHome.data?.data) {
        const d = resHome.data.data;
        setSummary(d.summary || {});
        setKantong(d.kantong || {});
        if (d.siklusSpp) setSiklusSpp(d.siklusSpp);
        setTransaksiTerakhir(Array.isArray(d.transaksiTerakhir) ? d.transaksiTerakhir : []);
      } else {
        setErrorMsg(resHome.data?.message || 'Gagal memuat ringkasan keuangan.');
      }

      if (resNotif.data?.success && resNotif.data?.data) {
        setNotifCounts({
          transfer_pending: Number(resNotif.data.data.transfer_pending || 0),
          setoran_pending: Number(resNotif.data.data.setoran_pending || 0)
        });
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Gagal mengambil data dashboard keuangan.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const go = (tab) => {
    if (typeof onNavigate === 'function') {
      onNavigate(tab);
    } else {
      window.location.hash = `#${tab}`;
    }
  };

  const totalTagihan = Number(summary.total_nominal_tagihan || 0);
  const totalTerbayar = Number(summary.total_terbayar || 0);
  const totalTunggakan = Number(summary.total_tunggakan || 0);
  const persenLunas = totalTagihan > 0 ? Math.min(100, Math.round((totalTerbayar / totalTagihan) * 100)) : 0;

  const saldoKasTunai = Number(kantong.saldo_kas_tunai ?? summary.saldo_kas_tunai ?? 0);
  const saldoRekeningBank = Number(kantong.saldo_rekening_bank ?? summary.saldo_rekening_bank ?? 0);
  const saldoSiapPakai = Number(kantong.saldo_siap_pakai ?? saldoKasTunai + saldoRekeningBank);
  const saldoMidtrans = Number(kantong.saldo_mengendap_midtrans ?? 0);
  const danaTabungan = Number(kantong.dana_titipan_tabungan ?? summary.total_saldo_tabungan ?? 0);
  const danaInfak = Number(kantong.dana_infak_donasi ?? 0);
  const totalPengeluaran = Number(kantong.total_pengeluaran ?? 0);
  const kasMasukHariIni = Number(summary.kas_masuk_hari_ini ?? 0);
  const kasMasukTunaiHariIni = Number(summary.kas_masuk_tunai_hari_ini ?? 0);
  const kasMasukTransferHariIni = Number(summary.kas_masuk_transfer_hari_ini ?? 0);
  const jumlahTrxHariIni = Number(summary.jumlah_trx_hari_ini ?? 0);
  const rekeningList = Array.isArray(kantong.rekening_bank_list) ? kantong.rekening_bank_list : [];

  const quickActions = [
    {
      tab: 'keuangan-admin',
      label: 'Kasir SPP',
      desc: 'Input bayar & cek tagihan santri',
      icon: CreditCard,
      color: '#059669',
      bg: '#dcfce7',
      badge: 0
    },
    {
      tab: 'transfer-manual',
      label: 'Transfer Manual',
      desc: 'Verifikasi bukti transfer wali',
      icon: FileCheck2,
      color: '#0284c7',
      bg: '#e0f2fe',
      badge: notifCounts.transfer_pending
    },
    {
      tab: 'setoran-kas',
      label: 'Setoran Kas',
      desc: 'Rekonsiliasi kas sistem vs fisik',
      icon: Scale,
      color: '#d97706',
      bg: '#fef3c7',
      badge: notifCounts.setoran_pending
    },
    {
      tab: 'tabungan-santri',
      label: 'Tabungan Santri',
      desc: 'Setoran & penarikan titipan',
      icon: HeartHandshake,
      color: '#0d9488',
      bg: '#ccfbf1',
      badge: 0
    },
    {
      tab: 'laporan-infak',
      label: 'Infak & Donasi',
      desc: 'Rekap penerimaan infak masuk',
      icon: Heart,
      color: '#db2777',
      bg: '#fce7f3',
      badge: 0
    },
    {
      tab: 'laporan-keuangan',
      label: 'Laporan & Matriks',
      desc: 'Export Excel lintas tahun ajaran',
      icon: BarChart3,
      color: '#4f46e5',
      bg: '#e0e7ff',
      badge: 0
    }
  ];

  return (
    <div>
      {/* 1. BANNER SAMBUTAN DASHBOARD KEUANGAN */}
      <div className="dashboard-welcome-banner" style={{ flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '3px', flexWrap: 'wrap' }}>
            <span
              style={{
                background: 'rgba(255,255,255,0.18)',
                padding: '2px 8px',
                borderRadius: '999px',
                fontSize: '0.64rem',
                fontWeight: 800,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px'
              }}
            >
              <Calendar size={11} /> Siklus SPP: Terbit tgl {siklusSpp.tgl_terbit_spp || 5} • Jatuh tempo tgl {siklusSpp.tgl_jatuh_tempo_spp || 10}
            </span>
          </div>
          <h1 style={{ fontSize: '1.08rem', fontWeight: 800, marginBottom: '2px' }}>
            Dashboard Keuangan Pesantren
          </h1>
          <p style={{ color: '#a7f3d0', fontSize: '0.73rem', margin: 0 }}>
            Ringkasan real-time tagihan, kas masuk, saldo kantong, dan antrean verifikasi.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-outline"
            style={{ background: 'rgba(255,255,255,0.14)', color: '#ffffff', border: '1px solid rgba(255,255,255,0.32)' }}
            onClick={() => go('keuangan-admin')}
          >
            <CreditCard size={13} /> Buka Kasir SPP
          </button>
          <button
            type="button"
            className="btn btn-outline"
            style={{ background: 'rgba(255,255,255,0.14)', color: '#ffffff', border: '1px solid rgba(255,255,255,0.32)' }}
            onClick={fetchData}
            disabled={loading}
          >
            <RotateCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh Data
          </button>
        </div>
      </div>

      {errorMsg && (
        <div
          style={{
            marginTop: '12px',
            padding: '10px 14px',
            borderRadius: '10px',
            background: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#b91c1c',
            fontSize: '0.78rem',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}
        >
          <AlertCircle size={16} />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* 2. 4 KARTU STATISTIK UTAMA */}
      <div className="top-stats-grid" style={{ marginTop: '14px', marginBottom: '14px' }}>
        <div className="stat-card-colored stat-card-green">
          <div>
            <div className="stat-colored-title">UANG MASUK HARI INI</div>
            <div className="stat-colored-number" style={{ fontSize: '1.22rem' }}>
              {loading ? '...' : formatRupiah(kasMasukHariIni)}
            </div>
            <div style={{ fontSize: '0.68rem', opacity: 0.9, marginTop: '2px', fontWeight: 600 }}>
              {jumlahTrxHariIni.toLocaleString('id-ID')} trx • Tunai {formatRupiah(kasMasukTunaiHariIni)} • TF {formatRupiah(kasMasukTransferHariIni)}
            </div>
          </div>
          <div className="stat-colored-icon-box">
            <CheckCircle2 size={22} />
          </div>
        </div>

        <div className="stat-card-colored stat-card-amber">
          <div>
            <div className="stat-colored-title">TOTAL SISA TUNGGAKAN</div>
            <div className="stat-colored-number" style={{ fontSize: '1.22rem' }}>
              {loading ? '...' : formatRupiah(totalTunggakan)}
            </div>
            <div style={{ fontSize: '0.68rem', opacity: 0.9, marginTop: '2px', fontWeight: 600 }}>
              {Number(summary.jumlah_tagihan_tertunggak || 0).toLocaleString('id-ID')} tagihan belum lunas
            </div>
          </div>
          <div className="stat-colored-icon-box">
            <Clock size={22} />
          </div>
        </div>

        <div className="stat-card-colored stat-card-blue">
          <div>
            <div className="stat-colored-title">SALDO SIAP PAKAI (KAS + BANK)</div>
            <div className="stat-colored-number" style={{ fontSize: '1.22rem' }}>
              {loading ? '...' : formatRupiah(saldoSiapPakai)}
            </div>
            <div style={{ fontSize: '0.68rem', opacity: 0.9, marginTop: '2px', fontWeight: 600 }}>
              Tunai {formatRupiah(saldoKasTunai)}
            </div>
          </div>
          <div className="stat-colored-icon-box">
            <Wallet size={22} />
          </div>
        </div>

        <div className="stat-card-colored stat-card-purple">
          <div>
            <div className="stat-colored-title">TITIPAN TABUNGAN SANTRI</div>
            <div className="stat-colored-number" style={{ fontSize: '1.22rem' }}>
              {loading ? '...' : formatRupiah(danaTabungan)}
            </div>
            <div style={{ fontSize: '0.68rem', opacity: 0.9, marginTop: '2px', fontWeight: 600 }}>
              Infak masuk: {formatRupiah(danaInfak)}
            </div>
          </div>
          <div className="stat-colored-icon-box">
            <HeartHandshake size={22} />
          </div>
        </div>
      </div>

      {/* 3. BARIS TENGAH: POSISI KANTONG SALDO + KOLEKTIBILITAS + AKSI CEPAT */}
      <div className="dashboard-content-grid" style={{ marginBottom: '14px' }}>
        {/* Kiri: Posisi Kantong Saldo & Kolektibilitas */}
        <div className="card">
          <div className="card-header">
            <h3>
              <Wallet size={15} style={{ display: 'inline', verticalAlign: '-2px', marginRight: '6px', color: '#059669' }} />
              Posisi Kantong Saldo &amp; Kolektibilitas
            </h3>
            <span className="badge badge-success">Live DB</span>
          </div>
          <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {/* Grid 3 Kantong */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px' }}>
              <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '10px', padding: '10px 12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.68rem', fontWeight: 700, color: '#166534' }}>
                  <Banknote size={14} /> Kas Tunai
                </div>
                <div style={{ fontSize: '1rem', fontWeight: 800, color: '#14532d', marginTop: '4px' }}>
                  {formatRupiah(saldoKasTunai)}
                </div>
              </div>

              <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '10px', padding: '10px 12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.68rem', fontWeight: 700, color: '#1e40af' }}>
                  <Landmark size={14} /> Rekening Bank
                </div>
                <div style={{ fontSize: '1rem', fontWeight: 800, color: '#1e3a8a', marginTop: '4px' }}>
                  {formatRupiah(saldoRekeningBank)}
                </div>
              </div>

              <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '10px', padding: '10px 12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.68rem', fontWeight: 700, color: '#991b1b' }}>
                  <Layers size={14} /> Total Pengeluaran
                </div>
                <div style={{ fontSize: '1rem', fontWeight: 800, color: '#7f1d1d', marginTop: '4px' }}>
                  {formatRupiah(totalPengeluaran)}
                </div>
              </div>
            </div>

            {saldoMidtrans > 0 && (
              <div style={{ fontSize: '0.73rem', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '8px', padding: '7px 10px', color: '#92400e', fontWeight: 600 }}>
                Saldo mengendap di Midtrans: <strong>{formatRupiah(saldoMidtrans)}</strong> ({kantong.jumlah_trx_mengendap_midtrans || 0} transaksi)
              </div>
            )}

            {/* Breakdown per rekening bank jika ada */}
            {rekeningList.length > 0 && (
              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '9px 12px' }}>
                <div style={{ fontSize: '0.68rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', marginBottom: '6px' }}>
                  Saldo per Rekening Bank
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                  {rekeningList.map((rek) => (
                    <div key={rek.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.74rem' }}>
                      <span style={{ color: '#334155', fontWeight: 600 }}>{rek.label}</span>
                      <span style={{ color: '#0f172a', fontWeight: 800 }}>{formatRupiah(rek.saldo)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Progress Kolektibilitas Tagihan */}
            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '10px 12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <span style={{ fontSize: '0.74rem', fontWeight: 800, color: '#0f172a' }}>Kolektibilitas Tagihan Keseluruhan</span>
                <span style={{ fontSize: '0.78rem', fontWeight: 900, color: '#059669' }}>{persenLunas}% Lunas</span>
              </div>
              <div style={{ width: '100%', height: '10px', background: '#e2e8f0', borderRadius: '999px', overflow: 'hidden' }}>
                <div
                  style={{
                    width: `${persenLunas}%`,
                    height: '100%',
                    background: 'linear-gradient(90deg, #10b981 0%, #059669 100%)',
                    borderRadius: '999px',
                    transition: 'width 0.35s ease'
                  }}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '6px', fontSize: '0.69rem', color: '#475569', flexWrap: 'wrap', gap: '6px' }}>
                <span>Terbayar: <strong style={{ color: '#059669' }}>{formatRupiah(totalTerbayar)}</strong></span>
                <span>Total Tagihan: <strong style={{ color: '#0f172a' }}>{formatRupiah(totalTagihan)}</strong></span>
              </div>
            </div>
          </div>
        </div>

        {/* Kanan: Aksi Cepat & Antrean Verifikasi */}
        <div className="card">
          <div className="card-header">
            <h3>
              <Layers size={15} style={{ display: 'inline', verticalAlign: '-2px', marginRight: '6px', color: '#0284c7' }} />
              Menu Cepat &amp; Antrean Verifikasi
            </h3>
            {(notifCounts.transfer_pending + notifCounts.setoran_pending) > 0 && (
              <span className="badge badge-danger">
                {notifCounts.transfer_pending + notifCounts.setoran_pending} Pending
              </span>
            )}
          </div>
          <div style={{ padding: '12px 14px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '8px' }}>
            {quickActions.map((item) => {
              const IconComp = item.icon;
              return (
                <button
                  key={item.tab}
                  type="button"
                  onClick={() => go(item.tab)}
                  style={{
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderRadius: '10px',
                    padding: '10px 11px',
                    cursor: 'pointer',
                    textAlign: 'left',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '9px',
                    position: 'relative',
                    transition: 'border-color 0.15s ease, background 0.15s ease'
                  }}
                >
                  <div
                    style={{
                      width: '34px',
                      height: '34px',
                      borderRadius: '9px',
                      background: item.bg,
                      color: item.color,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0
                    }}
                  >
                    <IconComp size={17} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.label}</span>
                      {item.badge > 0 && (
                        <span
                          style={{
                            minWidth: '18px',
                            height: '18px',
                            padding: '0 5px',
                            borderRadius: '999px',
                            background: '#ef4444',
                            color: '#ffffff',
                            fontSize: '0.62rem',
                            fontWeight: 900,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center'
                          }}
                        >
                          {item.badge}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '0.67rem', color: '#64748b', marginTop: '1px', lineHeight: 1.3 }}>
                      {item.desc}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 4. TABEL TRANSAKSI BERHASIL TERBARU */}
      <div className="table-container-card">
        <div
          style={{
            padding: '10px 14px',
            borderBottom: '1px solid #e2e8f0',
            background: '#f8fafc',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '8px'
          }}
        >
          <div>
            <h3 style={{ margin: 0, fontSize: '0.84rem', fontWeight: 800, color: '#0f172a' }}>
              Transaksi Pembayaran Terbaru
            </h3>
            <p style={{ margin: '1px 0 0', fontSize: '0.68rem', color: '#64748b' }}>
              Menampilkan transaksi terbaru yang sudah berstatus Berhasil
            </p>
          </div>
          <button
            type="button"
            className="btn btn-outline"
            style={{ fontSize: '0.72rem', padding: '5px 10px' }}
            onClick={() => go('keuangan-rekap')}
          >
            Lihat Semua <ArrowRight size={13} />
          </button>
        </div>

        <table className="data-table">
          <thead>
            <tr>
              <th className="td-center" style={{ width: '42px' }}>NO</th>
              <th style={{ width: '140px' }}>TANGGAL</th>
              <th>NO. TRANSAKSI</th>
              <th>SANTRI</th>
              <th className="td-center">METODE</th>
              <th style={{ textAlign: 'right' }}>NOMINAL</th>
              <th className="td-center">STATUS</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={7} style={{ padding: '26px', textAlign: 'center', color: '#64748b', fontSize: '0.78rem' }}>
                  <Loader2 size={16} className="animate-spin" style={{ display: 'inline', verticalAlign: '-3px', marginRight: '6px' }} />
                  Memuat transaksi terbaru...
                </td>
              </tr>
            ) : transaksiTerakhir.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ padding: '26px', textAlign: 'center', color: '#94a3b8', fontSize: '0.78rem' }}>
                  Belum ada transaksi pembayaran berhasil.
                </td>
              </tr>
            ) : (
              transaksiTerakhir.slice(0, 15).map((trx, idx) => (
                <tr key={trx.id || idx}>
                  <td className="td-center" style={{ fontWeight: 600, color: '#64748b' }}>{idx + 1}</td>
                  <td style={{ fontSize: '0.72rem', color: '#475569' }}>
                    {formatDateTimeShort(trx.tanggal_bayar || trx.created_at)}
                  </td>
                  <td>
                    <code style={{ fontWeight: 700, color: '#0f172a', fontSize: '0.72rem' }}>
                      {trx.nomor_transaksi}
                    </code>
                  </td>
                  <td>
                    <div style={{ fontWeight: 700, color: '#0f172a', fontSize: '0.76rem' }}>{trx.nama_santri}</div>
                    <div style={{ fontSize: '0.66rem', color: '#64748b' }}>
                      NIS: {trx.nis || '-'} {trx.nama_asrama ? `• ${trx.nama_asrama}` : ''}
                    </div>
                  </td>
                  <td className="td-center">
                    <span className="badge badge-info">
                      {trx.channel_pembayaran || trx.metode_pembayaran || '-'}
                    </span>
                  </td>
                  <td style={{ textAlign: 'right', fontWeight: 800, color: '#059669' }}>
                    {formatRupiah(trx.nominal_pokok || trx.total_bayar)}
                  </td>
                  <td className="td-center">
                    <span className="badge badge-success">{trx.status_pembayaran || 'Berhasil'}</span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
