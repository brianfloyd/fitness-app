import express from 'express';
import pool from '../db/connection.js';

const router = express.Router();

function getTodayLocal(timezone = 'America/Denver') {
  const d = new Date();
  const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' });
  return formatter.format(d);
}

function getTimestampInTimezone(timezone = 'America/Denver') {
  return new Date().toLocaleString('en-US', { timeZone: timezone });
}

async function getProfileTimezone(profileId) {
  const result = await pool.query('SELECT timezone FROM profiles WHERE id = $1', [profileId]);
  return result.rows[0]?.timezone || 'America/Denver';
}

router.get('/', async (req, res) => {
  try {
    const profileId = req.profileId;
    const { date } = req.query;
    const timezone = await getProfileTimezone(profileId);
    const targetDate = date || getTodayLocal(timezone);
    
    const result = await pool.query(
      `SELECT * FROM daily_habits WHERE profile_id = $1 AND date = $2`,
      [profileId, targetDate]
    );
    
    if (result.rows.length === 0) {
      return res.json({
        date: targetDate,
        sun_completed: false,
        sun_completed_at: null,
        sun_duration_minutes: 30,
        meditation_completed: false,
        meditation_completed_at: null,
        meditation_duration_minutes: null,
        notes: null,
      });
    }
    
    const habit = result.rows[0];
    res.json({
      id: habit.id,
      date: habit.date,
      sun_completed: habit.sun_completed,
      sun_completed_at: habit.sun_completed_at,
      sun_duration_minutes: habit.sun_duration_minutes,
      meditation_completed: habit.meditation_completed,
      meditation_completed_at: habit.meditation_completed_at,
      meditation_duration_minutes: habit.meditation_duration_minutes,
      notes: habit.notes,
    });
  } catch (error) {
    console.error('Error fetching habits:', error);
    res.status(500).json({ error: 'Failed to fetch habits' });
  }
});

router.post('/', async (req, res) => {
  try {
    const profileId = req.profileId;
    const { 
      date, 
      sun_completed, 
      sun_duration_minutes,
      meditation_completed,
      meditation_duration_minutes,
      notes 
    } = req.body;
    
    const timezone = await getProfileTimezone(profileId);
    const targetDate = date || getTodayLocal(timezone);
    const now = new Date();
    
    const result = await pool.query(
      `INSERT INTO daily_habits (
        profile_id, date, sun_completed, sun_completed_at, sun_duration_minutes,
        meditation_completed, meditation_completed_at, meditation_duration_minutes, notes
      ) VALUES (
        $1, $2,
        COALESCE($3::boolean, FALSE),
        CASE WHEN $3::boolean IS TRUE THEN $4::timestamptz ELSE NULL::timestamptz END,
        COALESCE($5::int, 30),
        COALESCE($6::boolean, FALSE),
        CASE WHEN $6::boolean IS TRUE THEN $7::timestamptz ELSE NULL::timestamptz END,
        $8::int, $9
      )
      ON CONFLICT (profile_id, date) DO UPDATE SET
        sun_completed = CASE WHEN $3::boolean IS NULL THEN daily_habits.sun_completed ELSE $3::boolean END,
        sun_completed_at = CASE
          WHEN $3::boolean IS NULL THEN daily_habits.sun_completed_at
          WHEN $3::boolean IS TRUE AND COALESCE(daily_habits.sun_completed, FALSE) = FALSE THEN $4::timestamptz
          WHEN $3::boolean IS FALSE THEN NULL
          ELSE daily_habits.sun_completed_at
        END,
        sun_duration_minutes = COALESCE($5::int, daily_habits.sun_duration_minutes),
        meditation_completed = CASE WHEN $6::boolean IS NULL THEN daily_habits.meditation_completed ELSE $6::boolean END,
        meditation_completed_at = CASE
          WHEN $6::boolean IS NULL THEN daily_habits.meditation_completed_at
          WHEN $6::boolean IS TRUE AND COALESCE(daily_habits.meditation_completed, FALSE) = FALSE THEN $7::timestamptz
          WHEN $6::boolean IS FALSE THEN NULL
          ELSE daily_habits.meditation_completed_at
        END,
        meditation_duration_minutes = COALESCE($8, daily_habits.meditation_duration_minutes),
        notes = COALESCE($9, daily_habits.notes),
        updated_at = CURRENT_TIMESTAMP
      RETURNING *`,
      [
        profileId,
        targetDate,
        sun_completed ?? null,
        sun_completed ? now : null,
        sun_duration_minutes ?? null,
        meditation_completed ?? null,
        meditation_completed ? now : null,
        meditation_duration_minutes ?? null,
        notes ?? null,
      ]
    );
    
    const habit = result.rows[0];
    res.json({
      id: habit.id,
      date: habit.date,
      sun_completed: habit.sun_completed,
      sun_completed_at: habit.sun_completed_at,
      sun_duration_minutes: habit.sun_duration_minutes,
      meditation_completed: habit.meditation_completed,
      meditation_completed_at: habit.meditation_completed_at,
      meditation_duration_minutes: habit.meditation_duration_minutes,
      notes: habit.notes,
    });
  } catch (error) {
    console.error('Error saving habits:', error);
    res.status(500).json({ error: 'Failed to save habits' });
  }
});

