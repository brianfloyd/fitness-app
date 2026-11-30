<script>
  import { onMount } from 'svelte';
  import { 
    getVapidPublicKey, 
    getNotificationSettings, 
    saveNotificationSettings,
    subscribeToPush,
    unsubscribeFromPush,
    testNotification,
    getTimezone,
    setTimezone
  } from './api.js';
  
  let loading = true;
  let saving = false;
  let testing = false;
  let error = null;
  let success = null;
  
  let vapidConfigured = false;
  let vapidPublicKey = null;
  let pushSupported = false;
  let pushPermission = 'default';
  let isPWA = false;
  let isIOS = false;
  let pushSubscribed = false;
  
  let settings = {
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
  
  let timezone = 'America/Denver';
  
  const timezones = [
    'America/New_York',
    'America/Chicago',
    'America/Denver',
    'America/Los_Angeles',
    'America/Phoenix',
    'Pacific/Honolulu',
    'Europe/London',
    'Europe/Paris',
  ];
  
  const days = [
    { value: '0', label: 'Sun' },
    { value: '1', label: 'Mon' },
    { value: '2', label: 'Tue' },
    { value: '3', label: 'Wed' },
    { value: '4', label: 'Thu' },
    { value: '5', label: 'Fri' },
    { value: '6', label: 'Sat' },
  ];
  
  $: selectedDays = settings.morning_routine_days ? settings.morning_routine_days.split(',') : [];
  
  function hhmm(value, fallback) {
    if (!value) return fallback;
    return String(value).slice(0, 5);
  }

  function toggleDay(day) {
    const daySet = new Set(selectedDays);
    if (daySet.has(day)) {
      daySet.delete(day);
    } else {
      daySet.add(day);
    }
    settings.morning_routine_days = Array.from(daySet).sort((a, b) => parseInt(a) - parseInt(b)).join(',');
    handleSettingsChange();
  }
  
  async function checkPushSupport() {
    isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
    isPWA = window.matchMedia('(display-mode: standalone)').matches || 
            window.navigator.standalone === true;
    pushSupported = 'serviceWorker' in navigator && 'PushManager' in window;
    
    if ('Notification' in window) {
      pushPermission = Notification.permission;
    }
    
    if (pushSupported && navigator.serviceWorker.controller) {
      try {
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription();
        pushSubscribed = !!subscription;
      } catch (e) {
        console.debug('Push check error:', e);
      }
    }
  }
  
  async function loadData() {
    try {
      loading = true;
      error = null;
      
      await checkPushSupport();
      
      const [vapidData, settingsData, timezoneData] = await Promise.all([
        getVapidPublicKey().catch(() => null),
        getNotificationSettings(),
        getTimezone(),
      ]);
      
      if (vapidData && vapidData.publicKey) {
        vapidConfigured = vapidData.configured;
        vapidPublicKey = vapidData.publicKey;
      }
      
      settings = {
        ...settings,
        ...settingsData,
        quiet_hours_start: hhmm(settingsData.quiet_hours_start, '22:00'),
        quiet_hours_end: hhmm(settingsData.quiet_hours_end, '07:00'),
        morning_routine_time: hhmm(settingsData.morning_routine_time, '07:00'),
        workout_reminder_time: hhmm(settingsData.workout_reminder_time, '17:00'),
        protein_reminder_time: hhmm(settingsData.protein_reminder_time, '20:00'),
        skate_reminder_time: hhmm(settingsData.skate_reminder_time, '08:00'),
      };
      timezone = timezoneData.timezone || 'America/Denver';
    } catch (err) {
      console.error('Error loading notification settings:', err);
      error = 'Failed to load settings';
    } finally {
      loading = false;
    }
  }
  
  async function requestPermission() {
    if (!pushSupported) {
      error = isIOS && !isPWA 
        ? 'On iOS, notifications require installing the app to your home screen first.'
        : 'Push notifications are not supported in this browser.';
      return;
    }
    
    try {
      saving = true;
      error = null;
      
      const permission = await Notification.requestPermission();
      pushPermission = permission;
      
      if (permission !== 'granted') {
        error = 'Notification permission denied. Please enable in your browser/device settings.';
        return;
      }
      
      const registration = await navigator.serviceWorker.ready;
      
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
      });
      
      await subscribeToPush(subscription.toJSON());
      
      settings.enabled = true;
      await saveNotificationSettings(settings);
      
      pushSubscribed = true;
      success = 'Notifications enabled!';
      setTimeout(() => success = null, 3000);
    } catch (err) {
      console.error('Error enabling notifications:', err);
      error = err.message || 'Failed to enable notifications';
    } finally {
      saving = false;
    }
  }
  
  async function disableNotifications() {
    try {
      saving = true;
      error = null;
      
      if (pushSupported) {
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription();
        if (subscription) {
          await subscription.unsubscribe();
          await unsubscribeFromPush(subscription.endpoint);
        }
      }
      
      settings.enabled = false;
      await saveNotificationSettings(settings);
      
      pushSubscribed = false;
      success = 'Notifications disabled';
      setTimeout(() => success = null, 3000);
    } catch (err) {
      console.error('Error disabling notifications:', err);
      error = err.message || 'Failed to disable notifications';
    } finally {
      saving = false;
    }
  }
  
  async function handleSettingsChange() {
    try {
      saving = true;
      error = null;
      await saveNotificationSettings(settings);
    } catch (err) {
      console.error('Error saving settings:', err);
      error = 'Failed to save settings';
    } finally {
      saving = false;
    }
  }
  
  async function handleTimezoneChange() {
    try {
      saving = true;
      await setTimezone(timezone);
      success = 'Timezone updated';
      setTimeout(() => success = null, 2000);
    } catch (err) {
      error = 'Failed to update timezone';
    } finally {
      saving = false;
    }
  }
  
  async function sendTestNotification() {
    try {
      testing = true;
      error = null;
      await testNotification();
      success = 'Test notification sent!';
      setTimeout(() => success = null, 3000);
    } catch (err) {
      error = err.message || 'Failed to send test notification';
    } finally {
      testing = false;
    }
  }
  
  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - base64String.length % 4) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) {
      outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
  }
  
  onMount(() => {
    loadData();
  });
