import express from 'express';
import { 
  getDashboardKeuanganWali, 
  buatTransaksiPembayaran, 
  batalkanTransaksiPembayaran,
  lanjutkanPembayaran,
  konfirmasiPembayaranBerhasil, 
  getKuitansiPembayaran,
  getRekapKeuanganAdmin,
  getRekapKeuanganPaginated,
  getHomeKeuanganSummary,
  getKasMasukSahList,
  getTunggakanSppBulananList,
  createTagihanAdmin,
  updateTagihanAdmin,
  deleteTagihanAdmin,
  deleteAllTagihanAdmin,
  getAnakYatimListAdmin,
  setAnakYatimAndDeleteTagihanAdmin,
  unsetAnakYatimAdmin,
  getPinHapusStatus,
  updatePinHapusTagihan,
  getMasterKomponenList,
  createMasterKomponen,
  updateMasterKomponen,
  deleteMasterKomponen,
  createKomponenAdmin,
  updateKomponenAdmin,
  deleteKomponenAdmin,
  generateAutoTagihanAdmin,
  bayarTagihanLangsungAdmin,
  cekStatusMidtransAdmin,
  webhookBniHandler,
  webhookIpaymuHandler,
  webhookMidtransHandler,
  getSiklusSpp,
  updateSiklusSpp,
  bersihkanFakeDataKeuangan,
  getSantriKasirSearch,
  getBukuKasAndKantong,
  createBukuKasEntry,
  updateBukuKasEntry,
  cairkanSaldoMidtransKeBank,
  deleteBukuKasEntry,
  batalTransaksiTunaiBukuKas,
  updateTransaksiTunaiBukuKas
} from '../controllers/keuangan.controller.js';
import {
  getKomponenAlokasiList,
  saveKomponenAlokasi,
  deleteKomponenAlokasi,
  getRekapPemasukanKategori,
  getStatusPembayaranSantri
} from '../controllers/keuanganAdvanced.controller.js';
import {
  getMasterBankList,
  createMasterBank,
  updateMasterBank,
  deleteMasterBank,
  getTransferManualConfig,
  updateTransferManualConfig,
  createRekeningTransfer,
  updateRekeningTransfer,
  deleteRekeningTransfer,
  buatTransaksiTransferManual,
  getTransferManualListAdmin,
  approveTransferManualAdmin,
  rejectTransferManualAdmin
} from '../controllers/keuanganManual.controller.js';
import {
  hitungInputanSistemSetoran,
  getSetoranKasList,
  createSetoranKas,
  approveSetoranKas,
  rejectSetoranKas,
  deleteSetoranKas
} from '../controllers/keuanganSetoran.controller.js';
import { getLaporanKeuanganLengkap, getLaporanFilterOptions } from '../controllers/keuanganLaporan.controller.js';

const router = express.Router();

// Webhook Resmi Midtrans Payment Callback (Notification URL)
router.post('/webhook/midtrans', webhookMidtransHandler);
router.get('/webhook/midtrans', (req, res) => res.json({ status: 'OK', message: 'Midtrans Webhook Endpoint Ready' }));

// Webhook Resmi iPaymu Payment Callback (Live Production)
router.post('/webhook/ipaymu', webhookIpaymuHandler);
router.get('/webhook/ipaymu', webhookIpaymuHandler);

// Webhook Resmi BNI Direct API / Virtual Account Payment Callback
router.post('/webhook/bni', webhookBniHandler);
router.get('/webhook/bni', (req, res) => res.json({ status: '000', message: 'BNI Webhook Endpoint Ready' }));

// Endpoint Khusus Wali Santri (Mobile) & Kasir Tagihan
router.get('/kasir/santri-search', getSantriKasirSearch);
router.get('/admin/santri-search', getSantriKasirSearch);
router.get('/wali/dashboard', getDashboardKeuanganWali);
router.get('/tagihan/:santriId', getDashboardKeuanganWali);
router.get('/santri/:santriId', getDashboardKeuanganWali);
router.post('/wali/bayar', buatTransaksiPembayaran);
router.post('/wali/lanjutkan', lanjutkanPembayaran);
router.post('/wali/batal', batalkanTransaksiPembayaran);
router.post('/wali/verifikasi', konfirmasiPembayaranBerhasil);
router.get('/wali/kuitansi', getKuitansiPembayaran);

// Endpoint Admin Desktop & Beranda Cepat
router.get('/admin/home-summary', getHomeKeuanganSummary);
router.get('/home-summary', getHomeKeuanganSummary);
router.get('/admin/kas-masuk-sah', getKasMasukSahList);
router.get('/kas-masuk-sah', getKasMasukSahList);
router.get('/admin/tunggakan-spp', getTunggakanSppBulananList);
router.get('/tunggakan-spp', getTunggakanSppBulananList);
router.get('/admin/rekap', getRekapKeuanganAdmin);
router.get('/rekap', getRekapKeuanganAdmin);
router.get('/admin/rekap-list', getRekapKeuanganPaginated);
router.get('/rekap-list', getRekapKeuanganPaginated);
router.get('/siklus-spp', getSiklusSpp);
router.post('/siklus-spp', updateSiklusSpp);
router.get('/admin/siklus-spp', getSiklusSpp);
router.post('/admin/siklus-spp', updateSiklusSpp);
router.post('/admin/tagihan', createTagihanAdmin);
router.put('/admin/tagihan/:id', updateTagihanAdmin);
router.get('/admin/pin-hapus/status', getPinHapusStatus);
router.post('/admin/pin-hapus', updatePinHapusTagihan);
router.post('/admin/tagihan/hapus-semua', deleteAllTagihanAdmin);
router.get('/admin/anak-yatim', getAnakYatimListAdmin);
router.post('/admin/anak-yatim/hapus-tagihan', setAnakYatimAndDeleteTagihanAdmin);
router.delete('/admin/anak-yatim/:santriId', unsetAnakYatimAdmin);
router.delete('/admin/tagihan/:id', deleteTagihanAdmin);
router.delete('/tagihan/:id', deleteTagihanAdmin);
router.post('/admin/generate-auto', generateAutoTagihanAdmin);
router.post('/admin/bayar-langsung', bayarTagihanLangsungAdmin);
router.post('/admin/cek-status-midtrans', cekStatusMidtransAdmin);
router.post('/admin/bersihkan-fake-data', bersihkanFakeDataKeuangan);

