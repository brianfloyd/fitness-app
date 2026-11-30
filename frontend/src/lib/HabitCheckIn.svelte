<script>
  import { createEventDispatcher, onMount } from 'svelte';
  import { getHabits, saveHabits, getHabitStreak } from './api.js';
  
  const dispatch = createEventDispatcher();
  
  export let date = null;
  
  let loading = true;
  let saving = false;
  let habits = {
    sun_completed: false,
    meditation_completed: false,
    sun_completed_at: null,
    meditation_completed_at: null,
  };
  function placeholderWeek() {
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      days.push({
        date: dateStr,
        sun_completed: false,
        meditation_completed: false,
        both_completed: false,
      });
    }
    return days;
  }

  let streak = {
    current_streak: 0,
    last_7_days: placeholderWeek(),
  };
  let showWeekView = true;
  
  async function loadHabits() {
    try {
      loading = true;
      const [habitsData, streakData] = await Promise.all([
        getHabits(date),
        getHabitStreak(),
      ]);
      habits = habitsData;
      if (streakData?.last_7_days?.length) {
        streak = streakData;
      }
    } catch (err) {
      console.error('Error loading habits:', err);
    } finally {
      loading = false;
    }
  }
  
  async function toggleSun() {
    try {
      saving = true;
      habits = await saveHabits({
        date,
        sun_completed: !habits.sun_completed,
      });
      streak = await getHabitStreak();
      dispatch('change', habits);
    } catch (err) {
      console.error('Error saving sun habit:', err);
    } finally {
      saving = false;
    }
  }
  
  async function toggleMeditation() {
    try {
      saving = true;
      habits = await saveHabits({
        date,
        meditation_completed: !habits.meditation_completed,
      });
      streak = await getHabitStreak();
      dispatch('change', habits);
    } catch (err) {
      console.error('Error saving meditation habit:', err);
    } finally {
      saving = false;
    }
  }
  
  function formatTime(timestamp) {
    if (!timestamp) return '';
    const d = new Date(timestamp);
    return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  }
  
  function formatDayOfWeek(dateStr) {
    const d = new Date(dateStr + 'T12:00:00');
    return d.toLocaleDateString('en-US', { weekday: 'short' });
  }
  
  $: if (date !== null) {
    loadHabits();
  }
  
  onMount(() => {
    loadHabits();
  });
</script>

