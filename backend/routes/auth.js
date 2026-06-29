const express = require("express");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const { query } = require("../config/db");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();

router.post("/login", async (req, res, next) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ message: "Username and password are required." });
    }

    if (!process.env.JWT_SECRET) {
      return res.status(500).json({ message: "JWT_SECRET is not configured on the server." });
    }

    const login = username.trim().toLowerCase();
    const { rows } = await query(
      `SELECT id, fullname, username, email, password_hash, role
       FROM admins
       WHERE LOWER(username) = $1 OR LOWER(email) = $1`,
      [login]
    );

    const admin = rows[0];
    if (!admin || !(await bcrypt.compare(password, admin.password_hash))) {
      return res.status(401).json({ message: "Invalid login credentials." });
    }

    const token = jwt.sign(
      { id: admin.id, fullname: admin.fullname, username: admin.username, email: admin.email, role: admin.role },
      process.env.JWT_SECRET,
      { expiresIn: "8h" }
    );

    res.json({
      token,
      admin: { id: admin.id, fullname: admin.fullname, username: admin.username, email: admin.email, role: admin.role }
    });
  } catch (error) {
    next(error);
  }
});

router.get("/me", requireAuth, (req, res) => {
  res.json({ admin: req.admin });
});

module.exports = router;
