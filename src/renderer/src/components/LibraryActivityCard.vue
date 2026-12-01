<script setup lang="ts">
import type { LibraryOperation } from '../../../shared/contracts'
import LibraryOperationRow from './LibraryOperationRow.vue'

const RECENT_OPERATIONS = 6

defineProps<{ operations: LibraryOperation[] }>()
</script>

<template>
  <section
    v-if="operations.length"
    class="card operation-history-card"
    aria-label="Library operation history"
    aria-live="polite"
  >
    <div class="section-heading">
      <div>
        <p class="step-label">MERGES AND CONVERSIONS</p>
        <h3>Library activity</h3>
      </div>
      <span>{{ operations.filter((operation) => operation.status === 'running').length }} active</span>
    </div>
    <LibraryOperationRow
      v-for="operation in operations.slice(0, RECENT_OPERATIONS)"
      :key="operation.id"
      :operation="operation"
      :show-progress="true"
    />
    <details v-if="operations.length > RECENT_OPERATIONS" class="operation-history-older">
      <summary>Show {{ operations.length - RECENT_OPERATIONS }} older operations</summary>
      <LibraryOperationRow
        v-for="operation in operations.slice(RECENT_OPERATIONS)"
        :key="operation.id"
        :operation="operation"
        :show-progress="false"
      />
    </details>
  </section>
</template>
