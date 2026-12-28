/**
 * Edit profile (navigation map, owner 2026-12-11; DECISIONS D54): opened from the "Edit profile" button on your
 * Profile, drawn inside LayerFrame (back top left). Moved out of Settings:
 * - @handle and driver title (Settings' old Profile section, the same checks and saves);
 * - "Photo, name and bio": the existing Profile appearance window (photo upload, display name, bio, accent, showcase).
 *   It opens after this screen closes, as it did from Settings.
 */
import { ChevronRight } from 'lucide-react';
import { ToastHost } from '../../ui';
import { ProfileSection } from '../settings/SettingsSections';
import { settingsCopy } from '../settings/settingsData';
import { openProfileAppearance } from './appearanceStore';
import { isLooksEnabled } from '../../ui/flags';
import { openLooks } from '../social/socialLayers';
import './profile.css';
import './profilePages.css';

export const editCopy = {
  title: 'Edit profile',
  appearance: 'Photo, name and bio',
  looks: 'Profile looks',
  looksDesc: 'Cover car, animated banner and avatar decoration',
} as const;

export default function EditProfileScreen({ onClose }: { onClose: () => void }) {
  return (
    <div className="ep-root" data-testid="edit-profile">
      <ProfileSection editing />
      <button
        type="button"
        className="ep-row ui-press"
        data-testid="edit-appearance"
        onClick={() => {
          onClose();
          openProfileAppearance();
        }}
      >
        <span className="ep-row-text">
          <span className="ep-row-title">{editCopy.appearance}</span>
          <span className="ep-row-desc">{settingsCopy.appearanceDesc}</span>
        </span>
        <ChevronRight size={16} strokeWidth={1.5} aria-hidden="true" />
      </button>
      {isLooksEnabled() && (
        <button type="button" className="ep-row ui-press" data-testid="edit-looks" onClick={openLooks}>
          <span className="ep-row-text">
            <span className="ep-row-title">{editCopy.looks}</span>
            <span className="ep-row-desc">{editCopy.looksDesc}</span>
          </span>
          <ChevronRight size={16} strokeWidth={1.5} aria-hidden="true" />
        </button>
      )}
      <ToastHost />
    </div>
  );
}
