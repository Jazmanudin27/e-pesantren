import pool from '../config/database.js';
import { sendSuccess, sendError } from '../utils/response.util.js';

const NAMA_BULAN_LIST = [
  '',
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember'
];

let isAdvancedTablesInitialized = false;

/**
 * Pastikan tabel keuangan_komponen_alokasi tersedia & hapus tabel pengecualian permanen
 */
export const ensureKeuanganAdvancedTables = async () => {
  if (isAdvancedTablesInitialized) return;
  try {
    await pool.query('DROP TABLE IF EXISTS `keuangan_pengecualian_tagihan`');

    await pool.query(`
      CREATE TABLE IF NOT EXISTS \`keuangan_komponen_alokasi\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`komponen_id\` INT NOT NULL,
        \`nama_kategori\` VARCHAR(120) NOT NULL,
        \`nominal_alokasi\` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
        \`keterangan\` VARCHAR(255) NULL DEFAULT NULL,
        \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
        \`created_at\` DATETIME DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX \`idx_alokasi_komponen\` (\`komponen_id\`, \`is_active\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    isAdvancedTablesInitialized = true;
  } catch (err) {
    console.warn('[KEUANGAN ADVANCED DB INIT NOTICE]', err.message);
  }
};

/**
 * Helper: Normalisasi nama komponen agar konsisten (SPP Bulanan -> Biaya Makan Bulanan)
 */
const normalizeKomponenName = (str = '') => {
  return String(str || '').replace(/SPP Bulanan/gi, 'Biaya Makan Bulanan').trim();
};

/**
 * Helper: Deduplikasi daftar master komponen berdasarkan (nama_komponen, kategori)
 * Mengambil baris id paling awal sebagai canonical dan menggabungkan alokasi dari sibling IDs.
 */
const deduplicateKomponenList = (rows = [], alokasiByKomp = null) => {
  const sortedById = [...(rows || [])].sort((a, b) => Number(a.id) - Number(b.id));
  const map = new Map();

  for (const k of sortedById) {
    const normName = normalizeKomponenName(k.nama_komponen);
    const key = `${normName.toLowerCase()}|${String(k.kategori || '').toLowerCase()}`;
    const existing = map.get(key);
    const itemAlokasi = alokasiByKomp ? (alokasiByKomp[k.id] || []) : undefined;

    if (!existing) {
      const entry = {
        ...k,
        nama_komponen: normName
      };
      if (alokasiByKomp) entry.alokasi = [...itemAlokasi];
      map.set(key, entry);
    } else if (alokasiByKomp && itemAlokasi.length > 0 && existing.alokasi.length === 0) {
      existing.alokasi = [...itemAlokasi];
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    const katCmp = String(a.kategori || '').localeCompare(String(b.kategori || ''));
    if (katCmp !== 0) return katCmp;
    return String(a.nama_komponen || '').localeCompare(String(b.nama_komponen || ''));
  });
};

/**
 * Helper: Ambil semua ID saudara (duplikat nama & kategori) dari sebuah komponen_id
 */
const getSiblingKomponenIds = async (komponenId, connectionOrPool = pool) => {
  const parsedId = parseInt(komponenId, 10);
  if (isNaN(parsedId)) return [];
  try {
    const [targetRows] = await connectionOrPool.query(
      'SELECT id, nama_komponen, kategori FROM keuangan_komponen_biaya WHERE id = ? LIMIT 1',
      [parsedId]
    );
    if (!targetRows || targetRows.length === 0) return [parsedId];
    const targetName = normalizeKomponenName(targetRows[0].nama_komponen).toLowerCase();
    const targetKat = String(targetRows[0].kategori || '').toLowerCase();

    const [allRows] = await connectionOrPool.query(
      'SELECT id, nama_komponen, kategori FROM keuangan_komponen_biaya WHERE is_active = 1'
    );
    const matches = (allRows || [])
      .filter(r =>
        normalizeKomponenName(r.nama_komponen).toLowerCase() === targetName &&
        String(r.kategori || '').toLowerCase() === targetKat
      )
      .map(r => r.id);

    return matches.length > 0 ? matches : [parsedId];
  } catch (_) {
    return [parsedId];
  }
};

// ============================================================================
// POIN 6: ALOKASI SUB-KOMPONEN & REKAPITULASI PEMASUKAN PER KATEGORI
// ============================================================================

export const getKomponenAlokasiList = async (req, res) => {
  try {
    await ensureKeuanganAdvancedTables();
    const { komponen_id } = req.query;

    let sql = `
      SELECT a.*, k.nama_komponen, k.kategori as kategori_induk, k.nominal_default
      FROM keuangan_komponen_alokasi a
      JOIN keuangan_komponen_biaya k ON a.komponen_id = k.id
      WHERE a.is_active = 1
    `;
    const params = [];
    if (komponen_id) {
      sql += ' AND a.komponen_id = ?';
      params.push(komponen_id);
    }
    sql += ' ORDER BY a.komponen_id ASC, a.id ASC';

    const [rows] = await pool.query(sql, params);
    return sendSuccess(res, 'Data alokasi sub-komponen berhasil dimuat', rows || []);
  } catch (err) {
    return sendError(res, `Gagal memuat alokasi komponen: ${err.message}`, 500);
  }
};

export const saveKomponenAlokasi = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    await ensureKeuanganAdvancedTables();
    const { komponen_id, items } = req.body;

    if (!komponen_id) {
      return sendError(res, 'Komponen biaya induk wajib dipilih', 400);
    }
    if (!Array.isArray(items)) {
      return sendError(res, 'Daftar alokasi harus berupa array', 400);
    }

    await connection.beginTransaction();

    // Replace alokasi aktif untuk komponen_id ini
    await connection.query('DELETE FROM keuangan_komponen_alokasi WHERE komponen_id = ?', [komponen_id]);

    for (const item of items) {
      const nama = String(item.nama_kategori || '').trim();
      const nom = parseFloat(item.nominal_alokasi || 0);
      if (!nama || nom <= 0) continue;
      await connection.query(`
        INSERT INTO keuangan_komponen_alokasi (komponen_id, nama_kategori, nominal_alokasi, keterangan, is_active)
        VALUES (?, ?, ?, ?, 1)
      `, [komponen_id, nama, nom, item.keterangan || null]);
    }

    await connection.commit();
    return sendSuccess(res, 'Rincian alokasi sub-kategori komponen berhasil disimpan');
  } catch (err) {
    await connection.rollback();
    return sendError(res, `Gagal menyimpan alokasi komponen: ${err.message}`, 500);
  } finally {
    connection.release();
  }
};

export const deleteKomponenAlokasi = async (req, res) => {
  try {
    await ensureKeuanganAdvancedTables();
    const { id } = req.params;
    await pool.query('DELETE FROM keuangan_komponen_alokasi WHERE id = ?', [id]);
    return sendSuccess(res, 'Item alokasi kategori berhasil dihapus');
  } catch (err) {
    return sendError(res, `Gagal menghapus alokasi: ${err.message}`, 500);
  }
};

/**
 * Rekapitulasi Pemasukan Berdasarkan Kategori / Sub-Komponen Keuangan
 * Otomatis mengakumulasi sub-komponen (mis. ATK Rp5.000 x 10 santri = Rp50.000) + drill-down santri pembayar
 */
export const getRekapPemasukanKategori = async (req, res) => {
  try {
    await ensureKeuanganAdvancedTables();
    const {
      tanggal_dari = '',
      tanggal_sampai = '',
      bulan = '',
      tahun = '',
      jenis_pembayaran = 'Semua', // 'Semua' | 'Bulanan' | 'Biaya Masuk' | 'Lainnya' | 'KOMP:<id>'
      kategori_alokasi = 'Semua',
      search = ''
    } = req.query;

    // 1. Ambil seluruh konfigurasi alokasi sub-komponen
    const [alokasiRows] = await pool.query(
      'SELECT * FROM keuangan_komponen_alokasi WHERE is_active = 1 ORDER BY komponen_id ASC, id ASC'
    );
    const alokasiByKomp = {};
    for (const a of alokasiRows || []) {
      if (!alokasiByKomp[a.komponen_id]) alokasiByKomp[a.komponen_id] = [];
      alokasiByKomp[a.komponen_id].push(a);
    }

    // 2. Ambil daftar master komponen
    const [komponenRows] = await pool.query(
      'SELECT id, nama_komponen, kategori, nominal_default FROM keuangan_komponen_biaya WHERE is_active = 1 ORDER BY id ASC'
    );

    const alokasiByName = {};
    for (const k of komponenRows || []) {
      const subs = alokasiByKomp[k.id] || [];
      if (subs.length > 0) {
        const normKey = normalizeKomponenName(k.nama_komponen).toLowerCase();
        if (!alokasiByName[normKey]) alokasiByName[normKey] = subs;
      }
    }

    // 3. Query detail transaksi yang SAH (Berhasil)
    let sql = `
      SELECT
        d.id as detail_id,
        d.transaksi_id,
        d.tagihan_id,
        d.nominal_alokasi as nominal_dibayar,
        p.nomor_transaksi,
        p.tanggal_bayar,
        p.created_at as trx_created_at,
        p.metode_pembayaran,
        p.channel_pembayaran,
        t.komponen_id,
        t.judul_tagihan,
        t.kategori as kategori_tagihan,
        t.periode_bulan,
        t.total_tagihan,
        k.nama_komponen,
        s.id as santri_id,
        s.nama_santri,
        s.nis,
        COALESCE(sk.nama_sekolah, s.nama_sekolah) as nama_sekolah,
        a.nama_asrama
      FROM keuangan_transaksi_detail d
      JOIN keuangan_transaksi_pembayaran p ON d.transaksi_id = p.id
      JOIN keuangan_tagihan t ON d.tagihan_id = t.id
      LEFT JOIN keuangan_komponen_biaya k ON t.komponen_id = k.id
      JOIN santri s ON p.santri_id = s.id
      LEFT JOIN sekolah sk ON s.sekolah_id = sk.id
      LEFT JOIN asrama a ON s.asrama_id = a.id
      WHERE p.status_pembayaran = 'Berhasil'
    `;
    const params = [];

    if (tanggal_dari && tanggal_dari.trim() !== '') {
      sql += ' AND DATE(COALESCE(p.tanggal_bayar, p.created_at)) >= ?';
      params.push(tanggal_dari.trim());
    }
    if (tanggal_sampai && tanggal_sampai.trim() !== '') {
      sql += ' AND DATE(COALESCE(p.tanggal_bayar, p.created_at)) <= ?';
      params.push(tanggal_sampai.trim());
    }

    // Filter bulan & tahun (jika tidak pakai rentang tanggal spesifik)
    if (bulan && bulan !== 'Semua' && !isNaN(Number(bulan))) {
      const bNum = parseInt(bulan, 10);
      const bName = NAMA_BULAN_LIST[bNum] || '';
      if (tahun && tahun !== 'Semua' && !isNaN(Number(tahun))) {
        sql += ' AND ((MONTH(COALESCE(p.tanggal_bayar, p.created_at)) = ? AND YEAR(COALESCE(p.tanggal_bayar, p.created_at)) = ?) OR LOWER(COALESCE(t.periode_bulan, "")) = LOWER(?))';
        params.push(bNum, parseInt(tahun, 10), `${bName} ${tahun}`);
      } else {
        sql += ' AND (MONTH(COALESCE(p.tanggal_bayar, p.created_at)) = ? OR LOWER(COALESCE(t.periode_bulan, "")) LIKE LOWER(?))';
        params.push(bNum, `${bName}%`);
      }
    } else if (tahun && tahun !== 'Semua' && !isNaN(Number(tahun))) {
      sql += ' AND (YEAR(COALESCE(p.tanggal_bayar, p.created_at)) = ? OR COALESCE(t.periode_bulan, "") LIKE ?)';
      params.push(parseInt(tahun, 10), `%${tahun}%`);
    }

    if (jenis_pembayaran && jenis_pembayaran !== 'Semua') {
      if (String(jenis_pembayaran).startsWith('KOMP:')) {
        const kId = parseInt(String(jenis_pembayaran).replace('KOMP:', ''), 10);
        const siblingIds = await getSiblingKomponenIds(kId);
        if (siblingIds.length > 1) {
          const ph = siblingIds.map(() => '?').join(',');
          sql += ` AND t.komponen_id IN (${ph})`;
          params.push(...siblingIds);
        } else {
          sql += ' AND t.komponen_id = ?';
          params.push(kId);
        }
      } else {
        sql += ' AND t.kategori = ?';
        params.push(jenis_pembayaran);
      }
    }

    if (search && search.trim() !== '') {
      const q = `%${search.trim()}%`;
      sql += ' AND (s.nama_santri LIKE ? OR s.nis LIKE ? OR t.judul_tagihan LIKE ? OR p.nomor_transaksi LIKE ?)';
      params.push(q, q, q, q);
    }

    sql += ' ORDER BY COALESCE(p.tanggal_bayar, p.created_at) DESC, d.id DESC';

    const [detailRows] = await pool.query(sql, params);

    // 4. Akumulasi otomatis per kategori / sub-komponen
    const categoryMap = new Map();
    const allSantriSet = new Set();
    const allTrxSet = new Set();

    const pushAllocation = (catName, nominalVal, row, isSubAlokasi) => {
      if (nominalVal <= 0) return;
      const cleanCat = String(catName || 'Lainnya').trim();
      if (!categoryMap.has(cleanCat)) {
        categoryMap.set(cleanCat, {
          nama_kategori: cleanCat,
          is_sub_alokasi: isSubAlokasi,
          total_nominal: 0,
          santri_set: new Set(),
          trx_set: new Set(),
          rincian: []
        });
      }
      const bucket = categoryMap.get(cleanCat);
      bucket.total_nominal += nominalVal;
      bucket.santri_set.add(row.santri_id);
      bucket.trx_set.add(row.transaksi_id);
      bucket.rincian.push({
        detail_id: row.detail_id,
        transaksi_id: row.transaksi_id,
        nomor_transaksi: row.nomor_transaksi,
        santri_id: row.santri_id,
        nama_santri: row.nama_santri,
        nis: row.nis || '-',
        nama_sekolah: row.nama_sekolah || '-',
        nama_asrama: row.nama_asrama || '-',
        judul_tagihan: (row.judul_tagihan || '').replace(/SPP Bulanan/gi, 'Biaya Makan Bulanan'),
        kategori_tagihan: row.kategori_tagihan || 'Lainnya',
        periode_bulan: row.periode_bulan || '-',
        nominal_alokasi: Math.round(nominalVal),
        total_dibayar_item: parseFloat(row.nominal_dibayar || 0),
        tanggal_bayar: row.tanggal_bayar || row.trx_created_at,
        metode_pembayaran: row.metode_pembayaran || 'Tunai'
      });
    };

    for (const row of detailRows || []) {
      const paidAmount = parseFloat(row.nominal_dibayar || 0);
      if (paidAmount <= 0) continue;
      const totalTagihan = parseFloat(row.total_tagihan || paidAmount) || paidAmount;
      const parentName = normalizeKomponenName(row.nama_komponen || row.judul_tagihan || row.kategori_tagihan || 'Lainnya');
      const subs = alokasiByKomp[row.komponen_id] || alokasiByName[parentName.toLowerCase()] || [];

      if (subs.length > 0) {
        const sumSub = subs.reduce((acc, s) => acc + parseFloat(s.nominal_alokasi || 0), 0);
        // Proporsional jika cicilan/bayar sebagian; jika lunas 100%, ratio = 1
        const ratio = totalTagihan > 0 ? Math.min(1, paidAmount / totalTagihan) : 1;

        if (sumSub <= totalTagihan) {
          let allocatedSum = 0;
          for (const sub of subs) {
            const subAmt = parseFloat(sub.nominal_alokasi || 0) * ratio;
            allocatedSum += subAmt;
            pushAllocation(sub.nama_kategori, subAmt, row, true);
          }
          const remainder = Math.max(0, paidAmount - allocatedSum);
          if (remainder >= 1) {
            pushAllocation(`${parentName} (Pokok)`, remainder, row, false);
          }
        } else {
          // Jika total sub melebihi total tagihan, bagi proporsional terhadap sumSub
          for (const sub of subs) {
            const subAmt = (parseFloat(sub.nominal_alokasi || 0) / sumSub) * paidAmount;
            pushAllocation(sub.nama_kategori, subAmt, row, true);
          }
        }
      } else {
        // Tidak ada sub-alokasi: kelompokkan berdasarkan nama komponen / judul
        pushAllocation(parentName, paidAmount, row, false);
      }

      allSantriSet.add(row.santri_id);
      allTrxSet.add(row.transaksi_id);
    }

    const availableKategoriAlokasi = Array.from(categoryMap.keys()).sort((a, b) => a.localeCompare(b));

    let rekapKategori = Array.from(categoryMap.values()).map(b => ({
      nama_kategori: b.nama_kategori,
      is_sub_alokasi: b.is_sub_alokasi,
      total_nominal: Math.round(b.total_nominal),
      jumlah_santri: b.santri_set.size,
      jumlah_pembayaran: b.rincian.length,
      rincian: b.rincian
    }));

    if (kategori_alokasi && kategori_alokasi !== 'Semua') {
      rekapKategori = rekapKategori.filter(
        c => c.nama_kategori.toLowerCase() === String(kategori_alokasi).toLowerCase()
      );
    }

    rekapKategori.sort((a, b) => b.total_nominal - a.total_nominal);

    const grandTotal = rekapKategori.reduce((acc, c) => acc + c.total_nominal, 0);
    const totalRincianRows = rekapKategori.reduce((acc, c) => acc + c.rincian.length, 0);

    return sendSuccess(res, 'Rekapitulasi pemasukan per kategori berhasil dimuat', {
      summary: {
        totalPemasukan: grandTotal,
        jumlahKategori: rekapKategori.length,
        totalSantriUnik: allSantriSet.size,
        totalTransaksi: allTrxSet.size,
        totalItemPembayaran: totalRincianRows
      },
      rekapKategori,
      availableKategoriAlokasi,
      komponenList: deduplicateKomponenList(komponenRows, alokasiByKomp)
    });
  } catch (err) {
    return sendError(res, `Gagal memuat rekap kategori: ${err.message}`, 500);
  }
};

// ============================================================================
// POIN 7: FILTER STATUS PEMBAYARAN SANTRI (SUDAH MEMBAYAR vs BELUM MEMBAYAR)
// ============================================================================

export const getStatusPembayaranSantri = async (req, res) => {
  try {
    await ensureKeuanganAdvancedTables();
    const {
      status = 'semua', // 'semua' | 'sudah_bayar' | 'belum_bayar' | 'sebagian'
      kategori = 'Bulanan', // 'Semua' | 'Bulanan' | 'Biaya Masuk' | 'Lainnya'
      komponen_id = '',
      bulan = '', // '1'..'12' atau ''
      tahun = '', // '2026' atau ''
      sekolah = '',
      asrama = '',
      search = '',
      page = 1,
      limit = 50
    } = req.query;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(500, Math.max(10, parseInt(limit, 10) || 50));

    // 1. Ambil daftar santri aktif sesuai filter
    let santriSql = `
      SELECT 
        s.id, s.nis, s.kode_santri, s.nama_santri, s.nama_wali, s.no_wa_wali,
        COALESCE(sk.nama_sekolah, s.nama_sekolah) as nama_sekolah,
        sk.jenjang,
        a.nama_asrama,
        k.nama_kamar
      FROM santri s
      LEFT JOIN sekolah sk ON s.sekolah_id = sk.id
      LEFT JOIN asrama a ON s.asrama_id = a.id
      LEFT JOIN kamar_kobong k ON s.kamar_id = k.id
      WHERE (s.status IS NULL OR s.status = 'Aktif' OR s.status = '')
    `;
    const santriParams = [];

    if (search && search.trim() !== '') {
      const q = `%${search.trim()}%`;
      santriSql += ' AND (s.nama_santri LIKE ? OR s.nis LIKE ? OR s.kode_santri LIKE ?)';
      santriParams.push(q, q, q);
    }
    if (sekolah && sekolah !== 'Semua' && sekolah.trim() !== '') {
      if (sekolah.trim().toLowerCase() === 'kuliah') {
        santriSql += ` AND (UPPER(COALESCE(sk.jenjang, "")) = 'KULIAH' OR LOWER(COALESCE(s.nama_sekolah, "")) LIKE '%kuliah%' OR LOWER(COALESCE(s.nama_sekolah, "")) LIKE '%perguruan tinggi%' OR LOWER(COALESCE(s.nama_sekolah, "")) LIKE '%mahasiswa%' OR LOWER(COALESCE(s.tingkat_sekolah, "")) LIKE '%kuliah%')`;
      } else {
        santriSql += ' AND (UPPER(COALESCE(sk.jenjang, "")) = UPPER(?) OR UPPER(COALESCE(s.nama_sekolah, "")) LIKE UPPER(?))';
        santriParams.push(sekolah.trim(), `%${sekolah.trim()}%`);
      }
    }
    if (asrama && asrama !== 'Semua' && asrama.trim() !== '') {
      santriSql += ' AND a.nama_asrama = ?';
      santriParams.push(asrama.trim());
    }
    santriSql += ' ORDER BY s.nama_santri ASC';

    const [santriRows] = await pool.query(santriSql, santriParams);

    // 2. Ambil tagihan sesuai filter jenis tagihan & periode
    let tagihanSql = `
      SELECT 
        t.id, t.santri_id, t.komponen_id, t.judul_tagihan, t.kategori,
        t.periode_bulan, t.total_tagihan, t.sudah_dibayar, t.sisa_tagihan,
        t.status, t.jatuh_tempo, t.updated_at,
        (SELECT MAX(COALESCE(p.tanggal_bayar, p.created_at))
         FROM keuangan_transaksi_detail d
         JOIN keuangan_transaksi_pembayaran p ON d.transaksi_id = p.id
         WHERE d.tagihan_id = t.id AND p.status_pembayaran = 'Berhasil'
        ) as tanggal_bayar_terakhir
      FROM keuangan_tagihan t
      WHERE 1=1
    `;
    const tagihanParams = [];

    if (komponen_id && komponen_id !== 'Semua' && !isNaN(Number(komponen_id))) {
      const siblingIds = await getSiblingKomponenIds(komponen_id);
      if (siblingIds.length > 1) {
        const ph = siblingIds.map(() => '?').join(',');
        tagihanSql += ` AND t.komponen_id IN (${ph})`;
        tagihanParams.push(...siblingIds);
      } else {
        tagihanSql += ' AND t.komponen_id = ?';
        tagihanParams.push(parseInt(komponen_id, 10));
      }
    } else if (kategori && kategori !== 'Semua') {
      tagihanSql += ' AND t.kategori = ?';
      tagihanParams.push(kategori);
    }

    let targetPeriodeLabel = '';
    if (bulan && bulan !== 'Semua' && !isNaN(Number(bulan))) {
      const bName = NAMA_BULAN_LIST[parseInt(bulan, 10)] || '';
      if (tahun && tahun !== 'Semua') {
        targetPeriodeLabel = `${bName} ${tahun}`;
        tagihanSql += ' AND LOWER(COALESCE(t.periode_bulan, "")) = LOWER(?)';
        tagihanParams.push(targetPeriodeLabel);
      } else {
        targetPeriodeLabel = bName;
        tagihanSql += ' AND LOWER(COALESCE(t.periode_bulan, "")) LIKE LOWER(?)';
        tagihanParams.push(`${bName}%`);
      }
    } else if (tahun && tahun !== 'Semua') {
      targetPeriodeLabel = String(tahun);
      tagihanSql += ' AND COALESCE(t.periode_bulan, "") LIKE ?';
      tagihanParams.push(`%${tahun}%`);
    }

    const [tagihanRows] = await pool.query(tagihanSql, tagihanParams);

    // Kelompokkan tagihan per santri_id
    const tagihanBySantri = {};
    for (const t of tagihanRows || []) {
      if (!tagihanBySantri[t.santri_id]) tagihanBySantri[t.santri_id] = [];
      tagihanBySantri[t.santri_id].push(t);
    }

    // 3. Evaluasi status per santri
    const evaluated = [];
    let countSudahBayar = 0;
    let countBelumBayar = 0;
    let countSebagian = 0;
    let totalTerbayarAll = 0;
    let totalSisaAll = 0;

    for (const s of santriRows || []) {
      const bills = tagihanBySantri[s.id] || [];
      const totalTagihan = bills.reduce((acc, b) => acc + parseFloat(b.total_tagihan || 0), 0);
      const totalDibayar = bills.reduce((acc, b) => acc + parseFloat(b.sudah_dibayar || 0), 0);
      const totalSisa = bills.reduce((acc, b) => acc + parseFloat(b.sisa_tagihan || 0), 0);
      const tglBayarTerakhir = bills
        .map(b => b.tanggal_bayar_terakhir)
        .filter(Boolean)
        .sort()
        .pop() || null;

      let statusBayar = 'belum_bayar';
      let statusLabel = 'Belum Membayar';

      if (bills.length > 0 && totalSisa <= 0 && totalTagihan > 0) {
        statusBayar = 'sudah_bayar';
        statusLabel = 'Sudah Membayar';
        countSudahBayar++;
      } else if (totalDibayar > 0 && totalSisa > 0) {
        statusBayar = 'sebagian';
        statusLabel = 'Bayar Sebagian';
        countSebagian++;
      } else {
        statusBayar = 'belum_bayar';
        statusLabel = bills.length === 0 ? 'Belum Membayar (Belum Ada Tagihan)' : 'Belum Membayar';
        countBelumBayar++;
      }

      totalTerbayarAll += totalDibayar;
      totalSisaAll += totalSisa;

      evaluated.push({
        santri_id: s.id,
        nis: s.nis || s.kode_santri || '-',
        nama_santri: s.nama_santri,
        nama_wali: s.nama_wali || '-',
        no_wa_wali: s.no_wa_wali || '-',
        nama_sekolah: s.nama_sekolah || '-',
        jenjang: s.jenjang || '-',
        nama_asrama: s.nama_asrama || '-',
        nama_kamar: s.nama_kamar || '-',
        status_bayar: statusBayar,
        status_label: statusLabel,
        jumlah_tagihan: bills.length,
        total_tagihan: totalTagihan,
        sudah_dibayar: totalDibayar,
        sisa_tagihan: totalSisa,
        tanggal_bayar_terakhir: tglBayarTerakhir,
        periode_filter: targetPeriodeLabel || 'Semua Periode',
        rincian_tagihan: bills.map(b => ({
          id: b.id,
          judul_tagihan: (b.judul_tagihan || '').replace(/SPP Bulanan/gi, 'Biaya Makan Bulanan'),
          periode_bulan: b.periode_bulan,
          total_tagihan: parseFloat(b.total_tagihan || 0),
          sudah_dibayar: parseFloat(b.sudah_dibayar || 0),
          sisa_tagihan: parseFloat(b.sisa_tagihan || 0),
          status: b.status
        }))
      });
    }

    // Filter sesuai tab status yang dipilih
    let filtered = evaluated;
    if (status === 'sudah_bayar') {
      filtered = evaluated.filter(r => r.status_bayar === 'sudah_bayar');
    } else if (status === 'belum_bayar') {
      filtered = evaluated.filter(r => r.status_bayar === 'belum_bayar' || r.status_bayar === 'sebagian');
    } else if (status === 'sebagian') {
      filtered = evaluated.filter(r => r.status_bayar === 'sebagian');
    }

    const totalFiltered = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalFiltered / limitNum));
    const offset = (pageNum - 1) * limitNum;
    const paginatedRows = filtered.slice(offset, offset + limitNum);

    const [komponenList] = await pool.query(
      'SELECT id, nama_komponen, kategori, nominal_default FROM keuangan_komponen_biaya WHERE is_active = 1 ORDER BY id ASC'
    );
    const [asramaList] = await pool.query('SELECT DISTINCT nama_asrama FROM asrama ORDER BY nama_asrama ASC');

    return sendSuccess(res, 'Data status pembayaran santri berhasil dimuat', {
      summary: {
        totalSantri: evaluated.length,
        sudahBayar: countSudahBayar,
        belumBayar: countBelumBayar,
        sebagian: countSebagian,
        totalTerbayar: totalTerbayarAll,
        totalTunggakan: totalSisaAll
      },
      pagination: {
        page: pageNum,
        limit: limitNum,
        totalRecords: totalFiltered,
        totalPages
      },
      rows: paginatedRows,
      komponenList: deduplicateKomponenList(komponenList),
      asramaList: (asramaList || []).map(a => a.nama_asrama).filter(Boolean)
    });
  } catch (err) {
    return sendError(res, `Gagal memuat status pembayaran santri: ${err.message}`, 500);
  }
};
