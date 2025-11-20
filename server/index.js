require('dotenv').config();
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('./db');

const authRoutes = require('./routes/auth');
const usersRoutes = require('./routes/users');
const vehiclesRoutes = require('./routes/vehicles');

const app = express();
app.use(cors());
app.use(express.json());

// simple request logger for debugging API calls
app.use((req, res, next) => {
  if (req.path.startsWith('/api')) console.log('[api] ', req.method, req.path);
  next();
});

app.use('/api', authRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/vehicles', vehiclesRoutes);

// debug route to list mounted API routes (simple)
app.get('/api/debug', (req, res) => {
  res.json({ routes: ['/api/login', '/api/me', '/api/users', '/api/vehicles'] });
});

// 404 logger for API
app.use((req, res, next) => {
  if (req.path.startsWith('/api')) {
    console.warn('API 404:', req.method, req.path);
  }
  next();
});

const PORT = process.env.PORT || 3001;

async function ensureInit() {
  // Create database and tables if needed
  try {
    await db.ensureDatabase();

    // seed admin user and sample data if no users exist
    const [rows] = await db.pool.query('SELECT COUNT(*) as cnt FROM users');
    if (rows[0].cnt === 0) {
      console.log('No users found — insertando usuario admin y datos de ejemplo');
      const passwordHash = await bcrypt.hash('0000', 10);
      await db.pool.query('INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)', ['Administrador', 'admin@local', passwordHash, 'admin']);
      const userPass = await bcrypt.hash('user123', 10);
      const r = await db.pool.query('INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)', ['Usuario Demo', 'user@local', userPass, 'user']);
      const userId = r[0].insertId;
      await db.pool.query('INSERT INTO vehicles (plate, model, color, owner_id) VALUES ?',[ [ ['ABC123','Toyota Corolla','Blanco',userId], ['XYZ789','Nissan Versa','Rojo',userId] ] ]);
      console.log('Datos iniciales creados: admin@local / 0000   y user@local / user123');
    }
  } catch (err) {
    console.error('Error inicializando base de datos:', err);
    process.exit(1);
  }
}

ensureInit().then(()=>{
  app.listen(PORT, ()=> console.log(`Backend API escuchando en http://localhost:${PORT}`));
});
