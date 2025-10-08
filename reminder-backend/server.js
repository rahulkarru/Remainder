const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json()); // JSON parsing middleware


// Replace below with your actual connection string from MongoDB Atlas
const mongoURI = process.env.mongo_URI;
mongoose.connect(mongoURI, {
  useNewUrlParser: true,
  useUnifiedTopology: true,
}).then(() => console.log('MongoDB Connected'))
  .catch((err) => console.error('MongoDB connection error:', err));

// User Schema (simplified with just username for example)
const userSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true },
});

const User = mongoose.model('User', userSchema);

// Group Schema
const groupSchema = new mongoose.Schema({
  name: { type: String, required: true },
  linkCode: { type: String, unique: true, required: true },
  members: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }], // User references
  admin: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }, // Group admin user
});

const Group = mongoose.model('Group', groupSchema);

// Reminder Schema
const reminderSchema = new mongoose.Schema({
  group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', required: true },
  title: { type: String, required: true },
  description: { type: String },
  remindAt: { type: Date, required: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  createdAt: { type: Date, default: Date.now },
});

const Reminder = mongoose.model('Reminder', reminderSchema);

// -- ROUTES --

// Health check
app.get('/', (req, res) => res.send('Collaborative Reminder API is running'));

// Create a user (simple username/signup example)
app.post('/api/users', async (req, res) => {
  const { username } = req.body;
  if (!username) return res.status(400).json({ message: 'Username required' });

  try {
    // Check if user already exists
    const existingUser = await User.findOne({ username });
    if (existingUser) {
      return res.status(409).json({ message: 'Username already taken' });
    }

    const user = new User({ username });
    await user.save();
    res.status(201).json(user);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'User creation failed' });
  }
});


// Create a group (any user can create and become admin)
app.post('/api/groups', async (req, res) => {
  const { name, adminUsername } = req.body;
  if (!name || !adminUsername) return res.status(400).json({ message: 'Group name and admin username required' });

  try {
    // Find admin user
    const admin = await User.findOne({ username: adminUsername });
    if (!admin) return res.status(404).json({ message: 'Admin user not found' });

    // Generate unique 6-char code for joining group
    const linkCode = Math.random().toString(36).substring(2, 8);

    // Create group with admin as member and admin
    const group = new Group({ name, linkCode, members: [admin._id], admin: admin._id });
    await group.save();

    res.status(201).json(group);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Group creation failed' });
  }
});

// Join a group via linkCode
app.post('/api/groups/join', async (req, res) => {
  const { username, linkCode } = req.body;
  if (!username || !linkCode) return res.status(400).json({ message: 'Username and group link code required' });

  try {
    const user = await User.findOne({ username });
    if (!user) return res.status(404).json({ message: 'User not found' });

    const group = await Group.findOne({ linkCode });
    if (!group) return res.status(404).json({ message: 'Group not found' });

    // Add user to group members if not already present
    if (!group.members.includes(user._id)) {
      group.members.push(user._id);
      await group.save();
    }

    res.json({ message: `User joined group ${group.name}`, group });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Joining group failed' });
  }
});

// Create a reminder for a group by a user
app.post('/api/groups/:groupId/reminders', async (req, res) => {
  const { groupId } = req.params;
  const { title, description, remindAt, username } = req.body;

  if (!title || !remindAt || !username) return res.status(400).json({ message: 'Missing required fields' });

  try {
    const group = await Group.findById(groupId);
    if (!group) return res.status(404).json({ message: 'Group not found' });

    const user = await User.findOne({ username });
    if (!user) return res.status(404).json({ message: 'User not found' });

    // Check if user is member of group
    if (!group.members.includes(user._id)) {
      return res.status(403).json({ message: 'User is not a member of this group' });
    }

    // Create reminder
    const reminder = new Reminder({
      group: group._id,
      title,
      description,
      remindAt: new Date(remindAt),
      createdBy: user._id,
    });
    await reminder.save();

    res.status(201).json(reminder);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Creating reminder failed' });
  }
});

// Get all reminders for a group
app.get('/api/groups/:groupId/reminders', async (req, res) => {
  const { groupId } = req.params;

  try {
    const reminders = await Reminder.find({ group: groupId }).sort({ remindAt: 1 });
    res.json(reminders);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Fetching reminders failed' });
  }
});

const PORT = process.env.PORT;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));