import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Send, Heart, MessageSquare, Flag } from 'lucide-react';
import { useApexStore } from '../../store/useApexStore';
import { DEFAULT_AVATAR, avatarSrc } from '../../utils/avatar';
import { ensureTermsAccepted } from '../../features/legal/termsGate';
import type { FeedPost, PostComment } from '../../types/apex';
import { RARITY_CONFIG } from '../../utils/rarity';
import { sounds } from '../../utils/audio';
import { supabase } from '../../lib/supabase';
import { CommentRowSkeleton } from '../common/Skeleton';
import { ModerationModal } from '../moderation/ModerationModal';

interface CommentsModalProps {
  post: FeedPost | null;
  onClose: () => void;
  onOpenProfile?: (userId: string, username: string) => void;
}

export const CommentsModal: React.FC<CommentsModalProps> = ({
  post,
  onClose,
  onOpenProfile
}) => {
  const user = useApexStore(s => s.user);
  const addCommentToPost = useApexStore(s => s.addCommentToPost);
  const toggleLikeComment = useApexStore(s => s.toggleLikeComment);

  const [commentText, setCommentText] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [remoteComments, setRemoteComments] = useState<PostComment[]>([]);
  const [isLoadingComments, setIsLoadingComments] = useState(false);
  const [keyboardOffset, setKeyboardOffset] = useState(0);
  const [moderatingComment, setModeratingComment] = useState<PostComment | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const commentsEndRef = useRef<HTMLDivElement>(null);

  // ─── 1. FETCH COMMENTS FROM SUPABASE WITH LOCAL STORE FALLBACK ───
  useEffect(() => {
    if (!post?.id) {
      setRemoteComments([]);
      return;
    }

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(post.id);

    // Load locally saved comments for this post if any
    try {
      const cached = localStorage.getItem(`apex_comments_${post.id}`);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setRemoteComments(parsed);
        }
      } else {
        setRemoteComments(post.comments || []);
      }
    } catch {
      setRemoteComments(post.comments || []);
    }

    let isMounted = true;
    let realtimeChannel: any = null;

    if (!isUuid) {
      // Sample post — non-UUID post ID, fully served by local state/localStorage
      setIsLoadingComments(false);
      return;
    }

    setIsLoadingComments(true);

    const fetchComments = async () => {
      try {
        const { data, error } = await supabase
          .from('post_comments')
          .select(`
            id, content, likes_count, created_at,
            profiles ( id, username, avatar_url, level )
          `)
          .eq('post_id', post.id)
          .order('created_at', { ascending: true });

        if (error) {
          console.warn('Could not fetch remote comments:', error.message);
          return;
        }

        if (isMounted && data && data.length > 0) {
          const mapped: PostComment[] = data.map((c: any) => ({
            id: c.id,
            user: {
              id: c.profiles?.id || 'unknown',
              username: c.profiles?.username || 'spotter',
              avatarUrl: avatarSrc(c.profiles?.avatar_url),
              level: c.profiles?.level || 1
            },
            text: c.content,
            createdAt: new Date(c.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            likesCount: c.likes_count || 0,
            isLiked: false
          }));
          setRemoteComments(mapped);
          try {
            localStorage.setItem(`apex_comments_${post.id}`, JSON.stringify(mapped));
          } catch {}
        }
      } catch (e) {
        console.warn('Comments fetch error:', e);
      } finally {
        if (isMounted) setIsLoadingComments(false);
      }
    };

    fetchComments();

    // ─── Real-Time Comment Delivery via Supabase Realtime ───
    realtimeChannel = supabase
      .channel(`post_comments_${post.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'post_comments',
          filter: `post_id=eq.${post.id}`
        },
        async (payload) => {
          const newRow = payload.new as any;
          if (!newRow || !isMounted) return;

          setRemoteComments(prev => {
            // Avoid duplicate rendering
            if (prev.some(c => c.id === newRow.id || (c.text === newRow.content && c.user.id === newRow.user_id))) {
              return prev.map(c => (c.text === newRow.content && c.user.id === newRow.user_id) ? { ...c, id: newRow.id } : c);
            }

            const incoming: PostComment = {
              id: newRow.id,
              user: {
                id: newRow.user_id,
                username: 'spotter',
                avatarUrl: DEFAULT_AVATAR,
                level: 1
              },
              text: newRow.content,
              createdAt: 'Just now',
              likesCount: newRow.likes_count || 0,
              isLiked: false
            };

            // Enrich author profile metadata asynchronously
            supabase
              .from('profiles')
              .select('username, avatar_url, level')
              .eq('id', newRow.user_id)
              .single()
              .then(({ data: prof }) => {
                if (prof && isMounted) {
                  setRemoteComments(curr => curr.map(item => item.id === newRow.id ? {
                    ...item,
                    user: {
                      ...item.user,
                      username: prof.username || item.user.username,
                      avatarUrl: prof.avatar_url || item.user.avatarUrl,
                      level: prof.level || item.user.level
                    }
                  } : item));
                }
              });

            return [...prev, incoming];
          });
        }
      )
      .subscribe();

    return () => {
      isMounted = false;
      if (realtimeChannel) {
        supabase.removeChannel(realtimeChannel);
      }
    };
  }, [post?.id]);

  // ─── 2. VIRTUAL KEYBOARD & SAFE AREA INSETS (VISUAL VIEWPORT) ───
  useEffect(() => {
    if (!post) return;

    let rafId: number | null = null;
    const handleViewportChange = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        if (!window.visualViewport) return;
        const vv = window.visualViewport;
        // Calculate how much the keyboard is pushing up
        const offset = window.innerHeight - (vv.height + vv.offsetTop);
        setKeyboardOffset(Math.max(0, offset));
      });
    };

    window.visualViewport?.addEventListener('resize', handleViewportChange, { passive: true });
    window.visualViewport?.addEventListener('scroll', handleViewportChange, { passive: true });

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.visualViewport?.removeEventListener('resize', handleViewportChange);
      window.visualViewport?.removeEventListener('scroll', handleViewportChange);
    };
  }, [post]);

  // ─── 3. HARDWARE BACK BUTTON & ESCAPE KEY DISMISSAL ───
  useEffect(() => {
    if (!post) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (document.activeElement === inputRef.current) {
          inputRef.current?.blur();
        } else {
          onClose();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [post, onClose]);

  // ─── 4. COMMENT SUBMISSION HANDLER ───
  const handleSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanText = commentText.trim();
    if (!cleanText || isSubmitting || !post) return;
    // legal sprint A8: accept the required Terms version first (the server refuses comments without it)
    if (!(await ensureTermsAccepted())) return;

    sounds.playXpPop();
    setIsSubmitting(true);
    setCommentText('');

    // Optimistic comment
    const optimisticComment: PostComment = {
      id: `temp-${Date.now()}`,
      user: {
        id: user.id,
        username: user.username || 'driver',
        avatarUrl: user.avatarUrl,
        level: user.level || 1
      },
      text: cleanText,
      createdAt: 'Just now',
      likesCount: 0,
      isLiked: false
    };

    setRemoteComments(prev => [...prev, optimisticComment]);
    addCommentToPost(post.id, cleanText);

    // Scroll to bottom smoothly
    setTimeout(() => {
      commentsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, 100);

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(post.id);

    if (!isUuid) {
      // Local/sample post persistence
      try {
        const updated = [...remoteComments, optimisticComment];
        localStorage.setItem(`apex_comments_${post.id}`, JSON.stringify(updated));
      } catch {}
      setIsSubmitting(false);
      return;
    }

    try {
      // Server-authoritative insertion
      const { data, error } = await supabase
        .from('post_comments')
        .insert([{
          post_id: post.id,
          user_id: user.id,
          content: cleanText,
          likes_count: 0
        }])
        .select('id, created_at')
        .single();

      if (error) {
        console.warn('Server comment persistence error:', error.message);
        // Rollback optimistic comment on network or authorization failure
        setRemoteComments(prev => prev.filter(c => c.id !== optimisticComment.id));
        setCommentText(cleanText); // Restore input so user doesn't lose text
      } else if (data) {
        // Update temp ID with authoritative DB ID
        setRemoteComments(prev => {
          const updated = prev.map(c => c.id === optimisticComment.id ? { ...c, id: data.id } : c);
          try {
            localStorage.setItem(`apex_comments_${post.id}`, JSON.stringify(updated));
          } catch {}
          return updated;
        });
      }
    } catch (err) {
      console.warn('Network error saving comment:', err);
      // Rollback optimistic comment on catch
      setRemoteComments(prev => prev.filter(c => c.id !== optimisticComment.id));
      setCommentText(cleanText);
    } finally {
      setIsSubmitting(false);
    }
  }, [commentText, isSubmitting, post, user, addCommentToPost, remoteComments]);

  if (!post) return null;

  const rarityConf = post.card?.rarity ? (RARITY_CONFIG[post.card.rarity] || RARITY_CONFIG.rare) : RARITY_CONFIG.rare;
  const postThumbnail = post.card?.imageUrl || post.thumbnailUrl || post.mediaUrl || 'https://images.unsplash.com/photo-1503376780353-7e6692767b70?w=200&fit=crop';
  const postTitle = post.card ? `${post.card.make} ${post.card.model}` : (post.caption ? post.caption.slice(0, 32) : 'Apex Spot');

  const content = (
    <AnimatePresence>
      <div 
        className="fixed inset-0 z-[100] flex flex-col justify-end select-none pointer-events-auto" 
        style={{ fontFamily: "'Apex Manrope', sans-serif" }}
      >
        {/* Backdrop dismiss */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          onClick={() => {
            if (document.activeElement === inputRef.current) {
              inputRef.current?.blur();
            }
            onClose();
          }}
          className="absolute inset-0 bg-[var(--apex-bg)]"
          style={{ willChange: 'opacity' }}
        />

        {/* Bottom Sheet Container */}
        <motion.div
          initial={{ y: '100%' }}
          animate={{ y: 0 }}
          exit={{ y: '100%' }}
          transition={{ type: 'spring', damping: 32, stiffness: 350, mass: 0.7 }}
          className="relative z-10 w-full max-w-lg mx-auto bg-[var(--apex-surface)] border-t border-x border-[var(--apex-line)] rounded-t-[28px] flex flex-col overflow-hidden"
          style={{
            height: '90dvh',
            maxHeight: '92dvh',
            marginBottom: `${keyboardOffset}px`,
            willChange: 'transform',
            transition: keyboardOffset > 0 ? 'none' : 'margin-bottom 0.2s cubic-bezier(0.16, 1, 0.3, 1)'
          }}
        >
          {/* Top Drag Indicator Notch */}
          <div className="pt-2.5 pb-1 flex justify-center bg-[var(--apex-surface)]">
            <div className="w-10 h-1 rounded-full bg-[var(--apex-surface)]" />
          </div>

          {/* Sheet Header */}
          <div className="px-4 py-3 border-b border-[var(--apex-line)] flex items-center justify-between bg-[var(--apex-surface)] shrink-0">
            <div className="flex items-center gap-2">
              <div 
                className="w-8 h-8 rounded-xl flex items-center justify-center border border-[var(--apex-line)]"
                style={{ backgroundColor: 'rgba(232, 184, 75,0.15)' }}
              >
                <MessageSquare className="w-4 h-4 text-[var(--apex-text)]" />
              </div>
              <div>
                <h3 className="font-display text-base font-bold text-[var(--apex-text)] tracking-wide flex items-center gap-2">
                  <span>SPOTTER DISCUSSION</span>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--apex-surface)] text-[var(--apex-muted)] font-apex-ui">
                    {remoteComments.length}
                  </span>
                </h3>
              </div>
            </div>
            <button
              onClick={onClose}
              aria-label="Close comments"
              className="w-8 h-8 rounded-full bg-[var(--apex-surface)] hover:bg-[var(--apex-surface)] active:scale-95 text-[var(--apex-muted)] hover:text-[var(--apex-text)] flex items-center justify-center transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Post Summary Preview Banner */}
          <div className="px-4 py-2.5 bg-[var(--apex-surface)] border-b border-[var(--apex-line)] flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 overflow-hidden">
              <img
                src={postThumbnail}
                alt={postTitle}
                className="w-11 h-11 rounded-xl object-cover border border-[var(--apex-line)] shrink-0"
              />
              <div className="truncate">
                <h4 className="font-bold text-xs text-[var(--apex-text)] truncate">{postTitle}</h4>
                <div className="flex items-center gap-1.5 text-[11px] text-[var(--apex-muted)]">
                  <span>Spotted by</span>
                  <button
                    onClick={() => onOpenProfile?.(post.user.id, post.user.username)}
                    className="font-semibold text-[var(--apex-muted)] hover:text-[var(--apex-text)] underline underline-offset-2 transition-colors truncate"
                  >
                    @{post.user.username}
                  </button>
                </div>
              </div>
            </div>

            {post.card && (
              <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${rarityConf.badgeBg}`}>
                {rarityConf.label.toUpperCase()}
              </span>
            )}
          </div>

          {/* Scrollable Comments Stream */}
          <div 
            className="flex-1 min-h-0 p-4 overflow-y-auto space-y-3 overscroll-contain no-scrollbar"
            tabIndex={0}
          >
            {(() => {
              const visibleComments = remoteComments.filter(c => !(user?.blockedUsers || []).includes(c.user.id));
              if (isLoadingComments && visibleComments.length === 0) {
                return (
                  <div className="space-y-4 py-2">
                    <CommentRowSkeleton />
                    <CommentRowSkeleton />
                    <CommentRowSkeleton />
                  </div>
                );
              }
              if (visibleComments.length === 0) {
                return (
                  <div className="text-center py-16 text-[var(--apex-muted)] space-y-2.5">
                    <div className="w-12 h-12 rounded-2xl bg-[var(--apex-surface)] border border-[var(--apex-line)] flex items-center justify-center mx-auto text-[var(--apex-muted)]">
                      <MessageSquare className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="font-display text-sm font-bold text-[var(--apex-text)] tracking-wide">NO DISCUSSION YET</p>
                      <p className="text-xs text-[var(--apex-muted)] max-w-xs mx-auto mt-0.5">Start the conversation on this spot.</p>
                    </div>
                  </div>
                );
              }
              return visibleComments.map((c) => (
                <div 
                  key={c.id} 
                  className="p-3 rounded-2xl bg-[var(--apex-surface)] border border-[var(--apex-line)] space-y-2 transition-all"
                >
                  <div className="flex items-center justify-between">
                    <button
                      onClick={() => onOpenProfile?.(c.user.id, c.user.username)}
                      className="flex items-center gap-2 text-left group"
                    >
                      <img 
                        src={avatarSrc(c.user.avatarUrl)}
                        alt={c.user.username} 
                        className="w-7 h-7 rounded-full object-cover border border-[var(--apex-line)] group-hover:border-[var(--apex-line)] transition-colors" 
                      />
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-[var(--apex-text)] group-hover:text-[var(--apex-text)] transition-colors">
                          @{c.user.username}
                        </span>
                        <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-[var(--apex-surface)] text-[var(--apex-muted)] border border-[var(--apex-line)]">
                          Lvl {c.user.level || 1}
                        </span>
                      </div>
                    </button>

                    <div className="flex items-center gap-2.5">
                      <span className="text-[10px] text-[var(--apex-muted)] font-mono">{c.createdAt}</span>
                      <button
                        onClick={() => toggleLikeComment(post.id, c.id)}
                        className={`p-1.5 rounded-full transition-colors flex items-center gap-1 text-[10px] ${
                          c.isLiked 
                            ? 'text-[var(--apex-text)]' 
                            : 'text-[var(--apex-muted)] hover:text-[var(--apex-muted)]'
                        }`}
                      >
                        <Heart className={`w-3.5 h-3.5 ${c.isLiked ? 'fill-current' : ''}`} />
                        {c.likesCount > 0 && <span>{c.likesCount}</span>}
                      </button>
                      {c.user.id !== user?.id && (
                        <button
                          onClick={() => setModeratingComment(c)}
                          className="p-1 rounded text-[var(--apex-muted)] hover:text-[#8a5a00] transition-colors"
                          title="Report comment"
                        >
                          <Flag className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="text-xs text-[var(--apex-muted)] leading-relaxed pl-9">
                    {c.text}
                  </p>
                </div>
              ));
            })()}
            <div ref={commentsEndRef} />
          </div>

          {/* Bottom Pinned Composer Bar */}
          <form 
            onSubmit={handleSubmit}
            className="p-3 bg-[var(--apex-surface)] border-t border-[var(--apex-line)] flex items-center gap-2.5 shrink-0"
            style={{
              paddingBottom: keyboardOffset > 0 ? '12px' : 'max(14px, env(safe-area-inset-bottom, 14px))'
            }}
          >
            <img
              src={avatarSrc(user.avatarUrl)}
              alt={user.username}
              className="w-8 h-8 rounded-full object-cover border border-[var(--apex-line)] shrink-0"
            />
            <input
              ref={inputRef}
              type="text"
              placeholder={`Add a comment as @${user.username}...`}
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              className="flex-1 bg-[var(--apex-surface)] border border-[var(--apex-line)] rounded-xl px-3.5 py-2.5 text-xs text-[var(--apex-text)] placeholder-[var(--apex-muted)] focus:outline-none focus:border-[var(--apex-line)] focus:ring-1 focus:ring-[#E8B84B] transition-all"
              maxLength={1000}
            />
            <button
              type="submit"
              disabled={!commentText.trim() || isSubmitting}
              className={`w-9 h-9 rounded-xl flex items-center justify-center transition-all active:scale-95 shrink-0 ${
                commentText.trim() && !isSubmitting
                  ? 'bg-[var(--apex-primary)] hover:bg-[var(--apex-primary)] text-[var(--apex-on-primary)] shadow-amber-950/40'
                  : 'bg-[var(--apex-surface)] text-[var(--apex-muted)] cursor-not-allowed'
              }`}
            >
              <Send className={`w-4 h-4 transition-transform ${isSubmitting ? 'translate-x-0.5 -translate-y-0.5 opacity-70' : ''}`} />
            </button>
          </form>
        </motion.div>
      </div>

      {moderatingComment && (
        <ModerationModal
          isOpen={true}
          targetType="comment"
          targetId={moderatingComment.id}
          targetUserId={moderatingComment.user.id}
          targetUsername={moderatingComment.user.username}
          onClose={() => setModeratingComment(null)}
        />
      )}
    </AnimatePresence>
  );

  return createPortal(content, document.body);
};
