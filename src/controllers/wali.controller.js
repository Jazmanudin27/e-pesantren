import pool from '../config/database.js';
import { sendSuccess, sendError } from '../utils/response.util.js';
import { ensureAbsensiTablesAndColumns, syncActivePerizinanToAbsensi } from './absensi.controller.js';
import { isRoleInMaintenance } from './maintenance.controller.js';
import bcrypt from 'bcryptjs';

// Background sync perizinan secara asynchronous tanpa menahan response HTTP
const triggerBackgroundSyncPerizinan = (() => {
  let lastSyncTime = 0;
  return () => {
    const now = Date.now();
    // Throttle sync perizinan minimal tiap 5 menit
    if (now - lastSyncTime < 5 * 60 * 1000) return;
    lastSyncTime = now;
    setTimeout(async () => {
      try {
        await syncActivePerizinanToAbsensi();
      } catch (e) {}
    }, 100);
  };
})();

/**
 * Mengambil seluruh data monitoring santri untuk Orang Tua / Wali Santri
 */
export const getWaliSantriData = async (req, res) => {
  try {
    // Jalankan sync perizinan di background (non-blocking)
    triggerBackgroundSyncPerizinan();

    let santriId = null;

    // Prioritas 0: Jika santri_id eksplisit dikirim (misal dari selectedSantriId yang sama dengan notifikasi), gunakan langsung jika valid
    if (req.query.santri_id && parseInt(req.query.santri_id) > 0) {
      const [byExplicitId] = await pool.query(
        'SELECT id FROM santri WHERE id = ? LIMIT 1',
        [parseInt(req.query.santri_id)]
      );
      if (byExplicitId && byExplicitId.length > 0) {
        santriId = byExplicitId[0].id;
      }
    }

    // Jika santriId belum dapat, baru lakukan pencarian via keyword / session login
    if (!santriId) {
      let rawSearch = req.query.nisn || req.query.nis || req.query.nama || req.query.username || (req.user && (req.user.nama_santri || req.user.username || req.user.nama));

      // Bersihkan format pembungkus jika ada "(Wali ...)" atau "Orang Tua Santri"
      let cleanSearch = '';
      if (rawSearch) {
        cleanSearch = String(rawSearch).trim();
        if (cleanSearch.includes('(Wali ')) {
          const m = cleanSearch.match(/\(Wali\s+([^)]+)\)/i);
          if (m && m[1]) cleanSearch = m[1].trim();
        }
        if (cleanSearch.toLowerCase().startsWith('wali santri ')) cleanSearch = cleanSearch.substring(12).trim();
        if (cleanSearch.toLowerCase().startsWith('wali ')) cleanSearch = cleanSearch.substring(5).trim();
        if (cleanSearch.toLowerCase().startsWith('orang tua santri')) cleanSearch = cleanSearch.replace(/^orang tua santri/i, '').replace(/^[^\w]+/, '').trim();
        if (cleanSearch === '-') cleanSearch = '';
      }

      // Prioritas 1: Cari tepat berdasarkan cleanSearch (NISN / NIS / username / nama_santri) dari akun login
      if (cleanSearch) {
        try {
          const [bySearch] = await pool.query(
            `SELECT id FROM santri 
             WHERE LOWER(TRIM(COALESCE(nisn, ''))) = LOWER(TRIM(?)) 
                OR LOWER(TRIM(COALESCE(nis, ''))) = LOWER(TRIM(?)) 
                OR LOWER(TRIM(COALESCE(username, ''))) = LOWER(TRIM(?))
                OR LOWER(TRIM(nama_santri)) = LOWER(TRIM(?))
                OR LOWER(TRIM(nama_santri)) LIKE LOWER(?)
             ORDER BY (LOWER(TRIM(nama_santri)) = LOWER(TRIM(?))) DESC, id ASC
             LIMIT 1`,
            [cleanSearch, cleanSearch, cleanSearch, cleanSearch, `%${cleanSearch}%`, cleanSearch]
          );
          if (bySearch && bySearch.length > 0) {
            santriId = bySearch[0].id;
          }
        } catch (eSearch) {
          const [bySearchFallback] = await pool.query(
            `SELECT id FROM santri 
             WHERE LOWER(TRIM(COALESCE(nis, ''))) = LOWER(TRIM(?)) 
                OR LOWER(TRIM(nama_santri)) LIKE LOWER(?)
             LIMIT 1`,
            [cleanSearch, `%${cleanSearch}%`]
          ).catch(() => [[]]);
          if (bySearchFallback && bySearchFallback.length > 0) {
            santriId = bySearchFallback[0].id;
          }
        }
      }

      // Prioritas 2: Jika belum dapat dari cleanSearch, gunakan santri_id dari token login
      if (!santriId && req.user && req.user.santri_id) {
        santriId = req.user.santri_id;
      }

      // Prioritas 2.5: Cek jika di tabel users ada relasi santri_id
      if (!santriId && req.user && req.user.id) {
        try {
          const [uRow] = await pool.query('SELECT santri_id FROM users WHERE id = ? LIMIT 1', [req.user.id]);
          if (uRow && uRow.length > 0 && uRow[0].santri_id) {
            santriId = uRow[0].santri_id;
          }
        } catch (e) {}
      }

      // Prioritas 3: Fallback jika belum ada
      if (!santriId) {
        const [first] = await pool.query('SELECT id FROM santri ORDER BY id ASC LIMIT 1');
        if (first && first.length > 0) {
          santriId = first[0].id;
        }
      }
    }

    if (!santriId) {
      return sendError(res, 'ID Santri tidak ditemukan', 404);
    }

    const reqRoleLow = String(req.user?.role || '').toLowerCase();
    const isAdminBypass = reqRoleLow.includes('admin') || reqRoleLow.includes('owner');
    if (!isAdminBypass) {
      const waliMaint = await isRoleInMaintenance('wali');
      const allowedIds = Array.isArray(waliMaint.allowed_santri_id_list) ? waliMaint.allowed_santri_id_list : [];
      if (waliMaint.active && !allowedIds.includes(Number(santriId))) {
        return sendError(res, waliMaint.message || 'Layanan Portal Orang Tua sedang dalam perbaikan sistem.', 503);
      }
    }

    // 1. Data Profil Lengkap Santri (gunakan s.* agar aman terhadap perbedaan kolom antar versi DB)
    let santriRows = [];
    try {
      const [rowsMain] = await pool.query(`
        SELECT 
          s.*,
          a.nama_asrama,
          a.lokasi_gedung,
          k.nama_kamar,
          k.kode_kamar,
          ast.nama_asatidz as pembina_asrama,
          ast.no_hp as no_hp_pembina
        FROM santri s
        LEFT JOIN asrama a ON s.asrama_id = a.id
        LEFT JOIN kamar_kobong k ON s.kamar_id = k.id
        LEFT JOIN asatidz ast ON a.pembina_asatidz_id = ast.id
        WHERE s.id = ?
        LIMIT 1
      `, [santriId]);
      santriRows = rowsMain || [];
    } catch (eProfile) {
      const [rowsFallback] = await pool.query(`
        SELECT 
          s.*,
          a.nama_asrama,
          k.nama_kamar
        FROM santri s
        LEFT JOIN asrama a ON s.asrama_id = a.id
        LEFT JOIN kamar_kobong k ON s.kamar_id = k.id
        WHERE s.id = ?
        LIMIT 1
      `, [santriId]);
      santriRows = rowsFallback || [];
    }

    if (!santriRows || santriRows.length === 0) {
      return sendError(res, 'Data santri tidak ditemukan', 404);
    }

    const rawSantri = santriRows[0];

    const sanitizeDbField = (val, dummyValues = []) => {
      if (val === null || val === undefined) return '';
      const s = String(val).trim();
      if (!s || s === '-' || s === 'null' || s === 'undefined') return '';
      const lower = s.toLowerCase();
      if (
        lower === 'pondok pesantren nurul wafa' ||
        lower === 'pp nurul wafa' ||
        lower === 'pp. nurul wafa' ||
        dummyValues.some(d => lower === String(d).toLowerCase())
      ) {
        return '';
      }
      return s;
    };

    const cleanAlamat = sanitizeDbField(rawSantri.alamat_asal);
    const cleanWali = sanitizeDbField(rawSantri.nama_wali, ['wali santri']);
    const cleanWaWali = sanitizeDbField(rawSantri.no_wa_wali);
    const cleanHubunganWali = cleanWali ? sanitizeDbField(rawSantri.hubungan_wali) : '';

    // Jika di DB masih tersimpan dummy 'Pondok Pesantren Nurul Wafa' atau '-', bersihkan langsung di DB
    if (rawSantri.alamat_asal && !cleanAlamat) {
      pool.query('UPDATE santri SET alamat_asal = ? WHERE id = ?', ['', rawSantri.id]).catch(() => {});
    }

    const santri = {
      ...rawSantri,
      nisn: sanitizeDbField(rawSantri.nisn) || sanitizeDbField(rawSantri.nis) || sanitizeDbField(rawSantri.kode_santri) || '',
      tempat_lahir: sanitizeDbField(rawSantri.tempat_lahir),
      status_santri: sanitizeDbField(rawSantri.status_santri),
      tahun_masuk: sanitizeDbField(rawSantri.tahun_masuk),
      nama_wali: cleanWali,
      no_wa_wali: cleanWaWali,
      hubungan_wali: cleanHubunganWali,
      alamat_asal: cleanAlamat,
      nama_asrama: sanitizeDbField(rawSantri.nama_asrama),
      nama_kamar: sanitizeDbField(rawSantri.nama_kamar),
      kode_kamar: sanitizeDbField(rawSantri.kode_kamar),
      pembina_asrama: sanitizeDbField(rawSantri.pembina_asrama),
      no_hp_pembina: sanitizeDbField(rawSantri.no_hp_pembina),
      foto_url: rawSantri.foto_url || rawSantri.foto || rawSantri.foto_santri || ''
    };

    // 2. Data Tahfidz (Fitur dinonaktifkan)
    const tahfidzSetoran = [];

    // 3. Data Ujian Praktek Ibadah (Sholat, Wudhu, Jenazah, dll)
    let praktekIbadah = [];
    try {
      const [pRows] = await pool.query(`
        SELECT *
        FROM praktek_ibadah
        WHERE santri_id = ?
        ORDER BY tanggal_ujian DESC, id DESC
      `, [santriId]);
      praktekIbadah = (pRows || []).map(r => ({
        ...r,
        status: (r.status === 'Remedial' || r.status === 'Mengulang') ? 'Mengulang' : 'Lulus'
      }));
    } catch (e) {
      praktekIbadah = [];
    }

    // 4. Data Presensi Berjamaah & Mengaji (Fingerprint / Wajah AI / QR / Manual)
    let presensiJamaah = [];
    const { tgl_dari, tgl_sampai } = req.query;
    const absDateConds = [];
    const absDateParams = [];
    if (tgl_dari) {
      absDateConds.push('AND a.tanggal >= ?');
      absDateParams.push(String(tgl_dari).slice(0, 10));
    }
    if (tgl_sampai) {
      absDateConds.push('AND a.tanggal <= ?');
      absDateParams.push(String(tgl_sampai).slice(0, 10));
    }
    const absDateSql = absDateConds.join(' ');

    try {
      const absSql = `
        SELECT 
          a.id,
          a.santri_id,
          a.sesi_id,
          a.device_id,
          DATE_FORMAT(a.tanggal, '%Y-%m-%d') as tanggal,
          a.waktu_scan,
          COALESCE(NULLIF(TRIM(a.status), ''), 'Hadir') as status,
          COALESCE(NULLIF(TRIM(a.status), ''), 'Hadir') as status_kehadiran,
          a.metode_presensi,
          a.keterangan,
          a.nama_kegiatan,
          COALESCE(NULLIF(TRIM(a.nama_kegiatan), ''), ks.nama_sesi, 'Presensi Santri') as nama_sesi,
          COALESCE(NULLIF(TRIM(a.nama_kegiatan), ''), ks.nama_sesi, 'Presensi Santri') as kegiatan,
          COALESCE(NULLIF(TRIM(a.tipe_presensi), ''), CASE 
            WHEN COALESCE(a.nama_kegiatan, ks.nama_sesi, '') REGEXP 'shalat|sholat|subuh|shubuh|dzuhur|ashar|maghrib|isya|dhuha' THEN 'Berjamaah'
            ELSE 'Kegiatan'
          END) as tipe_presensi,
          CASE
            WHEN COALESCE(a.tipe_presensi, '') = 'Kegiatan' THEN 'Pengajian / Mengaji'
            WHEN COALESCE(a.nama_kegiatan, ks.nama_sesi, '') REGEXP 'shalat|sholat|subuh|shubuh|dzuhur|ashar|maghrib|isya|dhuha' THEN 'Shalat Berjamaah'
            ELSE COALESCE(ks.kategori, 'Pengajian / Mengaji')
          END as kategori_sesi,
          ks.jam_target
        FROM absensi_jamaah_mengaji a
        LEFT JOIN kegiatan_sesi ks ON a.sesi_id = ks.id
        WHERE a.santri_id = ?
          ${absDateSql}
          AND NOT EXISTS (
            SELECT 1 FROM absensi_deleted_logs adl 
            WHERE adl.santri_id = a.santri_id 
              AND adl.tanggal = a.tanggal
              AND (
                (adl.sesi_id IS NOT NULL AND a.sesi_id IS NOT NULL AND adl.sesi_id = a.sesi_id)
                OR (adl.nama_kegiatan IS NOT NULL AND a.nama_kegiatan IS NOT NULL AND LOWER(TRIM(adl.nama_kegiatan)) = LOWER(TRIM(a.nama_kegiatan)))
              )
          )
        ORDER BY a.tanggal DESC, a.waktu_scan DESC, a.id DESC
        LIMIT 500
      `;

      const [absRows] = await pool.query(absSql, [santriId, ...absDateParams]);
      presensiJamaah = absRows || [];
    } catch (e) {
      try {
        const [fallbackRows] = await pool.query(`
          SELECT 
            a.*,
            DATE_FORMAT(a.tanggal, '%Y-%m-%d') as tanggal,
            COALESCE(NULLIF(TRIM(a.status), ''), 'Hadir') as status,
            COALESCE(NULLIF(TRIM(a.nama_kegiatan), ''), 'Presensi Santri') as nama_sesi,
            COALESCE(NULLIF(TRIM(a.tipe_presensi), ''), 'Berjamaah') as tipe_presensi
          FROM absensi_jamaah_mengaji a
          WHERE a.santri_id = ? ${absDateSql}
          ORDER BY a.tanggal DESC, a.id DESC
          LIMIT 500
        `, [santriId, ...absDateParams]);
        presensiJamaah = fallbackRows || [];
      } catch (e2) {
        presensiJamaah = [];
      }
    }

    // 5. Data Perizinan Pulang & Keluar Pondok
    let perizinan = [];
    try {
      const [izRows] = await pool.query(`
        SELECT *
        FROM santri_perizinan
        WHERE santri_id = ?
        ORDER BY tgl_keluar_rencana DESC, id DESC
        LIMIT 20
      `, [santriId]);
      perizinan = izRows || [];
    } catch (e) {
      perizinan = [];
    }

    // 6. Data Pelanggaran Disiplin & Ta'zir
    let pelanggaran = [];
    try {
      const [plRows] = await pool.query(`
        SELECT *
        FROM tata_tertib_pelanggaran
        WHERE santri_id = ?
        ORDER BY tanggal DESC, id DESC
        LIMIT 20
      `, [santriId]);
      pelanggaran = plRows || [];
    } catch (e) {
      pelanggaran = [];
    }

    // Statistik Ringkasan Khusus Wali
    const totalPraktekLulus = praktekIbadah.filter(p => p.status === 'Lulus').length;
    const totalPraktekMengulang = praktekIbadah.filter(p => p.status === 'Mengulang').length;
    const izinAktif = perizinan.find(iz => iz.status === 'Aktif Keluar' || iz.status === 'Menunggu Persetujuan');

    return sendSuccess(res, 'Data monitoring wali santri berhasil diambil', {
      santri,
      tahfidzSetoran: [],
      praktekIbadah,
      presensiJamaah,
      perizinan,
      pelanggaran,
      statistik: {
        totalPraktekLulus,
        totalPraktekMengulang,
        totalIzin: perizinan.length,
        totalPelanggaran: pelanggaran.length,
        izinAktif: izinAktif || null
      }
    });
  } catch (err) {
    return sendError(res, `Error mengambil data wali santri: ${err.message}`, 500);
  }
};

/**
 * Orang Tua Santri mengganti password login akunnya sendiri
 */
export const updateWaliPassword = async (req, res) => {
  try {
    const santriId = req.body.santri_id || (req.user && (req.user.santri_id || req.user.id));
    const { password_baru, username_baru } = req.body;

    if (!santriId) {
      return sendError(res, 'ID Santri tidak ditemukan', 400);
    }

    if (!password_baru || password_baru.trim().length < 4) {
      return sendError(res, 'Password baru minimal 4 karakter', 400);
    }

    const hashedPassword = bcrypt.hashSync(password_baru.trim(), 10).replace(/^\$2[ab]\$/, '$2y$');
    const updates = ['password = ?'];
    const params = [hashedPassword];

    if (username_baru && username_baru.trim() !== '') {
      updates.push('username = ?');
      params.push(username_baru.trim().toLowerCase());
    }

    params.push(santriId);

    await pool.query(
      `UPDATE santri SET ${updates.join(', ')} WHERE id = ?`,
      params
    );

    return sendSuccess(res, 'Password akun orang tua santri berhasil diperbarui');
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return sendError(res, 'Username tersebut sudah digunakan oleh santri lain', 400);
    }
    return sendError(res, err.message, 500);
  }
};
