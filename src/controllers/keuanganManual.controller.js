import fs from 'fs';
import path from 'path';
import pool from '../config/database.js';
import { sendSuccess, sendError } from '../utils/response.util.js';
import { createWaliNotification } from './notifikasi.controller.js';
import { getMidtransConfig } from '../services/midtrans.service.js';

let isManualTransferTablesReady = false;

/**
 * Pastikan tabel keuangan_rekening_transfer dan kolom transfer manual tersedia di database
 */
export const ensureTransferManualTables = async () => {
  if (isManualTransferTablesReady) return;
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS \`keuangan_master_bank\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`kode_bank\` VARCHAR(20) DEFAULT NULL,
        \`nama_bank\` VARCHAR(100) NOT NULL,
        \`singkatan\` VARCHAR(120) DEFAULT NULL,
        \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
        \`urutan\` INT NOT NULL DEFAULT 1,
        \`created_at\` DATETIME DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY \`uniq_nama_bank\` (\`nama_bank\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    try {
      const [cntRows] = await pool.query('SELECT COUNT(*) as cnt FROM keuangan_master_bank');
      if (Number(cntRows?.[0]?.cnt || 0) === 0) {
        const defaultBanks = [
          ['451', 'BSI', 'Bank Syariah Indonesia', 1],
          ['002', 'BRI', 'Bank Rakyat Indonesia', 2],
          ['009', 'BNI', 'Bank Negara Indonesia', 3],
          ['008', 'Mandiri', 'Bank Mandiri', 4],
          ['014', 'BCA', 'Bank Central Asia', 5],
          ['110', 'Bank BJB', 'Bank Jabar Banten', 6],
          ['147', 'Bank Muamalat', 'Bank Muamalat Indonesia', 7],
          ['200', 'BTN', 'Bank Tabungan Negara', 8],
          ['022', 'CIMB Niaga', 'Bank CIMB Niaga', 9],
          ['011', 'Bank Danamon', 'Bank Danamon', 10]
        ];
        for (const [kode, nama, singkatan, urutan] of defaultBanks) {
          try {
            await pool.query(
              'INSERT INTO keuangan_master_bank (kode_bank, nama_bank, singkatan, is_active, urutan) VALUES (?, ?, ?, 1, ?)',
              [kode, nama, singkatan, urutan]
            );
          } catch (_) {}
        }
      }
    } catch (_) {}

    await pool.query(`
      CREATE TABLE IF NOT EXISTS \`keuangan_rekening_transfer\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`bank_id\` INT NULL DEFAULT NULL,
        \`nama_bank\` VARCHAR(80) NOT NULL,
        \`nomor_rekening\` VARCHAR(60) NOT NULL,
        \`atas_nama\` VARCHAR(150) NOT NULL,
        \`cabang\` VARCHAR(120) DEFAULT NULL,
        \`keterangan\` VARCHAR(255) DEFAULT NULL,
        \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
        \`urutan\` INT NOT NULL DEFAULT 1,
        \`created_at\` DATETIME DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    try {
      await pool.query('ALTER TABLE keuangan_rekening_transfer ADD COLUMN bank_id INT NULL DEFAULT NULL');
    } catch (_) {}

    const altersSiklus = [
      "ALTER TABLE keuangan_siklus_spp ADD COLUMN mode_pembayaran_wali VARCHAR(30) NOT NULL DEFAULT 'manual'",
      "ALTER TABLE keuangan_siklus_spp ADD COLUMN instruksi_transfer_manual TEXT NULL DEFAULT NULL",
      "ALTER TABLE keuangan_siklus_spp ADD COLUMN midtrans_enabled TINYINT(1) NOT NULL DEFAULT 0"
    ];
    for (const sql of altersSiklus) {
      try {
        await pool.query(sql);
      } catch (_) {}
    }

    const altersTrx = [
      "ALTER TABLE keuangan_transaksi_pembayaran MODIFY COLUMN status_pembayaran VARCHAR(50) NOT NULL DEFAULT 'Pending'",
      "ALTER TABLE keuangan_transaksi_pembayaran MODIFY COLUMN metode_pembayaran VARCHAR(50) NOT NULL DEFAULT 'Tunai'",
      "ALTER TABLE keuangan_transaksi_pembayaran ADD COLUMN bukti_transfer MEDIUMTEXT NULL DEFAULT NULL",
      "ALTER TABLE keuangan_transaksi_pembayaran ADD COLUMN rekening_tujuan_id INT NULL DEFAULT NULL",
      "ALTER TABLE keuangan_transaksi_pembayaran ADD COLUMN rekening_tujuan_label VARCHAR(255) NULL DEFAULT NULL",
      "ALTER TABLE keuangan_transaksi_pembayaran ADD COLUMN nama_pengirim VARCHAR(150) NULL DEFAULT NULL",
      "ALTER TABLE keuangan_transaksi_pembayaran ADD COLUMN catatan_wali VARCHAR(500) NULL DEFAULT NULL",
      "ALTER TABLE keuangan_transaksi_pembayaran ADD COLUMN alasan_penolakan VARCHAR(500) NULL DEFAULT NULL",
      "ALTER TABLE keuangan_transaksi_pembayaran ADD COLUMN verified_by VARCHAR(120) NULL DEFAULT NULL",
      "ALTER TABLE keuangan_transaksi_pembayaran ADD COLUMN verified_at DATETIME NULL DEFAULT NULL"
    ];
    for (const sql of altersTrx) {
      try {
        await pool.query(sql);
      } catch (_) {}
    }

    isManualTransferTablesReady = true;
  } catch (err) {
    console.warn('[TRANSFER MANUAL DB INIT NOTICE]', err.message);
  }
};

/**
 * Helper: Ambil konfigurasi mode pembayaran & daftar rekening tujuan
 */
export const getTransferManualConfigData = async (activeOnly = false) => {
  await ensureTransferManualTables();
  let modePembayaranWali = 'manual';
  let midtransEnabled = false;
  let instruksiTransferManual = 'Silakan transfer sesuai nominal tagihan ke salah satu rekening resmi pesantren di bawah ini, lalu unggah foto bukti transfer untuk diverifikasi bendahara.';

  try {
    const [cfgRows] = await pool.query(
      'SELECT mode_pembayaran_wali, instruksi_transfer_manual, midtrans_enabled FROM keuangan_siklus_spp WHERE id = 1 LIMIT 1'
    );
    if (cfgRows && cfgRows.length > 0) {
      midtransEnabled = cfgRows[0].midtrans_enabled !== undefined ? Number(cfgRows[0].midtrans_enabled) === 1 : false;
      if (cfgRows[0].mode_pembayaran_wali) {
        modePembayaranWali = cfgRows[0].mode_pembayaran_wali;
      }
      if (cfgRows[0].instruksi_transfer_manual !== null && cfgRows[0].instruksi_transfer_manual !== undefined && String(cfgRows[0].instruksi_transfer_manual).trim() !== '') {
        instruksiTransferManual = cfgRows[0].instruksi_transfer_manual;
      }
    }
  } catch (_) {}

  if (!midtransEnabled && activeOnly) {
    modePembayaranWali = 'manual';
  }

  let bankList = [];
  try {
    const bankSql = activeOnly
      ? 'SELECT * FROM keuangan_master_bank WHERE is_active = 1 ORDER BY urutan ASC, nama_bank ASC'
      : 'SELECT * FROM keuangan_master_bank ORDER BY urutan ASC, nama_bank ASC';
    const [bankRows] = await pool.query(bankSql);
    bankList = bankRows || [];
  } catch (_) {}

  let rekeningList = [];
  try {
    const sql = activeOnly
      ? 'SELECT * FROM keuangan_rekening_transfer WHERE is_active = 1 ORDER BY urutan ASC, id ASC'
      : 'SELECT * FROM keuangan_rekening_transfer ORDER BY urutan ASC, id ASC';
    const [rekRows] = await pool.query(sql);
    rekeningList = rekRows || [];
  } catch (_) {}

  const mtCfg = getMidtransConfig();

  return {
    midtrans_enabled: midtransEnabled,
    midtrans_is_production: Boolean(mtCfg.isProd),
    midtrans_client_key: mtCfg.clientKey || '',
    midtrans_snap_script_url: mtCfg.snapScriptUrl,
    mode_pembayaran_wali: modePembayaranWali,
    instruksi_transfer_manual: instruksiTransferManual,
    bank_list: bankList,
    rekening_list: rekeningList
  };
};

// ============================================================================
// SETTINGS & MULTI-REKENING ENDPOINTS
// ============================================================================

export const getTransferManualConfig = async (req, res) => {
  try {
    const activeOnly = req.query.active_only === '1' || req.query.active_only === 'true';
    const data = await getTransferManualConfigData(activeOnly);
    return sendSuccess(res, 'Konfigurasi transfer manual berhasil dimuat', data);
  } catch (err) {
    return sendError(res, `Gagal memuat konfigurasi transfer manual: ${err.message}`, 500);
  }
};

export const updateTransferManualConfig = async (req, res) => {
  try {
    await ensureTransferManualTables();
    const { mode_pembayaran_wali, instruksi_transfer_manual, midtrans_enabled } = req.body;
    const allowedModes = ['manual', 'midtrans', 'keduanya'];

    const [rows] = await pool.query(
      'SELECT id, mode_pembayaran_wali, instruksi_transfer_manual, midtrans_enabled FROM keuangan_siklus_spp WHERE id = 1 LIMIT 1'
    );
    const cur = rows?.[0] || null;

    const nextMidtrans = midtrans_enabled !== undefined
      ? (midtrans_enabled ? 1 : 0)
      : Number(cur?.midtrans_enabled ?? 0);

    let nextMode = mode_pembayaran_wali !== undefined
      ? mode_pembayaran_wali
      : (cur?.mode_pembayaran_wali || 'manual');

    if (!allowedModes.includes(nextMode)) {
      return sendError(res, 'Mode pembayaran tidak valid (pilih: manual, midtrans, atau keduanya)', 400);
    }
    if (nextMidtrans === 0) {
      nextMode = 'manual';
    }

    const nextInstruksi = instruksi_transfer_manual !== undefined
      ? (instruksi_transfer_manual || null)
      : (cur?.instruksi_transfer_manual || null);

    if (!cur) {
      await pool.query(
        'INSERT INTO keuangan_siklus_spp (id, tgl_terbit_spp, tgl_jatuh_tempo_spp, mode_pembayaran_wali, instruksi_transfer_manual, midtrans_enabled) VALUES (1, 5, 10, ?, ?, ?)',
        [nextMode, nextInstruksi, nextMidtrans]
      );
    } else {
      await pool.query(
        'UPDATE keuangan_siklus_spp SET mode_pembayaran_wali = ?, instruksi_transfer_manual = ?, midtrans_enabled = ? WHERE id = 1',
        [nextMode, nextInstruksi, nextMidtrans]
      );
    }

    const updated = await getTransferManualConfigData(false);
    return sendSuccess(res, 'Pengaturan pembayaran & fitur Midtrans berhasil disimpan', updated);
  } catch (err) {
    return sendError(res, `Gagal menyimpan pengaturan pembayaran: ${err.message}`, 500);
  }
};

// ============================================================================
// MASTER BANK CRUD ENDPOINTS
// ============================================================================

export const getMasterBankList = async (req, res) => {
  try {
    await ensureTransferManualTables();
    const activeOnly = req.query.active_only === '1' || req.query.active_only === 'true';
    const sql = activeOnly
      ? 'SELECT * FROM keuangan_master_bank WHERE is_active = 1 ORDER BY urutan ASC, nama_bank ASC'
      : 'SELECT * FROM keuangan_master_bank ORDER BY urutan ASC, nama_bank ASC';
    const [rows] = await pool.query(sql);
    return sendSuccess(res, 'Daftar Master Bank berhasil dimuat', rows || []);
  } catch (err) {
    return sendError(res, `Gagal memuat Master Bank: ${err.message}`, 500);
  }
};

export const createMasterBank = async (req, res) => {
  try {
    await ensureTransferManualTables();
    const { nama_bank, singkatan = null, kode_bank = null, is_active = 1, urutan = 1 } = req.body || {};
    const cleanName = String(nama_bank || '').trim();
    if (!cleanName) {
      return sendError(res, 'Nama bank wajib diisi', 400);
    }

    const [dup] = await pool.query(
      'SELECT id FROM keuangan_master_bank WHERE LOWER(nama_bank) = LOWER(?) LIMIT 1',
      [cleanName]
    );
    if (dup && dup.length > 0) {
      return sendError(res, `Bank "${cleanName}" sudah terdaftar di Master Bank`, 400);
    }

    const [ins] = await pool.query(
      `INSERT INTO keuangan_master_bank (kode_bank, nama_bank, singkatan, is_active, urutan)
       VALUES (?, ?, ?, ?, ?)`,
      [
        kode_bank ? String(kode_bank).trim() : null,
        cleanName,
        singkatan ? String(singkatan).trim() : null,
        is_active ? 1 : 0,
        parseInt(urutan, 10) || 1
      ]
    );

    return sendSuccess(res, 'Bank berhasil ditambahkan ke Master Bank', { id: ins.insertId }, 201);
  } catch (err) {
    return sendError(res, `Gagal menambah bank: ${err.message}`, 500);
  }
};

export const updateMasterBank = async (req, res) => {
  try {
    await ensureTransferManualTables();
    const { id } = req.params;
    const [existing] = await pool.query('SELECT * FROM keuangan_master_bank WHERE id = ? LIMIT 1', [id]);
    if (!existing || existing.length === 0) {
      return sendError(res, 'Data bank tidak ditemukan', 404);
    }
    const cur = existing[0];
    const { nama_bank, singkatan, kode_bank, is_active, urutan } = req.body || {};
    const nextNama = nama_bank !== undefined ? String(nama_bank).trim() : cur.nama_bank;
    if (!nextNama) {
      return sendError(res, 'Nama bank wajib diisi', 400);
    }

    if (nextNama.toLowerCase() !== String(cur.nama_bank || '').toLowerCase()) {
      const [dup] = await pool.query(
        'SELECT id FROM keuangan_master_bank WHERE LOWER(nama_bank) = LOWER(?) AND id != ? LIMIT 1',
        [nextNama, id]
      );
      if (dup && dup.length > 0) {
        return sendError(res, `Bank "${nextNama}" sudah terdaftar`, 400);
      }
    }

    await pool.query(
      `UPDATE keuangan_master_bank
       SET kode_bank = ?, nama_bank = ?, singkatan = ?, is_active = ?, urutan = ?
       WHERE id = ?`,
      [
        kode_bank !== undefined ? (kode_bank ? String(kode_bank).trim() : null) : cur.kode_bank,
        nextNama,
        singkatan !== undefined ? (singkatan ? String(singkatan).trim() : null) : cur.singkatan,
        is_active !== undefined ? (is_active ? 1 : 0) : cur.is_active,
        urutan !== undefined ? (parseInt(urutan, 10) || cur.urutan) : cur.urutan,
        id
      ]
    );

    if (nextNama !== cur.nama_bank) {
      await pool.query(
        'UPDATE keuangan_rekening_transfer SET nama_bank = ? WHERE bank_id = ?',
        [nextNama, id]
      );
    }

    return sendSuccess(res, 'Data Master Bank berhasil diperbarui');
  } catch (err) {
    return sendError(res, `Gagal memperbarui bank: ${err.message}`, 500);
  }
};

export const deleteMasterBank = async (req, res) => {
  try {
    await ensureTransferManualTables();
    const { id } = req.params;
    const [existing] = await pool.query('SELECT * FROM keuangan_master_bank WHERE id = ? LIMIT 1', [id]);
    if (!existing || existing.length === 0) {
      return sendError(res, 'Data bank tidak ditemukan', 404);
    }
    const cur = existing[0];

    const [usedRows] = await pool.query(
      'SELECT COUNT(*) as cnt FROM keuangan_rekening_transfer WHERE bank_id = ? OR LOWER(nama_bank) = LOWER(?)',
      [id, cur.nama_bank]
    );
    if (Number(usedRows?.[0]?.cnt || 0) > 0) {
      return sendError(res, 'Bank masih digunakan pada daftar rekening tujuan. Ubah atau hapus rekening terkait terlebih dahulu.', 400);
    }

    await pool.query('DELETE FROM keuangan_master_bank WHERE id = ?', [id]);
    return sendSuccess(res, 'Bank berhasil dihapus dari Master Bank');
  } catch (err) {
    return sendError(res, `Gagal menghapus bank: ${err.message}`, 500);
  }
};

export const createRekeningTransfer = async (req, res) => {
  try {
    await ensureTransferManualTables();
    const {
      bank_id = null,
      nama_bank,
      nomor_rekening,
      atas_nama,
      cabang = null,
      keterangan = null,
      is_active = 1,
      urutan = 1
    } = req.body;

    let resolvedBankId = bank_id ? parseInt(bank_id, 10) : null;
    let resolvedNamaBank = nama_bank ? String(nama_bank).trim() : '';
    if (resolvedBankId) {
      const [bRows] = await pool.query('SELECT id, nama_bank FROM keuangan_master_bank WHERE id = ? LIMIT 1', [resolvedBankId]);
      if (bRows && bRows.length > 0) {
        resolvedNamaBank = bRows[0].nama_bank;
      } else {
        resolvedBankId = null;
      }
    }

    if (!resolvedNamaBank || !nomor_rekening || !String(nomor_rekening).trim() || !atas_nama || !String(atas_nama).trim()) {
      return sendError(res, 'Nama bank, nomor rekening, dan atas nama wajib diisi', 400);
    }

    const [ins] = await pool.query(
      `INSERT INTO keuangan_rekening_transfer
       (bank_id, nama_bank, nomor_rekening, atas_nama, cabang, keterangan, is_active, urutan)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        resolvedBankId,
        resolvedNamaBank,
        String(nomor_rekening).trim(),
        String(atas_nama).trim(),
        cabang ? String(cabang).trim() : null,
        keterangan ? String(keterangan).trim() : null,
        is_active ? 1 : 0,
        parseInt(urutan, 10) || 1
      ]
    );

    return sendSuccess(res, 'Rekening tujuan berhasil ditambahkan', { id: ins.insertId });
  } catch (err) {
    return sendError(res, `Gagal menambah rekening tujuan: ${err.message}`, 500);
  }
};

