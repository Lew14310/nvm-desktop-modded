import { check } from '@tauri-apps/plugin-updater';
import i18n from 'i18next';
import { toast } from 'sonner';

let checked = false;

/**
 * Silent startup probe. Dev builds skip it: the updater plugin refuses to
 * install anything in a `tauri dev` process, so a failed check there is noise.
 */
export async function checkForUpdatesInBackground() {
  if (checked || import.meta.env.DEV) return;
  checked = true;
  try {
    const update = await check();
    if (!update) return;
    toast.info(i18n.t('Update-Available'), {
      id: 'update-available',
      description: `v${update.version} · ${i18n.t('Update-Section')}`,
      duration: 8000,
    });
  } catch {
    // Offline, or no release published yet — stay quiet on startup.
  }
}
