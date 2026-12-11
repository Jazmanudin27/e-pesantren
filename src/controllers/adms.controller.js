import pool from "../config/database.js";
import {
  createWaliNotification,
  buildAbsensiNotifText,
} from "./notifikasi.controller.js";
import { resolveActiveShalatBerjamaahSesi } from "./absensi.controller.js";
import { deactivateHaidForSantri } from "./haid.controller.js";

/**
 * Controller Resmi untuk Integrasi Mesin Fingerprint (Protokol ADMS / Cloud Server ZKTeco & Solution)
 * Mendukung Mesin Solution MP340, X100C, Fingerspot, dan mesin ZKTeco OEM lainnya.
 */

// Ensure tabel antrean perintah ADMS dan relasi santri-mesin
export const ensureAdmsTables = async () => {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS adms_command_queue (
        id INT AUTO_INCREMENT PRIMARY KEY,
        sn_device VARCHAR(50) DEFAULT NULL,
        command TEXT NOT NULL,
        status ENUM('PENDING', 'SENT', 'SUCCESS', 'FAILED') DEFAULT 'PENDING',
        return_code INT DEFAULT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_status (status),
        INDEX idx_sn (sn_device)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS fingerprint_device_users (
        id INT AUTO_INCREMENT PRIMARY KEY,
        sn_device VARCHAR(50) NOT NULL,
        santri_id INT NOT NULL,
        pin VARCHAR(50) NOT NULL,
        status ENUM('ENROLLED', 'PENDING', 'DELETED') DEFAULT 'ENROLLED',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_device_santri (sn_device, santri_id),
        INDEX idx_sn (sn_device),
        INDEX idx_santri (santri_id),
        INDEX idx_status (status)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // Tabel penyimpan biometric sidik jari (FP Template) yang didaftarkan santri di mesin manapun
    await pool.query(`
      CREATE TABLE IF NOT EXISTS santri_fingerprint_templates (
        id INT AUTO_INCREMENT PRIMARY KEY,
        santri_id INT DEFAULT NULL,
        pin VARCHAR(50) NOT NULL,
        finger_id INT DEFAULT 0,
        size INT DEFAULT 0,
        valid INT DEFAULT 1,
        template_data MEDIUMTEXT NOT NULL,
        source_sn VARCHAR(50) DEFAULT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_pin_finger (pin, finger_id),
        INDEX idx_pin (pin),
        INDEX idx_santri (santri_id),
        INDEX idx_source (source_sn)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);
  } catch (err) {
    console.warn("[ADMS] Init table queue notice:", err.message);
  }
};

// 1. Handshake & Inisialisasi Opsi Mesin
export const handleAdmsHandshake = async (req, res) => {
  await ensureAdmsTables();
  const sn = req.query.SN || req.query.sn || "UNKNOWN";
  console.log(`[ADMS CLOUD] Handshake diterima dari mesin SN: ${sn}`);

  // Catat atau perbarui status mesin di database
  try {
    const [existing] = await pool.query(
      "SELECT id, nama_device FROM fingerprint_device WHERE sn_device = ?",
      [sn],
    );
    if (existing.length === 0) {
      const [countRows] = await pool.query(
        "SELECT COUNT(*) as total FROM fingerprint_device",
      );
      const urutan = (countRows[0]?.total || 0) + 1;
      await pool.query(
        `
        INSERT INTO fingerprint_device (nama_device, sn_device, ip_address, port, lokasi, peruntukan, status_koneksi)
        VALUES (?, ?, ?, 80, 'Lokasi Pesantren', 'Semua', 'Online')
      `,
        [`Mesin MP340 #${urutan} (${sn})`, sn, req.ip || "Cloud ADMS"],
      );
    } else {
      await pool.query(
        `
        UPDATE fingerprint_device 
        SET status_koneksi = 'Online', updated_at = NOW() 
        WHERE id = ?
      `,
        [existing[0].id],
      );
    }
  } catch (err) {
    console.warn("[ADMS] Notice check device:", err.message);
  }

  // Waktu WIB server (UTC+7)
  const now = new Date();
  const utc = now.getTime() + (now.getTimezoneOffset() * 60000);
  const wibDate = new Date(utc + (7 * 3600000));
  const pad = (n) => String(n).padStart(2, "0");
  const nowWibStr = `${wibDate.getFullYear()}-${pad(wibDate.getMonth() + 1)}-${pad(wibDate.getDate())} ${pad(wibDate.getHours())}:${pad(wibDate.getMinutes())}:${pad(wibDate.getSeconds())}`;

  // Response spesifikasi standar ZKTeco ADMS Push Protocol dengan Sinkronisasi Waktu WIB
  const responseText = `GET OPTION FROM: ${sn}
DateTime=${nowWibStr}
ServerVersion=3.1.1
TimeZone=7
ATTLOGStamp=None
OPERLOGStamp=None
ATTPHOTOStamp=None
ErrorDelay=30
Delay=10
TransTimes=00:00;14:05
TransInterval=1
TransFlag=TransData AttLog\tOpLog\tAttPhoto\tEnrollUser\tChgUser\tEnrollFP\tChgFP\tFPImag\tFACE\tUserPic
Realtime=1
Encrypt=0
`;

  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  return res.status(200).send(responseText);
};

