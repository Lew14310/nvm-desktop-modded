import { useAppContext } from '@/app-context';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { useOnboarding } from '@/hooks/use-onboarding';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  Copy,
  Terminal,
  X,
} from 'lucide-react';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { onboardingSteps, overviewModules, type OnboardingStep } from './steps';

/** 引导里的代码块：磨砂底 + 一键复制，不复用页面里的平涂版本。 */
function OnboardCode({ children }: { children: string }) {
  const { t } = useTranslation();
  const [copied, copy] = useCopyToClipboard();
  return (
    <div className='nvmd-onboard-code'>
      <code>{children}</code>
      <Button
        variant='ghost'
        size='icon-sm'
        className='nvmd-onboard-btn shrink-0'
        aria-label={t(copied === children ? 'Code-Copied' : 'Code-Copy')}
        title={t(copied === children ? 'Code-Copied' : 'Code-Copy')}
        onClick={() => copy(children)}
      >
        {copied === children ? (
          <Check className='size-3.5' />
        ) : (
          <Copy className='size-3.5' />
        )}
      </Button>
    </div>
  );
}

function StepDetails({
  step,
  onOpen,
}: {
  step: OnboardingStep;
  onOpen: (path: string) => void;
}) {
  const { t } = useTranslation();
  const { settings } = useAppContext();
  const stepPath = step.path;

  // 只有 .nvmdrc 那条要带文件名插值，其它直接取文案。
  const text = (label: string) =>
    label === 'Guide-Resolution'
      ? t(label, { file: settings.node_version_file || '.nvmdrc' })
      : t(label);

  return (
    <div className='space-y-2.5' data-onboard='details'>
      {step.id === 'welcome' && (
        <>
          <p className='text-[0.625rem] font-medium tracking-[0.14em] text-muted-foreground uppercase'>
            {t('Onboarding-Overview')}
          </p>
          <div className='nvmd-onboard-overview'>
            {overviewModules.map(({ icon: Icon, label, literal }) => (
              <div key={label} className='nvmd-onboard-mod'>
                <Icon className='size-3.5 shrink-0' strokeWidth={1.7} />
                <span className='truncate'>{literal ? label : t(label)}</span>
              </div>
            ))}
          </div>
        </>
      )}

      {step.points?.map(({ icon: Icon, label }) => (
        <div
          key={label}
          className='nvmd-onboard-card flex items-start gap-2.5 p-3'
        >
          <span className='nvmd-onboard-chip mt-px'>
            <Icon className='size-3.5' strokeWidth={1.7} />
          </span>
          <p className='min-w-0 text-xs leading-relaxed text-foreground/85'>
            {text(label)}
          </p>
        </div>
      ))}

      {step.codes?.map((code) => (
        <OnboardCode key={code}>{code}</OnboardCode>
      ))}

      {step.note && (
        <p className='text-[0.6875rem] leading-relaxed text-muted-foreground'>
          {t(step.note)}
        </p>
      )}

      {step.link && (
        <a
          href='https://github.com/1111mp/nvm-desktop/issues'
          target='_blank'
          rel='noreferrer'
          className='nvmd-onboard-link'
        >
          {t(step.link)}
          <ArrowUpRight className='size-3' />
        </a>
      )}

      {stepPath && (
        <button
          type='button'
          className='nvmd-onboard-open'
          onClick={() => onOpen(stepPath)}
        >
          {t('Onboarding-Open')}
          <ArrowUpRight className='size-3' />
        </button>
      )}
    </div>
  );
}

