<script setup lang="ts">
import Button from 'primevue/button'
import Message from 'primevue/message'
import { ROWS_PER_PAGE, filterOptions, plural } from '../composables/downloadedCheckModel'
import { useDownloadedCheckActions } from '../composables/useDownloadedCheckActions'
import { useDownloadedCheckJobs } from '../composables/useDownloadedCheckJobs'
import { useDownloadedCheckResults } from '../composables/useDownloadedCheckResults'
import { useDownloadedCheckState } from '../composables/useDownloadedCheckState'
import ConfirmDialog from './ConfirmDialog.vue'
import DownloadedCheckRow from './DownloadedCheckRow.vue'

const {
  inputText,
  results,
  savedMatches,
  busy,
  error,
  notice,
  filter,
  grouped,
  rowLimits,
  persistSoon
} = useDownloadedCheckState()

const { refreshJobs, jobsByUrlKey, jobsByNameKey } = useDownloadedCheckJobs((message) => {
  error.value = message
})

const {
  filterElement,
  rows,
  notFoundRows,
  foundCount,
  filteredRows,
  groups,
  filterSummary,
  enteredUrlCount,
  countFor,
  visibleRows,
  showMore,
  selectFilter
} = useDownloadedCheckResults({
  inputText,
  results,
  savedMatches,
  filter,
  rowLimits,
  jobsByUrlKey,
  jobsByNameKey
})

const {
  confirmForget,
  checkUrls,
  recheckResults,
  copyNotFound,
  copyOne,
  sendNotFoundToDiscovery,
  removeResult,
  clearResults,
  forgetSavedMatches
} = useDownloadedCheckActions({
  inputText,
  results,
  savedMatches,
  busy,
  error,
  notice,
  rowLimits,
  persistSoon,
  refreshJobs,
  rows,
  notFoundRows
})
</script>

