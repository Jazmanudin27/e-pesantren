import crypto from 'crypto';
import pool from '../config/database.js';
import { sendSuccess, sendError } from '../utils/response.util.js';
import { canAccessKeuangan } from '../utils/authRole.util.js';
import { createBniVirtualAccount } from '../services/bni.service.js';
import { createIpaymuTransaction } from '../services/ipaymu.service.js';
import { chargeMidtransDirect, createMidtransSnapToken, checkMidtransTransactionStatus } from '../services/midtrans.service.js';
import { createWaliNotification } from './notifikasi.controller.js';
import { ensureSekolahTablesAndMapping, RINCIAN_AWAL_MASUK_MASTER } from './sekolah.controller.js';
import { ensureTabunganTables } from './tabungan.controller.js';
import { ensureInfakTables } from './infak.controller.js';
import { ensureKeuanganAdvancedTables } from './keuanganAdvanced.controller.js';
import { ensureTransferManualTables, getTransferManualConfigData } from './keuanganManual.controller.js';

let isSiklusSppTableInitialized = false;

/**
 * Pastikan tabel keuangan_siklus_spp tersedia
 */
export const ensureSiklusSppTable = async () => {
  if (isSiklusSppTableInitialized) return;
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS \`keuangan_siklus_spp\` (
        \`id\` INT PRIMARY KEY DEFAULT 1,
        \`tgl_terbit_spp\` INT NOT NULL DEFAULT 5,
        \`tgl_jatuh_tempo_spp\` INT NOT NULL DEFAULT 10,
        \`auto_settlement_midtrans_hari\` INT NOT NULL DEFAULT 1,
        \`biaya_admin_midtrans_va\` INT NOT NULL DEFAULT 4440,
        \`biaya_admin_midtrans_qris_persen\` DECIMAL(5,2) NOT NULL DEFAULT 0.78,
        \`bebankan_fee_midtrans_ortu\` TINYINT(1) NOT NULL DEFAULT 1,
        \`keterangan\` VARCHAR(255) DEFAULT 'Tagihan terbit per tgl 5, batas akhir tgl 10. Lewat tgl 10 otomatis berstatus tunggakan.',
        \`updated_at\` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    const altersSiklus = [
      'ALTER TABLE keuangan_siklus_spp ADD COLUMN auto_settlement_midtrans_hari INT NOT NULL DEFAULT 1',
      'ALTER TABLE keuangan_siklus_spp ADD COLUMN biaya_admin_midtrans_va INT NOT NULL DEFAULT 4440',
      'ALTER TABLE keuangan_siklus_spp ADD COLUMN biaya_admin_midtrans_qris_persen DECIMAL(5,2) NOT NULL DEFAULT 0.78',
      'ALTER TABLE keuangan_siklus_spp ADD COLUMN bebankan_fee_midtrans_ortu TINYINT(1) NOT NULL DEFAULT 1',
      'ALTER TABLE keuangan_siklus_spp ADD COLUMN pin_hapus_tagihan_hash VARCHAR(255) NULL DEFAULT NULL'
    ];
    for (const sql of altersSiklus) {
      try {
        await pool.query(sql);
      } catch (_) {}
    }

    const [rows] = await pool.query('SELECT id FROM keuangan_siklus_spp WHERE id = 1');
    if (!rows || rows.length === 0) {
      await pool.query(`
        INSERT INTO keuangan_siklus_spp (id, tgl_terbit_spp, tgl_jatuh_tempo_spp, auto_settlement_midtrans_hari, biaya_admin_midtrans_va, biaya_admin_midtrans_qris_persen, bebankan_fee_midtrans_ortu)
        VALUES (1, 5, 10, 1, 4440, 0.78, 1)
      `);
    }

    // Ubah nama SPP Bulanan menjadi Biaya Makan Bulanan di database
    try {
      await pool.query(`
        UPDATE keuangan_tagihan 
        SET judul_tagihan = REPLACE(judul_tagihan, 'SPP Bulanan', 'Biaya Makan Bulanan')
        WHERE judul_tagihan LIKE '%SPP Bulanan%'
      `);
      await pool.query(`
        UPDATE keuangan_komponen_biaya 
        SET nama_komponen = REPLACE(nama_komponen, 'SPP Bulanan', 'Biaya Makan Bulanan')
        WHERE nama_komponen LIKE '%SPP Bulanan%'
      `);
    } catch (_) {}

    try {
      await pool.query('ALTER TABLE keuangan_komponen_biaya ADD COLUMN kelompok_komponen VARCHAR(120) NULL DEFAULT NULL AFTER kategori');
    } catch (_) {}
    try {
      await pool.query(`
        UPDATE keuangan_komponen_biaya
        SET kelompok_komponen = CASE
          WHEN kategori = 'Bulanan' THEN 'SPP Rutin (Bulanan)'
          WHEN LOWER(COALESCE(nama_komponen, '')) LIKE '%adm sekolah%' THEN 'Adm Sekolah'
          WHEN LOWER(COALESCE(nama_komponen, '')) LIKE '%adm pesantren%' THEN 'Adm Pesantren'
          ELSE 'Biaya Masuk'
        END
        WHERE kelompok_komponen IS NULL OR TRIM(kelompok_komponen) = ''
      `);
    } catch (_) {}

    try {
      await pool.query('ALTER TABLE keuangan_komponen_biaya ADD COLUMN jenjang VARCHAR(30) NULL DEFAULT NULL AFTER kelompok_komponen');
    } catch (_) {}
    try {
      await pool.query(`
        UPDATE keuangan_komponen_biaya
        SET jenjang = CASE
          WHEN LOWER(COALESCE(nama_komponen, '')) LIKE '%smp%' THEN 'SMP'
          WHEN LOWER(COALESCE(nama_komponen, '')) LIKE '%sma%' THEN 'SMA'
          WHEN LOWER(COALESCE(nama_komponen, '')) LIKE '%smk%' THEN 'SMK'
          WHEN LOWER(COALESCE(nama_komponen, '')) LIKE '%kuliah%' OR LOWER(COALESCE(nama_komponen, '')) LIKE '%mahasiswa%' THEN 'Kuliah'
          ELSE 'Semua'
        END
        WHERE jenjang IS NULL OR TRIM(jenjang) = ''
      `);
    } catch (_) {}

    isSiklusSppTableInitialized = true;
    await ensureSekolahTablesAndMapping();
    await ensureKeuanganAdvancedTables();
    await ensureTransferManualTables();
    ensureKeuanganIndexes();
  } catch (err) {
    console.warn('[SIKLUS SPP DB INIT NOTICE]', err.message);
  }
};

const DEFAULT_PIN_HAPUS_TAGIHAN = '123456';

const hashPinHapus = (pin) =>
  crypto.createHash('sha256').update(`nwf-epesantren-pin-v1:${String(pin || '').trim()}`).digest('hex');

const getPinHapusState = async () => {
  await ensureSiklusSppTable();
  const [rows] = await pool.query('SELECT pin_hapus_tagihan_hash FROM keuangan_siklus_spp WHERE id = 1 LIMIT 1');
  const storedHash = rows?.[0]?.pin_hapus_tagihan_hash || null;
  return {
    has_custom_pin: Boolean(storedHash),
    expected_hash: storedHash || hashPinHapus(DEFAULT_PIN_HAPUS_TAGIHAN)
  };
};

const verifyPinHapus = async (rawPin) => {
  const clean = String(rawPin || '').trim();
  if (!clean) return false;
  const { expected_hash } = await getPinHapusState();
  return hashPinHapus(clean) === expected_hash;
};

const normalizeMetodePembayaran = (rawMetode = '', rawChannel = '') => {
  const combined = `${rawChannel || ''} ${rawMetode || ''}`.toLowerCase();
  if (combined.includes('qris')) return 'QRIS';
  if (combined.includes('tunai') || combined.includes('cash') || combined.includes('kasir')) return 'Tunai';
  if (combined.includes('transfer') || /\btf\b/.test(combined)) return 'Transfer';
  if (combined.includes('virtual') || /\bva\b/.test(combined)) return 'Virtual Account';
  return 'Tunai';
};

export const resolveStatusDanaForSuccess = (metode = '', channel = '', snapToken = null) => {
  const mNorm = normalizeMetodePembayaran(metode, channel);
  const chLower = String(channel || '').toLowerCase();
  if (
    snapToken ||
    mNorm === 'QRIS' ||
    mNorm === 'Virtual Account' ||
    chLower.includes('midtrans') ||
    chLower.includes('qris') ||
    chLower.includes('snap')
  ) {
    return 'Mengendap di Midtrans';
  }
  if (mNorm === 'Transfer' || chLower.includes('transfer')) {
    return 'Di Rekening Bank';
  }
  return 'Di Kas Tunai';
};

let isIndexesEnsured = false;
export const ensureKeuanganIndexes = async () => {
  if (isIndexesEnsured) return;
  try {
    // 1. Pastikan kolom metode_pembayaran, status_pembayaran & kolom kantong saldo tersedia
    const alters = [
      "ALTER TABLE keuangan_transaksi_pembayaran MODIFY COLUMN metode_pembayaran VARCHAR(50) NOT NULL DEFAULT 'Tunai'",
      "ALTER TABLE keuangan_transaksi_pembayaran MODIFY COLUMN status_pembayaran VARCHAR(50) NOT NULL DEFAULT 'Pending'",
      "ALTER TABLE keuangan_transaksi_pembayaran ADD COLUMN nominal_pokok DECIMAL(15,2) NULL DEFAULT NULL",
      "ALTER TABLE keuangan_transaksi_pembayaran ADD COLUMN nominal_fee_gateway DECIMAL(15,2) NOT NULL DEFAULT 0.00",
      "ALTER TABLE keuangan_transaksi_pembayaran ADD COLUMN status_dana VARCHAR(50) NULL DEFAULT NULL",
      "ALTER TABLE keuangan_transaksi_pembayaran ADD COLUMN tanggal_cair_bank DATETIME NULL DEFAULT NULL",
      "ALTER TABLE keuangan_transaksi_pembayaran ADD COLUMN buku_kas_pencairan_id INT NULL DEFAULT NULL"
    ];
    for (const sql of alters) {
      try {
        await pool.query(sql);
      } catch (_) {}
    }

    // 2. Pastikan tabel keuangan_buku_kas (Pengeluaran, Pemasukan Lain, Setor Tunai, Tarik Tunai, Pencairan Midtrans) tersedia
    await pool.query(`
      CREATE TABLE IF NOT EXISTS \`keuangan_buku_kas\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`kode_mutasi\` VARCHAR(60) NOT NULL,
        \`tanggal\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`jenis_transaksi\` VARCHAR(50) NOT NULL COMMENT 'Pengeluaran | Pemasukan Lain | Setor Tunai ke Bank | Tarik Tunai dari Bank | Pencairan Midtrans ke Bank',
        \`kategori\` VARCHAR(100) DEFAULT 'Operasional',
        \`kantong_sumber\` VARCHAR(50) DEFAULT NULL COMMENT 'Kas Tunai | Rekening Bank | Midtrans',
        \`kantong_tujuan\` VARCHAR(50) DEFAULT NULL COMMENT 'Kas Tunai | Rekening Bank',
        \`nominal\` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
        \`biaya_admin\` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
        \`keterangan\` VARCHAR(500) NOT NULL,
        \`penanggung_jawab\` VARCHAR(120) DEFAULT 'Bendahara',
        \`jumlah_trx_dicairkan\` INT DEFAULT 0,
        \`created_at\` DATETIME DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX \`idx_buku_kas_tanggal\` (\`tanggal\`),
        INDEX \`idx_buku_kas_jenis\` (\`jenis_transaksi\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    const bukuKasAlterCols = [
      'ALTER TABLE keuangan_buku_kas ADD COLUMN rekening_bank_id INT NULL DEFAULT NULL AFTER kantong_tujuan',
      'ALTER TABLE keuangan_buku_kas ADD COLUMN rekening_bank_label VARCHAR(150) NULL DEFAULT NULL AFTER rekening_bank_id',
      'ALTER TABLE keuangan_buku_kas ADD INDEX idx_buku_kas_rek_bank (rekening_bank_id)'
    ];
    for (const sql of bukuKasAlterCols) {
      try {
        await pool.query(sql);
      } catch (_) {}
    }

    // 3. Backfill otomatis nominal_pokok & status_dana pada transaksi lama yang belum memiliki nilai
    try {
      await pool.query(`
        UPDATE keuangan_transaksi_pembayaran p
        LEFT JOIN (
          SELECT transaksi_id, SUM(nominal_alokasi) as sum_alokasi
          FROM keuangan_transaksi_detail
          GROUP BY transaksi_id
        ) d ON p.id = d.transaksi_id
        SET p.nominal_pokok = COALESCE(NULLIF(d.sum_alokasi, 0), p.total_bayar),
            p.nominal_fee_gateway = GREATEST(0, p.total_bayar - COALESCE(NULLIF(d.sum_alokasi, 0), p.total_bayar))
        WHERE p.nominal_pokok IS NULL
      `);
    } catch (_) {}

    try {
      await pool.query(`
        UPDATE keuangan_transaksi_pembayaran
        SET status_dana = CASE
          WHEN status_pembayaran != 'Berhasil' THEN 'Menunggu Pembayaran'
          WHEN snap_token IS NOT NULL
               OR metode_pembayaran IN ('QRIS', 'Virtual Account')
               OR LOWER(COALESCE(channel_pembayaran, '')) LIKE '%midtrans%'
               OR LOWER(COALESCE(channel_pembayaran, '')) LIKE '%qris%'
            THEN 'Mengendap di Midtrans'
          WHEN metode_pembayaran = 'Transfer'
               OR LOWER(COALESCE(channel_pembayaran, '')) LIKE '%transfer%'
            THEN 'Di Rekening Bank'
          ELSE 'Di Kas Tunai'
        END
        WHERE status_dana IS NULL OR status_dana = ''
      `);
    } catch (_) {}

    const indexes = [
      'CREATE INDEX idx_tagihan_santri_status ON keuangan_tagihan(santri_id, status)',
      'CREATE INDEX idx_tagihan_status ON keuangan_tagihan(status)',
      'CREATE INDEX idx_transaksi_status_tgl ON keuangan_transaksi_pembayaran(status_pembayaran, tanggal_bayar)',
      'CREATE INDEX idx_transaksi_santri ON keuangan_transaksi_pembayaran(santri_id)',
      'CREATE INDEX idx_transaksi_status_dana ON keuangan_transaksi_pembayaran(status_pembayaran, status_dana)',
      'CREATE INDEX idx_trx_detail_transaksi ON keuangan_transaksi_detail(transaksi_id)',
      'CREATE INDEX idx_trx_detail_tagihan ON keuangan_transaksi_detail(tagihan_id)'
    ];
    for (const sql of indexes) {
      try {
        await pool.query(sql);
      } catch (_) {
        // ignore jika index sudah ada
      }
    }
    isIndexesEnsured = true;
  } catch (err) {
    // ignore
  }
};

/**
 * Otomatis mencairkan (Auto-Settlement) transaksi Midtrans yang sudah melewati H+N hari
 * sesuai pengaturan di keuangan_siklus_spp (auto_settlement_midtrans_hari)
 */
export const runAutoSettlementMidtransIfDue = async () => {
  try {
    await ensureSiklusSppTable();
    await ensureTabunganTables();
    await ensureInfakTables();
    const [cfgRows] = await pool.query(
      'SELECT auto_settlement_midtrans_hari FROM keuangan_siklus_spp WHERE id = 1 LIMIT 1'
    );
    const hari = parseInt(cfgRows?.[0]?.auto_settlement_midtrans_hari ?? 1, 10);
    if (isNaN(hari) || hari <= 0) return;

    const [[dueRows], [dueTabRows], [dueInfRows]] = await Promise.all([
      pool.query(`
        SELECT id, nomor_transaksi, total_bayar, COALESCE(NULLIF(nominal_pokok, 0), total_bayar) as nominal_pokok_efektif
        FROM keuangan_transaksi_pembayaran
        WHERE status_pembayaran = 'Berhasil'
          AND COALESCE(status_dana, '') = 'Mengendap di Midtrans'
          AND COALESCE(tanggal_bayar, created_at) IS NOT NULL
          AND DATEDIFF(CURDATE(), DATE(COALESCE(tanggal_bayar, created_at))) >= ?
      `, [hari]),
      pool.query(`
        SELECT id, kode_transaksi, nominal as nominal_pokok_efektif
        FROM santri_tabungan_transaksi
        WHERE jenis_transaksi = 'masuk'
          AND COALESCE(status_dana, '') = 'Mengendap di Midtrans'
          AND COALESCE(tanggal_transaksi, created_at) IS NOT NULL
          AND DATEDIFF(CURDATE(), DATE(COALESCE(tanggal_transaksi, created_at))) >= ?
      `, [hari]),
      pool.query(`
        SELECT id, kode_transaksi, nominal as nominal_pokok_efektif
        FROM pesantren_infak_transaksi
        WHERE status = 'Berhasil'
          AND COALESCE(status_dana, '') = 'Mengendap di Midtrans'
          AND tanggal_transaksi IS NOT NULL
          AND DATEDIFF(CURDATE(), DATE(tanggal_transaksi)) >= ?
      `, [hari])
    ]);

    const totalCount = (dueRows?.length || 0) + (dueTabRows?.length || 0) + (dueInfRows?.length || 0);
    if (totalCount === 0) return;

    const sumArr = (arr) => (arr || []).reduce(
      (sum, r) => sum + Math.round(parseFloat(r.nominal_pokok_efektif || r.total_bayar || 0)),
      0
    );
    const totalPokokCair = sumArr(dueRows) + sumArr(dueTabRows) + sumArr(dueInfRows);
    if (totalPokokCair <= 0) return;

    const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const rand4 = Math.floor(1000 + Math.random() * 9000);
    const kodeMutasi = `AUTO-MID-${datePart}-${rand4}`;
    const ketAuto = `Auto-Settlement Midtrans (H+${hari} Hari) — ${totalCount} Transaksi Otomatis Masuk ke Rekening Bank`;

    const [bukuRes] = await pool.query(`
      INSERT INTO keuangan_buku_kas
      (kode_mutasi, tanggal, jenis_transaksi, kategori, kantong_sumber, kantong_tujuan, nominal, biaya_admin, keterangan, penanggung_jawab, jumlah_trx_dicairkan)
      VALUES (?, NOW(), 'Pencairan Midtrans ke Bank', 'Auto-Settlement Midtrans', 'Midtrans', 'Rekening Bank', ?, 0, ?, ?, ?)
    `, [
      kodeMutasi,
      totalPokokCair,
      ketAuto,
      `Sistem Otomatis (H+${hari})`,
      totalCount
    ]);

    const bukuKasId = bukuRes.insertId;

    if (dueRows && dueRows.length > 0) {
      const idsToUpdate = dueRows.map((r) => r.id);
      const idPlaceholders = idsToUpdate.map(() => '?').join(',');
      await pool.query(`
        UPDATE keuangan_transaksi_pembayaran
        SET status_dana = 'Di Rekening Bank',
            tanggal_cair_bank = NOW(),
            buku_kas_pencairan_id = ?,
            updated_at = NOW()
        WHERE id IN (${idPlaceholders})
      `, [bukuKasId, ...idsToUpdate]);
    }

    if (dueTabRows && dueTabRows.length > 0) {
      const idsTab = dueTabRows.map((r) => r.id);
      const phTab = idsTab.map(() => '?').join(',');
      await pool.query(`
        UPDATE santri_tabungan_transaksi
        SET status_dana = 'Di Rekening Bank',
            tanggal_cair_bank = NOW(),
            buku_kas_pencairan_id = ?
        WHERE id IN (${phTab})
      `, [bukuKasId, ...idsTab]);
    }

    if (dueInfRows && dueInfRows.length > 0) {
      const idsInf = dueInfRows.map((r) => r.id);
      const phInf = idsInf.map(() => '?').join(',');
      await pool.query(`
        UPDATE pesantren_infak_transaksi
        SET status_dana = 'Di Rekening Bank',
            tanggal_cair_bank = NOW(),
            buku_kas_pencairan_id = ?
        WHERE id IN (${phInf})
      `, [bukuKasId, ...idsInf]);
    }
  } catch (err) {
    console.warn('[AUTO SETTLEMENT MIDTRANS NOTICE]', err.message);
  }
};

/**
 * Menghitung posisi 3 Kantong Saldo (Kas Tunai, Rekening Bank, Mengendap Midtrans)
 * serta akumulasi Buku Kas (Pemasukan Lain, Pengeluaran, Setor Tunai, Tarik Tunai, Pencairan Midtrans)
 */
export const getRingkasanKantongKas = async () => {
  await ensureKeuanganIndexes();
  await ensureTabunganTables();
  await ensureInfakTables();
  await ensureTransferManualTables().catch(() => {});
  await runAutoSettlementMidtransIfDue();
  try {
    const [
      [trxRows],
      [bukuRows],
      [tabRows],
      [infRows]
    ] = await Promise.all([
      pool.query(`
        SELECT
          COALESCE(SUM(CASE
            WHEN COALESCE(status_dana, '') = 'Di Kas Tunai'
              OR (COALESCE(status_dana, '') = '' AND metode_pembayaran = 'Tunai')
            THEN COALESCE(NULLIF(nominal_pokok, 0), total_bayar)
            ELSE 0
          END), 0) as masuk_tagihan_tunai,

          COALESCE(SUM(CASE
            WHEN COALESCE(status_dana, '') = 'Mengendap di Midtrans'
            THEN COALESCE(NULLIF(nominal_pokok, 0), total_bayar)
            ELSE 0
          END), 0) as saldo_mengendap_midtrans,

          COUNT(CASE WHEN COALESCE(status_dana, '') = 'Mengendap di Midtrans' THEN 1 END) as jumlah_trx_mengendap_midtrans,

          COALESCE(SUM(CASE
            WHEN COALESCE(status_dana, '') = 'Di Rekening Bank'
              AND (snap_token IS NOT NULL OR metode_pembayaran IN ('QRIS', 'Virtual Account') OR LOWER(COALESCE(channel_pembayaran, '')) LIKE '%midtrans%')
            THEN COALESCE(NULLIF(nominal_pokok, 0), total_bayar)
            ELSE 0
          END), 0) as total_midtrans_sudah_cair,

          COALESCE(SUM(CASE
            WHEN COALESCE(status_dana, '') = 'Di Rekening Bank'
              AND NOT (snap_token IS NOT NULL OR metode_pembayaran IN ('QRIS', 'Virtual Account') OR LOWER(COALESCE(channel_pembayaran, '')) LIKE '%midtrans%')
            THEN COALESCE(NULLIF(nominal_pokok, 0), total_bayar)
            ELSE 0
          END), 0) as masuk_tagihan_transfer,

          COALESCE(SUM(COALESCE(NULLIF(nominal_pokok, 0), total_bayar)), 0) as total_tagihan_pokok_sah,
          COALESCE(SUM(total_bayar), 0) as total_gross_pembayaran,
          COALESCE(SUM(COALESCE(nominal_fee_gateway, 0)), 0) as total_fee_midtrans
        FROM keuangan_transaksi_pembayaran
        WHERE status_pembayaran = 'Berhasil'
      `),
      pool.query(`
        SELECT
          COALESCE(SUM(CASE WHEN jenis_transaksi = 'Pemasukan Lain' AND kantong_tujuan = 'Kas Tunai' THEN nominal ELSE 0 END), 0) as pemasukan_lain_tunai,
          COALESCE(SUM(CASE WHEN jenis_transaksi = 'Pemasukan Lain' AND kantong_tujuan = 'Rekening Bank' THEN nominal ELSE 0 END), 0) as pemasukan_lain_bank,
          COALESCE(SUM(CASE WHEN jenis_transaksi = 'Pengeluaran' AND kantong_sumber = 'Kas Tunai' THEN (nominal + COALESCE(biaya_admin, 0)) ELSE 0 END), 0) as pengeluaran_tunai,
          COALESCE(SUM(CASE WHEN jenis_transaksi = 'Pengeluaran' AND kantong_sumber = 'Rekening Bank' THEN (nominal + COALESCE(biaya_admin, 0)) ELSE 0 END), 0) as pengeluaran_bank,
          COALESCE(SUM(CASE WHEN jenis_transaksi = 'Setor Tunai ke Bank' THEN nominal ELSE 0 END), 0) as setor_tunai_ke_bank,
          COALESCE(SUM(CASE WHEN jenis_transaksi = 'Setor Tunai ke Bank' THEN COALESCE(biaya_admin, 0) ELSE 0 END), 0) as biaya_admin_setor,
          COALESCE(SUM(CASE WHEN jenis_transaksi = 'Tarik Tunai dari Bank' THEN nominal ELSE 0 END), 0) as tarik_tunai_dari_bank,
          COALESCE(SUM(CASE WHEN jenis_transaksi = 'Tarik Tunai dari Bank' THEN COALESCE(biaya_admin, 0) ELSE 0 END), 0) as biaya_admin_tarik,
          COALESCE(SUM(CASE WHEN jenis_transaksi = 'Pencairan Midtrans ke Bank' THEN nominal ELSE 0 END), 0) as mutasi_pencairan_midtrans,
          COALESCE(SUM(CASE WHEN jenis_transaksi = 'Pencairan Midtrans ke Bank' THEN COALESCE(biaya_admin, 0) ELSE 0 END), 0) as biaya_admin_pencairan_midtrans,
          COUNT(*) as total_catatan_buku_kas
        FROM keuangan_buku_kas
      `),
      pool.query(`
        SELECT
          COALESCE(SUM(CASE
            WHEN jenis_transaksi = 'masuk'
              AND (COALESCE(status_dana, '') = 'Di Kas Tunai' OR (COALESCE(status_dana, '') = '' AND COALESCE(metode_pembayaran, 'Tunai') = 'Tunai'))
            THEN nominal ELSE 0 END), 0) as masuk_tabungan_tunai,

          COALESCE(SUM(CASE
            WHEN jenis_transaksi = 'masuk'
              AND COALESCE(status_dana, '') = 'Di Rekening Bank'
              AND NOT (kode_transaksi LIKE 'TOPUP-%' OR LOWER(COALESCE(metode_pembayaran, '')) LIKE '%midtrans%')
            THEN nominal ELSE 0 END), 0) as masuk_tabungan_transfer,

          COALESCE(SUM(CASE
            WHEN jenis_transaksi = 'masuk'
              AND COALESCE(status_dana, '') = 'Mengendap di Midtrans'
            THEN nominal ELSE 0 END), 0) as tabungan_mengendap_midtrans,

          COUNT(CASE WHEN jenis_transaksi = 'masuk' AND COALESCE(status_dana, '') = 'Mengendap di Midtrans' THEN 1 END) as jumlah_tabungan_mengendap_midtrans,

          COALESCE(SUM(CASE
            WHEN jenis_transaksi = 'masuk'
              AND COALESCE(status_dana, '') = 'Di Rekening Bank'
              AND (kode_transaksi LIKE 'TOPUP-%' OR LOWER(COALESCE(metode_pembayaran, '')) LIKE '%midtrans%')
            THEN nominal ELSE 0 END), 0) as tabungan_midtrans_sudah_cair,

          COALESCE(SUM(CASE
            WHEN jenis_transaksi = 'keluar'
              AND COALESCE(status_dana, 'Di Kas Tunai') != 'Di Rekening Bank'
            THEN nominal ELSE 0 END), 0) as keluar_tabungan_tunai,

          COALESCE(SUM(CASE
            WHEN jenis_transaksi = 'keluar'
              AND COALESCE(status_dana, '') = 'Di Rekening Bank'
            THEN nominal ELSE 0 END), 0) as keluar_tabungan_bank,

          COALESCE(SUM(CASE WHEN jenis_transaksi = 'masuk' THEN nominal ELSE 0 END), 0) as total_masuk_tabungan,
          COALESCE(SUM(CASE WHEN jenis_transaksi = 'keluar' THEN nominal ELSE 0 END), 0) as total_keluar_tabungan
        FROM santri_tabungan_transaksi
      `),
      pool.query(`
        SELECT
          COALESCE(SUM(CASE
            WHEN COALESCE(status_dana, '') = 'Di Kas Tunai'
              OR (COALESCE(status_dana, '') = '' AND COALESCE(metode_pembayaran, '') = 'Tunai')
            THEN nominal ELSE 0 END), 0) as masuk_infak_tunai,

          COALESCE(SUM(CASE
            WHEN COALESCE(status_dana, '') = 'Di Rekening Bank'
              AND NOT (snap_token IS NOT NULL OR metode_pembayaran IN ('QRIS', 'Virtual Account') OR kode_transaksi LIKE 'INFAK-%')
            THEN nominal ELSE 0 END), 0) as masuk_infak_transfer,

          COALESCE(SUM(CASE
            WHEN COALESCE(status_dana, '') = 'Mengendap di Midtrans'
            THEN nominal ELSE 0 END), 0) as infak_mengendap_midtrans,

          COUNT(CASE WHEN COALESCE(status_dana, '') = 'Mengendap di Midtrans' THEN 1 END) as jumlah_infak_mengendap_midtrans,

          COALESCE(SUM(CASE
            WHEN COALESCE(status_dana, '') = 'Di Rekening Bank'
              AND (snap_token IS NOT NULL OR metode_pembayaran IN ('QRIS', 'Virtual Account') OR kode_transaksi LIKE 'INFAK-%')
            THEN nominal ELSE 0 END), 0) as infak_midtrans_sudah_cair,

          COALESCE(SUM(nominal), 0) as total_infak_berhasil
        FROM pesantren_infak_transaksi
        WHERE status = 'Berhasil'
      `)
    ]);

    const t = trxRows?.[0] || {};
    const b = bukuRows?.[0] || {};
    const tb = tabRows?.[0] || {};
    const inf = infRows?.[0] || {};

    const masukTabunganTunai = Number(tb.masuk_tabungan_tunai || 0);
    const masukTabunganTransfer = Number(tb.masuk_tabungan_transfer || 0);
    const tabunganMengendapMidtrans = Number(tb.tabungan_mengendap_midtrans || 0);
    const jumlahTabunganMengendapMidtrans = Number(tb.jumlah_tabungan_mengendap_midtrans || 0);
    const tabunganMidtransSudahCair = Number(tb.tabungan_midtrans_sudah_cair || 0);
    const keluarTabunganTunai = Number(tb.keluar_tabungan_tunai || 0);
    const keluarTabunganBank = Number(tb.keluar_tabungan_bank || 0);
    const danaTitipanTabungan = Math.max(0, Number(tb.total_masuk_tabungan || 0) - Number(tb.total_keluar_tabungan || 0));

    const masukInfakTunai = Number(inf.masuk_infak_tunai || 0);
    const masukInfakTransfer = Number(inf.masuk_infak_transfer || 0);
    const infakMengendapMidtrans = Number(inf.infak_mengendap_midtrans || 0);
    const jumlahInfakMengendapMidtrans = Number(inf.jumlah_infak_mengendap_midtrans || 0);
    const infakMidtransSudahCair = Number(inf.infak_midtrans_sudah_cair || 0);
    const danaInfakDonasi = Number(inf.total_infak_berhasil || 0);

    const masukTagihanTunai = Number(t.masuk_tagihan_tunai || 0) + masukTabunganTunai + masukInfakTunai;
    const masukTagihanTransfer = Number(t.masuk_tagihan_transfer || 0) + masukTabunganTransfer + masukInfakTransfer;
    const saldoMengendapMidtrans =
      Number(t.saldo_mengendap_midtrans || 0) + tabunganMengendapMidtrans + infakMengendapMidtrans;
    const jumlahTrxMengendapMidtrans =
      Number(t.jumlah_trx_mengendap_midtrans || 0) + jumlahTabunganMengendapMidtrans + jumlahInfakMengendapMidtrans;
    const totalMidtransSudahCair =
      Number(t.total_midtrans_sudah_cair || 0) + tabunganMidtransSudahCair + infakMidtransSudahCair;
    const totalTagihanPokokSah = Number(t.total_tagihan_pokok_sah || 0);
    const totalGrossPembayaran = Number(t.total_gross_pembayaran || 0);
    const totalFeeMidtrans = Number(t.total_fee_midtrans || 0);

    const pemasukanLainTunai = Number(b.pemasukan_lain_tunai || 0);
    const pemasukanLainBank = Number(b.pemasukan_lain_bank || 0);
    const totalPemasukanLain = pemasukanLainTunai + pemasukanLainBank;

    const pengeluaranTunai = Number(b.pengeluaran_tunai || 0) + keluarTabunganTunai;
    const pengeluaranBank = Number(b.pengeluaran_bank || 0) + keluarTabunganBank;
    const biayaAdminSetor = Number(b.biaya_admin_setor || 0);
    const biayaAdminTarik = Number(b.biaya_admin_tarik || 0);
    const biayaAdminPencairanMidtrans = Number(b.biaya_admin_pencairan_midtrans || 0);
    const totalPengeluaran =
      pengeluaranTunai +
      pengeluaranBank +
      biayaAdminSetor +
      biayaAdminTarik +
      biayaAdminPencairanMidtrans;

    const setorTunaiKeBank = Number(b.setor_tunai_ke_bank || 0);
    const tarikTunaiDariBank = Number(b.tarik_tunai_dari_bank || 0);

    // Posisi Riil 3 Kantong (Gabungan Tagihan + Tabungan + Infak + Buku Kas)
    const saldoKasTunai =
      masukTagihanTunai +
      pemasukanLainTunai -
      setorTunaiKeBank +
      tarikTunaiDariBank -
      pengeluaranTunai -
      biayaAdminSetor;

    const saldoRekeningBank =
      masukTagihanTransfer +
      totalMidtransSudahCair +
      pemasukanLainBank +
      setorTunaiKeBank -
      tarikTunaiDariBank -
      pengeluaranBank -
      biayaAdminTarik -
      biayaAdminPencairanMidtrans;

    const saldoSiapPakai = saldoKasTunai + saldoRekeningBank;
    const totalSemuaDanaTermasukMidtrans = saldoSiapPakai + saldoMengendapMidtrans;
    const danaOperasionalPesantren =
      totalSemuaDanaTermasukMidtrans - danaTitipanTabungan - danaInfakDonasi;
    const totalPenerimaanSemua =
      totalTagihanPokokSah +
      Number(tb.total_masuk_tabungan || 0) +
      danaInfakDonasi +
      totalPemasukanLain;

    // Rincian saldo per rekening bank (sinkron dengan keuangan_rekening_transfer / Master Bank)
    let rekeningBankList = [];
    try {
      const [[rekMasterRows], [rekTrfRows], [rekBukuRows]] = await Promise.all([
        pool.query(
          'SELECT id, bank_id, nama_bank, nomor_rekening, atas_nama, is_active FROM keuangan_rekening_transfer ORDER BY is_active DESC, urutan ASC, id ASC'
        ),
        pool.query(`
          SELECT
            rekening_tujuan_id,
            COALESCE(SUM(COALESCE(NULLIF(nominal_pokok, 0), total_bayar)), 0) as total_masuk
          FROM keuangan_transaksi_pembayaran
          WHERE status_pembayaran = 'Berhasil'
            AND COALESCE(status_dana, '') = 'Di Rekening Bank'
            AND NOT (snap_token IS NOT NULL OR metode_pembayaran IN ('QRIS', 'Virtual Account') OR LOWER(COALESCE(channel_pembayaran, '')) LIKE '%midtrans%')
            AND rekening_tujuan_id IS NOT NULL
          GROUP BY rekening_tujuan_id
        `),
        pool.query(`
          SELECT
            rekening_bank_id,
            COALESCE(SUM(CASE
              WHEN (jenis_transaksi = 'Pemasukan Lain' AND kantong_tujuan = 'Rekening Bank')
                OR jenis_transaksi IN ('Setor Tunai ke Bank', 'Pencairan Midtrans ke Bank')
              THEN nominal ELSE 0 END), 0) as masuk_bank,
            COALESCE(SUM(CASE
              WHEN (jenis_transaksi = 'Pengeluaran' AND kantong_sumber = 'Rekening Bank')
                OR jenis_transaksi = 'Tarik Tunai dari Bank'
              THEN (nominal + COALESCE(biaya_admin, 0))
              WHEN jenis_transaksi = 'Pencairan Midtrans ke Bank'
              THEN COALESCE(biaya_admin, 0)
              ELSE 0 END), 0) as keluar_bank,
            COUNT(*) as mutasi_count
          FROM keuangan_buku_kas
          WHERE rekening_bank_id IS NOT NULL
          GROUP BY rekening_bank_id
        `)
      ]);

      const trfMap = new Map((rekTrfRows || []).map((r) => [Number(r.rekening_tujuan_id), Number(r.total_masuk || 0)]));
      const bkMap = new Map((rekBukuRows || []).map((r) => [Number(r.rekening_bank_id), r]));

      rekeningBankList = (rekMasterRows || [])
        .map((r) => {
          const rid = Number(r.id);
          const masukTrf = trfMap.get(rid) || 0;
          const bk = bkMap.get(rid);
          const masukBk = Number(bk?.masuk_bank || 0);
          const keluarBk = Number(bk?.keluar_bank || 0);
          const saldo = masukTrf + masukBk - keluarBk;
          const hasActivity = masukTrf !== 0 || Number(bk?.mutasi_count || 0) > 0;
          return {
            id: rid,
            bank_id: r.bank_id || null,
            nama_bank: r.nama_bank,
            nomor_rekening: r.nomor_rekening,
            atas_nama: r.atas_nama,
            label: `${r.nama_bank} - ${r.nomor_rekening}`,
            is_active: Number(r.is_active) === 1,
            has_activity: hasActivity,
            saldo
          };
        })
        .filter((r) => r.is_active || r.saldo !== 0 || r.has_activity)
        .map(({ has_activity, ...rest }) => rest);
    } catch (_) {
      rekeningBankList = [];
    }

    const totalMappedBankSaldo = rekeningBankList.reduce((sum, r) => sum + Number(r.saldo || 0), 0);
    const saldoRekeningBankUmum = saldoRekeningBank - totalMappedBankSaldo;

    return {
      saldo_kas_tunai: saldoKasTunai,
      saldo_rekening_bank: saldoRekeningBank,
      saldo_rekening_bank_umum: saldoRekeningBankUmum,
      rekening_bank_list: rekeningBankList,
      saldo_mengendap_midtrans: saldoMengendapMidtrans,
      jumlah_trx_mengendap_midtrans: jumlahTrxMengendapMidtrans,
      saldo_siap_pakai: saldoSiapPakai,
      dana_operasional_pesantren: danaOperasionalPesantren,
      dana_titipan_tabungan: danaTitipanTabungan,
      dana_infak_donasi: danaInfakDonasi,
      masuk_tagihan_tunai: masukTagihanTunai,
      masuk_tagihan_transfer: masukTagihanTransfer,
      masuk_tabungan_tunai: masukTabunganTunai,
      masuk_tabungan_transfer: masukTabunganTransfer,
      keluar_tabungan_tunai: keluarTabunganTunai,
      keluar_tabungan_bank: keluarTabunganBank,
      masuk_infak_tunai: masukInfakTunai,
      masuk_infak_transfer: masukInfakTransfer,
      total_midtrans_sudah_cair: totalMidtransSudahCair,
      total_tagihan_pokok_sah: totalTagihanPokokSah,
      total_gross_pembayaran: totalGrossPembayaran,
      total_fee_midtrans: totalFeeMidtrans,
      pemasukan_lain_tunai: pemasukanLainTunai,
      pemasukan_lain_bank: pemasukanLainBank,
      total_pemasukan_lain: totalPemasukanLain,
      pengeluaran_tunai: pengeluaranTunai,
      pengeluaran_bank: pengeluaranBank,
      total_pengeluaran: totalPengeluaran,
      setor_tunai_ke_bank: setorTunaiKeBank,
      tarik_tunai_dari_bank: tarikTunaiDariBank,
      biaya_admin_pencairan_midtrans: biayaAdminPencairanMidtrans,
      total_penerimaan_semua: totalPenerimaanSemua,
      total_catatan_buku_kas: Number(b.total_catatan_buku_kas || 0)
    };
  } catch (err) {
    console.warn('[RINGKASAN KANTONG KAS NOTICE]', err.message);
    return {
      saldo_kas_tunai: 0,
      saldo_rekening_bank: 0,
      saldo_rekening_bank_umum: 0,
      rekening_bank_list: [],
      saldo_mengendap_midtrans: 0,
      jumlah_trx_mengendap_midtrans: 0,
      saldo_siap_pakai: 0,
      masuk_tagihan_tunai: 0,
      masuk_tagihan_transfer: 0,
      total_midtrans_sudah_cair: 0,
      total_tagihan_pokok_sah: 0,
      total_gross_pembayaran: 0,
      total_fee_midtrans: 0,
      pemasukan_lain_tunai: 0,
      pemasukan_lain_bank: 0,
      total_pemasukan_lain: 0,
      pengeluaran_tunai: 0,
      pengeluaran_bank: 0,
      total_pengeluaran: 0,
      setor_tunai_ke_bank: 0,
      tarik_tunai_dari_bank: 0,
      biaya_admin_pencairan_midtrans: 0,
      total_penerimaan_semua: 0,
      total_catatan_buku_kas: 0
    };
  }
};

/**
 * Mengambil pengaturan tanggal siklus & jatuh tempo SPP
 */
export const getSiklusSppData = async () => {
  await ensureSiklusSppTable();
  try {
    const [rows] = await pool.query('SELECT * FROM keuangan_siklus_spp WHERE id = 1 LIMIT 1');
    if (rows && rows.length > 0) {
      const { pin_hapus_tagihan_hash, ...safeRow } = rows[0];
      return {
        ...safeRow,
        has_custom_pin_hapus: Boolean(pin_hapus_tagihan_hash)
      };
    }
    return {
      tgl_terbit_spp: 5,
      tgl_jatuh_tempo_spp: 10,
      auto_settlement_midtrans_hari: 1,
      biaya_admin_midtrans_va: 4440,
      biaya_admin_midtrans_qris_persen: 0.78,
      bebankan_fee_midtrans_ortu: 1,
      has_custom_pin_hapus: false
    };
  } catch (e) {
    return {
      tgl_terbit_spp: 5,
      tgl_jatuh_tempo_spp: 10,
      auto_settlement_midtrans_hari: 1,
      biaya_admin_midtrans_va: 4440,
      biaya_admin_midtrans_qris_persen: 0.78,
      bebankan_fee_midtrans_ortu: 1,
      has_custom_pin_hapus: false
    };
  }
};

/**
 * GET /api/keuangan/siklus-spp
 */
export const getSiklusSpp = async (req, res) => {
  try {
    const data = await getSiklusSppData();
    return sendSuccess(res, 'Pengaturan siklus SPP berhasil diambil', data);
  } catch (err) {
    return sendError(res, err.message, 500);
  }
};

/**
 * POST /api/keuangan/siklus-spp
 * Menyimpan tanggal terbit, batas akhir pembayaran (jatuh tempo) SPP,
 * serta pengaturan Auto-Settlement Midtrans (H+N hari) & Biaya Admin+PPN Orang Tua
 */
export const updateSiklusSpp = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    await ensureSiklusSppTable();
    const {
      tgl_terbit_spp,
      tgl_jatuh_tempo_spp,
      auto_settlement_midtrans_hari,
      biaya_admin_midtrans_va,
      biaya_admin_midtrans_qris_persen,
      bebankan_fee_midtrans_ortu,
      apply_to_existing = true
    } = req.body;

    const existing = await getSiklusSppData();
    const terbit = Math.max(1, Math.min(28, parseInt(tgl_terbit_spp ?? existing.tgl_terbit_spp) || 5));
    const tempo = Math.max(1, Math.min(28, parseInt(tgl_jatuh_tempo_spp ?? existing.tgl_jatuh_tempo_spp) || 10));
    const settlementHari = auto_settlement_midtrans_hari !== undefined
      ? Math.max(0, Math.min(30, parseInt(auto_settlement_midtrans_hari, 10) || 0))
      : Number(existing.auto_settlement_midtrans_hari ?? 1);
    const feeVa = biaya_admin_midtrans_va !== undefined
      ? Math.max(0, parseInt(biaya_admin_midtrans_va, 10) || 4440)
      : Number(existing.biaya_admin_midtrans_va ?? 4440);
    const feeQris = biaya_admin_midtrans_qris_persen !== undefined
      ? Math.max(0, parseFloat(biaya_admin_midtrans_qris_persen) || 0.78)
      : Number(existing.biaya_admin_midtrans_qris_persen ?? 0.78);
    const bebankanOrtu = bebankan_fee_midtrans_ortu !== undefined
      ? (bebankan_fee_midtrans_ortu ? 1 : 0)
      : Number(existing.bebankan_fee_midtrans_ortu ?? 1);

    await connection.beginTransaction();

    await connection.query(`
      UPDATE keuangan_siklus_spp SET
        tgl_terbit_spp = ?,
        tgl_jatuh_tempo_spp = ?,
        auto_settlement_midtrans_hari = ?,
        biaya_admin_midtrans_va = ?,
        biaya_admin_midtrans_qris_persen = ?,
        bebankan_fee_midtrans_ortu = ?,
        keterangan = CONCAT('Tagihan terbit per tgl ', ?, ', batas akhir tgl ', ?, '. Auto-Settlement Midtrans: H+', ?, ' hari.'),
        updated_at = NOW()
      WHERE id = 1
    `, [terbit, tempo, settlementHari, feeVa, feeQris, bebankanOrtu, terbit, tempo, settlementHari]);

    let affectedCount = 0;
    if (apply_to_existing && (tgl_terbit_spp !== undefined || tgl_jatuh_tempo_spp !== undefined)) {
      const padTempo = String(tempo).padStart(2, '0');
      const [upRes] = await connection.query(`
        UPDATE keuangan_tagihan
        SET jatuh_tempo = CONCAT(DATE_FORMAT(jatuh_tempo, '%Y-%m-'), ?)
        WHERE kategori = 'Bulanan' 
          AND status != 'Lunas' 
          AND jatuh_tempo IS NOT NULL
      `, [padTempo]);
      affectedCount = upRes.affectedRows || 0;
    }

    await connection.commit();
    await runAutoSettlementMidtransIfDue();

    const modeSettlementLabel = settlementHari === 0 ? 'Manual' : `Otomatis H+${settlementHari} Hari`;
    return sendSuccess(res, `Pengaturan berhasil disimpan (Siklus SPP Tgl ${terbit}-${tempo}, Pencairan Midtrans: ${modeSettlementLabel}).`, {
      tgl_terbit_spp: terbit,
      tgl_jatuh_tempo_spp: tempo,
      auto_settlement_midtrans_hari: settlementHari,
      biaya_admin_midtrans_va: feeVa,
      biaya_admin_midtrans_qris_persen: feeQris,
      bebankan_fee_midtrans_ortu: bebankanOrtu,
      tagihan_updated: affectedCount
    });
  } catch (err) {
    await connection.rollback();
    return sendError(res, `Gagal menyimpan pengaturan keuangan: ${err.message}`, 500);
  } finally {
    connection.release();
  }
};

/**
 * GET /api/keuangan/admin/pin-hapus/status
 * Status PIN keamanan hapus tagihan (tidak mengembalikan hash)
 */
export const getPinHapusStatus = async (req, res) => {
  try {
    const { has_custom_pin } = await getPinHapusState();
    return sendSuccess(res, 'Status PIN keamanan berhasil dimuat', { has_custom_pin });
  } catch (err) {
    return sendError(res, `Gagal memuat status PIN: ${err.message}`, 500);
  }
};

/**
 * POST /api/keuangan/admin/pin-hapus
 * Mengatur atau mengubah PIN keamanan hapus tagihan
 */
export const updatePinHapusTagihan = async (req, res) => {
  try {
    if (req.user && !canAccessKeuangan(req.user)) {
      return sendError(res, 'Akses ditolak', 403);
    }

    const { pin_lama, pin_baru } = req.body || {};
    const cleanNewPin = String(pin_baru || '').trim();

    if (!/^\d{4,8}$/.test(cleanNewPin)) {
      return sendError(res, 'PIN baru harus berupa 4 sampai 8 digit angka', 400);
    }

    const isOldValid = await verifyPinHapus(pin_lama);
    if (!isOldValid) {
      return sendError(res, 'PIN lama tidak sesuai', 403);
    }

    const newHash = hashPinHapus(cleanNewPin);
    await pool.query(
      'UPDATE keuangan_siklus_spp SET pin_hapus_tagihan_hash = ?, updated_at = NOW() WHERE id = 1',
      [newHash]
    );

    return sendSuccess(res, 'PIN keamanan hapus tagihan berhasil diperbarui', {
      has_custom_pin: true
    });
  } catch (err) {
    return sendError(res, `Gagal memperbarui PIN keamanan: ${err.message}`, 500);
  }
};

/**
 * Helper Internal: Generate Auto Tagihan (SPP Bulanan Okt 2026 - Jun 2027 + Tagihan Bebas Non-Bulanan) untuk 1 Santri
 */
/**
 * Helper Internal: Generate Auto Tagihan Berdasarkan Sekolah (SMP: 505rb, SMA: 565rb, SMK: 565rb)
 */
const ensureAutoTagihanForSantri = async (santriId, connectionOrPool = pool) => {
  // Ambil data sekolah & jenjang santri
  let jenjang = 'SMP';
  let namaSekolah = 'SMP Nurul Wafa';
  try {
    const [sRows] = await connectionOrPool.query(`
      SELECT s.id, s.nama_santri, s.nama_kelas, s.sekolah_id, s.nama_sekolah, s.tingkat_sekolah, sk.jenjang
      FROM santri s
      LEFT JOIN sekolah sk ON s.sekolah_id = sk.id
      WHERE s.id = ?
    `, [santriId]);
    if (sRows && sRows.length > 0) {
      const s = sRows[0];
      if (s.jenjang) {
        jenjang = s.jenjang;
        namaSekolah = s.nama_sekolah || `${jenjang} Nurul Wafa`;
      } else if (String(s.nama_sekolah || '').toUpperCase().includes('SMA')) {
        jenjang = 'SMA';
        namaSekolah = 'SMA Nurul Wafa';
      } else if (String(s.nama_sekolah || '').toUpperCase().includes('SMK')) {
        jenjang = 'SMK';
        namaSekolah = 'SMK Nurul Wafa';
      } else if (String(s.nama_sekolah || '').toUpperCase().includes('SMP')) {
        jenjang = 'SMP';
        namaSekolah = 'SMP Nurul Wafa';
      } else {
        const kStr = String(s.nama_kelas || '');
        if (kStr.includes('1 Wustho') || kStr.includes('2 Wustho') || kStr.includes('3 Wustho') || kStr.includes('Kelas 1') || kStr.includes('Kelas 2') || kStr.includes('Kelas 3')) {
          jenjang = 'SMP';
          namaSekolah = 'SMP Nurul Wafa';
        } else {
          jenjang = 'SMA';
          namaSekolah = 'SMA Nurul Wafa';
        }
      }
    }
  } catch (e) {}

  // Tarif Resmi Sesuai Jenjang Sekolah
  // SMP: SPP Rp 505.000 | Biaya Awal Rp 1.890.000
  // SMA: SPP Rp 565.000 | Biaya Awal Rp 2.040.000
  // SMK: SPP Rp 565.000 | Biaya Awal Rp 2.400.000
  const nominalSpp = jenjang === 'SMP' ? 505000 : 565000;
  const nominalAwal = jenjang === 'SMP' ? 1890000 : jenjang === 'SMA' ? 2040000 : 2400000;
  const judulSpp = `Biaya Makan Bulanan ${jenjang}`;
  const judulAwal = `Biaya Awal Masuk ${jenjang} (Adm Sekolah & Pesantren)`;

  // Cari komponen ID di keuangan_komponen_biaya
  let [kompRows] = await connectionOrPool.query('SELECT * FROM keuangan_komponen_biaya WHERE is_active = 1');
  let kompBulanan = (kompRows || []).find(k => k.kategori === 'Bulanan' && String(k.nama_komponen || '').includes(jenjang)) ||
                    (kompRows || []).find(k => k.kategori === 'Bulanan');
  let kompBebas = (kompRows || []).find(k => k.kategori !== 'Bulanan' && String(k.nama_komponen || '').includes(jenjang)) ||
                  (kompRows || []).find(k => k.kategori !== 'Bulanan');

  const bulananId = kompBulanan?.id || 1;
  const bebasId = kompBebas?.id || 2;

  const siklus = await getSiklusSppData();
  const padTempo = String(siklus.tgl_jatuh_tempo_spp || 10).padStart(2, '0');

  const periodeBulananList = [
    { bulan: 'Oktober 2026', jatuhTempo: `2026-10-${padTempo}`, prefix: '2610' },
    { bulan: 'November 2026', jatuhTempo: `2026-11-${padTempo}`, prefix: '2611' },
    { bulan: 'Desember 2026', jatuhTempo: `2026-12-${padTempo}`, prefix: '2612' },
    { bulan: 'Januari 2027', jatuhTempo: `2027-01-${padTempo}`, prefix: '2701' },
    { bulan: 'Februari 2027', jatuhTempo: `2027-02-${padTempo}`, prefix: '2702' },
    { bulan: 'Maret 2027', jatuhTempo: `2027-03-${padTempo}`, prefix: '2703' },
    { bulan: 'April 2027', jatuhTempo: `2027-04-${padTempo}`, prefix: '2704' },
    { bulan: 'Mei 2027', jatuhTempo: `2027-05-${padTempo}`, prefix: '2705' },
    { bulan: 'Juni 2027', jatuhTempo: `2027-06-${padTempo}`, prefix: '2706' }
  ];

  const [existingRows] = await connectionOrPool.query(
    'SELECT id, kategori, periode_bulan FROM keuangan_tagihan WHERE santri_id = ?',
    [santriId]
  );

  let insertedCount = 0;

  // 1. Generate 9 Bulan SPP Rutin (Oktober 2026 - Juni 2027) Sesuai Tarif Sekolah
  for (let i = 0; i < periodeBulananList.length; i++) {
    const p = periodeBulananList[i];

    const alreadyExists = (existingRows || []).some(
      r => r.kategori === 'Bulanan' && String(r.periode_bulan || '').toLowerCase() === p.bulan.toLowerCase()
    );
    if (!alreadyExists) {
      const invCode = `INV-${p.prefix}${String(santriId).padStart(2, '0')}${i + 1}`;
      await connectionOrPool.query(`
        INSERT INTO keuangan_tagihan
        (kode_tagihan, santri_id, komponen_id, judul_tagihan, kategori, periode_bulan, total_tagihan, sudah_dibayar, sisa_tagihan, status, jatuh_tempo)
        VALUES (?, ?, ?, ?, 'Bulanan', ?, ?, 0.00, ?, 'Belum Dibayar', ?)
      `, [invCode, santriId, bulananId, judulSpp, p.bulan, nominalSpp, nominalSpp, p.jatuhTempo]);
      insertedCount++;
    }
  }

  // 2. Generate Tagihan Biaya Masuk Awal Sesuai Jenjang Sekolah
  const bebasExists = (existingRows || []).some(r => r.kategori !== 'Bulanan');
  if (!bebasExists) {
    const invBebas = `INV-2699${String(santriId).padStart(3, '0')}`;
    await connectionOrPool.query(`
      INSERT INTO keuangan_tagihan
      (kode_tagihan, santri_id, komponen_id, judul_tagihan, kategori, periode_bulan, total_tagihan, sudah_dibayar, sisa_tagihan, status, jatuh_tempo)
      VALUES (?, ?, ?, ?, 'Biaya Masuk', 'TA 2026/2027 (Awal Masuk)', ?, 0.00, ?, 'Belum Dibayar', '2027-06-30')
    `, [invBebas, santriId, bebasId, judulAwal, nominalAwal, nominalAwal]);
    insertedCount++;
  }

  return insertedCount;
};

/**
 * Mengambil Ringkasan Dashboard Keuangan & Rincian Tagihan Santri (Khusus Wali Santri & Kasir Admin)
 */
export const getDashboardKeuanganWali = async (req, res) => {
  try {
    let santriId = req.params?.santriId || req.params?.santri_id || req.query?.santri_id || (req.user && (req.user.santri_id || req.user.id));

    if (!santriId) {
      const [first] = await pool.query('SELECT id FROM santri ORDER BY id ASC LIMIT 1');
      if (first && first.length > 0) {
        santriId = first[0].id;
      }
    }

    if (!santriId) {
      return sendError(res, 'Santri ID tidak ditemukan', 404);
    }

    // Ambil Data Santri Beserta Sekolah
    const [santriRows] = await pool.query(`
      SELECT s.id, s.kode_santri, s.nis, s.nama_santri, s.nama_wali, s.no_wa_wali, s.status_santri, 
             s.sekolah_id, COALESCE(sk.nama_sekolah, s.nama_sekolah) as nama_sekolah, s.tingkat_sekolah, sk.jenjang as sekolah_jenjang,
             a.nama_asrama, k.nama_kamar
      FROM santri s
      LEFT JOIN asrama a ON s.asrama_id = a.id
      LEFT JOIN kamar_kobong k ON s.kamar_id = k.id
      LEFT JOIN sekolah sk ON s.sekolah_id = sk.id
      WHERE s.id = ? LIMIT 1
    `, [santriId]);

    const santri = santriRows[0] || {};
    const jenjangSantri = santri.sekolah_jenjang || (santri.nama_sekolah?.includes('SMA') ? 'SMA' : santri.nama_sekolah?.includes('SMK') ? 'SMK' : 'SMP');

    // Otomatis pecah/unpack tagihan gelondongan lama yang belum dibayar menjadi rincian item satuan
    try {
      const [lumpRows] = await pool.query(`
        SELECT * FROM keuangan_tagihan 
        WHERE santri_id = ? 
          AND status = 'Belum Dibayar' 
          AND sudah_dibayar = 0
          AND (
            judul_tagihan LIKE 'Adm Pesantren%' OR 
            judul_tagihan LIKE 'Adm Sekolah%' OR 
            judul_tagihan LIKE 'Biaya Awal Masuk%'
          )
      `, [santriId]);

      if (lumpRows && lumpRows.length > 0) {
        let jKey = jenjangSantri.toUpperCase();
        if (jKey.includes('SMA')) jKey = 'SMA';
        else if (jKey.includes('SMK')) jKey = 'SMK';
        else jKey = 'SMP';

        const [liveDbItems] = await pool.query(
          'SELECT * FROM sekolah_rincian_biaya WHERE jenjang = ? ORDER BY kategori_komponen ASC, urutan ASC',
          [jKey]
        );

        const staticMaster = RINCIAN_AWAL_MASUK_MASTER[jKey] || RINCIAN_AWAL_MASUK_MASTER.SMP;
        let sekItems = (liveDbItems || []).filter(i => i.kategori_komponen === 'Adm Sekolah');
        let pesItems = (liveDbItems || []).filter(i => i.kategori_komponen === 'Adm Pesantren');

        if (sekItems.length === 0) {
          sekItems = (staticMaster.adm_sekolah || []).map(i => ({ ...i, kategori_komponen: 'Adm Sekolah' }));
        }
        if (pesItems.length === 0) {
          pesItems = (staticMaster.adm_pesantren || []).map(i => ({ ...i, kategori_komponen: 'Adm Pesantren' }));
        }

        const [allKomp] = await pool.query('SELECT id, nama_komponen, kategori FROM keuangan_komponen_biaya');
        const getKompId = (judul) => {
          let m = null;
          if (judul.toLowerCase().includes('pesantren')) {
            m = (allKomp || []).find(k => k.nama_komponen && k.nama_komponen.toLowerCase().includes('pesantren'));
          } else {
            m = (allKomp || []).find(k => k.nama_komponen && k.nama_komponen.toLowerCase().includes('sekolah'));
          }
          return m?.id || allKomp?.[0]?.id || 1;
        };

        for (const lump of lumpRows) {
          const isPesantren = lump.judul_tagihan.toLowerCase().includes('pesantren');
          const isSekolah = lump.judul_tagihan.toLowerCase().includes('sekolah');
          const isBoth = lump.judul_tagihan.toLowerCase().includes('awal masuk');

          const itemsToCreate = [];
          if (isPesantren || isBoth) itemsToCreate.push(...pesItems);
          if (isSekolah || isBoth) itemsToCreate.push(...sekItems);

          if (itemsToCreate.length > 0) {
            await pool.query('DELETE FROM keuangan_tagihan WHERE id = ?', [lump.id]);

            for (const item of itemsToCreate) {
              const itemJudul = `${item.uraian} (${item.kategori_komponen})`;
              const kId = getKompId(itemJudul);
              const kodeTagihan = `TGH-${santriId}-${Date.now().toString().slice(-5)}-${Math.floor(100 + Math.random() * 900)}`;

              const [exists] = await pool.query(
                'SELECT id FROM keuangan_tagihan WHERE santri_id = ? AND judul_tagihan = ? LIMIT 1',
                [santriId, itemJudul]
              );

              if (!exists || exists.length === 0) {
                await pool.query(`
                  INSERT INTO keuangan_tagihan
                  (kode_tagihan, santri_id, komponen_id, judul_tagihan, kategori, periode_bulan, total_tagihan, sudah_dibayar, sisa_tagihan, status, jatuh_tempo)
                  VALUES (?, ?, ?, ?, 'Biaya Masuk', ?, ?, 0, ?, 'Belum Dibayar', '2026-07-10')
                `, [kodeTagihan, santriId, kId, itemJudul, lump.periode_bulan || 'TA 2026/2027', item.biaya, item.biaya]);
              }
            }
          }
        }
      }
    } catch (e) {
      console.warn('[UNPACK GELONDONGAN NOTICE]', e.message);
    }

    // Pastikan master komponen minimal tersedia di database
    const [kompCheck] = await pool.query('SELECT COUNT(*) as total FROM keuangan_komponen_biaya');
    if (!kompCheck[0] || kompCheck[0].total === 0) {
      await pool.query(`
        INSERT INTO keuangan_komponen_biaya (kode_komponen, nama_komponen, kategori, nominal_default, deskripsi, is_active)
        VALUES
          ('SPP-BLN', 'SPP Bulanan', 'Bulanan', 350000, 'Tagihan SPP & Syahriah Rutin Bulanan', 1),
          ('DSP-MSK', 'Uang Pangkal & Daftar Ulang', 'Biaya Masuk', 1500000, 'Tagihan Tipe Bebas Non-Bulanan (Bisa Dicicil)', 1)
      `);
    }

    // 1. Ambil Seluruh Tagihan Santri
    const [rawTagihanRows] = await pool.query(`
      SELECT 
        t.*,
        k.nama_komponen,
        k.deskripsi as deskripsi_komponen
      FROM keuangan_tagihan t
      LEFT JOIN keuangan_komponen_biaya k ON t.komponen_id = k.id
      WHERE t.santri_id = ?
      ORDER BY t.jatuh_tempo ASC, t.id ASC
    `, [santriId]);

    const tagihanRows = (rawTagihanRows || []).map(t => ({
      ...t,
      judul_tagihan: t.judul_tagihan ? t.judul_tagihan.replace(/SPP Bulanan/gi, 'Biaya Makan Bulanan') : t.judul_tagihan,
      nama_komponen: t.nama_komponen ? t.nama_komponen.replace(/SPP Bulanan/gi, 'Biaya Makan Bulanan') : t.nama_komponen
    }));

    // Rincian per Kategori
    const tagihanBulanan = tagihanRows.filter(t => t.kategori === 'Bulanan');
    const biayaAwalMasuk = tagihanRows.filter(t => t.kategori === 'Biaya Masuk');
    const tagihanLainnya = tagihanRows.filter(t => t.kategori !== 'Bulanan' && t.kategori !== 'Biaya Masuk');

    // Perhitungan Akumulasi Otomatis
    let totalTagihanBulanan = 0;
    let totalBulananLunas = 0;
    tagihanBulanan.forEach(t => {
      totalTagihanBulanan += parseFloat(t.sisa_tagihan || 0);
      totalBulananLunas += parseFloat(t.sudah_dibayar || 0);
    });

    let totalBiayaMasukKeseluruhan = 0;
    let totalBiayaMasukSudahDibayar = 0;
    let totalSisaBiayaMasuk = 0;
    biayaAwalMasuk.forEach(t => {
      totalBiayaMasukKeseluruhan += parseFloat(t.total_tagihan || 0);
      totalBiayaMasukSudahDibayar += parseFloat(t.sudah_dibayar || 0);
      totalSisaBiayaMasuk += parseFloat(t.sisa_tagihan || 0);
    });

    const totalTagihanBelumBayar = totalTagihanBulanan + totalSisaBiayaMasuk + 
      tagihanLainnya.reduce((acc, t) => acc + parseFloat(t.sisa_tagihan || 0), 0);

    // 2. Ambil Riwayat Pembayaran Digital & Kuitansi
    const [riwayatRows] = await pool.query(`
      SELECT 
        p.*,
        (SELECT GROUP_CONCAT(CONCAT(t.judul_tagihan, ' (Rp ', FORMAT(d.nominal_alokasi, 0, 'id_ID'), ')') SEPARATOR ', ')
         FROM keuangan_transaksi_detail d
         JOIN keuangan_tagihan t ON d.tagihan_id = t.id
         WHERE d.transaksi_id = p.id
        ) as item_dibayar
      FROM keuangan_transaksi_pembayaran p
      WHERE p.santri_id = ?
      ORDER BY p.created_at DESC
      LIMIT 20
    `, [santriId]);

    // 3. Ambil Transaksi Gateway (Midtrans) yang Masih Pending dalam 24 jam terakhir
    // Transfer Manual (yang sudah transfer & upload bukti) TIDAK dimasukkan ke popup "Menunggu Pembayaran"
    const [pendingTrxRows] = await pool.query(`
      SELECT 
        p.*,
        (SELECT GROUP_CONCAT(CONCAT(t.judul_tagihan, ' (Rp ', FORMAT(d.nominal_alokasi, 0, 'id_ID'), ')') SEPARATOR ', ')
         FROM keuangan_transaksi_detail d
         JOIN keuangan_tagihan t ON d.tagihan_id = t.id
         WHERE d.transaksi_id = p.id
        ) as item_dibayar
      FROM keuangan_transaksi_pembayaran p
      WHERE p.santri_id = ? 
        AND p.status_pembayaran = 'Pending'
        AND p.created_at >= NOW() - INTERVAL 1 DAY
        AND COALESCE(p.metode_pembayaran, '') != 'Transfer'
        AND (p.bukti_transfer IS NULL OR p.bukti_transfer = '')
        AND LOWER(COALESCE(p.channel_pembayaran, '')) NOT LIKE '%transfer manual%'
      ORDER BY p.id DESC LIMIT 1
    `, [santriId]);

    const transaksiPending = pendingTrxRows && pendingTrxRows.length > 0 ? pendingTrxRows[0] : null;
    const transferManualConfig = await getTransferManualConfigData(true);

    return sendSuccess(res, 'Dashboard keuangan wali berhasil dimuat', {
      santri,
      summary: {
        totalTagihanBelumBayar,
        totalTagihanBulanan,
        totalBulananLunas,
        totalSisaBiayaMasuk,
        totalBiayaMasukKeseluruhan,
        totalBiayaMasukSudahDibayar,
        formattedTotalBelumBayar: `Rp ${totalTagihanBelumBayar.toLocaleString('id-ID')}`,
        formattedBulanan: `Rp ${totalTagihanBulanan.toLocaleString('id-ID')}`,
        formattedSisaBiayaMasuk: `Rp ${totalSisaBiayaMasuk.toLocaleString('id-ID')}`
      },
      tagihanBulanan,
      biayaAwalMasuk,
      tagihanLainnya,
      transaksiPending,
      transferManualConfig,
      riwayatTransaksi: riwayatRows || []
    });
  } catch (err) {
    return sendError(res, `Gagal memuat keuangan wali: ${err.message}`, 500);
  }
};

/**
 * Membuat Transaksi Pembayaran Baru (Generate QRIS Dinamis atau Nomor Virtual Account)
 */
export const buatTransaksiPembayaran = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const { santri_id, items, metode_pembayaran, channel_pembayaran } = req.body;

    if (!santri_id || !Array.isArray(items) || items.length === 0) {
      return sendError(res, 'Pilih minimal satu tagihan untuk dibayar', 400);
    }

    await connection.beginTransaction();

    let totalBayar = 0;
    const itemsValid = [];

    // Validasi setiap tagihan yang ingin dibayar
    for (const item of items) {
      const [tghRows] = await connection.query(`
        SELECT id, kode_tagihan, judul_tagihan, sisa_tagihan, status 
        FROM keuangan_tagihan 
        WHERE id = ? AND santri_id = ? FOR UPDATE
      `, [item.tagihan_id, santri_id]);

      if (tghRows.length === 0) {
        await connection.rollback();
        return sendError(res, `Tagihan ID ${item.tagihan_id} tidak valid`, 404);
      }

      const tagihan = tghRows[0];
      const sisa = parseFloat(tagihan.sisa_tagihan);

      if (sisa <= 0 || tagihan.status === 'Lunas') {
        await connection.rollback();
        return sendError(res, `Tagihan "${tagihan.judul_tagihan}" sudah lunas`, 400);
      }

      let nominal = parseFloat(item.nominal || sisa);
      if (nominal > sisa) nominal = sisa;
      if (nominal <= 0) {
        await connection.rollback();
        return sendError(res, `Nominal pembayaran untuk "${tagihan.judul_tagihan}" tidak boleh 0`, 400);
      }

      totalBayar += nominal;
      itemsValid.push({
        tagihan_id: tagihan.id,
        judul_tagihan: tagihan.judul_tagihan,
        nominal_alokasi: nominal
      });
    }

    if (totalBayar <= 0) {
      await connection.rollback();
      return sendError(res, 'Total nominal pembayaran tidak valid', 400);
    }

    const nomorTransaksi = `TRX-${new Date().toISOString().slice(0,10).replace(/-/g,'')}-${Math.floor(1000 + Math.random() * 9000)}`;
    const metode = (metode_pembayaran === 'Virtual Account') ? 'Virtual Account' : 'QRIS';
    const channel = channel_pembayaran || 'Midtrans Snap';

    let vaNumber = null;
    let qrisData = null;

    let santriNama = 'Santri';
    let noWaWali = '081234567890';
    try {
      const [sRows] = await connection.query('SELECT nama_santri, no_wa_wali FROM santri WHERE id = ?', [santri_id]);
      if (sRows && sRows.length > 0) {
        santriNama = sRows[0].nama_santri || 'Santri';
        noWaWali = sRows[0].no_wa_wali || '081234567890';
      }
    } catch (e) {}

    let snapToken = null;
    let paymentUrl = null;
    let finalTotalBayar = totalBayar;
    const siklusCfg = await getSiklusSppData();

    // 1. Buat Snap Token Midtrans (Biaya Admin + PPN 11% dibebankan ke Orang Tua)
    try {
      const snapRes = await createMidtransSnapToken({
        nomorTransaksi,
        totalBayar,
        santriNama,
        noWaWali,
        items: itemsValid,
        metode,
        biayaVaFlat: Number(siklusCfg.biaya_admin_midtrans_va || 4440),
        biayaQrisPersen: Number(siklusCfg.biaya_admin_midtrans_qris_persen || 0.78),
        bebankanFeeKeOrtu: Number(siklusCfg.bebankan_fee_midtrans_ortu ?? 1) === 1
      });
      if (snapRes && snapRes.success) {
        snapToken = snapRes.token;
        paymentUrl = snapRes.redirect_url;
        if (snapRes.total_gross) {
          finalTotalBayar = snapRes.total_gross;
        }
      } else {
        await connection.rollback();
        return sendError(res, `Gagal memuat gateway Midtrans: ${snapRes?.error || 'Kredensial atau parameter tidak valid'}`, 400);
      }
    } catch (snapErr) {
      await connection.rollback();
      return sendError(res, `Error gateway Midtrans: ${snapErr.message}`, 500);
    }

    // Fallback nomor VA jika offline simulasi
    if (metode === 'Virtual Account' && !vaNumber) {
      const prefixMap = {
        'BCA': '80777',
        'Mandiri': '88908',
        'BNI': '98812',
        'BRI': '12800',
        'BSI': '90022'
      };
      let bankCode = '98812';
      for (const [key, val] of Object.entries(prefixMap)) {
        if (channel.toUpperCase().includes(key)) {
          bankCode = val;
          break;
        }
      }
      vaNumber = `${bankCode}${String(santri_id).padStart(4, '0')}${Math.floor(10000 + Math.random() * 90000)}`;
    } else if (metode !== 'Virtual Account' && !qrisData) {
      // Dynamic QRIS String Mock (NMID Pesantren Nurul Wafa)
      qrisData = `00020101021226590014ID.LINKAJA.WWW01189360099900000100010208${nomorTransaksi}520458125303360540${finalTotalBayar}5802ID5925PP NURUL WAFA TASIKMALAYA6011TASIKMALAYA61054611162230119${nomorTransaksi}6304`;
    }

    // Simpan Transaksi Induk (simpan snap_token, nominal_pokok, nominal_fee_gateway & status_dana)
    await ensureKeuanganIndexes();
    const nominalFeeGateway = Math.max(0, finalTotalBayar - totalBayar);
    let trxResult = null;
    try {
      const [resWithSnap] = await connection.query(`
        INSERT INTO keuangan_transaksi_pembayaran 
        (nomor_transaksi, santri_id, metode_pembayaran, channel_pembayaran, va_number, qris_data, snap_token, total_bayar, nominal_pokok, nominal_fee_gateway, status_pembayaran, status_dana, keterangan)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', 'Menunggu Pembayaran', ?)
      `, [nomorTransaksi, santri_id, metode, channel, vaNumber, qrisData, snapToken, finalTotalBayar, totalBayar, nominalFeeGateway, `Pembayaran ${itemsValid.length} item tagihan (Fee Midtrans ditanggung pengirim)`]);
      trxResult = resWithSnap;
    } catch (insertErr) {
      const [resFallback] = await connection.query(`
        INSERT INTO keuangan_transaksi_pembayaran 
        (nomor_transaksi, santri_id, metode_pembayaran, channel_pembayaran, va_number, qris_data, total_bayar, status_pembayaran, keterangan)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'Pending', ?)
      `, [nomorTransaksi, santri_id, metode, channel, vaNumber, qrisData, finalTotalBayar, `Pembayaran ${itemsValid.length} item tagihan (Fee Midtrans ditanggung pengirim)`]);
      trxResult = resFallback;
    }

    const transaksiId = trxResult.insertId;

    // Simpan Detail Alokasi Tagihan
    for (const validItem of itemsValid) {
      await connection.query(`
        INSERT INTO keuangan_transaksi_detail (transaksi_id, tagihan_id, nominal_alokasi)
        VALUES (?, ?, ?)
      `, [transaksiId, validItem.tagihan_id, validItem.nominal_alokasi]);
    }

    await connection.commit();

    return sendSuccess(res, 'Instruksi pembayaran digital berhasil dibuat', {
      transaksi_id: transaksiId,
      nomor_transaksi: nomorTransaksi,
      metode_pembayaran: metode,
      channel_pembayaran: channel,
      nominal_pokok: totalBayar,
      biaya_admin: nominalFeeGateway,
      total_bayar: finalTotalBayar,
      formatted_total: `Rp ${finalTotalBayar.toLocaleString('id-ID')}`,
      va_number: vaNumber,
      qris_data: qrisData,
      snap_token: snapToken,
      payment_url: paymentUrl,
      status: 'Pending',
      items: itemsValid,
      expired_at: new Date(Date.now() + 24 * 3600 * 1000).toISOString()
    });
  } catch (err) {
    await connection.rollback();
    return sendError(res, `Gagal membuat transaksi: ${err.message}`, 500);
  } finally {
    connection.release();
  }
};

/**
 * Batalkan Transaksi Pembayaran Pending (Agar Wali Santri Bisa Ganti Metode Pembayaran)
 */
export const batalkanTransaksiPembayaran = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const { transaksi_id, nomor_transaksi } = req.body;
    if (!transaksi_id && !nomor_transaksi) {
      return sendError(res, 'ID atau Nomor Transaksi wajib diisi', 400);
    }

    const [trx] = await connection.query(`
      SELECT id, nomor_transaksi, status_pembayaran 
      FROM keuangan_transaksi_pembayaran 
      WHERE ${transaksi_id ? 'id = ?' : 'nomor_transaksi = ?'} LIMIT 1
    `, [transaksi_id || nomor_transaksi]);

    if (!trx || trx.length === 0) {
      return sendError(res, 'Transaksi tidak ditemukan', 404);
    }

    if (trx[0].status_pembayaran === 'Berhasil') {
      return sendError(res, 'Transaksi sudah berhasil dibayar dan tidak dapat dibatalkan', 400);
    }

    await connection.query(`
      UPDATE keuangan_transaksi_pembayaran 
      SET status_pembayaran = 'Batal',
          keterangan = CONCAT(COALESCE(keterangan, ''), ' [Dibatalkan Wali / Ganti Metode]'),
          updated_at = NOW()
      WHERE id = ?
    `, [trx[0].id]);

    return sendSuccess(res, 'Transaksi berhasil dibatalkan. Anda dapat memilih metode pembayaran baru.');
  } catch (err) {
    return sendError(res, `Gagal membatalkan transaksi: ${err.message}`, 500);
  } finally {
    connection.release();
  }
};

/**
 * Lanjutkan Pembayaran Pending (Ambil atau Buat Ulang Snap Token jika Belum Ada)
 */
export const lanjutkanPembayaran = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const { nomor_transaksi, transaksi_id } = req.body;
    if (!nomor_transaksi && !transaksi_id) {
      return sendError(res, 'Nomor atau ID transaksi wajib diisi', 400);
    }

    const [trxRows] = await connection.query(`
      SELECT p.*, s.nama_santri, s.no_wa_wali 
      FROM keuangan_transaksi_pembayaran p
      LEFT JOIN santri s ON p.santri_id = s.id
      WHERE ${transaksi_id ? 'p.id = ?' : 'p.nomor_transaksi = ?'} LIMIT 1
    `, [transaksi_id || nomor_transaksi]);

    if (!trxRows || trxRows.length === 0) {
      return sendError(res, 'Transaksi tidak ditemukan', 404);
    }

    const trx = trxRows[0];
    if (trx.status_pembayaran !== 'Pending') {
      return sendError(res, `Status transaksi saat ini adalah ${trx.status_pembayaran}`, 400);
    }

    // 1. Jika snap_token sudah tersimpan, langsung kembalikan
    if (trx.snap_token) {
      return sendSuccess(res, 'Token transaksi ditemukan', {
        snap_token: trx.snap_token,
        nomor_transaksi: trx.nomor_transaksi,
        total_bayar: trx.total_bayar
      });
    }

    // 2. Jika snap_token kosong (transaksi lama sebelum migrasi kolom), buat token baru on-the-fly
    // Tambahkan suffix baru agar tidak bentrok 'order_id has already been taken' di Midtrans
    const newOrderId = `${trx.nomor_transaksi.split('-R')[0]}-R${Date.now().toString().slice(-4)}`;

    const [detailRows] = await connection.query(`
      SELECT d.tagihan_id, d.nominal_alokasi, t.judul_tagihan 
      FROM keuangan_transaksi_detail d
      JOIN keuangan_tagihan t ON d.tagihan_id = t.id
      WHERE d.transaksi_id = ?
    `, [trx.id]);

    const itemsValid = detailRows.map(d => ({
      tagihan_id: d.tagihan_id,
      nominal_alokasi: d.nominal_alokasi,
      judul_tagihan: d.judul_tagihan
    }));

    const siklusCfg = await getSiklusSppData();
    const pokokTrx = parseFloat(trx.nominal_pokok || 0) > 0
      ? parseFloat(trx.nominal_pokok)
      : itemsValid.reduce((s, it) => s + (parseFloat(it.nominal_alokasi) || 0), 0) || parseFloat(trx.total_bayar);

    const snapRes = await createMidtransSnapToken({
      nomorTransaksi: newOrderId,
      totalBayar: pokokTrx,
      santriNama: trx.nama_santri || 'Santri',
      noWaWali: trx.no_wa_wali || '081234567890',
      items: itemsValid,
      metode: trx.metode_pembayaran || 'Virtual Account',
      biayaVaFlat: Number(siklusCfg.biaya_admin_midtrans_va || 4440),
      biayaQrisPersen: Number(siklusCfg.biaya_admin_midtrans_qris_persen || 0.78),
      bebankanFeeKeOrtu: Number(siklusCfg.bebankan_fee_midtrans_ortu ?? 1) === 1
    });

    if (snapRes && snapRes.success && snapRes.token) {
      const grossBaru = snapRes.total_gross || trx.total_bayar;
      const feeBaru = Math.max(0, grossBaru - pokokTrx);
      try {
        await connection.query(
          'UPDATE keuangan_transaksi_pembayaran SET nomor_transaksi = ?, snap_token = ?, total_bayar = ?, nominal_pokok = ?, nominal_fee_gateway = ? WHERE id = ?',
          [newOrderId, snapRes.token, grossBaru, pokokTrx, feeBaru, trx.id]
        );
      } catch (upErr) {}

      return sendSuccess(res, 'Token transaksi berhasil dimuat', {
        snap_token: snapRes.token,
        payment_url: snapRes.redirect_url,
        nomor_transaksi: newOrderId,
        nominal_pokok: pokokTrx,
        biaya_admin: feeBaru,
        total_bayar: grossBaru
      });
    } else {
      return sendError(res, `Gagal memuat token Midtrans: ${snapRes?.error || 'Tidak dapat membuat snap token'}`, 400);
    }
  } catch (err) {
    return sendError(res, `Gagal melanjutkan pembayaran: ${err.message}`, 500);
  } finally {
    connection.release();
  }
};

/**
 * Verifikasi / Simulasi Konfirmasi Pembayaran Berhasil
 * Dapat dipanggil oleh webhook payment gateway atau tombol bayar instant di prototype
 */
export const konfirmasiPembayaranBerhasil = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const { transaksi_id, nomor_transaksi } = req.body;

    if (!transaksi_id && !nomor_transaksi) {
      return sendError(res, 'ID atau Nomor Transaksi wajib diisi', 400);
    }

    await connection.beginTransaction();

    // 1. Ambil data transaksi
    const [trxRows] = await connection.query(`
      SELECT * FROM keuangan_transaksi_pembayaran 
      WHERE ${transaksi_id ? 'id = ?' : 'nomor_transaksi = ?'} FOR UPDATE
    `, [transaksi_id || nomor_transaksi]);

    if (trxRows.length === 0) {
      await connection.rollback();
      return sendError(res, 'Transaksi tidak ditemukan', 404);
    }

    const trx = trxRows[0];

    // Cek idempoten / pembayaran ganda
    if (trx.status_pembayaran === 'Berhasil') {
      await connection.rollback();
      return sendSuccess(res, 'Pembayaran ini sudah terverifikasi sebelumnya', {
        transaksi: trx,
        kuitansi_nomor: trx.kuitansi_nomor
      });
    }

    const kuitansiNomor = `KWT-NW-${new Date().toISOString().slice(0,7).replace(/-/g,'')}-${String(trx.id).padStart(4, '0')}`;
    const tanggalBayar = new Date();

    // 2. Ambil detail alokasi tagihan
    const [detailRows] = await connection.query(`
      SELECT * FROM keuangan_transaksi_detail WHERE transaksi_id = ?
    `, [trx.id]);

    // 3. Potong sisa tagihan secara akurat
    let sumAlokasi = 0;
    for (const d of detailRows) {
      sumAlokasi += parseFloat(d.nominal_alokasi || 0);
      const [tghRows] = await connection.query(`
        SELECT id, total_tagihan, sudah_dibayar, sisa_tagihan 
        FROM keuangan_tagihan WHERE id = ? FOR UPDATE
      `, [d.tagihan_id]);

      if (tghRows.length > 0) {
        const t = tghRows[0];
        const newSudah = parseFloat(t.sudah_dibayar) + parseFloat(d.nominal_alokasi);
        const newSisa = Math.max(0, parseFloat(t.total_tagihan) - newSudah);
        const newStatus = newSisa <= 0 ? 'Lunas' : 'Sebagian';

        await connection.query(`
          UPDATE keuangan_tagihan 
          SET sudah_dibayar = ?, sisa_tagihan = ?, status = ?, updated_at = NOW()
          WHERE id = ?
        `, [newSudah, newSisa, newStatus, t.id]);
      }
    }

    // 4. Update status transaksi jadi Berhasil, set status_dana & terbitkan kuitansi
    const statusDanaBaru = resolveStatusDanaForSuccess(trx.metode_pembayaran, trx.channel_pembayaran, trx.snap_token);
    const nomPokok = sumAlokasi > 0 ? sumAlokasi : parseFloat(trx.nominal_pokok || trx.total_bayar || 0);
    const nomFee = Math.max(0, parseFloat(trx.total_bayar || 0) - nomPokok);

    await connection.query(`
      UPDATE keuangan_transaksi_pembayaran 
      SET status_pembayaran = 'Berhasil', 
          status_dana = ?,
          nominal_pokok = COALESCE(NULLIF(nominal_pokok, 0), ?),
          nominal_fee_gateway = ?,
          tanggal_bayar = ?, 
          kuitansi_nomor = ?,
          updated_at = NOW()
      WHERE id = ?
    `, [statusDanaBaru, nomPokok, nomFee, tanggalBayar, kuitansiNomor, trx.id]);

    await connection.commit();

    const fmtBayar = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(trx.total_bayar || 0);
    createWaliNotification({
      santri_id: trx.santri_id,
      kategori: 'keuangan',
      judul: `Pembayaran Berhasil: ${fmtBayar}`,
      pesan: `Alhamdulillah, pembayaran tagihan sebesar ${fmtBayar} (Kuitansi: ${kuitansiNomor}) telah terverifikasi.`,
      target_tab: 'tagihan'
    });

    return sendSuccess(res, 'Pembayaran berhasil diverifikasi secara otomatis! Tagihan telah lunas/berkurang.', {
      transaksi_id: trx.id,
      nomor_transaksi: trx.nomor_transaksi,
      status: 'Berhasil',
      status_dana: statusDanaBaru,
      kuitansi_nomor: kuitansiNomor,
      tanggal_bayar: tanggalBayar,
      total_dibayar: trx.total_bayar
    });
  } catch (err) {
    await connection.rollback();
    return sendError(res, `Gagal memverifikasi pembayaran: ${err.message}`, 500);
  } finally {
    connection.release();
  }
};

/**
 * Mengambil Rincian Kuitansi Digital Pembayaran
 */
export const getKuitansiPembayaran = async (req, res) => {
  try {
    const { nomor_kuitansi, transaksi_id } = req.query;

    const [trxRows] = await pool.query(`
      SELECT 
        p.*,
        s.nama_santri,
        s.nis,
        s.kode_santri,
        s.nama_wali,
        s.no_wa_wali,
        a.nama_asrama,
        k.nama_kamar
      FROM keuangan_transaksi_pembayaran p
      JOIN santri s ON p.santri_id = s.id
      LEFT JOIN asrama a ON s.asrama_id = a.id
      LEFT JOIN kamar_kobong k ON s.kamar_id = k.id
      WHERE ${nomor_kuitansi ? 'p.kuitansi_nomor = ?' : 'p.id = ?'}
      LIMIT 1
    `, [nomor_kuitansi || transaksi_id]);

    if (trxRows.length === 0) {
      return sendError(res, 'Kuitansi tidak ditemukan', 404);
    }

    const transaksi = trxRows[0];

    const [detailRows] = await pool.query(`
      SELECT 
        d.nominal_alokasi,
        t.judul_tagihan,
        t.kategori,
        t.periode_bulan,
        t.total_tagihan,
        t.sisa_tagihan,
        t.status as status_tagihan_sekarang
      FROM keuangan_transaksi_detail d
      JOIN keuangan_tagihan t ON d.tagihan_id = t.id
      WHERE d.transaksi_id = ?
    `, [transaksi.id]);

    return sendSuccess(res, 'Kuitansi pembayaran berhasil diambil', {
      transaksi,
      items: detailRows || []
    });
  } catch (err) {
    return sendError(res, `Gagal mengambil kuitansi: ${err.message}`, 500);
  }
};

/**
 * Admin: Ringkasan Cepat Dashboard Beranda (Ultra-Fast < 50ms)
 * Hanya memuat ringkasan angka & transaksi terbaru tanpa payload besar
 */
export const getHomeKeuanganSummary = async (req, res) => {
  try {
    if (req.user && !canAccessKeuangan(req.user)) {
      return sendError(res, 'Akses Ditolak: Fitur keuangan khusus untuk Admin Keuangan / Bendahara.', 403);
    }

    const [
      [summaryRows],
      [kasMasukRows],
      [kasMasukHariIniRows],
      [tabunganRows],
      [transaksiTerakhir],
      siklusSpp,
      kantong
    ] = await Promise.all([
      pool.query(`
        SELECT 
          COALESCE(SUM(total_tagihan), 0) as total_nominal_tagihan,
          COALESCE(SUM(sudah_dibayar), 0) as total_terbayar,
          COALESCE(SUM(sisa_tagihan), 0) as total_tunggakan,
          COUNT(CASE WHEN status != 'Lunas' THEN 1 END) as jumlah_tagihan_tertunggak,
          COUNT(CASE WHEN status = 'Lunas' THEN 1 END) as jumlah_tagihan_lunas
        FROM keuangan_tagihan
      `),
      pool.query(`
        SELECT COALESCE(SUM(COALESCE(NULLIF(nominal_pokok, 0), total_bayar)), 0) as total_kas_masuk_sah
        FROM keuangan_transaksi_pembayaran
        WHERE status_pembayaran = 'Berhasil'
      `),
      pool.query(`
        SELECT
          COALESCE(SUM(COALESCE(NULLIF(nominal_pokok, 0), total_bayar)), 0) as kas_masuk_hari_ini,
          COALESCE(SUM(CASE WHEN metode_pembayaran = 'Tunai' THEN COALESCE(NULLIF(nominal_pokok, 0), total_bayar) ELSE 0 END), 0) as kas_masuk_tunai_hari_ini,
          COALESCE(SUM(CASE WHEN metode_pembayaran != 'Tunai' THEN COALESCE(NULLIF(nominal_pokok, 0), total_bayar) ELSE 0 END), 0) as kas_masuk_transfer_hari_ini,
          COUNT(*) as jumlah_trx_hari_ini
        FROM keuangan_transaksi_pembayaran
        WHERE status_pembayaran = 'Berhasil'
          AND DATE(COALESCE(tanggal_bayar, created_at)) = CURDATE()
      `),
      pool.query(`
        SELECT COALESCE(SUM(saldo), 0) as total_saldo_tabungan
        FROM santri_tabungan
      `).catch(() => [[{ total_saldo_tabungan: 0 }]]),
      pool.query(`
        SELECT 
          p.id,
          p.santri_id,
          p.nomor_transaksi,
          p.total_bayar,
          COALESCE(NULLIF(p.nominal_pokok, 0), p.total_bayar) as nominal_pokok,
          COALESCE(p.nominal_fee_gateway, 0) as nominal_fee_gateway,
          p.metode_pembayaran,
          p.channel_pembayaran,
          p.status_dana,
          p.tanggal_bayar,
          p.status_pembayaran,
          p.created_at,
          COALESCE(s.nama_santri, p.keterangan, 'Santri NWF') as nama_santri,
          COALESCE(s.nis, '-') as nis,
          COALESCE(s.nama_sekolah, 'SMP') as nama_sekolah,
          COALESCE(s.tingkat_sekolah, '-') as tingkat_sekolah,
          a.nama_asrama,
          k.nama_kamar
        FROM keuangan_transaksi_pembayaran p
        LEFT JOIN santri s ON p.santri_id = s.id
        LEFT JOIN asrama a ON s.asrama_id = a.id
        LEFT JOIN kamar_kobong k ON s.kamar_id = k.id
        WHERE p.status_pembayaran = 'Berhasil'
        ORDER BY p.tanggal_bayar DESC, p.id DESC
        LIMIT 25
      `),
      getSiklusSppData(),
      getRingkasanKantongKas()
    ]);

    const summary = summaryRows[0] || {};
    const kasMasukRiil = kasMasukRows[0]?.total_kas_masuk_sah != null ? Number(kasMasukRows[0].total_kas_masuk_sah) : 0;
    const hRow = kasMasukHariIniRows[0] || {};
    const kasMasukHariIni = Number(hRow.kas_masuk_hari_ini || 0);
    const kasMasukTunaiHariIni = Number(hRow.kas_masuk_tunai_hari_ini || 0);
    const kasMasukTransferHariIni = Number(hRow.kas_masuk_transfer_hari_ini || 0);
    const jumlahTrxHariIni = Number(hRow.jumlah_trx_hari_ini || 0);
    const totalTabungan = tabunganRows[0]?.total_saldo_tabungan != null ? Number(tabunganRows[0].total_saldo_tabungan) : 0;

    return sendSuccess(res, 'Ringkasan beranda keuangan berhasil dimuat', {
      summary: {
        ...summary,
        total_kas_masuk_sah: kasMasukRiil,
        kas_masuk_hari_ini: kasMasukHariIni,
        kas_masuk_tunai_hari_ini: kasMasukTunaiHariIni,
        kas_masuk_transfer_hari_ini: kasMasukTransferHariIni,
        jumlah_trx_hari_ini: jumlahTrxHariIni,
        total_saldo_tabungan: totalTabungan,
        tgl_terbit_spp: siklusSpp.tgl_terbit_spp || 5,
        tgl_jatuh_tempo_spp: siklusSpp.tgl_jatuh_tempo_spp || 10,
        ...kantong
      },
      kantong,
      siklusSpp,
      transaksiTerakhir: transaksiTerakhir || []
    });
  } catch (err) {
    return sendError(res, `Gagal memuat ringkasan beranda: ${err.message}`, 500);
  }
};

/**
 * Admin / Mobile: Halaman Khusus Rincian Kas Masuk Sah (Ultra Cepat + Filter Periode, Kelas & Sekolah)
 * Menampilkan transaksi yang sudah lunas dan rincian itemnya
 */
export const getKasMasukSahList = async (req, res) => {
  try {
    if (req.user && !canAccessKeuangan(req.user)) {
      return sendError(res, 'Akses Ditolak: Fitur keuangan khusus untuk Admin Keuangan / Bendahara.', 403);
    }

    const {
      limit = 1000,
      tanggal_dari = '',
      tanggal_sampai = '',
      kelas = '',
      sekolah = ''
    } = req.query;

    const whereClauses = [`p.status_pembayaran = 'Berhasil'`];
    const whereParams = [];

    const fromClean = String(tanggal_dari || '').trim();
    const toClean = String(tanggal_sampai || '').trim();
    if (fromClean && toClean) {
      const [startDate, endDate] = fromClean <= toClean ? [fromClean, toClean] : [toClean, fromClean];
      whereClauses.push(`DATE(COALESCE(p.tanggal_bayar, p.created_at)) BETWEEN ? AND ?`);
      whereParams.push(startDate, endDate);
    } else if (fromClean) {
      whereClauses.push(`DATE(COALESCE(p.tanggal_bayar, p.created_at)) >= ?`);
      whereParams.push(fromClean);
    } else if (toClean) {
      whereClauses.push(`DATE(COALESCE(p.tanggal_bayar, p.created_at)) <= ?`);
      whereParams.push(toClean);
    }

    const sekolahClean = String(sekolah || '').trim();
    if (sekolahClean && sekolahClean.toLowerCase() !== 'semua') {
      whereClauses.push(`(
        LOWER(COALESCE(NULLIF(TRIM(sk.nama_sekolah), ''), NULLIF(TRIM(s.nama_sekolah), ''), '')) = LOWER(?)
        OR LOWER(COALESCE(sk.jenjang, '')) = LOWER(?)
        OR LOWER(COALESCE(NULLIF(TRIM(sk.nama_sekolah), ''), NULLIF(TRIM(s.nama_sekolah), ''), '')) LIKE LOWER(?)
      )`);
      whereParams.push(sekolahClean, sekolahClean, `%${sekolahClean}%`);
    }

    const kelasClean = String(kelas || '').trim();
    if (kelasClean && kelasClean.toLowerCase() !== 'semua') {
      whereClauses.push(`LOWER(TRIM(COALESCE(NULLIF(TRIM(s.nama_kelas), ''), kl.nama_kelas, ''))) = LOWER(TRIM(?))`);
      whereParams.push(kelasClean);
    }

    const whereSql = whereClauses.join(' AND ');
    const limitNum = Math.min(Math.max(parseInt(limit, 10) || 1000, 10), 5000);

    const baseJoinSql = `
      FROM keuangan_transaksi_pembayaran p
      LEFT JOIN santri s ON p.santri_id = s.id
      LEFT JOIN asrama a ON s.asrama_id = a.id
      LEFT JOIN kamar_kobong k ON s.kamar_id = k.id
      LEFT JOIN sekolah sk ON s.sekolah_id = sk.id
      LEFT JOIN kelas kl ON s.kelas_id = kl.id
    `;

    const [
      [totalRows],
      [listTrx],
      kantong,
      [bukuKasRows]
    ] = await Promise.all([
      pool.query(`
        SELECT 
          COALESCE(SUM(COALESCE(NULLIF(p.nominal_pokok, 0), p.total_bayar)), 0) as total_kas_masuk_sah,
          COALESCE(SUM(p.total_bayar), 0) as total_gross_pembayaran,
          COUNT(*) as total_transaksi
        ${baseJoinSql}
        WHERE ${whereSql}
      `, whereParams),
      pool.query(`
        SELECT 
          p.*,
          COALESCE(NULLIF(p.nominal_pokok, 0), p.total_bayar) as nominal_pokok_efektif,
          COALESCE(s.nama_santri, p.keterangan, 'Santri NWF') as nama_santri,
          COALESCE(s.nis, '-') as nis,
          s.nama_wali,
          s.no_wa_wali,
          COALESCE(NULLIF(TRIM(s.nama_kelas), ''), NULLIF(TRIM(kl.nama_kelas), ''), '') as nama_kelas,
          COALESCE(NULLIF(TRIM(sk.nama_sekolah), ''), NULLIF(TRIM(s.nama_sekolah), ''), '') as nama_sekolah,
          COALESCE(NULLIF(TRIM(sk.jenjang), ''), NULLIF(TRIM(s.tingkat_sekolah), ''), '-') as tingkat_sekolah,
          a.nama_asrama,
          k.nama_kamar,
          (
            SELECT GROUP_CONCAT(CONCAT(t.judul_tagihan, ' (Rp ', FORMAT(d.nominal_alokasi, 0, 'id_ID'), ')') SEPARATOR ', ')
            FROM keuangan_transaksi_detail d
            JOIN keuangan_tagihan t ON d.tagihan_id = t.id
            WHERE d.transaksi_id = p.id
          ) as rincian_item
        ${baseJoinSql}
        WHERE ${whereSql}
        ORDER BY p.tanggal_bayar DESC, p.id DESC
        LIMIT ?
      `, [...whereParams, limitNum]),
      getRingkasanKantongKas(),
      pool.query(`
        SELECT * FROM keuangan_buku_kas
        ORDER BY tanggal DESC, id DESC
        LIMIT 300
      `).catch(() => [[]])
    ]);

    return sendSuccess(res, 'Data kas masuk sah berhasil dimuat', {
      summary: {
        ...(totalRows[0] || { total_kas_masuk_sah: 0, total_transaksi: 0 }),
        ...kantong
      },
      kantong,
      bukuKas: bukuKasRows || [],
      transaksi: (listTrx || []).map((r) => ({
        ...r,
        nominal_pokok: Number(r.nominal_pokok_efektif || r.nominal_pokok || r.total_bayar || 0),
        nominal_fee_gateway: Number(r.nominal_fee_gateway || 0),
        status_dana: r.status_dana || resolveStatusDanaForSuccess(r.metode_pembayaran, r.channel_pembayaran, r.snap_token),
        metode_pembayaran: normalizeMetodePembayaran(r.metode_pembayaran, r.channel_pembayaran)
      }))
    });
  } catch (err) {
    return sendError(res, `Gagal memuat kas masuk sah: ${err.message}`, 500);
  }
};

/**
 * Admin / Mobile: Halaman Khusus Tunggakan SPP Bulanan
 * Hanya menampilkan santri yang memiliki tunggakan SPP bulanan yang telah melewati tanggal jatuh tempo (default tgl 10).
 * Tagihan biasa / non-bulanan / awal masuk tidak dimasukkan.
 */
export const getTunggakanSppBulananList = async (req, res) => {
  try {
    if (req.user && !canAccessKeuangan(req.user)) {
      return sendError(res, 'Akses Ditolak: Fitur keuangan khusus untuk Admin Keuangan / Bendahara.', 403);
    }

    const siklusSpp = await getSiklusSppData();
    const tglTempo = siklusSpp.tgl_jatuh_tempo_spp || 10;

    const [rows] = await pool.query(`
      SELECT 
        s.id as santri_id,
        s.nis,
        s.nisn,
        s.nama_santri,
        s.nama_wali,
        s.no_wa_wali,
        COALESCE(s.nama_kelas, kl.nama_kelas, s.tingkat_sekolah, '-') as nama_kelas,
        COALESCE(s.tingkat_sekolah, kl.nama_kelas, s.nama_kelas, '-') as tingkat_sekolah,
        COALESCE(sk.nama_sekolah, s.nama_sekolah, 'SMP Nurul Wafa') as nama_sekolah,
        COALESCE(sk.jenjang, 'SMP') as sekolah_jenjang,
        a.nama_asrama,
        k.nama_kamar,
        COUNT(t.id) as jumlah_bulan_nunggak,
        COALESCE(SUM(t.sisa_tagihan), 0) as total_nominal_tunggakan,
        GROUP_CONCAT(
          CONCAT(
            COALESCE(t.periode_bulan, t.judul_tagihan), 
            '|', 
            t.sisa_tagihan,
            '|',
            COALESCE(DATE_FORMAT(t.jatuh_tempo, '%d/%m/%Y'), '-')
          ) 
          ORDER BY COALESCE(t.jatuh_tempo, t.id) ASC 
          SEPARATOR ';;'
        ) as rincian_tunggakan_raw
      FROM keuangan_tagihan t
      JOIN santri s ON t.santri_id = s.id
      LEFT JOIN asrama a ON s.asrama_id = a.id
      LEFT JOIN kamar_kobong k ON s.kamar_id = k.id
      LEFT JOIN sekolah sk ON s.sekolah_id = sk.id
      LEFT JOIN kelas kl ON (s.kelas_id = kl.id OR s.nama_kelas = kl.nama_kelas)
      WHERE t.kategori = 'Bulanan'
        AND t.status != 'Lunas'
        AND (
          (t.jatuh_tempo IS NOT NULL AND t.jatuh_tempo <= CURDATE())
          OR 
          (t.jatuh_tempo IS NULL AND (
            STR_TO_DATE(CONCAT('01 ', t.periode_bulan), '%d %M %Y') < DATE_FORMAT(CURDATE(), '%Y-%m-01')
            OR (
              DATE_FORMAT(STR_TO_DATE(CONCAT('01 ', t.periode_bulan), '%d %M %Y'), '%Y-%m') = DATE_FORMAT(CURDATE(), '%Y-%m')
              AND DAY(CURDATE()) > ?
            )
          ))
        )
      GROUP BY s.id, s.nis, s.nisn, s.nama_santri, s.nama_wali, s.no_wa_wali, 
               s.nama_kelas, kl.nama_kelas, s.tingkat_sekolah, sk.nama_sekolah, 
               s.nama_sekolah, sk.jenjang, a.nama_asrama, k.nama_kamar
      HAVING total_nominal_tunggakan > 0
      ORDER BY total_nominal_tunggakan DESC, jumlah_bulan_nunggak DESC
    `, [tglTempo]);

    const santriTunggakan = rows.map((row) => {
      const items = (row.rincian_tunggakan_raw || '')
        .split(';;')
        .filter(Boolean)
        .map((it) => {
          const [judul, sisa, tempoStr] = it.split('|');
          return {
            bulan: judul || 'SPP Bulanan',
            nominal: parseFloat(sisa) || 0,
            jatuh_tempo: tempoStr || '-'
          };
        });

      return {
        santri_id: row.santri_id,
        nis: row.nis || '-',
        nama_santri: row.nama_santri,
        nama_wali: row.nama_wali || 'Wali Santri',
        no_wa_wali: row.no_wa_wali || '',
        nama_kelas: row.nama_kelas,
        tingkat_sekolah: row.tingkat_sekolah,
        nama_sekolah: row.nama_sekolah,
        nama_asrama: row.nama_asrama || '-',
        nama_kamar: row.nama_kamar || '-',
        jumlah_bulan_nunggak: row.jumlah_bulan_nunggak,
        total_nominal_tunggakan: parseFloat(row.total_nominal_tunggakan) || 0,
        rincian_spp: items
      };
    });

    const totalTunggakanSemua = santriTunggakan.reduce((sum, item) => sum + item.total_nominal_tunggakan, 0);

    return sendSuccess(res, 'Daftar tunggakan SPP bulanan berhasil dimuat', {
      summary: {
        total_nominal_tunggakan: totalTunggakanSemua,
        total_santri_menunggak: santriTunggakan.length,
        tgl_jatuh_tempo_spp: tglTempo
      },
      siklusSpp,
      santri: santriTunggakan
    });
  } catch (err) {
    return sendError(res, `Gagal memuat tunggakan SPP: ${err.message}`, 500);
  }
};

/**
 * Admin: Rekap Seluruh Keuangan, Komponen, dan Tunggakan
 * Dioptimalkan dengan query paralel Promise.all dan subquery agregasi efisien
 */
export const getRekapKeuanganAdmin = async (req, res) => {
  try {
    if (req.user && !canAccessKeuangan(req.user)) {
      return sendError(res, 'Akses Ditolak: Fitur keuangan khusus untuk Admin Keuangan / Bendahara.', 403);
    }

    await ensureKomponenColumns();

    const [
      [summaryRows],
      [kasMasukRows],
      [transaksiTerakhir],
      [transaksiPending],
      [transaksiMidtrans],
      [tunggakanSantri],
      [komponenBiaya],
      [masterKomponenRows],
      [semuaTagihan],
      siklusSpp,
      kantong,
      [bukuKasRows],
      [tabCountRows]
    ] = await Promise.all([
      // 1. Ringkasan Global
      pool.query(`
        SELECT 
          COALESCE(SUM(total_tagihan), 0) as total_nominal_tagihan,
          COALESCE(SUM(sudah_dibayar), 0) as total_terbayar,
          COALESCE(SUM(sisa_tagihan), 0) as total_tunggakan,
          COUNT(CASE WHEN status != 'Lunas' THEN 1 END) as jumlah_tagihan_tertunggak,
          COUNT(CASE WHEN status = 'Lunas' THEN 1 END) as jumlah_tagihan_lunas
        FROM keuangan_tagihan
      `),

      // 1b. Kas Masuk Riil dari Transaksi Berhasil
      pool.query(`
        SELECT COALESCE(SUM(COALESCE(NULLIF(nominal_pokok, 0), total_bayar)), 0) as total_kas_masuk_sah
        FROM keuangan_transaksi_pembayaran
        WHERE status_pembayaran = 'Berhasil'
      `),

      // 2. Transaksi Kas Masuk Terakhir (Hanya yang BERHASIL / LUNAS)
      pool.query(`
        SELECT 
          p.*,
          COALESCE(NULLIF(p.nominal_pokok, 0), p.total_bayar) as nominal_pokok_efektif,
          COALESCE(s.nama_santri, p.keterangan, 'Santri NWF') as nama_santri,
          COALESCE(s.nis, '-') as nis,
          COALESCE(s.nama_sekolah, 'SMP') as nama_sekolah,
          COALESCE(s.tingkat_sekolah, '-') as tingkat_sekolah,
          a.nama_asrama,
          k.nama_kamar,
          (
            SELECT GROUP_CONCAT(CONCAT(t.judul_tagihan, ' (Rp ', FORMAT(d.nominal_alokasi, 0, 'id_ID'), ')') SEPARATOR ', ')
            FROM keuangan_transaksi_detail d
            JOIN keuangan_tagihan t ON d.tagihan_id = t.id
            WHERE d.transaksi_id = p.id
          ) as rincian_item
        FROM keuangan_transaksi_pembayaran p
        LEFT JOIN santri s ON p.santri_id = s.id
        LEFT JOIN asrama a ON s.asrama_id = a.id
        LEFT JOIN kamar_kobong k ON s.kamar_id = k.id
        WHERE p.status_pembayaran = 'Berhasil'
        ORDER BY p.tanggal_bayar DESC, p.id DESC
        LIMIT 100
      `),

      // 2b. Transaksi Menunggu Pembayaran (Pending)
      pool.query(`
        SELECT 
          p.*,
          s.nama_santri,
          s.nis,
          COALESCE(NULLIF(TRIM(s.nama_kelas), ''), '') as nama_kelas,
          a.nama_asrama,
          k.nama_kamar,
          (
            SELECT GROUP_CONCAT(CONCAT(t.judul_tagihan, ' (Rp ', FORMAT(d.nominal_alokasi, 0, 'id_ID'), ')') SEPARATOR ', ')
            FROM keuangan_transaksi_detail d
            JOIN keuangan_tagihan t ON d.tagihan_id = t.id
            WHERE d.transaksi_id = p.id
          ) as rincian_item
        FROM keuangan_transaksi_pembayaran p
        JOIN santri s ON p.santri_id = s.id
        LEFT JOIN asrama a ON s.asrama_id = a.id
        LEFT JOIN kamar_kobong k ON s.kamar_id = k.id
        WHERE p.status_pembayaran = 'Pending'
        ORDER BY p.created_at DESC
        LIMIT 200
      `),

      // 2c. Seluruh Histori Transaksi Gateway Midtrans
      pool.query(`
        SELECT 
          p.*,
          COALESCE(NULLIF(p.nominal_pokok, 0), p.total_bayar) as nominal_pokok_efektif,
          s.nama_santri,
          s.nis,
          s.nama_wali,
          s.no_wa_wali,
          a.nama_asrama,
          k.nama_kamar,
          (
            SELECT GROUP_CONCAT(CONCAT(t.judul_tagihan, ' (Rp ', FORMAT(d.nominal_alokasi, 0, 'id_ID'), ')') SEPARATOR ', ')
            FROM keuangan_transaksi_detail d
            JOIN keuangan_tagihan t ON d.tagihan_id = t.id
            WHERE d.transaksi_id = p.id
          ) as rincian_item
        FROM keuangan_transaksi_pembayaran p
        JOIN santri s ON p.santri_id = s.id
        LEFT JOIN asrama a ON s.asrama_id = a.id
        LEFT JOIN kamar_kobong k ON s.kamar_id = k.id
        WHERE p.snap_token IS NOT NULL 
           OR p.nomor_transaksi LIKE 'TRX-%' 
           OR p.metode_pembayaran IN ('QRIS', 'Virtual Account')
        ORDER BY p.id DESC
        LIMIT 100
      `),

      // 3. Daftar Santri dengan Rekap Tunggakan (Pre-aggregated subquery cepat)
      pool.query(`
        SELECT 
          s.id as santri_id,
          s.nis,
          s.nama_santri,
          s.nama_wali,
          s.no_wa_wali,
          s.nama_sekolah,
          s.tingkat_sekolah,
          a.nama_asrama,
          k.nama_kamar,
          t.tunggakan_bulanan,
          t.tunggakan_biaya_masuk,
          t.total_tunggakan
        FROM (
          SELECT 
            santri_id,
            COALESCE(SUM(CASE WHEN kategori = 'Bulanan' THEN sisa_tagihan ELSE 0 END), 0) as tunggakan_bulanan,
            COALESCE(SUM(CASE WHEN kategori = 'Biaya Masuk' THEN sisa_tagihan ELSE 0 END), 0) as tunggakan_biaya_masuk,
            COALESCE(SUM(sisa_tagihan), 0) as total_tunggakan
          FROM keuangan_tagihan
          WHERE status != 'Lunas'
          GROUP BY santri_id
          HAVING total_tunggakan > 0
          ORDER BY total_tunggakan DESC
          LIMIT 100
        ) t
        JOIN santri s ON t.santri_id = s.id
        LEFT JOIN asrama a ON s.asrama_id = a.id
        LEFT JOIN kamar_kobong k ON s.kamar_id = k.id
      `),

      // 4. Master Komponen Biaya & Master Kode Komponen
      pool.query(`SELECT * FROM keuangan_komponen_biaya ORDER BY id ASC`),
      pool.query(`SELECT * FROM keuangan_master_komponen ORDER BY kode_komponen ASC, id ASC`).catch(() => [[]]),

      // 5. Semua Daftar Tagihan Santri
      pool.query(`
        SELECT 
          t.*,
          s.nama_santri,
          s.nis,
          s.nama_wali,
          s.no_wa_wali,
          s.nama_sekolah,
          s.tingkat_sekolah,
          a.nama_asrama,
          k.nama_kamar,
          kb.nama_komponen
        FROM keuangan_tagihan t
        JOIN santri s ON t.santri_id = s.id
        LEFT JOIN asrama a ON s.asrama_id = a.id
        LEFT JOIN kamar_kobong k ON s.kamar_id = k.id
        LEFT JOIN keuangan_komponen_biaya kb ON t.komponen_id = kb.id
        ORDER BY t.id DESC
        LIMIT 100
      `),

      // Siklus SPP
      getSiklusSppData(),

      // 3 Kantong Saldo & Mutasi
      getRingkasanKantongKas(),

      // Buku Kas Operasional & Mutasi
      pool.query(`
        SELECT * FROM keuangan_buku_kas
        ORDER BY tanggal DESC, id DESC
        LIMIT 300
      `).catch(() => [[]]),

      // Total real counts untuk seluruh tab rekap
      pool.query(`
        SELECT
          (SELECT COUNT(*) FROM keuangan_tagihan) AS total_semua_tagihan,
          (SELECT COUNT(*) FROM (
            SELECT santri_id FROM keuangan_tagihan
            WHERE status != 'Lunas'
            GROUP BY santri_id
            HAVING COALESCE(SUM(sisa_tagihan), 0) > 0
          ) tg) AS total_santri_tunggakan,
          (SELECT COUNT(*) FROM keuangan_transaksi_pembayaran WHERE status_pembayaran = 'Berhasil') AS total_transaksi_berhasil,
          (SELECT COUNT(*) FROM keuangan_transaksi_pembayaran WHERE status_pembayaran = 'Pending') AS total_transaksi_pending
      `).catch(() => [[{ total_semua_tagihan: 0, total_santri_tunggakan: 0, total_transaksi_berhasil: 0, total_transaksi_pending: 0 }]])
    ]);

    const summary = summaryRows[0] || {};
    const kasMasukRiil = kasMasukRows[0]?.total_kas_masuk_sah != null ? Number(kasMasukRows[0].total_kas_masuk_sah) : 0;
    const countRow = tabCountRows?.[0] || {};
    const tabCounts = {
      semua: Number(countRow.total_semua_tagihan || 0),
      tunggakan: Number(countRow.total_santri_tunggakan || 0),
      transaksi: Number(countRow.total_transaksi_berhasil || 0),
      pending: Number(countRow.total_transaksi_pending || 0)
    };

    return sendSuccess(res, 'Rekap keuangan admin berhasil dimuat', {
      summary: {
        ...summary,
        total_kas_masuk_sah: kasMasukRiil,
        tgl_terbit_spp: siklusSpp.tgl_terbit_spp || 5,
        tgl_jatuh_tempo_spp: siklusSpp.tgl_jatuh_tempo_spp || 10,
        ...kantong
      },
      kantong,
      bukuKas: bukuKasRows || [],
      siklusSpp,
      transaksiTerakhir: (transaksiTerakhir || []).map((r) => ({
        ...r,
        nominal_pokok: Number(r.nominal_pokok_efektif || r.nominal_pokok || r.total_bayar || 0),
        nominal_fee_gateway: Number(r.nominal_fee_gateway || 0),
        status_dana: r.status_dana || resolveStatusDanaForSuccess(r.metode_pembayaran, r.channel_pembayaran, r.snap_token)
      })),
      transaksiPending: transaksiPending || [],
      transaksiMidtrans: (transaksiMidtrans || []).map((r) => ({
        ...r,
        nominal_pokok: Number(r.nominal_pokok_efektif || r.nominal_pokok || r.total_bayar || 0),
        nominal_fee_gateway: Number(r.nominal_fee_gateway || 0),
        status_dana:
          r.status_pembayaran !== 'Berhasil'
            ? 'Menunggu Pembayaran'
            : r.status_dana || 'Mengendap di Midtrans'
      })),
      tunggakanSantri: tunggakanSantri || [],
      komponenBiaya: komponenBiaya || [],
      masterKomponenList: masterKomponenRows || [],
      semuaTagihan: semuaTagihan || [],
      tabCounts
    });
  } catch (err) {
    return sendError(res, `Gagal memuat rekap admin: ${err.message}`, 500);
  }
};

/**
 * Admin: Daftar Rekap Keuangan Berpaginasi (Server-side pagination & search untuk ribuan baris)
 * GET /api/keuangan/admin/rekap-list?tab=semua|tunggakan|transaksi|pending&page=1&limit=25&search=...
 */
export const getRekapKeuanganPaginated = async (req, res) => {
  try {
    if (req.user && !canAccessKeuangan(req.user)) {
      return sendError(res, 'Akses Ditolak: Fitur keuangan khusus untuk Admin Keuangan / Bendahara.', 403);
    }

    const tab = String(req.query.tab || 'semua').trim().toLowerCase();
    const pageNum = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limitNum = Math.min(100, Math.max(5, parseInt(req.query.limit, 10) || 25));
    const offset = (pageNum - 1) * limitNum;
    const search = String(req.query.search || '').trim();
    const qLike = `%${search}%`;

    let rows = [];
    let totalRecords = 0;

    if (tab === 'tunggakan') {
      const whereParts = [];
      const params = [];
      if (search) {
        whereParts.push('(s.nama_santri LIKE ? OR s.nis LIKE ? OR COALESCE(a.nama_asrama, "") LIKE ?)');
        params.push(qLike, qLike, qLike);
      }
      const whereSql = whereParts.length > 0 ? `WHERE ${whereParts.join(' AND ')}` : '';

      const [[cntRows], [listRows]] = await Promise.all([
        pool.query(`
          SELECT COUNT(*) AS total
          FROM (
            SELECT santri_id, COALESCE(SUM(sisa_tagihan), 0) AS total_tunggakan
            FROM keuangan_tagihan
            WHERE status != 'Lunas'
            GROUP BY santri_id
            HAVING total_tunggakan > 0
          ) t
          JOIN santri s ON t.santri_id = s.id
          LEFT JOIN asrama a ON s.asrama_id = a.id
          ${whereSql}
        `, params),
        pool.query(`
          SELECT
            s.id AS santri_id,
            s.nis,
            s.nama_santri,
            s.nama_wali,
            s.no_wa_wali,
            s.nama_sekolah,
            s.tingkat_sekolah,
            a.nama_asrama,
            k.nama_kamar,
            t.tunggakan_bulanan,
            t.tunggakan_biaya_masuk,
            t.total_tunggakan
          FROM (
            SELECT
              santri_id,
              COALESCE(SUM(CASE WHEN kategori = 'Bulanan' THEN sisa_tagihan ELSE 0 END), 0) AS tunggakan_bulanan,
              COALESCE(SUM(CASE WHEN kategori != 'Bulanan' THEN sisa_tagihan ELSE 0 END), 0) AS tunggakan_biaya_masuk,
              COALESCE(SUM(sisa_tagihan), 0) AS total_tunggakan
            FROM keuangan_tagihan
            WHERE status != 'Lunas'
            GROUP BY santri_id
            HAVING total_tunggakan > 0
          ) t
          JOIN santri s ON t.santri_id = s.id
          LEFT JOIN asrama a ON s.asrama_id = a.id
          LEFT JOIN kamar_kobong k ON s.kamar_id = k.id
          ${whereSql}
          ORDER BY t.total_tunggakan DESC, s.nama_santri ASC
          LIMIT ? OFFSET ?
        `, [...params, limitNum, offset])
      ]);

      totalRecords = Number(cntRows?.[0]?.total || 0);
      rows = listRows || [];
    } else if (tab === 'transaksi') {
      const whereParts = ["p.status_pembayaran = 'Berhasil'"];
      const params = [];
      if (search) {
        whereParts.push('(s.nama_santri LIKE ? OR s.nis LIKE ? OR p.nomor_transaksi LIKE ? OR COALESCE(p.kuitansi_nomor, "") LIKE ? OR COALESCE(p.channel_pembayaran, "") LIKE ?)');
        params.push(qLike, qLike, qLike, qLike, qLike);
      }
      const whereSql = whereParts.join(' AND ');

      const [[cntRows], [listRows]] = await Promise.all([
        pool.query(`
          SELECT COUNT(*) AS total
          FROM keuangan_transaksi_pembayaran p
          LEFT JOIN santri s ON p.santri_id = s.id
          WHERE ${whereSql}
        `, params),
        pool.query(`
          SELECT
            p.*,
            COALESCE(NULLIF(p.nominal_pokok, 0), p.total_bayar) AS nominal_pokok_efektif,
            COALESCE(s.nama_santri, p.keterangan, 'Santri NWF') AS nama_santri,
            COALESCE(s.nis, '-') AS nis,
            COALESCE(s.nama_sekolah, 'SMP') AS nama_sekolah,
            COALESCE(s.tingkat_sekolah, '-') AS tingkat_sekolah,
            a.nama_asrama,
            k.nama_kamar,
            (
              SELECT GROUP_CONCAT(CONCAT(t.judul_tagihan, ' (Rp ', FORMAT(d.nominal_alokasi, 0, 'id_ID'), ')') SEPARATOR ', ')
              FROM keuangan_transaksi_detail d
              JOIN keuangan_tagihan t ON d.tagihan_id = t.id
              WHERE d.transaksi_id = p.id
            ) AS rincian_item
          FROM keuangan_transaksi_pembayaran p
          LEFT JOIN santri s ON p.santri_id = s.id
          LEFT JOIN asrama a ON s.asrama_id = a.id
          LEFT JOIN kamar_kobong k ON s.kamar_id = k.id
          WHERE ${whereSql}
          ORDER BY p.tanggal_bayar DESC, p.id DESC
          LIMIT ? OFFSET ?
        `, [...params, limitNum, offset])
      ]);

      totalRecords = Number(cntRows?.[0]?.total || 0);
      rows = (listRows || []).map((r) => ({
        ...r,
        nominal_pokok: Number(r.nominal_pokok_efektif || r.nominal_pokok || r.total_bayar || 0),
        nominal_fee_gateway: Number(r.nominal_fee_gateway || 0),
        status_dana: r.status_dana || resolveStatusDanaForSuccess(r.metode_pembayaran, r.channel_pembayaran, r.snap_token)
      }));
    } else if (tab === 'pending') {
      const whereParts = ["p.status_pembayaran = 'Pending'"];
      const params = [];
      if (search) {
        whereParts.push('(s.nama_santri LIKE ? OR s.nis LIKE ? OR p.nomor_transaksi LIKE ?)');
        params.push(qLike, qLike, qLike);
      }
      const whereSql = whereParts.join(' AND ');

      const [[cntRows], [listRows]] = await Promise.all([
        pool.query(`
          SELECT COUNT(*) AS total
          FROM keuangan_transaksi_pembayaran p
          JOIN santri s ON p.santri_id = s.id
          WHERE ${whereSql}
        `, params),
        pool.query(`
          SELECT
            p.*,
            s.nama_santri,
            s.nis,
            COALESCE(NULLIF(TRIM(s.nama_kelas), ''), '') AS nama_kelas,
            a.nama_asrama,
            k.nama_kamar,
            (
              SELECT GROUP_CONCAT(CONCAT(t.judul_tagihan, ' (Rp ', FORMAT(d.nominal_alokasi, 0, 'id_ID'), ')') SEPARATOR ', ')
              FROM keuangan_transaksi_detail d
              JOIN keuangan_tagihan t ON d.tagihan_id = t.id
              WHERE d.transaksi_id = p.id
            ) AS rincian_item
          FROM keuangan_transaksi_pembayaran p
          JOIN santri s ON p.santri_id = s.id
          LEFT JOIN asrama a ON s.asrama_id = a.id
          LEFT JOIN kamar_kobong k ON s.kamar_id = k.id
          WHERE ${whereSql}
          ORDER BY p.created_at DESC, p.id DESC
          LIMIT ? OFFSET ?
        `, [...params, limitNum, offset])
      ]);

      totalRecords = Number(cntRows?.[0]?.total || 0);
      rows = listRows || [];
    } else {
      // Default tab === 'semua' (Daftar Semua Tagihan)
      const whereParts = [];
      const params = [];
      if (search) {
        whereParts.push('(s.nama_santri LIKE ? OR s.nis LIKE ? OR t.kode_tagihan LIKE ? OR t.judul_tagihan LIKE ? OR COALESCE(t.periode_bulan, "") LIKE ? OR COALESCE(t.status, "") LIKE ?)');
        params.push(qLike, qLike, qLike, qLike, qLike, qLike);
      }
      const whereSql = whereParts.length > 0 ? `WHERE ${whereParts.join(' AND ')}` : '';

      const [[cntRows], [listRows]] = await Promise.all([
        pool.query(`
          SELECT COUNT(*) AS total
          FROM keuangan_tagihan t
          JOIN santri s ON t.santri_id = s.id
          ${whereSql}
        `, params),
        pool.query(`
          SELECT
            t.*,
            s.nama_santri,
            s.nis,
            s.nama_wali,
            s.no_wa_wali,
            s.nama_sekolah,
            s.tingkat_sekolah,
            a.nama_asrama,
            k.nama_kamar,
            kb.nama_komponen
          FROM keuangan_tagihan t
          JOIN santri s ON t.santri_id = s.id
          LEFT JOIN asrama a ON s.asrama_id = a.id
          LEFT JOIN kamar_kobong k ON s.kamar_id = k.id
          LEFT JOIN keuangan_komponen_biaya kb ON t.komponen_id = kb.id
          ${whereSql}
          ORDER BY t.id DESC
          LIMIT ? OFFSET ?
        `, [...params, limitNum, offset])
      ]);

      totalRecords = Number(cntRows?.[0]?.total || 0);
      rows = listRows || [];
    }

    const totalPages = Math.max(1, Math.ceil(totalRecords / limitNum));

    return sendSuccess(res, 'Daftar rekap berpaginasi berhasil dimuat', {
      tab,
      rows,
      pagination: {
        page: Math.min(pageNum, totalPages),
        limit: limitNum,
        totalRecords,
        totalPages
      }
    });
  } catch (err) {
    return sendError(res, `Gagal memuat daftar rekap: ${err.message}`, 500);
  }
};

/**
 * Admin: Buat Tagihan Baru untuk Santri
 */
export const createTagihanAdmin = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    if (req.user && !canAccessKeuangan(req.user)) {
      return sendError(res, 'Akses Ditolak: Fitur keuangan khusus untuk Admin Keuangan / Bendahara.', 403);
    }

    const {
      santri_id,
      komponen_id,
      judul_tagihan,
      total_tagihan,
      sudah_dibayar,
      periode_bulan,
      jatuh_tempo,
      metode_pembayaran
    } = req.body;

    if (!santri_id || !komponen_id || !total_tagihan) {
      return sendError(res, 'Santri, Komponen, dan Nominal Tagihan wajib diisi', 400);
    }

    await connection.beginTransaction();

    const [kompRows] = await connection.query('SELECT kategori, nama_komponen FROM keuangan_komponen_biaya WHERE id = ?', [komponen_id]);
    const komp = kompRows[0] || { kategori: 'Lainnya', nama_komponen: 'Tagihan' };

    const kodeTagihan = `TGH-${santri_id}-${Date.now().toString().slice(-6)}`;
    const judul = (judul_tagihan && judul_tagihan.trim())
      ? judul_tagihan.trim()
      : `${komp.nama_komponen}${periode_bulan ? ` - ${periode_bulan}` : ''}`.trim();

    const nominal = Math.max(0, parseFloat(total_tagihan) || 0);
    const dibayar = Math.min(nominal, Math.max(0, parseFloat(sudah_dibayar) || 0));
    const sisa = Math.max(0, nominal - dibayar);
    const finalStatus = sisa <= 0 ? 'Lunas' : dibayar > 0 ? 'Cicilan' : 'Belum Dibayar';

    const [insRes] = await connection.query(`
      INSERT INTO keuangan_tagihan 
      (kode_tagihan, santri_id, komponen_id, judul_tagihan, kategori, periode_bulan, total_tagihan, sudah_dibayar, sisa_tagihan, status, jatuh_tempo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [kodeTagihan, santri_id, komponen_id, judul, komp.kategori, periode_bulan || null, nominal, dibayar, sisa, finalStatus, jatuh_tempo || null]);

    const tagihanId = insRes.insertId;

    // Jika langsung ada pembayaran (Cicilan / Lunas), catat ke Log Transaksi & Kuitansi
    if (dibayar > 0) {
      await ensureKeuanganIndexes();
      const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const rand4 = Math.floor(1000 + Math.random() * 9000);
      const nomorTrx = `TRX-${datePart}-${rand4}`;
      const kuitansiNo = `KWT/${new Date().getFullYear()}/${String(new Date().getMonth() + 1).padStart(2, '0')}/${rand4}`;
      const metodeRaw = metode_pembayaran || 'Tunai / Kasir';
      const metodeNorm = normalizeMetodePembayaran(metodeRaw, metodeRaw);
      const statusDana = resolveStatusDanaForSuccess(metodeNorm, metodeRaw, null);

      const [trxRes] = await connection.query(`
        INSERT INTO keuangan_transaksi_pembayaran
        (nomor_transaksi, santri_id, metode_pembayaran, channel_pembayaran, total_bayar, nominal_pokok, nominal_fee_gateway, status_pembayaran, status_dana, tanggal_bayar, kuitansi_nomor, keterangan)
        VALUES (?, ?, ?, ?, ?, ?, 0, 'Berhasil', ?, NOW(), ?, ?)
      `, [nomorTrx, santri_id, metodeNorm, metodeRaw, dibayar, dibayar, statusDana, kuitansiNo, `Pembayaran ${finalStatus}: ${judul}`]);

      await connection.query(`
        INSERT INTO keuangan_transaksi_detail (transaksi_id, tagihan_id, nominal_alokasi)
        VALUES (?, ?, ?)
      `, [trxRes.insertId, tagihanId, dibayar]);
    }

    await connection.commit();
    return sendSuccess(res, 'Tagihan santri berhasil diterbitkan', { kode_tagihan: kodeTagihan, id: tagihanId });
  } catch (err) {
    await connection.rollback();
    return sendError(res, `Gagal membuat tagihan: ${err.message}`, 500);
  } finally {
    connection.release();
  }
};