export const updateRekeningTransfer = async (req, res) => {
  try {
    await ensureTransferManualTables();
    const { id } = req.params;
    const [existing] = await pool.query('SELECT * FROM keuangan_rekening_transfer WHERE id = ? LIMIT 1', [id]);
    if (!existing || existing.length === 0) {
      return sendError(res, 'Rekening tujuan tidak ditemukan', 404);
    }
    const cur = existing[0];

    const {
      bank_id,
      nama_bank,
      nomor_rekening,
      atas_nama,
      cabang,
      keterangan,
      is_active,
      urutan
    } = req.body;

    let resolvedBankId = bank_id !== undefined ? (bank_id ? parseInt(bank_id, 10) : null) : cur.bank_id;
    let resolvedNamaBank = nama_bank !== undefined ? String(nama_bank).trim() : cur.nama_bank;
    if (bank_id !== undefined && resolvedBankId) {
      const [bRows] = await pool.query('SELECT id, nama_bank FROM keuangan_master_bank WHERE id = ? LIMIT 1', [resolvedBankId]);
      if (bRows && bRows.length > 0) {
        resolvedNamaBank = bRows[0].nama_bank;
      }
    }

    await pool.query(
      `UPDATE keuangan_rekening_transfer
       SET bank_id = ?, nama_bank = ?, nomor_rekening = ?, atas_nama = ?, cabang = ?, keterangan = ?, is_active = ?, urutan = ?
       WHERE id = ?`,
      [
        resolvedBankId,
        resolvedNamaBank,
        nomor_rekening !== undefined ? String(nomor_rekening).trim() : cur.nomor_rekening,
        atas_nama !== undefined ? String(atas_nama).trim() : cur.atas_nama,
        cabang !== undefined ? (cabang ? String(cabang).trim() : null) : cur.cabang,
        keterangan !== undefined ? (keterangan ? String(keterangan).trim() : null) : cur.keterangan,
        is_active !== undefined ? (is_active ? 1 : 0) : cur.is_active,
        urutan !== undefined ? (parseInt(urutan, 10) || cur.urutan) : cur.urutan,
        id
      ]
    );

    return sendSuccess(res, 'Rekening tujuan berhasil diperbarui');
  } catch (err) {
    return sendError(res, `Gagal memperbarui rekening tujuan: ${err.message}`, 500);
  }
};

