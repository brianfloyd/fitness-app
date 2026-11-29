import express from 'express';
import pool from '../db/connection.js';

const router = express.Router();

function getTodayLocal(timezone = 'America/Denver') {
  const d = new Date();
  const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' });
  return formatter.format(d);
}

async function getProfileTimezone(profileId) {
  const result = await pool.query('SELECT timezone FROM profiles WHERE id = $1', [profileId]);
  return result.rows[0]?.timezone || 'America/Denver';
}

router.get('/settings', async (req, res) => {
  try {
    const profileId = req.profileId;
    
    const result = await pool.query(
      `SELECT * FROM diet_focus_settings WHERE profile_id = $1`,
      [profileId]
    );
    
    if (result.rows.length === 0) {
      return res.json({
        enabled: true,
        testosterone_support: true,
        nitric_oxide_support: true,
        fat_target_min: 60,
        fat_target_max: 75,
        nitrate_veg_cups_target: 2.5,
      });
    }
    
    const settings = result.rows[0];
    res.json({
      id: settings.id,
      enabled: settings.enabled,
      testosterone_support: settings.testosterone_support,
      nitric_oxide_support: settings.nitric_oxide_support,
      fat_target_min: parseFloat(settings.fat_target_min),
      fat_target_max: parseFloat(settings.fat_target_max),
      nitrate_veg_cups_target: parseFloat(settings.nitrate_veg_cups_target),
    });
  } catch (error) {
    console.error('Error fetching diet focus settings:', error);
    res.status(500).json({ error: 'Failed to fetch diet focus settings' });
  }
});

router.put('/settings', async (req, res) => {
  try {
    const profileId = req.profileId;
    const {
      enabled,
      testosterone_support,
      nitric_oxide_support,
      fat_target_min,
      fat_target_max,
      nitrate_veg_cups_target,
    } = req.body;
    
    const result = await pool.query(
      `INSERT INTO diet_focus_settings (
        profile_id, enabled, testosterone_support, nitric_oxide_support,
        fat_target_min, fat_target_max, nitrate_veg_cups_target
      ) VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (profile_id) DO UPDATE SET
        enabled = COALESCE($2, diet_focus_settings.enabled),
        testosterone_support = COALESCE($3, diet_focus_settings.testosterone_support),
        nitric_oxide_support = COALESCE($4, diet_focus_settings.nitric_oxide_support),
        fat_target_min = COALESCE($5, diet_focus_settings.fat_target_min),
        fat_target_max = COALESCE($6, diet_focus_settings.fat_target_max),
        nitrate_veg_cups_target = COALESCE($7, diet_focus_settings.nitrate_veg_cups_target),
        updated_at = CURRENT_TIMESTAMP
      RETURNING *`,
      [
        profileId,
        enabled ?? null,
        testosterone_support ?? null,
        nitric_oxide_support ?? null,
        fat_target_min ?? null,
        fat_target_max ?? null,
        nitrate_veg_cups_target ?? null,
      ]
    );
    
    const settings = result.rows[0];
    res.json({
      id: settings.id,
      enabled: settings.enabled,
      testosterone_support: settings.testosterone_support,
      nitric_oxide_support: settings.nitric_oxide_support,
      fat_target_min: parseFloat(settings.fat_target_min),
      fat_target_max: parseFloat(settings.fat_target_max),
      nitrate_veg_cups_target: parseFloat(settings.nitrate_veg_cups_target),
    });
  } catch (error) {
    console.error('Error saving diet focus settings:', error);
    res.status(500).json({ error: 'Failed to save diet focus settings' });
  }
});

router.get('/progress', async (req, res) => {
  try {
    const profileId = req.profileId;
    const { date } = req.query;
    const timezone = await getProfileTimezone(profileId);
    const targetDate = date || getTodayLocal(timezone);
    
    const result = await pool.query(
      `SELECT * FROM daily_diet_focus WHERE profile_id = $1 AND date = $2`,
      [profileId, targetDate]
    );
    
    const progress = result.rows[0] || {
      zinc_sources: 0,
      vitamin_d_sources: 0,
      magnesium_sources: 0,
      healthy_fats: 0,
      nitrate_vegetables: 0,
      citrulline_sources: 0,
      garlic_berries: 0,
      total_fat_grams: 0,
    };
    
    res.json({
      date: targetDate,
      zinc_sources: progress.zinc_sources,
      vitamin_d_sources: progress.vitamin_d_sources,
      magnesium_sources: progress.magnesium_sources,
      healthy_fats: progress.healthy_fats,
      nitrate_vegetables: progress.nitrate_vegetables,
      citrulline_sources: progress.citrulline_sources,
      garlic_berries: progress.garlic_berries,
      total_fat_grams: parseFloat(progress.total_fat_grams) || 0,
    });
  } catch (error) {
    console.error('Error fetching diet focus progress:', error);
    res.status(500).json({ error: 'Failed to fetch diet focus progress' });
  }
});

