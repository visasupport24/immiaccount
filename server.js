const express = require('express');
const mysql = require('mysql2/promise');
const path = require('path');
require('dotenv').config();

const app = express();
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.get('/logo.png', (req, res) => {
  res.sendFile(path.join(__dirname, 'logo.png'));
});

app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'admin.html'));
});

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

// টেবিল তৈরি ও নতুন কলাম অটো-আপডেট
async function initDatabase() {
  try {
    await pool.execute(`
      CREATE TABLE IF NOT EXISTS applicants (
        id INT AUTO_INCREMENT PRIMARY KEY,
        full_name VARCHAR(150),
        passport_number VARCHAR(100),
        dob DATE,
        nationality VARCHAR(100),
        ref_number VARCHAR(100),
        visa_type VARCHAR(150),
        entry_type VARCHAR(50),
        expiry_date VARCHAR(50),
        photo LONGTEXT,
        overall_status VARCHAR(100),
        nominee_status VARCHAR(100),
        nominee_doc LONGTEXT,
        nominee_note TEXT,
        biometric_status VARCHAR(100),
        biometric_doc LONGTEXT,
        biometric_note TEXT,
        visa_status VARCHAR(100),
        visa_doc LONGTEXT,
        visa_note TEXT,
        others_status VARCHAR(100),
        others_doc LONGTEXT,
        others_note TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    const extraCols = [
      "ADD COLUMN nominee_note TEXT",
      "ADD COLUMN biometric_note TEXT",
      "ADD COLUMN visa_note TEXT",
      "ADD COLUMN others_status VARCHAR(100)",
      "ADD COLUMN others_doc LONGTEXT",
      "ADD COLUMN others_note TEXT"
    ];
    for (const col of extraCols) {
      try { await pool.execute(`ALTER TABLE applicants ${col}`); } catch (e) {}
    }
    console.log('Database & all columns ready!');
  } catch (err) {
    console.error('Database init error:', err);
  }
}
initDatabase();

// ১. মেইন লগইন
app.post('/api/login', async (req, res) => {
  const { docNumber, dob } = req.body;
  try {
    const [rows] = await pool.execute(
      'SELECT id FROM applicants WHERE passport_number = ? AND dob = ?',
      [docNumber, dob]
    );
    if (rows.length > 0) {
      res.json({ success: true, verifiedId: rows[0].id });
    } else {
      res.json({ success: false, message: 'Invalid Passport Number or Date of Birth.' });
    }
  } catch (error) {
    res.status(500).json({ success: false, message: 'Database error.' });
  }
});

// ২. লিস্ট দেখানোর API
app.get('/api/applicants', async (req, res) => {
  try {
    const [rows] = await pool.execute(
      `SELECT id, full_name, passport_number, dob, nationality, ref_number, visa_type, entry_type, expiry_date, 
              photo, overall_status, nominee_status, nominee_note, biometric_status, biometric_note, 
              visa_status, visa_note, others_status, others_note 
       FROM applicants ORDER BY id ASC`
    );
    res.json({ success: true, data: rows });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch list.' });
  }
});

// ৩. নির্দিষ্ট ব্যক্তির বিস্তারিত তথ্য
app.post('/api/applicant/:id/details', async (req, res) => {
  const { id } = req.params;
  const { docNumber, dob } = req.body;

  try {
    const [rows] = await pool.execute(
      `SELECT id, full_name, passport_number, dob, nationality, ref_number, visa_type, entry_type, expiry_date, 
              photo, nominee_status, biometric_status, visa_status, others_status 
       FROM applicants WHERE id = ? AND passport_number = ? AND dob = ?`,
      [id, docNumber, dob]
    );
    if (rows.length > 0) {
      res.json({ success: true, data: rows[0] });
    } else {
      res.json({ success: false, message: 'Passport Number or Date of Birth does not match!' });
    }
  } catch (error) {
    res.status(500).json({ success: false, message: 'Verification error.' });
  }
});

// ৪. ডকুমেন্ট ও তার উপরের রঙিন নোট দেখার API
app.post('/api/applicant/:id/doc/:type', async (req, res) => {
  const { id, type } = req.params;
  const { docNumber, dob } = req.body;

  const allowedTypes = {
    nominee: { doc: 'nominee_doc', note: 'nominee_note' },
    biometric: { doc: 'biometric_doc', note: 'biometric_note' },
    visa: { doc: 'visa_doc', note: 'visa_note' },
    others: { doc: 'others_doc', note: 'others_note' }
  };
  const target = allowedTypes[type];
  if (!target) return res.status(400).json({ success: false });

  try {
    const [rows] = await pool.execute(
      `SELECT ${target.doc} AS docData, ${target.note} AS docNote FROM applicants WHERE id = ? AND passport_number = ? AND dob = ?`,
      [id, docNumber, dob]
    );
    if (rows.length > 0 && (rows[0].docData || rows[0].docNote)) {
      res.json({ success: true, docData: rows[0].docData, docNote: rows[0].docNote });
    } else {
      res.json({ success: false, message: 'No document uploaded yet.' });
    }
  } catch (error) {
    res.status(500).json({ success: false, message: 'Error loading document.' });
  }
});

// ৫. অ্যাডমিন থেকে নতুন তথ্য সেভ
app.post('/api/admin/add', async (req, res) => {
  const {
    adminPass, fullName, passportNumber, dob, nationality, refNumber,
    visaType, entryType, expiryDate, photo, overallStatus,
    nomineeStatus, nomineeDoc, nomineeNote,
    biometricStatus, biometricDoc, biometricNote,
    visaStatus, visaDoc, visaNote,
    othersStatus, othersDoc, othersNote
  } = req.body;

  const validPass = process.env.ADMIN_PASSWORD || 'admin123';
  if (adminPass !== validPass) {
    return res.status(401).json({ success: false, message: 'Wrong Admin Password!' });
  }

  try {
    await pool.execute(
      `INSERT INTO applicants 
      (full_name, passport_number, dob, nationality, ref_number, visa_type, entry_type, expiry_date, photo, overall_status, 
       nominee_status, nominee_doc, nominee_note, biometric_status, biometric_doc, biometric_note, 
       visa_status, visa_doc, visa_note, others_status, others_doc, others_note) 
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [fullName, passportNumber, dob, nationality, refNumber, visaType, entryType, expiryDate, photo, overallStatus,
       nomineeStatus, nomineeDoc, nomineeNote, biometricStatus, biometricDoc, biometricNote,
       visaStatus, visaDoc, visaNote, othersStatus, othersDoc, othersNote]
    );
    res.json({ success: true, message: 'Applicant added successfully!' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: 'Failed to save data.' });
  }
});