/**
 * Admin: Update Tagihan Santri (Termasuk Tambah Cicilan / Pelunasan)
 */
export const updateTagihanAdmin = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const { id } = req.params;
    const {
      santri_id,
      komponen_id,
      judul_tagihan,
      total_tagihan,
      sudah_dibayar,
      periode_bulan,
      jatuh_tempo,
      metode_pembayaran
    } = req.body;

    await connection.beginTransaction();

    const [existingRows] = await connection.query('SELECT * FROM keuangan_tagihan WHERE id = ? FOR UPDATE', [id]);
    if (!existingRows || existingRows.length === 0) {
      await connection.rollback();
      return sendError(res, 'Tagihan tidak ditemukan', 404);
    }
    const existing = existingRows[0];

    let kategori = existing.kategori;
    let namaKomponen = existing.judul_tagihan;
    if (komponen_id) {
      const [kompRows] = await connection.query('SELECT kategori, nama_komponen FROM keuangan_komponen_biaya WHERE id = ?', [komponen_id]);
      if (kompRows && kompRows.length > 0) {
        kategori = kompRows[0].kategori;
        namaKomponen = kompRows[0].nama_komponen;
      }
    }

    const periodeVal = periode_bulan !== undefined ? periode_bulan : existing.periode_bulan;
    const autoJudul = (judul_tagihan && judul_tagihan.trim())
      ? judul_tagihan.trim()
      : `${namaKomponen}${periodeVal ? ` - ${periodeVal}` : ''}`.trim();

    const total = total_tagihan !== undefined ? Math.max(0, parseFloat(total_tagihan) || 0) : parseFloat(existing.total_tagihan);
    const dibayar = sudah_dibayar !== undefined ? Math.min(total, Math.max(0, parseFloat(sudah_dibayar) || 0)) : parseFloat(existing.sudah_dibayar || 0);
    const sisa = Math.max(0, total - dibayar);
    const finalStatus = sisa <= 0 ? 'Lunas' : dibayar > 0 ? 'Cicilan' : 'Belum Dibayar';

    await connection.query(`
      UPDATE keuangan_tagihan SET
        santri_id = ?,
        komponen_id = ?,
        judul_tagihan = ?,
        kategori = ?,
        periode_bulan = ?,
        total_tagihan = ?,
        sudah_dibayar = ?,
        sisa_tagihan = ?,
        status = ?,
        jatuh_tempo = ?
      WHERE id = ?
    `, [
      santri_id || existing.santri_id,
      komponen_id || existing.komponen_id,
      autoJudul,
      kategori,
      periodeVal,
      total,
      dibayar,
      sisa,
      finalStatus,
      jatuh_tempo !== undefined ? (jatuh_tempo || null) : existing.jatuh_tempo,
      id
    ]);

    // Jika ada penambahan pembayaran baru (cicilan baru / pelunasan), catat ke Log Transaksi
    const prevDibayar = parseFloat(existing.sudah_dibayar || 0);
    const selisihBayar = dibayar - prevDibayar;
    if (selisihBayar > 0) {
      await ensureKeuanganIndexes();
      const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const rand4 = Math.floor(1000 + Math.random() * 9000);
      const nomorTrx = `TRX-${datePart}-${rand4}`;
      const kuitansiNo = `KWT/${new Date().getFullYear()}/${String(new Date().getMonth() + 1).padStart(2, '0')}/${rand4}`;
      const metodeRaw = metode_pembayaran || 'Tunai / Kasir';
      const metodeNorm = normalizeMetodePembayaran(metodeRaw, metodeRaw);
      const statusDana = resolveStatusDanaForSuccess(metodeNorm, metodeRaw, null);

      const [trxRes] = await connection.query(`
        INSERT INTO keuangan_transaksi_pembayaran
        (nomor_transaksi, santri_id, metode_pembayaran, channel_pembayaran, total_bayar, nominal_pokok, nominal_fee_gateway, status_pembayaran, status_dana, tanggal_bayar, kuitansi_nomor, keterangan)
        VALUES (?, ?, ?, ?, ?, ?, 0, 'Berhasil', ?, NOW(), ?, ?)
      `, [
        nomorTrx,
        santri_id || existing.santri_id,
        metodeNorm,
        metodeRaw,
        selisihBayar,
        selisihBayar,
        statusDana,
        kuitansiNo,
        `Pembayaran ${finalStatus}: ${autoJudul}`
      ]);

      await connection.query(`
        INSERT INTO keuangan_transaksi_detail (transaksi_id, tagihan_id, nominal_alokasi)
        VALUES (?, ?, ?)
      `, [trxRes.insertId, id, selisihBayar]);
    }

    await connection.commit();
    return sendSuccess(res, 'Tagihan berhasil diperbarui');
  } catch (err) {
    await connection.rollback();
    return sendError(res, `Gagal memperbarui tagihan: ${err.message}`, 500);
  } finally {
    connection.release();
  }
};

