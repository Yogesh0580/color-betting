const crypto = require('crypto');

// Color probability distribution
// Red: 45%, Green: 45%, Violet: 10%
const COLORS = ['red', 'green', 'violet'];
const PROBABILITIES = [0.45, 0.45, 0.10];

// Payout multipliers
const PAYOUTS = {
    red: 2,
    green: 2,
    violet: 4.5
};

/**
 * Generates a cryptographically secure random color result
 * Uses weighted probability for fairness
 */
const generateResult = () => {
    // Generate a cryptographically secure random number between 0 and 1
    const randomBytes = crypto.randomBytes(4);
    const randomValue = randomBytes.readUInt32BE(0) / 0xFFFFFFFF;

    // Use cumulative probability to select color
    let cumulative = 0;
    for (let i = 0; i < COLORS.length; i++) {
        cumulative += PROBABILITIES[i];
        if (randomValue < cumulative) {
            return COLORS[i];
        }
    }

    // Fallback (should never reach here)
    return COLORS[0];
};

/**
 * Get payout multiplier for a color
 */
const getPayoutMultiplier = (color) => {
    return PAYOUTS[color] || 0;
};

/**
 * Generate a unique game ID based on timestamp
 * Format: YYYYMMDDHHMMSS
 */
const generateGameId = () => {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const seconds = String(now.getSeconds()).padStart(2, '0');
    return `${year}${month}${day}${hours}${minutes}${seconds}`;
};

module.exports = {
    generateResult,
    getPayoutMultiplier,
    generateGameId,
    COLORS,
    PAYOUTS
};
