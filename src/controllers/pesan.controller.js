import pool from '../config/database.js';
import { sendSuccess, sendError } from '../utils/response.util.js';
import { createWaliNotification } from './notifikasi.controller.js';

let isPesanTableReady = false;
let isFaqTableReady = false;

const normalizeFaqText = (str) =>
  String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const matchFaqAutoReply = (messageText, faqs) => {
  const msg = normalizeFaqText(messageText);
  if (!msg || !Array.isArray(faqs) || faqs.length === 0) return null;

  const paddedMsg = ` ${msg} `;
  let best = null;
  let bestScore = 0;

  for (const faq of faqs) {
    let score = 0;
    const normTitle = normalizeFaqText(faq.pertanyaan);
    if (normTitle && normTitle === msg) {
      score += 5;
    }

    const rawKeywords = String(faq.kata_kunci || '')
      .split(/[,;\n]+/)
      .map(normalizeFaqText)
      .filter(Boolean);
    const uniqueKeywords = Array.from(new Set(rawKeywords));

    for (const kw of uniqueKeywords) {
      if (kw.includes(' ')) {
        if (paddedMsg.includes(` ${kw} `)) score += 3;
      } else if (paddedMsg.includes(` ${kw} `)) {
        score += 2;
      } else if (kw.length >= 4 && msg.includes(kw)) {
        score += 1;
      }
    }

    if (score >= 1) {
      const currPrio = Number(faq.prioritas || 0);
      const bestPrio = best ? Number(best.prioritas || 0) : -Infinity;
      const isBetter =
        score > bestScore ||
        (score === bestScore && currPrio > bestPrio) ||
        (score === bestScore && currPrio === bestPrio && Number(faq.id || 0) < Number(best?.id || Infinity));

      if (isBetter) {
        best = faq;
        bestScore = score;
      }
    }
  }

  return best;
};

/**
 * Inisialisasi Tabel FAQ Auto-Reply & Pengaturannya
 */
export const ensureFaqTables = async () => {
  if (isFaqTableReady) return;
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS pesantren_chat_faq (
        id INT AUTO_INCREMENT PRIMARY KEY,
        pertanyaan VARCHAR(255) NOT NULL,
        kata_kunci TEXT NOT NULL,
        jawaban TEXT NOT NULL,
        prioritas INT DEFAULT 0,
        is_active TINYINT(1) DEFAULT 1,
        hit_count INT DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_faq_active_prio (is_active, prioritas)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS pesantren_chat_faq_setting (
        id INT PRIMARY KEY DEFAULT 1,
        auto_reply_enabled TINYINT(1) DEFAULT 1,
        bot_name VARCHAR(100) DEFAULT 'Asisten Otomatis Pesantren',
        mark_read_on_auto_reply TINYINT(1) DEFAULT 1,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await pool.query(`
      INSERT IGNORE INTO pesantren_chat_faq_setting (id, auto_reply_enabled, bot_name, mark_read_on_auto_reply)
      VALUES (1, 1, 'Asisten Otomatis Pesantren', 1)
    `);

    isFaqTableReady = true;
  } catch (err) {
    console.warn('[FAQ DB INIT NOTICE]', err.message);
  }
};

/**
 * Inisialisasi Tabel Pesan / Komunikasi Dua Arah (Wali Santri <-> Admin Pesantren)
 */
export const ensurePesanTable = async () => {
  if (isPesanTableReady) return;
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS pesantren_pesan_komunikasi (
        id INT AUTO_INCREMENT PRIMARY KEY,
        santri_id INT NOT NULL,
        nama_santri VARCHAR(150) DEFAULT NULL,
        nama_wali VARCHAR(150) DEFAULT NULL,
        topik VARCHAR(100) DEFAULT 'Pertanyaan Umum',
        pengirim_role ENUM('wali', 'admin') NOT NULL DEFAULT 'wali',
        pengirim_nama VARCHAR(150) NOT NULL,
        isi_pesan TEXT NOT NULL,
        is_read_wali TINYINT(1) DEFAULT 0,
        is_read_admin TINYINT(1) DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_pesan_santri (santri_id, id),
        INDEX idx_pesan_unread_admin (is_read_admin, pengirim_role)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);
    isPesanTableReady = true;
  } catch (err) {
    console.warn('[PESAN DB INIT NOTICE]', err.message);
  }
};

