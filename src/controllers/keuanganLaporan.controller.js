import pool from '../config/database.js';
import { sendSuccess, sendError } from '../utils/response.util.js';
import { getRingkasanKantongKas } from './keuangan.controller.js';

const BULAN_INDEX_MAP = {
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
  desember: 12
};

/**
 * Parse periode_bulan (mis. "Juli 2021") atau jatuh_tempo menjadi { taKey, taStart, ke }
 * dengan siklus Tahun Ajaran Indonesia: Ke-1 = Juli s.d. Ke-12 = Juni.
 */
const parsePeriodeToTahunAjaran = (periodeBulan = '', jatuhTempo = null) => {
  const raw = String(periodeBulan || '').trim().toLowerCase();
  let bulanNum = 0;
  let tahun = 0;

  if (raw) {
    const m = raw.match(/([a-z]+)\s+(\d{4})/);
    if (m && BULAN_INDEX_MAP[m[1]]) {
      bulanNum = BULAN_INDEX_MAP[m[1]];
      tahun = parseInt(m[2], 10);
    }
  }

  if ((!bulanNum || !tahun) && jatuhTempo) {
    const d = new Date(jatuhTempo);
    if (!Number.isNaN(d.getTime())) {
      bulanNum = d.getMonth() + 1;
      tahun = d.getFullYear();
    }
  }

  if (!bulanNum || !tahun || tahun < 2000 || tahun > 2100) return null;

  const taStart = bulanNum >= 7 ? tahun : tahun - 1;
  const ke = bulanNum >= 7 ? bulanNum - 6 : bulanNum + 6;
  return {
    taKey: `${taStart}-${taStart + 1}`,
    taStart,
    ke
  };
};

/**
 * GET /api/keuangan/admin/laporan-filter-options
 * Mengambil opsi filter nyata dari database: daftar asrama, daftar santri, dan daftar tahun ajaran.
 */
export const getLaporanFilterOptions = async (req, res) => {
  try {
    const [asramaRes, santriRes, periodeRes] = await Promise.all([
      pool.query('SELECT id, nama_asrama FROM asrama ORDER BY nama_asrama ASC').catch(() => [[]]),
      pool.query(`
        SELECT
          s.id,
          s.nis,
          s.nama_santri,
          COALESCE(sk.nama_sekolah, s.nama_sekolah, '') AS nama_sekolah,
          COALESCE(a.nama_asrama, '') AS nama_asrama
        FROM santri s
        LEFT JOIN sekolah sk ON s.sekolah_id = sk.id
        LEFT JOIN asrama a ON s.asrama_id = a.id
        WHERE (s.status IS NULL OR TRIM(s.status) = '' OR LOWER(TRIM(s.status)) = 'aktif')
        ORDER BY s.nama_santri ASC
        LIMIT 2000
      `).catch(() => [[]]),
      pool.query(`
        SELECT DISTINCT periode_bulan, YEAR(jatuh_tempo) AS thn_jt, MONTH(jatuh_tempo) AS bln_jt
        FROM keuangan_tagihan
        WHERE kategori = 'Bulanan'
      `).catch(() => [[]])
    ]);

    const taSet = new Set();
    for (const row of periodeRes?.[0] || []) {
      const jtFallback = row.thn_jt && row.bln_jt ? `${row.thn_jt}-${String(row.bln_jt).padStart(2, '0')}-10` : null;
      const parsed = parsePeriodeToTahunAjaran(row.periode_bulan, jtFallback);
      if (parsed) taSet.add(parsed.taKey);
    }
    const tahunAjaranList = Array.from(taSet).sort((a, b) => a.localeCompare(b));

    return sendSuccess(res, 'Opsi filter laporan berhasil dimuat', {
      asramaList: asramaRes?.[0] || [],
      santriList: santriRes?.[0] || [],
      tahunAjaranList
    });
  } catch (err) {
    return sendError(res, `Gagal memuat opsi filter laporan: ${err.message}`, 500);
  }
};

/**
 * GET /api/keuangan/admin/laporan-lengkap
 * Laporan Keuangan Terpadu Pesantren (Rekap Per Santri, Pembayaran, Kas Besar, Pemasukan per Pos,
 * Kartu Piutang, Setoran Kas, Tabungan Santri, Infak & Donasi).
 */