<template>
  <section class="intro">
    <p class="eyebrow">LIBRARY AND QUEUE LOOKUP</p>
    <h2>Downloaded Novel Check</h2>
    <p>
      Paste novel URLs to find out whether you already have them. Each URL is checked against your library index
      (by source URL first, then by the novel name in the URL) and against your current queue jobs, except cancelled ones.
      The check does not contact the novel website or run chapter discovery.
    </p>
  </section>

  <section class="card queue-intake" aria-labelledby="downloaded-check-add-heading">
    <div class="section-heading">
      <div>
        <p class="step-label">CHECK NOVELS</p>
        <h3 id="downloaded-check-add-heading">Add novel URLs</h3>
      </div>
      <span class="count-pill">{{ results.length.toLocaleString() }} in the results</span>
    </div>
    <label class="field-label" for="downloaded-check-urls">Novel URLs</label>
    <textarea
      id="downloaded-check-urls"
      v-model="inputText"
      class="queue-url-input"
      rows="4"
      placeholder="https://example.com/novel-one&#10;https://example.com/novel-two"
      :disabled="busy"
      @keydown.ctrl.enter="checkUrls"
    />
    <p class="help-text">
      Enter one URL per line. Press Ctrl+Enter to check. Results and matches are saved on this computer, so you can continue later.
    </p>
    <div class="queue-add-row">
      <span class="help-text">{{ plural(enteredUrlCount, 'URL') }} entered</span>
      <Button
        icon="pi pi-search"
        title="Check URLs"
        aria-label="Check URLs"
        :loading="busy"
        :disabled="busy || enteredUrlCount === 0"
        @click="checkUrls"
      />
    </div>
    <Message v-if="error" :key="error" severity="error" closable class="feedback" @close="error = ''">{{ error }}</Message>
    <Message v-if="notice" :key="notice" severity="success" closable class="feedback" @close="notice = ''">{{ notice }}</Message>
  </section>

  <section v-if="rows.length > 0" class="card discovery-queue" aria-labelledby="downloaded-check-results-heading">
    <div class="section-heading">
      <div>
        <p class="step-label">RESULTS</p>
        <h3 id="downloaded-check-results-heading">
          {{ foundCount.toLocaleString() }} found · {{ notFoundRows.length.toLocaleString() }} not found
        </h3>
      </div>
      <div class="queue-header-actions">
        <Button
          icon="pi pi-copy"
          severity="secondary"
          text
          rounded
          size="small"
          title="Copy the not-found URLs"
          aria-label="Copy the not-found URLs"
          :disabled="busy || notFoundRows.length === 0"
          @click="copyNotFound"
        />
        <Button
          icon="pi pi-send"
          size="small"
          text
          rounded
          :title="`Send ${notFoundRows.length.toLocaleString()} not-found novels to discovery`"
          :aria-label="`Send ${notFoundRows.length.toLocaleString()} not-found novels to discovery`"
          :loading="busy"
          :disabled="busy || notFoundRows.length === 0"
          @click="sendNotFoundToDiscovery"
        />
        <Button
          icon="pi pi-refresh"
          severity="secondary"
          text
          rounded
          size="small"
          title="Recheck all results against the library and current jobs"
          aria-label="Recheck all results against the library and current jobs"
          :disabled="busy"
          @click="recheckResults"
        />
        <Button
          icon="pi pi-eraser"
          severity="secondary"
          text
          rounded
          size="small"
          title="Clear the results (saved matches are kept)"
          aria-label="Clear the results (saved matches are kept)"
          :disabled="busy"
          @click="clearResults"
        />
        <Button
          icon="pi pi-trash"
          severity="danger"
          text
          rounded
          size="small"
          title="Forget all saved matches"
          aria-label="Forget all saved matches"
          :disabled="busy"
          @click="confirmForget = true"
        />
      </div>
    </div>

    <div class="queue-list-controls">
      <details ref="filterElement" class="queue-status-filter">
        <summary>Show · {{ filterSummary }}</summary>
        <div class="queue-status-options" role="radiogroup" aria-label="Filter the results">
          <label v-for="option in filterOptions" :key="option.value" class="queue-status-option">
            <input
              type="radio"
              name="downloaded-check-filter"
              :checked="filter === option.value"
              @change="selectFilter(option.value)"
            />
            <span>{{ option.label }}</span>
            <small>{{ countFor(option.value).toLocaleString() }}</small>
          </label>
        </div>
      </details>
      <label class="queue-separate-job">
        <input v-model="grouped" type="checkbox" />
        <span>Group by status</span>
      </label>
      <span class="queue-visible-count">
        Showing {{ filteredRows.length.toLocaleString() }} of {{ rows.length.toLocaleString() }} results
      </span>
    </div>
    <p class="help-text">
      Found means the novel is in your library or in a current queue job. Not found means neither, and only those novels can be sent to discovery.
      Clearing the results keeps the saved matches, so checking the same URLs again is instant until your library changes. Use the bin button to forget the saved matches as well.
    </p>

    <p v-if="filteredRows.length === 0" class="empty-state">No results match this filter.</p>

    <template v-else-if="grouped">
      <details v-for="group in groups" :key="group.state" class="queue-status-section" open>
        <summary class="queue-status-group-heading">
          <span>{{ group.label }}</span>
          <small>{{ group.rows.length.toLocaleString() }}</small>
        </summary>
        <DownloadedCheckRow
          v-for="row in visibleRows(group.state, group.rows)"
          :key="row.key"
          :row="row"
          :busy="busy"
          @copy-url="copyOne"
          @remove="removeResult"
        />
        <Button
          v-if="visibleRows(group.state, group.rows).length < group.rows.length"
          icon="pi pi-chevron-down"
          :title="`Show ${Math.min(ROWS_PER_PAGE, group.rows.length - visibleRows(group.state, group.rows).length)} more results`"
          :aria-label="`Show ${Math.min(ROWS_PER_PAGE, group.rows.length - visibleRows(group.state, group.rows).length)} more results`"
          severity="secondary"
          text
          size="small"
          class="queue-show-more"
          @click="showMore(group.state, group.rows.length)"
        />
      </details>
    </template>

    <template v-else>
      <DownloadedCheckRow
        v-for="row in visibleRows('all', filteredRows)"
        :key="row.key"
        :row="row"
        :busy="busy"
        @copy-url="copyOne"
        @remove="removeResult"
      />
      <Button
        v-if="visibleRows('all', filteredRows).length < filteredRows.length"
        icon="pi pi-chevron-down"
        :title="`Show ${Math.min(ROWS_PER_PAGE, filteredRows.length - visibleRows('all', filteredRows).length)} more results`"
        :aria-label="`Show ${Math.min(ROWS_PER_PAGE, filteredRows.length - visibleRows('all', filteredRows).length)} more results`"
        severity="secondary"
        text
        size="small"
        class="queue-show-more"
        @click="showMore('all', filteredRows.length)"
      />
    </template>
  </section>

  <p v-else class="empty-state">No results yet. Paste some novel URLs above and choose Check URLs.</p>

  <ConfirmDialog
    :open="confirmForget"
    title="Forget all saved matches?"
    message="The results and all saved matches will be removed. Checking the same URLs again will look them up again. Your library and queue are not changed."
    confirm-label="Forget matches"
    @confirm="forgetSavedMatches"
    @cancel="confirmForget = false"
  />
</template>