/**
 * Admin: Hapus Tagihan Santri (Wajib Verifikasi PIN Keamanan)
 */
export const deleteTagihanAdmin = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    if (req.user && !canAccessKeuangan(req.user)) {
      return sendError(res, 'Akses ditolak', 403);
    }

    const { id } = req.params;
    const pin = req.body?.pin || req.headers['x-delete-pin'] || req.query?.pin;
    if (!pin) {
      return sendError(res, 'PIN keamanan wajib dimasukkan untuk menghapus tagihan', 400);
    }
    if (!(await verifyPinHapus(pin))) {
      return sendError(res, 'PIN keamanan salah! Penghapusan tagihan ditolak.', 403);
    }

    await connection.beginTransaction();
    await connection.query('DELETE FROM keuangan_transaksi_detail WHERE tagihan_id = ?', [id]);
    const [delRes] = await connection.query('DELETE FROM keuangan_tagihan WHERE id = ?', [id]);
    await connection.commit();

    return sendSuccess(res, 'Tagihan berhasil dihapus', {
      deleted_count: delRes.affectedRows || 0
    });
  } catch (err) {
    await connection.rollback();
    return sendError(res, `Gagal menghapus tagihan: ${err.message}`, 500);
  } finally {
    connection.release();
  }
};

/**
 * Admin: Hapus Tagihan Massal / Hapus Semua (Wajib Verifikasi PIN Keamanan)
 */
