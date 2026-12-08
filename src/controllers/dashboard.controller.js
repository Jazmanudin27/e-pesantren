import pool from '../config/database.js';
import { sendSuccess, sendError } from '../utils/response.util.js';

export const getDashboardStats = async (req, res) => {
  try {
    const [[{ total_santri }]] = await pool.query("SELECT COUNT(*) as total_santri FROM santri WHERE status = 'Aktif'");
    const [[{ total_kelas }]] = await pool.query("SELECT COUNT(*) as total_kelas FROM kelas").catch(() => [[{ total_kelas: 0 }]]);
    const [[{ total_izin_aktif }]] = await pool.query("SELECT COUNT(*) as total_izin_aktif FROM santri_perizinan WHERE status = 'Aktif Keluar'").catch(() => [[{ total_izin_aktif: 0 }]]);

    // Perizinan aktif
    const [activeIzin] = await pool.query(`
      SELECT sp.id, sp.kode_izin, sp.barcode, sp.jenis_izin, sp.tgl_keluar_rencana, sp.tgl_kembali_rencana,
             sp.keperluan, sp.status,
             s.nama_santri, a.nama_asrama, k.nama_kamar
      FROM santri_perizinan sp
      JOIN santri s ON sp.santri_id = s.id
      LEFT JOIN asrama a ON s.asrama_id = a.id
      LEFT JOIN kamar_kobong k ON s.kamar_id = k.id
      ORDER BY sp.id DESC
      LIMIT 5
    `).catch(() => [[]]);

    // Rekap Absensi Santri Hari Ini (Hadir, Sakit, Izin, Alfa)
    let rekap_absensi = { hadir: 0, sakit: 0, izin: 0, alfa: 0, total: total_santri || 0 };
    let absensi_today_list = [];
    try {
      const now = new Date();
      const localDateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const [todayDetailRows] = await pool.query(`
        SELECT aj.*, 
               DATE_FORMAT(aj.tanggal, '%Y-%m-%d') as tanggal,
               COALESCE(aj.status, aj.status_kehadiran, 'Hadir Tepat Waktu') as status_kehadiran,
               COALESCE(aj.metode_presensi, aj.metode_scan, 'Manual_Musyrif') as metode_scan,
               s.nama_santri, s.nis, a.nama_asrama, k.nama_kamar,
               ks.nama_sesi, ks.kategori
        FROM absensi_jamaah_mengaji aj
        JOIN santri s ON aj.santri_id = s.id
        LEFT JOIN asrama a ON s.asrama_id = a.id
        LEFT JOIN kamar_kobong k ON s.kamar_id = k.id
        LEFT JOIN kegiatan_sesi ks ON aj.sesi_id = ks.id
        WHERE DATE_FORMAT(aj.tanggal, '%Y-%m-%d') = ? OR DATE_FORMAT(aj.tanggal, '%Y-%m-%d') = CURDATE()
        ORDER BY aj.waktu_scan DESC, aj.id DESC
      `, [localDateStr]);

      absensi_today_list = todayDetailRows || [];

      if (absensi_today_list.length > 0) {
        absensi_today_list.forEach(r => {
          const st = (r.status_kehadiran || '').toLowerCase();
          if (st.includes('sakit')) rekap_absensi.sakit += 1;
          else if (st.includes('izin')) rekap_absensi.izin += 1;
          else if (st.includes('alfa') || st.includes('alpa') || st.includes('teledor')) rekap_absensi.alfa += 1;
          else rekap_absensi.hadir += 1;
        });
      }

      // Otomatis sinkronkan santri dengan izin aktif / sakit pulang ke absensi hari ini
      try {
        const [activeIzinRows] = await pool.query(`
          SELECT sp.*,
                 DATE_FORMAT(COALESCE(sp.tgl_keluar_aktual, sp.tgl_keluar_rencana), '%Y-%m-%d') as tgl_mulai,
                 DATE_FORMAT(COALESCE(sp.tgl_kembali_aktual, sp.tgl_kembali_rencana), '%Y-%m-%d') as tgl_selesai,
                 s.nama_santri, s.nis, a.nama_asrama, k.nama_kamar
          FROM santri_perizinan sp
          JOIN santri s ON sp.santri_id = s.id
          LEFT JOIN asrama a ON s.asrama_id = a.id
          LEFT JOIN kamar_kobong k ON s.kamar_id = k.id
          WHERE sp.status NOT IN ('Ditolak', 'Dibatalkan', 'Menunggu Persetujuan')
            AND DATE(COALESCE(sp.tgl_keluar_aktual, sp.tgl_keluar_rencana)) <= CURDATE()
            AND (
              sp.status = 'Terlambat Kembali'
              OR sp.tgl_kembali_aktual IS NULL
              OR DATE(sp.tgl_kembali_aktual) >= CURDATE()
              OR DATE(sp.tgl_kembali_rencana) >= CURDATE()
            )
        `);

        if (activeIzinRows && activeIzinRows.length > 0) {
          activeIzinRows.forEach(sp => {
            const isSakit = (sp.jenis_izin || '').toLowerCase().includes('sakit') ||
                            (sp.jenis_izin || '').toLowerCase().includes('berobat') ||
                            (sp.keperluan || '').toLowerCase().includes('sakit');
            const finalStatus = isSakit ? 'Sakit' : 'Izin';
            const ket = `Perizinan ${sp.jenis_izin || 'Pulang'}${sp.keperluan ? `: ${sp.keperluan}` : ''}`;

            const alreadyInList = absensi_today_list.some(r => r.santri_id === sp.santri_id);
            if (!alreadyInList) {
              absensi_today_list.push({
                id: `izin-${sp.id}`,
                santri_id: sp.santri_id,
                sesi_id: null,
                tanggal: localDateStr,
                waktu_scan: '00:00:00',
                status_kehadiran: finalStatus,
                status: finalStatus,
                metode_scan: 'Perizinan Otomatis',
                metode_presensi: 'Perizinan Otomatis',
                keterangan: ket,
                keteledoran_keterangan: ket,
                nama_santri: sp.nama_santri,
                nis: sp.nis,
                nama_asrama: sp.nama_asrama,
                nama_kamar: sp.nama_kamar,
                nama_sesi: 'Semua Kegiatan (Perizinan)',
                kategori: 'Perizinan',
                is_perizinan_auto: true
              });

              if (isSakit) {
                rekap_absensi.sakit += 1;
              } else {
                rekap_absensi.izin += 1;
              }
            }
          });
        }
      } catch (eIzin) {
        console.warn('Dashboard sync perizinan error:', eIzin.message);
      }
    } catch (e) {
      console.warn('Dashboard absensi query fallback:', e.message);
    }

    const totalAbsen = (rekap_absensi.hadir || 0) + (rekap_absensi.sakit || 0) + (rekap_absensi.izin || 0) + (rekap_absensi.alfa || 0);
    rekap_absensi.persen_hadir = totalAbsen > 0 ? Math.round(((rekap_absensi.hadir || 0) / totalAbsen) * 100) : 0;

    return sendSuccess(res, 'Dashboard stats retrieved', {
      stats: {
        total_santri: total_santri || 0,
        total_kelas: total_kelas || 0,
        total_halaqah: total_kelas || 0,
        total_izin_aktif: total_izin_aktif || 0,
        avg_juz: '0'
      },
      rekap_absensi,
      absensi_today_list,
      recentSetoran: [],
      activeIzin
    });
  } catch (err) {
    return sendError(res, err.message, 500);
  }
};