router.delete('/', async (req, res) => {
  try {
    const profileId = req.profileId;
    const { date, habit } = req.body;
    const timezone = await getProfileTimezone(profileId);
    const targetDate = date || getTodayLocal(timezone);
    
    if (habit === 'sun') {
      await pool.query(
        `UPDATE daily_habits SET sun_completed = FALSE, sun_completed_at = NULL, updated_at = CURRENT_TIMESTAMP
         WHERE profile_id = $1 AND date = $2`,
        [profileId, targetDate]
      );
    } else if (habit === 'meditation') {
      await pool.query(
        `UPDATE daily_habits SET meditation_completed = FALSE, meditation_completed_at = NULL, updated_at = CURRENT_TIMESTAMP
         WHERE profile_id = $1 AND date = $2`,
        [profileId, targetDate]
      );
    } else {
      return res.status(400).json({ error: 'Invalid habit type. Use "sun" or "meditation".' });
    }
    
    res.json({ success: true, date: targetDate, habit });
  } catch (error) {
    console.error('Error deleting habit:', error);
    res.status(500).json({ error: 'Failed to delete habit' });
  }
});

router.get('/streak', async (req, res) => {
  try {
    const profileId = req.profileId;
    const timezone = await getProfileTimezone(profileId);
    const today = getTodayLocal(timezone);
    
    const result = await pool.query(
      `SELECT date, sun_completed, meditation_completed 
       FROM daily_habits 
       WHERE profile_id = $1 AND date <= $2 
       ORDER BY date DESC 
       LIMIT 90`,
      [profileId, today]
    );
    
    let currentStreak = 0;
    let longestStreak = 0;
    let tempStreak = 0;
    let streakBroken = false;
    
    const rows = result.rows;
    const dateSet = new Set(rows.map(r => r.date.toISOString().split('T')[0]));
    
    const startDate = new Date(today);
    for (let i = 0; i < 90; i++) {
      const checkDate = new Date(startDate);
      checkDate.setDate(startDate.getDate() - i);
      const dateStr = checkDate.toISOString().split('T')[0];
      
      const habit = rows.find(r => r.date.toISOString().split('T')[0] === dateStr);
      const completed = habit && habit.sun_completed && habit.meditation_completed;
      
      if (completed) {
        tempStreak++;
        if (!streakBroken) {
          currentStreak = tempStreak;
        }
        longestStreak = Math.max(longestStreak, tempStreak);
      } else {
        if (!streakBroken && i > 0) {
          streakBroken = true;
        }
        tempStreak = 0;
      }
    }
    
    const last7Days = [];
    for (let i = 6; i >= 0; i--) {
      const checkDate = new Date(today);
      checkDate.setDate(new Date(today).getDate() - i);
      const dateStr = checkDate.toISOString().split('T')[0];
      const habit = rows.find(r => r.date.toISOString().split('T')[0] === dateStr);
      last7Days.push({
        date: dateStr,
        sun_completed: habit?.sun_completed || false,
        meditation_completed: habit?.meditation_completed || false,
        both_completed: habit?.sun_completed && habit?.meditation_completed || false,
      });
    }
    
    res.json({
      current_streak: currentStreak,
      longest_streak: longestStreak,
      last_7_days: last7Days,
    });
  } catch (error) {
    console.error('Error fetching streak:', error);
    res.status(500).json({ error: 'Failed to fetch streak' });
  }
});

export default router;