export const deleteAllTagihanAdmin = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    if (req.user && !canAccessKeuangan(req.user)) {
      return sendError(res, 'Akses ditolak', 403);
    }

    const { pin, scope = 'belum_dibayar', ids = [] } = req.body || {};
    if (!pin) {
      return sendError(res, 'PIN keamanan wajib dimasukkan untuk menghapus tagihan', 400);
    }
    if (!(await verifyPinHapus(pin))) {
      return sendError(res, 'PIN keamanan salah! Penghapusan massal ditolak.', 403);
    }

    await connection.beginTransaction();
    let deletedCount = 0;

    if (scope === 'filter') {
      const cleanIds = Array.isArray(ids)
        ? [...new Set(ids.map((v) => parseInt(v, 10)).filter((v) => Number.isInteger(v) && v > 0))]
        : [];
      if (cleanIds.length === 0) {
        await connection.rollback();
        return sendError(res, 'Tidak ada tagihan yang dipilih untuk dihapus', 400);
      }
      const ph = cleanIds.map(() => '?').join(',');
      await connection.query(`DELETE FROM keuangan_transaksi_detail WHERE tagihan_id IN (${ph})`, cleanIds);
      const [delRes] = await connection.query(`DELETE FROM keuangan_tagihan WHERE id IN (${ph})`, cleanIds);
      deletedCount = delRes.affectedRows || 0;
    } else if (scope === 'semua') {
      await connection.query('DELETE FROM keuangan_transaksi_detail');
      const [delRes] = await connection.query('DELETE FROM keuangan_tagihan');
      deletedCount = delRes.affectedRows || 0;
    } else {
      await connection.query(`
        DELETE d FROM keuangan_transaksi_detail d
        JOIN keuangan_tagihan t ON d.tagihan_id = t.id
        WHERE COALESCE(t.sudah_dibayar, 0) <= 0 AND t.status != 'Lunas'
      `);
      const [delRes] = await connection.query(`
        DELETE FROM keuangan_tagihan
        WHERE COALESCE(sudah_dibayar, 0) <= 0 AND status != 'Lunas'
      `);
      deletedCount = delRes.affectedRows || 0;
    }

    await connection.commit();
    return sendSuccess(res, `${deletedCount} tagihan berhasil dihapus.`, {
      deleted_count: deletedCount,
      scope
    });
  } catch (err) {
    await connection.rollback();
    return sendError(res, `Gagal menghapus tagihan massal: ${err.message}`, 500);
  } finally {
    connection.release();
  }
};

