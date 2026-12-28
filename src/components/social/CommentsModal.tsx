import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Send, Heart, Flag } from 'lucide-react';
import { useApexStore } from '../../store/useApexStore';
import { DEFAULT_AVATAR, avatarSrc, isStockAvatar } from '../../utils/avatar';
import { ensureTermsAccepted } from '../../features/legal/termsGate';
import type { FeedPost, PostComment } from '../../types/apex';
import { tierLook, tierVars } from '../../features/home/tierLook';
import { sounds } from '../../utils/audio';
import { supabase } from '../../lib/supabase';
import { CommentRowSkeleton } from '../common/Skeleton';
import { ModerationModal } from '../moderation/ModerationModal';
import './comments.css';

/** The person's own photo, or their painted first letter. */
function Face({ name, src }: { name: string; src?: string | null }) {
  return src && !isStockAvatar(src) ? <img className="cm-pic" src={src} alt="" /> : <span className="cm-pic" aria-hidden="true">{(name || '?').charAt(0)}</span>;
}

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

  const postThumbnail = post.card?.imageUrl || post.thumbnailUrl || post.mediaUrl || 'https://images.unsplash.com/photo-1503376780353-7e6692767b70?w=200&fit=crop';
  const postTitle = post.card ? `${post.card.make} ${post.card.model}` : (post.caption ? post.caption.slice(0, 32) : 'Apex Spot');

  const blocked = user?.blockedUsers || [];
  const visible = remoteComments.filter(c => !blocked.includes(c.user.id));

  const content = (
    <>
    <AnimatePresence>
      <div className="cm street" data-testid="comments-sheet">
        {/* Backdrop dismiss */}
        <motion.div
          className="cm-shade"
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
        />

        <motion.div
          className="cm-sheet"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cm-title"
          initial={{ y: '100%' }}
          animate={{ y: 0 }}
          exit={{ y: '100%' }}
          transition={{ type: 'spring', damping: 32, stiffness: 350, mass: 0.7 }}
          style={{
            marginBottom: `${keyboardOffset}px`,
            willChange: 'transform',
            transition: keyboardOffset > 0 ? 'none' : 'margin-bottom 0.2s cubic-bezier(0.16, 1, 0.3, 1)'
          }}
        >
          <div className="cm-grip" aria-hidden="true" />
          <div className="cm-top">
            <h3 id="cm-title">
              <span>SPOTTER DISCUSSION</span>
              <span className="cm-count">{remoteComments.length}</span>
            </h3>
            <button type="button" className="cm-x" onClick={onClose} aria-label="Close comments">
              <X aria-hidden="true" />
            </button>
          </div>

          {/* The post these comments belong to */}
          <div className="cm-post">
            <img src={postThumbnail} alt={postTitle} />
            <div>
              <h4>{postTitle}</h4>
              <p>
                Spotted by{' '}
                <button type="button" onClick={() => onOpenProfile?.(post.user.id, post.user.username)}>
                  @{post.user.username}
                </button>
              </p>
            </div>
            {post.card && (
              <span className="cm-tier" style={tierVars(post.card.rarity)}>
                {tierLook(post.card.rarity).tier}
              </span>
            )}
          </div>

          <div className="cm-list" tabIndex={0}>
            {isLoadingComments && visible.length === 0 ? (
              <>
                <CommentRowSkeleton />
                <CommentRowSkeleton />
                <CommentRowSkeleton />
              </>
            ) : visible.length === 0 ? (
              <div className="cm-none">
                <b>NO DISCUSSION YET</b>
                <span>Start the conversation on this spot.</span>
              </div>
            ) : (
              visible.map(c => (
                <div key={c.id} className="cm-row" data-testid="comment-row">
                  <div className="cm-line">
                    <button type="button" className="cm-who" onClick={() => onOpenProfile?.(c.user.id, c.user.username)}>
                      <Face name={c.user.username} src={c.user.avatarUrl} />
                      <b>@{c.user.username}</b>
                      <small>Lvl {c.user.level || 1}</small>
                    </button>
                    <span className="cm-time">{c.createdAt}</span>
                    <button type="button" className="cm-act" aria-pressed={Boolean(c.isLiked)} aria-label="Like comment" onClick={() => toggleLikeComment(post.id, c.id)}>
                      <Heart aria-hidden="true" />
                      {c.likesCount > 0 && <span>{c.likesCount}</span>}
                    </button>
                    {c.user.id !== user?.id && (
                      <button type="button" className="cm-act" onClick={() => setModeratingComment(c)} title="Report comment" aria-label="Report comment">
                        <Flag aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  <p>{c.text}</p>
                </div>
              ))
            )}
            <div ref={commentsEndRef} />
          </div>

          <form className="cm-bar" onSubmit={handleSubmit} style={keyboardOffset > 0 ? { paddingBottom: 12 } : undefined}>
            <Face name={user.username} src={user.avatarUrl} />
            <input
              ref={inputRef}
              type="text"
              aria-label="Add a comment"
              placeholder={`Add a comment as @${user.username}...`}
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              maxLength={1000}
            />
            <button type="submit" className="cm-send" aria-label="Send comment" disabled={!commentText.trim() || isSubmitting}>
              <Send aria-hidden="true" />
            </button>
          </form>
        </motion.div>
      </div>
    </AnimatePresence>
      {moderatingComment && (
        <ModerationModal
          isOpen={true}
          look="street"
          targetType="comment"
          targetId={moderatingComment.id}
          targetUserId={moderatingComment.user.id}
          targetUsername={moderatingComment.user.username}
          onClose={() => setModeratingComment(null)}
        />
      )}
    </>
  );

  return createPortal(content, document.body);
};
