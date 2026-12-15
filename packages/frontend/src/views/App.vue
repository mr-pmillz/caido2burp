<script setup lang="ts">
import Button from "primevue/button";
import Card from "primevue/card";
import Checkbox from "primevue/checkbox";
import ProgressBar from "primevue/progressbar";
import Select from "primevue/select";
import { type Selection, selections } from "shared";
import { computed, onUnmounted, ref, shallowRef } from "vue";

import { download, exportProject, type Progress } from "@/export";
import { useSDK } from "@/plugins/sdk";

const sdk = useSDK();
const options = Object.entries(selections).map(([value, label]) => ({
  value,
  label,
}));
const selection = ref<Selection>("all");
const includeFindings = ref(true);
const controller = shallowRef<AbortController>();
const busy = computed(() => controller.value !== undefined);
const required = computed(() => selection.value === "findings");
const progress = ref<Progress>();
const message = ref("");
const failed = ref(false);

async function run() {
  if (busy.value) return;
  const task = new AbortController();
  controller.value = task;
  message.value = "";
  failed.value = false;
  progress.value = undefined;
  const chosen = selection.value;
  try {
    const result = await exportProject(
      sdk.backend,
      chosen,
      required.value || includeFindings.value,
      task.signal,
      (value) => {
        progress.value = value;
      },
    );
    download(result.file, chosen);
    const size =
      result.file.size < 1048576
        ? `${(result.file.size / 1024).toFixed(1)} KiB`
        : `${(result.file.size / 1048576).toFixed(2)} MiB`;
    message.value = `Exported ${result.written.toLocaleString()} ${result.written === 1 ? "request" : "requests"} · ${result.missing.toLocaleString()} without a response · ${size}`;
  } catch (error) {
    failed.value = !task.signal.aborted;
    message.value = task.signal.aborted
      ? "Export canceled."
      : error instanceof Error
        ? error.message
        : String(error);
  } finally {
    controller.value = undefined;
  }
}
onUnmounted(() => controller.value?.abort());
</script>

<template>
  <div
    class="h-full overflow-auto bg-surface-page p-6 text-body text-fg-default"
  >
    <div class="mx-auto flex max-w-2xl flex-col gap-4">
      <div>
        <h1 class="text-title font-bold text-fg-strong">
          Export to Burp Suite
        </h1>
        <p class="mt-1 text-fg-muted">
          Save traffic from the active project as Burp “Save items” XML.
        </p>
      </div>
      <Card>
        <template #content>
          <div class="flex flex-col gap-4">
            <div class="flex flex-col gap-2">
              <label for="caido2burp-source" class="font-medium"
                >Traffic to include</label
              >
              <Select
                v-model="selection"
                input-id="caido2burp-source"
                :options="options"
                option-label="label"
                option-value="value"
                :disabled="busy"
              />
              <p class="text-caption text-fg-muted">
                Includes each matching capture once, with raw messages,
                timestamps, colors and any linked Replay sessions. Current table
                filters do not apply.
              </p>
            </div>
            <div class="flex items-center gap-2">
              <Checkbox
                input-id="caido2burp-findings"
                binary
                :model-value="required || includeFindings"
                :disabled="busy || required"
                @update:model-value="includeFindings = $event"
              />
              <label for="caido2burp-findings"
                >Include finding titles and descriptions in comments</label
              >
            </div>
            <div
              class="flex items-start gap-2 rounded bg-surface-warn p-3 text-fg-warn"
            >
              <i class="fas fa-lock mt-1" aria-hidden="true" />
              <span
                >The XML may contain cookies, credentials and private response
                data. Base64 provides no encryption.</span
              >
            </div>
            <div class="flex items-center gap-2">
              <Button
                label="Export XML"
                icon="fas fa-download"
                :loading="busy"
                :disabled="busy"
                @click="run"
              />
              <Button
                v-if="busy"
                label="Cancel"
                severity="contrast"
                outlined
                @click="controller?.abort()"
              />
            </div>
            <div v-if="busy" class="flex flex-col gap-2" role="status">
              <template v-if="progress && progress.total">
                <ProgressBar
                  :value="Math.floor((progress.checked * 100) / progress.total)"
                  :show-value="false"
                />
                <span
                  >Checked {{ progress.checked.toLocaleString() }} of
                  {{ progress.total.toLocaleString() }} requests ·
                  {{ progress.written.toLocaleString() }} selected</span
                >
              </template>
              <span v-else
                >Reading sitemap, Replay sessions and linked metadata…</span
              >
            </div>
            <p
              v-if="message"
              role="status"
              :class="failed ? 'text-fg-danger' : 'text-fg-default'"
            >
              {{ message }}
            </p>
          </div>
        </template>
      </Card>
      <div class="flex flex-col gap-1 text-fg-muted">
        <h2 class="font-medium text-fg-strong">
          Opening the file in Burp Desktop
        </h2>
        <p>
          Load the companion importer under Extensions → Installed. In the Caido
          import tab, choose the XML to add saved items to Target → Site map or
          Organizer. Native Proxy and Repeater histories stay unchanged.
        </p>
      </div>
    </div>
  </div>
</template>
