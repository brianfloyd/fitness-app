-- Migration: add_habits_and_notifications
-- Purpose: Add tables for daily habits (morning sun+meditation), diet focus, push notifications, and reminders
-- Additive and safe - only adds new tables/columns, doesn't modify existing data

-- Add timezone column to profiles (defaults to America/Denver per user request)
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS timezone VARCHAR(64) DEFAULT 'America/Denver';

-- Daily habits tracking (sun exposure + meditation)
CREATE TABLE IF NOT EXISTS daily_habits (
  id SERIAL PRIMARY KEY,
  profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  sun_completed BOOLEAN DEFAULT FALSE,
  sun_completed_at TIMESTAMP NULL,
  sun_duration_minutes INTEGER DEFAULT 30,
  meditation_completed BOOLEAN DEFAULT FALSE,
  meditation_completed_at TIMESTAMP NULL,
  meditation_duration_minutes INTEGER NULL,
  notes TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(profile_id, date)
);

CREATE INDEX IF NOT EXISTS idx_daily_habits_profile_date ON daily_habits(profile_id, date);
CREATE INDEX IF NOT EXISTS idx_daily_habits_date ON daily_habits(date);

-- Diet focus settings per profile
CREATE TABLE IF NOT EXISTS diet_focus_settings (
  id SERIAL PRIMARY KEY,
  profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE UNIQUE,
  enabled BOOLEAN DEFAULT TRUE,
  testosterone_support BOOLEAN DEFAULT TRUE,
  nitric_oxide_support BOOLEAN DEFAULT TRUE,
  fat_target_min NUMERIC(5,2) DEFAULT 60,
  fat_target_max NUMERIC(5,2) DEFAULT 75,
  nitrate_veg_cups_target NUMERIC(4,2) DEFAULT 2.5,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Daily diet focus progress (tracks which focus groups were hit)
CREATE TABLE IF NOT EXISTS daily_diet_focus (
  id SERIAL PRIMARY KEY,
  profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  zinc_sources INTEGER DEFAULT 0,
  vitamin_d_sources INTEGER DEFAULT 0,
  magnesium_sources INTEGER DEFAULT 0,
  healthy_fats INTEGER DEFAULT 0,
  nitrate_vegetables INTEGER DEFAULT 0,
  citrulline_sources INTEGER DEFAULT 0,
  garlic_berries INTEGER DEFAULT 0,
  total_fat_grams NUMERIC(6,2) DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(profile_id, date)
);

CREATE INDEX IF NOT EXISTS idx_daily_diet_focus_profile_date ON daily_diet_focus(profile_id, date);

-- Food focus tags (maps foods to diet focus categories)
-- Categories: zinc, vitamin_d, magnesium, healthy_fat, nitrate_veg, citrulline, garlic_berries
CREATE TABLE IF NOT EXISTS food_focus_tags (
  id SERIAL PRIMARY KEY,
  food_name_pattern VARCHAR(255) NOT NULL,
  focus_category VARCHAR(32) NOT NULL CHECK (focus_category IN (
    'zinc', 'vitamin_d', 'magnesium', 'healthy_fat', 
    'nitrate_veg', 'citrulline', 'garlic_berries'
  )),
  is_regex BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_food_focus_tags_category ON food_focus_tags(focus_category);
CREATE INDEX IF NOT EXISTS idx_food_focus_tags_pattern ON food_focus_tags(LOWER(food_name_pattern));

-- Seed focus food patterns
INSERT INTO food_focus_tags (food_name_pattern, focus_category) VALUES
-- Zinc sources
('beef', 'zinc'), ('steak', 'zinc'), ('ground beef', 'zinc'), ('sirloin', 'zinc'),
('chicken', 'zinc'), ('turkey', 'zinc'), ('poultry', 'zinc'),
('oyster', 'zinc'), ('crab', 'zinc'), ('lobster', 'zinc'),
('pumpkin seed', 'zinc'), ('pepita', 'zinc'),
('egg', 'zinc'),
-- Vitamin D and healthy fats
('salmon', 'vitamin_d'), ('sardine', 'vitamin_d'), ('mackerel', 'vitamin_d'), ('tuna', 'vitamin_d'),
('egg', 'vitamin_d'),
('salmon', 'healthy_fat'), ('sardine', 'healthy_fat'), ('mackerel', 'healthy_fat'),
('olive oil', 'healthy_fat'), ('avocado', 'healthy_fat'), ('guacamole', 'healthy_fat'),
('almond', 'healthy_fat'), ('walnut', 'healthy_fat'), ('pecan', 'healthy_fat'),
('egg', 'healthy_fat'),
-- Magnesium sources
('pumpkin seed', 'magnesium'), ('pepita', 'magnesium'),
('almond', 'magnesium'), ('cashew', 'magnesium'),
('spinach', 'magnesium'),
('dark chocolate', 'magnesium'), ('cacao', 'magnesium'), ('cocoa', 'magnesium'),
-- Nitrate vegetables
('arugula', 'nitrate_veg'), ('rocket', 'nitrate_veg'),
('spinach', 'nitrate_veg'),
('beet', 'nitrate_veg'), ('beetroot', 'nitrate_veg'),
('celery', 'nitrate_veg'),
('lettuce', 'nitrate_veg'), ('romaine', 'nitrate_veg'),
('chard', 'nitrate_veg'), ('kale', 'nitrate_veg'),
-- Citrulline sources
('watermelon', 'citrulline'),
-- Garlic and berries
('garlic', 'garlic_berries'),
('blueberry', 'garlic_berries'), ('strawberry', 'garlic_berries'), ('raspberry', 'garlic_berries'),
('blackberry', 'garlic_berries'), ('berry', 'garlic_berries'), ('berries', 'garlic_berries')
ON CONFLICT DO NOTHING;

-- Push notification subscriptions (Web Push / VAPID)
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id SERIAL PRIMARY KEY,
  profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_profile ON push_subscriptions(profile_id);

-- Notification settings per profile
CREATE TABLE IF NOT EXISTS notification_settings (
  id SERIAL PRIMARY KEY,
  profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE UNIQUE,
  enabled BOOLEAN DEFAULT FALSE,
  quiet_hours_start TIME DEFAULT '22:00',
  quiet_hours_end TIME DEFAULT '07:00',
  morning_routine_enabled BOOLEAN DEFAULT TRUE,
  morning_routine_time TIME DEFAULT '07:00',
  morning_routine_days VARCHAR(32) DEFAULT '0,1,2,3,4,5,6',
  workout_reminder_enabled BOOLEAN DEFAULT FALSE,
  workout_reminder_time TIME DEFAULT '17:00',
  protein_reminder_enabled BOOLEAN DEFAULT FALSE,
  protein_reminder_time TIME DEFAULT '20:00',
  skate_reminder_enabled BOOLEAN DEFAULT FALSE,
  skate_reminder_time TIME DEFAULT '08:00',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Sent notifications log (for deduplication and history)
CREATE TABLE IF NOT EXISTS notification_log (
  id SERIAL PRIMARY KEY,
  profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  reminder_type VARCHAR(32) NOT NULL,
  sent_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  status VARCHAR(16) DEFAULT 'sent',
  error_message TEXT NULL
);

CREATE INDEX IF NOT EXISTS idx_notification_log_profile_type ON notification_log(profile_id, reminder_type);
CREATE INDEX IF NOT EXISTS idx_notification_log_sent_at ON notification_log(sent_at);