router.post('/progress', async (req, res) => {
  try {
    const profileId = req.profileId;
    const {
      date,
      zinc_sources,
      vitamin_d_sources,
      magnesium_sources,
      healthy_fats,
      nitrate_vegetables,
      citrulline_sources,
      garlic_berries,
      total_fat_grams,
    } = req.body;
    
    const timezone = await getProfileTimezone(profileId);
    const targetDate = date || getTodayLocal(timezone);
    
    const result = await pool.query(
      `INSERT INTO daily_diet_focus (
        profile_id, date, zinc_sources, vitamin_d_sources, magnesium_sources,
        healthy_fats, nitrate_vegetables, citrulline_sources, garlic_berries, total_fat_grams
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      ON CONFLICT (profile_id, date) DO UPDATE SET
        zinc_sources = COALESCE($3, daily_diet_focus.zinc_sources),
        vitamin_d_sources = COALESCE($4, daily_diet_focus.vitamin_d_sources),
        magnesium_sources = COALESCE($5, daily_diet_focus.magnesium_sources),
        healthy_fats = COALESCE($6, daily_diet_focus.healthy_fats),
        nitrate_vegetables = COALESCE($7, daily_diet_focus.nitrate_vegetables),
        citrulline_sources = COALESCE($8, daily_diet_focus.citrulline_sources),
        garlic_berries = COALESCE($9, daily_diet_focus.garlic_berries),
        total_fat_grams = COALESCE($10, daily_diet_focus.total_fat_grams),
        updated_at = CURRENT_TIMESTAMP
      RETURNING *`,
      [
        profileId,
        targetDate,
        zinc_sources ?? null,
        vitamin_d_sources ?? null,
        magnesium_sources ?? null,
        healthy_fats ?? null,
        nitrate_vegetables ?? null,
        citrulline_sources ?? null,
        garlic_berries ?? null,
        total_fat_grams ?? null,
      ]
    );
    
    const progress = result.rows[0];
    res.json({
      date: progress.date,
      zinc_sources: progress.zinc_sources,
      vitamin_d_sources: progress.vitamin_d_sources,
      magnesium_sources: progress.magnesium_sources,
      healthy_fats: progress.healthy_fats,
      nitrate_vegetables: progress.nitrate_vegetables,
      citrulline_sources: progress.citrulline_sources,
      garlic_berries: progress.garlic_berries,
      total_fat_grams: parseFloat(progress.total_fat_grams) || 0,
    });
  } catch (error) {
    console.error('Error saving diet focus progress:', error);
    res.status(500).json({ error: 'Failed to save diet focus progress' });
  }
});

router.get('/tags', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT food_name_pattern, focus_category FROM food_focus_tags ORDER BY focus_category, food_name_pattern`
    );
    
    const tags = {};
    for (const row of result.rows) {
      if (!tags[row.focus_category]) {
        tags[row.focus_category] = [];
      }
      tags[row.focus_category].push(row.food_name_pattern);
    }
    
    res.json({ tags });
  } catch (error) {
    console.error('Error fetching food tags:', error);
    res.status(500).json({ error: 'Failed to fetch food tags' });
  }
});

router.get('/categorize', async (req, res) => {
  try {
    const { food_name } = req.query;
    if (!food_name) {
      return res.status(400).json({ error: 'food_name is required' });
    }
    
    const lowerName = food_name.toLowerCase();
    
    const result = await pool.query(
      `SELECT DISTINCT focus_category FROM food_focus_tags 
       WHERE LOWER($1) LIKE '%' || LOWER(food_name_pattern) || '%'`,
      [lowerName]
    );
    
    const categories = result.rows.map(r => r.focus_category);
    res.json({ food_name, categories });
  } catch (error) {
    console.error('Error categorizing food:', error);
    res.status(500).json({ error: 'Failed to categorize food' });
  }
});

router.get('/suggestions', async (req, res) => {
  try {
    const profileId = req.profileId;
    const { date } = req.query;
    const timezone = await getProfileTimezone(profileId);
    const targetDate = date || getTodayLocal(timezone);
    
    const progressResult = await pool.query(
      `SELECT * FROM daily_diet_focus WHERE profile_id = $1 AND date = $2`,
      [profileId, targetDate]
    );
    
    const progress = progressResult.rows[0] || {
      zinc_sources: 0,
      vitamin_d_sources: 0,
      magnesium_sources: 0,
      healthy_fats: 0,
      nitrate_vegetables: 0,
      citrulline_sources: 0,
      garlic_berries: 0,
    };
    
    const suggestions = [];
    
    if (progress.zinc_sources < 1) {
      suggestions.push({ category: 'zinc', message: 'Add zinc: beef, chicken, eggs, or pumpkin seeds' });
    }
    if (progress.vitamin_d_sources < 1) {
      suggestions.push({ category: 'vitamin_d', message: 'Add vitamin D: salmon, sardines, or eggs' });
    }
    if (progress.magnesium_sources < 1) {
      suggestions.push({ category: 'magnesium', message: 'Add magnesium: pumpkin seeds, almonds, spinach, or dark chocolate' });
    }
    if (progress.healthy_fats < 1) {
      suggestions.push({ category: 'healthy_fat', message: 'Add healthy fats: olive oil, avocado, or salmon' });
    }
    if (progress.nitrate_vegetables < 1) {
      suggestions.push({ category: 'nitrate_veg', message: 'Add nitrate veggies: arugula, spinach, beets, or celery (aim for 2-3 cups)' });
    }
    if (progress.citrulline_sources < 1) {
      suggestions.push({ category: 'citrulline', message: 'Add citrulline: watermelon' });
    }
    if (progress.garlic_berries < 1) {
      suggestions.push({ category: 'garlic_berries', message: 'Add garlic or berries for extra support' });
    }
    
    res.json({ date: targetDate, suggestions, progress });
  } catch (error) {
    console.error('Error getting suggestions:', error);
    res.status(500).json({ error: 'Failed to get suggestions' });
  }
});

export default router;
