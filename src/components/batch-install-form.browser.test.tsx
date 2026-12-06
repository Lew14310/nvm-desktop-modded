import { takeScreenshot } from '@/test/screenshot';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';
import { expect, test } from 'vitest';
import '@/services/i18n';
import { BatchInstallForm } from '@/components/batch-install-form';
import { Dialog, DialogContent } from '@/components/ui';
import { preferredArchitecture } from '@/lib/install-tasks';

const release = (version: string, files: string[]): Nvmd.Version =>
  ({
    version,
    files,
    date: '2026-01-01',
    lts: false,
    npm: '10.0.0',
    v8: '12.0.0',
  }) as Nvmd.Version;

test.skipIf(preferredArchitecture !== 'arm64')(
  'unsupported preferred architecture requires an explicit choice and fits a short window',
  async () => {
    await page.viewport(800, 600);
    const screen = await render(
      <Dialog open>
        <DialogContent>
          <BatchInstallForm
            versions={[
              release('v16.0.0', ['osx-x64-tar', 'linux-x64', 'win-x64-zip']),
            ]}
            onDone={() => {}}
            onStart={async () => {}}
            onBack={() => {}}
          />
        </DialogContent>
      </Dialog>,
    );
    await expect
      .element(screen.getByRole('button', { name: 'Install selected (1)' }))
      .toBeDisabled();
    await expect
      .element(screen.getByText(/is unavailable for this release/))
      .toBeVisible();
    await screen
      .getByRole('combobox', { name: 'Architecture v16.0.0' })
      .click();
    await screen.getByRole('option', { name: 'x64' }).click();
    await expect
      .element(screen.getByRole('button', { name: 'Install selected (1)' }))
      .toBeEnabled();
    await expect
      .element(screen.getByRole('option', { name: 'x64' }))
      .not.toBeInTheDocument();
    await takeScreenshot('nvmd-batch-small');
  },
);
