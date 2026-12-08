import React, { useState, useEffect, useMemo, useCallback } from 'react';
import axios from 'axios';
import {
  BarChart3,
  FileText,
  Wallet,
  Layers,
  CreditCard,
  Scale,
  HeartHandshake,
  Heart,
  Printer,
  Download,
  Eye,
  ChevronRight,
  RotateCw,
  Calendar,
  School,
  Building2,
  Users,
  Filter,
  CheckCircle2,
  Search
} from 'lucide-react';
import { toastSuccess, toastError } from '../../utils/alert.util';

const KATEGORI_LAPORAN = [
  {
    key: 'rekap_santri',
    title: 'Rekap Per Santri',
    desc: 'Komparasi tunai & transfer santri',
    icon: BarChart3,
    color: '#0284c7',
    bg: '#e0f2fe'
  },
  {
    key: 'pembayaran',
    title: 'Pembayaran Santri',
    desc: 'Rincian kuitansi & tagihan lunas',
    icon: FileText,
    color: '#2563eb',
    bg: '#dbeafe'
  },
  {
    key: 'kas_besar',
    title: 'Kas Besar & Buku Kas',
    desc: 'Mutasi kas tunai, bank & pengeluaran',
    icon: Wallet,
    color: '#0d9488',
    bg: '#ccfbf1'
  },
  {
    key: 'per_pos',
    title: 'Pemasukan per Pos',
    desc: 'Rekap komponen SPP & biaya masuk',
    icon: Layers,
    color: '#059669',
    bg: '#dcfce7'
  },
  {
    key: 'piutang',
    title: 'Kartu Piutang',
    desc: 'Daftar tunggakan santri belum lunas',
    icon: CreditCard,
    color: '#dc2626',
    bg: '#fee2e2'
  },
  {
    key: 'setoran',
    title: 'Setoran Kas & Fisik',
    desc: 'Rekonsiliasi inputan sistem vs fisik',
    icon: Scale,
    color: '#d97706',
    bg: '#fef3c7'
  },
  {
    key: 'tabungan',
    title: 'Tabungan Santri',
    desc: 'Mutasi setoran & penarikan santri',
    icon: HeartHandshake,
    color: '#047857',
    bg: '#d1fae5'
  },
  {
    key: 'infak',
    title: 'Infak & Donasi',
    desc: 'Penerimaan infak & sedekah pesantren',
    icon: Heart,
    color: '#db2777',
    bg: '#fce7f3'
  }
];

const formatAngka = (val, blankIfZero = false) => {
  const n = Math.round(Number(val) || 0);
  if (blankIfZero && n === 0) return '';
  return n.toLocaleString('id-ID');
};

const formatDateId = (val) => {
  if (!val) return '-';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val).slice(0, 10);
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' });
};

const formatDateShort = (val) => {
  if (!val) return '-';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val).slice(0, 10);
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

const getPresetRange = (preset) => {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const pad = (n) => String(n).padStart(2, '0');
  if (preset === 'hari_ini') {
    const today = `${y}-${pad(m + 1)}-${pad(now.getDate())}`;
    return { dari: today, sampai: today };
  }
  if (preset === 'bulan_ini') {
    const last = new Date(y, m + 1, 0).getDate();
    return { dari: `${y}-${pad(m + 1)}-01`, sampai: `${y}-${pad(m + 1)}-${pad(last)}` };
  }
  if (preset === 'bulan_lalu') {
    const prev = new Date(y, m - 1, 1);
    const py = prev.getFullYear();
    const pm = prev.getMonth();
    const last = new Date(py, pm + 1, 0).getDate();
    return { dari: `${py}-${pad(pm + 1)}-01`, sampai: `${py}-${pad(pm + 1)}-${pad(last)}` };
  }
  if (preset === 'tahun_ini') {
    return { dari: `${y}-01-01`, sampai: `${y}-12-31` };
  }
  return { dari: '', sampai: '' };
};

const escapeHtml = (val) =>
  String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const getPeriodHeadingLabel = (dari, sampai) => {
  if (dari && sampai) {
    const d1 = new Date(dari);
    const d2 = new Date(sampai);
    if (!Number.isNaN(d1.getTime()) && !Number.isNaN(d2.getTime())) {
      if (d1.getMonth() === d2.getMonth() && d1.getFullYear() === d2.getFullYear()) {
        return d1.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' }).toUpperCase();
      }
      return `${d1.toLocaleDateString('id-ID', { month: 'short', year: 'numeric' }).toUpperCase()} - ${d2.toLocaleDateString('id-ID', { month: 'short', year: 'numeric' }).toUpperCase()}`;
    }
  }
  return 'PERIODE TERPILIH';
};

/**
 * Generator HTML Tabel Laporan Formal (Header Biru Tua #0b4c7c + Sub-Header Grouped + Border Tipis)
 */
