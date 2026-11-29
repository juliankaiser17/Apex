import React, { useState, useRef, useMemo } from 'react';
import type { Badge } from '../../types/apex';
import {
  X,
  Check,
  Camera,
  Sparkles,
  User,
  Award,
  Car,
  Palette,
  Upload,
  Trash2
} from 'lucide-react';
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--apex-bg)]">
      <div
        data-testid="customize-window"
        className="w-full max-w-lg bg-[var(--apex-surface)] border border-[var(--apex-line)] rounded-3xl overflow-hidden flex flex-col max-h-[90vh] animate-in fade-in zoom-in-95 duration-200"
        style={{ borderColor: `${cardThemeColor}40` }}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--apex-line)] bg-[var(--apex-surface)]">
          <div className="flex items-center gap-2.5">
            <div 
              className="w-2 h-6 rounded-full" 
              style={{ backgroundColor: cardThemeColor, boxShadow: `0 0 10px ${cardThemeColor}` }} 
            />
            <div>
              <h2 className="text-lg font-bold text-[var(--apex-text)] tracking-tight">Customize Identity</h2>
              <p className="text-[10px] text-[var(--apex-muted)] uppercase tracking-widest font-data">Profile Appearance & Showcase</p>
            </div>
          </div>
          <button 
            onClick={() => {
              hapticTap();
              onClose();
            }}
            className="p-2 rounded-xl text-[var(--apex-muted)] hover:text-[var(--apex-text)] hover:bg-[var(--apex-surface)] transition-all"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 text-left no-scrollbar">

          {/* 1. Avatar Customization */}
          <div className="space-y-3">
            <label className="text-xs font-bold text-[var(--apex-muted)] uppercase tracking-wider block">
              Driver Avatar & Sigil
            </label>
            <div className="flex items-center gap-4">
              <div className="relative group">
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt="Avatar Preview"
                    data-testid="avatar-preview"
                    className="w-20 h-20 rounded-2xl object-cover border-2"
                    style={{ borderColor: cardThemeColor, boxShadow: `0 0 16px ${cardThemeColor}40` }}
                  />
                ) : (
                  <div
                    data-testid="avatar-preview-empty"
                    className="w-20 h-20 rounded-2xl border-2 bg-[var(--apex-surface)] flex items-center justify-center text-[var(--apex-muted)]"
                    style={{ borderColor: cardThemeColor }}
                  >
                    <User className="w-8 h-8" />
                  </div>
                )}
                <button
                  type="button"
                  aria-label={avatarCopy.upload}
                  disabled={avatarUploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="absolute inset-0 bg-[var(--apex-bg)] opacity-0 group-hover:opacity-100 rounded-2xl flex items-center justify-center text-[var(--apex-text)] transition-opacity cursor-pointer"
                >
                  <Camera className="w-5 h-5" />
                </button>
                <input
                  type="file"
                  ref={fileInputRef}
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  data-testid="avatar-file"
                  onChange={handleImageFileChange}
                />
              </div>

              <div className="space-y-2 flex-1">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={avatarUploading}
                    onClick={() => {
                      hapticTap();
                      fileInputRef.current?.click();
                    }}
                    className="px-3 py-1.5 rounded-xl bg-[var(--apex-surface)] border border-[var(--apex-line)] hover:border-[var(--apex-line)] text-xs text-[var(--apex-text)] flex items-center gap-1.5 transition-all disabled:opacity-50"
                  >
                    <Upload className="w-3.5 h-3.5" /> {avatarUploading ? avatarCopy.uploading : avatarCopy.upload}
                  </button>
                  {avatarUrl && !avatarUploading && (
                    <button
                      type="button"
                      onClick={() => {
                        hapticTap();
                        setAvatarUrl('');
                        setAvatarProblem(null);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-[var(--apex-surface)] border border-[var(--apex-line)] hover:border-[var(--apex-line)] text-xs text-[var(--apex-text)] flex items-center gap-1.5 transition-all"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> {avatarCopy.remove}
                    </button>
                  )}
                </div>
                {avatarProblem && (
                  <p role="alert" data-testid="avatar-problem" className="text-[11px] text-red-300">{avatarProblem}</p>
                )}
              </div>
            </div>
          </div>

          {/* 2. Names & Identity */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-[var(--apex-muted)] uppercase tracking-wider block">
                Display Name
              </label>
              <div className="relative">
                <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--apex-muted)]" />
                <input 
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Your Name or Call-sign"
                  maxLength={30}
                  className="w-full bg-[var(--apex-surface)] border border-[var(--apex-line)] rounded-xl pl-9 pr-3 py-2 text-xs text-[var(--apex-text)] placeholder-[var(--apex-muted)] focus:outline-none focus:border-[var(--apex-line)]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-[var(--apex-muted)] uppercase tracking-wider block">
                Username (@handle)
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-[var(--apex-muted)]">@</span>
                <input 
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="username"
                  maxLength={20}
                  className="w-full bg-[var(--apex-surface)] border border-[var(--apex-line)] rounded-xl pl-8 pr-3 py-2 text-xs text-[var(--apex-text)] placeholder-[var(--apex-muted)] focus:outline-none focus:border-[var(--apex-line)] lowercase"
                />
              </div>
            </div>
          </div>

          {/* 3. Driver Title */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-[var(--apex-muted)] uppercase tracking-wider block">
              Driver Title / Rank Badge
            </label>
            <div className="flex flex-wrap gap-2">
              {DRIVER_TITLES.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    hapticTap();
                    setDriverTitle(t);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${
                    driverTitle === t 
                      ? 'text-[var(--apex-text)] border-transparent' 
                      : 'text-[var(--apex-muted)] border-[var(--apex-line)] hover:border-[var(--apex-line)] bg-[var(--apex-surface)]'
                  }`}
                  style={driverTitle === t ? { backgroundColor: cardThemeColor, boxShadow: `0 0 12px ${cardThemeColor}40` } : undefined}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          {/* 4. Bio / Collector Statement */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-[var(--apex-muted)] uppercase tracking-wider block">
              Collector Bio & Statement
            </label>
            <textarea 
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Tell other spotters about your passion, dream builds, or local hunting grounds..."
              maxLength={180}
              rows={3}
              className="w-full bg-[var(--apex-surface)] border border-[var(--apex-line)] rounded-xl p-3 text-xs text-[var(--apex-text)] placeholder-[var(--apex-muted)] focus:outline-none focus:border-[var(--apex-line)] resize-none leading-relaxed"
            />
            <div className="flex justify-end text-[10px] text-[var(--apex-muted)] font-data">
              {bio.length} / 180 characters
            </div>
          </div>

          {/* 5. Showcase Car Selection (From Garage) */}
          <div className="space-y-2">
            <label className="text-[11px] font-bold text-[var(--apex-muted)] uppercase tracking-wider block">
              Showcase Vehicle (Pinned to Profile)
            </label>
            {garage.length > 0 ? (
              <div className="flex gap-2.5 overflow-x-auto no-scrollbar py-1">
                {garage.map(c => {
                  const isSelected = selectedShowcaseCard?.id === c.id;
                  return (
                    <div
                      key={c.id}
                      onClick={() => {
                        hapticTap();
                        setShowcaseCardId(c.id);
                        setFavoriteCar(`${c.make} ${c.model}`);
                        setFavoriteBrand(c.make);
                      }}
                      className={`shrink-0 w-36 rounded-xl border overflow-hidden transition-all cursor-pointer ${
                        isSelected 
                          ? 'border-white bg-[var(--apex-surface)] scale-[1.02]' 
                          : 'border-[var(--apex-line)] bg-[var(--apex-surface)] hover:border-[var(--apex-line)] opacity-70'
                      }`}
                      style={isSelected ? { borderColor: cardThemeColor, boxShadow: `0 0 12px ${cardThemeColor}40` } : undefined}
                    >
                      <div className="h-20 bg-[var(--apex-bg)] relative">
                        <img 
                          src={c.imageUrl} 
                          alt={c.model} 
                          className="w-full h-full object-cover" 
                        />
                        <span className="absolute top-1 right-1 text-[8px] font-bold uppercase px-1.5 py-0.5 rounded bg-[var(--apex-bg)] text-[var(--apex-muted)]">
                          {c.rarity}
                        </span>
                      </div>
                      <div className="p-2">
                        <p className="text-[10px] text-[var(--apex-muted)] uppercase font-data truncate">{c.make}</p>
                        <p className="text-xs font-bold text-[var(--apex-text)] truncate">{c.model}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-[var(--apex-muted)] italic">Scan vehicles to pin them as your showcase car.</p>
            )}
          </div>

          {/* 6. Featured Badge (Pinned to Public Card) */}
          <div className="space-y-2">
            <label className="text-[11px] font-bold text-[var(--apex-muted)] uppercase tracking-wider block">
              Featured Medal / Badge
            </label>
            {unlockedBadges.length > 0 ? (
              <div className="flex gap-2 overflow-x-auto no-scrollbar py-1">
                {unlockedBadges.map((b: Badge) => {
                  const isSelected = selectedFeaturedBadge?.slug === b.slug;
                  return (
                    <button
                      key={b.slug}
                      type="button"
                      onClick={() => {
                        hapticTap();
                        setFeaturedBadgeSlug(b.slug);
                      }}
                      className={`px-3 py-1.5 rounded-xl border text-xs whitespace-nowrap font-bold flex items-center gap-1.5 transition-all ${
                        isSelected 
                          ? 'bg-[#fff1c2] text-[#8a5a00] border-[#e0b84d]' 
                          : 'bg-[var(--apex-bg)] text-[var(--apex-muted)] border-[var(--apex-line)] hover:text-[var(--apex-text)] hover:border-[var(--apex-line)]'
                      }`}
                    >
                      <Award className="w-3.5 h-3.5 text-[#8a5a00]" />
                      <span>{b.name}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-[var(--apex-muted)] italic">Unlock trophies to feature them on your profile.</p>
            )}
          </div>

          {/* 7. Favorite Vehicle Class */}
          <div className="space-y-2">
            <label className="text-[11px] font-bold text-[var(--apex-muted)] uppercase tracking-wider block">
              Favorite Vehicle Class
            </label>
            <div className="flex gap-1.5 flex-wrap">
              {VEHICLE_CLASSES.map(cls => (
                <button
                  key={cls}
                  type="button"
                  onClick={() => {
                    hapticTap();
                    setFavoriteClass(cls);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${
                    favoriteClass === cls
                      ? 'bg-[var(--apex-surface)] text-[var(--apex-text)] border-[var(--apex-line)]'
                      : 'bg-[var(--apex-surface)] text-[var(--apex-muted)] border-[var(--apex-line)] hover:text-[var(--apex-text)]'
                  }`}
                  style={favoriteClass === cls ? { borderColor: cardThemeColor } : undefined}
                >
                  {cls}
                </button>
              ))}
            </div>
          </div>

          {/* 8. Live Preview: How Others See You */}
          <div className="space-y-2 pt-2 border-t border-[var(--apex-line)]">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-bold text-[var(--apex-muted)] uppercase tracking-wider flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#8a5a00]" /> How Others See You
              </label>
              <span className="text-[10px] text-[var(--apex-muted)] font-data">PUBLIC PREVIEW</span>
            </div>

            <div className="p-4 rounded-2xl bg-[var(--apex-bg)] border border-[var(--apex-line)] relative overflow-hidden">
              {/* Header Gradient */}
              <div 
                className="absolute inset-x-0 top-0 h-14 opacity-30 pointer-events-none"
                style={{ 
                  background: `linear-gradient(to bottom, ${cardThemeColor}, transparent)` 
                }} 
              />

              <div className="relative flex items-center gap-3.5">
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt="Avatar"
                    className="w-14 h-14 rounded-2xl object-cover border-2 shrink-0"
                    style={{ borderColor: cardThemeColor }}
                  />
                ) : (
                  <div
                    className="w-14 h-14 rounded-2xl border-2 shrink-0 bg-[var(--apex-surface)] flex items-center justify-center text-[var(--apex-muted)]"
                    style={{ borderColor: cardThemeColor }}
                  >
                    <User className="w-6 h-6" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <h4 className="text-sm font-bold text-[var(--apex-text)] truncate">{displayName || user.displayName}</h4>
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-[var(--apex-surface)] text-[var(--apex-muted)] font-data">
                      LVL {user.level || 1}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--apex-muted)] font-data truncate">@{username || user.username}</p>
                  <p className="text-[10px] text-[var(--apex-muted)] italic truncate">{driverTitle}</p>
                </div>
              </div>

              {/* Badges & Class Chips */}
              <div className="flex items-center gap-2 mt-3 pt-3 border-t border-[var(--apex-line)] flex-wrap">
                {selectedFeaturedBadge && (
                  <span className="px-2 py-0.5 rounded-full bg-[#fff1c2] border border-[#e0b84d] text-[#8a5a00] text-[10px] font-bold flex items-center gap-1">
                    <Award className="w-3 h-3" /> {selectedFeaturedBadge.name}
                  </span>
                )}
                <span className="px-2 py-0.5 rounded-full bg-[var(--apex-surface)] border border-[var(--apex-line)] text-[var(--apex-muted)] text-[10px] font-semibold">
                  {favoriteClass}
                </span>
                {selectedShowcaseCard && (
                  <span className="px-2 py-0.5 rounded-full bg-[var(--apex-surface)] border border-[var(--apex-line)] text-[var(--apex-muted)] text-[10px] font-semibold flex items-center gap-1">
                    <Car className="w-3 h-3 text-[var(--apex-muted)]" /> {selectedShowcaseCard.make} {selectedShowcaseCard.model}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* 6. Signature Card & Theme Accent */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-[var(--apex-muted)] uppercase tracking-wider flex items-center gap-1.5">
              <Palette className="w-3.5 h-3.5" /> Signature Accent Color
            </label>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 pt-1">
              {THEME_COLORS.map((t) => (
                <button
                  key={t.color}
                  type="button"
                  onClick={() => {
                    hapticTap();
                    setCardThemeColor(t.color);
                  }}
                  className={`p-2 rounded-2xl border flex flex-col items-center gap-1.5 transition-all ${
                    cardThemeColor === t.color 
                      ? 'border-white bg-[var(--apex-surface)] scale-105' 
                      : 'border-[var(--apex-line)] bg-[var(--apex-surface)] hover:border-[var(--apex-line)]'
                  }`}
                >
                  <div 
                    className="w-5 h-5 rounded-full" 
                    style={{ backgroundColor: t.color, boxShadow: `0 0 10px ${t.color}` }} 
                  />
                  <span className="text-[9px] font-semibold text-[var(--apex-muted)] truncate w-full text-center">{t.name}</span>
                </button>
              ))}
            </div>
          </div>

        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-[var(--apex-line)] bg-[var(--apex-surface)]">
          <button
            type="button"
            onClick={() => {
              hapticTap();
              onClose();
            }}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-[var(--apex-muted)] hover:text-[var(--apex-text)] transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={avatarUploading}
            className="px-6 py-2.5 rounded-xl font-bold text-xs text-[var(--apex-text)] flex items-center gap-2 active:scale-95 transition-all cursor-pointer disabled:opacity-60"
            style={{ 
              backgroundColor: cardThemeColor, 
              boxShadow: `0 4px 16px ${cardThemeColor}60` 
            }}
          >
            {saveSuccess ? (
              <>
                <Check className="w-4 h-4" /> Saved!
              </>
            ) : (
              'Save Profile Identity'
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
