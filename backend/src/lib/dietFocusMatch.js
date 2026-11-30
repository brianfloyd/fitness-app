/** Map logged food names onto diet-focus counters using food_focus_tags patterns. */

const CATEGORY_COLUMNS = {
  zinc: 'zinc_sources',
  vitamin_d: 'vitamin_d_sources',
  magnesium: 'magnesium_sources',
  healthy_fat: 'healthy_fats',
  nitrate_veg: 'nitrate_vegetables',
  citrulline: 'citrulline_sources',
  garlic_berries: 'garlic_berries',
};

export function foodDisplayName(food) {
  if (!food) return '';
  if (typeof food === 'string') return food;
  return food.name || food.food_name || food.description || '';
}

/** Case-insensitive substring match, same rule as the categorize SQL LIKE. */
export function categoriesForFood(foodName, tags) {
  const name = String(foodName || '').toLowerCase();
  if (!name) return [];
  const found = new Set();
  for (const tag of tags || []) {
    const pattern = String(tag.food_name_pattern || tag.pattern || '').toLowerCase();
    const category = tag.focus_category || tag.category;
    if (!pattern || !category) continue;
    if (name.includes(pattern)) found.add(category);
  }
  return [...found];
}

export function emptyDietProgress() {
  return {
    zinc_sources: 0,
    vitamin_d_sources: 0,
    magnesium_sources: 0,
    healthy_fats: 0,
    nitrate_vegetables: 0,
    citrulline_sources: 0,
    garlic_berries: 0,
    total_fat_grams: 0,
  };
}

export function progressFromFoods(foods, tags) {
  const progress = emptyDietProgress();
  let fat = 0;
  for (const food of foods || []) {
    fat += Number(food?.fat) || 0;
    for (const category of categoriesForFood(foodDisplayName(food), tags)) {
      const column = CATEGORY_COLUMNS[category];
      if (column) progress[column] += 1;
    }
  }
  progress.total_fat_grams = Math.round(fat * 10) / 10;
  return progress;
}

export function parseFoods(foods) {
  if (Array.isArray(foods)) return foods;
  if (typeof foods === 'string' && foods.trim()) {
    try {
      const parsed = JSON.parse(foods);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}