export const deleteRekeningTransfer = async (req, res) => {
  try {
    await ensureTransferManualTables();
    const { id } = req.params;
    const [del] = await pool.query('DELETE FROM keuangan_rekening_transfer WHERE id = ?', [id]);
    if (!del || del.affectedRows === 0) {
      return sendError(res, 'Rekening tujuan tidak ditemukan', 404);
    }
    return sendSuccess(res, 'Rekening tujuan berhasil dihapus');
  } catch (err) {
    return sendError(res, `Gagal menghapus rekening tujuan: ${err.message}`, 500);
  }
};

// ============================================================================
// HELPER SIMPAN GAMBAR BUKTI TRANSFER
// ============================================================================

const saveBuktiTransferImage = (base64DataUrl, nomorTransaksi) => {
  const str = String(base64DataUrl || '');
  const match = str.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i);
  if (!match) return str;

  const rawExt = match[1].toLowerCase();
  const ext = rawExt === 'jpeg' ? 'jpg' : rawExt;
  const base64Body = match[2];

  try {
    const uploadDir = path.join(process.cwd(), 'public', 'uploads', 'bukti-transfer');
    fs.mkdirSync(uploadDir, { recursive: true });
    const safeTrx = String(nomorTransaksi || 'TRF').replace(/[^a-zA-Z0-9-_]/g, '');
    const fileName = `${safeTrx}-${Date.now()}.${ext}`;
    const fullPath = path.join(uploadDir, fileName);
    fs.writeFileSync(fullPath, Buffer.from(base64Body, 'base64'));
    return `/uploads/bukti-transfer/${fileName}`;
  } catch (err) {
    console.warn('[SAVE BUKTI TRANSFER FALLBACK BASE64]', err.message);
    return str;
  }
};

