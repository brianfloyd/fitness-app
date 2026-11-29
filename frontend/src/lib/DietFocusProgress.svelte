<script>
  import { onMount } from 'svelte';
  import { getDietFocusProgress, getDietFocusSuggestions, getDietFocusSettings } from './api.js';
  
  export let date = null;
  export let foodMacros = { fat: 0 };
  
  let loading = true;
  let settings = {
    enabled: true,
    testosterone_support: true,
    nitric_oxide_support: true,
    fat_target_min: 60,
    fat_target_max: 75,
  };
  let progress = {
    zinc_sources: 0,
    vitamin_d_sources: 0,
    magnesium_sources: 0,
    healthy_fats: 0,
    nitrate_vegetables: 0,
    citrulline_sources: 0,
    garlic_berries: 0,
    total_fat_grams: 0,
  };
  let suggestions = [];
  let expanded = false;
  
  const focusGroups = [
    { key: 'zinc_sources', label: 'Zinc', emoji: '🥩', desc: 'beef, chicken, eggs, pumpkin seeds' },
    { key: 'vitamin_d_sources', label: 'Vit D', emoji: '🐟', desc: 'salmon, sardines, eggs' },
    { key: 'magnesium_sources', label: 'Mag', emoji: '🥜', desc: 'pumpkin seeds, almonds, spinach, dark chocolate' },
    { key: 'healthy_fats', label: 'Fats', emoji: '🥑', desc: 'olive oil, avocado, salmon' },
    { key: 'nitrate_vegetables', label: 'NO Veg', emoji: '🥬', desc: 'arugula, spinach, beets, celery' },
    { key: 'citrulline_sources', label: 'Citrul', emoji: '🍉', desc: 'watermelon' },
    { key: 'garlic_berries', label: 'Garlic/Berry', emoji: '🧄', desc: 'garlic, blueberries, strawberries' },
  ];
  
  async function loadData() {
    try {
      loading = true;
      const [settingsData, progressData, suggestionsData] = await Promise.all([
        getDietFocusSettings(),
        getDietFocusProgress(date),
        getDietFocusSuggestions(date),
      ]);
      settings = settingsData;
      progress = progressData;
      suggestions = suggestionsData.suggestions || [];
    } catch (err) {
      console.error('Error loading diet focus:', err);
    } finally {
      loading = false;
    }
  }
  
  $: if (date !== null) {
    loadData();
  }
  
  $: fatGrams = foodMacros?.fat || progress.total_fat_grams || 0;
  $: fatStatus = (() => {
    if (fatGrams >= settings.fat_target_min && fatGrams <= settings.fat_target_max) return 'on-target';
    if (fatGrams >= settings.fat_target_min * 0.8 && fatGrams <= settings.fat_target_max * 1.1) return 'close';
    if (fatGrams < settings.fat_target_min * 0.8) return 'low';
    return 'high';
  })();
  
  $: completedGroups = focusGroups.filter(g => progress[g.key] > 0).length;
  $: totalGroups = focusGroups.length;
  
  onMount(() => {
    loadData();
  });
</script>

