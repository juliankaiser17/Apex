/**
 * Draws the social layer stack (socialLayers.ts). Mounted once in App, new UI only. Each screen is loaded on first
 * use. Another user's profile and the chat keep their own frames; the boards use LayerFrame.
 */
import { lazy, Suspense } from 'react';
import { useApexStore } from '../../store/useApexStore';
import LayerFrame from './LayerFrame';
import { closeLayer, openChat, openProfile, useSocialLayers, type StackedLayer } from './socialLayers';

const PublicProfileScreen = lazy(() => import('../profile/PublicProfileScreen'));
const ChatScreen = lazy(() => import('../chat/ChatScreen'));
const RankBoard = lazy(() => import('../rank/RankBoard'));
const FriendsBoard = lazy(() => import('../friends/FriendsBoard'));

export const layerCopy = {
  rankBoard: 'Leaderboard',
  friends: 'Friends',
} as const;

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
      return <ChatScreen recipient={layer.recipient} meId={meId} onClose={close} onOpenProfile={(userId, username) => {
            close(); // the chat closes first, as before (D15)
            openProfile({ userId, username });
          }} />;
    case 'rankBoard':
      return (
        <LayerFrame title={layerCopy.rankBoard} testId="layer-rank-board" onClose={close}>
          <RankBoard onOpenProfile={t => openProfile(t)} />
        </LayerFrame>
      );
    case 'friends':
      return (
        <LayerFrame title={layerCopy.friends} testId="layer-friends" onClose={close}>
          <FriendsBoard onOpenProfile={t => openProfile(t)} onOpenConversation={recipient => openChat(recipient)} />
        </LayerFrame>
      );
  }
}

export default function SocialLayerHost() {
  const stack = useSocialLayers(s => s.stack);
  if (!stack.length) return null;
  return (
    <Suspense fallback={null}>
      {stack.map(l => (
        <Layer key={l.id} layer={l} />
      ))}
    </Suspense>
  );
}