// ============================================================================
// WALI SUBMIT TRANSFER MANUAL + UPLOAD BUKTI
// ============================================================================

export const buatTransaksiTransferManual = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    await ensureTransferManualTables();
    const {
      santri_id,
      items,
      rekening_tujuan_id,
      nama_pengirim = '',
      catatan_wali = '',
      bukti_transfer_base64
    } = req.body;

    if (!santri_id || !Array.isArray(items) || items.length === 0) {
      return sendError(res, 'Pilih minimal satu tagihan yang akan dibayar', 400);
    }
    if (!rekening_tujuan_id) {
      return sendError(res, 'Pilih rekening bank tujuan transfer terlebih dahulu', 400);
    }
    if (!bukti_transfer_base64 || !String(bukti_transfer_base64).startsWith('data:image/')) {
      return sendError(res, 'Foto bukti transfer wajib diunggah', 400);
    }

    await connection.beginTransaction();

    // 1. Validasi Rekening Tujuan
    const [rekRows] = await connection.query(
      'SELECT * FROM keuangan_rekening_transfer WHERE id = ? AND is_active = 1 LIMIT 1',
      [rekening_tujuan_id]
    );
    if (!rekRows || rekRows.length === 0) {
      await connection.rollback();
      return sendError(res, 'Rekening tujuan tidak ditemukan atau sudah dinonaktifkan', 404);
    }
    const rek = rekRows[0];
    const rekeningTujuanLabel = `${rek.nama_bank} - ${rek.nomor_rekening} (a.n. ${rek.atas_nama})`;

    // 2. Validasi & Hitung Nominal Tagihan di Server
    let totalBayar = 0;
    const itemsValid = [];

    for (const item of items) {
      const [tghRows] = await connection.query(
        `SELECT id, kode_tagihan, judul_tagihan, periode_bulan, sisa_tagihan, status
         FROM keuangan_tagihan
         WHERE id = ? AND santri_id = ? FOR UPDATE`,
        [item.tagihan_id, santri_id]
      );

      if (!tghRows || tghRows.length === 0) {
        await connection.rollback();
        return sendError(res, `Tagihan ID ${item.tagihan_id} tidak valid`, 404);
      }

      const tagihan = tghRows[0];
      const sisa = parseFloat(tagihan.sisa_tagihan || 0);
      if (sisa <= 0 || tagihan.status === 'Lunas') {
        await connection.rollback();
        return sendError(res, `Tagihan "${tagihan.judul_tagihan}" sudah lunas`, 400);
      }

      let nominal = parseFloat(item.nominal || sisa);
      if (nominal > sisa) nominal = sisa;
      if (nominal <= 0) {
        await connection.rollback();
        return sendError(res, `Nominal pembayaran untuk "${tagihan.judul_tagihan}" tidak valid`, 400);
      }

      totalBayar += nominal;
      itemsValid.push({
        tagihan_id: tagihan.id,
        judul_tagihan: tagihan.judul_tagihan,
        periode_bulan: tagihan.periode_bulan,
        nominal_alokasi: nominal
      });
    }

    if (totalBayar <= 0) {
      await connection.rollback();
      return sendError(res, 'Total nominal pembayaran tidak valid', 400);
    }

    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const nomorTransaksi = `TRF-${dateStr}-${Math.floor(1000 + Math.random() * 9000)}`;
    const buktiPath = saveBuktiTransferImage(bukti_transfer_base64, nomorTransaksi);

    // 3. Simpan Transaksi Pending Menunggu Verifikasi Admin
    const [trxRes] = await connection.query(
      `INSERT INTO keuangan_transaksi_pembayaran
       (nomor_transaksi, santri_id, metode_pembayaran, channel_pembayaran, snap_token, total_bayar, nominal_pokok, nominal_fee_gateway, status_pembayaran, status_dana, bukti_transfer, rekening_tujuan_id, rekening_tujuan_label, nama_pengirim, catatan_wali, keterangan)
       VALUES (?, ?, 'Transfer', ?, NULL, ?, ?, 0.00, 'Pending', 'Menunggu Verifikasi', ?, ?, ?, ?, ?, ?)`,
      [
        nomorTransaksi,
        santri_id,
        `Transfer Manual - ${rek.nama_bank}`,
        totalBayar,
        totalBayar,
        buktiPath,
        rek.id,
        rekeningTujuanLabel,
        nama_pengirim ? String(nama_pengirim).trim() : null,
        catatan_wali ? String(catatan_wali).trim() : null,
        `Transfer Manual ke ${rek.nama_bank} (${itemsValid.length} tagihan)`
      ]
    );

    const transaksiId = trxRes.insertId;

    for (const validItem of itemsValid) {
      await connection.query(
        'INSERT INTO keuangan_transaksi_detail (transaksi_id, tagihan_id, nominal_alokasi) VALUES (?, ?, ?)',
        [transaksiId, validItem.tagihan_id, validItem.nominal_alokasi]
      );
    }

    await connection.commit();

    const fmtTotal = `Rp ${Math.round(totalBayar).toLocaleString('id-ID')}`;
    createWaliNotification({
      santri_id,
      kategori: 'keuangan',
      judul: `Bukti Transfer Diterima (${fmtTotal})`,
      pesan: `Bukti transfer #${nomorTransaksi} ke ${rek.nama_bank} sebesar ${fmtTotal} telah diterima dan menunggu verifikasi bendahara.`,
      target_tab: 'tagihan'
    });

    return sendSuccess(res, 'Bukti transfer berhasil dikirim dan menunggu verifikasi bendahara', {
      transaksi_id: transaksiId,
      nomor_transaksi: nomorTransaksi,
      total_bayar: totalBayar,
      rekening_tujuan_label: rekeningTujuanLabel,
      bukti_transfer: buktiPath,
      status_pembayaran: 'Pending',
      items: itemsValid
    });
  } catch (err) {
    await connection.rollback();
    return sendError(res, `Gagal mengirim bukti transfer manual: ${err.message}`, 500);
  } finally {
    connection.release();
  }
};

