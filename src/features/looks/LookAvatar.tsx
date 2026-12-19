/**
 * Looks (DECISIONS D62): an Avatar wearing that user's avatar decoration. `still` everywhere but profiles (feeds, lists,
 * rank rows): only profiles animate. With the Looks flag off, or nothing equipped, it is the plain Avatar.
 */
import { Avatar, type AvatarProps } from '../../ui/Avatar';
import { lookById } from './catalog';
import { AvatarFx } from './LookArt';
import { useLook } from './looksClient';

export type LookAvatarProps = AvatarProps & { userId: string | null | undefined; still?: boolean };

export function LookAvatar({ userId, still = true, size = 36, ...rest }: LookAvatarProps) {
  const entry = useLook(userId);
  const fx = lookById(entry.fx);
  const avatar = <Avatar size={size} {...rest} />;
  if (!fx || fx.kind !== 'fx') return avatar;
  return (
    <AvatarFx look={fx} size={size} still={still}>
      {avatar}
    </AvatarFx>
  );
}

/** The same, around any avatar element (an <img> in the old feed). Always still: only profiles animate. */
export function LookFx({ userId, size, children }: { userId: string | null | undefined; size: number; children: React.ReactNode }) {
  const fx = lookById(useLook(userId).fx);
  if (!fx || fx.kind !== 'fx') return <>{children}</>;
  return (
    <AvatarFx look={fx} size={size} still>
      {children}
    </AvatarFx>
  );
}
