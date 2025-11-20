const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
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

// List users (admin only)
router.get('/', authMiddleware, async (req, res) => {
  try {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Prohibido' });
    const [rows] = await db.pool.query('SELECT id, name, email, role, created_at FROM users');
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error en servidor' });
  }
});

// Create user (admin only)
router.post('/', authMiddleware, async (req, res) => {
  try {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Prohibido' });
    const { name, email, password, role } = req.body;
    if (!email || !password || !name) return res.status(400).json({ error: 'Faltan campos' });
    const hash = await bcrypt.hash(password, 10);
    const [r] = await db.pool.query('INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)', [name, email, hash, role || 'user']);
    const [rows] = await db.pool.query('SELECT id, name, email, role, created_at FROM users WHERE id = ?', [r.insertId]);
    res.json(rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error en servidor' });
  }
});

// Update user (admin only) - change role or name or password
router.put('/:id', authMiddleware, async (req, res) => {
  try {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Prohibido' });
    const id = req.params.id;
    const { name, role, password } = req.body;
    if (password) {
      const hash = await bcrypt.hash(password, 10);
      await db.pool.query('UPDATE users SET password = ? WHERE id = ?', [hash, id]);
    }
    if (name) await db.pool.query('UPDATE users SET name = ? WHERE id = ?', [name, id]);
    if (role) await db.pool.query('UPDATE users SET role = ? WHERE id = ?', [role, id]);
    const [rows] = await db.pool.query('SELECT id, name, email, role, created_at FROM users WHERE id = ?', [id]);
    res.json(rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error en servidor' });
  }
});

// Delete user (admin only)
router.delete('/:id', authMiddleware, async (req, res) => {
  try {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Prohibido' });
    const id = req.params.id;
    await db.pool.query('DELETE FROM users WHERE id = ?', [id]);
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error en servidor' });
  }
});

module.exports = router;
