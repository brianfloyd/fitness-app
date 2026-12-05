import express from 'express';
import webpush from 'web-push';
import pool from '../db/connection.js';
import {
  normalizeTime,
  shouldFireReminder,
  formatTimeInTimezone,
  formatDateInTimezone,
  dayIndexInTimezone,
} from '../lib/reminderSchedule.js';

const router = express.Router();

const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY;
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY;
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || 'mailto:support@fit.brianfloyd.me';

let vapidConfigured = false;
if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
  try {
    webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
    vapidConfigured = true;
    console.log('[notifications] VAPID configured successfully');
  } catch (error) {
    console.error('[notifications] Failed to configure VAPID:', error.message);
  }
} else {
  console.warn('[notifications] VAPID keys not configured. Set VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY.');
}

function getTodayLocal(timezone = 'America/Denver', now = new Date()) {
  return formatDateInTimezone(now, timezone);
}

function getCurrentTimeInTimezone(timezone = 'America/Denver', now = new Date()) {
  return formatTimeInTimezone(now, timezone);
}

async function getProfileTimezone(profileId) {
  const result = await pool.query('SELECT timezone FROM profiles WHERE id = $1', [profileId]);
  return result.rows[0]?.timezone || 'America/Denver';
}

router.get('/vapid-public-key', (req, res) => {
  if (!VAPID_PUBLIC_KEY) {
    return res.status(503).json({ 
      error: 'Push notifications not configured',
      configured: false 
    });
  }
  res.json({ 
    publicKey: VAPID_PUBLIC_KEY,
    configured: vapidConfigured 
  });
});

router.get('/settings', async (req, res) => {
  try {
    const profileId = req.profileId;
    
    const result = await pool.query(
      `SELECT * FROM notification_settings WHERE profile_id = $1`,
      [profileId]
    );
    
    if (result.rows.length === 0) {
      return res.json({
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
      });
    }
    
    const s = result.rows[0];
    res.json({
      id: s.id,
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
    });
  } catch (error) {
    console.error('Error fetching notification settings:', error);
    res.status(500).json({ error: 'Failed to fetch notification settings' });
  }
});

router.put('/settings', async (req, res) => {
  try {
    const profileId = req.profileId;
    const {
      enabled,
      quiet_hours_start,
      quiet_hours_end,
      morning_routine_enabled,
      morning_routine_time,
      morning_routine_days,
      workout_reminder_enabled,
      workout_reminder_time,
      protein_reminder_enabled,
      protein_reminder_time,
      skate_reminder_enabled,
      skate_reminder_time,
    } = req.body;
    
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
      [
        profileId,
        enabled ?? null,
        quiet_hours_start ?? null,
        quiet_hours_end ?? null,
        morning_routine_enabled ?? null,
        morning_routine_time ?? null,
        morning_routine_days ?? null,
        workout_reminder_enabled ?? null,
        workout_reminder_time ?? null,
        protein_reminder_enabled ?? null,
        protein_reminder_time ?? null,
        skate_reminder_enabled ?? null,
        skate_reminder_time ?? null,
      ]
    );
    
    const s = result.rows[0];
    res.json({
      id: s.id,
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
    });
  } catch (error) {
    console.error('Error saving notification settings:', error);
    res.status(500).json({ error: 'Failed to save notification settings' });
  }
});

router.post('/subscribe', async (req, res) => {
  try {
    const profileId = req.profileId;
    const { subscription } = req.body;
    
    if (!subscription || !subscription.endpoint || !subscription.keys) {
      return res.status(400).json({ error: 'Invalid subscription object' });
    }
    
    const { endpoint, keys } = subscription;
    const userAgent = req.headers['user-agent'] || null;
    
    await pool.query(
      `INSERT INTO push_subscriptions (profile_id, endpoint, p256dh, auth, user_agent)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (endpoint) DO UPDATE SET
         profile_id = $1,
         p256dh = $3,
         auth = $4,
         user_agent = $5,
         updated_at = CURRENT_TIMESTAMP`,
      [profileId, endpoint, keys.p256dh, keys.auth, userAgent]
    );
    
    res.json({ success: true, message: 'Subscription saved' });
  } catch (error) {
    console.error('Error saving subscription:', error);
    res.status(500).json({ error: 'Failed to save subscription' });
  }
});

router.post('/unsubscribe', async (req, res) => {
  try {
    const profileId = req.profileId;
    const { endpoint } = req.body;
    
    if (endpoint) {
      await pool.query(
        `DELETE FROM push_subscriptions WHERE profile_id = $1 AND endpoint = $2`,
        [profileId, endpoint]
      );
    } else {
      await pool.query(
        `DELETE FROM push_subscriptions WHERE profile_id = $1`,
        [profileId]
      );
    }
    
    res.json({ success: true, message: 'Subscription removed' });
  } catch (error) {
    console.error('Error removing subscription:', error);
    res.status(500).json({ error: 'Failed to remove subscription' });
  }
});

