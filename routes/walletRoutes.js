const express = require('express');
const router = express.Router();
const {
    getBalance,
    getPaymentDetails,
    submitRecharge,
    getRechargeStatus,
    requestWithdraw,
    getWithdrawStatus,
    getTransactions
} = require('../controllers/walletController');
const { protect } = require('../middleware/auth');

router.get('/balance', protect, getBalance);
router.get('/payment-details', protect, getPaymentDetails);
router.post('/recharge', protect, submitRecharge);
router.get('/recharge-status', protect, getRechargeStatus);
router.post('/withdraw', protect, requestWithdraw);
router.get('/withdraw-status', protect, getWithdrawStatus);
router.get('/transactions', protect, getTransactions);

module.exports = router;
