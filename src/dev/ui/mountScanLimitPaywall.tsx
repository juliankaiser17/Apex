/**
 * Dev / e2e only: renders ScanLimitPaywall inside the running app without opening the protected ScannerModal.
 * Nothing imports this file, so release builds never include it; the e2e test loads it through the dev server.
 */
import ReactDOM from 'react-dom/client';
import { ScanLimitPaywall } from '../../components/scanner/ScanLimitPaywall';

export function mountScanLimitPaywall(): () => void {
  const el = document.createElement('div');
  el.setAttribute('data-testid', 'dev-scan-limit-root');
  el.style.cssText = 'position:fixed;inset:0;z-index:100;';
  document.body.appendChild(el);
  const root = ReactDOM.createRoot(el);
  const close = () => {
    root.unmount();
    el.remove();
  };
  root.render(<ScanLimitPaywall onClose={close} />);
  return close;
}
