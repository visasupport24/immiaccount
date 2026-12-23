const express = require('express');
const mysql = require('mysql2/promise');
const path = require('path');
require('dotenv').config();

const app = express();
// ছবি ও PDF আপলোডের জন্য 25MB পর্যন্ত লিমিট দেওয়া হলো
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));

// মেইন পেজ এবং অ্যাডমিন পেজের রাউট
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'admin.html'));
});

// Aiven MySQL কানেকশন
const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  ssl: {
    rejectUnauthorized: false
  }
});

// নতুন টেবিল তৈরি (applicants)
async function initDatabase() {
  try {
    await pool.execute(`
      CREATE TABLE IF NOT EXISTS applicants (
        id INT AUTO_INCREMENT PRIMARY KEY,
        full_name VARCHAR(150),
        passport_number VARCHAR(100),
        dob DATE,
        photo LONGTEXT,
        overall_status VARCHAR(100),
        nominee_status VARCHAR(100),
        nominee_doc LONGTEXT,
        biometric_status VARCHAR(100),
        biometric_doc LONGTEXT,
        visa_status VARCHAR(100),
        visa_doc LONGTEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    console.log('Applicants table is ready!');
  } catch (err) {
    console.error('Database init error:', err);
  }
}
initDatabase();

// ১. ইউজার লগইন ভেরিফিকেশন API (পাসপোর্ট নম্বর ও জন্মতারিখ দিয়ে)
app.post('/api/login', async (req, res) => {
  const { docNumber, dob } = req.body;
  try {
    const [rows] = await pool.execute(
      'SELECT id FROM applicants WHERE passport_number = ? AND dob = ?',
      [docNumber, dob]
    );
    if (rows.length > 0) {
      res.json({ success: true });
    } else {
      res.json({ success: false, message: 'Invalid Passport Number or Date of Birth.' });
    }
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: 'Database error.' });
  }
});

// ২. সব ব্যক্তির লিস্ট পাওয়ার API (ছবি, নাম ও স্ট্যাটাসসহ)
app.get('/api/applicants', async (req, res) => {
  try {
    const [rows] = await pool.execute(
      'SELECT id, full_name, passport_number, photo, overall_status, nominee_status, biometric_status, visa_status FROM applicants ORDER BY id ASC'
    );
    res.json({ success: true, data: rows });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch list.' });
  }
});

// ৩. নির্দিষ্ট ব্যক্তির ডকুমেন্ট দেখার API
app.get('/api/applicant/:id/doc/:type', async (req, res) => {
  const { id, type } = req.params;
  const allowedColumns = {
    nominee: 'nominee_doc',
    biometric: 'biometric_doc',
    visa: 'visa_doc'
  };
  const col = allowedColumns[type];
  if (!col) return res.status(400).json({ success: false });

  try {
    const [rows] = await pool.execute(`SELECT ${col} AS docData FROM applicants WHERE id = ?`, [id]);
    if (rows.length > 0 && rows[0].docData) {
      res.json({ success: true, docData: rows[0].docData });
    } else {
      res.json({ success: false, message: 'No document uploaded yet.' });
    }
  } catch (error) {
    res.status(500).json({ success: false, message: 'Error loading document.' });
  }
});

// ৪. অ্যাডমিন থেকে নতুন তথ্য ও ডকুমেন্ট সেভ করার API
app.post('/api/admin/add', async (req, res) => {
  const {
    adminPass, fullName, passportNumber, dob, photo,
    overallStatus, nomineeStatus, nomineeDoc,
    biometricStatus, biometricDoc, visaStatus, visaDoc
  } = req.body;

  // অ্যাডমিন পাসওয়ার্ড চেক (ডিফল্ট: admin123)
  const validPass = process.env.ADMIN_PASSWORD || 'admin123';
  if (adminPass !== validPass) {
    return res.status(401).json({ success: false, message: 'Wrong Admin Password!' });
  }

  try {
    await pool.execute(
      `INSERT INTO applicants 
      (full_name, passport_number, dob, photo, overall_status, nominee_status, nominee_doc, biometric_status, biometric_doc, visa_status, visa_doc) 
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [fullName, passportNumber, dob, photo, overallStatus, nomineeStatus, nomineeDoc, biometricStatus, biometricDoc, visaStatus, visaDoc]
    );
    res.json({ success: true, message: 'Applicant added successfully!' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: 'Failed to save data.' });
  }
});

// ৫. অ্যাডমিন থেকে তথ্য ডিলিট করার API
app.delete('/api/admin/delete/:id', async (req, res) => {
  const { adminPass } = req.body;
  const validPass = process.env.ADMIN_PASSWORD || 'admin123';
  if (adminPass !== validPass) {
    return res.status(401).json({ success: false, message: 'Wrong Admin Password!' });
  }
  try {
    await pool.execute('DELETE FROM applicants WHERE id = ?', [req.params.id]);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log('Server running on port ' + PORT));