// ============================================================================
// ADMIN APPROVAL QUEUE & VERIFIKASI
// ============================================================================

export const getTransferManualListAdmin = async (req, res) => {
  try {
    await ensureTransferManualTables();
    const { status = 'Pending', search = '' } = req.query;

    const [allRows] = await pool.query(`
      SELECT
        p.*,
        s.nama_santri,
        s.nis,
        s.kode_santri,
        s.nama_wali,
        s.no_wa_wali,
        COALESCE(sk.nama_sekolah, s.nama_sekolah) as nama_sekolah,
        a.nama_asrama,
        k.nama_kamar
      FROM keuangan_transaksi_pembayaran p
      LEFT JOIN santri s ON p.santri_id = s.id
      LEFT JOIN sekolah sk ON s.sekolah_id = sk.id
      LEFT JOIN asrama a ON s.asrama_id = a.id
      LEFT JOIN kamar_kobong k ON s.kamar_id = k.id
      WHERE (
          (p.bukti_transfer IS NOT NULL AND p.bukti_transfer != '')
          OR p.rekening_tujuan_id IS NOT NULL
          OR LOWER(COALESCE(p.channel_pembayaran, '')) LIKE '%transfer manual%'
          OR (
            (p.metode_pembayaran = 'Transfer' OR LOWER(COALESCE(p.channel_pembayaran, '')) LIKE '%transfer%')
            AND (p.snap_token IS NULL OR p.snap_token = '')
          )
        )
      ORDER BY
        CASE WHEN p.status_pembayaran = 'Pending' THEN 0 ELSE 1 END ASC,
        p.created_at DESC,
        p.id DESC
    `);

    const rowsRaw = allRows || [];
    const pendingRowsAll = rowsRaw.filter(r => r.status_pembayaran === 'Pending');
    const summary = {
      totalAll: rowsRaw.length,
      pendingCount: pendingRowsAll.length,
      pendingTotalNominal: pendingRowsAll.reduce((acc, r) => acc + parseFloat(r.total_bayar || 0), 0),
      berhasilCount: rowsRaw.filter(r => r.status_pembayaran === 'Berhasil').length,
      ditolakCount: rowsRaw.filter(r => r.status_pembayaran === 'Ditolak').length
    };

    let filtered = rowsRaw;
    if (status && status !== 'Semua') {
      filtered = filtered.filter(r => r.status_pembayaran === status);
    }
    if (search && search.trim() !== '') {
      const q = search.trim().toLowerCase();
      filtered = filtered.filter(r =>
        String(r.nama_santri || '').toLowerCase().includes(q) ||
        String(r.nis || '').toLowerCase().includes(q) ||
        String(r.nomor_transaksi || '').toLowerCase().includes(q) ||
        String(r.nama_pengirim || '').toLowerCase().includes(q) ||
        String(r.rekening_tujuan_label || '').toLowerCase().includes(q)
      );
    }

    // Attach rincian tagihan yang dipilih per transaksi
    const trxIds = filtered.map(r => r.id);
    const itemsByTrx = {};
    if (trxIds.length > 0) {
      const ph = trxIds.map(() => '?').join(',');
      const [detailRows] = await pool.query(`
        SELECT
          d.transaksi_id,
          d.tagihan_id,
          d.nominal_alokasi,
          t.judul_tagihan,
          t.kategori,
          t.periode_bulan,
          t.total_tagihan,
          t.sisa_tagihan,
          t.status
        FROM keuangan_transaksi_detail d
        JOIN keuangan_tagihan t ON d.tagihan_id = t.id
        WHERE d.transaksi_id IN (${ph})
        ORDER BY t.jatuh_tempo ASC, d.id ASC
      `, trxIds);

      for (const d of detailRows || []) {
        if (!itemsByTrx[d.transaksi_id]) itemsByTrx[d.transaksi_id] = [];
        itemsByTrx[d.transaksi_id].push({
          ...d,
          judul_tagihan: d.judul_tagihan ? String(d.judul_tagihan).replace(/SPP Bulanan/gi, 'Biaya Makan Bulanan') : d.judul_tagihan
        });
      }
    }

    const finalRows = filtered.map(r => ({
      ...r,
      items: itemsByTrx[r.id] || []
    }));

    return sendSuccess(res, 'Daftar transfer manual berhasil dimuat', {
      summary,
      rows: finalRows
    });
  } catch (err) {
    return sendError(res, `Gagal memuat daftar transfer manual: ${err.message}`, 500);
  }
};