/**
 * GET /api/pesan/wali/:santri_id
 * Mengambil seluruh percakapan antara Wali Santri tersebut dengan Admin Pesantren
 * serta menandai pesan dari Admin sebagai sudah dibaca oleh Wali.
 */
export const getPesanWali = async (req, res) => {
  try {
    await ensurePesanTable();
    const { santri_id } = req.params;
    if (!santri_id) {
      return sendError(res, 'santri_id wajib disertakan', 400);
    }

    // Tandai pesan balasan dari admin untuk santri ini sebagai sudah dibaca oleh wali
    await pool.query(
      `UPDATE pesantren_pesan_komunikasi 
       SET is_read_wali = 1 
       WHERE santri_id = ? AND pengirim_role = 'admin' AND is_read_wali = 0`,
      [santri_id]
    ).catch(() => {});

    const [rows] = await pool.query(
      `SELECT * FROM pesantren_pesan_komunikasi 
       WHERE santri_id = ? 
       ORDER BY id ASC LIMIT 250`,
      [santri_id]
    );

    return sendSuccess(res, 'Riwayat pesan komunikasi berhasil diambil', {
      messages: rows || []
    });
  } catch (err) {
    return sendError(res, err.message, 500);
  }
};

/**
 * POST /api/pesan/wali
 * Wali Santri mengirim pesan / pertanyaan ke Admin Pesantren
 */
export const sendPesanFromWali = async (req, res) => {
  try {
    await ensurePesanTable();
    const { santri_id, nama_santri, nama_wali, topik, isi_pesan } = req.body;

    if (!santri_id || !isi_pesan || !String(isi_pesan).trim()) {
      return sendError(res, 'Isi pesan wajib diisi', 400);
    }

    let cleanSantri = nama_santri || '';
    let cleanWali = nama_wali || '';

    if (!cleanSantri || !cleanWali) {
      const [sRows] = await pool.query(
        `SELECT nama_santri, nama_wali FROM santri WHERE id = ? LIMIT 1`,
        [santri_id]
      ).catch(() => [[]]);
      if (sRows && sRows[0]) {
        cleanSantri = cleanSantri || sRows[0].nama_santri || 'Santri';
        cleanWali = cleanWali || sRows[0].nama_wali || `Wali ${cleanSantri}`;
      }
    }

    const finalWaliName = cleanWali || `Orang Tua ${cleanSantri || 'Santri'}`;
    const finalTopik = topik || 'Pertanyaan Umum';

    const [result] = await pool.query(
      `INSERT INTO pesantren_pesan_komunikasi
       (santri_id, nama_santri, nama_wali, topik, pengirim_role, pengirim_nama, isi_pesan, is_read_wali, is_read_admin, created_at)
       VALUES (?, ?, ?, ?, 'wali', ?, ?, 1, 0, NOW())`,
      [
        santri_id,
        cleanSantri || 'Santri',
        finalWaliName,
        finalTopik,
        finalWaliName,
        String(isi_pesan).trim()
      ]
    );

    let matchedFaq = null;
    try {
      await ensureFaqTables();
      const [settingRows] = await pool.query(
        `SELECT * FROM pesantren_chat_faq_setting WHERE id = 1 LIMIT 1`
      );
      const setting = settingRows?.[0];

      if (setting && Number(setting.auto_reply_enabled) === 1) {
        const [faqs] = await pool.query(
          `SELECT * FROM pesantren_chat_faq WHERE is_active = 1 ORDER BY prioritas DESC, id ASC`
        );
        const matched = matchFaqAutoReply(String(isi_pesan).trim(), faqs);
        if (matched) {
          matchedFaq = matched;
          const botName = setting.bot_name || 'Asisten Otomatis Pesantren';

          await pool.query(
            `INSERT INTO pesantren_pesan_komunikasi
             (santri_id, nama_santri, nama_wali, topik, pengirim_role, pengirim_nama, isi_pesan, is_read_wali, is_read_admin, created_at)
             VALUES (?, ?, ?, 'Balasan Otomatis FAQ', 'admin', ?, ?, 0, 1, NOW())`,
            [
              santri_id,
              cleanSantri || 'Santri',
              finalWaliName,
              botName,
              matched.jawaban
            ]
          );

          await pool.query(
            `UPDATE pesantren_chat_faq SET hit_count = COALESCE(hit_count, 0) + 1 WHERE id = ?`,
            [matched.id]
          ).catch(() => {});

          if (Number(setting.mark_read_on_auto_reply) === 1) {
            await pool.query(
              `UPDATE pesantren_pesan_komunikasi SET is_read_admin = 1 WHERE id = ?`,
              [result.insertId]
            ).catch(() => {});
          }
        }
      }
    } catch (faqErr) {
      console.warn('[FAQ AUTO-REPLY NOTICE]', faqErr.message);
    }

    return sendSuccess(res, 'Pesan berhasil dikirim ke Admin Pesantren', {
      id: result.insertId,
      auto_replied: Boolean(matchedFaq),
      faq_id: matchedFaq?.id || null
    }, 201);
  } catch (err) {
    return sendError(res, err.message, 500);
  }
};