/**
 * GET /api/dashboard/notif-counts
 * Menghitung jumlah antrean approval & pesan belum dibaca untuk badge sidebar + lonceng header Admin Desktop
 */
export const getAdminNotifCounts = async (req, res) => {
  try {
    const [izinRes, transferRes, setoranRes, pesanRes] = await Promise.all([
      pool.query(
        "SELECT COUNT(*) AS cnt FROM santri_perizinan WHERE status = 'Menunggu Persetujuan'"
      ).catch(() => [[{ cnt: 0 }]]),
      pool.query(
        `SELECT COUNT(*) AS cnt FROM keuangan_transaksi_pembayaran p
         WHERE p.status_pembayaran = 'Pending'
           AND (
             (p.bukti_transfer IS NOT NULL AND p.bukti_transfer != '')
             OR p.rekening_tujuan_id IS NOT NULL
             OR LOWER(COALESCE(p.channel_pembayaran, '')) LIKE '%transfer manual%'
             OR (
               (p.metode_pembayaran = 'Transfer' OR LOWER(COALESCE(p.channel_pembayaran, '')) LIKE '%transfer%')
               AND (p.snap_token IS NULL OR p.snap_token = '')
             )
           )`
      ).catch(() => [[{ cnt: 0 }]]),
      pool.query(
        "SELECT COUNT(*) AS cnt FROM keuangan_setoran_kas WHERE status_approval = 'Menunggu Approval'"
      ).catch(() => [[{ cnt: 0 }]]),
      pool.query(
        "SELECT COUNT(*) AS cnt FROM pesantren_pesan_komunikasi WHERE pengirim_role = 'wali' AND is_read_admin = 0"
      ).catch(() => [[{ cnt: 0 }]])
    ]);

    const perizinan_pending = Number(izinRes?.[0]?.[0]?.cnt || 0);
    const transfer_pending = Number(transferRes?.[0]?.[0]?.cnt || 0);
    const setoran_pending = Number(setoranRes?.[0]?.[0]?.cnt || 0);
    const pesan_unread = Number(pesanRes?.[0]?.[0]?.cnt || 0);

    const keuangan_total = transfer_pending + setoran_pending;
    const settings_total = pesan_unread;
    const grand_total = perizinan_pending + keuangan_total + pesan_unread;

    return sendSuccess(res, 'Notif counts retrieved', {
      perizinan_pending,
      transfer_pending,
      setoran_pending,
      pesan_unread,
      keuangan_total,
      settings_total,
      grand_total
    });
  } catch (err) {
    return sendError(res, err.message, 500);
  }
};
