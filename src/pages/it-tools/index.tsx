import { getSystem } from '@/lib/utils';

// it-tools is served through the dedicated `itools` URI scheme registered in
// src-tauri/src/it_tools.rs — an origin fully isolated from the host app, so
// the dev server's SPA fallback can never shadow it with the host index.html
// (which caused the recursive "app inside iframe inside app" nesting).
// The upstream build bakes a `/it-tools/` base into its HTML and dynamic
// imports, so the iframe keeps that prefix and the protocol handler strips it.
// - Windows/Android: http://itools.localhost/<path>
// - macOS/Linux:     itools://localhost/<path>
const IFRAME_SRC = ['macos', 'linux'].includes(getSystem())
  ? 'itools://localhost/it-tools/index.html'
  : 'http://itools.localhost/it-tools/index.html';

export const Component: React.FC = () => {
  return (
    <iframe
      src={IFRAME_SRC}
      title='it-tools'
      className='h-full w-full rounded-lg border border-border/60 bg-white'
      allow='clipboard-write; clipboard-read'
    />
  );
};

Component.displayName = 'ItTools';