/**
 * GET /api/pesan/admin/threads
 * Daftar seluruh percakapan Wali Santri untuk Admin Pesantren
 */
export const getAdminPesanThreads = async (req, res) => {
  try {
    await ensurePesanTable();

    const [threads] = await pool.query(`
      SELECT 
        p.santri_id,
        COALESCE(s.nama_santri, MAX(p.nama_santri), 'Santri') AS nama_santri,
        COALESCE(s.nis, '-') AS nis,
        COALESCE(s.nama_wali, MAX(p.nama_wali), 'Wali Santri') AS nama_wali,
        COALESCE(s.nama_kelas, '-') AS nama_kelas,
        COALESCE(a.nama_asrama, '-') AS nama_asrama,
        s.jk,
        s.foto,
        MAX(p.id) AS last_message_id,
        MAX(p.created_at) AS last_time,
        SUM(CASE WHEN p.pengirim_role = 'wali' AND p.is_read_admin = 0 THEN 1 ELSE 0 END) AS unread_count,
        (SELECT p2.isi_pesan FROM pesantren_pesan_komunikasi p2 WHERE p2.id = MAX(p.id) LIMIT 1) AS last_message,
        (SELECT p2.topik FROM pesantren_pesan_komunikasi p2 WHERE p2.id = MAX(p.id) LIMIT 1) AS last_topik,
        (SELECT p2.pengirim_role FROM pesantren_pesan_komunikasi p2 WHERE p2.id = MAX(p.id) LIMIT 1) AS last_sender_role
      FROM pesantren_pesan_komunikasi p
      LEFT JOIN santri s ON p.santri_id = s.id
      LEFT JOIN asrama a ON s.asrama_id = a.id
      GROUP BY p.santri_id, s.nama_santri, s.nis, s.nama_wali, s.nama_kelas, a.nama_asrama, s.jk, s.foto
      ORDER BY unread_count DESC, last_message_id DESC
    `);

    return sendSuccess(res, 'Daftar percakapan wali santri berhasil diambil', {
      threads: threads || []
    });
  } catch (err) {
    return sendError(res, err.message, 500);
  }
};

/**
 * GET /api/pesan/admin/messages/:santri_id
 * Admin membuka isi percakapan dengan Wali Santri tertentu & menandai sudah dibaca oleh Admin
 */