export const approveTransferManualAdmin = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    await ensureTransferManualTables();
    const { id } = req.params;
    const verifiedBy = req.user?.nama || req.user?.username || req.body?.verified_by || 'Admin Keuangan';

    await connection.beginTransaction();

    const [trxRows] = await connection.query(
      'SELECT * FROM keuangan_transaksi_pembayaran WHERE id = ? FOR UPDATE',
      [id]
    );
    if (!trxRows || trxRows.length === 0) {
      await connection.rollback();
      return sendError(res, 'Transaksi tidak ditemukan', 404);
    }

    const trx = trxRows[0];
    if (trx.status_pembayaran === 'Berhasil') {
      await connection.rollback();
      return sendSuccess(res, 'Pembayaran ini sudah disetujui sebelumnya', { kuitansi_nomor: trx.kuitansi_nomor });
    }
    if (trx.status_pembayaran === 'Ditolak' || trx.status_pembayaran === 'Batal') {
      await connection.rollback();
      return sendError(res, `Transaksi berstatus "${trx.status_pembayaran}" tidak dapat disetujui`, 400);
    }

    const [detailRows] = await connection.query(
      'SELECT * FROM keuangan_transaksi_detail WHERE transaksi_id = ?',
      [trx.id]
    );

    let sumAlokasi = 0;
    for (const d of detailRows || []) {
      const alok = parseFloat(d.nominal_alokasi || 0);
      sumAlokasi += alok;
      const [tghRows] = await connection.query(
        'SELECT id, total_tagihan, sudah_dibayar, sisa_tagihan FROM keuangan_tagihan WHERE id = ? FOR UPDATE',
        [d.tagihan_id]
      );
      if (tghRows && tghRows.length > 0) {
        const t = tghRows[0];
        const newSudah = parseFloat(t.sudah_dibayar || 0) + alok;
        const newSisa = Math.max(0, parseFloat(t.total_tagihan || 0) - newSudah);
        const newStatus = newSisa <= 0 ? 'Lunas' : 'Sebagian';
        await connection.query(
          'UPDATE keuangan_tagihan SET sudah_dibayar = ?, sisa_tagihan = ?, status = ?, updated_at = NOW() WHERE id = ?',
          [newSudah, newSisa, newStatus, t.id]
        );
      }
    }

    const kuitansiNomor = `KWT-NW-${new Date().toISOString().slice(0, 7).replace(/-/g, '')}-${String(trx.id).padStart(4, '0')}`;
    const nomPokok = sumAlokasi > 0 ? sumAlokasi : parseFloat(trx.nominal_pokok || trx.total_bayar || 0);

    await connection.query(
      `UPDATE keuangan_transaksi_pembayaran
       SET status_pembayaran = 'Berhasil',
           status_dana = 'Di Rekening Bank',
           nominal_pokok = ?,
           nominal_fee_gateway = 0.00,
           tanggal_bayar = NOW(),
           kuitansi_nomor = ?,
           verified_by = ?,
           verified_at = NOW(),
           alasan_penolakan = NULL,
           updated_at = NOW()
       WHERE id = ?`,
      [nomPokok, kuitansiNomor, verifiedBy, trx.id]
    );

    await connection.commit();

    const fmtBayar = `Rp ${Math.round(parseFloat(trx.total_bayar || 0)).toLocaleString('id-ID')}`;
    createWaliNotification({
      santri_id: trx.santri_id,
      kategori: 'keuangan',
      judul: `Pembayaran Transfer Disetujui (${fmtBayar})`,
      pesan: `Alhamdulillah, bukti transfer #${trx.nomor_transaksi} sebesar ${fmtBayar} telah diverifikasi & disetujui bendahara (Kuitansi: ${kuitansiNomor}).`,
      target_tab: 'tagihan'
    });

    return sendSuccess(res, `Pembayaran #${trx.nomor_transaksi} disetujui. Tagihan santri lunas & saldo masuk ke Rekening Bank.`, {
      kuitansi_nomor: kuitansiNomor,
      transaksi_id: trx.id
    });
  } catch (err) {
    await connection.rollback();
    return sendError(res, `Gagal menyetujui transfer manual: ${err.message}`, 500);
  } finally {
    connection.release();
  }
};

