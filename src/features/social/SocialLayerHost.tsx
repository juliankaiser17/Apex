/**
 * Draws the social layer stack (socialLayers.ts) and hosts the app-wide feed sheets. Mounted once in App, new UI only.
 * - Layers: each screen loads on first use. Another user's profile, the chat and the rank ladder keep their own
 *   frames; the rest use LayerFrame (back top left, title, actions top right).
 * - The post composer ("Share a spot…", the feed upload request) and the share sheet (a post's Share), so they work
 *   from Home, post detail and profiles alike. Each mounts on first use and is then kept, so its toasts outlive it.
 */
import { lazy, Suspense, useEffect, useState } from 'react';
import { useApexStore } from '../../store/useApexStore';
import type { FeedPost } from '../../types/apex';
import { onFeedUploadRequest } from '../header/feedUpload';
import { loadComposer } from '../composer/composerLoader';
import { loadShareSheet, onPostShareRequest } from '../share/shareBridge';
import { useMyRankView } from '../rank/rankClient';
import { refreshInboxUnread } from '../inbox/inboxData';
import { useMotionTip } from '../settings/motionTipState';
import LayerFrame from './LayerFrame';
import { closeLayer, openChat, openProfile, useSocialLayers, type StackedLayer } from './socialLayers';

const PublicProfileScreen = lazy(() => import('../profile/PublicProfileScreen'));
const ChatScreen = lazy(() => import('../chat/ChatScreen'));
const RankBoard = lazy(() => import('../rank/RankBoard'));
const RankLadderScreen = lazy(() => import('../rank/RankLadderScreen'));
const FriendsBoard = lazy(() => import('../friends/FriendsBoard'));
const InboxScreen = lazy(() => import('../inbox/InboxScreen'));
const SearchScreen = lazy(() => import('../search/SearchScreen'));
const PostDetailScreen = lazy(() => import('../post/PostDetailScreen'));
const AllStatsScreen = lazy(() => import('../profile/AllStatsScreen'));
const EditProfileScreen = lazy(() => import('../profile/EditProfileScreen'));
const LooksScreen = lazy(() => import('../looks/LooksScreen'));
const AnimationsPage = lazy(() => import('../settings/AnimationsPage'));
const MotionTip = lazy(() => import('../settings/MotionTip'));
const PostComposerSheet = lazy(loadComposer);
const ShareSheet = lazy(loadShareSheet);

export const layerCopy = {
  rankBoard: 'Leaderboard',
  friends: 'Friends',
  inbox: 'Messages',
  search: 'Search',
  post: 'Post',
  stats: 'All stats',
  editProfile: 'Edit profile',
  looks: 'Profile looks',
} as const;

function Ladder({ onClose }: { onClose: () => void }) {
  const view = useMyRankView();
  return <RankLadderScreen view={view} onClose={onClose} />;
}

function Layer({ layer }: { layer: StackedLayer }) {
  const meId = useApexStore(s => s.user.id);
  const setSelectedCardForDetail = useApexStore(s => s.setSelectedCardForDetail);
  const close = () => closeLayer(layer.id);

  switch (layer.kind) {
    case 'profile':
      return (
        <PublicProfileScreen
          target={layer.target}
          meId={meId}
          onClose={close}
          onOpenConversation={recipient => openChat(recipient)}
          onOpenCard={card => setSelectedCardForDetail(card)}
        />
      );
    case 'chat':
      return (
        <ChatScreen
          recipient={layer.recipient}
          meId={meId}
          onClose={() => {
            close();
            void refreshInboxUnread(meId).catch(() => {});
          }}
          onOpenProfile={(userId, username) => {
            close(); // the chat closes first, as before (D15)
            openProfile({ userId, username });
          }}
        />
      );
    case 'inbox':
      return (
        <LayerFrame title={layerCopy.inbox} testId="layer-inbox" onClose={close} look="street">
          <InboxScreen layerId={layer.id} />
        </LayerFrame>
      );
    case 'search':
      return (
        <LayerFrame title={layerCopy.search} testId="layer-search" onClose={close} look="street">
          <SearchScreen />
        </LayerFrame>
      );
    case 'post':
      return (
        <LayerFrame title={layerCopy.post} testId="layer-post" onClose={close} look="street">
          <PostDetailScreen layerId={layer.id} postId={layer.postId} comments={layer.comments} />
        </LayerFrame>
      );
    case 'ladder':
      return <Ladder onClose={close} />;
    case 'rankBoard':
      return (
        <LayerFrame title={layerCopy.rankBoard} testId="layer-rank-board" onClose={close} look="street street-night">
          <RankBoard onOpenProfile={t => openProfile(t)} />
        </LayerFrame>
      );
    case 'stats':
      return (
        <LayerFrame title={layerCopy.stats} testId="layer-stats" onClose={close} look="street">
          <AllStatsScreen />
        </LayerFrame>
      );
    case 'editProfile':
      return (
        <LayerFrame title={layerCopy.editProfile} testId="layer-edit-profile" onClose={close} look="street">
          <EditProfileScreen onClose={close} />
        </LayerFrame>
      );
    case 'looks':
      return (
        <LayerFrame title={layerCopy.looks} testId="layer-looks" onClose={close} look="street">
          <LooksScreen />
        </LayerFrame>
      );
    case 'animations':
      return <AnimationsPage onClose={close} />;
    case 'friends':
      return (
        <LayerFrame title={layerCopy.friends} testId="layer-friends" onClose={close} look="street">
          <FriendsBoard onOpenProfile={t => openProfile(t)} onOpenConversation={recipient => openChat(recipient)} />
        </LayerFrame>
      );
  }
}

function FeedSheets() {
  const [composer, setComposer] = useState<'closed' | 'open' | null>(null);
  const [initial, setInitial] = useState<{ carId?: string; photoUrl?: string | null; nonce: number } | null>(null);
  const [share, setShare] = useState<{ post: FeedPost; open: boolean } | null>(null);
  useEffect(
    () =>
      onFeedUploadRequest(req => {
        // D54: card detail "Post" picks the car and adds its photo
        setInitial(req.carId ? { carId: req.carId, photoUrl: req.photoUrl ?? null, nonce: Date.now() } : null);
        setComposer('open');
      }),
    [],
  );
  useEffect(() => onPostShareRequest(post => setShare({ post, open: true })), []);
  return (
    <>
      {composer && (
        <Suspense fallback={null}>
          <PostComposerSheet open={composer === 'open'} onClose={() => setComposer('closed')} initial={initial} />
        </Suspense>
      )}
      {share && (
        <Suspense fallback={null}>
          <ShareSheet post={share.post} open={share.open} onClose={() => setShare(s => (s ? { ...s, open: false } : s))} />
        </Suspense>
      )}
    </>
  );
}

export default function SocialLayerHost() {
  const stack = useSocialLayers(s => s.stack);
  const tip = useMotionTip(s => s.want !== null);
  return (
    <>
      {/* D67: the one-time "smoother app" tip */}
      {tip && (
        <Suspense fallback={null}>
          <MotionTip />
        </Suspense>
      )}
      {stack.length > 0 && (
        <Suspense fallback={null}>
          {stack.map(l => (
            <Layer key={l.id} layer={l} />
          ))}
        </Suspense>
      )}
      <FeedSheets />
    </>
  );
}
