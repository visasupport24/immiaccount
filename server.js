const express = require('express');
const mysql = require('mysql2/promise');
const fs = require('fs');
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
    ca: fs.readFileSync(path.join(__dirname, 'ca.pem'))
  }
});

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
