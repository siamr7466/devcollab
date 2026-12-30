import type { InviteDecline, Message, ProjectInvite } from '../types';

export type NotificationItem =
  | { kind: 'message'; id: string; created_at: string; message: Message }
  | { kind: 'invite'; id: string; created_at: string; invite: ProjectInvite }
  | { kind: 'decline'; id: string; created_at: string; decline: InviteDecline };

export interface NotificationQueryInput {
  userId: string;
  projectIds: string[];
}

/**
 * Builds the filters for the notification queries.
 * Help requests: from other people only, in any channel.
 * Project updates: from other people only, inside the user's projects.
 */
export function buildNotificationFilters({ userId, projectIds }: NotificationQueryInput) {
  return {
    helpRequests: { isHelpRequest: true as const, excludeSenderId: userId },
    projectUpdates: { channelIds: projectIds.filter(Boolean), excludeSenderId: userId },
  };
}

/**
 * Merges lists, removes duplicates by id, keeps newest first, and caps the size.
 */
export function mergeNotifications(lists: Message[][], limit: number): Message[] {
  const merged = new Map<string, Message>();
  lists.flat().forEach(m => merged.set(m.id, m));
  return Array.from(merged.values())
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, limit);
}

/**
 * Merges message notifications, pending project invites, and declined invites.
 * Each item has a unique id: messages use their own id, invites use
 * "invite:<project_id>:<created_at>", declines use "decline:<id>", so they
 * never collide with messages.
 */
export function mergeAllNotifications(
  messages: Message[],
  invites: ProjectInvite[],
  limit: number,
  declines: InviteDecline[] = [],
): NotificationItem[] {
  const items: NotificationItem[] = [
    ...messages.map(m => ({ kind: 'message' as const, id: `msg:${m.id}`, created_at: m.created_at, message: m })),
    ...invites.map(i => ({
      kind: 'invite' as const,
      id: `invite:${i.project_id}:${i.joined_at}`,
      created_at: i.joined_at,
      invite: i,
    })),
    ...declines.map(d => ({
      kind: 'decline' as const,
      id: `decline:${d.id}`,
      created_at: d.created_at,
      decline: d,
    })),
  ];
  return items
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, limit);
}

/**
 * Counts unread items in the given list. Uses the same list the panel shows,
 * so the badge always matches the list.
 */
export function countUnread(list: { created_at: string }[], lastReadIso: string): number {
  return list.filter(m => m.created_at > lastReadIso).length;
}

/**
 * True when a live message should create a notification for this user.
 */
export function isNotificationForUser(
  message: Pick<Message, 'sender_id' | 'is_help_request' | 'channel_id'>,
  userId: string,
  projectIds: Set<string>,
): boolean {
  if (message.sender_id === userId) return false;
  if (message.is_help_request) return true;
  return !!message.channel_id && projectIds.has(message.channel_id);
}
