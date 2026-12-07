import { Variable } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { Button } from '@/components/ui';
import { openEnvVariables } from '@/services/cmds';

/**
 * Header entry point for the Windows environment variables dialog.
 * Only rendered on Windows; the Rust command itself is a no-op elsewhere.
 */
export function EnvVarsButton() {
  const { t } = useTranslation();

  const handleOpen = async () => {
    try {
      await openEnvVariables();
    } catch (error) {
      toast.error(t('Env-Vars-Failed'), {
        description: String(error),
      });
    }
  };

  return (
    <Button
      size='sm'
      variant='ghost'
      className='w-9'
      title={t('Env-Vars')}
      aria-label={t('Env-Vars')}
      onClick={() => void handleOpen()}
    >
      <Variable />
    </Button>
  );
}