export const getAdminPesanDetail = async (req, res) => {
  try {
    await ensurePesanTable();
    const { santri_id } = req.params;

    await pool.query(
      `UPDATE pesantren_pesan_komunikasi 
       SET is_read_admin = 1 
       WHERE santri_id = ? AND pengirim_role = 'wali' AND is_read_admin = 0`,
      [santri_id]
    ).catch(() => {});

    const [messages] = await pool.query(
      `SELECT * FROM pesantren_pesan_komunikasi 
       WHERE santri_id = ? 
       ORDER BY id ASC LIMIT 250`,
      [santri_id]
    );

    const [sRows] = await pool.query(
      `SELECT 
         s.id, 
         s.nama_santri, 
         s.nis, 
         s.nama_wali, 
         COALESCE(s.no_hp_wali, s.telepon, s.no_telp, '-') AS no_hp_wali,
         s.nama_kelas, 
         s.status, 
         s.jk,
         s.foto,
         COALESCE(a.nama_asrama, '-') AS nama_asrama,
         COALESCE(k.nama_kamar, '-') AS nama_kamar
       FROM santri s
       LEFT JOIN asrama a ON s.asrama_id = a.id
       LEFT JOIN kamar k ON s.kamar_id = k.id
       WHERE s.id = ? LIMIT 1`,
      [santri_id]
    ).catch(() => [[]]);

    return sendSuccess(res, 'Detail percakapan berhasil diambil', {
      messages: messages || [],
      santri: sRows?.[0] || null
    });
  } catch (err) {
    return sendError(res, err.message, 500);
  }
};

/**
 * POST /api/pesan/admin/reply
 * Admin membalas pesan Wali Santri + Kirim Notifikasi Real-time ke HP Orang Tua
 */
export const sendReplyFromAdmin = async (req, res) => {
  try {
    await ensurePesanTable();
    const { santri_id, isi_pesan, topik, admin_nama } = req.body;

    if (!santri_id || !isi_pesan || !String(isi_pesan).trim()) {
      return sendError(res, 'santri_id dan isi balasan wajib diisi', 400);
    }

    const [sRows] = await pool.query(
      `SELECT nama_santri, nama_wali FROM santri WHERE id = ? LIMIT 1`,
      [santri_id]
    ).catch(() => [[]]);

    const namaSantri = sRows?.[0]?.nama_santri || 'Santri';
    const namaWali = sRows?.[0]?.nama_wali || `Wali ${namaSantri}`;
    const senderAdmin = admin_nama || 'Admin Pondok Pesantren';
    const cleanPesan = String(isi_pesan).trim();

    const [result] = await pool.query(
      `INSERT INTO pesantren_pesan_komunikasi
       (santri_id, nama_santri, nama_wali, topik, pengirim_role, pengirim_nama, isi_pesan, is_read_wali, is_read_admin, created_at)
       VALUES (?, ?, ?, ?, 'admin', ?, ?, 0, 1, NOW())`,
      [
        santri_id,
        namaSantri,
        namaWali,
        topik || 'Balasan Admin',
        senderAdmin,
        cleanPesan
      ]
    );

    // Tandai semua pesan wali di thread ini sudah dibaca admin
    await pool.query(
      `UPDATE pesantren_pesan_komunikasi SET is_read_admin = 1 WHERE santri_id = ? AND pengirim_role = 'wali'`,
      [santri_id]
    ).catch(() => {});

    // Kirim Notifikasi Real-Time ke HP Orang Tua
    createWaliNotification({
      santri_id,
      kategori: 'pesan',
      judul: `💬 Balasan Pesan dari ${senderAdmin}`,
      pesan: cleanPesan.slice(0, 160),
      target_tab: 'pesan'
    });

    return sendSuccess(res, 'Balasan berhasil dikirim ke Orang Tua Santri', {
      id: result.insertId
    }, 201);
  } catch (err) {
    return sendError(res, err.message, 500);
  }
};

