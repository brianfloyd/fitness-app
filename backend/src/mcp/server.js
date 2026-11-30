/**
 * MCP Server for Fitness App
 * 
 * Implements the Model Context Protocol (MCP) with Streamable HTTP transport.
 * Provides tools for AI assistants to log food, workouts, and body metrics.
 * 
 * Protocol: JSON-RPC 2.0 over HTTP (Streamable HTTP transport)
 * Auth: Per-profile Bearer token
 * 
 * Deploy as: Railway HTTP endpoint at /api/mcp
 * Connect as: Remote MCP server with URL + Authorization: Bearer header
 */

import express from 'express';
import bcrypt from 'bcryptjs';
import pool from '../db/connection.js';
import { syncDietFocusFromFoods } from '../lib/dietFocusSync.js';

const router = express.Router();

// MCP Protocol constants
const MCP_VERSION = '2024-11-05';
const SERVER_NAME = 'fitness-tracker-mcp';
const SERVER_VERSION = '1.0.0';

/**
 * Token authentication middleware
 * Expects: Authorization: Bearer <token>
 * Validates token against profiles.api_token_hash
 */
async function authenticateToken(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      jsonrpc: '2.0',
      error: { code: -32600, message: 'Missing or invalid Authorization header. Use: Authorization: Bearer <your-api-token>' },
      id: null,
    });
  }
  
  const token = authHeader.substring(7);
  if (!token) {
    return res.status(401).json({
      jsonrpc: '2.0',
      error: { code: -32600, message: 'Empty token' },
      id: null,
    });
  }
  
  try {
    // Find profile with matching token hash
    const result = await pool.query(
      'SELECT id, username, api_token_hash FROM profiles WHERE api_token_hash IS NOT NULL'
    );
    
    for (const profile of result.rows) {
      if (profile.api_token_hash && await bcrypt.compare(token, profile.api_token_hash)) {
        req.profileId = profile.id;
        req.profileUsername = profile.username;
        return next();
      }
    }
    
    return res.status(401).json({
      jsonrpc: '2.0',
      error: { code: -32600, message: 'Invalid API token' },
      id: null,
    });
  } catch (err) {
    console.error('Token auth error:', err);
    return res.status(500).json({
      jsonrpc: '2.0',
      error: { code: -32603, message: 'Authentication failed' },
      id: null,
    });
  }
}