{#if settings.enabled && !loading}
  <div class="diet-focus-progress">
    <button 
      type="button" 
      class="diet-focus-header" 
      on:click={() => expanded = !expanded}
      aria-expanded={expanded}
    >
      <div class="header-left">
        <span class="focus-icon">🎯</span>
        <span class="focus-title">Diet Focus</span>
        <span class="focus-count">{completedGroups}/{totalGroups}</span>
      </div>
      <div class="header-right">
        <span class="fat-badge" class:on-target={fatStatus === 'on-target'} class:close={fatStatus === 'close'} class:low={fatStatus === 'low'} class:high={fatStatus === 'high'}>
          Fat: {fatGrams.toFixed(0)}g
        </span>
        <svg 
          class="expand-icon" 
          class:expanded 
          width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
        >
          <polyline points="6 9 12 15 18 9"></polyline>
        </svg>
      </div>
    </button>
    
    {#if expanded}
      <div class="focus-content">
        <div class="focus-groups">
          {#each focusGroups as group}
            <div class="focus-group" class:hit={progress[group.key] > 0} title={group.desc}>
              <span class="group-emoji">{group.emoji}</span>
              <span class="group-label">{group.label}</span>
              {#if progress[group.key] > 0}
                <span class="group-check">✓</span>
              {/if}
            </div>
          {/each}
        </div>
        
        {#if suggestions.length > 0}
          <div class="suggestions">
            <div class="suggestions-header">Suggestions:</div>
            {#each suggestions.slice(0, 3) as suggestion}
              <div class="suggestion">{typeof suggestion === 'string' ? suggestion : suggestion.message}</div>
            {/each}
          </div>
        {/if}
        
        <div class="focus-note">
          Foods with these nutrients support testosterone and nitric oxide levels.
        </div>
      </div>
    {/if}
  </div>
{/if}

<style>
  .diet-focus-progress {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--border-radius);
    margin-top: var(--spacing-sm);
    overflow: hidden;
  }
  
  .diet-focus-header {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: var(--spacing-sm);
    background: transparent;
    border: none;
    cursor: pointer;
    color: var(--text-primary);
    font: inherit;
    text-align: left;
  }
  
  .diet-focus-header:hover {
    background: var(--surface-elevated);
  }
  
  .header-left {
    display: flex;
    align-items: center;
    gap: var(--spacing-xs);
  }
  
  .focus-icon {
    font-size: 1rem;
  }
  
  .focus-title {
    font-size: 0.875rem;
    font-weight: 600;
  }
  
  .focus-count {
    font-size: 0.75rem;
    color: var(--text-muted);
    padding: 2px 6px;
    background: var(--surface-elevated);
    border-radius: 10px;
  }
  
  .header-right {
    display: flex;
    align-items: center;
    gap: var(--spacing-sm);
  }
  
  .fat-badge {
    font-size: 0.75rem;
    font-weight: 600;
    padding: 2px 8px;
    border-radius: 10px;
    background: var(--surface-elevated);
    color: var(--text-secondary);
  }
  
  .fat-badge.on-target {
    background: #10b98120;
    color: #10b981;
  }
  
  .fat-badge.close {
    background: #f59e0b20;
    color: #f59e0b;
  }
  
  .fat-badge.low {
    background: #3b82f620;
    color: #3b82f6;
  }
  
  .fat-badge.high {
    background: #ef444420;
    color: #ef4444;
  }
  
  .expand-icon {
    color: var(--text-muted);
    transition: transform 0.2s;
  }
  
  .expand-icon.expanded {
    transform: rotate(180deg);
  }
  
  .focus-content {
    padding: var(--spacing-sm);
    padding-top: 0;
  }
  
  .focus-groups {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  
  .focus-group {
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 4px 8px;
    background: var(--surface-elevated);
    border: 1px solid var(--border);
    border-radius: var(--border-radius-sm);
    font-size: 0.7rem;
    color: var(--text-muted);
    cursor: help;
  }
  
  .focus-group.hit {
    border-color: #10b981;
    background: #10b98110;
    color: #10b981;
  }
  
  .group-emoji {
    font-size: 0.875rem;
  }
  
  .group-label {
    font-weight: 600;
  }
  
  .group-check {
    color: #10b981;
    font-weight: bold;
  }
  
  .suggestions {
    margin-top: var(--spacing-sm);
    padding-top: var(--spacing-sm);
    border-top: 1px solid var(--border);
  }
  
  .suggestions-header {
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--text-secondary);
    margin-bottom: 4px;
  }
  
  .suggestion {
    font-size: 0.75rem;
    color: var(--text-muted);
    padding: 2px 0;
  }
  
  .focus-note {
    margin-top: var(--spacing-sm);
    font-size: 0.65rem;
    color: var(--text-muted);
    font-style: italic;
  }
</style>