router.get('/subscriptions', async (req, res) => {
  try {
    const profileId = req.profileId;
    
    const result = await pool.query(
      `SELECT id, endpoint, user_agent, created_at FROM push_subscriptions WHERE profile_id = $1`,
      [profileId]
    );
    
    res.json({ 
      subscriptions: result.rows.map(s => ({
        id: s.id,
        endpoint: s.endpoint.substring(0, 50) + '...',
        user_agent: s.user_agent,
        created_at: s.created_at,
      }))
    });
  } catch (error) {
    console.error('Error fetching subscriptions:', error);
    res.status(500).json({ error: 'Failed to fetch subscriptions' });
  }
});

router.post('/test', async (req, res) => {
  try {
    const profileId = req.profileId;
    const { title, body } = req.body;
    
    if (!vapidConfigured) {
      return res.status(503).json({ 
        error: 'Push notifications not configured. Set VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY.' 
      });
    }
    
    const subsResult = await pool.query(
      `SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE profile_id = $1`,
      [profileId]
    );
    
    if (subsResult.rows.length === 0) {
      return res.status(400).json({ 
        error: 'No push subscriptions found for this profile. Enable notifications first.' 
      });
    }
    
    const payload = JSON.stringify({
      title: title || 'Test Notification',
      body: body || 'This is a test notification from Fit MyAIWay',
      icon: '/icon-192x192.png',
      badge: '/icon-192x192.png',
      tag: 'test',
      data: { type: 'test', timestamp: Date.now() },
    });
    
    const results = [];
    for (const sub of subsResult.rows) {
      const pushSub = {
        endpoint: sub.endpoint,
        keys: {
          p256dh: sub.p256dh,
          auth: sub.auth,
        },
      };
      
      try {
        await webpush.sendNotification(pushSub, payload);
        results.push({ endpoint: sub.endpoint.substring(0, 50), success: true });
      } catch (error) {
        console.error('Push error:', error);
        results.push({ 
          endpoint: sub.endpoint.substring(0, 50), 
          success: false, 
          error: error.message 
        });
        
        if (error.statusCode === 404 || error.statusCode === 410) {
          await pool.query(
            `DELETE FROM push_subscriptions WHERE endpoint = $1`,
            [sub.endpoint]
          );
        }
      }
    }
    
    res.json({ success: true, results });
  } catch (error) {
    console.error('Error sending test notification:', error);
    res.status(500).json({ error: 'Failed to send test notification' });
  }
});

router.post('/send', async (req, res) => {
  try {
    const profileId = req.profileId;
    const { title, body, tag, data } = req.body;
    
    if (!vapidConfigured) {
      return res.status(503).json({ error: 'Push notifications not configured' });
    }
    
    if (!title || !body) {
      return res.status(400).json({ error: 'title and body are required' });
    }
    
    const subsResult = await pool.query(
      `SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE profile_id = $1`,
      [profileId]
    );
    
    if (subsResult.rows.length === 0) {
      return res.status(400).json({ error: 'No push subscriptions found' });
    }
    
    const payload = JSON.stringify({
      title,
      body,
      icon: '/icon-192x192.png',
      badge: '/icon-192x192.png',
      tag: tag || 'notification',
      data: data || {},
    });
    
    let sent = 0;
    let failed = 0;
    
    for (const sub of subsResult.rows) {
      const pushSub = {
        endpoint: sub.endpoint,
        keys: { p256dh: sub.p256dh, auth: sub.auth },
      };
      
      try {
        await webpush.sendNotification(pushSub, payload);
        sent++;
      } catch (error) {
        failed++;
        if (error.statusCode === 404 || error.statusCode === 410) {
          await pool.query(`DELETE FROM push_subscriptions WHERE endpoint = $1`, [sub.endpoint]);
        }
      }
    }
    
    res.json({ success: true, sent, failed });
  } catch (error) {
    console.error('Error sending notification:', error);
    res.status(500).json({ error: 'Failed to send notification' });
  }
});

router.put('/timezone', async (req, res) => {
  try {
    const profileId = req.profileId;
    const { timezone } = req.body;
    
    if (!timezone) {
      return res.status(400).json({ error: 'timezone is required' });
    }
    
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: timezone });
    } catch (e) {
      return res.status(400).json({ error: 'Invalid timezone' });
    }
    
    await pool.query(
      `UPDATE profiles SET timezone = $1 WHERE id = $2`,
      [timezone, profileId]
    );
    
    res.json({ success: true, timezone });
  } catch (error) {
    console.error('Error updating timezone:', error);
    res.status(500).json({ error: 'Failed to update timezone' });
  }
});