const buildReportTableHtml = (kategori, data, filterInfo) => {
  const { dari, sampai, sekolah, asrama, metode } = filterInfo;
  const periodeStr =
    dari && sampai
      ? `${formatDateId(dari)} s/d ${formatDateId(sampai)}`
      : dari
      ? `Mulai ${formatDateId(dari)}`
      : sampai
      ? `Sampai ${formatDateId(sampai)}`
      : 'Semua Periode';

  const periodColTitle = getPeriodHeadingLabel(dari, sampai);

  let reportTitle = 'LAPORAN KEUANGAN PESANTREN';
  let theadHtml = '';
  let tbodyHtml = '';
  let tfootHtml = '';
  let colCount = 8;

  if (kategori === 'rekap_santri') {
    reportTitle = 'REKAP PEMBAYARAN PER SANTRI';
    const rows = data.rekapPerSantri || [];
    colCount = 9;
    theadHtml = `
      <tr>
        <th rowspan="2" style="width:36px;">NO</th>
        <th rowspan="2" style="width:90px;">NIS</th>
        <th rowspan="2">NAMA SANTRI</th>
        <th rowspan="2">SEKOLAH</th>
        <th rowspan="2">ASRAMA</th>
        <th rowspan="2" style="width:110px;">TOTAL TAGIHAN</th>
        <th colspan="2">${escapeHtml(periodColTitle)}</th>
        <th rowspan="2" style="width:115px;">SISA TUNGGAKAN</th>
      </tr>
      <tr>
        <th style="width:105px;">TUNAI</th>
        <th style="width:105px;">TRANSFER</th>
      </tr>
    `;

    let sumTagihan = 0;
    let sumTunai = 0;
    let sumTransfer = 0;
    let sumSisa = 0;

    tbodyHtml = rows
      .map((r, i) => {
        sumTagihan += Number(r.total_tagihan || 0);
        sumTunai += Number(r.bayar_tunai || 0);
        sumTransfer += Number(r.bayar_transfer || 0);
        sumSisa += Number(r.sisa_tunggakan || 0);
        return `
          <tr>
            <td class="tc">${i + 1}</td>
            <td class="mono">${escapeHtml(r.nis)}</td>
            <td class="bold">${escapeHtml(r.nama_santri)}</td>
            <td>${escapeHtml(r.nama_sekolah)}</td>
            <td>${escapeHtml(r.nama_asrama)}</td>
            <td class="tr">${formatAngka(r.total_tagihan, true)}</td>
            <td class="tr">${formatAngka(r.bayar_tunai, true)}</td>
            <td class="tr">${formatAngka(r.bayar_transfer, true)}</td>
            <td class="tr">${formatAngka(r.sisa_tunggakan, true)}</td>
          </tr>
        `;
      })
      .join('');

    tfootHtml = `
      <tr class="total-row">
        <td colspan="5" class="tr">TOTAL (${rows.length} SANTRI)</td>
        <td class="tr">${formatAngka(sumTagihan)}</td>
        <td class="tr">${formatAngka(sumTunai)}</td>
        <td class="tr">${formatAngka(sumTransfer)}</td>
        <td class="tr">${formatAngka(sumSisa)}</td>
      </tr>
    `;
  } else if (kategori === 'pembayaran') {
    reportTitle = 'LAPORAN PEMBAYARAN SANTRI (KUITANSI & TAGIHAN)';
    const rows = data.daftarTransaksiMasuk || [];
    colCount = 9;
    theadHtml = `
      <tr>
        <th style="width:36px;">NO</th>
        <th style="width:86px;">TANGGAL</th>
        <th style="width:135px;">NO. KUITANSI / TRX</th>
        <th style="width:82px;">NIS</th>
        <th>NAMA SANTRI</th>
        <th style="width:120px;">SEKOLAH</th>
        <th>RINCIAN POS / KETERANGAN</th>
        <th style="width:140px;">METODE &amp; BANK</th>
        <th style="width:110px;">NOMINAL</th>
      </tr>
    `;
    let sumNom = 0;
    tbodyHtml = rows
      .map((r, i) => {
        const nom = Number(r.nominal_pokok_efektif || r.total_bayar || 0);
        sumNom += nom;
        return `
          <tr>
            <td class="tc">${i + 1}</td>
            <td class="tc">${escapeHtml(formatDateShort(r.tanggal_bayar || r.created_at))}</td>
            <td class="mono">${escapeHtml(r.kuitansi_nomor || r.nomor_transaksi)}</td>
            <td class="mono">${escapeHtml(r.nis || '-')}</td>
            <td class="bold">${escapeHtml(r.nama_santri || '-')}</td>
            <td>${escapeHtml(r.nama_sekolah || '-')}</td>
            <td>${escapeHtml(r.item_dibayar || r.keterangan || '-')}</td>
            <td>${escapeHtml(r.rekening_tujuan_label || r.channel_pembayaran || r.metode_pembayaran || '-')}</td>
            <td class="tr bold">${formatAngka(nom)}</td>
          </tr>
        `;
      })
      .join('');
    tfootHtml = `
      <tr class="total-row">
        <td colspan="8" class="tr">TOTAL PENERIMAAN (${rows.length} TRANSAKSI)</td>
        <td class="tr">${formatAngka(sumNom)}</td>
      </tr>
    `;
  } else if (kategori === 'kas_besar') {
    reportTitle = 'LAPORAN KAS BESAR & BUKU KAS OPERASIONAL';
    const rows = data.daftarKasBesar || [];
    colCount = 9;
    theadHtml = `
      <tr>
        <th rowspan="2" style="width:36px;">NO</th>
        <th rowspan="2" style="width:86px;">TANGGAL</th>
        <th rowspan="2" style="width:130px;">KODE MUTASI</th>
        <th rowspan="2" style="width:145px;">JENIS &amp; KATEGORI</th>
        <th rowspan="2">KETERANGAN</th>
        <th rowspan="2" style="width:120px;">KANTONG</th>
        <th colspan="2">MUTASI KAS</th>
        <th rowspan="2" style="width:95px;">PJ</th>
      </tr>
      <tr>
        <th style="width:105px;">MASUK</th>
        <th style="width:105px;">KELUAR</th>
      </tr>
    `;
    let sumMasuk = 0;
    let sumKeluar = 0;
    tbodyHtml = rows
      .map((r, i) => {
        const msk = Number(r.nominal_masuk || 0);
        const klr = Number(r.nominal_keluar || 0);
        sumMasuk += msk;
        sumKeluar += klr;
        const kantongTxt =
          r.kantong_sumber && r.kantong_tujuan
            ? `${r.kantong_sumber} → ${r.kantong_tujuan}`
            : r.kantong_tujuan || r.kantong_sumber || '-';
        return `
          <tr>
            <td class="tc">${i + 1}</td>
            <td class="tc">${escapeHtml(formatDateShort(r.tanggal))}</td>
            <td class="mono">${escapeHtml(r.kode_mutasi)}</td>
            <td><strong>${escapeHtml(r.jenis_transaksi)}</strong><br/><span style="color:#475569;font-size:10px;">${escapeHtml(r.kategori)}</span></td>
            <td>${escapeHtml(r.keterangan || '-')}</td>
            <td>${escapeHtml(kantongTxt)}</td>
            <td class="tr">${formatAngka(msk, true)}</td>
            <td class="tr">${formatAngka(klr, true)}</td>
            <td class="tc">${escapeHtml(r.penanggung_jawab || '-')}</td>
          </tr>
        `;
      })
      .join('');
    tfootHtml = `
      <tr class="total-row">
        <td colspan="6" class="tr">TOTAL MUTASI BUKU KAS (${rows.length} CATATAN)</td>
        <td class="tr">${formatAngka(sumMasuk)}</td>
        <td class="tr">${formatAngka(sumKeluar)}</td>
        <td class="tc">-</td>
      </tr>
    `;
  } else if (kategori === 'per_pos') {
    reportTitle = 'REKAP PEMASUKAN PER POS BIAYA';
    const rows = data.rekapPos || [];
    colCount = 7;
    theadHtml = `
      <tr>
        <th rowspan="2" style="width:36px;">NO</th>
        <th rowspan="2">POS / KOMPONEN BIAYA</th>
        <th rowspan="2" style="width:120px;">KATEGORI</th>
        <th rowspan="2" style="width:70px;">TRX</th>
        <th colspan="3">PENERIMAAN (${escapeHtml(periodColTitle)})</th>
      </tr>
      <tr>
        <th style="width:110px;">TUNAI</th>
        <th style="width:110px;">TRANSFER</th>
        <th style="width:120px;">TOTAL</th>
      </tr>
    `;
    let sTrx = 0;
    let sTunai = 0;
    let sTf = 0;
    let sTot = 0;
    tbodyHtml = rows
      .map((r, i) => {
        sTrx += Number(r.jumlah_trx || 0);
        sTunai += Number(r.total_tunai || 0);
        sTf += Number(r.total_transfer || 0);
        sTot += Number(r.total_nominal || 0);
        return `
          <tr>
            <td class="tc">${i + 1}</td>
            <td class="bold">${escapeHtml(r.judul_tagihan)}</td>
            <td class="tc">${escapeHtml(r.kategori)}</td>
            <td class="tc">${r.jumlah_trx}</td>
            <td class="tr">${formatAngka(r.total_tunai, true)}</td>
            <td class="tr">${formatAngka(r.total_transfer, true)}</td>
            <td class="tr bold">${formatAngka(r.total_nominal)}</td>
          </tr>
        `;
      })
      .join('');
    tfootHtml = `
      <tr class="total-row">
        <td colspan="3" class="tr">TOTAL PEMASUKAN PER POS</td>
        <td class="tc">${sTrx}</td>
        <td class="tr">${formatAngka(sTunai)}</td>
        <td class="tr">${formatAngka(sTf)}</td>
        <td class="tr">${formatAngka(sTot)}</td>
      </tr>
    `;
  } else if (kategori === 'piutang') {
    reportTitle = 'KARTU PIUTANG & DAFTAR TUNGGAKAN SANTRI';
    const rows = data.daftarTunggakan || [];
    colCount = 9;
    theadHtml = `
      <tr>
        <th rowspan="2" style="width:36px;">NO</th>
        <th rowspan="2" style="width:88px;">NIS</th>
        <th rowspan="2">NAMA SANTRI</th>
        <th rowspan="2">SEKOLAH</th>
        <th rowspan="2">ASRAMA</th>
        <th rowspan="2" style="width:72px;">ITEM</th>
        <th colspan="3">SISA TUNGGAKAN</th>
      </tr>
      <tr>
        <th style="width:110px;">BULANAN</th>
        <th style="width:110px;">NON-BULANAN</th>
        <th style="width:120px;">TOTAL</th>
      </tr>
    `;
    let sItem = 0;
    let sBln = 0;
    let sBeb = 0;
    let sTot = 0;
    tbodyHtml = rows
      .map((r, i) => {
        sItem += Number(r.jumlah_tagihan_belum_lunas || 0);
        sBln += Number(r.tunggakan_bulanan || 0);
        sBeb += Number(r.tunggakan_bebas || 0);
        sTot += Number(r.total_tunggakan || 0);
        return `
          <tr>
            <td class="tc">${i + 1}</td>
            <td class="mono">${escapeHtml(r.nis || '-')}</td>
            <td class="bold">${escapeHtml(r.nama_santri)}</td>
            <td>${escapeHtml(r.nama_sekolah)}</td>
            <td>${escapeHtml(r.nama_asrama)}</td>
            <td class="tc">${r.jumlah_tagihan_belum_lunas}</td>
            <td class="tr">${formatAngka(r.tunggakan_bulanan, true)}</td>
            <td class="tr">${formatAngka(r.tunggakan_bebas, true)}</td>
            <td class="tr bold">${formatAngka(r.total_tunggakan)}</td>
          </tr>
        `;
      })
      .join('');
    tfootHtml = `
      <tr class="total-row">
        <td colspan="5" class="tr">TOTAL PIUTANG (${rows.length} SANTRI)</td>
        <td class="tc">${sItem}</td>
        <td class="tr">${formatAngka(sBln)}</td>
        <td class="tr">${formatAngka(sBeb)}</td>
        <td class="tr">${formatAngka(sTot)}</td>
      </tr>
    `;
  } else if (kategori === 'setoran') {
    reportTitle = 'LAPORAN SETORAN KAS & REKONSILIASI UANG FISIK';
    const rows = data.daftarSetoran || [];
    colCount = 9;
    theadHtml = `
      <tr>
        <th rowspan="2" style="width:36px;">NO</th>
        <th rowspan="2" style="width:86px;">TANGGAL</th>
        <th rowspan="2" style="width:135px;">KODE SETORAN</th>
        <th rowspan="2" style="width:130px;">PERIODE</th>
        <th rowspan="2">PENYETOR</th>
        <th colspan="3">REKONSILIASI KAS</th>
        <th rowspan="2" style="width:115px;">APPROVAL</th>
      </tr>
      <tr>
        <th style="width:105px;">SISTEM</th>
        <th style="width:105px;">FISIK</th>
        <th style="width:95px;">SELISIH</th>
      </tr>
    `;
    let sSis = 0;
    let sFis = 0;
    let sSel = 0;
    tbodyHtml = rows
      .map((r, i) => {
        sSis += Number(r.nominal_sistem || 0);
        sFis += Number(r.nominal_fisik || 0);
        sSel += Number(r.selisih || 0);
        const perTxt =
          r.periode_dari === r.periode_sampai
            ? formatDateShort(r.periode_dari)
            : `${formatDateShort(r.periode_dari)} - ${formatDateShort(r.periode_sampai)}`;
        return `
          <tr>
            <td class="tc">${i + 1}</td>
            <td class="tc">${escapeHtml(formatDateShort(r.tanggal_setoran))}</td>
            <td class="mono">${escapeHtml(r.kode_setoran)}</td>
            <td class="tc">${escapeHtml(perTxt)}</td>
            <td class="bold">${escapeHtml(r.penyetor)}</td>
            <td class="tr">${formatAngka(r.nominal_sistem)}</td>
            <td class="tr bold">${formatAngka(r.nominal_fisik)}</td>
            <td class="tr">${r.selisih > 0 ? '+' : ''}${formatAngka(r.selisih)}</td>
            <td class="tc bold">${escapeHtml(r.status_approval)}</td>
          </tr>
        `;
      })
      .join('');
    tfootHtml = `
      <tr class="total-row">
        <td colspan="5" class="tr">TOTAL (${rows.length} SETORAN)</td>
        <td class="tr">${formatAngka(sSis)}</td>
        <td class="tr">${formatAngka(sFis)}</td>
        <td class="tr">${sSel > 0 ? '+' : ''}${formatAngka(sSel)}</td>
        <td class="tc">-</td>
      </tr>
    `;
  } else if (kategori === 'tabungan') {
    reportTitle = 'LAPORAN MUTASI TABUNGAN SANTRI';
    const rows = data.daftarTabungan || [];
    colCount = 10;
    theadHtml = `
      <tr>
        <th rowspan="2" style="width:36px;">NO</th>
        <th rowspan="2" style="width:86px;">TANGGAL</th>
        <th rowspan="2" style="width:120px;">KODE</th>
        <th rowspan="2" style="width:82px;">NIS</th>
        <th rowspan="2">NAMA SANTRI</th>
        <th rowspan="2">ASRAMA</th>
        <th rowspan="2" style="width:90px;">METODE</th>
        <th colspan="2">MUTASI TABUNGAN</th>
        <th rowspan="2">KETERANGAN</th>
      </tr>
      <tr>
        <th style="width:100px;">MASUK</th>
        <th style="width:100px;">KELUAR</th>
      </tr>
    `;
    let sMasuk = 0;
    let sKeluar = 0;
    tbodyHtml = rows
      .map((r, i) => {
        const isMasuk = r.jenis_transaksi === 'masuk';
        const msk = isMasuk ? Number(r.nominal || 0) : 0;
        const klr = !isMasuk ? Number(r.nominal || 0) : 0;
        sMasuk += msk;
        sKeluar += klr;
        return `
          <tr>
            <td class="tc">${i + 1}</td>
            <td class="tc">${escapeHtml(formatDateShort(r.tanggal_transaksi || r.created_at))}</td>
            <td class="mono">${escapeHtml(r.kode_transaksi)}</td>
            <td class="mono">${escapeHtml(r.nis || '-')}</td>
            <td class="bold">${escapeHtml(r.nama_santri || '-')}</td>
            <td>${escapeHtml(r.nama_asrama || '-')}</td>
            <td class="tc">${escapeHtml(r.metode_pembayaran || 'Tunai')}</td>
            <td class="tr">${formatAngka(msk, true)}</td>
            <td class="tr">${formatAngka(klr, true)}</td>
            <td>${escapeHtml(r.keterangan || '-')}</td>
          </tr>
        `;
      })
      .join('');
    tfootHtml = `
      <tr class="total-row">
        <td colspan="7" class="tr">TOTAL MUTASI TABUNGAN (${rows.length} TRX)</td>
        <td class="tr">${formatAngka(sMasuk)}</td>
        <td class="tr">${formatAngka(sKeluar)}</td>
        <td>Selisih: ${formatAngka(sMasuk - sKeluar)}</td>
      </tr>
    `;
  } else if (kategori === 'infak') {
    reportTitle = 'LAPORAN PENERIMAAN INFAK & DONASI PESANTREN';
    const rows = data.daftarInfak || [];
    colCount = 8;
    theadHtml = `
      <tr>
        <th style="width:36px;">NO</th>
        <th style="width:86px;">TANGGAL</th>
        <th style="width:130px;">KODE TRANSAKSI</th>
        <th>NAMA DONATUR / SANTRI</th>
        <th>PROGRAM INFAK</th>
        <th style="width:110px;">METODE</th>
        <th style="width:115px;">NOMINAL</th>
        <th style="width:95px;">STATUS</th>
      </tr>
    `;
    let sNom = 0;
    tbodyHtml = rows
      .map((r, i) => {
        sNom += Number(r.nominal || 0);
        const donatur = r.is_anonim ? 'Hamba Allah (Anonim)' : `${r.nama_donatur || '-'}${r.nama_santri ? ` (${r.nama_santri})` : ''}`;
        return `
          <tr>
            <td class="tc">${i + 1}</td>
            <td class="tc">${escapeHtml(formatDateShort(r.tanggal_transaksi))}</td>
            <td class="mono">${escapeHtml(r.kode_transaksi)}</td>
            <td class="bold">${escapeHtml(donatur)}</td>
            <td>${escapeHtml(r.nama_program || '-')}</td>
            <td class="tc">${escapeHtml(r.metode_pembayaran || '-')}</td>
            <td class="tr bold">${formatAngka(r.nominal)}</td>
            <td class="tc">${escapeHtml(r.status || '-')}</td>
          </tr>
        `;
      })
      .join('');
    tfootHtml = `
      <tr class="total-row">
        <td colspan="6" class="tr">TOTAL INFAK &amp; DONASI (${rows.length} TRX)</td>
        <td class="tr">${formatAngka(sNom)}</td>
        <td class="tc">-</td>
      </tr>
    `;
  }

  if (!tbodyHtml) {
    tbodyHtml = `<tr><td colspan="${colCount}" class="tc" style="padding:26px;color:#64748b;">Tidak ada data pada periode &amp; filter yang dipilih.</td></tr>`;
    tfootHtml = '';
  }

  const filterChips = [];
  if (sekolah && sekolah !== 'Semua') filterChips.push(`SEKOLAH : ${sekolah}`);
  if (asrama && asrama !== 'Semua') filterChips.push(`ASRAMA : ${asrama}`);
  if (metode && metode !== 'Semua') filterChips.push(`METODE : ${metode}`);

  return {
    reportTitle,
    periodeStr,
    filterSubline: filterChips.join('  •  '),
    tableHtml: `
      <table class="rpt-table">
        <thead>${theadHtml}</thead>
        <tbody>${tbodyHtml}</tbody>
        ${tfootHtml ? `<tfoot>${tfootHtml}</tfoot>` : ''}
      </table>
    `
  };
};

