import 'dotenv/config';
import express from 'express';
import pg from 'pg';

const app = express();
const PORT = process.env.PORT || 3000;

// database setup
const { Pool } = pg;
const pool = new Pool({
  user: process.env.DB_USER,
  host: process.env.DB_HOST,
  database: process.env.DB_NAME,
  password: process.env.DB_PASSWORD,
  port: process.env.DB_PORT,
  ssl: { rejectUnauthorized: false }
});

// 2. GET route to fetch all records from a table
app.get('/api/satellite_tles/', async (req, res) => {
  try {
    const result = await pool.query('select s.payload_name, od.TLE1, od.TLE2\
                                    from satellites s\
                                    right join orbit_data od\
                                    on s.norad_id = od.norad_id\
                                    ORDER BY od.norad_id LIMIT 500;');
    res.status(200).json(result.rows);
  } catch (err) {
    console.error('Database query error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// 2. GET route to fetch all records from a table
app.get('/api/satellite_tles/:offset', async (req, res) => {
  try {
    const { offset } = req.params;
    const result = await pool.query('select s.payload_name, od.TLE1, od.TLE2\
                                    from satellites s\
                                    right join orbit_data od\
                                    on s.norad_id = od.norad_id\
                                    WHERE od.norad_id > $1 ORDER BY od.norad_id LIMIT 500;', [offset]);
    res.status(200).json(result.rows);
  } catch (err) {
    console.error('Database query error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// route for orbits
// this route will return the TLEs of every satellite for the requested day
app.get('/api/orbits', async (req, res)=>{

  const at = new Date(req.query.at ?? '');
  // check if the date is valid
  if(Number.isNaN(at.getTime())){
    return res.status(400).json({error: 'at must be a valid ISO timestamp'});
  }

  const upper = convertToTLEDate(at);
  // the lower bound is Jan 1st of 2025
  const lower = (at.getUTCFullYear() % 100) * 1000 + 1;

  try{
    const {rows} = await pool.query(`
      SELECT s.norad_id, s.payload_name AS name, od.time_stamp, od.tle1, od.tle2
      FROM satellites s
      CROSS JOIN LATERAL (
        SELECT time_stamp, tle1, tle2
        FROM orbit_data
        WHERE norad_id = s.norad_id AND time_stamp BETWEEN $2 AND $1
        ORDER BY time_stamp DESC
        LIMIT 1
      ) od
      ORDER BY s.norad_id
      `,
      [upper, lower]);
    
    res.status(200).json({at: at.toISOString(), count: rows.length, data: rows});

  } catch(err){
    console.error('Database query error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});



app.listen(PORT, () => {
  console.log(`API running at http://localhost:${PORT}`);
});



// this helper function converts the ISO date to the TLE epoch format
function convertToTLEDate(isoDate) {
  const year = isoDate.getUTCFullYear();
  const dayOfYear = (isoDate.getTime() - Date.UTC(year, 0, 1))/ 86_400_000 + 1;
  return (year % 100) * 1000 + dayOfYear;
}