// ৬. অ্যাডমিন থেকে আপডেট
app.put('/api/admin/update/:id', async (req, res) => {
  const { id } = req.params;
  const {
    adminPass, fullName, passportNumber, dob, nationality, refNumber,
    visaType, entryType, expiryDate, photo, overallStatus,
    nomineeStatus, nomineeDoc, nomineeNote,
    biometricStatus, biometricDoc, biometricNote,
    visaStatus, visaDoc, visaNote,
    othersStatus, othersDoc, othersNote
  } = req.body;

  const validPass = process.env.ADMIN_PASSWORD || 'admin123';
  if (adminPass !== validPass) {
    return res.status(401).json({ success: false, message: 'Wrong Admin Password!' });
  }

  try {
        // কলামগুলো না থাকলে জোরপূর্বক তৈরি করে নেবে
    const cols = [
      "ADD COLUMN nominee_note TEXT",
      "ADD COLUMN biometric_note TEXT",
      "ADD COLUMN visa_note TEXT",
      "ADD COLUMN others_status VARCHAR(100)",
      "ADD COLUMN others_doc LONGTEXT",
      "ADD COLUMN others_note TEXT"
    ];
    for (const c of cols) {
      try { await pool.execute(`ALTER TABLE applicants ${c}`); } catch (e) {}
    }

    await pool.execute(
      `UPDATE applicants SET 
        full_name=?, passport_number=?, dob=?, nationality=?, ref_number=?, 
        visa_type=?, entry_type=?, expiry_date=?, overall_status=?, 
        nominee_status=?, nominee_note=?, biometric_status=?, biometric_note=?, 
        visa_status=?, visa_note=?, others_status=?, others_note=? 
       WHERE id=?`,
      [fullName, passportNumber, dob, nationality, refNumber, visaType, entryType, expiryDate, overallStatus,
       nomineeStatus, nomineeNote, biometricStatus, biometricNote, visaStatus, visaNote, othersStatus, othersNote, id]
    );

    if (photo) await pool.execute('UPDATE applicants SET photo=? WHERE id=?', [photo, id]);
    if (nomineeDoc) await pool.execute('UPDATE applicants SET nominee_doc=? WHERE id=?', [nomineeDoc, id]);
    if (biometricDoc) await pool.execute('UPDATE applicants SET biometric_doc=? WHERE id=?', [biometricDoc, id]);
    if (visaDoc) await pool.execute('UPDATE applicants SET visa_doc=? WHERE id=?', [visaDoc, id]);
    if (othersDoc) await pool.execute('UPDATE applicants SET others_doc=? WHERE id=?', [othersDoc, id]);

    res.json({ success: true, message: 'Applicant updated successfully!' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: 'Failed to update data.' });
  }
});

// ৭. ডিলিট API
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