let isSantriYatimColumnReady = false;

const ensureSantriYatimColumn = async () => {
  if (isSantriYatimColumnReady) return;
  try {
    await pool.query(
      'ALTER TABLE `santri` ADD COLUMN `is_anak_yatim` TINYINT(1) NOT NULL DEFAULT 0'
    );
  } catch (_) {
    // Kolom sudah ada (ER_DUP_FIELDNAME) -> abaikan
  }
  isSantriYatimColumnReady = true;
};

/**
 * Admin: Daftar Santri Berstatus Anak Yatim (Bebas Tagihan)
 */
export const getAnakYatimListAdmin = async (req, res) => {
  try {
    if (req.user && !canAccessKeuangan(req.user)) {
      return sendError(res, 'Akses ditolak', 403);
    }

    await ensureSantriYatimColumn();

    const [rows] = await pool.query(`
      SELECT
        s.id,
        s.nis,
        s.nama_santri,
        COALESCE(NULLIF(TRIM(sk.nama_sekolah), ''), s.nama_sekolah, '-') AS nama_sekolah,
        COALESCE(NULLIF(UPPER(TRIM(sk.jenjang)), ''), '') AS jenjang,
        COALESCE(a.nama_asrama, '-') AS nama_asrama,
        COUNT(t.id) AS jumlah_tagihan,
        SUM(CASE WHEN t.id IS NOT NULL AND t.status != 'Lunas' AND COALESCE(t.sisa_tagihan, 0) > 0 THEN 1 ELSE 0 END) AS jumlah_belum_lunas,
        COALESCE(SUM(CASE WHEN t.status != 'Lunas' THEN COALESCE(t.sisa_tagihan, 0) ELSE 0 END), 0) AS total_sisa_tagihan
      FROM santri s
      LEFT JOIN sekolah sk ON s.sekolah_id = sk.id
      LEFT JOIN asrama a ON s.asrama_id = a.id
      LEFT JOIN keuangan_tagihan t ON t.santri_id = s.id
      WHERE COALESCE(s.is_anak_yatim, 0) = 1
      GROUP BY s.id, s.nis, s.nama_santri, sk.nama_sekolah, s.nama_sekolah, sk.jenjang, a.nama_asrama
      ORDER BY s.nama_santri ASC
    `);

    return sendSuccess(res, 'Daftar santri Anak Yatim berhasil dimuat', rows);
  } catch (err) {
    return sendError(res, `Gagal memuat daftar Anak Yatim: ${err.message}`, 500);
  }
};

/**
 * Admin: Tandai Santri Anak Yatim & Hapus Tagihannya (Wajib Verifikasi PIN Keamanan)
 */
export const setAnakYatimAndDeleteTagihanAdmin = async (req, res) => {
  if (req.user && !canAccessKeuangan(req.user)) {
    return sendError(res, 'Akses ditolak', 403);
  }

  const { santri_ids = [], mode = 'semua', pin } = req.body || {};
  const cleanIds = Array.isArray(santri_ids)
    ? [...new Set(santri_ids.map((v) => parseInt(v, 10)).filter((v) => Number.isInteger(v) && v > 0))]
    : [];

  if (cleanIds.length === 0) {
    return sendError(res, 'Pilih minimal 1 santri Anak Yatim', 400);
  }

  if (!pin) {
    return sendError(res, 'PIN keamanan wajib dimasukkan untuk menghapus tagihan Anak Yatim', 400);
  }

  if (!(await verifyPinHapus(pin))) {
    return sendError(res, 'PIN keamanan salah! Penghapusan tagihan Anak Yatim ditolak.', 403);
  }

  const cleanMode = mode === 'belum_dibayar' ? 'belum_dibayar' : 'semua';

  // Pastikan kolom ada SEBELUM membuka transaksi (ALTER TABLE memicu implicit commit di MySQL)
  await ensureSantriYatimColumn();

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const ph = cleanIds.map(() => '?').join(',');
    await connection.query(`UPDATE santri SET is_anak_yatim = 1 WHERE id IN (${ph})`, cleanIds);

    let deletedTagihanCount = 0;
    let deletedTransaksiCount = 0;

    if (cleanMode === 'belum_dibayar') {
      await connection.query(
        `
        DELETE d FROM keuangan_transaksi_detail d
        JOIN keuangan_tagihan t ON d.tagihan_id = t.id
        WHERE t.santri_id IN (${ph}) AND COALESCE(t.sudah_dibayar, 0) <= 0 AND t.status != 'Lunas'
      `,
        cleanIds
      );
      const [delTagihan] = await connection.query(
        `
        DELETE FROM keuangan_tagihan
        WHERE santri_id IN (${ph}) AND COALESCE(sudah_dibayar, 0) <= 0 AND status != 'Lunas'
      `,
        cleanIds
      );
      deletedTagihanCount = delTagihan.affectedRows || 0;
    } else {
      await connection.query(
        `
        DELETE d FROM keuangan_transaksi_detail d
        JOIN keuangan_tagihan t ON d.tagihan_id = t.id
        WHERE t.santri_id IN (${ph})
      `,
        cleanIds
      );
      await connection.query(
        `
        DELETE d FROM keuangan_transaksi_detail d
        JOIN keuangan_transaksi_pembayaran p ON d.transaksi_id = p.id
        WHERE p.santri_id IN (${ph})
      `,
        cleanIds
      );
      const [delTrx] = await connection.query(
        `DELETE FROM keuangan_transaksi_pembayaran WHERE santri_id IN (${ph})`,
        cleanIds
      );
      deletedTransaksiCount = delTrx.affectedRows || 0;

      const [delTagihan] = await connection.query(
        `DELETE FROM keuangan_tagihan WHERE santri_id IN (${ph})`,
        cleanIds
      );
      deletedTagihanCount = delTagihan.affectedRows || 0;
    }

    await connection.commit();
    const labelMode = cleanMode === 'belum_dibayar' ? 'tagihan belum dibayar' : 'seluruh tagihan & histori bayar';
    return sendSuccess(
      res,
      `${cleanIds.length} santri ditandai Anak Yatim. ${deletedTagihanCount} ${labelMode} dihapus.`,
      {
        santri_count: cleanIds.length,
        deleted_tagihan_count: deletedTagihanCount,
        deleted_transaksi_count: deletedTransaksiCount,
        mode: cleanMode
      }
    );
  } catch (err) {
    await connection.rollback();
    return sendError(res, `Gagal memproses tagihan Anak Yatim: ${err.message}`, 500);
  } finally {
    connection.release();
  }
};

/**
 * Admin: Cabut Status Anak Yatim dari Santri
 */
export const unsetAnakYatimAdmin = async (req, res) => {
  try {
    if (req.user && !canAccessKeuangan(req.user)) {
      return sendError(res, 'Akses ditolak', 403);
    }

    const santriId = parseInt(req.params.santriId, 10);
    if (!Number.isInteger(santriId) || santriId <= 0) {
      return sendError(res, 'ID santri tidak valid', 400);
    }

    await ensureSantriYatimColumn();
    await pool.query('UPDATE santri SET is_anak_yatim = 0 WHERE id = ?', [santriId]);

    return sendSuccess(res, 'Status Anak Yatim santri berhasil dicabut', {
      santri_id: santriId
    });
  } catch (err) {
    return sendError(res, `Gagal mencabut status Anak Yatim: ${err.message}`, 500);
  }
};

let isKomponenSchemaReady = false;

