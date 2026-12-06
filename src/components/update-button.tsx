import { Download } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  Button,
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui';
import { UpdatePanel } from '@/components/update-panel';

/**
 * Header entry point for the updater. The settings drawer also carries the
 * panel, but this keeps "is there a new version?" one click away.
 */
export function UpdateButton() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button
            size='sm'
            variant='ghost'
            className='w-9'
            title={t('Update-Section')}
            aria-label={t('Update-Section')}
          >
            <Download />
          </Button>
        }
      />
      <DialogContent className='gap-0 p-0 sm:max-w-md'>
        <DialogTitle className='sr-only'>{t('Update-Section')}</DialogTitle>
        <div className='p-4'>
          <UpdatePanel />
        </div>
      </DialogContent>
    </Dialog>
  );
}