// Tool definitions for MCP
const TOOLS = [
  // Habit tools
  {
    name: 'get_habit_status',
    description: 'Get the morning routine habit status (sun + meditation) for a date',
    inputSchema: {
      type: 'object',
      properties: {
        date: { type: 'string', description: 'Date in YYYY-MM-DD format (defaults to today)' },
      },
    },
  },
  {
    name: 'log_morning_sun',
    description: 'Log that morning sun exposure (30 min) was completed for a date',
    inputSchema: {
      type: 'object',
      properties: {
        date: { type: 'string', description: 'Date in YYYY-MM-DD format (defaults to today)' },
        completed: { type: 'boolean', description: 'Whether sun exposure was completed (default true)' },
        duration_minutes: { type: 'number', description: 'Duration in minutes (default 30)' },
      },
    },
  },
  {
    name: 'log_meditation',
    description: 'Log that meditation was completed for a date',
    inputSchema: {
      type: 'object',
      properties: {
        date: { type: 'string', description: 'Date in YYYY-MM-DD format (defaults to today)' },
        completed: { type: 'boolean', description: 'Whether meditation was completed (default true)' },
        duration_minutes: { type: 'number', description: 'Duration in minutes' },
      },
    },
  },
  {
    name: 'unlog_habit',
    description: 'Remove/unlog a habit (sun or meditation) for a date',
    inputSchema: {
      type: 'object',
      properties: {
        date: { type: 'string', description: 'Date in YYYY-MM-DD format (defaults to today)' },
        habit: { type: 'string', enum: ['sun', 'meditation'], description: 'Which habit to unlog' },
      },
      required: ['habit'],
    },
  },
  {
    name: 'get_habit_streak',
    description: 'Get habit streak information and last 7 days',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  // Diet focus tools
  {
    name: 'get_diet_focus_settings',
    description: 'Get diet focus settings (testosterone/NO support enabled, targets)',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'update_diet_focus_settings',
    description: 'Update diet focus settings',
    inputSchema: {
      type: 'object',
      properties: {
        enabled: { type: 'boolean', description: 'Enable diet focus features' },
        testosterone_support: { type: 'boolean', description: 'Enable testosterone support tracking' },
        nitric_oxide_support: { type: 'boolean', description: 'Enable nitric oxide support tracking' },
        fat_target_min: { type: 'number', description: 'Minimum daily fat target in grams' },
        fat_target_max: { type: 'number', description: 'Maximum daily fat target in grams' },
        nitrate_veg_cups_target: { type: 'number', description: 'Target cups of nitrate vegetables per day' },
      },
    },
  },
  {
    name: 'get_diet_focus_progress',
    description: 'Get daily diet focus progress (which food groups have been hit)',
    inputSchema: {
      type: 'object',
      properties: {
        date: { type: 'string', description: 'Date in YYYY-MM-DD format (defaults to today)' },
      },
    },
  },
  {
    name: 'get_diet_suggestions',
    description: 'Get diet focus suggestions based on what is missing today',
    inputSchema: {
      type: 'object',
      properties: {
        date: { type: 'string', description: 'Date in YYYY-MM-DD format (defaults to today)' },
      },
    },
  },
  // Notification tools
  {
    name: 'get_notification_settings',
    description: 'Get notification/reminder settings',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'update_notification_settings',
    description: 'Update notification/reminder settings',
    inputSchema: {
      type: 'object',
      properties: {
        enabled: { type: 'boolean', description: 'Master enable/disable for notifications' },
        quiet_hours_start: { type: 'string', description: 'Quiet hours start time (HH:MM)' },
        quiet_hours_end: { type: 'string', description: 'Quiet hours end time (HH:MM)' },
        morning_routine_enabled: { type: 'boolean', description: 'Enable morning routine reminder' },
        morning_routine_time: { type: 'string', description: 'Morning routine reminder time (HH:MM)' },
        morning_routine_days: { type: 'string', description: 'Days for morning reminder (0=Sun, comma-separated)' },
        workout_reminder_enabled: { type: 'boolean', description: 'Enable workout reminder' },
        workout_reminder_time: { type: 'string', description: 'Workout reminder time (HH:MM)' },
        protein_reminder_enabled: { type: 'boolean', description: 'Enable protein check reminder' },
        protein_reminder_time: { type: 'string', description: 'Protein reminder time (HH:MM)' },
        skate_reminder_enabled: { type: 'boolean', description: 'Enable skate training reminder' },
        skate_reminder_time: { type: 'string', description: 'Skate reminder time (HH:MM)' },
      },
    },
  },
  {
    name: 'send_notification',
    description: 'Send a push notification to the user immediately',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Notification title' },
        body: { type: 'string', description: 'Notification body text' },
        tag: { type: 'string', description: 'Optional tag to group notifications' },
      },
      required: ['title', 'body'],
    },
  },
  {
    name: 'get_timezone',
    description: 'Get the user\'s configured timezone',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'set_timezone',
    description: 'Set the user\'s timezone',
    inputSchema: {
      type: 'object',
      properties: {
        timezone: { type: 'string', description: 'IANA timezone (e.g., America/New_York, America/Denver)' },
      },
      required: ['timezone'],
    },
  },
  // Existing food tools
  {
    name: 'search_food',
    description: 'Search for foods by name or barcode. Returns matching foods from USDA database and custom foods.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Food name to search for' },
        barcode: { type: 'string', description: 'Barcode (GTIN/UPC) to search for' },
      },
    },
  },
  {
    name: 'log_food',
    description: 'Log a food entry for a specific date. Can search and log in one call.',
    inputSchema: {
      type: 'object',
      properties: {
        date: { type: 'string', description: 'Date in YYYY-MM-DD format (defaults to today)' },
        food_name: { type: 'string', description: 'Name or description of the food' },
        quantity: { type: 'number', description: 'Amount of food' },
        unit: { type: 'string', description: 'Unit (g, oz, serving, cup, etc.)', default: 'g' },
        meal: { type: 'string', description: 'Meal type (breakfast, lunch, dinner, snack)' },
        calories: { type: 'number', description: 'Override calories (optional)' },
        protein: { type: 'number', description: 'Override protein in grams (optional)' },
        fat: { type: 'number', description: 'Override fat in grams (optional)' },
        carbs: { type: 'number', description: 'Override carbs in grams (optional)' },
      },
      required: ['food_name', 'quantity'],
    },
  },
  {
    name: 'get_daily_nutrition',
    description: 'Get nutrition summary for a specific date',
    inputSchema: {
      type: 'object',
      properties: {
        date: { type: 'string', description: 'Date in YYYY-MM-DD format (defaults to today)' },
      },
    },
  },
  {
    name: 'list_food_entries',
    description: 'List all food entries for a specific date',
    inputSchema: {
      type: 'object',
      properties: {
        date: { type: 'string', description: 'Date in YYYY-MM-DD format (defaults to today)' },
      },
    },
  },
  {
    name: 'update_food_entry',
    description: 'Update a specific food entry',
    inputSchema: {
      type: 'object',
      properties: {
        date: { type: 'string', description: 'Date in YYYY-MM-DD format' },
        entry_index: { type: 'number', description: 'Index of the food entry to update (0-based)' },
        quantity: { type: 'number', description: 'New amount' },
        unit: { type: 'string', description: 'New unit' },
      },
      required: ['date', 'entry_index'],
    },
  },
  {
    name: 'delete_food_entry',
    description: 'Delete a specific food entry',
    inputSchema: {
      type: 'object',
      properties: {
        date: { type: 'string', description: 'Date in YYYY-MM-DD format' },
        entry_index: { type: 'number', description: 'Index of the food entry to delete (0-based)' },
      },
      required: ['date', 'entry_index'],
    },
  },
  {
    name: 'log_weight',
    description: 'Log weight and optional waist measurement',
    inputSchema: {
      type: 'object',
      properties: {
        date: { type: 'string', description: 'Date in YYYY-MM-DD format (defaults to today)' },
        weight: { type: 'number', description: 'Weight in pounds' },
        waist: { type: 'number', description: 'Waist measurement in inches (optional)' },
      },
      required: ['weight'],
    },
  },
  {
    name: 'log_workout',
    description: 'Log a workout with exercises',
    inputSchema: {
      type: 'object',
      properties: {
        date: { type: 'string', description: 'Date in YYYY-MM-DD format (defaults to today)' },
        exercises: {
          type: 'array',
          description: 'Array of exercises',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string', description: 'Exercise name' },
              muscle_group: { type: 'string', description: 'Muscle group (Biceps, Triceps, Chest, Back, Shoulders, Legs, Core, Forearms)' },
              sets: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    weight: { type: 'number', description: 'Weight in lbs' },
                    reps: { type: 'number', description: 'Number of reps' },
                  },
                },
              },
            },
          },
        },
      },
      required: ['exercises'],
    },
  },
  {
    name: 'log_skate_session',
    description: 'Log a skateboard training session',
    inputSchema: {
      type: 'object',
      properties: {
        date: { type: 'string', description: 'Date in YYYY-MM-DD format (defaults to today)' },
        session_type: { type: 'string', description: 'Type: ldp, scogging, freestyle, long_session, switch_practice' },
        distance_miles: { type: 'number', description: 'Distance in miles' },
        duration_minutes: { type: 'number', description: 'Duration in minutes' },
        switch_foot_minutes: { type: 'number', description: 'Minutes on switch foot' },
        weak_side_comfort: { type: 'number', description: 'Comfort level 1-10' },
        notes: { type: 'string', description: 'Session notes' },
      },
      required: ['session_type'],
    },
  },
];

// Apply authentication to all MCP routes
router.use(authenticateToken);

/**
 * POST /api/mcp
 * Main MCP endpoint - handles JSON-RPC requests
 * Supports: initialize, tools/list, tools/call
 */
