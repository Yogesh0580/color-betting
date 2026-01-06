const User = require('../models/User');
const Game = require('../models/Game');
const Bet = require('../models/Bet');
const Transaction = require('../models/Transaction');
const RechargeRequest = require('../models/RechargeRequest');
const WithdrawRequest = require('../models/WithdrawRequest');
const Settings = require('../models/Settings');

// @desc    Get dashboard statistics
// @route   GET /api/admin/dashboard
// @access  Private/Admin
exports.getDashboardStats = async (req, res) => {
    try {
        const totalUsers = await User.countDocuments({ role: 'user' });
        const activeUsers = await User.countDocuments({ role: 'user', isActive: true });
        const totalGames = await Game.countDocuments({ status: 'completed' });

        // Calculate total bets and payouts
        const betStats = await Bet.aggregate([
            {
                $group: {
                    _id: null,
                    totalBets: { $sum: 1 },
                    totalBetAmount: { $sum: '$amount' },
                    totalPayout: { $sum: '$payout' }
                }
            }
        ]);

        // Pending requests
        const pendingRecharges = await RechargeRequest.countDocuments({ status: 'pending' });
        const pendingWithdrawals = await WithdrawRequest.countDocuments({ status: 'pending' });

        // Today's stats
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const todayStats = await Bet.aggregate([
            { $match: { createdAt: { $gte: today } } },
            {
                $group: {
                    _id: null,
                    todayBets: { $sum: 1 },
                    todayAmount: { $sum: '$amount' },
                    todayPayout: { $sum: '$payout' }
                }
            }
        ]);

        res.json({
            totalUsers,
            activeUsers,
            totalGames,
            totalBets: betStats[0]?.totalBets || 0,
            totalBetAmount: betStats[0]?.totalBetAmount || 0,
            totalPayout: betStats[0]?.totalPayout || 0,
            profit: (betStats[0]?.totalBetAmount || 0) - (betStats[0]?.totalPayout || 0),
            pendingRecharges,
            pendingWithdrawals,
            todayBets: todayStats[0]?.todayBets || 0,
            todayAmount: todayStats[0]?.todayAmount || 0,
            todayPayout: todayStats[0]?.todayPayout || 0,
            todayProfit: (todayStats[0]?.todayAmount || 0) - (todayStats[0]?.todayPayout || 0)
        });

    } catch (error) {
        
        res.status(500).json({ message: 'Server error fetching stats' });
    }
};

// @desc    Get all users
// @route   GET /api/admin/users
// @access  Private/Admin
exports.getAllUsers = async (req, res) => {
    try {
        const { page = 1, limit = 20, search } = req.query;

        const query = { role: 'user' };
        if (search) {
            query.$or = [
                { username: { $regex: search, $options: 'i' } },
                { email: { $regex: search, $options: 'i' } }
            ];
        }

        const users = await User.find(query)
            .select('-password')
            .sort({ createdAt: -1 })
            .limit(parseInt(limit))
            .skip((parseInt(page) - 1) * parseInt(limit));

        const total = await User.countDocuments(query);

        res.json({
            users,
            currentPage: parseInt(page),
            totalPages: Math.ceil(total / parseInt(limit)),
            total
        });

    } catch (error) {
        
        res.status(500).json({ message: 'Server error fetching users' });
    }
};

// @desc    Toggle user status
// @route   PUT /api/admin/users/:id/toggle-status
// @access  Private/Admin
exports.toggleUserStatus = async (req, res) => {
    try {
        const user = await User.findById(req.params.id);

        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }

        user.isActive = !user.isActive;
        await user.save();

        res.json({
            message: `User ${user.isActive ? 'activated' : 'deactivated'} successfully`,
            user: {
                _id: user._id,
                username: user.username,
                isActive: user.isActive
            }
        });

    } catch (error) {
        
        res.status(500).json({ message: 'Server error updating user' });
    }
};

// @desc    Get pending recharge requests
// @route   GET /api/admin/recharges
// @access  Private/Admin
exports.getPendingRecharges = async (req, res) => {
    try {
        const { status = 'pending', page = 1, limit = 20 } = req.query;

        const query = {};
        if (status !== 'all') {
            query.status = status;
        }

        const requests = await RechargeRequest.find(query)
            .populate('userId', 'username email phone')
            .sort({ createdAt: -1 })
            .limit(parseInt(limit))
            .skip((parseInt(page) - 1) * parseInt(limit));

        const total = await RechargeRequest.countDocuments(query);

        res.json({
            requests,
            currentPage: parseInt(page),
            totalPages: Math.ceil(total / parseInt(limit)),
            total
        });

    } catch (error) {
        
        res.status(500).json({ message: 'Server error fetching recharges' });
    }
};

