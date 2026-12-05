import pool from '../db/connection.js';
import { parseFoods, progressFromFoods } from './dietFocusMatch.js';

/**
 * Recompute daily_diet_focus from the foods logged on that date.
 * Eggs match zinc + vitamin D + healthy fat. Spinach matches magnesium + nitrate veg. Beef matches zinc.
 */
export async function syncDietFocusFromFoods(profileId, date, foods) {
  if (!profileId || !date) return null;
  const parsed = parseFoods(foods);
  const tagsResult = await pool.query(
    'SELECT food_name_pattern, focus_category FROM food_focus_tags'
  );
  const progress = progressFromFoods(parsed, tagsResult.rows);

  const result = await pool.query(
    `INSERT INTO daily_diet_focus (
      profile_id, date, zinc_sources, vitamin_d_sources, magnesium_sources,
      healthy_fats, nitrate_vegetables, citrulline_sources, garlic_berries, total_fat_grams
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
    ON CONFLICT (profile_id, date) DO UPDATE SET
      zinc_sources = EXCLUDED.zinc_sources,
      vitamin_d_sources = EXCLUDED.vitamin_d_sources,
      magnesium_sources = EXCLUDED.magnesium_sources,
      healthy_fats = EXCLUDED.healthy_fats,
      nitrate_vegetables = EXCLUDED.nitrate_vegetables,
      citrulline_sources = EXCLUDED.citrulline_sources,
      garlic_berries = EXCLUDED.garlic_berries,
      total_fat_grams = EXCLUDED.total_fat_grams,
      updated_at = CURRENT_TIMESTAMP
    RETURNING *`,
    [
      profileId,
      date,
      progress.zinc_sources,
      progress.vitamin_d_sources,
      progress.magnesium_sources,
      progress.healthy_fats,
      progress.nitrate_vegetables,
      progress.citrulline_sources,
      progress.garlic_berries,
      progress.total_fat_grams,
    ]
  );
  return result.rows[0];
}
