import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Check, User, Award, Car, Upload, Trash2 } from 'lucide-react';
import { UiRoot } from '../../ui';
import { pushLayer } from '../../ui/overlayStack';
import { tierVars } from '../../features/home/tierLook';
import '../../features/profile/profilePages.css';
import { useApexStore } from '../../store/useApexStore';
import { isStockAvatar } from '../../utils/avatar';
import { sounds } from '../../utils/audio';
import { hapticTap, hapticSuccess } from '../../utils/haptics';
import { avatarCopy, AvatarUploadError, uploadAvatar } from '../../features/profile/avatarUpload';

interface ProfileCustomizationModalProps {
  isOpen: boolean;
  onClose: () => void;
}

// Review fix 8 (D26): no preset pictures from a third-party server and no typed image links any more; a photo is
// uploaded to our own storage (src/features/profile/avatarUpload.ts), which is all the server keeps.

const DRIVER_TITLES = [
  'Apex Spotter',
  'Hypercar Hunter',
  'Track Day Purist',
  'Midnight Scout',
  'Stuttgart Disciple',
  'JDM Connoisseur',
  'M Power Pilot',
  'Exotic Collector'
];

const THEME_COLORS = [
  { name: 'Apex Gold', color: '#E8B84B' },
  { name: 'Electric Cyan', color: '#00E5FF' },
  { name: 'Acid Neon', color: '#76FF03' },
  { name: 'Sunset Amber', color: '#FFB300' },
  { name: 'Ultraviolet', color: '#7C4DFF' },
  { name: 'Carbon Silver', color: '#90A4AE' }
];

const VEHICLE_CLASSES = [
  'Supercars',
  'Hypercars',
  'JDM Icons',
  'Track Machines',
  'Classic Heritage',
  'American Muscle',
  'Luxury GT'
];