// @desc    Approve recharge request
// @route   PUT /api/admin/recharges/:id/approve
// @access  Private/Admin
exports.approveRecharge = async (req, res) => {
    try {
        const request = await RechargeRequest.findById(req.params.id);

        if (!request) {
            return res.status(404).json({ message: 'Request not found' });
        }

        if (request.status !== 'pending') {
            return res.status(400).json({ message: 'Request already processed' });
        }

        // Update request status
        request.status = 'approved';
        request.processedBy = req.user._id;
        request.processedAt = new Date();
        request.adminNote = req.body.note || 'Approved';
        await request.save();

        // Credit user balance
        const user = await User.findById(request.userId);
        const balanceBefore = user.balance;
        user.balance += request.amount;
        await user.save();

        // Create transaction record
        await Transaction.create({
            userId: request.userId,
            type: 'deposit',
            amount: request.amount,
            balanceBefore,
            balanceAfter: user.balance,
            description: `Recharge approved - UTR: ${request.utrNumber}`,
            reference: request._id.toString()
        });

        res.json({
            message: 'Recharge approved successfully',
            request: {
                _id: request._id,
                amount: request.amount,
                status: request.status
            },
            userBalance: user.balance
        });

    } catch (error) {
        
        res.status(500).json({ message: 'Server error approving recharge' });
    }
};

// @desc    Reject recharge request
// @route   PUT /api/admin/recharges/:id/reject
// @access  Private/Admin
exports.rejectRecharge = async (req, res) => {
    try {
        const request = await RechargeRequest.findById(req.params.id);

        if (!request) {
            return res.status(404).json({ message: 'Request not found' });
        }

        if (request.status !== 'pending') {
            return res.status(400).json({ message: 'Request already processed' });
        }

        request.status = 'rejected';
        request.processedBy = req.user._id;
        request.processedAt = new Date();
        request.adminNote = req.body.note || 'Rejected';
        await request.save();

        res.json({
            message: 'Recharge rejected',
            request: {
                _id: request._id,
                status: request.status
            }
        });

    } catch (error) {
        
        res.status(500).json({ message: 'Server error rejecting recharge' });
    }
};

// @desc    Get pending withdrawal requests
// @route   GET /api/admin/withdrawals
// @access  Private/Admin
exports.getPendingWithdrawals = async (req, res) => {
    try {
        const { status = 'pending', page = 1, limit = 20 } = req.query;

        const query = {};
        if (status !== 'all') {
            query.status = status;
        }

        const requests = await WithdrawRequest.find(query)
            .populate('userId', 'username email phone')
            .sort({ createdAt: -1 })
            .limit(parseInt(limit))
            .skip((parseInt(page) - 1) * parseInt(limit));

        const total = await WithdrawRequest.countDocuments(query);

        res.json({
            requests,
            currentPage: parseInt(page),
            totalPages: Math.ceil(total / parseInt(limit)),
            total
        });

    } catch (error) {
        
        res.status(500).json({ message: 'Server error fetching withdrawals' });
    }
};

// @desc    Process withdrawal (approve)
// @route   PUT /api/admin/withdrawals/:id/approve
// @access  Private/Admin
exports.approveWithdrawal = async (req, res) => {
    try {
        const request = await WithdrawRequest.findById(req.params.id);

        if (!request) {
            return res.status(404).json({ message: 'Request not found' });
        }

        if (request.status !== 'pending') {
            return res.status(400).json({ message: 'Request already processed' });
        }

        request.status = 'approved';
        request.processedBy = req.user._id;
        request.processedAt = new Date();
        request.adminNote = req.body.note || 'Payment sent';
        await request.save();

        res.json({
            message: 'Withdrawal approved and marked as paid',
            request: {
                _id: request._id,
                amount: request.amount,
                upiId: request.upiId,
                status: request.status
            }
        });

    } catch (error) {
        
        res.status(500).json({ message: 'Server error approving withdrawal' });
    }
};

// @desc    Reject withdrawal
// @route   PUT /api/admin/withdrawals/:id/reject
// @access  Private/Admin
exports.rejectWithdrawal = async (req, res) => {
    try {
        const request = await WithdrawRequest.findById(req.params.id);

        if (!request) {
            return res.status(404).json({ message: 'Request not found' });
        }

        if (request.status !== 'pending') {
            return res.status(400).json({ message: 'Request already processed' });
        }

        // Refund the amount
        const user = await User.findById(request.userId);
        const balanceBefore = user.balance;
        user.balance += request.amount;
        await user.save();

        // Update request
        request.status = 'rejected';
        request.processedBy = req.user._id;
        request.processedAt = new Date();
        request.adminNote = req.body.note || 'Rejected';
        await request.save();

        // Create refund transaction
        await Transaction.create({
            userId: request.userId,
            type: 'refund',
            amount: request.amount,
            balanceBefore,
            balanceAfter: user.balance,
            description: `Withdrawal rejected - Amount refunded`,
            reference: request._id.toString()
        });

        res.json({
            message: 'Withdrawal rejected and amount refunded',
            request: {
                _id: request._id,
                status: request.status
            },
            userBalance: user.balance
        });

    } catch (error) {
        
        res.status(500).json({ message: 'Server error rejecting withdrawal' });
    }
};