// 2. Menerima Log Absensi Realtime dari Mesin (Tabel ATTLOG)
export const handleAdmsPushData = async (req, res) => {
  const sn = req.query.SN || req.query.sn || "UNKNOWN";
  const table = (
    req.query.table ||
    req.query.tablename ||
    req.query.TableName ||
    ""
  ).toUpperCase();

  let rawBody = "";
  if (typeof req.body === "string") {
    rawBody = req.body;
  } else if (Buffer.isBuffer(req.body)) {
    rawBody = req.body.toString("utf8");
  } else if (req.body && typeof req.body === "object") {
    const keys = Object.keys(req.body);
    if (keys.length > 0 && req.body[keys[0]] === "") {
      rawBody = keys.join("\n");
    } else {
      rawBody = Object.entries(req.body)
        .map(([k, v]) => (v ? `${k}\t${v}` : k))
        .join("\n");
    }
  }

  console.log(
    `[ADMS PUSH] Mesin ${sn} mengirim data (Tabel: ${table || "DEFAULT"}, Length: ${rawBody.length})`,
  );

  // Tangkap payload pendaftaran Sidik Jari (FINGERPRINT TEMPLATE: FPTMP / BIODATA / FP)
  if (
    table.includes("FPTMP") ||
    table.includes("FP") ||
    table.includes("BIODATA") ||
    rawBody.includes("TMP=") ||
    rawBody.includes("PIN=")
  ) {
    if (rawBody.includes("TMP=") || table.includes("FPTMP")) {
      try {
        const fpLines = rawBody
          .split(/\r?\n/)
          .filter((l) => l.trim().length > 0);
        let syncedCount = 0;

        for (const fLine of fpLines) {
          // Format umum ZKTeco ADMS FP: PIN=2601180\tFID=0\tSize=512\tValid=1\tTMP=base64...
          const pinMatch = fLine.match(/PIN=([^\t\r\n]+)/);
          const fidMatch = fLine.match(/FID=(\d+)/);
          const sizeMatch = fLine.match(/Size=(\d+)/);
          const validMatch = fLine.match(/Valid=(\d+)/);
          const tmpMatch = fLine.match(/TMP=([^\t\r\n]+)/);

          if (pinMatch && tmpMatch) {
            const pinVal = pinMatch[1].trim();
            const fidVal = fidMatch ? parseInt(fidMatch[1], 10) : 0;
            const sizeVal = sizeMatch ? parseInt(sizeMatch[1], 10) : 0;
            const validVal = validMatch ? parseInt(validMatch[1], 10) : 1;
            const tmpVal = tmpMatch[1].trim();

            // Hubungkan dengan santri_id
            const [sRow] = await pool
              .query(
                "SELECT id FROM santri WHERE fingerprint_pin = ? OR nis = ? OR id = ? LIMIT 1",
                [pinVal, pinVal, pinVal],
              )
              .catch(() => [[]]);
            const sId = sRow && sRow.length > 0 ? sRow[0].id : null;

            // Simpan ke santri_fingerprint_templates
            await pool.query(
              `
              INSERT INTO santri_fingerprint_templates 
              (santri_id, pin, finger_id, size, valid, template_data, source_sn)
              VALUES (?, ?, ?, ?, ?, ?, ?)
              ON DUPLICATE KEY UPDATE 
                santri_id = VALUES(santri_id),
                size = VALUES(size),
                valid = VALUES(valid),
                template_data = VALUES(template_data),
                source_sn = VALUES(source_sn),
                updated_at = NOW()
            `,
              [sId, pinVal, fidVal, sizeVal, validVal, tmpVal, sn],
            );

            // OTOMATIS SINKRONKAN KE MESIN LAIN:
            // Cari mesin lain yang terpasang di sistem (selain mesin pengirim)
            const [otherDevs] = await pool
              .query(
                "SELECT DISTINCT sn_device FROM fingerprint_device WHERE sn_device IS NOT NULL AND sn_device != '' AND sn_device != ?",
                [sn],
              )
              .catch(() => [[]]);

            for (const oDev of otherDevs || []) {
              const cmdFP = `DATA FP PIN=${pinVal}\tFID=${fidVal}\tSize=${sizeVal}\tValid=${validVal}\tTMP=${tmpVal}`;
              await pool
                .query(
                  "INSERT INTO adms_command_queue (sn_device, command, status) VALUES (?, ?, 'PENDING')",
                  [oDev.sn_device, cmdFP],
                )
                .catch(() => {});

              if (sId) {
                await pool
                  .query(
                    `
                  INSERT INTO fingerprint_device_users (sn_device, santri_id, pin, status)
                  VALUES (?, ?, ?, 'ENROLLED')
                  ON DUPLICATE KEY UPDATE status = 'ENROLLED', pin = VALUES(pin)
                `,
                    [oDev.sn_device, sId, pinVal],
                  )
                  .catch(() => {});
              }
            }
            syncedCount++;
          }
        }

        if (syncedCount > 0) {
          console.log(
            `[ADMS AUTO-SYNC FP] Berhasil menangkap dan menyinkronkan ${syncedCount} sidik jari dari mesin ${sn} ke mesin lainnya.`,
          );
          res.setHeader("Content-Type", "text/plain; charset=utf-8");
          return res.status(200).send(`OK: ${syncedCount}\n`);
        }
      } catch (fpErr) {
        console.error("[ADMS FP SYNC ERR]", fpErr.message);
      }
    }
  }

  // Jika eksplisit bukan ATTLOG (misal OPERLOG/config), balas OK
  if (table && !table.includes("ATTLOG")) {
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    return res.status(200).send("OK\n");
  }

  if (!rawBody || rawBody.trim() === "") {
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    return res.status(200).send("OK\n");
  }

  // Ambil ID Device
  let deviceId = 1;
  try {
    const [devRows] = await pool.query(
      "SELECT id FROM fingerprint_device WHERE sn_device = ? LIMIT 1",
      [sn],
    );
    if (devRows && devRows.length > 0) {
      deviceId = devRows[0].id;
    }
    // Update status mesin jadi Online
    await pool
      .query(
        "UPDATE fingerprint_device SET status_koneksi = 'Online', updated_at = NOW() WHERE sn_device = ?",
        [sn],
      )
      .catch(() => {});
  } catch (eDev) {}

  // Parse baris log absensi
  const lines = rawBody.split(/\r?\n/).filter((l) => l.trim().length > 0);
  let processedCount = 0;
  const nowAdms = new Date();
  const wibAdms = new Date(
    nowAdms.getTime() + nowAdms.getTimezoneOffset() * 60000 + 7 * 3600000,
  );
  const todayWibStr = `${wibAdms.getFullYear()}-${String(wibAdms.getMonth() + 1).padStart(2, "0")}-${String(wibAdms.getDate()).padStart(2, "0")}`;

  for (const line of lines) {
    let pin = "";
    let tanggalScan = "";
    let waktuScan = "";

    // Regex mencocokkan format: PIN (angka/teks) lalu Tanggal (YYYY-MM-DD) lalu Jam (HH:mm:ss)
    const match = line.match(
      /(\S+)\s+(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}:\d{2})/,
    );
    if (match) {
      pin = match[1].trim();
      tanggalScan = match[2].trim();
      waktuScan = match[3].trim();
    } else {
      const cols = line.split(/[\t\s]+/);
      if (cols.length >= 3 && cols[1].includes("-") && cols[2].includes(":")) {
        pin = cols[0].trim();
        tanggalScan = cols[1].trim();
        waktuScan = cols[2].trim();
      } else {
        continue;
      }
    }

    if (!pin) continue;

    try {
      // 1. Cari santri berdasarkan ID santri (prioritas utama), fingerprint_pin, atau NIS
      const [santriRows] = await pool.query(
        `
        SELECT id, nama_santri, nis, fingerprint_pin 
        FROM santri 
        WHERE id = ? OR fingerprint_pin = ? OR nis = ? 
        ORDER BY CASE WHEN id = ? THEN 1 ELSE 2 END
        LIMIT 1
      `,
        [pin, pin, pin, pin],
      );

      if (!santriRows || santriRows.length === 0) {
        console.warn(
          `[ADMS] PIN ${pin} dari mesin ${sn} tidak cocok dengan santri manapun di database.`,
        );
        continue;
      }

      const santri = santriRows[0];

      // 2. Otomatis Pilih Sesi Shalat Berjamaah Berdasarkan Jam Scan & Setting Jadwal Shalat Berjamaah
      const autoSesi = await resolveActiveShalatBerjamaahSesi(waktuScan);
      const sesiId = autoSesi?.id || 1;
      const namaSesiAktif = autoSesi?.nama_sesi || "Shalat Berjamaah";
      const tipePresensi = "Berjamaah";
      let statusKehadiran = "Hadir";
      if (
        autoSesi?.jam_toleransi_telat &&
        waktuScan > String(autoSesi.jam_toleransi_telat)
      ) {
        statusKehadiran = "Hadir";
      }

      // 3. Cek apakah log untuk santri & tanggal ini sudah pernah dihapus oleh Admin
      const [isDeleted] = await pool
        .query(
          `
        SELECT id FROM absensi_deleted_logs 
        WHERE santri_id = ? AND tanggal = ? 
        LIMIT 1
      `,
          [santri.id, tanggalScan],
        )
        .catch(() => [[]]);

      if (isDeleted && isDeleted.length > 0) {
        console.log(
          `[ADMS SKIP] Log ${santri.nama_santri} (PIN: ${pin}) tanggal ${tanggalScan} jam ${waktuScan} dilewati karena telah dihapus oleh Admin.`,
        );
        continue;
      }

      // Otomatis nonaktifkan status haid jika santriwati scan hari ini di mesin fingerprint
      if (tanggalScan === todayWibStr) {
        deactivateHaidForSantri(
          santri.id,
          `Auto Mesin Fingerprint (SN: ${sn})`,
        ).catch(() => {});
      }

      // 4. Simpan atau Update ke Tabel absensi_jamaah_mengaji dengan Kategori Berjamaah Otomatis (Idempoten)
      const [existingLog] = await pool.query(
        `
        SELECT id FROM absensi_jamaah_mengaji 
        WHERE tanggal = ? AND santri_id = ? AND (
          sesi_id = ? OR LOWER(TRIM(COALESCE(nama_kegiatan, ''))) = LOWER(TRIM(?))
        )
        LIMIT 1
      `,
        [tanggalScan, santri.id, sesiId, namaSesiAktif],
      );

      const keterangan = `Scan Fingerprint Mesin MP340 (SN: ${sn}) - ${namaSesiAktif}`;
      const isNewLog = !(existingLog && existingLog.length > 0);

      if (existingLog && existingLog.length > 0) {
        try {
          await pool.query(
            `
            UPDATE absensi_jamaah_mengaji 
            SET status = ?, waktu_scan = ?, device_id = ?, metode_presensi = 'Fingerprint', nama_kegiatan = ?, tipe_presensi = ?, keterangan = ?
            WHERE id = ?
          `,
            [
              statusKehadiran,
              waktuScan,
              deviceId,
              namaSesiAktif,
              tipePresensi,
              keterangan,
              existingLog[0].id,
            ],
          );
        } catch (errUp) {
          await pool.query(
            `
            UPDATE absensi_jamaah_mengaji 
            SET status = ?, waktu_scan = ?, device_id = ?, keterangan = ?
            WHERE id = ?
          `,
            [
              statusKehadiran,
              waktuScan,
              deviceId,
              keterangan,
              existingLog[0].id,
            ],
          );
        }
      } else {
        try {
          await pool.query(
            `
            INSERT INTO absensi_jamaah_mengaji 
            (tanggal, sesi_id, nama_kegiatan, tipe_presensi, santri_id, waktu_scan, status, device_id, metode_presensi, keterangan)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Fingerprint', ?)
          `,
            [
              tanggalScan,
              sesiId,
              namaSesiAktif,
              tipePresensi,
              santri.id,
              waktuScan,
              statusKehadiran,
              deviceId,
              keterangan,
            ],
          );
        } catch (errIns) {
          await pool.query(
            `
            INSERT INTO absensi_jamaah_mengaji 
            (tanggal, sesi_id, santri_id, waktu_scan, status, device_id, keterangan)
            VALUES (?, ?, ?, ?, ?, ?, ?)
          `,
            [
              tanggalScan,
              sesiId,
              santri.id,
              waktuScan,
              statusKehadiran,
              deviceId,
              keterangan,
            ],
          );
        }
      }

      processedCount++;
      if (isNewLog && tanggalScan === todayWibStr) {
        const notifCopy = buildAbsensiNotifText({
          namaSantri: santri.nama_santri,
          kegiatan: namaSesiAktif,
          status: statusKehadiran,
          waktu: waktuScan,
        });
        createWaliNotification({
          santri_id: santri.id,
          kategori: "absensi",
          judul: notifCopy.judul,
          pesan: notifCopy.pesan,
          target_tab: "absensi",
          replaceRecentSameCategory: true,
        });
      }
      console.log(
        `[ADMS SUCCESS] ${santri.nama_santri} (PIN: ${pin}) berhasil presensi jam ${waktuScan}!`,
      );
    } catch (lineErr) {
      console.error(
        `[ADMS ERROR] Gagal proses baris "${line}":`,
        lineErr.message,
      );
    }
  }

  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  return res.status(200).send(`OK: ${processedCount}\n`);
};