router.post('/', async (req, res) => {
  const { jsonrpc, method, params, id } = req.body;
  
  // Validate JSON-RPC format
  if (jsonrpc !== '2.0') {
    return res.status(400).json({
      jsonrpc: '2.0',
      error: { code: -32600, message: 'Invalid Request: jsonrpc must be "2.0"' },
      id: id || null,
    });
  }
  
  if (!method) {
    return res.status(400).json({
      jsonrpc: '2.0',
      error: { code: -32600, message: 'Invalid Request: method is required' },
      id: id || null,
    });
  }
  
  try {
    let result;
    
    switch (method) {
      case 'initialize':
        result = handleInitialize(params);
        break;
      case 'tools/list':
        result = handleToolsList();
        break;
      case 'tools/call':
        result = await handleToolsCall(req.profileId, params);
        break;
      case 'notifications/initialized':
        // Client notification - acknowledge but no response needed
        return res.json({ jsonrpc: '2.0', result: {}, id });
      default:
        return res.status(400).json({
          jsonrpc: '2.0',
          error: { code: -32601, message: `Method not found: ${method}` },
          id,
        });
    }
    
    res.json({ jsonrpc: '2.0', result, id });
  } catch (err) {
    console.error(`MCP error (${method}):`, err);
    res.status(500).json({
      jsonrpc: '2.0',
      error: { code: -32603, message: err.message || 'Internal error' },
      id,
    });
  }
});

/**
 * Handle initialize request
 */
function handleInitialize(params) {
  return {
    protocolVersion: MCP_VERSION,
    capabilities: {
      tools: {},
    },
    serverInfo: {
      name: SERVER_NAME,
      version: SERVER_VERSION,
    },
  };
}

/**
 * Handle tools/list request
 */
function handleToolsList() {
  return { tools: TOOLS };
}

/**
 * Handle tools/call request
 */
async function handleToolsCall(profileId, params) {
  const { name, arguments: args } = params || {};
  
  if (!name) {
    throw new Error('Tool name is required');
  }
  
  let result;
  
  switch (name) {
    // Habit tools
    case 'get_habit_status':
      result = await getHabitStatus(profileId, args);
      break;
    case 'log_morning_sun':
      result = await logMorningSun(profileId, args);
      break;
    case 'log_meditation':
      result = await logMeditation(profileId, args);
      break;
    case 'unlog_habit':
      result = await unlogHabit(profileId, args);
      break;
    case 'get_habit_streak':
      result = await getHabitStreak(profileId, args);
      break;
    // Diet focus tools
    case 'get_diet_focus_settings':
      result = await getDietFocusSettings(profileId, args);
      break;
    case 'update_diet_focus_settings':
      result = await updateDietFocusSettings(profileId, args);
      break;
    case 'get_diet_focus_progress':
      result = await getDietFocusProgress(profileId, args);
      break;
    case 'get_diet_suggestions':
      result = await getDietSuggestions(profileId, args);
      break;
    // Notification tools
    case 'get_notification_settings':
      result = await getNotificationSettings(profileId, args);
      break;
    case 'update_notification_settings':
      result = await updateNotificationSettings(profileId, args);
      break;
    case 'send_notification':
      result = await sendNotification(profileId, args);
      break;
    case 'get_timezone':
      result = await getTimezone(profileId, args);
      break;
    case 'set_timezone':
      result = await setTimezone(profileId, args);
      break;
    // Food tools
    case 'search_food':
      result = await searchFood(profileId, args);
      break;
    case 'log_food':
      result = await logFood(profileId, args);
      break;
    case 'get_daily_nutrition':
      result = await getDailyNutrition(profileId, args);
      break;
    case 'list_food_entries':
      result = await listFoodEntries(profileId, args);
      break;
    case 'update_food_entry':
      result = await updateFoodEntry(profileId, args);
      break;
    case 'delete_food_entry':
      result = await deleteFoodEntry(profileId, args);
      break;
    case 'log_weight':
      result = await logWeight(profileId, args);
      break;
    case 'log_workout':
      result = await logWorkout(profileId, args);
      break;
    case 'log_skate_session':
      result = await logSkateSession(profileId, args);
      break;
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
  
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(result, null, 2),
      },
    ],
  };
}

// Helper: get today's date in YYYY-MM-DD format (server timezone)
function getToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Helper: get or create log for date
async function getOrCreateLog(profileId, date) {
  let result = await pool.query(
    'SELECT id, foods, workout, skate_training, weight, waist FROM daily_logs WHERE profile_id = $1 AND date = $2',
    [profileId, date]
  );
  
  if (result.rows.length === 0) {
    // Create empty log
    result = await pool.query(
      `INSERT INTO daily_logs (profile_id, date, day_number) VALUES ($1, $2, 1)
       RETURNING id, foods, workout, skate_training, weight, waist`,
      [profileId, date]
    );
  }
  
  return result.rows[0];
}

