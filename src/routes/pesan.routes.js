import express from 'express';
import {
  getPesanWali,
  sendPesanFromWali,
  getAdminPesanThreads,
  getAdminPesanDetail,
  sendReplyFromAdmin,
  getFaqList,
  getPublicFaqList,
  updateFaqSetting,
  createFaqItem,
  updateFaqItem,
  deleteFaqItem
} from '../controllers/pesan.controller.js';

const router = express.Router();

// Endpoint Orang Tua / Wali Santri
router.get('/wali/:santri_id', getPesanWali);
router.post('/wali', sendPesanFromWali);

// Endpoint FAQ Auto-Reply (Kata Kunci)
router.get('/faq', getFaqList);
router.get('/faq/public', getPublicFaqList);
router.put('/faq/setting', updateFaqSetting);
router.post('/faq', createFaqItem);
router.put('/faq/:id', updateFaqItem);
router.delete('/faq/:id', deleteFaqItem);

// Endpoint Admin Pesantren
router.get('/admin/threads', getAdminPesanThreads);
router.get('/admin/messages/:santri_id', getAdminPesanDetail);
router.post('/admin/reply', sendReplyFromAdmin);

export default router;

