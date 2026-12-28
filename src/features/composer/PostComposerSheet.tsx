/**
 * New post composer (work queue item 7; fix brief F07; png/PostComposer.png, html/PostComposer.html): a full-height
 * sheet (translateY 250 ms, scrim 200 ms) with a sticky header (close, "New post", Post), then Media (up to 10 with
 * COMPOSER_EXTRAS, drag to reorder, remove, crop, retry), Caption (500, counter, @mention / #tag suggestions with
 * highlights), Tag a car, Options (Show location, Allow sharing, Who can comment, Visibility, Alt text) and
 * Save draft / Post. Opened from the Feed's Upload and "+" (SocialScreen, behind NEW_UI); it stays mounted after the
 * first open. Data: composerData.ts; DECISIONS D16. Nothing is decoded before the user picks media.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, Reorder } from 'framer-motion';
import { isValidUuid } from '../../lib/supabase';
import { useApexStore } from '../../store/useApexStore';
import type { CarCard } from '../../types/apex';
import { Button, Modal, Segmented, Sheet, ToastHost, Toggle, UiRoot, toast, tokens } from '../../ui';
import { isComposerExtrasEnabled } from '../../ui/flags';
import { pushLayer } from '../../ui/overlayStack';
import { useFocusTrap } from '../../ui/useFocusTrap';
import { CARD_PHOTO } from '../home/feedKinds';
import { UnsupportedPhotoError, type BlurRect } from '../media/prepareImage';
import BlurEditor from './BlurEditor';
import { ensureTermsAccepted } from '../legal/termsGate';
import { tierOf } from '../profile/profileData';
import {
  ACCEPT,
  ALT_MAX,
  ASPECTS,
  CAPTION_MAX,
  DEFAULT_OPTIONS,
  MAX_MEDIA_EXTRAS,
  clearDraft,
  composerCopy as t,
  fileProblem,
  kindOf,
  loadDraft,
  locationState,
  mentionSuggestions,
  postProblem,
  publishPost,
  removeUploads,
  saveDraft,
  tagSuggestions,
  tokenAt,
  videoProblem,
  uploadItem,
  videoFrame,
  type ComposerOptions,
  type LocationMode,
  type MediaItem,
} from './composerData';
import './composer.css';

export interface PostComposerSheetProps {
  open: boolean;
  onClose: () => void;
  /** D54 card detail "Post": the car to pick and its photo to add (once per nonce) */
  initial?: { carId?: string; photoUrl?: string | null; nonce: number } | null;
}

const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;
const EASE_OUT = [0.2, 0.8, 0.2, 1] as const;
const EASE_IN = [0.4, 0, 1, 1] as const;