// Tool: search_food
async function searchFood(profileId, params) {
  const { query, barcode } = params || {};
  
  if (!query && !barcode) {
    throw new Error('Either query or barcode is required');
  }
  
  const searchTerm = query || barcode;
  const isBarcode = !!barcode;
  
  // Search custom foods first
  const customResult = await pool.query(
    `SELECT id, name, brand, barcode, serving_size, serving_unit, calories, protein, fat, carbs
     FROM foods WHERE source = 'custom' AND (profile_id = $1 OR profile_id IS NULL)
     AND (LOWER(name) LIKE $2 OR (barcode IS NOT NULL AND barcode = $3))
     ORDER BY profile_id NULLS LAST, name LIMIT 10`,
    [profileId, `%${searchTerm.toLowerCase()}%`, searchTerm]
  );
  
  const customFoods = customResult.rows.map(r => ({
    source: 'custom',
    id: r.id,
    name: r.name,
    brand: r.brand,
    barcode: r.barcode,
    serving_size: parseFloat(r.serving_size),
    serving_unit: r.serving_unit,
    per_serving: {
      calories: parseFloat(r.calories),
      protein: r.protein ? parseFloat(r.protein) : null,
      fat: r.fat ? parseFloat(r.fat) : null,
      carbs: r.carbs ? parseFloat(r.carbs) : null,
    },
  }));
  
  // If we have USDA API key, also search USDA
  let usdaFoods = [];
  if (process.env.USDA_API_KEY) {
    try {
      const searchBody = {
        query: searchTerm,
        pageSize: 10,
      };
      
      const response = await fetch(
        `https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${process.env.USDA_API_KEY}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(searchBody),
        }
      );
      
      if (response.ok) {
        const data = await response.json();
        usdaFoods = (data.foods || []).slice(0, 10).map(f => {
          let calories = 0, protein = null, fat = null, carbs = null;
          (f.foodNutrients || []).forEach(n => {
            const id = n.nutrientId;
            const v = n.value;
            if (id === 1008) calories = v;
            else if (id === 1003) protein = v;
            else if (id === 1004) fat = v;
            else if (id === 1005) carbs = v;
          });
          
          return {
            source: 'usda',
            fdc_id: f.fdcId,
            name: f.description,
            brand: f.brandOwner || null,
            barcode: f.gtinUpc || null,
            serving_size: f.servingSize || 100,
            serving_unit: f.servingSizeUnit || 'g',
            per_serving: { calories, protein, fat, carbs },
          };
        });
      }
    } catch (err) {
      console.warn('USDA search failed:', err.message);
    }
  }
  
  return {
    foods: [...customFoods, ...usdaFoods],
    total: customFoods.length + usdaFoods.length,
  };
}

// Tool: log_food
async function logFood(profileId, params) {
  const { date, food_name, quantity, unit = 'g', meal, calories, protein, fat, carbs } = params || {};
  
  if (!food_name) {
    throw new Error('food_name is required');
  }
  if (!quantity || quantity <= 0) {
    throw new Error('quantity must be a positive number');
  }
  
  const logDate = date || getToday();
  
  // Search for the food
  const searchResult = await searchFood(profileId, { query: food_name });
  const matchingFood = searchResult.foods[0];
  
  let foodEntry;
  
  if (matchingFood) {
    // Calculate macros based on serving
    const servingSize = matchingFood.serving_size || 100;
    const servingUnit = matchingFood.serving_unit || 'g';
    const factor = calculateFactor(quantity, unit, servingSize, servingUnit);
    
    foodEntry = {
      id: `mcp-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
      name: matchingFood.name,
      brand: matchingFood.brand,
      amount: quantity,
      unit: unit,
      meal: meal || null,
      source: matchingFood.source,
      fdcId: matchingFood.fdc_id || null,
      customFoodId: matchingFood.id || null,
      calories: calories ?? Math.round((matchingFood.per_serving.calories || 0) * factor),
      protein: protein ?? Math.round(((matchingFood.per_serving.protein || 0) * factor) * 10) / 10,
      fat: fat ?? Math.round(((matchingFood.per_serving.fat || 0) * factor) * 10) / 10,
      carbs: carbs ?? Math.round(((matchingFood.per_serving.carbs || 0) * factor) * 10) / 10,
    };
  } else {
    // Create a quick-add entry with provided or estimated macros
    foodEntry = {
      id: `mcp-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
      name: food_name,
      amount: quantity,
      unit: unit,
      meal: meal || null,
      source: 'mcp_quick_add',
      calories: calories ?? 0,
      protein: protein ?? 0,
      fat: fat ?? 0,
      carbs: carbs ?? 0,
    };
  }
  
  // Get existing log and append food
  const log = await getOrCreateLog(profileId, logDate);
  let foods = [];
  
  if (log.foods) {
    try {
      foods = JSON.parse(log.foods);
      if (!Array.isArray(foods)) foods = [];
    } catch (e) {
      foods = [];
    }
  }
  
  foods.push(foodEntry);
  
  // Update the log
  await pool.query(
    'UPDATE daily_logs SET foods = $1, updated_at = CURRENT_TIMESTAMP WHERE profile_id = $2 AND date = $3',
    [JSON.stringify(foods), profileId, logDate]
  );
  syncDietFocusFromFoods(profileId, logDate, foods).catch((err) => {
    console.error('Diet focus sync failed:', err.message);
  });
  
  return {
    logged: foodEntry,
    date: logDate,
    total_entries: foods.length,
  };
}

// Tool: get_daily_nutrition
async function getDailyNutrition(profileId, params) {
  const { date } = params || {};
  const logDate = date || getToday();
  
  const result = await pool.query(
    'SELECT foods, protein, fat, carbs FROM daily_logs WHERE profile_id = $1 AND date = $2',
    [profileId, logDate]
  );
  
  if (result.rows.length === 0) {
    return { date: logDate, entries: 0, totals: { calories: 0, protein: 0, fat: 0, carbs: 0 } };
  }
  
  const log = result.rows[0];
  let foods = [];
  
  if (log.foods) {
    try {
      foods = JSON.parse(log.foods);
      if (!Array.isArray(foods)) foods = [];
    } catch (e) {
      foods = [];
    }
  }
  
  const totals = foods.reduce((acc, f) => ({
    calories: acc.calories + (f.calories || 0),
    protein: acc.protein + (f.protein || 0),
    fat: acc.fat + (f.fat || 0),
    carbs: acc.carbs + (f.carbs || 0),
  }), { calories: 0, protein: 0, fat: 0, carbs: 0 });
  
  return {
    date: logDate,
    entries: foods.length,
    totals: {
      calories: Math.round(totals.calories),
      protein: Math.round(totals.protein * 10) / 10,
      fat: Math.round(totals.fat * 10) / 10,
      carbs: Math.round(totals.carbs * 10) / 10,
    },
  };
}

// Tool: list_food_entries
async function listFoodEntries(profileId, params) {
  const { date } = params || {};
  const logDate = date || getToday();
  
  const result = await pool.query(
    'SELECT foods FROM daily_logs WHERE profile_id = $1 AND date = $2',
    [profileId, logDate]
  );
  
  if (result.rows.length === 0) {
    return { date: logDate, entries: [] };
  }
  
  let foods = [];
  if (result.rows[0].foods) {
    try {
      foods = JSON.parse(result.rows[0].foods);
      if (!Array.isArray(foods)) foods = [];
    } catch (e) {
      foods = [];
    }
  }
  
  return {
    date: logDate,
    entries: foods.map((f, i) => ({
      index: i,
      name: f.name,
      amount: f.amount,
      unit: f.unit,
      meal: f.meal || null,
      calories: f.calories || 0,
      protein: f.protein || 0,
      fat: f.fat || 0,
      carbs: f.carbs || 0,
    })),
  };
}

// Tool: update_food_entry
async function updateFoodEntry(profileId, params) {
  const { date, entry_index, quantity, unit } = params || {};
  
  if (!date) throw new Error('date is required');
  if (entry_index === undefined || entry_index < 0) throw new Error('valid entry_index is required');
  
  const result = await pool.query(
    'SELECT foods FROM daily_logs WHERE profile_id = $1 AND date = $2',
    [profileId, date]
  );
  
  if (result.rows.length === 0) {
    throw new Error('No log found for this date');
  }
  
  let foods = [];
  if (result.rows[0].foods) {
    try {
      foods = JSON.parse(result.rows[0].foods);
      if (!Array.isArray(foods)) foods = [];
    } catch (e) {
      foods = [];
    }
  }
  
  if (entry_index >= foods.length) {
    throw new Error(`Entry index ${entry_index} out of range (${foods.length} entries)`);
  }
  
  const entry = foods[entry_index];
  
  if (quantity !== undefined) entry.amount = quantity;
  if (unit !== undefined) entry.unit = unit;
  
  await pool.query(
    'UPDATE daily_logs SET foods = $1, updated_at = CURRENT_TIMESTAMP WHERE profile_id = $2 AND date = $3',
    [JSON.stringify(foods), profileId, date]
  );
  syncDietFocusFromFoods(profileId, date, foods).catch((err) => {
    console.error('Diet focus sync failed:', err.message);
  });
  
  return { updated: entry, date, index: entry_index };
}

// Tool: delete_food_entry
async function deleteFoodEntry(profileId, params) {
  const { date, entry_index } = params || {};
  
  if (!date) throw new Error('date is required');
  if (entry_index === undefined || entry_index < 0) throw new Error('valid entry_index is required');
  
  const result = await pool.query(
    'SELECT foods FROM daily_logs WHERE profile_id = $1 AND date = $2',
    [profileId, date]
  );
  
  if (result.rows.length === 0) {
    throw new Error('No log found for this date');
  }
  
  let foods = [];
  if (result.rows[0].foods) {
    try {
      foods = JSON.parse(result.rows[0].foods);
      if (!Array.isArray(foods)) foods = [];
    } catch (e) {
      foods = [];
    }
  }
  
  if (entry_index >= foods.length) {
    throw new Error(`Entry index ${entry_index} out of range (${foods.length} entries)`);
  }
  
  const deleted = foods.splice(entry_index, 1)[0];
  
  await pool.query(
    'UPDATE daily_logs SET foods = $1, updated_at = CURRENT_TIMESTAMP WHERE profile_id = $2 AND date = $3',
    [JSON.stringify(foods), profileId, date]
  );
  syncDietFocusFromFoods(profileId, date, foods).catch((err) => {
    console.error('Diet focus sync failed:', err.message);
  });
  
  return { deleted, date, remaining_entries: foods.length };
}

// Tool: log_weight
async function logWeight(profileId, params) {
  const { date, weight, waist } = params || {};
  
  if (!weight || weight <= 0) {
    throw new Error('weight must be a positive number');
  }
  
  const logDate = date || getToday();
  
  await getOrCreateLog(profileId, logDate);
  
  if (waist !== undefined) {
    await pool.query(
      'UPDATE daily_logs SET weight = $1, waist = $2, updated_at = CURRENT_TIMESTAMP WHERE profile_id = $3 AND date = $4',
      [weight, waist, profileId, logDate]
    );
  } else {
    await pool.query(
      'UPDATE daily_logs SET weight = $1, updated_at = CURRENT_TIMESTAMP WHERE profile_id = $2 AND date = $3',
      [weight, profileId, logDate]
    );
  }
  
  return { date: logDate, weight, waist: waist ?? null };
}

// Tool: log_workout
async function logWorkout(profileId, params) {
  const { date, exercises } = params || {};
  
  if (!exercises || !Array.isArray(exercises) || exercises.length === 0) {
    throw new Error('exercises array is required and must not be empty');
  }
  
  const logDate = date || getToday();
  const log = await getOrCreateLog(profileId, logDate);
  
  // Parse existing workout
  let existingExercises = [];
  if (log.workout) {
    try {
      existingExercises = JSON.parse(log.workout);
      if (!Array.isArray(existingExercises)) existingExercises = [];
    } catch (e) {
      existingExercises = [];
    }
  }
  
  // Format and add new exercises
  const newExercises = exercises.map(ex => ({
    id: Date.now() + Math.random(),
    name: ex.name,
    muscleGroup: ex.muscle_group || 'Other',
    sets: (ex.sets || []).map(s => ({
      id: Date.now() + Math.random(),
      weight: s.weight || '',
      reps: s.reps || '',
    })),
    completed: true,
    left_shoulder_pain: 0,
    elbow_pain: 0,
  }));
  
  const allExercises = [...existingExercises, ...newExercises];
  
  await pool.query(
    'UPDATE daily_logs SET workout = $1, updated_at = CURRENT_TIMESTAMP WHERE profile_id = $2 AND date = $3',
    [JSON.stringify(allExercises), profileId, logDate]
  );
  
  // Calculate total volume
  const totalVolume = newExercises.reduce((total, ex) => {
    return total + (ex.sets || []).reduce((vol, s) => {
      return vol + ((parseFloat(s.weight) || 0) * (parseFloat(s.reps) || 0));
    }, 0);
  }, 0);
  
  return {
    date: logDate,
    exercises_added: newExercises.length,
    total_exercises: allExercises.length,
    volume_added: Math.round(totalVolume),
  };
}

// Tool: log_skate_session
async function logSkateSession(profileId, params) {
  const { date, session_type, distance_miles, duration_minutes, switch_foot_minutes, weak_side_comfort, notes } = params || {};
  
  if (!session_type) {
    throw new Error('session_type is required (ldp, scogging, freestyle, long_session, switch_practice)');
  }
  
  const validTypes = ['ldp', 'scogging', 'freestyle', 'long_session', 'switch_practice'];
  if (!validTypes.includes(session_type)) {
    throw new Error(`Invalid session_type. Must be one of: ${validTypes.join(', ')}`);
  }
  
  const logDate = date || getToday();
  const log = await getOrCreateLog(profileId, logDate);
  
  // Parse existing skate sessions
  let sessions = [];
  if (log.skate_training) {
    try {
      sessions = JSON.parse(log.skate_training);
      if (!Array.isArray(sessions)) sessions = [];
    } catch (e) {
      sessions = [];
    }
  }
  
  const newSession = {
    id: Date.now() + Math.random(),
    session_type,
    distance_miles: distance_miles || 0,
    duration_minutes: duration_minutes || 0,
    switch_foot_minutes: switch_foot_minutes || 0,
    weak_side_comfort: weak_side_comfort || 5,
    notes: notes || '',
  };
  
  sessions.push(newSession);
  
  await pool.query(
    'UPDATE daily_logs SET skate_training = $1, updated_at = CURRENT_TIMESTAMP WHERE profile_id = $2 AND date = $3',
    [JSON.stringify(sessions), profileId, logDate]
  );
  
  // Calculate totals
  const totalMiles = sessions.reduce((sum, s) => sum + (s.distance_miles || 0), 0);
  const totalMinutes = sessions.reduce((sum, s) => sum + (s.duration_minutes || 0), 0);
  
  return {
    date: logDate,
    session: newSession,
    day_totals: {
      sessions: sessions.length,
      total_miles: totalMiles,
      total_minutes: totalMinutes,
    },
  };
}

// Helper: calculate factor for macro scaling
function calculateFactor(amount, unit, servingSize, servingUnit) {
  const u = (unit || 'g').toLowerCase();
  const su = (servingUnit || 'g').toLowerCase();
  
  // Convert both to grams
  function toGrams(val, unitStr) {
    const n = parseFloat(val) || 0;
    const uLower = unitStr.toLowerCase();
    if (uLower === 'g' || uLower === 'gram' || uLower === 'grams') return n;
    if (uLower === 'oz' || uLower === 'ounce') return n * 28.3495;
    if (uLower === 'serving' || uLower === 'servings') return n * (parseFloat(servingSize) || 100);
    if (uLower === 'cup' || uLower === 'cups') return n * 240;
    if (uLower === 'tbsp') return n * 15;
    if (uLower === 'tsp') return n * 5;
    return n;
  }
  
  const amountG = toGrams(amount, u);
  const servingG = toGrams(servingSize, su);
  
  return servingG > 0 ? amountG / servingG : 0;
}

// Helper functions for habits and notifications
async function getProfileTimezone(profileId) {
  const result = await pool.query('SELECT timezone FROM profiles WHERE id = $1', [profileId]);
  return result.rows[0]?.timezone || 'America/Denver';
}

function getTodayInTimezone(timezone) {
  const d = new Date();
  const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' });
  return formatter.format(d);
}

// Habit tool implementations
async function getHabitStatus(profileId, params) {
  const { date } = params || {};
  const timezone = await getProfileTimezone(profileId);
  const targetDate = date || getTodayInTimezone(timezone);
  
  const result = await pool.query(
    `SELECT * FROM daily_habits WHERE profile_id = $1 AND date = $2`,
    [profileId, targetDate]
  );
  
  if (result.rows.length === 0) {
    return {
      date: targetDate,
      sun_completed: false,
      sun_completed_at: null,
      meditation_completed: false,
      meditation_completed_at: null,
      both_completed: false,
    };
  }
  
  const h = result.rows[0];
  return {
    date: h.date,
    sun_completed: h.sun_completed,
    sun_completed_at: h.sun_completed_at,
    sun_duration_minutes: h.sun_duration_minutes,
    meditation_completed: h.meditation_completed,
    meditation_completed_at: h.meditation_completed_at,
    meditation_duration_minutes: h.meditation_duration_minutes,
    both_completed: h.sun_completed && h.meditation_completed,
    notes: h.notes,
  };
}

async function logMorningSun(profileId, params) {
  const { date, completed = true, duration_minutes = 30 } = params || {};
  const timezone = await getProfileTimezone(profileId);
  const targetDate = date || getTodayInTimezone(timezone);
  const now = new Date();
  
  const result = await pool.query(
    `INSERT INTO daily_habits (profile_id, date, sun_completed, sun_completed_at, sun_duration_minutes)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (profile_id, date) DO UPDATE SET
       sun_completed = $3,
       sun_completed_at = CASE WHEN $3 = TRUE THEN $4 ELSE NULL END,
       sun_duration_minutes = $5,
       updated_at = CURRENT_TIMESTAMP
     RETURNING *`,
    [profileId, targetDate, completed, completed ? now : null, duration_minutes]
  );
  
  const h = result.rows[0];
  return {
    date: h.date,
    sun_completed: h.sun_completed,
    sun_completed_at: h.sun_completed_at,
    sun_duration_minutes: h.sun_duration_minutes,
    message: completed ? 'Morning sun logged!' : 'Morning sun unmarked',
  };
}

async function logMeditation(profileId, params) {
  const { date, completed = true, duration_minutes } = params || {};
  const timezone = await getProfileTimezone(profileId);
  const targetDate = date || getTodayInTimezone(timezone);
  const now = new Date();
  
  const result = await pool.query(
    `INSERT INTO daily_habits (profile_id, date, meditation_completed, meditation_completed_at, meditation_duration_minutes)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (profile_id, date) DO UPDATE SET
       meditation_completed = $3,
       meditation_completed_at = CASE WHEN $3 = TRUE THEN $4 ELSE NULL END,
       meditation_duration_minutes = COALESCE($5, daily_habits.meditation_duration_minutes),
       updated_at = CURRENT_TIMESTAMP
     RETURNING *`,
    [profileId, targetDate, completed, completed ? now : null, duration_minutes ?? null]
  );
  
  const h = result.rows[0];
  return {
    date: h.date,
    meditation_completed: h.meditation_completed,
    meditation_completed_at: h.meditation_completed_at,
    meditation_duration_minutes: h.meditation_duration_minutes,
    message: completed ? 'Meditation logged!' : 'Meditation unmarked',
  };
}

async function unlogHabit(profileId, params) {
  const { date, habit } = params || {};
  if (!habit || !['sun', 'meditation'].includes(habit)) {
    throw new Error('habit must be "sun" or "meditation"');
  }
  
  const timezone = await getProfileTimezone(profileId);
  const targetDate = date || getTodayInTimezone(timezone);
  
  if (habit === 'sun') {
    await pool.query(
      `UPDATE daily_habits SET sun_completed = FALSE, sun_completed_at = NULL, updated_at = CURRENT_TIMESTAMP
       WHERE profile_id = $1 AND date = $2`,
      [profileId, targetDate]
    );
  } else {
    await pool.query(
      `UPDATE daily_habits SET meditation_completed = FALSE, meditation_completed_at = NULL, updated_at = CURRENT_TIMESTAMP
       WHERE profile_id = $1 AND date = $2`,
      [profileId, targetDate]
    );
  }
  
  return { date: targetDate, habit, unlogged: true, message: `${habit} unlogged for ${targetDate}` };
}

async function getHabitStreak(profileId, params) {
  const timezone = await getProfileTimezone(profileId);
  const today = getTodayInTimezone(timezone);
  
  const result = await pool.query(
    `SELECT date, sun_completed, meditation_completed 
     FROM daily_habits 
     WHERE profile_id = $1 AND date <= $2 
     ORDER BY date DESC 
     LIMIT 90`,
    [profileId, today]
  );
  
  let currentStreak = 0;
  let streakBroken = false;
  
  const startDate = new Date(today);
  for (let i = 0; i < 90; i++) {
    const checkDate = new Date(startDate);
    checkDate.setDate(startDate.getDate() - i);
    const dateStr = checkDate.toISOString().split('T')[0];
    
    const habit = result.rows.find(r => r.date.toISOString().split('T')[0] === dateStr);
    const completed = habit && habit.sun_completed && habit.meditation_completed;
    
    if (completed && !streakBroken) {
      currentStreak++;
    } else if (!completed && i > 0) {
      streakBroken = true;
    }
  }
  
  const last7Days = [];
  for (let i = 6; i >= 0; i--) {
    const checkDate = new Date(today);
    checkDate.setDate(new Date(today).getDate() - i);
    const dateStr = checkDate.toISOString().split('T')[0];
    const habit = result.rows.find(r => r.date.toISOString().split('T')[0] === dateStr);
    last7Days.push({
      date: dateStr,
      sun: habit?.sun_completed || false,
      meditation: habit?.meditation_completed || false,
      both: (habit?.sun_completed && habit?.meditation_completed) || false,
    });
  }
  
  return { current_streak: currentStreak, last_7_days: last7Days };
}

// Diet focus tool implementations
async function getDietFocusSettings(profileId, params) {
  const result = await pool.query(
    `SELECT * FROM diet_focus_settings WHERE profile_id = $1`,
    [profileId]
  );
  
  if (result.rows.length === 0) {
    return {
      enabled: true,
      testosterone_support: true,
      nitric_oxide_support: true,
      fat_target_min: 60,
      fat_target_max: 75,
      nitrate_veg_cups_target: 2.5,
    };
  }
  
  const s = result.rows[0];
  return {
    enabled: s.enabled,
    testosterone_support: s.testosterone_support,
    nitric_oxide_support: s.nitric_oxide_support,
    fat_target_min: parseFloat(s.fat_target_min),
    fat_target_max: parseFloat(s.fat_target_max),
    nitrate_veg_cups_target: parseFloat(s.nitrate_veg_cups_target),
  };
}

async function updateDietFocusSettings(profileId, params) {
  const {
    enabled, testosterone_support, nitric_oxide_support,
    fat_target_min, fat_target_max, nitrate_veg_cups_target
  } = params || {};
  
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
    [profileId, enabled ?? null, testosterone_support ?? null, nitric_oxide_support ?? null,
     fat_target_min ?? null, fat_target_max ?? null, nitrate_veg_cups_target ?? null]
  );
  
  const s = result.rows[0];
  return {
    updated: true,
    enabled: s.enabled,
    testosterone_support: s.testosterone_support,
    nitric_oxide_support: s.nitric_oxide_support,
    fat_target_min: parseFloat(s.fat_target_min),
    fat_target_max: parseFloat(s.fat_target_max),
    nitrate_veg_cups_target: parseFloat(s.nitrate_veg_cups_target),
  };
}

async function getDietFocusProgress(profileId, params) {
  const { date } = params || {};
  const timezone = await getProfileTimezone(profileId);
  const targetDate = date || getTodayInTimezone(timezone);
  
  const result = await pool.query(
    `SELECT * FROM daily_diet_focus WHERE profile_id = $1 AND date = $2`,
    [profileId, targetDate]
  );
  
  const p = result.rows[0] || {};
  return {
    date: targetDate,
    zinc_sources: p.zinc_sources || 0,
    vitamin_d_sources: p.vitamin_d_sources || 0,
    magnesium_sources: p.magnesium_sources || 0,
    healthy_fats: p.healthy_fats || 0,
    nitrate_vegetables: p.nitrate_vegetables || 0,
    citrulline_sources: p.citrulline_sources || 0,
    garlic_berries: p.garlic_berries || 0,
    total_fat_grams: parseFloat(p.total_fat_grams) || 0,
  };
}

async function getDietSuggestions(profileId, params) {
  const { date } = params || {};
  const timezone = await getProfileTimezone(profileId);
  const targetDate = date || getTodayInTimezone(timezone);
  
  const progressResult = await pool.query(
    `SELECT * FROM daily_diet_focus WHERE profile_id = $1 AND date = $2`,
    [profileId, targetDate]
  );
  
  const p = progressResult.rows[0] || {};
  const suggestions = [];
  
  if ((p.zinc_sources || 0) < 1) suggestions.push('Add zinc: beef, chicken, eggs, or pumpkin seeds');
  if ((p.vitamin_d_sources || 0) < 1) suggestions.push('Add vitamin D: salmon, sardines, or eggs');
  if ((p.magnesium_sources || 0) < 1) suggestions.push('Add magnesium: pumpkin seeds, almonds, spinach, or dark chocolate');
  if ((p.healthy_fats || 0) < 1) suggestions.push('Add healthy fats: olive oil, avocado, or salmon');
  if ((p.nitrate_vegetables || 0) < 1) suggestions.push('Add nitrate veggies: arugula, spinach, beets, or celery (aim for 2-3 cups)');
  if ((p.citrulline_sources || 0) < 1) suggestions.push('Add citrulline: watermelon');
  if ((p.garlic_berries || 0) < 1) suggestions.push('Add garlic or berries');
  
  return { date: targetDate, suggestions, missing_groups: suggestions.length };
}

// Notification tool implementations
async function getNotificationSettings(profileId, params) {
  const result = await pool.query(
    `SELECT * FROM notification_settings WHERE profile_id = $1`,
    [profileId]
  );
  
  if (result.rows.length === 0) {
    return {
      enabled: false,
      quiet_hours_start: '22:00',
      quiet_hours_end: '07:00',
      morning_routine_enabled: true,
      morning_routine_time: '07:00',
      morning_routine_days: '0,1,2,3,4,5,6',
      workout_reminder_enabled: false,
      workout_reminder_time: '17:00',
      protein_reminder_enabled: false,
      protein_reminder_time: '20:00',
      skate_reminder_enabled: false,
      skate_reminder_time: '08:00',
    };
  }
  
  const s = result.rows[0];
  return {
    enabled: s.enabled,
    quiet_hours_start: s.quiet_hours_start,
    quiet_hours_end: s.quiet_hours_end,
    morning_routine_enabled: s.morning_routine_enabled,
    morning_routine_time: s.morning_routine_time,
    morning_routine_days: s.morning_routine_days,
    workout_reminder_enabled: s.workout_reminder_enabled,
    workout_reminder_time: s.workout_reminder_time,
    protein_reminder_enabled: s.protein_reminder_enabled,
    protein_reminder_time: s.protein_reminder_time,
    skate_reminder_enabled: s.skate_reminder_enabled,
    skate_reminder_time: s.skate_reminder_time,
  };
}

async function updateNotificationSettings(profileId, params) {
  const {
    enabled, quiet_hours_start, quiet_hours_end,
    morning_routine_enabled, morning_routine_time, morning_routine_days,
    workout_reminder_enabled, workout_reminder_time,
    protein_reminder_enabled, protein_reminder_time,
    skate_reminder_enabled, skate_reminder_time
  } = params || {};
  
  const result = await pool.query(
    `INSERT INTO notification_settings (
      profile_id, enabled, quiet_hours_start, quiet_hours_end,
      morning_routine_enabled, morning_routine_time, morning_routine_days,
      workout_reminder_enabled, workout_reminder_time,
      protein_reminder_enabled, protein_reminder_time,
      skate_reminder_enabled, skate_reminder_time
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
    ON CONFLICT (profile_id) DO UPDATE SET
      enabled = COALESCE($2, notification_settings.enabled),
      quiet_hours_start = COALESCE($3, notification_settings.quiet_hours_start),
      quiet_hours_end = COALESCE($4, notification_settings.quiet_hours_end),
      morning_routine_enabled = COALESCE($5, notification_settings.morning_routine_enabled),
      morning_routine_time = COALESCE($6, notification_settings.morning_routine_time),
      morning_routine_days = COALESCE($7, notification_settings.morning_routine_days),
      workout_reminder_enabled = COALESCE($8, notification_settings.workout_reminder_enabled),
      workout_reminder_time = COALESCE($9, notification_settings.workout_reminder_time),
      protein_reminder_enabled = COALESCE($10, notification_settings.protein_reminder_enabled),
      protein_reminder_time = COALESCE($11, notification_settings.protein_reminder_time),
      skate_reminder_enabled = COALESCE($12, notification_settings.skate_reminder_enabled),
      skate_reminder_time = COALESCE($13, notification_settings.skate_reminder_time),
      updated_at = CURRENT_TIMESTAMP
    RETURNING *`,
    [profileId, enabled ?? null, quiet_hours_start ?? null, quiet_hours_end ?? null,
     morning_routine_enabled ?? null, morning_routine_time ?? null, morning_routine_days ?? null,
     workout_reminder_enabled ?? null, workout_reminder_time ?? null,
     protein_reminder_enabled ?? null, protein_reminder_time ?? null,
     skate_reminder_enabled ?? null, skate_reminder_time ?? null]
  );
  
  const s = result.rows[0];
  return {
    updated: true,
    enabled: s.enabled,
    morning_routine_enabled: s.morning_routine_enabled,
    morning_routine_time: s.morning_routine_time,
    workout_reminder_enabled: s.workout_reminder_enabled,
    protein_reminder_enabled: s.protein_reminder_enabled,
    skate_reminder_enabled: s.skate_reminder_enabled,
  };
}

async function sendNotification(profileId, params) {
  const { title, body, tag } = params || {};
  
  if (!title || !body) {
    throw new Error('title and body are required');
  }
  
  const webpush = await import('web-push');
  const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY;
  const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY;
  const VAPID_SUBJECT = process.env.VAPID_SUBJECT || 'mailto:support@fit.brianfloyd.me';
  
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
    throw new Error('Push notifications not configured. Set VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY.');
  }
  
  webpush.default.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
  
  const subsResult = await pool.query(
    `SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE profile_id = $1`,
    [profileId]
  );
  
  if (subsResult.rows.length === 0) {
    throw new Error('No push subscriptions found. User needs to enable notifications in the app first.');
  }
  
  const payload = JSON.stringify({
    title,
    body,
    icon: '/icon-192x192.png',
    badge: '/icon-192x192.png',
    tag: tag || 'mcp-notification',
    data: { type: 'mcp', timestamp: Date.now() },
  });
  
  let sent = 0;
  let failed = 0;
  
  for (const sub of subsResult.rows) {
    try {
      await webpush.default.sendNotification({
        endpoint: sub.endpoint,
        keys: { p256dh: sub.p256dh, auth: sub.auth },
      }, payload);
      sent++;
    } catch (error) {
      failed++;
      if (error.statusCode === 404 || error.statusCode === 410) {
        await pool.query(`DELETE FROM push_subscriptions WHERE endpoint = $1`, [sub.endpoint]);
      }
    }
  }
  
  return { sent, failed, message: `Notification sent to ${sent} device(s)` };
}

async function getTimezone(profileId, params) {
  const timezone = await getProfileTimezone(profileId);
  return { timezone };
}

async function setTimezone(profileId, params) {
  const { timezone } = params || {};
  
  if (!timezone) {
    throw new Error('timezone is required');
  }
  
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone });
  } catch (e) {
    throw new Error('Invalid timezone. Use IANA format like America/New_York or America/Denver.');
  }
  
  await pool.query(`UPDATE profiles SET timezone = $1 WHERE id = $2`, [timezone, profileId]);
  
  return { timezone, message: `Timezone updated to ${timezone}` };
}

export default router;