const ensureKomponenColumns = async () => {
  if (isKomponenSchemaReady) return;
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS \`keuangan_master_komponen\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`kode_komponen\` VARCHAR(40) NOT NULL UNIQUE,
        \`nama_komponen\` VARCHAR(120) NOT NULL,
        \`created_at\` DATETIME DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);
  } catch (_) {}
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS \`keuangan_komponen_biaya\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`kode_komponen\` VARCHAR(50) NULL DEFAULT NULL,
        \`nama_komponen\` VARCHAR(180) NOT NULL,
        \`kategori\` VARCHAR(50) NOT NULL DEFAULT 'Biaya Masuk',
        \`master_komponen_id\` INT NULL DEFAULT NULL,
        \`kode_grup_komponen\` VARCHAR(40) NULL DEFAULT NULL,
        \`kelompok_komponen\` VARCHAR(120) NULL DEFAULT NULL,
        \`jenjang\` VARCHAR(30) NULL DEFAULT NULL,
        \`nominal_default\` DECIMAL(15,2) NOT NULL DEFAULT 0,
        \`deskripsi\` TEXT NULL DEFAULT NULL,
        \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
        \`created_at\` DATETIME DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);
  } catch (_) {}
  const alters = [
    'ALTER TABLE keuangan_komponen_biaya ADD COLUMN kode_komponen VARCHAR(50) NULL DEFAULT NULL',
    "ALTER TABLE keuangan_komponen_biaya ADD COLUMN kategori VARCHAR(50) NOT NULL DEFAULT 'Biaya Masuk'",
    'ALTER TABLE keuangan_komponen_biaya ADD COLUMN master_komponen_id INT NULL DEFAULT NULL',
    'ALTER TABLE keuangan_komponen_biaya ADD COLUMN kode_grup_komponen VARCHAR(40) NULL DEFAULT NULL',
    'ALTER TABLE keuangan_komponen_biaya ADD COLUMN kelompok_komponen VARCHAR(120) NULL DEFAULT NULL',
    'ALTER TABLE keuangan_komponen_biaya ADD COLUMN jenjang VARCHAR(30) NULL DEFAULT NULL',
    'ALTER TABLE keuangan_komponen_biaya ADD COLUMN nominal_default DECIMAL(15,2) NOT NULL DEFAULT 0',
    'ALTER TABLE keuangan_komponen_biaya ADD COLUMN deskripsi TEXT NULL DEFAULT NULL',
    'ALTER TABLE keuangan_komponen_biaya ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1'
  ];
  for (const sql of alters) {
    try {
      await pool.query(sql);
    } catch (_) {}
  }
  isKomponenSchemaReady = true;
};

const normalizeJenjangKomponen = (raw = 'Semua') => {
  const low = String(raw || '').trim().toLowerCase();
  if (low === 'smp') return 'SMP';
  if (low === 'sma') return 'SMA';
  if (low === 'smk') return 'SMK';
  if (low === 'kuliah') return 'Kuliah';
  return 'Semua';
};

const resolveDefaultKelompokKomponen = (kategori = 'Bulanan', namaKomponen = '') => {
  if (String(kategori).trim() === 'Bulanan') return 'SPP Rutin (Bulanan)';
  const low = String(namaKomponen || '').toLowerCase();
  if (low.includes('adm sekolah')) return 'Adm Sekolah';
  if (low.includes('adm pesantren')) return 'Adm Pesantren';
  return 'Biaya Masuk';
};

/**
 * Admin: CRUD Master Kode Komponen
 */
export const getMasterKomponenList = async (req, res) => {
  try {
    await ensureKomponenColumns();
    const [rows] = await pool.query('SELECT * FROM keuangan_master_komponen ORDER BY kode_komponen ASC, id ASC');
    return sendSuccess(res, 'Master kode komponen dimuat', rows || []);
  } catch (err) {
    return sendError(res, `Gagal memuat kode komponen: ${err.message}`, 500);
  }
};

export const createMasterKomponen = async (req, res) => {
  try {
    await ensureKomponenColumns();
    const kode = String(req.body?.kode_komponen || '').trim().toUpperCase().slice(0, 40);
    const nama = String(req.body?.nama_komponen || '').trim().slice(0, 120);
    if (!kode || !nama) {
      return sendError(res, 'Kode komponen dan nama komponen wajib diisi', 400);
    }
    const [dup] = await pool.query('SELECT id FROM keuangan_master_komponen WHERE kode_komponen = ? LIMIT 1', [kode]);
    if (dup && dup.length > 0) {
      return sendError(res, 'Kode komponen sudah digunakan', 400);
    }
    const [result] = await pool.query(
      'INSERT INTO keuangan_master_komponen (kode_komponen, nama_komponen) VALUES (?, ?)',
      [kode, nama]
    );
    return sendSuccess(
      res,
      'Kode komponen berhasil ditambahkan',
      { id: result.insertId, kode_komponen: kode, nama_komponen: nama },
      201
    );
  } catch (err) {
    return sendError(res, `Gagal menambah kode komponen: ${err.message}`, 500);
  }
};

export const updateMasterKomponen = async (req, res) => {
  try {
    await ensureKomponenColumns();
    const { id } = req.params;
    const kode = String(req.body?.kode_komponen || '').trim().toUpperCase().slice(0, 40);
    const nama = String(req.body?.nama_komponen || '').trim().slice(0, 120);
    if (!kode || !nama) {
      return sendError(res, 'Kode komponen dan nama komponen wajib diisi', 400);
    }
    const [existing] = await pool.query('SELECT * FROM keuangan_master_komponen WHERE id = ? LIMIT 1', [id]);
    if (!existing || existing.length === 0) {
      return sendError(res, 'Kode komponen tidak ditemukan', 404);
    }
    const oldRow = existing[0];
    const [dup] = await pool.query('SELECT id FROM keuangan_master_komponen WHERE kode_komponen = ? AND id != ? LIMIT 1', [kode, id]);
    if (dup && dup.length > 0) {
      return sendError(res, 'Kode komponen sudah digunakan', 400);
    }
    await pool.query('UPDATE keuangan_master_komponen SET kode_komponen = ?, nama_komponen = ? WHERE id = ?', [kode, nama, id]);
    await pool.query(
      `UPDATE keuangan_komponen_biaya
       SET master_komponen_id = ?, kode_grup_komponen = ?, kelompok_komponen = ?
       WHERE master_komponen_id = ? OR (master_komponen_id IS NULL AND kelompok_komponen = ?)`,
      [id, kode, nama, id, oldRow.nama_komponen]
    );
    return sendSuccess(res, 'Kode komponen berhasil diperbarui');
  } catch (err) {
    return sendError(res, `Gagal memperbarui kode komponen: ${err.message}`, 500);
  }
};

export const deleteMasterKomponen = async (req, res) => {
  try {
    await ensureKomponenColumns();
    const { id } = req.params;
    await pool.query('UPDATE keuangan_komponen_biaya SET master_komponen_id = NULL WHERE master_komponen_id = ?', [id]);
    await pool.query('DELETE FROM keuangan_master_komponen WHERE id = ?', [id]);
    return sendSuccess(res, 'Kode komponen berhasil dihapus');
  } catch (err) {
    return sendError(res, `Gagal menghapus kode komponen: ${err.message}`, 500);
  }
};

/**
 * Admin: CRUD Master Komponen Biaya
 */
export const createKomponenAdmin = async (req, res) => {
  try {
    await ensureKomponenColumns();
    const {
      kode_komponen,
      master_komponen_id,
      kode_grup_komponen,
      nama_komponen,
      kategori,
      kelompok_komponen,
      jenjang,
      nominal_default,
      deskripsi
    } = req.body;
    const nominalNum = parseFloat(nominal_default);
    if (!nama_komponen || !String(nama_komponen).trim() || nominal_default === undefined || nominal_default === '' || isNaN(nominalNum)) {
      return sendError(res, 'Uraian biaya dan jumlah biaya wajib diisi', 400);
    }
    const katFinal = kategori || 'Bulanan';
    let masterIdFinal = master_komponen_id ? parseInt(master_komponen_id, 10) || null : null;
    let kodeGrupFinal = kode_grup_komponen ? String(kode_grup_komponen).trim().toUpperCase().slice(0, 40) : null;
    let kelompokFinal = (kelompok_komponen && String(kelompok_komponen).trim())
      ? String(kelompok_komponen).trim().slice(0, 120)
      : resolveDefaultKelompokKomponen(katFinal, nama_komponen);

    if (masterIdFinal) {
      const [mkRows] = await pool.query('SELECT id, kode_komponen, nama_komponen FROM keuangan_master_komponen WHERE id = ? LIMIT 1', [masterIdFinal]);
      if (mkRows && mkRows.length > 0) {
        masterIdFinal = mkRows[0].id;
        kodeGrupFinal = mkRows[0].kode_komponen;
        kelompokFinal = mkRows[0].nama_komponen;
      } else {
        masterIdFinal = null;
      }
    }

    const jenjangFinal = normalizeJenjangKomponen(jenjang);
    const kode = kode_komponen || `KMP-${Date.now().toString().slice(-5)}`;
    const [result] = await pool.query(`
      INSERT INTO keuangan_komponen_biaya (kode_komponen, nama_komponen, kategori, master_komponen_id, kode_grup_komponen, kelompok_komponen, jenjang, nominal_default, deskripsi, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `, [kode, nama_komponen.trim(), katFinal, masterIdFinal, kodeGrupFinal, kelompokFinal, jenjangFinal, Math.max(0, nominalNum), deskripsi ? String(deskripsi).trim() : null]);

    return sendSuccess(res, 'Komponen biaya berhasil ditambahkan', { id: result.insertId }, 201);
  } catch (err) {
    return sendError(res, `Gagal menambah komponen biaya: ${err.message}`, 500);
  }
};

export const updateKomponenAdmin = async (req, res) => {
  try {
    await ensureKomponenColumns();
    const { id } = req.params;
    const {
      master_komponen_id,
      kode_grup_komponen,
      nama_komponen,
      kategori,
      kelompok_komponen,
      jenjang,
      nominal_default,
      deskripsi
    } = req.body;
    const nominalNum = parseFloat(nominal_default);
    if (!nama_komponen || !String(nama_komponen).trim() || nominal_default === undefined || nominal_default === '' || isNaN(nominalNum)) {
      return sendError(res, 'Uraian biaya dan jumlah biaya wajib diisi', 400);
    }
    const katFinal = kategori || 'Bulanan';
    let masterIdFinal = master_komponen_id ? parseInt(master_komponen_id, 10) || null : null;
    let kodeGrupFinal = kode_grup_komponen ? String(kode_grup_komponen).trim().toUpperCase().slice(0, 40) : null;
    let kelompokFinal = (kelompok_komponen && String(kelompok_komponen).trim())
      ? String(kelompok_komponen).trim().slice(0, 120)
      : resolveDefaultKelompokKomponen(katFinal, nama_komponen);

    if (masterIdFinal) {
      const [mkRows] = await pool.query('SELECT id, kode_komponen, nama_komponen FROM keuangan_master_komponen WHERE id = ? LIMIT 1', [masterIdFinal]);
      if (mkRows && mkRows.length > 0) {
        masterIdFinal = mkRows[0].id;
        kodeGrupFinal = mkRows[0].kode_komponen;
        kelompokFinal = mkRows[0].nama_komponen;
      } else {
        masterIdFinal = null;
      }
    }

    const jenjangFinal = normalizeJenjangKomponen(jenjang);
    await pool.query(`
      UPDATE keuangan_komponen_biaya SET
        nama_komponen = ?,
        kategori = ?,
        master_komponen_id = ?,
        kode_grup_komponen = ?,
        kelompok_komponen = ?,
        jenjang = ?,
        nominal_default = ?,
        deskripsi = ?
      WHERE id = ?
    `, [nama_komponen.trim(), katFinal, masterIdFinal, kodeGrupFinal, kelompokFinal, jenjangFinal, Math.max(0, nominalNum), deskripsi ? String(deskripsi).trim() : null, id]);

    return sendSuccess(res, 'Komponen biaya berhasil diperbarui');
  } catch (err) {
    return sendError(res, `Gagal memperbarui komponen biaya: ${err.message}`, 500);
  }
};

export const deleteKomponenAdmin = async (req, res) => {
  try {
    const { id } = req.params;
    await pool.query('DELETE FROM keuangan_komponen_biaya WHERE id = ?', [id]);
    return sendSuccess(res, 'Komponen biaya berhasil dihapus');
  } catch (err) {
    return sendError(res, `Gagal menghapus komponen biaya: ${err.message}`, 500);
  }
};

/**
 * Admin: Auto-Generate Tagihan SPP Bulanan / Custom Periode (Looping Rentang Bulan atau Single Bulan)
 */
export const generateAutoTagihanAdmin = async (req, res) => {
  // Pastikan kolom is_anak_yatim tersedia sebelum membuka transaksi
  await ensureSantriYatimColumn();
  const connection = await pool.getConnection();
  try {
    const {
      komponen_id,
      mode_generasi = 'looping', // 'looping' | 'single'
      bulan_mulai = 7,
      tahun_mulai = 2026,
      bulan_selesai = 6,
      tahun_selesai = 2027,
      periode_label = '',
      jatuh_tempo_custom = '',
      filter_kamar = '', // '' = Semua Kamar/Asrama (Semua Santri Aktif), atau nama_asrama, atau 'SANTRI:<id>'
      filter_sekolah = '', // '' = Semua Sekolah, atau nama_sekolah/jenjang 'SMP', 'SMA', 'SMK'
      santri_id
    } = req.body;

    await connection.beginTransaction();

    // Fallback jika dipanggil tanpa komponen_id: cari komponen SPP Bulanan aktif
    let activeKompId = komponen_id;
    if (!activeKompId) {
      const [defaultKompRows] = await connection.query(
        "SELECT id FROM keuangan_komponen_biaya WHERE kategori = 'Bulanan' OR nama_komponen LIKE '%SPP%' ORDER BY id ASC LIMIT 1"
      );
      if (defaultKompRows && defaultKompRows.length > 0) {
        activeKompId = defaultKompRows[0].id;
      }
    }

    if (!activeKompId) {
      let totalGenerated = 0;
      if (!santri_id) {
        const [allSantri] = await connection.query("SELECT id FROM santri WHERE (status IS NULL OR TRIM(status) = '' OR LOWER(TRIM(status)) = 'aktif') AND COALESCE(is_anak_yatim, 0) = 0 ORDER BY id ASC");
        for (const s of allSantri) {
          totalGenerated += await ensureAutoTagihanForSantri(s.id, connection);
        }
      } else {
        totalGenerated += await ensureAutoTagihanForSantri(santri_id, connection);
      }
      await connection.commit();
      return sendSuccess(res, `Auto-Generate Tagihan selesai (${totalGenerated} tagihan baru diterbitkan)`, {
        total_generated: totalGenerated,
        total_skipped: 0
      });
    }

    // 1. Ambil Detail Pos & Tarif Pembayaran
    const [kompRows] = await connection.query('SELECT * FROM keuangan_komponen_biaya WHERE id = ? LIMIT 1', [activeKompId]);
    if (!kompRows || kompRows.length === 0) {
      await connection.rollback();
      return sendError(res, 'Pos & Tarif Pembayaran tidak ditemukan', 404);
    }
    const komp = kompRows[0];
    const nominal = parseFloat(komp.nominal_default || 0);

    // 2. Bangun daftar periode bulan yang akan di-generate
    const NAMA_BULAN = [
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

    const siklus = await getSiklusSppData();
    const padTempo = String(siklus.tgl_jatuh_tempo_spp || 10).padStart(2, '0');

    const daftarPeriode = [];
    const bMulai = Math.min(12, Math.max(1, parseInt(bulan_mulai) || 7));
    const tMulai = parseInt(tahun_mulai) || 2026;
    const bSelesai = Math.min(12, Math.max(1, parseInt(bulan_selesai) || 6));
    const tSelesai = parseInt(tahun_selesai) || 2027;

    if (mode_generasi === 'sekali_bayar') {
      const cleanLabel = String(periode_label || '').trim() || `TA ${tMulai}/${tMulai + 1}`;
      const jtFinal =
        jatuh_tempo_custom && String(jatuh_tempo_custom).trim()
          ? String(jatuh_tempo_custom).trim().slice(0, 10)
          : null;
      daftarPeriode.push({
        periode_bulan: cleanLabel,
        jatuh_tempo: jtFinal,
        prefix: `SKB${String(tMulai).slice(-2)}${String(bMulai).padStart(2, '0')}`
      });
    } else if (mode_generasi === 'single') {
      const namaBln = NAMA_BULAN[bMulai];
      daftarPeriode.push({
        periode_bulan: `${namaBln} ${tMulai}`,
        jatuh_tempo: `${tMulai}-${String(bMulai).padStart(2, '0')}-${padTempo}`,
        prefix: `${String(tMulai).slice(-2)}${String(bMulai).padStart(2, '0')}`
      });
    } else {
      // Looping dari (tMulai, bMulai) s/d (tSelesai, bSelesai) maksimal 36 bulan
      let curY = tMulai;
      let curM = bMulai;
      let safety = 0;
      while ((curY < tSelesai || (curY === tSelesai && curM <= bSelesai)) && safety < 36) {
        const namaBln = NAMA_BULAN[curM];
        daftarPeriode.push({
          periode_bulan: `${namaBln} ${curY}`,
          jatuh_tempo: `${curY}-${String(curM).padStart(2, '0')}-${padTempo}`,
          prefix: `${String(curY).slice(-2)}${String(curM).padStart(2, '0')}`
        });
        curM++;
        if (curM > 12) {
          curM = 1;
          curY++;
        }
        safety++;
      }
    }

    if (daftarPeriode.length === 0) {
      await connection.rollback();
      return sendError(res, 'Rentang bulan tidak valid (Bulan/Tahun mulai harus sebelum atau sama dengan Bulan/Tahun selesai)', 400);
    }

    // 3. Ambil daftar santri target sesuai filter kamar/kelas
    let santriQuery = `
      SELECT s.id, s.nama_santri, s.nama_sekolah, s.tingkat_sekolah, sk.jenjang, a.nama_asrama, k.nama_kamar
      FROM santri s
      LEFT JOIN asrama a ON s.asrama_id = a.id
      LEFT JOIN kamar_kobong k ON s.kamar_id = k.id
      LEFT JOIN sekolah sk ON s.sekolah_id = sk.id
      WHERE (s.status IS NULL OR TRIM(s.status) = '' OR LOWER(TRIM(s.status)) = 'aktif')
    `;
    const queryParams = [];

    if (santri_id) {
      santriQuery += ' AND s.id = ?';
      queryParams.push(santri_id);
    } else if (filter_kamar && String(filter_kamar).startsWith('SANTRI:')) {
      const sId = String(filter_kamar).replace('SANTRI:', '');
      santriQuery += ' AND s.id = ?';
      queryParams.push(sId);
    } else {
      // Generate massal otomatis melewati santri berstatus Anak Yatim
      santriQuery += ' AND COALESCE(s.is_anak_yatim, 0) = 0';
      if (filter_kamar && filter_kamar.trim() !== '') {
        santriQuery += ' AND (a.nama_asrama = ? OR k.nama_kamar = ?)';
        queryParams.push(filter_kamar.trim(), filter_kamar.trim());
      }
    }

    if (filter_sekolah && filter_sekolah !== 'Semua' && String(filter_sekolah).trim() !== '') {
      const isNum = !isNaN(Number(filter_sekolah)) && String(filter_sekolah).trim() !== '';
      if (isNum) {
        santriQuery += ' AND s.sekolah_id = ?';
        queryParams.push(Number(filter_sekolah));
      } else if (String(filter_sekolah).trim().toLowerCase() === 'kuliah') {
        santriQuery += ` AND (UPPER(COALESCE(sk.jenjang, "")) = 'KULIAH' OR LOWER(COALESCE(s.nama_sekolah, "")) LIKE '%kuliah%' OR LOWER(COALESCE(s.nama_sekolah, "")) LIKE '%perguruan tinggi%' OR LOWER(COALESCE(s.nama_sekolah, "")) LIKE '%mahasiswa%' OR LOWER(COALESCE(s.tingkat_sekolah, "")) LIKE '%kuliah%')`;
      } else {
        santriQuery += ' AND (UPPER(COALESCE(sk.jenjang, "")) = UPPER(?) OR UPPER(COALESCE(s.nama_sekolah, "")) LIKE UPPER(?) OR UPPER(COALESCE(sk.nama_sekolah, "")) LIKE UPPER(?))';
        queryParams.push(filter_sekolah, `%${filter_sekolah}%`, `%${filter_sekolah}%`);
      }
    }

    santriQuery += ' ORDER BY s.id ASC';
    const [targetSantri] = await connection.query(santriQuery, queryParams);

    if (!targetSantri || targetSantri.length === 0) {
      await connection.rollback();
      return sendError(res, 'Tidak ada santri aktif yang sesuai dengan filter tersebut', 404);
    }

    // 4. Loop setiap santri & setiap periode bulan -> lewati yang sudah ada (anti duplikat)
    let totalGenerated = 0;
    let totalSkipped = 0;

    for (const s of targetSantri) {
      const [existingRows] = await connection.query(
        'SELECT id, komponen_id, judul_tagihan, periode_bulan FROM keuangan_tagihan WHERE santri_id = ?',
        [s.id]
      );

      for (let i = 0; i < daftarPeriode.length; i++) {
        const p = daftarPeriode[i];

        const isDuplicate = (existingRows || []).some(
          (r) =>
            (String(r.komponen_id) === String(komp.id) ||
              String(r.judul_tagihan || '').toLowerCase() === String(komp.nama_komponen || '').toLowerCase()) &&
            String(r.periode_bulan || '').toLowerCase() === p.periode_bulan.toLowerCase()
        );

        if (isDuplicate) {
          totalSkipped++;
          continue;
        }

        const randSuffix = String(s.id).padStart(2, '0') + String(i + 1).padStart(2, '0');
        const invCode = `INV-${p.prefix}${randSuffix}`;

        const targetNominal = nominal;
        const targetJudul = komp.nama_komponen;

        await connection.query(
          `INSERT INTO keuangan_tagihan
           (kode_tagihan, santri_id, komponen_id, judul_tagihan, kategori, periode_bulan, total_tagihan, sudah_dibayar, sisa_tagihan, status, jatuh_tempo)
           VALUES (?, ?, ?, ?, ?, ?, ?, 0.00, ?, 'Belum Dibayar', ?)`,
          [
            invCode,
            s.id,
            komp.id,
            targetJudul,
            komp.kategori || 'Bulanan',
            p.periode_bulan,
            targetNominal,
            targetNominal,
            p.jatuh_tempo
          ]
        );
        totalGenerated++;
      }
    }

    await connection.commit();
    return sendSuccess(
      res,
      `Berhasil menerbitkan ${totalGenerated} tagihan baru untuk ${targetSantri.length} santri (${totalSkipped} duplikat dilewati).`,
      {
        total_generated: totalGenerated,
        total_skipped: totalSkipped,
        total_santri: targetSantri.length,
        periode_count: daftarPeriode.length
      }
    );
  } catch (err) {
    await connection.rollback();
    return sendError(res, `Gagal generate auto tagihan: ${err.message}`, 500);
  } finally {
    connection.release();
  }
};

/**
 * Admin Kasir: Proses Pembayaran Langsung (Cash langsung Sah; Transfer default Pending sampai dikonfirmasi)
 */
export const bayarTagihanLangsungAdmin = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const {
      santri_id,
      items,
      metode_pembayaran,
      channel_pembayaran,
      status_pembayaran,
      rekening_tujuan_id = null
    } = req.body;
    if (!santri_id || !Array.isArray(items) || items.length === 0) {
      return sendError(res, 'Pilih minimal satu tagihan yang akan dibayar', 400);
    }

    await ensureTransferManualTables();
    await connection.beginTransaction();

    const metode = normalizeMetodePembayaran(metode_pembayaran, channel_pembayaran);
    let channel = channel_pembayaran || (metode === 'Tunai' ? 'Cash / Tunai' : metode === 'Transfer' ? 'Transfer Bank (TF)' : metode);
    let rekeningIdFinal = null;
    let rekeningLabelFinal = null;

    if (metode === 'Transfer') {
      if (!rekening_tujuan_id) {
        await connection.rollback();
        return sendError(res, 'Untuk pembayaran Transfer Bank, wajib memilih Bank & Rekening tujuan terlebih dahulu.', 400);
      }
      const [rekRows] = await connection.query(
        'SELECT id, nama_bank, nomor_rekening, atas_nama FROM keuangan_rekening_transfer WHERE id = ? LIMIT 1',
        [rekening_tujuan_id]
      );
      if (!rekRows || rekRows.length === 0) {
        await connection.rollback();
        return sendError(res, 'Rekening bank tujuan tidak ditemukan.', 404);
      }
      const rek = rekRows[0];
      rekeningIdFinal = rek.id;
      rekeningLabelFinal = `${rek.nama_bank} - ${rek.nomor_rekening} (a.n. ${rek.atas_nama})`;
      channel = `${channel} • ${rek.nama_bank} (${rek.nomor_rekening})`;
    }

    // Jika status eksplisit Pending, atau metode Transfer tanpa verifikasi eksplisit 'Berhasil', catat sebagai Pending (belum masuk kas)
    const isPending =
      String(status_pembayaran || '').toLowerCase() === 'pending' ||
      (metode === 'Transfer' && String(status_pembayaran || '').toLowerCase() !== 'berhasil');
    const finalTrxStatus = isPending ? 'Pending' : 'Berhasil';

    let totalBayar = 0;
    const validItems = [];

    for (const it of items) {
      const [rows] = await connection.query(
        'SELECT * FROM keuangan_tagihan WHERE id = ? AND santri_id = ? FOR UPDATE',
        [it.tagihan_id, santri_id]
      );
      if (!rows || rows.length === 0) continue;
      const tgh = rows[0];
      const sisaLama = parseFloat(tgh.sisa_tagihan || 0);
      if (sisaLama <= 0) continue;

      let nomBayar = parseFloat(it.nominal || sisaLama);
      if (isNaN(nomBayar) || nomBayar <= 0) continue;
      if (nomBayar > sisaLama) nomBayar = sisaLama;

      // Hanya potong tagihan jika transaksi benar-benar SAH / Berhasil (Cash atau Transfer terkonfirmasi)
      if (!isPending) {
        const sudahBaru = parseFloat(tgh.sudah_dibayar || 0) + nomBayar;
        const sisaBaru = Math.max(0, parseFloat(tgh.total_tagihan || 0) - sudahBaru);
        const statusBaru = sisaBaru <= 0 ? 'Lunas' : 'Cicilan';

        await connection.query(
          `UPDATE keuangan_tagihan
           SET sudah_dibayar = ?, sisa_tagihan = ?, status = ?
           WHERE id = ?`,
          [sudahBaru, sisaBaru, statusBaru, tgh.id]
        );
      }

      totalBayar += nomBayar;
      validItems.push({
        tagihan_id: tgh.id,
        judul_tagihan: tgh.judul_tagihan,
        nominal_alokasi: nomBayar
      });
    }

    if (validItems.length === 0 || totalBayar <= 0) {
      await connection.rollback();
      return sendError(res, 'Tidak ada nominal pembayaran valid untuk diproses', 400);
    }

    await ensureKeuanganIndexes();
    const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const rand4 = Math.floor(1000 + Math.random() * 9000);
    const nomorTrx = `TRX-${datePart}-${rand4}`;
    const kuitansiNo = isPending
      ? null
      : `KWT/${new Date().getFullYear()}/${String(new Date().getMonth() + 1).padStart(2, '0')}/${rand4}`;
    const statusDana = isPending
      ? 'Menunggu Pembayaran'
      : resolveStatusDanaForSuccess(metode, channel, null);

    const [trxRes] = await connection.query(
      `INSERT INTO keuangan_transaksi_pembayaran
       (nomor_transaksi, santri_id, metode_pembayaran, channel_pembayaran, rekening_tujuan_id, rekening_tujuan_label, total_bayar, nominal_pokok, nominal_fee_gateway, status_pembayaran, status_dana, tanggal_bayar, kuitansi_nomor, keterangan)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ${isPending ? 'NULL' : 'NOW()'}, ?, ?)`,
      [
        nomorTrx,
        santri_id,
        metode,
        channel,
        rekeningIdFinal,
        rekeningLabelFinal,
        totalBayar,
        totalBayar,
        finalTrxStatus,
        statusDana,
        kuitansiNo,
        `${isPending ? 'Menunggu Transfer' : 'Pembayaran'} ${validItems.length} tagihan (${validItems.map(v => v.judul_tagihan).join(', ')})`
      ]
    );

    for (const v of validItems) {
      await connection.query(
        `INSERT INTO keuangan_transaksi_detail (transaksi_id, tagihan_id, nominal_alokasi)
         VALUES (?, ?, ?)`,
        [trxRes.insertId, v.tagihan_id, v.nominal_alokasi]
      );
    }

    await connection.commit();
    return sendSuccess(
      res,
      isPending
        ? `Transfer Rp ${totalBayar.toLocaleString('id-ID')} dicatat sebagai Pending (belum masuk kas sebelum dikonfirmasi).`
        : `Pembayaran sejumlah Rp ${totalBayar.toLocaleString('id-ID')} berhasil disimpan!`,
      {
        transaksi_id: trxRes.insertId,
        nomor_transaksi: nomorTrx,
        kuitansi_nomor: kuitansiNo,
        status_pembayaran: finalTrxStatus,
        status_dana: statusDana,
        metode_pembayaran: metode,
        channel_pembayaran: channel,
        rekening_tujuan_id: rekeningIdFinal,
        rekening_tujuan_label: rekeningLabelFinal,
        total_bayar: totalBayar,
        nominal_pokok: totalBayar
      }
    );
  } catch (err) {
    await connection.rollback();
    return sendError(res, `Gagal memproses pembayaran: ${err.message}`, 500);
  } finally {
    connection.release();
  }
};

/**
 * Webhook Callback Resmi BNI Direct API / BNI e-Collection
 * Dipanggil secara otomatis oleh server BNI saat pembayaran VA berhasil dilakukan
 */
export const webhookBniHandler = async (req, res) => {
  const payload = req.body || {};
  console.log('[BNI WEBHOOK RECEIVED]', JSON.stringify(payload));

  // Ambil identifier transaksi & VA dari berbagai kemungkinan format payload BNI
  const virtualAccount = payload.virtual_account || payload.virtualAccount || payload.va_number || payload.data?.virtual_account;
  const trxId = payload.trx_id || payload.trxId || payload.nomor_transaksi || payload.data?.trx_id;
  const paymentAmount = payload.payment_amount || payload.trx_amount || payload.amount || payload.data?.trx_amount;

  if (!virtualAccount && !trxId) {
    console.warn('[BNI WEBHOOK] Payload tidak memiliki virtual_account atau trx_id');
    return res.status(400).json({
      status: '999',
      message: 'Invalid payload: missing virtual_account or trx_id'
    });
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    // Cari transaksi berdasarkan VA Number atau Nomor Transaksi
    const [trxRows] = await connection.query(`
      SELECT * FROM keuangan_transaksi_pembayaran 
      WHERE (va_number IS NOT NULL AND va_number = ?) 
         OR (nomor_transaksi IS NOT NULL AND nomor_transaksi = ?) 
      ORDER BY id DESC LIMIT 1 FOR UPDATE
    `, [virtualAccount || '', trxId || '']);

    if (!trxRows || trxRows.length === 0) {
      await connection.rollback();
      console.warn('[BNI WEBHOOK] Transaksi tidak ditemukan untuk VA:', virtualAccount, 'Trx:', trxId);
      return res.status(404).json({
        status: '001',
        message: 'Transaction not found in pesantren database'
      });
    }

    const trx = trxRows[0];

    // Jika sudah pernah berhasil (idempoten), langsung balas 000 sukses
    if (trx.status_pembayaran === 'Berhasil') {
      await connection.rollback();
      return res.status(200).json({
        status: '000',
        message: 'Payment already verified previously'
      });
    }

    const kuitansiNomor = `KWT-BNI-${new Date().toISOString().slice(0,7).replace(/-/g,'')}-${String(trx.id).padStart(4, '0')}`;
    const tanggalBayar = new Date();

    // Ambil detail alokasi tagihan dan update status tagihan
    const [detailRows] = await connection.query(`
      SELECT * FROM keuangan_transaksi_detail WHERE transaksi_id = ?
    `, [trx.id]);

    for (const d of detailRows) {
      const [tghRows] = await connection.query(`
        SELECT id, total_tagihan, sudah_dibayar, sisa_tagihan 
        FROM keuangan_tagihan WHERE id = ? FOR UPDATE
      `, [d.tagihan_id]);

      if (tghRows && tghRows.length > 0) {
        const t = tghRows[0];
        const newSudah = parseFloat(t.sudah_dibayar) + parseFloat(d.nominal_alokasi);
        const newSisa = Math.max(0, parseFloat(t.total_tagihan) - newSudah);
        const newStatus = newSisa <= 0 ? 'Lunas' : 'Sebagian';

        await connection.query(`
          UPDATE keuangan_tagihan 
          SET sudah_dibayar = ?, sisa_tagihan = ?, status = ?, updated_at = NOW()
          WHERE id = ?
        `, [newSudah, newSisa, newStatus, t.id]);
      }
    }

    // Update status transaksi pembayaran jadi Berhasil
    await connection.query(`
      UPDATE keuangan_transaksi_pembayaran 
      SET status_pembayaran = 'Berhasil', 
          status_dana = 'Di Rekening Bank',
          tanggal_bayar = ?, 
          kuitansi_nomor = ?,
          keterangan = CONCAT(COALESCE(keterangan, ''), ' [BNI Direct Webhook Auto-Settled]'),
          updated_at = NOW()
      WHERE id = ?
    `, [tanggalBayar, kuitansiNomor, trx.id]);

    await connection.commit();
    console.log(`[BNI WEBHOOK SUCCESS] Transaksi ${trx.nomor_transaksi} (VA: ${trx.va_number}) sukses dilunasi!`);

    // Format respon resmi sesuai standar BNI Direct API
    return res.status(200).json({
      status: '000',
      message: 'Payment successfully processed'
    });
  } catch (err) {
    await connection.rollback();
    console.error('[BNI WEBHOOK ERROR]', err);
    return res.status(500).json({
      status: '999',
      message: `Internal error: ${err.message}`
    });
  } finally {
    connection.release();
  }
};

/**
 * Webhook Callback Resmi iPaymu (notifyUrl)
 * Otomatis melunasi tagihan saat iPaymu mendeteksi pembayaran berhasil
 */
export const webhookIpaymuHandler = async (req, res) => {
  // iPaymu bisa mengirim data lewat req.body (POST) atau req.query (GET)
  const data = Object.keys(req.body || {}).length > 0 ? req.body : req.query;
  console.log('[IPAYMU WEBHOOK RECEIVED]', JSON.stringify(data));

  const trxId = data.trx_id || data.id;
  const referenceId = data.reference_id || data.referenceId || data.trx_id;
  const vaNumber = data.va;
  const status = String(data.status || '').toLowerCase();
  const statusCode = String(data.status_code || '');

  // iPaymu status 'berhasil' atau status_code '1' menandakan pembayaran lunas
  const isPaid = status === 'berhasil' || status === 'paid' || statusCode === '1';

  if (!isPaid) {
    console.log(`[IPAYMU WEBHOOK] Status pembayaran ${referenceId} masih: ${status || statusCode}`);
    return res.status(200).send('OK');
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    // Cari transaksi berdasarkan Nomor Transaksi (referenceId) atau VA Number
    const [trxRows] = await connection.query(`
      SELECT * FROM keuangan_transaksi_pembayaran 
      WHERE (nomor_transaksi IS NOT NULL AND nomor_transaksi = ?) 
         OR (va_number IS NOT NULL AND va_number = ?)
      ORDER BY id DESC LIMIT 1 FOR UPDATE
    `, [referenceId || '', vaNumber || '']);

    if (!trxRows || trxRows.length === 0) {
      await connection.rollback();
      console.warn('[IPAYMU WEBHOOK] Transaksi tidak ditemukan untuk Ref:', referenceId, 'VA:', vaNumber);
      return res.status(200).send('Transaction Not Found');
    }

    const trx = trxRows[0];

    // Idempoten: Jika sudah berhasil sebelumnya, return OK
    if (trx.status_pembayaran === 'Berhasil') {
      await connection.rollback();
      return res.status(200).send('OK (Already Processed)');
    }

    const kuitansiNomor = `KWT-IPM-${new Date().toISOString().slice(0,7).replace(/-/g,'')}-${String(trx.id).padStart(4, '0')}`;
    const tanggalBayar = new Date();

    // Potong & lunasi tagihan terkait di tabel keuangan_tagihan
    const [detailRows] = await connection.query(`
      SELECT * FROM keuangan_transaksi_detail WHERE transaksi_id = ?
    `, [trx.id]);

    for (const d of detailRows) {
      const [tghRows] = await connection.query(`
        SELECT id, total_tagihan, sudah_dibayar, sisa_tagihan 
        FROM keuangan_tagihan WHERE id = ? FOR UPDATE
      `, [d.tagihan_id]);

      if (tghRows && tghRows.length > 0) {
        const t = tghRows[0];
        const newSudah = parseFloat(t.sudah_dibayar) + parseFloat(d.nominal_alokasi);
        const newSisa = Math.max(0, parseFloat(t.total_tagihan) - newSudah);
        const newStatus = newSisa <= 0 ? 'Lunas' : 'Sebagian';

        await connection.query(`
          UPDATE keuangan_tagihan 
          SET sudah_dibayar = ?, sisa_tagihan = ?, status = ?, updated_at = NOW()
          WHERE id = ?
        `, [newSudah, newSisa, newStatus, t.id]);
      }
    }

    // Update status transaksi pembayaran jadi Berhasil
    await connection.query(`
      UPDATE keuangan_transaksi_pembayaran 
      SET status_pembayaran = 'Berhasil', 
          status_dana = 'Di Rekening Bank',
          tanggal_bayar = ?, 
          kuitansi_nomor = ?,
          keterangan = CONCAT(COALESCE(keterangan, ''), ' [iPaymu Webhook Auto-Settled: Trx ID ', ?, ']'),
          updated_at = NOW()
      WHERE id = ?
    `, [tanggalBayar, kuitansiNomor, trxId || '', trx.id]);

    await connection.commit();
    console.log(`[IPAYMU WEBHOOK SUCCESS] Transaksi ${trx.nomor_transaksi} otomatis lunas terverifikasi!`);

    return res.status(200).send('OK');
  } catch (err) {
    await connection.rollback();
    console.error('[IPAYMU WEBHOOK ERROR]', err);
    return res.status(500).send(`Error: ${err.message}`);
  } finally {
    connection.release();
  }
};

/**
 * Webhook Callback Resmi Midtrans (HTTP Notification)
 * Menangani notifikasi status pembayaran settlement/capture secara real-time
 */
export const webhookMidtransHandler = async (req, res) => {
  const payload = req.body || {};
  console.log('[MIDTRANS NOTIFICATION RECEIVED]', JSON.stringify(payload));

  const orderId = payload.order_id;
  const transactionStatus = String(payload.transaction_status || '').toLowerCase();
  const fraudStatus = String(payload.fraud_status || '').toLowerCase();

  if (!orderId) {
    return res.status(400).json({ status: 'BAD_REQUEST', message: 'Missing order_id' });
  }

  // Tentukan apakah pembayaran sukses
  const isSettled = transactionStatus === 'settlement' || 
                    (transactionStatus === 'capture' && (fraudStatus === 'accept' || !fraudStatus));

  if (!isSettled) {
    console.log(`[MIDTRANS WEBHOOK] Status order ${orderId} adalah: ${transactionStatus} (Belum settlement)`);
    return res.status(200).json({ status: 'OK', message: `Order status is ${transactionStatus}` });
  }

  const connection = await pool.getConnection();
  try {
    // 1. Handle Top Up Saldo Tabungan via Midtrans
    if (orderId.startsWith('TOPUP-') || orderId.startsWith('TB-')) {
      await ensureTabunganTables();
      const parts = orderId.split('-');
      const targetSantriId = parseInt(parts[1]);
      const grossAmount = parseFloat(payload.gross_amount || 0);

      if (targetSantriId && grossAmount > 0) {
        await connection.beginTransaction();
        await connection.query('INSERT IGNORE INTO santri_tabungan (santri_id, saldo) VALUES (?, 0.00)', [targetSantriId]);
        const [tRows] = await connection.query('SELECT id, saldo FROM santri_tabungan WHERE santri_id = ? FOR UPDATE', [targetSantriId]);
        const saldoSebelum = parseFloat(tRows[0]?.saldo || 0);
        const saldoSesudah = saldoSebelum + grossAmount;

        // Idempoten
        const [existingLog] = await connection.query('SELECT id FROM santri_tabungan_transaksi WHERE kode_transaksi = ?', [orderId]);
        if (existingLog && existingLog.length > 0) {
          await connection.rollback();
          return res.status(200).json({ status: 'OK', message: 'Top up tabungan already settled' });
        }

        await connection.query(
          `INSERT INTO santri_tabungan_transaksi 
           (tabungan_id, santri_id, kode_transaksi, jenis_transaksi, nominal, saldo_sebelum, saldo_sesudah, metode_pembayaran, status_dana, keterangan, tanggal_transaksi, admin_nama)
           VALUES (?, ?, ?, 'masuk', ?, ?, ?, 'Midtrans', 'Mengendap di Midtrans', ?, CURDATE(), ?)`,
          [tRows[0].id, targetSantriId, orderId, grossAmount, saldoSebelum, saldoSesudah, 'Isi Saldo Tabungan via Midtrans Online', 'Midtrans Webhook']
        );
        await connection.query('UPDATE santri_tabungan SET saldo = ? WHERE id = ?', [saldoSesudah, tRows[0].id]);
        await connection.commit();
        console.log(`[MIDTRANS TOPUP SETTLED] Santri ID ${targetSantriId} bertambah saldo Rp ${grossAmount}`);
        return res.status(200).json({ status: 'OK', message: 'Top up successfully processed' });
      }
    }

    // 1b. Handle Donasi / Infak via Midtrans
    if (orderId.startsWith('INFAK-')) {
      await ensureInfakTables();
      await connection.beginTransaction();
      const [infRows] = await connection.query(
        'SELECT * FROM pesantren_infak_transaksi WHERE kode_transaksi = ? LIMIT 1 FOR UPDATE',
        [orderId]
      );
      if (infRows && infRows.length > 0) {
        const infTrx = infRows[0];
        if (infTrx.status !== 'Berhasil') {
          await connection.query(
            `UPDATE pesantren_infak_transaksi
             SET status = 'Berhasil',
                 status_dana = 'Mengendap di Midtrans',
                 tanggal_transaksi = NOW()
             WHERE id = ?`,
            [infTrx.id]
          );
        }
        await connection.commit();
        console.log(`[MIDTRANS INFAK SETTLED] Order ${orderId} sukses tercatat!`);
        return res.status(200).json({ status: 'OK', message: 'Infak payment settled' });
      }
      await connection.rollback();
    }

    // 2. Handle Pembayaran Tagihan Rutin Santri
    await connection.beginTransaction();

    const [trxRows] = await connection.query(`
      SELECT * FROM keuangan_transaksi_pembayaran 
      WHERE nomor_transaksi = ? OR ? LIKE CONCAT(nomor_transaksi, '%')
      ORDER BY id DESC LIMIT 1 FOR UPDATE
    `, [orderId, orderId]);

    if (!trxRows || trxRows.length === 0) {
      await connection.rollback();
      console.warn('[MIDTRANS WEBHOOK] Transaksi tidak ditemukan untuk Order ID:', orderId);
      return res.status(200).json({ status: 'OK', message: 'Order not found in DB' });
    }

    const trx = trxRows[0];

    // Cek idempoten
    if (trx.status_pembayaran === 'Berhasil') {
      await connection.rollback();
      return res.status(200).json({ status: 'OK', message: 'Already marked as Berhasil' });
    }

    const kuitansiNomor = `KWT-MID-${new Date().toISOString().slice(0,7).replace(/-/g,'')}-${String(trx.id).padStart(4, '0')}`;
    const tanggalBayar = new Date();

    // Lunasi tagihan di keuangan_tagihan
    const [detailRows] = await connection.query(`
      SELECT * FROM keuangan_transaksi_detail WHERE transaksi_id = ?
    `, [trx.id]);

    for (const d of detailRows) {
      const [tghRows] = await connection.query(`
        SELECT id, total_tagihan, sudah_dibayar, sisa_tagihan 
        FROM keuangan_tagihan WHERE id = ? FOR UPDATE
      `, [d.tagihan_id]);

      if (tghRows && tghRows.length > 0) {
        const t = tghRows[0];
        const newSudah = parseFloat(t.sudah_dibayar) + parseFloat(d.nominal_alokasi);
        const newSisa = Math.max(0, parseFloat(t.total_tagihan) - newSudah);
        const newStatus = newSisa <= 0 ? 'Lunas' : 'Sebagian';

        await connection.query(`
          UPDATE keuangan_tagihan 
          SET sudah_dibayar = ?, sisa_tagihan = ?, status = ?, updated_at = NOW()
          WHERE id = ?
        `, [newSudah, newSisa, newStatus, t.id]);
      }
    }

    // Update status transaksi pembayaran jadi Berhasil (Dana masuk ke kantong Mengendap di Midtrans sampai dicairkan ke Bank)
    await connection.query(`
      UPDATE keuangan_transaksi_pembayaran 
      SET status_pembayaran = 'Berhasil', 
          status_dana = 'Mengendap di Midtrans',
          tanggal_bayar = ?, 
          kuitansi_nomor = ?,
          keterangan = CONCAT(COALESCE(keterangan, ''), ' [Midtrans Auto-Settled: ', ?, ']'),
          updated_at = NOW()
      WHERE id = ?
    `, [tanggalBayar, kuitansiNomor, payload.payment_type || 'Payment', trx.id]);

    await connection.commit();
    console.log(`[MIDTRANS WEBHOOK SUCCESS] Transaksi ${orderId} otomatis lunas!`);

    return res.status(200).json({ status: 'OK', message: 'Payment successfully settled' });
  } catch (err) {
    await connection.rollback();
    console.error('[MIDTRANS WEBHOOK ERROR]', err);
    return res.status(500).json({ status: 'ERROR', message: err.message });
  } finally {
    connection.release();
  }
};

/**
 * Admin: Cek & Sinkronkan Status Transaksi Midtrans ke Database
 */
export const cekStatusMidtransAdmin = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const { nomor_transaksi, transaksi_id } = req.body;
    if (!nomor_transaksi && !transaksi_id) {
      return sendError(res, 'Nomor atau ID transaksi diperlukan', 400);
    }

    const [trxRows] = await connection.query(`
      SELECT * FROM keuangan_transaksi_pembayaran 
      WHERE ${transaksi_id ? 'id = ?' : 'nomor_transaksi = ?'} LIMIT 1
    `, [transaksi_id || nomor_transaksi]);

    if (!trxRows || trxRows.length === 0) {
      return sendError(res, 'Transaksi tidak ditemukan di database lokal', 404);
    }

    const trx = trxRows[0];
    const midRes = await checkMidtransTransactionStatus(trx.nomor_transaksi);

    if (!midRes.success) {
      return sendError(res, `Gagal cek status ke Midtrans: ${midRes.error}`, 400);
    }

    const midData = midRes.data;
    const trxStatus = String(midData.transaction_status || '').toLowerCase();
    const fraudStatus = String(midData.fraud_status || '').toLowerCase();

    const isSettled = trxStatus === 'settlement' || 
                      (trxStatus === 'capture' && (fraudStatus === 'accept' || !fraudStatus));

    if (isSettled && trx.status_pembayaran !== 'Berhasil') {
      await connection.beginTransaction();

      const kuitansiNomor = `KWT-MID-${new Date().toISOString().slice(0,7).replace(/-/g,'')}-${String(trx.id).padStart(4, '0')}`;
      const tanggalBayar = new Date();

      const [detailRows] = await connection.query(`
        SELECT * FROM keuangan_transaksi_detail WHERE transaksi_id = ?
      `, [trx.id]);

      for (const d of detailRows) {
        const [tghRows] = await connection.query(`
          SELECT id, total_tagihan, sudah_dibayar, sisa_tagihan 
          FROM keuangan_tagihan WHERE id = ? FOR UPDATE
        `, [d.tagihan_id]);

        if (tghRows && tghRows.length > 0) {
          const t = tghRows[0];
          const newSudah = parseFloat(t.sudah_dibayar) + parseFloat(d.nominal_alokasi);
          const newSisa = Math.max(0, parseFloat(t.total_tagihan) - newSudah);
          const newStatus = newSisa <= 0 ? 'Lunas' : 'Sebagian';

          await connection.query(`
            UPDATE keuangan_tagihan 
            SET sudah_dibayar = ?, sisa_tagihan = ?, status = ?, updated_at = NOW()
            WHERE id = ?
          `, [newSudah, newSisa, newStatus, t.id]);
        }
      }

      await connection.query(`
        UPDATE keuangan_transaksi_pembayaran 
        SET status_pembayaran = 'Berhasil', 
            status_dana = 'Mengendap di Midtrans',
            tanggal_bayar = ?, 
            kuitansi_nomor = ?,
            keterangan = CONCAT(COALESCE(keterangan, ''), ' [Manual Check Settled: ', ?, ']'),
            updated_at = NOW()
        WHERE id = ?
      `, [tanggalBayar, kuitansiNomor, midData.payment_type || 'Midtrans', trx.id]);

      await connection.commit();

      return sendSuccess(res, 'Status Midtrans terverifikasi: Pembayaran Berhasil & Tagihan Lunas!', {
        status: 'Berhasil',
        midtrans_status: trxStatus,
        kuitansi_nomor: kuitansiNomor,
        total_bayar: trx.total_bayar
      });
    } else if (['expire', 'cancel', 'deny'].includes(trxStatus)) {
      await connection.query(`
        UPDATE keuangan_transaksi_pembayaran 
        SET status_pembayaran = 'Batal', updated_at = NOW() 
        WHERE id = ?
      `, [trx.id]);

      return sendSuccess(res, `Status transaksi di Midtrans: ${trxStatus.toUpperCase()} (Telah dibatalkan/kadaluarsa)`, {
        status: 'Batal',
        midtrans_status: trxStatus
      });
    }

    return sendSuccess(res, `Status di Midtrans saat ini: ${trxStatus.toUpperCase()} (Menunggu pembayaran)`, {
      status: trx.status_pembayaran,
      midtrans_status: trxStatus,
      raw: midData
    });
  } catch (err) {
    await connection.rollback();
    return sendError(res, `Gagal memproses sinkronisasi Midtrans: ${err.message}`, 500);
  } finally {
    connection.release();
  }
};

/**
 * Endpoint Khusus Admin / Bendahara: Bersihkan Semua Transaksi Fake / Dummy / Tanpa Rincian
 */
export const bersihkanFakeDataKeuangan = async (req, res) => {
  try {
    let deletedCount = 0;

    // 1. Hapus transaksi pembayaran fake/orphan yang tidak memiliki santri valid
    const [del1] = await pool.query(`
      DELETE FROM keuangan_transaksi_pembayaran 
      WHERE santri_id IS NULL 
         OR santri_id NOT IN (SELECT id FROM santri)
         OR nomor_transaksi LIKE '%DUMMY%' 
         OR nomor_transaksi LIKE '%TEST%'
    `);
    deletedCount += (del1.affectedRows || 0);

    // 2. Hapus transaksi yang tidak memiliki detail rincian tagihan sama sekali
    const [del2] = await pool.query(`
      DELETE p FROM keuangan_transaksi_pembayaran p
      LEFT JOIN keuangan_transaksi_detail d ON p.id = d.transaksi_id
      WHERE d.id IS NULL
    `);
    deletedCount += (del2.affectedRows || 0);

    // 3. Reset tagihan yang sudah_dibayar jika tidak ada transaksi yang mencatatnya
    const [upd] = await pool.query(`
      UPDATE keuangan_tagihan t
      SET sudah_dibayar = 0, sisa_tagihan = total_tagihan, status = 'Belum Dibayar'
      WHERE t.sudah_dibayar > 0
        AND t.id NOT IN (
          SELECT d.tagihan_id 
          FROM keuangan_transaksi_detail d
          JOIN keuangan_transaksi_pembayaran p ON d.transaksi_id = p.id
          WHERE p.status_pembayaran = 'Berhasil'
        )
    `);

    return sendSuccess(res, `Pembersihan berhasil. ${deletedCount} transaksi fake tanpa rincian dihapus, ${upd.affectedRows || 0} tagihan disinkronkan.`, {
      deleted_transactions: deletedCount,
      reset_tagihan: upd.affectedRows || 0
    });
  } catch (err) {
    return sendError(res, `Gagal membersihkan data fake: ${err.message}`, 500);
  }
};

/**
 * Pencarian Cepat Santri Kasir (Ultra Ringan, Tanpa Base64 Foto Berat)
 * Mengurangi ukuran payload dari 21 MB menjadi ~35 KB (600x lebih cepat)
 */
export const getSantriKasirSearch = async (req, res) => {
  try {
    const { q = '', limit = 200 } = req.query;
    let querySql = `
      SELECT 
        s.id, 
        s.nis, 
        s.nisn, 
        s.nama_santri, 
        s.nama_wali, 
        s.no_wa_wali, 
        COALESCE(s.nama_kelas, kl.nama_kelas, s.tingkat_sekolah, '-') as nama_kelas,
        COALESCE(s.tingkat_sekolah, kl.nama_kelas, s.nama_kelas, '-') as tingkat_sekolah, 
        COALESCE(sk.nama_sekolah, s.nama_sekolah, 'SMP Nurul Wafa') as nama_sekolah, 
        COALESCE(sk.jenjang, 'SMP') as sekolah_jenjang,
        a.nama_asrama, 
        k.nama_kamar,
        CASE 
          WHEN s.foto IS NOT NULL AND s.foto LIKE 'http%' THEN s.foto
          WHEN s.foto IS NOT NULL AND s.foto LIKE '/uploads%' THEN s.foto
          WHEN s.foto IS NOT NULL AND LENGTH(s.foto) < 255 THEN CONCAT('/uploads/santri/', s.foto)
          ELSE NULL 
        END as foto_url
      FROM santri s
      LEFT JOIN asrama a ON s.asrama_id = a.id
      LEFT JOIN kamar_kobong k ON s.kamar_id = k.id
      LEFT JOIN sekolah sk ON s.sekolah_id = sk.id
      LEFT JOIN kelas kl ON s.kelas_id = kl.id
      WHERE (s.status IS NULL OR TRIM(s.status) = '' OR LOWER(TRIM(s.status)) = 'aktif')
    `;
    const params = [];

    if (q && String(q).trim() !== '') {
      const term = `%${String(q).trim()}%`;
      querySql += `
        AND (
          s.nama_santri LIKE ? OR 
          s.nis LIKE ? OR 
          s.nisn LIKE ? OR 
          s.nama_wali LIKE ? OR 
          s.nama_kelas LIKE ? OR 
          a.nama_asrama LIKE ? OR 
          k.nama_kamar LIKE ?
        )
      `;
      params.push(term, term, term, term, term, term, term);
    }

    querySql += ` ORDER BY s.nama_santri ASC LIMIT ?`;
    params.push(q ? parseInt(limit) : 1000);

    const [rows] = await pool.query(querySql, params);

    return sendSuccess(res, 'Data santri kasir berhasil dimuat', rows || []);
  } catch (err) {
    return sendError(res, `Gagal mencari santri kasir: ${err.message}`, 500);
  }
};

/**
 * GET /api/keuangan/buku-kas (dan /api/keuangan/admin/buku-kas)
 * Mengambil posisi 3 Kantong Saldo, Daftar Transaksi Midtrans yang Mengendap (Unsettled),
 * dan Riwayat Buku Kas (Pengeluaran, Pemasukan Lain, Setor Tunai, Tarik Tunai, Pencairan Midtrans)
 */
export const getBukuKasAndKantong = async (req, res) => {
  try {
    await ensureKeuanganIndexes();
    const {
      tanggal_dari = '',
      tanggal_sampai = '',
      jenis_transaksi = '',
      kantong = '',
      limit = 500
    } = req.query;

    const whereClauses = ['1=1'];
    const whereParams = [];

    const fromClean = String(tanggal_dari || '').trim();
    const toClean = String(tanggal_sampai || '').trim();
    if (fromClean && toClean) {
      const [startDate, endDate] = fromClean <= toClean ? [fromClean, toClean] : [toClean, fromClean];
      whereClauses.push(`DATE(b.tanggal) BETWEEN ? AND ?`);
      whereParams.push(startDate, endDate);
    } else if (fromClean) {
      whereClauses.push(`DATE(b.tanggal) >= ?`);
      whereParams.push(fromClean);
    } else if (toClean) {
      whereClauses.push(`DATE(b.tanggal) <= ?`);
      whereParams.push(toClean);
    }

    const jenisClean = String(jenis_transaksi || '').trim();
    if (jenisClean && jenisClean.toLowerCase() !== 'semua') {
      whereClauses.push(`b.jenis_transaksi = ?`);
      whereParams.push(jenisClean);
    }

    const kantongClean = String(kantong || '').trim();
    if (kantongClean && kantongClean.toLowerCase() !== 'semua') {
      whereClauses.push(`(b.kantong_sumber = ? OR b.kantong_tujuan = ?)`);
      whereParams.push(kantongClean, kantongClean);
    }

    const limitNum = Math.min(Math.max(parseInt(limit, 10) || 1000, 10), 5000);

    await ensureTabunganTables();
    await ensureInfakTables();

    const [
      kantongSummary,
      [unsettledMidtransRows],
      [settledMidtransRows],
      [bukuKasRows],
      [pembayaranKantongRows],
      [tabunganKantongRows],
      [infakKantongRows]
    ] = await Promise.all([
      getRingkasanKantongKas(),
      pool.query(`
        SELECT 
          p.id,
          p.nomor_transaksi,
          p.kuitansi_nomor,
          p.santri_id,
          p.metode_pembayaran,
          p.channel_pembayaran,
          p.total_bayar,
          COALESCE(NULLIF(p.nominal_pokok, 0), p.total_bayar) as nominal_pokok,
          COALESCE(p.nominal_fee_gateway, 0) as nominal_fee_gateway,
          p.status_pembayaran,
          p.status_dana,
          p.tanggal_bayar,
          p.created_at,
          COALESCE(s.nama_santri, p.keterangan, 'Santri NWF') as nama_santri,
          COALESCE(s.nis, '-') as nis,
          COALESCE(NULLIF(TRIM(s.nama_kelas), ''), '') as nama_kelas,
          COALESCE(NULLIF(TRIM(s.nama_sekolah), ''), '') as nama_sekolah,
          (
            SELECT GROUP_CONCAT(CONCAT(t.judul_tagihan, ' (Rp ', FORMAT(d.nominal_alokasi, 0, 'id_ID'), ')') SEPARATOR ', ')
            FROM keuangan_transaksi_detail d
            JOIN keuangan_tagihan t ON d.tagihan_id = t.id
            WHERE d.transaksi_id = p.id
          ) as rincian_item
        FROM keuangan_transaksi_pembayaran p
        LEFT JOIN santri s ON p.santri_id = s.id
        WHERE p.status_pembayaran = 'Berhasil'
          AND COALESCE(p.status_dana, '') = 'Mengendap di Midtrans'
        ORDER BY p.tanggal_bayar ASC, p.id ASC
        LIMIT 500
      `),
      pool.query(`
        SELECT 
          p.id,
          p.nomor_transaksi,
          p.kuitansi_nomor,
          p.santri_id,
          p.metode_pembayaran,
          p.channel_pembayaran,
          p.total_bayar,
          COALESCE(NULLIF(p.nominal_pokok, 0), p.total_bayar) as nominal_pokok,
          COALESCE(p.nominal_fee_gateway, 0) as nominal_fee_gateway,
          p.status_dana,
          p.tanggal_bayar,
          p.tanggal_cair_bank,
          COALESCE(s.nama_santri, p.keterangan, 'Santri NWF') as nama_santri,
          COALESCE(s.nis, '-') as nis
        FROM keuangan_transaksi_pembayaran p
        LEFT JOIN santri s ON p.santri_id = s.id
        WHERE p.status_pembayaran = 'Berhasil'
          AND COALESCE(p.status_dana, '') = 'Di Rekening Bank'
          AND (p.snap_token IS NOT NULL OR p.metode_pembayaran IN ('QRIS', 'Virtual Account') OR LOWER(COALESCE(p.channel_pembayaran, '')) LIKE '%midtrans%')
        ORDER BY COALESCE(p.tanggal_cair_bank, p.tanggal_bayar) DESC, p.id DESC
        LIMIT 100
      `),
      pool.query(`
        SELECT
          b.*,
          rb.nama_bank as rek_nama_bank,
          rb.nomor_rekening as rek_nomor_rekening
        FROM keuangan_buku_kas b
        LEFT JOIN keuangan_rekening_transfer rb ON b.rekening_bank_id = rb.id
        WHERE ${whereClauses.join(' AND ')}
        ORDER BY b.tanggal DESC, b.id DESC
        LIMIT ?
      `, [...whereParams, limitNum]),
      pool.query(`
        SELECT 
          p.id,
          p.nomor_transaksi,
          p.kuitansi_nomor,
          p.santri_id,
          p.metode_pembayaran,
          p.channel_pembayaran,
          p.rekening_tujuan_id,
          p.rekening_tujuan_label,
          rb.nama_bank as rek_nama_bank,
          rb.nomor_rekening as rek_nomor_rekening,
          p.snap_token,
          p.total_bayar,
          COALESCE(NULLIF(p.nominal_pokok, 0), p.total_bayar) as nominal_pokok,
          COALESCE(p.nominal_fee_gateway, 0) as nominal_fee_gateway,
          p.status_dana,
          p.tanggal_bayar,
          p.keterangan as catatan_pembayaran,
          COALESCE(s.nama_santri, p.keterangan, 'Santri NWF') as nama_santri,
          COALESCE(s.nis, '-') as nis,
          (
            SELECT GROUP_CONCAT(
              CONCAT(
                t.judul_tagihan,
                IF(t.periode_bulan IS NOT NULL AND t.periode_bulan != '', CONCAT(' - ', t.periode_bulan), ''),
                ' (Rp ', FORMAT(d.nominal_alokasi, 0, 'id_ID'), ')'
              ) SEPARATOR ', '
            )
            FROM keuangan_transaksi_detail d
            JOIN keuangan_tagihan t ON d.tagihan_id = t.id
            WHERE d.transaksi_id = p.id
          ) as rincian_item,
          (
            SELECT GROUP_CONCAT(
              CONCAT(
                d.id, '|',
                d.tagihan_id, '|',
                t.judul_tagihan,
                IF(t.periode_bulan IS NOT NULL AND t.periode_bulan != '', CONCAT(' - ', t.periode_bulan), ''),
                '|',
                ROUND(d.nominal_alokasi)
              ) SEPARATOR ';;'
            )
            FROM keuangan_transaksi_detail d
            JOIN keuangan_tagihan t ON d.tagihan_id = t.id
            WHERE d.transaksi_id = p.id
          ) as detail_items_raw
        FROM keuangan_transaksi_pembayaran p
        LEFT JOIN santri s ON p.santri_id = s.id
        LEFT JOIN keuangan_rekening_transfer rb ON p.rekening_tujuan_id = rb.id
        WHERE p.status_pembayaran = 'Berhasil'
        ORDER BY p.tanggal_bayar DESC, p.id DESC
        LIMIT ?
      `, [limitNum]),
      pool.query(`
        SELECT
          tr.id,
          tr.santri_id,
          tr.kode_transaksi,
          tr.jenis_transaksi,
          tr.nominal,
          tr.metode_pembayaran,
          tr.status_dana,
          tr.tanggal_cair_bank,
          tr.keterangan,
          tr.tanggal_transaksi,
          tr.admin_nama,
          tr.created_at,
          COALESCE(s.nama_santri, 'Santri NWF') as nama_santri,
          COALESCE(s.nis, '-') as nis,
          COALESCE(NULLIF(TRIM(s.nama_kelas), ''), '') as nama_kelas,
          COALESCE(NULLIF(TRIM(s.nama_sekolah), ''), '') as nama_sekolah
        FROM santri_tabungan_transaksi tr
        LEFT JOIN santri s ON tr.santri_id = s.id
        ORDER BY tr.tanggal_transaksi DESC, tr.id DESC
        LIMIT ?
      `, [limitNum]),
      pool.query(`
        SELECT
          inf.id,
          inf.kode_transaksi,
          inf.santri_id,
          inf.nama_santri,
          inf.nama_donatur,
          inf.is_anonim,
          inf.program_id,
          inf.nama_program,
          inf.nominal,
          inf.metode_pembayaran,
          inf.doa_pesan,
          inf.status,
          inf.status_dana,
          inf.tanggal_cair_bank,
          inf.snap_token,
          inf.tanggal_transaksi
        FROM pesantren_infak_transaksi inf
        WHERE inf.status = 'Berhasil'
        ORDER BY inf.tanggal_transaksi DESC, inf.id DESC
        LIMIT ?
      `, [limitNum])
    ]);

    const mappedManualBukuKas = (bukuKasRows || []).map((b) => ({
      ...b,
      rekening_bank_id: b.rekening_bank_id ? Number(b.rekening_bank_id) : null,
      rekening_bank_label: b.rek_nama_bank
        ? `${b.rek_nama_bank} - ${b.rek_nomor_rekening}`
        : (b.rekening_bank_label || null),
      nominal: Number(b.nominal || 0),
      biaya_admin: Number(b.biaya_admin || 0),
      is_pembayaran_santri: false
    }));

    const mappedPembayaranKantong = (pembayaranKantongRows || []).map((r) => {
      const isMidtrans =
        Boolean(r.snap_token) ||
        ['QRIS', 'Virtual Account'].includes(r.metode_pembayaran) ||
        String(r.channel_pembayaran || '').toLowerCase().includes('midtrans') ||
        r.status_dana === 'Mengendap di Midtrans';
      const isTransferBank =
        !isMidtrans &&
        (r.status_dana === 'Di Rekening Bank' || r.metode_pembayaran === 'Transfer');

      const kantongTujuan = isMidtrans
        ? 'Midtrans'
        : isTransferBank
          ? 'Rekening Bank'
          : 'Kas Tunai';

      const jenisLabel = isMidtrans
        ? r.status_dana === 'Di Rekening Bank'
          ? 'Pembayaran Midtrans (Sudah Cair)'
          : 'Pembayaran Midtrans (Mengendap)'
        : isTransferBank
          ? 'Kas Masuk Tagihan (Transfer)'
          : 'Kas Masuk Tagihan (Tunai)';

      const rincianText = r.rincian_item || r.catatan_pembayaran || 'Pembayaran Tagihan';
      const parsedDetailItems = String(r.detail_items_raw || '')
        .split(';;')
        .filter(Boolean)
        .map((raw) => {
          const [detailId, tagihanId, label, nom] = raw.split('|');
          return {
            detail_id: Number(detailId) || 0,
            tagihan_id: Number(tagihanId) || 0,
            label: label || 'Tagihan',
            nominal: Number(nom) || 0
          };
        });

      return {
        id: `trx-${r.id}`,
        transaksi_pembayaran_id: r.id,
        santri_id: r.santri_id,
        nama_santri: r.nama_santri,
        kode_mutasi: r.kuitansi_nomor || r.nomor_transaksi || `TRX-${r.id}`,
        tanggal: r.tanggal_bayar,
        jenis_transaksi: jenisLabel,
        kategori: 'Pembayaran Santri',
        kantong_sumber: isMidtrans ? 'Midtrans' : null,
        kantong_tujuan: kantongTujuan,
        rekening_bank_id: isTransferBank && r.rekening_tujuan_id ? Number(r.rekening_tujuan_id) : null,
        rekening_bank_label: isTransferBank
          ? (r.rek_nama_bank
            ? `${r.rek_nama_bank} - ${r.rek_nomor_rekening}`
            : (r.rekening_tujuan_label ? String(r.rekening_tujuan_label).split(' (')[0] : null))
          : null,
        nominal: Number(r.nominal_pokok || r.total_bayar || 0),
        biaya_admin: 0,
        keterangan: `${r.nama_santri} — ${rincianText}`,
        penanggung_jawab: 'Kasir',
        is_pembayaran_santri: true,
        status_dana: r.status_dana,
        metode_pembayaran: r.metode_pembayaran,
        detail_items: parsedDetailItems
      };
    });

    const mappedTabunganKantong = (tabunganKantongRows || []).map((r) => {
      const isMasuk = r.jenis_transaksi === 'masuk';
      const isMidtrans =
        isMasuk &&
        (String(r.kode_transaksi || '').startsWith('TOPUP-') ||
          String(r.metode_pembayaran || '').toLowerCase().includes('midtrans') ||
          r.status_dana === 'Mengendap di Midtrans');
      const isTransfer =
        !isMidtrans &&
        (r.status_dana === 'Di Rekening Bank' ||
          String(r.metode_pembayaran || '').toLowerCase().includes('transfer') ||
          String(r.metode_pembayaran || '').toLowerCase().includes('bank'));

      if (isMasuk) {
        const kantongTujuan = isMidtrans
          ? 'Midtrans'
          : isTransfer
            ? 'Rekening Bank'
            : 'Kas Tunai';
        const jenisLabel = isMidtrans
          ? r.status_dana === 'Di Rekening Bank'
            ? 'Tabungan Midtrans (Sudah Cair)'
            : 'Tabungan Midtrans (Mengendap)'
          : isTransfer
            ? 'Setor Tabungan (Transfer)'
            : 'Setor Tabungan (Tunai)';
        return {
          id: `tab-in-${r.id}`,
          tabungan_transaksi_id: r.id,
          santri_id: r.santri_id,
          nama_santri: r.nama_santri,
          kode_mutasi: r.kode_transaksi || `TB-IN-${r.id}`,
          tanggal: r.created_at || r.tanggal_transaksi,
          jenis_transaksi: jenisLabel,
          kategori: 'Tabungan Santri (Titipan)',
          kantong_sumber: isMidtrans ? 'Midtrans' : null,
          kantong_tujuan: kantongTujuan,
          nominal: Number(r.nominal || 0),
          biaya_admin: 0,
          keterangan: `${r.nama_santri} — Tabungan Masuk: ${r.keterangan || 'Setor Tabungan'}`,
          penanggung_jawab: r.admin_nama || 'Bendahara',
          is_pembayaran_santri: true,
          is_tabungan_santri: true,
          status_dana: r.status_dana,
          metode_pembayaran: r.metode_pembayaran || 'Tunai'
        };
      }

      const kantongSumber = isTransfer ? 'Rekening Bank' : 'Kas Tunai';
      return {
        id: `tab-out-${r.id}`,
        tabungan_transaksi_id: r.id,
        santri_id: r.santri_id,
        nama_santri: r.nama_santri,
        kode_mutasi: r.kode_transaksi || `TB-OUT-${r.id}`,
        tanggal: r.created_at || r.tanggal_transaksi,
        jenis_transaksi: 'Tarik Tabungan Santri',
        kategori: 'Penarikan Tabungan Santri',
        kantong_sumber: kantongSumber,
        kantong_tujuan: null,
        nominal: Number(r.nominal || 0),
        biaya_admin: 0,
        keterangan: `${r.nama_santri} — Ambil Tabungan: ${r.keterangan || 'Penarikan Tabungan'}`,
        penanggung_jawab: r.admin_nama || 'Bendahara',
        is_pembayaran_santri: false,
        is_tabungan_santri: true,
        is_tarik_tabungan: true,
        status_dana: r.status_dana,
        metode_pembayaran: r.metode_pembayaran || 'Tunai'
      };
    });

    const mappedInfakKantong = (infakKantongRows || []).map((r) => {
      const isMidtrans =
        Boolean(r.snap_token) ||
        ['QRIS', 'Virtual Account'].includes(r.metode_pembayaran) ||
        String(r.kode_transaksi || '').startsWith('INFAK-') ||
        r.status_dana === 'Mengendap di Midtrans';
      const isTransfer =
        !isMidtrans &&
        (r.status_dana === 'Di Rekening Bank' ||
          String(r.metode_pembayaran || '').toLowerCase().includes('transfer') ||
          String(r.metode_pembayaran || '').toLowerCase().includes('bank'));

      const kantongTujuan = isMidtrans
        ? 'Midtrans'
        : isTransfer
          ? 'Rekening Bank'
          : 'Kas Tunai';
      const jenisLabel = isMidtrans
        ? r.status_dana === 'Di Rekening Bank'
          ? 'Infak Midtrans (Sudah Cair)'
          : 'Infak Midtrans (Mengendap)'
        : isTransfer
          ? 'Kas Masuk Infak (Transfer)'
          : 'Kas Masuk Infak (Tunai)';
      const donaturLabel = r.is_anonim ? 'Hamba Allah (Anonim)' : r.nama_donatur || 'Donatur';

      return {
        id: `inf-${r.id}`,
        infak_transaksi_id: r.id,
        santri_id: r.santri_id,
        nama_santri: donaturLabel,
        kode_mutasi: r.kode_transaksi || `INF-${r.id}`,
        tanggal: r.tanggal_transaksi,
        jenis_transaksi: jenisLabel,
        kategori: 'Donasi & Infak',
        kantong_sumber: isMidtrans ? 'Midtrans' : null,
        kantong_tujuan: kantongTujuan,
        nominal: Number(r.nominal || 0),
        biaya_admin: 0,
        keterangan: `${donaturLabel} — Infak: ${r.nama_program || 'Infak Pesantren'}${r.doa_pesan ? ` (${r.doa_pesan})` : ''}`,
        penanggung_jawab: 'Bendahara',
        is_pembayaran_santri: true,
        is_infak_donasi: true,
        status_dana: r.status_dana,
        metode_pembayaran: r.metode_pembayaran || 'Tunai'
      };
    });

    // Gabungkan juga transaksi Tabungan & Infak yang masih Mengendap di Midtrans ke daftar antrean pencairan
    const unsettledTabunganMidtrans = (tabunganKantongRows || [])
      .filter((r) => r.jenis_transaksi === 'masuk' && r.status_dana === 'Mengendap di Midtrans')
      .map((r) => ({
        id: `tab-${r.id}`,
        nomor_transaksi: r.kode_transaksi,
        kuitansi_nomor: r.kode_transaksi,
        santri_id: r.santri_id,
        metode_pembayaran: r.metode_pembayaran || 'Midtrans',
        channel_pembayaran: 'Midtrans Top-Up Tabungan',
        total_bayar: Number(r.nominal || 0),
        nominal_pokok: Number(r.nominal || 0),
        nominal_fee_gateway: 0,
        status_pembayaran: 'Berhasil',
        status_dana: r.status_dana,
        tanggal_bayar: r.created_at || r.tanggal_transaksi,
        created_at: r.created_at || r.tanggal_transaksi,
        nama_santri: r.nama_santri,
        nis: r.nis || '-',
        nama_kelas: r.nama_kelas || '',
        nama_sekolah: r.nama_sekolah || '',
        rincian_item: `Top-Up Tabungan (${r.keterangan || 'Simpanan Santri'})`
      }));

    const unsettledInfakMidtrans = (infakKantongRows || [])
      .filter((r) => r.status_dana === 'Mengendap di Midtrans')
      .map((r) => ({
        id: `inf-${r.id}`,
        nomor_transaksi: r.kode_transaksi,
        kuitansi_nomor: r.kode_transaksi,
        santri_id: r.santri_id,
        metode_pembayaran: r.metode_pembayaran || 'QRIS',
        channel_pembayaran: 'Midtrans Infak',
        total_bayar: Number(r.nominal || 0),
        nominal_pokok: Number(r.nominal || 0),
        nominal_fee_gateway: 0,
        status_pembayaran: 'Berhasil',
        status_dana: r.status_dana,
        tanggal_bayar: r.tanggal_transaksi,
        created_at: r.tanggal_transaksi,
        nama_santri: r.is_anonim ? 'Hamba Allah (Anonim)' : r.nama_donatur || 'Donatur',
        nis: '-',
        nama_kelas: '',
        nama_sekolah: '',
        rincian_item: `Infak: ${r.nama_program || 'Infak Pesantren'}`
      }));

    const combinedBukuKas = [
      ...mappedManualBukuKas,
      ...mappedPembayaranKantong,
      ...mappedTabunganKantong,
      ...mappedInfakKantong
    ].sort(
      (a, b) => new Date(b.tanggal || 0).getTime() - new Date(a.tanggal || 0).getTime()
    );

    const allUnsettledMidtrans = [
      ...(unsettledMidtransRows || []).map((r) => ({
        ...r,
        nominal_pokok: Number(r.nominal_pokok || r.total_bayar || 0),
        nominal_fee_gateway: Number(r.nominal_fee_gateway || 0),
        total_bayar: Number(r.total_bayar || 0)
      })),
      ...unsettledTabunganMidtrans,
      ...unsettledInfakMidtrans
    ];

    return sendSuccess(res, 'Data kantong saldo & buku kas berhasil dimuat', {
      kantong: kantongSummary,
      rekeningBankList: kantongSummary.rekening_bank_list || [],
      unsettledMidtrans: allUnsettledMidtrans,
      settledMidtrans: (settledMidtransRows || []).map((r) => ({
        ...r,
        nominal_pokok: Number(r.nominal_pokok || r.total_bayar || 0),
        nominal_fee_gateway: Number(r.nominal_fee_gateway || 0),
        total_bayar: Number(r.total_bayar || 0)
      })),
      bukuKas: combinedBukuKas
    });
  } catch (err) {
    return sendError(res, `Gagal memuat buku kas & kantong saldo: ${err.message}`, 500);
  }
};

/**
 * Helper: Resolve metadata rekening bank (nama_bank - nomor_rekening) dari keuangan_rekening_transfer
 */
const resolveRekeningBankMeta = async (connOrPool, rekeningBankId) => {
  const parsedId = parseInt(rekeningBankId, 10);
  if (!parsedId || parsedId <= 0) return { id: null, label: null };
  try {
    const [rows] = await connOrPool.query(
      'SELECT id, nama_bank, nomor_rekening FROM keuangan_rekening_transfer WHERE id = ? LIMIT 1',
      [parsedId]
    );
    if (rows && rows.length > 0) {
      return {
        id: Number(rows[0].id),
        label: `${rows[0].nama_bank} - ${rows[0].nomor_rekening}`
      };
    }
  } catch (_) {}
  return { id: null, label: null };
};

/**
 * POST /api/keuangan/buku-kas (dan /api/keuangan/admin/buku-kas)
 * Mencatat transaksi Buku Kas baru:
 * - Pengeluaran (dari Kas Tunai atau Rekening Bank)
 * - Pemasukan Lain (ke Kas Tunai atau Rekening Bank)
 * - Setor Tunai ke Bank (dari Kas Tunai -> ke Rekening Bank)
 * - Tarik Tunai dari Bank (dari Rekening Bank -> ke Kas Tunai)
 */
export const createBukuKasEntry = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    if (req.user && !canAccessKeuangan(req.user)) {
      return sendError(res, 'Akses Ditolak: Fitur keuangan khusus untuk Admin Keuangan / Bendahara.', 403);
    }

    await ensureKeuanganIndexes();

    const {
      jenis_transaksi = 'Pengeluaran',
      kategori = 'Operasional',
      kantong_sumber = '',
      kantong_tujuan = '',
      rekening_bank_id = null,
      nominal = 0,
      biaya_admin = 0,
      keterangan = '',
      tanggal = '',
      penanggung_jawab = ''
    } = req.body;

    const nominalNum = Math.round(parseFloat(nominal) || 0);
    const biayaAdminNum = Math.max(0, Math.round(parseFloat(biaya_admin) || 0));

    if (nominalNum <= 0) {
      return sendError(res, 'Nominal transaksi harus lebih dari Rp 0', 400);
    }

    if (!String(keterangan || '').trim()) {
      return sendError(res, 'Keterangan / uraian transaksi wajib diisi', 400);
    }

    let finalSumber = null;
    let finalTujuan = null;
    let finalKategori = String(kategori || 'Operasional').trim();

    if (jenis_transaksi === 'Pengeluaran') {
      finalSumber = kantong_sumber === 'Rekening Bank' ? 'Rekening Bank' : 'Kas Tunai';
      finalTujuan = null;
    } else if (jenis_transaksi === 'Pemasukan Lain') {
      finalSumber = null;
      finalTujuan = kantong_tujuan === 'Rekening Bank' ? 'Rekening Bank' : 'Kas Tunai';
      if (!kategori || kategori === 'Operasional') finalKategori = 'Pemasukan Lainnya';
    } else if (jenis_transaksi === 'Setor Tunai ke Bank') {
      finalSumber = 'Kas Tunai';
      finalTujuan = 'Rekening Bank';
      finalKategori = 'Setoran Bank';
    } else if (jenis_transaksi === 'Tarik Tunai dari Bank') {
      finalSumber = 'Rekening Bank';
      finalTujuan = 'Kas Tunai';
      finalKategori = 'Tarik Tunai Bank';
    } else {
      return sendError(res, `Jenis transaksi "${jenis_transaksi}" tidak valid`, 400);
    }

    // Validasi Saldo Kantong: Tidak boleh mengeluarkan / menarik melebihi saldo yang tersedia (tidak boleh minus)
    if (finalSumber === 'Kas Tunai' || finalSumber === 'Rekening Bank') {
      const currentKantong = await getRingkasanKantongKas();
      const saldoTersedia =
        finalSumber === 'Rekening Bank'
          ? Number(currentKantong.saldo_rekening_bank || 0)
          : Number(currentKantong.saldo_kas_tunai || 0);
      const totalDibutuhkan = nominalNum + biayaAdminNum;

      if (totalDibutuhkan > saldoTersedia) {
        return sendError(
          res,
          `Saldo ${finalSumber} tidak mencukupi! Saldo tersedia: Rp ${saldoTersedia.toLocaleString('id-ID')}, sedangkan nominal pengeluaran: Rp ${totalDibutuhkan.toLocaleString('id-ID')}. Saldo tidak boleh minus.`,
          400
        );
      }
    }

    const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const rand4 = Math.floor(1000 + Math.random() * 9000);
    const prefix =
      jenis_transaksi === 'Pengeluaran'
        ? 'OUT'
        : jenis_transaksi === 'Pemasukan Lain'
          ? 'IN'
          : jenis_transaksi === 'Setor Tunai ke Bank'
            ? 'STR'
            : 'TRK';
    const kodeMutasi = `${prefix}-${datePart}-${rand4}`;

    const tglVal = tanggal && String(tanggal).trim()
      ? (String(tanggal).trim().length === 10 ? `${String(tanggal).trim()} ${new Date().toTimeString().slice(0, 8)}` : String(tanggal).trim())
      : new Date();

    const pjNama = String(penanggung_jawab || req.user?.nama || req.user?.username || 'Bendahara').trim();

    const usesBankPocket = finalSumber === 'Rekening Bank' || finalTujuan === 'Rekening Bank';
    const rekMeta = usesBankPocket
      ? await resolveRekeningBankMeta(connection, rekening_bank_id)
      : { id: null, label: null };

    await connection.beginTransaction();

    const [insRes] = await connection.query(`
      INSERT INTO keuangan_buku_kas
      (kode_mutasi, tanggal, jenis_transaksi, kategori, kantong_sumber, kantong_tujuan, rekening_bank_id, rekening_bank_label, nominal, biaya_admin, keterangan, penanggung_jawab)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      kodeMutasi,
      tglVal,
      jenis_transaksi,
      finalKategori,
      finalSumber,
      finalTujuan,
      rekMeta.id,
      rekMeta.label,
      nominalNum,
      biayaAdminNum,
      String(keterangan).trim(),
      pjNama
    ]);

    await connection.commit();

    const kantongSummary = await getRingkasanKantongKas();

    return sendSuccess(res, `${jenis_transaksi} sebesar Rp ${nominalNum.toLocaleString('id-ID')} berhasil dicatat ke Buku Kas!`, {
      id: insRes.insertId,
      kode_mutasi: kodeMutasi,
      kantong: kantongSummary
    });
  } catch (err) {
    await connection.rollback();
    return sendError(res, `Gagal mencatat buku kas: ${err.message}`, 500);
  } finally {
    connection.release();
  }
};