</script>

<div class="notification-settings">
  <h3>Notifications</h3>
  
  {#if loading}
    <div class="loading">Loading...</div>
  {:else}
    {#if error}
      <div class="error-message">{error}</div>
    {/if}
    
    {#if success}
      <div class="success-message">{success}</div>
    {/if}
    
    {#if !vapidConfigured}
      <div class="warning-message">
        Push delivery is not configured on the server yet (VAPID keys). You can still set timezone, reminders, and quiet hours. A reminder set for exactly when quiet hours end, such as 7:00 AM, is allowed to fire.
      </div>
    {/if}
      {#if isIOS && !isPWA}
        <div class="ios-notice">
          <strong>iOS Users:</strong> To receive notifications, you need to install this app to your home screen first:
          <ol>
            <li>Tap the Share button <span class="ios-icon">⬆️</span></li>
            <li>Scroll down and tap "Add to Home Screen"</li>
            <li>Open the app from your home screen</li>
            <li>Come back here to enable notifications</li>
          </ol>
        </div>
      {/if}
      
      <div class="permission-section">
        {#if !settings.enabled || pushPermission !== 'granted' || !pushSubscribed}
          <button 
            type="button" 
            class="enable-btn"
            on:click={requestPermission}
            disabled={saving || !vapidConfigured || (isIOS && !isPWA)}
          >
            {saving ? 'Enabling...' : '🔔 Enable Notifications'}
          </button>
        {:else}
          <div class="enabled-row">
            <span class="enabled-badge">✓ Notifications Enabled</span>
            <button 
              type="button" 
              class="disable-btn"
              on:click={disableNotifications}
              disabled={saving}
            >
              Disable
            </button>
            <button 
              type="button" 
              class="test-btn"
              on:click={sendTestNotification}
              disabled={testing}
            >
              {testing ? 'Sending...' : 'Test'}
            </button>
          </div>
        {/if}
      </div>
      
        <div class="settings-section">
          <h4>Timezone</h4>
          <select bind:value={timezone} on:change={handleTimezoneChange}>
            {#each timezones as tz}
              <option value={tz}>{tz.replace('_', ' ')}</option>
            {/each}
          </select>
        </div>
        
        <div class="settings-section">
          <h4>Morning Routine Reminder</h4>
          <div class="setting-row">
            <label class="toggle-label">
              <input 
                type="checkbox" 
                bind:checked={settings.morning_routine_enabled}
                on:change={handleSettingsChange}
              />
              <span>Enable morning reminder (sun + meditation)</span>
            </label>
          </div>
          
          {#if settings.morning_routine_enabled}
            <div class="setting-row">
              <label>
                Time:
                <input 
                  type="time" 
                  bind:value={settings.morning_routine_time}
                  on:change={handleSettingsChange}
                />
              </label>
            </div>
            
            <div class="setting-row">
              <label>Days:</label>
              <div class="day-buttons">
                {#each days as day}
                  <button
                    type="button"
                    class="day-btn"
                    class:selected={selectedDays.includes(day.value)}
                    on:click={() => toggleDay(day.value)}
                  >
                    {day.label}
                  </button>
                {/each}
              </div>
            </div>
          {/if}
        </div>
        
        <div class="settings-section">
          <h4>Other Reminders</h4>
          
          <div class="reminder-row">
            <label class="toggle-label">
              <input 
                type="checkbox" 
                bind:checked={settings.workout_reminder_enabled}
                on:change={handleSettingsChange}
              />
              <span>Workout reminder</span>
            </label>
            {#if settings.workout_reminder_enabled}
              <input 
                type="time" 
                bind:value={settings.workout_reminder_time}
                on:change={handleSettingsChange}
              />
            {/if}
          </div>
          
          <div class="reminder-row">
            <label class="toggle-label">
              <input 
                type="checkbox" 
                bind:checked={settings.protein_reminder_enabled}
                on:change={handleSettingsChange}
              />
              <span>Protein check reminder</span>
            </label>
            {#if settings.protein_reminder_enabled}
              <input 
                type="time" 
                bind:value={settings.protein_reminder_time}
                on:change={handleSettingsChange}
              />
            {/if}
          </div>
          
          <div class="reminder-row">
            <label class="toggle-label">
              <input 
                type="checkbox" 
                bind:checked={settings.skate_reminder_enabled}
                on:change={handleSettingsChange}
              />
              <span>Skate training reminder</span>
            </label>
            {#if settings.skate_reminder_enabled}
              <input 
                type="time" 
                bind:value={settings.skate_reminder_time}
                on:change={handleSettingsChange}
              />
            {/if}
          </div>
        </div>
        
        <div class="settings-section">
          <h4>Quiet Hours</h4>
          <div class="quiet-hours">
            <label>
              From:
              <input 
                type="time" 
                bind:value={settings.quiet_hours_start}
                on:change={handleSettingsChange}
              />
            </label>
            <label>
              To:
              <input 
                type="time" 
                bind:value={settings.quiet_hours_end}
                on:change={handleSettingsChange}
              />
            </label>
          </div>
        </div>
  {/if}
</div>

<style>
  .notification-settings {
    padding: var(--spacing-md);
  }
  
  h3 {
    margin: 0 0 var(--spacing-md);
    font-size: 1.125rem;
    font-weight: 600;
  }
  
  h4 {
    margin: 0 0 var(--spacing-sm);
    font-size: 0.875rem;
    font-weight: 600;
    color: var(--text-secondary);
  }
  
  .loading {
    text-align: center;
    color: var(--text-muted);
    padding: var(--spacing-lg);
  }
  
  .error-message {
    background: #ef444420;
    border: 1px solid #ef4444;
    color: #ef4444;
    padding: var(--spacing-sm);
    border-radius: var(--border-radius-sm);
    margin-bottom: var(--spacing-md);
    font-size: 0.875rem;
  }
  
  .success-message {
    background: #10b98120;
    border: 1px solid #10b981;
    color: #10b981;
    padding: var(--spacing-sm);
    border-radius: var(--border-radius-sm);
    margin-bottom: var(--spacing-md);
    font-size: 0.875rem;
  }
  
  .warning-message {
    background: #f59e0b20;
    border: 1px solid #f59e0b;
    color: #f59e0b;
    padding: var(--spacing-sm);
    border-radius: var(--border-radius-sm);
    margin-bottom: var(--spacing-md);
    font-size: 0.875rem;
  }
  
  .ios-notice {
    background: var(--surface-elevated);
    border: 1px solid var(--border);
    padding: var(--spacing-md);
    border-radius: var(--border-radius);
    margin-bottom: var(--spacing-md);
    font-size: 0.875rem;
    color: var(--text-secondary);
  }
  
  .ios-notice ol {
    margin: var(--spacing-sm) 0 0;
    padding-left: 1.25rem;
  }
  
  .ios-notice li {
    margin: var(--spacing-xs) 0;
  }
  
  .ios-icon {
    font-size: 1rem;
  }
  
  .permission-section {
    margin-bottom: var(--spacing-lg);
  }
  
  .enable-btn {
    width: 100%;
    padding: var(--spacing-md);
    background: var(--primary-color);
    color: white;
    border: none;
    border-radius: var(--border-radius);
    font-size: 1rem;
    font-weight: 600;
    cursor: pointer;
    transition: background 0.2s;
  }
  
  .enable-btn:hover:not(:disabled) {
    background: var(--primary-hover);
  }
  
  .enable-btn:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
  
  .enabled-row {
    display: flex;
    align-items: center;
    gap: var(--spacing-sm);
    flex-wrap: wrap;
  }
  
  .enabled-badge {
    font-weight: 600;
    color: #10b981;
    flex: 1;
  }
  
  .disable-btn, .test-btn {
    padding: var(--spacing-xs) var(--spacing-sm);
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--text-secondary);
    border-radius: var(--border-radius-sm);
    font-size: 0.875rem;
    cursor: pointer;
  }
  
  .disable-btn:hover {
    border-color: #ef4444;
    color: #ef4444;
  }
  
  .test-btn:hover {
    border-color: var(--primary-color);
    color: var(--primary-color);
  }
  
  .settings-section {
    margin-bottom: var(--spacing-lg);
    padding-bottom: var(--spacing-lg);
    border-bottom: 1px solid var(--border);
  }
  
  .settings-section:last-child {
    border-bottom: none;
    margin-bottom: 0;
    padding-bottom: 0;
  }
  
  .setting-row {
    margin-bottom: var(--spacing-sm);
  }
  
  .toggle-label {
    display: flex;
    align-items: center;
    gap: var(--spacing-sm);
    cursor: pointer;
    font-size: 0.875rem;
  }
  
  .toggle-label input[type="checkbox"] {
    width: 18px;
    height: 18px;
    cursor: pointer;
  }
  
  input[type="time"] {
    padding: var(--spacing-xs) var(--spacing-sm);
    border: 1px solid var(--border);
    border-radius: var(--border-radius-sm);
    background: var(--surface);
    color: var(--text-primary);
    font-size: 0.875rem;
  }
  
  select {
    width: 100%;
    padding: var(--spacing-sm);
    border: 1px solid var(--border);
    border-radius: var(--border-radius-sm);
    background: var(--surface);
    color: var(--text-primary);
    font-size: 0.875rem;
  }
  
  .day-buttons {
    display: flex;
    gap: 4px;
    flex-wrap: wrap;
    margin-top: var(--spacing-xs);
  }
  
  .day-btn {
    padding: 4px 8px;
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--text-muted);
    border-radius: var(--border-radius-sm);
    font-size: 0.75rem;
    cursor: pointer;
  }
  
  .day-btn.selected {
    border-color: var(--primary-color);
    background: var(--primary-color);
    color: white;
  }
  
  .reminder-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--spacing-sm);
    margin-bottom: var(--spacing-sm);
    flex-wrap: wrap;
  }
  
  .quiet-hours {
    display: flex;
    gap: var(--spacing-md);
    flex-wrap: wrap;
  }
  
  .quiet-hours label {
    display: flex;
    align-items: center;
    gap: var(--spacing-xs);
    font-size: 0.875rem;
  }
</style>
