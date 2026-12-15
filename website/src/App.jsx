import { useEffect, useRef, useState } from 'react';

import { copy, REPO, RELEASES, VERSION } from './content';
import {
  IconApple,
  IconArrow,
  IconClipboard,
  IconCloud,
  IconCoffee,
  IconDownload,
  IconFolder,
  IconGithub,
  IconGlobe,
  IconGroup,
  IconLinux,
  IconMemo,
  IconMoon,
  IconNode,
  IconPalette,
  IconStar,
  IconSun,
  IconWindows,
} from './icons';

const FEATURE_ICONS = [
  IconNode,
  IconFolder,
  IconGroup,
  IconStar,
  IconMemo,
  IconClipboard,
  IconCloud,
  IconCoffee,
  IconPalette,
];

const PLATFORM_ICONS = [IconWindows, IconApple, IconLinux];

const STORE_KEY = 'nvmd-site-prefs';
const YEAR = new Date().getFullYear();

function readPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}');
    return {
      lang: saved.lang === 'en' || saved.lang === 'zh' ? saved.lang : null,
      theme:
        saved.theme === 'light' || saved.theme === 'dark' ? saved.theme : null,
    };
  } catch {
    return { lang: null, theme: null };
  }
}

function writePrefs(next) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(next));
  } catch {
    // 隐私模式下 localStorage 会抛，站点不需要因此报错
  }
}

const prefersZh = () =>
  typeof navigator !== 'undefined' &&
  navigator.language?.toLowerCase().startsWith('zh');

