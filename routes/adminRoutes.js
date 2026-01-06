const express = require('express');
const router = express.Router();
const {
    getDashboardStats,
    getAllUsers,
    toggleUserStatus,
    getPendingRecharges,
    approveRecharge,
    rejectRecharge,
    getPendingWithdrawals,
    approveWithdrawal,
    rejectWithdrawal,
    getGameStats,
    getPaymentSettings,
    updatePaymentSettings,
    getLiveBetStats,
    setGameResult,
    clearGameResult
} = require('../controllers/adminController');
const { protect } = require('../middleware/auth');
const { admin } = require('../middleware/admin');

// All routes require authentication and admin role
router.use(protect);
router.use(admin);

router.get('/dashboard', getDashboardStats);
router.get('/users', getAllUsers);
router.put('/users/:id/toggle-status', toggleUserStatus);
router.get('/recharges', getPendingRecharges);
router.put('/recharges/:id/approve', approveRecharge);
router.put('/recharges/:id/reject', rejectRecharge);
router.get('/withdrawals', getPendingWithdrawals);
router.put('/withdrawals/:id/approve', approveWithdrawal);
router.put('/withdrawals/:id/reject', rejectWithdrawal);
router.get('/game-stats', getGameStats);
router.get('/payment-settings', getPaymentSettings);
router.put('/payment-settings', updatePaymentSettings);

// Live game control
router.get('/live-bets', getLiveBetStats);
router.post('/set-result', setGameResult);
router.post('/clear-result', clearGameResult);

module.exports = router;