// 3. Heartbeat & Polling Perintah Mesin (Server kirim perintah / data santri ke mesin)
export const handleAdmsGetRequest = async (req, res) => {
  const sn = req.query.SN || req.query.sn || "";
  try {
    await ensureAdmsTables();
    if (sn) {
      await pool
        .query(
          "UPDATE fingerprint_device SET status_koneksi = 'Online', updated_at = NOW() WHERE sn_device = ?",
          [sn],
        )
        .catch(() => {});
    }
    // Ambil antrean perintah pending untuk SN ini atau broadcast
    const [pendingCmds] = await pool.query(
      `
      SELECT id, command FROM adms_command_queue 
      WHERE status = 'PENDING' AND (sn_device = ? OR sn_device IS NULL OR sn_device = '')
      ORDER BY id ASC LIMIT 5
    `,
      [sn],
    );

    if (pendingCmds && pendingCmds.length > 0) {
      let responseBody = "";
      const ids = [];
      for (const cmd of pendingCmds) {
        responseBody += `C:${cmd.id}:${cmd.command}\n`;
        ids.push(cmd.id);
      }
      await pool.query(
        `UPDATE adms_command_queue SET status = 'SENT' WHERE id IN (?)`,
        [ids],
      );
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      return res.status(200).send(responseBody);
    }
  } catch (err) {
    console.error("[ADMS GETREQUEST ERR]", err.message);
  }

  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  return res.status(200).send("OK\n");
};