router.get('/timezone', async (req, res) => {
  try {
    const profileId = req.profileId;
    const timezone = await getProfileTimezone(profileId);
    res.json({ timezone });
  } catch (error) {
    console.error('Error fetching timezone:', error);
    res.status(500).json({ error: 'Failed to fetch timezone' });
  }
});

export default router;

export async function sendScheduledReminders() {
  if (!vapidConfigured) {
    return;
  }
  
  try {
    const profilesResult = await pool.query(
      `SELECT p.id, p.timezone, ns.* 
       FROM profiles p
       JOIN notification_settings ns ON ns.profile_id = p.id
       WHERE ns.enabled = TRUE`
    );
    
    for (const profile of profilesResult.rows) {
      const timezone = profile.timezone || 'America/Denver';
      const now = new Date();
      const currentTime = getCurrentTimeInTimezone(timezone, now);
      const today = getTodayLocal(timezone, now);
      const dayIndex = dayIndexInTimezone(now, timezone);
      
      const quietStart = normalizeTime(profile.quiet_hours_start) || '22:00';
      const quietEnd = normalizeTime(profile.quiet_hours_end) || '07:00';
      
      const checkReminder = async (enabled, time, type, days, title, body) => {
        if (!enabled) return;
        
        let dayAllowed = true;
        if (days) {
          const allowedDays = days.split(',').map(d => parseInt(d.trim(), 10));
          dayAllowed = allowedDays.includes(dayIndex);
        }
        
        if (!shouldFireReminder({
          currentTime,
          reminderTime: time,
          quietStart,
          quietEnd,
          alreadySent: false,
          dayAllowed,
        })) {
          return;
        }
        
        // sent_at is timestamptz. AT TIME ZONE converts that instant into the
        // profile's zone; ::date is the local calendar day. This matches `today`,
        // which is also formatted in that zone. Do not use DATE(sent_at) alone:
        // that is the database session's date (UTC on Railway).
        const alreadySentResult = await pool.query(
          `SELECT id FROM notification_log 
           WHERE profile_id = $1 AND reminder_type = $2 AND status = 'sent'
           AND (sent_at AT TIME ZONE $3)::date = $4::date`,
          [profile.id, type, timezone, today]
        );
        if (alreadySentResult.rows.length > 0) return;
        
        const subsResult = await pool.query(
          `SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE profile_id = $1`,
          [profile.id]
        );
        
        if (subsResult.rows.length === 0) return;
        
        const payload = JSON.stringify({
          title,
          body,
          icon: '/icon-192x192.png',
          badge: '/icon-192x192.png',
          tag: type,
          data: { type, timestamp: Date.now() },
        });
        
        for (const sub of subsResult.rows) {
          try {
            await webpush.sendNotification({
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            }, payload);
            
            await pool.query(
              `INSERT INTO notification_log (profile_id, reminder_type, status) VALUES ($1, $2, 'sent')`,
              [profile.id, type]
            );
          } catch (error) {
            console.error(`Push error for ${type}:`, error.message);
            await pool.query(
              `INSERT INTO notification_log (profile_id, reminder_type, status, error_message) VALUES ($1, $2, 'failed', $3)`,
              [profile.id, type, error.message]
            );
            
            if (error.statusCode === 404 || error.statusCode === 410) {
              await pool.query(`DELETE FROM push_subscriptions WHERE endpoint = $1`, [sub.endpoint]);
            }
          }
        }
      };
      
      await checkReminder(
        profile.morning_routine_enabled,
        profile.morning_routine_time,
        'morning_routine',
        profile.morning_routine_days,
        '☀️ Morning Routine',
        'Time for 30 minutes of sunshine and meditation!'
      );
      
      await checkReminder(
        profile.workout_reminder_enabled,
        profile.workout_reminder_time,
        'workout',
        null,
        '💪 Workout Reminder',
        'Time to get your training in!'
      );
      
      await checkReminder(
        profile.protein_reminder_enabled,
        profile.protein_reminder_time,
        'protein',
        null,
        '🥩 Protein Check',
        'Have you hit your protein target today?'
      );
      
      await checkReminder(
        profile.skate_reminder_enabled,
        profile.skate_reminder_time,
        'skate',
        null,
        '🛹 Skate Training',
        'Time for some skating!'
      );
    }
  } catch (error) {
    console.error('Error in scheduled reminders:', error);
  }
}
