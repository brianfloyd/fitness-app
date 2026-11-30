import { describe, it, expect } from '@jest/globals';
import { categoriesForFood, progressFromFoods } from './dietFocusMatch.js';

const TAGS = [
  { food_name_pattern: 'beef', focus_category: 'zinc' },
  { food_name_pattern: 'egg', focus_category: 'zinc' },
  { food_name_pattern: 'egg', focus_category: 'vitamin_d' },
  { food_name_pattern: 'egg', focus_category: 'healthy_fat' },
  { food_name_pattern: 'spinach', focus_category: 'magnesium' },
  { food_name_pattern: 'spinach', focus_category: 'nitrate_veg' },
  { food_name_pattern: 'watermelon', focus_category: 'citrulline' },
  { food_name_pattern: 'garlic', focus_category: 'garlic_berries' },
];

describe('diet focus food matching', () => {
  it('marks zinc, vitamin D, fat, magnesium, and nitrate veg for eggs, spinach, and beef', () => {
    const foods = [
      { name: 'Large Eggs', fat: 5 },
      { name: 'Baby Spinach', fat: 0.4 },
      { name: 'Ground Beef 90%', fat: 10 },
    ];
    const progress = progressFromFoods(foods, TAGS);

    expect(categoriesForFood('Large Eggs', TAGS).sort()).toEqual(['healthy_fat', 'vitamin_d', 'zinc'].sort());
    expect(categoriesForFood('Baby Spinach', TAGS).sort()).toEqual(['magnesium', 'nitrate_veg'].sort());
    expect(categoriesForFood('Ground Beef 90%', TAGS)).toEqual(['zinc']);

    expect(progress.zinc_sources).toBeGreaterThan(0);
    expect(progress.vitamin_d_sources).toBeGreaterThan(0);
    expect(progress.healthy_fats).toBeGreaterThan(0);
    expect(progress.magnesium_sources).toBeGreaterThan(0);
    expect(progress.nitrate_vegetables).toBeGreaterThan(0);
    expect(progress.citrulline_sources).toBe(0);
    expect(progress.garlic_berries).toBe(0);
    expect(progress.total_fat_grams).toBe(15.4);
  });

  it('does not match unrelated foods', () => {
    expect(categoriesForFood('White Rice', TAGS)).toEqual([]);
    expect(progressFromFoods([{ name: 'White Rice' }], TAGS).zinc_sources).toBe(0);
  });
});