/**
 * POST /api/keuangan/cairkan-midtrans (dan /api/keuangan/admin/cairkan-midtrans)
 * Mencairkan (Settlement / Payout) saldo mengendap di Midtrans ke Rekening Bank Pesantren
 */
export const cairkanSaldoMidtransKeBank = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    if (req.user && !canAccessKeuangan(req.user)) {
      return sendError(res, 'Akses Ditolak: Fitur keuangan khusus untuk Admin Keuangan / Bendahara.', 403);
    }

    await ensureKeuanganIndexes();
    await ensureTabunganTables();
    await ensureInfakTables();

    const {
      transaksi_ids = [],
      cairkan_semua = false,
      biaya_admin = 0,
      keterangan = '',
      tanggal = '',
      penanggung_jawab = ''
    } = req.body;

    await connection.beginTransaction();

    let targetRows = [];
    let targetTabRows = [];
    let targetInfRows = [];

    if (cairkan_semua || !Array.isArray(transaksi_ids) || transaksi_ids.length === 0) {
      const [[rows], [tabRows], [infRows]] = await Promise.all([
        connection.query(`
          SELECT id, nomor_transaksi, total_bayar, COALESCE(NULLIF(nominal_pokok, 0), total_bayar) as nominal_pokok_efektif
          FROM keuangan_transaksi_pembayaran
          WHERE status_pembayaran = 'Berhasil'
            AND COALESCE(status_dana, '') = 'Mengendap di Midtrans'
          FOR UPDATE
        `),
        connection.query(`
          SELECT id, kode_transaksi, nominal as nominal_pokok_efektif
          FROM santri_tabungan_transaksi
          WHERE jenis_transaksi = 'masuk'
            AND COALESCE(status_dana, '') = 'Mengendap di Midtrans'
          FOR UPDATE
        `),
        connection.query(`
          SELECT id, kode_transaksi, nominal as nominal_pokok_efektif
          FROM pesantren_infak_transaksi
          WHERE status = 'Berhasil'
            AND COALESCE(status_dana, '') = 'Mengendap di Midtrans'
          FOR UPDATE
        `)
      ]);
      targetRows = rows || [];
      targetTabRows = tabRows || [];
      targetInfRows = infRows || [];
    } else {
      const cleanTrxIds = [];
      const cleanTabIds = [];
      const cleanInfIds = [];

      for (const rawId of transaksi_ids) {
        const s = String(rawId || '');
        if (s.startsWith('tab-')) {
          const n = parseInt(s.replace('tab-', ''), 10);
          if (!isNaN(n) && n > 0) cleanTabIds.push(n);
        } else if (s.startsWith('inf-')) {
          const n = parseInt(s.replace('inf-', ''), 10);
          if (!isNaN(n) && n > 0) cleanInfIds.push(n);
        } else {
          const n = parseInt(s, 10);
          if (!isNaN(n) && n > 0) cleanTrxIds.push(n);
        }
      }

      if (cleanTrxIds.length === 0 && cleanTabIds.length === 0 && cleanInfIds.length === 0) {
        await connection.rollback();
        return sendError(res, 'Pilih minimal satu transaksi Midtrans yang akan dicairkan', 400);
      }

      if (cleanTrxIds.length > 0) {
        const placeholders = cleanTrxIds.map(() => '?').join(',');
        const [rows] = await connection.query(`
          SELECT id, nomor_transaksi, total_bayar, COALESCE(NULLIF(nominal_pokok, 0), total_bayar) as nominal_pokok_efektif
          FROM keuangan_transaksi_pembayaran
          WHERE id IN (${placeholders})
            AND status_pembayaran = 'Berhasil'
            AND COALESCE(status_dana, '') = 'Mengendap di Midtrans'
          FOR UPDATE
        `, cleanTrxIds);
        targetRows = rows || [];
      }

      if (cleanTabIds.length > 0) {
        const phTab = cleanTabIds.map(() => '?').join(',');
        const [rows] = await connection.query(`
          SELECT id, kode_transaksi, nominal as nominal_pokok_efektif
          FROM santri_tabungan_transaksi
          WHERE id IN (${phTab})
            AND jenis_transaksi = 'masuk'
            AND COALESCE(status_dana, '') = 'Mengendap di Midtrans'
          FOR UPDATE
        `, cleanTabIds);
        targetTabRows = rows || [];
      }

      if (cleanInfIds.length > 0) {
        const phInf = cleanInfIds.map(() => '?').join(',');
        const [rows] = await connection.query(`
          SELECT id, kode_transaksi, nominal as nominal_pokok_efektif
          FROM pesantren_infak_transaksi
          WHERE id IN (${phInf})
            AND status = 'Berhasil'
            AND COALESCE(status_dana, '') = 'Mengendap di Midtrans'
          FOR UPDATE
        `, cleanInfIds);
        targetInfRows = rows || [];
      }
    }

    const totalTrxCount = targetRows.length + targetTabRows.length + targetInfRows.length;
    if (totalTrxCount === 0) {
      await connection.rollback();
      return sendError(res, 'Tidak ada saldo transaksi Midtrans yang sedang mengendap untuk dicairkan', 400);
    }

    const sumArr = (arr) => (arr || []).reduce(
      (sum, r) => sum + Math.round(parseFloat(r.nominal_pokok_efektif || r.total_bayar || 0)),
      0
    );
    const totalPokokCair = sumArr(targetRows) + sumArr(targetTabRows) + sumArr(targetInfRows);
    const biayaAdminNum = Math.max(0, Math.round(parseFloat(biaya_admin) || 0));
    const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const rand4 = Math.floor(1000 + Math.random() * 9000);
    const kodeMutasi = `MID-BANK-${datePart}-${rand4}`;

    const tglVal = tanggal && String(tanggal).trim()
      ? (String(tanggal).trim().length === 10 ? `${String(tanggal).trim()} ${new Date().toTimeString().slice(0, 8)}` : String(tanggal).trim())
      : new Date();

    const pjNama = String(penanggung_jawab || req.user?.nama || req.user?.username || 'Bendahara').trim();
    const ketFinal = String(keterangan || '').trim() ||
      `Pencairan (Settlement/Payout) ${totalTrxCount} transaksi Midtrans ke Rekening Bank Pesantren`;

    // 1. Catat ke keuangan_buku_kas
    const [bukuRes] = await connection.query(`
      INSERT INTO keuangan_buku_kas
      (kode_mutasi, tanggal, jenis_transaksi, kategori, kantong_sumber, kantong_tujuan, nominal, biaya_admin, keterangan, penanggung_jawab, jumlah_trx_dicairkan)
      VALUES (?, ?, 'Pencairan Midtrans ke Bank', 'Pencairan Midtrans', 'Midtrans', 'Rekening Bank', ?, ?, ?, ?, ?)
    `, [
      kodeMutasi,
      tglVal,
      totalPokokCair,
      biayaAdminNum,
      ketFinal,
      pjNama,
      totalTrxCount
    ]);

    const bukuKasId = bukuRes.insertId;

    // 2. Pindahkan status_dana transaksi Midtrans menjadi 'Di Rekening Bank'
    if (targetRows.length > 0) {
      const idsToUpdate = targetRows.map((r) => r.id);
      const idPlaceholders = idsToUpdate.map(() => '?').join(',');
      await connection.query(`
        UPDATE keuangan_transaksi_pembayaran
        SET status_dana = 'Di Rekening Bank',
            tanggal_cair_bank = ?,
            buku_kas_pencairan_id = ?,
            updated_at = NOW()
        WHERE id IN (${idPlaceholders})
      `, [tglVal, bukuKasId, ...idsToUpdate]);
    }

    if (targetTabRows.length > 0) {
      const idsTab = targetTabRows.map((r) => r.id);
      const phTab = idsTab.map(() => '?').join(',');
      await connection.query(`
        UPDATE santri_tabungan_transaksi
        SET status_dana = 'Di Rekening Bank',
            tanggal_cair_bank = ?,
            buku_kas_pencairan_id = ?
        WHERE id IN (${phTab})
      `, [tglVal, bukuKasId, ...idsTab]);
    }

    if (targetInfRows.length > 0) {
      const idsInf = targetInfRows.map((r) => r.id);
      const phInf = idsInf.map(() => '?').join(',');
      await connection.query(`
        UPDATE pesantren_infak_transaksi
        SET status_dana = 'Di Rekening Bank',
            tanggal_cair_bank = ?,
            buku_kas_pencairan_id = ?
        WHERE id IN (${phInf})
      `, [tglVal, bukuKasId, ...idsInf]);
    }

    await connection.commit();

    const kantongSummary = await getRingkasanKantongKas();

    return sendSuccess(
      res,
      `Berhasil mencairkan ${totalTrxCount} transaksi Midtrans senilai Rp ${totalPokokCair.toLocaleString('id-ID')} ke Rekening Bank Pesantren!`,
      {
        buku_kas_id: bukuKasId,
        kode_mutasi: kodeMutasi,
        jumlah_trx_dicairkan: totalTrxCount,
        total_dicairkan: totalPokokCair,
        biaya_admin: biayaAdminNum,
        kantong: kantongSummary
      }
    );
  } catch (err) {
    await connection.rollback();
    return sendError(res, `Gagal mencairkan saldo Midtrans: ${err.message}`, 500);
  } finally {
    connection.release();
  }
};

