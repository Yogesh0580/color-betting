const mongoose = require('mongoose');

const betSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    gameId: {
        type: String,
        required: true
    },
    color: {
        type: String,
        enum: ['red', 'green', 'violet'],
        required: true
    },
    amount: {
        type: Number,
        required: true,
        min: 10
    },
    status: {
        type: String,
        enum: ['pending', 'won', 'lost'],
        default: 'pending'
    },
    payout: {
        type: Number,
        default: 0
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
});

// Index for faster queries
betSchema.index({ userId: 1, gameId: 1 });
betSchema.index({ gameId: 1, status: 1 });

// TTL Index - Auto delete bets after 1 day (86400 seconds)
betSchema.index({ createdAt: 1 }, { expireAfterSeconds: 86400 });

module.exports = mongoose.model('Bet', betSchema);