export default function Onboarding() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { open, step, dismiss, goTo } = useOnboarding(onboardingSteps.length);
  const current = onboardingSteps[step];
  const Icon = current.icon;
  const total = onboardingSteps.length;
  const last = step === total - 1;

  // 左右方向键切步；Esc 交给 Dialog 自己关。
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft' && step > 0) {
        event.preventDefault();
        goTo(step - 1);
      } else if (event.key === 'ArrowRight' && step < total - 1) {
        event.preventDefault();
        goTo(step + 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, step, total, goTo]);

  const openPage = (path: string) => {
    dismiss();
    navigate(path);
  };

  return (
    <Dialog
      disablePointerDismissal
      open={open}
      onOpenChange={(next) => {
        if (!next) dismiss();
      }}
    >
      <DialogContent
        showCloseButton={false}
        overlayClassName='nvmd-onboard-overlay'
        className='nvmd-onboard-shell flex max-h-[calc(100dvh-2rem)] max-w-[calc(100dvw-2rem)]! w-[clamp(28rem,calc(24rem+20vw),52rem)] flex-col gap-0 overflow-hidden rounded-2xl p-0'
      >
        <header className='nvmd-onboard-bar nvmd-onboard-header flex shrink-0 items-center justify-between gap-4 px-5 py-3.5 sm:px-6'>
          <span className='flex items-center gap-2.5 text-xs font-medium'>
            <span className='nvmd-onboard-logo'>
              <Terminal className='size-3.5' />
            </span>
            NVM Desktop
            <span className='text-muted-foreground'>/ {t('Tour')}</span>
          </span>
          <span className='flex items-center gap-3'>
            <span className='hidden text-[0.6875rem] tabular-nums text-muted-foreground sm:inline'>
              {String(step + 1).padStart(2, '0')} /{' '}
              {String(total).padStart(2, '0')}
            </span>
            <Button
              variant='ghost'
              size='icon-sm'
              className='nvmd-onboard-btn'
              aria-label={t('Close')}
              onClick={dismiss}
            >
              <X className='size-3.5' />
            </Button>
          </span>
        </header>

        {/* 只有中间这段滚动：窗口拉矮时 header / footer 始终贴住上下边，
            不会再出现内容把「继续」按钮顶出视口的情况。 */}
        <div className='min-h-0 flex-1 overflow-y-auto overscroll-contain'>
          <div
            key={step}
            className='grid gap-6 p-5 sm:grid-cols-[0.8fr_1.2fr] sm:p-6'
          >
            <div
              aria-hidden='true'
              className='nvmd-onboard-art relative flex min-h-36 flex-col items-center justify-center gap-5 overflow-hidden rounded-xl p-6 sm:min-h-72'
            >
              <span className='nvmd-onboard-art-icon'>
                <Icon className='size-9' strokeWidth={1.4} />
              </span>
              <span className='nvmd-onboard-count'>
                {String(step + 1).padStart(2, '0')} /{' '}
                {String(total).padStart(2, '0')}
              </span>
            </div>

            <div className='flex min-w-0 flex-col justify-center gap-5'>
              <div
                className='space-y-2.5'
                aria-live='polite'
                aria-atomic='true'
                data-onboard='title'
              >
                <DialogTitle className='text-xl leading-tight font-semibold tracking-tight sm:text-2xl'>
                  {t(current.title)}
                </DialogTitle>
                <DialogDescription className='text-sm leading-relaxed'>
                  {t(current.description)}
                </DialogDescription>
              </div>
              <StepDetails step={current} onOpen={openPage} />
            </div>
          </div>
        </div>

        <footer className='nvmd-onboard-bar nvmd-onboard-footer flex shrink-0 flex-col gap-3 px-5 py-3.5 sm:px-6 md:flex-row md:items-center md:justify-between'>
          <nav
            aria-label={t('Onboarding-Steps')}
            className='flex min-w-0 flex-1 items-center gap-3'
          >
            <div className='flex min-w-0 flex-1 items-center gap-1'>
              {onboardingSteps.map((item, index) => (
                <button
                  key={item.id}
                  type='button'
                  title={t(item.title)}
                  aria-label={t(item.title)}
                  aria-current={step === index ? 'step' : undefined}
                  className='group flex h-5 min-w-0 flex-1 cursor-pointer items-center rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring'
                  onClick={() => goTo(index)}
                >
                  <span
                    className='nvmd-onboard-seg w-full'
                    data-state={
                      step === index
                        ? 'current'
                        : index < step
                          ? 'done'
                          : 'todo'
                    }
                  />
                </button>
              ))}
            </div>
            <span className='shrink-0 text-[0.6875rem] tabular-nums text-muted-foreground md:hidden'>
              {String(step + 1).padStart(2, '0')}/
              {String(total).padStart(2, '0')}
            </span>
          </nav>

          <div className='flex shrink-0 items-center justify-end gap-2'>
            <Button
              variant='ghost'
              onClick={dismiss}
              className='nvmd-onboard-btn nvmd-onboard-btn-ghost text-xs'
            >
              {t('Onboarding-Skip')}
            </Button>
            {step > 0 && (
              <Button
                variant='ghost'
                onClick={() => goTo(step - 1)}
                className='nvmd-onboard-btn text-xs'
              >
                <ArrowLeft className='size-3.5' />
                {t('Onboarding-Back')}
              </Button>
            )}
            <Button
              className='nvmd-onboard-btn nvmd-onboard-btn-primary min-w-24 text-xs'
              onClick={() => {
                if (last) {
                  dismiss();
                  navigate('/versions');
                } else goTo(step + 1);
              }}
            >
              {t(last ? 'Onboarding-Start' : 'Continue')}
              <ArrowRight className='size-3.5' />
            </Button>
          </div>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