<div class="habit-check-in" id="morning-routine">
  <div class="habit-header">
    <h4 class="habit-title">
      <svg class="habit-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <circle cx="12" cy="12" r="5"></circle>
        <line x1="12" y1="1" x2="12" y2="3"></line>
        <line x1="12" y1="21" x2="12" y2="23"></line>
        <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line>
        <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line>
        <line x1="1" y1="12" x2="3" y2="12"></line>
        <line x1="21" y1="12" x2="23" y2="12"></line>
        <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line>
        <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line>
      </svg>
      Morning Routine
    </h4>
    {#if streak.current_streak > 0}
      <span class="streak-badge" title="Current streak">
        🔥 {streak.current_streak} day{streak.current_streak !== 1 ? 's' : ''}
      </span>
    {/if}
    <button 
      type="button" 
      class="week-toggle" 
      on:click={() => showWeekView = !showWeekView}
      title="Show week view"
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
        <line x1="16" y1="2" x2="16" y2="6"></line>
        <line x1="8" y1="2" x2="8" y2="6"></line>
        <line x1="3" y1="10" x2="21" y2="10"></line>
      </svg>
    </button>
  </div>
  
  {#if loading}
    <div class="loading">Loading...</div>
  {:else}
    <div class="habit-buttons">
      <button
        type="button"
        class="habit-btn sun-btn"
        class:completed={habits.sun_completed}
        disabled={saving}
        on:click={toggleSun}
      >
        <span class="habit-emoji">☀️</span>
        <span class="habit-label">30 min Sun</span>
        {#if habits.sun_completed && habits.sun_completed_at}
          <span class="habit-time">{formatTime(habits.sun_completed_at)}</span>
        {/if}
      </button>
      
      <button
        type="button"
        class="habit-btn meditation-btn"
        class:completed={habits.meditation_completed}
        disabled={saving}
        on:click={toggleMeditation}
      >
        <span class="habit-emoji">🧘</span>
        <span class="habit-label">Meditation</span>
        {#if habits.meditation_completed && habits.meditation_completed_at}
          <span class="habit-time">{formatTime(habits.meditation_completed_at)}</span>
        {/if}
      </button>
    </div>
    
    {#if showWeekView && streak.last_7_days.length > 0}
      <div class="week-view">
        {#each streak.last_7_days as day}
          <div class="day-pill" class:both={day.both_completed} class:partial={!day.both_completed && (day.sun_completed || day.meditation_completed)}>
            <span class="day-name">{formatDayOfWeek(day.date)}</span>
            <div class="day-icons">
              <span class="day-icon" class:done={day.sun_completed}>☀️</span>
              <span class="day-icon" class:done={day.meditation_completed}>🧘</span>
            </div>
          </div>
        {/each}
      </div>
    {/if}
  {/if}
</div>

<style>
  .habit-check-in {
    padding: var(--spacing-md);
    background: linear-gradient(135deg, rgba(245, 158, 11, 0.08) 0%, rgba(16, 185, 129, 0.08) 100%);
    border: 2px solid rgba(245, 158, 11, 0.3);
    border-radius: var(--border-radius);
    margin-bottom: var(--spacing-md);
  }
  
  .habit-header {
    display: flex;
    align-items: center;
    gap: var(--spacing-sm);
    margin-bottom: var(--spacing-sm);
  }
  
  .habit-title {
    display: flex;
    align-items: center;
    gap: var(--spacing-xs);
    margin: 0;
    font-size: 0.875rem;
    font-weight: 600;
    color: var(--text-primary);
    flex: 1;
  }
  
  .habit-icon {
    color: #f59e0b;
  }
  
  .streak-badge {
    font-size: 0.75rem;
    font-weight: 600;
    padding: 2px 8px;
    background: linear-gradient(135deg, #f59e0b20, #ef444420);
    border: 1px solid #f59e0b40;
    border-radius: 12px;
    color: #f59e0b;
  }
  
  .week-toggle {
    padding: 4px;
    background: transparent;
    border: 1px solid var(--border);
    border-radius: var(--border-radius-sm);
    color: var(--text-muted);
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  
  .week-toggle:hover {
    color: var(--primary-color);
    border-color: var(--primary-color);
  }
  
  .loading {
    text-align: center;
    color: var(--text-muted);
    font-size: 0.875rem;
    padding: var(--spacing-sm);
  }
  
  .habit-buttons {
    display: flex;
    gap: var(--spacing-sm);
  }
  
  .habit-btn {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    padding: var(--spacing-sm);
    background: var(--surface-elevated);
    border: 2px solid var(--border);
    border-radius: var(--border-radius);
    cursor: pointer;
    transition: all 0.2s;
  }
  
  .habit-btn:hover:not(:disabled) {
    border-color: var(--primary-color);
  }
  
  .habit-btn:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
  
  .habit-btn.completed {
    border-color: #10b981;
    background: #10b98115;
  }
  
  .habit-emoji {
    font-size: 1.5rem;
    line-height: 1;
  }
  
  .habit-label {
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--text-secondary);
  }
  
  .habit-btn.completed .habit-label {
    color: #10b981;
  }
  
  .habit-time {
    font-size: 0.65rem;
    color: var(--text-muted);
  }
  
  .week-view {
    display: flex;
    gap: 4px;
    margin-top: var(--spacing-sm);
    padding-top: var(--spacing-sm);
    border-top: 1px solid var(--border);
    overflow-x: auto;
  }
  
  .day-pill {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 4px 6px;
    background: var(--surface-elevated);
    border: 1px solid var(--border);
    border-radius: var(--border-radius-sm);
    min-width: 40px;
  }
  
  .day-pill.both {
    border-color: #10b981;
    background: #10b98115;
  }
  
  .day-pill.partial {
    border-color: #f59e0b;
    background: #f59e0b10;
  }
  
  .day-name {
    font-size: 0.6rem;
    font-weight: 600;
    color: var(--text-muted);
    text-transform: uppercase;
  }
  
  .day-icons {
    display: flex;
    gap: 2px;
    font-size: 0.75rem;
  }
  
  .day-icon {
    opacity: 0.3;
  }
  
  .day-icon.done {
    opacity: 1;
  }
</style>
