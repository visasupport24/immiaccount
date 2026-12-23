const express = require('express');
const mysql = require('mysql2/promise');
const path = require('path');
require('dotenv').config();

const app = express();
app.use(express.json());

// মেইন ফোল্ডার থেকে index.html ফাইলটি দেখানোর রাউট
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// Aiven MySQL কানেকশন সেটআপ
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

// সার্ভার চালু হওয়ার সাথে সাথে অটোমেটিক টেবিল ও ডেমো ডেটা তৈরির ফাংশন
async function initDatabase() {
  try {
    await pool.execute(`
      CREATE TABLE IF NOT EXISTS visas (
        id INT AUTO_INCREMENT PRIMARY KEY,
        doc_type VARCHAR(50),
        ref_type VARCHAR(50),
        ref_number VARCHAR(100),
        dob DATE,
        doc_number VARCHAR(100),
        country VARCHAR(10),
        visa_status VARCHAR(50),
        visa_subclass VARCHAR(100),
        expiry_date DATE
      )
    `);
    console.log('Visas table is ready!');

    // টেবিলে কোনো ডেটা না থাকলে একটি ডেমো ডেটা যোগ করবে
    const [existing] = await pool.execute('SELECT COUNT(*) AS count FROM visas');
    if (existing[0].count === 0) {
      await pool.execute(
        `INSERT INTO visas (doc_type, ref_type, ref_number, dob, doc_number, country, visa_status, visa_subclass, expiry_date)
         VALUES ('passport', 'trn', 'TRN123456', '1995-05-15', 'A12345678', 'BD', 'In Effect (Active)', 'Student Visa (Subclass 500)', '2027-12-31')`
      );
      console.log('Demo visa record inserted!');
    }
  } catch (err) {
    console.error('Database initialization error:', err);
  }
}

initDatabase();

// ভিসা চেক করার API
app.post('/api/check-visa', async (req, res) => {
  const { docType, refType, refNumber, dob, docNumber, country } = req.body;

  try {
    const [rows] = await pool.execute(
      'SELECT visa_status, visa_subclass, expiry_date FROM visas WHERE doc_type = ? AND ref_type = ? AND ref_number = ? AND dob = ? AND doc_number = ? AND country = ?',
      [docType, refType, refNumber, dob, docNumber, country]
    );

    if (rows.length > 0) {
      res.json({ success: true, data: rows[0] });
    } else {
      res.json({ success: false, message: 'No matching visa record found.' });
    }
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: 'Database connection error.' });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log('Server running on port ' + PORT));
