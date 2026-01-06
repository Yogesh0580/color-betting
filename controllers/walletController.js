const User = require('../models/User');
const Transaction = require('../models/Transaction');
const RechargeRequest = require('../models/RechargeRequest');
const WithdrawRequest = require('../models/WithdrawRequest');
const Settings = require('../models/Settings');

// @desc    Get wallet balance
// @route   GET /api/wallet/balance
// @access  Private
exports.getBalance = async (req, res) => {
    try {
        const user = await User.findById(req.user._id);

        res.json({
            balance: user.balance
        });

    } catch (error) {
        res.status(500).json({ message: 'Server error fetching balance' });
    }
};

// @desc    Get UPI payment details for recharge
// @route   GET /api/wallet/payment-details
// @access  Private
exports.getPaymentDetails = async (req, res) => {
    try {
        const { amount } = req.query;

        if (!amount || amount < 100) {
            return res.status(400).json({ message: 'Minimum recharge amount is ₹100' });
        }

        const upiId = await Settings.getSetting('upiId', process.env.UPI_ID || 'yourname@paytm');
        const upiName = await Settings.getSetting('upiName', process.env.UPI_NAME || 'Color Prediction Game');
        const qrCodeUrl = await Settings.getSetting('qrCodeUrl', '');

        res.json({
            upiId,
            upiName,
            qrCodeUrl,
            amount: parseInt(amount),
            note: `Recharge for ${req.user.username}`
        });

    } catch (error) {
        res.status(500).json({ message: 'Server error fetching payment details' });
    }
};

// @desc    Submit recharge request with UTR
// @route   POST /api/wallet/recharge
// @access  Private
exports.submitRecharge = async (req, res) => {
    try {
        const { amount, utrNumber } = req.body;
        const userId = req.user._id;

        if (!amount || !utrNumber) {
            return res.status(400).json({ message: 'Amount and UTR number are required' });
        }

        if (amount < 100) {
            return res.status(400).json({ message: 'Minimum recharge amount is ₹100' });
        }

        const existingUTR = await RechargeRequest.findOne({ utrNumber });
        if (existingUTR) {
            return res.status(400).json({ message: 'This UTR number has already been used' });
        }

        const rechargeRequest = await RechargeRequest.create({
            userId,
            amount,
            utrNumber
        });

        res.status(201).json({
            message: 'Recharge request submitted successfully',
            request: {
                _id: rechargeRequest._id,
                amount: rechargeRequest.amount,
                utrNumber: rechargeRequest.utrNumber,
                status: rechargeRequest.status,
                createdAt: rechargeRequest.createdAt
            }
        });

    } catch (error) {
        res.status(500).json({ message: 'Server error submitting recharge' });
    }
};

// @desc    Get user's recharge requests
// @route   GET /api/wallet/recharge-status
// @access  Private
exports.getRechargeStatus = async (req, res) => {
    try {
        const requests = await RechargeRequest.find({ userId: req.user._id })
            .sort({ createdAt: -1 })
            .limit(10);

        res.json(requests);

    } catch (error) {
        res.status(500).json({ message: 'Server error fetching recharge status' });
    }
};

// @desc    Request withdrawal
// @route   POST /api/wallet/withdraw
// @access  Private
exports.requestWithdraw = async (req, res) => {
    try {
        const { amount, upiId } = req.body;
        const userId = req.user._id;

        if (!amount || !upiId) {
            return res.status(400).json({ message: 'Amount and UPI ID are required' });
        }

        if (amount < 100) {
            return res.status(400).json({ message: 'Minimum withdrawal amount is ₹100' });
        }

        const user = await User.findById(userId);
        if (user.balance < amount) {
            return res.status(400).json({ message: 'Insufficient balance' });
        }

        const pendingWithdraw = await WithdrawRequest.findOne({
            userId,
            status: 'pending'
        });
        if (pendingWithdraw) {
            return res.status(400).json({
                message: 'You already have a pending withdrawal request'
            });
        }

        const balanceBefore = user.balance;
        user.balance -= amount;
        await user.save();

        const withdrawRequest = await WithdrawRequest.create({
            userId,
            amount,
            upiId
        });

        await Transaction.create({
            userId,
            type: 'withdraw',
            amount: -amount,
            balanceBefore,
            balanceAfter: user.balance,
            description: `Withdrawal request to ${upiId}`,
            reference: withdrawRequest._id.toString()
        });

        res.status(201).json({
            message: 'Withdrawal request submitted successfully',
            request: {
                _id: withdrawRequest._id,
                amount: withdrawRequest.amount,
                upiId: withdrawRequest.upiId,
                status: withdrawRequest.status,
                createdAt: withdrawRequest.createdAt
            },
            newBalance: user.balance
        });

    } catch (error) {
        res.status(500).json({ message: 'Server error requesting withdrawal' });
    }
};

// @desc    Get user's withdrawal requests
// @route   GET /api/wallet/withdraw-status
// @access  Private
exports.getWithdrawStatus = async (req, res) => {
    try {
        const requests = await WithdrawRequest.find({ userId: req.user._id })
            .sort({ createdAt: -1 })
            .limit(10);

        res.json(requests);

    } catch (error) {
        res.status(500).json({ message: 'Server error fetching withdrawal status' });
    }
};

// @desc    Get transaction history
// @route   GET /api/wallet/transactions
// @access  Private
exports.getTransactions = async (req, res) => {
    try {
        const { page = 1, limit = 20, type } = req.query;
        const userId = req.user._id;

        const query = { userId };
        if (type) {
            query.type = type;
        }

        const transactions = await Transaction.find(query)
            .sort({ createdAt: -1 })
            .limit(parseInt(limit))
            .skip((parseInt(page) - 1) * parseInt(limit));

        const total = await Transaction.countDocuments(query);

        res.json({
            transactions,
            currentPage: parseInt(page),
            totalPages: Math.ceil(total / parseInt(limit)),
            total
        });

    } catch (error) {
        res.status(500).json({ message: 'Server error fetching transactions' });
    }
};
