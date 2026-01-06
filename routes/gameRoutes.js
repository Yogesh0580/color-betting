const express = require('express');
const router = express.Router();
const {
    getCurrentGame,
    placeBet,
    getGameHistory,
    getUserBets,
    getRecentResults
} = require('../controllers/gameController');
const { protect } = require('../middleware/auth');

router.get('/current', protect, getCurrentGame);
router.post('/bet', protect, placeBet);
router.get('/history', protect, getGameHistory);
router.get('/my-bets', protect, getUserBets);
router.get('/recent-results', getRecentResults);

module.exports = router;