export const rejectTransferManualAdmin = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    await ensureTransferManualTables();
    const { id } = req.params;
    const { alasan_penolakan = 'Nominal atau bukti transfer tidak sesuai' } = req.body;
    const verifiedBy = req.user?.nama || req.user?.username || req.body?.verified_by || 'Admin Keuangan';

    await connection.beginTransaction();

    const [trxRows] = await connection.query(
      'SELECT * FROM keuangan_transaksi_pembayaran WHERE id = ? FOR UPDATE',
      [id]
    );
    if (!trxRows || trxRows.length === 0) {
      await connection.rollback();
      return sendError(res, 'Transaksi tidak ditemukan', 404);
    }

    const trx = trxRows[0];
    if (trx.status_pembayaran === 'Berhasil') {
      await connection.rollback();
      return sendError(res, 'Transaksi yang sudah disetujui tidak dapat ditolak', 400);
    }

    const cleanReason = String(alasan_penolakan || '').trim() || 'Nominal atau bukti transfer tidak sesuai';

    await connection.query(
      `UPDATE keuangan_transaksi_pembayaran
       SET status_pembayaran = 'Ditolak',
           status_dana = 'Ditolak',
           alasan_penolakan = ?,
           verified_by = ?,
           verified_at = NOW(),
           updated_at = NOW()
       WHERE id = ?`,
      [cleanReason, verifiedBy, trx.id]
    );

    await connection.commit();

    const fmtBayar = `Rp ${Math.round(parseFloat(trx.total_bayar || 0)).toLocaleString('id-ID')}`;
    createWaliNotification({
      santri_id: trx.santri_id,
      kategori: 'keuangan',
      judul: `Bukti Transfer Ditolak (${fmtBayar})`,
      pesan: `Pembayaran #${trx.nomor_transaksi} belum dapat disetujui. Alasan: ${cleanReason}. Silakan periksa kembali tagihan dan unggah bukti transfer yang sesuai.`,
      target_tab: 'tagihan'
    });

    return sendSuccess(res, `Transfer #${trx.nomor_transaksi} ditolak. Tagihan santri tetap berstatus belum dibayar.`);
  } catch (err) {
    await connection.rollback();
    return sendError(res, `Gagal menolak transfer manual: ${err.message}`, 500);
  } finally {
    connection.release();
  }
};
