import express from 'express';
import {
  getPesanWali,
  sendPesanFromWali,
  getAdminPesanThreads,
  getAdminPesanDetail,
  sendReplyFromAdmin,
  updateAdminMessage,
  deleteAdminMessage
} from '../controllers/pesan.controller.js';

const router = express.Router();

// Endpoint Orang Tua / Wali Santri
router.get('/wali/:santri_id', getPesanWali);
router.post('/wali', sendPesanFromWali);

// Endpoint Admin Pesantren
router.get('/admin/threads', getAdminPesanThreads);
router.get('/admin/messages/:santri_id', getAdminPesanDetail);
router.post('/admin/reply', sendReplyFromAdmin);
router.put('/admin/message/:id', updateAdminMessage);
router.delete('/admin/message/:id', deleteAdminMessage);

export default router;

