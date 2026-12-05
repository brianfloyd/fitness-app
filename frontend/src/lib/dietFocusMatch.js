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

/** Turn { zinc: ['beef', 'egg'], ... } from GET /tags into row objects. */
export const FALLBACK_TAGS = [
  { food_name_pattern: 'beef', focus_category: 'zinc' },
  { food_name_pattern: 'steak', focus_category: 'zinc' },
  { food_name_pattern: 'chicken', focus_category: 'zinc' },
  { food_name_pattern: 'egg', focus_category: 'zinc' },
  { food_name_pattern: 'salmon', focus_category: 'vitamin_d' },
  { food_name_pattern: 'sardine', focus_category: 'vitamin_d' },
  { food_name_pattern: 'egg', focus_category: 'vitamin_d' },
  { food_name_pattern: 'salmon', focus_category: 'healthy_fat' },
  { food_name_pattern: 'olive oil', focus_category: 'healthy_fat' },
  { food_name_pattern: 'avocado', focus_category: 'healthy_fat' },
  { food_name_pattern: 'egg', focus_category: 'healthy_fat' },
  { food_name_pattern: 'almond', focus_category: 'magnesium' },
  { food_name_pattern: 'spinach', focus_category: 'magnesium' },
  { food_name_pattern: 'spinach', focus_category: 'nitrate_veg' },
  { food_name_pattern: 'arugula', focus_category: 'nitrate_veg' },
  { food_name_pattern: 'beet', focus_category: 'nitrate_veg' },
  { food_name_pattern: 'celery', focus_category: 'nitrate_veg' },
  { food_name_pattern: 'watermelon', focus_category: 'citrulline' },
  { food_name_pattern: 'garlic', focus_category: 'garlic_berries' },
  { food_name_pattern: 'blueberry', focus_category: 'garlic_berries' },
  { food_name_pattern: 'berry', focus_category: 'garlic_berries' },
];

export function tagsFromApi(tagsByCategory) {
  const rows = [];
  if (!tagsByCategory || typeof tagsByCategory !== 'object') return rows;
  for (const [category, patterns] of Object.entries(tagsByCategory)) {
    for (const pattern of patterns || []) {
      rows.push({ food_name_pattern: pattern, focus_category: category });
    }
  }
  return rows;
}