// 4. Konfirmasi Penerimaan & Eksekusi Perintah oleh Mesin
export const handleAdmsDeviceCmd = async (req, res) => {
  const rawBody =
    typeof req.body === "string" ? req.body : JSON.stringify(req.body);
  try {
    await ensureAdmsTables();
    const params = new URLSearchParams(rawBody.trim());
    const cmdId = params.get("ID");
    const retCode = params.get("Return");
    if (cmdId) {
      const status = retCode === "0" || retCode === 0 ? "SUCCESS" : "FAILED";
      await pool.query(
        `
        UPDATE adms_command_queue 
        SET status = ?, return_code = ?, updated_at = NOW() 
        WHERE id = ?
      `,
        [status, retCode || 0, cmdId],
      );
      console.log(
        `[ADMS CMD ACK] Perintah ID ${cmdId} dieksekusi mesin dengan status: ${status} (Code: ${retCode})`,
      );
    }
  } catch (e) {
    console.error("[ADMS DEVICECMD ERR]", e.message);
  }

  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  return res.status(200).send("OK\n");
};

// 5. REST API: Antrekan Sinkronisasi Data Santri dari Server ke Mesin (Multi-Mesin / Banyak Mesin)
export const queuePushSantriToDevice = async (req, res) => {
  try {
    await ensureAdmsTables();
    const { sn_device, santri_id, jk } = req.body;

    // Filter santri aktif (kolom jenis kelamin di database adalah 'jk' (L/P), status aktif adalah status != 'Alumni'/'Boyong')
    let query = `
      SELECT id, nis, nama_santri, fingerprint_pin, jk 
      FROM santri 
      WHERE (status = 'Aktif' OR status IS NULL OR status = '')
        AND (status NOT IN ('Alumni', 'Boyong'))
    `;
    const params = [];
    if (santri_id) {
      query += ` AND id = ?`;
      params.push(santri_id);
    }
    if (jk) {
      query += ` AND jk = ?`;
      params.push(jk);
    }

    const [santriList] = await pool.query(query, params);
    if (!santriList || santriList.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Tidak ada data santri aktif untuk dikirim",
      });
    }

    // Tentukan target Serial Number mesin (prioritaskan mesin yang berstatus Online)
    let targetSNs = [];
    if (sn_device) {
      targetSNs = [sn_device];
    } else {
      const [onlineDevs] = await pool.query(`
        SELECT DISTINCT sn_device 
        FROM fingerprint_device 
        WHERE sn_device IS NOT NULL AND sn_device != ''
          AND status_koneksi = 'Online'
      `);
      if (onlineDevs && onlineDevs.length > 0) {
        targetSNs = onlineDevs.map((d) => d.sn_device);
      } else {
        const [allDevs] = await pool.query(`
          SELECT DISTINCT sn_device 
          FROM fingerprint_device 
          WHERE sn_device IS NOT NULL AND sn_device != ''
        `);
        targetSNs =
          allDevs.length > 0 ? allDevs.map((d) => d.sn_device) : [null];
      }
    }

    let queuedCount = 0;
    for (const targetSN of targetSNs) {
      for (const s of santriList) {
        // ID di mesin fingerprint selalu menggunakan ID murni santri (bukan NIS / NISN)
        const pin = String(s.id);
        const cleanName = (s.nama_santri || "Santri")
          .replace(/[\t\r\n]/g, "")
          .substring(0, 24);
        const command = `DATA USER PIN=${pin}\tName=${cleanName}\tPri=0\tPasswd=\tCard=\tGrp=1\tTZ=1`;

        await pool.query(
          `
          INSERT INTO adms_command_queue (sn_device, command, status)
          VALUES (?, ?, 'PENDING')
        `,
          [targetSN, command],
        );

        if (targetSN) {
          await pool
            .query(
              `
            INSERT INTO fingerprint_device_users (sn_device, santri_id, pin, status)
            VALUES (?, ?, ?, 'ENROLLED')
            ON DUPLICATE KEY UPDATE status = 'ENROLLED', pin = VALUES(pin)
          `,
              [targetSN, s.id, pin],
            )
            .catch(() => {});
        }
        queuedCount++;
      }
    }

    return res.status(200).json({
      success: true,
      message: `Berhasil mengantrekan ${santriList.length} santri ke ${targetSNs.length} mesin (${queuedCount} total perintah)`,
      santri_count: santriList.length,
      device_count: targetSNs.length,
      queued: queuedCount,
    });
  } catch (err) {
    console.error("[ADMS QUEUE USERS ERR]", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// 6. REST API: Cek Status Antrean Perintah Mesin
export const getAdmsQueueStatus = async (req, res) => {
  try {
    await ensureAdmsTables();
    const [rows] = await pool.query(`
      SELECT id, sn_device, command, status, return_code, created_at, updated_at 
      FROM adms_command_queue 
      ORDER BY id DESC LIMIT 50
    `);
    const [stats] = await pool.query(`
      SELECT status, COUNT(*) as total 
      FROM adms_command_queue 
      GROUP BY status
    `);
    return res.status(200).json({
      success: true,
      stats,
      data: rows,
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// 7. REST API: Hapus Seluruh Data User/Santri di Mesin Fingerprint (CLEAR DATA USER)
export const queueClearUsersFromDevice = async (req, res) => {
  try {
    await ensureAdmsTables();
    const { sn_device } = req.body;

    let targetSNs = [];
    if (sn_device) {
      targetSNs = [sn_device];
    } else {
      const [allDevs] = await pool.query(`
        SELECT DISTINCT sn_device 
        FROM fingerprint_device 
        WHERE sn_device IS NOT NULL AND sn_device != ''
      `);
      targetSNs = allDevs.length > 0 ? allDevs.map((d) => d.sn_device) : [null];
    }

    let queuedCount = 0;
    for (const targetSN of targetSNs) {
      // Perintah ADMS resmi untuk menghapus seluruh user & biometric template di mesin
      const command = "CLEAR DATA";
      await pool.query(
        `
        INSERT INTO adms_command_queue (sn_device, command, status)
        VALUES (?, ?, 'PENDING')
      `,
        [targetSN, command],
      );

      // Reset tabel tracking status user mesin di database aplikasi
      if (targetSN) {
        await pool
          .query(
            "UPDATE fingerprint_device_users SET status = 'DELETED' WHERE sn_device = ?",
            [targetSN],
          )
          .catch(() => {});
        // Batalkan seluruh antrean DATA USER yang masih PENDING untuk mesin ini agar tidak di-push ulang
        await pool
          .query(
            "UPDATE adms_command_queue SET status = 'FAILED' WHERE sn_device = ? AND command LIKE 'DATA USER%' AND status = 'PENDING'",
            [targetSN],
          )
          .catch(() => {});
      } else {
        await pool
          .query("UPDATE fingerprint_device_users SET status = 'DELETED'")
          .catch(() => {});
        await pool
          .query(
            "UPDATE adms_command_queue SET status = 'FAILED' WHERE command LIKE 'DATA USER%' AND status = 'PENDING'",
          )
          .catch(() => {});
      }

      queuedCount++;
    }

    return res.status(200).json({
      success: true,
      message: `Perintah CLEAR DATA (hapus seluruh user di mesin) berhasil diantrekan ke ${targetSNs.length} mesin. Mesin akan mengeksekusi saat siklus getrequest berikutnya.`,
      device_count: targetSNs.length,
      queued: queuedCount,
    });
  } catch (err) {
    console.error("[ADMS CLEAR USERS ERR]", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// 8. REST API: Ambil Rincian Data Santri di Mesin (Lengkap dengan Status Apakah Sudah Ada di Mesin atau Belum)
export const getDeviceUsers = async (req, res) => {
  try {
    await ensureAdmsTables();
    const { sn } = req.query;
    let peruntukan = "Semua";
    let deviceName = "";
    let deviceId = null;

    if (sn) {
      const [dev] = await pool.query(
        "SELECT id, nama_device, peruntukan FROM fingerprint_device WHERE sn_device = ? LIMIT 1",
        [sn],
      );
      if (dev && dev.length > 0) {
        deviceId = dev[0].id;
        peruntukan = dev[0].peruntukan || "Semua";
        deviceName = dev[0].nama_device || "";
      }
    }

    // Ambil daftar santri_id dan PIN yang tercatat terdaftar atau telah dihapus di mesin ini
    const enrolledSet = new Set();
    const enrolledPins = new Set();
    const deletedSet = new Set();
    const deletedPins = new Set();

    if (sn) {
      const [deviceUserRows] = await pool
        .query(
          `SELECT santri_id, pin, status FROM fingerprint_device_users WHERE sn_device = ?`,
          [sn],
        )
        .catch(() => [[]]);

      (deviceUserRows || []).forEach((r) => {
        if (r.status === "DELETED") {
          if (r.santri_id) deletedSet.add(r.santri_id);
          if (r.pin) deletedPins.add(String(r.pin));
        } else if (r.status === "ENROLLED") {
          if (r.santri_id) enrolledSet.add(r.santri_id);
          if (r.pin) enrolledPins.add(String(r.pin));
        }
      });

      // Cek antrean aktif di adms_command_queue (hanya yang PENDING atau SENT)
      const [queuedRows] = await pool
        .query(
          `SELECT command, status FROM adms_command_queue 
           WHERE (sn_device = ? OR sn_device IS NULL OR sn_device = '') 
             AND status IN ('PENDING', 'SENT')`,
          [sn],
        )
        .catch(() => [[]]);

      (queuedRows || []).forEach((r) => {
        const mDel = r.command?.match(/DATA DELETE USER PIN=([^\t\r\n]+)/);
        if (mDel && mDel[1]) {
          deletedPins.add(mDel[1].trim());
        }
        const mAdd = r.command?.match(/DATA USER PIN=([^\t\r\n]+)/);
        if (mAdd && mAdd[1] && !deletedPins.has(mAdd[1].trim())) {
          enrolledPins.add(mAdd[1].trim());
        }
      });
    }

    // Ambil data santri yang sudah memiliki sidik jari tersimpan (Biometric Templates)
    const fpTemplateMap = new Map();
    try {
      const [fpRows] = await pool.query(
        `SELECT santri_id, pin, COUNT(*) as fp_count 
         FROM santri_fingerprint_templates 
         WHERE template_data IS NOT NULL AND template_data != ''
         GROUP BY santri_id, pin`,
      );
      (fpRows || []).forEach((r) => {
        if (r.santri_id)
          fpTemplateMap.set(
            Number(r.santri_id),
            (fpTemplateMap.get(Number(r.santri_id)) || 0) + Number(r.fp_count),
          );
        if (r.pin)
          fpTemplateMap.set(
            String(r.pin),
            (fpTemplateMap.get(String(r.pin)) || 0) + Number(r.fp_count),
          );
      });
    } catch (eFp) {
      console.warn("[ADMS] Check fp templates notice:", eFp.message);
    }

    // Ambil santri yang sudah pernah berhasil scan fingerprint di absensi
    const fpScannedSet = new Set();
    try {
      const [scanRows] = await pool.query(
        `SELECT DISTINCT santri_id FROM absensi_jamaah_mengaji WHERE metode_presensi = 'Fingerprint'`,
      );
      (scanRows || []).forEach((r) => {
        if (r.santri_id) fpScannedSet.add(Number(r.santri_id));
      });
    } catch (eScan) {}

    // Cek kolom yang aman di tabel santri
    let selectAsrama = "'-' AS nama_asrama";
    try {
      const [colAsr] = await pool.query(
        "SHOW COLUMNS FROM santri LIKE 'asrama_id'",
      );
      if (colAsr && colAsr.length > 0) {
        selectAsrama =
          "COALESCE((SELECT a.nama_asrama FROM asrama a WHERE a.id = s.asrama_id LIMIT 1), '-') AS nama_asrama";
      }
    } catch (e) {}

    // Ambil seluruh santri tanpa filter jenis kelamin (JK)
    let rows = [];
    try {
      const [qRows] = await pool.query(`
        SELECT 
          s.id, 
          s.nis, 
          s.nama_santri, 
          COALESCE(s.jk, 'L') AS jk, 
          COALESCE(s.nama_kelas, '-') AS nama_kelas, 
          COALESCE(s.status, 'Aktif') AS status, 
          s.fingerprint_pin,
          s.foto,
          ${selectAsrama}
        FROM santri s
        ORDER BY CASE WHEN s.status IN ('Alumni', 'Boyong') THEN 1 ELSE 0 END, s.nama_santri ASC
      `);
      rows = qRows || [];
    } catch (qErr) {
      console.error("[GET DEVICE USERS DB ERR]", qErr.message);
      // Fallback query jika ada kolom yang tidak ditemukan
      const [allRows] = await pool.query(`
        SELECT 
          s.id, 
          s.nis, 
          s.nama_santri, 
          COALESCE(s.status, 'Aktif') AS status, 
          s.fingerprint_pin
        FROM santri s
        ORDER BY s.nama_santri ASC
      `);
      rows = allRows || [];
    }

    // Cek apakah ada perintah CLEAR DATA yang PENDING / SENT untuk mesin ini
    let hasClearDataPending = false;
    if (sn) {
      const [clr] = await pool
        .query(
          "SELECT id FROM adms_command_queue WHERE sn_device = ? AND command = 'CLEAR DATA' AND status IN ('PENDING', 'SENT') LIMIT 1",
          [sn],
        )
        .catch(() => [[]]);
      if (clr && clr.length > 0) {
        hasClearDataPending = true;
      }
    }

    const formatted = (rows || []).map((r) => {
      // ID PIN mesin murni ID Santri
      const pin = String(r.id);
      const isAlumni = r.status === "Alumni" || r.status === "Boyong";

      // Santri dianggap terdaftar di mesin jika ada di enrolledSet atau di enrolledPins, dan TIDAK sedang dalam proses DELETED / CLEAR DATA
      const isExplicitlyDeleted =
        deletedSet.has(r.id) ||
        deletedPins.has(String(r.id)) ||
        (r.fingerprint_pin && deletedPins.has(String(r.fingerprint_pin)));
      const isEnrolled =
        !hasClearDataPending &&
        !isExplicitlyDeleted &&
        (enrolledSet.has(r.id) ||
          enrolledPins.has(String(r.id)) ||
          (r.fingerprint_pin && enrolledPins.has(String(r.fingerprint_pin))));

      // Status Biometrik Fisik: apakah template sidik jari sudah pernah terekam / tersimpan
      const countFP =
        fpTemplateMap.get(r.id) ||
        (r.fingerprint_pin
          ? fpTemplateMap.get(String(r.fingerprint_pin))
          : 0) ||
        0;
      const hasScanned = fpScannedSet.has(r.id);
      const hasFingerprint = countFP > 0 || hasScanned;

      return {
        id: r.id,
        nis: r.nis,
        nama_santri: r.nama_santri,
        jk: r.jk,
        nama_kelas: r.nama_kelas || "-",
        nama_asrama: r.nama_asrama || "-",
        status: r.status || "Aktif",
        pin: pin,
        is_alumni: isAlumni,
        is_enrolled: isEnrolled,
        status_mesin: isEnrolled ? "TERDAFTAR" : "BELUM_TERDAFTAR",
        has_fingerprint: Boolean(hasFingerprint),
        fp_count: countFP,
        has_scanned: hasScanned,
        status_biometrik: hasFingerprint
          ? "SUDAH_FINGERPRINT"
          : "BELUM_FINGERPRINT",
        foto: r.foto,
      };
    });

    const total = formatted.length;
    const enrolledCount = formatted.filter((x) => x.is_enrolled).length;
    const notEnrolledCount = total - enrolledCount;
    const alumniCount = formatted.filter((x) => x.is_alumni).length;
    const aktifCount = total - alumniCount;
    const withFingerprintCount = formatted.filter(
      (x) => !x.is_alumni && x.has_fingerprint,
    ).length;
    const withoutFingerprintCount = formatted.filter(
      (x) => !x.is_alumni && !x.has_fingerprint,
    ).length;

    return res.status(200).json({
      success: true,
      device: {
        id: deviceId,
        sn_device: sn,
        nama_device: deviceName,
        peruntukan: peruntukan,
      },
      counts: {
        total,
        enrolled: enrolledCount,
        not_enrolled: notEnrolledCount,
        aktif: aktifCount,
        alumni: alumniCount,
        with_fingerprint: withFingerprintCount,
        without_fingerprint: withoutFingerprintCount,
      },
      data: formatted,
    });
  } catch (err) {
    console.error("[ADMS GET DEVICE USERS ERR]", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// 9. REST API: Daftarkan 1 Santri Tertentu ke Mesin (DATA USER PIN=...)
export const registerSantriToDevice = async (req, res) => {
  try {
    await ensureAdmsTables();
    const { sn_device, santri_id } = req.body;

    if (!santri_id) {
      return res
        .status(400)
        .json({ success: false, message: "santri_id wajib diisi" });
    }

    const [sRows] = await pool.query(
      "SELECT id, nis, nama_santri, fingerprint_pin FROM santri WHERE id = ? LIMIT 1",
      [santri_id],
    );
    if (!sRows || sRows.length === 0) {
      return res
        .status(404)
        .json({ success: false, message: "Data santri tidak ditemukan" });
    }

    const s = sRows[0];
    const pin = String(s.id);
    const cleanName = (s.nama_santri || "Santri")
      .replace(/[\t\r\n]/g, "")
      .substring(0, 24);
    const command = `DATA USER PIN=${pin}\tName=${cleanName}\tPri=0\tPasswd=\tCard=\tGrp=1\tTZ=1`;

    let targetSNs = [];
    if (sn_device) {
      targetSNs = [sn_device];
    } else {
      const [allDevs] = await pool.query(
        "SELECT DISTINCT sn_device FROM fingerprint_device WHERE sn_device IS NOT NULL AND sn_device != ''",
      );
      targetSNs = allDevs.map((d) => d.sn_device);
    }

    for (const targetSN of targetSNs) {
      await pool.query(
        `
        INSERT INTO adms_command_queue (sn_device, command, status)
        VALUES (?, ?, 'PENDING')
      `,
        [targetSN, command],
      );

      await pool
        .query(
          `
        INSERT INTO fingerprint_device_users (sn_device, santri_id, pin, status)
        VALUES (?, ?, ?, 'ENROLLED')
        ON DUPLICATE KEY UPDATE status = 'ENROLLED', pin = VALUES(pin)
      `,
          [targetSN, s.id, pin],
        )
        .catch(() => {});
    }

    if (!s.fingerprint_pin) {
      await pool
        .query("UPDATE santri SET fingerprint_pin = ? WHERE id = ?", [
          pin,
          s.id,
        ])
        .catch(() => {});
    }

    return res.status(200).json({
      success: true,
      message: `Santri ${s.nama_santri} (PIN: ${pin}) berhasil diantrekan untuk didaftarkan ke mesin.`,
    });
  } catch (err) {
    console.error("[ADMS REGISTER USER ERR]", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// 10. REST API: Daftarkan Seluruh Santri yang BELUM Ada di Mesin (Batch Register Unregistered)
export const registerAllUnregisteredToDevice = async (req, res) => {
  try {
    await ensureAdmsTables();
    const { sn_device } = req.body;

    let peruntukan = "Semua";
    let deviceName = "";
    if (sn_device) {
      const [dev] = await pool.query(
        "SELECT nama_device, peruntukan FROM fingerprint_device WHERE sn_device = ? LIMIT 1",
        [sn_device],
      );
      if (dev && dev.length > 0) {
        peruntukan = dev[0].peruntukan || "Semua";
        deviceName = dev[0].nama_device || "";
      }
    }

    const devLabel = `${deviceName} ${peruntukan}`.toLowerCase();
    const isAkhwat =
      devLabel.includes("akhwat") ||
      devLabel.includes("putri") ||
      devLabel.includes("perempuan") ||
      devLabel.includes("girl");
    const isIkhwan =
      devLabel.includes("ikhwan") ||
      devLabel.includes("putra") ||
      devLabel.includes("laki") ||
      devLabel.includes("boy");

    let genderFilter = "";
    if (isAkhwat && !isIkhwan) {
      genderFilter = ` AND (LOWER(COALESCE(s.jk, '')) LIKE 'p%' OR LOWER(COALESCE(s.jk, '')) LIKE 'akhwat%' OR LOWER(COALESCE(s.jk, '')) LIKE 'putri%')`;
    } else if (isIkhwan && !isAkhwat) {
      genderFilter = ` AND (LOWER(COALESCE(s.jk, '')) LIKE 'l%' OR LOWER(COALESCE(s.jk, '')) LIKE 'ikhwan%' OR LOWER(COALESCE(s.jk, '')) LIKE 'putra%')`;
    }

    // Ambil santri aktif yang belum terdaftar di fingerprint_device_users untuk sn ini
    let [unregistered] = await pool
      .query(
        `
      SELECT s.id, s.nis, s.nama_santri, s.fingerprint_pin 
      FROM santri s
      WHERE (s.status = 'Aktif' OR s.status IS NULL OR s.status = '')
        AND (s.status NOT IN ('Alumni', 'Boyong'))
        ${genderFilter}
        AND s.id NOT IN (
          SELECT santri_id FROM fingerprint_device_users WHERE sn_device = ? AND status = 'ENROLLED'
        )
    `,
        [sn_device],
      )
      .catch(() => [[]]);

    if ((!unregistered || unregistered.length === 0) && genderFilter !== "") {
      // Fallback tanpa filter gender jika kosong
      const [allUnregistered] = await pool
        .query(
          `
        SELECT s.id, s.nis, s.nama_santri, s.fingerprint_pin 
        FROM santri s
        WHERE (s.status = 'Aktif' OR s.status IS NULL OR s.status = '')
          AND (s.status NOT IN ('Alumni', 'Boyong'))
          AND s.id NOT IN (
            SELECT santri_id FROM fingerprint_device_users WHERE sn_device = ? AND status = 'ENROLLED'
          )
      `,
          [sn_device],
        )
        .catch(() => [[]]);
      unregistered = allUnregistered || [];
    }

    if (!unregistered || unregistered.length === 0) {
      return res.status(200).json({
        success: true,
        message: "Seluruh santri aktif sudah terdaftar di mesin ini.",
        count: 0,
      });
    }

    let queuedCount = 0;
    for (const s of unregistered) {
      const pin = String(s.id);
      const cleanName = (s.nama_santri || "Santri")
        .replace(/[\t\r\n]/g, "")
        .substring(0, 24);
      const command = `DATA USER PIN=${pin}\tName=${cleanName}\tPri=0\tPasswd=\tCard=\tGrp=1\tTZ=1`;

      await pool.query(
        `
        INSERT INTO adms_command_queue (sn_device, command, status)
        VALUES (?, ?, 'PENDING')
      `,
        [sn_device, command],
      );

      await pool
        .query(
          `
        INSERT INTO fingerprint_device_users (sn_device, santri_id, pin, status)
        VALUES (?, ?, ?, 'ENROLLED')
        ON DUPLICATE KEY UPDATE status = 'ENROLLED', pin = VALUES(pin)
      `,
          [sn_device, s.id, pin],
        )
        .catch(() => {});

      if (!s.fingerprint_pin) {
        await pool
          .query("UPDATE santri SET fingerprint_pin = ? WHERE id = ?", [
            pin,
            s.id,
          ])
          .catch(() => {});
      }
      queuedCount++;
    }

    return res.status(200).json({
      success: true,
      message: `Berhasil mendaftarkan ${queuedCount} santri yang belum ada ke antrean mesin!`,
      count: queuedCount,
    });
  } catch (err) {
    console.error("[ADMS REGISTER ALL UNREGISTERED ERR]", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// 11. REST API: Hapus User Tertentu dari Mesin (DATA DELETE USER PIN=...)
export const deleteUserFromDevice = async (req, res) => {
  try {
    await ensureAdmsTables();
    const { sn_device, pin, santri_id, clear_pin } = req.body;

    const finalPin = pin || (santri_id ? String(santri_id) : null);
    if (!finalPin) {
      return res
        .status(400)
        .json({ success: false, message: "PIN / ID user wajib diisi" });
    }

    let targetSNs = [];
    if (sn_device) {
      targetSNs = [sn_device];
    } else {
      const [allDevs] = await pool.query(
        "SELECT DISTINCT sn_device FROM fingerprint_device WHERE sn_device IS NOT NULL AND sn_device != ''",
      );
      targetSNs = allDevs.map((d) => d.sn_device);
    }

    const sId = santri_id || parseInt(finalPin, 10) || null;

    for (const targetSN of targetSNs) {
      // 1. Batalkan antrean DATA USER yang masih PENDING agar tidak dikirim ulang
      await pool
        .query(
          `UPDATE adms_command_queue 
         SET status = 'FAILED' 
         WHERE (sn_device = ? OR sn_device IS NULL) 
           AND (command LIKE ? OR command LIKE ?) 
           AND status = 'PENDING'`,
          [
            targetSN,
            `DATA USER PIN=${finalPin}\t%`,
            `DATA USER PIN=${finalPin}\n%`,
          ],
        )
        .catch(() => {});

      // 2. Masukkan perintah penghapusan ke antrean mesin
      const command = `DATA DELETE USER PIN=${finalPin}`;
      await pool.query(
        `
        INSERT INTO adms_command_queue (sn_device, command, status)
        VALUES (?, ?, 'PENDING')
      `,
        [targetSN, command],
      );

      // 3. Simpan status DELETED di fingerprint_device_users
      if (sId) {
        await pool
          .query(
            `
          INSERT INTO fingerprint_device_users (sn_device, santri_id, pin, status)
          VALUES (?, ?, ?, 'DELETED')
          ON DUPLICATE KEY UPDATE status = 'DELETED', pin = VALUES(pin)
        `,
            [targetSN, sId, finalPin],
          )
          .catch(() => {});
      }
    }

    if (clear_pin && sId) {
      await pool
        .query("UPDATE santri SET fingerprint_pin = NULL WHERE id = ?", [sId])
        .catch(() => {});
    }

    return res.status(200).json({
      success: true,
      message: `Perintah hapus user (ID / PIN: ${finalPin}) berhasil diantrekan ke mesin.`,
    });
  } catch (err) {
    console.error("[ADMS DELETE USER ERR]", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// 12. REST API: Hapus Seluruh Santri Alumni dari Mesin
export const deleteAlumniFromDevice = async (req, res) => {
  try {
    await ensureAdmsTables();
    const { sn_device } = req.body;

    let peruntukan = "Semua";
    if (sn_device) {
      const [dev] = await pool.query(
        "SELECT peruntukan FROM fingerprint_device WHERE sn_device = ? LIMIT 1",
        [sn_device],
      );
      if (dev && dev.length > 0) {
        peruntukan = dev[0].peruntukan || "Semua";
      }
    }

    let query = `
      SELECT id, nis, nama_santri, fingerprint_pin, jk 
      FROM santri 
      WHERE status IN ('Alumni', 'Boyong')
    `;

    const [alumniList] = await pool.query(query);
    if (!alumniList || alumniList.length === 0) {
      return res.status(200).json({
        success: true,
        message:
          "Tidak ditemukan data santri berstatus Alumni/Boyong untuk dihapus.",
        count: 0,
      });
    }

    let targetSNs = sn_device ? [sn_device] : [];
    if (targetSNs.length === 0) {
      const [allDevs] = await pool.query(
        "SELECT DISTINCT sn_device FROM fingerprint_device WHERE sn_device IS NOT NULL AND sn_device != ''",
      );
      targetSNs = allDevs.map((d) => d.sn_device);
    }

    let queuedCount = 0;
    for (const targetSN of targetSNs) {
      for (const s of alumniList) {
        const pin = String(s.id);
        const command = `DATA DELETE USER PIN=${pin}`;
        await pool.query(
          `
          INSERT INTO adms_command_queue (sn_device, command, status)
          VALUES (?, ?, 'PENDING')
        `,
          [targetSN, command],
        );

        await pool
          .query(
            `
          UPDATE fingerprint_device_users 
          SET status = 'DELETED' 
          WHERE sn_device = ? AND santri_id = ?
        `,
            [targetSN, s.id],
          )
          .catch(() => {});
        queuedCount++;
      }
    }

    return res.status(200).json({
      success: true,
      message: `Berhasil mengantrekan penghapusan ${alumniList.length} santri alumni ke mesin (${queuedCount} perintah antrean).`,
      count: alumniList.length,
      queued: queuedCount,
    });
  } catch (err) {
    console.error("[ADMS DELETE ALUMNI ERR]", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// 5. Registry Mesin
export const handleAdmsRegistry = async (req, res) => {
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  return res.status(200).send("RegistryCode=12345\nRegistryState=1\n");
};

// 6. Ping / Keep-Alive
export const handleAdmsPing = async (req, res) => {
  const sn = req.query.SN || req.query.sn || "";
  if (sn) {
    await pool
      .query(
        "UPDATE fingerprint_device SET status_koneksi = 'Online', updated_at = NOW() WHERE sn_device = ?",
        [sn],
      )
      .catch(() => {});
  }
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  return res.status(200).send("OK\n");
};

// 13. REST API: Antrekan Permintaan Tarik Template Sidik Jari dari Mesin (DATA QUERY FPTMP / CHECK)
export const queuePullDeviceFingerprints = async (req, res) => {
  try {
    await ensureAdmsTables();
    const { sn_device } = req.body;

    let targetSNs = [];
    if (sn_device) {
      targetSNs = [sn_device];
    } else {
      const [allDevs] = await pool.query(
        "SELECT DISTINCT sn_device FROM fingerprint_device WHERE sn_device IS NOT NULL AND sn_device != ''",
      );
      targetSNs = allDevs.map((d) => d.sn_device);
    }

    if (targetSNs.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Tidak ada perangkat fingerprint ditemukan.",
      });
    }

    let queuedCount = 0;
    for (const targetSN of targetSNs) {
      // Perintah ADMS resmi untuk meminta mesin mengirim seluruh template sidik jari santri
      const cmdFp = "DATA QUERY FPTMP";
      const cmdCheck = "CHECK";

      await pool.query(
        "INSERT INTO adms_command_queue (sn_device, command, status) VALUES (?, ?, 'PENDING')",
        [targetSN, cmdFp],
      );
      await pool.query(
        "INSERT INTO adms_command_queue (sn_device, command, status) VALUES (?, ?, 'PENDING')",
        [targetSN, cmdCheck],
      );
      queuedCount += 2;
    }

    return res.status(200).json({
      success: true,
      message: `Perintah sinkronisasi sidik jari berhasil diantrekan ke ${targetSNs.length} mesin. Mesin akan mengunggah data sidik jari pada siklus koneksi berikutnya.`,
      target_devices: targetSNs.length,
      queued: queuedCount,
    });
  } catch (err) {
    console.error("[ADMS PULL FINGERPRINT ERR]", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// 12. REST API Admin: Sinkronisasi Jam/Waktu Mesin Fingerprint ke Waktu Server (WIB)
export const queueSyncTimeDevice = async (req, res) => {
  try {
    await ensureAdmsTables();
    const { sn_device } = req.body || {};

    const now = new Date();
    const utc = now.getTime() + (now.getTimezoneOffset() * 60000);
    const wibDate = new Date(utc + (7 * 3600000));
    const pad = (n) => String(n).padStart(2, "0");
    const nowWibStr = `${wibDate.getFullYear()}-${pad(wibDate.getMonth() + 1)}-${pad(wibDate.getDate())} ${pad(wibDate.getHours())}:${pad(wibDate.getMinutes())}:${pad(wibDate.getSeconds())}`;

    let targetSNs = [];
    if (sn_device) {
      targetSNs = [sn_device];
    } else {
      const [allDevs] = await pool.query(
        "SELECT DISTINCT sn_device FROM fingerprint_device WHERE sn_device IS NOT NULL AND sn_device != ''",
      );
      targetSNs = allDevs.length > 0 ? allDevs.map((d) => d.sn_device) : [];
    }

    if (targetSNs.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Tidak ada perangkat fingerprint ditemukan.",
      });
    }

    let queuedCount = 0;
    for (const targetSN of targetSNs) {
      const cmdTime = `SET OPTION DateTime=${nowWibStr}`;
      const cmdTz = `SET OPTION TimeZone=7`;

      await pool.query(
        "INSERT INTO adms_command_queue (sn_device, command, status) VALUES (?, ?, 'PENDING')",
        [targetSN, cmdTime],
      );
      await pool.query(
        "INSERT INTO adms_command_queue (sn_device, command, status) VALUES (?, ?, 'PENDING')",
        [targetSN, cmdTz],
      );
      queuedCount += 2;
    }

    return res.status(200).json({
      success: true,
      message: `Perintah sinkronisasi jam mesin (${nowWibStr} WIB) berhasil diantrekan ke ${targetSNs.length} mesin fingerprint.`,
      target_devices: targetSNs.length,
      time: nowWibStr,
      queued: queuedCount,
    });
  } catch (err) {
    console.error("[ADMS SYNC TIME ERR]", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};