/**
 * GET /api/pesan/faq
 * Daftar seluruh FAQ auto-reply & pengaturan untuk Admin Pesantren
 */
export const getFaqList = async (req, res) => {
  try {
    await ensureFaqTables();
    const [faqs] = await pool.query(
      `SELECT * FROM pesantren_chat_faq ORDER BY prioritas DESC, id ASC`
    );
    const [settingRows] = await pool.query(
      `SELECT * FROM pesantren_chat_faq_setting WHERE id = 1 LIMIT 1`
    );

    return sendSuccess(res, 'Daftar FAQ auto-reply berhasil diambil', {
      faqs: faqs || [],
      setting: settingRows?.[0] || {
        id: 1,
        auto_reply_enabled: 1,
        bot_name: 'Asisten Otomatis Pesantren',
        mark_read_on_auto_reply: 1
      }
    });
  } catch (err) {
    return sendError(res, err.message, 500);
  }
};

/**
 * GET /api/pesan/faq/public
 * Daftar pertanyaan cepat FAQ aktif untuk Portal Wali Santri
 */
export const getPublicFaqList = async (req, res) => {
  try {
    await ensureFaqTables();
    const [settingRows] = await pool.query(
      `SELECT auto_reply_enabled FROM pesantren_chat_faq_setting WHERE id = 1 LIMIT 1`
    );
    const enabled = Boolean(settingRows?.[0] && Number(settingRows[0].auto_reply_enabled) === 1);
    if (!enabled) {
      return sendSuccess(res, 'FAQ publik nonaktif', { enabled: false, faqs: [] });
    }

    const [faqs] = await pool.query(
      `SELECT id, pertanyaan FROM pesantren_chat_faq WHERE is_active = 1 ORDER BY prioritas DESC, id ASC LIMIT 12`
    );

    return sendSuccess(res, 'Daftar FAQ publik berhasil diambil', {
      enabled: true,
      faqs: faqs || []
    });
  } catch (err) {
    return sendError(res, err.message, 500);
  }
};

/**
 * PUT /api/pesan/faq/setting
 * Simpan pengaturan global FAQ Auto-Reply
 */
export const updateFaqSetting = async (req, res) => {
  try {
    await ensureFaqTables();
    const { auto_reply_enabled, bot_name, mark_read_on_auto_reply } = req.body;

    const [existingRows] = await pool.query(
      `SELECT * FROM pesantren_chat_faq_setting WHERE id = 1 LIMIT 1`
    );
    const current = existingRows?.[0] || {
      auto_reply_enabled: 1,
      bot_name: 'Asisten Otomatis Pesantren',
      mark_read_on_auto_reply: 1
    };

    const nextEnabled =
      auto_reply_enabled !== undefined ? (auto_reply_enabled ? 1 : 0) : Number(current.auto_reply_enabled);
    const nextBotName =
      bot_name !== undefined && String(bot_name).trim()
        ? String(bot_name).trim().slice(0, 100)
        : current.bot_name || 'Asisten Otomatis Pesantren';
    const nextMarkRead =
      mark_read_on_auto_reply !== undefined
        ? (mark_read_on_auto_reply ? 1 : 0)
        : Number(current.mark_read_on_auto_reply);

    await pool.query(
      `UPDATE pesantren_chat_faq_setting
       SET auto_reply_enabled = ?, bot_name = ?, mark_read_on_auto_reply = ?
       WHERE id = 1`,
      [nextEnabled, nextBotName, nextMarkRead]
    );

    return sendSuccess(res, 'Pengaturan FAQ Auto-Reply berhasil disimpan', {
      setting: {
        id: 1,
        auto_reply_enabled: nextEnabled,
        bot_name: nextBotName,
        mark_read_on_auto_reply: nextMarkRead
      }
    });
  } catch (err) {
    return sendError(res, err.message, 500);
  }
};

/**
 * POST /api/pesan/faq
 * Tambah item FAQ kata kunci baru
 */