/**
 * DELETE /api/keuangan/buku-kas/:id (dan /api/keuangan/admin/buku-kas/:id)
 * Menghapus catatan Buku Kas (dan jika itu Pencairan Midtrans, otomatis mengembalikan transaksi ke Mengendap di Midtrans)
 */
export const deleteBukuKasEntry = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    if (req.user && !canAccessKeuangan(req.user)) {
      return sendError(res, 'Akses Ditolak: Fitur keuangan khusus untuk Admin Keuangan / Bendahara.', 403);
    }

    const { id } = req.params;
    await connection.beginTransaction();

    const [rows] = await connection.query('SELECT * FROM keuangan_buku_kas WHERE id = ? FOR UPDATE', [id]);
    if (!rows || rows.length === 0) {
      await connection.rollback();
      return sendError(res, 'Catatan buku kas tidak ditemukan', 404);
    }

    const entry = rows[0];

    // Jika yang dihapus adalah Pencairan Midtrans ke Bank, kembalikan status_dana transaksi terkait ke 'Mengendap di Midtrans'
    if (entry.jenis_transaksi === 'Pencairan Midtrans ke Bank') {
      await connection.query(`
        UPDATE keuangan_transaksi_pembayaran
        SET status_dana = 'Mengendap di Midtrans',
            tanggal_cair_bank = NULL,
            buku_kas_pencairan_id = NULL,
            updated_at = NOW()
        WHERE buku_kas_pencairan_id = ?
      `, [entry.id]);

      try {
        await connection.query(`
          UPDATE santri_tabungan_transaksi
          SET status_dana = 'Mengendap di Midtrans',
              tanggal_cair_bank = NULL,
              buku_kas_pencairan_id = NULL
          WHERE buku_kas_pencairan_id = ?
        `, [entry.id]);
      } catch (_) {}

      try {
        await connection.query(`
          UPDATE pesantren_infak_transaksi
          SET status_dana = 'Mengendap di Midtrans',
              tanggal_cair_bank = NULL,
              buku_kas_pencairan_id = NULL
          WHERE buku_kas_pencairan_id = ?
        `, [entry.id]);
      } catch (_) {}
    }

    await connection.query('DELETE FROM keuangan_buku_kas WHERE id = ?', [entry.id]);
    await connection.commit();

    const kantongSummary = await getRingkasanKantongKas();

    return sendSuccess(res, 'Catatan buku kas berhasil dihapus dan posisi saldo telah diperbarui.', {
      deleted_id: entry.id,
      kantong: kantongSummary
    });
  } catch (err) {
    await connection.rollback();
    return sendError(res, `Gagal menghapus catatan buku kas: ${err.message}`, 500);
  } finally {
    connection.release();
  }
};

/**
 * PUT /api/keuangan/buku-kas/:id (dan /api/keuangan/admin/buku-kas/:id)
 * Mengedit catatan Buku Kas (Pengeluaran, Pemasukan Lain, Setor Tunai, Tarik Tunai, atau Pencairan Midtrans)
 */
export const updateBukuKasEntry = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    if (req.user && !canAccessKeuangan(req.user)) {
      return sendError(res, 'Akses Ditolak: Fitur keuangan khusus untuk Admin Keuangan / Bendahara.', 403);
    }

    const { id } = req.params;
    const {
      jenis_transaksi,
      kategori = 'Operasional',
      kantong_sumber = null,
      kantong_tujuan = null,
      rekening_bank_id = null,
      nominal,
      biaya_admin = 0,
      keterangan,
      tanggal,
      penanggung_jawab
    } = req.body;

    const nominalNum = Math.round(parseFloat(nominal) || 0);
    const biayaAdminNum = Math.max(0, Math.round(parseFloat(biaya_admin) || 0));

    if (nominalNum <= 0) {
      return sendError(res, 'Nominal harus lebih besar dari Rp 0', 400);
    }
    if (!keterangan || !String(keterangan).trim()) {
      return sendError(res, 'Keterangan / keperluan wajib diisi', 400);
    }

    await connection.beginTransaction();

    const [rows] = await connection.query('SELECT * FROM keuangan_buku_kas WHERE id = ? FOR UPDATE', [id]);
    if (!rows || rows.length === 0) {
      await connection.rollback();
      return sendError(res, 'Catatan buku kas tidak ditemukan', 404);
    }

    const existing = rows[0];
    const finalJenis = jenis_transaksi || existing.jenis_transaksi;

    let finalSumber = existing.kantong_sumber;
    let finalTujuan = existing.kantong_tujuan;
    let finalKategori = String(kategori || existing.kategori || 'Operasional').trim();

    if (finalJenis === 'Pengeluaran') {
      finalSumber = kantong_sumber === 'Rekening Bank' ? 'Rekening Bank' : 'Kas Tunai';
      finalTujuan = null;
    } else if (finalJenis === 'Pemasukan Lain') {
      finalSumber = null;
      finalTujuan = kantong_tujuan === 'Rekening Bank' ? 'Rekening Bank' : 'Kas Tunai';
    } else if (finalJenis === 'Setor Tunai ke Bank') {
      finalSumber = 'Kas Tunai';
      finalTujuan = 'Rekening Bank';
      finalKategori = 'Setoran Bank';
    } else if (finalJenis === 'Tarik Tunai dari Bank') {
      finalSumber = 'Rekening Bank';
      finalTujuan = 'Kas Tunai';
      finalKategori = 'Tarik Tunai Bank';
    } else if (finalJenis === 'Pencairan Midtrans ke Bank') {
      finalSumber = 'Midtrans';
      finalTujuan = 'Rekening Bank';
      finalKategori = 'Pencairan Midtrans';
    }

    const tglVal = tanggal && String(tanggal).trim()
      ? (String(tanggal).trim().length === 10 ? `${String(tanggal).trim()} ${new Date().toTimeString().slice(0, 8)}` : String(tanggal).trim())
      : existing.tanggal;

    const pjNama = String(penanggung_jawab || existing.penanggung_jawab || req.user?.nama || 'Bendahara').trim();

    if (finalSumber === 'Kas Tunai' || finalSumber === 'Rekening Bank') {
      const currentKantong = await getRingkasanKantongKas();
      let saldoTersedia =
        finalSumber === 'Rekening Bank'
          ? Number(currentKantong.saldo_rekening_bank || 0)
          : Number(currentKantong.saldo_kas_tunai || 0);

      // Kembalikan dulu saldo dari transaksi lama sebelum dihitung ulang
      const oldTotalOut = Number(existing.nominal || 0) + Number(existing.biaya_admin || 0);
      if (existing.kantong_sumber === finalSumber) {
        saldoTersedia += oldTotalOut;
      }
      if (existing.kantong_tujuan === finalSumber && existing.jenis_transaksi !== 'Pengeluaran') {
        saldoTersedia -= Number(existing.nominal || 0);
      }

      const totalDibutuhkan = nominalNum + biayaAdminNum;
      if (totalDibutuhkan > saldoTersedia) {
        await connection.rollback();
        return sendError(
          res,
          `Saldo ${finalSumber} tidak mencukupi! Saldo tersedia: Rp ${Math.max(0, saldoTersedia).toLocaleString('id-ID')}, sedangkan nominal pengeluaran: Rp ${totalDibutuhkan.toLocaleString('id-ID')}. Saldo tidak boleh minus.`,
          400
        );
      }
    }

    const usesBankPocket = finalSumber === 'Rekening Bank' || finalTujuan === 'Rekening Bank';
    const rekMeta = usesBankPocket
      ? await resolveRekeningBankMeta(connection, rekening_bank_id)
      : { id: null, label: null };

    await connection.query(`
      UPDATE keuangan_buku_kas
      SET tanggal = ?,
          jenis_transaksi = ?,
          kategori = ?,
          kantong_sumber = ?,
          kantong_tujuan = ?,
          rekening_bank_id = ?,
          rekening_bank_label = ?,
          nominal = ?,
          biaya_admin = ?,
          keterangan = ?,
          penanggung_jawab = ?
      WHERE id = ?
    `, [
      tglVal,
      finalJenis,
      finalKategori,
      finalSumber,
      finalTujuan,
      rekMeta.id,
      rekMeta.label,
      nominalNum,
      biayaAdminNum,
      String(keterangan).trim(),
      pjNama,
      id
    ]);

    await connection.commit();

    const kantongSummary = await getRingkasanKantongKas();

    return sendSuccess(res, 'Catatan buku kas berhasil diperbarui!', {
      id: Number(id),
      kantong: kantongSummary
    });
  } catch (err) {
    await connection.rollback();
    return sendError(res, `Gagal memperbarui buku kas: ${err.message}`, 500);
  } finally {
    connection.release();
  }
};

/**
 * DELETE /api/keuangan/transaksi-tunai/:id
 * Membatalkan (rollback) pembayaran tagihan Cash/Tunai dari Buku Kas:
 * - Mengembalikan sisa_tagihan & status di keuangan_tagihan menjadi Belum Dibayar / Cicilan
 * - Menghapus transaksi dari keuangan_transaksi_pembayaran agar Saldo Kas Tunai kembali akurat
 */
export const batalTransaksiTunaiBukuKas = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    if (req.user && !canAccessKeuangan(req.user)) {
      return sendError(res, 'Akses Ditolak: Fitur khusus Bendahara / Admin Keuangan.', 403);
    }

    const trxId = parseInt(req.params.id, 10);
    if (!trxId) {
      return sendError(res, 'ID transaksi tidak valid', 400);
    }

    const rawPin = req.body?.pin ?? req.headers['x-delete-pin'];
    const mustVerifyPin =
      Boolean(req.body?.require_pin) ||
      req.body?.pin !== undefined ||
      req.headers['x-delete-pin'] !== undefined;

    if (mustVerifyPin) {
      if (!rawPin || !(await verifyPinHapus(rawPin))) {
        return sendError(res, 'PIN keamanan salah. Pembatalan transaksi ditolak.', 403);
      }
    }

    await connection.beginTransaction();

    const [trxRows] = await connection.query(
      'SELECT * FROM keuangan_transaksi_pembayaran WHERE id = ? FOR UPDATE',
      [trxId]
    );
    if (!trxRows || trxRows.length === 0) {
      await connection.rollback();
      return sendError(res, 'Transaksi pembayaran tidak ditemukan', 404);
    }

    const trx = trxRows[0];

    // Ambil seluruh item alokasi tagihan dan kembalikan tagihan ke posisi semula (hanya jika transaksi sudah sah Berhasil)
    const [detailRows] = await connection.query(
      'SELECT * FROM keuangan_transaksi_detail WHERE transaksi_id = ?',
      [trxId]
    );

    if (trx.status_pembayaran === 'Berhasil') {
      for (const d of detailRows || []) {
        const [tghRows] = await connection.query(
          'SELECT * FROM keuangan_tagihan WHERE id = ? FOR UPDATE',
          [d.tagihan_id]
        );
        if (tghRows && tghRows.length > 0) {
          const t = tghRows[0];
          const alokasi = parseFloat(d.nominal_alokasi || 0);
          const sudahBaru = Math.max(0, parseFloat(t.sudah_dibayar || 0) - alokasi);
          const totalTgh = parseFloat(t.total_tagihan || 0);
          const sisaBaru = Math.max(0, totalTgh - sudahBaru);
          const statusBaru =
            sudahBaru <= 0 ? 'Belum Dibayar' : sisaBaru <= 0 ? 'Lunas' : 'Cicilan';

          await connection.query(
            `UPDATE keuangan_tagihan
             SET sudah_dibayar = ?, sisa_tagihan = ?, status = ?, updated_at = NOW()
             WHERE id = ?`,
            [sudahBaru, sisaBaru, statusBaru, t.id]
          );
        }
      }
    }

    await connection.query('DELETE FROM keuangan_transaksi_detail WHERE transaksi_id = ?', [trxId]);
    await connection.query('DELETE FROM keuangan_transaksi_pembayaran WHERE id = ?', [trxId]);

    await connection.commit();
    const kantongSummary = await getRingkasanKantongKas();

    return sendSuccess(
      res,
      `Transaksi ${trx.kuitansi_nomor || trx.nomor_transaksi} berhasil dibatalkan dan tagihan santri dikembalikan!`,
      {
        deleted_transaksi_id: trxId,
        kantong: kantongSummary
      }
    );
  } catch (err) {
    await connection.rollback();
    return sendError(res, `Gagal membatalkan transaksi: ${err.message}`, 500);
  } finally {
    connection.release();
  }
};

/**
 * PUT /api/keuangan/transaksi-tunai/:id
 * Mengedit pembayaran tagihan Cash/Tunai dari Buku Kas:
 * - Bisa mengubah tanggal pembayaran
 * - Bisa memilih/menghapus item tagihan tertentu atau mengubah nominal alokasi per item
 */
export const updateTransaksiTunaiBukuKas = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    if (req.user && !canAccessKeuangan(req.user)) {
      return sendError(res, 'Akses Ditolak: Fitur khusus Bendahara / Admin Keuangan.', 403);
    }

    const trxId = parseInt(req.params.id, 10);
    const { tanggal, items = [] } = req.body;

    if (!trxId) {
      return sendError(res, 'ID transaksi tidak valid', 400);
    }
    if (!Array.isArray(items) || items.length === 0) {
      return sendError(res, 'Minimal harus ada 1 item tagihan yang aktif (atau gunakan tombol Batal untuk membatalkan seluruh transaksi)', 400);
    }

    await connection.beginTransaction();

    const [trxRows] = await connection.query(
      'SELECT * FROM keuangan_transaksi_pembayaran WHERE id = ? FOR UPDATE',
      [trxId]
    );
    if (!trxRows || trxRows.length === 0) {
      await connection.rollback();
      return sendError(res, 'Transaksi pembayaran tidak ditemukan', 404);
    }
    const existingTrx = trxRows[0];

    // 1. Rollback dulu seluruh detail lama pada keuangan_tagihan
    const [oldDetails] = await connection.query(
      'SELECT * FROM keuangan_transaksi_detail WHERE transaksi_id = ?',
      [trxId]
    );

    for (const d of oldDetails || []) {
      const [tghRows] = await connection.query(
        'SELECT * FROM keuangan_tagihan WHERE id = ? FOR UPDATE',
        [d.tagihan_id]
      );
      if (tghRows && tghRows.length > 0) {
        const t = tghRows[0];
        const alokasiLama = parseFloat(d.nominal_alokasi || 0);
        const sudahReset = Math.max(0, parseFloat(t.sudah_dibayar || 0) - alokasiLama);
        const sisaReset = Math.max(0, parseFloat(t.total_tagihan || 0) - sudahReset);
        const statusReset =
          sudahReset <= 0 ? 'Belum Dibayar' : sisaReset <= 0 ? 'Lunas' : 'Cicilan';

        await connection.query(
          `UPDATE keuangan_tagihan
           SET sudah_dibayar = ?, sisa_tagihan = ?, status = ?, updated_at = NOW()
           WHERE id = ?`,
          [sudahReset, sisaReset, statusReset, t.id]
        );
      }
    }

    await connection.query('DELETE FROM keuangan_transaksi_detail WHERE transaksi_id = ?', [trxId]);

    // 2. Terapkan daftar item baru yang dipertahankan / diedit
    let totalBaru = 0;
    const judulList = [];

    for (const it of items) {
      const tagihanId = parseInt(it.tagihan_id, 10);
      const nomBaru = Math.round(parseFloat(it.nominal) || 0);
      if (!tagihanId || nomBaru <= 0) continue;

      const [tghRows] = await connection.query(
        'SELECT * FROM keuangan_tagihan WHERE id = ? FOR UPDATE',
        [tagihanId]
      );
      if (!tghRows || tghRows.length === 0) continue;

      const t = tghRows[0];
      const sisaTersedia = parseFloat(t.sisa_tagihan || 0);
      const finalAlokasi = Math.min(nomBaru, sisaTersedia > 0 ? sisaTersedia : nomBaru);

      const sudahBaru = parseFloat(t.sudah_dibayar || 0) + finalAlokasi;
      const sisaBaru = Math.max(0, parseFloat(t.total_tagihan || 0) - sudahBaru);
      const statusBaru = sisaBaru <= 0 ? 'Lunas' : 'Cicilan';

      await connection.query(
        `UPDATE keuangan_tagihan
         SET sudah_dibayar = ?, sisa_tagihan = ?, status = ?, updated_at = NOW()
         WHERE id = ?`,
        [sudahBaru, sisaBaru, statusBaru, t.id]
      );

      await connection.query(
        `INSERT INTO keuangan_transaksi_detail (transaksi_id, tagihan_id, nominal_alokasi)
         VALUES (?, ?, ?)`,
        [trxId, t.id, finalAlokasi]
      );

      totalBaru += finalAlokasi;
      judulList.push(t.judul_tagihan);
    }

    if (totalBaru <= 0) {
      await connection.rollback();
      return sendError(res, 'Total nominal pembayaran baru harus lebih dari Rp 0', 400);
    }

    const tglVal = tanggal && String(tanggal).trim()
      ? (String(tanggal).trim().length === 10
          ? `${String(tanggal).trim()} ${new Date().toTimeString().slice(0, 8)}`
          : String(tanggal).trim())
      : existingTrx.tanggal_bayar;

    await connection.query(
      `UPDATE keuangan_transaksi_pembayaran
       SET tanggal_bayar = ?,
           total_bayar = ?,
           nominal_pokok = ?,
           keterangan = ?,
           updated_at = NOW()
       WHERE id = ?`,
      [
        tglVal,
        totalBaru,
        totalBaru,
        `Pembayaran ${judulList.length} tagihan (${judulList.join(', ')})`,
        trxId
      ]
    );

    await connection.commit();
    const kantongSummary = await getRingkasanKantongKas();

    return sendSuccess(res, `Pembayaran tunai berhasil diperbarui menjadi Rp ${totalBaru.toLocaleString('id-ID')}!`, {
      transaksi_id: trxId,
      total_bayar: totalBaru,
      kantong: kantongSummary
    });
  } catch (err) {
    await connection.rollback();
    return sendError(res, `Gagal memperbarui pembayaran tunai: ${err.message}`, 500);
  } finally {
    connection.release();
  }
};





