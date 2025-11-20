const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const db = require('../db');

const JWT_SECRET = process.env.JWT_SECRET || 'verysecretkey';

function authMiddleware(req, res, next) {
  const h = req.headers.authorization;
  if (!h) return res.status(401).json({ error: 'No autorizado' });
  const parts = h.split(' ');
  if (parts.length !== 2) return res.status(401).json({ error: 'No autorizado' });
  const token = parts[1];
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = payload;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Token inválido' });
  }
}

// list vehicles, allow filtering by owner_id
router.get('/', authMiddleware, async (req, res) => {
  try {
    const { propietario } = req.query;
    // if explicit propietario filter provided (admin use), return those
    if (propietario) {
      const [rows] = await db.pool.query('SELECT v.* FROM vehicles v WHERE v.propietario = ?', [propietario]);
      return res.json(rows);
    }
    // admins can see all vehicles
    if (req.user.role === 'admin') {
      const [rows] = await db.pool.query('SELECT v.* FROM vehicles v');
      return res.json(rows);
    }
    // regular users see only vehicles where propietario matches their name
    const [rows] = await db.pool.query('SELECT v.* FROM vehicles v WHERE v.propietario = ?', [req.user.name]);
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error en servidor' });
  }
});

// allow admin to add vehicle for any owner, or user to add their own
router.post('/', authMiddleware, async (req, res) => {
  try {
    const { plate, model, color, propietario } = req.body;
    const ownerName = propietario || req.user.name;
    const [r] = await db.pool.query('INSERT INTO vehicles (plate, model, color, propietario, entry_time) VALUES (?, ?, ?, ?, NOW())', [plate, model, color, ownerName]);
    const [rows] = await db.pool.query('SELECT v.* FROM vehicles v WHERE v.id = ?', [r.insertId]);
    res.json(rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error en servidor' });
  }
});

// Finalize a vehicle's stay: set exit_time to NOW() and compute price
router.post('/:id/finalize', authMiddleware, async (req, res) => {
  try {
    const id = req.params.id;
    // fetch entry_time
    const [rows] = await db.pool.query('SELECT entry_time FROM vehicles WHERE id = ?', [id]);
    if (!rows[0]) return res.status(404).json({ error: 'Vehículo no encontrado' });
    const entry = rows[0].entry_time;
    const exit = new Date();
    // compute minutes diff
    const diffMs = exit - new Date(entry);
    const diffMin = Math.ceil(diffMs / 60000);
    const halfHours = Math.ceil(diffMin / 30);
    const price = halfHours * 1;
    await db.pool.query('UPDATE vehicles SET exit_time = ?, price = ? WHERE id = ?', [exit, price, id]);
    const [updated] = await db.pool.query('SELECT v.* FROM vehicles v WHERE v.id = ?', [id]);
    res.json(updated[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error en servidor' });
  }
});

module.exports = router;
