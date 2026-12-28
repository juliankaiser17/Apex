/**
 * Single entry point for the new UI's global CSS. Import this once from the new UI root (the dev gallery now,
 * the NEW_UI shell later). The tokens themselves (theme.css) are part of the Tailwind build via src/index.css.
 */
import './fonts.css';
import './motion.css';
import './base.css';
import './primitives.css';
import './street.css';
import { preloadCriticalFonts } from './fonts';

if (typeof document !== 'undefined') preloadCriticalFonts();