export default function LaporanKeuanganDesktopView() {
  const initialRange = useMemo(() => getPresetRange('bulan_ini'), []);
  const [selectedKategori, setSelectedKategori] = useState('rekap_santri');
  const [preset, setPreset] = useState('bulan_ini');
  const [dari, setDari] = useState(initialRange.dari);
  const [sampai, setSampai] = useState(initialRange.sampai);
  const [sekolah, setSekolah] = useState('Semua');
  const [asrama, setAsrama] = useState('Semua');
  const [santriId, setSantriId] = useState('');
  const [santriFilterText, setSantriFilterText] = useState('');
  const [metode, setMetode] = useState('Semua');
  const [statusFilter, setStatusFilter] = useState('Semua');
  const [formatLap, setFormatLap] = useState('standar');

  const [asramaList, setAsramaList] = useState([]);
  const [santriList, setSantriList] = useState([]);

  const [loading, setLoading] = useState(false);
  const [reportData, setReportData] = useState(null);
  const [showInlinePreview, setShowInlinePreview] = useState(false);

  // Muat opsi dropdown nyata (Asrama & Santri) dari DB
  useEffect(() => {
    axios
      .get('/api/keuangan/admin/laporan-filter-options')
      .then((res) => {
        if (res.data?.success && res.data.data) {
          setAsramaList(res.data.data.asramaList || []);
          setSantriList(res.data.data.santriList || []);
        }
      })
      .catch(() => {});
  }, []);

  const activeKategoriObj = useMemo(
    () => KATEGORI_LAPORAN.find((k) => k.key === selectedKategori) || KATEGORI_LAPORAN[0],
    [selectedKategori]
  );

  const filteredSantriOptions = useMemo(() => {
    const q = santriFilterText.trim().toLowerCase();
    if (!q) return santriList.slice(0, 200);
    return santriList
      .filter(
        (s) =>
          String(s.nama_santri || '').toLowerCase().includes(q) ||
          String(s.nis || '').toLowerCase().includes(q)
      )
      .slice(0, 200);
  }, [santriList, santriFilterText]);

  const handleSelectPreset = (key) => {
    setPreset(key);
    const r = getPresetRange(key);
    setDari(r.dari);
    setSampai(r.sampai);
  };

  const fetchReportData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await axios.get('/api/keuangan/admin/laporan-lengkap', {
        params: {
          kategori: selectedKategori,
          dari,
          sampai,
          sekolah,
          asrama,
          santri_id: santriId,
          metode,
          status: statusFilter,
          format: formatLap
        }
      });
      if (res.data?.success && res.data.data) {
        setReportData(res.data.data);
        return res.data.data;
      }
      toastError('Gagal memuat data laporan');
      return null;
    } catch (err) {
      toastError(err.response?.data?.message || 'Gagal memuat laporan keuangan');
      return null;
    } finally {
      setLoading(false);
    }
  }, [selectedKategori, dari, sampai, sekolah, asrama, santriId, metode, statusFilter, formatLap]);

  const handlePreviewInline = async () => {
    const data = await fetchReportData();
    if (data) {
      setShowInlinePreview(true);
    }
  };

  const openPrintWindow = (dataObj) => {
    const { reportTitle, periodeStr, filterSubline, tableHtml } = buildReportTableHtml(
      selectedKategori,
      dataObj,
      { dari, sampai, sekolah, asrama, metode }
    );

    const win = window.open('', '_blank', 'width=1140,height=780');
    if (!win) {
      toastError('Pop-up diblokir browser. Izinkan pop-up untuk membuka hasil laporan.');
      return;
    }

    const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(reportTitle)} - Pondok Pesantren Nurul Wafa</title>
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: Arial, Helvetica, sans-serif;
      color: #0f172a;
      background: #ffffff;
      margin: 18px 22px;
      font-size: 11px;
    }
    .toolbar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 10px 14px;
      background: #f1f5f9;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      margin-bottom: 16px;
    }
    .toolbar button {
      border: none;
      border-radius: 6px;
      padding: 7px 14px;
      font-weight: 700;
      font-size: 12px;
      cursor: pointer;
    }
    .btn-print { background: #0b4c7c; color: #ffffff; }
    .btn-close { background: #e2e8f0; color: #334155; margin-left: 6px; }
    .doc-title {
      font-size: 14px;
      font-weight: 800;
      text-transform: uppercase;
      margin: 0;
      color: #0f172a;
    }
    .doc-sub {
      font-size: 11px;
      font-weight: 700;
      margin: 3px 0 10px;
      color: #1e293b;
      text-transform: uppercase;
    }
    .rpt-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 11px;
    }
    .rpt-table th {
      background: #0b4c7c;
      color: #ffffff;
      font-weight: 700;
      text-transform: uppercase;
      text-align: center;
      padding: 6px 8px;
      border: 1px solid #1e3a5f;
      font-size: 10.5px;
      letter-spacing: 0.2px;
    }
    .rpt-table td {
      border: 1px solid #475569;
      padding: 4.5px 7px;
      color: #0f172a;
      vertical-align: middle;
    }
    .rpt-table tbody tr:nth-child(even) {
      background: #f8fafc;
    }
    .rpt-table tfoot .total-row td {
      background: #e2e8f0;
      font-weight: 800;
      border-top: 2px solid #0f172a;
      padding: 6px 7px;
    }
    .tc { text-align: center; }
    .tr { text-align: right; }
    .bold { font-weight: 700; }
    .mono { font-family: Consolas, monospace; font-size: 10.5px; }
    .ttd-wrap {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 40px;
      margin-top: 30px;
      text-align: center;
      font-size: 11px;
      page-break-inside: avoid;
    }
    .ttd-space { height: 58px; }
    @media print {
      .toolbar { display: none !important; }
      body { margin: 8px 10px; }
      @page { size: landscape; margin: 10mm; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <div style="font-weight:700;color:#0b4c7c;">Preview Cetak Resmi • Pondok Pesantren Nurul Wafa</div>
    <div>
      <button class="btn-print" onclick="window.print()">Cetak / Simpan PDF</button>
      <button class="btn-close" onclick="window.close()">Tutup</button>
    </div>
  </div>

  <div class="doc-title">${escapeHtml(reportTitle)} — PONDOK PESANTREN NURUL WAFA</div>
  <div class="doc-sub">PERIODE : ${escapeHtml(periodeStr)}${filterSubline ? ` &nbsp;|&nbsp; ${escapeHtml(filterSubline)}` : ''}</div>

  ${tableHtml}

  <div class="ttd-wrap">
    <div>
      <div>Mengetahui,</div>
      <div><strong>Pimpinan / Pengasuh Pesantren</strong></div>
      <div class="ttd-space"></div>
      <div>( ________________________________ )</div>
    </div>
    <div>
      <div>Dicetak pada ${escapeHtml(formatDateId(new Date()))}</div>
      <div><strong>Bendahara Pesantren</strong></div>
      <div class="ttd-space"></div>
      <div>( ________________________________ )</div>
    </div>
  </div>
</body>
</html>`;

    win.document.write(html);
    win.document.close();
    win.focus();
  };

  const handleOpenCetak = async () => {
    const data = await fetchReportData();
    if (data) {
      setShowInlinePreview(true);
      openPrintWindow(data);
    }
  };

  const handleExportExcel = async () => {
    const data = reportData || (await fetchReportData());
    if (!data) return;

    const { reportTitle, periodeStr, filterSubline, tableHtml } = buildReportTableHtml(
      selectedKategori,
      data,
      { dari, sampai, sekolah, asrama, metode }
    );

    const xlsHtml = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
      <head>
        <meta charset="utf-8" />
        <style>
          table { border-collapse: collapse; font-family: Arial; font-size: 11pt; }
          th { background: #0b4c7c; color: #ffffff; font-weight: bold; border: 1px solid #334155; padding: 6px; text-align: center; }
          td { border: 1px solid #64748b; padding: 5px; }
          .total-row td { background: #e2e8f0; font-weight: bold; }
          .tr { text-align: right; }
          .tc { text-align: center; }
          .bold { font-weight: bold; }
        </style>
      </head>
      <body>
        <h3 style="margin:0;">${escapeHtml(reportTitle)} - PONDOK PESANTREN NURUL WAFA</h3>
        <p style="margin:4px 0 10px;">PERIODE: ${escapeHtml(periodeStr)}${filterSubline ? ` | ${escapeHtml(filterSubline)}` : ''}</p>
        ${tableHtml}
      </body>
      </html>
    `;

    const blob = new Blob(['\uFEFF' + xlsHtml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `laporan-${selectedKategori}-${dari || 'all'}_${sampai || 'all'}.xls`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toastSuccess('File Excel (.xls) berhasil diunduh');
  };

  const showDimSekolah = ['rekap_santri', 'pembayaran', 'per_pos', 'piutang', 'tabungan'].includes(selectedKategori);
  const showDimAsrama = ['rekap_santri', 'pembayaran', 'per_pos', 'piutang', 'tabungan', 'infak'].includes(selectedKategori);
  const showDimSantri = ['rekap_santri', 'pembayaran', 'piutang', 'tabungan', 'infak'].includes(selectedKategori);
  const showMetodeFilter = ['rekap_santri', 'pembayaran', 'kas_besar', 'per_pos', 'tabungan', 'infak'].includes(selectedKategori);
  const showStatusFilter = ['pembayaran', 'setoran', 'infak'].includes(selectedKategori);

  const previewRendered = useMemo(() => {
    if (!showInlinePreview || !reportData) return null;
    return buildReportTableHtml(selectedKategori, reportData, { dari, sampai, sekolah, asrama, metode });
  }, [showInlinePreview, reportData, selectedKategori, dari, sampai, sekolah, asrama, metode]);

  return (
    <div>
      {/* 1. HEADER STRIP STANDAR */}
      <div className="page-title-strip">
        <div className="page-title-left">
          <BarChart3 size={22} className="page-title-icon" style={{ color: '#0b4c7c' }} />
          <div>
            <h2>Laporan Keuangan</h2>
            <p>
              Filter dan cetak dokumen resmi rekap pembayaran, kas besar, piutang santri, setoran fisik, tabungan &amp; infak
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-outline" onClick={handlePreviewInline} disabled={loading}>
            <RotateCw size={13} className={loading ? 'animate-spin' : ''} /> Muat Data
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleOpenCetak}
            disabled={loading}
            style={{ background: '#0b4c7c', borderColor: '#0b4c7c' }}
          >
            <Printer size={14} /> Cetak Laporan
          </button>
        </div>
      </div>

      {/* 2. LAYOUT 2 KOLOM ALA CONTOH: KATEGORI KIRI + PANEL FILTER KANAN */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(250px, 290px) minmax(0, 1fr)',
          gap: '18px',
          alignItems: 'start'
        }}
      >
        {/* KOLOM KIRI: KATEGORI LAPORAN */}
        <div
          style={{
            background: '#ffffff',
            borderRadius: '16px',
            border: '1px solid #cbd5e1',
            padding: '14px',
            boxShadow: '0 4px 16px rgba(15, 23, 42, 0.05)'
          }}
        >
          <div
            style={{
              fontSize: '0.68rem',
              fontWeight: 900,
              color: '#64748b',
              letterSpacing: '0.07em',
              textTransform: 'uppercase',
              marginBottom: '10px',
              paddingLeft: '4px'
            }}
          >
            KATEGORI LAPORAN
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
            {KATEGORI_LAPORAN.map((item) => {
              const IconComp = item.icon;
              const isActive = selectedKategori === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    setSelectedKategori(item.key);
                    setStatusFilter('Semua');
                    setShowInlinePreview(false);
                  }}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '10px 11px',
                    borderRadius: '12px',
                    border: isActive ? '1.5px solid #0b4c7c' : '1px solid #e2e8f0',
                    background: isActive ? 'linear-gradient(135deg, #1d4ed8 0%, #0b4c7c 100%)' : '#f8fafc',
                    color: isActive ? '#ffffff' : '#0f172a',
                    cursor: 'pointer',
                    textAlign: 'left',
                    transition: 'all 0.15s ease',
                    boxShadow: isActive ? '0 6px 14px rgba(11, 76, 124, 0.25)' : 'none'
                  }}
                >
                  <div
                    style={{
                      width: '34px',
                      height: '34px',
                      borderRadius: '9px',
                      background: isActive ? 'rgba(255,255,255,0.2)' : item.bg,
                      color: isActive ? '#ffffff' : item.color,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0
                    }}
                  >
                    <IconComp size={17} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '0.8rem', fontWeight: 800, lineHeight: 1.2 }}>{item.title}</div>
                    <div
                      style={{
                        fontSize: '0.66rem',
                        color: isActive ? '#dbeafe' : '#64748b',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        marginTop: '2px'
                      }}
                    >
                      {item.desc}
                    </div>
                  </div>
                  {isActive && <ChevronRight size={15} color="#ffffff" style={{ flexShrink: 0 }} />}
                </button>
              );
            })}
          </div>
        </div>

        {/* KOLOM KANAN: PANEL FILTER DOKUMEN */}
        <div
          style={{
            background: '#ffffff',
            borderRadius: '16px',
            border: '1px solid #cbd5e1',
            padding: '20px 22px',
            boxShadow: '0 4px 16px rgba(15, 23, 42, 0.05)'
          }}
        >
          {/* Header Panel Filter */}
          <div style={{ borderBottom: '1px solid #e2e8f0', paddingBottom: '12px', marginBottom: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 900, color: '#0f172a', textTransform: 'uppercase', letterSpacing: '0.02em' }}>
                LAPORAN {activeKategoriObj.title.toUpperCase()}
              </h3>
              <p style={{ margin: '3px 0 0', fontSize: '0.75rem', color: '#64748b' }}>
                {activeKategoriObj.desc} — data diambil langsung secara realtime dari database pesantren.
              </p>
            </div>

            {/* Preset Periode Cepat */}
            <div style={{ display: 'inline-flex', gap: '4px', background: '#f1f5f9', padding: '4px', borderRadius: '9px' }}>
              {[
                { key: 'hari_ini', label: 'Hari Ini' },
                { key: 'bulan_ini', label: 'Bulan Ini' },
                { key: 'bulan_lalu', label: 'Bulan Lalu' },
                { key: 'tahun_ini', label: 'Tahun Ini' },
                { key: 'semua', label: 'Semua' }
              ].map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => handleSelectPreset(p.key)}
                  style={{
                    padding: '5px 9px',
                    borderRadius: '6px',
                    border: 'none',
                    background: preset === p.key ? '#0b4c7c' : 'transparent',
                    color: preset === p.key ? '#ffffff' : '#475569',
                    fontSize: '0.71rem',
                    fontWeight: 800,
                    cursor: 'pointer'
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Form Fields Bertingkat */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {showDimSekolah && (
              <div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.75rem', fontWeight: 800, color: '#334155', marginBottom: '5px' }}>
                  <School size={14} color="#0b4c7c" /> Jenjang Sekolah
                </label>
                <select
                  value={sekolah}
                  onChange={(e) => setSekolah(e.target.value)}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', border: '1.5px solid #cbd5e1', fontSize: '0.82rem', fontWeight: 600, background: '#f8fafc', color: '#0f172a' }}
                >
                  <option value="Semua">Semua Sekolah (SMP, SMA, SMK)</option>
                  <option value="SMP">SMP Nurul Wafa</option>
                  <option value="SMA">SMA Nurul Wafa</option>
                  <option value="SMK">SMK Nurul Wafa</option>
                </select>
              </div>
            )}

            {showDimAsrama && (
              <div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.75rem', fontWeight: 800, color: '#334155', marginBottom: '5px' }}>
                  <Building2 size={14} color="#0b4c7c" /> Asrama / Komplek
                </label>
                <select
                  value={asrama}
                  onChange={(e) => setAsrama(e.target.value)}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', border: '1.5px solid #cbd5e1', fontSize: '0.82rem', fontWeight: 600, background: '#f8fafc', color: '#0f172a' }}
                >
                  <option value="Semua">Semua Asrama</option>
                  {asramaList.map((a) => (
                    <option key={a.id} value={a.nama_asrama}>
                      {a.nama_asrama}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {showDimSantri && (
              <div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.75rem', fontWeight: 800, color: '#334155', marginBottom: '5px' }}>
                  <Users size={14} color="#0b4c7c" /> Santri
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.6fr', gap: '8px' }}>
                  <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                    <Search size={13} color="#94a3b8" style={{ position: 'absolute', left: '10px' }} />
                    <input
                      type="text"
                      placeholder="Ketik nama / NIS santri..."
                      value={santriFilterText}
                      onChange={(e) => setSantriFilterText(e.target.value)}
                      style={{ width: '100%', padding: '9px 10px 9px 30px', borderRadius: '10px', border: '1.5px solid #cbd5e1', fontSize: '0.8rem', background: '#ffffff', boxSizing: 'border-box' }}
                    />
                  </div>
                  <select
                    value={santriId}
                    onChange={(e) => setSantriId(e.target.value)}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', border: '1.5px solid #cbd5e1', fontSize: '0.82rem', fontWeight: 600, background: '#f8fafc', color: '#0f172a' }}
                  >
                    <option value="">Semua Santri ({santriList.length} Santri)</option>
                    {filteredSantriOptions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nama_santri} ({s.nis || '-'}) {s.nama_sekolah ? `- ${s.nama_sekolah}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {/* 2 Kolom: Metode & Format/Status */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              {showMetodeFilter && (
                <div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.75rem', fontWeight: 800, color: '#334155', marginBottom: '5px' }}>
                    <Filter size={14} color="#0b4c7c" /> Metode Pembayaran
                  </label>
                  <select
                    value={metode}
                    onChange={(e) => setMetode(e.target.value)}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', border: '1.5px solid #cbd5e1', fontSize: '0.82rem', fontWeight: 600, background: '#f8fafc', color: '#0f172a' }}
                  >
                    <option value="Semua">Semua Metode (Tunai &amp; Transfer)</option>
                    <option value="Tunai">Kas Tunai Saja</option>
                    <option value="Transfer">Transfer Bank Saja</option>
                  </select>
                </div>
              )}

              <div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.75rem', fontWeight: 800, color: '#334155', marginBottom: '5px' }}>
                  <CheckCircle2 size={14} color="#0b4c7c" />
                  {showStatusFilter ? 'Status Transaksi / Approval' : 'Format Laporan'}
                </label>
                {showStatusFilter ? (
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', border: '1.5px solid #cbd5e1', fontSize: '0.82rem', fontWeight: 600, background: '#f8fafc', color: '#0f172a' }}
                  >
                    {selectedKategori === 'setoran' ? (
                      <>
                        <option value="Semua">Semua Status</option>
                        <option value="Disetujui">Disetujui Owner</option>
                        <option value="Menunggu Approval">Menunggu Approval</option>
                        <option value="Ditolak">Ditolak Owner</option>
                      </>
                    ) : (
                      <>
                        <option value="Berhasil">Berhasil / Sah Saja</option>
                        <option value="Semua">Semua Status</option>
                        <option value="Pending">Pending / Menunggu Verifikasi</option>
                        <option value="Ditolak">Ditolak</option>
                      </>
                    )}
                  </select>
                ) : (
                  <select
                    value={formatLap}
                    onChange={(e) => setFormatLap(e.target.value)}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', border: '1.5px solid #cbd5e1', fontSize: '0.82rem', fontWeight: 600, background: '#f8fafc', color: '#0f172a' }}
                  >
                    {selectedKategori === 'rekap_santri' ? (
                      <>
                        <option value="standar">Santri dengan Pembayaran Periode Ini</option>
                        <option value="semua_santri">Semua Santri (Termasuk Rp 0)</option>
                      </>
                    ) : (
                      <option value="standar">Standar (Tabel Lengkap)</option>
                    )}
                  </select>
                )}
              </div>
            </div>

            {/* 2 Kolom: Dari Tanggal & Sampai Tanggal */}
            {selectedKategori !== 'piutang' && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.75rem', fontWeight: 800, color: '#334155', marginBottom: '5px' }}>
                    <Calendar size={14} color="#0b4c7c" /> Dari Tanggal <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <input
                    type="date"
                    value={dari}
                    onChange={(e) => {
                      setPreset('custom');
                      setDari(e.target.value);
                    }}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', border: '1.5px solid #cbd5e1', fontSize: '0.82rem', fontWeight: 600, background: '#f8fafc', boxSizing: 'border-box' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.75rem', fontWeight: 800, color: '#334155', marginBottom: '5px' }}>
                    <Calendar size={14} color="#0b4c7c" /> Sampai Tanggal <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <input
                    type="date"
                    value={sampai}
                    onChange={(e) => {
                      setPreset('custom');
                      setSampai(e.target.value);
                    }}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', border: '1.5px solid #cbd5e1', fontSize: '0.82rem', fontWeight: 600, background: '#f8fafc', boxSizing: 'border-box' }}
                  />
                </div>
              </div>
            )}

            {/* Action Buttons Footer */}
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', paddingTop: '10px', borderTop: '1px solid #e2e8f0', marginTop: '4px' }}>
              <button
                type="button"
                onClick={handleOpenCetak}
                disabled={loading}
                style={{
                  flex: '1 1 200px',
                  padding: '11px 18px',
                  borderRadius: '10px',
                  border: 'none',
                  background: 'linear-gradient(135deg, #1d4ed8 0%, #0b4c7c 100%)',
                  color: '#ffffff',
                  fontSize: '0.84rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  boxShadow: '0 6px 14px rgba(11, 76, 124, 0.25)'
                }}
              >
                <Printer size={16} />
                {loading ? 'Memproses Laporan...' : 'Cetak / Buka Hasil Laporan'}
              </button>

              <button
                type="button"
                onClick={handleExportExcel}
                disabled={loading}
                style={{
                  padding: '11px 16px',
                  borderRadius: '10px',
                  border: 'none',
                  background: '#059669',
                  color: '#ffffff',
                  fontSize: '0.82rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '7px'
                }}
              >
                <Download size={15} />
                Export Excel (.xls)
              </button>

              <button
                type="button"
                onClick={handlePreviewInline}
                disabled={loading}
                style={{
                  padding: '11px 16px',
                  borderRadius: '10px',
                  border: '1.5px solid #cbd5e1',
                  background: '#ffffff',
                  color: '#0f172a',
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '7px'
                }}
              >
                <Eye size={15} color="#0b4c7c" />
                Lihat Preview di Halaman
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 3. INLINE PREVIEW HASIL LAPORAN (FORMAT CETAK RESMI #0b4c7c) */}
      {previewRendered && (
        <div
          style={{
            marginTop: '18px',
            background: '#ffffff',
            borderRadius: '14px',
            border: '1px solid #cbd5e1',
            padding: '18px 20px',
            boxShadow: '0 4px 16px rgba(15, 23, 42, 0.06)'
          }}
        >
          <style>{`
            .rpt-inline-wrap .rpt-table { width: 100%; border-collapse: collapse; font-size: 0.74rem; }
            .rpt-inline-wrap .rpt-table th { background: #0b4c7c; color: #ffffff; font-weight: 700; text-transform: uppercase; text-align: center; padding: 7px 8px; border: 1px solid #1e3a5f; font-size: 0.7rem; }
            .rpt-inline-wrap .rpt-table td { border: 1px solid #475569; padding: 5px 8px; color: #0f172a; vertical-align: middle; }
            .rpt-inline-wrap .rpt-table tbody tr:nth-child(even) { background: #f8fafc; }
            .rpt-inline-wrap .rpt-table tfoot .total-row td { background: #e2e8f0; font-weight: 800; border-top: 2px solid #0f172a; padding: 7px 8px; }
            .rpt-inline-wrap .tc { text-align: center; }
            .rpt-inline-wrap .tr { text-align: right; }
            .rpt-inline-wrap .bold { font-weight: 700; }
            .rpt-inline-wrap .mono { font-family: Consolas, monospace; font-size: 0.72rem; }
          `}</style>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
            <div>
              <div style={{ fontSize: '0.92rem', fontWeight: 900, color: '#0f172a', textTransform: 'uppercase' }}>
                {previewRendered.reportTitle}
              </div>
              <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#475569', marginTop: '2px' }}>
                PERIODE : {previewRendered.periodeStr}
                {previewRendered.filterSubline ? `  •  ${previewRendered.filterSubline}` : ''}
              </div>
            </div>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => openPrintWindow(reportData)}
                style={{ background: '#0b4c7c', borderColor: '#0b4c7c' }}
              >
                <Printer size={14} /> Cetak / Simpan PDF
              </button>
              <button
                type="button"
                className="btn btn-outline"
                onClick={handleExportExcel}
                style={{ color: '#047857', borderColor: '#a7f3d0', background: '#ecfdf5', fontWeight: 700 }}
              >
                <Download size={14} /> Excel
              </button>
            </div>
          </div>

          <div
            className="rpt-inline-wrap"
            style={{ overflowX: 'auto' }}
            dangerouslySetInnerHTML={{ __html: previewRendered.tableHtml }}
          />
        </div>
      )}
    </div>
  );
}