export const getLaporanKeuanganLengkap = async (req, res) => {
  try {
    const {
      dari = '',
      sampai = '',
      sekolah = 'Semua',
      metode = 'Semua',
      asrama = 'Semua',
      santri_id = '',
      status = 'Semua',
      format = 'standar',
      tahun_ajaran = 'Semua'
    } = req.query;

    const cleanDari = String(dari || '').trim().slice(0, 10);
    const cleanSampai = String(sampai || '').trim().slice(0, 10);
    const cleanSekolah = String(sekolah || 'Semua').trim();
    const cleanMetode = String(metode || 'Semua').trim();
    const cleanAsrama = String(asrama || 'Semua').trim();
    const cleanSantriId = String(santri_id || '').trim();
    const cleanStatus = String(status || 'Semua').trim();
    const cleanFormat = String(format || 'standar').trim();
    const cleanTahunAjaran = String(tahun_ajaran || 'Semua').trim();

    const appendSantriDimFilters = (whereArr, paramsArr, aliasSantri = 's', aliasSekolah = 'sk', aliasAsrama = 'a') => {
      if (cleanSekolah && cleanSekolah !== 'Semua') {
        whereArr.push(
          `(UPPER(COALESCE(${aliasSekolah}.jenjang, '')) = UPPER(?) OR UPPER(COALESCE(${aliasSantri}.nama_sekolah, '')) LIKE UPPER(?) OR UPPER(COALESCE(${aliasSekolah}.nama_sekolah, '')) LIKE UPPER(?))`
        );
        paramsArr.push(cleanSekolah, `%${cleanSekolah}%`, `%${cleanSekolah}%`);
      }
      if (cleanAsrama && cleanAsrama !== 'Semua') {
        whereArr.push(`${aliasAsrama}.nama_asrama = ?`);
        paramsArr.push(cleanAsrama);
      }
      if (cleanSantriId) {
        whereArr.push(`${aliasSantri}.id = ?`);
        paramsArr.push(cleanSantriId);
      }
    };

    // 1. Filter WHERE transaksi sah (keuangan_transaksi_pembayaran p)
    const trxWhere = ["p.status_pembayaran = 'Berhasil'"];
    const trxParams = [];
    if (cleanDari) {
      trxWhere.push('DATE(COALESCE(p.tanggal_bayar, p.created_at)) >= ?');
      trxParams.push(cleanDari);
    }
    if (cleanSampai) {
      trxWhere.push('DATE(COALESCE(p.tanggal_bayar, p.created_at)) <= ?');
      trxParams.push(cleanSampai);
    }
    appendSantriDimFilters(trxWhere, trxParams);
    if (cleanMetode === 'Tunai') {
      trxWhere.push("p.metode_pembayaran = 'Tunai'");
    } else if (cleanMetode === 'Transfer') {
      trxWhere.push("(p.metode_pembayaran = 'Transfer' OR LOWER(COALESCE(p.channel_pembayaran, '')) LIKE '%transfer%')");
    }
    const trxWhereSql = trxWhere.join(' AND ');

    // 1b. Filter daftar transaksi pembayaran (memperhatikan filter status jika dipilih)
    const trxListWhere = [];
    const trxListParams = [];
    if (cleanStatus && cleanStatus !== 'Semua') {
      trxListWhere.push('p.status_pembayaran = ?');
      trxListParams.push(cleanStatus);
    } else {
      trxListWhere.push("p.status_pembayaran IN ('Berhasil', 'Pending', 'Ditolak')");
    }
    if (cleanDari) {
      trxListWhere.push('DATE(COALESCE(p.tanggal_bayar, p.created_at)) >= ?');
      trxListParams.push(cleanDari);
    }
    if (cleanSampai) {
      trxListWhere.push('DATE(COALESCE(p.tanggal_bayar, p.created_at)) <= ?');
      trxListParams.push(cleanSampai);
    }
    appendSantriDimFilters(trxListWhere, trxListParams);
    if (cleanMetode === 'Tunai') {
      trxListWhere.push("p.metode_pembayaran = 'Tunai'");
    } else if (cleanMetode === 'Transfer') {
      trxListWhere.push("(p.metode_pembayaran = 'Transfer' OR LOWER(COALESCE(p.channel_pembayaran, '')) LIKE '%transfer%')");
    }
    const trxListWhereSql = trxListWhere.join(' AND ');

    // 1c. Filter transaksi rekap per santri (tanpa JOIN santri di subquery)
    const trxSantriWhere = ["p.status_pembayaran = 'Berhasil'"];
    const trxSantriParams = [];
    if (cleanDari) {
      trxSantriWhere.push('DATE(COALESCE(p.tanggal_bayar, p.created_at)) >= ?');
      trxSantriParams.push(cleanDari);
    }
    if (cleanSampai) {
      trxSantriWhere.push('DATE(COALESCE(p.tanggal_bayar, p.created_at)) <= ?');
      trxSantriParams.push(cleanSampai);
    }
    if (cleanMetode === 'Tunai') {
      trxSantriWhere.push("p.metode_pembayaran = 'Tunai'");
    } else if (cleanMetode === 'Transfer') {
      trxSantriWhere.push("(p.metode_pembayaran = 'Transfer' OR LOWER(COALESCE(p.channel_pembayaran, '')) LIKE '%transfer%')");
    }
    const trxSantriWhereSql = trxSantriWhere.join(' AND ');

    // 2. Filter WHERE Buku Kas Operasional
    const bukuWhere = ['1=1'];
    const bukuParams = [];
    if (cleanDari) {
      bukuWhere.push('DATE(tanggal) >= ?');
      bukuParams.push(cleanDari);
    }
    if (cleanSampai) {
      bukuWhere.push('DATE(tanggal) <= ?');
      bukuParams.push(cleanSampai);
    }
    if (cleanMetode === 'Tunai') {
      bukuWhere.push("(kantong_sumber = 'Kas Tunai' OR kantong_tujuan = 'Kas Tunai')");
    } else if (cleanMetode === 'Transfer') {
      bukuWhere.push("(kantong_sumber = 'Rekening Bank' OR kantong_tujuan = 'Rekening Bank')");
    }
    const bukuWhereSql = bukuWhere.join(' AND ');

    // 3. Filter WHERE Infak
    const infWhere = ['1=1'];
    const infParams = [];
    if (cleanStatus && cleanStatus !== 'Semua') {
      infWhere.push('it.status = ?');
      infParams.push(cleanStatus);
    } else {
      infWhere.push("it.status = 'Berhasil'");
    }
    if (cleanDari) {
      infWhere.push('DATE(it.tanggal_transaksi) >= ?');
      infParams.push(cleanDari);
    }
    if (cleanSampai) {
      infWhere.push('DATE(it.tanggal_transaksi) <= ?');
      infParams.push(cleanSampai);
    }
    if (cleanAsrama && cleanAsrama !== 'Semua') {
      infWhere.push('a.nama_asrama = ?');
      infParams.push(cleanAsrama);
    }
    if (cleanSantriId) {
      infWhere.push('s.id = ?');
      infParams.push(cleanSantriId);
    }
    if (cleanMetode === 'Tunai') {
      infWhere.push("LOWER(COALESCE(it.metode_pembayaran, 'tunai')) LIKE '%tunai%'");
    } else if (cleanMetode === 'Transfer') {
      infWhere.push("LOWER(COALESCE(it.metode_pembayaran, '')) LIKE '%transfer%'");
    }
    const infWhereSql = infWhere.join(' AND ');

    // 3b. Infak agregat berhasil (untuk ringkasan arus kas)
    const infAggWhere = ["status = 'Berhasil'"];
    const infAggParams = [];
    if (cleanDari) {
      infAggWhere.push('DATE(tanggal_transaksi) >= ?');
      infAggParams.push(cleanDari);
    }
    if (cleanSampai) {
      infAggWhere.push('DATE(tanggal_transaksi) <= ?');
      infAggParams.push(cleanSampai);
    }
    const infAggWhereSql = infAggWhere.join(' AND ');

    // 4. Filter WHERE Tabungan Santri
    const tabWhere = ['1=1'];
    const tabParams = [];
    if (cleanDari) {
      tabWhere.push('DATE(COALESCE(tt.tanggal_transaksi, tt.created_at)) >= ?');
      tabParams.push(cleanDari);
    }
    if (cleanSampai) {
      tabWhere.push('DATE(COALESCE(tt.tanggal_transaksi, tt.created_at)) <= ?');
      tabParams.push(cleanSampai);
    }
    appendSantriDimFilters(tabWhere, tabParams);
    if (cleanMetode === 'Tunai') {
      tabWhere.push("LOWER(COALESCE(tt.metode_pembayaran, 'tunai')) LIKE '%tunai%'");
    } else if (cleanMetode === 'Transfer') {
      tabWhere.push("LOWER(COALESCE(tt.metode_pembayaran, '')) LIKE '%transfer%'");
    }
    const tabWhereSql = tabWhere.join(' AND ');

    // 5. Filter WHERE Dimensi Santri & Tagihan
    const santriWhere = ['1=1'];
    const santriParams = [];
    appendSantriDimFilters(santriWhere, santriParams);
    const santriWhereSql = santriWhere.join(' AND ');

    // 6. Filter WHERE Setoran Kas
    const setoranWhere = ['1=1'];
    const setoranParams = [];
    if (cleanDari) {
      setoranWhere.push('tanggal_setoran >= ?');
      setoranParams.push(cleanDari);
    }
    if (cleanSampai) {
      setoranWhere.push('tanggal_setoran <= ?');
      setoranParams.push(cleanSampai);
    }
    if (cleanStatus && cleanStatus !== 'Semua') {
      setoranWhere.push('status_approval = ?');
      setoranParams.push(cleanStatus);
    }
    const setoranWhereSql = setoranWhere.join(' AND ');

    const [
      tagihanSummaryRes,
      rekapPosRes,
      rekapMetodeRes,
      bukuAggRes,
      rekapPengeluaranKatRes,
      daftarPengeluaranRes,
      daftarKasBesarRes,
      infakSummaryRes,
      daftarInfakRes,
      tabunganSummaryRes,
      daftarTabunganRes,
      rekapSekolahRes,
      daftarTransaksiRes,
      daftarTunggakanRes,
      santriMasterRes,
      trxBySantriRes,
      tagihanBySantriRes,
      daftarSetoranRes,
      kantong
    ] = await Promise.all([
      // 1. Pemasukan Tagihan Sah
      pool.query(
        `SELECT
           COALESCE(SUM(COALESCE(NULLIF(p.nominal_pokok, 0), p.total_bayar)), 0) AS pemasukan_tagihan,
           COUNT(*) AS jumlah_trx_tagihan,
           COALESCE(SUM(CASE WHEN p.metode_pembayaran = 'Tunai' THEN COALESCE(NULLIF(p.nominal_pokok, 0), p.total_bayar) ELSE 0 END), 0) AS pemasukan_tunai,
           COALESCE(SUM(CASE WHEN p.metode_pembayaran = 'Transfer' OR LOWER(COALESCE(p.channel_pembayaran, '')) LIKE '%transfer%' THEN COALESCE(NULLIF(p.nominal_pokok, 0), p.total_bayar) ELSE 0 END), 0) AS pemasukan_transfer,
           COALESCE(SUM(CASE WHEN p.metode_pembayaran NOT IN ('Tunai', 'Transfer') AND LOWER(COALESCE(p.channel_pembayaran, '')) NOT LIKE '%transfer%' THEN COALESCE(NULLIF(p.nominal_pokok, 0), p.total_bayar) ELSE 0 END), 0) AS pemasukan_lainnya
         FROM keuangan_transaksi_pembayaran p
         LEFT JOIN santri s ON p.santri_id = s.id
         LEFT JOIN sekolah sk ON s.sekolah_id = sk.id
         LEFT JOIN asrama a ON s.asrama_id = a.id
         WHERE ${trxWhereSql}`,
        trxParams
      ).catch(() => [[{ pemasukan_tagihan: 0, jumlah_trx_tagihan: 0, pemasukan_tunai: 0, pemasukan_transfer: 0, pemasukan_lainnya: 0 }]]),

      // 2. Pemasukan per Pos / Kategori Tagihan (dengan breakdown Tunai vs Transfer)
      pool.query(
        `SELECT
           t.kategori,
           t.judul_tagihan,
           COUNT(DISTINCT d.transaksi_id) AS jumlah_trx,
           COALESCE(SUM(CASE WHEN p.metode_pembayaran = 'Tunai' THEN d.nominal_alokasi ELSE 0 END), 0) AS total_tunai,
           COALESCE(SUM(CASE WHEN p.metode_pembayaran != 'Tunai' THEN d.nominal_alokasi ELSE 0 END), 0) AS total_transfer,
           COALESCE(SUM(d.nominal_alokasi), 0) AS total_nominal
         FROM keuangan_transaksi_detail d
         JOIN keuangan_transaksi_pembayaran p ON d.transaksi_id = p.id
         JOIN keuangan_tagihan t ON d.tagihan_id = t.id
         LEFT JOIN santri s ON p.santri_id = s.id
         LEFT JOIN sekolah sk ON s.sekolah_id = sk.id
         LEFT JOIN asrama a ON s.asrama_id = a.id
         WHERE ${trxWhereSql}
         GROUP BY t.kategori, t.judul_tagihan
         ORDER BY total_nominal DESC`,
        trxParams
      ).catch(() => [[]]),

      // 3. Rekap per Metode & Bank Tujuan
      pool.query(
        `SELECT
           CASE
             WHEN p.metode_pembayaran = 'Tunai' THEN 'Kas Tunai / Kasir'
             ELSE COALESCE(NULLIF(p.rekening_tujuan_label, ''), NULLIF(p.channel_pembayaran, ''), p.metode_pembayaran)
           END AS label_metode,
           p.metode_pembayaran,
           COUNT(*) AS jumlah_trx,
           COALESCE(SUM(COALESCE(NULLIF(p.nominal_pokok, 0), p.total_bayar)), 0) AS total_nominal
         FROM keuangan_transaksi_pembayaran p
         LEFT JOIN santri s ON p.santri_id = s.id
         LEFT JOIN sekolah sk ON s.sekolah_id = sk.id
         LEFT JOIN asrama a ON s.asrama_id = a.id
         WHERE ${trxWhereSql}
         GROUP BY label_metode, p.metode_pembayaran
         ORDER BY total_nominal DESC`,
        trxParams
      ).catch(() => [[]]),

      // 4a. Agregat Buku Kas
      pool.query(
        `SELECT
           COALESCE(SUM(CASE WHEN jenis_transaksi = 'Pemasukan Lain' THEN nominal ELSE 0 END), 0) AS pemasukan_lain,
           COALESCE(SUM(CASE WHEN jenis_transaksi = 'Pengeluaran' THEN (nominal + COALESCE(biaya_admin, 0)) ELSE 0 END), 0) AS pengeluaran_operasional,
           COUNT(CASE WHEN jenis_transaksi = 'Pengeluaran' THEN 1 END) AS jumlah_trx_pengeluaran
         FROM keuangan_buku_kas
         WHERE ${bukuWhereSql}`,
        bukuParams
      ).catch(() => [[{ pemasukan_lain: 0, pengeluaran_operasional: 0, jumlah_trx_pengeluaran: 0 }]]),

      // 4b. Rekap Pengeluaran per Kategori
      pool.query(
        `SELECT
           COALESCE(NULLIF(kategori, ''), 'Operasional') AS kategori,
           COUNT(*) AS jumlah_trx,
           COALESCE(SUM(nominal + COALESCE(biaya_admin, 0)), 0) AS total_nominal
         FROM keuangan_buku_kas
         WHERE jenis_transaksi = 'Pengeluaran' AND ${bukuWhereSql}
         GROUP BY COALESCE(NULLIF(kategori, ''), 'Operasional')
         ORDER BY total_nominal DESC`,
        bukuParams
      ).catch(() => [[]]),

      // 4c. Daftar Pengeluaran
      pool.query(
        `SELECT *
         FROM keuangan_buku_kas
         WHERE jenis_transaksi = 'Pengeluaran' AND ${bukuWhereSql}
         ORDER BY tanggal DESC, id DESC
         LIMIT 300`,
        bukuParams
      ).catch(() => [[]]),

      // 4d. Daftar Kas Besar (Semua Mutasi Buku Kas)
      pool.query(
        `SELECT *
         FROM keuangan_buku_kas
         WHERE ${bukuWhereSql}
         ORDER BY tanggal ASC, id ASC
         LIMIT 500`,
        bukuParams
      ).catch(() => [[]]),

      // 5a. Summary Infak
      pool.query(
        `SELECT
           COALESCE(SUM(nominal), 0) AS pemasukan_infak,
           COUNT(*) AS jumlah_trx_infak
         FROM pesantren_infak_transaksi
         WHERE ${infAggWhereSql}`,
        infAggParams
      ).catch(() => [[{ pemasukan_infak: 0, jumlah_trx_infak: 0 }]]),

      // 5b. Daftar Infak Detail
      pool.query(
        `SELECT
           it.*,
           s.nis,
           COALESCE(a.nama_asrama, '-') AS nama_asrama
         FROM pesantren_infak_transaksi it
         LEFT JOIN santri s ON it.santri_id = s.id
         LEFT JOIN asrama a ON s.asrama_id = a.id
         WHERE ${infWhereSql}
         ORDER BY it.tanggal_transaksi DESC, it.id DESC
         LIMIT 500`,
        infParams
      ).catch(() => [[]]),

      // 5c. Summary Tabungan
      pool.query(
        `SELECT
           COALESCE(SUM(CASE WHEN tt.jenis_transaksi = 'masuk' THEN tt.nominal ELSE 0 END), 0) AS tabungan_masuk,
           COALESCE(SUM(CASE WHEN tt.jenis_transaksi = 'keluar' THEN tt.nominal ELSE 0 END), 0) AS tabungan_keluar
         FROM santri_tabungan_transaksi tt
         LEFT JOIN santri s ON tt.santri_id = s.id
         LEFT JOIN sekolah sk ON s.sekolah_id = sk.id
         LEFT JOIN asrama a ON s.asrama_id = a.id
         WHERE ${tabWhereSql}`,
        tabParams
      ).catch(() => [[{ tabungan_masuk: 0, tabungan_keluar: 0 }]]),

      // 5d. Daftar Mutasi Tabungan Detail
      pool.query(
        `SELECT
           tt.*,
           s.nis,
           s.nama_santri,
           COALESCE(sk.nama_sekolah, s.nama_sekolah, '-') AS nama_sekolah,
           COALESCE(a.nama_asrama, '-') AS nama_asrama
         FROM santri_tabungan_transaksi tt
         LEFT JOIN santri s ON tt.santri_id = s.id
         LEFT JOIN sekolah sk ON s.sekolah_id = sk.id
         LEFT JOIN asrama a ON s.asrama_id = a.id
         WHERE ${tabWhereSql}
         ORDER BY tt.tanggal_transaksi DESC, tt.id DESC
         LIMIT 500`,
        tabParams
      ).catch(() => [[]]),

      // 6. Kolektibilitas per Jenjang Sekolah
      pool.query(
        `SELECT
           COALESCE(NULLIF(sk.jenjang, ''), CASE
             WHEN UPPER(COALESCE(s.nama_sekolah, '')) LIKE '%SMK%' THEN 'SMK'
             WHEN UPPER(COALESCE(s.nama_sekolah, '')) LIKE '%SMA%' THEN 'SMA'
             WHEN UPPER(COALESCE(s.nama_sekolah, '')) LIKE '%SMP%' THEN 'SMP'
             ELSE 'Umum / Lainnya'
           END) AS jenjang,
           COALESCE(SUM(t.total_tagihan), 0) AS total_diterbitkan,
           COALESCE(SUM(t.sudah_dibayar), 0) AS total_dibayar,
           COALESCE(SUM(t.sisa_tagihan), 0) AS total_tunggakan,
           COUNT(DISTINCT CASE WHEN t.sisa_tagihan > 0 THEN t.santri_id END) AS jumlah_santri_menunggak,
           COUNT(DISTINCT t.santri_id) AS total_santri_tertagih
         FROM keuangan_tagihan t
         JOIN santri s ON t.santri_id = s.id
         LEFT JOIN sekolah sk ON s.sekolah_id = sk.id
         LEFT JOIN asrama a ON s.asrama_id = a.id
         WHERE ${santriWhereSql}
         GROUP BY jenjang
         ORDER BY FIELD(jenjang, 'SMP', 'SMA', 'SMK'), jenjang ASC`,
        santriParams
      ).catch(() => [[]]),

      // 7. Daftar Transaksi Pembayaran Detail
      pool.query(
        `SELECT
           p.id,
           p.nomor_transaksi,
           p.kuitansi_nomor,
           p.tanggal_bayar,
           p.created_at,
           p.metode_pembayaran,
           p.channel_pembayaran,
           p.rekening_tujuan_label,
           p.status_pembayaran,
           COALESCE(NULLIF(p.nominal_pokok, 0), p.total_bayar) AS nominal_pokok_efektif,
           p.total_bayar,
           s.nama_santri,
           s.nis,
           COALESCE(sk.nama_sekolah, s.nama_sekolah, '-') AS nama_sekolah,
           COALESCE(a.nama_asrama, '-') AS nama_asrama,
           (SELECT GROUP_CONCAT(CONCAT(t2.judul_tagihan, ' (Rp ', FORMAT(d2.nominal_alokasi, 0, 'id_ID'), ')') SEPARATOR ', ')
            FROM keuangan_transaksi_detail d2
            JOIN keuangan_tagihan t2 ON d2.tagihan_id = t2.id
            WHERE d2.transaksi_id = p.id
           ) AS item_dibayar,
           p.keterangan
         FROM keuangan_transaksi_pembayaran p
         LEFT JOIN santri s ON p.santri_id = s.id
         LEFT JOIN sekolah sk ON s.sekolah_id = sk.id
         LEFT JOIN asrama a ON s.asrama_id = a.id
         WHERE ${trxListWhereSql}
         ORDER BY COALESCE(p.tanggal_bayar, p.created_at) DESC, p.id DESC
         LIMIT 500`,
        trxListParams
      ).catch(() => [[]]),

      // 8. Daftar Tunggakan Santri
      pool.query(
        `SELECT
           s.id AS santri_id,
           s.nama_santri,
           s.nis,
           COALESCE(sk.nama_sekolah, s.nama_sekolah, '-') AS nama_sekolah,
           COALESCE(a.nama_asrama, k.nama_kamar, '-') AS nama_asrama,
           COALESCE(SUM(CASE WHEN t.kategori = 'Bulanan' THEN t.sisa_tagihan ELSE 0 END), 0) AS tunggakan_bulanan,
           COALESCE(SUM(CASE WHEN t.kategori != 'Bulanan' THEN t.sisa_tagihan ELSE 0 END), 0) AS tunggakan_bebas,
           COALESCE(SUM(t.sisa_tagihan), 0) AS total_tunggakan,
           COUNT(CASE WHEN t.sisa_tagihan > 0 THEN 1 END) AS jumlah_tagihan_belum_lunas
         FROM keuangan_tagihan t
         JOIN santri s ON t.santri_id = s.id
         LEFT JOIN sekolah sk ON s.sekolah_id = sk.id
         LEFT JOIN asrama a ON s.asrama_id = a.id
         LEFT JOIN kamar_kobong k ON s.kamar_id = k.id
         WHERE ${santriWhereSql}
         GROUP BY s.id, s.nama_santri, s.nis, nama_sekolah, nama_asrama
         HAVING total_tunggakan > 0
         ORDER BY total_tunggakan DESC
         LIMIT 500`,
        santriParams
      ).catch(() => [[]]),

      // 9a. Master santri terfilter (untuk Rekap Per Santri tanpa Cartesian join)
      pool.query(
        `SELECT
           s.id AS santri_id,
           s.nis,
           s.nama_santri,
           COALESCE(sk.nama_sekolah, s.nama_sekolah, '-') AS nama_sekolah,
           COALESCE(a.nama_asrama, '-') AS nama_asrama
         FROM santri s
         LEFT JOIN sekolah sk ON s.sekolah_id = sk.id
         LEFT JOIN asrama a ON s.asrama_id = a.id
         WHERE ${santriWhereSql}
         ORDER BY s.nama_santri ASC
         LIMIT 2000`,
        santriParams
      ).catch(() => [[]]),

      // 9b. Agregat pembayaran sah per santri (untuk Rekap Per Santri)
      pool.query(
        `SELECT
           p.santri_id,
           COALESCE(SUM(CASE WHEN p.metode_pembayaran = 'Tunai' THEN COALESCE(NULLIF(p.nominal_pokok, 0), p.total_bayar) ELSE 0 END), 0) AS bayar_tunai,
           COALESCE(SUM(CASE WHEN p.metode_pembayaran != 'Tunai' THEN COALESCE(NULLIF(p.nominal_pokok, 0), p.total_bayar) ELSE 0 END), 0) AS bayar_transfer,
           COALESCE(SUM(COALESCE(NULLIF(p.nominal_pokok, 0), p.total_bayar)), 0) AS total_bayar_periode
         FROM keuangan_transaksi_pembayaran p
         WHERE ${trxSantriWhereSql}
         GROUP BY p.santri_id`,
        trxSantriParams
      ).catch(() => [[]]),

      // 9c. Agregat total tagihan & sisa tunggakan per santri
      pool.query(
        `SELECT
           santri_id,
           COALESCE(SUM(total_tagihan), 0) AS total_tagihan,
           COALESCE(SUM(sisa_tagihan), 0) AS sisa_tunggakan
         FROM keuangan_tagihan
         GROUP BY santri_id`
      ).catch(() => [[]]),

      // 10. Daftar Setoran Kas & Rekonsiliasi Fisik
      pool.query(
        `SELECT *
         FROM keuangan_setoran_kas
         WHERE ${setoranWhereSql}
         ORDER BY tanggal_setoran DESC, id DESC
         LIMIT 300`,
        setoranParams
      ).catch(() => [[]]),

      // 11. Posisi Kantong Saldo Realtime
      getRingkasanKantongKas().catch(() => ({
        saldo_kas_tunai: 0,
        saldo_rekening_bank: 0,
        saldo_mengendap_midtrans: 0,
        saldo_siap_pakai: 0,
        dana_titipan_tabungan: 0,
        dana_infak_donasi: 0,
        dana_operasional_pesantren: 0
      }))
    ]);

    const tRow = tagihanSummaryRes?.[0]?.[0] || {};
    const bRow = bukuAggRes?.[0]?.[0] || {};
    const iRow = infakSummaryRes?.[0]?.[0] || {};
    const tabRow = tabunganSummaryRes?.[0]?.[0] || {};
    const rekapSekolahRows = (rekapSekolahRes?.[0] || []).map((r) => ({
      jenjang: r.jenjang || 'Lainnya',
      total_diterbitkan: Math.round(Number(r.total_diterbitkan || 0)),
      total_dibayar: Math.round(Number(r.total_dibayar || 0)),
      total_tunggakan: Math.round(Number(r.total_tunggakan || 0)),
      jumlah_santri_menunggak: Number(r.jumlah_santri_menunggak || 0),
      total_santri_tertagih: Number(r.total_santri_tertagih || 0)
    }));

    const pemasukan_tagihan = Math.round(Number(tRow.pemasukan_tagihan || 0));
    const pemasukan_lain = Math.round(Number(bRow.pemasukan_lain || 0));
    const pemasukan_infak = Math.round(Number(iRow.pemasukan_infak || 0));
    const total_pengeluaran_operasional = Math.round(Number(bRow.pengeluaran_operasional || 0));

    const total_pemasukan_operasional = pemasukan_tagihan + pemasukan_lain + pemasukan_infak;
    const surplus_defisit = total_pemasukan_operasional - total_pengeluaran_operasional;
    const total_tunggakan_aktif = rekapSekolahRows.reduce((acc, r) => acc + r.total_tunggakan, 0);

    const ringkasan = {
      pemasukan_tagihan,
      pemasukan_tunai: Math.round(Number(tRow.pemasukan_tunai || 0)),
      pemasukan_transfer: Math.round(Number(tRow.pemasukan_transfer || 0)),
      pemasukan_lainnya: Math.round(Number(tRow.pemasukan_lainnya || 0)),
      jumlah_trx_tagihan: Number(tRow.jumlah_trx_tagihan || 0),
      pemasukan_lain,
      pemasukan_infak,
      jumlah_trx_infak: Number(iRow.jumlah_trx_infak || 0),
      total_pemasukan_operasional,
      total_pengeluaran_operasional,
      jumlah_trx_pengeluaran: Number(bRow.jumlah_trx_pengeluaran || 0),
      surplus_defisit,
      tabungan_masuk: Math.round(Number(tabRow.tabungan_masuk || 0)),
      tabungan_keluar: Math.round(Number(tabRow.tabungan_keluar || 0)),
      total_tunggakan_aktif
    };

    const rekapPos = (rekapPosRes?.[0] || []).map((r) => ({
      kategori: r.kategori || 'Lainnya',
      judul_tagihan: r.judul_tagihan ? String(r.judul_tagihan).replace(/SPP Bulanan/gi, 'Biaya Makan Bulanan') : '-',
      jumlah_trx: Number(r.jumlah_trx || 0),
      total_tunai: Math.round(Number(r.total_tunai || 0)),
      total_transfer: Math.round(Number(r.total_transfer || 0)),
      total_nominal: Math.round(Number(r.total_nominal || 0))
    }));

    const rekapMetode = (rekapMetodeRes?.[0] || []).map((r) => ({
      label_metode: r.label_metode || r.metode_pembayaran || '-',
      metode_pembayaran: r.metode_pembayaran || '-',
      jumlah_trx: Number(r.jumlah_trx || 0),
      total_nominal: Math.round(Number(r.total_nominal || 0))
    }));

    const rekapPengeluaranKategori = (rekapPengeluaranKatRes?.[0] || []).map((r) => ({
      kategori: r.kategori || 'Operasional',
      jumlah_trx: Number(r.jumlah_trx || 0),
      total_nominal: Math.round(Number(r.total_nominal || 0))
    }));

    const daftarPengeluaran = (daftarPengeluaranRes?.[0] || []).map((r) => ({
      ...r,
      nominal: Math.round(Number(r.nominal || 0)),
      biaya_admin: Math.round(Number(r.biaya_admin || 0))
    }));

    const daftarKasBesar = (daftarKasBesarRes?.[0] || []).map((r) => {
      const nom = Math.round(Number(r.nominal || 0));
      const adm = Math.round(Number(r.biaya_admin || 0));
      const j = String(r.jenis_transaksi || '');
      let nominal_masuk = 0;
      let nominal_keluar = 0;
      if (j === 'Pemasukan Lain') {
        nominal_masuk = nom;
      } else if (j === 'Pengeluaran') {
        nominal_keluar = nom + adm;
      } else {
        // Mutasi antar kantong (Setor Tunai / Tarik Tunai / Pencairan Midtrans)
        nominal_masuk = nom;
        nominal_keluar = nom;
      }
      return {
        ...r,
        nominal: nom,
        biaya_admin: adm,
        nominal_masuk,
        nominal_keluar,
        is_mutasi_kantong: j !== 'Pemasukan Lain' && j !== 'Pengeluaran'
      };
    });

    const daftarTransaksiMasuk = (daftarTransaksiRes?.[0] || []).map((r) => ({
      ...r,
      nominal_pokok_efektif: Math.round(Number(r.nominal_pokok_efektif || 0)),
      total_bayar: Math.round(Number(r.total_bayar || 0))
    }));

    const daftarTunggakan = (daftarTunggakanRes?.[0] || []).map((r) => ({
      ...r,
      tunggakan_bulanan: Math.round(Number(r.tunggakan_bulanan || 0)),
      tunggakan_bebas: Math.round(Number(r.tunggakan_bebas || 0)),
      total_tunggakan: Math.round(Number(r.total_tunggakan || 0)),
      jumlah_tagihan_belum_lunas: Number(r.jumlah_tagihan_belum_lunas || 0)
    }));

    // Bangun Rekap Per Santri dari Master Santri + Map Pembayaran + Map Tagihan
    const trxMap = new Map();
    for (const r of trxBySantriRes?.[0] || []) {
      trxMap.set(String(r.santri_id), {
        bayar_tunai: Math.round(Number(r.bayar_tunai || 0)),
        bayar_transfer: Math.round(Number(r.bayar_transfer || 0)),
        total_bayar_periode: Math.round(Number(r.total_bayar_periode || 0))
      });
    }
    const tghMap = new Map();
    for (const r of tagihanBySantriRes?.[0] || []) {
      tghMap.set(String(r.santri_id), {
        total_tagihan: Math.round(Number(r.total_tagihan || 0)),
        sisa_tunggakan: Math.round(Number(r.sisa_tunggakan || 0))
      });
    }

    let rekapPerSantri = (santriMasterRes?.[0] || []).map((s) => {
      const p = trxMap.get(String(s.santri_id)) || { bayar_tunai: 0, bayar_transfer: 0, total_bayar_periode: 0 };
      const t = tghMap.get(String(s.santri_id)) || { total_tagihan: 0, sisa_tunggakan: 0 };
      return {
        santri_id: s.santri_id,
        nis: s.nis || '-',
        nama_santri: s.nama_santri || '-',
        nama_sekolah: s.nama_sekolah || '-',
        nama_asrama: s.nama_asrama || '-',
        total_tagihan: t.total_tagihan,
        bayar_tunai: p.bayar_tunai,
        bayar_transfer: p.bayar_transfer,
        total_bayar_periode: p.total_bayar_periode,
        sisa_tunggakan: t.sisa_tunggakan
      };
    });

    if (cleanFormat !== 'semua_santri' && !cleanSantriId) {
      rekapPerSantri = rekapPerSantri.filter(
        (r) => r.bayar_tunai > 0 || r.bayar_transfer > 0 || r.total_bayar_periode > 0
      );
    }

    const daftarSetoran = (daftarSetoranRes?.[0] || []).map((r) => ({
      ...r,
      nominal_sistem: Math.round(Number(r.nominal_sistem || 0)),
      nominal_fisik: Math.round(Number(r.nominal_fisik || 0)),
      selisih: Math.round(Number(r.selisih || 0))
    }));

    const daftarTabungan = (daftarTabunganRes?.[0] || []).map((r) => ({
      ...r,
      nominal: Math.round(Number(r.nominal || 0)),
      saldo_sesudah: Math.round(Number(r.saldo_sesudah || 0))
    }));

    const daftarInfak = (daftarInfakRes?.[0] || []).map((r) => ({
      ...r,
      nominal: Math.round(Number(r.nominal || 0))
    }));

    // 12. Mode Matriks Iuran Bulanan Lintas Tahun Pelajaran (format === 'matriks_ta')
    let matriksTahunAjaran = null;
    if (cleanFormat === 'matriks_ta') {
      const matriksTagihanRes = await pool.query(
        `SELECT
           t.santri_id,
           t.periode_bulan,
           t.jatuh_tempo,
           t.total_tagihan,
           t.sudah_dibayar,
           t.sisa_tagihan,
           t.status
         FROM keuangan_tagihan t
         JOIN santri s ON t.santri_id = s.id
         LEFT JOIN sekolah sk ON s.sekolah_id = sk.id
         LEFT JOIN asrama a ON s.asrama_id = a.id
         WHERE t.kategori = 'Bulanan' AND ${santriWhereSql}`,
        santriParams
      ).catch(() => [[]]);

      const allTaSet = new Set();
      const firstYearBySantri = new Map();
      const cellMapBySantri = new Map();

      for (const row of matriksTagihanRes?.[0] || []) {
        const parsed = parsePeriodeToTahunAjaran(row.periode_bulan, row.jatuh_tempo);
        if (!parsed) continue;

        const sid = String(row.santri_id);
        const prevFirst = firstYearBySantri.get(sid);
        if (!prevFirst || parsed.taStart < prevFirst) {
          firstYearBySantri.set(sid, parsed.taStart);
        }

        if (cleanTahunAjaran && cleanTahunAjaran !== 'Semua' && parsed.taKey !== cleanTahunAjaran) {
          continue;
        }

        allTaSet.add(parsed.taKey);
        if (!cellMapBySantri.has(sid)) cellMapBySantri.set(sid, {});
        const sCells = cellMapBySantri.get(sid);
        const cellKey = `${parsed.taKey}|${parsed.ke}`;

        const nomTotal = Math.round(Number(row.total_tagihan || 0));
        const nomBayar = Math.round(Number(row.sudah_dibayar || 0));
        const nomSisa = Math.round(Number(row.sisa_tagihan || 0));
        const isUnpaidRow = nomSisa > 0 || String(row.status || '').toLowerCase() !== 'lunas';

        if (!sCells[cellKey]) {
          sCells[cellKey] = {
            nominal: nomTotal,
            lunas: nomBayar,
            sisa: nomSisa,
            belum_lunas: isUnpaidRow && nomTotal > 0 ? 1 : 0
          };
        } else {
          sCells[cellKey].nominal += nomTotal;
          sCells[cellKey].lunas += nomBayar;
          sCells[cellKey].sisa += nomSisa;
          if (isUnpaidRow && nomTotal > 0) sCells[cellKey].belum_lunas = 1;
        }
      }

      const taList =
        cleanTahunAjaran && cleanTahunAjaran !== 'Semua'
          ? [cleanTahunAjaran]
          : Array.from(allTaSet).sort((a, b) => a.localeCompare(b));

      const matriksRows = (santriMasterRes?.[0] || [])
        .map((s) => {
          const sid = String(s.santri_id);
          const sCells = cellMapBySantri.get(sid) || {};
          let totalSemua = 0;
          let totalLunas = 0;
          let totalBelumLunas = 0;
          const cellsOut = {};

          for (const ta of taList) {
            for (let ke = 1; ke <= 12; ke++) {
              const cellKey = `${ta}|${ke}`;
              const c = sCells[cellKey];
              if (c && c.nominal > 0) {
                cellsOut[cellKey] = {
                  n: c.nominal,
                  u: c.belum_lunas ? 1 : 0
                };
                totalSemua += c.nominal;
                if (c.belum_lunas) {
                  totalBelumLunas += c.sisa > 0 ? c.sisa : c.nominal;
                  if (c.lunas > 0) totalLunas += c.lunas;
                } else {
                  totalLunas += c.nominal;
                }
              }
            }
          }

          return {
            santri_id: s.santri_id,
            nis: s.nis || '-',
            nama_santri: s.nama_santri || '-',
            nama_sekolah: s.nama_sekolah || '-',
            tahun_masuk: firstYearBySantri.get(sid) || '',
            cells: cellsOut,
            total_nominal: totalSemua,
            total_lunas: totalLunas,
            total_belum_lunas: totalBelumLunas
          };
        })
        .filter((r) => cleanSantriId || r.total_nominal > 0 || cleanTahunAjaran === 'Semua');

      matriksTahunAjaran = {
        tahunAjaranList: taList,
        rows: matriksRows
      };
    }

    return sendSuccess(res, 'Laporan keuangan berhasil dimuat', {
      filter: {
        dari: cleanDari,
        sampai: cleanSampai,
        sekolah: cleanSekolah,
        metode: cleanMetode,
        asrama: cleanAsrama,
        santri_id: cleanSantriId,
        status: cleanStatus,
        format: cleanFormat,
        tahun_ajaran: cleanTahunAjaran
      },
      ringkasan,
      kantong,
      rekapPos,
      rekapMetode,
      rekapPengeluaranKategori,
      rekapSekolah: rekapSekolahRows,
      rekapPerSantri,
      matriksTahunAjaran,
      daftarTransaksiMasuk,
      daftarPengeluaran,
      daftarKasBesar,
      daftarTunggakan,
      daftarSetoran,
      daftarTabungan,
      daftarInfak
    });
  } catch (err) {
    return sendError(res, `Gagal memuat laporan keuangan: ${err.message}`, 500);
  }
};
