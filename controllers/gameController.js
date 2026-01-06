const Game = require('../models/Game');
const Bet = require('../models/Bet');
const User = require('../models/User');
const Transaction = require('../models/Transaction');
const { getPayoutMultiplier } = require('../utils/resultGenerator');

// @desc    Get current active game
// @route   GET /api/game/current
// @access  Private
exports.getCurrentGame = async (req, res) => {
    try {
        const game = await Game.findOne({
            status: { $in: ['betting', 'closed'] }
        }).sort({ createdAt: -1 });

        if (!game) {
            return res.status(404).json({ message: 'No active game found' });
        }

        const now = new Date();
        const remainingTime = Math.max(0, Math.floor((game.endTime - now) / 1000));

        res.json({
            gameId: game.gameId,
            status: game.status,
            startTime: game.startTime,
            endTime: game.endTime,
            remainingTime
        });

    } catch (error) {
        res.status(500).json({ message: 'Server error fetching game' });
    }
};

// @desc    Place a bet
// @route   POST /api/game/bet
// @access  Private
exports.placeBet = async (req, res) => {
    try {
        const { gameId, color, amount } = req.body;
        const userId = req.user._id;

        if (!gameId || !color || !amount) {
            return res.status(400).json({ message: 'Missing required fields' });
        }

        if (!['red', 'green', 'violet'].includes(color)) {
            return res.status(400).json({ message: 'Invalid color' });
        }

        if (amount < 10) {
            return res.status(400).json({ message: 'Minimum bet amount is ₹10' });
        }

        const game = await Game.findOne({ gameId });

        if (!game) {
            return res.status(404).json({ message: 'Game not found' });
        }

        if (game.status !== 'betting') {
            return res.status(400).json({ message: 'Betting is closed for this game' });
        }

        const user = await User.findById(userId);

        if (user.balance < amount) {
            return res.status(400).json({ message: 'Insufficient balance' });
        }

        const balanceBefore = user.balance;
        user.balance -= amount;
        await user.save();

        const bet = await Bet.create({
            userId,
            gameId,
            color,
            amount
        });

        game.totalBets += 1;
        game.totalAmount += amount;
        await game.save();

        await Transaction.create({
            userId,
            type: 'bet',
            amount: -amount,
            balanceBefore,
            balanceAfter: user.balance,
            description: `Bet on ${color} - Game ${gameId}`,
            reference: bet._id.toString()
        });

        res.status(201).json({
            message: 'Bet placed successfully',
            bet: {
                _id: bet._id,
                gameId: bet.gameId,
                color: bet.color,
                amount: bet.amount,
                potentialWin: amount * getPayoutMultiplier(color)
            },
            newBalance: user.balance
        });

    } catch (error) {
        res.status(500).json({ message: 'Server error placing bet' });
    }
};

// @desc    Get game history
// @route   GET /api/game/history
// @access  Private
exports.getGameHistory = async (req, res) => {
    try {
        const { page = 1, limit = 20 } = req.query;

        const games = await Game.find({ status: 'completed' })
            .sort({ createdAt: -1 })
            .limit(parseInt(limit))
            .skip((parseInt(page) - 1) * parseInt(limit));

        const total = await Game.countDocuments({ status: 'completed' });

        res.json({
            games,
            currentPage: parseInt(page),
            totalPages: Math.ceil(total / parseInt(limit)),
            total
        });

    } catch (error) {
        res.status(500).json({ message: 'Server error fetching history' });
    }
};

// @desc    Get user's betting history
// @route   GET /api/game/my-bets
// @access  Private
exports.getUserBets = async (req, res) => {
    try {
        const { page = 1, limit = 20 } = req.query;
        const userId = req.user._id;

        const bets = await Bet.find({ userId })
            .sort({ createdAt: -1 })
            .limit(parseInt(limit))
            .skip((parseInt(page) - 1) * parseInt(limit))
            .lean();

        const gameIds = [...new Set(bets.map(bet => bet.gameId))];
        const games = await Game.find({ gameId: { $in: gameIds } })
            .select('gameId result startTime endTime')
            .lean();

        const gameMap = {};
        games.forEach(game => {
            gameMap[game.gameId] = game;
        });

        const betsWithResults = bets.map(bet => ({
            ...bet,
            resultColor: gameMap[bet.gameId]?.result || null,
            gameStartTime: gameMap[bet.gameId]?.startTime || null,
            gameEndTime: gameMap[bet.gameId]?.endTime || null
        }));

        const total = await Bet.countDocuments({ userId });

        const stats = await Bet.aggregate([
            { $match: { userId: req.user._id } },
            {
                $group: {
                    _id: null,
                    totalBets: { $sum: 1 },
                    totalWon: { $sum: { $cond: [{ $eq: ['$status', 'won'] }, 1, 0] } },
                    totalLost: { $sum: { $cond: [{ $eq: ['$status', 'lost'] }, 1, 0] } },
                    totalAmount: { $sum: '$amount' },
                    totalPayout: { $sum: '$payout' }
                }
            }
        ]);

        res.json({
            bets: betsWithResults,
            currentPage: parseInt(page),
            totalPages: Math.ceil(total / parseInt(limit)),
            total,
            stats: stats[0] || { totalBets: 0, totalWon: 0, totalLost: 0, totalAmount: 0, totalPayout: 0 }
        });

    } catch (error) {
        res.status(500).json({ message: 'Server error fetching bets' });
    }
};

// @desc    Get recent results (last 10)
// @route   GET /api/game/recent-results
// @access  Public
exports.getRecentResults = async (req, res) => {
    try {
        const results = await Game.find({ status: 'completed' })
            .select('gameId result startTime endTime totalBets totalAmount createdAt')
            .sort({ createdAt: -1 })
            .limit(10);

        res.json(results);

    } catch (error) {
        res.status(500).json({ message: 'Server error fetching results' });
    }
};