/** Caption text with @handles and #tags in the accent (drawn behind the transparent textarea). */
function highlight(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(^|\s)([@#][a-z0-9_.]+)/gi;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const start = m.index + m[1].length;
    if (start > last) out.push(text.slice(last, start));
    out.push(<span key={start} className="cp-acc">{m[2]}</span>);
    last = start + m[2].length;
  }
  out.push(text.slice(last));
  return out;
}

export default function PostComposerSheet({ open, onClose, initial }: PostComposerSheetProps) {
  const user = useApexStore(s => s.user);
  const garage = useApexStore(s => s.garage);
  const locationMode = useApexStore(s => s.locationDisplayMode) as LocationMode;
  const extras = isComposerExtrasEnabled();
  const maxMedia = extras ? MAX_MEDIA_EXTRAS : 1;
  const signedIn = !!user.id && isValidUuid(user.id);

  const [media, setMedia] = useState<MediaItem[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [carId, setCarId] = useState<string | null>(null);
  const [notInGarage, setNotInGarage] = useState(false);
  const [options, setOptions] = useState<ComposerOptions>(DEFAULT_OPTIONS);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [postError, setPostError] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [caret, setCaret] = useState(0);
  const [typing, setTyping] = useState(false);
  const [mentions, setMentions] = useState<string[]>([]);

  const ref = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const hlRef = useRef<HTMLDivElement>(null);
  const mediaRef = useRef(media);
  mediaRef.current = media;

  const car: CarCard | null = useMemo(() => garage.find(c => c.id === carId) ?? null, [garage, carId]);
  const location = locationState(locationMode, user.city);
  // legal sprint A5: the poster confirms, for this post, that it shows no readable plates, faces or homes
  const [safetyOk, setSafetyOk] = useState(false);
  const problem = postProblem({ signedIn, media, caption }) ?? (media.length > 0 && !safetyOk ? t.safetyNeeded : null);
  const dirty = media.length > 0 || caption.trim() !== '' || carId !== null || notInGarage || JSON.stringify(options) !== JSON.stringify(DEFAULT_OPTIONS);

  // Restore a saved draft on open (text and choices; files cannot be kept).
  const restored = useRef(false);
  useEffect(() => {
    if (!open || restored.current) return;
    restored.current = true;
    const d = loadDraft(user.id);
    if (!d) return;
    setCaption(d.caption);
    setCarId(d.carId);
    setNotInGarage(d.notInGarage);
    setOptions(extras ? d.options : DEFAULT_OPTIONS);
    setNotice(t.draftRestored);
  }, [open, user.id, extras]);

  // D54 card detail "Post": pick the car and add the card's own photo (after a restored draft, so it wins)
  const appliedInitial = useRef<number | null>(null);
  useEffect(() => {
    if (!open || !initial || appliedInitial.current === initial.nonce) return;
    appliedInitial.current = initial.nonce;
    if (initial.carId) {
      setCarId(initial.carId);
      setNotInGarage(false);
    }
    const url = initial.photoUrl;
    if (!url || mediaRef.current.length > 0) return;
    void fetch(url)
      .then(r => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then(b => addFilesRef.current([new File([b], CARD_PHOTO, { type: b.type && b.type.startsWith('image/') ? b.type : 'image/jpeg' })]))
      .catch(() => {
        /* no photo: the user adds one as usual */
      });
  }, [open, initial]);

  const reset = useCallback(() => {
    for (const m of mediaRef.current) URL.revokeObjectURL(m.previewUrl);
    setMedia([]);
    setSelected(null);
    setCaption('');
    setCarId(null);
    setNotInGarage(false);
    setOptions(DEFAULT_OPTIONS);
    setMediaError(null);
    setPostError(null);
    setNotice(null);
    setMentions([]);
    restored.current = false;
  }, []);

  const requestClose = useCallback(() => {
    if (posting) return;
    if (dirty) setConfirmOpen(true);
    else onClose();
  }, [dirty, posting, onClose]);
  const closeRef = useRef(requestClose);
  closeRef.current = requestClose;

  useEffect(() => (open ? pushLayer(() => closeRef.current()) : undefined), [open]);
  useFocusTrap(ref, open && !pickerOpen && !confirmOpen);

  // ── media ──
  const patch = (key: string, p: Partial<MediaItem>) => setMedia(list => list.map(m => (m.key === key ? { ...m, ...p } : m)));

  const startUpload = useCallback(
    async (item: MediaItem, index: number) => {
      patch(item.key, { status: 'uploading' });
      try {
        const thumb = item.kind === 'video' && !item.thumbDataUrl ? await videoFrame(item.previewUrl) : item.thumbDataUrl;
        const res = await uploadItem(user.id, { ...item, thumbDataUrl: thumb }, index);
        patch(item.key, { ...res, thumbDataUrl: thumb, status: 'done' });
      } catch (e) {
        if (e instanceof UnsupportedPhotoError) {
          // nothing was uploaded; a retry would fail the same way, so the item goes and the reason is shown
          URL.revokeObjectURL(item.previewUrl);
          setMedia(list => list.filter(m => m.key !== item.key));
          setSelected(s => (s === item.key ? null : s));
          setMediaError(e.message || t.unsupportedPhoto);
          return;
        }
        patch(item.key, { status: 'failed' });
      }
    },
    [user.id],
  );

  const onPick = async (e: ChangeEvent<HTMLInputElement>) => {
    // a picked picture is never taken for a posted card, whatever its file is called (feedKinds.ts)
    const files = [...(e.target.files ?? [])].map(f => (/^card\.[a-z0-9]+$/i.test(f.name) ? new File([f], `photo-${f.name}`, { type: f.type }) : f));
    e.target.value = '';
    await addFiles(files);
  };

  const addFiles = async (files: File[]) => {
    setMediaError(null);
    if (!files.length) return;
    const room = maxMedia - mediaRef.current.length;
    if (files.length > room) setMediaError(t.tooMany(maxMedia));
    const added: MediaItem[] = [];
    for (const file of files.slice(0, Math.max(0, room))) {
      const bad = fileProblem(file) ?? (kindOf(file) === 'video' ? await videoProblem(file) : null);
      if (bad) {
        setMediaError(bad);
        continue;
      }
      added.push({
        key: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        file,
        kind: kindOf(file),
        previewUrl: URL.createObjectURL(file),
        thumbDataUrl: null,
        status: 'uploading',
        path: null,
        url: null,
        thumbPath: null,
        thumbUrl: null,
        alt: '',
        aspect: 'original',
      });
    }
    if (!added.length) return;
    const base = mediaRef.current.length;
    setMedia(list => [...list, ...added]);
    setSelected(s => s ?? added[0].key);
    added.forEach((m, i) => void startUpload(m, base + i));
  };
  const addFilesRef = useRef(addFiles);
  addFilesRef.current = addFiles;

  // Reorder tracks items by value identity: give it the stable keys, not the item objects that every crop or alt
  // edit replaces
  const reorder = (keys: string[]) => setMedia(list => keys.map(k => list.find(m => m.key === k)).filter((m): m is MediaItem => !!m));

  const removeItem = (key: string) => {
    const item = mediaRef.current.find(m => m.key === key);
    if (!item) return;
    URL.revokeObjectURL(item.previewUrl);
    void removeUploads([item]);
    const rest = mediaRef.current.filter(m => m.key !== key);
    setMedia(rest);
    if (selected === key) setSelected(rest[0]?.key ?? null);
  };

  const sel = media.find(m => m.key === selected) ?? media[0] ?? null;
  const selIndex = sel ? media.indexOf(sel) + 1 : 0;

  // legal sprint A5: blur plates / faces. The photo is prepared again with the areas baked in and uploaded; the
  // earlier (unblurred) upload is deleted only after the blurred one is stored. A failed re-upload marks the item
  // failed, so the post cannot go out unblurred.
  const [blurKey, setBlurKey] = useState<string | null>(null);
  const blurTarget = sel && sel.kind === 'image' ? sel : media.find(m => m.kind === 'image') ?? null;
  const blurItem = blurKey ? media.find(m => m.key === blurKey) ?? null : null;
  const applyBlur = async (key: string, rects: BlurRect[]) => {
    setBlurKey(null);
    const item = mediaRef.current.find(m => m.key === key);
    if (!item) return;
    const index = mediaRef.current.indexOf(item);
    const before = { ...item };
    patch(key, { blur: rects, status: 'uploading' });
    try {
      const res = await uploadItem(user.id, { ...item, blur: rects }, index);
      patch(key, { ...res, blur: rects, status: 'done' });
      if (before.path && before.path !== res.path) void removeUploads([before]);
    } catch {
      patch(key, { blur: rects, status: 'failed' });
      toast(t.blurFailed, 'error');
    }
  };
  const uploadingIndex = media.findIndex(m => m.status === 'uploading');
  const failed = media.filter(m => m.status === 'failed').length;
  const helper =
    failed > 0
      ? t.failedItems(failed)
      : uploadingIndex >= 0
        ? `${t.uploading(uploadingIndex + 1, media.length)}${extras && media.length > 1 ? ` ${t.reorder}` : ''}`
        : media.length > 0
          ? `${t.uploaded(media.length)}${extras && media.length > 1 ? ` ${t.reorder}` : ''}`
          : null;

  // ── caption suggestions ──
  const token = tokenAt(caption, caret);
  const tags = token?.kind === '#' ? tagSuggestions(garage, token.query) : [];
  useEffect(() => {
    if (token?.kind !== '@' || !signedIn) {
      setMentions([]);
      return;
    }
    let alive = true;
    const id = window.setTimeout(() => void mentionSuggestions(token.query, user.id).then(r => alive && setMentions(r)), 200);
    return () => {
      alive = false;
      window.clearTimeout(id);
    };
  }, [token?.kind, token?.query, signedIn, user.id]);
  // only while typing in the caption, and not for a tag that is already complete
  const suggestions = !typing || !token ? [] : (token.kind === '@' ? mentions.map(h => `@${h}`) : tags.map(x => `#${x}`)).filter(x => x.slice(1) !== token.query);

  const insert = (value: string) => {
    if (!token) return;
    const next = `${caption.slice(0, token.start)}${value} ${caption.slice(caret)}`;
    const pos = token.start + value.length + 1;
    pendingCaret.current = pos;
    setCaption(next);
    setCaret(pos);
  };
  // put the caret after the inserted word as soon as React has written the text (not a frame later, when typed
  // characters could already have landed before it)
  const pendingCaret = useRef<number | null>(null);
  useLayoutEffect(() => {
    const pos = pendingCaret.current;
    if (pos === null || !textRef.current) return;
    pendingCaret.current = null;
    textRef.current.focus();
    textRef.current.setSelectionRange(pos, pos);
  }, [caption]);

  // ── post / draft / discard ──
  const finish = () => {
    reset();
    onClose();
  };

  const post = async () => {
    if (problem || posting) return;
    // legal sprint A8: the Terms / Community Guidelines version the server requires must be accepted first
    if (!(await ensureTermsAccepted())) return;
    setPosting(true);
    setPostError(null);
    try {
      const feedPost = await publishPost({ user, media, caption, car: notInGarage ? null : car, options, location: { mode: locationMode, label: location.label }, extras });
      const s = useApexStore.getState();
      useApexStore.setState({ feedPosts: [feedPost, ...s.feedPosts.filter(p => p.id !== feedPost.id)] });
      clearDraft(user.id);
      toast(t.posted, 'success');
      finish();
    } catch {
      setPostError(t.postFailed);
    } finally {
      setPosting(false);
    }
  };

  const keepDraft = () => {
    saveDraft(user.id, { caption, carId, notInGarage, options });
    void removeUploads(mediaRef.current);
    setConfirmOpen(false);
    toast(t.draftSaved, 'success');
    finish();
  };

  const discard = () => {
    clearDraft(user.id);
    void removeUploads(mediaRef.current);
    setConfirmOpen(false);
    finish();
  };

  const setOpt = <K extends keyof ComposerOptions>(k: K, v: ComposerOptions[K]) => setOptions(o => ({ ...o, [k]: v }));
  const tier = car ? tierOf(car) : null;
  const tierName = tier ? tier.charAt(0).toUpperCase() + tier.slice(1) : '';
  const canPost = !problem && !posting;

  const tile = (m: MediaItem, i: number) => (
    <div className="cp-tile" data-testid="cp-tile" data-status={m.status} data-selected={sel?.key === m.key || undefined}>
      <button type="button" className="cp-tile-hit" aria-label={t.select(i + 1)} aria-pressed={sel?.key === m.key} onClick={() => (m.status === 'failed' ? void startUpload(m, i) : setSelected(m.key))}>
        {m.kind === 'video' ? <video src={m.previewUrl} muted playsInline preload="metadata" /> : <img src={m.previewUrl} alt="" decoding="async" />}
        {m.status === 'uploading' && (
          <span className="cp-bar" aria-hidden="true">
            <i />
          </span>
        )}
        {m.status === 'failed' && <span className="cp-failed">{t.retryItem}</span>}
      </button>
      <button type="button" className="cp-x" data-testid="cp-remove" aria-label={t.remove(i + 1)} onClick={() => removeItem(m.key)}>
        <svg width="12" height="12" viewBox="0 0 24 24" {...stroke} strokeWidth={2}>
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </div>
  );

  return createPortal(
    <UiRoot className="cp-root">
      <ToastHost />
      <AnimatePresence>
        {open && (
          <motion.div
            key="scrim"
            className="cp-scrim"
            aria-hidden="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: 0.2, ease: EASE_OUT } }}
            exit={{ opacity: 0, transition: { duration: 0.2, ease: EASE_IN } }}
          />
        )}
        {open && (
          <motion.div
            key="sheet"
            ref={ref}
            role="dialog"
            aria-modal="true"
            aria-labelledby="cp-title"
            tabIndex={-1}
            className="cp-sheet"
            data-testid="composer"
            data-extras={extras || undefined}
            initial={{ y: '100%' }}
            animate={{ y: 0, transition: { duration: 0.25, ease: EASE_OUT } }}
            exit={{ y: '100%', transition: { duration: 0.2, ease: EASE_IN } }}
          >
            <header className="cp-top">
              <button type="button" className="cp-icon ui-press" data-testid="cp-close" aria-label={t.close} onClick={requestClose}>
                <svg width="22" height="22" viewBox="0 0 24 24" {...stroke}>
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
              <h2 id="cp-title" className="cp-h">{t.title}</h2>
              <button type="button" className="cp-pill ui-press" data-testid="cp-post-top" disabled={!canPost} onClick={() => void post()}>
                {posting ? t.posting : t.post}
              </button>
            </header>

            <div className="cp-body">
              {notice && <p className="cp-notice" data-testid="cp-notice">{notice}</p>}
              {!signedIn && <p className="cp-notice" data-testid="cp-signin">{t.signIn}</p>}

              <section aria-labelledby="cp-media-l">
                <div className="cp-cap" id="cp-media-l">{t.media(media.length, maxMedia)}</div>
                <div className="cp-media">
                  {extras ? (
                    <Reorder.Group axis="x" values={media.map(m => m.key)} onReorder={reorder} className="cp-reorder" as="div">
                      {media.map((m, i) => (
                        <Reorder.Item key={m.key} value={m.key} as="div" className="cp-item">
                          {tile(m, i)}
                        </Reorder.Item>
                      ))}
                    </Reorder.Group>
                  ) : (
                    media.map((m, i) => (
                      <div key={m.key} className="cp-item">
                        {tile(m, i)}
                      </div>
                    ))
                  )}
                  {media.length < maxMedia && (
                    <button type="button" className="cp-add ui-press" data-testid="cp-add" aria-label={t.addLabel} disabled={!signedIn} onClick={() => fileRef.current?.click()}>
                      <svg width="22" height="22" viewBox="0 0 24 24" {...stroke}>
                        <path d="M12 5v14M5 12h14" />
                      </svg>
                      <span>{t.add}</span>
                    </button>
                  )}
                  <input ref={fileRef} type="file" accept={ACCEPT} multiple={extras} hidden data-testid="cp-file" onChange={onPick} />
                </div>
                {blurTarget && (
                  <button
                    type="button"
                    className="cp-chip ui-press cp-blur-btn"
                    data-testid="cp-blur"
                    disabled={blurTarget.status === 'uploading'}
                    onClick={() => setBlurKey(blurTarget.key)}
                  >
                    {blurTarget.status === 'uploading' && blurTarget.blur?.length ? t.blurring : blurTarget.blur?.length ? t.blurEdit(blurTarget.blur.length) : t.blurButton}
                  </button>
                )}
                {helper && <div className="cp-help" data-testid="cp-helper">{helper}</div>}
                {mediaError && <div className="cp-err" role="alert" data-testid="cp-media-error">{mediaError}</div>}
                {extras && sel && (
                  <div className="cp-chips" role="radiogroup" aria-label={`${t.aspectGroup} ${selIndex}`}>
                    {ASPECTS.map(a => (
                      <button key={a} type="button" role="radio" aria-checked={sel.aspect === a} className="cp-chip ui-press" onClick={() => patch(sel.key, { aspect: a })}>
                        {t.aspect[a]}
                      </button>
                    ))}
                  </div>
                )}
              </section>

              <section className="cp-sec" aria-labelledby="cp-cap-l">
                <label className="cp-cap" id="cp-cap-l" htmlFor="cp-caption">{t.caption}</label>
                <div className="cp-text">
                  <div className="cp-hl" ref={hlRef} aria-hidden="true">
                    {highlight(caption)}
                    {'\n'}
                  </div>
                  <textarea
                    id="cp-caption"
                    ref={textRef}
                    data-testid="cp-caption"
                    value={caption}
                    placeholder={t.captionPlaceholder}
                    aria-describedby="cp-count"
                    aria-invalid={caption.length > CAPTION_MAX || undefined}
                    onChange={e => {
                      setCaption(e.target.value);
                      setCaret(e.target.selectionStart ?? e.target.value.length);
                    }}
                    onSelect={e => setCaret((e.target as HTMLTextAreaElement).selectionStart ?? 0)}
                    onFocus={() => setTyping(true)}
                    onBlur={() => setTyping(false)}
                    onScroll={e => {
                      if (hlRef.current) hlRef.current.scrollTop = (e.target as HTMLTextAreaElement).scrollTop;
                    }}
                  />
                </div>
                {suggestions.length > 0 && (
                  <div className="cp-sugg" role="listbox" aria-label={t.suggestions} data-testid="cp-suggestions">
                    {suggestions.map(s => (
                      <button key={s} type="button" role="option" aria-selected={false} className="cp-chip ui-press" onMouseDown={e => e.preventDefault()} onClick={() => insert(s)}>
                        {s}
                      </button>
                    ))}
                  </div>
                )}
                <div className={caption.length > CAPTION_MAX ? 'cp-count cp-count--bad' : 'cp-count'} id="cp-count" data-testid="cp-count" aria-live="polite">
                  {t.counter(caption.length)}
                </div>
              </section>

              <section className="cp-sec" aria-labelledby="cp-car-l">
                <div className="cp-cap" id="cp-car-l">{t.tagCar}</div>
                <button type="button" className="cp-car ui-press" data-testid="cp-car" onClick={() => setPickerOpen(true)}>
                  {car && !notInGarage ? (
                    <>
                      <span className="cp-mini" style={{ '--tier': tokens.rarity[tierOf(car)] } as CSSProperties} aria-hidden="true">
                        {car.imageUrl ? <img src={car.imageUrl} alt="" loading="lazy" decoding="async" /> : null}
                      </span>
                      <span className="cp-car-t">
                        <span className="cp-car-h">{[car.make, car.model].filter(Boolean).join(' ')}</span>
                        <span className="cp-tier" style={{ '--tier': tokens.rarity[tierOf(car)] } as CSSProperties}>{tierName}</span>
                      </span>
                      <span className="cp-change">{t.change}</span>
                    </>
                  ) : (
                    <>
                      <span className="cp-car-t">
                        <span className="cp-car-h">{notInGarage ? t.notInGarage : t.chooseCar}</span>
                        {notInGarage && <span className="cp-sub">{t.notInGarageSub}</span>}
                      </span>
                      <span className="cp-change">{notInGarage ? t.change : ''}</span>
                    </>
                  )}
                </button>
              </section>

              {extras && (
                <section className="cp-sec" aria-labelledby="cp-opt-l">
                  <div className="cp-cap" id="cp-opt-l">{t.options}</div>
                  <div className="cp-row">
                    <div className="cp-row-t">
                      <div id="cp-loc-l">{t.showLocation}</div>
                      <div className="cp-sub" data-testid="cp-location-text">{location.text}</div>
                    </div>
                    <Toggle aria-labelledby="cp-loc-l" data-testid="cp-location" checked={location.available && options.showLocation} disabled={!location.available} onChange={v => setOpt('showLocation', v)} />
                  </div>
                  <div className="cp-row">
                    <div className="cp-row-t">
                      <div id="cp-share-l">{t.allowSharing}</div>
                    </div>
                    <Toggle aria-labelledby="cp-share-l" data-testid="cp-sharing" checked={options.allowSharing} onChange={v => setOpt('allowSharing', v)} />
                  </div>
                  <div className="cp-row cp-row--col">
                    <div>{t.whoComments}</div>
                    <Segmented
                      layout="fill"
                      aria-label={t.whoComments}
                      className="cp-seg"
                      options={(['everyone', 'friends', 'nobody'] as const).map(v => ({ value: v, label: t.commentOptions[v] }))}
                      value={options.commentPolicy}
                      onChange={v => setOpt('commentPolicy', v)}
                    />
                  </div>
                  <div className="cp-row cp-row--col">
                    <div>{t.visibility}</div>
                    <Segmented
                      layout="fill"
                      aria-label={t.visibility}
                      className="cp-seg"
                      options={(['public', 'friends'] as const).map(v => ({ value: v, label: t.visibilityOptions[v] }))}
                      value={options.visibility}
                      onChange={v => setOpt('visibility', v)}
                    />
                  </div>
                  {sel && (
                    <div className="cp-row cp-row--col">
                      <label htmlFor="cp-alt">
                        {t.altText} <span className="cp-sub cp-inline">{t.altFor(selIndex, sel.kind)}</span>
                      </label>
                      <input
                        id="cp-alt"
                        className="cp-input"
                        data-testid="cp-alt"
                        value={sel.alt}
                        maxLength={ALT_MAX}
                        placeholder={t.altPlaceholder}
                        onChange={e => patch(sel.key, { alt: e.target.value })}
                      />
                    </div>
                  )}
                </section>
              )}

              {media.length > 0 && (
                <div className="cp-row" data-testid="cp-safety-row">
                  <div className="cp-row-t">
                    <div id="cp-safety-l">{t.safetyCheck}</div>
                    <div className="cp-sub">{t.safetyCheckSub}</div>
                  </div>
                  <Toggle aria-labelledby="cp-safety-l" data-testid="cp-safety" checked={safetyOk} onChange={setSafetyOk} />
                </div>
              )}
              <div className="cp-foot">
                <Button variant="outline" size="lg" className="cp-draft" data-testid="cp-save-draft" disabled={posting} onClick={keepDraft}>
                  {t.saveDraft}
                </Button>
                <Button variant="primary" size="lg" className="cp-post" data-testid="cp-post" disabled={!canPost} status={posting ? 'loading' : 'idle'} onClick={() => void post()}>
                  {t.post}
                </Button>
              </div>
              {(postError || (problem && media.length > 0)) && (
                <p className={postError ? 'cp-err' : 'cp-help'} role={postError ? 'alert' : 'status'} data-testid="cp-problem">
                  {postError || problem}
                </p>
              )}
              <div style={{ height: 40 }} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <Sheet open={open && pickerOpen} onClose={() => setPickerOpen(false)} labelledBy="cp-pick-l">
        <div className="cp-pick" data-testid="cp-picker">
          <h3 id="cp-pick-l" className="cp-cap">{t.tagCar}</h3>
          <button
            type="button"
            className="cp-pick-row ui-press"
            aria-pressed={notInGarage}
            onClick={() => {
              setNotInGarage(true);
              setCarId(null);
              setPickerOpen(false);
            }}
          >
            <span className="cp-car-t">
              <span>{t.notInGarage}</span>
              <span className="cp-sub">{t.notInGarageSub}</span>
            </span>
          </button>
          {garage.length === 0 && <p className="cp-help">{t.noCards}</p>}
          {garage.map(c => {
            const linkable = isValidUuid(c.id);
            const tr = tierOf(c);
            return (
              <button
                key={c.id}
                type="button"
                className="cp-pick-row ui-press"
                data-testid="cp-pick-card"
                aria-pressed={carId === c.id && !notInGarage}
                disabled={!linkable}
                onClick={() => {
                  setCarId(c.id);
                  setNotInGarage(false);
                  setPickerOpen(false);
                }}
              >
                <span className="cp-mini" style={{ '--tier': tokens.rarity[tr] } as CSSProperties} aria-hidden="true">
                  {c.imageUrl ? <img src={c.imageUrl} alt="" loading="lazy" decoding="async" /> : null}
                </span>
                <span className="cp-car-t">
                  <span>{[c.make, c.model].filter(Boolean).join(' ')}</span>
                  <span className="cp-sub">{linkable ? tr.charAt(0).toUpperCase() + tr.slice(1) : t.notSaved}</span>
                </span>
              </button>
            );
          })}
        </div>
      </Sheet>

      <Modal open={open && confirmOpen} onClose={() => setConfirmOpen(false)} labelledBy="cp-discard-l">
        <div className="cp-confirm" data-testid="cp-confirm">
          <h3 id="cp-discard-l" className="cp-h">{t.discardTitle}</h3>
          <p className="cp-sub">{t.discardBody}</p>
          <Button variant="primary" block data-testid="cp-confirm-draft" onClick={keepDraft}>{t.saveDraft}</Button>
          <Button variant="outline" block data-testid="cp-confirm-discard" onClick={discard}>{t.discard}</Button>
          <Button variant="outline" block data-testid="cp-confirm-keep" onClick={() => setConfirmOpen(false)}>{t.keepEditing}</Button>
        </div>
      </Modal>
      {open && blurItem && (
        <BlurEditor src={blurItem.previewUrl} initial={blurItem.blur ?? []} onCancel={() => setBlurKey(null)} onApply={rects => void applyBlur(blurItem.key, rects)} />
      )}
    </UiRoot>,
    document.body,
  );
}
