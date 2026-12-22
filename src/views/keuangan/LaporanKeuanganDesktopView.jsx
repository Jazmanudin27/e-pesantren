import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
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
  ChevronRight,
  ChevronDown,
  Calendar,
  School,
  Users,
  Filter,
  CheckCircle2,
  Search,
  X,
  Check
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
    key: 'matriks_ta',
    title: 'Rekap Pembayaran',
    desc: 'Rekap lintas tahun pelajaran (Ke-1..12)',
    icon: Calendar,
    color: '#991b1b',
    bg: '#fee2e2'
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

const MATRIKS_TA_COLORS = [
  '#1F3864',
  '#2F5597',
  '#385723',
  '#7F6000',
  '#4A235A',
  '#1B4F72'
];

const BULAN_TA_SHORT = [
  '',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun'
];

/**
 * Generator HTML Tabel Laporan Formal (Header Biru Tua #0b4c7c + Sub-Header Grouped + Border Tipis)
 */
const buildReportTableHtml = (kategori, data, filterInfo) => {
  const { dari, sampai, sekolah, metode, format, tahunAjaran, matriksFormat = 'nominal' } = filterInfo;
  const periodeStr =
    kategori === 'matriks_ta' || format === 'matriks_ta'
      ? tahunAjaran && tahunAjaran !== 'Semua'
        ? `TAHUN PELAJARAN ${tahunAjaran} (Ke-1 Juli s.d. Ke-12 Juni)`
        : `LINTAS TAHUN PELAJARAN${(data.matriksTahunAjaran?.tahunAjaranList || []).length > 0 ? ` (${data.matriksTahunAjaran.tahunAjaranList[0]} s.d. ${data.matriksTahunAjaran.tahunAjaranList[data.matriksTahunAjaran.tahunAjaranList.length - 1]})` : ''}`
      : dari && sampai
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

  if (kategori === 'matriks_ta') {
    const isStatusOnly = matriksFormat === 'status_lbl';
    reportTitle = isStatusOnly
      ? 'REKAP STATUS PEMBAYARAN IURAN MAKAN PER SANTRI (L / BL)'
      : 'REKAP PEMBAYARAN IURAN MAKAN PER SANTRI (LINTAS TAHUN PELAJARAN)';
    const matriks = data.matriksTahunAjaran || { tahunAjaranList: [], rows: [] };
    const taList = matriks.tahunAjaranList || [];
    const rows = matriks.rows || [];
    colCount = 3 + taList.length * 12 + 3;

    const topGroupHeaders = taList
      .map((ta, idx) => {
        const bg = MATRIKS_TA_COLORS[idx % MATRIKS_TA_COLORS.length];
        return `<th colspan="12" style="background:${bg};color:#ffffff;">TAHUN PELAJARAN ${escapeHtml(ta)}</th>`;
      })
      .join('');

    const subHeaders = taList
      .map((ta, idx) => {
        const bg = MATRIKS_TA_COLORS[idx % MATRIKS_TA_COLORS.length];
        return Array.from({ length: 12 }, (_, i) => {
          const ke = i + 1;
          return `<th title="${BULAN_TA_SHORT[ke]}" style="background:${bg};color:#ffffff;">Ke-${ke}</th>`;
        }).join('');
      })
      .join('');

    theadHtml = `
      <tr>
        <th rowspan="2" style="background:#17202A;color:#ffffff;">ID</th>
        <th rowspan="2" style="background:#17202A;color:#ffffff;min-width:170px;">NAMA SANTRI (SISTEM)</th>
        <th rowspan="2" style="background:#17202A;color:#ffffff;">THN MASUK</th>
        ${topGroupHeaders}
        ${isStatusOnly
          ? `
            <th rowspan="2" style="background:#0E6251;color:#ffffff;min-width:58px;">JML L</th>
            <th rowspan="2" style="background:#991B1B;color:#ffffff;min-width:58px;">JML BL</th>
            <th rowspan="2" style="background:#0E6251;color:#ffffff;min-width:72px;">TOTAL BLN</th>
          `
          : `
            <th rowspan="2" style="background:#0E6251;color:#ffffff;min-width:95px;">TOTAL LUNAS (Rp)</th>
            <th rowspan="2" style="background:#991B1B;color:#ffffff;min-width:95px;">BELUM BAYAR (Rp)</th>
            <th rowspan="2" style="background:#0E6251;color:#ffffff;min-width:95px;">TOTAL (Rp)</th>
          `}
      </tr>
      <tr>
        ${subHeaders}
      </tr>
    `;

    if (isStatusOnly) {
      const colL = {};
      const colBL = {};
      let grandL = 0;
      let grandBL = 0;

      tbodyHtml = rows
        .map((r, rIdx) => {
          const isZebra = rIdx % 2 === 1;
          const rowBgCls = isZebra ? 'mz' : '';
          let rowL = 0;
          let rowBL = 0;

          const cellsHtml = taList
            .map((ta) =>
              Array.from({ length: 12 }, (_, i) => {
                const ke = i + 1;
                const ck = `${ta}|${ke}`;
                const cell = r.cells?.[ck];
                if (!cell || !cell.n) {
                  return `<td class="${rowBgCls}"></td>`;
                }
                if (cell.u) {
                  rowBL += 1;
                  colBL[ck] = (colBL[ck] || 0) + 1;
                  return `<td class="tc bold mu">BL</td>`;
                }
                rowL += 1;
                colL[ck] = (colL[ck] || 0) + 1;
                return `<td class="tc bold ml ${rowBgCls}">L</td>`;
              }).join('')
            )
            .join('');

          grandL += rowL;
          grandBL += rowBL;
          const rowTotal = rowL + rowBL;

          return `
            <tr>
              <td class="tc ${rowBgCls}">${r.santri_id}</td>
              <td class="bold nw ${rowBgCls}">${escapeHtml(r.nama_santri)}</td>
              <td class="tc ${rowBgCls}">${escapeHtml(r.tahun_masuk || '')}</td>
              ${cellsHtml}
              <td class="tc bold ml ${rowBgCls}">${rowL || ''}</td>
              <td class="tc bold ${rowBL > 0 ? 'mu' : rowBgCls}">${rowBL || ''}</td>
              <td class="tc bold ${rowBgCls}">${rowTotal || ''}</td>
            </tr>
          `;
        })
        .join('');

      if (rows.length > 0) {
        const footColSumsHtml = taList
          .map((ta) =>
            Array.from({ length: 12 }, (_, i) => {
              const ck = `${ta}|${i + 1}`;
              const cL = colL[ck] || 0;
              const cBL = colBL[ck] || 0;
              if (!cL && !cBL) return `<td class="tc"></td>`;
              return `<td class="tc nw">${cL}L/${cBL}BL</td>`;
            }).join('')
          )
          .join('');

        tfootHtml = `
          <tr class="total-row">
            <td colspan="3" class="tr">TOTAL KESELURUHAN (${rows.length} SANTRI)</td>
            ${footColSumsHtml}
            <td class="tc">${grandL}</td>
            <td class="tc">${grandBL}</td>
            <td class="tc">${grandL + grandBL}</td>
          </tr>
        `;
      }
    } else {
      const colSums = {};
      let grandLunas = 0;
      let grandBelum = 0;
      let grandTotal = 0;

      tbodyHtml = rows
        .map((r, rIdx) => {
          const isZebra = rIdx % 2 === 1;
          const rowBgCls = isZebra ? 'mz' : '';
          grandLunas += Number(r.total_lunas || 0);
          grandBelum += Number(r.total_belum_lunas || 0);
          grandTotal += Number(r.total_nominal || 0);

          const cellsHtml = taList
            .map((ta) =>
              Array.from({ length: 12 }, (_, i) => {
                const ke = i + 1;
                const ck = `${ta}|${ke}`;
                const cell = r.cells?.[ck];
                if (!cell || !cell.n) {
                  return `<td class="${rowBgCls}"></td>`;
                }
                colSums[ck] = (colSums[ck] || 0) + Number(cell.n || 0);
                const cls = cell.u ? 'mu' : rowBgCls;
                return `<td class="num ${cls}">${formatAngka(cell.n)}</td>`;
              }).join('')
            )
            .join('');

          return `
            <tr>
              <td class="tc ${rowBgCls}">${r.santri_id}</td>
              <td class="bold nw ${rowBgCls}">${escapeHtml(r.nama_santri)}</td>
              <td class="tc ${rowBgCls}">${escapeHtml(r.tahun_masuk || '')}</td>
              ${cellsHtml}
              <td class="num bold ${rowBgCls}">${formatAngka(r.total_lunas, true)}</td>
              <td class="num bold ${Number(r.total_belum_lunas || 0) > 0 ? 'mu' : rowBgCls}">${formatAngka(r.total_belum_lunas, true)}</td>
              <td class="num bold ${rowBgCls}">${formatAngka(r.total_nominal, true)}</td>
            </tr>
          `;
        })
        .join('');

      if (rows.length > 0) {
        const footColSumsHtml = taList
          .map((ta) =>
            Array.from({ length: 12 }, (_, i) => {
              const ck = `${ta}|${i + 1}`;
              return `<td class="num">${formatAngka(colSums[ck] || 0, true)}</td>`;
            }).join('')
          )
          .join('');

        tfootHtml = `
          <tr class="total-row">
            <td colspan="3" class="tr">TOTAL KESELURUHAN (${rows.length} SANTRI)</td>
            ${footColSumsHtml}
            <td class="num">${formatAngka(grandLunas)}</td>
            <td class="num">${formatAngka(grandBelum)}</td>
            <td class="num">${formatAngka(grandTotal)}</td>
          </tr>
        `;
      }
    }
  } else if (kategori === 'rekap_santri') {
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
  if (kategori !== 'matriks_ta' && metode && metode !== 'Semua') filterChips.push(`METODE : ${metode}`);
  if (kategori === 'matriks_ta') {
    filterChips.push(
      matriksFormat === 'status_lbl'
        ? 'L = LUNAS • BL (MERAH) = BELUM LUNAS'
        : 'MERAH = TAGIHAN BELUM DIBAYAR • PUTIH/ABU = LUNAS'
    );
  }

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

function SearchableSelect({
  value,
  onChange,
  options = [],
  placeholder = 'Pilih...',
  searchPlaceholder = 'Cari opsi...',
  maxVisible = 150
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
        setQuery('');
      }
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

  useEffect(() => {
    if (open) {
      setTimeout(() => {
        inputRef.current?.focus();
      }, 10);
    }
  }, [open]);

  const selectedObj = useMemo(
    () => options.find((o) => String(o.value) === String(value)),
    [options, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => {
      const lbl = String(o.label || '').toLowerCase();
      const kw = String(o.keywords || '').toLowerCase();
      return lbl.includes(q) || kw.includes(q);
    });
  }, [options, query]);

  const visibleOptions = filtered.slice(0, maxVisible);

  return (
    <div ref={containerRef} style={{ position: 'relative', width: '100%' }}>
      <button
        type="button"
        onClick={() => {
          setOpen((prev) => !prev);
          if (open) setQuery('');
        }}
        style={{
          width: '100%',
          height: '31px',
          padding: '0 9px',
          borderRadius: '7px',
          border: open ? '1px solid #0b4c7c' : '1px solid #cbd5e1',
          fontSize: '0.74rem',
          fontWeight: 600,
          background: '#f8fafc',
          color: '#0f172a',
          outline: 'none',
          boxSizing: 'border-box',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '6px',
          cursor: 'pointer',
          textAlign: 'left'
        }}
      >
        <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {selectedObj ? selectedObj.label : placeholder}
        </span>
        <ChevronDown
          size={13}
          color="#64748b"
          style={{
            flexShrink: 0,
            transform: open ? 'rotate(180deg)' : 'rotate(0deg)',
            transition: 'transform 0.15s ease'
          }}
        />
      </button>

      {open && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            right: 0,
            zIndex: 80,
            background: '#ffffff',
            borderRadius: '8px',
            border: '1px solid #cbd5e1',
            boxShadow: '0 10px 24px rgba(15, 23, 42, 0.14)',
            overflow: 'hidden'
          }}
        >
          <div style={{ padding: '6px', borderBottom: '1px solid #f1f5f9' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: '6px',
                padding: '0 8px',
                height: '28px'
              }}
            >
              <Search size={12} color="#94a3b8" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                style={{
                  flex: 1,
                  border: 'none',
                  outline: 'none',
                  background: 'transparent',
                  fontSize: '0.72rem',
                  color: '#0f172a'
                }}
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: 0, display: 'flex' }}
                >
                  <X size={12} />
                </button>
              )}
            </div>
          </div>

          <div style={{ maxHeight: '190px', overflowY: 'auto', padding: '4px' }}>
            {visibleOptions.length === 0 ? (
              <div style={{ padding: '12px 8px', textAlign: 'center', fontSize: '0.72rem', color: '#94a3b8' }}>
                Tidak ditemukan
              </div>
            ) : (
              visibleOptions.map((opt) => {
                const isSelected = String(opt.value) === String(value);
                return (
                  <button
                    key={String(opt.value)}
                    type="button"
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                      setQuery('');
                    }}
                    style={{
                      width: '100%',
                      padding: '6px 8px',
                      borderRadius: '6px',
                      border: 'none',
                      background: isSelected ? '#e0f2fe' : 'transparent',
                      color: isSelected ? '#0b4c7c' : '#334155',
                      fontSize: '0.73rem',
                      fontWeight: isSelected ? 700 : 500,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '6px',
                      cursor: 'pointer',
                      textAlign: 'left'
                    }}
                  >
                    <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {opt.label}
                    </span>
                    {isSelected && <Check size={12} color="#0b4c7c" style={{ flexShrink: 0 }} />}
                  </button>
                );
              })
            )}
            {filtered.length > maxVisible && (
              <div style={{ padding: '5px 8px', fontSize: '0.66rem', color: '#64748b', textAlign: 'center', borderTop: '1px solid #f1f5f9', marginTop: '2px' }}>
                Menampilkan {maxVisible} dari {filtered.length} — ketik untuk mencari...
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function LaporanKeuanganDesktopView() {
  const initialRange = useMemo(() => getPresetRange('bulan_ini'), []);
  const [selectedKategori, setSelectedKategori] = useState('rekap_santri');
  const [preset, setPreset] = useState('bulan_ini');
  const [dari, setDari] = useState(initialRange.dari);
  const [sampai, setSampai] = useState(initialRange.sampai);
  const [sekolah, setSekolah] = useState('Semua');
  const [santriId, setSantriId] = useState('');
  const [metode, setMetode] = useState('Semua');
  const [statusFilter, setStatusFilter] = useState('Semua');
  const [formatLap, setFormatLap] = useState('standar');
  const [tahunAjaran, setTahunAjaran] = useState('Semua');
  const [matriksFormat, setMatriksFormat] = useState('nominal');

  const [santriList, setSantriList] = useState([]);
  const [tahunAjaranList, setTahunAjaranList] = useState([]);

  const [loading, setLoading] = useState(false);

  // Muat opsi dropdown nyata (Santri & Tahun Ajaran) dari DB
  useEffect(() => {
    axios
      .get('/api/keuangan/admin/laporan-filter-options')
      .then((res) => {
        if (res.data?.success && res.data.data) {
          setSantriList(res.data.data.santriList || []);
          setTahunAjaranList(res.data.data.tahunAjaranList || []);
        }
      })
      .catch(() => { });
  }, []);

  const activeKategoriObj = useMemo(
    () => KATEGORI_LAPORAN.find((k) => k.key === selectedKategori) || KATEGORI_LAPORAN[0],
    [selectedKategori]
  );

  const sekolahOptions = useMemo(
    () => [
      { value: 'Semua', label: 'Semua Sekolah', keywords: 'semua smp sma smk kuliah' },
      { value: 'SMP', label: 'SMP Nurul Wafa', keywords: 'smp' },
      { value: 'SMA', label: 'SMA Nurul Wafa', keywords: 'sma' },
      { value: 'SMK', label: 'SMK Nurul Wafa', keywords: 'smk' },
      { value: 'Kuliah', label: 'Kuliah', keywords: 'kuliah mahasiswa' }
    ],
    []
  );

  const santriOptions = useMemo(
    () => [
      { value: '', label: `Semua Santri (${santriList.length} Santri)`, keywords: 'semua santri' },
      ...santriList.map((s) => ({
        value: String(s.id),
        label: `${s.nama_santri} (${s.nis || '-'})${s.nama_sekolah ? ` - ${s.nama_sekolah}` : ''}`,
        keywords: `${s.nama_santri || ''} ${s.nis || ''} ${s.nama_sekolah || ''} ${s.nama_asrama || ''}`
      }))
    ],
    [santriList]
  );

  const metodeOptions = useMemo(
    () => [
      { value: 'Semua', label: 'Semua Metode', keywords: 'semua tunai transfer' },
      { value: 'Tunai', label: 'Kas Tunai Saja', keywords: 'tunai cash kas' },
      { value: 'Transfer', label: 'Transfer Bank Saja', keywords: 'transfer bank tf' }
    ],
    []
  );

  const statusOrFormatOptions = useMemo(() => {
    if (['pembayaran', 'setoran', 'infak'].includes(selectedKategori)) {
      if (selectedKategori === 'setoran') {
        return [
          { value: 'Semua', label: 'Semua Status', keywords: 'semua' },
          { value: 'Disetujui', label: 'Disetujui Owner', keywords: 'disetujui acc sah' },
          { value: 'Menunggu Approval', label: 'Menunggu Approval', keywords: 'menunggu pending' },
          { value: 'Ditolak', label: 'Ditolak Owner', keywords: 'ditolak reject' }
        ];
      }
      return [
        { value: 'Berhasil', label: 'Berhasil / Sah Saja', keywords: 'berhasil sah lunas' },
        { value: 'Semua', label: 'Semua Status', keywords: 'semua' },
        { value: 'Pending', label: 'Pending / Menunggu Verifikasi', keywords: 'pending menunggu' },
        { value: 'Ditolak', label: 'Ditolak', keywords: 'ditolak' }
      ];
    }
    if (selectedKategori === 'rekap_santri') {
      return [
        { value: 'standar', label: 'Santri dengan Pembayaran', keywords: 'standar bayar' },
        { value: 'semua_santri', label: 'Semua Santri (Termasuk Rp 0)', keywords: 'semua nol 0' }
      ];
    }
    return [{ value: 'standar', label: 'Standar (Tabel Lengkap)', keywords: 'standar tabel' }];
  }, [selectedKategori]);

  const tahunAjaranOptions = useMemo(() => {
    const defaults = ['2021-2022', '2022-2023', '2023-2024', '2024-2025', '2025-2026', '2026-2027'];
    const merged = Array.from(new Set([...(tahunAjaranList.length > 0 ? tahunAjaranList : defaults)])).sort((a, b) =>
      a.localeCompare(b)
    );
    return [
      { value: 'Semua', label: `Semua Tahun Ajaran (${merged.length} TA)`, keywords: 'semua all lintas' },
      ...merged.map((ta) => ({
        value: ta,
        label: `Tahun Pelajaran ${ta}`,
        keywords: `${ta} ta tahun pelajaran ajaran`
      }))
    ];
  }, [tahunAjaranList]);

  const matriksFormatOptions = useMemo(
    () => [
      { value: 'nominal', label: 'Format 1 — Dengan Nominal (Rp)', keywords: 'format 1 nominal rupiah angka' },
      { value: 'status_lbl', label: 'Format 2 — Tanpa Nominal (L / BL)', keywords: 'format 2 status l bl lunas belum' }
    ],
    []
  );

  const isMatriksTaMode = selectedKategori === 'matriks_ta';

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
          santri_id: santriId,
          metode,
          status: statusFilter,
          format: isMatriksTaMode ? 'matriks_ta' : formatLap,
          tahun_ajaran: tahunAjaran
        }
      });
      if (res.data?.success && res.data.data) {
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
  }, [selectedKategori, isMatriksTaMode, dari, sampai, sekolah, santriId, metode, statusFilter, formatLap, tahunAjaran]);

  const openPrintWindow = (dataObj, existingWin = null) => {
    const { reportTitle, periodeStr, filterSubline, tableHtml } = buildReportTableHtml(
      selectedKategori,
      dataObj,
      { dari, sampai, sekolah, metode, format: formatLap, tahunAjaran, matriksFormat }
    );

    const win = existingWin || window.open('', '_blank');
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
      margin: ${isMatriksTaMode ? '10px 12px' : '18px 22px'};
      font-size: ${isMatriksTaMode ? '9.5px' : '11px'};
    }
    .doc-title {
      font-size: ${isMatriksTaMode ? '13px' : '14px'};
      font-weight: 800;
      text-transform: uppercase;
      margin: 0;
      color: #0f172a;
    }
    .doc-sub {
      font-size: ${isMatriksTaMode ? '10px' : '11px'};
      font-weight: 700;
      margin: 3px 0 8px;
      color: #1e293b;
      text-transform: uppercase;
    }
    .rpt-table {
      width: ${isMatriksTaMode ? 'max-content' : '100%'};
      min-width: 100%;
      border-collapse: collapse;
      font-size: ${isMatriksTaMode ? '9.5px' : '11px'};
    }
    .rpt-table th {
      background: #0b4c7c;
      color: #ffffff;
      font-weight: 700;
      text-transform: uppercase;
      text-align: center;
      padding: ${isMatriksTaMode ? '4px 5px' : '6px 8px'};
      border: 1px solid #1e3a5f;
      font-size: ${isMatriksTaMode ? '9px' : '10.5px'};
      letter-spacing: 0.2px;
      white-space: nowrap;
    }
    .rpt-table td {
      border: 1px solid ${isMatriksTaMode ? '#cbd5e1' : '#475569'};
      padding: ${isMatriksTaMode ? '3px 5px' : '4.5px 7px'};
      color: #0f172a;
      vertical-align: middle;
    }
    .rpt-table tbody tr:nth-child(even) {
      background: #f8fafc;
    }
    .rpt-table td.mz { background: #f8f9f9; }
    .rpt-table td.ml { color: #047857; }
    .rpt-table td.mu { background: #ffc7ce; color: #9c0006; }
    .rpt-table td.num { text-align: right; white-space: nowrap; }
    .rpt-table td.nw { white-space: nowrap; }
    .rpt-table tfoot .total-row td {
      background: #d9e1f2;
      font-weight: 800;
      border-top: 2px solid #0f172a;
      padding: ${isMatriksTaMode ? '5px 5px' : '6px 7px'};
    }
    .tc { text-align: center; }
    .tr { text-align: right; }
    .bold { font-weight: 700; }
    .mono { font-family: Consolas, monospace; font-size: 10.5px; }
    .legend { font-size: 10px; margin-bottom: 6px; display: flex; gap: 12px; align-items: center; }
    .sw { display: inline-block; width: 11px; height: 11px; border: 1px solid #64748b; vertical-align: middle; margin-right: 4px; }
    @media print {
      body { margin: 6px; }
      @page { size: landscape; margin: ${isMatriksTaMode ? '5mm' : '10mm'}; }
    }
  </style>
</head>
<body>
  <div class="doc-title">${escapeHtml(reportTitle)} — PONDOK PESANTREN NURUL WAFA</div>
  <div class="doc-sub">PERIODE : ${escapeHtml(periodeStr)}${filterSubline ? ` &nbsp;|&nbsp; ${escapeHtml(filterSubline)}` : ''}</div>
  ${isMatriksTaMode
    ? matriksFormat === 'status_lbl'
      ? '<div class="legend"><span><i class="sw" style="background:#ffc7ce;border-color:#fca5a5;"></i>BL = Belum Lunas</span><span><i class="sw" style="background:#ffffff;"></i>L = Lunas</span></div>'
      : '<div class="legend"><span><i class="sw" style="background:#ffc7ce;border-color:#fca5a5;"></i>Belum Dibayar / Tagihan</span><span><i class="sw" style="background:#ffffff;"></i>Lunas</span></div>'
    : ''}

  ${tableHtml}
</body>
</html>`;

    win.document.open();
    win.document.write(html);
    win.document.close();
    win.focus();
  };

  const handleOpenCetak = async () => {
    const win = window.open('', '_blank');
    if (win) {
      win.document.open();
      win.document.write(
        '<!doctype html><html><head><meta charset="utf-8" /><title>Memuat Laporan...</title></head><body style="font-family:Arial,sans-serif;padding:24px;color:#475569;">Memuat dokumen laporan...</body></html>'
      );
      win.document.close();
    }
    const data = await fetchReportData();
    if (data) {
      openPrintWindow(data, win);
    } else if (win && !win.closed) {
      win.close();
    }
  };

  const handleExportExcel = async () => {
    const data = await fetchReportData();
    if (!data) return;

    const { reportTitle, periodeStr, filterSubline, tableHtml } = buildReportTableHtml(
      selectedKategori,
      data,
      { dari, sampai, sekolah, metode, format: formatLap, tahunAjaran, matriksFormat }
    );

    const xlsHtml = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
      <head>
        <meta charset="utf-8" />
        <style>
          table { border-collapse: collapse; font-family: Arial; font-size: ${isMatriksTaMode ? '9.5pt' : '11pt'}; }
          th { background: #0b4c7c; color: #ffffff; font-weight: bold; border: 1px solid #334155; padding: ${isMatriksTaMode ? '4px 6px' : '6px'}; text-align: center; }
          td { border: 1px solid #94a3b8; padding: ${isMatriksTaMode ? '3px 5px' : '5px'}; }
          td.mz { background: #f8f9f9; }
          td.ml { color: #047857; }
          td.mu { background: #ffc7ce; color: #9c0006; }
          td.num { text-align: right; mso-number-format:"\\#\\,\\#\\#0"; }
          td.nw { white-space: nowrap; }
          .total-row td { background: #d9e1f2; font-weight: bold; border-top: 2px solid #17202a; }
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
    a.download = isMatriksTaMode
      ? `rekap-pembayaran-${matriksFormat === 'status_lbl' ? 'L-BL' : 'nominal'}-TA-${tahunAjaran === 'Semua' ? 'semua' : tahunAjaran}.xls`
      : `laporan-${selectedKategori}-${dari || 'all'}_${sampai || 'all'}.xls`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toastSuccess('File Excel (.xls) berhasil diunduh');
  };

  const showDimSekolah = ['rekap_santri', 'pembayaran', 'matriks_ta', 'per_pos', 'piutang', 'tabungan'].includes(selectedKategori);
  const showDimSantri = ['rekap_santri', 'pembayaran', 'matriks_ta', 'piutang', 'tabungan', 'infak'].includes(selectedKategori);
  const showMetodeFilter = !isMatriksTaMode && ['rekap_santri', 'pembayaran', 'kas_besar', 'per_pos', 'tabungan', 'infak'].includes(selectedKategori);
  const showStatusFilter = ['pembayaran', 'setoran', 'infak'].includes(selectedKategori);

  const compactLabelStyle = {
    display: 'flex',
    alignItems: 'center',
    gap: '4px',
    fontSize: '0.67rem',
    fontWeight: 700,
    color: '#475569',
    marginBottom: '3px'
  };

  const compactInputStyle = {
    width: '100%',
    height: '31px',
    padding: '0 9px',
    borderRadius: '7px',
    border: '1px solid #cbd5e1',
    fontSize: '0.74rem',
    fontWeight: 600,
    background: '#f8fafc',
    color: '#0f172a',
    outline: 'none',
    boxSizing: 'border-box'
  };

  return (
    <div style={{ padding: '2px 0' }}>
      {/* 1. COMPACT TOP HEADER */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', gap: '8px', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <div style={{
            width: '28px',
            height: '28px',
            borderRadius: '8px',
            background: '#e0f2fe',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0
          }}>
            <BarChart3 size={15} color="#0b4c7c" />
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: '0.92rem', fontWeight: 800, color: '#0f172a', lineHeight: 1.2 }}>
              Laporan Keuangan
            </h2>
            <p style={{ margin: 0, fontSize: '0.68rem', color: '#64748b', lineHeight: 1.25 }}>
              Filter, export &amp; cetak rekap resmi keuangan pesantren
            </p>
          </div>
        </div>
      </div>

      {/* 2. COMPACT 2-COLUMN LAYOUT */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '205px minmax(0, 1fr)',
          gap: '10px',
          alignItems: 'start'
        }}
      >
        {/* KOLOM KIRI: KATEGORI COMPACT */}
        <div
          style={{
            background: '#ffffff',
            borderRadius: '11px',
            border: '1px solid #e2e8f0',
            padding: '8px',
            boxShadow: '0 1px 4px rgba(15, 23, 42, 0.04)'
          }}
        >
          <div
            style={{
              fontSize: '0.62rem',
              fontWeight: 800,
              color: '#94a3b8',
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
              marginBottom: '5px',
              padding: '0 4px'
            }}
          >
            KATEGORI
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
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
                    setFormatLap('standar');
                  }}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '7px',
                    padding: '6px 8px',
                    borderRadius: '7px',
                    border: 'none',
                    background: isActive ? '#0b4c7c' : 'transparent',
                    color: isActive ? '#ffffff' : '#334155',
                    cursor: 'pointer',
                    textAlign: 'left',
                    transition: 'all 0.12s ease'
                  }}
                >
                  <div
                    style={{
                      width: '22px',
                      height: '22px',
                      borderRadius: '6px',
                      background: isActive ? 'rgba(255,255,255,0.18)' : item.bg,
                      color: isActive ? '#ffffff' : item.color,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0
                    }}
                  >
                    <IconComp size={13} />
                  </div>
                  <span style={{ fontSize: '0.73rem', fontWeight: 700, flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {item.title}
                  </span>
                  {isActive && <ChevronRight size={13} color="#ffffff" style={{ flexShrink: 0 }} />}
                </button>
              );
            })}
          </div>
        </div>

        {/* KOLOM KANAN: PANEL FILTER COMPACT (COL-6) */}
        <div
          style={{
            width: '100%',
            maxWidth: '560px',
            background: '#ffffff',
            borderRadius: '11px',
            border: '1px solid #e2e8f0',
            padding: '12px 14px',
            boxShadow: '0 1px 4px rgba(15, 23, 42, 0.04)'
          }}
        >
          {/* Header Panel Filter */}
          <div style={{
            borderBottom: '1px solid #f1f5f9',
            paddingBottom: '8px',
            marginBottom: '10px',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px'
          }}>
            <div>
              <h3 style={{ margin: 0, fontSize: '0.84rem', fontWeight: 800, color: '#0f172a' }}>
                {activeKategoriObj.title}
              </h3>
              <p style={{ margin: '1px 0 0', fontSize: '0.68rem', color: '#64748b' }}>
                {activeKategoriObj.desc}
              </p>
            </div>

            {/* Preset Periode Cepat (tampilkan semua Tahun Ajaran saat mode Matriks) */}
            {isMatriksTaMode ? (
              <div style={{ display: 'inline-flex', alignSelf: 'flex-start', gap: '2px', background: '#f1f5f9', padding: '3px', borderRadius: '7px', flexWrap: 'wrap' }}>
                {['Semua', ...tahunAjaranOptions.slice(1).map((o) => o.value)].map((taVal) => (
                  <button
                    key={taVal}
                    type="button"
                    onClick={() => setTahunAjaran(taVal)}
                    style={{
                      padding: '3px 8px',
                      borderRadius: '5px',
                      border: 'none',
                      background: tahunAjaran === taVal ? '#0b4c7c' : 'transparent',
                      color: tahunAjaran === taVal ? '#ffffff' : '#475569',
                      fontSize: '0.67rem',
                      fontWeight: 700,
                      cursor: 'pointer'
                    }}
                  >
                    {taVal === 'Semua' ? 'Semua TA' : taVal}
                  </button>
                ))}
              </div>
            ) : (
              <div style={{ display: 'inline-flex', alignSelf: 'flex-start', gap: '2px', background: '#f1f5f9', padding: '3px', borderRadius: '7px', flexWrap: 'wrap' }}>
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
                      padding: '3px 8px',
                      borderRadius: '5px',
                      border: 'none',
                      background: preset === p.key ? '#0b4c7c' : 'transparent',
                      color: preset === p.key ? '#ffffff' : '#475569',
                      fontSize: '0.67rem',
                      fontWeight: 700,
                      cursor: 'pointer'
                    }}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Form Ke Bawah Semua (Kecuali Dari & Sampai Tanggal Dibagi 2) */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {showDimSekolah && (
              <div>
                <label style={compactLabelStyle}>
                  <School size={12} color="#0b4c7c" /> Jenjang Sekolah
                </label>
                <SearchableSelect
                  value={sekolah}
                  onChange={setSekolah}
                  options={sekolahOptions}
                  placeholder="Semua Sekolah"
                  searchPlaceholder="Cari jenjang sekolah..."
                />
              </div>
            )}

            {showDimSantri && (
              <div>
                <label style={compactLabelStyle}>
                  <Users size={12} color="#0b4c7c" /> Santri
                </label>
                <SearchableSelect
                  value={santriId}
                  onChange={setSantriId}
                  options={santriOptions}
                  placeholder={`Semua Santri (${santriList.length} Santri)`}
                  searchPlaceholder="Ketik nama atau NIS santri..."
                />
              </div>
            )}

            {showMetodeFilter && (
              <div>
                <label style={compactLabelStyle}>
                  <Filter size={12} color="#0b4c7c" /> Metode Pembayaran
                </label>
                <SearchableSelect
                  value={metode}
                  onChange={setMetode}
                  options={metodeOptions}
                  placeholder="Semua Metode"
                  searchPlaceholder="Cari metode pembayaran..."
                />
              </div>
            )}

            {!isMatriksTaMode && (
              <div>
                <label style={compactLabelStyle}>
                  <CheckCircle2 size={12} color="#0b4c7c" />
                  {showStatusFilter ? 'Status Transaksi' : 'Format Laporan'}
                </label>
                <SearchableSelect
                  value={showStatusFilter ? statusFilter : formatLap}
                  onChange={showStatusFilter ? setStatusFilter : setFormatLap}
                  options={statusOrFormatOptions}
                  placeholder="Pilih..."
                  searchPlaceholder={showStatusFilter ? 'Cari status...' : 'Cari format...'}
                />
              </div>
            )}

            {isMatriksTaMode && (
              <>
                <div>
                  <label style={compactLabelStyle}>
                    <CheckCircle2 size={12} color="#0b4c7c" /> Format Laporan
                  </label>
                  <SearchableSelect
                    value={matriksFormat}
                    onChange={setMatriksFormat}
                    options={matriksFormatOptions}
                    placeholder="Pilih format..."
                    searchPlaceholder="Cari format..."
                  />
                </div>

                <div>
                  <label style={compactLabelStyle}>
                    <Calendar size={12} color="#0b4c7c" /> Tahun Ajaran
                  </label>
                  <SearchableSelect
                    value={tahunAjaran}
                    onChange={setTahunAjaran}
                    options={tahunAjaranOptions}
                    placeholder="Semua Tahun Ajaran"
                    searchPlaceholder="Cari tahun ajaran..."
                  />
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '5px', fontSize: '0.66rem', color: '#475569' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      <span style={{ width: '10px', height: '10px', borderRadius: '2px', background: '#ffc7ce', border: '1px solid #fca5a5', display: 'inline-block' }} />
                      {matriksFormat === 'status_lbl' ? 'BL (Merah) = Belum Lunas' : 'Merah = Belum Dibayar'}
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      <span style={{ width: '10px', height: '10px', borderRadius: '2px', background: '#ffffff', border: '1px solid #cbd5e1', display: 'inline-block' }} />
                      {matriksFormat === 'status_lbl' ? 'L = Lunas' : 'Putih/Abu = Lunas'}
                    </span>
                    <span>Ke-1..12 = Juli..Juni</span>
                  </div>
                </div>
              </>
            )}

            {selectedKategori !== 'piutang' && !isMatriksTaMode && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                <div>
                  <label style={compactLabelStyle}>
                    <Calendar size={12} color="#0b4c7c" /> Dari Tanggal <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <input
                    type="date"
                    value={dari}
                    onChange={(e) => {
                      setPreset('custom');
                      setDari(e.target.value);
                    }}
                    style={compactInputStyle}
                  />
                </div>
                <div>
                  <label style={compactLabelStyle}>
                    <Calendar size={12} color="#0b4c7c" /> Sampai Tanggal <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <input
                    type="date"
                    value={sampai}
                    onChange={(e) => {
                      setPreset('custom');
                      setSampai(e.target.value);
                    }}
                    style={compactInputStyle}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Action Buttons Footer Compact */}
          <div style={{
            display: 'flex',
            justifyContent: 'flex-end',
            alignItems: 'center',
            gap: '6px',
            flexWrap: 'wrap',
            marginTop: '10px',
            paddingTop: '10px',
            borderTop: '1px solid #f1f5f9'
          }}>
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={loading}
              style={{
                height: '31px',
                padding: '0 12px',
                borderRadius: '7px',
                border: 'none',
                background: '#059669',
                color: '#ffffff',
                fontSize: '0.73rem',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px'
              }}
            >
              <Download size={13} />
              Export Excel
            </button>

            <button
              type="button"
              onClick={handleOpenCetak}
              disabled={loading}
              style={{
                height: '31px',
                padding: '0 14px',
                borderRadius: '7px',
                border: 'none',
                background: '#0b4c7c',
                color: '#ffffff',
                fontSize: '0.73rem',
                fontWeight: 800,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px'
              }}
            >
              <Printer size={13} />
              {loading ? 'Memproses...' : 'Cetak Laporan'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
