import express from 'express';
import { getDashboardStats, getAdminNotifCounts } from '../controllers/dashboard.controller.js';

const router = express.Router();

router.get('/stats', getDashboardStats);
router.get('/notif-counts', getAdminNotifCounts);

export default router;
