const express = require('express');
const path = require('path');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

app.use('/api/bookings', require('./routes/bookings'));
app.use('/api/chargers', require('./routes/chargers'));
app.use('/api/employees', require('./routes/employees'));
app.use('/api/config', require('./routes/config'));

// SPA fallback
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`EV Charger app running on http://localhost:${PORT}`));
