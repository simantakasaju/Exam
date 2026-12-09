
require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const readline = require('readline');

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

const ask = q => new Promise(resolve => rl.question(q, resolve));

async function main() {
  try {
    await mongoose.connect(process.env.MONGODB_URI, {
      dbName: process.env.DB_NAME || 'ncit_intelligence'
    });

    const User = mongoose.model('User', new mongoose.Schema({
      username: String,
      password_hash: String,
      role: String,
      createdAt: Date
    }));

    const user = await User.findOne().sort({ createdAt: 1 });

    if (!user) {
      console.log('No administrator account found.');
      return;
    }

    console.log('Reset NCIT portal administrator login.');

    const username = (await ask('New username: ')).trim();
    const password = await ask('New password (minimum 12 characters): ');

    if (!/^[a-zA-Z0-9_.-]{3,80}$/.test(username)) {
      throw new Error('Invalid username.');
    }

    if (password.length < 12) {
      throw new Error('Password must have at least 12 characters.');
    }

    const duplicate = await User.findOne({
      username,
      _id: { $ne: user._id }
    });

    if (duplicate) throw new Error('Username already exists.');

    user.username = username;
    user.password_hash = await bcrypt.hash(password, 12);
    await user.save();

    console.log('\nAdministrator login reset successfully.');
    console.log('Username:', username);
    console.log('Open http://localhost:3000/login');

  } catch (error) {
    console.error('\nError:', error.message);
  } finally {
    await mongoose.disconnect();
    rl.close();
  }
}

main();