export default function App() {
  const saved = useRef(readPrefs());
  const [lang, setLang] = useState(
    () => saved.current.lang ?? (prefersZh() ? 'zh' : 'en'),
  );
  const [theme, setTheme] = useState(() => saved.current.theme ?? 'dark');
  const [tab, setTab] = useState(0);
  const [lifted, setLifted] = useState(false);

  const t = copy[lang];

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';

    writePrefs({ lang, theme });
  }, [lang, theme]);

  // 滚动到一定高度才给顶栏加底色，首屏保持通透
  useEffect(() => {
    const onScroll = () => setLifted(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // 元素进入视口时淡入上浮，只跑一次
  useEffect(() => {
    const nodes = document.querySelectorAll('[data-reveal]');
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.dataset.shown = 'yes';
          io.unobserve(entry.target);
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.12 },
    );
    nodes.forEach((node) => io.observe(node));
    return () => io.disconnect();
  }, [lang]);

  const screens = t.screens.tabs;
  const active = screens[Math.min(tab, screens.length - 1)];

  return (
    <div className='site'>
      <div className='backdrop' aria-hidden='true'>
        <span className='orb orb-a' />
        <span className='orb orb-b' />
        <span className='orb orb-c' />
        <span className='grid' />
      </div>

      <header className={lifted ? 'topbar lifted' : 'topbar'}>
        <a className='brand' href='#top'>
          <img src='./icon.png' alt='' width='28' height='28' />
          <span>NVM Desktop</span>
        </a>
        <nav className='nav' aria-label='Sections'>
          <a href='#features'>{t.nav.features}</a>
          <a href='#screens'>{t.nav.screens}</a>
          <a href='#changelog'>{t.nav.changelog}</a>
          <a href='#download'>{t.nav.download}</a>
        </nav>
        <div className='actions'>
          <button
            type='button'
            className='icon-btn'
            onClick={() => setLang(lang === 'zh' ? 'en' : 'zh')}
            title={t.nav.lang}
            aria-label={t.nav.lang}
          >
            <IconGlobe />
            <span className='icon-btn-text'>{lang === 'zh' ? 'EN' : '中'}</span>
          </button>
          <button
            type='button'
            className='icon-btn'
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            title={t.nav.theme}
            aria-label={t.nav.theme}
          >
            {theme === 'dark' ? <IconSun /> : <IconMoon />}
          </button>
          <a
            className='icon-btn'
            href={REPO}
            target='_blank'
            rel='noreferrer'
            title={t.nav.github}
          >
            <IconGithub />
          </a>
          <a className='btn btn-primary btn-sm' href='#download'>
            <IconDownload />
            <span>{t.hero.primary}</span>
          </a>
        </div>
      </header>

      <main id='top'>
        <section className='hero'>
          <p className='badge' data-reveal>
            <span className='dot' />
            {t.hero.badge}
            <span className='badge-version'>{VERSION}</span>
          </p>
          <h1 data-reveal>
            {t.hero.title.map((line, index) => (
              <span
                key={index}
                className={index === 1 ? 'line accent' : 'line'}
              >
                {line}
              </span>
            ))}
          </h1>
          <p className='lead' data-reveal>
            {t.hero.lead}
          </p>
          <div className='cta' data-reveal>
            <a className='btn btn-primary' href='#download'>
              <IconDownload />
              <span>{t.hero.primary}</span>
            </a>
            <a
              className='btn btn-ghost'
              href={REPO}
              target='_blank'
              rel='noreferrer'
            >
              <IconGithub />
              <span>{t.hero.secondary}</span>
            </a>
          </div>
          <p className='note' data-reveal>
            {t.hero.note}
          </p>

          <div className='stage' data-reveal>
            <div className='stage-glow' aria-hidden='true' />
            <div className='window'>
              <div className='window-bar'>
                <span className='traffic' aria-hidden='true'>
                  <i />
                  <i />
                  <i />
                </span>
                <span className='window-title'>
                  NVM Desktop — {t.screens.tabs[0].label}
                </span>
              </div>
              <img
                src='./shots/bookmarks.jpg'
                alt={screens[0].caption}
                width={1440}
                height={900}
              />
            </div>
            <span className='chip chip-a'>
              <IconNode />
              v20.17.0
            </span>
            <span className='chip chip-b'>
              <IconClipboard />
              {lang === 'zh' ? '200 条 / 天' : '200 / day'}
            </span>
            <span className='chip chip-c'>
              <IconCoffee />
              JDK 21
            </span>
          </div>

          <dl className='stats' data-reveal>
            {t.hero.stats.map(([value, label]) => (
              <div key={label} className='stat'>
                <dt>{value}</dt>
                <dd>{label}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section id='features' className='section'>
          <header className='section-head' data-reveal>
            <p className='eyebrow'>{t.features.eyebrow}</p>
            <h2>{t.features.title}</h2>
            <p className='section-lead'>{t.features.lead}</p>
          </header>
          <div className='feature-grid'>
            {t.features.items.map((item, index) => {
              const Icon = FEATURE_ICONS[index] ?? IconNode;
              return (
                <article key={item.title} className='card' data-reveal>
                  <span className='card-icon'>
                    <Icon />
                  </span>
                  <h3>
                    {item.title}
                    {item.isNew && (
                      <em className='tag-new'>{t.features.newTag}</em>
                    )}
                  </h3>
                  <p>{item.body}</p>
                </article>
              );
            })}
          </div>
        </section>

        <section id='screens' className='section'>
          <header className='section-head' data-reveal>
            <p className='eyebrow'>{t.screens.eyebrow}</p>
            <h2>{t.screens.title}</h2>
            <p className='section-lead'>{t.screens.lead}</p>
          </header>

          <div
            className='tabs'
            role='tablist'
            aria-label={t.screens.title}
            data-reveal
          >
            {screens.map((screen, index) => (
              <button
                key={screen.label}
                type='button'
                role='tab'
                aria-selected={index === tab}
                className={index === tab ? 'tab on' : 'tab'}
                onClick={() => setTab(index)}
              >
                {screen.label}
              </button>
            ))}
          </div>

          <figure className='shot' data-reveal>
            <img
              key={active.src}
              src={`./${active.src}`}
              alt={active.caption}
              width={1440}
              height={900}
              loading='lazy'
            />
            <figcaption>{active.caption}</figcaption>
          </figure>
        </section>

        <section id='changelog' className='section'>
          <header className='section-head' data-reveal>
            <p className='eyebrow'>{t.changelog.eyebrow}</p>
            <h2>{t.changelog.title}</h2>
            <p className='section-lead'>{t.changelog.lead}</p>
          </header>

          <div className='timeline'>
            {t.changelog.entries.map((entry, index) => (
              <article
                key={entry.version}
                className={index === 0 ? 'release latest' : 'release'}
                data-reveal
              >
                <div className='release-head'>
                  <h3>{entry.version}</h3>
                  {index === 0 && (
                    <span className='tag-live'>
                      {lang === 'zh' ? '最新' : 'Latest'}
                    </span>
                  )}
                  <time>{entry.date}</time>
                </div>
                <p className='release-summary'>{entry.summary}</p>
                <div className='release-body'>
                  {entry.groups.map((group) => (
                    <div key={group.tag} className='release-group'>
                      <span className='tag'>{group.tag}</span>
                      <ul>
                        {group.items.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </article>
            ))}
          </div>

          <a
            className='more'
            href={`${REPO}/blob/master/UPDATELOG.md`}
            target='_blank'
            rel='noreferrer'
          >
            {t.changelog.more}
            <IconArrow />
          </a>
        </section>

        <section id='download' className='section download'>
          <header className='section-head' data-reveal>
            <p className='eyebrow'>{t.download.eyebrow}</p>
            <h2>{t.download.title}</h2>
            <p className='section-lead'>{t.download.lead}</p>
          </header>

          <div className='platform-grid'>
            {t.download.platforms.map((platform, index) => {
              const Icon = PLATFORM_ICONS[index] ?? IconWindows;
              return (
                <a
                  key={platform.name}
                  className='platform'
                  href={RELEASES}
                  target='_blank'
                  rel='noreferrer'
                  data-reveal
                >
                  <span className='platform-icon'>
                    <Icon />
                  </span>
                  <span className='platform-name'>{platform.name}</span>
                  <span className='platform-detail'>{platform.detail}</span>
                  <span className='platform-file'>{platform.file}</span>
                  <span className='platform-go'>
                    {t.download.cta}
                    <IconArrow />
                  </span>
                </a>
              );
            })}
          </div>

          <a
            className='platform platform-extension'
            href='./extensions/new-tab-redirect.zip'
            download='new-tab-redirect.zip'
            data-reveal
          >
            <span className='platform-icon'>
              <IconDownload />
            </span>
            <span className='platform-copy'>
              <span className='platform-name'>
                {t.download.extension.title}
              </span>
              <span className='platform-detail'>
                {t.download.extension.body}
              </span>
              <span className='platform-file'>{t.download.extension.file}</span>
            </span>
            <span className='platform-go'>
              {t.download.extension.cta}
              <IconArrow />
            </span>
          </a>

          <ul className='tips' data-reveal>
            {t.download.tips.map(([title, body]) => (
              <li key={title}>
                <strong>{title}</strong>
                {body}
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className='footer'>
        <div className='footer-top'>
          <div className='footer-brand'>
            <img src='./icon.png' alt='' width='30' height='30' />
            <strong>NVM Desktop</strong>
            <p>{t.footer.tagline}</p>
          </div>
          <div className='footer-links'>
            <div>
              <h4>{t.footer.product}</h4>
              <a href='#features'>{t.footer.links.features}</a>
              <a href='#screens'>{t.footer.links.screens}</a>
              <a href='#changelog'>{t.footer.links.changelog}</a>
              <a href='#download'>{t.footer.links.download}</a>
            </div>
            <div>
              <h4>{t.footer.resources}</h4>
              <a href={REPO} target='_blank' rel='noreferrer'>
                {t.footer.links.repo}
              </a>
              <a href={RELEASES} target='_blank' rel='noreferrer'>
                {t.footer.links.releases}
              </a>
              <a
                href='https://github.com/1111mp/nvm-desktop'
                target='_blank'
                rel='noreferrer'
              >
                {t.footer.links.upstream}
              </a>
              <a
                href={`${REPO}/blob/master/LICENSE`}
                target='_blank'
                rel='noreferrer'
              >
                {t.footer.links.license}
              </a>
            </div>
          </div>
        </div>
        <p className='footer-note'>{t.footer.note}</p>
        <p className='footer-copy'>
          © {YEAR} NVM Desktop · {t.footer.rights}
        </p>
      </footer>
    </div>
  );
}
