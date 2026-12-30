import { describe, it, expect } from 'vitest';
import { buildNotificationFilters, mergeNotifications, mergeAllNotifications, countUnread, isNotificationForUser } from './notificationRules';
import type { Message, ProjectInvite } from '../types';

const msg = (over: Partial<Message>): Message => ({
  id: over.id || 'm1',
  channel_id: null,
  sender_id: 'other',
  content: 'hello',
  type: 'text',
  media_url: null,
  is_help_request: true,
  created_at: '2026-01-01T00:00:00.000Z',
  ...over,
});

describe('notification rules', () => {
  it('builds filters that exclude the current user', () => {
    const f = buildNotificationFilters({ userId: 'me', projectIds: ['p1', 'p2'] });
    expect(f.helpRequests.excludeSenderId).toBe('me');
    expect(f.projectUpdates.excludeSenderId).toBe('me');
    expect(f.projectUpdates.channelIds).toEqual(['p1', 'p2']);
  });

  it('merges lists, removes duplicates, sorts newest first, and caps', () => {
    const a = [msg({ id: '1', created_at: '2026-01-01T00:00:00.000Z' }), msg({ id: '2', created_at: '2026-01-03T00:00:00.000Z' })];
    const b = [msg({ id: '2', created_at: '2026-01-03T00:00:00.000Z' }), msg({ id: '3', created_at: '2026-01-02T00:00:00.000Z' })];
    const out = mergeNotifications([a, b], 10);
    expect(out.map(m => m.id)).toEqual(['2', '3', '1']);
    expect(mergeNotifications([a, b], 2).map(m => m.id)).toEqual(['2', '3']);
  });

  it('counts only items newer than last read', () => {
    const list = [
      msg({ id: '1', created_at: '2026-01-01T00:00:00.000Z' }),
      msg({ id: '2', created_at: '2026-01-05T00:00:00.000Z' }),
    ];
    expect(countUnread(list, '2026-01-03T00:00:00.000Z')).toBe(1);
    expect(countUnread(list, '2026-01-06T00:00:00.000Z')).toBe(0);
  });

  it('ignores own messages', () => {
    const own = msg({ sender_id: 'me', is_help_request: true });
    expect(isNotificationForUser(own, 'me', new Set())).toBe(false);
  });

  it('accepts help requests from other people', () => {
    expect(isNotificationForUser(msg({ sender_id: 'other', is_help_request: true }), 'me', new Set())).toBe(true);
  });

  it('accepts project updates only in my projects', () => {
    const upd = msg({ sender_id: 'other', is_help_request: false, channel_id: 'p1' });
    expect(isNotificationForUser(upd, 'me', new Set(['p1']))).toBe(true);
    expect(isNotificationForUser(upd, 'me', new Set(['p2']))).toBe(false);
  });

  it('merges pending invites with messages, newest first, without id collisions', () => {
    const invite: ProjectInvite = {
      project_id: 'p1',
      user_id: 'me',
      joined_at: '2026-01-04T00:00:00.000Z',
      status: 'pending',
    };
    const list = mergeAllNotifications(
      [msg({ id: '1', created_at: '2026-01-01T00:00:00.000Z' })],
      [invite],
      10,
    );
    expect(list.map(i => i.kind)).toEqual(['invite', 'message']);
    expect(list[0].id).toBe('invite:p1:2026-01-04T00:00:00.000Z');
    expect(countUnread(list, '2026-01-02T00:00:00.000Z')).toBe(1);
  });

  it('merges declined invites with messages and invites, newest first', () => {
    const decline = { id: 'd1', project_id: 'p1', user_id: 'u1', created_at: '2026-01-06T00:00:00.000Z' };
    const list = mergeAllNotifications(
      [msg({ id: '1', created_at: '2026-01-01T00:00:00.000Z' })],
      [],
      10,
      [decline],
    );
    expect(list.map(i => i.kind)).toEqual(['decline', 'message']);
    expect(list[0].id).toBe('decline:d1');
    expect(countUnread(list, '2026-01-02T00:00:00.000Z')).toBe(1);
  });

  it('caps the merged list', () => {
    const invites: ProjectInvite[] = Array.from({ length: 5 }, (_, i) => ({
      project_id: `p${i}`,
      user_id: 'me',
      joined_at: `2026-01-0${i + 1}T00:00:00.000Z`,
      status: 'pending' as const,
    }));
    expect(mergeAllNotifications([], invites, 2).length).toBe(2);
  });
});
