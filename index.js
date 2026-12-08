import 'dotenv/config';
import express from 'express';
import pg from 'pg';
import cors from 'cors';

const app = express();
const PORT = process.env.PORT || 3000;

// cors setup
//const allowedOrgins = process.env.CORS_ORIGINS?.split(',') ?? [];
app.use(cors({
  origin: ["http://localhost:5173", "https://satellite-viewer-cjgd.onrender.com"],
  methods: ['GET'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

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


  //TODO remove later
  const limit = Number(req.query.limit ?? 100);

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
      LIMIT $3
      `,
      [upper, lower, limit]);
    
    res.status(200).json({at: at.toISOString(), count: rows.length, data: rows});

  } catch(err){
    console.error('Database query error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// this route gets the details for one satellite
app.get('/api/satellite', async (req, res) => {
  const noradId = req.query.norad_id;
  if (!noradId) {
    return res.status(400).json({ error: 'Missing norad_id query parameter' });
  }

  try{
    const { rows } = await pool.query(`
        SELECT s.norad_id, s.satcat_id, s.payload_name, s.sat_type, s.piece, s.op_orbit, s.status, s.ldate, s.ddate, s.sat_owner AS owner,
        o.short_name_state AS country, o.long_name_state AS country_full,
        l.launch_date,
        ls.short_name AS site, ls.full_name AS site_full, ls.location_name, ls.longitude, ls.latitude
        FROM satellites s
        LEFT JOIN organizations o ON o.state_code = s.state
        LEFT JOIN launches l ON l.norad_id = s.norad_id
        LEFT JOIN launch_sites ls ON ls.site = l.site
        WHERE s.norad_id = $1
        LIMIT 1
      `,
    [noradId]);

    if(rows.length === 0) return res.status(404).json({error: 'Not found'});
    res.json(rows[0]);

  }catch(err){
    console.error('Database query error: ', err);
    res.status(500).json({error: 'Internal server error' });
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