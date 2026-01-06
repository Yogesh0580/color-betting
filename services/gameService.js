const Game = require('../models/Game');
const Bet = require('../models/Bet');
const User = require('../models/User');
const Transaction = require('../models/Transaction');
const { generateResult, getPayoutMultiplier, generateGameId } = require('../utils/resultGenerator');

class GameService {
    constructor(io) {
        this.io = io;
        this.currentGame = null;
        this.gameInterval = null;
        this.countdownInterval = null;
        this.manualResult = null;
        this.GAME_DURATION = 60;
        this.BETTING_CLOSE_BEFORE = 10;
    }

    async startGameLoop() {
        await this.startNewGame();
    }

    async startNewGame() {
        try {
            const gameId = generateGameId();
            const startTime = new Date();
            const endTime = new Date(startTime.getTime() + this.GAME_DURATION * 1000);

            this.manualResult = null;

            this.currentGame = await Game.create({
                gameId,
                startTime,
                endTime,
                status: 'betting'
            });

            this.io.to('game-room').emit('new-game', {
                gameId: this.currentGame.gameId,
                startTime: this.currentGame.startTime,
                endTime: this.currentGame.endTime,
                status: 'betting',
                remainingTime: this.GAME_DURATION
            });

            this.startCountdown();

            this.gameInterval = setTimeout(() => {
                this.endGame();
            }, this.GAME_DURATION * 1000);

            setTimeout(() => {
                this.closeBetting();
            }, (this.GAME_DURATION - this.BETTING_CLOSE_BEFORE) * 1000);

        } catch (error) {
            setTimeout(() => this.startNewGame(), 5000);
        }
    }

    startCountdown() {
        let remainingTime = this.GAME_DURATION;

        this.countdownInterval = setInterval(() => {
            remainingTime--;

            if (remainingTime >= 0) {
                this.io.to('game-room').emit('countdown', {
                    gameId: this.currentGame.gameId,
                    remainingTime,
                    isBettingOpen: remainingTime > this.BETTING_CLOSE_BEFORE
                });
            }

            if (remainingTime <= 0) {
                clearInterval(this.countdownInterval);
            }
        }, 1000);
    }

    async closeBetting() {
        if (this.currentGame) {
            this.currentGame.status = 'closed';
            await this.currentGame.save();

            this.io.to('game-room').emit('betting-closed', {
                gameId: this.currentGame.gameId
            });
        }
    }

    setManualResult(color) {
        if (['red', 'green', 'violet'].includes(color)) {
            this.manualResult = color;
            return true;
        }
        return false;
    }

    clearManualResult() {
        this.manualResult = null;
    }

    async endGame() {
        try {
            if (!this.currentGame) return;

            let result;
            if (this.manualResult) {
                result = this.manualResult;
            } else {
                result = generateResult();
            }

            this.currentGame.result = result;
            this.currentGame.status = 'completed';
            await this.currentGame.save();

            await this.processBets(this.currentGame.gameId, result);

            this.io.to('game-room').emit('game-result', {
                gameId: this.currentGame.gameId,
                result,
                status: 'completed'
            });

            if (this.countdownInterval) {
                clearInterval(this.countdownInterval);
            }

            this.manualResult = null;

            setTimeout(() => {
                this.startNewGame();
            }, 5000);

        } catch (error) {
            setTimeout(() => this.startNewGame(), 5000);
        }
    }

    async processBets(gameId, result) {
        try {
            const bets = await Bet.find({ gameId, status: 'pending' });

            for (const bet of bets) {
                const user = await User.findById(bet.userId);
                if (!user) continue;

                if (bet.color === result) {
                    const multiplier = getPayoutMultiplier(result);
                    const payout = bet.amount * multiplier;

                    bet.status = 'won';
                    bet.payout = payout;
                    await bet.save();

                    const balanceBefore = user.balance;
                    user.balance += payout;
                    await user.save();

                    await Transaction.create({
                        userId: user._id,
                        type: 'win',
                        amount: payout,
                        balanceBefore,
                        balanceAfter: user.balance,
                        description: `Won bet on ${result} - Game ${gameId}`,
                        reference: bet._id.toString()
                    });

                    this.io.to('game-room').emit('bet-result', {
                        userId: user._id,
                        gameId,
                        status: 'won',
                        color: bet.color,
                        payout,
                        newBalance: user.balance
                    });

                } else {
                    bet.status = 'lost';
                    bet.payout = 0;
                    await bet.save();

                    this.io.to('game-room').emit('bet-result', {
                        userId: user._id,
                        gameId,
                        status: 'lost',
                        color: bet.color,
                        payout: 0,
                        newBalance: user.balance
                    });
                }
            }

        } catch (error) {
            // Silent error handling
        }
    }

    async getBetStats() {
        if (!this.currentGame) return null;

        const stats = await Bet.aggregate([
            { $match: { gameId: this.currentGame.gameId } },
            {
                $group: {
                    _id: '$color',
                    count: { $sum: 1 },
                    totalAmount: { $sum: '$amount' }
                }
            }
        ]);

        const now = new Date();
        const remainingTime = Math.max(0, Math.floor((this.currentGame.endTime - now) / 1000));
        const isBettingOpen = remainingTime > this.BETTING_CLOSE_BEFORE;

        const result = {
            gameId: this.currentGame.gameId,
            status: this.currentGame.status,
            remainingTime,
            isBettingOpen,
            manualResultSet: this.manualResult,
            red: { count: 0, amount: 0 },
            green: { count: 0, amount: 0 },
            violet: { count: 0, amount: 0 },
            total: { count: 0, amount: 0 }
        };

        stats.forEach(s => {
            if (s._id === 'red') {
                result.red = { count: s.count, amount: s.totalAmount };
            } else if (s._id === 'green') {
                result.green = { count: s.count, amount: s.totalAmount };
            } else if (s._id === 'violet') {
                result.violet = { count: s.count, amount: s.totalAmount };
            }
            result.total.count += s.count;
            result.total.amount += s.totalAmount;
        });

        return result;
    }

    getCurrentGame() {
        return this.currentGame;
    }
}

module.exports = GameService;