export const ProfileCustomizationModal: React.FC<ProfileCustomizationModalProps> = ({ isOpen, onClose }) => {
  const user = useApexStore(s => s.user);
  const garage = useApexStore(s => s.garage);
  const badges = useApexStore(s => s.badges);
  const updateUserProfile = useApexStore(s => s.updateUserProfile);

  const unlockedBadges = useMemo(() => badges.filter(b => b.isUnlocked), [badges]);

  const [displayName, setDisplayName] = useState(user.displayName || '');
  const [username, setUsername] = useState(user.username || '');
  const [bio, setBio] = useState(user.bio || '');
  const [driverTitle, setDriverTitle] = useState(user.driverTitle || 'Apex Spotter');
  // legal sprint A7: the old stock portrait counts as "no photo" here (empty), so it is never shown or saved as yours
  const [avatarUrl, setAvatarUrl] = useState(isStockAvatar(user.avatarUrl) ? '' : user.avatarUrl || '');
  const [favoriteCar, setFavoriteCar] = useState(user.favoriteCar || '');
  const [favoriteBrand, setFavoriteBrand] = useState(user.favoriteBrand || '');
  const [cardThemeColor, setCardThemeColor] = useState(user.cardThemeColor || '#E8B84B');
  const [featuredBadgeSlug, setFeaturedBadgeSlug] = useState(user.featuredBadgeSlug || (unlockedBadges[0]?.slug ?? ''));
  const [favoriteClass, setFavoriteClass] = useState(user.favoriteClass || 'Supercars');
  const [showcaseCardId, setShowcaseCardId] = useState(user.showcaseCardId || (garage[0]?.id ?? ''));

  const selectedShowcaseCard = useMemo(() => {
    return garage.find(c => c.id === showcaseCardId) || garage[0] || null;
  }, [garage, showcaseCardId]);

  const selectedFeaturedBadge = useMemo(() => {
    return badges.find(b => b.slug === featuredBadgeSlug) || unlockedBadges[0] || null;
  }, [badges, unlockedBadges, featuredBadgeSlug]);

  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarProblem, setAvatarProblem] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Android back and Escape close this window first
  useEffect(() => (isOpen ? pushLayer(() => onClose()) : undefined), [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSave = () => {
    if (avatarUploading) return;
    hapticSuccess();
    sounds.playTargetAcquired();

    const cleanUsername = username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');

    updateUserProfile({
      displayName: displayName.trim() || 'Apex Spotter',
      username: cleanUsername || user.username,
      bio: bio.trim(),
      driverTitle,
      // '' = "Remove photo"; an untouched photo keeps its stored value (the server keeps it as it is)
      avatarUrl,
      // B-10 (owner-approved 2026-11-17): keep the stored favourite car / brand; picking a showcase card
      // in this window sets them (onClick below), the default showcase card never does.
      favoriteCar: favoriteCar.trim(),
      favoriteBrand: favoriteBrand.trim(),
      cardThemeColor,
      featuredBadgeSlug,
      favoriteClass,
      showcaseCardId: selectedShowcaseCard?.id
    });

    setSaveSuccess(true);
    setTimeout(() => {
      setSaveSuccess(false);
      onClose();
    }, 400);
  };

  const handleImageFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    input.value = '';
    if (!file || avatarUploading) return;
    setAvatarProblem(null);
    setAvatarUploading(true);
    try {
      setAvatarUrl(await uploadAvatar(user.id, file));
      hapticTap();
    } catch (err) {
      setAvatarProblem(err instanceof AvatarUploadError ? err.message : avatarCopy.failed);
    } finally {
      setAvatarUploading(false);
    }
  };

  const tap = (run: () => void) => () => {
    hapticTap();
    run();
  };
  const pickFile = tap(() => fileInputRef.current?.click());

  return (
    <UiRoot className="street pw">
      <div className="pw-in" role="dialog" aria-modal="true" aria-labelledby="pa-title" data-testid="customize-window">
        <header className="pw-top">
          <div>
            <h2 id="pa-title">Customize Identity</h2>
            <p>Profile Appearance & Showcase</p>
          </div>
          <button type="button" className="pw-x ui-press" aria-label="Close" onClick={tap(onClose)}>
            <X aria-hidden="true" />
          </button>
        </header>

        <div className="pa-body">
          <section>
            <span className="pa-label">Driver Avatar & Sigil</span>
            <div className="pa-photo">
              <button type="button" className="pa-pic ui-press" aria-label={avatarCopy.upload} disabled={avatarUploading} onClick={pickFile}>
                {avatarUrl ? <img src={avatarUrl} alt="Avatar Preview" data-testid="avatar-preview" /> : <User data-testid="avatar-preview-empty" aria-hidden="true" />}
              </button>
              <input type="file" ref={fileInputRef} accept="image/jpeg,image/png,image/webp" className="hidden" data-testid="avatar-file" onChange={handleImageFileChange} />
              <div className="pw-chips is-wrap">
                <button type="button" className="pw-chip ui-press" disabled={avatarUploading} onClick={pickFile}>
                  <Upload aria-hidden="true" /> {avatarUploading ? avatarCopy.uploading : avatarCopy.upload}
                </button>
                {avatarUrl && !avatarUploading && (
                  <button
                    type="button"
                    className="pw-chip ui-press"
                    onClick={tap(() => {
                      setAvatarUrl('');
                      setAvatarProblem(null);
                    })}
                  >
                    <Trash2 aria-hidden="true" /> {avatarCopy.remove}
                  </button>
                )}
              </div>
            </div>
            {avatarProblem && (
              <p role="alert" data-testid="avatar-problem" className="pa-problem">
                {avatarProblem}
              </p>
            )}
          </section>

          <section>
            <label className="pa-label" htmlFor="pa-name">Display Name</label>
            <div className="pw-field">
              <User aria-hidden="true" />
              <input id="pa-name" className="pw-input" type="text" value={displayName} onChange={e => setDisplayName(e.target.value)} placeholder="Your Name or Call-sign" maxLength={30} />
            </div>
          </section>

          <section>
            <label className="pa-label" htmlFor="pa-handle">Username (@handle)</label>
            <div className="pw-field">
              <span aria-hidden="true">@</span>
              <input id="pa-handle" className="pw-input" style={{ textTransform: 'lowercase' }} type="text" value={username} onChange={e => setUsername(e.target.value)} placeholder="username" maxLength={20} />
            </div>
          </section>

          <section>
            <span className="pa-label">Driver Title / Rank Badge</span>
            <div className="pw-chips is-wrap">
              {DRIVER_TITLES.map(t => (
                <button key={t} type="button" className="pw-chip ui-press" aria-pressed={driverTitle === t} onClick={tap(() => setDriverTitle(t))}>
                  {t}
                </button>
              ))}
            </div>
          </section>

          <section>
            <label className="pa-label" htmlFor="pa-bio">Collector Bio & Statement</label>
            <textarea id="pa-bio" className="pw-input" value={bio} onChange={e => setBio(e.target.value)} placeholder="Tell other spotters about your passion, dream builds, or local hunting grounds..." maxLength={180} rows={3} />
            <p className="pa-count">{bio.length} / 180 characters</p>
          </section>

          <section>
            <span className="pa-label">Showcase Vehicle (Pinned to Profile)</span>
            {garage.length > 0 ? (
              <div className="pw-chips pa-cars">
                {garage.map(c => (
                  <button
                    key={c.id}
                    type="button"
                    className="pa-car ui-press"
                    aria-pressed={selectedShowcaseCard?.id === c.id}
                    onClick={tap(() => {
                      setShowcaseCardId(c.id);
                      setFavoriteCar(`${c.make} ${c.model}`);
                      setFavoriteBrand(c.make);
                    })}
                  >
                    <span className="pa-car-pic" style={tierVars(c.rarity)}>
                      {c.imageUrl && <img src={c.imageUrl} alt={c.model} loading="lazy" />}
                      <span className="pa-car-tier">{c.rarity}</span>
                    </span>
                    <small>{c.make}</small>
                    <b>{c.model}</b>
                  </button>
                ))}
              </div>
            ) : (
              <p className="pa-hint">Scan vehicles to pin them as your showcase car.</p>
            )}
          </section>

          <section>
            <span className="pa-label">Featured Medal / Badge</span>
            {unlockedBadges.length > 0 ? (
              <div className="pw-chips">
                {unlockedBadges.map(b => (
                  <button key={b.slug} type="button" className="pw-chip ui-press" aria-pressed={selectedFeaturedBadge?.slug === b.slug} onClick={tap(() => setFeaturedBadgeSlug(b.slug))}>
                    <Award aria-hidden="true" /> {b.name}
                  </button>
                ))}
              </div>
            ) : (
              <p className="pa-hint">Unlock trophies to feature them on your profile.</p>
            )}
          </section>

          <section>
            <span className="pa-label">Favorite Vehicle Class</span>
            <div className="pw-chips is-wrap">
              {VEHICLE_CLASSES.map(cls => (
                <button key={cls} type="button" className="pw-chip ui-press" aria-pressed={favoriteClass === cls} onClick={tap(() => setFavoriteClass(cls))}>
                  {cls}
                </button>
              ))}
            </div>
          </section>

          <section>
            <span className="pa-label">How Others See You</span>
            <div className="pa-preview">
              <div className="pa-who">
                <div className="pa-pic is-small">{avatarUrl ? <img src={avatarUrl} alt="Avatar" /> : <User aria-hidden="true" />}</div>
                <div>
                  <h3>{displayName || user.displayName}</h3>
                  <p>
                    @{username || user.username} · Level {user.level || 1}
                  </p>
                  <p>{driverTitle}</p>
                </div>
              </div>
              <div className="pa-tags">
                {selectedFeaturedBadge && (
                  <span>
                    <Award aria-hidden="true" /> {selectedFeaturedBadge.name}
                  </span>
                )}
                <span>{favoriteClass}</span>
                {selectedShowcaseCard && (
                  <span>
                    <Car aria-hidden="true" /> {selectedShowcaseCard.make} {selectedShowcaseCard.model}
                  </span>
                )}
              </div>
            </div>
          </section>

          <section>
            <span className="pa-label">Signature Accent Color</span>
            <div className="pa-colors">
              {THEME_COLORS.map(t => (
                <button key={t.color} type="button" className="pa-color ui-press" aria-pressed={cardThemeColor === t.color} onClick={tap(() => setCardThemeColor(t.color))}>
                  <i style={{ background: t.color }} aria-hidden="true" />
                  {t.name}
                </button>
              ))}
            </div>
          </section>
        </div>

        <footer className="pw-foot">
          <button type="button" className="pw-btn ui-press" onClick={tap(onClose)}>
            Cancel
          </button>
          <button type="button" className="pw-btn is-main ui-press" onClick={handleSave} disabled={avatarUploading}>
            {saveSuccess ? (
              <>
                <Check size={20} aria-hidden="true" /> Saved!
              </>
            ) : (
              'Save Profile Identity'
            )}
          </button>
        </footer>
      </div>
    </UiRoot>
  );
};