// Endpoint Master Komponen Biaya & Master Kode Komponen
router.get('/admin/master-komponen', getMasterKomponenList);
router.post('/admin/master-komponen', createMasterKomponen);
router.put('/admin/master-komponen/:id', updateMasterKomponen);
router.delete('/admin/master-komponen/:id', deleteMasterKomponen);
router.post('/admin/komponen', createKomponenAdmin);
router.put('/admin/komponen/:id', updateKomponenAdmin);
router.delete('/admin/komponen/:id', deleteKomponenAdmin);

// Endpoint 3 Kantong Saldo, Pencairan Midtrans & Buku Kas Operasional
router.get('/buku-kas', getBukuKasAndKantong);
router.get('/admin/buku-kas', getBukuKasAndKantong);
router.post('/buku-kas', createBukuKasEntry);
router.post('/admin/buku-kas', createBukuKasEntry);
router.put('/buku-kas/:id', updateBukuKasEntry);
router.put('/admin/buku-kas/:id', updateBukuKasEntry);
router.post('/cairkan-midtrans', cairkanSaldoMidtransKeBank);
router.post('/admin/cairkan-midtrans', cairkanSaldoMidtransKeBank);
router.delete('/buku-kas/:id', deleteBukuKasEntry);
router.delete('/admin/buku-kas/:id', deleteBukuKasEntry);
router.put('/transaksi-tunai/:id', updateTransaksiTunaiBukuKas);
router.put('/admin/transaksi-tunai/:id', updateTransaksiTunaiBukuKas);
router.delete('/transaksi-tunai/:id', batalTransaksiTunaiBukuKas);
router.delete('/admin/transaksi-tunai/:id', batalTransaksiTunaiBukuKas);

// Endpoint Poin 6: Rekapitulasi Pemasukan Berdasarkan Kategori & Alokasi Sub-Komponen
router.get('/admin/rekap-kategori', getRekapPemasukanKategori);
router.get('/rekap-kategori', getRekapPemasukanKategori);
router.get('/admin/komponen-alokasi', getKomponenAlokasiList);
router.post('/admin/komponen-alokasi', saveKomponenAlokasi);
router.delete('/admin/komponen-alokasi/:id', deleteKomponenAlokasi);

// Endpoint Poin 7: Filter Status Pembayaran Santri (Sudah Membayar vs Belum Membayar)
router.get('/admin/status-pembayaran', getStatusPembayaranSantri);
router.get('/status-pembayaran', getStatusPembayaranSantri);

// Endpoint Transfer Bank Manual (Multi-Rekening + Upload Bukti + Approval Admin)
router.get('/transfer-manual/config', getTransferManualConfig);
router.get('/admin/transfer-manual/config', getTransferManualConfig);
router.post('/admin/transfer-manual/config', updateTransferManualConfig);
router.get('/master-bank', getMasterBankList);
router.get('/admin/master-bank', getMasterBankList);
router.post('/admin/master-bank', createMasterBank);
router.put('/admin/master-bank/:id', updateMasterBank);
router.delete('/admin/master-bank/:id', deleteMasterBank);
router.post('/admin/rekening', createRekeningTransfer);
router.put('/admin/rekening/:id', updateRekeningTransfer);
router.delete('/admin/rekening/:id', deleteRekeningTransfer);
router.post('/wali/bayar-manual', buatTransaksiTransferManual);
router.get('/admin/transfer-manual/list', getTransferManualListAdmin);
router.get('/transfer-manual/list', getTransferManualListAdmin);
router.post('/admin/transfer-manual/:id/approve', approveTransferManualAdmin);
router.post('/admin/transfer-manual/:id/reject', rejectTransferManualAdmin);

// Endpoint Setoran Kas & Rekonsiliasi Uang Fisik (Approval Owner di Mobile)
router.get('/setoran-kas/hitung-sistem', hitungInputanSistemSetoran);
router.get('/admin/setoran-kas/hitung-sistem', hitungInputanSistemSetoran);
router.get('/setoran-kas', getSetoranKasList);
router.get('/admin/setoran-kas', getSetoranKasList);
router.get('/owner/setoran-kas', getSetoranKasList);
router.post('/setoran-kas', createSetoranKas);
router.post('/admin/setoran-kas', createSetoranKas);
router.post('/setoran-kas/:id/approve', approveSetoranKas);
router.post('/owner/setoran-kas/:id/approve', approveSetoranKas);
router.post('/setoran-kas/:id/reject', rejectSetoranKas);
router.post('/owner/setoran-kas/:id/reject', rejectSetoranKas);
router.delete('/setoran-kas/:id', deleteSetoranKas);
router.delete('/admin/setoran-kas/:id', deleteSetoranKas);

// Endpoint Laporan Keuangan Lengkap (Desktop)
router.get('/admin/laporan-filter-options', getLaporanFilterOptions);
router.get('/laporan-filter-options', getLaporanFilterOptions);
router.get('/admin/laporan-lengkap', getLaporanKeuanganLengkap);
router.get('/laporan-lengkap', getLaporanKeuanganLengkap);

export default router;

