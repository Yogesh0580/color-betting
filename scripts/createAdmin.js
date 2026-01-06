require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const MONGODB_URI = process.env.MONGODB_URI;

// User schema (simplified for script)
const userSchema = new mongoose.Schema({
    username: String,
    email: String,
    password: String,
    role: { type: String, default: 'user' },
    balance: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true }
});

const User = mongoose.model('User', userSchema);

async function createAdmin() {
    try {
        await mongoose.connect(MONGODB_URI);

        // Check if admin exists
        const existingAdmin = await User.findOne({ email: 'admin@colorbet.com' });
        if (existingAdmin) {
            console.log('Admin already exists!');
            process.exit(0);
        }

        // Hash password
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash('admin123', salt);

        // Create admin
        const admin = await User.create({
            username: 'admin',
            email: 'admin@colorbet.com',
            password: hashedPassword,
            role: 'admin',
            balance: 0,
            isActive: true
        });

        console.log('✅ Admin user created successfully!');
        console.log('   Email: admin@colorbet.com');
        console.log('   Password: admin123');
        console.log('   ⚠️  Change the password after first login!');

        process.exit(0);
    } catch (error) {
        console.error('Error creating admin:', error);
        process.exit(1);
    }
}

createAdmin();
