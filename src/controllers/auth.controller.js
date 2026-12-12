import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import pool from '../config/database.js';
import { sendSuccess, sendError } from '../utils/response.util.js';
import { JWT_SECRET } from '../middleware/auth.middleware.js';
import { isRoleInMaintenance } from './maintenance.controller.js';

export const login = async (req, res, next) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return sendError(res, 'Username dan Password wajib diisi.', 400);
    }

    const cleanUser = String(username).trim();
    const cleanPass = String(password).trim();

    let account = null;
    let userType = null;

    // 1. Query users table (Admin)
    try {
      const [uRows] = await pool.query(
        'SELECT * FROM users WHERE LOWER(TRIM(username)) = LOWER(TRIM(?)) OR LOWER(TRIM(email)) = LOWER(TRIM(?)) LIMIT 1',
        [cleanUser, cleanUser]
      );
      if (uRows && uRows.length > 0) {
        account = uRows[0];
        userType = 'Admin';
      }
    } catch (e) {
      console.warn('Query users error:', e.message);
    }

    // 2. Query asrama table
    if (!account) {
      try {
        const [asrRows] = await pool.query(
          `SELECT a.*, ast.nama_asatidz as pembina 
           FROM asrama a 
           LEFT JOIN asatidz ast ON a.pembina_asatidz_id = ast.id 
           WHERE LOWER(TRIM(a.username)) = LOWER(TRIM(?)) 
              OR LOWER(TRIM(a.kode_asrama)) = LOWER(TRIM(?)) 
           LIMIT 1`,
          [cleanUser, cleanUser]
        );

        if (asrRows && asrRows.length > 0) {
          account = asrRows[0];
          userType = 'Asrama';
        } else {
          // Check aliased usernames (asrama1, asrama2, etc.) against real DB rows
          const [allAsrama] = await pool.query(
            `SELECT a.*, ast.nama_asatidz as pembina 
             FROM asrama a 
             LEFT JOIN asatidz ast ON a.pembina_asatidz_id = ast.id 
             ORDER BY a.id ASC`
          );

          const searchLow = cleanUser.toLowerCase().replace(/[^a-z0-9]/g, '');
          const matched = allAsrama.find((a, index) => {
            const u = (a.username || '').toLowerCase().replace(/[^a-z0-9]/g, '');
            const k = (a.kode_asrama || '').toLowerCase().replace(/[^a-z0-9]/g, '');
            const alias1 = `asrama${a.id}`;
            const alias2 = `asrama${index + 1}`;
            return (u && u === searchLow) || (k && k === searchLow) || alias1 === searchLow || alias2 === searchLow;
          });

          if (matched) {
            account = matched;
            userType = 'Asrama';
          }
        }
      } catch (e) {
        console.warn('Query asrama error:', e.message);
      }
    }

    // 3. Query asatidz table (Ustadz / Guru)
    if (!account) {
      try {
        let astRows = [];
        try {
          // Coba query dengan kolom username & join users
          const [resWithUser] = await pool.query(
            `SELECT ast.*, u.username as user_username, u.password as user_password 
             FROM asatidz ast 
             LEFT JOIN users u ON ast.user_id = u.id 
             WHERE LOWER(TRIM(COALESCE(ast.username, ''))) = LOWER(TRIM(?))
                OR REPLACE(LOWER(TRIM(COALESCE(ast.username, ''))), '-', '') = REPLACE(LOWER(TRIM(?)), '-', '')
                OR (u.username IS NOT NULL AND LOWER(TRIM(u.username)) = LOWER(TRIM(?)))
                OR LOWER(TRIM(ast.nik_niy)) = LOWER(TRIM(?)) 
                OR REPLACE(LOWER(TRIM(COALESCE(ast.nik_niy, ''))), '-', '') = REPLACE(LOWER(TRIM(?)), '-', '')
                OR LOWER(TRIM(ast.email)) = LOWER(TRIM(?)) 
                OR LOWER(TRIM(ast.no_hp)) = LOWER(TRIM(?))
                OR LOWER(TRIM(ast.nama_asatidz)) = LOWER(TRIM(?))
                OR LOWER(TRIM(ast.nama_asatidz)) LIKE LOWER(?)
             LIMIT 1`,
            [cleanUser, cleanUser, cleanUser, cleanUser, cleanUser, cleanUser, cleanUser, cleanUser, `%${cleanUser}%`]
          );
          astRows = resWithUser;
        } catch (colErr) {
          // Fallback jika kolom username belum ada di tabel asatidz
          const [resLegacy] = await pool.query(
            `SELECT ast.*, u.username as user_username, u.password as user_password 
             FROM asatidz ast 
             LEFT JOIN users u ON ast.user_id = u.id 
             WHERE LOWER(TRIM(ast.nik_niy)) = LOWER(TRIM(?)) 
                OR REPLACE(LOWER(TRIM(COALESCE(ast.nik_niy, ''))), '-', '') = REPLACE(LOWER(TRIM(?)), '-', '')
                OR LOWER(TRIM(ast.email)) = LOWER(TRIM(?)) 
                OR LOWER(TRIM(ast.no_hp)) = LOWER(TRIM(?))
                OR LOWER(TRIM(ast.nama_asatidz)) = LOWER(TRIM(?))
                OR LOWER(TRIM(ast.nama_asatidz)) LIKE LOWER(?)
                OR (u.username IS NOT NULL AND LOWER(TRIM(u.username)) = LOWER(TRIM(?)))
             LIMIT 1`,
            [cleanUser, cleanUser, cleanUser, cleanUser, cleanUser, `%${cleanUser}%`, cleanUser]
          );
          astRows = resLegacy;
        }

        if (astRows && astRows.length > 0) {
          account = astRows[0];
          // Jika asatidz.password kosong, gunakan user_password dari tabel users atau default 123456
          if (!account.password && account.user_password) {
            account.password = account.user_password;
          }
          if (!account.password || String(account.password).trim() === '') {
            account.password = '123456';
          }
          userType = 'Asatidz';
        }
      } catch (e) {
        console.warn('Query asatidz error:', e.message);
      }
    }

    // 4. Query santri table (Orang Tua / Wali Santri - hanya NISN / NIS / Username, jangan nama santri)
    if (!account) {
      try {
        let strRows = [];
        try {
          const [resWithUser] = await pool.query(
            `SELECT s.*, a.nama_asrama, k.nama_kamar 
             FROM santri s 
             LEFT JOIN asrama a ON s.asrama_id = a.id 
             LEFT JOIN kamar_kobong k ON s.kamar_id = k.id 
             WHERE LOWER(TRIM(COALESCE(s.username, ''))) = LOWER(TRIM(?))
                OR LOWER(TRIM(COALESCE(s.nisn, ''))) = LOWER(TRIM(?)) 
                OR LOWER(TRIM(COALESCE(s.nis, ''))) = LOWER(TRIM(?))
             LIMIT 1`,
            [cleanUser, cleanUser, cleanUser]
          );
          strRows = resWithUser;
        } catch (colErr) {
          const [resLegacy] = await pool.query(
            `SELECT s.*, a.nama_asrama, k.nama_kamar 
             FROM santri s 
             LEFT JOIN asrama a ON s.asrama_id = a.id 
             LEFT JOIN kamar_kobong k ON s.kamar_id = k.id 
             WHERE LOWER(TRIM(COALESCE(s.nisn, ''))) = LOWER(TRIM(?)) 
                OR LOWER(TRIM(COALESCE(s.nis, ''))) = LOWER(TRIM(?))
             LIMIT 1`,
            [cleanUser, cleanUser]
          );
          strRows = resLegacy;
        }

        if (strRows && strRows.length > 0) {
          account = strRows[0];
          // Default password jika di database masih kosong: gunakan 123456
          if (!account.password || String(account.password).trim() === '') {
            account.password = '123456';
          }
          userType = 'Wali Santri';
        }
      } catch (e) {
        console.warn('Query santri error:', e.message);
      }
    }

    // STRICT CHECK: If username is NOT in database -> REJECT!
    if (!account) {
      return sendError(res, `Username "${cleanUser}" tidak terdaftar di database!`, 401);
    }

    // PASSWORD VERIFICATION FOR REAL DATABASE ACCOUNT
    let isMatch = false;
    const dbPassword = String(account.password || account.pass || '').trim();

    if (dbPassword) {
      // Bcrypt Compare ($2y$, $2a$, $2b$)
      if (dbPassword.startsWith('$2y$') || dbPassword.startsWith('$2a$') || dbPassword.startsWith('$2b$')) {
        const hash = dbPassword.startsWith('$2y$') ? '$2a$' + dbPassword.substring(4) : dbPassword;
        try {
          isMatch = bcrypt.compareSync(cleanPass, hash);
        } catch (e) {
          console.warn('[Bcrypt Compare Error]', e.message);
        }
      }

      // Plain Text Compare
      if (!isMatch && (dbPassword === cleanPass || dbPassword.toLowerCase() === cleanPass.toLowerCase())) {
        isMatch = true;
      }

      // SHA512 Compare ("SHA-5" / 128 chars / truncated)
      if (!isMatch) {
        const sha512Hash = crypto.createHash('sha512').update(cleanPass).digest('hex');
        if (
          dbPassword.toLowerCase() === sha512Hash.toLowerCase() ||
          (dbPassword.length >= 20 && sha512Hash.toLowerCase().startsWith(dbPassword.toLowerCase()))
        ) {
          isMatch = true;
        }
      }

      // SHA256 Compare (64 chars / truncated)
      if (!isMatch) {
        const sha256Hash = crypto.createHash('sha256').update(cleanPass).digest('hex');
        if (
          dbPassword.toLowerCase() === sha256Hash.toLowerCase() ||
          (dbPassword.length >= 20 && sha256Hash.toLowerCase().startsWith(dbPassword.toLowerCase()))
        ) {
          isMatch = true;
        }
      }

      // MD5 Compare (32 chars)
      if (!isMatch) {
        const md5Hash = crypto.createHash('md5').update(cleanPass).digest('hex');
        if (dbPassword.toLowerCase() === md5Hash.toLowerCase()) {
          isMatch = true;
        }
      }

      // SHA1 Compare (40 chars)
      if (!isMatch) {
        const sha1Hash = crypto.createHash('sha1').update(cleanPass).digest('hex');
        if (dbPassword.toLowerCase() === sha1Hash.toLowerCase()) {
          isMatch = true;
        }
      }
    }

    if (!isMatch) {
      return sendError(res, `Password untuk akun "${cleanUser}" salah!`, 401);
    }

    const rawRoleLow = String(account.role || '').toLowerCase();
    const isExplicitWali =
      userType === 'Wali Santri' ||
      rawRoleLow === 'wali' ||
      rawRoleLow === 'wali santri' ||
      rawRoleLow === 'santri';

    const isStaffAccount =
      !isExplicitWali &&
      (userType === 'Admin' ||
        userType === 'Asatidz' ||
        userType === 'Asrama' ||
        rawRoleLow.includes('admin') ||
        rawRoleLow.includes('asatidz') ||
        rawRoleLow.includes('ustadz') ||
        rawRoleLow.includes('pengajar') ||
        rawRoleLow.includes('guru') ||
        rawRoleLow.includes('asrama') ||
        rawRoleLow.includes('bendahara') ||
        rawRoleLow.includes('keuangan') ||
        rawRoleLow.includes('owner') ||
        rawRoleLow.includes('yayasan'));

    const isWali = isExplicitWali && !isStaffAccount;

    // Cari data santri asli dari database MySQL HANYA jika akun memang Wali / Santri
    let namaSantriDb = isWali ? (account.nama_santri || '') : '';
    let nisnDb = isWali ? (account.nisn || '') : '';
    let nisDb = isWali ? (account.nis || '') : '';
    let santriRealId = isWali ? account.id : null;

    if (isWali) {
      try {
        const [sRow] = await pool.query(
          `SELECT id, nama_santri, nisn, nis, foto_url, foto FROM santri
           WHERE id = ?
              OR LOWER(TRIM(COALESCE(username, ''))) = LOWER(TRIM(?))
              OR LOWER(TRIM(COALESCE(nisn, ''))) = LOWER(TRIM(?))
              OR LOWER(TRIM(COALESCE(nis, ''))) = LOWER(TRIM(?))
           LIMIT 1`,
          [santriRealId || 0, cleanUser, cleanUser, cleanUser]
        );
        if (sRow && sRow.length > 0) {
          namaSantriDb = sRow[0].nama_santri || namaSantriDb;
          nisnDb = sRow[0].nisn || sRow[0].nis || nisnDb;
          nisDb = sRow[0].nis || sRow[0].nisn || nisDb;
          santriRealId = sRow[0].id;
        }
      } catch (e) {
        console.warn('Gagal fetch nama santri database:', e.message);
      }
    }

    const resolvedRole = isWali
      ? 'wali'
      : (rawRoleLow || (userType === 'Asatidz' ? 'asatidz' : userType) || 'asrama').toLowerCase();

    const isPengajarAccount =
      !isWali &&
      (userType === 'Asatidz' ||
        resolvedRole.includes('asatidz') ||
        resolvedRole.includes('ustadz') ||
        resolvedRole.includes('pengajar') ||
        resolvedRole.includes('guru'));

    const resolvedUserType = isWali
      ? 'Wali Santri'
      : resolvedRole.includes('owner') || resolvedRole.includes('yayasan')
        ? 'Owner / Yayasan (Eksekutif)'
        : isPengajarAccount
          ? 'Ustadz / Guru'
          : userType;

    // CEK MAINTENANCE ROLE: Jika role sedang dalam perbaikan, tolak login dengan status 503 & pesan perbaikan
    const isSuperAdmin = (account.id === 1 || cleanUser.toLowerCase() === 'admin' || resolvedRole === 'super admin' || resolvedRole === 'admin');
    if (!isSuperAdmin) {
      if (isWali) {
        const checkMaint = await isRoleInMaintenance('wali');
        const targetSantriId = Number(santriRealId || account.id || 0);
        const allowedIds = Array.isArray(checkMaint.allowed_santri_id_list) ? checkMaint.allowed_santri_id_list : [];
        if (checkMaint.active && !allowedIds.includes(targetSantriId)) {
          return sendError(res, checkMaint.message || 'Layanan Portal Orang Tua sedang dalam perbaikan sistem.', 503);
        }
      } else if (isPengajarAccount) {
        const checkMaint = await isRoleInMaintenance('pengajar');
        if (checkMaint.active) {
          return sendError(res, checkMaint.message || 'Portal Pengajar / Ustadz sedang dalam pemeliharaan sistem.', 503);
        }
      } else if (resolvedRole.includes('keuangan') || resolvedRole.includes('bendahara')) {
        const checkMaint = await isRoleInMaintenance('keuangan');
        if (checkMaint.active) {
          return sendError(res, checkMaint.message || 'Layanan Keuangan sedang dalam pemeliharaan sistem.', 503);
        }
      } else if (userType === 'Asrama' || resolvedRole.includes('asrama')) {
        const checkMaint = await isRoleInMaintenance('asrama');
        if (checkMaint.active) {
          return sendError(res, checkMaint.message || 'Portal Asrama sedang dalam pemeliharaan sistem.', 503);
        }
      }
    }

    const tokenPayload = {
      id: account.id,
      santri_id: isWali ? (santriRealId || account.id) : undefined,
      username: account.username || account.kode_asrama || account.nik_niy || nisDb || nisnDb || cleanUser,
      nama_santri: isWali ? (namaSantriDb || account.nama_santri || undefined) : undefined,
      nisn: isWali ? (nisnDb || account.nisn || undefined) : undefined,
      nis: isWali ? (nisDb || account.nis || undefined) : undefined,
      role: resolvedRole,
      userType: resolvedUserType,
      asrama_id: account.asrama_id || account.id || 1
    };

    const token = jwt.sign(tokenPayload, JWT_SECRET, { expiresIn: '7d' });

    // Nama tampilan: jika Wali Santri menggunakan Nama Santri; jika Asatidz gunakan nama_asatidz
    const displayName = isWali
      ? (namaSantriDb || account.nama_santri || account.nama || cleanUser)
      : (account.nama_asatidz || account.nama_asrama || account.name || account.nama || cleanUser);

    const { password: _omittedPass, user_password: _omittedUserPass, ...safeAccount } = account;

    // Success response with JWT Token
    return sendSuccess(res, 'Login berhasil', {
      token,
      role: tokenPayload.role,
      userType: tokenPayload.userType,
      asrama_id: tokenPayload.asrama_id,
      santri_id: tokenPayload.santri_id,
      nama: displayName,
      nama_santri: isWali ? (namaSantriDb || account.nama_santri || displayName) : '',
      nama_asatidz: account.nama_asatidz || (isPengajarAccount ? displayName : ''),
      nama_asrama: account.nama_asrama || (isWali ? account.nama_asrama : '') || 'Asrama',
      pembina: account.pembina || account.nama_asatidz || 'Musyrif Asrama',
      username: tokenPayload.username,
      nis: nisDb,
      nisn: nisnDb,
      user: {
        ...safeAccount,
        id: account.id,
        santri_id: tokenPayload.santri_id,
        username: tokenPayload.username,
        role: tokenPayload.role,
        userType: tokenPayload.userType,
        nama: displayName,
        nama_wali: account.nama_wali,
        nama_santri: isWali ? (namaSantriDb || account.nama_santri || displayName) : '',
        nis: nisDb,
        nisn: nisnDb
      }
    });
  } catch (err) {
    return sendError(res, `Database Error: ${err.message}`, 500);
  }
};

export const getProfile = async (req, res, next) => {
  try {
    return sendSuccess(res, 'Profil user berhasil diambil', { user: req.user });
  } catch (err) {
    return sendError(res, err.message, 500);
  }
};