// @desc    Get game statistics
// @route   GET /api/admin/game-stats
// @access  Private/Admin
exports.getGameStats = async (req, res) => {
    try {
        // Color distribution
        const colorStats = await Game.aggregate([
            { $match: { status: 'completed', result: { $ne: null } } },
            {
                $group: {
                    _id: '$result',
                    count: { $sum: 1 }
                }
            }
        ]);

        // Recent games
        const recentGames = await Game.find({ status: 'completed' })
            .sort({ createdAt: -1 })
            .limit(20);

        res.json({
            colorDistribution: colorStats,
            recentGames
        });

    } catch (error) {
        
        res.status(500).json({ message: 'Server error fetching game stats' });
    }
};

// @desc    Get payment settings (UPI, QR)
// @route   GET /api/admin/payment-settings
// @access  Private/Admin
exports.getPaymentSettings = async (req, res) => {
    try {
        const upiId = await Settings.getSetting('upiId', '');
        const upiName = await Settings.getSetting('upiName', '');
        const qrCodeUrl = await Settings.getSetting('qrCodeUrl', '');

        res.json({
            upiId,
            upiName,
            qrCodeUrl
        });

    } catch (error) {
        
        res.status(500).json({ message: 'Server error fetching settings' });
    }
};

// @desc    Update payment settings (UPI, QR)
// @route   PUT /api/admin/payment-settings
// @access  Private/Admin
exports.updatePaymentSettings = async (req, res) => {
    try {
        const { upiId, upiName, qrCodeUrl } = req.body;

        if (upiId !== undefined) {
            await Settings.setSetting('upiId', upiId);
        }
        if (upiName !== undefined) {
            await Settings.setSetting('upiName', upiName);
        }
        if (qrCodeUrl !== undefined) {
            await Settings.setSetting('qrCodeUrl', qrCodeUrl);
        }

        res.json({
            message: 'Payment settings updated successfully',
            settings: {
                upiId: await Settings.getSetting('upiId', ''),
                upiName: await Settings.getSetting('upiName', ''),
                qrCodeUrl: await Settings.getSetting('qrCodeUrl', '')
            }
        });

    } catch (error) {
        
        res.status(500).json({ message: 'Server error updating settings' });
    }
};

// @desc    Get live bet statistics for current game
// @route   GET /api/admin/live-bets
// @access  Private/Admin
exports.getLiveBetStats = async (req, res) => {
    try {
        const gameService = req.app.get('gameService');
        const stats = await gameService.getBetStats();

        if (!stats) {
            return res.status(404).json({ message: 'No active game' });
        }

        res.json(stats);

    } catch (error) {
        
        res.status(500).json({ message: 'Server error fetching bet stats' });
    }
};

// @desc    Set manual result for current game
// @route   POST /api/admin/set-result
// @access  Private/Admin
exports.setGameResult = async (req, res) => {
    try {
        const { color } = req.body;

        if (!color || !['red', 'green', 'violet'].includes(color)) {
            return res.status(400).json({ message: 'Invalid color. Must be red, green, or violet' });
        }

        const gameService = req.app.get('gameService');
        const currentGame = gameService.getCurrentGame();

        if (!currentGame) {
            return res.status(404).json({ message: 'No active game' });
        }

        if (currentGame.status === 'completed') {
            return res.status(400).json({ message: 'Game already completed' });
        }

        const success = gameService.setManualResult(color);

        if (success) {
            res.json({
                message: `Result set to ${color}. Will be applied when game ends.`,
                gameId: currentGame.gameId,
                manualResult: color
            });
        } else {
            res.status(400).json({ message: 'Failed to set result' });
        }

    } catch (error) {
        
        res.status(500).json({ message: 'Server error setting result' });
    }
};

// @desc    Clear manual result (use auto-generate)
// @route   POST /api/admin/clear-result
// @access  Private/Admin
exports.clearGameResult = async (req, res) => {
    try {
        const gameService = req.app.get('gameService');
        gameService.clearManualResult();

        res.json({ message: 'Manual result cleared. Will use auto-generate.' });

    } catch (error) {
        
        res.status(500).json({ message: 'Server error clearing result' });
    }
};
