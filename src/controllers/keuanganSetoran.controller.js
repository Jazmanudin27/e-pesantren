import pool from '../config/database.js';
import { sendSuccess, sendError } from '../utils/response.util.js';

let isSetoranTableReady = false;

/**
 * Pastikan tabel keuangan_setoran_kas tersedia di database
 */
export const ensureSetoranKasTable = async () => {
  if (isSetoranTableReady) return;
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS \`keuangan_setoran_kas\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`kode_setoran\` VARCHAR(60) NOT NULL,
        \`tanggal_setoran\` DATE NOT NULL,
        \`periode_dari\` DATE NOT NULL,
        \`periode_sampai\` DATE NOT NULL,
        \`nominal_sistem\` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
        \`rincian_sistem_json\` TEXT NULL DEFAULT NULL,
        \`nominal_fisik\` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
        \`rincian_pecahan_json\` TEXT NULL DEFAULT NULL,
        \`selisih\` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
        \`status_kecocokan\` VARCHAR(20) NOT NULL DEFAULT 'Sesuai',
        \`penyetor\` VARCHAR(120) NOT NULL DEFAULT 'Bendahara / Kasir',
        \`penerima\` VARCHAR(120) DEFAULT 'Owner / Yayasan',
        \`catatan_penyetor\` VARCHAR(500) NULL DEFAULT NULL,
        \`foto_bukti\` MEDIUMTEXT NULL DEFAULT NULL,
        \`status_approval\` VARCHAR(30) NOT NULL DEFAULT 'Menunggu Approval',
        \`approved_by\` VARCHAR(120) NULL DEFAULT NULL,
        \`approved_at\` DATETIME NULL DEFAULT NULL,
        \`catatan_owner\` VARCHAR(500) NULL DEFAULT NULL,
        \`created_at\` DATETIME DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY \`uniq_kode_setoran\` (\`kode_setoran\`),
        INDEX \`idx_setoran_status\` (\`status_approval\`),
        INDEX \`idx_setoran_tanggal\` (\`tanggal_setoran\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);
    isSetoranTableReady = true;
  } catch (err) {
    console.warn('[SETORAN KAS DB INIT NOTICE]', err.message);
  }
};

const safeJsonParse = (val, fallback = null) => {
  if (!val) return fallback;
  if (typeof val === 'object') return val;
  try {
    return JSON.parse(val);
  } catch (_) {
    return fallback;
  }
};

const getTodayDateStr = () => {
  const now = new Date();
  const offsetMs = 7 * 60 * 60 * 1000; // WIB
  const wib = new Date(now.getTime() + offsetMs);
  return wib.toISOString().slice(0, 10);
};

/**
 * Hitung total inputan sistem (Kas Tunai) pada rentang tanggal [dari, sampai]
 * Mengambil dari:
 * - keuangan_transaksi_pembayaran (Berhasil, Di Kas Tunai)
 * - santri_tabungan_transaksi (Masuk & Keluar Tunai)
 * - pesantren_infak_transaksi (Berhasil, Tunai)
 * - keuangan_buku_kas (Pemasukan Lain Tunai & Pengeluaran Tunai)
 */
export const computeSistemTunaiByPeriod = async (dari, sampai) => {
  const startDate = dari || getTodayDateStr();
  const endDate = sampai || startDate;

  const [trxRes, tabRes, infRes, bukuRes, recentTrxRes] = await Promise.all([
    pool.query(`
      SELECT
        COALESCE(SUM(COALESCE(NULLIF(nominal_pokok, 0), total_bayar)), 0) AS total_tagihan_tunai,
        COUNT(*) AS jumlah_trx_tagihan
      FROM keuangan_transaksi_pembayaran
      WHERE status_pembayaran = 'Berhasil'
        AND (
          COALESCE(status_dana, '') = 'Di Kas Tunai'
          OR (COALESCE(status_dana, '') = '' AND metode_pembayaran = 'Tunai')
        )
        AND DATE(COALESCE(tanggal_bayar, created_at)) BETWEEN ? AND ?
    `, [startDate, endDate]).catch(() => [[{ total_tagihan_tunai: 0, jumlah_trx_tagihan: 0 }]]),

    pool.query(`
      SELECT
        COALESCE(SUM(CASE WHEN jenis_transaksi = 'masuk' THEN nominal ELSE 0 END), 0) AS tabungan_masuk_tunai,
        COALESCE(SUM(CASE WHEN jenis_transaksi = 'keluar' THEN nominal ELSE 0 END), 0) AS tabungan_keluar_tunai,
        COUNT(*) AS jumlah_trx_tabungan
      FROM santri_tabungan_transaksi
      WHERE (
        (jenis_transaksi = 'masuk' AND (COALESCE(status_dana, '') = 'Di Kas Tunai' OR (COALESCE(status_dana, '') = '' AND COALESCE(metode_pembayaran, 'Tunai') = 'Tunai')))
        OR (jenis_transaksi = 'keluar' AND COALESCE(status_dana, 'Di Kas Tunai') != 'Di Rekening Bank')
      )
      AND DATE(COALESCE(tanggal_transaksi, created_at)) BETWEEN ? AND ?
    `, [startDate, endDate]).catch(() => [[{ tabungan_masuk_tunai: 0, tabungan_keluar_tunai: 0, jumlah_trx_tabungan: 0 }]]),

    pool.query(`
      SELECT
        COALESCE(SUM(nominal), 0) AS infak_tunai,
        COUNT(*) AS jumlah_trx_infak
      FROM pesantren_infak_transaksi
      WHERE status = 'Berhasil'
        AND (
          COALESCE(status_dana, '') = 'Di Kas Tunai'
          OR (COALESCE(status_dana, '') = '' AND COALESCE(metode_pembayaran, '') = 'Tunai')
        )
        AND DATE(tanggal_transaksi) BETWEEN ? AND ?
    `, [startDate, endDate]).catch(() => [[{ infak_tunai: 0, jumlah_trx_infak: 0 }]]),

    pool.query(`
      SELECT
        COALESCE(SUM(CASE WHEN jenis_transaksi = 'Pemasukan Lain' AND kantong_tujuan = 'Kas Tunai' THEN nominal ELSE 0 END), 0) AS pemasukan_lain_tunai,
        COALESCE(SUM(CASE WHEN jenis_transaksi = 'Pengeluaran' AND kantong_sumber = 'Kas Tunai' THEN (nominal + COALESCE(biaya_admin, 0)) ELSE 0 END), 0) AS pengeluaran_tunai,
        COALESCE(SUM(CASE WHEN jenis_transaksi = 'Setor Tunai ke Bank' THEN (nominal + COALESCE(biaya_admin, 0)) ELSE 0 END), 0) AS setor_tunai_ke_bank,
        COALESCE(SUM(CASE WHEN jenis_transaksi = 'Tarik Tunai dari Bank' THEN nominal ELSE 0 END), 0) AS tarik_tunai_dari_bank,
        COUNT(*) AS jumlah_trx_buku_kas
      FROM keuangan_buku_kas
      WHERE DATE(tanggal) BETWEEN ? AND ?
    `, [startDate, endDate]).catch(() => [[{
      pemasukan_lain_tunai: 0,
      pengeluaran_tunai: 0,
      setor_tunai_ke_bank: 0,
      tarik_tunai_dari_bank: 0,
      jumlah_trx_buku_kas: 0
    }]]),

    pool.query(`
      SELECT
        p.id,
        p.nomor_transaksi,
        p.kuitansi_nomor,
        COALESCE(NULLIF(p.nominal_pokok, 0), p.total_bayar) AS nominal,
        COALESCE(p.tanggal_bayar, p.created_at) AS tanggal,
        s.nama_lengkap AS nama_santri,
        s.nis
      FROM keuangan_transaksi_pembayaran p
      LEFT JOIN santri s ON p.santri_id = s.id
      WHERE p.status_pembayaran = 'Berhasil'
        AND (
          COALESCE(p.status_dana, '') = 'Di Kas Tunai'
          OR (COALESCE(p.status_dana, '') = '' AND p.metode_pembayaran = 'Tunai')
        )
        AND DATE(COALESCE(p.tanggal_bayar, p.created_at)) BETWEEN ? AND ?
      ORDER BY COALESCE(p.tanggal_bayar, p.created_at) DESC
      LIMIT 30
    `, [startDate, endDate]).catch(() => [[]])
  ]);

  const trx = trxRes[0]?.[0] || {};
  const tab = tabRes[0]?.[0] || {};
  const inf = infRes[0]?.[0] || {};
  const buku = bukuRes[0]?.[0] || {};
  const recentTrx = recentTrxRes[0] || [];

  const tagihan_tunai = Math.round(Number(trx.total_tagihan_tunai || 0));
  const tabungan_masuk_tunai = Math.round(Number(tab.tabungan_masuk_tunai || 0));
  const tabungan_keluar_tunai = Math.round(Number(tab.tabungan_keluar_tunai || 0));
  const infak_tunai = Math.round(Number(inf.infak_tunai || 0));
  const pemasukan_lain_tunai = Math.round(Number(buku.pemasukan_lain_tunai || 0));
  const pengeluaran_tunai = Math.round(Number(buku.pengeluaran_tunai || 0));
  const setor_tunai_ke_bank = Math.round(Number(buku.setor_tunai_ke_bank || 0));
  const tarik_tunai_dari_bank = Math.round(Number(buku.tarik_tunai_dari_bank || 0));

  const total_masuk_sistem = tagihan_tunai + tabungan_masuk_tunai + infak_tunai + pemasukan_lain_tunai + tarik_tunai_dari_bank;
  const total_keluar_sistem = tabungan_keluar_tunai + pengeluaran_tunai + setor_tunai_ke_bank;
  const nominal_sistem_bersih = total_masuk_sistem - total_keluar_sistem;

  return {
    periode_dari: startDate,
    periode_sampai: endDate,
    rincian: {
      tagihan_tunai,
      tabungan_masuk_tunai,
      tabungan_keluar_tunai,
      infak_tunai,
      pemasukan_lain_tunai,
      pengeluaran_tunai,
      setor_tunai_ke_bank,
      tarik_tunai_dari_bank,
      jumlah_trx_tagihan: Number(trx.jumlah_trx_tagihan || 0),
      jumlah_trx_tabungan: Number(tab.jumlah_trx_tabungan || 0),
      jumlah_trx_infak: Number(inf.jumlah_trx_infak || 0),
      jumlah_trx_buku_kas: Number(buku.jumlah_trx_buku_kas || 0)
    },
    total_masuk_sistem,
    total_keluar_sistem,
    nominal_sistem_bersih,
    recent_transaksi_tunai: recentTrx
  };
};

/**
 * GET /api/keuangan/setoran-kas/hitung-sistem
 */
export const hitungInputanSistemSetoran = async (req, res) => {
  try {
    await ensureSetoranKasTable();
    const { dari, sampai } = req.query;
    const result = await computeSistemTunaiByPeriod(dari, sampai);
    return sendSuccess(res, 'Perhitungan inputan sistem berhasil dimuat', result);
  } catch (err) {
    return sendError(res, `Gagal menghitung inputan sistem: ${err.message}`, 500);
  }
};

/**
 * GET /api/keuangan/setoran-kas
 */
export const getSetoranKasList = async (req, res) => {
  try {
    await ensureSetoranKasTable();
    const { status, kecocokan, dari, sampai, q } = req.query;

    const where = [];
    const params = [];

    if (status && status !== 'semua') {
      where.push('status_approval = ?');
      params.push(status);
    }
    if (kecocokan && kecocokan !== 'semua') {
      where.push('status_kecocokan = ?');
      params.push(kecocokan);
    }
    if (dari) {
      where.push('tanggal_setoran >= ?');
      params.push(dari);
    }
    if (sampai) {
      where.push('tanggal_setoran <= ?');
      params.push(sampai);
    }
    if (q && String(q).trim()) {
      const like = `%${String(q).trim()}%`;
      where.push('(kode_setoran LIKE ? OR penyetor LIKE ? OR catatan_penyetor LIKE ? OR catatan_owner LIKE ?)');
      params.push(like, like, like, like);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    const [[rows], [sumRows]] = await Promise.all([
      pool.query(
        `SELECT * FROM keuangan_setoran_kas ${whereSql} ORDER BY FIELD(status_approval, 'Menunggu Approval', 'Ditolak', 'Disetujui'), created_at DESC LIMIT 200`,
        params
      ),
      pool.query(`
        SELECT
          COUNT(*) AS total_pengajuan,
          SUM(CASE WHEN status_approval = 'Menunggu Approval' THEN 1 ELSE 0 END) AS menunggu_approval,
          SUM(CASE WHEN status_approval = 'Disetujui' THEN 1 ELSE 0 END) AS disetujui,
          SUM(CASE WHEN status_approval = 'Ditolak' THEN 1 ELSE 0 END) AS ditolak,
          COALESCE(SUM(CASE WHEN status_approval = 'Disetujui' THEN nominal_sistem ELSE 0 END), 0) AS total_sistem_disetujui,
          COALESCE(SUM(CASE WHEN status_approval = 'Disetujui' THEN nominal_fisik ELSE 0 END), 0) AS total_fisik_disetujui,
          COALESCE(SUM(CASE WHEN status_approval != 'Ditolak' THEN selisih ELSE 0 END), 0) AS total_selisih,
          SUM(CASE WHEN status_kecocokan != 'Sesuai' AND status_approval != 'Ditolak' THEN 1 ELSE 0 END) AS jumlah_ada_selisih
        FROM keuangan_setoran_kas
      `)
    ]);

    const list = (rows || []).map((r) => ({
      ...r,
      nominal_sistem: Number(r.nominal_sistem || 0),
      nominal_fisik: Number(r.nominal_fisik || 0),
      selisih: Number(r.selisih || 0),
      rincian_sistem: safeJsonParse(r.rincian_sistem_json, null),
      rincian_pecahan: safeJsonParse(r.rincian_pecahan_json, null)
    }));

    const s = sumRows?.[0] || {};
    const summary = {
      total_pengajuan: Number(s.total_pengajuan || 0),
      menunggu_approval: Number(s.menunggu_approval || 0),
      disetujui: Number(s.disetujui || 0),
      ditolak: Number(s.ditolak || 0),
      total_sistem_disetujui: Number(s.total_sistem_disetujui || 0),
      total_fisik_disetujui: Number(s.total_fisik_disetujui || 0),
      total_selisih: Number(s.total_selisih || 0),
      jumlah_ada_selisih: Number(s.jumlah_ada_selisih || 0)
    };

    return sendSuccess(res, 'Daftar setoran kas berhasil dimuat', { list, summary });
  } catch (err) {
    return sendError(res, `Gagal memuat daftar setoran kas: ${err.message}`, 500);
  }
};

/**
 * POST /api/keuangan/setoran-kas
 * Ajukan setoran kas baru (perbandingan inputan sistem vs uang fisik)
 */
export const createSetoranKas = async (req, res) => {
  try {
    await ensureSetoranKasTable();
    const {
      tanggal_setoran,
      periode_dari,
      periode_sampai,
      nominal_sistem,
      rincian_sistem,
      nominal_fisik,
      rincian_pecahan,
      penyetor,
      penerima,
      catatan_penyetor,
      foto_bukti
    } = req.body || {};

    const tglSetor = tanggal_setoran || getTodayDateStr();
    const pDari = periode_dari || tglSetor;
    const pSampai = periode_sampai || pDari;

    if (nominal_fisik === undefined || nominal_fisik === null || nominal_fisik === '') {
      return sendError(res, 'Nominal uang fisik wajib diisi', 400);
    }

    const numFisik = Math.round(Number(nominal_fisik));
    if (Number.isNaN(numFisik) || numFisik < 0) {
      return sendError(res, 'Nominal uang fisik tidak valid', 400);
    }

    // Jika nominal_sistem tidak dikirim, hitung otomatis dari DB
    let numSistem = nominal_sistem !== undefined && nominal_sistem !== null && nominal_sistem !== ''
      ? Math.round(Number(nominal_sistem))
      : null;
    let rincianSistemObj = rincian_sistem || null;

    if (numSistem === null || Number.isNaN(numSistem) || !rincianSistemObj) {
      const calc = await computeSistemTunaiByPeriod(pDari, pSampai);
      if (numSistem === null || Number.isNaN(numSistem)) {
        numSistem = calc.nominal_sistem_bersih;
      }
      if (!rincianSistemObj) {
        rincianSistemObj = calc.rincian;
      }
    }

    const selisih = numFisik - numSistem;
    const statusKecocokan = selisih === 0 ? 'Sesuai' : selisih > 0 ? 'Lebih' : 'Kurang';

    const datePart = tglSetor.replace(/-/g, '');
    const rand4 = Math.floor(1000 + Math.random() * 9000);
    const kodeSetoran = `STR-KAS-${datePart}-${rand4}`;

    const penyetorName = String(penyetor || req.user?.nama || 'Bendahara / Kasir').trim().slice(0, 120);
    const penerimaName = String(penerima || 'Owner / Yayasan').trim().slice(0, 120);

    const [ins] = await pool.query(`
      INSERT INTO keuangan_setoran_kas (
        kode_setoran, tanggal_setoran, periode_dari, periode_sampai,
        nominal_sistem, rincian_sistem_json,
        nominal_fisik, rincian_pecahan_json,
        selisih, status_kecocokan,
        penyetor, penerima, catatan_penyetor, foto_bukti,
        status_approval
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Menunggu Approval')
    `, [
      kodeSetoran,
      tglSetor,
      pDari,
      pSampai,
      numSistem,
      rincianSistemObj ? JSON.stringify(rincianSistemObj) : null,
      numFisik,
      rincian_pecahan ? JSON.stringify(rincian_pecahan) : null,
      selisih,
      statusKecocokan,
      penyetorName,
      penerimaName,
      catatan_penyetor ? String(catatan_penyetor).trim().slice(0, 500) : null,
      foto_bukti || null
    ]);

    return sendSuccess(res, 'Pengajuan setoran kas berhasil dikirim. Menunggu approval Owner di Mobile.', {
      id: ins.insertId,
      kode_setoran: kodeSetoran,
      nominal_sistem: numSistem,
      nominal_fisik: numFisik,
      selisih,
      status_kecocokan: statusKecocokan,
      status_approval: 'Menunggu Approval'
    });
  } catch (err) {
    return sendError(res, `Gagal membuat pengajuan setoran: ${err.message}`, 500);
  }
};

/**
 * POST /api/keuangan/setoran-kas/:id/approve
 * Owner menyetujui setoran kas dari Mobile
 */
export const approveSetoranKas = async (req, res) => {
  try {
    await ensureSetoranKasTable();
    const { id } = req.params;
    const { approved_by, catatan_owner } = req.body || {};

    const [rows] = await pool.query('SELECT * FROM keuangan_setoran_kas WHERE id = ?', [id]);
    if (!rows || rows.length === 0) {
      return sendError(res, 'Data setoran tidak ditemukan', 404);
    }

    const row = rows[0];
    if (row.status_approval === 'Disetujui') {
      return sendError(res, 'Setoran ini sudah disetujui sebelumnya', 400);
    }

    const approver = String(approved_by || req.user?.nama || 'Owner / Yayasan').trim().slice(0, 120);
    const note = catatan_owner ? String(catatan_owner).trim().slice(0, 500) : null;

    await pool.query(`
      UPDATE keuangan_setoran_kas
      SET status_approval = 'Disetujui',
          approved_by = ?,
          approved_at = NOW(),
          catatan_owner = ?
      WHERE id = ?
    `, [approver, note, id]);

    return sendSuccess(res, 'Setoran kas berhasil disetujui (Approved)', {
      id: Number(id),
      kode_setoran: row.kode_setoran,
      status_approval: 'Disetujui',
      approved_by: approver
    });
  } catch (err) {
    return sendError(res, `Gagal menyetujui setoran: ${err.message}`, 500);
  }
};

/**
 * POST /api/keuangan/setoran-kas/:id/reject
 * Owner menolak setoran kas dari Mobile
 */
export const rejectSetoranKas = async (req, res) => {
  try {
    await ensureSetoranKasTable();
    const { id } = req.params;
    const { approved_by, catatan_owner } = req.body || {};

    const [rows] = await pool.query('SELECT * FROM keuangan_setoran_kas WHERE id = ?', [id]);
    if (!rows || rows.length === 0) {
      return sendError(res, 'Data setoran tidak ditemukan', 404);
    }

    const row = rows[0];
    if (row.status_approval === 'Disetujui') {
      return sendError(res, 'Setoran yang sudah disetujui tidak dapat ditolak', 400);
    }

    const approver = String(approved_by || req.user?.nama || 'Owner / Yayasan').trim().slice(0, 120);
    const note = catatan_owner ? String(catatan_owner).trim().slice(0, 500) : 'Ditolak oleh Owner — harap cek ulang uang fisik & inputan.';

    await pool.query(`
      UPDATE keuangan_setoran_kas
      SET status_approval = 'Ditolak',
          approved_by = ?,
          approved_at = NOW(),
          catatan_owner = ?
      WHERE id = ?
    `, [approver, note, id]);

    return sendSuccess(res, 'Setoran kas telah ditolak', {
      id: Number(id),
      kode_setoran: row.kode_setoran,
      status_approval: 'Ditolak',
      approved_by: approver
    });
  } catch (err) {
    return sendError(res, `Gagal menolak setoran: ${err.message}`, 500);
  }
};

/**
 * DELETE /api/keuangan/setoran-kas/:id
 * Hapus pengajuan setoran (hanya jika belum Disetujui)
 */
export const deleteSetoranKas = async (req, res) => {
  try {
    await ensureSetoranKasTable();
    const { id } = req.params;
    const [rows] = await pool.query('SELECT id, status_approval FROM keuangan_setoran_kas WHERE id = ?', [id]);
    if (!rows || rows.length === 0) {
      return sendError(res, 'Data setoran tidak ditemukan', 404);
    }
    if (rows[0].status_approval === 'Disetujui') {
      return sendError(res, 'Setoran yang sudah disetujui Owner tidak dapat dihapus', 400);
    }
    await pool.query('DELETE FROM keuangan_setoran_kas WHERE id = ?', [id]);
    return sendSuccess(res, 'Pengajuan setoran berhasil dihapus');
  } catch (err) {
    return sendError(res, `Gagal menghapus setoran: ${err.message}`, 500);
  }
};