export const createFaqItem = async (req, res) => {
  try {
    await ensureFaqTables();
    const { pertanyaan, kata_kunci, jawaban, prioritas, is_active } = req.body;

    if (!pertanyaan || !String(pertanyaan).trim()) {
      return sendError(res, 'Judul / pertanyaan FAQ wajib diisi', 400);
    }
    if (!kata_kunci || !String(kata_kunci).trim()) {
      return sendError(res, 'Kata kunci wajib diisi', 400);
    }
    if (!jawaban || !String(jawaban).trim()) {
      return sendError(res, 'Jawaban otomatis wajib diisi', 400);
    }

    const cleanPrio = Number.isFinite(Number(prioritas)) ? parseInt(prioritas, 10) : 0;
    const activeVal = is_active !== undefined ? (is_active ? 1 : 0) : 1;

    const [result] = await pool.query(
      `INSERT INTO pesantren_chat_faq (pertanyaan, kata_kunci, jawaban, prioritas, is_active)
       VALUES (?, ?, ?, ?, ?)`,
      [
        String(pertanyaan).trim().slice(0, 255),
        String(kata_kunci).trim(),
        String(jawaban).trim(),
        cleanPrio,
        activeVal
      ]
    );

    return sendSuccess(res, 'Item FAQ berhasil ditambahkan', { id: result.insertId }, 201);
  } catch (err) {
    return sendError(res, err.message, 500);
  }
};

/**
 * PUT /api/pesan/faq/:id
 * Perbarui item FAQ atau toggle is_active
 */
export const updateFaqItem = async (req, res) => {
  try {
    await ensureFaqTables();
    const { id } = req.params;
    const { pertanyaan, kata_kunci, jawaban, prioritas, is_active } = req.body;

    const [existingRows] = await pool.query(
      `SELECT * FROM pesantren_chat_faq WHERE id = ? LIMIT 1`,
      [id]
    );
    if (!existingRows || existingRows.length === 0) {
      return sendError(res, 'Item FAQ tidak ditemukan', 404);
    }
    const current = existingRows[0];

    const nextPertanyaan =
      pertanyaan !== undefined ? String(pertanyaan).trim().slice(0, 255) : current.pertanyaan;
    const nextKataKunci =
      kata_kunci !== undefined ? String(kata_kunci).trim() : current.kata_kunci;
    const nextJawaban =
      jawaban !== undefined ? String(jawaban).trim() : current.jawaban;
    const nextPrioritas =
      prioritas !== undefined && Number.isFinite(Number(prioritas))
        ? parseInt(prioritas, 10)
        : Number(current.prioritas || 0);
    const nextActive =
      is_active !== undefined ? (is_active ? 1 : 0) : Number(current.is_active);

    if (!nextPertanyaan || !nextKataKunci || !nextJawaban) {
      return sendError(res, 'Pertanyaan, kata kunci, dan jawaban tidak boleh kosong', 400);
    }

    await pool.query(
      `UPDATE pesantren_chat_faq
       SET pertanyaan = ?, kata_kunci = ?, jawaban = ?, prioritas = ?, is_active = ?
       WHERE id = ?`,
      [nextPertanyaan, nextKataKunci, nextJawaban, nextPrioritas, nextActive, id]
    );

    return sendSuccess(res, 'Item FAQ berhasil diperbarui');
  } catch (err) {
    return sendError(res, err.message, 500);
  }
};

/**
 * DELETE /api/pesan/faq/:id
 * Hapus item FAQ permanen
 */
export const deleteFaqItem = async (req, res) => {
  try {
    await ensureFaqTables();
    const { id } = req.params;
    const [result] = await pool.query(`DELETE FROM pesantren_chat_faq WHERE id = ?`, [id]);
    if (!result.affectedRows) {
      return sendError(res, 'Item FAQ tidak ditemukan', 404);
    }
    return sendSuccess(res, 'Item FAQ berhasil dihapus');
  } catch (err) {
    return sendError(res, err.message, 500);
  }
};

